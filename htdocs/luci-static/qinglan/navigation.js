/* SPDX-License-Identifier: GPL-2.0-or-later */
const ui = await L.require('ui');
const zh = /^zh\b/i.test(document.documentElement.lang.replace(/_/g, '-'));
const local = (cn, en) => zh ? cn : _(en);

// Logical Sidebar Architecture:
// - Pinned top Home entry: 状态总览 (always visible, never buried in collapsible groups)
// 1. 应用与服务 (Real installed services — exact original names, expanded by default)
// 2. 网络配置 (WAN/PPPoE, Wi-Fi, DHCP, DNS, Firewall, Routes, Diagnostics)
// 3. 状态监控 (Dedicated monitoring group)
// 4. 系统管理 (Settings, Admin/SSH, Startup, Crontab, Software, Backup/Flash, Reboot)
const groups = [
	{ key: 'workspace', title: local('应用与服务', 'Apps & Services') },
	{ key: 'network', title: local('网络配置', 'Network') },
	{ key: 'monitor', title: local('状态监控', 'Monitoring') },
	{ key: 'system', title: local('系统管理', 'System') },
	{ key: 'other', title: local('其他功能', 'Other') }
];

// [group, rank, icon, zhTitle, enTitle, aliases]
const preferred = {
	// Pinned Home
	'admin/status/overview': ['home', 0, 'layout-dashboard', '状态总览', 'Overview', '首页 概览 公网 ip 网速 端口 拓扑'],

	// 1. 应用与服务（保留全部真实已安装服务原名，图标严格区分）
	'admin/services/l3_tunnel': ['workspace', 1, 'layers', 'L3 透明隧道', 'L3 Tunnel', 'l3 隧道 分流 wireguard 直连 设备'],
	'admin/services/openclash': ['workspace', 2, 'route', 'OpenClash', 'OpenClash', 'clash 代理 科学 节点 规则 mihomo'],
	'admin/services/oaf': ['workspace', 3, 'sliders-horizontal', '应用管控 · OAF', 'App control · OAF', 'oaf 管控 电视 限速 上网时间 儿童 防沉迷'],
	'admin/services/ssh_guard': ['workspace', 4, 'lock-keyhole', '受保护 SSH 目标', 'Protected SSH', 'ssh 保护 隧道 防直连'],
	'admin/services/strict_follow': ['workspace', 5, 'cable', '严格代理联动', 'Strict Follow', '严格 代理 联动'],

	// 2. 网络配置（精炼短名，清晰语义图标）
	'admin/network/network': ['network', 0, 'ethernet-port', '宽带与接口', 'WAN & Interfaces', 'pppoe 拨号 宽带 账号 密码 光猫 wan lan 接口 网口'],
	'admin/network/wireless': ['network', 1, 'wifi', '无线 Wi-Fi', 'Wireless', 'wifi 无线 密码 ssid 5g 2.4g'],
	'admin/network/dhcp': ['network', 2, 'monitor-smartphone', 'DHCP 分配', 'DHCP', 'dhcp dnsmasq odhcpd 静态ip 固定ip 租约'],
	'admin/network/dns': ['network', 3, 'globe', 'DNS 解析', 'DNS', 'dns 域名 解析 上游 转发 hosts'],
	'admin/network/firewall': ['network', 4, 'shield-check', '防火墙', 'Firewall', '防火墙 端口转发 nat 规则 区域'],
	'admin/network/routes': ['network', 5, 'network', '静态路由', 'Static Routes', '静态路由 路由规则'],
	'admin/network/diagnostics': ['network', 6, 'terminal', '网络诊断', 'Diagnostics', 'ping traceroute nslookup 诊断 测速'],
	'admin/network/sqm': ['network', 7, 'sliders-horizontal', '智能队列 (SQM)', 'SQM QoS', 'sqm qos 限速 流控'],

	// 3. 状态监控（独立分组）
	'admin/status/realtime': ['monitor', 0, 'chart-no-axes-combined', '实时监控', 'Realtime Graphs', '带宽 流量 负载 曲线 连接数'],
	'admin/status/routesj': ['monitor', 1, 'route', '路由表', 'Routing Status', '路由表 邻居 arp 默认网关'],
	'admin/status/routes': ['monitor', 1, 'route', '路由表', 'Routing Status', '路由表 邻居 arp'],
	'admin/status/nftables': ['monitor', 2, 'shield-check', '防火墙规则', 'Firewall Rules', 'nftables 防火墙 状态 规则链'],
	'admin/status/iptables': ['monitor', 2, 'shield-check', '防火墙规则', 'Firewall Rules', 'iptables 防火墙'],
	'admin/status/logs': ['monitor', 3, 'list', '系统日志', 'System Log', '日志 syslog dmesg 内核日志'],
	'admin/status/processes': ['monitor', 4, 'activity', '系统进程', 'Processes', '进程 cpu 内存 占用'],
	'admin/status/channel_analysis': ['monitor', 5, 'radio-tower', '信道分析', 'Channel Analysis', '信道 干扰 扫描 wifi'],

	// 4. 系统管理
	'admin/system/system': ['system', 0, 'settings', '系统设置', 'System Settings', '主机名 时区 时间 ntp 语言 界面'],
	'admin/system/admin': ['system', 1, 'lock-keyhole', '密码与 SSH', 'Admin & SSH', '密码 root ssh dropbear 密钥 uhttpd'],
	'admin/system/startup': ['system', 2, 'server', '启动项', 'Startup', '启动项 开机自启 服务 脚本'],
	'admin/system/crontab': ['system', 3, 'file-clock', '计划任务', 'Scheduled Tasks', 'cron 定时 计划任务'],
	'admin/system/package-manager': ['system', 4, 'package', '软件包', 'Software', '软件包 apk opkg 插件 安装'],
	'admin/system/opkg': ['system', 4, 'package', '软件包', 'Software', '软件包 opkg 插件'],
	'admin/system/flash': ['system', 5, 'archive-restore', '备份与升级', 'Backup & Flash', '备份 还原 恢复出厂 刷机 固件 升级'],
	'admin/system/backup': ['system', 5, 'archive-restore', '备份与升级', 'Backup & Flash', '备份 刷机 固件'],
	'admin/system/attendedsysupgrade': ['system', 6, 'archive-restore', '在线固件升级', 'Attended Sysupgrade', '在线升级 云编译 固件 asu sysupgrade'],
	'admin/system/reboot': ['system', 7, 'power', '重启设备', 'Reboot', '重启 关机']
};

