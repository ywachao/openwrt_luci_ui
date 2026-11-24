/* SPDX-License-Identifier: Apache-2.0
 * Presentation for native, read-only LuCI views. LuCI owns the data and controls. */
(() => {
    'use strict';
    const chinese = document.documentElement.lang.toLowerCase().startsWith('zh');
    const label = (zh, en) => chinese ? zh : en;
    const firewalls = new WeakMap();
    const make = (tag, cls, text) => {
        const node = document.createElement(tag);
        node.className = cls;
        if (text) node.textContent = text;
        return node;
    };

    function mountChains(table) {
        if (firewalls.has(table)) return;
        const list = table.querySelector(':scope > .nft-chains');
        const panels = Array.from(list?.children || []).filter(p => p.matches('.nft-chain') && p.querySelector('h4[id]'));
        if (!panels.length) return;
        const title = table.querySelector(':scope > .cbi-section > h3');
        const directory = make('nav', 'qw-chain-rail');
        const select = make('select', 'qw-chain-select');
        const name = label('规则链', 'Chains');
        directory.setAttribute('aria-label', name);
        select.setAttribute('aria-label', name);
        const caption = make('div', 'qw-chain-caption', name);
        caption.append(make('span', 'qw-chain-total', String(panels.length)));
        directory.append(caption, select);
        const buttons = new Map();
        const chains = new Map();
        function activate(id) {
            if (!chains.has(id)) return;
            for (const [key, panel] of chains) {
                panel.hidden = key !== id;
                buttons.get(key).setAttribute('aria-pressed', String(key === id));
            }
            select.value = id;
        }
        function go(id) {
            activate(id);
            // Native rule links use the original chain heading as their URL fragment.
            const url = new URL(location.href);
            url.hash = id;
            if (url.hash !== location.hash) history.pushState(null, '', url);
        }
        panels.forEach(panel => {
            const heading = panel.querySelector('h4[id]');
            const id = heading.id;
            const short = id.substring(id.indexOf('.') + 1);
            const button = make('button', 'qw-chain-item');
            button.type = 'button';
            button.dataset.qwLocal = '';
            button.setAttribute('aria-controls', id);
            button.append(make('span', 'qw-chain-name', short));
            const count = [...panel.querySelectorAll('.nft-rules tr')].filter(row => row.querySelector('td') && !row.matches('.placeholder') && !row.querySelector('td[colspan]')).length;
            button.append(make('span', 'qw-rule-count', String(count)));
            button.onclick = () => go(id);
            const opt = make('option', '', short + ' (' + count + ')');
            opt.value = id;
            select.append(opt);
            directory.append(button);
            buttons.set(id, button);
            chains.set(id, panel);
        });
        select.onchange = () => go(select.value);
        list.before(directory);
        table.classList.add('qw-chain-browser');
        if (title) title.parentElement.classList.add('qw-chain-table-title');
        const first = panels[0].querySelector('h4[id]').id;
        firewalls.set(table, {activate, chains, first});
        activate(chains.has(fragment()) ? fragment() : first);
    }
    function fragment() {
        try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; }
    }
    function followFragment() {
        const id = fragment();
        document.querySelectorAll('.qw-chain-browser').forEach(table => {
            const state = firewalls.get(table);
            if (state && (!id || state.chains.has(id))) state.activate(id || state.first);
        });
    }
    function setupFirewall(view) {
        view.querySelectorAll('.nft-table').forEach(mountChains);
        if (view.dataset.qwChainLinks) return;
        view.dataset.qwChainLinks = '1';
        view.addEventListener('click', event => {
            const link = event.target.closest('a[href^="#"]');
            if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            let id;
            try { id = decodeURIComponent(link.hash.slice(1)); } catch { return; }
            const localState = firewalls.get(link.closest('.nft-table'));
            if (localState?.chains.has(id)) localState.activate(id);
            else document.getElementById(id)?.closest('.nft-table') && firewalls.get(document.getElementById(id).closest('.nft-table'))?.activate(id);
        });
        window.addEventListener('hashchange', followFragment);
        window.addEventListener('popstate', followFragment);
    }
    const bandwidthMenus = new WeakSet();
    function setupBandwidth(view) {
        const menu = view.querySelector('#map > ul.cbi-tabmenu');
        if (!menu || bandwidthMenus.has(menu) || !menu.querySelector('li[data-tab] > a')) return;
        const bar = make('div', 'qw-bandwidth-bar');
        const heading = make('h3', 'qw-bandwidth-title', label('带宽趋势', 'Bandwidth history'));
        const meta = make('div', 'qw-bandwidth-source');
        const caption = make('span', 'qw-source-label', label('监测接口', 'Interface'));
        const name = make('span', 'qw-source-name');
        const select = make('select', 'qw-source-select');
        select.setAttribute('aria-label', caption.textContent);
        meta.append(caption, name, select);
        bar.append(heading, meta);
        menu.before(bar);
        function options() {
            return [...menu.children].filter(li => li.dataset.tab && !li.hidden && li.style.display !== 'none'
                && li.querySelector(':scope > a'));
        }
        function reflect() {
            const items = options();
            const active = items.find(li => li.classList.contains('cbi-tab')) || items[0];
            if (!active) {
                bar.hidden = true;
                if (menu.classList.contains('qw-native-devices')) menu.classList.remove('qw-native-devices');
                return;
            }
            bar.hidden = false;
            menu.parentNode.classList.add('qw-bandwidth-map');
            if (!menu.classList.contains('qw-native-devices')) menu.classList.add('qw-native-devices');
            const single = items.length === 1;
            name.hidden = !single;
            select.hidden = single;
            name.textContent = active.querySelector('a').textContent.trim() || active.dataset.tab;
            if (single) return;
            const next = items.map(li => [li.dataset.tab, li.querySelector('a').textContent.trim() || li.dataset.tab]);
            if (next.length !== select.options.length || next.some(([value, text], i) =>
                value !== select.options[i].value || text !== select.options[i].text)) {
                select.replaceChildren(...next.map(([value, text]) => new Option(text, value)));
            }
            select.value = active.dataset.tab;
        }
        select.onchange = () => {
            options().find(li => li.dataset.tab === select.value)?.querySelector('a').click();
            reflect();
        };
        bandwidthMenus.add(menu);
        new MutationObserver(reflect).observe(menu, {attributes:true, attributeFilter:['class','style','hidden','data-tab'],
            childList:true, characterData:true, subtree:true});
        reflect();
    }
    function setupTelemetry(view) {
        if (document.body.dataset.page === 'admin-status-realtime-bandwidth') setupBandwidth(view);
        for (const table of view.querySelectorAll('table:not(.qw-graph-stats)')) {
            if (!table.querySelector('td[id$="_cur"]')) continue;
            table.classList.add('qw-graph-stats');
            const parent = table.parentElement;
            const graph = [...parent.children].find(node => node.tagName === 'DIV' && node.querySelector('svg'));
            if (graph) {
                graph.classList.add('qw-plot');
                parent.classList.add('qw-telemetry');
            }
        }
    }
    function start() {
        if (!document.body.classList.contains('ql-core')) return;
        const view = document.getElementById('view');
        if (!view) return;
        const route = document.body.dataset.page;
        const update = route === 'admin-status-nftables' ? setupFirewall :
            route?.startsWith('admin-status-realtime') ? setupTelemetry : null;
        if (!update) return;
        view.classList.add(route === 'admin-status-nftables' ? 'qw-firewall' : 'qw-realtime');
        update(view);
        const target = route === 'admin-status-nftables' ? '.nft-table,.nft-chains,.nft-chain' : 'table,td[id$="_cur"],svg,ul.cbi-tabmenu,li[data-tab]';
        let scheduled = false;
        new MutationObserver(records => {
            if (scheduled || !records.some(record => [...record.addedNodes].some(n => n.nodeType === 1 && (n.matches(target) || n.querySelector(target))))) return;
            scheduled = true;
            requestAnimationFrame(() => { scheduled = false; update(view); });
        }).observe(view, {childList: true, subtree: true});
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});
    else start();
})();
