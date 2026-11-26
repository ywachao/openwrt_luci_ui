/* SPDX-License-Identifier: GPL-2.0-or-later */
(() => {
    'use strict';

    const modules = [
        ['network', 'Network', '网络'],
        ['ports', 'Port status', '端口状态'],
        ['wifi', 'Wireless', '无线'],
        ['dhcp', 'DHCP Leases', 'DHCP 租约'],
        ['system', 'System', '系统'],
        ['memory', 'Memory', '内存'],
        ['storage', 'Storage', '存储']
    ];
    const chinese = /^zh(?:$|[-_])/i.test(document.documentElement.lang);
    const wifiNames = window.QinglanWirelessNames;

    function label(english, simplifiedChinese) {
        const localized = typeof window._ === 'function' ? window._(english) : english;
        return chinese && localized === english ? simplifiedChinese : localized;
    }

    function element(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function cardTitle(card) {
        // The native heading contains the translated title followed by a toggle.
        const heading = card.querySelector(':scope > .cbi-title > h3');
        return Array.from(heading.childNodes)
            .filter(node => node.nodeType === Node.TEXT_NODE)
            .map(node => node.textContent).join('').trim();
    }

    function nativeFields(card) {
        const fields = new Map();
        const body = card?.querySelector(':scope > .cbi-title + div');
        if (!body || body.hidden || card.hidden || body.style.display === 'none' || card.style.display === 'none')
            return fields;
        for (const row of body.querySelectorAll('table tr')) {
            if (row.cells.length === 2) fields.set(row.cells[0].textContent.trim(), row.cells[1]);
        }
        return fields;
    }

    function fieldText(cell) {
        const value = cell?.textContent.trim();
        return value && value !== '?' && value !== '-' ? value : '';
    }


    /*!
     * Lucide 0.468.0
     * https://github.com/lucide-icons/lucide/tree/f12b0de177fbc2a6795e99be065887e72b237123
     *
     * ISC License
     *
     * Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.
     *
     * Permission to use, copy, modify, and/or distribute this software for any
     * purpose with or without fee is hereby granted, provided that the above
     * copyright notice and this permission notice appear in all copies.
     *
     * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
     * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
     * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
     * ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
     * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
     * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
     * OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
     *
     * Feather v4.29.2
     * https://github.com/feathericons/feather/tree/1b002399e8758fb2bccea4d07312dc9e0f43dcb8
     *
     * The MIT License (MIT)
     *
     * Copyright (c) 2013-2023 Cole Bemis
     *
     * Permission is hereby granted, free of charge, to any person obtaining a copy
     * of this software and associated documentation files (the "Software"), to deal
     * in the Software without restriction, including without limitation the rights
     * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
     * copies of the Software, and to permit persons to whom the Software is
     * furnished to do so, subject to the following conditions:
     *
     * The above copyright notice and this permission notice shall be included in all
     * copies or substantial portions of the Software.
     *
     * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
     * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
     * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
     * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
     * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
     * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
     * SOFTWARE.
     */
    const lucideGeometry = {
        "activity": [["path", {"d": "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"}]],
        "clock-3": [["circle", {"cx": "12", "cy": "12", "r": "10"}], ["polyline", {"points": "12 6 12 12 16.5 12"}]],
        "cpu": [["rect", {"width": "16", "height": "16", "x": "4", "y": "4", "rx": "2"}], ["rect", {"width": "6", "height": "6", "x": "9", "y": "9", "rx": "1"}], ["path", {"d": "M15 2v2"}], ["path", {"d": "M15 20v2"}], ["path", {"d": "M2 15h2"}], ["path", {"d": "M2 9h2"}], ["path", {"d": "M20 15h2"}], ["path", {"d": "M20 9h2"}], ["path", {"d": "M9 2v2"}], ["path", {"d": "M9 20v2"}]],
        "wifi": [["path", {"d": "M12 20h.01"}], ["path", {"d": "M2 8.82a15 15 0 0 1 20 0"}], ["path", {"d": "M5 12.859a10 10 0 0 1 14 0"}], ["path", {"d": "M8.5 16.429a5 5 0 0 1 7 0"}]],
        "wifi-off": [["path", {"d": "M12 20h.01"}], ["path", {"d": "M8.5 16.429a5 5 0 0 1 7 0"}], ["path", {"d": "M5 12.859a10 10 0 0 1 5.17-2.69"}], ["path", {"d": "M19 12.859a10 10 0 0 0-2.007-1.523"}], ["path", {"d": "M2 8.82a15 15 0 0 1 4.177-2.643"}], ["path", {"d": "M22 8.82a15 15 0 0 0-11.288-3.764"}], ["path", {"d": "m2 2 20 20"}]],
        "signal": [["path", {"d": "M2 20h.01"}], ["path", {"d": "M7 20v-4"}], ["path", {"d": "M12 20v-8"}], ["path", {"d": "M17 20V8"}], ["path", {"d": "M22 4v16"}]],
        "ethernet-port": [["path", {"d": "m15 20 3-3h2a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2l3 3z"}], ["path", {"d": "M6 8v1"}], ["path", {"d": "M10 8v1"}], ["path", {"d": "M14 8v1"}], ["path", {"d": "M18 8v1"}]],
        "cable": [["path", {"d": "M17 21v-2a1 1 0 0 1-1-1v-1a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1"}], ["path", {"d": "M19 15V6.5a1 1 0 0 0-7 0v11a1 1 0 0 1-7 0V9"}], ["path", {"d": "M21 21v-2h-4"}], ["path", {"d": "M3 5h4V3"}], ["path", {"d": "M7 5a1 1 0 0 1 1 1v1a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1V3"}]],
        "arrow-up-right": [["path", {"d": "M7 7h10v10"}], ["path", {"d": "M7 17 17 7"}]],
        "chevron-down": [["path", {"d": "m6 9 6 6 6-6"}]],
        "layout-dashboard": [["rect", {"width": "7", "height": "9", "x": "3", "y": "3", "rx": "1"}], ["rect", {"width": "7", "height": "5", "x": "14", "y": "3", "rx": "1"}], ["rect", {"width": "7", "height": "9", "x": "14", "y": "12", "rx": "1"}], ["rect", {"width": "7", "height": "5", "x": "3", "y": "16", "rx": "1"}]],
        "panels-top-left": [["rect", {"width": "18", "height": "18", "x": "3", "y": "3", "rx": "2"}], ["path", {"d": "M3 9h18"}], ["path", {"d": "M9 21V9"}]],
        "server": [["rect", {"width": "20", "height": "8", "x": "2", "y": "2", "rx": "2", "ry": "2"}], ["rect", {"width": "20", "height": "8", "x": "2", "y": "14", "rx": "2", "ry": "2"}], ["line", {"x1": "6", "x2": "6.01", "y1": "6", "y2": "6"}], ["line", {"x1": "6", "x2": "6.01", "y1": "18", "y2": "18"}]],
        "blocks": [["rect", {"width": "7", "height": "7", "x": "14", "y": "3", "rx": "1"}], ["path", {"d": "M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3"}]],
        "network": [["rect", {"x": "16", "y": "16", "width": "6", "height": "6", "rx": "1"}], ["rect", {"x": "2", "y": "16", "width": "6", "height": "6", "rx": "1"}], ["rect", {"x": "9", "y": "2", "width": "6", "height": "6", "rx": "1"}], ["path", {"d": "M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"}], ["path", {"d": "M12 12V8"}]],
        "log-out": [["path", {"d": "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"}], ["polyline", {"points": "16 17 21 12 16 7"}], ["line", {"x1": "21", "x2": "9", "y1": "12", "y2": "12"}]],
        "menu": [["line", {"x1": "4", "x2": "20", "y1": "12", "y2": "12"}], ["line", {"x1": "4", "x2": "20", "y1": "6", "y2": "6"}], ["line", {"x1": "4", "x2": "20", "y1": "18", "y2": "18"}]],
        "circle-help": [["circle", {"cx": "12", "cy": "12", "r": "10"}], ["path", {"d": "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"}], ["path", {"d": "M12 17h.01"}]],
        "list": [["path", {"d": "M3 12h.01"}], ["path", {"d": "M3 18h.01"}], ["path", {"d": "M3 6h.01"}], ["path", {"d": "M8 12h13"}], ["path", {"d": "M8 18h13"}], ["path", {"d": "M8 6h13"}]],
        "router": [["rect", {"width": "20", "height": "8", "x": "2", "y": "14", "rx": "2"}], ["path", {"d": "M6.01 18H6"}], ["path", {"d": "M10.01 18H10"}], ["path", {"d": "M15 10v4"}], ["path", {"d": "M17.84 7.17a4 4 0 0 0-5.66 0"}], ["path", {"d": "M20.66 4.34a8 8 0 0 0-11.31 0"}]],
        "settings": [["path", {"d": "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"}], ["circle", {"cx": "12", "cy": "12", "r": "3"}]],
        "sun": [["circle", {"cx": "12", "cy": "12", "r": "4"}], ["path", {"d": "M12 2v2"}], ["path", {"d": "M12 20v2"}], ["path", {"d": "m4.93 4.93 1.41 1.41"}], ["path", {"d": "m17.66 17.66 1.41 1.41"}], ["path", {"d": "M2 12h2"}], ["path", {"d": "M20 12h2"}], ["path", {"d": "m6.34 17.66-1.41 1.41"}], ["path", {"d": "m19.07 4.93-1.41 1.41"}]],
        "moon": [["path", {"d": "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"}]],
        "memory-stick": [["path", {"d": "M6 19v-3"}], ["path", {"d": "M10 19v-3"}], ["path", {"d": "M14 19v-3"}], ["path", {"d": "M18 19v-3"}], ["path", {"d": "M8 11V9"}], ["path", {"d": "M16 11V9"}], ["path", {"d": "M12 11V9"}], ["path", {"d": "M2 15h20"}], ["path", {"d": "M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1.1a2 2 0 0 0 0 3.837V17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5.1a2 2 0 0 0 0-3.837Z"}]],
        "hard-drive": [["line", {"x1": "22", "x2": "2", "y1": "12", "y2": "12"}], ["path", {"d": "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"}], ["line", {"x1": "6", "x2": "6.01", "y1": "16", "y2": "16"}], ["line", {"x1": "10", "x2": "10.01", "y1": "16", "y2": "16"}]],
        "monitor": [["rect", {"width": "20", "height": "14", "x": "2", "y": "3", "rx": "2"}], ["line", {"x1": "8", "x2": "16", "y1": "21", "y2": "21"}], ["line", {"x1": "12", "x2": "12", "y1": "17", "y2": "21"}]],
        "chevrons-up-down": [["path", {"d": "m7 15 5 5 5-5"}], ["path", {"d": "m7 9 5-5 5 5"}]],
        "layers": [["path", {"d": "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"}], ["path", {"d": "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"}], ["path", {"d": "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"}]]
    };

    function icon(name, className = '') {
        const namespace = 'http://www.w3.org/2000/svg';
        const key = Object.prototype.hasOwnProperty.call(lucideGeometry, name) ? name : 'circle-help';
        const svg = document.createElementNS(namespace, 'svg');
        const attributes = {
            viewBox: '0 0 24 24', width: '24', height: '24',
            fill: 'none', stroke: 'currentColor', 'stroke-width': '2',
            'stroke-linecap': 'round', 'stroke-linejoin': 'round',
            'aria-hidden': 'true', focusable: 'false', 'data-ov-icon': key,
            class: className ? 'ov-icon ' + className : 'ov-icon'
        };
        for (const [attribute, value] of Object.entries(attributes)) svg.setAttribute(attribute, value);
        for (const [tag, geometry] of lucideGeometry[key]) {
            const shape = document.createElementNS(namespace, tag);
            for (const [attribute, value] of Object.entries(geometry)) shape.setAttribute(attribute, value);
            svg.append(shape);
        }
        return svg;
    }

    function readOverview(known) {
        function bodyOf(kind) {
            const card = known.get(kind)?.card;
            const body = card?.querySelector(':scope > .cbi-title + div');
            return body && !body.hidden && !card.hidden && body.style.display !== 'none' && card.style.display !== 'none' ? body : null;
        }

        // L.itemlist() places the translated key in a strong followed by its value.
        function item(scope, ...keys) {
            for (const strong of scope?.querySelectorAll('.nowrap > strong') || []) {
                if (!keys.includes(strong.dataset.nativeKey || strong.textContent.replace(/[:：]\s*$/, '').trim())) continue;
                let value = '';
                for (let node = strong.nextSibling; node; node = node.nextSibling) value += node.textContent;
                return value.trim();
            }
            return '';
        }

        function capacity(cell) {
            const title = cell?.querySelector('.cbi-progressbar[title]')?.title;
            const parts = title?.match(/^(.+?)\s+\/\s+(.+?)\s+\((\d+)%\)$/);
            if (!parts || !/^\d/.test(parts[1]) || !(parseFloat(parts[2].replace(',', '.')) > 0)) return null;
            const percent = Number(parts[3]);
            return percent <= 100 ? {used: parts[1], total: parts[2], percent} : null;
        }

        function wirelessNetworks(body) {
            if (!body) return [];
            const groups = new Map();
            for (const radio of body.querySelectorAll('.network-status-table > .ifacebox')) {
                const info = radio.querySelector('.ifacebox-body');
                const band = wifiNames.band(item(info, label('Channel', '信道'), 'Channel', '頻道', '通道'));
                for (const badge of info?.querySelectorAll('.ifacebadge') || []) {
                    const ssid = item(badge, label('SSID', 'SSID'));
                    if (!ssid || ssid === '?' || badge.querySelector('img[src$="/signal-none.svg"]')) continue;
                    if (!groups.has(ssid)) groups.set(ssid, {bands: new Set(), macs: new Set(), counts: []});
                    const group = groups.get(ssid);
                    if (band) group.bands.add(band);
                    const count = item(badge, label('Associations', '关联数'));
                    group.counts.push(/^\d+$/.test(count) ? Number(count) : null);
                }
            }

            // This table exists only when session.access grants the read role.
            const stations = body.querySelector('#wifi_assoclist_table');
            for (const badge of stations?.querySelectorAll('[data-ssid]') || []) {
                const group = groups.get(badge.dataset.ssid);
                const mac = badge.closest('tr')?.cells?.[1]?.textContent.trim();
                if (group && /^([\da-f]{2}:){5}[\da-f]{2}$/i.test(mac)) group.macs.add(mac.toLowerCase());
            }
            return Array.from(groups, ([ssid, group]) => {
                let clients = null;
                if (stations && group.macs.size) clients = group.macs.size;
                else if (stations && group.counts.length === 1) clients = group.counts[0];
                else if (stations && group.counts.every(value => value === 0)) clients = 0;
                return {ssid, bands: Array.from(group.bands), clients};
            });
        }

        function physicalPorts(body) {
            const result = [];
            for (const port of body?.querySelectorAll('.ifacebox') || []) {
                const head = port.querySelector(':scope > .ifacebox-head');
                const name = head?.dataset.nativePort || head?.textContent.trim();
                const state = port.querySelector(':scope > .ifacebox-body');
                if (!name || !state) continue;
                const icon = state.querySelector('img')?.getAttribute('src') || '';
                const link = icon.match(/(?:^|\/)port_(?:pse_)?(up|down)\.svg(?:[?#].*)?$/);
                const rate = state.querySelector('span[title]')?.textContent.trim() || '';
                result.push({name, rate, up: link ? link[1] === 'up' : null});
            }
            return result;
        }

        function wanStatus(body) {
            const wan = {connected: null, protocol: '', family: '', device: '', rx: null, tx: null};
            const active = [];
            for (const box of body?.querySelectorAll('.network-status-table > .ifacebox') || []) {
                const head = box.querySelector(':scope > .ifacebox-head');
                const title = head?.textContent.trim();
                const family = title === label('IPv4 Upstream', 'IPv4 上游') ? 'IPv4'
                    : title === label('IPv6 Upstream', 'IPv6 上游') ? 'IPv6' : '';
                if (!family) continue;
                if (!head.classList.contains('active')) {
                    if (wan.connected === null) wan.connected = false;
                    continue;
                }
                wan.connected = true;
                const body = box.querySelector('.ifacebox-body');
                const dev = item(body?.querySelector('.ifacebadge'), label('Device', '设备'));
                // Device.getI18n(): Type: "ifname". A wireless description also
                // contains its operation mode before the quoted SSID; skip it.
                const name = dev.match(/^[^:：]+[:：]\s*"([^"\s/]+)"$/)?.[1] || '';
                active.push({family, name, protocol: item(body, label('Protocol', '协议'))});
            }
            wan.family = [...new Set(active.map(row => row.family))].join(' / ');
            wan.protocol = [...new Set(active.map(row => row.protocol).filter(Boolean))].join(' / ');
            const names = new Set(active.map(row => row.name));
            if (names.size !== 1 || names.has('')) return wan;
            wan.device = active[0].name;
            try {
                // instantiateDevice only copies the state filled by the native
                // poll. Public getRXBytes/getTXBytes turn absent counters into 0.
                const stats = window.L?.network?.instantiateDevice?.(wan.device)?.dev?.stats;
                function bytes(value) {
                    if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
                    const count = Number(value);
                    return Number.isSafeInteger(count) && count >= 0 ? count : null;
                }
                wan.rx = bytes(stats?.rx_bytes);
                wan.tx = bytes(stats?.tx_bytes);
            } catch {
                // A cache invalidation may briefly leave no device state.
            }
            return wan;
        }

        const system = nativeFields(known.get('system')?.card);
        const averages = fieldText(system.get(label('Load Average', '平均负载'))).match(/^(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)$/);
        const memory = nativeFields(known.get('memory')?.card);
        const storage = nativeFields(known.get('storage')?.card);
        return {
            model: fieldText(system.get(label('Model', '型号'))),
            firmware: fieldText(system.get(label('Firmware Version', '固件版本'))),
            uptime: fieldText(system.get(label('Uptime', '已运行时长'))),
            load: averages ? averages.slice(1).map(Number) : null,
            memory: capacity(memory.get(label('Used', '已使用'))),
            storage: capacity(storage.get(label('Disk space', '磁盘空间'))),
            wireless: wirelessNetworks(bodyOf('wifi')),
            ports: physicalPorts(bodyOf('ports')),
            wan: wanStatus(bodyOf('network'))
        };
    }

    function bindChart(dashboard) {
        const q = s => dashboard.querySelector(s);
        const canvas=q('#ov-trend'), ctx=canvas.getContext('2d');
        const tip=q('#ov-chart-tip'), empty=q('.chart-empty');
        const range=60000, colors=['#a0e5b3','#efbf7e'];
        const buttons=Array.from(dashboard.querySelectorAll('[data-metric]'));
        const series={traffic:[],load:[]};
        const labels={traffic:[words('下载','Download'),words('上传','Upload')],load:[words('1 分钟均值','1 min average'),words('5 分钟均值','5 min average')]};
        let mode='traffic', last=null, end=0, pointed=null, sampleTime=null, hasWAN=false, hasLoad=false;

        function value(n) {
            return n==null ? '—' : n.toLocaleString(document.documentElement.lang||'en',{maximumFractionDigits:mode==='load'||n<1?2:1});
        }
        function niceTop(observed) {
            if(!observed)return mode==='load'?1:4;
            const magnitude=10**Math.floor(Math.log10(observed));
            const step=[1,2,4,8,10].find(n=>n*magnitude>=observed)||10;
            return step*magnitude;
        }
        function draw() {
            const data=series[mode];
            const latest=data.at(-1);
            for(let i=0;i<2;i++) {
                write(q('[data-legend="'+i+'"]'),labels[mode][i]);
                write(q('[data-value="'+i+'"]'),value(latest?.v[i]));
                write(q('[data-unit="'+i+'"]'),mode==='traffic'?'Mbps':'');
            }
            const missing=mode==='traffic'&&!hasWAN || mode==='load'&&!hasLoad;
            write(empty, missing?words('当前上游没有可用计数','No counters available') : words('正在采集趋势…','Collecting samples…'));
            if(mode==='load'&&missing)write(empty,words('暂无负载数据','Load unavailable'));
            empty.hidden=Boolean(latest && data.length>1);
            const rect=canvas.getBoundingClientRect();
            if(!ctx||!rect.width||!rect.height)return;
            const w=rect.width,h=rect.height,dpr=window.devicePixelRatio||1;
            if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
                canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
            }
            ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
            const margin=34,right=w-7,top=8,bottom=h-7,peak=niceTop(Math.max(0,...data.map(p=>Math.max(...p.v))));
            const x=t=>margin+(right-margin)*(1-(end-t)/range);
            const y=n=>bottom-(bottom-top)*n/peak;
            ctx.font='10px ui-monospace, Menlo, monospace';ctx.textBaseline='middle';ctx.textAlign='right';ctx.lineWidth=1;
            for(let i=0;i<=4;i++){
                const tick=peak*i/4;
                ctx.strokeStyle='rgba(204,234,214,.18)';ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(margin,y(tick));ctx.lineTo(right,y(tick));ctx.stroke();
                ctx.fillStyle='#b9cfc1';ctx.fillText(Number(tick.toPrecision(3)).toString(),margin-6,y(tick));
            }
            ctx.setLineDash([]);
            for(let k=0;k<2;k++) {
                if(!data.length)break;
                const line=new Path2D();
                data.forEach((p,i)=>i?line.lineTo(x(p.t),y(p.v[k])):line.moveTo(x(p.t),y(p.v[k])));
                if(k===0&&data.length>1) {
                    const fill=new Path2D(line);fill.lineTo(x(latest.t),bottom);fill.lineTo(x(data[0].t),bottom);fill.closePath();
                    const grad=ctx.createLinearGradient(0,top,0,bottom);grad.addColorStop(0,'rgba(137,219,166,.38)');grad.addColorStop(1,'rgba(137,219,166,.015)');
                    ctx.fillStyle=grad;ctx.fill(fill);
                }
                ctx.strokeStyle=colors[k];ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=k?1.8:2.4;ctx.stroke(line);
                ctx.fillStyle=colors[k];ctx.beginPath();ctx.arc(x(latest.t),y(latest.v[k]),2.7,0,2*Math.PI);ctx.fill();
            }
            const point=pointed==null ? null : data.reduce((nearest,p)=>!nearest||Math.abs(p.t-pointed)<Math.abs(nearest.t-pointed)?p:nearest,null);
            tip.hidden=!point;
            if(point) {
                ctx.beginPath();ctx.setLineDash([3,4]);ctx.moveTo(x(point.t),top);ctx.lineTo(x(point.t),bottom);ctx.strokeStyle='#d7ebdc';ctx.lineWidth=1;ctx.stroke();
                const ago=Math.round((end-point.t)/1000);
                write(tip,words(ago+' 秒前',ago+' s ago')+' · '+point.v.map((n,i)=>labels[mode][i]+' '+value(n)+(mode==='traffic'?' Mbps':'')).join(' / '));
                tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,x(point.t)-tip.offsetWidth/2))+'px';
            }
            canvas.setAttribute('aria-label',labels[mode].join(' / ')+' · '+words('过去 60 秒，方向键可查看采样。','Past 60 seconds. Use arrow keys to inspect samples.'));
        }
        for(const btn of buttons)btn.addEventListener('click',()=>{
            mode=btn.dataset.metric;pointed=null;
            for(const b of buttons)b.setAttribute('aria-pressed',String(b===btn));
            draw();
        });
        canvas.addEventListener('pointermove',e=>{
            const r=canvas.getBoundingClientRect();
            pointed=end-range+range*Math.max(0,Math.min(1,(e.clientX-r.left-34)/Math.max(1,r.width-41)));
            draw();
        });
        function clear(){pointed=null;draw();}
        canvas.addEventListener('pointerleave',clear);canvas.addEventListener('blur',clear);
        canvas.addEventListener('keydown',e=>{
            if(e.key==='Escape'){clear();return;}
            if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
            e.preventDefault();
            const data=series[mode];if(!data.length)return;
            const i=pointed==null?data.length-1:data.findIndex(p=>p.t>=pointed);
            pointed=data[Math.min(data.length-1,Math.max(0,i+(e.key==='ArrowLeft'?-1:1)))].t;draw();
        });
        new ResizeObserver(draw).observe(canvas);
        function update(state, sampling) {
            const t=performance.now(),wan=state.wan;
            hasWAN=wan.connected===true && Boolean(wan.device) && wan.rx!==null && wan.tx!==null;
            hasLoad=Boolean(state.load);
            if(!hasWAN){series.traffic.length=0;last=null;}
            if(!hasLoad)series.load.length=0;
            if(sampling && (sampleTime===null||t-sampleTime>=500)) {
                if(sampleTime!==null&&t-sampleTime>range) {series.traffic.length=0;series.load.length=0;last=null;}
                end=sampleTime=t;
                if(hasWAN) {
                    if(last&&last.device===wan.device&&wan.rx>=last.rx&&wan.tx>=last.tx) {
                        const factor=8/(t-last.t)/1000; // bytes per millisecond to Mbit/s
                        series.traffic.push({t,v:[(wan.rx-last.rx)*factor,(wan.tx-last.tx)*factor]});
                    } else series.traffic.length=0;
                    last={t,device:wan.device,rx:wan.rx,tx:wan.tx};
                }
                if(hasLoad)series.load.push({t,v:state.load.slice(0,2)});
                for(const arr of Object.values(series))while(arr.length&&arr[0].t<end-range)arr.shift();
            }
            draw();
        }
        return {update};
    }

    const words = (zh, en) => chinese ? zh : en;

    function portLabel(name) {
        const match = /^(lan|wan|eth)(\d*)$/i.exec(name);
        if (!match) return name;
        const type = match[1].toLowerCase();
        if (!wifiNames.simplified) return type === 'eth' ? name : (type.toUpperCase() + ' ' + match[2]).trim();
        const kind = type === 'eth' ? '以太网口' : type === 'lan' ? '局域网口' : '广域网口';
        return kind + (type !== 'eth' && match[2] ? ' ' + match[2] : '') + '（' + name + '）';
    }

    function duration(value) {
        if (!/^(?:\d+[dhms]\s*)+$/.test(value)) return value;
        const units = { d: '天', h: '小时', m: '分', s: '秒' };
        return value.replace(/(\d+)([dhms])/g, (_, n, unit) => n + ' ' + units[unit]);
    }

    const dhcpMessages = {
        solicit: '发现', advertise: '通告', request: '请求', confirm: '确认', renew: '续租',
        rebind: '重新绑定', reply: '应答', release: '释放', decline: '拒绝', reconfigure: '重新配置',
        information_request: '信息请求', discarded_packets: '丢弃的数据包', transmit_failures: '发送失败'
    };

    function localizeDetails(known) {
        const wifi = known.get('wifi')?.card;
        for (const box of wifi?.querySelectorAll('.network-status-table > .ifacebox') || []) {
            const head = box.querySelector(':scope > .ifacebox-head strong');
            const info = box.querySelector(':scope > .ifacebox-body');
            if (!info || !head) continue;
            let channel = '';
            for (const key of info.querySelectorAll('.nowrap > strong')) {
                const field = key.dataset.nativeKey || key.textContent.replace(/[:：]\s*$/, '').trim();
                const value = key.nextSibling;
                if (value?.nodeType !== Node.TEXT_NODE) continue;
                if (field === '信道') channel = value.data;
                if (field === '模式') write(value, wifiNames.role(value.data));
                if (field === '国家代码') write(value, wifiNames.country(value.data));
                if (field === '类型' && value.data === 'unknown') write(value, '未知');
                if (Object.hasOwn(wifiNames.statusLabels, field)) {
                    key.dataset.nativeKey = field;
                    write(key, wifiNames.statusLabels[field] + '：');
                }
            }
            const id = head.dataset.nativeRadio || head.textContent.trim();
            if (id) {
                head.dataset.nativeRadio = id;
                write(head, wifiNames.radio(id, channel));
            }
        }
        for (const head of known.get('ports')?.card.querySelectorAll('.ifacebox > .ifacebox-head') || []) {
            if (head.childElementCount) continue;
            const name = head.dataset.nativePort || head.textContent.trim();
            if (portLabel(name) !== name) {
                head.dataset.nativePort = name;
                write(head, portLabel(name));
            }
        }
        for (const key of known.get('network')?.card.querySelectorAll('.nowrap > strong') || []) {
            const token = /^DHCPv6 (\w+):\s*$/.exec(key.textContent)?.[1];
            if (Object.hasOwn(dhcpMessages, token)) write(key, 'DHCPv6 ' + dhcpMessages[token] + '：');
            const value = key.nextSibling;
            if (value?.nodeType !== Node.TEXT_NODE) continue;
            if (/^(已连接|剩余有效期)[:：]/.test(key.textContent)) write(value, duration(value.data));
            if (/^协议[:：]/.test(key.textContent) && value.data === 'PPPoE') write(value, '宽带拨号（PPPoE）');
        }
        const uptime = nativeFields(known.get('system')?.card).get(label('Uptime', '已运行时长'));
        if (uptime && uptime.childElementCount === 0) write(uptime, duration(uptime.textContent));
    }

    function write(node, text) {
        const value = text == null ? '' : String(text);
        if (node.textContent !== value) node.textContent = value;
    }

    function dashboardMarkup() {
        const dash = element('section', 'ov-dashboard');
        // All interpolated values here are constant UI strings. Device and SSID
        // names enter the document solely through textContent.
        const w = words;
        const resource = (id, name) =>
            '<div class="resource" data-resource="' + id + '"><div><strong>' + name +
            '</strong><span class="ov-capacity"></span></div><div class="meter-row"><meter min="0" max="100" aria-label="' +
            name + '"></meter><b></b></div></div>';
        const metric = i =>
            '<div class="metric-item"><span class="metric-label"><i class="series-marker '+(i?'two':'one')+
            '"></i><span data-legend="'+i+'"></span></span><div><strong data-value="'+i+'">—</strong><span class="metric-unit" data-unit="'+i+'"></span></div></div>';
        dash.innerHTML =
            '<div class="page-head"><div><div class="hardware"></div><h1>'+w('状态概览','Status overview')+'</h1></div>'+
            '<div class="uptime" hidden><i data-glyph="clock-3"></i><span>'+w('已运行','Uptime')+' <strong></strong></span></div></div>'+
            '<section class="activity"><div class="activity-head"><div class="activity-title"><span class="activity-title-icon" data-glyph="activity"></span><h2>'+
            w('运行趋势','Activity')+'</h2></div><div class="segment" role="group" aria-label="'+w('趋势指标','Chart metric')+'">'+
            '<button type="button" data-metric="traffic" aria-pressed="true">'+w('网络吞吐量','Throughput')+'</button>'+
            '<button type="button" data-metric="load" aria-pressed="false">'+w('系统负载','System load')+'</button></div></div>'+
            '<div class="activity-body"><div class="metric-stack">'+metric(0)+metric(1)+'</div>'+
            '<div class="chart-region"><div class="plot-wrap"><canvas id="ov-trend" tabindex="0"></canvas><span class="chart-empty"></span><output id="ov-chart-tip" hidden></output></div>'+
            '<div class="chart-caption"><span>'+w('60 秒前','60 s ago')+'</span><span>'+w('30 秒前','30 s ago')+'</span><span>'+w('现在','Now')+'</span></div></div></div>'+
            '<div class="activity-foot"><span class="ov-wan-state"><i class="led"></i><b></b></span><span class="foot-divider"></span><span class="ov-protocol"></span>'+
            '<span class="foot-divider"></span><span class="ov-family"></span></div></section>'+
            '<div class="overview-pair"><section class="card summary-card ov-resources"><div class="card-head"><h2><i class="tile-icon" data-glyph="cpu"></i>'+
            w('系统资源','Resources')+'</h2><button type="button" class="text-link" data-open-kind="system">'+w('详情','Details')+' <i data-glyph="arrow-up-right"></i></button></div>'+
            resource('memory',w('内存','Memory'))+resource('storage',w('存储空间','Storage'))+'</section>'+
            '<section class="card summary-card ov-wireless"><div class="card-head"><h2><i class="tile-icon lavender" data-glyph="wifi"></i>'+
            w('无线网络','Wireless networks')+'</h2><button type="button" class="text-link" data-open-kind="wifi">'+w('终端','Stations')+' <i data-glyph="arrow-up-right"></i></button></div>'+
            '<div class="ov-ssids"></div></section></div>'+
            '<section class="card port-card"><div class="card-head"><h2><i class="tile-icon sand" data-glyph="cable"></i>'+w('以太网端口','Ethernet ports')+
            '</h2><div class="port-key"><span><i></i>'+w('已连接','Linked')+'</span><span><i></i>'+w('空闲','Idle')+'</span></div></div><div class="ports"></div></section>'+
            '<section class="card ov-l3-card" hidden><div class="ov-l3-left"><i class="tile-icon" data-glyph="layers"></i>'+
            '<div class="ov-l3-copy"><h2>'+w('L3 透明隧道','L3 Transparent Tunnel')+'</h2><p class="ov-l3-meta"></p></div></div>'+
            '<div class="ov-l3-right"><span class="ov-l3-pill"><i class="led"></i><b></b></span>'+
            '<a class="text-link ov-l3-link" href="#">'+w('设备分流管理','Manage devices')+' <i data-glyph="arrow-up-right"></i></a></div></section>';
        for (const e of dash.querySelectorAll('[data-glyph]')) e.append(icon(e.dataset.glyph));
        return dash;
    }

    function bindDashboard(dash) {
        const q = selector => dash.querySelector(selector);
        const chart = bindChart(dash);
        const stamps = new Map();
        function changed(key, value) {
            const next = JSON.stringify(value);
            if (stamps.get(key) === next) return false;
            stamps.set(key, next);
            return true;
        }

        function sync(state, sampling) {
            const model = state.model, release = state.firmware.split(' / ')[0];
            if (changed('hardware', [model, release])) {
                const box = q('.hardware');
                box.replaceChildren();
                if (model) box.append(model);
                if (model && release) box.append(document.createElement('span'));
                if (release) box.append(release);
                box.hidden = !model && !release;
            }
            q('.uptime').hidden = !state.uptime;
            write(q('.uptime strong'), state.uptime);
            const wan = state.wan;
            const status = wan.connected === true ? words('外网已连接','WAN connected') :
                wan.connected === false ? words('外网未连接','WAN disconnected') : words('外网状态未知','WAN status unavailable');
            write(q('.ov-wan-state b'), status);
            q('.ov-wan-state').dataset.status = wan.connected === true ? 'up' : wan.connected === false ? 'down' : 'unknown';
            for (const [selector, value] of [['.ov-protocol', wan.protocol], ['.ov-family', wan.family]]) {
                const badge = q(selector);
                write(badge, value);
                badge.hidden = badge.previousElementSibling.hidden = !value;
            }

            for (const key of ['memory','storage']) {
                const value = state[key];
                if (!changed(key, value)) continue;
                const row = q('[data-resource="'+key+'"]');
                row.hidden = !value;
                if (!value) continue;
                write(row.querySelector('.ov-capacity'), value.used+' / '+value.total);
                row.querySelector('meter').value = value.percent;
                write(row.querySelector('.meter-row b'), value.percent+'%');
            }
            q('.ov-resources').hidden = !state.memory && !state.storage;
            if (changed('wifi', state.wireless)) {
                const rows = state.wireless.map(net => {
                    const row = element('div','wifi-row');
                    const signal = element('span','signal'); signal.append(icon('wifi'));
                    const name = element('div','ov-ssid-name');
                    name.append(element('strong','',net.ssid),element('small','',net.bands.join(' / ')));
                    row.append(signal,name);
                    if (net.clients !== null) {
                        const count = element('span','client-count');
                        count.append(element('b','',String(net.clients)), words(' 台终端',' stations'));
                        row.append(count);
                    }
                    return row;
                });
                q('.ov-ssids').replaceChildren(...rows);
                q('.ov-wireless').hidden = !rows.length;
            }
            q('.overview-pair').hidden = q('.ov-resources').hidden && q('.ov-wireless').hidden;
            if (changed('ports',state.ports)) {
                const ordered = state.ports.slice().sort((a,b) => Number(/^wan/i.test(b.name))-Number(/^wan/i.test(a.name)));
                const ports = ordered.map(p => {
                    const cell=element('div',p.up===true?'port':'port off');
                    cell.dataset.connected=String(p.up===true);
                    const glyph=element('span','port-icon'); glyph.append(icon('ethernet-port'));
                    const name = portLabel(p.name);
                    const text = p.up === false ? words('空闲','Idle') :
                        p.up === null ? words('未知','Unknown') : (p.rate || words('已连接','Linked'));
                    cell.append(glyph,element('strong','',name),element('small','',text));
                    return cell;
                });
                q('.ports').replaceChildren(...ports);
                q('.port-card').hidden = !ports.length;
            }
            chart.update(state, sampling);
        }
        return sync;
    }

    function mount(view) {
        if (view.classList.contains('ov-overview')) return true;
        const cards=Array.from(view.children).filter(card=>card.matches('.cbi-section') && card.querySelector(':scope > .cbi-title > h3'));
        if (!cards.length) return false;
        const known=new Map();
        for (const card of cards) {
            const title=cardTitle(card);
            const match=modules.find(([,en,zh])=>title===label(en,zh)||title===en);
            const kind=match && !known.has(match[0]) ? match[0] : 'other';
            card.dataset.ovKind=kind;
            card.classList.add('ov-card');
            if (kind!=='other') known.set(kind,{card,title});
        }

        const dash=dashboardMarkup();
        const details=element('details','ov-details');
        const summary=element('summary','');
        const caption=element('span','ov-detail-label',words('完整详情与操作','Details and controls'));
        const chevron=element('span','ov-chevron');chevron.append(icon('chevron-down'));
        summary.append(caption,chevron);
        const body=element('div','ov-detail-body'), nav=element('nav','ov-native-nav');
        nav.setAttribute('aria-label',words('详情分区','Detail sections'));body.append(nav);details.append(summary,body);
        view.insertBefore(dash,cards[0]);view.insertBefore(details,cards[0]);
        for (const [kind] of modules) {
            const section=known.get(kind);
            if (!section) continue;
            const {card,title}=section;
            if (!card.id) {
                let id='ov-'+kind;
                for(let i=2;document.getElementById(id);i++) id='ov-'+kind+'-'+i;
                card.id=id;
            }
            if (!card.hasAttribute('tabindex')) card.tabIndex=-1;
            const link=element('a','ov-jump',title);
            link.href='#'+encodeURIComponent(card.id);
            section.link=link;nav.append(link);body.append(card);
        }
        // LuCI retains the original containers, buttons and event handlers. The
        // upgrade check and all additional packages keep their original nodes.
        for(const card of cards) if(card.dataset.ovKind==='other') body.append(card);
        view.classList.add('ov-overview');

        function openSection(key,stations=false) {
            const entry=known.get(key);
            details.open=true;
            if(!entry || entry.card.style.display==='none') {summary.focus();summary.scrollIntoView({block:'start'});return;}
            const target=stations ? entry.card.querySelector('.assoclist')||entry.card : entry.card;
            if(!target.hasAttribute('tabindex'))target.tabIndex=-1;
            target.focus({preventScroll:true});target.scrollIntoView({block:'start'});
        }
        dash.addEventListener('click',event=>{
            const btn=event.target.closest('[data-open-kind]');
            if(btn)openSection(btn.dataset.openKind,btn.dataset.openKind==='wifi');
        });
        function honorAnchor() {
            for (const [kind,{card}] of known) if(location.hash==='#'+encodeURIComponent(card.id))openSection(kind);
        }
        window.addEventListener('hashchange',honorAnchor);

        const sync=bindDashboard(dash);
        function refresh(sample) {
            if (wifiNames.simplified) localizeDetails(known);
            const state=readOverview(known);
            sync(state,sample);
            for(const {link,card} of known.values()) link.hidden=card.hidden||card.style.display==='none';
            // The summary link must lead to an available section even when the
            // system module is unavailable or the layout only exposes storage.
            const sysBtn=dash.querySelector('.ov-resources [data-open-kind]');
            sysBtn.dataset.openKind=known.has('system') && known.get('system').card.style.display!=='none' ? 'system' : state.memory?'memory':'storage';
        }
        const observer=new MutationObserver(records=>{
            const sample=records.some(r=>r.type==='childList');
            refresh(sample);
        });
        for(const {card} of known.values()) {
            observer.observe(card,{attributes:true,attributeFilter:['style','hidden']});
            const wrapper=card.querySelector(':scope > .cbi-title + div');
            if(wrapper)observer.observe(wrapper,{childList:true,attributes:true,attributeFilter:['style','hidden']});
        }
        refresh(true);
        honorAnchor();
        if (window.L && typeof window.L.require === 'function' && typeof window.L.url === 'function') {
            const l3Card = dash.querySelector('.ov-l3-card');
            const l3Link = dash.querySelector('.ov-l3-link');
            const l3Meta = dash.querySelector('.ov-l3-meta');
            const l3Pill = dash.querySelector('.ov-l3-pill');
            if (l3Card && l3Link && l3Meta && l3Pill) {
                l3Link.href = window.L.url('admin', 'services', 'l3_tunnel');
                window.L.require('rpc').then(rpc => {
                    const callL3 = rpc.declare({ object: 'qinglan_l3', method: 'status', expect: { '': {} } });
                    const syncL3 = () => callL3().then(res => {
                        if (!res || !res.ok || !res.tunnel) return;
                        const t = res.tunnel;
                        const up = Boolean(t.service_running && t.wg_up);
                        l3Pill.dataset.status = up ? 'up' : 'down';
                        write(l3Pill.querySelector('b'), up ? words('运行中', 'Running') : words('未运行', 'Stopped'));
                        const directCount = Number(t.direct_count) || 0;
                        const countText = directCount > 0
                            ? words('L3 ' + t.enabled_count + ' 台 · 纯直连 ' + directCount + ' 台', 'L3 ' + t.enabled_count + ' · Direct ' + directCount)
                            : words('已启用 ' + t.enabled_count + ' 台设备', t.enabled_count + ' enabled');
                        const metaParts = [
                            countText,
                            'MTU ' + (t.mtu || 1500)
                        ];
                        if (t.relay_ip && t.exit_ip)
                            metaParts.push(t.relay_ip + ' → ' + t.exit_ip);
                        else if (t.relay_ip || t.exit_ip)
                            metaParts.push(t.relay_ip || t.exit_ip);
                        const meta = metaParts.join(' · ');
                        write(l3Meta, meta);
                        l3Card.hidden = false;
                    }).catch(() => {});
                    syncL3();
                }).catch(() => {});
            }
        }
        return true;
    }

    function start() {
        const view=document.getElementById('view');
        if (!view||mount(view))return;
        const ready=new MutationObserver(()=>{if(mount(view))ready.disconnect();});
        ready.observe(view,{childList:true});
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
