/* SPDX-License-Identifier: Apache-2.0 */
/* Qinglan WAN / PPPoE Quick Setup Wizard
   Writes directly via official LuCI uci/network APIs without breaking native interfaces view. */
(() => {
  'use strict';

  const isInterfaces = document.body?.dataset.page === 'admin-network-network' ||
    (Array.isArray(window.L?.env?.dispatchpath) && L.env.dispatchpath.join('/') === 'admin/network/network');
  if (!isInterfaces) return;

  const el = (tag, attrs, children) => {
    const n = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, String(v));
      }
    }
    if (children) {
      for (const c of (Array.isArray(children) ? children : [children])) {
        if (c != null) n.append(typeof c === 'string' ? document.createTextNode(c) : c);
      }
    }
    return n;
  };

  async function mount() {
    const view = document.getElementById('view');
    if (!view || view.querySelector('.ql-ww')) return;

    const [uci, network] = await Promise.all([
      L.require('uci').catch(() => null),
      L.require('network').catch(() => null)
    ]);

    let proto = 'pppoe', username = '', password = '', ipaddr = '', netmask = '255.255.255.0', gateway = '', device = 'eth1', mtu = '1492';
    let liveIp = '';
    try {
      if (uci?.load) {
        await uci.load('network');
        proto = uci.get('network', 'wan', 'proto') || 'pppoe';
        username = uci.get('network', 'wan', 'username') || '';
        password = uci.get('network', 'wan', 'password') || '';
        ipaddr = uci.get('network', 'wan', 'ipaddr') || '';
        netmask = uci.get('network', 'wan', 'netmask') || '255.255.255.0';
        gateway = uci.get('network', 'wan', 'gateway') || '';
        device = uci.get('network', 'wan', 'device') || uci.get('network', 'wan', 'ifname') || 'eth1';
        mtu = uci.get('network', 'wan', 'mtu') || '1492';
      }
      const wanNet = await network?.getNetwork?.('wan');
      liveIp = wanNet?.getIPAddr?.() || '';
    } catch {}

    let selectedMode = proto === 'static' ? 'static' : (proto === 'dhcp' ? 'dhcp' : 'pppoe');

    const root = el('section', { class: 'ql-ww', 'aria-label': '宽带上网快捷向导' });
    const statusChip = el('span', { class: 'ql-ww-status' }, [
      el('span', { class: 'ql-ww-led' }),
      document.createTextNode(liveIp ? `已连通 · 国内公网 IP ${liveIp}` : '待拨号或未获取到公网 IP')
    ]);

    const head = el('div', { class: 'ql-ww-head' }, [
      el('div', { class: 'ql-ww-title-group' }, [
        el('h2', { text: '宽带上网方式（快捷拨号向导）' }),
        el('p', { text: '直接选择上网方式并填写宽带账号密码，一步保存生效，无需在原生列表中反复点击「切换协议」。' })
      ]),
      statusChip
    ]);

    const modeDefs = [
      ['pppoe', '宽带拨号 (PPPoE)', '光猫桥接，由路由器填写运营商账号密码拨号获取公网 IP'],
      ['dhcp', '自动获取 IP (光猫拨号)', '光猫已负责拨号联网，网线插上即可自动上网，无需账号'],
      ['static', '固定 IP 上网', '专线或旁路由场景，手动填写固定 IPv4 地址、子网掩码与网关']
    ];

    const modeButtons = [];
    const fieldsHost = el('div', { class: 'ql-ww-fields' });
    const msgHost = el('div', { class: 'ql-ww-msg', hidden: '' });

    const userInput = el('input', { type: 'text', value: username, placeholder: '运营商提供的宽带账号', autocomplete: 'username' });
    const passInput = el('input', { type: 'password', value: password, placeholder: '宽带拨号密码', autocomplete: 'current-password' });
    const eyeBtn = el('button', {
      type: 'button',
      class: 'ql-ww-eye',
      text: '显示',
      onclick: () => {
        const show = passInput.type === 'password';
        passInput.type = show ? 'text' : 'password';
        eyeBtn.textContent = show ? '隐藏' : '显示';
      }
    });
    const ipInput = el('input', { type: 'text', value: ipaddr, placeholder: '例如 192.168.100.2' });
    const maskInput = el('input', { type: 'text', value: netmask, placeholder: '255.255.255.0' });
    const gwInput = el('input', { type: 'text', value: gateway, placeholder: '例如 192.168.100.1' });
    const devInput = el('input', { type: 'text', value: device, placeholder: '例如 eth1 或 wan' });
    const mtuInput = el('input', { type: 'number', value: mtu, placeholder: '1492' });

    function renderFields() {
      for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === selectedMode));
      fieldsHost.replaceChildren();
      if (selectedMode === 'pppoe') {
        fieldsHost.append(
          el('div', { class: 'ql-ww-field' }, [
            el('label', { text: '宽带账号（运营商提供）' }),
            userInput,
            el('small', { text: '对应原生设置中的 PAP/CHAP 用户名' })
          ]),
          el('div', { class: 'ql-ww-field' }, [
            el('label', { text: '宽带密码' }),
            el('div', { class: 'ql-ww-pass-wrap' }, [passInput, eyeBtn]),
            el('small', { text: '点击右侧「显示」可核对明文避免输错' })
          ])
        );
      } else if (selectedMode === 'static') {
        fieldsHost.append(
          el('div', { class: 'ql-ww-field' }, [el('label', { text: 'IPv4 地址' }), ipInput]),
          el('div', { class: 'ql-ww-field' }, [el('label', { text: '子网掩码' }), maskInput]),
          el('div', { class: 'ql-ww-field' }, [el('label', { text: '默认网关' }), gwInput])
        );
      } else {
        fieldsHost.append(
          el('div', { class: 'ql-ww-field', style: 'grid-column:1/-1' }, [
            el('small', { text: '已选择自动获取 IP (DHCP 客户端)，直接点击右下角「保存并立即生效」即可联网，无需填写额外信息。' })
          ])
        );
      }
    }

    const modesWrap = el('div', { class: 'ql-ww-modes' }, modeDefs.map(([id, title, desc]) => {
      const btn = el('button', {
        type: 'button',
        class: 'ql-ww-mode',
        'data-mode': id,
        'aria-pressed': String(id === selectedMode),
        onclick: () => { selectedMode = id; renderFields(); }
      }, [el('strong', { text: title }), el('span', { text: desc })]);
      modeButtons.push(btn);
      return btn;
    }));

    const adv = el('details', { class: 'ql-ww-adv' }, [
      el('summary', { text: '高级拨号参数（一般无需修改 · 物理网口 / MTU）' }),
      el('div', { class: 'ql-ww-fields' }, [
        el('div', { class: 'ql-ww-field' }, [el('label', { text: 'WAN 物理网口' }), devInput]),
        el('div', { class: 'ql-ww-field' }, [el('label', { text: 'MTU 大小' }), mtuInput])
      ])
    ]);

    const submitBtn = el('button', {
      type: 'button',
      class: 'ql-ww-submit',
      text: '保存并立即拨号',
      onclick: async () => {
        if (!uci?.set) return;
        submitBtn.disabled = true;
        submitBtn.textContent = '正在应用...';
        try {
          if (!uci.get('network', 'wan')) uci.add('network', 'interface', 'wan');
          uci.set('network', 'wan', 'proto', selectedMode);
          if (devInput.value.trim()) uci.set('network', 'wan', 'device', devInput.value.trim());
          if (mtuInput.value.trim()) uci.set('network', 'wan', 'mtu', mtuInput.value.trim());
          if (selectedMode === 'pppoe') {
            uci.set('network', 'wan', 'username', userInput.value.trim());
            uci.set('network', 'wan', 'password', passInput.value);
            uci.unset('network', 'wan', 'ipaddr');
            uci.unset('network', 'wan', 'netmask');
            uci.unset('network', 'wan', 'gateway');
          } else if (selectedMode === 'static') {
            uci.set('network', 'wan', 'ipaddr', ipInput.value.trim());
            uci.set('network', 'wan', 'netmask', maskInput.value.trim() || '255.255.255.0');
            uci.set('network', 'wan', 'gateway', gwInput.value.trim());
            uci.unset('network', 'wan', 'username');
            uci.unset('network', 'wan', 'password');
          } else {
            uci.unset('network', 'wan', 'username');
            uci.unset('network', 'wan', 'password');
            uci.unset('network', 'wan', 'ipaddr');
            uci.unset('network', 'wan', 'netmask');
            uci.unset('network', 'wan', 'gateway');
          }
          await uci.save();
          await uci.apply();
          msgHost.hidden = false;
          msgHost.textContent = '已写入 LuCI 原生 network.wan 配置并触发重新拨号。';
        } catch (err) {
          msgHost.hidden = false;
          msgHost.textContent = '保存失败：' + (err?.message || err);
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = selectedMode === 'pppoe' ? '保存并立即拨号' : '保存并立即生效';
        }
      }
    });

    const body = el('div', { class: 'ql-ww-body' }, [modesWrap, fieldsHost, msgHost, adv]);
    const foot = el('div', { class: 'ql-ww-foot' }, [
      el('span', { class: 'ql-ww-note', text: '底层直接写入 LuCI 原生 network.wan 配置，保留原有防火墙区域绑定与下方全部原生接口功能。' }),
      submitBtn
    ]);

    root.append(head, body, foot);
    renderFields();

    const ifacePane = view.querySelector('#cbi-network-interface')
      || view.querySelector('#cbi-network > .cbi-map-tabbed > [data-tab]:first-child')
      || view.querySelector('#cbi-network > .qf-tab-body > [data-tab]:first-child');
    if (ifacePane) {
      const existingSummary = ifacePane.querySelector(':scope > .qlp-summary');
      if (existingSummary) existingSummary.after(root);
      else ifacePane.prepend(root);
    } else {
      const firstSection = view.querySelector('.cbi-map > .cbi-section');
      if (firstSection) firstSection.prepend(root);
      else view.prepend(root);
    }
  }

  function start() {
    const view = document.getElementById('view');
    if (!view) return;
    let mounting = false;
    const tryMount = () => {
      if (mounting || view.querySelector('.ql-ww') || !view.querySelector('.cbi-map, .cbi-section')) return;
      mounting = true;
      Promise.resolve(mount()).finally(() => { mounting = false; });
    };
    new MutationObserver(tryMount).observe(view, { childList: true, subtree: true });
    tryMount();
    setTimeout(tryMount, 300);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
