/* SPDX-License-Identifier: GPL-2.0-or-later */
(() => {
    'use strict';

    const simplified = /^zh(?:[-_](?:hans(?:[-_]\w+)*|cn|sg|my))?$/i.test(document.documentElement.lang);
    const regions = simplified && typeof Intl.DisplayNames === 'function'
        ? new Intl.DisplayNames('zh-Hans', { type: 'region', fallback: 'none' }) : null;
    const roles = new Map([
        ['Master', '接入点（AP）'], ['AP', '接入点（AP）'],
        ['Client', '客户端（STA）'], ['Station', '客户端（STA）'],
        ['Ad-Hoc', '自组网（Ad-Hoc）'], ['Mesh Point', '网状网络节点（Mesh）'],
        ['Monitor', '监听模式'], ['Master (WDS)', '接入点（WDS）'], ['Client (WDS)', '客户端（WDS）'],
        ['Master(VLAN)', '虚拟接入点（VLAN）'], ['WDS', '无线分布系统（WDS）'],
        ['P2P Client', '点对点客户端（P2P）'], ['P2P Go', '点对点组主（P2P GO）'], ['Unknown', '未知']
    ]);

    function band(channelText) {
        const match = /(\d+(?:[.,]\d+)?)\s*(GHz|MHz)\b/i.exec(channelText || '');
        if (!match) return '';
        const ghz = Number(match[1].replace(',', '.')) / (match[2].toLowerCase() === 'mhz' ? 1000 : 1);
        if (ghz >= 2.4 && ghz < 2.5) return '2.4 GHz';
        if (ghz >= 4.9 && ghz < 5.925) return '5 GHz';
        if (ghz >= 5.925 && ghz <= 7.125) return '6 GHz';
        if (ghz >= 57 && ghz <= 71) return '60 GHz';
        return '';
    }

    function radio(name, channelText) {
        const frequency = band(channelText);
        const index = /^radio(\d+)$/.exec(name);
        const title = frequency ? frequency + ' 无线电' : index ? '无线电 ' + (Number(index[1]) + 1) : '无线电';
        return title + '（' + name + '）';
    }

    function country(code) {
        if (code === '00') return '全球通用（00）';
        if (!regions || !/^[A-Z]{2}$/.test(code)) return code;
        const region = regions.of(code);
        return region ? region + '（' + code + '）' : code;
    }

    const statusLabels = { SSID: '网络名称（SSID）', BSSID: '基本服务集标识（BSSID）', 'Mesh ID': '网状网络标识（Mesh ID）' };
    window.QinglanWirelessNames = { simplified, band, radio, country, statusLabels, role: value => roles.get(value) || value };
})();
