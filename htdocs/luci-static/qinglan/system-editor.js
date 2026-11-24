/* SPDX-License-Identifier: Apache-2.0 */
(() => {
    'use strict';

    // Match the native option names, which are stable across translations.
    const groupsByTab = {
        general: [
            ['clock', '时间与时区', 'Time and timezone', '_systime zonename clock_timestyle clock_hourcycle'],
            ['identity', '设备信息', 'Device identity', 'hostname description notes']
        ],
        logging: [
            ['local', '本地日志', 'Local logging', 'log_size log_file conloglevel cronloglevel'],
            ['remote', '远程日志', 'Remote logging', 'log_ip log_port log_proto']
        ],
        timesync: [
            ['upstream', '上游时间源', 'Time sources', 'enabled use_dhcp server'],
            ['service', '对外授时', 'NTP service', 'enable_server interface']
        ],
        language: [
            ['appearance', '语言与主题', 'Language and theme', '_lang _mediaurlbase'],
            ['tables', '表格显示', 'Table display', '_tablefilters']
        ],
        zram: [
            ['memory', '压缩内存', 'Compressed memory', 'zram_size_mb zram_comp_algo']
        ]
    };
    const paneSelector = '#cbi-system-system > .cbi-section-node > [data-tab-title]';
    const valueSelector = '.cbi-value[data-name]';
    const isChinese = /^zh(?:$|[-_])/i.test(document.documentElement.lang);
    const icons = {clock: 'history', identity: 'server', local: 'file-clock', remote: 'network',
        upstream: 'history', service: 'radio-tower', appearance: 'globe', tables: 'list', memory: 'layers', other: 'settings'};
    const sprite = document.currentScript?.src
        ? new URL('icons.svg', document.currentScript.src).href : '/luci-static/qinglan/icons.svg';

    function groupHeading(group) {
        const heading = document.createElement('h4');
        heading.className = 'qse-group-title cbi-tab-descr';
        heading.dataset.qseGroup = group.key;
        heading.style.setProperty('--qse-row', '1');
        const ns = 'http://www.w3.org/2000/svg';
        const icon = document.createElementNS(ns, 'svg');
        icon.setAttribute('class', 'qse-group-icon');
        icon.setAttribute('aria-hidden', 'true');
        icon.setAttribute('focusable', 'false');
        icon.setAttribute('width', '18');
        icon.setAttribute('height', '18');
        icon.setAttribute('viewBox', '0 0 24 24');
        icon.setAttribute('fill', 'none');
        icon.setAttribute('stroke', 'currentColor');
        icon.setAttribute('stroke-width', '1.8');
        icon.setAttribute('stroke-linecap', 'round');
        icon.setAttribute('stroke-linejoin', 'round');
        const use = document.createElementNS(ns, 'use');
        use.setAttribute('href', sprite + '#' + icons[group.key]);
        icon.append(use);
        heading.append(icon, group.title);
        return heading;
    }

    function showClock(field) {
        const input = field.querySelector('input#localtime[readonly]');
        if (!input || input.nextElementSibling?.classList.contains('qse-clock-value')) return;
        const label = field.querySelector('.cbi-value-title');
        if (label?.tagName === 'LABEL') label.htmlFor = input.id;
        const display = document.createElement('span');
        display.className = 'qse-clock-value';
        display.setAttribute('aria-hidden', 'true');
        display.textContent = input.value;
        input.after(display);
    }

    function markPane(pane) {
        const spec = groupsByTab[pane.dataset.tab];
        if (!Array.isArray(spec)) return;

        const fields = [...pane.children].filter(child => child.matches(valueSelector));
        if (pane.dataset.tab === 'general') {
            const clock = fields.find(field => field.dataset.name === '_systime');
            if (clock) showClock(clock);
        }
        const groups = spec.map(([key, zh, en, names]) => {
            const keys = names.split(' ');
            return { key, title: isChinese ? zh : en, fields: keys.flatMap(name => fields.filter(f => f.dataset.name === name)) };
        });
        const known = new Set(groups.flatMap(group => group.fields));
        const other = fields.filter(field => !known.has(field));
        if (other.length) groups.push({key: 'other', title: isChinese ? '其他设置' : 'Other settings', fields: other});

        // LuCI uses the pane's direct children to determine tab availability.
        // Keep every native field there. Its own tab-description class excludes
        // our headings from the native empty-pane check.
        pane.classList.add('qse-pane');
        const headings = new Map([...pane.querySelectorAll(':scope > .qse-group-title')]
            .map(heading => [heading.dataset.qseGroup, heading]));

        // Walk backwards to leave controls in place when only a dependency
        // switched visibility, preserving widget identity and keyboard focus.
        const focused = pane.contains(document.activeElement) ? document.activeElement : null;
        let next = fields.at(-1)?.nextElementSibling || null;
        while (next?.classList.contains('qse-group-title')) next = next.nextElementSibling;
        for (const group of groups.reverse()) {
            if (!group.fields.length) continue;
            const heading = headings.get(group.key) || groupHeading(group);
            headings.delete(group.key);
            const visible = group.fields.filter(field => !field.matches('[hidden],.hidden,.cbi-value-inactive,.cbi-value-hidden'));
            heading.hidden = visible.length === 0;
            let row = visible.length + 1;
            for (let i = group.fields.length - 1; i >= 0; i--) {
                const field = group.fields[i];
                field.dataset.qseGroup = group.key;
                field.classList.toggle('qse-first', field === visible[0]);
                field.classList.toggle('qse-last', field === visible.at(-1));
                if (visible.includes(field)) field.style.setProperty('--qse-row', String(row--));
                if (field.nextElementSibling !== next) {
                    if (pane.moveBefore) pane.moveBefore(field, next);
                    else pane.insertBefore(field, next);
                }
                next = field;
            }
            if (heading.nextElementSibling !== next) pane.insertBefore(heading, next);
            next = heading;
        }
        for (const heading of headings.values()) heading.remove();
        if (focused && pane.contains(focused) && document.activeElement !== focused)
            focused.focus({preventScroll: true});
    }

    function start() {
        const view = document.getElementById('view');
        if (!view || document.body.dataset.page !== 'admin-system-system') return;
        view.querySelectorAll(paneSelector).forEach(markPane);
        // The LuCI poller writes to the input's value property without emitting
        // events. Mirror its actual string, including through form rerenders.
        const timer = setInterval(() => {
            if (!view.isConnected) return clearInterval(timer);
            if (document.hidden) return;
            for (const display of view.querySelectorAll('#localtime + .qse-clock-value')) {
                const text = display.previousElementSibling.value;
                if (display.textContent !== text) display.textContent = text;
            }
        }, 1000);
        new MutationObserver(records => {
            const panes = new Set();
            for (const record of records) {
                const element = record.target;
                if (record.type === 'attributes') {
                    if (!element.matches(valueSelector) || !element.parentElement?.matches(paneSelector)) continue;
                    if (record.attributeName === 'class') {
                        const oldHidden = /(?:^|\s)(?:hidden|cbi-value-inactive|cbi-value-hidden)(?:\s|$)/.test(record.oldValue || '');
                        if (oldHidden === element.matches('.hidden,.cbi-value-inactive,.cbi-value-hidden')) continue;
                    }
                    panes.add(element.parentElement);
                } else if (element.matches(paneSelector)) {
                    if ([...record.addedNodes, ...record.removedNodes].some(n => n.nodeType === 1 && n.matches(valueSelector)))
                        panes.add(element);
                } else {
                    for (const node of record.addedNodes) {
                        if (node.nodeType !== 1) continue;
                        if (node.matches(paneSelector)) panes.add(node);
                        node.querySelectorAll(paneSelector).forEach(pane => panes.add(pane));
                    }
                }
            }
            for (const pane of panes) if (view.contains(pane)) markPane(pane);
        }).observe(view, {childList: true, subtree: true, attributes: true,
            attributeFilter: ['class', 'hidden'], attributeOldValue: true});
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
    else start();
})();
