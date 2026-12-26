/* SPDX-License-Identifier: Apache-2.0 */
/* Qinglan WAN / PPPoE Quick Setup Wizard
   Writes directly via official LuCI uci/network APIs without breaking native interfaces view. */
(() => {
  'use strict';

  const isInterfaces = document.body?.dataset.page === 'admin-network-network' ||
    (Array.isArray(window.L?.env?.dispatchpath) && L.env.dispatchpath.join('/') === 'admin/network/network');
  if (!isInterfaces) return;

  const zh = /^zh\b/i.test((document.documentElement.lang || '').replace(/_/g, '-'));
  const t = (cn, en) => zh ? cn : en;

  const el = (tag, attrs, children) => {
    const n = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'hidden') n.hidden = Boolean(v);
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

    let wanIface = 'wan';
    let proto = 'pppoe', username = '', password = '', ipaddr = '', netmask = '255.255.255.0', gateway = '', device = '', mtu = '1492';
    let liveIp = '';
    try {
      const wans = await network?.getWANNetworks?.().catch(() => null);
      if (Array.isArray(wans) && wans[0]?.getName?.()) wanIface = wans[0].getName();
      if (uci?.load) {
        await uci.load('network');
        if (!uci.get('network', wanIface) && uci.get('network', 'wan')) wanIface = 'wan';
        proto = uci.get('network', wanIface, 'proto') || 'pppoe';
        username = uci.get('network', wanIface, 'username') || '';
        password = uci.get('network', wanIface, 'password') || '';
        ipaddr = uci.get('network', wanIface, 'ipaddr') || '';
        netmask = uci.get('network', wanIface, 'netmask') || '255.255.255.0';
        gateway = uci.get('network', wanIface, 'gateway') || '';
        device = uci.get('network', wanIface, 'device') || uci.get('network', wanIface, 'ifname') || '';
        mtu = uci.get('network', wanIface, 'mtu') || '1492';
      }
      const wanNet = await network?.getNetwork?.(wanIface);
      liveIp = wanNet?.getIPAddr?.() || '';
    } catch {}

    let selectedMode = proto === 'static' ? 'static' : (proto === 'dhcp' ? 'dhcp' : 'pppoe');

    const root = el('section', { class: 'ql-ww', 'aria-label': t('宽带上网快捷向导', 'WAN Quick Setup') });
    const statusChip = el('span', { class: 'ql-ww-status' }, [
      el('span', { class: 'ql-ww-led' }),
      document.createTextNode(liveIp ? t(`已连通 · 公网 IP ${liveIp}`, `Connected · IP ${liveIp}`) : t('待拨号或未获取到公网 IP', 'Not connected / No WAN IP'))
    ]);

    const head = el('div', { class: 'ql-ww-head' }, [
      el('div', { class: 'ql-ww-title-group' }, [
        el('h2', { text: t('宽带上网方式（快捷拨号向导）', 'WAN Connection Quick Setup') }),
        el('p', { text: t('直接选择上网方式并填写宽带账号密码，一步保存生效，无需在原生列表中反复点击「切换协议」。', 'Choose PPPoE, DHCP, or Static IP and apply in one step. Writes directly to native UCI network config.') })
      ]),
      statusChip
    ]);

    const modeDefs = [
      ['pppoe', t('宽带拨号 (PPPoE)', 'PPPoE Dial-up'), t('光猫桥接，由路由器填写运营商账号密码拨号获取公网 IP', 'Modem in bridge mode; router dials ISP credentials directly')],
      ['dhcp', t('自动获取 IP (DHCP)', 'Automatic (DHCP)'), t('上级路由或光猫已拨号联网，插上网线即可自动获取地址', 'Obtain IP automatically from upstream modem or router')],
      ['static', t('固定 IP 上网', 'Static IP'), t('专线或旁路由场景，手动填写固定 IPv4 地址、子网掩码与网关', 'Manually configure static IPv4 address, netmask & gateway')]
    ];

    const modeButtons = [];
    const fieldsHost = el('div', { class: 'ql-ww-fields' });
    const msgHost = el('div', { class: 'ql-ww-msg', hidden: true });

    const userInput = el('input', { type: 'text', value: username, placeholder: t('运营商提供的宽带账号', 'ISP PPPoE username'), autocomplete: 'username' });
    const passInput = el('input', { type: 'password', value: password, placeholder: t('宽带拨号密码', 'PPPoE password'), autocomplete: 'current-password' });
    const eyeBtn = el('button', {
      type: 'button',
      class: 'ql-ww-eye',
      text: t('显示', 'Show'),
      onclick: () => {
        const show = passInput.type === 'password';
        passInput.type = show ? 'text' : 'password';
        eyeBtn.textContent = show ? t('隐藏', 'Hide') : t('显示', 'Show');
      }
    });
    const ipInput = el('input', { type: 'text', value: ipaddr, placeholder: t('例如 192.168.100.2', 'e.g. 192.168.100.2') });
    const maskInput = el('input', { type: 'text', value: netmask, placeholder: '255.255.255.0' });
    const gwInput = el('input', { type: 'text', value: gateway, placeholder: t('例如 192.168.100.1', 'e.g. 192.168.100.1') });
    const devInput = el('input', { type: 'text', value: device, placeholder: t('留空保持原设备，如 eth1 / wan', 'Leave blank to keep existing device') });
    const mtuInput = el('input', { type: 'number', value: mtu, placeholder: '1492' });

    const submitLabelFor = (mode) => mode === 'pppoe' ? t('保存并立即拨号', 'Save & Dial') : t('保存并立即生效', 'Save & Apply');
    const redialLabelFor = (mode) => mode === 'pppoe' ? t('立即重拨（换 IP）', 'Redial (New IP)') : t('重新获取 IP', 'Renew IP');

    const submitBtn = el('button', {
      type: 'button',
      class: 'ql-ww-submit',
      text: submitLabelFor(selectedMode),
      onclick: async () => {
        if (!uci?.set) return;
        submitBtn.disabled = true;
        submitBtn.textContent = t('正在应用...', 'Applying...');
        try {
          if (!uci.get('network', wanIface)) uci.add('network', 'interface', wanIface);
          uci.set('network', wanIface, 'proto', selectedMode);
          if (devInput.value.trim()) uci.set('network', wanIface, 'device', devInput.value.trim());
          if (mtuInput.value.trim()) uci.set('network', wanIface, 'mtu', mtuInput.value.trim());
          if (selectedMode === 'pppoe') {
            uci.set('network', wanIface, 'username', userInput.value.trim());
            uci.set('network', wanIface, 'password', passInput.value);
            uci.unset('network', wanIface, 'ipaddr');
            uci.unset('network', wanIface, 'netmask');
            uci.unset('network', wanIface, 'gateway');
          } else if (selectedMode === 'static') {
            uci.set('network', wanIface, 'ipaddr', ipInput.value.trim());
            uci.set('network', wanIface, 'netmask', maskInput.value.trim() || '255.255.255.0');
            uci.set('network', wanIface, 'gateway', gwInput.value.trim());
            uci.unset('network', wanIface, 'username');
            uci.unset('network', wanIface, 'password');
          } else {
            uci.unset('network', wanIface, 'username');
            uci.unset('network', wanIface, 'password');
            uci.unset('network', wanIface, 'ipaddr');
            uci.unset('network', wanIface, 'netmask');
            uci.unset('network', wanIface, 'gateway');
          }
          await uci.save();
          await uci.apply();
          msgHost.hidden = false;
          msgHost.textContent = t(`已写入 LuCI 原生 network.${wanIface} 配置并触发应用。`, `Saved to native network.${wanIface} and applied.`);
        } catch (err) {
          msgHost.hidden = false;
          msgHost.textContent = t('保存失败：', 'Save failed: ') + (err?.message || err);
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = submitLabelFor(selectedMode);
        }
      }
    });

    const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
    const redialBtn = el('button', {
      type: 'button',
      class: 'ql-ww-redial',
      text: redialLabelFor(selectedMode),
      hidden: selectedMode === 'static',
      onclick: async () => {
        const isPpp = selectedMode === 'pppoe';
        const confirmMsg = isPpp
          ? t(`确定立即重拨宽带（${wanIface}）以更换公网 IP 吗？\n不会修改宽带账号密码，重拨期间外网将短暂中断约 5–15 秒。`, `Redial WAN (${wanIface}) to obtain a new public IP?\nCredentials remain unchanged; internet access will pause for 5–15s.`)
          : t(`确定重新连接接口（${wanIface}）以刷新 IP 吗？\n期间外网将短暂中断数秒。`, `Reconnect interface (${wanIface}) to renew IP?\nInternet access will briefly pause.`);
        if (!window.confirm(confirmMsg)) return;
        redialBtn.disabled = true;
        submitBtn.disabled = true;
        const oldIp = liveIp;
        try {
          const fs = await L.require('fs');
          redialBtn.textContent = t('正在断开…', 'Disconnecting…');
          msgHost.hidden = false;
          msgHost.textContent = t(`正在断开当前 ${wanIface} 会话…`, `Bringing down ${wanIface}…`);
          await fs.exec('/sbin/ifdown', [wanIface]);
          await sleepMs(2200);
          redialBtn.textContent = isPpp ? t('正在重新拨号…', 'Redialing…') : t('正在重新连接…', 'Reconnecting…');
          msgHost.textContent = t('已发起重连，正在等待分配公网 IP…', 'Reconnecting, waiting for IP address…');
          await fs.exec('/sbin/ifup', [wanIface]);
          let newIp = '';
          for (let i = 0; i < 16; i++) {
            await sleepMs(1500);
            try {
              network?.flushCache?.();
              const wanNet = await network?.getNetwork?.(wanIface);
              const ip = wanNet?.getIPAddr?.() || '';
              if (ip && /^\d+\./.test(ip)) {
                newIp = ip;
                break;
              }
            } catch {}
          }
          if (newIp) {
            liveIp = newIp;
            statusChip.replaceChildren(
              el('span', { class: 'ql-ww-led' }),
              document.createTextNode(t(`已连通 · 公网 IP ${newIp}`, `Connected · IP ${newIp}`))
            );
            msgHost.textContent = (oldIp && newIp !== oldIp)
              ? t(`重连成功：公网 IP 已从 ${oldIp} 更换为 ${newIp}。`, `Success: IP updated from ${oldIp} to ${newIp}.`)
              : t(`重连成功：当前公网 IP ${newIp}（运营商分配未变更，如需换 IP 可稍后再试）。`, `Success: current IP is ${newIp} (ISP assigned the same address).`);
          } else {
            msgHost.textContent = t('已触发 WAN 重连，暂未读到新 IP，请稍候刷新页面查看。', 'Reconnect triggered; refresh in a few seconds to verify the new IP.');
          }
        } catch (err) {
          msgHost.hidden = false;
          msgHost.textContent = t('重连失败：', 'Reconnect failed: ') + (err?.message || err);
        } finally {
          redialBtn.disabled = false;
          submitBtn.disabled = false;
          redialBtn.textContent = redialLabelFor(selectedMode);
        }
      }
    });

    function renderFields() {
      for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === selectedMode));
      submitBtn.textContent = submitLabelFor(selectedMode);
      redialBtn.hidden = selectedMode === 'static';
      redialBtn.textContent = redialLabelFor(selectedMode);
      fieldsHost.replaceChildren();
      if (selectedMode === 'pppoe') {
        fieldsHost.append(
          el('div', { class: 'ql-ww-field' }, [
            el('label', { text: t('宽带账号（运营商提供）', 'PPPoE Username') }),
            userInput,
            el('small', { text: t('对应原生设置中的 PAP/CHAP 用户名', 'Maps to native PAP/CHAP username') })
          ]),
          el('div', { class: 'ql-ww-field' }, [
            el('label', { text: t('宽带密码', 'PPPoE Password') }),
            el('div', { class: 'ql-ww-pass-wrap' }, [passInput, eyeBtn]),
            el('small', { text: t('点击右侧「显示」可核对明文避免输错', 'Toggle Show to verify password') })
          ])
        );
      } else if (selectedMode === 'static') {
        fieldsHost.append(
          el('div', { class: 'ql-ww-field' }, [el('label', { text: t('IPv4 地址', 'IPv4 Address') }), ipInput]),
          el('div', { class: 'ql-ww-field' }, [el('label', { text: t('子网掩码', 'Netmask') }), maskInput]),
          el('div', { class: 'ql-ww-field' }, [el('label', { text: t('默认网关', 'Gateway') }), gwInput])
        );
      } else {
        fieldsHost.append(
          el('div', { class: 'ql-ww-field', style: 'grid-column:1/-1' }, [
            el('small', { text: t('已选择自动获取 IP (DHCP 客户端)，直接点击右下角「保存并立即生效」即可联网，无需填写额外信息。', 'Automatic DHCP client selected. Click Save & Apply to connect without additional credentials.') })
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
      el('summary', { text: t('高级拨号参数（一般无需修改 · 物理网口 / MTU）', 'Advanced parameters (Device / MTU)') }),
      el('div', { class: 'ql-ww-fields' }, [
        el('div', { class: 'ql-ww-field' }, [el('label', { text: t('WAN 物理网口', 'WAN Physical Device') }), devInput]),
        el('div', { class: 'ql-ww-field' }, [el('label', { text: t('MTU 大小', 'MTU') }), mtuInput])
      ])
    ]);

    const body = el('div', { class: 'ql-ww-body' }, [modesWrap, fieldsHost, msgHost, adv]);
    const foot = el('div', { class: 'ql-ww-foot' }, [
      el('span', { class: 'ql-ww-note', text: t(`底层直接写入 LuCI 原生 network.${wanIface} 配置，保留原有防火墙区域绑定与下方全部原生接口功能。`, `Writes directly to native UCI network.${wanIface}, preserving firewall zone bindings and all native interface features below.`) }),
      el('div', { class: 'ql-ww-actions' }, [redialBtn, submitBtn])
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
