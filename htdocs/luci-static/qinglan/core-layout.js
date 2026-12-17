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
    function buildPageHead(view, eyebrow, titleText, descText, rightEl) {
        if (view.querySelector(':scope > .qw-head-group')) return view.querySelector(':scope > .qw-head-group');
        const head = make('div', 'qw-head-group');
        const left = make('div', 'qw-head-left');
        left.append(
            make('div', 'qw-eyebrow', eyebrow),
            make('h2', 'qw-title', titleText),
            make('p', 'qw-desc', descText)
        );
        head.append(left);
        if (rightEl) {
            const right = make('div', 'qw-head-right');
            right.append(rightEl);
            head.append(right);
        }
        view.prepend(head);
        return head;
    }
    function relocateSubtabs(view, anchor) {
        const container = view.closest('.container') || view.parentElement;
        const tabmenu = container?.querySelector('#tabmenu');
        if (!tabmenu || tabmenu.style.display === 'none' || !tabmenu.querySelector('ul.tabs > li')) return;
        tabmenu.classList.add('qw-subtabs');
        if (anchor && anchor.parentElement === view) {
            if (anchor.nextElementSibling !== tabmenu) anchor.after(tabmenu);
        } else if (tabmenu.parentElement !== view) {
            view.prepend(tabmenu);
        }
    }
    function setupFirewall(view) {
        buildPageHead(
            view,
            label('状态监控 · 防火墙实时规则', 'Monitoring · Firewall Rules'),
            label('防火墙规则', 'Firewall Rules'),
            label('查看内核 nftables 实时生效的流量表、钩子链优先级与匹配动作。', 'Inspect live kernel nftables tables, hook chains, priorities and rule actions.')
        );
        const oldH2 = view.querySelector(':scope > h2:not(.qw-title)');
        if (oldH2) oldH2.hidden = true;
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
    function setupChannelAnalysis(view) {
        const titleSec = view.querySelector('.cbi-title-section');
        const nativeRescan = titleSec?.querySelector('button.cbi-button');
        const actionBtn = make('button', 'qw-channel-rescan', label('重新扫描周边信道', 'Rescan channels'));
        actionBtn.type = 'button';
        actionBtn.addEventListener('click', () => {
            if (!nativeRescan) return;
            const wasDisabled = nativeRescan.disabled;
            if (wasDisabled) nativeRescan.disabled = false;
            nativeRescan.click();
            if (wasDisabled) nativeRescan.disabled = true;
        });

        buildPageHead(
            view,
            label('状态监控 · 无线频谱', 'Monitoring · Wi-Fi Spectrum'),
            label('信道分析', 'Channel Analysis'),
            label('扫描周围 2.4GHz 与 5GHz 无线信道占用及邻频干扰，辅助选择最干净稳定的 Wi-Fi 工作信道。', 'Scan nearby 2.4GHz and 5GHz Wi-Fi channel occupancy and interference.'),
            actionBtn
        );
        if (titleSec) titleSec.hidden = true;

        if (!view.querySelector('.qw-channel-bands')) {
            const bands = make('div', 'qw-channel-bands');
            const mkBand = (kicker, title, badge, hint) => {
                const card = make('article', 'qw-band-card');
                const top = make('div', 'qw-band-top');
                top.append(make('span', 'qw-band-kicker', kicker), make('span', 'qw-band-pill', badge));
                card.append(top, make('strong', 'qw-band-title', title), make('p', 'qw-band-desc', hint));
                return card;
            };
            bands.append(
                mkBand('2.4 GHz · 802.11ax', label('推荐非重叠信道：1 / 6 / 11', 'Recommended: CH 1 / 6 / 11'), '20 / 40 MHz', label('穿墙能力强、物联网与电视设备常用，建议优先选用干扰最小的 1、6 或 11 信道。', 'Best range for smart home & IoT devices; pick least crowded of CH 1, 6, or 11.')),
                mkBand('5 GHz · 802.11ax', label('推荐高频信道：36–48 / 149–161', 'Recommended: CH 36–48 / 149–161'), '80 / 160 MHz', label('高速低延迟主力频段，避开周边强信号邻频可显著提升局域网吞吐与稳定性。', 'Primary high-throughput band; avoid overlapping neighbour channels for peak Wi-Fi 6 speed.'))
            );
            view.querySelector(':scope > .qw-head-group')?.after(bands);
        }

        const hasGraph = view.querySelector('#channel_graph, svg, table');
        if (!hasGraph && !view.querySelector('.qw-channel-panel')) {
            const panel = make('section', 'qw-channel-panel');
            const phead = make('div', 'qw-panel-bar');
            phead.append(make('h3', '', label('周边无线频谱与 AP 列表', 'Nearby spectrum & access points')), make('span', 'qw-band-pill', label('等待扫描', 'Idle')));
            const body = make('div', 'qw-channel-empty');
            const cta = make('button', 'qw-channel-rescan', label('立即开始扫描', 'Start channel scan'));
            cta.type = 'button';
            cta.addEventListener('click', () => actionBtn.click());
            body.append(
                make('strong', '', label('尚未采集周边无线信道数据', 'No channel scan data yet')),
                make('p', '', label('点击下方按钮或右上角「重新扫描周边信道」，路由器将在数秒内采集周围 AP 信号强度并绘制信道干扰分布图。', 'Click Scan to capture nearby access point signal levels and channel distribution.')),
                cta
            );
            panel.append(phead, body);
            view.append(panel);
        } else if (hasGraph) {
            view.querySelector('.qw-channel-panel')?.remove();
        }
    }
    function setupTelemetry(view) {
        const route = document.body.dataset.page || '';
        const rtMeta = {
            'admin-status-realtime-load': [
                label('状态监控 · 实时遥测', 'Monitoring · Realtime'),
                label('系统负载', 'System Load'),
                label('实时追踪 1 分钟、5 分钟与 15 分钟 CPU 平均负载变化，评估路由器并发处理余量。', 'Track 1m, 5m and 15m average CPU load in real time.'),
                label('CPU 平均负载趋势', 'CPU Load History')
            ],
            'admin-status-realtime-bandwidth': [
                label('状态监控 · 实时遥测', 'Monitoring · Realtime'),
                label('实时带宽', 'Realtime Bandwidth'),
                label('按物理网口与逻辑接口实时监测入站/出站吞吐速率、均值与峰值。', 'Monitor live inbound/outbound throughput, average and peak rates per interface.'),
                label('接口带宽趋势', 'Bandwidth History')
            ],
            'admin-status-realtime-wireless': [
                label('状态监控 · 实时遥测', 'Monitoring · Realtime'),
                label('无线信号监控', 'Wireless Telemetry'),
                label('实时监测无线射频接口的信号强度、噪声底噪与传输速率波动。', 'Monitor live Wi-Fi signal strength, noise floor and link rate.'),
                label('无线信号趋势', 'Wireless Signal History')
            ],
            'admin-status-realtime-connections': [
                label('状态监控 · 实时遥测', 'Monitoring · Realtime'),
                label('活跃连接监控', 'Active Connections'),
                label('实时统计 UDP / TCP 并发连接数曲线，并按 IP、协议或端口检索当前活跃会话。', 'Track live UDP/TCP connection counts and filter active sessions.'),
                label('并发连接趋势', 'Connection Count History')
            ]
        }[route];

        if (rtMeta) {
            const head = buildPageHead(view, rtMeta[0], rtMeta[1], rtMeta[2]);
            for (const old of view.querySelectorAll('h2:not(.qw-title), .cbi-map-descr')) {
                if (!old.closest('.qw-head-group')) old.hidden = true;
            }
            relocateSubtabs(view, head);
        }

        if (route === 'admin-status-realtime-bandwidth') setupBandwidth(view);
        for (const table of view.querySelectorAll('table:not(.qw-graph-stats)')) {
            if (!table.querySelector('td[id$="_cur"]')) continue;
            table.classList.add('qw-graph-stats');
            const parent = table.parentElement;
            const graph = [...parent.children].find(node => node.tagName === 'DIV' && node.querySelector('svg'));
            if (graph) {
                graph.classList.add('qw-plot');
                parent.classList.add('qw-telemetry');
                if (rtMeta && route !== 'admin-status-realtime-bandwidth' && !parent.querySelector(':scope > .qw-panel-bar')) {
                    const bar = make('div', 'qw-panel-bar');
                    bar.append(make('h3', '', rtMeta[3]), make('span', 'qw-band-pill', label('最近 4 分钟 · 3 秒采样', '4m window · 3s interval')));
                    parent.prepend(bar);
                }
            }
        }
        // Connections page: separate active connection search & table cleanly into its own visual section
        if (route === 'admin-status-realtime-connections') {
            const filterRow = view.querySelector('input[placeholder*="192.168"], input#filter')?.closest('div');
            if (filterRow && !filterRow.classList.contains('qw-conn-toolbar')) {
                filterRow.classList.add('qw-conn-toolbar');
            }
            const connTable = view.querySelector('table#connections, table.table:not(.qw-graph-stats)');
            if (connTable && !connTable.classList.contains('qw-conn-table')) {
                connTable.classList.add('qw-conn-table');
            }
        }
    }
    function start() {
        if (!document.body.classList.contains('ql-core')) return;
        const view = document.getElementById('view');
        if (!view) return;
        const route = document.body.dataset.page;
        const update = route === 'admin-status-nftables' ? setupFirewall :
            route === 'admin-status-channel_analysis' ? setupChannelAnalysis :
            route?.startsWith('admin-status-realtime') ? setupTelemetry : null;
        if (!update) return;
        view.classList.add(
            route === 'admin-status-nftables' ? 'qw-firewall' :
            route === 'admin-status-channel_analysis' ? 'qw-channel' : 'qw-realtime'
        );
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
