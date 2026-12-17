/* SPDX-License-Identifier: Apache-2.0 */
/* Qinglan V3 Modal Enhancer
   - Adds a clean top-right × close button wired to LuCI's native dismiss/cancel handler
   - Resets modal scroll position cleanly when switching CBI tabs
   - Preserves 100% of LuCI ui.showModal / CBI modal lifecycle & UCI cleanup */
(() => {
  'use strict';

  function findCancelButton(modal) {
    const foots = [...modal.querySelectorAll(':scope > .button-row, :scope > .right, :scope > .cbi-page-actions')]
      .filter(f => !f.hidden && !f.classList.contains('hidden') && f.style.display !== 'none');
    const foot = foots[foots.length - 1];
    if (!foot) return null;
    const btns = [...foot.querySelectorAll('button, .btn, .cbi-button')].filter(b => !b.disabled);
    if (!btns.length) return null;
    // Prefer neutral / dismiss / cancel button (LuCI always puts Dismiss/Cancel first before Save)
    const neutral = btns.find(b => !b.matches('.cbi-button-positive, .cbi-button-save, .cbi-button-apply, .cbi-button-negative, .cbi-button-remove, .important'));
    return neutral || (btns.length === 1 ? btns[0] : null);
  }

  function polishTelemetry(modal) {
    const labelMap = {
      '基本服务集标识 (BSSID)': 'BSSID',
      '基本服务集标识（BSSID）': 'BSSID',
      'BSSID': 'BSSID',
      '网络名称 (SSID)': 'SSID',
      '网络名称（SSID）': 'SSID',
      'SSID': 'SSID',
      '模式': '工作模式',
      '加密': '安全加密',
      '信道': '当前信道',
      '发射功率': '发射功率',
      '信号': '信号强度',
      '噪声': '背景噪声',
      '速率': '协商速率',
      '国家': '国家代码',
      '设备': '接口设备',
      '链路状态': '链路状态',
      '已运行时长': '已运行时长',
      '接收': '累计接收',
      '发送': '累计发送',
      'IPv4': 'IPv4 地址',
      'IPv6': 'IPv6 地址'
    };
    const names = window.QinglanWirelessNames;
    for (const container of modal.querySelectorAll('[data-name="_wifistat_modal"] .ifacebadge.large > span, [data-name="_ifacestat_modal"] .ifacebadge.large > span')) {
      for (const node of [...container.childNodes]) {
        if (node.nodeType === 3 && /^[\s|·]*$/.test(node.nodeValue || '')) node.remove();
        else if (node.nodeType === 1 && node.tagName === 'BR') node.remove();
      }
      for (const st of container.querySelectorAll('span.nowrap > strong')) {
        const clean = st.textContent.replace(/[:：]\s*$/, '').trim();
        const mapped = labelMap[clean] || clean;
        if (st.textContent !== mapped) st.textContent = mapped;
        const val = st.nextSibling;
        if (val && val.nodeType === 3) {
          let txt = val.nodeValue.trim();
          if (names && (mapped === '工作模式' || clean === '模式')) txt = names.role(txt);
          if (names && (mapped === '国家代码' || clean === '国家')) txt = names.country(txt);
          if (val.nodeValue !== txt) val.nodeValue = txt;
        }
      }
    }
  }

  function enhanceModal(modal) {
    if (!modal) return;
    polishTelemetry(modal);
    const h4 = modal.querySelector(':scope > h4:first-child');
    if (h4 && !h4.querySelector(':scope > .qlm-close-btn')) {
      const cancelBtn = findCancelButton(modal);
      // Only show × button when modal is dismissible (skip non-cancelable loading/rebooting spinners)
      if (cancelBtn) {
        const titleWrap = document.createElement('span');
        titleWrap.className = 'qlm-title-text';
        while (h4.firstChild) titleWrap.appendChild(h4.firstChild);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'qlm-close-btn';
        closeBtn.setAttribute('aria-label', '关闭弹窗');
        closeBtn.title = '关闭';
        closeBtn.textContent = '×';
        closeBtn.addEventListener('click', () => {
          const btn = findCancelButton(modal);
          if (btn) btn.click();
          else if (typeof window.L?.ui?.hideModal === 'function') L.ui.hideModal();
        });

        h4.append(titleWrap, closeBtn);
      }
    }

    // Reset modal scroll position when clicking a tab inside the modal
    if (!modal.dataset.qlmTabBound) {
      modal.dataset.qlmTabBound = '1';
      modal.addEventListener('click', (ev) => {
        const tabLink = ev.target.closest('ul.cbi-tabmenu > li > a');
        if (!tabLink) return;
        const scroller = modal.querySelector(':scope > .cbi-map:not(.hidden), :scope > .qlm-body');
        if (scroller) scroller.scrollTop = 0;
      });
    }
  }

  function attachOverlay(overlay) {
    if (!overlay || overlay.dataset.qlmObserved) return;
    overlay.dataset.qlmObserved = '1';
    const run = () => {
      const modal = overlay.querySelector(':scope > .modal');
      if (modal && modal.childElementCount > 0) enhanceModal(modal);
    };
    new MutationObserver(run).observe(overlay, { childList: true, subtree: true });
    run();
  }

  function start() {
    const existing = document.getElementById('modal_overlay');
    if (existing) attachOverlay(existing);
    new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n.nodeType === 1 && n.id === 'modal_overlay') attachOverlay(n);
        }
      }
    }).observe(document.body, { childList: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
