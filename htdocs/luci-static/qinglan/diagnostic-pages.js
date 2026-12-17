/* SPDX-License-Identifier: Apache-2.0 */
(() => {
	'use strict';

	const modes = {
		'admin-status-processes': 'process',
		'admin-status-logs': 'log',
		'admin-status-logs-syslog': 'log',
		'admin-status-logs-dmesg': 'log'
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
		svg.setAttribute('class', 'qd-icon');
		svg.setAttribute('aria-hidden', 'true');
		svg.setAttribute('focusable', 'false');
		svg.setAttribute('viewBox', '0 0 24 24');
		use.setAttribute('href', (document.getElementById('ql-sprite') ? '' : asset) + '#' + name);
		svg.append(use);
		return svg;
	}

	function local(tag, cls, text) {
		const node = el(tag, cls, text);
		node.setAttribute('data-qd-local', '');
		if (tag === 'button') node.type = 'button';
		return node;
	}

	function searchBox(name) {
		const label = el('label', 'qd-search');
		const input = local('input');
		input.type = 'search';
		input.placeholder = name;
		input.setAttribute('aria-label', name);
		label.append(icon('search'), input);
		return {label, input};
	}

	function metric(title, art) {
		const item = el('div', 'qd-metric');
		const key = el('dt', 'qd-metric-name');
		key.append(icon(art), document.createTextNode(title));
		const value = el('dd', 'qd-metric-value');
		const description = el('dd', 'qd-metric-note');
		item.append(key, value, description);
		return {item, value, description};
	}

	function setText(node, value) {
		if (node.textContent !== value) node.textContent = value;
	}

	function processes(view, table) {
		const pane = table.parentElement;
		const summary = el('dl', 'qd-metrics');
		const count = metric(t('进程总数', 'Processes'), 'layers');
		const cpu = metric(t('单进程 CPU 峰值', 'Highest process CPU'), 'activity');
		const memory = metric(t('单进程内存峰值', 'Highest process memory'), 'server');
		summary.append(count.item, cpu.item, memory.item);
		pane.before(summary);
		const header = el('div', 'qd-pane-head');
		const title = el('div', 'qd-pane-title');
		title.append(el('h3', '', t('进程列表', 'Process list')));
		const matches = el('span', 'qd-result-count');
		matches.setAttribute('role', 'status');
		title.append(matches);
		const search = searchBox(t('搜索命令、PID 或用户', 'Search command, PID or owner'));
		header.append(title, search.label);
		const scroll = el('div', 'qd-table-scroll');
		scroll.tabIndex = 0;
		scroll.setAttribute('role', 'region');
		scroll.setAttribute('aria-label', t('进程列表', 'Process list'));
		table.before(header, scroll);
		scroll.append(table);
		const empty = el('p', 'qd-empty', t('没有匹配的进程', 'No matching processes'));
		empty.hidden = true;
		pane.append(empty);
		pane.classList.add('qd-process-pane');

		let entries = [];
		function filter() {
			const query = search.input.value.trim().toLowerCase();
			let visible = 0;
			for (const entry of entries) {
				const match = !query || entry.searchable.includes(query);
				entry.row.classList.toggle('qd-filtered', !match);
				if (match) visible++;
			}
			setText(matches, query ? visible + ' / ' + entries.length : String(entries.length));
			empty.hidden = !query || !entries.length || visible > 0;
		}

		function peak(card, column) {
			let best = -1, leaders = 0, top;
			for (const entry of entries) {
				const raw = entry.cells[column].textContent.trim();
				const match = raw.match(/^(\d+(?:[.,]\d+)?)\s*%?$/);
				if (!match) continue;
				const value = Number(match[1].replace(',', '.'));
				if (value > best) { best = value; leaders = 1; top = entry; }
				else if (value === best) leaders++;
			}
			const name = !top ? '' : top.cells[2].textContent.trim();
			setText(card.value, top ? top.cells[column].textContent.trim().replace(/%?$/, '%') : '—');
			const detail = leaders > 1 ? t(leaders + ' 个进程并列', leaders + ' processes tied') : name;
			setText(card.description, detail);
			card.description.title = detail;
		}

		function refresh() {
			for (const th of table.querySelectorAll('th[data-sortable-row]')) {
				th.tabIndex = 0;
				const sort = th.getAttribute('data-sort-direction');
				th.setAttribute('aria-sort', sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : 'none');
			}
			entries = Array.from(table.rows).filter(row =>
				row.cells.length >= 5 && row.cells[0].tagName === 'TD' &&
				/^\d+$/.test(row.cells[0].textContent.trim())
			).map(row => ({
				row, cells: row.cells,
				searchable: [0, 1, 2].map(i => row.cells[i].textContent.toLowerCase()).join(' ')
			}));
			const owners = new Set(entries.map(entry => entry.cells[1].textContent.trim()).filter(Boolean));
			setText(count.value, String(entries.length));
			setText(count.description, t(owners.size + ' 个用户', owners.size + (owners.size === 1 ? ' owner' : ' owners')));
			peak(cpu, 3);
			peak(memory, 4);
			filter();
		}
		search.input.addEventListener('input', filter);
		table.addEventListener('keydown', event => {
			if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('th[data-sortable-row]')) {
				event.preventDefault();
				event.target.click();
			}
		});
		// LuCI rebuilds native rows when sorting or after a native signal action.
		const observer = new MutationObserver(refresh);
		observer.observe(table, {childList: true, subtree: true, characterData: true});
		refresh();
		return observer;
	}

	function logSwitch(input, caption, name = caption) {
		const label = el('label', 'qd-switch');
		label.htmlFor = input.id;
		input.setAttribute('role', 'switch');
		input.setAttribute('aria-label', name);
		label.append(el('span', 'qd-switch-caption', caption), input);
		return label;
	}

	function arrangeFilters(box, filters) {
		const field = (id, caption, invert, extraId) => ({id, caption, invert, extraId});
		const specs = [
			field('logTextFilter', t('包含文本', 'Message contains'), 'invertLogTextSearch'),
			field('logFacilitySelect', t('日志类型', 'Facility'), 'invertLogFacilitySearch'),
			field('logSeveritySelect', box.querySelector('#invertSeverity')
				? t('级别（及以上）', 'Severity threshold') : t('日志级别', 'Severity'),
				box.querySelector('#invertSeverity') ? 'invertSeverity' : 'invertLogSeveritySearch'),
			field('logFromTime', t('启动后时间（秒）', 'Time since boot (s)'), 'invertLogRangeTime', 'logToTime'),
			field('logMaxRows', t('最大行数', 'Maximum lines')),
			field('invertAscendingSort', t('倒序排列', 'Reverse order'))
		];
		const known = new Set(specs.flatMap(s => [s.id, s.invert, s.extraId]).filter(Boolean));
		const originalRows = new Set(Array.from(box.children).filter(row =>
			row.tagName === 'DIV' && Array.from(row.children).every(n => n.matches('label,input,select')) &&
			Array.from(row.children).some(n => known.has(n.id)) &&
			Array.from(row.querySelectorAll('input,select')).every(n => known.has(n.id))
		));
		function input(id) {
			if (!id) return null;
			const found = box.querySelector('#' + id);
			return found && originalRows.has(found.parentElement) ? found : null;
		}
		for (const spec of specs) {
			const main = input(spec.id), negate = input(spec.invert), end = input(spec.extraId);
			if (!main) continue;
			const group = el('div', 'qd-field');
			if (main.type === 'checkbox') {
				group.append(logSwitch(main, spec.caption));
			} else {
				const top = el('div', 'qd-field-head');
				const label = el('label', 'qd-field-title', spec.caption);
				label.htmlFor = main.id;
				top.append(label);
				if (negate) {
					const caption = t('排除', 'Exclude');
					top.append(logSwitch(negate, caption, t('排除' + spec.caption, 'Exclude: ' + spec.caption)));
				}
				group.append(top);
				if (end) {
					const range = el('div', 'qd-range');
					main.setAttribute('aria-label', t('起始秒数', 'From seconds'));
					end.setAttribute('aria-label', t('结束秒数', 'Until seconds'));
					range.append(main, el('span', '', '–'), end);
					group.append(range);
				} else group.append(main);
			}
			filters.append(group);
		}
		// These rows contained only known native labels and the now-relocated controls.
		for (const row of originalRows) if (!row.querySelector('input,select')) row.remove();
	}

	function revealSelection(area, start, length) {
		area.focus({preventScroll: true});
		area.setSelectionRange(start, start + length);
		// Measure a marker in the same font and wrapping width. A character offset
		// alone cannot locate tab stops, mixed-width text or wrapped kernel lines.
		const mirror = el('div', 'qd-log-measure');
		const style = getComputedStyle(area);
		for (const key of ['fontFamily','fontSize','lineHeight','letterSpacing','tabSize',
			'whiteSpace','overflowWrap','wordBreak','padding'])
			mirror.style[key] = style[key];
		mirror.style.width = area.clientWidth + 'px';
		const mark = el('span', '', area.value.slice(start, start + 1) || ' ');
		mirror.append(document.createTextNode(area.value.slice(0, start)), mark);
		area.parentElement.append(mirror);
		const y = mark.offsetTop, x = mark.offsetLeft;
		mirror.remove();
		if (y < area.scrollTop || y + parseFloat(style.lineHeight) > area.scrollTop + area.clientHeight)
			area.scrollTop = Math.max(0, y - area.clientHeight * .35);
		if (area.wrap === 'off' && (x < area.scrollLeft || x > area.scrollLeft + area.clientWidth - 24))
			area.scrollLeft = Math.max(0, x - area.clientWidth * .2);
	}

	function logs(view, area) {
		const pageHeading = view.querySelector(':scope > h2');
		const isDmesg = document.body.dataset.page === 'admin-status-logs-dmesg';
		let head = view.querySelector(':scope > .qd-head-group');
		if (!head) {
			head = el('div', 'qd-head-group');
			head.append(
				el('div', 'qd-eyebrow', t('状态监控 · 日志检索', 'Monitoring · Logs')),
				el('h2', 'qd-title', isDmesg ? t('内核日志', 'Kernel Log') : t('系统日志', 'System Log')),
				el('p', 'qd-desc', isDmesg
					? t('查看 Linux 内核启动信息、网口链路事件与驱动异常记录，支持按时间区间与日志级别过滤。', 'Inspect Linux kernel boot messages, link events and driver diagnostics.')
					: t('实时检索路由器系统守护进程与网络服务日志，支持关键词匹配、排除过滤与一键复制。', 'Search live router daemon and network logs with keyword and exclusion filters.'))
			);
			if (pageHeading) pageHeading.hidden = true;
			view.prepend(head);
		}
		const container = view.closest('.container') || view.parentElement;
		const tabmenu = container?.querySelector('#tabmenu');
		if (tabmenu && tabmenu.style.display !== 'none' && tabmenu.querySelector('ul.tabs > li')) {
			tabmenu.classList.add('qd-subtabs');
			if (head.nextElementSibling !== tabmenu) head.after(tabmenu);
		}
		const box = area.parentElement;
		const filters = el('details', 'qd-log-filters');
		filters.open = view.clientWidth > 730;
		const filterHead = el('summary', 'qd-panel-title');
		filterHead.append(icon('sliders-horizontal'), document.createTextNode(t('筛选条件', 'Filters')));
		filters.append(filterHead);
		arrangeFilters(box, filters);
		const reader = el('section', 'qd-log-reader');
		const heading = el('div', 'qd-reader-head');
		const label = el('h3', 'qd-panel-title');
		label.id = 'qd-log-caption';
		label.append(icon('terminal'), document.createTextNode(t('日志输出', 'Log output')));
		area.setAttribute('aria-labelledby', label.id);
		const counter = el('span', 'qd-lines');
		heading.append(label, counter);
		const search = searchBox(t('在输出中查找', 'Find in output'));
		const controls = el('div', 'qd-reader-tools');
		const previous = local('button', 'qd-find-step', '↑');
		const next = local('button', 'qd-find-step', '↓');
		for (const [button, caption] of [[previous,t('上一处','Previous match')],[next,t('下一处','Next match')]]) {
			button.title = caption;
			button.setAttribute('aria-label', caption);
		}
		const wrap = local('button', 'qd-wrap', t('自动换行','Wrap lines'));
		wrap.setAttribute('aria-pressed', String(area.wrap !== 'off'));
		wrap.addEventListener('click', () => {
			area.wrap = area.wrap === 'off' ? 'soft' : 'off';
			wrap.setAttribute('aria-pressed', String(area.wrap !== 'off'));
		});
		const copyBtn = local('button', 'qd-copy', t('复制日志', 'Copy log'));
		copyBtn.addEventListener('click', () => {
			const val = area.value || '';
			if (navigator.clipboard?.writeText) navigator.clipboard.writeText(val).catch(() => {});
			const prev = copyBtn.textContent;
			copyBtn.textContent = t('已复制', 'Copied');
			setTimeout(() => { copyBtn.textContent = prev; }, 1400);
		});
		controls.append(search.label, previous, next, wrap, copyBtn);
		const footer = el('div', 'qd-reader-foot');
		const position = el('span', 'qd-position');
		position.setAttribute('role','status');
		footer.append(position);
		// Native callbacks scroll the surrounding document to the companion button.
		// Also move the reading pane to the corresponding end of its own contents.
		for (const [id,tail] of [['scrollUpButton',false],['scrollDownButton',true]]) {
			const button = box.querySelector('#' + id);
			if (!button) continue;
			const original = button.parentElement;
			footer.append(button);
			if (!original.children.length) original.remove();
			button.addEventListener('click', () => { area.scrollTop = tail ? area.scrollHeight : 0; });
		}
		reader.append(heading, controls, area, footer);
		box.append(filters, reader);
		box.classList.add('qd-log-pane');
		const description = box.querySelector(':scope > .cbi-section-descr');
		if (description && !description.textContent.trim()) description.hidden = true;

		let last = -1, lastValue;
		function update(reset) {
			const value = area.value;
			// A native refresh can change both line numbers and match offsets.
			reset = reset || value !== lastValue;
			lastValue = value;
			if (reset) last = -1;
			const query = search.input.value;
			const masked = area.hasAttribute('data-preview-action') && /^（离线预览已隐藏/.test(value);
			const rows = !value ? 0 : 1 + (value.match(/\n/g) || []).length;
			setText(counter, masked ? '' : t(rows + ' 行', rows + (rows === 1 ? ' line' : ' lines')));
			if (!value) area.placeholder = t('当前筛选条件下没有日志', 'No lines match the current filters');
			const found = !!query && value.includes(query);
			previous.disabled = next.disabled = !found;
			if (reset || !found) setText(position, query && !found ? t('无匹配', 'No matches') : '');
		}
		function find(direction) {
			const value = area.value, query = search.input.value;
			if (!query) return;
			let at = -1;
			if (direction > 0) {
				at = value.indexOf(query, last < 0 ? 0 : last + query.length);
				if (at < 0) at = value.indexOf(query);
			} else {
				if (last > 0) at = value.lastIndexOf(query, last - 1);
				if (at < 0) at = value.lastIndexOf(query);
			}
			if (at < 0) { update(true); return; }
			last = at;
			revealSelection(area, at, query.length);
			const line = 1 + (value.slice(0, at).match(/\n/g) || []).length;
			setText(position, t('第 ' + line + ' 行', 'Line ' + line));
		}
		search.input.addEventListener('input', () => update(true));
		search.input.addEventListener('keydown', event => {
			if (event.key === 'Enter') {
				event.preventDefault();
				find(event.shiftKey ? -1 : 1);
			}
		});
		previous.addEventListener('click', () => find(-1));
		next.addEventListener('click', () => find(1));
		// Both LuCI log views assign .value followed by .rows for each native refresh.
		const observer = new MutationObserver(() => update(false));
		observer.observe(area, {attributes: true, attributeFilter: ['rows'], childList: true});
		update(true);
		return observer;
	}

	function start() {
		if (!document.body.classList.contains('ql-theme') || document.body.dataset.qdWatching) return;
		document.body.dataset.qdWatching = '1';
		let active, anchor, mode;
		function mount() {
			if (!mode || anchor?.isConnected) return;
			active?.disconnect();
			const view = document.querySelector('#maincontent #view');
			if (!view) return;
			const target = mode === 'process' ? view.querySelector(':scope > .cbi-section > table.table') :
				view.querySelector(':scope > #content_syslog > textarea#syslog');
			if (!target) return;
			anchor = target;
			view.classList.add('qd-page', 'qd-' + mode);
			active = mode === 'process' ? processes(view, target) : logs(view, target);
		}
		const watcher = new MutationObserver(mount);
		function route() {
			if (mode === modes[document.body.dataset.page] && anchor?.isConnected) return;
			watcher.disconnect();
			active?.disconnect();
			anchor = null;
			mode = modes[document.body.dataset.page];
			if (!mode) return;
			watcher.observe(document.getElementById('maincontent') || document.body, {childList: true, subtree: true});
			mount();
		}
		new MutationObserver(route).observe(document.body, {attributes: true, attributeFilter: ['data-page']});
		route();
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
	else start();
})();