function element(tag, cls, text) {
	const node = document.createElement(tag);
	if (cls) node.className = cls;
	if (text) node.textContent = text;
	return node;
}

function glyph(name) {
	const ns = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(ns, 'svg');
	for (const [key, value] of Object.entries({
		class: 'ql-icon', 'aria-hidden': 'true', focusable: 'false', width: 17, height: 17,
		viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.65,
		'stroke-linecap': 'round', 'stroke-linejoin': 'round'
	})) svg.setAttribute(key, value);
	const use = document.createElementNS(ns, 'use');
	use.setAttribute('href', L.media('icons.svg') + '#' + name);
	svg.append(use);
	return svg;
}

function groupFor(path) {
	const section = path.split('/')[1];
	return ({
		status: 'monitor',
		statistics: 'monitor',
		network: 'network',
		vpn: 'network',
		services: 'workspace',
		nas: 'workspace',
		system: 'system'
	})[section] || 'other';
}

function collect(mode) {
	const pages = [];
	const current = Array.isArray(L.env.dispatchpath) ? L.env.dispatchpath.join('/') : '';
	const requested = (L.env.requestpath || []).join('/');
	const matches = path => [current, requested].some(p => p === path || p.startsWith(path + '/'));

	function visit(node, path, ancestors, menuLevel, inherited, source = node) {
		const setting = preferred[path];
		const nativeTitle = _(node.title);
		let title = setting?.[3] ? local(setting[3], setting[4]) : nativeTitle;
		if (path === 'admin/network/dhcp' && !mode.children.network?.children?.dns?.satisfied)
			title = nativeTitle;
		const group = setting?.[0] || inherited || groupFor(path);
		const page = {
			path,
			title,
			nativeTitle,
			aliases: setting?.[5] || '',
			parents: ancestors.map(p => p.title),
			group,
			icon: setting?.[2] || ({
				workspace: 'blocks',
				network: 'network',
				monitor: 'activity',
				system: 'settings',
				other: 'panels-top-left'
			})[group],
			rank: setting?.[1] ?? 50,
			sidebar: menuLevel || !!setting,
			active: matches(path)
		};
		pages.push(page);
		const branch = source.children ? source : node;
		if (ancestors.some(p => branch.children && p.children === branch.children)) return;
		const next = ancestors.concat({ title, children: branch.children });
		for (const child of ui.menu.getChildren(branch))
			visit(child, path + '/' + child.name, next, false, group, branch.children[child.name]);
	}

	for (const section of ui.menu.getChildren(mode)) {
		const path = mode.name + '/' + section.name;
		const children = ui.menu.getChildren(section);
		if (children.length) {
			for (const node of children)
				visit(node, path + '/' + node.name, [{ title: _(section.title), children: section.children }], true, null, section.children[node.name]);
			if (section.action && !['firstchild', 'alias'].includes(section.action.type))
				visit(section, path, [], true, null);
		} else {
			visit(section, path, [], true, null);
		}
	}
	return [...new Map(pages.map(page => [page.path, page])).values()];
}

