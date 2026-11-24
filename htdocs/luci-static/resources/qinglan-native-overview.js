/* SPDX-License-Identifier: Apache-2.0
 * Adapted from luci-theme-argon 3.1.4, Copyright Jerrykuku and contributors.
 * Qinglan uses its own widget namespace. See the installed theme NOTICE.
 */
'use strict';
'require baseclass';
return baseclass.extend({
  __init__: function () {
    var view = document.querySelector('#view');
    if (!view) return;
    var frame = null;
    var update = function () {
      frame = null;
      view
        .querySelectorAll('.ifacebox > .ifacebox-body > img[src*="/icons/port_"]')
        .forEach(function (icon) {
          var box = icon.parentNode.parentNode;
          box.parentNode.classList.add('qinglan-port-grid');
          var container = box.lastElementChild.querySelector('.cbi-tooltip-container');
          if (!container) return;
          if (container.querySelector('.qinglan-port-traffic')) return;
          var values = {};
          var nodes = Array.from(container.childNodes);
          nodes.forEach(function (node) {
            if (node.nodeType !== 3) return;
            var text = node.textContent.trim();
            if (text.charAt(0) === '▲' || text.charAt(0) === '▼')
              values[text.charAt(0)] = text.slice(1).trim();
          });
          if (!values['▲'] || !values['▼']) return;
          var list = document.createElement('dl');
          list.className = 'qinglan-port-traffic';
          [
            ['tx', 'TX', _('Transmitted bytes'), values['▲']],
            ['rx', 'RX', _('Received bytes'), values['▼']]
          ].forEach(function (entry) {
            var row = document.createElement('div');
            var label = document.createElement('dt');
            var value = document.createElement('dd');
            row.dataset.direction = entry[0];
            label.textContent = entry[1];
            label.title = entry[2];
            value.textContent = entry[3];
            row.append(label, value);
            list.append(row);
          });
          nodes.forEach(function (node) {
            if (node.nodeType === 3 || node.nodeName === 'BR') node.remove();
          });
          container.prepend(list);
        });
    };
    var schedule = function () {
      if (frame === null) frame = requestAnimationFrame(update);
    };
    new MutationObserver(schedule).observe(view, {
      childList: true,
      subtree: true,
      characterData: true
    });
    schedule();
  }
});
