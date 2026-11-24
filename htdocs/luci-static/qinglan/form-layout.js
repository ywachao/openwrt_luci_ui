/* SPDX-License-Identifier: GPL-2.0-or-later */
(() => {
    'use strict';

    const zh = /^zh(?:$|[-_])/i.test(document.documentElement.lang);
    const words = (cn, en) => zh ? cn : (typeof window._ === 'function' ? window._(en) : en);
    const observedViews = new WeakSet();
    const observedDialogs = new WeakSet();
    const enhancedMenus = new WeakSet();
    const headingStates = new WeakMap();
    const wirelessScrollListeners = new WeakMap();
    const shapeSelector = '.cbi-map, .cbi-section, .cbi-value, .cbi-tabmenu, .cbi-page-actions, .ql-page-title, form, textarea';
    let currentRoute = '';
    let sequence = 0;

    function routeKey(route) {
        const path = Array.isArray(route) ? route.join('/') : (route || document.body?.dataset.page || '');
        return String(path).replace(/^.*?admin[/-]/, 'admin/').replaceAll('/', '-');
    }

    function eligible(route) {
        return /^admin-(?:system|network)(?:-|$)/.test(route)
            && !/(?:^|-)(?:oaf|openclash)(?:-|$)/.test(route)
            && !/^admin-system-(?:flash|reboot|package-manager|opkg)(?:-|$)/.test(route)
            && !/^admin-network-diagnostics(?:-|$)/.test(route);
    }

    function el(tag, cls, content) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (content) n.textContent = content;
        return n;
    }

    function ensureId(n, prefix) {
        if (!n.id) {
            let id;
            do { id = 'qf-' + prefix + '-' + (++sequence); } while (document.getElementById(id));
            n.id = id;
        }
        return n.id;
    }

    function jump(button, target) {
        button.setAttribute('aria-controls', ensureId(target, 'area'));
        button.onclick = () => {
            if (!target.isConnected) return;
            if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
            target.focus({preventScroll: true});
            target.scrollIntoView({block: 'start', inline: 'nearest'});
        };
    }

    function keyboardTabs(menu, group) {
        if (enhancedMenus.has(menu)) return;
        enhancedMenus.add(menu);
        function anchors() {
            return Array.from(menu.querySelectorAll(':scope > li[data-tab] > a'));
        }
        function reflect() {
            for (const link of anchors()) {
                const item = link.parentNode;
                const pane = Array.from(group.children).find(child => child.dataset.tab === item.dataset.tab);
                if (!pane) continue;
                item.setAttribute('role', 'presentation');
                link.setAttribute('role', 'tab');
                const active = item.classList.contains('cbi-tab');
                link.setAttribute('aria-selected', String(active));
                link.tabIndex = active ? 0 : -1;
                ensureId(pane, 'panel');
                if (document.getElementById(pane.id) === pane) link.setAttribute('aria-controls', pane.id);
                pane.setAttribute('role', 'tabpanel');
                pane.setAttribute('aria-labelledby', ensureId(link, 'tab'));
            }
        }
        menu.setAttribute('role', 'tablist');
        menu.setAttribute('aria-label', words('设置分类', 'Settings categories'));
        menu.addEventListener('keydown', event => {
            const tabs = anchors().filter(link => !link.parentNode.hidden && link.parentNode.style.display !== 'none');
            const i = tabs.indexOf(event.target);
            if (i < 0) return;
            let next;
            if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = tabs.length - 1;
            else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (i + tabs.length - 1) % tabs.length;
            else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (i + 1) % tabs.length;
            else if (event.key === ' ') next = i;
            else return;
            event.preventDefault();
            tabs[next].focus({preventScroll: true});
            tabs[next].click();
        });
        reflect();
        const observer = new MutationObserver(reflect);
        observer.observe(menu, {childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style']});
    }

    function wirelessSections(scope) {
        const map = scope.querySelector(':scope > .cbi-map');
        const sections = map && [...map.querySelectorAll('[data-name="_device"] > .cbi-section')];
        const headings = sections?.map(section => section.querySelector(':scope > h3'));
        if (headings?.length !== 2 || headings.some(h => !h) ||
            !sections[0].querySelector('[data-name="_wifistat_modal"]') ||
            !sections[1].querySelector('[data-name="ssid"]')) return false;

        let nav = scope.querySelector(':scope > .qwifi-sections');
        if (nav && wirelessScrollListeners.has(map) &&
            headings.every((h, i) => nav.children[i]?.getAttribute('aria-controls') === h.id))
            return true;
        nav?.remove();
        nav = el('nav', 'qwifi-sections');
        nav.setAttribute('aria-label', words('无线设置分区', 'Wireless settings sections'));
        for (const heading of headings) {
            const button = el('button', '', heading.textContent.trim());
            button.type = 'button';
            jump(button, heading);
            nav.append(button);
        }
        map.before(nav);
        function indicate() {
            const last = headings[1].getBoundingClientRect().top <= map.getBoundingClientRect().top + 32 ||
                (map.scrollTop > 0 && map.scrollTop + map.clientHeight >= map.scrollHeight - 2);
            [...nav.children].forEach((button, i) => {
                if (i === Number(last)) button.setAttribute('aria-current', 'location');
                else button.removeAttribute('aria-current');
            });
        }
        const previous = wirelessScrollListeners.get(map);
        if (previous) map.removeEventListener('scroll', previous);
        wirelessScrollListeners.set(map, indicate);
        map.addEventListener('scroll', indicate, {passive: true});
        indicate();
        return true;
    }

    function decorate(scope, dialog) {
        const wifi = dialog && (routeKey() || currentRoute) === 'admin-network-wireless'
            && wirelessSections(scope);
        if (dialog) {
            scope.classList.toggle('qwifi-editor', !!wifi);
            if (!wifi) scope.querySelector(':scope > .qwifi-sections')?.remove();
        }
        for (const menu of scope.querySelectorAll('ul.cbi-tabmenu')) {
            const group = menu.nextElementSibling;
            if (!group?.querySelector(':scope > [data-tab-title]')) continue;
            const host = menu.parentElement;
            const local = dialog || group.classList.contains('cbi-section-node-tabbed')
                || host.classList.contains('cbi-section') || !!host.closest('[data-tab-title]');
            if (wifi && host.parentElement?.dataset.name === '_device') {
                host.classList.remove('qf-local-tabs');
                host.classList.add('qwifi-tabs');
            } else host.classList.add(local ? 'qf-local-tabs' : 'qf-primary-tabs');
            group.classList.add('qf-tab-body');
            keyboardTabs(menu, group);
        }
        for (const field of scope.querySelectorAll('div.cbi-value:not(.qf-field)')) {
            const title = field.querySelector(':scope > .cbi-value-title');
            const controls = field.querySelector(':scope > .cbi-value-field');
            if (!title || !controls || field.closest('td, th')) continue;
            field.classList.add('qf-field');
            field.parentElement.classList.add('qf-field-group');
            if (controls.querySelector('textarea, table, .cbi-dynlist, .cbi-section, .control-group, .cbi-filebrowser')
                || ['CBI.DynamicList', 'CBI.MultiValue', 'CBI.FileUpload', 'CBI.TextValue'].includes(field.dataset.widget))
                field.classList.add('qf-wide');
        }
        if (!dialog) return;
        scope.classList.toggle('qf-dialog', !!scope.querySelector('.cbi-map, .cbi-value, form'));
        const title = scope.classList.contains('qf-dialog') && scope.querySelector(':scope > h4');
        if (scope.dataset.qfDialogLabel === scope.getAttribute('aria-labelledby')) {
            scope.removeAttribute('aria-labelledby');
            delete scope.dataset.qfDialogLabel;
        }
        if (title && !scope.hasAttribute('aria-labelledby')) {
            scope.dataset.qfDialogLabel = ensureId(title, 'dialog-title');
            scope.setAttribute('aria-labelledby', title.id);
        }
    }

    function pageHead(view, route) {
        const nativeTitle = view.querySelector(':scope > .cbi-map > h2, :scope > h2, :scope > div:not(.cbi-section) > h2');
        const shellTitle = view.parentElement?.querySelector(':scope > .ql-page-title');
        const title = nativeTitle?.textContent.trim() || shellTitle?.textContent.trim()
            || document.querySelector('.ql-breadcrumb strong:last-child')?.textContent.trim()
            || document.title.split(' - ').slice(1, -1).join(' - ').trim();
        if (!title) return;
        let state = headingStates.get(view);
        if (!state || state.head.parentElement !== view || state.route !== route) {
            state?.head.remove();
            const head = el('header', 'qf-header');
            const block = el('div', 'qf-heading');
            const titleNode = el('h1', 'qf-title');
            const description = el('p', 'qf-description');
            const actions = el('button', 'qf-action-jump', words('保存选项', 'Save options'));
            actions.type = 'button';
            block.append(titleNode, description);
            head.append(block, actions);
            view.prepend(head);
            state = {route, head, titleNode, description, actions};
            headingStates.set(view, state);
        }
        nativeTitle?.classList.add('qf-source-title');
        if (state.titleNode.textContent !== title) state.titleNode.textContent = title;
        const intro = view.querySelector(':scope > .cbi-map > .cbi-map-descr, :scope > .cbi-map-descr');
        const simple = intro && !intro.querySelector('a, button, input, select, details, img, ul, ol, table, p, br');
        const caption = simple ? intro.textContent.trim() : '';
        if (intro) intro.classList.toggle('qf-source-description', !!caption);
        if (state.description.textContent !== caption) state.description.textContent = caption;
        state.description.hidden = !caption;

        if (route === 'admin-network-routes' && intro && !simple) {
            if (!state.routeHelp) {
                const help = el('button', 'qf-route-help', words('路由说明', 'Routing help'));
                help.type = 'button';
                help.setAttribute('aria-expanded', 'false');
                help.addEventListener('click', () => {
                    const target = document.getElementById(help.getAttribute('aria-controls'));
                    if (!target) return;
                    target.hidden = !target.hidden;
                    help.setAttribute('aria-expanded', String(!target.hidden));
                });
                state.actions.before(help);
                state.routeHelp = help;
            }
            state.routeHelp.hidden = false;
            state.routeHelp.setAttribute('aria-controls', ensureId(intro, 'route-help'));
            intro.hidden = state.routeHelp.getAttribute('aria-expanded') !== 'true';
        } else if (state.routeHelp) {
            state.routeHelp.hidden = true;
        }

        const footer = Array.from(view.querySelectorAll('.cbi-page-actions')).find(area =>
            area.querySelector('.cbi-button-save, .cbi-button-apply, .cbi-button-reset'));
        if (footer) {
            footer.classList.add('qf-savebar');
            footer.setAttribute('role', 'group');
            footer.setAttribute('aria-label', words('保存与应用', 'Save and apply'));
            jump(state.actions, footer);
        }
        state.actions.hidden = !footer;
    }

    function sectionGuide(view) {
        for (const map of view.querySelectorAll(':scope > .cbi-map, :scope > form > .cbi-map')) {
            if (map.querySelector(':scope > .cbi-tabmenu')) continue;
            const headings = Array.from(map.querySelectorAll(':scope > .cbi-section > h3'))
                .filter(h => h.textContent.trim() && !h.parentNode.hidden && h.parentNode.style.display !== 'none');
            let nav = map.querySelector(':scope > .qf-outline');
            if (headings.length < 2) { nav?.remove(); continue; }
            if (!nav) {
                nav = el('nav', 'qf-outline');
                nav.setAttribute('aria-label', words('页内分区', 'Sections on this page'));
                map.insertBefore(nav, headings[0].parentNode);
            }
            headings.forEach((heading, index) => {
                const name = heading.textContent.trim();
                const btn = nav.children[index] || el('button', 'qf-section-jump');
                btn.type = 'button';
                if (btn.textContent !== name) btn.textContent = name;
                jump(btn, heading);
                if (!btn.parentNode) nav.append(btn);
            });
            while (nav.children.length > headings.length) nav.lastElementChild.remove();
        }
    }

    function applyPage(view, route) {
        if (!eligible(route)) {
            view.classList.remove('qf-view');
            headingStates.get(view)?.head.remove();
            document.querySelector('#modal_overlay .qf-dialog')?.classList.remove('qf-dialog');
            return false;
        }
        if (!view.querySelector('.cbi-map, .cbi-section, form, textarea')) return false;
        view.classList.add('qf-view');
        decorate(view, false);
        pageHead(view, route);
        sectionGuide(view);
        return true;
    }

    function addedStructure(records) {
        return records.some(record => Array.from(record.addedNodes).some(n => n.nodeType === 1
            && (n.matches(shapeSelector) || n.querySelector(shapeSelector))));
    }

    function observeDialog() {
        const overlay = document.getElementById('modal_overlay');
        if (!overlay) return;
        const refresh = () => {
            if (!eligible(routeKey() || currentRoute)) return;
            const dialog = overlay.querySelector('.modal');
            if (dialog) decorate(dialog, true);
        };
        refresh();
        if (observedDialogs.has(overlay)) return;
        observedDialogs.add(overlay);
        new MutationObserver(entries => {
            if (entries.some(entry => entry.target.matches?.('.modal')) || addedStructure(entries)) refresh();
        }).observe(overlay, {childList: true, subtree: true});
    }

    function mount(root = document, route) {
        currentRoute = routeKey(route);
        const view = root.id === 'view' ? root : root.querySelector('#view');
        if (!view) return false;
        const result = applyPage(view, currentRoute);
        if (!eligible(currentRoute)) return false;
        observeDialog();
        if (!observedViews.has(view)) {
            observedViews.add(view);
            new MutationObserver(entries => {
                if (addedStructure(entries)) applyPage(view, routeKey() || currentRoute);
            }).observe(view, {childList: true, subtree: true});
            // menu-qinglan can append the permitted page title after the view renders.
            if (view.parentElement) new MutationObserver(entries => {
                if (entries.some(entry => Array.from(entry.addedNodes).some(n => n.classList?.contains('ql-page-title'))))
                    applyPage(view, routeKey() || currentRoute);
            }).observe(view.parentElement, {childList: true});
        }
        return result;
    }

    function start() {
        mount();
        // LuCI creates its modal host when ui.js finishes loading.
        new MutationObserver(entries => {
            if (entries.some(item => Array.from(item.addedNodes).some(n => n.id === 'modal_overlay'))) observeDialog();
        }).observe(document.body, {childList: true});
    }
    window.QinglanForms = {mount};
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
    else start();
})();
