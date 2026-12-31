/* SPDX-License-Identifier: Apache-2.0 */
'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

var callStatus = rpc.declare({
	object: 'qinglan_l3',
	method: 'status',
	expect: { '': {} }
});

var callSetDevice = rpc.declare({
	object: 'qinglan_l3',
	method: 'set_device',
	params: [ 'ip', 'mode', 'enabled', 'pin_dhcp', 'mac', 'name' ],
	expect: { '': {} }
});

var callSetLanPort = rpc.declare({
	object: 'qinglan_l3',
	method: 'set_lan_port',
	params: [ 'port', 'bridge' ],
	expect: { '': {} }
});

var callRestart = rpc.declare({
	object: 'qinglan_l3',
	method: 'restart',
	expect: { '': {} }
});

var LAN_IP_RE = /^192\.168\.1\.([2-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-4])$/;
var MAC_RE = /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/;
var RESERVED_MACS = {
	'00:00:00:00:00:00': true,
	'ff:ff:ff:ff:ff:ff': true,
	'02:00:00:00:00:00': true
};

var MODE_OPTIONS = [
	{ key: 'openclash', label: 'OpenClash', title: '默认走 OpenClash 分流' },
	{ key: 'l3', label: 'L3 隧道', title: '走 L3 透明隧道（海外经 wg_us0，国内直连）' },
	{ key: 'direct', label: '纯直连', title: '绕过 L3 与 OpenClash，走运营商直连与 :5354 纯净 DNS（保留 direct_guard 防护）' }
];

