'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

var callStatus = rpc.declare({
	object: 'luci.ssh_guard',
	method: 'status',
	expect: { '': {} }
});

var callApply = rpc.declare({
	object: 'luci.ssh_guard',
	method: 'apply',
	params: [ 'payload' ],
	expect: { '': {} }
});

var MAX_TARGETS = 256;
var MAX_LABEL = 64;
var BUSY_STATES = [ 'queued', 'pending', 'running', 'applying', 'preparing', 'staged' ];
var SUCCESS_STATES = [ 'success', 'succeeded', 'completed', 'complete', 'done', 'applied' ];
var FAILED_STATES = [ 'failed', 'failure', 'error' ];

function text(value, fallback) {
	return typeof value === 'string' && value.length ? value : fallback;
}

function isInteger(value) {
	return typeof value === 'number' && isFinite(value) && Math.floor(value) === value && value >= 0;
}

function targetsFromStatus(value) {
	if (!Array.isArray(value))
		return null;

	var result = [];
	for (var i = 0; i < value.length; i++) {
		var row = value[i];
		if (!row || typeof row.id !== 'string' || typeof row.ip !== 'string' || typeof row.label !== 'string')
			return null;
		result.push({ id: row.id, ip: row.ip, label: row.label });
	}
	return result;
}

function cloneTargets(rows) {
	return rows.map(function(row) {
		return { id: row.id, ip: row.ip, label: row.label };
	});
}

function sameTargets(a, b) {
	function byContent(rows) {
		return rows.map(function(row) {
			return { ip: row.ip, label: row.label };
		}).sort(function(left, right) {
			return left.ip < right.ip ? -1 : left.ip > right.ip ? 1 : 0;
		});
	}
	return JSON.stringify(byContent(a)) === JSON.stringify(byContent(b));
}

