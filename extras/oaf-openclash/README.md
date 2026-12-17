# 应用管控 · OAF（OpenClash 适配版 OpenAppFilter）

本目录提供基于 [destan19/OpenAppFilter](https://github.com/destan19/OpenAppFilter) `v7.0.2`（上游提交 `0814b87f57181ef238b9a21604c999e98de73cf2`，GPL-2.0）的 **OpenClash 深度适配补丁集**，解决原版 OAF 与透明代理（OpenClash / Mihomo）共存时计时不准、代理流量绕过、设备识别异常与 LuCI 表格体验问题。

## 核心改造亮点

- **真实互联网活跃计时（DIRECT 与 PROXY 共用额度）**：采用接管前上行 + 反向 NAT 后下行联合计时与逐包 MAC 执行，不依赖 `FORWARD` 链或临时 `conntrack DROP` 缓存，与 OpenClash/Mihomo 共存时依然精准扣减并可靠阻断。
- **每日额度 + 时段规则组合**：支持为指定设备配置工作日/周末时段限制与每日活跃上网时长额度（如每日 N 分钟），支持单设备一键暂停与当日计时重置。
- **默认隐私友好**：应用访问记录与在线特征库联网请求默认关闭。
- **设备 MAC 识别修复（r4）**：`client-identity-r4.patch` 严格校验以太网头与 VLAN 标签协议偏移后再提取客户端 MAC，消除用户列表中的异常无名设备记录。
- **LuCI 前端交互优化（r4）**：`luci-scroll-r4.patch` 修复用户列表双纵向滚动条以及自动刷新时跳回顶部的问题，完整保留滚动位置。

## 补丁清单

| 补丁文件 | 作用 |
| --- | --- |
| [patches/changes.patch](patches/changes.patch) | OpenClash 共存适配核心补丁（内核模块 `kmod-oaf` + 用户态 `appfilter` + `luci-app-oaf`） |
| [patches/client-identity-r4.patch](patches/client-identity-r4.patch) | 修复以太网头 / VLAN 标签解析导致的无名设备记录问题 |
| [patches/luci-scroll-r4.patch](patches/luci-scroll-r4.patch) | 优化 LuCI 用户列表滚动位置保留与操作列横向查看 |

## 从源码应用补丁并编译（可选安装）

1. 拉取上游 OpenAppFilter 固定基线提交：

```sh
git clone https://github.com/destan19/OpenAppFilter.git
cd OpenAppFilter
git checkout 0814b87f57181ef238b9a21604c999e98de73cf2
```

2. 依次应用本目录补丁：

```sh
git apply /path/to/extras/oaf-openclash/patches/changes.patch
git apply /path/to/extras/oaf-openclash/patches/client-identity-r4.patch
git apply /path/to/extras/oaf-openclash/patches/luci-scroll-r4.patch
```

3. 将源码放入与目标固件内核版本完全一致的 OpenWrt SDK `package/` 目录，选择并编译 `kmod-oaf`、`appfilter` 与 `luci-app-oaf`：

```sh
make package/OpenAppFilter/oaf/compile V=s
make package/OpenAppFilter/open-app-filter/compile V=s
make package/OpenAppFilter/luci-app-oaf/compile V=s
```

> [!WARNING]
> 内核模块 `kmod-oaf` 与 OpenWrt 内核版本强绑定，升级固件内核后需使用新 SDK 重新编译，切勿直接安装原版 OAF 覆盖本适配版；同时需保持硬件/软件流量卸载（Flow Offloading）关闭以确保逐包统计生效。
