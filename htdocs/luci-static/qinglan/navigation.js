/* SPDX-License-Identifier: GPL-2.0-or-later */
const ui = await L.require('ui');
const zh = /^zh\b/i.test(document.documentElement.lang.replace(/_/g, '-'));
const local = (cn, en) => zh ? cn : _(en);
const groups = [
	{ key: 'home', title: local('常用', 'Workspace'), more: local('更多状态页面', 'More status pages') },
	{ key: 'network', title: local('网络连接', 'Connectivity'), more: local('更多网络工具', 'More network tools') },
	{ key: 'system', title: local('系统维护', 'System management'), more: local('更多管理工具', 'More system tools') },
	{ key: 'apps', title: local('应用与服务', 'Apps and services'), more: local('更多应用功能', 'More app tools') },
	{ key: 'other', title: local('其他功能', 'Other features'), more: local('更多功能', 'More features') }
];

// These are presentation preferences for nodes that LuCI actually returned.
const preferred = {
	'admin/status/overview': ['home', 0, 'layout-dashboard', '状态概览', 'Overview'],
	'admin/status/nftables': ['home', 100, 'shield-check', '防火墙状态', 'Firewall status'],
	'admin/status/iptables': ['home', 100, 'shield-check', '防火墙状态', 'Firewall status'],
	'admin/status/routesj': ['home', 100, 'route', '路由状态', 'Routing status'],
	'admin/status/routes': ['home', 100, 'route', '路由状态', 'Routing status'],
	'admin/status/realtime': ['home', 1, 'chart-no-axes-combined', '实时监控', 'Realtime graphs'],
	'admin/status/logs': ['home', 2, 'list', '系统日志', 'System log'],
	'admin/network/network': ['network', 0, 'ethernet-port', '网络接口', 'Interfaces'],
	'admin/network/wireless': ['network', 1, 'wifi', '无线网络', 'Wireless'],
	'admin/network/dhcp': ['network', 2, 'network', 'DHCP 设置', 'DHCP settings'],
	'admin/network/dns': ['network', 3, 'globe', 'DNS 设置', 'DNS settings'],
	'admin/network/firewall': ['network', 4, 'shield-check', '防火墙', 'Firewall'],
	'admin/network/sqm': ['network', 100, 'sliders-horizontal', '智能队列管理（SQM）', 'SQM QoS'],
	'admin/services/openclash': ['apps', 0, 'route'],
	'admin/services/l3_tunnel': ['apps', 1, 'layers', 'L3 透明隧道', 'L3 Tunnel'],
	'admin/services/oaf': ['apps', 2, 'sliders-horizontal', '应用管控 · OAF', 'App control · OAF'],
	'admin/services/oaf/users': ['apps', 3, 'monitor-smartphone', '终端设备', 'Devices'],
	'admin/services/oaf/app_record': ['apps', 4, 'history', '应用记录', 'App records'],
	'admin/system/system': ['system', 0, 'settings', '系统设置', 'System settings'],
	'admin/system/package-manager': ['system', 1, 'package', '软件包', 'Software'],
	'admin/system/opkg': ['system', 1, 'package', '软件包', 'Software'],
	'admin/system/flash': ['system', 2, 'archive-restore', '备份与升级', 'Backup and upgrade'],
	'admin/system/backup': ['system', 2, 'archive-restore', '备份与升级', 'Backup and upgrade']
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
		class: 'ql-icon', 'aria-hidden': 'true', focusable: 'false', width: 18, height: 18,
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
	return ({status: 'home', statistics: 'home', network: 'network', vpn: 'network',
		services: 'apps', nas: 'apps', system: 'system'})[section] || 'other';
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
			path, title, nativeTitle, parents: ancestors.map(p => p.title), group,
			icon: setting?.[2] || ({home: 'activity', network: 'network', apps: 'blocks', system: 'settings', other: 'panels-top-left'})[group],
			rank: setting?.[1] ?? 100, sidebar: menuLevel || !!setting, active: matches(path)
		};
		pages.push(page);
		// Aliases may point to an ancestor. Follow each source child collection once per branch.
		const branch = source.children ? source : node;
		if (ancestors.some(p => branch.children && p.children === branch.children)) return;
		const next = ancestors.concat({title, children: branch.children});
		for (const child of ui.menu.getChildren(branch))
			visit(child, path + '/' + child.name, next, false, group, branch.children[child.name]);
	}

	for (const section of ui.menu.getChildren(mode)) {
		const path = mode.name + '/' + section.name;
		const children = ui.menu.getChildren(section);
		if (children.length) {
			for (const node of children)
				visit(node, path + '/' + node.name, [{title: _(section.title), children: section.children}], true, null, section.children[node.name]);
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
		if (open) search.focus();
		else if (restore) toggle.focus();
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
		} else if (root.classList.contains('ql-menu-open')) {
			if (event.key === 'Escape') { event.preventDefault(); setOpen(false, true); }
			if (event.key === 'Tab') {
				const links = [...sidebar.querySelectorAll('a[href], input, summary, button')].filter(n => n.getClientRects().length);
				if (!links.length) return;
				if (event.shiftKey && document.activeElement === links[0]) {event.preventDefault(); links.at(-1).focus();}
				if (!event.shiftKey && document.activeElement === links.at(-1)) {event.preventDefault(); links[0].focus();}
			}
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
	input.placeholder = local('查找功能', 'Find a page');
	input.setAttribute('aria-label', input.placeholder);
	const shortcut = element('kbd', '', '/');
	shortcut.setAttribute('aria-hidden', 'true');
	search.append(glyph('search'), input, shortcut);
	const list = element('div', 'ql-menu-groups');
	nav.append(search, list);
	const pages = collect(mode);
	const sidebarPages = pages.filter(p => p.sidebar);
	const closest = items => items.filter(p => p.active).sort((a, b) => b.path.length - a.path.length)[0];
	const current = closest(pages);
	const currentInSidebar = closest(sidebarPages);
	const logout = sidebarPages.find(p => p.path === 'admin/logout');
	const storageKey = 'qinglan-nav-position';
	let position = {};
	try {
		position = JSON.parse(sessionStorage.getItem(storageKey)) || {};
		position.groups ??= JSON.parse(sessionStorage.getItem('qinglan-nav-sections')) || {};
	} catch {}
	let filtering = false;
	function rememberPosition() {
		if (filtering || !list.clientHeight) return;
		const groups = {}, more = {};
		for (const section of list.children) {
			const key = section.dataset.group;
			groups[key] = !section.querySelector('.ql-group-body').hidden;
			const details = section.querySelector('details');
			if (details) more[key] = details.open;
		}
		position = { top: list.scrollTop, page: currentInSidebar?.path, groups, more };
		try { sessionStorage.setItem(storageKey, JSON.stringify(position)); } catch {}
	}
	function update() {
		const query = input.value.trim().toLocaleLowerCase();
		if (list.isConnected) rememberPosition();
		filtering = !!query;
		list.replaceChildren();
		const matches = query
			? pages.filter(p => [p.title, p.nativeTitle, p.path, ...p.parents].join(' ').toLocaleLowerCase().includes(query))
			: sidebarPages;
		for (const group of groups) {
			const entries = matches.filter(p => p.group === group.key && (query || p !== logout)).sort((a, b) => a.rank - b.rank);
			if (!entries.length) continue;
			const section = element('section', 'ql-group');
			section.dataset.group = group.key;
			const active = group.key === currentInSidebar?.group;
			const revealCurrent = active && currentInSidebar.path !== position.page;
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
				toggle.append(element('span', '', group.title), glyph('chevron-down'));
				title.append(toggle);
				section.classList.toggle('ql-current-group', active);
				body.hidden = !(revealCurrent || (position.groups?.[group.key] ?? (active || group.key === 'home' || group.key === 'network')));
				toggle.setAttribute('aria-expanded', String(!body.hidden));
				toggle.addEventListener('click', () => {
					body.hidden = !body.hidden;
					toggle.setAttribute('aria-expanded', String(!body.hidden));
				});
			}
			const folded = [], promoted = entries.filter(p => p.rank < 100).length;
			for (const p of entries) {
				const a = anchor(p, query ? current : currentInSidebar, !!query);
				if (!query && p.rank === 100 && entries.length > 3 && (promoted || links.children.length >= 2))
					folded.push(a);
				else links.append(a);
			}
			if (folded.length) {
				const more = element('details', 'ql-more');
				const summary = element('summary', '', group.more);
				summary.append(glyph('chevron-down'));
				const extra = element('div', 'ql-links');
				extra.append(...folded); more.append(summary, extra);
				const containsCurrent = !!extra.querySelector('[aria-current="page"]');
				more.open = (revealCurrent && containsCurrent) || (position.more?.[group.key] ?? containsCurrent);
				body.append(more);
			}
			list.append(section);
		}
		if (!matches.length) {
			const empty = element('p', 'ql-empty', local('没有匹配的功能', 'No matching pages'));
			empty.setAttribute('role','status'); list.append(empty);
		}
		if (list.isConnected) list.scrollTop = filtering ? 0 : position.top || 0;
	}
	input.addEventListener('input', update);
	input.addEventListener('keydown', event => {
		if (event.key === 'Escape' && input.value) {event.preventDefault();event.stopPropagation();input.value = '';update();}
		if (event.key === 'Enter') list.querySelector('a')?.click();
	});
	update();
	if (logout) {
		const foot = element('div', 'ql-logout');
		foot.append(anchor({...logout, icon: 'log-out'}, null));
		nav.append(foot);
	}
	host.append(nav); host.style.display = '';
	list.scrollTop = position.top || 0;
	window.addEventListener('pagehide', rememberPosition);
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) rememberPosition();
	});
	bindDrawer(host, input);
	const crumb = document.querySelector('.ql-breadcrumb');
	if (crumb && current) {
		const groupTitle = groups.find(group => group.key === current.group)?.title;
		const separator = () => {const el = element('b', '', '/');el.setAttribute('aria-hidden', 'true');return el;};
		const trail = [element('span', '', 'LuCI'), separator(), element('span', '', groupTitle)];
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
		const tabs = element('ul', 'tabs');
		let next;
		for (const child of children) {
			const active = path[parts.length] === child.name;
			const li = element('li', 'tabmenu-item-' + child.name + (active ? ' active' : ''));
			const link = element('a', '', _(child.title));
			link.href = L.url(...parts, child.name);
			if (active) { next = child; link.setAttribute('aria-current', 'page'); }
			li.append(link); tabs.append(li);
		}
		container.append(tabs); container.style.display = '';
		if (!next) break;
		parts = parts.concat(next.name); node = next;
	}
}

// Argon 3.1.4 guards a focus race when LuCI removes a DynamicList item during selection.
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
			a.href = L.url(mode.name); li.append(a); switcher.append(li);
		}
		switcher.style.display = '';
	}
});
