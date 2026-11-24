/* SPDX-License-Identifier: Apache-2.0 */
(() => {
    'use strict';
    if (document.body.dataset.page !== 'admin-network-sqm' ||
        !/^zh(?:[-_](?:hans(?:[-_]\w+)*|cn|sg|my))?$/i.test(document.documentElement.lang)) return;

    // The five stock scripts ship English .qos.help files outside the LuCI catalog.
    const scripts = new Set(['layer_cake.qos', 'piece_of_cake.qos', 'simple.qos', 'simplest.qos', 'simplest_tbf.qos']);
    const lines = new Map([
        ['This uses the cake qdisc as a replacement for both htb as shaper and fq_codel as leaf qdisc.', 'CAKE 同时负责整形和队列调度，取代 HTB 整形器与 fq_codel 叶队列。'],
        ['This just uses the cake qdisc as a replacement for both htb as shaper and fq_codel as leaf qdisc.', 'CAKE 同时负责整形和队列调度，取代 HTB 整形器与 fq_codel 叶队列。'],
        ['This exercises cake\'s diffserv profile(s) as different "layers" of priority.', '使用 CAKE 的差分服务（DiffServ）配置划分流量优先级。'],
        ['It just does not come any simpler than this, in other words it truely is a "piece of cake".', '这是最简的 CAKE 配置。'],
        ['This script requires that cake is selected as qdisc, and forces its usage.', '队列规则应选择 cake，脚本会强制使用它。'],
        ['See: http://www.bufferbloat.net/projects/codel/wiki/Cake for more information', 'CAKE 文档见 http://www.bufferbloat.net/projects/codel/wiki/Cake'],
        ['BW-limited three-tier prioritisation scheme with your qdisc on each queue. (default)', '默认脚本。按三个优先级限速，各队列使用你选定的队列规则。'],
        ['Simplest possible configuration: HTB rate limiter with your qdisc attached.', '使用 HTB 限速，并挂载你选定的队列规则。'],
        ['Simplest possible configuration (TBF): TBF rate limiter with your qdisc attached.', '使用令牌桶过滤器（TBF）限速，并挂载你选定的队列规则。'],
        ['TBF may give better performance than HTB on some architectures. This script forces fq_codel usage if cake is selected as qdisc.', '在部分架构上，TBF 的性能可能优于 HTB。如果选择 cake，脚本会强制改用 fq_codel。']
    ]);

    function localize(view) {
        for (const p of view.querySelectorAll('.cbi-value[data-name="script"] .cbi-value-description > p')) {
            const title = p.querySelector(':scope > b:first-child');
            if (!scripts.has(title?.textContent.trim().replace(/:$/, ''))) continue;
            for (const node of p.childNodes) {
                if (node.nodeType !== Node.TEXT_NODE) continue;
                const text = node.data.split('\n').map(line => lines.get(line) || line).join('\n');
                if (node.data !== text) node.data = text;
            }
        }
    }
    const view = document.getElementById('view');
    if (!view) return;
    localize(view);
    new MutationObserver(() => localize(view)).observe(view, { childList: true, subtree: true });
})();
