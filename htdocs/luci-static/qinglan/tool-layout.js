/* SPDX-License-Identifier: Apache-2.0 */
(() => {
	'use strict';

	const routes = {
		'admin-network-diagnostics': 'network',
		'admin-system-flash': 'flash',
		'admin-system-reboot': 'reboot',
		'admin-system-package-manager': 'packages',
		'admin-system-opkg': 'packages'
	};
	const asset = document.currentScript?.src
		? new URL('icons.svg', document.currentScript.src).href : '/luci-static/qinglan/icons.svg';
	const t = (zh, en) => /^zh/i.test(document.documentElement.lang) ? zh : en;
	function el(tag, cls, text) {
		const node = document.createElement(tag);
		if (cls) node.className = cls;
		if (text != null) node.textContent = text;
		return node;
	}
	function icon(name) {
		const ns = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(ns, 'svg');
		const use = document.createElementNS(ns, 'use');
		svg.setAttribute('class','qt-icon');
		svg.setAttribute('viewBox','0 0 24 24');
		svg.setAttribute('aria-hidden','true');
		svg.setAttribute('focusable','false');
		use.setAttribute('href', (document.getElementById('ql-sprite') ? '' : asset) + '#' + name);
		svg.append(use);
		return svg;
	}
	function tile(name) {
		const node = el('span','qt-tool-icon');
		node.append(icon(name));
		return node;
	}

	function network(view) {
		const area = view.querySelector('#command-output textarea');
		const table = view.querySelector('.cbi-map > table.table');
		if (!area || !table) return;
		const tasks = [
			[t('连通性测试','Reachability'), 'activity', t('目标主机','Target host')],
			[t('路由追踪','Trace route'), 'route', t('目标主机','Target host')],
			[t('DNS 查询','DNS lookup'), 'globe', t('域名或 IP','Domain or IP')],
			[t('局域网扫描','LAN scan'), 'network', t('网络接口','Network interface')]
		];
		table.classList.add('qt-diag-grid');
		table.setAttribute('role','presentation');
		Array.from(table.rows[0]?.cells || []).forEach((cell, i) => {
			const input = cell.querySelector(':scope > input, :scope > select');
			if (!input || !cell.querySelector(':scope > .diag-action') || !tasks[i]) return;
			if (i === 2 && /^zh(?:[-_](?:hans(?:[-_]\w+)*|cn|sg|my))?$/i.test(document.documentElement.lang)) {
				const action = cell.querySelector(':scope > .diag-action > button');
				if (action?.textContent.trim() === 'Nslookup') action.textContent = '查询 DNS';
			}
			const [title, glyph, label] = tasks[i];
			const heading = el('h3', 'qt-tool-heading', title);
			heading.prepend(tile(glyph));
			if (!input.id) input.id = 'qt-network-target-' + i;
			const caption = el('label','qt-field-label', label);
			caption.htmlFor = input.id;
			// All native actions read parentNode.previousSibling.value from the
			// clicked button. Keep the input adjacent to the original .diag-action.
			cell.prepend(heading, caption);
		});
		const pane = area.closest('.cbi-section');
		pane.classList.add('qt-output');
		const header = el('div','qt-output-head');
		const title = el('h3','qt-output-title',t('命令输出','Command output'));
		title.id = 'qt-network-output';
		title.prepend(icon('terminal'));
		area.setAttribute('aria-labelledby', title.id);
		if (!area.placeholder) area.placeholder = t('运行诊断工具后，结果会显示在这里。', 'Run a diagnostic tool to see its output here.');
		const wrap = el('button','qt-output-wrap',t('自动换行','Wrap lines'));
		wrap.type = 'button';
		wrap.setAttribute('data-qt-local','');
		wrap.setAttribute('aria-pressed',String(area.wrap !== 'off'));
		wrap.addEventListener('click', () => {
			area.wrap = area.wrap === 'off' ? 'soft' : 'off';
			wrap.setAttribute('aria-pressed', String(area.wrap !== 'off'));
		});
		header.append(title, wrap);
		pane.prepend(header);
		return table;
	}

	function flash(view) {
		const list = view.querySelector('.cbi-map-tabbed > .cbi-section > .cbi-section-node[data-section-id="actions"]');
		if (!list) return;
		list.classList.add('qt-backup-tasks');
		const select = (node, field) => node.querySelector('[data-name="' + field + '"]');
		const choices = [
			['dl_backup','backup','archive-restore',t('导出配置','Export configuration')],
			['restore','restore','history',t('写入配置','Write configuration')],
			['mtdselect','partition','hard-drive',t('导出分区','Export partition')],
			['sysupgrade','firmware','server',t('写入固件','Write firmware')]
		];
		for (const row of list.children) {
			const section = row.querySelector(':scope > .cbi-section');
			const heading = section?.querySelector(':scope > h3');
			if (!heading) continue;
			const choice = choices.find(([field]) => select(section, field));
			section.classList.add('qt-task');
			if (!choice) continue;
			const [,kind,glyph,caption] = choice;
			row.dataset.qtTask = kind;
			heading.prepend(tile(glyph));
			const badge = el('span','qt-impact',caption);
			heading.append(badge);
			select(section,'reset')?.classList.add('qt-reset-action');
		}
		const config = view.querySelector('[data-section-id="config"]');
		config?.parentElement.classList.add('qt-backup-config');
		return list;
	}

	function reboot(view) {
		const button = view.querySelector(':scope > button.cbi-button');
		const message = view.querySelector(':scope > p');
		if (!button || !message) return;
		const panel = el('section','qt-reboot-panel');
		const text = el('div','qt-reboot-copy');
		const title = el('h3','',t('重启期间设备将暂时离线','The device will be offline during restart'));
		message.before(panel);
		text.append(title,message);
		panel.append(tile('server'),text,button);
		view.querySelector(':scope > hr')?.setAttribute('hidden','');
		return button;
	}

	function packages(view) {
		const disk = view.querySelector('#disk-space-label');
		const table = view.querySelector('#packages');
		if (!disk || !table) return;
		const controls = disk.closest('.controls');
		const section = controls?.closest('.cbi-section');
		if (!section) return;
		controls.classList.add('qt-package-controls');
		section.classList.add('qt-package-tools');
		for (const [id, kind, name] of [
			['disk-space-label','space','hard-drive'],['filter-label','filter','search'],
			['download-label','source','package'],['action-label','actions','sliders-horizontal']
		]) {
			const label = controls.querySelector('#' + id);
			if (!label) continue;
			label.parentElement.dataset.qtPkg = kind;
			const field = label.parentElement.querySelector('.control-group > input[type=text]');
			if (field) {
				if (!field.id) field.id = 'qt-package-' + kind;
				label.htmlFor = field.id;
			}
			label.prepend(icon(name));
		}
		for (const row of controls.children) {
			if (!row.dataset.qtPkg && row.querySelector('input[type=radio]'))
				row.dataset.qtPkg = 'language';
		}
		table.closest('.cbi-section')?.classList.add('qt-package-list');
		return table;
	}

	const setup = {network,flash,reboot,packages};
	function start() {
		if (!document.body.classList.contains('ql-theme') || document.body.dataset.qtWatching) return;
		document.body.dataset.qtWatching = '1';
		let mode, anchor;
		function mount() {
			if (!mode || anchor?.isConnected) return;
			const view = document.querySelector('#maincontent #view');
			if (!view) return;
			anchor = setup[mode](view);
			if (anchor) view.classList.add('qt-page', 'qt-' + mode);
		}
		const observer = new MutationObserver(mount);
		function route() {
			if (mode === routes[document.body.dataset.page] && anchor?.isConnected) return;
			observer.disconnect();
			anchor = null;
			mode = routes[document.body.dataset.page];
			if (!mode) return;
			observer.observe(document.getElementById('maincontent') || document.body, {childList: true, subtree: true});
			mount();
		}
		new MutationObserver(route).observe(document.body, {attributes: true, attributeFilter: ['data-page']});
		route();
	}
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start,{once:true});
	else start();
})();
