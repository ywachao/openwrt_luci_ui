/* SPDX-License-Identifier: Apache-2.0 */
(() => {
    'use strict';

    function mount() {
        const host = document.querySelector('body.ql-theme[data-page^="admin-services-oaf"]');
        const mounted = Symbol.for('luci.qinglan.oafTabButtons');
        if (!host || host[mounted]) return;
        host[mounted] = true;

        const selector = '.tab-list > li.tab-item';
        const managed = new WeakSet();
        const spaceDown = new WeakSet();

        const childControl = 'a[href],button,input,select,textarea,[tabindex],[role="tab"],[role="button"]';

        function update(item) {
            const eligible = item.matches(selector) && !item.querySelector(childControl);
            if (!eligible) {
                if (managed.delete(item)) {
                    if (item.getAttribute('role') === 'button') item.removeAttribute('role');
                    if (item.tabIndex === 0) item.removeAttribute('tabindex');
                    item.removeAttribute('aria-pressed');
                    spaceDown.delete(item);
                }
                return;
            }
            if (!managed.has(item)) {
                if (item.hasAttribute('role') || item.hasAttribute('tabindex') ||
                    item.hasAttribute('aria-pressed')) return;
                item.setAttribute('role', 'button');
                item.tabIndex = 0;
                managed.add(item);
            }
            item.setAttribute('aria-pressed', String(item.classList.contains('active')));
        }

        function scan(root) {
            if (!(root instanceof Element)) return;
            update(root);
            root.querySelectorAll(selector).forEach(update);
        }

        function key(event) {
            const item = event.target;
            if (!managed.has(item) || !item.matches(selector) || event.defaultPrevented ||
                item.getAttribute('aria-disabled') === 'true' || event.altKey ||
                event.ctrlKey || event.metaKey || event.shiftKey) return;

            if (event.key === 'Enter' && event.type === 'keydown') {
                event.preventDefault();
                if (!event.repeat) item.click();
            }
            if (event.key === ' ') {
                event.preventDefault();
                if (event.type === 'keydown') {
                    if (!event.repeat) spaceDown.add(item);
                }
                else if (spaceDown.delete(item)) item.click();
            }
        }

        scan(host);
        host.addEventListener('keydown', key);
        host.addEventListener('keyup', key);
        host.addEventListener('focusout', event => spaceDown.delete(event.target));

        new MutationObserver(changes => {
            for (const change of changes) {
                if (change.type === 'attributes') {
                    if (managed.has(change.target) || change.target.matches(selector)) update(change.target);
                }
                else {
                    const item = change.target.closest(selector);
                    if (item) update(item);
                    change.addedNodes.forEach(scan);
                }
            }
        }).observe(host, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once: true});
    else mount();
})();
