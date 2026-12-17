# L3 透明隧道与设备三态分流（可选后端）

本服务为 OpenWrt 局域网设备提供**三态精细化出口调度**，与青岚主题内置的 `L3 透明隧道` LuCI 界面（`admin/services/l3_tunnel`）与 `qinglan_l3` rpcd 服务无缝配套。

未安装本后端时，青岚主题会自动隐藏「L3 透明隧道」菜单入口；执行安装后，菜单即自动出现。

## 核心特性

- **单设备三态一键切换**：
  - **OpenClash**：默认走 OpenClash / Mihomo 规则分流。
  - **L3 透明隧道**：海外流量经 `wg_us0`（WireGuard）+ `sing-box` 透明隧道转发，国内流量按 `chnroute.txt` 直连；自动屏蔽非本地 IPv6 防止漏出；路由表 `199` 永久保留 `blackhole` 兜底与 `forward_killswitch` 硬断流保护。
  - **纯直连**：按设备 MAC 自动同步 OpenClash 绕过集合，走运营商原生 IPv4 / IPv6，并将该设备 DNS 透明重定向至独立 `:5354` 纯净运营商 DNS（不经过代理核心），同时保留自定义防直连 `nftset` 规则。
- **一键锁定静态 DHCP**：开启 L3 隧道时可顺带将设备 IP/MAC 写入静态租约，防止租约变动导致规则失效。
- **实时隧道遥测**：LuCI 页面实时展示 WireGuard 握手状态、收发流量统计、中转/出口节点状态、纯直连健康校验与设备在线状态。

## 依赖准备

在 OpenWrt 路由器上安装基础运行依赖：

```sh
apk add wireguard-tools kmod-wireguard sing-box nftables dnsmasq-full flock
```

## 可选安装步骤

1. 将本目录（`extras/l3-tunnel`）复制到路由器（如 `/tmp/l3-tunnel`）并执行安装脚本：

```sh
sh /tmp/l3-tunnel/install.sh
```

2. 参考 `/etc/l3-tunnel/*.example` 补全您自己的配置文件（请设置私有文件权限为 `0600`）：
   - `/etc/l3-tunnel/wg_us0.conf`：WireGuard 隧道密钥与对端信息。
   - `/etc/l3-tunnel/sing-box.json`：`:10553` 分流 DNS 与 UDP 中转配置。
   - `/etc/l3-tunnel/chnroute.txt`：国内直连 IPv4 CIDR 列表（每行一条）。
   - `/etc/l3-tunnel/bypass-ips.txt`：您的隧道中转/WireGuard 入口公网 IP（避免路由环路）。
   - `/etc/l3-tunnel/endpoints.conf`（可选）：仅用于 LuCI 状态卡片展示的节点标注。
   - `/etc/l3-tunnel/force-l3-cidrs.txt`（可选）：始终强制走 L3 隧道的网段列表。

3. 启用并启动服务：

```sh
/etc/init.d/l3-tunnel enable && /etc/init.d/l3-tunnel start
/etc/init.d/l3-direct-dns enable && /etc/init.d/l3-direct-dns start
```

4. 刷新 LuCI 后台，即可在 **应用与服务 → L3 透明隧道** 管理所有局域网设备的三态出口。

## 常用命令行操作

```sh
l3-switch status
l3-switch mode l3 192.168.1.21
l3-switch mode direct AA:BB:CC:DD:EE:FF
l3-switch mode openclash 192.168.1.21
```

## 卸载

```sh
/etc/init.d/l3-tunnel stop && /etc/init.d/l3-tunnel disable
/etc/init.d/l3-direct-dns stop && /etc/init.d/l3-direct-dns disable
nft delete table inet l3_tunnel 2>/dev/null || true
rm -f /usr/local/sbin/l3-switch /etc/init.d/l3-tunnel /etc/init.d/l3-direct-dns
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
```
