/* SPDX-License-Identifier: Apache-2.0 */
(() => {
    'use strict';

    // Option and tab identifiers are LuCI's. Instances, translations and
    // optional build features may change the fields that actually exist.
    const listening = [
        ['监听地址', 'Listening addresses', 'nonwildcard listen_address'],
        ['网络接口', 'Network interfaces', 'interface notinterface']
    ];
    const layout = {
        dnsmasq: {
            general: [
                ['地址分配', 'Address allocation', 'authoritative sequential_ip dhcpleasemax'],
                ['本地域名', 'Local domains', 'domain address_as_local']
            ],
            devices: listening,
            pxe_tftp: [
                ['TFTP 服务', 'TFTP service', 'enable_tftp tftp_root'],
                ['网络引导', 'Network boot', 'dhcp_boot __pxe__']
            ]
        },
        odhcpd: {
            general: [
                ['服务与日志', 'Service and logging', 'maindhcp loglevel'],
                ['租约与回调', 'Lease storage and hooks', 'leasefile leasetrigger'],
                ['主机与 IPv6 前缀', 'Hosts and IPv6 prefixes', 'hostsdir piodir']
            ]
        },
        dns: {
            general: [
                ['本地域名', 'Local domains', 'local domain expandhosts'],
                ['解析策略', 'Resolution policy', 'address allservers']
            ],
            devices: [
                ...listening,
                ['查询端口', 'Query ports', 'port queryport minport maxport']
            ],
            filteropts: [
                ['查询范围', 'Query scope', 'localservice domainneeded localise_queries boguspriv'],
                ['重绑定保护', 'Rebind protection', 'rebind_protection rebind_localhost rebind_domain'],
                ['响应过滤', 'Response filtering', 'filterwin2k filter_aaaa filter_a filter_rr bogusnxdomain nonegcache']
            ],
            forward: [
                ['上游解析器', 'Upstream resolvers', 'server serversfile'],
                ['客户端信息', 'Client information', 'addmac stripmac addsubnet stripsubnet']
            ],
            limits: [
                ['查询容量', 'Query capacity', 'ednspacket_max dnsforwardmax'],
                ['缓存容量与有效期', 'Cache capacity and lifetime', 'cachesize min_cache_ttl max_cache_ttl']
            ],
            files: [
                ['上游解析配置', 'Resolver configuration', 'noresolv resolvfile strictorder'],
                ['主机文件', 'Hosts files', 'nohosts ignore_hosts_dir addnhosts']
            ]
        }
    };

    const fieldSelector = ':scope > .cbi-value[data-name]';
    const state = new WeakMap();
    const observed = new WeakSet();
    const menus = new WeakSet();
    const navigationKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);
    let menuId = 0;

    function categoryMenu(menu) {
        if (menus.has(menu)) return;
        menus.add(menu);
        if (!menu.id) {
            let id;
            do { id = 'qns-categories-' + (++menuId); } while (document.getElementById(id));
            menu.id = id;
        }
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'qns-category-toggle';
        toggle.setAttribute('aria-controls', menu.id);
        toggle.setAttribute('aria-expanded', 'false');
        const label = document.createElement('span');
        label.className = 'qns-category-label';
        label.textContent = /^zh(?:[-_]|$)/i.test(document.documentElement.lang) ? '设置分类' : 'Settings category';
        const current = document.createElement('strong');
        current.className = 'qns-category-current';
        toggle.append(label, current);
        menu.classList.add('qns-category-menu');
        menu.before(toggle);

        function reflect() {
            const selected = menu.querySelector(':scope > li.cbi-tab > a');
            const caption = selected?.textContent.trim() || '';
            if (current.textContent !== caption) current.textContent = caption;
            if (toggle.hidden !== !caption) toggle.hidden = !caption;
        }
        function setOpen(open, focus) {
            toggle.setAttribute('aria-expanded', String(open));
            menu.classList.toggle('qns-category-open', open);
            if (focus && toggle.getClientRects().length) toggle.focus({ preventScroll: true });
        }
        toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') === 'false', false));
        let navigationKey = '';
        menu.addEventListener('click', event => {
            // form-layout activates a tab with click() as an arrow key moves
            // focus. Keep the choices open for consecutive arrow presses.
            if (!event.isTrusted && navigationKeys.has(navigationKey)) return;
            if (toggle.getAttribute('aria-expanded') === 'true' && event.target.closest('li[data-tab] a'))
                setOpen(false, true);
        });
        menu.addEventListener('keydown', event => {
            navigationKey = event.key;
            if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
                event.preventDefault();
                setOpen(false, true);
            }
        }, true);
        menu.addEventListener('keyup', () => { navigationKey = ''; });
        reflect();
        new MutationObserver(reflect).observe(menu, {
            subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class']
        });
    }

    function updateEdges(groups) {
        for (const { heading, fields } of groups) {
            const visible = fields.filter(f => !f.matches('.hidden,[hidden],.cbi-value-hidden,.cbi-value-inactive'));
            if (heading && heading.hidden !== !visible.length) heading.hidden = !visible.length;
            for (const field of fields) {
                field.classList.toggle('qns-first', field === visible[0]);
                field.classList.toggle('qns-last', field === visible[visible.length - 1]);
            }
        }
    }

    function prepare(pane, spec) {
        const fields = Array.from(pane.querySelectorAll(fieldSelector));
        const prior = state.get(pane);
        const current = prior?.order;
        if (current && fields.length === current.length && fields.every((f, i) => f === current[i])
            && prior.groups.every(g => !g.heading || g.heading.nextElementSibling === g.fields[0])) return;
        if (prior) for (const g of prior.groups) g.heading?.remove();
        pane.classList.add('qns-pane');
        for (const field of fields) {
            if (field.querySelector(':scope > .cbi-section, :scope > .cbi-tblsection')) {
                field.classList.add('qns-collection');
            } else {
                field.classList.add('qns-option');
                const type = field.dataset.widget;
                field.dataset.qnsKind = type === 'CBI.FlagValue' ? 'flag' :
                    ['CBI.DynamicList', 'CBI.MultiValue'].includes(type) ? 'list' : 'value';
            }
        }
        pane.classList.toggle('qns-panel', fields.some(f => f.classList.contains('qns-option')));
        const zh = /^zh(?:[-_]|$)/i.test(document.documentElement.lang);
        const available = new Map(fields.map(f => [f.dataset.name, f]));
        const groups = [];
        for (const [cn, en, names] of spec || []) {
            const members = [];
            for (const name of names.split(' ')) {
                if (available.has(name)) members.push(available.get(name));
                available.delete(name);
            }
            if (members.length) groups.push({ title: zh ? cn : en, fields: members });
        }
        if (available.size) groups.push({ title: zh ? '其他设置' : 'Other settings', fields: [...available.values()] });
        // LuCI's tab visibility, dependency and validation code uses the
        // pane's immediate children. Keep fields there; headings use LuCI's
        // own description class so they cannot activate an empty tab.
        if (groups.length > 1) {
            let next = fields[fields.length - 1].nextSibling;
            for (let i = groups.length - 1; i >= 0; i--) {
                const group = groups[i];
                for (let j = group.fields.length - 1; j >= 0; j--) {
                    const field = group.fields[j];
                    if (field.nextSibling !== next) pane.insertBefore(field, next);
                    next = field;
                }
                group.heading = document.createElement('h3');
                group.heading.className = 'qns-group-title cbi-tab-descr';
                group.heading.textContent = group.title;
                pane.insertBefore(group.heading, next);
                next = group.heading;
            }
        }
        state.set(pane, { groups, order: Array.from(pane.querySelectorAll(fieldSelector)) });
        updateEdges(groups);
    }

    // LuCI assembles these help lines using inline code and localized button labels.
    // Match complete stock lines and preserve the original inline terms.
    const tagHelp = new Map([
        ['A %1 is an alphanumeric label. They are attached to a DHCP client or transaction.', '%1 是由字母或数字组成的标签，可关联到 DHCP 客户端或一次 DHCP 交互。'],
        ['A %1 is an alphanumeric label. 它们被附加到 DHCP 客户端或交互过程。', '%1 是由字母或数字组成的标签，可关联到 DHCP 客户端或一次 DHCP 交互。'],
        ['dnsmasq conditionally applies chosen DHCP options when a specific %1 is encountered.', '客户端匹配指定的 %1 时，dnsmasq 会应用对应的 DHCP 选项。'],
        ['In other words: "This %1 gets these %2".', '匹配此 %1 的客户端会收到这些选项（%2）。'],
        ['%1s do not do anything by themselves. They are labels that other directives test against.', '其他指令会检查 %1，再决定执行哪些操作。'],
        ['Note: invalid %1 combinations may cause dnsmasq to crash silently.', '无效的 %1 组合可能导致 dnsmasq 异常退出且没有提示。'],
        ['Prepend a %1 with %2 to invert their domain of application, e.g. to send options to a host lacking a %3.', '在 %1 前加 %2 可反转匹配条件，例如向缺少该 %3 的主机发送选项。'],
        ['Use the %1 button to add a new %2.', '点击“%1”可新增 %2。'],
        ['Encountering chosen DHCP %1s (or also its %2) from clients triggers dnsmasq to set alphanumeric %3s.', '客户端发送的 DHCP 选项（%1）符合条件时，dnsmasq 会设置字母数字标签（%3）。也可以指定选项值（%2）。'],
        ['In other words: "%1 these %2s to set this %3" or "These %4s set this %5".', '每条 %1 规则指定要匹配的 %2，以及匹配成功后设置的 %3。'],
        ['Internally, these configuration entries are called %1.', '配置文件使用 %1 段保存这些规则。'],
        ['Matching option syntax: %1. Prefix named (IPv6) options with %2. Wildcards (%3) allowed.', '匹配格式为 %1。按名称匹配 DHCPv4 或 DHCPv6 选项时，使用相应前缀 %2。可使用通配符 %3。'],
        ['Match %1, Tag %2, sets tag %3 当数字 %4 出现在选项 %5 中的客户端发送的架构列表中时。', '例如，匹配项为 %1、标签为 %2 时，若客户端在选项 %5 的架构列表中报告了 %4，就会设置 %3 标签。'],
        ['Match %1, Tag %2, sets tag %3 when number %4 appears in the list of architectures sent by the client in option %5.', '例如，匹配项为 %1、标签为 %2 时，若客户端在选项 %5 的架构列表中报告了 %4，就会设置 %3 标签。'],
        ['Use the %1 Button to add a new %2.', '点击“%1”可新增 %2 规则。']
    ]);

    function localizeTagHelp(view) {
        for (const help of view.querySelectorAll('#cbi-dhcp-tag > .cbi-section-descr, #cbi-dhcp-match > .cbi-section-descr')) {
            const lines = [[]];
            for (const node of help.childNodes) {
                if (node.nodeName === 'BR') lines.push([]);
                else lines[lines.length - 1].push(node);
            }
            for (const line of lines) {
                if (line.some(n => n.nodeType !== Node.TEXT_NODE && !n.matches?.('code,em'))) continue;
                const terms = [];
                const source = line.map(n => n.nodeType === Node.TEXT_NODE ? n.data : '%' + terms.push(n)).join('');
                const translated = tagHelp.get(source);
                if (!translated) continue;
                const rendered = translated.split(/(%\d+)/).map(s =>
                    s.startsWith('%') ? terms[Number(s.slice(1)) - 1].cloneNode(true) : s);
                line[0].before(...rendered);
                for (const node of line) node.remove();
            }
        }
    }

    const plainTabLabels = {
        general: '已分配设备与租约',
        leases: '已分配设备与租约',
        dnsmasq: 'IPv4 地址分配服务',
        odhcpd: 'IPv6 地址分配服务'
    };
    const plainFieldLabels = {
        authoritative: '主 DHCP 服务器（唯一授权）',
        rebind_protection: '防 DNS 重绑定攻击（重绑定保护）',
        nonwildcard: '仅监听选定接口（非通配符）',
        expandhosts: '自动补全本地域名后缀（扩展主机）',
        localservice: '仅限本地网络解析',
        noresolv: '忽略上级光猫 DNS（自定义上游时勾选）',
        force: '强制启用 DHCP（忽略其他服务器）'
    };

    function plainChineseLabels(view) {
        if (!/^zh(?:[-_]|$)/i.test(document.documentElement.lang)) return;
        for (const a of view.querySelectorAll('#cbi-dhcp > ul.cbi-tabmenu > li[data-tab] > a')) {
            const tab = a.parentElement?.dataset.tab;
            const cur = a.textContent.trim();
            const label = plainTabLabels[tab] || (cur === '租约' ? '已分配设备与租约' : null);
            if (label && cur !== label) a.textContent = label;
        }
        for (const field of view.querySelectorAll('.cbi-value[data-name]')) {
            const label = plainFieldLabels[field.dataset.name];
            if (!label) continue;
            const title = field.querySelector(':scope > .cbi-value-title');
            if (title && title.textContent.trim() !== label) title.textContent = label;
        }
    }

    function enhance(view, page) {
        if (page === 'dhcp' && /^zh(?:[-_](?:hans(?:[-_]\w+)*|cn|sg|my))?$/i.test(document.documentElement.lang))
            localizeTagHelp(view);
        plainChineseLabels(view);
        for (const service of view.querySelectorAll('.cbi-section:is(#cbi-dhcp-dnsmasq,#cbi-dhcp-odhcpd)')) {
            const key = page === 'dns' ? 'dns' : service.id.slice('cbi-dhcp-'.length);
            service.classList.add('qns-service');
            service.dataset.qnsService = key;
            service.querySelectorAll(':scope > ul.cbi-tabmenu').forEach(categoryMenu);
            for (const pane of service.querySelectorAll('.cbi-section-node > [data-tab-title]')) {
                const direct = pane.closest('.cbi-section') === service;
                prepare(pane, direct ? layout[key][pane.dataset.tab] : null);
            }
        }
    }

    function mount() {
        const view = document.getElementById('view');
        const route = document.body.dataset.page;
        if (!view || !['admin-network-dhcp', 'admin-network-dns'].includes(route)) return;
        const page = route.slice('admin-network-'.length);
        view.classList.add('qns-view');
        view.dataset.qnsPage = page;
        enhance(view, page);
        if (observed.has(view)) return;
        observed.add(view);
        const structure = '.cbi-map,.cbi-section-node,.cbi-tabmenu,[data-tab-title]';
        new MutationObserver(records => {
            let rebuild = false;
            const visibility = new Set();
            for (const r of records) {
                if (r.type === 'attributes') {
                    if (r.target.matches('.cbi-value') && state.has(r.target.parentElement))
                        visibility.add(r.target.parentElement);
                } else if (state.has(r.target)) {
                    const changed = [...r.addedNodes, ...r.removedNodes];
                    if (changed.some(n => n.nodeType === 1 && n.matches('.cbi-value[data-name]'))) rebuild = true;
                } else if ([...r.addedNodes].some(n => n.nodeType === 1 && (n.matches(structure) || n.querySelector(structure)))) {
                    rebuild = true;
                }
            }
            if (rebuild) enhance(view, page);
            for (const pane of visibility) updateEdges(state.get(pane).groups);
        }).observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    }

    window.QinglanNetworkServices = { mount };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
    else mount();
})();