function publicIPv4(value) {
	if (!/^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/.test(value))
		return false;

	var p = value.split('.').map(Number);
	if (p.some(function(n) { return n > 255; }))
		return false;

	/* Keep client validation conservative; the backend validates again. */
	if (p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 ||
		(p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
		(p[0] === 169 && p[1] === 254) ||
		(p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
		(p[0] === 192 && p[1] === 168) ||
		(p[0] === 192 && p[1] === 0 && (p[2] === 0 || p[2] === 2)) ||
		(p[0] === 192 && p[1] === 88 && p[2] === 99) ||
		(p[0] === 198 && (p[1] === 18 || p[1] === 19)) ||
		(p[0] === 198 && p[1] === 51 && p[2] === 100) ||
		(p[0] === 203 && p[1] === 0 && p[2] === 113))
		return false;

	return true;
}

function statusValue(value, positive, negative) {
	if (value === true)
		return positive;
	if (value === false)
		return negative;
	return '未知';
}

function jobState(job) {
	return job && typeof job.state === 'string' ? job.state.toLowerCase() : '';
}

function jobIsBusy(job) {
	return BUSY_STATES.indexOf(jobState(job)) !== -1;
}

function formatTime(value) {
	if (!isInteger(value) || value === 0)
		return '尚未收到客户端报告';
	return new Date(value * 1000).toLocaleString();
}

/* LuCI E() treats a scalar child as HTML, and array strings as text. */
function lineIcon(name) {
	var paths = {
		target: '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01"/>',
		shield: '<path d="M12 3 4 6v6c0 4 3.8 7.4 8 9 4.2-1.6 8-5 8-9V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
		clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
		plus: '<path d="M12 5v14M5 12h14"/>',
		reload: '<path d="M20 6v5h-5M19.2 10a7.5 7.5 0 1 0 .2 4"/>'
	};
	return E('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>');
}

function title(icon, caption) {
	return E('h2', { 'class': 'sg-title' }, [ lineIcon(icon), caption ]);
}

function stateRow(label, value, tone) {
	return E('div', { 'class': 'sg-status-row' }, [
		E('dt', {}, [ label ]), E('dd', { 'class': 'sg-state sg-' + tone }, [ value ])
	]);
}

function changed(node, values) {
	var key = JSON.stringify(values);
	if (node.sgRenderKey === key)
		return false;
	node.sgRenderKey = key;
	return true;
}

return view.extend({
	load: function() {
		return callStatus().then(function(status) {
			return { status: status };
		}).catch(function() {
			return { error: '无法读取保护状态。请检查管理服务是否正常，然后重试。' };
		});
	},

	render: function(data) {
		this.status = {};
		this.applied = [];
		this.draft = [];
		this.baseVersion = null;
		this.dirty = false;
		this.submitting = false;
		this.readError = data.error || '';
		this.pendingJob = null;
		this.pendingTargets = null;
		this.versionConflict = false;
		this.initialized = false;

		this.healthBox = E('div', { 'class': 'sg-health' });
		this.jobBox = E('div', { 'class': 'sg-job', 'aria-live': 'polite' });
		this.noticeBox = E('div', { 'class': 'sg-notices', 'aria-live': 'polite' });
		this.tableBox = E('div', { 'class': 'sg-list' });
		this.targetCount = E('span', { 'class': 'sg-count' });
		this.draftHint = E('span', { 'class': 'sg-draft', 'aria-live': 'polite' });
		this.addButton = E('button', {
			'type': 'button', 'class': 'sg-btn sg-add',
			'click': ui.createHandlerFn(this, this.editTarget, null)
		}, [ lineIcon('plus'), '添加目标' ]);
		this.reloadButton = E('button', {
			'type': 'button', 'class': 'sg-btn',
			'click': ui.createHandlerFn(this, this.reloadTargets)
		}, [ lineIcon('reload'), '重新读取' ]);
		this.applyButton = E('button', {
			'type': 'button', 'class': 'sg-btn sg-primary',
			'click': ui.createHandlerFn(this, this.confirmApply)
		}, '保存并应用');

		var page = E('div', { 'class': 'sg-page' }, [
			E('link', { rel: 'stylesheet', href: L.resource('ssh-guard/targets.css') + '?v=4' }),
			E('div', { 'class': 'sg-head' }, [
				E('h1', {}, '受保护 SSH 目标'),
				E('p', {}, '为指定公网 IPv4 强制使用代理，阻止目标的所有端口和协议直接从 WAN 发出。')
			]),
			this.noticeBox,
			E('div', { 'class': 'sg-columns' }, [
				E('div', { 'class': 'sg-work' }, [
					E('section', { 'class': 'sg-card sg-targets', 'aria-label': '目标列表' }, [
						E('div', { 'class': 'sg-bar' }, [
							E('div', { 'class': 'sg-heading' }, [ title('target', '目标列表'), this.targetCount ]),
							this.addButton
						]),
						this.tableBox,
						E('div', { 'class': 'sg-apply' }, [
							this.draftHint,
							E('div', { 'class': 'sg-actions' }, [ this.reloadButton, this.applyButton ])
						])
					]),
					E('details', { 'class': 'sg-guide' }, [
						E('summary', {}, '保护范围与使用说明'),
						E('p', {}, '在 HOME 上，列表目标使用 SSH 代理规则，独立防火墙负责拦截直连。代理更新、停止或异常时，受保护的目标应连接失败。HOME-STRICT 使用全量代理与断线封锁。'),
						E('p', {}, '公网上的服务器 IP 改变时，请编辑对应目标。更换 OpenClash 订阅时，已有目标仍有效。SSH 使用非 22 端口也在保护范围内。'),
						E('p', {}, '添加、编辑和删除会先写入本页草稿。「保存并应用」更新路由器上的目标名单。代理节点、账号、密钥和 SSH 端口由各自的配置管理。')
					])
				]),
				E('aside', { 'class': 'sg-side', 'aria-label': '保护与应用状态' }, [
					E('section', { 'class': 'sg-card' }, [
						E('div', { 'class': 'sg-bar' }, title('shield', '当前保护状态')),
						this.healthBox
					]),
					this.jobBox
				])
			])
		]);

		if (data.status)
			this.acceptStatus(data.status);
		this.refresh();
		poll.add(L.bind(this.pollStatus, this), 3);
		return page;
	},

	acceptStatus: function(status) {
		if (!status || typeof status !== 'object' || Array.isArray(status)) {
			this.readError = '保护服务返回了无效状态，当前状态未知。';
			return;
		}

		this.status = status;
		this.readError = '';
		var targets = targetsFromStatus(status.targets);
		if (!isInteger(status.version) || targets === null) {
			this.readError = '目标列表或版本信息不完整，暂时无法编辑。';
			return;
		}

		this.applied = cloneTargets(targets);
		if (!this.initialized || (!this.dirty && !this.pendingJob && !this.submitting)) {
			this.draft = cloneTargets(targets);
			this.baseVersion = status.version;
			this.initialized = true;
			this.versionConflict = false;
		}
		else if (this.dirty && !this.pendingJob && status.version !== this.baseVersion) {
			if (sameTargets(this.draft, targets)) {
				this.baseVersion = status.version;
				this.dirty = false;
				this.versionConflict = false;
			}
			else {
				this.versionConflict = true;
			}
		}

		if (this.pendingJob) {
			var observed = status.job || {};
			if (observed.id === this.pendingJob.id) {
				this.pendingJob = observed;
				if (SUCCESS_STATES.indexOf(jobState(observed)) !== -1) {
					if (sameTargets(targets, this.pendingTargets || [])) {
						this.draft = cloneTargets(targets);
						this.baseVersion = status.version;
						this.dirty = false;
						this.versionConflict = false;
						this.pendingJob = null;
						this.pendingTargets = null;
					}
					else {
						this.readError = '任务报告完成，但目标列表尚未匹配。请重新读取核实；当前不显示为应用成功。';
					}
				}
				else if (FAILED_STATES.indexOf(jobState(observed)) !== -1) {
					this.pendingJob = null;
					this.pendingTargets = null;
					this.versionConflict = status.version !== this.baseVersion;
				}
			}
		}
	},

	pollStatus: function() {
		return callStatus().then(L.bind(function(status) {
			this.acceptStatus(status);
			this.refresh();
		}, this)).catch(L.bind(function() {
			this.readError = '暂时无法连接保护服务。以下状态是上次读取结果，请勿据此判断保护已经生效。';
			this.refresh();
		}, this));
	},

	refresh: function() {
		this.renderNotices();
		this.renderHealth();
		this.renderJob();
		this.renderTargets();
		var locked = !this.initialized || !!this.readError || this.submitting || !!this.pendingJob || jobIsBusy(this.status.job);
		this.addButton.disabled = locked || this.draft.length >= MAX_TARGETS;
		this.reloadButton.disabled = this.submitting || !!this.pendingJob || jobIsBusy(this.status.job);
		this.applyButton.disabled = locked || !this.dirty || this.versionConflict;
		var hint = this.dirty ? '有未应用的更改' : '已应用版本 ' + (isInteger(this.baseVersion) ? this.baseVersion : '未知');
		if (this.draftHint.textContent !== hint)
			this.draftHint.textContent = hint;
		this.draftHint.className = this.dirty ? 'sg-draft sg-unsaved' : 'sg-draft';
	},

	renderNotices: function() {
		if (!changed(this.noticeBox, [ this.readError, this.versionConflict ]))
			return;
		var notices = [];
		if (this.readError)
			notices.push(E('div', { 'class': 'sg-notice' }, [ this.readError ]));
		if (this.versionConflict)
			notices.push(E('div', { 'class': 'sg-notice' },
				'目标列表已在其它位置更新。请先点击“重新读取”，检查新列表后再修改；当前草稿不会覆盖较新版本。'));
		this.noticeBox.replaceChildren.apply(this.noticeBox, notices);
	},

	renderHealth: function() {
		var health = this.status.health || {};
		var client = this.status.client || {};
		var version = this.status.version;
		var manual = client.mode === 'manual' && client.state === 'manual';
		var age = Date.now() / 1000 - client.last_seen;
		var recent = isInteger(client.last_seen) && client.last_seen > 0 && age >= 0 && age <= 180;
		if (!changed(this.healthBox, [ health, manual ? 'manual' : [ client, version, recent ], !!this.readError ]))
			return;

		function rule(label, active, positive) {
			return stateRow(label, statusValue(active, positive, '待检查'), active === true ? 'good' : active === false ? 'warn' : 'neutral');
		}
		var router = E('dl', { 'class': 'sg-rules' }, [
			rule('独立防火墙', health.firewall, '保护已加载'),
			rule('HOME 代理规则', health.home, '已加载'),
			rule('HOME-STRICT 规则', health.strict, '已加载')
		]);
		if (manual) {
			this.healthBox.replaceChildren(router, E('div', { 'class': 'sg-client' }, [
				E('h3', {}, 'Mac 本机 SSH 保护为手动模式'),
				E('p', {}, '路由器不监测 Mac 当前状态。请在 Mac 开启或暂停保护，更改目标后手动更新本机名单。')
			]));
			return;
		}
		var synchronized = isInteger(version) && client.version === version &&
			client.pf_version === version && client.ssh_version === version;
		var paused = recent && client.state === 'paused' && client.pf_version === 0 &&
			isInteger(client.version) && client.version > 0 && client.version <= version &&
			isInteger(client.ssh_version) && client.ssh_version <= client.version;
		var clientState = '未知';
		if (typeof client.state === 'string') {
			if (client.state === 'not_installed' || client.state === 'unregistered')
				clientState = '尚未连接同步组件';
			else if (client.state === 'failed' || client.state === 'error')
				clientState = 'Mac 同步失败，请检查本机同步组件';
			else if (paused)
				clientState = 'Mac 本机 SSH 拦截已暂停';
			else if (client.state === 'offline' || (client.last_seen > 0 && !recent))
				clientState = 'Mac 离线或报告已过期，保护状态待确认';
			else if (synchronized && recent && [ 'ok', 'synced', 'success', 'ready', 'applied' ].indexOf(client.state) !== -1)
				clientState = 'Mac 已同步当前版本';
			else if (client.last_seen === 0 || !recent)
				clientState = 'Mac 待同步：尚无近期报告';
			else
				clientState = 'Mac 待同步当前版本';
		}
		var sshState = !recent ? '尚无近期报告，状态待确认' :
			client.ssh_version === version ? 'SSH 配置已同步当前版本' : 'SSH 配置待同步当前版本';

		var clientContent = [ E('h3', {}, 'Mac 本机保护'), E('p', {}, [ clientState ]) ];
		if (paused)
			clientContent.push(E('p', { 'class': 'sg-notice', 'role': 'status' },
				'Mac 本机 SSH 拦截已暂停。路由器保护继续生效；离开家庭网络前，请在 Mac 恢复本机保护。SSH 名单同步与本机拦截分别显示。'));
		clientContent.push(E('dl', { 'class': 'sg-client-info' }, [
			E('div', {}, [ E('dt', {}, 'SSH 配置'), E('dd', {}, [ sshState ]) ]),
			E('div', {}, [ E('dt', {}, 'Mac 最近报告'), E('dd', {}, [ formatTime(client.last_seen) ]) ])
		]));
		this.healthBox.replaceChildren(router, E('div', { 'class': 'sg-client' }, clientContent));
	},

	renderJob: function() {
		var job = this.pendingJob || this.status.job || {};
		var state = jobState(job);
		var headline = '';
		var message = text(job.message, '');
		var tone = 'neutral';
		var manual = this.status.client && this.status.client.mode === 'manual' && this.status.client.state === 'manual';
		if (!changed(this.jobBox, [ job, this.submitting, !!this.pendingJob, manual ]))
			return;

		if (this.submitting || jobIsBusy(job))
			headline = '正在应用，暂时不能修改目标。';
		else if (FAILED_STATES.indexOf(state) !== -1) {
			headline = '应用未完成，请检查错误后重试。';
			tone = 'warn';
		}
		else if (SUCCESS_STATES.indexOf(state) !== -1 && !this.pendingJob) {
			headline = '路由器配置已应用';
			tone = 'good';
			if (manual && (message === '路由器配置已应用；Mac 白名单同步状态见下方。' || message === '路由器配置已应用；Mac 目标名单请在本机手动更新。'))
				message = 'Mac 目标名单请在本机手动更新。';
		}
		else if (state && state !== 'idle') {
			headline = '任务状态未知，请重新读取核实。';
			tone = 'warn';
		}

		if (!headline) {
			this.jobBox.replaceChildren();
			return;
		}
		var content = [
			E('div', { 'class': 'sg-job-title' }, [ lineIcon('clock'), '最近一次应用' ]),
			E('p', { 'class': 'sg-state sg-' + tone }, [ headline ])
		];
		if (message && message !== headline)
			content.push(E('p', { 'class': 'sg-job-detail' }, [ message ]));
		if (typeof job.stage === 'string' && job.stage)
			content.push(E('small', {}, [ '阶段 · ', job.stage ]));
		if (typeof job.error === 'string' && job.error)
			content.push(E('p', { 'class': 'sg-notice' }, [ '错误：', job.error ]));
		this.jobBox.replaceChildren(E('div', { 'class': 'sg-card sg-job-card' }, content));
	},

	renderTargets: function() {
		var locked = !this.initialized || !!this.readError || this.submitting || !!this.pendingJob || jobIsBusy(this.status.job);
		if (!changed(this.tableBox, [ this.draft, locked, this.initialized ]))
			return;
		this.targetCount.textContent = this.initialized ? String(this.draft.length) : '—';
		if (!this.draft.length) {
			this.tableBox.replaceChildren(E('p', { 'class': 'sg-empty' }, this.initialized ? '暂无目标，可使用「添加目标」建立清单。' : '目标列表尚未读取。'));
			return;
		}

		var rows = this.draft.map(L.bind(function(row, index) {
			var edit = E('button', {
				'type': 'button', 'class': 'sg-btn sg-small', 'aria-label': '编辑 ' + (row.label || row.ip),
				'click': ui.createHandlerFn(this, this.editTarget, index)
			}, '编辑');
			var remove = E('button', {
				'type': 'button', 'class': 'sg-btn sg-small sg-remove', 'aria-label': '删除 ' + (row.label || row.ip),
				'click': ui.createHandlerFn(this, this.confirmDelete, index)
			}, '删除');
			edit.disabled = locked;
			remove.disabled = locked;
			return E('li', { 'class': 'sg-row' }, [
				E('div', { 'class': 'sg-server' }, [
					E('strong', {}, [ row.label || '未命名' ]),
					E('code', {}, [ row.ip ])
				]),
				E('div', { 'class': 'sg-actions' }, [ edit, remove ])
			]);
		}, this));
		this.tableBox.replaceChildren(E('ul', { 'aria-label': '受保护的公网 IPv4' }, rows));
	},

	markDraft: function() {
		this.dirty = !sameTargets(this.draft, this.applied);
		this.versionConflict = this.dirty && this.baseVersion !== this.status.version;
		this.refresh();
	},

	editTarget: function(index) {
		var draft = cloneTargets(this.draft);
		var baseVersion = this.baseVersion;
		var existing = index !== null && isInteger(index) ? draft[index] : null;
		if (!existing && this.draft.length >= MAX_TARGETS)
			return;
		var label = E('input', { 'id': 'sg-target-name', 'class': 'cbi-input-text', 'type': 'text', 'maxlength': String(MAX_LABEL), 'value': existing ? existing.label : '', 'placeholder': '例如：工作服务器', 'autocomplete': 'off' });
		var ip = E('input', { 'id': 'sg-target-ip', 'class': 'cbi-input-text', 'type': 'text', 'inputmode': 'decimal', 'maxlength': '15', 'value': existing ? existing.ip : '', 'placeholder': '填写服务器的公网 IPv4', 'autocomplete': 'off', 'spellcheck': 'false' });
		var error = E('div', { 'class': 'sg-notice', 'style': 'display:none', 'role': 'alert' });
		var save = L.bind(function() {
			var value = ip.value.trim();
			var name = label.value.trim();
			var errorText = '';
			if (!publicIPv4(value))
				errorText = '请输入单个公网 IPv4。不能使用域名、IPv6、IP 段、端口、私有或保留地址。';
			else if (name.length > MAX_LABEL || /[\x00-\x1f\x7f]/.test(name))
				errorText = '名称最多 64 个字符，且不能含换行或控制字符。';
			else if (draft.some(function(row, rowIndex) { return rowIndex !== index && row.ip === value; }))
				errorText = '此 IPv4 已在目标列表中，请编辑已有条目。';
			if (errorText) {
				error.textContent = errorText;
				error.style.display = '';
				return;
			}
			var row = { id: existing ? existing.id : 'ssh_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10), ip: value, label: name };
			if (existing)
				draft[index] = row;
			else
				draft.push(row);
			ui.hideModal();
			this.draft = draft;
			this.baseVersion = baseVersion;
			this.markDraft();
		}, this);

		ui.showModal(existing ? '编辑 SSH 目标' : '添加 SSH 目标', [
			E('p', {}, '此处按服务器 IP 保护所有端口，不需要填写 SSH 端口。名称仅用于识别。'),
			E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title', 'for': 'sg-target-name' }, '名称（可选）'), E('div', { 'class': 'cbi-value-field' }, label) ]),
			E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title', 'for': 'sg-target-ip' }, '公网 IPv4'), E('div', { 'class': 'cbi-value-field' }, ip) ]),
			error,
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, '取消'), ' ',
				E('button', { 'class': 'cbi-button cbi-button-positive', 'click': save }, '保存到草稿')
			])
		], 'sg-modal');
		ip.focus();
	},

	confirmDelete: function(index) {
		var draft = cloneTargets(this.draft);
		var baseVersion = this.baseVersion;
		var row = draft[index];
		if (!row)
			return;
		ui.showModal('从受保护目标中移除？', [
			E('p', {}, [ '目标：', E('strong', {}, [ row.label || row.ip ]), '（', E('code', {}, [ row.ip ]), '）' ]),
			E('p', {}, '应用成功后，此 IP 在 HOME 的强制代理和防直连保护将解除，其流量可能按其它规则直接访问。'),
			E('p', {}, '点击下方按钮只修改草稿；仍需“保存并应用”才会生效。'),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, '取消'), ' ',
				E('button', { 'class': 'cbi-button cbi-button-negative', 'click': L.bind(function() {
					draft.splice(index, 1);
					this.draft = draft;
					this.baseVersion = baseVersion;
					ui.hideModal();
					this.markDraft();
				}, this) }, '从草稿移除')
			])
		], 'sg-modal');
	},

	confirmApply: function() {
		if (!this.dirty || this.submitting || this.pendingJob || this.versionConflict || this.readError)
			return;
		var removed = this.applied.filter(L.bind(function(row) {
			return !this.draft.some(function(next) { return next.ip === row.ip; });
		}, this));
		if (!removed.length)
			return this.applyTargets(false);

		ui.showModal('确认解除以下 IP 的 HOME 保护', [
			E('p', {}, '本次删除或替换了以下目标 IP。应用成功后，这些 IP 将不再受 HOME 的强制代理与防直连规则保护，连接可能走直连。'),
			E('ul', {}, removed.map(function(row) {
				return E('li', {}, [ E('code', {}, [ row.ip ]), row.label ? ' — ' + row.label : '' ]);
			})),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, '返回检查'), ' ',
				E('button', { 'class': 'cbi-button cbi-button-negative', 'click': L.bind(function() {
					ui.hideModal();
					return this.applyTargets(true);
				}, this) }, '确认解除并应用')
			])
		], 'sg-modal');
	},

	applyTargets: function(confirmRemovals) {
		this.submitting = true;
		this.refresh();
		var requested = cloneTargets(this.draft);
		var payloadTargets = requested.map(L.bind(function(row) {
			var target = { ip: row.ip, label: row.label };
			if (this.applied.some(function(applied) { return applied.id === row.id; }))
				target.id = row.id;
			return target;
		}, this));
		return callApply(JSON.stringify({ base_version: this.baseVersion, targets: payloadTargets, confirm_removals: confirmRemovals === true })).then(L.bind(function(response) {
			if (response && (response.error === 'version_conflict' || response.code === 'version_conflict' || response.code === 'VERSION_CONFLICT')) {
				this.versionConflict = true;
				ui.addNotification(null, E('p', {}, '目标版本已更新，请重新读取后再修改。'), 'warning');
				return;
			}
			if (response && response.error) {
				ui.addNotification(null, E('p', {}, [ text(response.message, '保护服务拒绝了本次请求，请检查目标和保护状态后重试。') ]), 'warning');
				return;
			}
			var job = response && (response.job || response);
			if (!job || typeof job.id !== 'string' || !job.id || typeof job.state !== 'string')
				throw new Error('invalid_job');
			this.pendingJob = job;
			this.pendingTargets = requested;
			if (FAILED_STATES.indexOf(jobState(job)) !== -1) {
				this.status.job = job;
				this.pendingJob = null;
				this.pendingTargets = null;
			}
		}, this)).catch(function() {
			ui.addNotification(null, E('p', {}, '未能确认应用请求已受理。请重新读取状态，避免重复提交；已有防直连保护不会因本页请求失败而主动移除。'), 'warning');
		}).then(L.bind(function() {
			this.submitting = false;
			return this.pollStatus();
		}, this));
	},

	reloadTargets: function() {
		var reload = L.bind(function() {
			return callStatus().then(L.bind(function(status) {
				this.dirty = false;
				this.initialized = false;
				this.versionConflict = false;
				this.acceptStatus(status);
				this.refresh();
			}, this)).catch(L.bind(function() {
				this.readError = '重新读取失败，当前草稿仍保留。请稍后重试。';
				this.refresh();
			}, this));
		}, this);
		if (!this.dirty)
			return reload();
		ui.showModal('丢弃未应用的更改？', [
			E('p', {}, '重新读取会用路由器当前已应用列表替换本页草稿。'),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, '保留草稿'), ' ',
				E('button', { 'class': 'cbi-button cbi-button-negative', 'click': function() { ui.hideModal(); return reload(); } }, '丢弃并重新读取')
			])
		], 'sg-modal');
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
