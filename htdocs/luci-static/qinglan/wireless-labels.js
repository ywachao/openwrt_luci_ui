/* SPDX-License-Identifier: Apache-2.0 */
(() => {
    'use strict';
    const names = window.QinglanWirelessNames;
    if (!names?.simplified) return;
    const statusLabels = names.statusLabels;
    const channelAnalysis = document.body.dataset.page === 'admin-status-channel_analysis';
    const fieldLabels = {
        ssid: '网络名称（ESSID）',
        bssid: statusLabels.BSSID,
        mesh_id: statusLabels['Mesh ID'],
        rxldpc: '接收纠错编码（Rx LDPC）',
        ldpc: '发送纠错编码（Tx LDPC）',
        per_sta_vif: '按客户端分配 VLAN（RADIUS）',
        gcmp256: '成对加密算法（GCMP-256）',
        nasid: '网络接入服务器标识（NAS ID）',
        ft_over_ds: '快速漫游方式（FT）'
    };
    const standards = {
        '': '传统模式（802.11a/b/g）', n: 'Wi-Fi 4（802.11n）', ac: 'Wi-Fi 5（802.11ac）',
        ax: 'Wi-Fi 6（802.11ax）', be: 'Wi-Fi 7（802.11be）'
    };

    // Update only native display text. LuCI owns the elements, attributes and values.
    function write(node, value) {
        if (node?.nodeType === Node.TEXT_NODE && value && node.data !== value) node.data = value;
    }

    function localizeStatus(scope) {
        const inModal = !!scope.closest?.('[data-name="_wifistat_modal"]') || scope.dataset?.name === '_wifistat_modal';
        for (const key of scope.querySelectorAll('.nowrap > strong')) {
            const field = key.textContent.replace(/[:：]\s*$/, '').trim();
            if (!inModal && Object.hasOwn(statusLabels, field)) write(key.firstChild, statusLabels[field] + '：');
            const value = key.nextSibling;
            if (value?.nodeType !== Node.TEXT_NODE) continue;
            const rawVal = value.data.trim();
            if (field === '模式' || field === '工作模式') write(value, names.role(rawVal));
            if (field === '国家' || field === '国家代码') write(value, names.country(rawVal));
        }
    }

    function hardwareName(value) {
        if (value === 'Generic unknown') return '无线控制器（型号未知）';
        return value.replace(/^Generic (?=802\.11)/, '通用无线控制器 ').replace(/ unknown$/, '（无线标准未知）');
    }

    function localizeList(view) {
        const radios = new Map();
        for (const row of view.querySelectorAll('.cbi-section-table-row[data-sid]')) {
            const status = row.querySelector('[data-name="_stat"]');
            if (!status) continue;
            const hardware = status.querySelector('big > strong');
            if (hardware) {
                const id = row.dataset.sid;
                const channel = status.querySelector('big + div > .nowrap')?.textContent || '';
                const label = names.radio(id, channel);
                radios.set(id, label);
                write(row.querySelector('[data-name="_badge"] .ifacebadge')?.lastChild, ' ' + label);
                write(hardware.firstChild, hardwareName(hardware.textContent));
            } else {
                localizeStatus(status);
            }
        }
        for (const icon of view.querySelectorAll('#wifi_assoclist_table .ifacebadge[data-ifname] > img[title]')) {
            const raw = /^(.*?) Wireless Controller \(([^()]+)\)$/.exec(icon.title);
            if (raw && radios.has(raw[2])) icon.title = hardwareName(raw[1]) + ' · ' + radios.get(raw[2]);
        }
    }

    function localizeEditor(modal, status) {
        localizeStatus(status);
        for (const label of modal.querySelectorAll('.cbi-value[data-name] > .cbi-value-title')) {
            const key = label.parentElement.dataset.name;
            if (Object.hasOwn(fieldLabels, key)) write((label.querySelector('abbr') || label).firstChild, fieldLabels[key]);
        }
        for (const option of modal.querySelectorAll('[data-name="_freq"] select.mode option[value]')) {
            if (Object.hasOwn(standards, option.value)) write(option.firstChild, standards[option.value]);
        }
        for (const option of modal.querySelectorAll('[data-name="_freq"] select.channel option[value]')) {
            write(option.firstChild, option.value === 'auto' ? '自动选择' : option.text.replace(/\bMhz\b/, 'MHz'));
        }
        for (const option of modal.querySelectorAll('[data-name="country"] select option[value]')) {
            if (!option.text.startsWith(option.value + ' - ')) continue;
            const label = names.country(option.value);
            if (label !== option.value) write(option.firstChild, label);
        }
        for (const option of modal.querySelectorAll('[data-name="encryption"] select option[value]')) {
            write(option.firstChild, option.text.replace(/\bMixed Mode\b/gi, '混合模式'));
        }
        const ft = modal.querySelector('[data-name="ft_over_ds"] select');
        write(ft?.querySelector('option[value="0"]')?.firstChild, '通过无线链路（FT over the Air）');
        write(ft?.querySelector('option[value="1"]')?.firstChild, '通过分布系统（FT over DS）');
    }

    function localizeScan(modal) {
        const table = modal.querySelector(':scope > table');
        if (!table || !modal.querySelector(':scope > .right button[data-state]')) return;
        for (const header of table.querySelectorAll('th')) {
            const key = header.textContent.trim();
            if (Object.hasOwn(statusLabels, key)) write(header.firstChild, statusLabels[key]);
        }
        // The native scan table has a dedicated mode column. SSIDs are free text.
        for (const cell of table.querySelectorAll('tr:not(.placeholder) > td:nth-child(4) > span')) {
            write(cell.firstChild, names.role(cell.textContent));
        }
    }

    function localizeChannelTable(table) {
        const titles = table.rows[0];
        if (!titles?.classList.contains('table-titles')) return;
        for (const header of titles.cells) {
            const key = header.textContent.trim();
            const mode = key === '模式' || key === 'Mode';
            const title = mode ? '模式' : Object.hasOwn(statusLabels, key) ? statusLabels[key] : key;
            if (!mode && !Object.values(statusLabels).includes(title)) continue;
            write((header.querySelector(':scope > span') || header).firstChild, title);
            for (const row of table.rows) {
                const cell = row.cells[header.cellIndex];
                if (cell?.tagName !== 'TD' || cell.colSpan !== 1) continue;
                if (cell.hasAttribute('data-title') && cell.dataset.title !== title) cell.dataset.title = title;
                if (mode) {
                    const value = (cell.querySelector(':scope > span') || cell).firstChild;
                    if (value?.nodeType !== Node.TEXT_NODE) continue;
                    const raw = value.data.trim();
                    const translated = names.role(raw);
                    if (translated !== raw) write(value, translated);
                }
            }
        }
    }

    let scheduled = false;
    function refresh() {
        scheduled = false;
        const view = document.getElementById('view');
        if (channelAnalysis) {
            if (!view) return;
            for (const tab of view.querySelectorAll('.cbi-tabmenu [data-tab] > a')) {
                const match = /^(.+)\s+\(([\d.]+\s*GHz)\)$/i.exec(tab.textContent.trim());
                if (match) write(tab.firstChild, names.radio(match[1], match[2]));
            }
            view.querySelectorAll('[data-tab] > table.table').forEach(localizeChannelTable);
            return;
        }
        if (view) localizeList(view);
        const modal = document.querySelector('#modal_overlay .modal');
        if (modal) {
            const status = modal.querySelector('[data-name="_wifistat_modal"]');
            if (status) localizeEditor(modal, status);
            else localizeScan(modal);
        }
    }
    // The view replaces its status cells on each poll and rebuilds options on a band change.
    new MutationObserver(records => {
        if (!scheduled && records.some(r => r.addedNodes.length && (
            r.target.closest?.('#view, #modal_overlay') ||
            [...r.addedNodes].some(n => n.matches?.('#view, #modal_overlay'))))) {
            scheduled = true;
            requestAnimationFrame(refresh);
        }
    }).observe(document.body, { childList: true, subtree: true });
    refresh();
})();