function svgIcon(name) {
	var paths = {
		refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
		restart: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
		clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
		traffic: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
		devices: '<rect width="14" height="10" x="2" y="4" rx="2"/><path d="M6 18h6"/><rect width="6" height="10" x="16" y="10" rx="1.5"/>',
		search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
		arrow: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
		info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
		plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
		direct: '<path d="M5 12h14"/><path d="m15 8 4 4-4 4"/><circle cx="5" cy="12" r="2"/>'
	};
	return E('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || '') + '</svg>');
}

function formatBytes(bytes) {
	var n = Number(bytes);
	if (!isFinite(n) || n < 0)
		return '0 B';
	var units = [ 'B', 'KB', 'MB', 'GB', 'TB' ];
	var idx = 0;
	while (n >= 1024 && idx < units.length - 1) {
		n /= 1024;
		idx++;
	}
	var digits = idx === 0 ? 0 : (n >= 100 ? 1 : 2);
	return n.toFixed(digits) + ' ' + units[idx];
}

function formatHandshakeAge(age, ts) {
	if (!ts || ts <= 0 || age === null || age === undefined)
		return { main: '尚未握手', detail: '等待 WireGuard 建立握手', tone: 'warn' };
	var s = Math.max(0, Math.floor(Number(age)));
	var text;
	if (s < 60)
		text = s + ' 秒前';
	else if (s < 3600)
		text = Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒前';
	else if (s < 86400)
		text = Math.floor(s / 3600) + ' 小时 ' + Math.floor((s % 3600) / 60) + ' 分前';
	else
		text = Math.floor(s / 86400) + ' 天前';

	var dt = new Date(ts * 1000);
	var detail = isNaN(dt.getTime()) ? '' : dt.toLocaleString();
	var tone = s > 180 ? 'warn' : 'good';
	return { main: text, detail: detail, tone: tone };
}

function deviceMode(dev) {
	if (dev && (dev.mode === 'l3' || dev.mode === 'direct' || dev.mode === 'openclash'))
		return dev.mode;
	if (dev && dev.l3_enabled)
		return 'l3';
	if (dev && dev.direct_enabled)
		return 'direct';
	return 'openclash';
}

function deviceKey(dev) {
	return (dev && dev.ip) ? dev.ip : ('mac:' + String((dev && dev.mac) || '').toLowerCase());
}

function validateManualTarget(raw, targetMode) {
	var val = String(raw || '').trim();
	if (!val)
		return { ok: false, error: targetMode === 'direct' ? '请输入局域网 IP 或设备 MAC 地址' : '请输入局域网设备的 IPv4 地址' };
	if (val === '192.168.1.1')
		return { ok: false, error: '禁止操作路由器网关 192.168.1.1' };
	if (LAN_IP_RE.test(val))
		return { ok: true, kind: 'ip', ip: val, mac: '' };
	if (MAC_RE.test(val)) {
		var mac = val.toLowerCase();
		if (RESERVED_MACS[mac])
			return { ok: false, error: '该 MAC 为系统保留地址，不可使用' };
		if (targetMode === 'l3')
			return { ok: false, error: 'L3 透明隧道按 IP 匹配，请输入 192.168.1.2 - 192.168.1.254 范围内的 IP' };
		return { ok: true, kind: 'mac', ip: '', mac: mac };
	}
	return {
		ok: false,
		error: targetMode === 'direct'
			? '请输入 192.168.1.2 - 192.168.1.254 的 IP 或 AA:BB:CC:DD:EE:FF 格式的 MAC'
			: '仅支持 192.168.1.2 - 192.168.1.254 范围内的局域网 IP'
	};
}

return view.extend({
	load: function() {
		return callStatus().then(function(res) {
			return { status: res };
		}).catch(function(err) {
			return { error: (err && err.message) ? err.message : '无法连接 qinglan_l3 后端服务，请检查 rpcd 是否已加载。' };
		});
	},

	render: function(initial) {
		this.state = (initial && initial.status && initial.status.ok) ? initial.status : null;
		this.filterMode = 'all';
		this.searchQuery = '';
		this.pinDhcp = true;
		this.busyKeys = {};
		this.restarting = false;
		this.refreshing = false;
		this.notices = [];

		if (initial && initial.error)
			this.pushNotice('error', initial.error);
		else if (initial && initial.status && initial.status.ok === false)
			this.pushNotice('error', initial.status.error || '读取隧道状态失败');

		this.eyebrowBox = E('div', { 'class': 'ql-l3-eyebrow' });
		this.healthBox = E('div', { 'class': 'ql-l3-health', 'aria-live': 'polite' });
		this.noticeBox = E('div', { 'class': 'ql-l3-notices', 'aria-live': 'polite' });
		this.summaryBox = E('div', { 'class': 'ql-l3-summary' });
		this.listBox = E('div', { 'class': 'ql-l3-list' });
		this.footBox = E('div', { 'class': 'ql-l3-foot' });

		this.refreshBtn = E('button', {
			'type': 'button',
			'class': 'ql-l3-btn',
			'click': ui.createHandlerFn(this, this.handleRefresh)
		}, [ svgIcon('refresh'), '刷新' ]);

		this.restartBtn = E('button', {
			'type': 'button',
			'class': 'ql-l3-btn',
			'click': ui.createHandlerFn(this, this.confirmRestart)
		}, [ svgIcon('restart'), '重启隧道' ]);

		var self = this;

		this.filterButtons = [
			{ key: 'all', label: '全部设备' },
			{ key: 'l3', label: 'L3 隧道' },
			{ key: 'direct', label: '纯直连' },
			{ key: 'openclash', label: 'OpenClash' },
			{ key: 'online', label: '在线' }
		].map(function(item) {
			return E('button', {
				'type': 'button',
				'class': 'ql-l3-filter',
				'data-filter': item.key,
				'aria-pressed': item.key === 'all' ? 'true' : 'false',
				'click': function() {
					self.filterMode = item.key;
					self.filterButtons.forEach(function(btn) {
						btn.setAttribute('aria-pressed', String(btn.dataset.filter === item.key));
					});
					self.renderList();
				}
			}, item.label);
		});

		this.searchInput = E('input', {
			'type': 'search',
			'placeholder': '搜索设备名、IP 或 MAC…',
			'aria-label': '搜索局域网设备',
			'input': function(ev) {
				self.searchQuery = ev.target.value.trim().toLowerCase();
				self.renderList();
			}
		});

		this.pinCheckbox = E('input', {
			'type': 'checkbox',
			'checked': 'checked',
			'change': function(ev) {
				self.pinDhcp = !!ev.target.checked;
			}
		});

		this.manualInput = E('input', {
			'type': 'text',
			'class': 'ql-l3-manual-input',
			'placeholder': '例如 192.168.1.120 或 AA:BB:CC:DD:EE:FF',
			'aria-label': '手动输入局域网 IP 或 MAC',
			'input': function() {
				self.manualError.textContent = '';
			},
			'keydown': function(ev) {
				if (ev.key === 'Enter') {
					ev.preventDefault();
					var raw = String(self.manualInput.value || '').trim();
					self.handleManualAdd(MAC_RE.test(raw) ? 'direct' : 'l3');
				}
			}
		});

		this.manualError = E('span', { 'class': 'ql-l3-manual-error', 'aria-live': 'polite' });
		this.manualL3Btn = E('button', {
			'type': 'button',
			'class': 'ql-l3-btn is-primary',
			'click': function() { self.handleManualAdd('l3'); }
		}, [ svgIcon('plus'), '开启 L3 隧道' ]);

		this.manualDirectBtn = E('button', {
			'type': 'button',
			'class': 'ql-l3-btn is-direct',
			'click': function() { self.handleManualAdd('direct'); }
		}, [ svgIcon('direct'), '设为纯直连' ]);

		this.lanPortBusy = {};
		this.lanPortsMeta = E('span', { 'class': 'ql-l3-relay-meta' });
		this.lanPortsGrid = E('div', { 'class': 'ql-l3-list', 'style': 'padding:0;' });
		this.lanPortsCard = E('section', { 'class': 'ql-l3-workspace', 'style': 'display:none', 'aria-label': '有线 LAN 口专网分配' }, [
			E('div', { 'class': 'ql-l3-toolbar' }, [
				E('div', { 'class': 'ql-l3-relay-title-wrap' }, [
					E('div', { 'class': 'ql-l3-relay-title' }, [
						svgIcon('devices'),
						E('h2', {}, '有线 LAN 口专网分配（普通网 / 专网锁定 L3）')
					]),
					this.lanPortsMeta
				])
			]),
			E('div', { 'class': 'ql-l3-tip' }, [
				svgIcon('info'),
				E('span', {}, '可按需将任意物理 LAN 口划入「专网锁定 L3（br-l3）」：插在该网口的电脑、二级路由或有线 AP 将整段走纯 IPv4 L3 隧道且永不脱管；其余网口留在「普通网（br-lan）」走常规分流与原生 IPv6。为防失联，普通网至少保留 1 个 LAN 口；切换后对应有线设备建议重新插拔网线或刷新 DHCP。')
			]),
			this.lanPortsGrid
		]);

		var page = E('div', { 'class': 'ql-l3-page' }, [
			E('div', { 'class': 'ql-l3-head' }, [
				E('div', { 'class': 'ql-l3-head-main' }, [
					this.eyebrowBox,
					E('h1', {}, 'L3 透明隧道与设备分流')
				]),
				E('div', { 'class': 'ql-l3-head-actions' }, [
					this.refreshBtn,
					this.restartBtn
				])
			]),
			this.healthBox,
			this.noticeBox,
			this.summaryBox,
			E('section', { 'class': 'ql-l3-workspace', 'aria-label': '局域网设备分流列表' }, [
				E('div', { 'class': 'ql-l3-toolbar' }, [
					E('div', { 'class': 'ql-l3-toolbar-left' }, [
						E('div', { 'class': 'ql-l3-filters', 'role': 'group', 'aria-label': '按状态筛选' }, this.filterButtons),
						E('label', { 'class': 'ql-l3-search' }, [
							svgIcon('search'),
							this.searchInput
						])
					]),
					E('label', { 'class': 'ql-l3-pin-pref', 'title': '为切换到 L3 或纯直连且已知 IP 的设备自动创建 DHCP 静态租约' }, [
						this.pinCheckbox,
						E('span', {}, '切换时自动固定 DHCP IP')
					])
				]),
				E('div', { 'class': 'ql-l3-manual' }, [
					E('span', { 'class': 'ql-l3-manual-label' }, '手动指定设备：'),
					E('div', { 'class': 'ql-l3-manual-form' }, [
						this.manualInput,
						this.manualL3Btn,
						this.manualDirectBtn,
						this.manualError
					])
				]),
				E('div', { 'class': 'ql-l3-tip' }, [
					svgIcon('info'),
					E('span', {}, '提示：设为「L3 隧道」或「纯直连」的手机/平板建议将 Wi-Fi「私有地址 / 随机 MAC」设为固定或关闭。纯直连设备按 MAC 绕过 OpenClash 与 L3，走运营商原生 IPv4/IPv6 与独立 :5354 纯净 DNS，并保留防直连规则。切换模式对新连接即时生效，若需彻底重置旧长连接，建议在设备上开关一次 Wi-Fi。')
				]),
				this.listBox,
				this.footBox
			]),
			this.lanPortsCard
		]);

		if (!document.querySelector('link[href*="l3-tunnel.css"]')) {
			page.prepend(E('link', {
				rel: 'stylesheet',
				href: '/luci-static/qinglan/l3-tunnel.css'
			}));
		}

		this.renderAll();
		poll.add(L.bind(this.pollStatus, this), 10);
		return page;
	},

	pushNotice: function(tone, message) {
		this.notices = [{ tone: tone, message: String(message || '') }];
		if (this.noticeBox)
			this.renderNotices();
	},

	clearNotices: function() {
		this.notices = [];
		if (this.noticeBox)
			this.renderNotices();
	},

	renderNotices: function() {
		var self = this;
		var items = this.notices.map(function(n) {
			return E('div', { 'class': 'ql-l3-notice is-' + n.tone }, [
				E('span', {}, n.message),
				E('button', {
					'type': 'button',
					'class': 'ql-l3-notice-dismiss',
					'click': function() { self.clearNotices(); }
				}, '关闭')
			]);
		});
		this.noticeBox.replaceChildren.apply(this.noticeBox, items);
	},

	renderAll: function() {
		this.renderHealthAlerts();
		this.renderNotices();
		this.renderHeaderMeta();
		this.renderSummary();
		this.renderList();
		this.renderLanPorts();
	},

	renderHealthAlerts: function() {
		var t = this.state && this.state.tunnel;
		var warnings = (t && Array.isArray(t.direct_bypass_warnings)) ? t.direct_bypass_warnings : [];
		if (!warnings.length) {
			this.healthBox.replaceChildren();
			return;
		}
		var title = (t && t.direct_count > 0)
			? '纯直连旁路规则异常（存在回落至 OpenClash 的风险）'
			: '纯直连旁路预检异常';
		var items = warnings.map(function(msg) {
			return E('li', {}, msg);
		});
		this.healthBox.replaceChildren(
			E('div', { 'class': 'ql-l3-health-alert', 'role': 'alert' }, [
				E('div', { 'class': 'ql-l3-health-title' }, [
					svgIcon('info'),
					E('strong', {}, title)
				]),
				E('ul', { 'class': 'ql-l3-health-list' }, items)
			])
		);
	},

	renderHeaderMeta: function() {
		var t = this.state && this.state.tunnel;
		if (!t) {
			this.eyebrowBox.replaceChildren(E('span', {}, 'wg_us0'), E('span', { 'class': 'ql-l3-dot' }), E('span', {}, 'MTU 1500'));
			return;
		}
		var routeSummary = (t.relay_ip && t.exit_ip)
			? (t.relay_ip + ' → ' + t.exit_ip)
			: (t.relay_ip || t.exit_ip || '');
		var eyebrowNodes = [
			E('span', {}, t.wg_interface || 'wg_us0'),
			E('span', { 'class': 'ql-l3-dot' }),
			E('span', {}, 'MTU ' + (t.mtu || 1500))
		];
		if (routeSummary) {
			eyebrowNodes.push(E('span', { 'class': 'ql-l3-dot' }), E('span', {}, routeSummary));
		}
		eyebrowNodes.push(
			E('span', { 'class': 'ql-l3-dot' }),
			E('span', {}, t.direct_dns_running ? '直连 DNS :5354 就绪' : '直连 DNS :5354 未运行')
		);
		this.eyebrowBox.replaceChildren.apply(this.eyebrowBox, eyebrowNodes);
	},

	renderSummary: function() {
		var t = this.state && this.state.tunnel;
		var devices = (this.state && Array.isArray(this.state.devices)) ? this.state.devices : [];
		var onlineCount = devices.filter(function(d) { return d.online; }).length;
		var enabledCount = t ? t.enabled_count : devices.filter(function(d) { return deviceMode(d) === 'l3'; }).length;
		var directCount = (t && typeof t.direct_count === 'number')
			? t.direct_count
			: devices.filter(function(d) { return deviceMode(d) === 'direct'; }).length;

		var hs = t ? formatHandshakeAge(t.handshake_age, t.latest_handshake) : { main: '—', detail: '暂无数据', tone: 'warn' };
		var stateKey = 'down';
		var stateLabel = '服务未运行';
		if (t) {
			if (t.service_running && t.wg_up) {
				if (hs.tone === 'warn') {
					stateKey = 'warn';
					stateLabel = '在线 · 握手偏久';
				} else {
					stateKey = 'up';
					stateLabel = '隧道运行中';
				}
			} else if (t.service_running || t.wg_up) {
				stateKey = 'warn';
				stateLabel = t.wg_up ? 'sing-box 未运行' : 'wg_us0 未就绪';
			}
		}

		var ifaceSummary = t
			? ((t.wg_interface || 'wg_us0') + (t.service_running ? ' · sing-box 运行中' : ' · sing-box 已停止'))
			: '等待获取状态';

		var hero = E('article', { 'class': 'ql-l3-hero' }, [
			E('div', { 'class': 'ql-l3-hero-top' }, [
				E('span', { 'class': 'ql-l3-state-pill', 'data-state': stateKey }, [
					E('i', { 'class': 'ql-l3-led', 'aria-hidden': 'true' }),
					E('span', {}, stateLabel)
				]),
				E('span', { 'class': 'ql-l3-iface-chip' }, ifaceSummary)
			]),
			E('div', { 'class': 'ql-l3-route-line' }, [
				E('div', { 'class': 'ql-l3-hop' }, [
					E('small', {}, '中转节点'),
					E('strong', {}, (t && t.relay_ip) || '—')
				]),
				E('span', { 'class': 'ql-l3-route-arrow', 'aria-hidden': 'true' }, [ svgIcon('arrow') ]),
				E('div', { 'class': 'ql-l3-hop' }, [
					E('small', {}, '落地出口'),
					E('strong', {}, (t && t.exit_ip) || '—')
				])
			]),
			E('div', { 'class': 'ql-l3-tags' }, [
				E('span', { 'class': 'ql-l3-tag' }, '满 MTU ' + ((t && t.mtu) || 1500)),
				E('span', { 'class': 'ql-l3-tag' }, '国内直连'),
				E('span', { 'class': 'ql-l3-tag' }, '断路防直连'),
				E('span', { 'class': 'ql-l3-tag' + ((t && !t.direct_dns_running) ? ' is-danger' : '') }, (t && t.direct_dns_running) ? '纯净 DNS :5354 运行中' : '纯净 DNS :5354 未启动'),
				E('span', { 'class': 'ql-l3-tag' + ((t && t.direct_bypass_healthy === false) ? ' is-danger' : '') }, (t && t.direct_bypass_healthy === false) ? '直连旁路异常' : '直连旁路正常'),
				E('span', { 'class': 'ql-l3-tag' }, (t && t.nft_active) ? 'nft 规则已生效' : 'nft 规则待激活')
			])
		]);

		var hsCard = E('article', { 'class': 'ql-l3-stat' }, [
			E('div', { 'class': 'ql-l3-stat-head' }, [
				E('span', { 'class': 'ql-l3-stat-label' }, 'WireGuard 最近握手'),
				E('span', { 'class': 'ql-l3-stat-icon' }, [ svgIcon('clock') ])
			]),
			E('div', { 'class': 'ql-l3-stat-value' + (hs.tone === 'warn' ? ' is-warn' : '') }, hs.main),
			E('div', { 'class': 'ql-l3-stat-note' }, hs.detail || 'wg_us0 实时握手状态')
		]);

		var trafficCard = E('article', { 'class': 'ql-l3-stat' }, [
			E('div', { 'class': 'ql-l3-stat-head' }, [
				E('span', { 'class': 'ql-l3-stat-label' }, '累计隧道流量'),
				E('span', { 'class': 'ql-l3-stat-icon' }, [ svgIcon('traffic') ])
			]),
			E('div', { 'class': 'ql-l3-traffic-pair' }, [
				E('div', { 'class': 'ql-l3-traffic-row' }, [
					E('span', {}, '下载 ↓'),
					E('strong', {}, t ? formatBytes(t.rx_bytes) : '—')
				]),
				E('div', { 'class': 'ql-l3-traffic-row' }, [
					E('span', {}, '上传 ↑'),
					E('strong', {}, t ? formatBytes(t.tx_bytes) : '—')
				])
			]),
			E('div', { 'class': 'ql-l3-stat-note' }, '自 wg_us0 接口启动累计')
		]);

		var countCard = E('article', { 'class': 'ql-l3-stat' }, [
			E('div', { 'class': 'ql-l3-stat-head' }, [
				E('span', { 'class': 'ql-l3-stat-label' }, '设备分流分布'),
				E('span', { 'class': 'ql-l3-stat-icon' }, [ svgIcon('devices') ])
			]),
			E('div', { 'class': 'ql-l3-mode-stats' }, [
				E('div', { 'class': 'ql-l3-mode-stat-row' }, [
					E('span', {}, 'L3 透明隧道'),
					E('strong', { 'class': 'is-l3' }, String(enabledCount) + ' 台')
				]),
				E('div', { 'class': 'ql-l3-mode-stat-row' }, [
					E('span', {}, '纯直连'),
					E('strong', { 'class': 'is-direct' }, String(directCount) + ' 台')
				])
			]),
			E('div', { 'class': 'ql-l3-stat-note' }, '共 ' + devices.length + ' 台设备 · ' + onlineCount + ' 台在线')
		]);

		this.summaryBox.replaceChildren(hero, hsCard, trafficCard, countCard);
	},

	filteredDevices: function() {
		var devices = (this.state && Array.isArray(this.state.devices)) ? this.state.devices : [];
		var filter = this.filterMode;
		var q = this.searchQuery;
		return devices.filter(function(d) {
			var m = deviceMode(d);
			if (filter === 'l3' && m !== 'l3')
				return false;
			if (filter === 'direct' && m !== 'direct')
				return false;
			if (filter === 'openclash' && m !== 'openclash')
				return false;
			if (filter === 'online' && !d.online)
				return false;
			if (q) {
				var hay = [ d.name || '', d.ip || '', d.mac || '' ].join(' ').toLowerCase();
				if (hay.indexOf(q) === -1)
					return false;
			}
			return true;
		});
	},

	renderList: function() {
		var self = this;
		var allDevices = (this.state && Array.isArray(this.state.devices)) ? this.state.devices : [];
		var visible = this.filteredDevices();

		if (!visible.length) {
			var emptyText = allDevices.length
				? '没有符合当前筛选或搜索条件的局域网设备。'
				: '暂未发现局域网设备，可使用上方「手动指定设备」添加。';
			this.listBox.replaceChildren(E('div', { 'class': 'ql-l3-empty' }, emptyText));
		} else {
			var rows = visible.map(function(dev) {
				var key = deviceKey(dev);
				var mode = deviceMode(dev);
				var busy = !!self.busyKeys[key] || self.restarting;
				var displayName = dev.name ? dev.name : '未命名设备';
				var isWorkLocked = !!dev.work_locked;
				var badges = [];
				if (isWorkLocked)
					badges.push(E('span', { 'class': 'ql-l3-badge is-pinned' }, '专网锁定 L3'));
				else if (dev.static_lease)
					badges.push(E('span', { 'class': 'ql-l3-badge is-pinned' }, '已固定 IP'));
				badges.push(E('span', { 'class': 'ql-l3-badge' }, dev.online ? '在线' : '离线'));

				var segButtons = MODE_OPTIONS.map(function(opt) {
					var isActive = (mode === opt.key);
					var unavailable = (isWorkLocked && opt.key !== 'l3') || (opt.key === 'direct' && !dev.mac) || (opt.key === 'l3' && !dev.ip);
					var title = opt.title;
					if (isWorkLocked)
						title = '已连入纯 IPv4 专网（br-l3），整网段始终强制走 L3 隧道';
					else if (opt.key === 'direct' && !dev.mac)
						title = '未检测到该设备 MAC，无法启用纯直连（可在上方手动输入 MAC）';
					else if (opt.key === 'l3' && !dev.ip)
						title = '该离线记录暂无局域网 IP，无法启用 L3 隧道';

					return E('button', {
						'type': 'button',
						'role': 'radio',
						'class': 'ql-l3-seg-btn is-' + opt.key + (isActive ? ' is-active' : ''),
						'aria-checked': isActive ? 'true' : 'false',
						'title': title,
						'disabled': (busy || unavailable) ? 'disabled' : null,
						'click': function() {
							if (isActive || busy || unavailable)
								return;
							self.handleSetMode(dev, opt.key);
						}
					}, opt.label);
				});

				var rowClass = 'ql-l3-row';
				if (mode === 'l3')
					rowClass += ' is-l3';
				else if (mode === 'direct')
					rowClass += ' is-direct';

				return E('div', { 'class': rowClass }, [
					E('div', { 'class': 'ql-l3-device-info' }, [
						E('span', {
							'class': 'ql-l3-online-dot' + (dev.online ? ' is-online' : ''),
							'title': dev.online ? '当前在线' : '当前离线'
						}),
						E('div', { 'class': 'ql-l3-name-wrap' }, [
							E('div', { 'class': 'ql-l3-name-line' }, [
								E('span', { 'class': 'ql-l3-name' + (dev.name ? '' : ' is-unnamed') }, displayName)
							].concat(badges))
						])
					]),
					E('div', { 'class': 'ql-l3-addr' }, [
						E('span', { 'class': 'ql-l3-ip' + (dev.ip ? '' : ' is-unknown') }, dev.ip || '仅 MAC（无 IP 租约）'),
						E('span', { 'class': 'ql-l3-mac' }, dev.mac ? dev.mac.toUpperCase() : '未知 MAC')
					]),
					E('div', { 'class': 'ql-l3-mode-cell' }, [
						busy ? E('span', { 'class': 'ql-l3-switching' }, '切换中…') : E('span', {}),
						E('div', {
							'class': 'ql-l3-seg',
							'role': 'radiogroup',
							'aria-label': '选择 ' + displayName + ' 的分流模式'
						}, segButtons)
					])
				]);
			});
			this.listBox.replaceChildren.apply(this.listBox, rows);
		}

		var l3Total = allDevices.filter(function(d) { return deviceMode(d) === 'l3'; }).length;
		var directTotal = allDevices.filter(function(d) { return deviceMode(d) === 'direct'; }).length;
		var ocTotal = allDevices.length - l3Total - directTotal;
		this.footBox.replaceChildren(
			E('span', {}, '显示 ' + visible.length + ' / ' + allDevices.length + ' 台设备（L3 隧道 ' + l3Total + ' · 纯直连 ' + directTotal + ' · OpenClash ' + ocTotal + '）'),
			E('span', {}, '三态互斥切换即时生效，不重启 OpenClash')
		);
	},

	hasBusyAction: function() {
		return this.restarting || Object.keys(this.busyKeys).length > 0;
	},

	pollStatus: function() {
		if (this.hasBusyAction() || this.refreshing)
			return Promise.resolve();
		var self = this;
		return callStatus().then(function(res) {
			if (res && res.ok) {
				self.state = res;
				self.renderHealthAlerts();
				self.renderHeaderMeta();
				self.renderSummary();
				self.renderList();
			}
		}).catch(function() {});
	},

	handleRefresh: function() {
		var self = this;
		this.refreshing = true;
		this.refreshBtn.disabled = true;
		this.refreshBtn.classList.add('is-busy');
		return callStatus().then(function(res) {
			if (res && res.ok) {
				self.state = res;
				self.clearNotices();
				self.renderAll();
			} else {
				self.pushNotice('error', (res && res.error) || '刷新状态失败');
			}
		}).catch(function(err) {
			self.pushNotice('error', '刷新失败：' + ((err && err.message) || String(err)));
		}).finally(function() {
			self.refreshing = false;
			self.refreshBtn.disabled = false;
			self.refreshBtn.classList.remove('is-busy');
		});
	},

	handleSetMode: function(dev, nextMode) {
		var self = this;
		var key = deviceKey(dev);
		this.busyKeys[key] = true;
		this.renderList();

		var shouldPin = (nextMode === 'l3' || nextMode === 'direct') ? this.pinDhcp : false;
		return callSetDevice(dev.ip || '', nextMode, nextMode === 'l3', shouldPin, dev.mac || '', dev.name || '')
			.then(function(res) {
				delete self.busyKeys[key];
				if (res && res.status && res.status.ok)
					self.state = res.status;

				if (!res || !res.ok) {
					self.pushNotice('error', (res && res.error) || ('切换 ' + (dev.ip || dev.mac) + ' 失败'));
					self.renderAll();
					return;
				}

				var ident = dev.ip || (dev.mac ? dev.mac.toUpperCase() : '');
				var label = dev.name ? (dev.name + ' (' + ident + ')') : ident;
				var suffix = '';
				if (res.dhcp_action === 'pinned')
					suffix = '，已自动添加 DHCP 静态租约固定 IP';
				else if (res.dhcp_action === 'updated')
					suffix = '，已同步更新 DHCP 静态租约';
				else if (nextMode === 'l3' && res.dhcp_action === 'no_mac')
					suffix = '（未检测到该设备 MAC，暂未自动固定 DHCP IP）';

				if (nextMode === 'l3') {
					self.pushNotice('info', '已将 ' + label + ' 切换至「L3 透明隧道」' + suffix + '。');
				} else if (nextMode === 'direct') {
					self.pushNotice('info', '已将 ' + label + ' 切换至「纯直连」（绕过 OpenClash 与 L3，走独立 :5354 纯净 DNS）' + suffix + '。');
				} else {
					self.pushNotice('info', '已将 ' + label + ' 切回「OpenClash 分流」。');
				}
				self.renderAll();
			})
			.catch(function(err) {
				delete self.busyKeys[key];
				self.pushNotice('error', '切换失败：' + ((err && err.message) || String(err)));
				self.renderAll();
			});
	},

	handleManualAdd: function(targetMode) {
		var check = validateManualTarget(this.manualInput.value, targetMode);
		if (!check.ok) {
			this.manualError.textContent = check.error;
			this.manualInput.focus();
			return;
		}
		this.manualError.textContent = '';

		var existing = null;
		var devices = (this.state && Array.isArray(this.state.devices)) ? this.state.devices : [];
		for (var i = 0; i < devices.length; i++) {
			if ((check.ip && devices[i].ip === check.ip) ||
			    (check.mac && devices[i].mac && devices[i].mac.toLowerCase() === check.mac)) {
				existing = devices[i];
				break;
			}
		}

		if (existing && deviceMode(existing) === targetMode) {
			var modeText = targetMode === 'direct' ? '纯直连' : 'L3 透明隧道';
			this.pushNotice('info', (check.ip || check.mac.toUpperCase()) + ' 已经处于「' + modeText + '」模式。');
			return;
		}

		if (targetMode === 'direct' && check.kind === 'ip' && existing && !existing.mac) {
			this.manualError.textContent = '未检测到 ' + check.ip + ' 的 MAC 地址，请直接输入该设备的 MAC 地址';
			this.manualInput.focus();
			return;
		}

		var target = existing || { ip: check.ip, mac: check.mac, name: '' };
		var self = this;
		this.manualL3Btn.disabled = true;
		this.manualDirectBtn.disabled = true;
		return this.handleSetMode(target, targetMode).finally(function() {
			self.manualL3Btn.disabled = false;
			self.manualDirectBtn.disabled = false;
			if (!self.notices.some(function(n) { return n.tone === 'error'; }))
				self.manualInput.value = '';
		});
	},

	confirmRestart: function() {
		var self = this;
		ui.showModal('重启 L3 透明隧道', [
			E('p', {}, '将重启 /etc/init.d/l3-tunnel 服务（重建 wg_us0 与 sing-box）并重新应用当前设备的 nftables 分流规则。已启用 L3 隧道的设备可能会短暂中断 2-3 秒，不影响 OpenClash 及纯直连设备。'),
			E('div', { 'class': 'right' }, [
				E('button', {
					'type': 'button',
					'class': 'btn',
					'click': ui.hideModal
				}, '取消'),
				' ',
				E('button', {
					'type': 'button',
					'class': 'btn cbi-button-apply',
					'click': function() {
						ui.hideModal();
						self.handleRestart();
					}
				}, '确认重启')
			])
		]);
	},

	handleRestart: function() {
		var self = this;
		this.restarting = true;
		this.restartBtn.disabled = true;
		this.restartBtn.classList.add('is-busy');
		this.renderList();

		return callRestart().then(function(res) {
			if (res && res.status && res.status.ok)
				self.state = res.status;
			if (res && res.ok)
				self.pushNotice('info', 'L3 透明隧道已重启并重新加载全部设备分流规则。');
			else
				self.pushNotice('error', (res && res.error) || '重启隧道失败');
			self.renderAll();
		}).catch(function(err) {
			self.pushNotice('error', '重启隧道失败：' + ((err && err.message) || String(err)));
		}).finally(function() {
			self.restarting = false;
			self.restartBtn.disabled = false;
			self.restartBtn.classList.remove('is-busy');
			self.renderList();
		});
	},

	renderLanPorts: function() {
		var self = this;
		var lp = this.state && this.state.lan_ports;
		if (!this.lanPortsCard)
			return;
		if (!lp || !lp.available || !Array.isArray(lp.ports) || !lp.ports.length) {
			this.lanPortsCard.style.display = 'none';
			return;
		}
		this.lanPortsCard.style.display = '';
		this.lanPortsMeta.textContent = '共 ' + lp.ports.length + ' 个物理 LAN 口 · 专网锁定 L3：' + (lp.br_l3_count || 0) + ' 个 · 普通网（br-lan）：' + (lp.br_lan_count || 0) + ' 个';

		var rows = lp.ports.map(function(p) {
			var isL3 = (p.bridge === 'br-l3');
			var busy = !!self.lanPortBusy[p.name] || self.restarting;
			var lastLanGuard = (!isL3 && (lp.br_lan_count || 0) <= 1);
			var speedLabel = p.linked
				? (p.speed >= 2500 ? '已插线 2.5G' : (p.speed >= 1000 ? '已插线 1000M' : (p.speed > 0 ? ('已插线 ' + p.speed + 'M') : '已插线')))
				: '未插线';

			var opts = [
				{ key: 'br-lan', cls: 'openclash', label: '普通网 (br-lan)', title: '划入 br-lan（192.168.1.x），走常规分流与原生 IPv6', disabled: false },
				{ key: 'br-l3', cls: 'l3', label: '专网锁定 L3', title: lastLanGuard ? '普通局域网至少需保留 1 个物理 LAN 口防止失联' : '划入 br-l3（192.168.10.x），纯 IPv4 整段锁定 L3 隧道', disabled: lastLanGuard }
			];

			var btns = opts.map(function(opt) {
				var active = (p.bridge === opt.key);
				var dis = busy || opt.disabled;
				return E('button', {
					'type': 'button',
					'role': 'radio',
					'class': 'ql-l3-seg-btn is-' + opt.cls + (active ? ' is-active' : ''),
					'aria-checked': active ? 'true' : 'false',
					'title': opt.title,
					'disabled': dis ? 'disabled' : null,
					'click': function() {
						if (active || dis)
							return;
						self.handleSetLanPort(p.name, opt.key);
					}
				}, opt.label);
			});

			return E('div', { 'class': 'ql-l3-row' + (isL3 ? ' is-l3' : '') }, [
				E('div', { 'class': 'ql-l3-device-info' }, [
					E('span', { 'class': 'ql-l3-online-dot' + (p.linked ? ' is-online' : ''), 'title': speedLabel }),
					E('div', { 'class': 'ql-l3-name-wrap' }, [
						E('div', { 'class': 'ql-l3-name-line' }, [
							E('span', { 'class': 'ql-l3-name' }, p.name.toUpperCase()),
							E('span', { 'class': 'ql-l3-badge' + (isL3 ? ' is-pinned' : '') }, isL3 ? '专网锁定 L3 (192.168.10.x)' : '普通网 (192.168.1.x)'),
							E('span', { 'class': 'ql-l3-badge' }, speedLabel)
						])
					])
				]),
				E('div', { 'class': 'ql-l3-addr' }, [
					E('span', { 'class': 'ql-l3-ip' }, p.bridge),
					E('span', { 'class': 'ql-l3-mac' }, isL3 ? '纯 IPv4 · 无脱管风险' : '支持逐设备三态切换')
				]),
				E('div', { 'class': 'ql-l3-mode-cell' }, [
					busy ? E('span', { 'class': 'ql-l3-switching' }, '切换中…') : E('span', {}),
					E('div', { 'class': 'ql-l3-seg', 'role': 'radiogroup', 'aria-label': '设置 ' + p.name.toUpperCase() + ' 归属网络' }, btns)
				])
			]);
		});

		this.lanPortsGrid.replaceChildren.apply(this.lanPortsGrid, rows);
	},

	handleSetLanPort: function(port, bridge) {
		var self = this;
		this.lanPortBusy[port] = true;
		this.renderLanPorts();

		return callSetLanPort(port, bridge).then(function(res) {
			if (res && res.status && res.status.ok)
				self.state = res.status;
			if (!res || !res.ok) {
				self.pushNotice('error', (res && res.error) || ('切换网口 ' + port.toUpperCase() + ' 归属失败'));
				return;
			}
			var label = (bridge === 'br-l3') ? '专网锁定 L3（br-l3 / 192.168.10.x）' : '普通局域网（br-lan / 192.168.1.x）';
			self.pushNotice('info', '已将有线网口 ' + port.toUpperCase() + ' 划入「' + label + '」。如该口已接设备/二级路由，请重新插拔网线或重新获取 DHCP。');
		}).catch(function(err) {
			self.pushNotice('error', '切换网口归属请求失败：' + ((err && err.message) || String(err)));
		}).finally(function() {
			delete self.lanPortBusy[port];
			self.renderAll();
		});
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