function anchor(page, active, result = false) {
	const a = element('a', 'ql-link');
	a.href = L.url(...page.path.split('/'));
	a.dataset.qlPath = page.path;
	if (page === active) a.setAttribute('aria-current', 'page');
	const name = element('span', 'ql-label', page.title);
	a.append(glyph(page.icon), name);
	if (result && page.parents.length) {
		a.title = [...page.parents, page.title].join(' / ');
		if (page.parents.length > 1) name.append(element('small', 'ql-path-hint', page.parents.slice(1).join(' / ')));
	}
	return a;
}

function bindDrawer(sidebar, search) {
	const toggle = document.querySelector('.showSide'), scrim = document.querySelector('.darkMask');
	if (!toggle || !scrim) return;
	toggle.replaceChildren(glyph('menu'));
	const narrow = matchMedia('(max-width: 768px)');
	const root = document.documentElement;
	const setOpen = (open, restore = false) => {
		root.classList.toggle('ql-menu-open', open);
		toggle.setAttribute('aria-expanded', String(open));
		sidebar.inert = narrow.matches && !open;
		if (!open && restore) toggle.focus();
	};
	setOpen(false);
	toggle.addEventListener('click', () => setOpen(!root.classList.contains('ql-menu-open'), true));
	scrim.addEventListener('click', () => setOpen(false, true));
	narrow.addEventListener('change', () => setOpen(false));
	document.addEventListener('keydown', event => {
		const typing = event.target.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]');
		if (event.key === '/' && !typing && !event.ctrlKey && !event.altKey && !event.metaKey && !document.querySelector('.modal-overlay-active')) {
			event.preventDefault();
			if (narrow.matches) setOpen(true);
			else search.focus();
		} else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			if (narrow.matches) setOpen(true);
			else search.focus();
		} else if (root.classList.contains('ql-menu-open')) {
			if (event.key === 'Escape') { event.preventDefault(); setOpen(false, true); }
		}
	});
}

