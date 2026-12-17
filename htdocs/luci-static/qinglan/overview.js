/* SPDX-License-Identifier: Apache-2.0 */
/* Qinglan Overview — Live async-safe, poll-aware OpenWrt 25.12 status dashboard.
   100% driven by real LuCI native overview DOM & optional qinglan_l3 RPC. */
(() => {
  'use strict';

  const dp = document.body?.dataset.page || '';
  const envPath = Array.isArray(window.L?.env?.dispatchpath) ? L.env.dispatchpath.join('/') : '';
  const isOverview = !dp || dp === 'admin' || dp === 'admin-status' || dp === 'admin-status-overview' ||
    envPath === 'admin/status/overview' || envPath === 'admin/status' || envPath === '';
  if (!isOverview) return;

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

  function urlOf(path) {
    return typeof window.L?.url === 'function' ? window.L.url(...path.split('/')) : ('/cgi-bin/luci/' + path);
  }

  function sectionTitle(sec) {
    const h3 = sec.querySelector('.cbi-title h3, :scope > h3, h3');
    if (!h3) return '';
    let txt = '';
    for (const node of h3.childNodes) {
      if (node.nodeType === 3) txt += node.textContent;
      else if (node.nodeType === 1 && !node.hasAttribute('data-indicator')) txt += node.textContent;
    }
    return txt.trim();
  }

  function pctFromTitle(t) {
    const m = (t || '').match(/(\d+(?:\.\d+)?)%/);
    return m ? Math.min(100, Math.round(parseFloat(m[1]))) : 0;
  }

  function parseNative(view) {
    const sections = [...view.querySelectorAll('.cbi-section:not(.ov-keep)')];
    const kv = {};
    let memPct = 0, memText = '--';
    let diskPct = 0, diskText = '--';
    let conntrackText = '--';
    let leaseCount = 0;

    for (const s of sections) {
      const title = sectionTitle(s);
      for (const tr of s.querySelectorAll('tr, .tr')) {
        const tds = tr.querySelectorAll(':scope > td, :scope > .td');
        if (tds.length >= 2) {
          const k = tds[0].textContent.trim();
          const bar = tds[1].querySelector('.cbi-progressbar');
          const v = bar ? (bar.getAttribute('title') || '') : tds[1].textContent.trim();
          if (k) kv[k] = v;

          if (/内存|memory/i.test(title) && bar) {
            if (/已用|已使用|used/i.test(k)) {
              memPct = pctFromTitle(v);
              memText = v.replace(/\s*\(\d+(?:\.\d+)?%\)/, '').trim() || '--';
            } else if (memText === '--' && /可用|available/i.test(k)) {
              const availPct = pctFromTitle(v);
              memPct = Math.max(0, 100 - availPct);
              memText = `已用 ${memPct}%`;
            }
          } else if (/存储|storage/i.test(title) && bar) {
            if (/磁盘|disk|overlay|root/i.test(k)) {
              diskPct = pctFromTitle(v);
              diskText = v.replace(/\s*\(\d+(?:\.\d+)?%\)/, '').trim() || '--';
            } else if (diskText === '--') {
              diskPct = pctFromTitle(v);
              diskText = v.replace(/\s*\(\d+(?:\.\d+)?%\)/, '').trim() || '--';
            }
          } else if (/网络|network/i.test(title) && bar && /连接|connection/i.test(k)) {
            const rawConn = v.replace(/\s*\(\d+(?:\.\d+)?%\)/, '').trim();
            const mConn = rawConn.match(/^(\d+)\s*\/\s*(\d+)/);
            conntrackText = mConn ? `${mConn[1]} 条` : (rawConn || '--');
          }
        }
      }
      if (/dhcp/i.test(title)) {
        const rows = [...s.querySelectorAll('tbody tr, .table .tr:not(.table-titles)')].filter(
          r => !r.classList.contains('placeholder') && r.querySelectorAll('td, .td').length >= 2 && !/暂无|no active|collecting/i.test(r.textContent)
        );
        leaseCount = Math.max(leaseCount, rows.length);
      }
    }

    const model = kv['型号'] || kv['Model'] || 'GL.iNet GL-MT6000';
    const fw = (kv['固件版本'] || kv['Firmware Version'] || 'OpenWrt').split('/')[0].trim();
    const uptime = kv['运行时间'] || kv['已运行时长'] || kv['Uptime'] || '--';
    const load = kv['平均负载'] || kv['Load Average'] || '--';

    const nativeTextOf = (container) => {
      if (!container) return '';
      let out = '';
      for (const n of container.childNodes) {
        if (n.nodeType === 1 && (n.classList.contains('ql-ov-net-kv') || n.classList.contains('ql-ov-radio-grid') || n.classList.contains('ql-ov-head-chip'))) continue;
        out += n.textContent || '';
      }
      return out;
    };

    // WAN IPv4 & IPv6
    let wanIp = '', wanProto = '', wanDev = '', wanUp = '', wanGw = '', ipv6Prefix = '';
    for (const box of view.querySelectorAll('.ifacebox')) {
      const head = nativeTextOf(box.querySelector('.ifacebox-head')).trim();
      const bodyTxt = nativeTextOf(box.querySelector('.ifacebox-body'));
      if (/IPv4/i.test(head)) {
        const addrM = bodyTxt.match(/(?:地址|Address)[：:]\s*(\d{1,3}(?:\.\d{1,3}){3})/);
        const ipM = addrM || bodyTxt.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
        if (ipM) wanIp = ipM[1];
        const gwM = bodyTxt.match(/(?:网关|Gateway)[：:]\s*(\d{1,3}(?:\.\d{1,3}){3})/);
        if (gwM) wanGw = gwM[1];
        const devM = bodyTxt.match(/"([^"]+)"/) || bodyTxt.match(/(?:设备|Device)[：:]\s*([^\s,]+)/);
        if (devM) wanDev = devM[1];
        const pM = bodyTxt.match(/(?:协议|Protocol)[：:]\s*([^\n]+?)(?=\s*(?:地址|Address|网关|Gateway|DNS|已连接|Connected|设备|Device|$))/);
        if (pM) wanProto = pM[1].trim();
        const uM = bodyTxt.match(/(?:已连接|Connected)[：:]\s*([^\n]+?)(?=\s*(?:设备|Device|MAC|$))/);
        if (uM) wanUp = uM[1].trim();
      } else if (/IPv6/i.test(head)) {
        const pM = bodyTxt.match(/([0-9a-f:x]+::\/\d+)/i);
        if (pM) ipv6Prefix = pM[1];
      }
    }

    // Physical Ethernet ports (29_ports.js)
    const ports = [];
    for (const box of view.querySelectorAll('.ifacebox')) {
      const head = box.querySelector('.ifacebox-head')?.textContent.trim() || '';
      if (/^(wan\d*|lan\d*|eth\d*|sfp\d*)$/i.test(head)) {
        const img = box.querySelector('img')?.getAttribute('src') || '';
        const upIcon = /port_up/i.test(img);
        const downIcon = /port_down/i.test(img);
        const upAttr = !!box.querySelector('[data-up="port_up"]');
        const bodyTxt = (box.querySelector('.ifacebox-body')?.textContent || '').trim();
        const speedM = bodyTxt.match(/(\d+(?:\.\d+)?\s*(?:GbE|Gb\/s|G|MbE|Mb\/s|M|baseT))/i);
        const speed = speedM ? speedM[1].replace(/2500baseT/i, '2.5 GbE').replace(/1000baseT/i, '1 GbE').replace(/100baseT/i, '100M') : '';
        const up = upIcon || upAttr || (!downIcon && !!speed && !/未连接|no link|down/i.test(bodyTxt));
        ports.push({ name: head, up, speed: up ? (speed || '已连接') : '空闲' });
      }
    }

    // Wi-Fi SSIDs & Associated stations (60_wifi.js)
    const wifis = [];
    let wifiTotal = 0;
    const assocTable = view.querySelector('#wifi_assoclist_table');
    if (assocTable) {
      const assocRows = [...assocTable.querySelectorAll('tr.tr:not(.table-titles), tbody tr')].filter(
        r => !r.classList.contains('placeholder') && r.querySelectorAll('td, .td').length >= 3 && !/no information|暂无/i.test(r.textContent)
      );
      wifiTotal = assocRows.length;
    }
    for (const box of view.querySelectorAll('.ifacebox')) {
      const txt = box.textContent || '';
      if (/SSID[：:]/i.test(txt)) {
        let band = '';
        const chM = txt.match(/(?:信道|Channel)[：:]\s*([^\n]+?)(?=\s*(?:国家|Country|噪声|Noise|发射|Tx|SSID|模式|Mode|比特率|Bitrate|BSSID|$))/);
        if (chM) band = '信道 ' + chM[1].trim();
        for (const badge of box.querySelectorAll('.ifacebadge')) {
          const bt = badge.textContent || '';
          const sM = bt.match(/SSID[：:]\s*([^\n|]+?)(?=\s*(?:模式|Mode|BSSID|加密|Encryption|比特率|Bitrate|信道|Channel|$))/);
          const cM = bt.match(/(?:关联数|Clients|Stations)[：:]\s*(\d+)/i);
          if (sM && sM[1].trim()) {
            const count = cM ? parseInt(cM[1], 10) : 0;
            if (!assocTable || !wifiTotal) wifiTotal += count;
            wifis.push({ ssid: sM[1].trim(), band: band || 'Wi-Fi 6', count });
          }
        }
      }
    }
    if (!wifis.length) {
      for (const s of sections) {
        if (!/无线|wireless/i.test(sectionTitle(s))) continue;
        for (const row of s.querySelectorAll('.ifacebox, tr.tr, tr')) {
          const bt = row.textContent || '';
          const sM = bt.match(/SSID[：:]\s*([^\n|]+?)(?=\s*(?:模式|Mode|BSSID|加密|Encryption|比特率|Bitrate|信道|Channel|$))/);
          if (sM && sM[1].trim()) {
            const ssid = sM[1].trim();
            const chM = bt.match(/(?:信道|Channel)[：:]\s*([^\n|]+?)(?=\s*(?:国家|Country|噪声|Noise|发射|Tx|SSID|模式|Mode|比特率|Bitrate|BSSID|$))/);
            const band = chM ? ('信道 ' + chM[1].trim()) : 'Wi-Fi 6';
            if (!wifis.some(w => w.ssid === ssid && w.band === band)) {
              wifis.push({ ssid, band, count: null });
            }
          }
        }
      }
    }

    return {
      model, fw, uptime, load,
      memPct, memText, diskPct, diskText, conntrackText,
      wanIp: wanIp || '未获取公网 IP',
      wanProto: wanProto || 'WAN',
      wanDev: wanDev || 'wan',
      wanUp: wanUp || uptime,
      wanGw, ipv6Prefix,
      ports, wifis, wifiTotal, leaseCount
    };
  }

  function formatBytes(b) {
    if (!Number.isFinite(b) || b <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0, v = b;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + units[i];
  }

  const serviceMeta = {
    'admin/services/l3_tunnel': { name: 'L3 透明隧道', badge: '运行中', cls: 'is-ok', desc: 'WireGuard 透明隧道与设备三态分流' },
    'admin/services/openclash': { name: 'OpenClash', badge: '规则代理', cls: 'is-ok', desc: 'Clash / Mihomo 规则代理与节点管理' },
    'admin/services/oaf': { name: '应用管控 · OAF', badge: '设备管控', cls: 'is-warn', desc: '客厅电视与终端上网时段、应用过滤' },
    'admin/services/ssh_guard': { name: '受保护 SSH 目标', badge: '防直连', cls: '', desc: 'SSH 目标流量保护与直连拦截策略' },
    'admin/services/strict_follow': { name: '严格代理联动', badge: '联动中', cls: '', desc: '严格代理策略与终端状态联动' }
  };

  function detectInstalledServices() {
    const found = [];
    const navLinks = [...document.querySelectorAll('#mainmenu .ql-group[data-group="workspace"] a.ql-link')];
    for (const a of navLinks) {
      let href = a.getAttribute('href') || '';
      try { href = decodeURIComponent(href); } catch {}
      const label = a.textContent.trim();
      const matchedKey = Object.keys(serviceMeta).find(k => href.includes(k));
      if (matchedKey) {
        found.push([matchedKey, label || serviceMeta[matchedKey].name, serviceMeta[matchedKey]]);
      } else if (href && label) {
        const m = href.match(/(admin\/[^?&#]+)/);
        found.push([m ? m[1] : href, label, { badge: '已安装', cls: '', desc: '点击进入服务管理面板' }]);
      }
    }
    if (found.length) return found;
    return [
      ['admin/services/l3_tunnel', 'L3 透明隧道', serviceMeta['admin/services/l3_tunnel']],
      ['admin/services/openclash', 'OpenClash', serviceMeta['admin/services/openclash']],
      ['admin/services/oaf', '应用管控 · OAF', serviceMeta['admin/services/oaf']],
      ['admin/services/ssh_guard', '受保护 SSH 目标', serviceMeta['admin/services/ssh_guard']]
    ];
  }

  const catOf = (t) => {
    if (/系统|system|网络|network|升级|upgrade/i.test(t)) return 'sysnet';
    if (/内存|memory|存储|storage/i.test(t)) return 'res';
    return 'client';
  };
  const rankOf = (t) => {
    if (/^系统$|^system$/i.test(t)) return 1;
    if (/^网络$|^network$/i.test(t)) return 2;
    if (/^内存$|^memory$/i.test(t)) return 3;
    if (/^存储$|^storage$/i.test(t)) return 4;
    if (/dhcp|租约|lease/i.test(t)) return 5;
    if (/无线|wireless/i.test(t)) return 6;
    return 9;
  };
  const isDuplicateSection = (sec, title) => {
    if (/端口|port/i.test(title)) return true;
    if (/^无线$|^wireless$/i.test(title)) {
      const hasRadios = !!sec.querySelector('.ifacebox');
      const assoc = sec.querySelector('#wifi_assoclist_table');
      const hasClients = assoc && assoc.querySelectorAll('tr.tr:not(.table-titles):not(.placeholder), tbody tr:not(.placeholder)').length > 0;
      if (!hasRadios && !hasClients) return true;
    }
    return false;
  };

  const setText = (node, value) => {
    const str = value == null ? '' : String(value);
    if (node && node.textContent !== str) node.textContent = str;
  };

  let mountedState = null;

  function mount(view) {
    if (!view || view.querySelector(':scope > .ql-ov')) return;
    if (!view.querySelector('.cbi-section:not(.ov-keep)')) return;

    view.classList.add('ov-overview');
    const root = el('div', { class: 'ql-ov ov-keep' });

    // 1. Page Header (div — never <header> to avoid Argon cascade blue bar)
    const eyebrowModel = el('span', { text: 'GL-MT6000' });
    const eyebrowFw = el('span', { text: 'OpenWrt' });
    const eyebrowUp = el('span', { text: '已运行 --' });
    const head = el('div', { class: 'ql-ov-head' }, [
      el('div', {}, [
        el('div', { class: 'ql-ov-eyebrow' }, [
          eyebrowModel, el('span', { class: 'ql-ov-dot' }),
          eyebrowFw, el('span', { class: 'ql-ov-dot' }),
          eyebrowUp
        ]),
        el('h1', { text: '状态总览' })
      ]),
      el('div', { class: 'ql-ov-head-actions' }, [
        el('a', { class: 'ql-ov-btn', href: urlOf('admin/network/network'), text: '宽带拨号设置' }),
        el('a', { class: 'ql-ov-btn', href: urlOf('admin/services/l3_tunnel'), text: 'L3 设备分流' })
      ])
    ]);

    // 2. Top 4-Card Summary Grid
    const wanPillText = el('span', { text: '宽带检测中…' });
    const wanDevChip = el('span', { class: 'ql-ov-iface-chip', text: 'wan' });
    const wanIpEl = el('strong', { class: 'ql-ov-ip-value', text: '--' });
    const copyBtn = el('button', {
      type: 'button',
      class: 'ql-ov-copy-btn',
      text: '复制 IP',
      onclick: () => {
        const ip = wanIpEl.textContent.trim();
        if (!/^\d+\./.test(ip)) return;
        navigator.clipboard?.writeText(ip).catch(() => {});
        copyBtn.textContent = '已复制';
        setTimeout(() => { copyBtn.textContent = '复制 IP'; }, 1600);
      }
    });
    const wanUpTag = el('span', { class: 'ql-ov-tag', text: '在线 --' });
    const wanV6Tag = el('span', { class: 'ql-ov-tag', hidden: true });

    const heroCard = el('article', { class: 'ql-ov-hero' }, [
      el('div', { class: 'ql-ov-hero-top' }, [
        el('span', { class: 'ql-ov-state-pill' }, [el('span', { class: 'ql-ov-led' }), wanPillText]),
        wanDevChip
      ]),
      el('div', { class: 'ql-ov-ip-block' }, [
        el('small', { text: '当前国内公网 IPv4（宽带出口）' }),
        el('div', { class: 'ql-ov-ip-row' }, [wanIpEl, copyBtn])
      ]),
      el('div', { class: 'ql-ov-hero-tags' }, [
        wanUpTag,
        wanV6Tag,
        el('a', { class: 'ql-ov-tag', href: urlOf('admin/network/network'), text: '修改拨号 →' })
      ])
    ]);

    const l3L3Val = el('strong', { class: 'is-accent', text: '--' });
    const l3DirectVal = el('strong', { class: 'is-direct', text: '--' });
    const l3Foot = el('div', { class: 'ql-ov-stat-foot', text: '正在读取隧道状态…' });
    const l3Card = el('article', { class: 'ql-ov-stat' }, [
      el('div', { class: 'ql-ov-stat-head' }, [
        el('span', { class: 'ql-ov-stat-label', text: 'L3 透明隧道' }),
        el('a', { class: 'ql-ov-stat-link', href: urlOf('admin/services/l3_tunnel'), text: '分流管理 →' })
      ]),
      el('div', { class: 'ql-ov-kv-list' }, [
        el('div', { class: 'ql-ov-kv' }, [el('span', { text: 'L3 隧道设备' }), l3L3Val]),
        el('div', { class: 'ql-ov-kv' }, [el('span', { text: '纯直连设备' }), l3DirectVal])
      ]),
      l3Foot
    ]);

    const connVal = el('strong', { class: 'is-accent', text: '--' });
    const clientVal = el('strong', { text: '--' });
    const netFoot = el('div', { class: 'ql-ov-stat-foot', text: '实时连接与终端统计' });
    const trafficCard = el('article', { class: 'ql-ov-stat' }, [
      el('div', { class: 'ql-ov-stat-head' }, [
        el('span', { class: 'ql-ov-stat-label', text: '连接与终端' }),
        el('a', { class: 'ql-ov-stat-link', href: urlOf('admin/status/realtime/bandwidth'), text: '带宽曲线 →' })
      ]),
      el('div', { class: 'ql-ov-kv-list' }, [
        el('div', { class: 'ql-ov-kv' }, [el('span', { text: '活跃连接数' }), connVal]),
        el('div', { class: 'ql-ov-kv' }, [el('span', { text: 'DHCP 租约' }), clientVal])
      ]),
      netFoot
    ]);

    const memPctEl = el('strong', { text: '--' });
    const memBarFill = el('div', { class: 'ql-ov-fill', style: 'width:0%' });
    const diskPctEl = el('strong', { text: '--' });
    const diskBarFill = el('div', { class: 'ql-ov-fill', style: 'width:0%' });
    const loadFoot = el('div', { class: 'ql-ov-stat-foot', text: '负载 --' });
    const sysCard = el('article', { class: 'ql-ov-stat' }, [
      el('div', { class: 'ql-ov-stat-head' }, [
        el('span', { class: 'ql-ov-stat-label', text: '系统资源' }),
        el('a', { class: 'ql-ov-stat-link', href: urlOf('admin/status/processes'), text: '进程 →' })
      ]),
      el('div', { class: 'ql-ov-bars' }, [
        el('div', { class: 'ql-ov-bar-row' }, [
          el('div', { class: 'ql-ov-bar-meta' }, [el('span', { text: '内存占用' }), memPctEl]),
          el('div', { class: 'ql-ov-track' }, [memBarFill])
        ]),
        el('div', { class: 'ql-ov-bar-row' }, [
          el('div', { class: 'ql-ov-bar-meta' }, [el('span', { text: '闪存空间' }), diskPctEl]),
          el('div', { class: 'ql-ov-track' }, [diskBarFill])
        ])
      ]),
      loadFoot
    ]);

    const summaryGrid = el('section', { class: 'ql-ov-summary' }, [heroCard, l3Card, trafficCard, sysCard]);

    // 3. Installed Apps & Services (dynamically matches router's real installed services)
    const servicesGrid = el('div', { class: 'ql-ov-services-grid' });
    const renderServices = () => {
      const svcs = detectInstalledServices();
      servicesGrid.replaceChildren(...svcs.map(([path, name, meta]) =>
        el('a', { class: 'ql-ov-svc', href: urlOf(path), 'data-svc-path': path }, [
          el('div', { class: 'ql-ov-svc-top' }, [
            el('strong', { class: 'ql-ov-svc-name', text: name }),
            el('span', { class: 'ql-ov-svc-badge ' + (meta.cls || ''), text: meta.badge || '运行中' })
          ]),
          el('p', { class: 'ql-ov-svc-desc', text: meta.desc || '' }),
          el('span', { class: 'ql-ov-svc-go', text: '打开面板 →' })
        ])
      ));
    };
    renderServices();

    const servicesPanel = el('section', { class: 'ql-ov-section' }, [
      el('div', { class: 'ql-ov-section-head' }, [
        el('h2', { text: '常用应用与服务' }),
        el('span', { text: '保留原生名称 · 点击直达对应控制页' })
      ]),
      servicesGrid
    ]);

    // 4. Physical Ports & Wi-Fi Summary
    const portsCountEl = el('span', { class: 'ql-ov-panel-meta', text: '正在检测网口…' });
    const portsGrid = el('div', { class: 'ql-ov-ports' });
    const wifiList = el('div', { class: 'ql-ov-wifi-list' });

    const hwGrid = el('section', { class: 'ql-ov-hw-grid' }, [
      el('div', { class: 'ql-ov-panel' }, [
        el('div', { class: 'ql-ov-panel-head' }, [el('h2', { text: '物理网口状态' }), portsCountEl]),
        portsGrid
      ]),
      el('div', { class: 'ql-ov-panel' }, [
        el('div', { class: 'ql-ov-panel-head' }, [
          el('h2', { text: '无线网络 (Wi-Fi)' }),
          el('a', { class: 'ql-ov-stat-link', href: urlOf('admin/network/wireless'), text: '无线设置 →' })
        ]),
        wifiList
      ])
    ]);

    // 5. Architectural Native Details Drawer
    const nativeGrid = el('div', { class: 'ql-ov-native-grid' });
    let activeCat = 'all';
    const filterBtns = [];
    const allCountBtn = el('button', { type: 'button', text: '全部明细', 'aria-pressed': 'true' });

    const applyFilter = () => {
      const visibleSecs = [...nativeGrid.querySelectorAll(':scope > .cbi-section:not([data-ov-hidden-dup="true"]):not([data-ov-empty="true"])')];
      setText(allCountBtn, `全部明细 (${visibleSecs.length})`);
      for (const s of visibleSecs) {
        const hide = activeCat !== 'all' && s.dataset.ovCat !== activeCat;
        if (hide) {
          if (s.dataset.ovCatHidden !== 'true') s.dataset.ovCatHidden = 'true';
        } else if ('ovCatHidden' in s.dataset) {
          delete s.dataset.ovCatHidden;
        }
      }
    };

    const filterSpecs = [
      ['all', allCountBtn],
      ['sysnet', el('button', { type: 'button', text: '系统与网络', 'aria-pressed': 'false' })],
      ['res', el('button', { type: 'button', text: '内存与存储', 'aria-pressed': 'false' })],
      ['client', el('button', { type: 'button', text: 'DHCP 与终端', 'aria-pressed': 'false' })]
    ];
    for (const [id, b] of filterSpecs) {
      b.dataset.cat = id;
      b.addEventListener('click', () => {
        activeCat = id;
        filterBtns.forEach(x => x.setAttribute('aria-pressed', String(x.dataset.cat === activeCat)));
        applyFilter();
      });
      filterBtns.push(b);
    }
    const filterBar = el('div', { class: 'ql-ov-native-tabs' }, filterBtns);

    const nativeDrawer = el('section', { class: 'ql-ov-native-drawer', hidden: true }, [
      el('div', { class: 'ql-ov-native-head' }, [
        el('div', { class: 'ql-ov-native-title' }, [
          el('strong', { text: '原生系统明细' }),
          el('span', { text: '实时保留全部 LuCI 原生内核状态块' })
        ]),
        filterBar
      ]),
      nativeGrid
    ]);

    const setExpanded = (open) => {
      if (open && typeof polishNativeBoxes === 'function') polishNativeBoxes();
      view.classList.toggle('ov-show-native', open);
      nativeDrawer.hidden = !open;
      nativeBtn.textContent = open ? '收起原生详情 ▴' : '展开原生详情 ▾';
      nativeBtn.setAttribute('aria-expanded', String(open));
    };

    const nativeBtn = el('button', {
      type: 'button',
      class: 'ql-ov-btn',
      text: '展开原生详情 ▾',
      'aria-expanded': 'false',
      onclick: () => setExpanded(nativeDrawer.hidden)
    });
    const nativeBar = el('div', { class: 'ql-ov-native-bar' }, [
      el('span', { text: '如需查看完整的系统内核、内存明细、上下游接口及原始 DHCP 租约表，可随时展开原生 LuCI 区块。' }),
      nativeBtn
    ]);

    root.append(head, summaryGrid, servicesPanel, hwGrid, nativeBar, nativeDrawer);
    view.prepend(root);

    const extractPairs = (rootEl) => {
      const pairs = [];
      if (!rootEl) return pairs;
      for (const st of rootEl.querySelectorAll('strong')) {
        if (st.closest('.cbi-tooltip, .ql-ov-net-kv, .ql-ov-radio-grid')) continue;
        const k = st.textContent.replace(/[:：]\s*$/, '').trim();
        if (!k || /统计信息|statistics/i.test(k)) continue;
        let v = '';
        let n = st.nextSibling;
        while (n && !(n.nodeType === 1 && (n.tagName === 'BR' || n.tagName === 'STRONG' || n.classList?.contains('ifacebadge')))) {
          if (n.nodeType === 3) v += n.nodeValue;
          else if (n.nodeType === 1 && !n.classList?.contains('cbi-tooltip')) v += n.textContent;
          n = n.nextSibling;
        }
        v = v.replace(/\s*\|\s*$/, '').trim();
        if (v) pairs.push([k, v]);
      }
      return pairs;
    };

    const polishNativeBoxes = () => {
      const names = window.QinglanWirelessNames;
      for (const box of nativeGrid.querySelectorAll('.ifacebox')) {
        const head = box.querySelector(':scope > .ifacebox-head');
        const body = box.querySelector(':scope > .ifacebox-body');
        if (!head || !body) continue;
        const headTxt = (head.querySelector('strong')?.textContent || head.textContent).trim();
        const nativeKids = [...body.children].filter(c => !c.classList.contains('ql-ov-net-kv') && !c.classList.contains('ql-ov-radio-grid'));
        const nativeTxt = nativeKids.map(c => c.textContent).join(' ').replace(/\s+/g, ' ').trim();
        const isNet = /IPv4|IPv6|Upstream|上游/i.test(headTxt);
        const isRadio = /^radio\d+$/i.test(headTxt) || /SSID[：:]/i.test(nativeTxt);
        if (!isNet && !isRadio) continue;

        if (box.dataset.ovPolishedSig === nativeTxt && box.querySelector('.ql-ov-net-kv, .ql-ov-radio-grid')) continue;
        box.dataset.ovPolishedSig = nativeTxt;
        box.querySelectorAll(':scope > .ifacebox-head > .ql-ov-head-chip').forEach(c => c.remove());
        body.querySelectorAll(':scope > .ql-ov-net-kv, :scope > .ql-ov-radio-grid').forEach(c => c.remove());

        if (isNet) {
          const allPairs = extractPairs(body);
          const merged = [];
          let devName = '';
          for (const [k, v] of allPairs) {
            if (/^设备$|^Device$/i.test(k)) {
              const m = v.match(/"([^"]+)"/);
              devName = m ? m[1] : v;
              continue;
            }
            const existing = merged.find(x => x[0] === k);
            if (existing) existing[1] += ', ' + v;
            else merged.push([k, v]);
          }
          if (devName) head.append(el('span', { class: 'ql-ov-head-chip', text: devName }));
          const list = el('div', { class: 'ql-ov-net-kv' }, merged.map(([k, v]) =>
            el('div', { class: 'ql-ov-net-row' }, [
              el('span', { class: 'ql-ov-net-k', text: k }),
              el('span', { class: 'ql-ov-net-v', text: v })
            ])
          ));
          body.append(list);
          box.classList.add('is-polished');
        } else if (isRadio) {
          const pairs = extractPairs(body);
          const map = new Map();
          for (const [k, v] of pairs) {
            if (!map.has(k)) map.set(k, v);
          }
          const ch = map.get('信道') || map.get('Channel') || '';
          const bandLabel = /5\.\d+\s*GHz/i.test(ch) ? '5 GHz' : /2\.4\d*\s*GHz/i.test(ch) ? '2.4 GHz' : '';
          const ssid = map.get('SSID') || map.get('网络名称 (SSID)') || '';
          const assoc = map.get('关联数') || map.get('Associations') || '';
          const rawMode = map.get('模式') || map.get('Mode') || '';
          const mode = names ? names.role(rawMode) : (rawMode === 'Master' ? '接入点 (AP)' : rawMode);
          const rawCountry = map.get('国家代码') || map.get('Country Code') || '';
          const country = names ? names.country(rawCountry) : (rawCountry === 'CN' ? '中国 (CN)' : rawCountry);
          const chip = (map.get('类型') || map.get('Type') || '').replace(/^MediaTek\s+/i, 'MTK ');
          const rate = map.get('速率') || map.get('Bitrate') || '';
          const enc = map.get('加密') || map.get('Encryption') || '';
          const bssid = map.get('BSSID') || '';
          const tx = map.get('发射功率') || map.get('TX Power') || '';
          const noise = map.get('噪声') || map.get('Noise') || '';

          const chipText = [bandLabel, ssid ? `SSID: ${ssid}` : '', assoc ? `${assoc} 台在线` : ''].filter(Boolean).join(' · ');
          if (chipText) head.append(el('span', { class: 'ql-ov-head-chip', text: chipText }));

          const cells = [
            ['工作模式', mode],
            ['当前信道', ch],
            ['安全加密', enc],
            ['BSSID', bssid],
            ['协商速率', rate],
            ['功率 / 噪声', tx && noise ? `${tx.replace('.00', '')} / ${noise.replace('.00', '')}` : (tx || noise)],
            ['射频芯片', chip],
            ['国家代码', country]
          ].filter(([, v]) => v);

          const grid = el('div', { class: 'ql-ov-radio-grid' }, cells.map(([k, v]) =>
            el('div', { class: 'ql-ov-radio-cell' }, [
              el('small', { text: k }),
              el('strong', { text: v })
            ])
          ));
          body.append(grid);
          box.classList.add('is-polished');
        }
      }
    };

    let lastPortsSig = '';
    let lastWifiSig = '';

    const syncNativeSections = () => {
      const directSecs = [...view.querySelectorAll(':scope > .cbi-section:not(.ov-keep)')];
      if (directSecs.length) {
        for (const sec of directSecs) {
          const title = sectionTitle(sec);
          sec.dataset.ovCat = catOf(title);
          if (/dhcp|租约|lease|活动连接|conntrack|无线|wireless/i.test(title)) sec.classList.add('is-wide');
          nativeGrid.append(sec);
        }
        const all = [...nativeGrid.querySelectorAll(':scope > .cbi-section')];
        all.sort((a, b) => rankOf(sectionTitle(a)) - rankOf(sectionTitle(b)));
        for (const sec of all) nativeGrid.append(sec);
      }

      for (const sec of nativeGrid.querySelectorAll(':scope > .cbi-section')) {
        const title = sectionTitle(sec);
        const body = sec.querySelector(':scope > div:not(.cbi-title)');
        const isEmpty = sec.style.display === 'none' || !title || !body || (!body.children.length && !body.textContent.trim());
        if (isEmpty) {
          if (sec.dataset.ovEmpty !== 'true') sec.dataset.ovEmpty = 'true';
        } else if ('ovEmpty' in sec.dataset) {
          delete sec.dataset.ovEmpty;
        }
        if (isDuplicateSection(sec, title)) {
          if (sec.dataset.ovHiddenDup !== 'true') sec.dataset.ovHiddenDup = 'true';
        } else if ('ovHiddenDup' in sec.dataset) {
          delete sec.dataset.ovHiddenDup;
        }
      }
      applyFilter();
      polishNativeBoxes();
    };

    const syncLive = () => {
      syncNativeSections();

      const d = parseNative(view);
      setText(eyebrowModel, d.model);
      setText(eyebrowFw, d.fw);
      setText(eyebrowUp, `已运行 ${d.uptime}`);

      const isOnline = /^\d+\./.test(d.wanIp);
      setText(wanPillText, isOnline ? `宽带已连通 · ${d.wanProto}` : '等待获取外网地址');
      setText(wanDevChip, d.wanDev);
      setText(wanIpEl, d.wanIp);
      setText(wanUpTag, `在线 ${d.wanUp}`);
      if (d.ipv6Prefix) {
        if (wanV6Tag.hidden) wanV6Tag.hidden = false;
        setText(wanV6Tag, `IPv6 ${d.ipv6Prefix}`);
      } else if (!wanV6Tag.hidden && !wanV6Tag.textContent) {
        wanV6Tag.hidden = true;
      }

      setText(connVal, d.conntrackText !== '--' ? d.conntrackText : (d.wifiTotal ? `${d.wifiTotal} 台无线` : '运行中'));
      setText(clientVal, `${d.leaseCount} 条`);
      setText(netFoot, d.wifiTotal ? `无线在线 ${d.wifiTotal} 台 · 网关 ${d.wanGw || '--'}` : `网关 ${d.wanGw || '--'} · 实时轮询中`);

      setText(memPctEl, `${d.memPct}%`);
      const memW = `${d.memPct}%`;
      if (memBarFill.style.width !== memW) memBarFill.style.width = memW;
      setText(diskPctEl, `${d.diskPct}%`);
      const diskW = `${d.diskPct}%`;
      if (diskBarFill.style.width !== diskW) diskBarFill.style.width = diskW;
      setText(loadFoot, `负载 ${d.load}`);

      const ports = d.ports.length ? d.ports : [
        { name: 'wan', up: false, speed: '检测中' },
        { name: 'lan1', up: false, speed: '检测中' },
        { name: 'lan2', up: false, speed: '检测中' },
        { name: 'lan3', up: false, speed: '检测中' },
        { name: 'lan4', up: false, speed: '检测中' },
        { name: 'lan5', up: false, speed: '检测中' }
      ];
      const upCount = d.ports.filter(p => p.up).length;
      setText(portsCountEl, d.ports.length ? `已连接 ${upCount} / ${d.ports.length} 口` : '正在读取网口…');
      const portsSig = ports.map(p => `${p.name}:${p.up ? 1 : 0}:${p.speed}`).join('|');
      if (portsSig !== lastPortsSig) {
        lastPortsSig = portsSig;
        portsGrid.replaceChildren(...ports.map(p =>
          el('div', { class: 'ql-ov-port ' + (p.up ? 'is-up' : 'is-down') }, [
            el('div', { class: 'ql-ov-port-frame', 'aria-hidden': 'true' }, [el('span', { class: 'ql-ov-port-pins' })]),
            el('div', { class: 'ql-ov-port-name', text: p.name.toUpperCase() }),
            el('div', { class: 'ql-ov-port-speed', text: p.speed })
          ])
        ));
      }

      const wifiSig = d.wifis.length
        ? d.wifis.map(w => `${w.ssid}:${w.band}:${w.count ?? ''}`).join('|')
        : `fallback:${d.wifiTotal}`;
      if (wifiSig !== lastWifiSig) {
        lastWifiSig = wifiSig;
        if (d.wifis.length) {
          wifiList.replaceChildren(...d.wifis.map(w =>
            el('div', { class: 'ql-ov-wifi-row' }, [
              el('div', {}, [
                el('div', { class: 'ql-ov-wifi-ssid', text: w.ssid }),
                el('div', { class: 'ql-ov-wifi-band', text: w.band })
              ]),
              el('span', { class: 'ql-ov-wifi-count', text: w.count != null ? `${w.count} 台在线` : '运行中' })
            ])
          ));
        } else {
          wifiList.replaceChildren(el('div', { class: 'ql-ov-wifi-row' }, [
            el('div', {}, [
              el('div', { class: 'ql-ov-wifi-ssid', text: '无线射频状态' }),
              el('div', { class: 'ql-ov-wifi-band', text: d.wifiTotal ? `当前 ${d.wifiTotal} 台无线终端在线` : '正在读取无线接入点信息…' })
            ]),
            el('span', { class: 'ql-ov-wifi-count', text: `${d.wifiTotal} 台` })
          ]));
        }
      }
    };

    syncLive();
    if (new URLSearchParams(location.search).get('expand') === '1') setExpanded(true);

    const menuHost = document.getElementById('mainmenu');
    if (menuHost) {
      const navObs = new MutationObserver(() => {
        if (menuHost.querySelector('.ql-group[data-group="workspace"] a.ql-link')) {
          renderServices();
          navObs.disconnect();
        }
      });
      navObs.observe(menuHost, { childList: true, subtree: true });
    }

    const pollL3 = () => {
      if (typeof window.L?.require !== 'function') return;
      L.require('rpc').then(rpc => {
        if (!rpc?.declare) return;
        const statusCall = rpc.declare({ object: 'qinglan_l3', method: 'status', expect: {} });
        return statusCall().then(res => {
          const t = res?.tunnel;
          if (!t) return;
          l3L3Val.textContent = (t.enabled_count ?? 0) + ' 台';
          l3DirectVal.textContent = (t.direct_count ?? 0) + ' 台';
          const age = Number.isFinite(t.handshake_age) ? `握手 ${t.handshake_age} 秒前` : '隧道就绪';
          const rx = formatBytes(t.rx_bytes || 0);
          l3Foot.textContent = (t.service_running ? '运行中 · ' : '未运行 · ') + age + ' · ↓ ' + rx;
          const l3Desc = servicesGrid.querySelector('[data-svc-path="admin/services/l3_tunnel"] .ql-ov-svc-desc');
          if (l3Desc) l3Desc.textContent = `L3 ${t.enabled_count ?? 0} 台 · 纯直连 ${t.direct_count ?? 0} 台 · ↓ ${rx}`;
        });
      }).catch(() => {
        l3L3Val.textContent = '0 台';
        l3DirectVal.textContent = '0 台';
        l3Foot.textContent = '点击进入 L3 隧道控制页';
      });
    };
    pollL3();

    mountedState = { root, syncLive, syncNativeSections, pollL3 };
  }

  function start() {
    const view = document.getElementById('view');
    if (!view) return;

    let internalMutating = false;
    let obs = null;

    const runSync = () => {
      if (internalMutating) return;
      internalMutating = true;
      try {
        if (!view.querySelector(':scope > .ql-ov')) {
          mountedState = null;
          mount(view);
        } else {
          mountedState?.syncLive();
        }
      } finally {
        obs?.takeRecords();
        internalMutating = false;
      }
    };

    obs = new MutationObserver((mutations) => {
      if (internalMutating) return;
      if (!view.querySelector(':scope > .ql-ov')) {
        runSync();
        return;
      }
      for (const m of mutations) {
        const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (!t) continue;
        if (!t.closest('.ql-ov') || t.closest('.ql-ov-native-grid')) {
          // Run synchronously inside the MutationObserver microtask (BEFORE browser paint!)
          // so LuCI's 5s dom.content() poll NEVER paints an unpolished .ifacebox frame.
          runSync();
          return;
        }
      }
    });
    obs.observe(view, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'title'] });

    runSync();
    setTimeout(runSync, 250);
    setTimeout(runSync, 900);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
