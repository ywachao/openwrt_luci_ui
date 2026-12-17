# 青岚配套可选应用服务（Optional Services）

青岚主题本体（`luci-theme-qinglan`）**完全独立**，仅依赖 `luci-base`，不强制安装本目录下的任何扩展服务。

本目录收录了围绕 OpenWrt 家庭网关自研的 **4 套可选应用与扩展服务**，均可按需单独安装；安装后会自动与青岚主题的「应用与服务」侧栏及视觉规范无缝衔接。

| 可选服务 | 目录 | 核心能力 | 适用场景 | 依赖概况 |
| --- | --- | --- | --- | --- |
| **L3 透明隧道与设备三态分流** | [l3-tunnel/](l3-tunnel/) | 按设备一键切换「OpenClash / L3 透明隧道 / 纯直连」三态出口，内置 WireGuard + sing-box + 硬 Kill-Switch 防漏 + `:5354` 独立纯净直连 DNS | 工作站走透明隧道、电视/IoT 走纯直连、日常设备走 OpenClash | `wireguard-tools`、`sing-box`、`nftables`、`dnsmasq` |
| **受保护 SSH 目标 (`ssh-guard`)** | [ssh-guard/](ssh-guard/) | 统一管理最多 256 个公网 IPv4（全 TCP 端口）防直连规则，版本化事务提交 + 并集防火墙先保后切 + 可选 macOS 本机 PF 客户端 | 运维/开发主机访问公网服务器防止直连漏出 | `ruby`、`curl`、`nftables`、OpenClash |
| **应用管控 · OAF（OpenClash 适配版）** | [oaf-openclash/](oaf-openclash/) | 基于 `destan19/OpenAppFilter` v7.0.2 深度适配 OpenClash/Mihomo：按实际互联网活跃时间累计每日额度 + 时段控制，修复 VLAN/MAC 识别与 LuCI 滚动体验 | 家庭儿童/电视设备上网时段与时长管控 | OpenWrt SDK 交叉编译 `kmod-oaf` + `appfilter` + `luci-app-oaf` |
| **严格代理联动 (`strict-follow`)** | [strict-follow/](strict-follow/) | 独立严格代理无线隔离网段 + Fail-Closed 防火墙 + 自动跟随 OpenClash 订阅切换同步出口节点，并提供只读状态页 | 需要独立 SSID 强隔离且免手工重复选节点的环境 | `ruby`、`nftables`、OpenClash、独立严格无线 |

> [!IMPORTANT]
> 所有运行时配置（服务器 IP、密钥、订阅文件、设备白名单/黑名单、证书与 Token）均保存在您自己的路由器本地，本仓库仅提供通用源码、补丁与脱敏配置模板。
