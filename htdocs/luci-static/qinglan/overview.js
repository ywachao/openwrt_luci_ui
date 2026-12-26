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

    const model = kv['型号'] || kv['Model'] || 'OpenWrt';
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
        ports.push({ name: head, up, speed: up ? (speed || t('已连接', 'Connected')) : t('空闲', 'Idle') });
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
      wanIp: wanIp || t('未获取公网 IP', 'No WAN IP'),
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
    'admin/services/l3_tunnel': { name: t('L3 透明隧道', 'L3 Tunnel'), badge: t('运行中', 'Active'), cls: 'is-ok', desc: t('WireGuard 透明隧道与设备三态分流', 'WireGuard L3 tunnel & per-device routing') },
    'admin/services/openclash': { name: 'OpenClash', badge: t('规则代理', 'Proxy'), cls: 'is-ok', desc: t('Clash / Mihomo 规则代理与节点管理', 'Clash / Mihomo rule-based proxy & nodes') },
    'admin/services/oaf': { name: t('应用管控 · OAF', 'App Control · OAF'), badge: t('设备管控', 'Filter'), cls: 'is-warn', desc: t('终端上网时段与应用流量过滤管理', 'Per-device app filter & schedule control') },
    'admin/services/ssh_guard': { name: t('受保护 SSH 目标', 'Protected SSH'), badge: t('防直连', 'Guard'), cls: '', desc: t('SSH 目标流量保护与直连拦截策略', 'Fail-closed SSH target direct-bypass guard') },
    'admin/services/strict_follow': { name: t('严格代理联动', 'Strict Follow'), badge: t('联动中', 'Sync'), cls: '', desc: t('严格代理策略与终端状态联动', 'Strict proxy subscription follow & health sync') },
    'admin/services/passwall': { name: 'PassWall', badge: t('代理服务', 'Proxy'), cls: 'is-ok', desc: t('多协议规则分流与节点测速管理', 'Multi-protocol proxy routing & node manager') },
    'admin/services/passwall2': { name: 'PassWall 2', badge: t('代理服务', 'Proxy'), cls: 'is-ok', desc: t('基于 Xray / Sing-box 的分流代理管理', 'Xray / Sing-box rule-based proxy manager') },
    'admin/services/homeproxy': { name: 'HomeProxy', badge: t('代理服务', 'Proxy'), cls: 'is-ok', desc: t('原生 sing-box 透明代理与分流控制', 'Native sing-box transparent proxy manager') },
    'admin/services/nikki': { name: 'Nikki', badge: t('代理服务', 'Proxy'), cls: 'is-ok', desc: t('Mihomo 透明代理与 TProxy/Tun 管理', 'Mihomo transparent proxy & TProxy/Tun control') },
    'admin/services/mihomo': { name: 'Mihomo', badge: t('代理服务', 'Proxy'), cls: 'is-ok', desc: t('Mihomo 核心代理与规则分流管理', 'Mihomo core proxy & rule routing') },
    'admin/services/adguardhome': { name: 'AdGuard Home', badge: t('DNS 过滤', 'DNS'), cls: 'is-ok', desc: t('局域网广告拦截与加密 DNS 解析', 'Network-wide ad blocking & encrypted DNS') },
    'admin/services/smartdns': { name: 'SmartDNS', badge: t('DNS 加速', 'DNS'), cls: 'is-ok', desc: t('本地高速 DNS 并发查询与测速优选', 'Local multi-upstream DNS resolver & optimizer') },
    'admin/services/tailscale': { name: 'Tailscale', badge: t('组网 VPN', 'VPN'), cls: 'is-ok', desc: t('零配置 WireGuard 异地内网互联', 'Zero-config WireGuard mesh VPN') },
    'admin/vpn/tailscale': { name: 'Tailscale', badge: t('组网 VPN', 'VPN'), cls: 'is-ok', desc: t('零配置 WireGuard 异地内网互联', 'Zero-config WireGuard mesh VPN') },
    'admin/services/zerotier': { name: 'ZeroTier', badge: t('组网 VPN', 'VPN'), cls: 'is-ok', desc: t('虚拟局域网组网与异地设备访问', 'Virtual LAN mesh networking') },
    'admin/vpn/zerotier': { name: 'ZeroTier', badge: t('组网 VPN', 'VPN'), cls: 'is-ok', desc: t('虚拟局域网组网与异地设备访问', 'Virtual LAN mesh networking') },
    'admin/services/lucky': { name: 'Lucky', badge: t('内网工具', 'Tools'), cls: '', desc: t('端口转发、DDNS、STUN 穿透与反代', 'Port forwarding, DDNS, STUN & reverse proxy') },
    'admin/services/ddns': { name: t('动态 DNS', 'DDNS'), badge: t('域名解析', 'DDNS'), cls: '', desc: t('公网 IP 变动自动更新域名记录', 'Automatic dynamic DNS record updater') },
    'admin/services/ddns-go': { name: 'DDNS-Go', badge: t('域名解析', 'DDNS'), cls: '', desc: t('支持多服务商的 IPv4/IPv6 动态域名解析', 'Multi-provider IPv4/IPv6 dynamic DNS') },
    'admin/docker/overview': { name: 'Docker', badge: t('容器服务', 'Docker'), cls: '', desc: t('容器、镜像、网络与存储卷管理', 'Containers, images, networks & volumes') },
    'admin/services/dockerman': { name: 'DockerMan', badge: t('容器服务', 'Docker'), cls: '', desc: t('容器、镜像、网络与存储卷管理', 'Containers, images, networks & volumes') },
    'admin/services/ttyd': { name: t('Web 终端', 'Terminal'), badge: t('命令行', 'Shell'), cls: '', desc: t('浏览器直连路由器终端控制台', 'Browser-based router terminal access') },
    'admin/services/samba4': { name: 'Samba', badge: t('文件共享', 'NAS'), cls: '', desc: t('局域网 SMB 共享目录与权限管理', 'Local network SMB file sharing') },
    'admin/nas/samba4': { name: 'Samba', badge: t('文件共享', 'NAS'), cls: '', desc: t('局域网 SMB 共享目录与权限管理', 'Local network SMB file sharing') },
    'admin/services/istore': { name: 'iStore', badge: t('应用商店', 'Store'), cls: '', desc: t('可视化插件应用商店与一键安装', 'Visual package store & one-click install') },
    'admin/network/sqm': { name: t('智能队列 (SQM)', 'SQM QoS'), badge: t('流控整形', 'QoS'), cls: '', desc: t('CAKE / fq_codel 降低满载延迟抖动', 'CAKE / fq_codel bufferbloat mitigation') }
  };

  const quickShortcuts = [
    ['admin/network/network', t('宽带与接口', 'WAN & Interfaces'), { badge: t('网络', 'Network'), cls: 'is-ok', desc: t('快捷配置 PPPoE / DHCP / 静态 IP 与接口管理', 'Configure PPPoE, DHCP, static IP & interfaces') }],
    ['admin/network/wireless', t('无线 Wi-Fi', 'Wireless'), { badge: t('无线', 'Wi-Fi'), cls: '', desc: t('管理 2.4G / 5G 无线开关、名称密码与信道', 'Manage Wi-Fi radios, SSIDs, passwords & channels') }],
    ['admin/network/firewall', t('防火墙', 'Firewall'), { badge: t('安全', 'Security'), cls: '', desc: t('端口转发、通信规则与区域流向策略', 'Port forwards, traffic rules & zone policies') }],
    ['admin/system/package-manager', t('软件包管理', 'Software'), { badge: t('扩展', 'Packages'), cls: '', desc: t('更新软件源、检索安装插件或上传本地安装包', 'Update feeds, install packages & upload archives') }],
    ['admin/system/opkg', t('软件包管理', 'Software'), { badge: t('扩展', 'Packages'), cls: '', desc: t('更新软件源、检索安装插件或上传本地安装包', 'Update feeds, install packages & upload archives') }]
  ];

  function hasL3Menu() {
    if (window.QinglanNav?.pages?.some(p => p.path === 'admin/services/l3_tunnel')) return true;
    return !!document.querySelector('#mainmenu a[data-ql-path="admin/services/l3_tunnel"]');
  }

  function detectInstalledServices() {
    const found = [];
    const seen = new Set();
    const pushLink = (path, label) => {
      if (!path || seen.has(path)) return;
      seen.add(path);
      const matchedKey = Object.keys(serviceMeta).find(k => path === k || path.startsWith(k + '/'));
      if (matchedKey) {
        found.push([path, label || serviceMeta[matchedKey].name, serviceMeta[matchedKey]]);
      } else if (label) {
        found.push([path, label, { badge: t('已安装', 'Installed'), cls: '', desc: t('点击进入服务管理面板', 'Open service control panel') }]);
      }
    };

    const navLinks = [...document.querySelectorAll('#mainmenu .ql-group[data-group="workspace"] a.ql-link')];
    for (const a of navLinks) {
      let path = a.dataset.qlPath || '';
      if (!path) {
        let href = a.getAttribute('href') || '';
        try { href = decodeURIComponent(href); } catch {}
        const m = href.match(/(admin\/[^?&#]+)/);
        path = m ? m[1] : '';
      }
      pushLink(path, a.textContent.trim());
    }
    if (!found.length && Array.isArray(window.QinglanNav?.services)) {
      for (const s of window.QinglanNav.services) pushLink(s.path, s.title);
    }
    if (found.length) return { mode: 'services', items: found };

    // Clean routers without third-party services: show real built-in shortcuts that exist in menu
    const availablePaths = new Set(
      (window.QinglanNav?.pages || []).map(p => p.path).concat(
        [...document.querySelectorAll('#mainmenu a[data-ql-path]')].map(a => a.dataset.qlPath)
      )
    );
    const shortcuts = [];
    let addedPkg = false;
    for (const entry of quickShortcuts) {
      const [p] = entry;
      if (p === 'admin/system/opkg' && addedPkg) continue;
      if (!availablePaths.size || availablePaths.has(p)) {
        if (p === 'admin/system/package-manager' || p === 'admin/system/opkg') addedPkg = true;
        shortcuts.push(entry);
      }
      if (shortcuts.length >= 4) break;
    }
    return { mode: 'shortcuts', items: shortcuts };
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
    const eyebrowModel = el('span', { text: 'OpenWrt' });
    const eyebrowFw = el('span', { text: 'OpenWrt' });
    const eyebrowUp = el('span', { text: t('已运行 --', 'Uptime --') });
    const l3HeadBtn = el('a', {
      class: 'ql-ov-btn',
      href: urlOf('admin/services/l3_tunnel'),
      text: t('L3 设备分流', 'L3 Routing'),
      hidden: !hasL3Menu()
    });
    const bwHeadBtn = el('a', {
      class: 'ql-ov-btn',
      href: urlOf('admin/status/realtime/bandwidth'),
      text: t('实时带宽', 'Bandwidth'),
      hidden: hasL3Menu()
    });
    const head = el('div', { class: 'ql-ov-head' }, [
      el('div', {}, [
        el('div', { class: 'ql-ov-eyebrow' }, [
          eyebrowModel, el('span', { class: 'ql-ov-dot' }),
          eyebrowFw, el('span', { class: 'ql-ov-dot' }),
          eyebrowUp
        ]),
        el('h1', { text: t('状态总览', 'Overview') })
      ]),
      el('div', { class: 'ql-ov-head-actions' }, [
        el('a', { class: 'ql-ov-btn', href: urlOf('admin/network/network'), text: t('宽带拨号设置', 'WAN Setup') }),
        l3HeadBtn,
        bwHeadBtn
      ])
    ]);

    // 2. Top 4-Card Summary Grid
    const wanPillText = el('span', { text: t('宽带检测中…', 'Checking WAN…') });
    const wanDevChip = el('span', { class: 'ql-ov-iface-chip', text: 'wan' });
    const wanIpEl = el('strong', { class: 'ql-ov-ip-value', text: '--' });
    const copyBtn = el('button', {
      type: 'button',
      class: 'ql-ov-copy-btn',
      text: t('复制 IP', 'Copy IP'),
      onclick: () => {
        const ip = wanIpEl.textContent.trim();
        if (!/^\d+\./.test(ip)) return;
        navigator.clipboard?.writeText(ip).catch(() => {});
        copyBtn.textContent = t('已复制', 'Copied');
        setTimeout(() => { copyBtn.textContent = t('复制 IP', 'Copy IP'); }, 1600);
      }
    });
    const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
    let redialBusy = false;
    let detectedWanName = 'wan';
    let detectedWanProto = '';
    const redialLabelFor = (proto) => /pppoe/i.test(proto)
      ? t('重拨换 IP', 'Redial WAN')
      : t('重新获取 IP', 'Renew IP');
    const redialBtn = el('button', {
      type: 'button',
      class: 'ql-ov-copy-btn ql-ov-redial-btn',
      text: t('重拨换 IP', 'Redial WAN'),
      title: t('断开并重新连接宽带（WAN），尝试获取新的公网 IP', 'Reconnect WAN interface to refresh public IP'),
      onclick: async () => {
        if (redialBusy) return;
        const isPpp = /pppoe/i.test(detectedWanProto);
        const promptMsg = isPpp
          ? t('确定立即重拨宽带（WAN）以更换公网 IP 吗？\n重拨期间外网将短暂中断约 5–15 秒。', 'Redial WAN (PPPoE) now to obtain a new IP?\nInternet access will briefly pause for 5–15 seconds.')
          : t('确定重新连接 WAN 接口以刷新 IP 吗？\n期间外网将短暂中断数秒。', 'Reconnect WAN interface to renew IP?\nInternet access will briefly pause for a few seconds.');
        if (!window.confirm(promptMsg)) return;
        redialBusy = true;
        redialBtn.disabled = true;
        const oldIp = wanIpEl.textContent.trim();
        try {
          const [fs, network] = await Promise.all([
            L.require('fs'),
            L.require('network').catch(() => null)
          ]);
          let targetIface = detectedWanName || 'wan';
          try {
            const wans = await network?.getWANNetworks?.();
            if (Array.isArray(wans) && wans[0]?.getName?.()) {
              targetIface = wans[0].getName();
              detectedWanName = targetIface;
            }
          } catch {}
          redialBtn.textContent = t('正在断开…', 'Disconnecting…');
          await fs.exec('/sbin/ifdown', [targetIface]);
          await sleepMs(2200);
          redialBtn.textContent = isPpp ? t('正在重拨…', 'Redialing…') : t('正在重连…', 'Reconnecting…');
          await fs.exec('/sbin/ifup', [targetIface]);
          let newIp = '';
          for (let i = 0; i < 16; i++) {
            await sleepMs(1500);
            try {
              network?.flushCache?.();
              const wanNet = await network?.getNetwork?.(targetIface);
              const ip = wanNet?.getIPAddr?.() || '';
              if (ip && /^\d+\./.test(ip)) {
                newIp = ip;
                break;
              }
            } catch {}
          }
          if (newIp) {
            wanIpEl.textContent = newIp;
            redialBtn.textContent = (oldIp && newIp !== oldIp) ? t('已换新 IP', 'IP Updated') : t('重连完成', 'Done');
          } else {
            redialBtn.textContent = t('已触发重连', 'Triggered');
          }
          setTimeout(() => { mountedState?.pollL3?.(); }, 3500);
          setTimeout(() => {
            redialBtn.textContent = redialLabelFor(detectedWanProto);
            redialBtn.disabled = false;
            redialBusy = false;
          }, 4000);
        } catch (err) {
          console.error('[qinglan] WAN reconnect failed:', err);
          redialBtn.textContent = t('操作失败', 'Failed');
          setTimeout(() => {
            redialBtn.textContent = redialLabelFor(detectedWanProto);
            redialBtn.disabled = false;
            redialBusy = false;
          }, 3500);
        }
      }
    });
    const wanUpTag = el('span', { class: 'ql-ov-tag', text: t('在线 --', 'Up --') });
    const wanV6Tag = el('span', { class: 'ql-ov-tag', hidden: true });

    const heroCard = el('article', { class: 'ql-ov-hero' }, [
      el('div', { class: 'ql-ov-hero-top' }, [
        el('span', { class: 'ql-ov-state-pill' }, [el('span', { class: 'ql-ov-led' }), wanPillText]),
        wanDevChip
      ]),
      el('div', { class: 'ql-ov-ip-block' }, [
        el('small', { text: t('当前公网 IPv4（宽带出口）', 'Public IPv4 (WAN Uplink)') }),
        el('div', { class: 'ql-ov-ip-row' }, [
          wanIpEl,
          el('div', { class: 'ql-ov-ip-actions' }, [copyBtn, redialBtn])
        ])
      ]),
      el('div', { class: 'ql-ov-hero-tags' }, [
        wanUpTag,
        wanV6Tag,
        el('a', { class: 'ql-ov-tag', href: urlOf('admin/network/network'), text: t('修改拨号 →', 'WAN Setup →') })
      ])
    ]);

    // Card 2: Adaptive — shows L3 Tunnel when installed, otherwise shows Wireless & Gateway
    let l3Active = hasL3Menu();
    const card2Title = el('span', { class: 'ql-ov-stat-label', text: l3Active ? t('L3 透明隧道', 'L3 Tunnel') : t('无线与网关', 'Wireless & Gateway') });
    const card2Link = el('a', {
      class: 'ql-ov-stat-link',
      href: urlOf(l3Active ? 'admin/services/l3_tunnel' : 'admin/network/wireless'),
      text: l3Active ? t('分流管理 →', 'Manage →') : t('无线设置 →', 'Wi-Fi →')
    });
    const card2K1 = el('span', { text: l3Active ? t('L3 隧道设备', 'L3 Devices') : t('无线在线终端', 'Wi-Fi Clients') });
    const card2K2 = el('span', { text: l3Active ? t('纯直连设备', 'Direct Devices') : t('广播网络 (SSID)', 'Active SSIDs') });
    const l3L3Val = el('strong', { class: 'is-accent', text: '--' });
    const l3DirectVal = el('strong', { class: l3Active ? 'is-direct' : '', text: '--' });
    const l3Foot = el('div', { class: 'ql-ov-stat-foot', text: l3Active ? t('正在读取隧道状态…', 'Loading tunnel status…') : t('实时无线与出口状态', 'Live wireless & gateway status') });
    const l3Card = el('article', { class: 'ql-ov-stat' }, [
      el('div', { class: 'ql-ov-stat-head' }, [card2Title, card2Link]),
      el('div', { class: 'ql-ov-kv-list' }, [
        el('div', { class: 'ql-ov-kv' }, [card2K1, l3L3Val]),
        el('div', { class: 'ql-ov-kv' }, [card2K2, l3DirectVal])
      ]),
      l3Foot
    ]);

    const applyL3Mode = (enabled) => {
      l3Active = !!enabled;
      l3HeadBtn.hidden = !l3Active;
      bwHeadBtn.hidden = l3Active;
      setText(card2Title, l3Active ? t('L3 透明隧道', 'L3 Tunnel') : t('无线与网关', 'Wireless & Gateway'));
      card2Link.setAttribute('href', urlOf(l3Active ? 'admin/services/l3_tunnel' : 'admin/network/wireless'));
      setText(card2Link, l3Active ? t('分流管理 →', 'Manage →') : t('无线设置 →', 'Wi-Fi →'));
      setText(card2K1, l3Active ? t('L3 隧道设备', 'L3 Devices') : t('无线在线终端', 'Wi-Fi Clients'));
      setText(card2K2, l3Active ? t('纯直连设备', 'Direct Devices') : t('广播网络 (SSID)', 'Active SSIDs'));
      l3DirectVal.classList.toggle('is-direct', l3Active);
    };

    const connVal = el('strong', { class: 'is-accent', text: '--' });
    const clientVal = el('strong', { text: '--' });
    const netFoot = el('div', { class: 'ql-ov-stat-foot', text: t('实时连接与终端统计', 'Live connections & DHCP leases') });
    const trafficCard = el('article', { class: 'ql-ov-stat' }, [
      el('div', { class: 'ql-ov-stat-head' }, [
        el('span', { class: 'ql-ov-stat-label', text: t('连接与终端', 'Traffic & Leases') }),
        el('a', { class: 'ql-ov-stat-link', href: urlOf('admin/status/realtime/bandwidth'), text: t('带宽曲线 →', 'Graphs →') })
      ]),
      el('div', { class: 'ql-ov-kv-list' }, [
        el('div', { class: 'ql-ov-kv' }, [el('span', { text: t('活跃连接数', 'Active Conns') }), connVal]),
        el('div', { class: 'ql-ov-kv' }, [el('span', { text: t('DHCP 租约', 'DHCP Leases') }), clientVal])
      ]),
      netFoot
    ]);

    const memPctEl = el('strong', { text: '--' });
    const memBarFill = el('div', { class: 'ql-ov-fill', style: 'width:0%' });
    const diskPctEl = el('strong', { text: '--' });
    const diskBarFill = el('div', { class: 'ql-ov-fill', style: 'width:0%' });
    const loadFoot = el('div', { class: 'ql-ov-stat-foot', text: t('负载 --', 'Load --') });
    const sysCard = el('article', { class: 'ql-ov-stat' }, [
      el('div', { class: 'ql-ov-stat-head' }, [
        el('span', { class: 'ql-ov-stat-label', text: t('系统资源', 'System Resources') }),
        el('a', { class: 'ql-ov-stat-link', href: urlOf('admin/status/processes'), text: t('进程 →', 'Processes →') })
      ]),
      el('div', { class: 'ql-ov-bars' }, [
        el('div', { class: 'ql-ov-bar-row' }, [
          el('div', { class: 'ql-ov-bar-meta' }, [el('span', { text: t('内存占用', 'Memory') }), memPctEl]),
          el('div', { class: 'ql-ov-track' }, [memBarFill])
        ]),
        el('div', { class: 'ql-ov-bar-row' }, [
          el('div', { class: 'ql-ov-bar-meta' }, [el('span', { text: t('闪存空间', 'Storage') }), diskPctEl]),
          el('div', { class: 'ql-ov-track' }, [diskBarFill])
        ])
      ]),
      loadFoot
    ]);

    const summaryGrid = el('section', { class: 'ql-ov-summary' }, [heroCard, l3Card, trafficCard, sysCard]);

    // 3. Installed Apps & Services (dynamically matches router's real installed services)
    const servicesHeading = el('h2', { text: t('常用应用与服务', 'Installed Apps & Services') });
    const servicesSub = el('span', { text: t('保留原生名称 · 点击直达对应控制页', 'Auto-discovered from LuCI · Click to open') });
    const servicesGrid = el('div', { class: 'ql-ov-services-grid' });
    const renderServices = () => {
      const { mode, items } = detectInstalledServices();
      setText(servicesHeading, mode === 'services' ? t('常用应用与服务', 'Installed Apps & Services') : t('快捷功能入口', 'Quick Shortcuts'));
      setText(servicesSub, mode === 'services'
        ? t('自动发现已安装服务 · 点击直达对应控制页', 'Auto-discovered from LuCI · Click to open')
        : t('常用核心配置直达 · 安装第三方服务后自动展示', 'Core router shortcuts · Installed plugins appear here automatically'));
      servicesGrid.replaceChildren(...items.map(([path, name, meta]) =>
        el('a', { class: 'ql-ov-svc', href: urlOf(path), 'data-svc-path': path }, [
          el('div', { class: 'ql-ov-svc-top' }, [
            el('strong', { class: 'ql-ov-svc-name', text: name }),
            el('span', { class: 'ql-ov-svc-badge ' + (meta.cls || ''), text: meta.badge || t('运行中', 'Active') })
          ]),
          el('p', { class: 'ql-ov-svc-desc', text: meta.desc || '' }),
          el('span', { class: 'ql-ov-svc-go', text: t('打开面板 →', 'Open →') })
        ])
      ));
    };
    renderServices();

    const servicesPanel = el('section', { class: 'ql-ov-section' }, [
      el('div', { class: 'ql-ov-section-head' }, [servicesHeading, servicesSub]),
      servicesGrid
    ]);

    // 4. Physical Ports & Wi-Fi Summary
    const portsCountEl = el('span', { class: 'ql-ov-panel-meta', text: t('正在检测网口…', 'Detecting ports…') });
    const portsGrid = el('div', { class: 'ql-ov-ports' });
    const wifiList = el('div', { class: 'ql-ov-wifi-list' });
    const portsPanel = el('div', { class: 'ql-ov-panel' }, [
      el('div', { class: 'ql-ov-panel-head' }, [el('h2', { text: t('物理网口状态', 'Ethernet Ports') }), portsCountEl]),
      portsGrid
    ]);
    const wifiPanel = el('div', { class: 'ql-ov-panel' }, [
      el('div', { class: 'ql-ov-panel-head' }, [
        el('h2', { text: t('无线网络 (Wi-Fi)', 'Wireless (Wi-Fi)') }),
        el('a', { class: 'ql-ov-stat-link', href: urlOf('admin/network/wireless'), text: t('无线设置 →', 'Settings →') })
      ]),
      wifiList
    ]);

    const hwGrid = el('section', { class: 'ql-ov-hw-grid' }, [portsPanel, wifiPanel]);

    // 5. Architectural Native Details Drawer
    const nativeGrid = el('div', { class: 'ql-ov-native-grid' });
    let activeCat = 'all';
    const filterBtns = [];
    const allCountBtn = el('button', { type: 'button', text: t('全部明细', 'All'), 'aria-pressed': 'true' });

    const applyFilter = () => {
      const visibleSecs = [...nativeGrid.querySelectorAll(':scope > .cbi-section:not([data-ov-hidden-dup="true"]):not([data-ov-empty="true"])')];
      setText(allCountBtn, t(`全部明细 (${visibleSecs.length})`, `All (${visibleSecs.length})`));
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
      ['sysnet', el('button', { type: 'button', text: t('系统与网络', 'System & Net'), 'aria-pressed': 'false' })],
      ['res', el('button', { type: 'button', text: t('内存与存储', 'Memory & Disk'), 'aria-pressed': 'false' })],
      ['client', el('button', { type: 'button', text: t('DHCP 与终端', 'DHCP & Clients'), 'aria-pressed': 'false' })]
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
          el('strong', { text: t('原生系统明细', 'Native LuCI Details') }),
          el('span', { text: t('实时保留全部 LuCI 原生内核状态块', 'Live native OpenWrt LuCI status sections') })
        ]),
        filterBar
      ]),
      nativeGrid
    ]);

    const setExpanded = (open) => {
      if (open && typeof polishNativeBoxes === 'function') polishNativeBoxes();
      view.classList.toggle('ov-show-native', open);
      nativeDrawer.hidden = !open;
      nativeBtn.textContent = open ? t('收起原生详情 ▴', 'Hide Native Details ▴') : t('展开原生详情 ▾', 'Show Native Details ▾');
      nativeBtn.setAttribute('aria-expanded', String(open));
    };

    const nativeBtn = el('button', {
      type: 'button',
      class: 'ql-ov-btn',
      text: t('展开原生详情 ▾', 'Show Native Details ▾'),
      'aria-expanded': 'false',
      onclick: () => setExpanded(nativeDrawer.hidden)
    });
    const nativeBar = el('div', { class: 'ql-ov-native-bar' }, [
      el('span', { text: t('如需查看完整的系统内核、内存明细、上下游接口及原始 DHCP 租约表，可随时展开原生 LuCI 区块。', 'Expand native LuCI status sections for full kernel, memory, interface, and DHCP lease tables.') }),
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
    const mountedAt = Date.now();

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
      setText(eyebrowUp, t(`已运行 ${d.uptime}`, `Up ${d.uptime}`));

      const isOnline = /^\d+\./.test(d.wanIp);
      detectedWanProto = d.wanProto || detectedWanProto;
      setText(wanPillText, isOnline ? t(`宽带已连通 · ${d.wanProto}`, `Connected · ${d.wanProto}`) : t('等待获取外网地址', 'Waiting for WAN IP'));
      setText(wanDevChip, d.wanDev);
      setText(wanIpEl, d.wanIp);
      setText(wanUpTag, t(`在线 ${d.wanUp}`, `Up ${d.wanUp}`));
      const isStatic = /static|静态/i.test(detectedWanProto);
      redialBtn.hidden = isStatic;
      if (!redialBusy && !isStatic) setText(redialBtn, redialLabelFor(detectedWanProto));
      if (d.ipv6Prefix) {
        if (wanV6Tag.hidden) wanV6Tag.hidden = false;
        setText(wanV6Tag, `IPv6 ${d.ipv6Prefix}`);
      } else if (!wanV6Tag.hidden && !wanV6Tag.textContent) {
        wanV6Tag.hidden = true;
      }

      if (!l3Active) {
        setText(l3L3Val, d.wifiTotal ? t(`${d.wifiTotal} 台`, `${d.wifiTotal}`) : (d.wifis.length ? t('0 台', '0') : t('未启用', 'Off')));
        setText(l3DirectVal, d.wifis.length ? t(`${d.wifis.length} 个`, `${d.wifis.length}`) : '--');
        setText(l3Foot, d.wanGw
          ? t(`网关 ${d.wanGw}${d.ipv6Prefix ? ' · IPv6 已就绪' : ''}`, `GW ${d.wanGw}${d.ipv6Prefix ? ' · IPv6 Ready' : ''}`)
          : t('实时无线与出口状态', 'Live wireless & gateway status'));
      }

      setText(connVal, d.conntrackText !== '--' ? d.conntrackText : (d.wifiTotal ? t(`${d.wifiTotal} 台无线`, `${d.wifiTotal} Wi-Fi`) : t('运行中', 'Active')));
      setText(clientVal, t(`${d.leaseCount} 条`, `${d.leaseCount}`));
      setText(netFoot, d.wifiTotal
        ? t(`无线在线 ${d.wifiTotal} 台 · 网关 ${d.wanGw || '--'}`, `Wi-Fi ${d.wifiTotal} · GW ${d.wanGw || '--'}`)
        : t(`网关 ${d.wanGw || '--'} · 实时轮询中`, `GW ${d.wanGw || '--'} · Live polling`));

      setText(memPctEl, `${d.memPct}%`);
      const memW = `${d.memPct}%`;
      if (memBarFill.style.width !== memW) memBarFill.style.width = memW;
      setText(diskPctEl, `${d.diskPct}%`);
      const diskW = `${d.diskPct}%`;
      if (diskBarFill.style.width !== diskW) diskBarFill.style.width = diskW;
      setText(loadFoot, t(`负载 ${d.load}`, `Load ${d.load}`));

      const hasPorts = d.ports.length > 0;
      const hasWifi = d.wifis.length > 0 || d.wifiTotal > 0;
      const waitingHardware = (Date.now() - mountedAt) < 2500;

      portsPanel.hidden = !hasPorts && !waitingHardware;
      wifiPanel.hidden = !hasWifi && !waitingHardware;
      hwGrid.hidden = portsPanel.hidden && wifiPanel.hidden;
      hwGrid.classList.toggle('is-single', portsPanel.hidden !== wifiPanel.hidden);

      if (hasPorts) {
        const upCount = d.ports.filter(p => p.up).length;
        setText(portsCountEl, t(`已连接 ${upCount} / ${d.ports.length} 口`, `${upCount} / ${d.ports.length} Up`));
        const portsSig = d.ports.map(p => `${p.name}:${p.up ? 1 : 0}:${p.speed}`).join('|');
        if (portsSig !== lastPortsSig) {
          lastPortsSig = portsSig;
          portsGrid.replaceChildren(...d.ports.map(p =>
            el('div', { class: 'ql-ov-port ' + (p.up ? 'is-up' : 'is-down') }, [
              el('div', { class: 'ql-ov-port-frame', 'aria-hidden': 'true' }, [el('span', { class: 'ql-ov-port-pins' })]),
              el('div', { class: 'ql-ov-port-name', text: p.name.toUpperCase() }),
              el('div', { class: 'ql-ov-port-speed', text: p.speed })
            ])
          ));
        }
      } else if (waitingHardware) {
        setText(portsCountEl, t('正在读取网口…', 'Detecting ports…'));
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
              el('span', { class: 'ql-ov-wifi-count', text: w.count != null ? t(`${w.count} 台在线`, `${w.count} online`) : t('运行中', 'Active') })
            ])
          ));
        } else {
          wifiList.replaceChildren(el('div', { class: 'ql-ov-wifi-row' }, [
            el('div', {}, [
              el('div', { class: 'ql-ov-wifi-ssid', text: t('无线射频状态', 'Wireless Radio') }),
              el('div', { class: 'ql-ov-wifi-band', text: d.wifiTotal ? t(`当前 ${d.wifiTotal} 台无线终端在线`, `${d.wifiTotal} wireless clients connected`) : t('正在读取无线接入点信息…', 'Loading wireless access points…') })
            ]),
            el('span', { class: 'ql-ov-wifi-count', text: t(`${d.wifiTotal} 台`, `${d.wifiTotal}`) })
          ]));
        }
      }
    };

    syncLive();
    if (new URLSearchParams(location.search).get('expand') === '1') setExpanded(true);

    const onNavReady = () => {
      renderServices();
      if (hasL3Menu()) {
        applyL3Mode(true);
        pollL3();
      } else if (!l3Active) {
        applyL3Mode(false);
        syncLive();
      }
    };
    document.addEventListener('qinglan:nav-ready', onNavReady, { once: true });

    const menuHost = document.getElementById('mainmenu');
    if (menuHost) {
      const navObs = new MutationObserver(() => {
        if (menuHost.querySelector('a.ql-link')) {
          onNavReady();
          navObs.disconnect();
        }
      });
      navObs.observe(menuHost, { childList: true, subtree: true });
    }

    // Re-evaluate hardware panels once after initial grace window (2.5s) in case router has no ports/Wi-Fi
    setTimeout(() => { mountedState?.syncLive?.(); }, 2700);

    // Detect actual logical WAN interface name for redial button
    if (typeof window.L?.require === 'function') {
      L.require('network').then(net => net?.getWANNetworks?.()).then(wans => {
        if (Array.isArray(wans) && wans[0]) {
          const name = wans[0].getName?.();
          const proto = wans[0].getProtocol?.();
          if (name) detectedWanName = name;
          if (proto) {
            detectedWanProto = proto;
            const isStatic = /^static$/i.test(proto);
            redialBtn.hidden = isStatic;
            if (!redialBusy && !isStatic) setText(redialBtn, redialLabelFor(proto));
          }
        }
      }).catch(() => {});
    }

    const pollL3 = () => {
      if (!hasL3Menu() || typeof window.L?.require !== 'function') return;
      L.require('rpc').then(rpc => {
        if (!rpc?.declare) return;
        const statusCall = rpc.declare({ object: 'qinglan_l3', method: 'status', expect: {} });
        return statusCall().then(res => {
          const tData = res?.tunnel;
          if (!tData) return;
          applyL3Mode(true);
          l3L3Val.textContent = t(`${tData.enabled_count ?? 0} 台`, `${tData.enabled_count ?? 0}`);
          l3DirectVal.textContent = t(`${tData.direct_count ?? 0} 台`, `${tData.direct_count ?? 0}`);
          const age = Number.isFinite(tData.handshake_age) ? t(`握手 ${tData.handshake_age} 秒前`, `HS ${tData.handshake_age}s ago`) : t('隧道就绪', 'Ready');
          const rx = formatBytes(tData.rx_bytes || 0);
          l3Foot.textContent = (tData.service_running ? t('运行中 · ', 'Running · ') : t('未运行 · ', 'Stopped · ')) + age + ' · ↓ ' + rx;
          const l3Desc = servicesGrid.querySelector('[data-svc-path="admin/services/l3_tunnel"] .ql-ov-svc-desc');
          if (l3Desc) l3Desc.textContent = t(`L3 ${tData.enabled_count ?? 0} 台 · 纯直连 ${tData.direct_count ?? 0} 台 · ↓ ${rx}`, `L3 ${tData.enabled_count ?? 0} · Direct ${tData.direct_count ?? 0} · ↓ ${rx}`);
        });
      }).catch(() => {
        if (l3Active) {
          l3L3Val.textContent = t('0 台', '0');
          l3DirectVal.textContent = t('0 台', '0');
          l3Foot.textContent = t('点击进入 L3 隧道控制页', 'Open L3 Tunnel panel');
        }
      });
    };
    if (l3Active) pollL3();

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