function renderSidebar(mode) {
	const host = document.getElementById('mainmenu');
	if (!host) return;
	const nav = element('nav', 'ql-navigation');
	nav.setAttribute('aria-label', local('功能菜单', 'Main navigation'));
	const search = element('label', 'ql-search');
	const input = element('input');
	input.type = 'search';
	input.name = 'ql_nav_filter';
	input.autocomplete = 'off';
	input.spellcheck = false;
	input.autofocus = false;
	input.setAttribute('data-lpignore', 'true');
	input.setAttribute('data-1p-ignore', 'true');
	input.placeholder = local('搜索功能或设置', 'Search pages');
	input.setAttribute('aria-label', input.placeholder);
	const shortcut = element('kbd', '', '/');
	shortcut.setAttribute('aria-hidden', 'true');
	search.append(glyph('search'), input, shortcut);
	const list = element('div', 'ql-menu-groups');
	const homeSlot = element('div', 'ql-home-slot');
	nav.append(search, homeSlot, list);

	const pages = collect(mode);
	const sidebarPages = pages.filter(p => p.sidebar);
	const closest = items => items.filter(p => p.active).sort((a, b) => b.path.length - a.path.length)[0];
	const current = closest(pages);
	const currentInSidebar = closest(sidebarPages);
	const homePage = sidebarPages.find(p => p.path === 'admin/status/overview');
	const logout = sidebarPages.find(p => p.path === 'admin/logout');
	if (homePage) {
		homeSlot.append(anchor(homePage, currentInSidebar));
	} else {
		homeSlot.hidden = true;
	}

	// Expose discovered services for Overview so it always reflects the user's real installed plugins
	const services = sidebarPages
		.filter(p => p.path.startsWith('admin/services/'))
		.sort((a, b) => a.rank - b.rank)
		.map(p => ({ path: p.path, title: p.title, url: L.url(...p.path.split('/')), icon: p.icon }));
	window.QinglanNav = { pages, services, current };
	document.dispatchEvent(new CustomEvent('qinglan:nav-ready', { detail: window.QinglanNav }));

	const storageKey = 'qinglan-nav-v3-state';
	let saved = {};
	try { saved = JSON.parse(sessionStorage.getItem(storageKey)) || {}; } catch {}
	let filtering = false;

	function rememberState() {
		if (filtering || !list.clientHeight) return;
		const openGroups = {};
		for (const section of list.children) {
			const b = section.querySelector('.ql-group-body');
			if (b) openGroups[section.dataset.group] = !b.hidden;
		}
		saved = { top: list.scrollTop, page: currentInSidebar?.path, groups: openGroups };
		try { sessionStorage.setItem(storageKey, JSON.stringify(saved)); } catch {}
	}

	function update() {
		const query = input.value.trim().toLocaleLowerCase();
		if (list.isConnected) rememberState();
		filtering = !!query;
		homeSlot.hidden = filtering || !homePage;
		list.replaceChildren();
		const matches = query
			? pages.filter(p => [p.title, p.nativeTitle, p.aliases, p.path, ...p.parents].join(' ').toLocaleLowerCase().includes(query))
			: sidebarPages;

		const activeGroupKey = currentInSidebar?.group || 'home';
		// Smart non-overflowing expansion: always open Apps & Services + active group
		// (or Network on Home/Workspace) so bottom System items are never clipped!
		const secondaryOpen = ['network', 'monitor', 'system', 'other'].includes(activeGroupKey)
			? activeGroupKey
			: 'network';

		const groupList = query
			? [{ key: 'home', title: local('总览', 'Home') }, ...groups]
			: groups;

		for (const group of groupList) {
			const entries = matches
				.filter(p => p.group === group.key && (query || (p !== logout && p !== homePage)))
				.sort((a, b) => a.rank - b.rank);
			if (!entries.length) continue;

			const section = element('section', 'ql-group');
			section.dataset.group = group.key;
			const active = group.key === activeGroupKey;
			const links = element('div', 'ql-links');
			const title = element('h2', 'ql-group-title');
			const body = element('div', 'ql-group-body');
			body.id = 'ql-group-' + group.key;
			body.append(links);
			section.append(title, body);

			if (query) {
				title.textContent = group.title;
			} else {
				const toggle = element('button', 'ql-group-toggle');
				toggle.type = 'button';
				toggle.setAttribute('aria-controls', body.id);
				const meta = element('span', 'ql-group-meta');
				meta.append(element('span', 'ql-group-count', String(entries.length)), glyph('chevron-down'));
				toggle.append(element('span', '', group.title), meta);
				title.append(toggle);
				section.classList.toggle('ql-current-group', active);
				const defaultOpen = group.key === 'workspace' || group.key === secondaryOpen || active;
				const isOpen = (currentInSidebar?.path !== saved.page)
					? defaultOpen
					: (saved.groups?.[group.key] ?? defaultOpen);
				body.hidden = !isOpen;
				toggle.setAttribute('aria-expanded', String(!body.hidden));
				toggle.addEventListener('click', () => {
					body.hidden = !body.hidden;
					toggle.setAttribute('aria-expanded', String(!body.hidden));
					rememberState();
				});
			}

			for (const p of entries) {
				links.append(anchor(p, query ? current : currentInSidebar, !!query));
			}
			list.append(section);
		}

		if (!matches.length) {
			const empty = element('p', 'ql-empty', local('没有匹配的功能', 'No matching pages'));
			empty.setAttribute('role', 'status');
			list.append(empty);
		}
		if (list.isConnected) list.scrollTop = filtering ? 0 : saved.top || 0;
	}

	input.addEventListener('input', update);
	input.addEventListener('keydown', event => {
		if (event.key === 'Escape' && input.value) {
			event.preventDefault();
			event.stopPropagation();
			input.value = '';
			update();
		}
		if (event.key === 'Enter') list.querySelector('a')?.click();
	});
	update();

	if (logout) {
		const foot = element('div', 'ql-logout');
		foot.append(anchor({ ...logout, icon: 'log-out' }, null));
		nav.append(foot);
	}
	host.append(nav);
	host.style.display = '';
	if (document.activeElement === input) input.blur();
	requestAnimationFrame(() => { if (document.activeElement === input) input.blur(); });
	list.scrollTop = saved.top || 0;
	window.addEventListener('pagehide', rememberState);
	document.addEventListener('visibilitychange', () => { if (document.hidden) rememberState(); });
	bindDrawer(host, input);

	const crumb = document.querySelector('.ql-breadcrumb');
	if (crumb && current) {
		const groupTitle = current.group === 'home'
			? local('控制台', 'Console')
			: groups.find(group => group.key === current.group)?.title;
		const separator = () => { const el = element('b', '', '/'); el.setAttribute('aria-hidden', 'true'); return el; };
		const trail = [element('span', '', groupTitle)];
		if (currentInSidebar && currentInSidebar !== current && current.path.startsWith(currentInSidebar.path + '/'))
			trail.push(separator(), element('span', '', currentInSidebar.title));
		crumb.replaceChildren(...trail, separator(), element('strong', '', current.title));
	}

	if (current && current.path !== 'admin/status/overview') {
		const content = document.querySelector('#maincontent > .container');
		if (content && !content.querySelector('.ql-page-title')) {
			const heading = element('h1', 'ql-page-title', current.title);
			content.prepend(heading);
		}
	}
}

