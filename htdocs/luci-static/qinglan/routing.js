/* SPDX-License-Identifier: GPL-2.0-or-later */
(() => {
    'use strict';

    const zh = /^zh(?:$|[-_])/i.test(document.documentElement.lang);
    const words = (cn, en) => zh ? cn : (typeof window._ === 'function' ? window._(en) : en);
    const sections = {
        routes: words('路由表', 'Routes'),
        neighbors: words('邻居', 'Neighbours'),
        rules: words('策略规则', 'Policy rules')
    };
    const columns = ['interface', 'target', 'gateway', 'source', 'metric', 'table', 'protocol'];

    function node(tag, cls, text) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text != null) el.textContent = text;
        return el;
    }

    function text(el, value) {
        if (el.textContent !== value) el.textContent = value;
    }

    function icon(name) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        const use = document.createElementNS(ns, 'use');
        const local = document.getElementById(name)?.localName === 'symbol';
        const sprite = local ? '' : (window.L?.media?.('icons.svg') || '/luci-static/qinglan/icons.svg');
        use.setAttribute('href', sprite + '#' + name);
        for (const [key, value] of Object.entries({
            class: 'ql-icon', viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none',
            stroke: 'currentColor', 'stroke-width': 1.65, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
            'aria-hidden': 'true', focusable: 'false'
        })) svg.setAttribute(key, value);
        svg.append(use);
        return svg;
    }

    function mark(cls, name) {
        const wrap = node('span', cls);
        wrap.append(icon(name));
        return wrap;
    }

    function statistic(kind, name, glyph) {
        const card = node('article', 'qr-stat');
        card.dataset.qrStat = kind;
        const value = node('strong', 'qr-stat-value');
        const note = node('p', 'qr-stat-note');
        card.append(mark('qr-stat-mark', glyph), node('span', 'qr-stat-label', name), value, note);
        return {card, value, note};
    }

    function summary(pane) {
        const region = node('div', 'qr-summary');
        const exit = node('article', 'qr-exit');
        const diagram = node('div', 'qr-path-diagram');
        diagram.setAttribute('aria-hidden', 'true');
        diagram.append(mark('qr-path-node', 'server'), node('span', 'qr-path-line'), mark('qr-path-node', 'globe'));
        const gateway = node('strong', 'qr-gateway');
        const details = node('div', 'qr-exit-meta');
        const iface = node('span', 'qr-iface');
        const note = node('span', 'qr-default-note');
        details.append(iface, note);
        exit.append(node('span', 'qr-eyebrow', words('主表默认出口', 'Main table default')), gateway, details, diagram);
        const routes = statistic('routes', words('活跃路由', 'Active routes'), 'route');
        const neighbors = statistic('neighbors', words('邻居条目', 'Neighbours'), 'network');
        region.append(exit, routes.card, neighbors.card);
        pane.prepend(region);
        return {exit, gateway, iface, note, diagram, routes, neighbors};
    }

    const cell = (row, index) => row.cells[index]?.textContent.trim() || '';
    const usable = value => value && !['-', '?', '(undefined)', '(null)', 'undefined', 'null'].includes(value);
    const defaultTarget = value => ['default', '0.0.0.0/0', '::/0'].includes(value);

    function renderSummary(ui, routes, neighbors) {
        const routeTables = new Set(routes.map(row => cell(row, 5)).filter(usable));
        const neighborIfaces = new Set(neighbors.map(row => cell(row, row.cells.length - 1)).filter(usable));
        text(ui.routes.value, String(routes.length));
        text(ui.neighbors.value, String(neighbors.length));
        text(ui.routes.note, routeTables.size ? (zh ? '涉及 ' + routeTables.size + ' 张路由表' : 'Routing tables: ' + routeTables.size) : '');
        text(ui.neighbors.note, neighborIfaces.size ? (zh ? '涉及 ' + neighborIfaces.size + ' 个接口' : 'Interfaces: ' + neighborIfaces.size) : '');
        ui.routes.note.hidden = !routeTables.size;
        ui.neighbors.note.hidden = !neighborIfaces.size;

        const allDefaults = routes.filter(row => defaultTarget(cell(row, 1)));
        const main = allDefaults.filter(row => ['main', '254'].includes(cell(row, 5)));
        const paths = new Map();
        for (const row of main) {
            const rawDevice = cell(row, 0);
            const device = usable(rawDevice) ? rawDevice : '';
            const rawHop = cell(row, 2);
            const hop = usable(rawHop) && !['::', '0.0.0.0'].includes(rawHop) ? rawHop : '';
            paths.set(JSON.stringify([device, hop]), {device, hop});
        }
        let state = 'missing';
        let title = words('未列出默认出口', 'No default route listed');
        let device = '';
        let note = allDefaults.length ? words('默认路由仅列在其他路由表', 'Default routes appear only in other tables')
            : words('主路由表没有默认路由条目', 'No default entry in the main table');
        if (paths.size > 1) {
            title = words('多个默认出口', 'Multiple default paths');
            note = zh ? '主路由表列出 ' + paths.size + ' 种路径' : paths.size + ' paths in the main table';
        } else if (paths.size === 1) {
            const path = paths.values().next().value;
            if (path.hop || path.device) {
                state = path.hop ? 'via' : 'direct';
                title = path.hop || path.device;
                device = path.hop && path.device ? words('接口 ', 'Interface ') + path.device : '';
                note = path.hop ? words('下一跳网关', 'Next-hop gateway') : words('直连接口，无下一跳网关', 'Direct interface, no next-hop gateway');
            } else {
                note = words('默认路由未提供接口或网关', 'Default entry has no interface or gateway');
            }
        }
        ui.exit.dataset.qrState = state;
        ui.diagram.hidden = state === 'missing';
        text(ui.gateway, title);
        text(ui.iface, device);
        ui.iface.hidden = !device;
        text(ui.note, note);
    }

    function nativeRows(table) {
        return Array.from(table.rows).filter(row => row.cells.length > 1 && row.cells[0].tagName === 'TD'
            && !row.classList.contains('placeholder') && (!row.hidden || row.hasAttribute('data-qr-filtered')));
    }

    function filterRow(row, hide) {
        if (hide && !row.hidden) {
            row.dataset.qrFiltered = '';
            row.hidden = true;
        } else if (!hide && row.hasAttribute('data-qr-filtered')) {
            row.hidden = false;
            delete row.dataset.qrFiltered;
        }
    }

    function enhanceFamily(pane, tables) {
        const parts = {};
        let selected = 'routes';
        const workspace = node('section', 'qr-workspace');
        const toolbar = node('div', 'qr-toolbar');
        const chooser = node('nav', 'qr-sections');
        chooser.setAttribute('aria-label', words('路由信息', 'Routing information'));
        const search = node('label', 'qr-search');
        search.append(icon('search'));
        const input = node('input');
        input.type = 'search';
        input.autocomplete = 'off';
        input.spellcheck = false;
        search.append(input);
        toolbar.append(chooser, search);
        const count = node('p', 'qr-count');
        count.setAttribute('role', 'status');
        workspace.append(toolbar);

        for (const [kind, table] of Object.entries(tables)) {
            const btn = node('button', 'qr-section-tab', sections[kind]);
            btn.type = 'button';
            btn.dataset.qrKind = kind;
            chooser.append(btn);
            const panel = node('div', 'qr-table-panel');
            panel.dataset.qrKind = kind;
            panel.id = 'qr-' + pane.dataset.tab + '-' + kind;
            btn.setAttribute('aria-controls', panel.id);
            const heading = table.previousElementSibling;
            const scroll = node('div', 'qr-table-scroll');
            scroll.tabIndex = 0;
            scroll.setAttribute('role', 'region');
            scroll.setAttribute('aria-label', heading.textContent.trim());
            heading.hidden = true;
            const empty = node('p', 'qr-empty');
            panel.append(heading, scroll, empty);
            scroll.append(table);
            workspace.append(panel);
            parts[kind] = {table, btn, panel, empty};
        }
        workspace.append(count);
        pane.append(workspace);
        const ui = summary(pane);

        function refresh() {
            const data = {};
            for (const [kind, part] of Object.entries(parts)) data[kind] = nativeRows(part.table);
            const routeTable = parts.routes.table;
            for (const row of routeTable.rows) {
                if (row.cells.length !== columns.length) continue;
                Array.from(row.cells).forEach((td, index) => {
                    if (td.dataset.qrCol !== columns[index]) td.dataset.qrCol = columns[index];
                });
                if (row.cells[0].tagName === 'TD') row.classList.toggle('qr-default-row', defaultTarget(cell(row, 1)));
            }
            renderSummary(ui, data.routes, data.neighbors);

            const current = parts[selected];
            const query = input.value.trim().toLocaleLowerCase();
            const rows = data[selected];
            let matches = 0;
            for (const row of rows) {
                const found = !query || Array.from(row.cells).some(td => td.textContent.toLocaleLowerCase().includes(query));
                filterRow(row, !found);
                if (found) matches++;
            }
            const placeholder = current.table.querySelector('tr.placeholder');
            if (placeholder) filterRow(placeholder, true);
            current.empty.hidden = matches > 0;
            if (!matches) {
                text(current.empty, rows.length ? words('没有匹配的条目', 'No matching entries')
                    : (placeholder?.textContent.trim() || words('没有可用的条目', 'No entries available')));
            }
            text(count, query ? (zh ? '显示 ' + matches + ' / ' + rows.length + ' 条' : matches + ' of ' + rows.length + ' entries')
                : (zh ? rows.length + ' 条记录' : rows.length + (rows.length === 1 ? ' entry' : ' entries')));
        }

        function select(kind) {
            selected = kind;
            for (const [key, part] of Object.entries(parts)) {
                part.panel.hidden = key !== kind;
                part.btn.setAttribute('aria-pressed', String(key === kind));
            }
            const label = (zh ? '搜索' : 'Search ') + sections[kind];
            input.placeholder = label;
            input.setAttribute('aria-label', label);
            refresh();
        }
        for (const [kind, part] of Object.entries(parts)) part.btn.addEventListener('click', () => select(kind));
        input.addEventListener('input', refresh);
        select('routes');
        // The native table widget replaces rows when sorting or receiving new
        // values. Keep the toolbar, focused controls and scroll container in place.
        const observer = new MutationObserver(refresh);
        for (const part of Object.values(parts)) observer.observe(part.table, {childList: true, subtree: true, characterData: true});
    }

    function setupFamilyTabs(menu, panes) {
        const links = Array.from(menu.querySelectorAll(':scope > li[data-tab] > a'));
        menu.setAttribute('role', 'tablist');
        menu.setAttribute('aria-label', words('IP 协议版本', 'IP version'));
        function reflect() {
            for (const link of links) {
                const active = link.parentNode.classList.contains('cbi-tab');
                link.setAttribute('aria-selected', String(active));
                link.tabIndex = active ? 0 : -1;
            }
        }
        for (const link of links) {
            const name = link.parentNode.dataset.tab;
            const pane = panes.find(el => el.dataset.tab === name);
            if (!pane) continue;
            pane.id ||= 'qr-family-' + name;
            link.id ||= 'qr-tab-' + name;
            link.textContent = name === 'ipv4routing' ? 'IPv4' : 'IPv6';
            link.parentNode.setAttribute('role', 'presentation');
            link.setAttribute('role', 'tab');
            link.setAttribute('aria-controls', pane.id);
            pane.setAttribute('role', 'tabpanel');
            pane.setAttribute('aria-labelledby', link.id);
        }
        reflect();
        const observed = new MutationObserver(reflect);
        for (const link of links) observed.observe(link.parentNode, {attributes: true, attributeFilter: ['class']});
        menu.addEventListener('click', ev => {
            const link = ev.target.closest('a');
            if (!links.includes(link) || typeof window.L?.ui?.tabs?.switchTab === 'function') return;
            // In exported, standalone HTML the original native event listeners
            // are absent. Actual LuCI owns activation and session persistence.
            ev.preventDefault();
            const name = link.parentNode.dataset.tab;
            for (const anchor of links) {
                const active = anchor === link;
                anchor.parentNode.classList.toggle('cbi-tab', active);
                anchor.parentNode.classList.toggle('cbi-tab-disabled', !active);
            }
            for (const pane of panes) pane.dataset.tabActive = String(pane.dataset.tab === name);
            reflect();
        });
        menu.addEventListener('keydown', ev => {
            const index = links.indexOf(ev.target);
            if (index < 0) return;
            const next = {ArrowLeft: (index + links.length - 1) % links.length, ArrowRight: (index + 1) % links.length,
                Home: 0, End: links.length - 1, ' ': index}[ev.key];
            if (next === undefined) return;
            ev.preventDefault();
            links[next].focus({preventScroll: true});
            links[next].click();
        });
    }

    function mount(view = document.getElementById('view')) {
        if (!view) return false;
        const v4 = view.querySelector('div[data-tab="ipv4routing"][data-tab-title]');
        const v6 = view.querySelector('div[data-tab="ipv6routing"][data-tab-title]');
        if (!v4 || !v6 || v4.parentNode !== v6.parentNode) return false;
        const group = v4.parentNode;
        if (group.classList.contains('qr-panels')) return true;
        const menu = group.previousElementSibling;
        if (!menu?.matches('ul.cbi-tabmenu') || menu.querySelectorAll('li[data-tab] > a').length !== 2) return false;
        const panes = [v4, v6];
        const collections = panes.map(pane => Array.from(pane.querySelectorAll(':scope > table')));
        // Both stock views render neighbours, routes, and rules in that order.
        if (collections.some(tables => tables.length !== 3 || tables[1].rows[0]?.cells.length !== columns.length
            || tables.some(table => table.previousElementSibling?.tagName !== 'H3'))) return false;

        const nativeTitle = view.querySelector(':scope > h2');
        const blurb = nativeTitle?.nextElementSibling;
        if (blurb?.tagName === 'P') blurb.hidden = true;
        const heading = node('header', 'qr-head');
        const title = nativeTitle || node('h2');
        title.classList.add('qr-title');
        title.textContent = words('路由状态', 'Routing status');
        const sub = node('p', 'qr-sub', words(
            '查看内核实时路由表、ARP/NDP 邻居缓存与策略路由规则。',
            'Inspect live kernel routing tables, ARP/NDP neighbours and policy rules.'
        ));
        heading.append(title, sub);
        view.insertBefore(heading, menu);
        view.classList.add('ql-routing');
        menu.classList.add('qr-families');
        group.classList.add('qr-panels');
        setupFamilyTabs(menu, panes);
        panes.forEach((pane, index) => {
            pane.classList.add('qr-family');
            const [neighbors, routes, rules] = collections[index];
            enhanceFamily(pane, {routes, neighbors, rules});
        });
        return true;
    }

    window.QinglanRouting = {mount};
    function start() {
        const view = document.getElementById('view');
        if (!view || mount(view)) return;
        const observer = new MutationObserver(() => { if (mount(view)) observer.disconnect(); });
        observer.observe(view, {childList: true});
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
    else start();
})();
