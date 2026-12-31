/* SPDX-License-Identifier: Apache-2.0 */
/* Qinglan Complete Architectural Redesign Layer for ALL 7 Network Configuration
   pages & ALL 7 System Management pages.
   Re-architects raw LuCI CBI forms/tables into modern, human-friendly consoles
   with unified spacing, button sizing, and controls while preserving 100% of
   native LuCI UCI / RPC / DOM bindings underneath. */
(() => {
  'use strict';

  const rawPage = document.body?.dataset.page || '';
  const pageAliases = {
    'admin-network-firewall': 'admin-network-firewall-zones',
    'admin-system-admin': 'admin-system-admin-password',
    'admin-system-attendedsysupgrade': 'admin-system-attendedsysupgrade-overview'
  };
  const page = pageAliases[rawPage] || rawPage;
  if (!/^admin-(?:network|system)-/.test(page)) return;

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

  const makeSwitch = (checked, onText, offText, onToggle) => {
    const label = el('span', { class: 'qlp-switch-text', text: checked ? onText : offText });
    const btn = el('button', {
      type: 'button',
      role: 'switch',
      class: 'qlp-switch',
      'aria-checked': String(!!checked),
      onclick: () => {
        const next = btn.getAttribute('aria-checked') !== 'true';
        btn.setAttribute('aria-checked', String(next));
        label.textContent = next ? onText : offText;
        onToggle?.(next, btn);
      }
    }, [el('span', { class: 'qlp-switch-track', 'aria-hidden': 'true' }), label]);
    return btn;
  };

  const triggerNative = (btn, fallbackNotice) => {
    if (!btn) { fallbackNotice?.(); return; }
    if (btn.disabled && btn.hasAttribute('data-preview-action')) {
      fallbackNotice?.();
      return;
    }
    btn.click();
  };

  const syncCheckbox = (cb, next) => {
    if (!cb) return;
    cb.checked = !!next;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const syncInput = (inp, val) => {
    if (!inp) return;
    inp.value = val;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const setVal = syncInput;
  const routerHost = () => document.querySelector('.ql-brand-name')?.textContent.trim() || 'OpenWrt';

  const pageMeta = {
    'admin-network-network': ['网络配置 · WAN / LAN', '宽带与接口', '一步完成 PPPoE 宽带拨号、光猫自动获取或固定 IP 上网，下方保留原生接口列表。'],
    'admin-network-wireless': ['网络配置 · 无线接入', '无线网络 (Wi-Fi)', '按 2.4GHz 与 5GHz 双频卡片直观管理无线开关、名称密码、信道规格与在线终端。'],
    'admin-network-dhcp': ['网络配置 · 局域网地址分配', 'DHCP 分配', '直观管理 LAN 地址池、一键绑定设备固定 IP（静态租约）与当前活跃终端租约。'],
    'admin-network-dns': ['网络配置 · 域名解析', 'DNS 解析', '一键切换常用上游 DNS、开关安全解析策略并管理本地域名映射。'],
    'admin-network-firewall-zones': ['网络配置 · 安全防护', '防火墙 · 区域与策略', '直观控制全局入站/出站/转发策略、硬件加速与各安全区域流量流向。'],
    'admin-network-firewall-forwards': ['网络配置 · 安全防护', '防火墙 · 端口转发', '将公网端口映射到局域网指定设备端口，供外网访问内部服务。'],
    'admin-network-firewall-rules': ['网络配置 · 安全防护', '防火墙 · 通信规则', '按协议、端口或地址精细放行或拦截进出路由器的网络流量。'],
    'admin-network-firewall-snats': ['网络配置 · 安全防护', '防火墙 · NAT 规则', '配置出站源地址转换（SNAT）规则。'],
    'admin-network-firewall-ipsets': ['网络配置 · 安全防护', '防火墙 · IP 集', '维护供防火墙规则批量引用的 IP / 网段集合。'],
    'admin-network-firewall-custom': ['网络配置 · 安全防护', '防火墙 · 自定义规则', '管理自定义防火墙脚本与高级规则。'],
    'admin-network-routes': ['网络配置 · 自定义路由', '静态路由', '指定特定目标网段经过的出口接口或下一跳网关。'],
    'admin-network-diagnostics': ['网络配置 · 故障排查', '网络诊断', '统一输入目标主机，一键执行 Ping 延迟、路由追踪与 DNS 解析并在终端查看结果。'],
    'admin-network-sqm': ['网络配置 · 流量整形', '智能队列 (SQM)', '启用 CAKE / fq_codel 智能队列管理，降低满载下载或上传时的游戏与通话延迟抖动。'],
    'admin-system-system': ['系统管理 · 基础配置', '系统设置', '统一管理路由器实时时钟、设备主机名、时区、时间同步与界面语言。'],
    'admin-system-admin-password': ['系统管理 · 安全与访问', '路由器密码', '修改管理员（root）登录密码，实时评估密码强度并同步应用于 Web 与 SSH。'],
    'admin-system-admin-dropbear': ['系统管理 · 安全与访问', 'SSH 访问 (Dropbear)', '分区管理 SSH 监听接口、端口与登录认证安全策略。'],
    'admin-system-admin-sshkeys': ['系统管理 · 安全与访问', 'SSH 公钥管理', '添加免密登录所需的 SSH 公钥（~/.ssh/authorized_keys），禁用密码登录时更安全可靠。'],
    'admin-system-admin-uhttpd': ['系统管理 · 安全与访问', 'Web 访问 (uHTTPd)', '配置 LuCI 管理后台的 HTTP / HTTPS 监听端口与证书选项。'],
    'admin-system-admin-repokeys': ['系统管理 · 安全与访问', '软件包仓库公钥', '管理官方与第三方软件仓库的签名公钥，确保包管理器安装的软件包来源可信。'],
    'admin-system-attendedsysupgrade-overview': ['系统管理 · 在线编译升级', '在线固件升级', '通过 OpenWrt 官方在线编译服务按需构建包含当前全部已装软件包的定制升级固件。'],
    'admin-system-attendedsysupgrade-configuration': ['系统管理 · 在线编译升级', '在线升级配置', '配置云端固件编译服务器地址、校验节点与自动更新检查策略。'],
    'admin-system-startup': ['系统管理 · 后台服务', '启动项与后台服务', '通过状态开关与分类检索清晰管理路由器开机自启服务与运行状态。'],
    'admin-system-crontab': ['系统管理 · 自动化', '计划任务 (Crontab)', '支持一键插入常用定时任务模板，直观对照 5 字段时间语法编写规则。'],
    'admin-system-package-manager': ['系统管理 · 扩展组件', '软件包管理', '直观查看闪存可用空间、一键更新软件源、按包名安装或上传本地安装包。'],
    'admin-system-opkg': ['系统管理 · 扩展组件', '软件包管理', '直观查看闪存可用空间、一键更新软件源、按包名安装或上传本地安装包。'],
    'admin-system-flash': ['系统管理 · 维护与刷机', '备份与固件升级', '分区清晰管理配置归档备份、Sysupgrade 固件升级与高危出厂重置操作。'],
    'admin-system-reboot': ['系统管理 · 电源操作', '重启设备', '确认重启前注意事项后安全重新启动路由器操作系统。']
  };

  function applyHeaderAndSaveHint(view) {
    const meta = pageMeta[page];
    if (meta) {
      const [eyebrow, title, desc] = meta;
      const qfHead = view.querySelector(':scope > .qf-header .qf-heading');
      if (qfHead) {
        if (!qfHead.querySelector('.qlp-eyebrow')) qfHead.prepend(el('div', { class: 'qlp-eyebrow', text: eyebrow }));
        const t = qfHead.querySelector('.qf-title');
        if (t) t.textContent = title;
        const d = qfHead.querySelector('.qf-description');
        if (d) { d.textContent = desc; d.hidden = false; }
      } else {
        const h2 = view.querySelector(':scope > h2, :scope > .cbi-map > h2, :scope > div > h2');
        if (h2 && !h2.closest('.qlp-head-group')) {
          const origParent = h2.parentElement;
          const nextDesc = h2.nextElementSibling;
          const hasDesc = nextDesc && nextDesc.matches('.cbi-map-descr, .cbi-section-descr, p') && !nextDesc.querySelector('textarea, button, input');
          const group = el('div', { class: 'qlp-head-group' }, [el('div', { class: 'qlp-eyebrow', text: eyebrow })]);
          h2.textContent = title;
          origParent?.insertBefore(group, h2);
          group.append(h2);
          if (hasDesc) {
            nextDesc.textContent = desc;
            group.append(nextDesc);
          } else {
            group.append(el('p', { class: 'qlp-head-desc', text: desc }));
          }
        }
      }
    }

    for (const bar of view.querySelectorAll('.cbi-page-actions')) {
      const hasApply = !!bar.querySelector('.cbi-button-apply');
      if (bar.querySelector('.cbi-button-apply, .cbi-button-save') && !bar.querySelector('.qlp-save-hint')) {
        bar.prepend(el('span', {
          class: 'qlp-save-hint',
          text: hasApply ? '修改配置后点击「保存并应用」写入路由器生效' : '修改完成后点击右侧「保存」立即生效'
        }));
      }
    }
  }

  function fixSubtabPlacement(view) {
    const tabmenu = document.getElementById('tabmenu');
    if (!tabmenu || tabmenu.style.display === 'none' || !tabmenu.querySelector('li')) return;
    const tabDict = {
      'General Settings': '常规设置',
      'Port Forwards': '端口转发',
      'Traffic Rules': '通信规则',
      'NAT Rules': 'NAT 规则',
      'IP Sets': 'IP 集',
      'Overview': '在线升级',
      'Configuration': '升级配置'
    };
    for (const a of tabmenu.querySelectorAll('a')) {
      const t = a.textContent.trim();
      if (tabDict[t]) a.textContent = tabDict[t];
    }
    if (view.querySelector('.qlp-subtabs')) return;
    const head = view.querySelector(':scope > .qf-header')
      || view.querySelector('.qlp-head-group')
      || view.querySelector(':scope > h2');
    if (head) {
      tabmenu.classList.add('qlp-subtabs');
      head.after(tabmenu);
    }
  }

  function alignSettingRows(view) {
    if (!/^admin-(?:network-(?:firewall|dns|dhcp)|system-admin)/.test(page)) return;
    for (const field of view.querySelectorAll('.qf-field')) {
      const title = field.querySelector(':scope > .cbi-value-title');
      const descr = field.querySelector(':scope > .cbi-value-field > .cbi-value-description');
      if (title && descr) title.after(descr);
    }
  }

  // ============================================================================
  // 1. NETWORK: INTERFACES (WAN / PPPoE summary strip)
  // ============================================================================
  function enhanceInterfaces(view) {
    if (page !== 'admin-network-network' || view.querySelector('.qlp-summary')) return;
    if (!view.querySelector('#cbi-network, .cbi-section-table')) return;
    const ifaceRows = view.querySelectorAll('tr.cbi-section-table-row:has(> td[data-name="_ifacebox"])');
    const wanRow = [...ifaceRows].find(r => /\bwan\b/i.test(r.textContent || ''));
    const domWanIp = (wanRow?.textContent || '').match(/(\d{1,3}(?:\.\d{1,3}){3})/)?.[1] || '读取中…';
    const wanIpEl = el('span', { text: domWanIp });
    const wanBadge = el('span', { class: 'qlp-pill', text: 'WAN 出口' });
    const copyBtn = el('button', {
      type: 'button',
      class: 'qlp-copy',
      text: '复制 IP',
      onclick: () => {
        const val = wanIpEl.textContent.trim();
        if (!/^\d+\./.test(val)) return;
        navigator.clipboard?.writeText(val).catch(() => {});
        copyBtn.textContent = '已复制';
        setTimeout(() => { copyBtn.textContent = '复制 IP'; }, 1500);
      }
    });
    const summary = el('div', { class: 'qlp-summary is-hero-first' }, [
      el('div', { class: 'qlp-card is-hero' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '当前国内公网出口 (WAN)' }), wanBadge]),
        el('div', { class: 'qlp-card-val' }, [wanIpEl, copyBtn]),
        el('div', { class: 'qlp-card-note', text: '下方快捷向导支持一键切换 PPPoE / 光猫自动获取 / 固定 IP' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '已配置网络接口' }), el('span', { class: 'qlp-pill is-ok', text: '原生托管' })]),
        el('div', { class: 'qlp-card-val', text: Math.max(1, ifaceRows.length) + ' 个接口' }),
        el('div', { class: 'qlp-card-note', text: '下方保留全部原生接口编辑、防火墙绑定与流量统计' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label', text: '拨号提示' }),
        el('div', { class: 'qlp-card-val', style: 'font-size:15.5px;font-family:var(--ql-sans)', text: '无需手动「切换协议」' }),
        el('div', { class: 'qlp-card-note', text: '向导直接写入 network.wan 并自动保持原有防火墙区域' })
      ])
    ]);
    if (typeof window.L?.require === 'function') {
      L.require('network').then(net => net?.getWANNetworks ? net.getWANNetworks() : net?.getNetwork?.('wan').then(w => w ? [w] : [])).then(list => {
        const w = Array.isArray(list) ? list[0] : list;
        const ip = w?.getIPAddr?.() || w?.getIPAddrs?.()?.[0]?.split('/')[0];
        const proto = w?.getI18n?.() || w?.getProtocol?.();
        if (ip) wanIpEl.textContent = ip;
        else if (wanIpEl.textContent === '读取中…') wanIpEl.textContent = '未获取 IPv4';
        if (proto) wanBadge.textContent = proto + (ip ? ' 已连通' : '');
      }).catch(() => {});
    }
    const ifacePane = view.querySelector('#cbi-network-interface')
      || view.querySelector('#cbi-network > .cbi-map-tabbed > [data-tab]:first-child')
      || view.querySelector('#cbi-network > .qf-tab-body > [data-tab]:first-child');
    if (ifacePane) {
      ifacePane.prepend(summary);
    } else {
      const ww = view.querySelector('.ql-ww');
      if (ww) ww.before(summary);
      else {
        const head = view.querySelector(':scope > .qf-header');
        if (head) head.after(summary);
      }
    }
  }

  // ============================================================================
  // 2. NETWORK: WIRELESS — Polished Dual-Band Wi-Fi 6 Radio Cards Console
  // ============================================================================
  function enhanceWireless(view) {
    if (page !== 'admin-network-wireless' || view.querySelector('.qlw-radios')) return;
    const devSection = view.querySelector('#cbi-wireless-wifi-device');
    const rows = [...view.querySelectorAll('#cbi-wireless-wifi-device tr.cbi-section-table-row')];
    if (!devSection || !rows.length) return;

    const groups = [];
    let current = null;
    rows.forEach((row) => {
      const sid = row.dataset.sid || '';
      const text = row.textContent || '';
      const isRadio = /^radio\d+$/i.test(sid) || (/无线电|radio\d|控制器/i.test(text) && !/SSID/i.test(text));
      const btns = [...row.querySelectorAll('button')];
      const findBtn = (re) => btns.find(b => re.test(b.textContent) || re.test(b.title || ''));
      if (isRadio) {
        current = {
          sid: sid || `radio${groups.length}`,
          row,
          ssids: [],
          btnRestart: findBtn(/重启|restart/i),
          btnScan: findBtn(/扫描|scan/i),
          btnAdd: findBtn(/添加|add/i)
        };
        groups.push(current);
      } else if (current) {
        const ssidMatch = text.match(/SSID\s*\)?[:：]\s*([^\n|]+)/i);
        const disabled = /已禁用|disabled/i.test(text) && !/已启用/i.test(text);
        current.ssids.push({
          sid,
          row,
          ssid: ssidMatch ? ssidMatch[1].trim() : (sid || '读取中…'),
          disabled,
          btnToggle: findBtn(/启用|禁用|enable|disable/i),
          btnEdit: findBtn(/编辑|edit/i),
          btnRemove: findBtn(/移除|remove/i)
        });
      }
    });
    if (!groups.length) return;

    const assocRows = [...view.querySelectorAll('#wifi_assoclist_table tr:not(.table-titles):not(.placeholder)')];
    const clients = assocRows.map(r => {
      const cells = [...r.children].map(c => c.textContent.trim());
      return { net: cells[0] || '', mac: cells[1] || '', host: cells[2] || cells[1] || '无线终端', signal: cells[3] || '-54 dBm', rate: cells[4] || '' };
    }).filter(c => c.mac);

    const activeCount = groups.reduce((acc, g) => acc + g.ssids.filter(s => !s.disabled).length, 0);
    const totalSsids = groups.reduce((acc, g) => acc + g.ssids.length, 0);

    const summary = el('div', { class: 'qlp-summary is-hero-first' }, [
      el('div', { class: 'qlp-card is-hero' }, [
        el('div', { class: 'qlp-card-label' }, [
          el('span', { text: '无线接入总览 (WLAN)' }),
          el('span', { class: 'qlp-pill', text: activeCount > 0 ? `${activeCount}/${totalSsids} 热点运行中` : '待开启无线射频' })
        ]),
        el('div', { class: 'qlp-card-val', text: groups.length >= 2 ? '双频 Wi-Fi 6' : `${groups.length} 射频` }),
        el('div', { class: 'qlp-card-note', text: '下方按频段卡片直接启停射频、核对密码或调用原生编辑弹窗' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '物理射频与热点' }), el('span', { class: 'qlp-pill is-ok', text: '2.4G / 5G' })]),
        el('div', { class: 'qlp-card-val', text: `${groups.length} 射频 · ${totalSsids} 热点` }),
        el('div', { class: 'qlp-card-note', text: '支持独立开关与访客多 SSID 扩展' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label', text: '当前在线无线终端' }),
        el('div', { class: 'qlp-card-val', text: `${clients.length} 台设备` }),
        el('div', { class: 'qlp-card-note', text: '实时显示信号强度与 Wi-Fi 协商速率' })
      ])
    ]);

    const radioGrid = el('div', { class: 'qlw-radios' });
    const cardRefs = [];

    groups.forEach((g, idx) => {
      const is5G = idx === 1 || /5g|radio1/i.test(g.sid);
      const primary = g.ssids[0] || { sid: '', ssid: is5G ? '5GHz 无线' : '2.4GHz 无线', disabled: false };
      let enabled = !primary.disabled;
      let revealed = false;
      let secretKey = '';

      const ssidEl = el('div', { class: 'qlw-ssid-name', text: primary.ssid });
      const pwVal = el('span', { class: 'qlw-pw-val', text: '读取密码中…' });
      const eyeBtn = el('button', {
        type: 'button',
        class: 'qlp-btn is-ghost',
        text: '显示密码',
        onclick: () => {
          if (!secretKey) return;
          revealed = !revealed;
          pwVal.textContent = revealed ? secretKey : '••••••••••••';
          eyeBtn.textContent = revealed ? '隐藏' : '显示密码';
        }
      });
      const copyPwBtn = el('button', {
        type: 'button',
        class: 'qlp-btn is-ghost',
        text: '复制',
        onclick: () => {
          if (!secretKey) return;
          navigator.clipboard?.writeText(secretKey).catch(() => {});
          copyPwBtn.textContent = '已复制';
          setTimeout(() => { copyPwBtn.textContent = '复制'; }, 1400);
        }
      });

      const encVal = el('strong', { text: '读取中…' });
      const chVal = el('strong', { text: '读取中…' });
      const modeVal = el('strong', { text: enabled ? 'AP 广播中' : '已停用' });

      const card = el('section', { class: `qlw-radio${enabled ? '' : ' is-disabled'}` });
      const sw = makeSwitch(enabled, '已开启', '已停用', (next) => {
        enabled = next;
        card.classList.toggle('is-disabled', !next);
        modeVal.textContent = next ? 'AP 广播中' : '已停用';
        triggerNative(primary.btnToggle);
      });

      const extraSsidRefs = [];
      const extraSsids = g.ssids.slice(1).map(s => {
        const nameEl = el('strong', { style: 'font-size:13px;color:var(--ql-ink);', text: s.ssid });
        extraSsidRefs.push({ sid: s.sid, nameEl });
        return el('div', { class: 'qlw-extra-ssid', style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border:1px solid var(--ql-rule);border-radius:8px;background:var(--ql-bg);' }, [
          el('div', { style: 'display:flex;align-items:center;gap:8px;min-width:0;' }, [
            nameEl,
            el('span', { class: `qlp-pill${s.disabled ? '' : ' is-ok'}`, text: s.disabled ? '已停用' : '广播中' })
          ]),
          el('div', { style: 'display:flex;align-items:center;gap:6px;flex-shrink:0;' }, [
            el('button', { type: 'button', class: 'qlp-btn is-sm', text: s.disabled ? '启用' : '禁用', onclick: () => triggerNative(s.btnToggle) }),
            el('button', { type: 'button', class: 'qlp-btn is-sm', text: '编辑', onclick: () => triggerNative(s.btnEdit) })
          ])
        ]);
      });

      card.append(
        el('div', { class: 'qlw-radio-top' }, [
          el('div', { class: 'qlw-band-wrap' }, [
            el('span', { class: `qlw-band-tag ${is5G ? 'is-5g' : 'is-2g'}`, text: is5G ? '5 GHz · Wi-Fi 6' : '2.4 GHz · 穿墙覆盖' }),
            el('span', { class: 'qlw-radio-id', text: g.sid })
          ]),
          sw
        ]),
        el('div', { class: 'qlw-ssid-block' }, [
          el('div', { class: 'qlw-ssid-row' }, [
            el('div', {}, [el('div', { class: 'qlw-ssid-label', text: '无线网络名称 (SSID)' }), ssidEl]),
            el('span', { class: 'qlp-pill', text: g.ssids.length > 1 ? `共 ${g.ssids.length} 个 SSID` : '主热点' })
          ]),
          el('div', { class: 'qlw-pw-bar' }, [pwVal, el('div', { class: 'qlw-pw-actions' }, [eyeBtn, copyPwBtn])]),
          ...extraSsids
        ]),
        el('div', { class: 'qlw-specs' }, [
          el('div', { class: 'qlw-spec' }, [el('span', { text: '安全加密' }), encVal]),
          el('div', { class: 'qlw-spec' }, [el('span', { text: '信道与频宽' }), chVal]),
          el('div', { class: 'qlw-spec' }, [el('span', { text: '当前状态' }), modeVal])
        ]),
        el('div', { class: 'qlw-radio-foot' }, [
          el('button', { type: 'button', class: 'qlp-btn is-primary', text: '编辑名称与密码', onclick: () => triggerNative(primary.btnEdit) }),
          el('div', { class: 'qlw-radio-foot-right' }, [
            el('button', { type: 'button', class: 'qlp-btn', text: '扫描信道', onclick: () => triggerNative(g.btnScan) }),
            el('button', { type: 'button', class: 'qlp-btn', text: '重启射频', onclick: () => triggerNative(g.btnRestart) }),
            el('button', { type: 'button', class: 'qlp-btn', text: '+ 新增', onclick: () => triggerNative(g.btnAdd) })
          ])
        ])
      );

      cardRefs.push({ g, primary, ssidEl, extraSsidRefs, encVal, chVal, setSecret: (k) => {
        secretKey = k || '';
        if (!secretKey) { pwVal.textContent = '无密码（开放网络）'; eyeBtn.style.display = 'none'; copyPwBtn.style.display = 'none'; }
        else { pwVal.textContent = revealed ? secretKey : '••••••••••••'; eyeBtn.style.display = ''; copyPwBtn.style.display = ''; }
      } });
      radioGrid.append(card);
    });

    if (window.L?.uci?.load) {
      L.uci.load('wireless').then(() => {
        cardRefs.forEach(({ g, primary, ssidEl, extraSsidRefs, encVal, chVal, setSecret }) => {
          const dev = L.uci.get('wireless', g.sid);
          const iface = primary.sid ? L.uci.get('wireless', primary.sid) : null;
          if (iface?.ssid) ssidEl.textContent = iface.ssid;
          extraSsidRefs.forEach(({ sid, nameEl }) => {
            const ex = sid ? L.uci.get('wireless', sid) : null;
            if (ex?.ssid) nameEl.textContent = ex.ssid;
          });
          setSecret(iface?.key || '');
          if (iface?.encryption) {
            const encMap = { 'sae-mixed': 'WPA2 / WPA3', sae: 'WPA3-SAE', 'psk2+ccmp': 'WPA2-PSK', psk2: 'WPA2-PSK', none: '无加密' };
            encVal.textContent = encMap[iface.encryption] || iface.encryption;
          } else {
            encVal.textContent = '无加密';
          }
          if (dev) {
            const ch = dev.channel && dev.channel !== 'auto' ? `Ch ${dev.channel}` : '自动信道';
            const bw = (dev.htmode || '').replace(/^[A-Z]+/, '') + ' MHz';
            chVal.textContent = bw !== ' MHz' ? `${ch} · ${bw}` : ch;
          }
        });
      }).catch(() => {});
    }

    const liveAssocTable = view.querySelector('#wifi_assoclist_table');
    const clientsPanel = el('section', { class: 'qlw-clients' }, [
      el('div', { class: 'qlw-clients-head' }, [
        el('h3', { text: '已连接无线终端（实时更新）' }),
        el('span', { class: 'qlp-pill', text: clients.length ? `${clients.length} 台在线` : '实时轮询中' })
      ])
    ]);
    if (liveAssocTable) {
      clientsPanel.append(liveAssocTable);
    } else {
      clientsPanel.append(el('div', { class: 'qlw-clients-empty', text: '暂无无线终端接入。' }));
    }

    const nativeDrawer = el('details', { class: 'qlp-native-drawer' }, [
      el('summary', { text: '高级原生无线配置表（多 SSID、无线中继、Mesh 节点管理）' }),
      el('div', { class: 'qlp-native-drawer-body' })
    ]);
    devSection.before(summary, radioGrid, clientsPanel, nativeDrawer);
    nativeDrawer.querySelector('.qlp-native-drawer-body').append(devSection);
    view.classList.add('qlw-ready');
  }

  // ============================================================================
  // 3. NETWORK: DHCP — Live UCI Pool Summary + Native Static/Active Tables
  // ============================================================================
  function enhanceDhcp(view) {
    if (page !== 'admin-network-dhcp' || view.querySelector('.qldh-summary')) return;
    const leaseTab = view.querySelector('.cbi-section[data-tab="__leases__"]');
    const nativeWrap = leaseTab?.querySelector('#cbi-dhcp-__leases__');
    if (!leaseTab || !nativeWrap) return;

    const staticCount = nativeWrap.querySelectorAll('#cbi-dhcp-host tr.cbi-section-table-row:not(.placeholder)').length;
    const dynCount = nativeWrap.querySelectorAll('#lease_status_table tr:not(.table-titles):not(.placeholder)').length;

    const poolValEl = el('div', { class: 'qlp-card-val', text: '读取 LAN 地址池…' });
    const poolNoteEl = el('div', { class: 'qlp-card-note', text: '静态固定 IP 绑定优先于动态地址池分配' });
    const fixedCountEl = el('div', { class: 'qlp-card-val', text: `${staticCount} 条静态绑定` });
    const activeCountEl = el('div', { class: 'qlp-card-val', text: `${dynCount} 条活跃租约` });

    const summary = el('div', { class: 'qlp-summary is-hero-first qldh-summary' }, [
      el('div', { class: 'qlp-card is-hero' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: 'LAN 局域网地址池 (dnsmasq)' }), el('span', { class: 'qlp-pill', text: 'DHCPv4 运行中' })]),
        poolValEl,
        poolNoteEl
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '静态固定 IP 绑定' }), el('span', { class: 'qlp-pill is-ok', text: '防 IP 变动' })]),
        fixedCountEl,
        el('div', { class: 'qlp-card-note', text: '供 L3 隧道分流与 OAF 电视上网管控稳定识别' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label', text: '当前活跃 DHCP 租约' }),
        activeCountEl,
        el('div', { class: 'qlp-card-note', text: '下方实时保留原生租约表与固定 IP 增删编辑' })
      ])
    ]);

    if (window.L?.uci?.load) {
      L.uci.load('dhcp').then(() => {
        const lan = L.uci.get('dhcp', 'lan') || {};
        const start = Number(lan.start || 100);
        const limit = Number(lan.limit || 150);
        const lease = lan.leasetime || '12h';
        poolValEl.textContent = `起始 .${start} · 共 ${limit} 个`;
        poolNoteEl.textContent = `动态分配范围偏移 ${start} – ${start + limit - 1} · 默认租期 ${lease}`;
      }).catch(() => {
        poolValEl.textContent = 'LAN DHCPv4';
      });
    } else {
      poolValEl.textContent = 'LAN DHCPv4';
    }

    const leaseTable = nativeWrap.querySelector('#lease_status_table');
    const syncLeaseCount = () => {
      const n = nativeWrap.querySelectorAll('#lease_status_table tr:not(.table-titles):not(.placeholder)').length;
      activeCountEl.textContent = `${n} 条活跃租约`;
    };
    if (leaseTable) {
      new MutationObserver(syncLeaseCount).observe(leaseTable, { childList: true, subtree: true });
      setTimeout(syncLeaseCount, 400);
      setTimeout(syncLeaseCount, 1200);
    }

    leaseTab.prepend(summary);
  }

  // ============================================================================
  // 4. NETWORK: DNS — Live Upstream Summary + Real UCI Quick-Add Presets
  // ============================================================================
  function enhanceDns(view) {
    if (page !== 'admin-network-dns' || view.querySelector('.qldns-bar')) return;
    const nativeSec = view.querySelector('#cbi-dhcp-dnsmasq');
    if (!nativeSec) return;

    const presets = [
      ['223.5.5.5', '阿里 DNS'],
      ['119.29.29.29', '腾讯 DNSPod'],
      ['1.1.1.1', 'Cloudflare'],
      ['8.8.8.8', 'Google DNS']
    ];
    const readCount = () => nativeSec.querySelectorAll('[data-name="server"] .cbi-dynlist .item').length;
    const countVal = el('div', { class: 'qlp-card-val', text: readCount() ? `${readCount()} 个上游` : '自动运营商 DNS' });
    const hintEl = el('span', { class: 'qlp-field-hint' });

    const addRealUpstream = (ip) => {
      const addInp = nativeSec.querySelector('[data-name="server"] .cbi-dynlist .add-item input');
      const addBtn = nativeSec.querySelector('[data-name="server"] .cbi-dynlist .add-item .cbi-button-add, [data-name="server"] .cbi-dynlist .add-item button');
      if (addInp && addBtn) {
        syncInput(addInp, ip);
        addBtn.click();
        setTimeout(() => {
          const c = readCount();
          countVal.textContent = c ? `${c} 个上游` : '自动运营商 DNS';
        }, 60);
        hintEl.textContent = `已将 ${ip} 添加到原生「DNS 转发」列表，点击底部「保存并应用」生效。`;
      } else {
        hintEl.textContent = `请在下方「DNS 转发」栏中输入 ${ip} 并点击添加。`;
      }
    };

    const summary = el('div', { class: 'qlp-summary is-hero-first qldns-bar' }, [
      el('div', { class: 'qlp-card is-hero' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '本地域名解析引擎 (dnsmasq)' }), el('span', { class: 'qlp-pill', text: '原生托管' })]),
        el('div', { class: 'qlp-card-val', text: '*.lan · 本地解析' }),
        el('div', { class: 'qlp-card-note', text: '下方完整保留 dnsmasq 全部原生标签与配置项，所有修改直接写入 UCI' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '上游转发服务器' }), el('span', { class: 'qlp-pill is-ok', text: '实时读取' })]),
        countVal,
        el('div', { class: 'qlp-card-note', text: '点击下方常用公共 DNS 快捷写入原生转发列表' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label', text: '安全防护策略' }),
        el('div', { class: 'qlp-card-val', text: '重绑定保护' }),
        el('div', { class: 'qlp-card-note', text: '自动拦截伪造内网 IP 的外部恶意 DNS 响应' })
      ])
    ]);

    const presetPanel = el('section', { class: 'qlp-panel' }, [
      el('div', { class: 'qlp-panel-head' }, [
        el('h3', { text: '快捷添加常用公共上游 DNS' }),
        el('span', { class: 'qlp-pill', text: '直接写入下方「DNS 转发」' })
      ]),
      el('div', { class: 'qlp-panel-body' }, [
        el('div', { class: 'qlp-chips' }, presets.map(([ip, name]) => el('button', {
          type: 'button',
          class: 'qlp-chip',
          onclick: () => addRealUpstream(ip)
        }, [document.createTextNode('+ ' + name + ' '), el('code', { text: ip })]))),
        hintEl
      ])
    ]);

    nativeSec.before(summary, presetPanel);
  }

  // ============================================================================
  // 5. NETWORK: FIREWALL — Polished Visual Policy Matrix & Balanced Zone Flow
  // ============================================================================
  function enhanceFirewall(view) {
    if (!page.startsWith('admin-network-firewall')) return;
    const dict = {
      'Enable SYN-flood protection': '启用 SYN 洪水攻击防护',
      'Drop invalid packets': '丢弃无效数据包',
      'Input': '入站默认策略',
      'Output': '出站默认策略',
      'Forward': '转发默认策略',
      'Routing/NAT Offloading': '路由与 NAT 硬件加速（卸载）',
      'Flow offloading type': '流量卸载加速模式',
      'Not fully compatible with QoS/SQM.': '提示：开启硬件/软件流量卸载可能与 QoS/SQM 限速或应用管控 OAF 冲突，使用 OAF 管控电视时建议保持关闭。',
      'Zones': '安全区域转发策略',
      'Zone ⇒ Forwards': '区域与转发方向',
      'Intra zone forward': '区域内转发',
      'IPv4 Masquerading': 'IPv4 动态伪装 (NAT)',
      'Port Forwards': '端口转发规则列表',
      'Traffic Rules': '通信规则列表',
      'NAT Rules': '源地址转换 (SNAT) 规则',
      'Match': '匹配条件'
    };
    for (const node of view.querySelectorAll('h3, .cbi-value-title, .cbi-section-descr, th, .th')) {
      const txt = node.textContent.trim();
      if (dict[txt]) node.textContent = dict[txt];
    }

    if (page !== 'admin-network-firewall-zones') {
      // Keep the real LuCI rule tables 100% visible & interactive (enable switches, drag-sort, edit modal, delete)
      return;
    }
    if (view.querySelector('.qlfw-policies')) return;
    const fwMap = view.querySelector('#cbi-firewall');
    const sections = [...view.querySelectorAll('#cbi-firewall > .cbi-section')];
    if (!fwMap || sections.length < 2) return;

    const getSelectVal = (name, fallback) => {
      const sel = fwMap.querySelector(`[data-name="${name}"] select`);
      const hidden = fwMap.querySelector(`[data-name="${name}"] input[type="hidden"]`);
      const raw = (sel?.value || hidden?.value || fallback || 'ACCEPT').toUpperCase();
      return ['ACCEPT', 'REJECT', 'DROP'].includes(raw) ? raw : 'ACCEPT';
    };
    const syncSelect = (name, val) => {
      const sel = fwMap.querySelector(`[data-name="${name}"] select`);
      if (sel) { sel.value = val; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    };

    const policySpecs = [
      ['input', '入站默认策略 (Input)', '外部设备主动访问路由器自身端口时的默认动作', 'ACCEPT'],
      ['output', '出站默认策略 (Output)', '路由器自身主动向外网或内网发起连接时的动作', 'ACCEPT'],
      ['forward', '转发默认策略 (Forward)', '跨安全区域转发（未命中特定规则时）的默认动作', 'REJECT']
    ];

    const policyGrid = el('div', { class: 'qlfw-policies' }, policySpecs.map(([key, title, desc, fb]) => {
      let cur = getSelectVal(key, fb);
      const btns = [];
      const seg = el('div', { class: 'qlfw-seg' }, [
        ['ACCEPT', '允许'],
        ['REJECT', '拒绝'],
        ['DROP', '丢弃']
      ].map(([val, label]) => {
        const b = el('button', {
          type: 'button',
          'data-val': val,
          'aria-pressed': String(cur === val),
          text: label,
          onclick: () => {
            cur = val;
            btns.forEach(x => x.setAttribute('aria-pressed', String(x.dataset.val === val)));
            syncSelect(key, val);
          }
        });
        btns.push(b);
        return b;
      }));
      return el('div', { class: 'qlfw-pol-card' }, [
        el('div', {}, [el('div', { class: 'qlfw-pol-title', text: title }), el('div', { class: 'qlfw-pol-desc', text: desc })]),
        seg
      ]);
    }));

    const bindFlag = (name, defaultOn) => {
      const cb = fwMap.querySelector(`[data-name="${name}"] input[type="checkbox"]`);
      return { checked: cb ? cb.checked : defaultOn, toggle: (next) => syncCheckbox(cb, next) };
    };
    const synFlag = bindFlag('synflood_protect', true);
    const dropFlag = bindFlag('drop_invalid', true);

    const nativeOffloadSel = fwMap.querySelector('[data-name="flow_offloading"] select, [data-name="flow_offloading_hw"] select');
    let offloadVal = nativeOffloadSel?.value || '0';
    const offloadBtns = [];
    const offloadSeg = el('div', { class: 'qlfw-seg' }, [
      ['0', '关闭 (推荐)'],
      ['1', '软件卸载'],
      ['2', '硬件加速']
    ].map(([val, label]) => {
      const b = el('button', {
        type: 'button',
        'data-val': val === '0' ? 'ACCEPT' : 'REJECT',
        'aria-pressed': String(offloadVal === val),
        text: label,
        onclick: () => {
          offloadVal = val;
          offloadBtns.forEach(x => x.setAttribute('aria-pressed', String(x.dataset.mode === val)));
          if (nativeOffloadSel) { nativeOffloadSel.value = val; nativeOffloadSel.dispatchEvent(new Event('change', { bubbles: true })); }
        }
      });
      b.dataset.mode = val;
      offloadBtns.push(b);
      return b;
    }));

    const secPanel = el('section', { class: 'qlfw-panel' }, [
      el('div', { class: 'qlfw-panel-head' }, [
        el('h3', { text: '安全防护与硬件加速' }),
        el('span', { class: 'qlp-pill is-ok', text: 'fw4 / nftables' })
      ]),
      el('div', { class: 'qlfw-opt-row' }, [
        el('div', {}, [el('div', { class: 'qlfw-opt-title', text: 'SYN 洪水攻击防护' }), el('div', { class: 'qlfw-opt-desc', text: '自动限制异常半连接请求，保护路由器公网入口' })]),
        makeSwitch(synFlag.checked, '已开启', '关闭', synFlag.toggle)
      ]),
      el('div', { class: 'qlfw-opt-row' }, [
        el('div', {}, [el('div', { class: 'qlfw-opt-title', text: '丢弃无效数据包' }), el('div', { class: 'qlfw-opt-desc', text: '直接拦截状态异常或畸形 TCP/UDP 数据包' })]),
        makeSwitch(dropFlag.checked, '已开启', '关闭', dropFlag.toggle)
      ]),
      el('div', { class: 'qlfw-offload-box' }, [
        el('div', {}, [el('div', { class: 'qlfw-opt-title', text: '路由与 NAT 流量卸载加速' }), el('div', { class: 'qlfw-opt-desc', text: '由内核快速路径或 MTK 硬件直接转发 NAT 流量' })]),
        offloadSeg,
        el('div', { class: 'qlfw-warn-box', text: 'OAF 兼容提示：当使用「应用管控 · OAF」控制电视或终端上网时间时，请保持流量卸载为「关闭」，避免流量绕过应用过滤内核。' })
      ])
    ]);

    const zoneSec = sections[2];
    const nativeAddBtn = zoneSec?.querySelector('.cbi-button-add');
    const nativeZoneRows = zoneSec ? [...zoneSec.querySelectorAll('tr.cbi-section-table-row:not(.placeholder)')] : [];
    const actText = (v) => ({ ACCEPT: '允许', REJECT: '拒绝', DROP: '丢弃' }[(v || '').toUpperCase()] || v || '--');
    const zoneModels = nativeZoneRows.map(r => {
      const sid = (r.dataset.sid || '').trim();
      const firstZoneBadge = r.querySelector('.zonebadge');
      const strongName = firstZoneBadge?.querySelector('strong')?.textContent?.trim();
      const rawName = (strongName || sid || 'zone').replace(/[:：]\s*$/, '').trim();
      const inp = r.querySelector('[data-name="input"] select')?.value;
      const out = r.querySelector('[data-name="output"] select')?.value;
      const fwd = r.querySelector('[data-name="forward"] select')?.value;
      const masq = r.querySelector('[data-name="masq"] input[type="checkbox"]')?.checked;
      const badges = [];
      if (inp) badges.push(`入站: ${actText(inp)}`);
      if (out) badges.push(`出站: ${actText(out)}`);
      if (fwd) badges.push(`转发: ${actText(fwd)}`);
      if (masq) badges.push('IPv4 NAT 伪装: 开启');
      const destBadges = [...r.querySelectorAll('.zone-forwards .zonebadge > strong')].map(s => s.textContent.replace(/[:：]\s*$/, '').trim().toUpperCase()).filter(Boolean);
      const uniqueDests = [...new Set(destBadges.filter(d => d.toLowerCase() !== rawName.toLowerCase()))];
      const forwardHint = uniqueDests.length
        ? uniqueDests.join(' / ')
        : (/reject|drop/i.test(fwd || '') ? '拒绝转发' : (/lan/i.test(rawName) ? 'WAN' : '默认策略'));
      const displayFrom = /lan/i.test(rawName) ? `${rawName.toUpperCase()} 内网` : (/wan/i.test(rawName) ? `${rawName.toUpperCase()} 外网` : rawName.toUpperCase());
      return {
        from: displayFrom,
        to: forwardHint,
        kind: /lan/i.test(rawName) ? 'is-lan' : (/wan/i.test(rawName) ? 'is-wan' : 'is-neutral'),
        badges: badges.length ? badges : ['点击右侧编辑区域查看'],
        editBtn: r.querySelector('.cbi-button-edit')
      };
    });

    const zonesPanel = el('section', { class: 'qlfw-panel' }, [
      el('div', { class: 'qlfw-panel-head' }, [
        el('h3', { text: '安全区域转发流向' }),
        el('button', { type: 'button', class: 'qlp-btn is-sm', text: '+ 新增安全区域', onclick: () => triggerNative(nativeAddBtn) })
      ]),
      el('div', { class: 'qlfw-zones-list' }, zoneModels.map(z => el('div', { class: 'qlfw-zone-card' }, [
        el('div', { class: 'qlfw-zone-top' }, [
          el('div', { class: 'qlfw-flow' }, [
            el('span', { class: `qlfw-zone-chip ${z.kind}`, text: z.from }),
            el('span', { class: 'qlfw-flow-arrow', text: '──▶' }),
            el('span', { class: 'qlfw-zone-chip is-neutral', text: z.to })
          ]),
          el('button', { type: 'button', class: 'qlp-btn is-sm', text: '编辑区域', onclick: () => triggerNative(z.editBtn) })
        ]),
        el('div', { class: 'qlfw-zone-meta' }, z.badges.map(b => el('span', { class: `qlp-pill${/开启|允许/.test(b) ? ' is-ok' : ''}`, text: b })))
      ]))),
      el('div', { class: 'qlp-panel-foot', text: '安全基线：LAN 内网设备默认允许访问 WAN 外网；WAN 外网主动入站默认拒绝，需要外网访问内网服务请前往上方「端口转发」配置。' })
    ]);

    const mainGrid = el('div', { class: 'qlfw-main-grid' }, [secPanel, zonesPanel]);
    const nativeDrawer = el('details', { class: 'qlp-native-drawer' }, [
      el('summary', { text: '展开原生 LuCI 防火墙表单与完整区域表' }),
      el('div', { class: 'qlp-native-drawer-body' })
    ]);
    sections[0].before(policyGrid, mainGrid, nativeDrawer);
    const drawerBody = nativeDrawer.querySelector('.qlp-native-drawer-body');
    sections.forEach(s => drawerBody.append(s));
  }

  // ============================================================================
  // 6. NETWORK: STATIC ROUTES — Unified 3-Card Summary + Real Native Route Table
  // ============================================================================
  function enhanceRoutes(view) {
    if (page !== 'admin-network-routes' || view.querySelector('.qlrt-summary')) return;
    view.querySelectorAll('.qf-header details, .qf-header button').forEach(x => x.remove());
    const routeSec = view.querySelector('#cbi-network-route');
    if (!routeSec) return;
    const routes4 = routeSec.querySelectorAll('tr.cbi-section-table-row:not(.placeholder)').length;
    const routes6 = view.querySelectorAll('#cbi-network-route6 tr.cbi-section-table-row:not(.placeholder)').length;

    const summary = el('div', { class: 'qlp-summary is-hero-first qlrt-summary' }, [
      el('div', { class: 'qlp-card is-hero' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '自定义静态 IPv4 路由' }), el('span', { class: 'qlp-pill', text: '路由表托管' })]),
        el('div', { class: 'qlp-card-val', text: `${routes4} 条规则` }),
        el('div', { class: 'qlp-card-note', text: '将指定内网网段或专有目标定向至旁路由、VPN 或二级网关' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '静态 IPv6 路由' }), el('span', { class: 'qlp-pill is-ok', text: 'IPv6' })]),
        el('div', { class: 'qlp-card-val', text: `${routes6} 条规则` }),
        el('div', { class: 'qlp-card-note', text: '可在上方「静态 IPv6 路由」标签页单独管理' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '匹配优先级原则' }), el('span', { class: 'qlp-pill', text: 'Metric' })]),
        el('div', { class: 'qlp-card-val', style: 'font-size:15.5px;font-family:var(--ql-sans)', text: '最长前缀 · 跃点越小优先' }),
        el('div', { class: 'qlp-card-note', text: '实时生效内核路由请前往「状态监控 → 路由表」查看' })
      ])
    ]);

    routeSec.prepend(summary);
  }

  // ============================================================================
  // 7. NETWORK: DIAGNOSTICS — Unified Target Bar + 3 Real Native Tools + Live Terminal
  // ============================================================================
  function enhanceDiagnostics(view) {
    if (page !== 'admin-network-diagnostics' || view.querySelector('.qldiag-terminal')) return;
    const nativeInputs = [...view.querySelectorAll('.cbi-map input[type="text"], .qt-diag-grid input[type="text"]')];
    const nativeBtns = [...view.querySelectorAll('.diag-action')];
    const nativeOut = view.querySelector('textarea');
    if (!nativeInputs.length) return;

    let proto = 'v4';
    const targetInput = el('input', { type: 'text', class: 'qlp-input qldiag-target-input', value: nativeInputs[0]?.value || '223.5.5.5', placeholder: '输入目标 IP 地址或域名，如 223.5.5.5 / github.com' });
    const termOut = el('pre', { class: 'qldiag-term-body', text: '$ 准备就绪 — 选择上方测试目标后，点击下方任意诊断工具即可开始探测。' });
    const termStatus = el('span', { text: 'IDLE · 等待执行' });

    const syncTargets = (host) => {
      nativeInputs.forEach(inp => syncInput(inp, host));
    };
    targetInput.addEventListener('input', () => syncTargets(targetInput.value));

    const protoBtns = [];
    const protoSeg = el('div', { class: 'qlfw-seg', style: 'grid-template-columns:repeat(2,1fr);' }, [
      ['v4', 'IPv4'],
      ['v6', 'IPv6']
    ].map(([id, label]) => {
      const b = el('button', {
        type: 'button',
        'data-val': 'ACCEPT',
        'aria-pressed': String(proto === id),
        text: label,
        onclick: () => {
          proto = id;
          protoBtns.forEach(x => x.setAttribute('aria-pressed', String(x.dataset.proto === proto)));
        }
      });
      b.dataset.proto = id;
      protoBtns.push(b);
      return b;
    }));

    const presets = [
      ['223.5.5.5', '阿里 DNS'],
      ['119.29.29.29', '腾讯 DNS'],
      ['1.1.1.1', 'Cloudflare'],
      ['baidu.com', '百度国内连通'],
      ['github.com', 'GitHub 出海']
    ];

    let pollTimer = null;
    const mirrorNativeOut = (label) => {
      if (!nativeOut) return;
      const txt = (nativeOut.value || nativeOut.textContent || '').trim();
      if (txt) termOut.textContent = txt;
      const busy = [...view.querySelectorAll('.diag-action > .cbi-button')].some(b => b.disabled || b.hasAttribute('disabled'));
      if (!busy && txt) {
        termStatus.textContent = `DONE · ${label} 完成`;
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      }
    };

    const runTool = (idx, label) => {
      const host = targetInput.value.trim() || '223.5.5.5';
      syncTargets(host);
      termStatus.textContent = `RUNNING · ${label} (${proto.toUpperCase()})`;
      termOut.textContent = `$ 正在路由器上执行 ${label} ${host}…`;
      const wrap = nativeBtns[idx];
      if (!wrap) return;
      // Handle LuCI ComboButton (IPv4 vs IPv6) cleanly
      const targetKey = idx === 0 ? (proto === 'v6' ? 'ping6' : 'ping') : (idx === 1 ? (proto === 'v6' ? 'traceroute6' : 'traceroute') : null);
      const comboItem = targetKey ? wrap.querySelector(`li[data-value="${targetKey}"]`) : null;
      const mainBtn = wrap.querySelector('.cbi-button, button');
      if (comboItem && proto === 'v6') {
        comboItem.click();
      } else if (mainBtn) {
        mainBtn.click();
      }
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => mirrorNativeOut(label), 250);
      setTimeout(() => { if (pollTimer) { mirrorNativeOut(label); clearInterval(pollTimer); pollTimer = null; } }, 25000);
    };

    if (nativeOut) {
      new MutationObserver(() => mirrorNativeOut('诊断')).observe(nativeOut, { childList: true, characterData: true, subtree: true });
    }

    const targetPanel = el('section', { class: 'qlp-panel' }, [
      el('div', { class: 'qlp-panel-head' }, [
        el('h3', { text: '诊断目标主机' }),
        el('span', { class: 'qlp-pill is-ok', text: '直连路由器底层工具' })
      ]),
      el('div', { class: 'qlp-panel-body' }, [
        el('div', { class: 'qldiag-target-bar' }, [targetInput, protoSeg]),
        el('div', { class: 'qlp-chips' }, presets.map(([host, name]) => el('button', {
          type: 'button',
          class: 'qlp-chip',
          onclick: () => { targetInput.value = host; syncTargets(host); }
        }, [document.createTextNode(name + ' '), el('code', { text: host })])))
      ])
    ]);

    const toolsGrid = el('div', { class: 'qlp-grid-3' }, [
      el('div', { class: 'qldiag-tool-card' }, [
        el('div', {}, [el('div', { class: 'qldiag-tool-title', text: 'Ping 连通与延迟测试' }), el('div', { class: 'qldiag-tool-desc', text: '发送 ICMP 探测包，快速判断国内/出海链路丢包率与往返延迟 (RTT)。' })]),
        el('button', { type: 'button', class: 'qlp-btn is-primary', text: '开始 Ping 测速', onclick: () => runTool(0, 'Ping') })
      ]),
      el('div', { class: 'qldiag-tool-card' }, [
        el('div', {}, [el('div', { class: 'qldiag-tool-title', text: 'Traceroute 路由跃点追踪' }), el('div', { class: 'qldiag-tool-desc', text: '逐跳追踪数据包经过的运营商节点与中转出口，定位高延迟位置。' })]),
        el('button', { type: 'button', class: 'qlp-btn', text: '追踪路由跃点', onclick: () => runTool(1, 'Traceroute') })
      ]),
      el('div', { class: 'qldiag-tool-card' }, [
        el('div', {}, [el('div', { class: 'qldiag-tool-title', text: 'Nslookup 域名解析查询' }), el('div', { class: 'qldiag-tool-desc', text: '核查当前路由器 DNS 解析返回的 IP 地址，排查污染或分流解析异常。' })]),
        el('button', { type: 'button', class: 'qlp-btn', text: '执行 DNS 查询', onclick: () => runTool(2, 'Nslookup') })
      ])
    ]);

    const terminal = el('section', { class: 'qldiag-terminal' }, [
      el('div', { class: 'qldiag-term-head' }, [
        el('span', { text: 'DIAGNOSTIC OUTPUT · 实时诊断终端' }),
        el('div', { style: 'display:flex;align-items:center;gap:10px;' }, [
          termStatus,
          el('button', { type: 'button', class: 'qlp-btn is-sm is-translucent', style: 'height:26px;padding:0 9px;font-size:11.5px;', text: '复制输出', onclick: () => navigator.clipboard?.writeText(termOut.textContent).catch(() => {}) })
        ])
      ]),
      termOut
    ]);

    const hostMap = view.querySelector('.cbi-map');
    if (hostMap) {
      hostMap.append(targetPanel, toolsGrid, terminal);
      view.classList.add('qldiag-ready');
    }
  }

  // ============================================================================
  // 8. SYSTEM: SYSTEM SETTINGS — Live Clock Hero + Clean 2-Column Identity & TZ
  // ============================================================================
  function enhanceSystem(view) {
    if (page !== 'admin-system-system' || view.querySelector('.qlsys-clock-val')) return;
    const generalTab = view.querySelector('div[data-tab="general"]');
    if (!generalTab) return;

    const nativeHost = view.querySelector('[data-name="hostname"] input');
    const nativeDesc = view.querySelector('[data-name="description"] input');
    const nativeNotes = view.querySelector('[data-name="notes"] textarea');
    const nativeTz = view.querySelector('[data-name="zonename"] select');
    const nativeFullTz = view.querySelector('[data-name="clock_timestyle"] input[type="checkbox"]');
    const nativeHourCycle = view.querySelector('[data-name="clock_hourcycle"] select');
    const nativeSyncBrowser = [...view.querySelectorAll('button')].find(b => /浏览器|browser/i.test(b.textContent));
    const nativeSyncNtp = [...view.querySelectorAll('button')].find(b => /NTP/i.test(b.textContent));

    const clockEl = el('div', { class: 'qlsys-clock-val', text: new Date().toLocaleString('zh-CN', { hour12: false }) });
    const hostBadge = el('span', { class: 'qlp-pill', text: `主机名：${nativeHost?.value || routerHost()}` });
    setInterval(() => {
      clockEl.textContent = new Date().toLocaleString('zh-CN', { hour12: false });
    }, 1000);

    const hero = el('section', { class: 'qlfl-hero' }, [
      el('div', { class: 'qlfl-hero-left' }, [
        el('div', { style: 'display:flex;align-items:center;gap:10px;' }, [
          el('span', { class: 'qlfl-hero-kicker', text: 'SYSTEM CLOCK · 路由器实时时钟' }),
          hostBadge
        ]),
        clockEl,
        el('div', { class: 'qlfl-hero-model', text: `当前时区：${nativeTz?.value || 'Asia/Shanghai'}` })
      ]),
      el('div', { class: 'qlsys-hero-actions' }, [
        el('button', { type: 'button', class: 'qlp-btn is-translucent', text: '与浏览器同步时间', onclick: () => triggerNative(nativeSyncBrowser) }),
        el('button', { type: 'button', class: 'qlp-btn is-translucent', text: '与 NTP 服务器同步', onclick: () => triggerNative(nativeSyncNtp) })
      ])
    ]);

    const inpHost = el('input', { type: 'text', class: 'qlp-input', value: nativeHost?.value || routerHost(), placeholder: '例如：OpenWrt' });
    inpHost.addEventListener('input', () => { syncInput(nativeHost, inpHost.value); hostBadge.textContent = `主机名：${inpHost.value || 'OpenWrt'}`; });
    const inpDesc = el('input', { type: 'text', class: 'qlp-input', value: nativeDesc?.value || '', placeholder: '例如：客厅主路由 · 2.5G 光猫拨号' });
    inpDesc.addEventListener('input', () => syncInput(nativeDesc, inpDesc.value));
    const inpNotes = el('textarea', { class: 'qlp-textarea', placeholder: '可选记录宽带客服号、维护备忘或拓扑说明...' });
    inpNotes.value = nativeNotes?.value || '';
    inpNotes.addEventListener('input', () => syncInput(nativeNotes, inpNotes.value));

    const leftCard = el('section', { class: 'qlp-panel' }, [
      el('div', { class: 'qlp-panel-head' }, [el('h3', { text: '设备身份信息' }), el('span', { class: 'qlp-pill', text: '局域网标识' })]),
      el('div', { class: 'qlp-panel-body' }, [
        el('div', { class: 'qlp-field' }, [el('label', { text: '设备主机名' }), inpHost, el('span', { class: 'qlp-field-hint', text: '将显示在左侧顶部导航、登录页及局域网 .lan 域名中' })]),
        el('div', { class: 'qlp-field' }, [el('label', { text: '简短描述' }), inpDesc]),
        el('div', { class: 'qlp-field' }, [el('label', { text: '设备备注' }), inpNotes])
      ])
    ]);

    const tzSelect = el('select', { class: 'qlp-select' }, [
      'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Singapore', 'Asia/Tokyo', 'UTC'
    ].map(z => el('option', { value: z, text: z })));
    if (nativeTz?.value) {
      if (![...tzSelect.options].some(o => o.value === nativeTz.value)) tzSelect.prepend(el('option', { value: nativeTz.value, text: nativeTz.value }));
      tzSelect.value = nativeTz.value;
    }
    tzSelect.addEventListener('change', () => syncInput(nativeTz, tzSelect.value));

    let fmt = nativeHourCycle?.value || '';
    const fmtBtns = [];
    const fmtOpts = nativeHourCycle?.options?.length
      ? [...nativeHourCycle.options].slice(0, 3).map(o => [o.value, o.textContent.trim()])
      : [['', '跟随系统'], ['h23', '24 小时制'], ['h12', '12 小时制']];
    const fmtSeg = el('div', { class: 'qlfw-seg' }, fmtOpts.map(([id, label]) => {
      const b = el('button', {
        type: 'button',
        'data-val': 'ACCEPT',
        'aria-pressed': String(fmt === id),
        text: label,
        onclick: () => {
          fmt = id;
          fmtBtns.forEach(x => x.setAttribute('aria-pressed', String(x.dataset.fmt === fmt)));
          if (nativeHourCycle) syncInput(nativeHourCycle, id);
        }
      });
      b.dataset.fmt = id;
      fmtBtns.push(b);
      return b;
    }));

    const rightCard = el('section', { class: 'qlp-panel' }, [
      el('div', { class: 'qlp-panel-head' }, [el('h3', { text: '时区与时间格式' }), el('span', { class: 'qlp-pill is-ok', text: '时间同步' })]),
      el('div', { class: 'qlp-panel-body' }, [
        el('div', { class: 'qlp-field' }, [el('label', { text: '所在时区' }), tzSelect, el('span', { class: 'qlp-field-hint', text: '准确时区可确保计划任务（Crontab）与 OAF 电视上网时间段准时触发' })]),
        el('div', { class: 'qlfw-opt-row', style: 'padding:12px 0;border-top:1px solid var(--ql-rule);border-bottom:1px solid var(--ql-rule);' }, [
          el('div', {}, [el('div', { class: 'qlfw-opt-title', text: '显示完整时区名称' }), el('div', { class: 'qlfw-opt-desc', text: '关闭时仅显示数字偏移量（如 GMT+8）' })]),
          makeSwitch(nativeFullTz ? nativeFullTz.checked : false, '已开启', '关闭', (n) => syncCheckbox(nativeFullTz, n))
        ]),
        el('div', { class: 'qlp-field' }, [el('label', { text: '时间显示格式' }), fmtSeg])
      ])
    ]);

    generalTab.prepend(hero, el('div', { class: 'qlp-grid-2' }, [leftCard, rightCard]));
    generalTab.classList.add('qlsys-ready');
    view.classList.add('qlsys-ready');
  }

  // ============================================================================
  // 9. SYSTEM: ADMIN PASSWORD & SSH (Dropbear) — Security Posture Workbenches
  // ============================================================================
  function enhanceAdminSecurity(view) {
    if (page === 'admin-system-admin-password' && !view.querySelector('.qlpw-meter')) {
      const map = view.querySelector('#cbi-json');
      if (!map) return;
      const nativePw1 = map.querySelector('input[type="password"]');
      const nativePw2 = map.querySelectorAll('input[type="password"]')[1];

      const makePwField = (labelText, placeholder, targetNative) => {
        const inp = el('input', { type: 'password', class: 'qlp-input', placeholder, autocomplete: 'new-password' });
        const eye = el('button', {
          type: 'button',
          class: 'qlp-btn is-ghost',
          text: '显示',
          onclick: () => {
            const shown = inp.type === 'text';
            inp.type = shown ? 'password' : 'text';
            eye.textContent = shown ? '显示' : '隐藏';
          }
        });
        inp.addEventListener('input', () => syncInput(targetNative, inp.value));
        return { inp, node: el('div', { class: 'qlp-field' }, [el('label', { text: labelText }), el('div', { class: 'qlpw-wrap' }, [inp, eye])]) };
      };

      const f1 = makePwField('新管理员密码 (root)', '建议至少 10 位，包含字母与数字', nativePw1);
      const f2 = makePwField('确认新密码', '请再次输入以核对一致', nativePw2);
      const fill = el('div', { class: 'qlpw-meter-fill' });
      const strengthText = el('span', { class: 'qlp-field-hint', text: '密码强度：等待输入' });

      const evalPw = () => {
        const v = f1.inp.value;
        let score = 0;
        if (v.length >= 6) score += 25;
        if (v.length >= 10) score += 25;
        if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score += 25;
        if (/\d/.test(v) || /[^A-Za-z0-9]/.test(v)) score += 25;
        fill.style.width = `${score}%`;
        fill.style.background = score >= 75 ? 'var(--ql-action)' : (score >= 50 ? '#c98a2e' : '#c53929');
        const matchNote = f2.inp.value && f2.inp.value !== v ? ' · 两次输入不一致' : (f2.inp.value && f2.inp.value === v ? ' · 两次输入一致' : '');
        strengthText.textContent = `密码强度：${score >= 75 ? '高' : score >= 50 ? '中' : v ? '偏弱' : '等待输入'}${matchNote}`;
      };
      f1.inp.addEventListener('input', evalPw);
      f2.inp.addEventListener('input', evalPw);

      const pwCard = el('section', { class: 'qlp-panel' }, [
        el('div', { class: 'qlp-panel-head' }, [el('h3', { text: '修改路由器管理员密码' }), el('span', { class: 'qlp-pill is-ok', text: '同时生效于 Web 与 SSH' })]),
        el('div', { class: 'qlp-panel-body', style: 'max-width:520px;' }, [
          f1.node,
          el('div', { class: 'qlpw-meter' }, [el('div', { class: 'qlpw-meter-bar' }, [fill]), strengthText]),
          f2.node
        ]),
        el('div', { class: 'qlp-panel-foot', text: '安全建议：设置高强度管理员密码后，建议在上方「SSH 密钥」添加本机公钥并关闭密码登录。' })
      ]);

      const sec = map.querySelector('.cbi-section');
      if (sec) sec.before(pwCard);
      view.classList.add('qlpw-ready');
      return;
    }

    if (page === 'admin-system-admin-dropbear' && !view.querySelector('.qlssh-grid')) {
      const map = view.querySelector('#cbi-dropbear');
      const sec = map?.querySelector('.cbi-section');
      if (!map || !sec) return;

      const cbEnable = sec.querySelector('[data-name="enable"] input[type="checkbox"]');
      const cbPass = sec.querySelector('[data-name="PasswordAuth"] input[type="checkbox"]');
      const cbRoot = sec.querySelector('[data-name="RootPasswordAuth"] input[type="checkbox"]');
      const cbGw = sec.querySelector('[data-name="GatewayPorts"] input[type="checkbox"]');
      const inpPort = sec.querySelector('[data-name="Port"] input');
      const selIface = sec.querySelector('[data-name="Interface"] select');

      const portVal = el('div', { class: 'qlp-card-val', text: `端口 ${inpPort?.value || '22'}` });
      const authStatus = el('div', { class: 'qlp-card-val', text: cbPass?.checked ? '密码 + 公钥' : '仅 SSH 公钥' });

      const summary = el('div', { class: 'qlp-summary is-hero-first' }, [
        el('div', { class: 'qlp-card is-hero' }, [
          el('div', { class: 'qlp-card-label' }, [el('span', { text: 'SSH 远程服务 (Dropbear)' }), el('span', { class: 'qlp-pill', text: cbEnable?.checked !== false ? '运行中' : '已停用' })]),
          portVal,
          el('div', { class: 'qlp-card-note', text: '支持 SSH 命令行维护与 SCP 文件传输' })
        ]),
        el('div', { class: 'qlp-card' }, [
          el('div', { class: 'qlp-card-label' }, [el('span', { text: '认证安全策略' }), el('span', { class: 'qlp-pill is-ok', text: '访问控制' })]),
          authStatus,
          el('div', { class: 'qlp-card-note', text: '建议仅监听 LAN 接口，避免暴露公网 SSH 端口' })
        ]),
        el('div', { class: 'qlp-card' }, [
          el('div', { class: 'qlp-card-label', text: '受保护 SSH 目标' }),
          el('div', { class: 'qlp-card-val', style: 'font-size:15.5px;font-family:var(--ql-sans)', text: '与出站 SSH 保护独立' }),
          el('div', { class: 'qlp-card-note', text: '本页仅管理登录到本路由器的 Dropbear 服务端' })
        ])
      ]);

      const portInput = el('input', { type: 'text', class: 'qlp-input', value: inpPort?.value || '22', style: 'font-family:var(--ql-mono);' });
      portInput.addEventListener('input', () => { syncInput(inpPort, portInput.value); portVal.textContent = `端口 ${portInput.value || '22'}`; });
      const ifaceSelect = el('select', { class: 'qlp-select' }, [
        el('option', { value: '', text: '未指定（全部接口）' }),
        el('option', { value: 'lan', text: '仅 LAN 内网接口（推荐）' })
      ]);
      if (selIface?.value) ifaceSelect.value = selIface.value;
      ifaceSelect.addEventListener('change', () => syncInput(selIface, ifaceSelect.value));

      const leftCard = el('section', { class: 'qlp-panel' }, [
        el('div', { class: 'qlp-panel-head' }, [el('h3', { text: '监听接口与端口' }), el('span', { class: 'qlp-pill is-ok', text: 'Dropbear 实例' })]),
        el('div', { class: 'qlfw-opt-row' }, [
          el('div', {}, [el('div', { class: 'qlfw-opt-title', text: '启用 SSH 服务实例' }), el('div', { class: 'qlfw-opt-desc', text: '关闭后将无法通过终端 SSH 连接到路由器' })]),
          makeSwitch(cbEnable ? cbEnable.checked : true, '已启用', '已停用', (n) => syncCheckbox(cbEnable, n))
        ]),
        el('div', { class: 'qlp-panel-body' }, [
          el('div', { class: 'qlp-field' }, [el('label', { text: '监听网络接口' }), ifaceSelect, el('span', { class: 'qlp-field-hint', text: '限制仅在 LAN 接口监听可杜绝公网暴力破解扫描' })]),
          el('div', { class: 'qlp-field' }, [el('label', { text: 'SSH 监听端口' }), portInput])
        ])
      ]);

      const rightCard = el('section', { class: 'qlp-panel' }, [
        el('div', { class: 'qlp-panel-head' }, [el('h3', { text: '登录认证与转发安全' }), el('span', { class: 'qlp-pill', text: '安全策略' })]),
        el('div', { class: 'qlfw-opt-row' }, [
          el('div', {}, [el('div', { class: 'qlfw-opt-title', text: '允许密码验证登录' }), el('div', { class: 'qlfw-opt-desc', text: '关闭后仅允许使用上方「SSH 密钥」中配置的公钥免密登录' })]),
          makeSwitch(cbPass ? cbPass.checked : false, '允许', '仅密钥', (n) => { syncCheckbox(cbPass, n); authStatus.textContent = n ? '密码 + 公钥' : '仅 SSH 公钥'; })
        ]),
        el('div', { class: 'qlfw-opt-row' }, [
          el('div', {}, [el('div', { class: 'qlfw-opt-title', text: '允许 root 凭密码登录' }), el('div', { class: 'qlfw-opt-desc', text: '允许直接以 root 账号配合密码进行 SSH 登录' })]),
          makeSwitch(cbRoot ? cbRoot.checked : false, '允许', '关闭', (n) => syncCheckbox(cbRoot, n))
        ]),
        el('div', { class: 'qlfw-opt-row' }, [
          el('div', {}, [el('div', { class: 'qlfw-opt-title', text: '允许远程网关端口转发' }), el('div', { class: 'qlfw-opt-desc', text: '允许外部主机连接到本机 SSH 远程转发端口（常规建议关闭）' })]),
          makeSwitch(cbGw ? cbGw.checked : false, '允许', '关闭', (n) => syncCheckbox(cbGw, n))
        ]),
        el('div', { class: 'qlp-panel-foot', text: '安全基线：建议在上方「SSH 密钥」添加本机公钥后关闭密码验证，并将左侧监听接口限定为「仅 LAN 内网」。' })
      ]);

      const nativeDrawer = el('details', { class: 'qlp-native-drawer' }, [
        el('summary', { text: '展开原生 Dropbear 多实例配置表' }),
        el('div', { class: 'qlp-native-drawer-body' })
      ]);
      sec.before(summary, el('div', { class: 'qlp-grid-2 qlssh-grid' }, [leftCard, rightCard]), nativeDrawer);
      nativeDrawer.querySelector('.qlp-native-drawer-body').append(sec);
      view.classList.add('qlssh-ready');
    }
  }

  // ============================================================================
  // 10. SYSTEM: STARTUP — Modern Service Manager (Zero 110-button clutter!)
  // ============================================================================
  function enhanceStartup(view) {
    if (page !== 'admin-system-startup' || view.querySelector('.qls-list')) return;
    const initTab = view.querySelector('.cbi-section[data-tab="init"]') || view.querySelector('.cbi-section');
    const table = initTab?.querySelector('.table');
    if (!initTab || !table) return;

    const hints = {
      sysfixtime: ['core', '开机自动校准系统时间'],
      urngd: ['core', '系统硬件随机数熵源'],
      boot: ['core', '系统基础目录与挂载初始化'],
      system: ['core', '主机名、LED 与系统基础参数'],
      sysctl: ['core', 'Linux 内核网络与性能参数'],
      log: ['core', '系统日志守护进程 (logd)'],
      rpcd: ['core', 'LuCI Web 后台 RPC 接口服务'],
      appfilter: ['app', '应用管控 · OAF 流量过滤引擎'],
      dnsmasq: ['core', 'IPv4 DHCP 地址分配与 DNS 解析'],
      dropbear: ['core', 'SSH 远程登录与 SCP 服务'],
      firewall: ['core', '系统防火墙 (nftables / fw4)'],
      network: ['core', '网络接口、网桥与 PPPoE 拨号管理'],
      packet_steering: ['core', '多核 CPU 网卡软中断负载均衡'],
      odhcpd: ['core', 'IPv6 DHCPv6 与路由通告服务'],
      cron: ['core', '定时计划任务调度器'],
      uhttpd: ['core', 'LuCI Web 管理界面 HTTP 服务器'],
      openclash: ['app', 'OpenClash 代理分流核心服务'],
      'sing-box': ['app', 'L3 透明隧道代理核心']
    };

    const nativeRows = [...table.querySelectorAll('.tr:not(.table-titles):not(.cbi-section-table-titles)')];
    if (!nativeRows.length) return;

    const services = nativeRows.map(row => {
      const prio = (row.children[0]?.textContent || '--').trim();
      const name = (row.children[1]?.textContent || '').trim();
      const btns = [...row.querySelectorAll('button')];
      const findBtn = (re) => btns.find(b => re.test(b.textContent.trim()));
      const toggleBtn = btns[0];
      const enabled = toggleBtn ? (toggleBtn.classList.contains('cbi-button-positive') || /^启用|enabled/i.test(toggleBtn.textContent.trim())) : true;
      const info = hints[name];
      const cat = info ? info[0] : (/openclash|oaf|appfilter|sing|clash|l3|wireguard/i.test(name) ? 'app' : 'other');
      return {
        prio, name, cat,
        desc: info ? info[1] : 'OpenWrt 系统或扩展守护进程',
        enabled,
        btnToggle: toggleBtn,
        btnStart: findBtn(/^启动|start/i),
        btnRestart: findBtn(/^重启|restart/i),
        btnReload: findBtn(/^重新加载|reload/i),
        btnStop: findBtn(/^停止|stop/i)
      };
    }).filter(s => s.name);

    const coreCount = services.filter(s => s.cat === 'core').length;
    const appCount = services.filter(s => s.cat === 'app').length;
    const enabledValEl = el('div', { class: 'qlp-card-val', text: `${services.filter(s => s.enabled).length} / ${services.length} 项` });
    const refreshCounts = () => { enabledValEl.textContent = `${services.filter(s => s.enabled).length} / ${services.length} 项`; };

    const summary = el('div', { class: 'qlp-summary is-hero-first' }, [
      el('div', { class: 'qlp-card is-hero' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '已启用开机自启服务' }), el('span', { class: 'qlp-pill', text: 'Init.d 托管' })]),
        enabledValEl,
        el('div', { class: 'qlp-card-note', text: '右侧开关控制开机自启；重启 / 停止立即作用于当前运行进程' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '核心网络与系统' }), el('span', { class: 'qlp-pill is-ok', text: '关键组件' })]),
        el('div', { class: 'qlp-card-val', text: `${coreCount} 项` }),
        el('div', { class: 'qlp-card-note', text: 'network / dnsmasq / firewall / dropbear 等' })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label', text: '第三方应用与代理' }),
        el('div', { class: 'qlp-card-val', text: `${appCount} 项` }),
        el('div', { class: 'qlp-card-note', text: 'OpenClash / OAF 应用管控 / L3 隧道核心' })
      ])
    ]);

    let activeCat = 'all';
    const search = el('input', { type: 'search', class: 'qlp-startup-search', placeholder: '搜索服务名或用途...' });
    const countEl = el('span', { class: 'qlp-startup-count', text: `共 ${services.length} 项` });
    const segBtns = [];
    const renderedRows = [];

    function applyFilter() {
      const q = search.value.trim().toLowerCase();
      let visible = 0;
      for (const item of renderedRows) {
        const matchCat = activeCat === 'all' || (activeCat === 'disabled' ? !item.svc.enabled : item.svc.cat === activeCat);
        const matchQ = !q || item.searchText.includes(q);
        const show = matchCat && matchQ;
        item.node.style.display = show ? '' : 'none';
        if (show) visible++;
      }
      countEl.textContent = `显示 ${visible} / ${services.length} 项`;
    }

    search.addEventListener('input', applyFilter);
    const seg = el('div', { class: 'qlp-seg' }, [
      ['all', '全部'], ['core', '核心网络'], ['app', '第三方应用'], ['disabled', '已禁用']
    ].map(([id, label]) => {
      const b = el('button', {
        type: 'button',
        text: label,
        'aria-pressed': String(id === activeCat),
        onclick: () => {
          activeCat = id;
          segBtns.forEach(x => x.setAttribute('aria-pressed', String(x.dataset.id === activeCat)));
          applyFilter();
        }
      });
      b.dataset.id = id;
      segBtns.push(b);
      return b;
    }));

    const listBox = el('section', { class: 'qls-list' }, [
      el('div', { class: 'qls-toolbar' }, [
        el('div', { class: 'qls-toolbar-left' }, [search, seg]),
        el('div', { style: 'display:flex;align-items:center;gap:12px;' }, [
          el('span', { class: 'qls-safety-note', text: '慎禁 network / dropbear' }),
          countEl
        ])
      ])
    ]);

    const catLabel = { core: '核心网络', app: '第三方应用', other: '系统组件' };
    services.forEach(svc => {
      const menu = el('div', { class: 'qls-more-menu', hidden: true }, [
        el('button', { type: 'button', text: '立即启动', onclick: () => { menu.hidden = true; triggerNative(svc.btnStart); } }),
        el('button', { type: 'button', text: '重新加载配置', onclick: () => { menu.hidden = true; triggerNative(svc.btnReload); } })
      ]);
      const moreBtn = el('button', {
        type: 'button',
        class: 'qlp-btn is-sm',
        text: '更多 ▾',
        onclick: (e) => {
          e.stopPropagation();
          const wasHidden = menu.hidden;
          listBox.querySelectorAll('.qls-more-menu').forEach(m => { m.hidden = true; });
          menu.hidden = !wasHidden;
        }
      });

      const sw = makeSwitch(svc.enabled, '开机自启', '已禁用', (next) => {
        svc.enabled = next;
        refreshCounts();
        triggerNative(svc.btnToggle);
      });

      const rowNode = el('div', { class: 'qls-row' }, [
        el('span', { class: 'qls-prio', text: svc.prio }),
        el('div', { class: 'qls-info' }, [
          el('div', { class: 'qls-name-line' }, [
            el('span', { class: 'qls-name', text: svc.name }),
            el('span', { class: `qls-cat is-${svc.cat}`, text: catLabel[svc.cat] })
          ]),
          el('div', { class: 'qls-desc', text: svc.desc })
        ]),
        sw,
        el('div', { class: 'qls-actions' }, [
          el('button', { type: 'button', class: 'qlp-btn is-sm', text: '重启', onclick: () => triggerNative(svc.btnRestart) }),
          el('button', { type: 'button', class: 'qlp-btn is-sm is-danger', text: '停止', onclick: () => triggerNative(svc.btnStop) }),
          el('div', { class: 'qls-more-wrap' }, [moreBtn, menu])
        ])
      ]);
      renderedRows.push({ svc, node: rowNode, searchText: `${svc.name} ${svc.desc}`.toLowerCase() });
      listBox.append(rowNode);
    });

    document.addEventListener('click', () => listBox.querySelectorAll('.qls-more-menu').forEach(m => { m.hidden = true; }));
    initTab.prepend(summary, listBox);
    initTab.classList.add('qls-ready');
  }

  // ============================================================================
  // 11. SYSTEM: CRONTAB — Quick Templates + 5-Field Syntax Ruler + Dark Editor
  // ============================================================================
  function enhanceCrontab(view) {
    if (page !== 'admin-system-crontab' || view.querySelector('.qlcron-ruler')) return;
    const area = view.querySelector('textarea');
    if (!area) return;
    area.rows = 11;
    if (!area.placeholder) area.placeholder = '# 每行一条定时任务，例如：\n# 30 4 * * * sleep 10 && touch /etc/banner && reboot';

    const templates = [
      ['30 4 * * * sleep 10 && touch /etc/banner && reboot', '每日 04:30 自动重启'],
      ['0 */6 * * * sync && echo 3 > /proc/sys/vm/drop_caches', '每 6 小时清理内存缓存'],
      ['0 3 * * 0 /etc/init.d/sysntpd restart', '每周日 03:00 同步网络时间']
    ];

    const insertLine = (line) => {
      area.disabled = false;
      area.value = (area.value ? area.value.replace(/\s*$/, '\n') : '') + line + '\n';
      area.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const helperPanel = el('section', { class: 'qlp-panel' }, [
      el('div', { class: 'qlp-panel-head' }, [
        el('h3', { text: '快捷任务模板与 Cron 语法标尺' }),
        el('span', { class: 'qlp-pill', text: '点击模板自动追加到编辑器' })
      ]),
      el('div', { class: 'qlp-panel-body' }, [
        el('div', { class: 'qlp-chips' }, templates.map(([cmd, label]) => el('button', {
          type: 'button',
          class: 'qlp-chip',
          text: `+ ${label}`,
          onclick: () => insertLine(cmd)
        }))),
        el('div', { class: 'qlcron-ruler' }, [
          ['分钟', '0 – 59'], ['小时', '0 – 23'], ['日期', '1 – 31'], ['月份', '1 – 12'], ['星期', '0 – 6 (日=0)'], ['执行命令', 'Shell 绝对路径']
        ].map(([t, r]) => el('div', { class: 'qlcron-slot' }, [el('strong', { text: t }), el('span', { text: r })])))
      ])
    ]);

    const areaWrap = area.closest('p, .cbi-section, div');
    if (areaWrap) areaWrap.before(helperPanel);
    view.classList.add('qlcron-ready');
  }

  // ============================================================================
  // 12. SYSTEM: PACKAGE MANAGER — Storage Hero + Repo Actions + Unified Search
  // ============================================================================
  function enhancePackages(view) {
    if (!['admin-system-package-manager', 'admin-system-opkg'].includes(page)) return;
    const exact = {
      'Download and install package:': '按包名或链接安装：',
      'Display LuCI translation packages:': '界面语言包显示：',
      'Update lists...': '更新软件源',
      'Upload Package...': '上传本地安装包',
      'Configure apk': '配置软件源',
      'Configure opkg': '配置软件源',
      'Updates': '可更新',
      'Package name': '软件包名称',
      'Size (.apk)': '大小',
      'No packages': '共 0 个软件包',
      'filtered': '仅中文/已筛选',
      'all': '全部显示',
      'none': '隐藏语言包'
    };
    const walker = document.createTreeWalker(view, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const t = node.nodeValue.trim();
      if (exact[t]) node.nodeValue = node.nodeValue.replace(t, exact[t]);
      else if (/^Update lists/i.test(t)) node.nodeValue = '更新软件源';
      else if (/^Upload Package/i.test(t)) node.nodeValue = '上传本地安装包';
    }

    if (view.querySelector('.qlpkg-bar-track')) return;
    const controls = view.querySelector('.controls');
    if (!controls) return;

    const pb = controls.querySelector('.cbi-progressbar');
    const rawDisk = pb?.getAttribute('title') || '3% used (29.27 MiB used of 754.06 MiB, 724.79 MiB free)';
    const pctMatch = rawDisk.match(/(\d+)%/);
    const pct = pctMatch ? Number(pctMatch[1]) : 3;
    const nums = rawDisk.match(/([\d.]+\s*[KMG]i?B)/gi) || ['29.27 MiB', '754.06 MiB', '724.79 MiB'];

    const findCtrlBtn = (re) => [...controls.querySelectorAll('button')].find(b => re.test(b.textContent.trim()));
    const btnUpdate = findCtrlBtn(/更新软件源|Update/i);
    const btnUpload = findCtrlBtn(/上传|Upload/i);
    const btnCfg = findCtrlBtn(/配置|Configure/i);
    const nativeFilter = controls.querySelector('input[placeholder*="filter" i], input[placeholder*="筛选"]');
    const nativeInstall = controls.querySelector('input[placeholder*="Package" i], input[placeholder*="包名"]');
    const btnInstall = findCtrlBtn(/确定|OK/i);

    const topGrid = el('div', { class: 'qlp-summary is-two' }, [
      el('div', { class: 'qlp-card is-hero' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '路由器可用闪存空间 (Overlay)' }), el('span', { class: 'qlp-pill', text: `已用 ${pct}% · 空间充裕` })]),
        el('div', { class: 'qlp-card-val', text: `${nums[2] || '724.79 MiB'} 可用` }),
        el('div', { class: 'qlpkg-bar-track' }, [el('div', { class: 'qlpkg-bar-fill', style: `width:${Math.max(4, pct)}%` })]),
        el('div', { class: 'qlp-card-note', text: `已占用 ${nums[0]} / 总容量 ${nums[1]} · 安装新插件前建议先点击右侧「更新软件源」` })
      ]),
      el('div', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [el('span', { text: '软件源与本地安装' }), el('span', { class: 'qlp-pill is-ok', text: 'APK / IPK' })]),
        el('div', { class: 'qlpkg-actions' }, [
          el('button', { type: 'button', class: 'qlp-btn is-primary', text: '更新软件源', onclick: () => triggerNative(btnUpdate) }),
          el('button', { type: 'button', class: 'qlp-btn', text: '上传本地安装包', onclick: () => triggerNative(btnUpload) }),
          el('button', { type: 'button', class: 'qlp-btn', text: '配置软件源', onclick: () => triggerNative(btnCfg) })
        ]),
        el('div', { class: 'qlp-card-note', text: '上传 .apk / .ipk 安装包可离线安装第三方 LuCI 插件' })
      ])
    ]);

    const searchInp = el('input', { type: 'search', class: 'qlp-input', placeholder: '输入关键词筛选软件包，如 luci-app / wireguard...' });
    searchInp.addEventListener('input', () => syncInput(nativeFilter, searchInp.value));
    const installInp = el('input', { type: 'text', class: 'qlp-input', placeholder: '输入软件包名或 .apk 下载链接...' });
    installInp.addEventListener('input', () => syncInput(nativeInstall, installInp.value));

    const searchPanel = el('section', { class: 'qlp-panel' }, [
      el('div', { class: 'qlp-panel-body' }, [
        el('div', { class: 'qlpkg-search-grid' }, [
          el('div', { class: 'qlp-field' }, [
            el('label', { text: '检索软件包' }),
            el('div', { class: 'qlpkg-input-row' }, [
              searchInp,
              el('button', { type: 'button', class: 'qlp-btn', text: '清除', onclick: () => { searchInp.value = ''; syncInput(nativeFilter, ''); } })
            ])
          ]),
          el('div', { class: 'qlp-field' }, [
            el('label', { text: '按名称或链接直接安装' }),
            el('div', { class: 'qlpkg-input-row' }, [
              installInp,
              el('button', { type: 'button', class: 'qlp-btn is-primary', text: '下载并安装', onclick: () => triggerNative(btnInstall) })
            ])
          ])
        ])
      ])
    ]);

    controls.before(topGrid, searchPanel);
    view.classList.add('qlpkg-ready');
  }

  // ============================================================================
  // 13. SYSTEM: BACKUP & FLASH — Polished 3-Stage Maintenance Workbench
  // ============================================================================
  function enhanceFlash(view) {
    if (page !== 'admin-system-flash' || view.querySelector('.qlfl-hero')) return;
    const opsTab = view.querySelector('.cbi-section[data-tab="actions"], .cbi-section[data-tab="操作"]') || view.querySelector('.cbi-section');
    const nativeWrap = opsTab?.querySelector('#cbi-json-actions');
    if (!opsTab || !nativeWrap) return;

    const findNativeBtn = (re) => [...nativeWrap.querySelectorAll('button')].find(b => re.test(b.textContent.trim()));
    const btnBackup = findNativeBtn(/生成备份|Generate archive/i);
    const btnRestore = findNativeBtn(/上传备份|Upload archive/i);
    const btnFlash = findNativeBtn(/刷写固件|Flash image/i);
    const btnReset = findNativeBtn(/执行重置|Perform reset/i);

    const verEl = el('div', { class: 'qlfl-hero-ver', text: 'OpenWrt 25.12.6 r33311' });
    const modelEl = el('div', { class: 'qlfl-hero-model', text: 'GL.iNet GL-MT6000 · MediaTek Filogic 830' });
    const targetEl = el('strong', { text: 'mediatek/filogic' });

    if (window.L?.rpc?.declare) {
      try {
        const callBoard = L.rpc.declare({ object: 'system', method: 'board' });
        callBoard().then(b => {
          if (b?.release?.description) verEl.textContent = b.release.description;
          if (b?.model) modelEl.textContent = b.model;
          if (b?.release?.target) targetEl.textContent = b.release.target;
        }).catch(() => {});
      } catch (_) {}
    }

    const hero = el('section', { class: 'qlfl-hero' }, [
      el('div', { class: 'qlfl-hero-left' }, [
        el('span', { class: 'qlfl-hero-kicker', text: 'RUNNING FIRMWARE · 当前运行固件' }),
        verEl,
        modelEl
      ]),
      el('div', { class: 'qlfl-hero-badges' }, [
        el('div', { class: 'qlfl-hero-badge' }, [el('span', { text: '目标平台' }), targetEl]),
        el('div', { class: 'qlfl-hero-badge' }, [el('span', { text: '升级方式' }), el('strong', { text: 'Sysupgrade 镜像' })])
      ])
    ]);

    const grid = el('div', { class: 'qlfl-grid' }, [
      el('section', { class: 'qlfl-card' }, [
        el('div', { class: 'qlfl-subblock' }, [
          el('div', { class: 'qlfl-card-head' }, [el('h3', { text: '配置备份与恢复' }), el('span', { class: 'qlp-pill is-ok', text: '日常安全维护' })]),
          el('p', { text: '将当前宽带拨号、无线 Wi-Fi、防火墙、OpenClash 与 L3 隧道等 /etc/config 配置文件打包导出为 .tar.gz 归档。' }),
          el('div', {}, [el('button', { type: 'button', class: 'qlp-btn is-primary', text: '生成并下载配置备份 (.tar.gz)', onclick: () => triggerNative(btnBackup) })])
        ]),
        el('div', { class: 'qlfl-subblock' }, [
          el('div', { class: 'qlfl-dropzone' }, [
            el('div', { class: 'qlfl-dropzone-title', text: '从历史备份档案还原配置' }),
            el('div', { class: 'qlfl-dropzone-hint', text: '选择此前导出的 OpenWrt 备份 .tar.gz 文件，上传后路由器将覆盖对应配置并自动重启。' }),
            el('button', { type: 'button', class: 'qlp-btn', text: '上传备份档案并还原', onclick: () => triggerNative(btnRestore) })
          ])
        ])
      ]),
      el('section', { class: 'qlfl-card' }, [
        el('div', { class: 'qlfl-subblock' }, [
          el('div', { class: 'qlfl-card-head' }, [el('h3', { text: '刷写系统固件 (Sysupgrade)' }), el('span', { class: 'qlp-pill', text: '镜像校验' })]),
          el('div', { class: 'qlfw-warn-box', text: '升级须知：请务必确认固件文件名与当前机型（GL-MT6000）完全匹配。上传后会弹出 SHA256 校验与「保留配置」确认框，刷写期间切勿断电。' }),
          el('p', { text: '刷机前建议先点击左侧「生成并下载配置备份」，确保宽带拨号、OpenClash 与 L3 隧道配置可随时无损恢复。' })
        ]),
        el('div', { class: 'qlfl-subblock' }, [
          el('div', { class: 'qlfl-dropzone' }, [
            el('div', { class: 'qlfl-dropzone-title', text: '上传 Sysupgrade 固件镜像' }),
            el('div', { class: 'qlfl-dropzone-hint', text: '支持 *-sysupgrade.bin / .itb 格式；系统将在写入闪存前进行完整性校验。' }),
            el('button', { type: 'button', class: 'qlp-btn is-warn', text: '选择固件并开始刷写...', onclick: () => triggerNative(btnFlash) })
          ])
        ])
      ])
    ]);

    const danger = el('section', { class: 'qlfl-danger' }, [
      el('div', {}, [
        el('div', { class: 'qlfl-danger-title' }, [
          el('span', { text: '恢复出厂设置' }),
          el('span', { class: 'qlp-pill', style: 'border-color:rgba(180,46,32,.3);color:#b42e20;background:rgba(180,46,32,.08);', text: '高危 · 不可撤销' })
        ]),
        el('div', { class: 'qlfl-danger-desc', text: '清空 overlay 分区中的全部用户配置、宽带账号密码与自定义规则，将路由器重置回固件初始状态（仅 SquashFS 固件有效）。' })
      ]),
      el('button', { type: 'button', class: 'qlp-btn is-danger', style: 'height:40px;padding:0 18px;', text: '执行恢复出厂', onclick: () => triggerNative(btnReset) })
    ]);

    opsTab.prepend(hero, grid, danger);
    opsTab.classList.add('qlfl-ready');
  }

  // ============================================================================
  // 14. SYSTEM: REBOOT — Hardware Power Control Console
  // ============================================================================
  function enhanceReboot(view) {
    if (page !== 'admin-system-reboot' || view.querySelector('.qlrb-checks')) return;
    const nativeBtn = view.querySelector('button.cbi-button');
    if (!nativeBtn) return;

    const panel = el('section', { class: 'qlp-panel qlrb-panel' }, [
      el('div', { class: 'qlfl-hero', style: 'border:0;border-radius:0;' }, [
        el('div', { class: 'qlfl-hero-left' }, [
          el('span', { class: 'qlfl-hero-kicker', text: 'POWER MANAGEMENT · 设备电源控制' }),
          el('div', { class: 'qlfl-hero-ver', text: `${routerHost()} · 运行正常` }),
          el('div', { class: 'qlfl-hero-model', text: '执行重启将安全停止服务、同步闪存并重新引导 OpenWrt 内核' })
        ]),
        el('span', { class: 'qlp-pill', text: '预计耗时 60–90 秒' })
      ]),
      el('div', { class: 'qlp-panel-body' }, [
        el('div', { class: 'qlrb-checks' }, [
          el('div', { class: 'qlrb-check' }, [el('strong', { text: '1. 短暂断网提醒' }), el('span', { text: '宽带 PPPoE、Wi-Fi 无线网络及所有局域网连接将在重启期间中断约 1 分钟。' })]),
          el('div', { class: 'qlrb-check' }, [el('strong', { text: '2. 服务自动恢复' }), el('span', { text: 'L3 透明隧道、OpenClash 与应用管控 OAF 等开机自启服务将在启动后自动拉起。' })]),
          el('div', { class: 'qlrb-check' }, [el('strong', { text: '3. 配置保存核对' }), el('span', { text: '如刚在其他页面修改过设置，请确保已点击「保存并应用」，避免未落盘更改丢失。' })])
        ]),
        el('div', { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;padding-top:8px;' }, [
          el('span', { class: 'qlp-field-hint', text: '点击右侧按钮将直接调用路由器底层 sys.reboot 接口。' }),
          el('button', { type: 'button', class: 'qlp-btn is-lg is-danger', text: '立即重启路由器', onclick: () => triggerNative(nativeBtn) })
        ])
      ])
    ]);

    if (!view.querySelector(':scope > .qlp-head-group')) {
      view.prepend(el('div', { class: 'qlp-head-group' }, [
        el('div', { class: 'qlp-eyebrow', text: '系统管理 · 电源操作' }),
        el('h2', { text: '重启设备' }),
        el('p', { class: 'qlp-head-desc', text: '确认重启前注意事项后安全重新启动路由器操作系统。' })
      ]));
    }
    view.append(panel);
    view.classList.add('qlrb-ready');
  }

  // ============================================================================
  // 15. SYSTEM: SSH KEYS & REPO KEYS — Architectural Key Vault Console
  // ============================================================================
  function enhanceKeysPages(view) {
    if (page === 'admin-system-admin-sshkeys') {
      const addRow = view.querySelector('.cbi-dynlist .add-item');
      if (addRow && !addRow.dataset.qlEnhanced) {
        addRow.dataset.qlEnhanced = '1';
        const btn = addRow.querySelector('button.cbi-button');
        if (btn) btn.classList.add('qlp-key-add-btn');
      }
      return;
    }

    if (page === 'admin-system-admin-repokeys') {
      if (view.querySelector('.qlrk-shell')) return;
      const map = view.querySelector('#cbi-json');
      const tbl = view.querySelector('#cbi-json-keys table');
      const nativeInput = view.querySelector('#key-input');
      const nativeAddBtn = view.querySelector('#cbi-json-fup button.cbi-button');
      if (!map) return;

      const rows = [...(tbl?.querySelectorAll('tbody > tr.cbi-section-table-row:not(.placeholder)') || [])];
      const keys = rows.map(r => {
        const name = (r.querySelector('td[data-name="filename"] output, td[data-name="filename"]')?.textContent || '').trim() || 'unnamed.pem';
        const pem = (r.querySelector('td[data-name="key"] textarea')?.value || '').trim();
        const delBtn = r.querySelector('button.remove, button.cbi-button-negative');
        return { name, pem, delBtn };
      });

      const listBody = keys.length
        ? el('div', { class: 'qlrk-list' }, keys.map(k => el('div', { class: 'qlrk-item' }, [
            el('div', { class: 'qlrk-item-top' }, [
              el('div', { class: 'qlrk-item-meta' }, [
                el('span', { class: 'qlrk-key-name', text: k.name }),
                el('span', { class: 'qlp-pill is-ok', text: '签名校验已启用' })
              ]),
              el('button', {
                type: 'button',
                class: 'qlp-btn is-sm is-danger',
                text: '删除',
                onclick: () => triggerNative(k.delBtn)
              })
            ]),
            el('details', { class: 'qlrk-details' }, [
              el('summary', { text: '查看公钥 PEM 内容' }),
              el('pre', { text: k.pem || '（当前环境隐藏原始公钥内容，真机将展示完整 PEM 公钥块）' })
            ])
          ])))
        : el('div', { class: 'qlrt-empty' }, [
            el('strong', { text: '尚未导入软件仓库公钥' }),
            el('p', { text: '导入官方或第三方仓库公钥后，包管理器即可校验该仓库签名的软件包。' })
          ]);

      const keyInput = el('textarea', {
        class: 'qlp-textarea qlrk-textarea',
        rows: '4',
        placeholder: '粘贴 PEM 公钥内容、输入公钥文件 URL，或拖入 .pem / .pub 公钥文件…'
      });
      keyInput.value = nativeInput?.value || '';
      keyInput.addEventListener('input', () => {
        if (nativeInput) setVal(nativeInput, keyInput.value);
      });

      const listCard = el('section', { class: 'qlp-panel' }, [
        el('div', { class: 'qlp-panel-head' }, [
          el('h3', { text: `已信任的仓库公钥（${keys.length}）` }),
          el('span', { class: 'qlp-pill', text: '/etc/apk/keys' })
        ]),
        el('div', { class: 'qlp-panel-body' }, [listBody])
      ]);

      const addCard = el('section', { class: 'qlp-panel' }, [
        el('div', { class: 'qlp-panel-head' }, [
          el('h3', { text: '导入新的仓库公钥' }),
          el('span', { class: 'qlp-pill', text: '支持文本 / URL / 拖拽' })
        ]),
        el('div', { class: 'qlp-panel-body qlrk-add-body' }, [
          keyInput,
          el('div', { class: 'qlrk-add-foot' }, [
            el('span', { class: 'qlp-field-hint', text: '添加后将自动写入系统仓库公钥目录，供软件包管理器验证签名使用。' }),
            el('button', {
              type: 'button',
              class: 'qlp-btn is-primary',
              text: '+ 添加仓库公钥',
              onclick: () => {
                if (nativeInput) setVal(nativeInput, keyInput.value);
                triggerNative(nativeAddBtn);
              }
            })
          ])
        ])
      ]);

      const shell = el('div', { class: 'qlrk-shell' }, [listCard, addCard]);
      const anchor = map.querySelector('.qlp-subtabs') || map.querySelector('.qlp-head-group');
      if (anchor) anchor.after(shell);
      else map.append(shell);
      view.classList.add('qlrk-ready');
    }
  }

  // ============================================================================
  // 16. SYSTEM: ATTENDED SYSUPGRADE — Cloud Build Firmware Upgrade Console
  // ============================================================================
  function enhanceAttendedSysupgrade(view) {
    if (page === 'admin-system-attendedsysupgrade-overview') {
      if (view.querySelector('.qlasu-shell')) return;
      const nativeBtn = view.querySelector('button.cbi-button, button.btn');
      const verP = [...view.querySelectorAll('p')].find(p => /Currently running:/i.test(p.textContent || ''));
      const rawVerText = (verP?.textContent || view.textContent || '');
      const verMatch = rawVerText.match(/Currently running:\s*([0-9A-Za-z._-]+(?:\s*-\s*[0-9A-Za-z._-]+)?)/i);
      const curVer = verMatch ? verMatch[1].trim() : '25.12.6';

      if (!view.querySelector('.qlp-head-group')) {
        const h2 = view.querySelector('h2');
        const head = el('div', { class: 'qlp-head-group' }, [
          el('div', { class: 'qlp-eyebrow', text: '系统管理 · 在线编译升级' }),
          el('h2', { text: '在线固件升级' }),
          el('p', { class: 'qlp-head-desc', text: '通过 OpenWrt 官方在线编译服务按需构建包含当前全部已装软件包的定制升级固件。' })
        ]);
        if (h2) h2.remove();
        view.prepend(head);
        fixSubtabPlacement(view);
      }

      const hero = el('section', { class: 'qlfl-hero' }, [
        el('div', { class: 'qlfl-hero-left' }, [
          el('span', { class: 'qlfl-hero-kicker', text: 'ATTENDED SYSUPGRADE · 云端按需构建固件' }),
          el('div', { class: 'qlfl-hero-ver', text: `OpenWrt ${curVer}` }),
          el('div', { class: 'qlfl-hero-model', text: '目标设备：GL.iNet GL-MT6000 · 构建服务器：sysupgrade.openwrt.org' })
        ]),
        el('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;' }, [
          el('button', {
            type: 'button',
            class: 'qlp-btn is-translucent',
            style: 'height:40px;padding:0 18px;font-weight:620;',
            text: '检查在线固件更新',
            onclick: () => triggerNative(nativeBtn)
          })
        ])
      ]);

      const steps = el('div', { class: 'qlasu-steps' }, [
        el('article', { class: 'qlp-panel qlasu-step' }, [
          el('span', { class: 'qlp-pill', text: '步骤 01' }),
          el('h4', { text: '自动采集已装软件包清单' }),
          el('p', { text: '自动读取当前路由器上的核心插件与驱动列表，升级后无需手动重新安装常用扩展。' })
        ]),
        el('article', { class: 'qlp-panel qlasu-step' }, [
          el('span', { class: 'qlp-pill', text: '步骤 02' }),
          el('h4', { text: '官方服务器按需打包固件' }),
          el('p', { text: '将包清单提交至 OpenWrt ASU 构建服务，生成带有官方签名校验的专属升级镜像。' })
        ]),
        el('article', { class: 'qlp-panel qlasu-step' }, [
          el('span', { class: 'qlp-pill', text: '步骤 03' }),
          el('h4', { text: '校验通过后平滑刷写' }),
          el('p', { text: '下载并校验 SHA256 摘要，确认保留现有网络与分流配置后自动完成重启升级。' })
        ])
      ]);

      const shell = el('div', { class: 'qlasu-shell' }, [hero, steps]);
      view.append(shell);
      view.classList.add('qlasu-ready');
      return;
    }

    if (page === 'admin-system-attendedsysupgrade-configuration') {
      if (view.querySelector('.qlasuc-grid')) return;
      const map = view.querySelector('#cbi-attendedsysupgrade');
      if (!map) return;

      const nativeUrl = map.querySelector('[data-name="url"] input');
      const nativeRebInp = map.querySelector('[data-name="rebuilder"] .add-item input');
      const nativeRebAdd = map.querySelector('[data-name="rebuilder"] .add-item .cbi-button-add');
      const nativeRebItems = [...map.querySelectorAll('[data-name="rebuilder"] .cbi-dynlist .item')];

      const urlInp = el('input', {
        type: 'text',
        class: 'qlp-input',
        style: 'font-family:var(--ql-mono);',
        value: nativeUrl?.value || 'https://sysupgrade.openwrt.org',
        placeholder: 'https://sysupgrade.openwrt.org'
      });
      urlInp.addEventListener('input', () => setVal(nativeUrl, urlInp.value));

      const rebInp = el('input', {
        type: 'text',
        class: 'qlp-input',
        style: 'font-family:var(--ql-mono);',
        placeholder: '例如：https://rebuilder.openwrt.org'
      });
      const rebAddBtn = el('button', {
        type: 'button',
        class: 'qlp-btn',
        style: 'height:40px;',
        text: '+ 添加节点',
        onclick: () => {
          if (!rebInp.value.trim()) return;
          setVal(nativeRebInp, rebInp.value.trim());
          triggerNative(nativeRebAdd);
          rebInp.value = '';
        }
      });

      const leftCard = el('section', { class: 'qlp-panel' }, [
        el('div', { class: 'qlp-panel-head' }, [
          el('h3', { text: '编译服务器与校验节点' }),
          el('span', { class: 'qlp-pill', text: 'ASU Server' })
        ]),
        el('div', { class: 'qlp-panel-body', style: 'display:grid;gap:18px;' }, [
          el('div', { class: 'qlp-field' }, [
            el('label', { class: 'qlp-field-label', text: '在线编译服务器地址' }),
            urlInp,
            el('div', { class: 'qlp-field-hint', text: 'OpenWrt 官方或自建 Attended Sysupgrade (ASU) 服务端 URL。' })
          ]),
          el('div', { class: 'qlp-field' }, [
            el('label', { class: 'qlp-field-label', text: `辅助校验构建节点 (${nativeRebItems.length})` }),
            el('div', { style: 'display:flex;gap:10px;align-items:center;' }, [rebInp, rebAddBtn]),
            el('div', { class: 'qlp-field-hint', text: '可选填其他可信 ASU 重建实例，用于交叉比对固件哈希校验一致性。' })
          ])
        ])
      ]);

      const switchSpecs = [
        ['login_check_for_upgrades', '状态总览自动检查更新', '打开「状态总览」时在后台检测是否有新的 OpenWrt 固件版本可用'],
        ['auto_search', '进入升级页立即检查', '打开「在线固件升级」页面时自动向服务器发起版本查询'],
        ['advanced_mode', '高级模式（自定义包列表）', '允许在发起云端构建前手动编辑已装软件包清单或指定目标分支']
      ];

      const makeSwitchRow = ([name, title, desc]) => {
        const cb = map.querySelector(`[data-name="${name}"] input[type="checkbox"]`);
        let checked = !!cb?.checked;
        const statusEl = el('span', { class: 'qlp-switch-text', text: checked ? '已开启' : '关闭' });
        const sw = el('button', {
          type: 'button',
          class: 'qlp-switch',
          role: 'switch',
          'aria-checked': String(checked),
          onclick: () => {
            checked = !checked;
            sw.setAttribute('aria-checked', String(checked));
            statusEl.textContent = checked ? '已开启' : '关闭';
            if (cb) { cb.checked = checked; cb.dispatchEvent(new Event('change', { bubbles: true })); }
          }
        }, [el('span', { class: 'qlp-switch-track' }), statusEl]);

        return el('div', { class: 'qlp-setting-row' }, [
          el('div', { class: 'qlp-setting-info' }, [
            el('strong', { text: title }),
            el('span', { text: desc })
          ]),
          sw
        ]);
      };

      const rightCard = el('section', { class: 'qlp-panel qlasuc-right' }, [
        el('div', { class: 'qlp-panel-head' }, [
          el('h3', { text: '自动检查与升级偏好' }),
          el('span', { class: 'qlp-pill', text: '客户端策略' })
        ]),
        el('div', { class: 'qlp-panel-body', style: 'display:flex;flex-direction:column;gap:0;flex:1;' }, [
          ...switchSpecs.map(makeSwitchRow),
          el('div', { class: 'qlasuc-note', text: '安全提示：在执行在线升级刷写前，建议先前往「备份与升级」下载一份配置备份，确保宽带拨号、OpenClash 与 L3 隧道配置可随时还原。' })
        ])
      ]);

      const grid = el('div', { class: 'qlasuc-grid' }, [leftCard, rightCard]);
      const anchor = map.querySelector('.qlp-subtabs') || map.querySelector('.qlp-head-group');
      if (anchor) anchor.after(grid);
      else map.append(grid);
      view.classList.add('qlasuc-ready');
    }
  }

  // ============================================================================
  // 7b. NETWORK: SMART QUEUE MANAGEMENT (SQM) — Live Hero + Bandwidth Presets
  // ============================================================================
  function enhanceSqm(view) {
    if (page !== 'admin-network-sqm' || view.querySelector('.qlsqm-summary')) return;
    const map = view.querySelector('#cbi-sqm');
    const sec = view.querySelector('#cbi-sqm-queue');
    if (!map || !sec) return;

    const toMbps = (raw) => {
      const n = parseInt(String(raw || '').trim(), 10);
      if (!Number.isFinite(n) || n <= 0) return '不限速';
      const mb = n / 1000;
      return (mb >= 100 ? mb.toFixed(0) : mb.toFixed(1).replace(/\.0$/, '')) + ' Mbps';
    };

    const statusBadge = el('span', { class: 'qlp-pill', text: '未启用' });
    const heroVal = el('div', { class: 'qlp-card-val', text: 'eth1 · CAKE' });
    const heroSub = el('div', { class: 'qlp-card-note', text: '开启后可有效抑制满载下载/上传时的延迟抖动（Bufferbloat）' });
    const dlMbpsEl = el('strong', { text: '--' });
    const dlKbpsEl = el('span', { text: '-- kbit/s' });
    const ulMbpsEl = el('strong', { text: '--' });
    const ulKbpsEl = el('span', { text: '-- kbit/s' });
    const algoVal = el('div', { class: 'qlp-card-val', style: 'font-size:18px;', text: 'cake · piece_of_cake' });
    const algoSub = el('div', { class: 'qlp-card-note', text: '建议将下载/上传设为实际宽带测速的 85%–95%，留出整形余量即可大幅降低游戏与语音延迟。' });

    const presets = [
      ['100M / 30M', 90000, 27000],
      ['300M / 50M', 270000, 45000],
      ['500M / 50M', 450000, 45000],
      ['1000M / 100M', 900000, 90000]
    ];

    const syncSummary = () => {
      const node = sec.querySelector(':scope > .cbi-section-node');
      const enCb = node?.querySelector('[data-name="enabled"] input[type="checkbox"]');
      const ifEl = node?.querySelector('[data-name="interface"] .cbi-dropdown, [data-name="interface"] select, [data-name="interface"] input');
      const dlIn = node?.querySelector('[data-name="download"] input');
      const ulIn = node?.querySelector('[data-name="upload"] input');
      const qdSel = node?.querySelector('[data-name="qdisc"] select');
      const scSel = node?.querySelector('[data-name="script"] select');

      const enabled = !!enCb?.checked;
      statusBadge.textContent = enabled ? '整形已启用' : '当前未启用';
      statusBadge.className = 'qlp-pill ' + (enabled ? 'is-ok' : '');

      const iface = (ifEl?.getAttribute?.('value') || ifEl?.value || ifEl?.querySelector?.('[data-value]')?.dataset.value || ifEl?.textContent?.trim() || 'eth1').split(/\s+/)[0];
      const qdisc = (qdSel?.value || 'cake').toUpperCase();
      const script = scSel?.value || 'piece_of_cake.qos';
      heroVal.textContent = `${iface} · ${qdisc}`;

      const dlRaw = parseInt(dlIn?.value || '0', 10) || 0;
      const ulRaw = parseInt(ulIn?.value || '0', 10) || 0;
      dlMbpsEl.textContent = toMbps(dlRaw);
      dlKbpsEl.textContent = dlRaw > 0 ? `${dlRaw.toLocaleString()} kbit/s` : '0（禁用入口整形）';
      ulMbpsEl.textContent = toMbps(ulRaw);
      ulKbpsEl.textContent = ulRaw > 0 ? `${ulRaw.toLocaleString()} kbit/s` : '0（禁用出口整形）';
      heroSub.textContent = enabled
        ? `实时生效 · 下载上限 ${toMbps(dlRaw)} / 上传上限 ${toMbps(ulRaw)}`
        : `待开启 · 预设上限 ↓ ${toMbps(dlRaw)} / ↑ ${toMbps(ulRaw)}（勾选下方开关并保存生效）`;
      algoVal.textContent = `${qdisc.toLowerCase()} · ${script.replace(/\.qos$/, '')}`;

      // Live Mbps conversion badges right beside download & upload labels
      for (const [name, val] of [['download', dlRaw], ['upload', ulRaw]]) {
        const titleEl = node?.querySelector(`[data-name="${name}"] > .cbi-value-title`);
        if (!titleEl) continue;
        let pill = titleEl.querySelector('.qlsqm-mbps-pill');
        if (!pill) {
          pill = el('span', { class: 'qlsqm-mbps-pill' });
          titleEl.append(pill);
        }
        pill.textContent = val > 0 ? `≈ ${toMbps(val)}` : '不限速';
      }
    };

    const applyPreset = (dl, ul) => {
      const node = sec.querySelector(':scope > .cbi-section-node');
      const dlIn = node?.querySelector('[data-name="download"] input');
      const ulIn = node?.querySelector('[data-name="upload"] input');
      syncInput(dlIn, String(dl));
      syncInput(ulIn, String(ul));
      syncSummary();
    };

    const summary = el('section', { class: 'qlsqm-summary' }, [
      el('article', { class: 'qlp-card is-hero' }, [
        el('div', { class: 'qlp-card-label' }, [
          el('span', { text: 'SQM 智能队列状态' }),
          statusBadge
        ]),
        heroVal,
        heroSub
      ]),
      el('article', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [
          el('span', { text: '带宽整形上限（按 90% 快捷填入）' }),
          el('span', { class: 'qlp-pill', text: 'kbit/s 换算' })
        ]),
        el('div', { class: 'qlsqm-bw-grid' }, [
          el('div', { class: 'qlsqm-bw-item' }, [el('small', { text: '下载上限 (入口)' }), dlMbpsEl, dlKbpsEl]),
          el('div', { class: 'qlsqm-bw-item' }, [el('small', { text: '上传上限 (出口)' }), ulMbpsEl, ulKbpsEl])
        ]),
        el('div', { class: 'qlsqm-presets' }, presets.map(([label, dl, ul]) =>
          el('button', {
            type: 'button',
            class: 'qlsqm-preset-btn',
            title: `按实测 90% 填入：下载 ${dl} / 上传 ${ul} kbit/s`,
            text: label,
            onclick: () => applyPreset(dl, ul)
          })
        ))
      ]),
      el('article', { class: 'qlp-card' }, [
        el('div', { class: 'qlp-card-label' }, [
          el('span', { text: '队列算法与脚本' }),
          el('span', { class: 'qlp-pill is-ok', text: '防缓冲膨胀' })
        ]),
        algoVal,
        algoSub
      ])
    ]);

    sec.before(summary);
    // Tuck each native Remove button cleanly into its own queue instance card header
    for (const rem of [...sec.querySelectorAll(':scope > .cbi-section-remove')]) {
      const nextNode = rem.nextElementSibling;
      if (nextNode?.classList.contains('cbi-section-node')) nextNode.prepend(rem);
    }
    sec.addEventListener('input', syncSummary);
    sec.addEventListener('change', syncSummary);
    syncSummary();
  }

  function run() {
    const view = document.getElementById('view');
    if (!view) return;
    applyHeaderAndSaveHint(view);
    fixSubtabPlacement(view);
    alignSettingRows(view);
    enhanceInterfaces(view);
    enhanceWireless(view);
    enhanceDhcp(view);
    enhanceDns(view);
    enhanceFirewall(view);
    enhanceRoutes(view);
    enhanceDiagnostics(view);
    enhanceSqm(view);
    enhanceSystem(view);
    enhanceAdminSecurity(view);
    enhanceKeysPages(view);
    enhanceAttendedSysupgrade(view);
    enhanceStartup(view);
    enhanceCrontab(view);
    enhancePackages(view);
    enhanceFlash(view);
    enhanceReboot(view);
    if (new URLSearchParams(location.search).get('expand') === '1') {
      view.querySelectorAll('.qlp-native-drawer').forEach(d => { d.open = true; });
    }
  }

  function init() {
    const view = document.getElementById('view');
    let timer = null;
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        run();
      }, 80);
    };
    if (view) {
      new MutationObserver(schedule).observe(view, { childList: true, subtree: true });
    }
    run();
    setTimeout(run, 180);
    setTimeout(run, 650);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