function renderPageTabs(tree) {
	const container = document.getElementById('tabmenu');
	if (!container) return;
	const path = L.env.dispatchpath;
	let node = tree;
	for (const part of path.slice(0, 3))
		node = node?.children?.[part];
	let parts = path.slice(0, 3);
	while (node && parts.length >= 3) {
		const children = ui.menu.getChildren(node);
		if (!children.length) break;
		const skipSingleNested = parts.length > 3 && children.length <= 1;
		const tabs = skipSingleNested ? null : element('ul', 'tabs');
		let next;
		for (const child of children) {
			const active = path[parts.length] === child.name;
			if (active) next = child;
			if (!tabs) continue;
			const li = element('li', 'tabmenu-item-' + child.name + (active ? ' active' : ''));
			const link = element('a', '', _(child.title));
			link.href = L.url(...parts, child.name);
			if (active) link.setAttribute('aria-current', 'page');
			li.append(link);
			tabs.append(li);
		}
		if (tabs) {
			container.append(tabs);
			container.style.display = '';
		}
		if (!next) break;
		parts = parts.concat(next.name);
		node = next;
	}
}

const prototype = ui.Dropdown?.prototype;
const focus = prototype?.setFocus;
if (typeof focus === 'function' && !focus.argonDynamicListGuard) {
	prototype.setFocus = function(node, item) {
		if (item && !item.parentNode && node?.closest('.cbi-dynlist')) return;
		return focus.apply(this, arguments);
	};
	prototype.setFocus.argonDynamicListGuard = true;
}

ui.menu.load().then(tree => {
	const modes = ui.menu.getChildren(tree);
	const current = modes.find(node => node.name === L.env.requestpath[0]) || modes[0];
	if (!current) return;
	renderSidebar(current);
	renderPageTabs(tree);
	const switcher = document.getElementById('modemenu');
	if (switcher && modes.length > 1) {
		for (const mode of modes) {
			const li = element('li'), a = element('a', mode === current ? 'active' : '', _(mode.title));
			a.href = L.url(mode.name);
			li.append(a);
			switcher.append(li);
		}
		switcher.style.display = '';
	}
});
