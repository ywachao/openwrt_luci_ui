<div align="center">

# 青岚 · Qinglan Theme for OpenWrt LuCI

**面向 OpenWrt 24.10 / 25.12+ 的现代极简 LuCI 主题（v2.1）与配套可选路由应用套件**

暖矿石浅色 · 沉稳深松深色 · 全站 1px 线性精密设计 · 100% 原生 LuCI 兼容 · 可选扩展服务

**简体中文** · [English](README_EN.md) · [**🚀 在线交互预览（Live Demo）**](https://ywachao.github.io/openwrt_luci_ui/) · [UI 设计规范](docs/UI-SPEC.md) · [更新日志](CHANGELOG.md)

[![Live Demo](https://img.shields.io/badge/Live_Demo-在线体验-116653?style=flat-square)](https://ywachao.github.io/openwrt_luci_ui/)
[![OpenWrt](https://img.shields.io/badge/OpenWrt-24.10%20%7C%2025.12%2B-116653?style=flat-square&logo=openwrt&logoColor=white)](https://openwrt.org/)
[![Version](https://img.shields.io/badge/Qinglan-v2.1.0-17604d?style=flat-square)](Makefile)
[![Architecture](https://img.shields.io/badge/Arch-all%20%2F%20noarch-28624d?style=flat-square)](Makefile)
[![License](https://img.shields.io/badge/License-Apache--2.0%20%7C%20GPL--2.0-566963?style=flat-square)](LICENSE.md)

</div>

---

## 动态演示（全站总览与深浅模式切换）

> 所有演示与截图均来自本地脱敏预览环境（使用 RFC 5737 / RFC 3849 示例网段与虚拟设备），不含任何真实服务器、宽带账号或隐私信息。

<div align="center">
  <img src="docs/images/demo-walkthrough.gif" alt="青岚主题 v2.0 全站界面与深浅模式动态演示" width="960" />
</div>

---

## 核心特性

- **双色精密视觉体系（v2.0 规范）**：以**暖矿石浅色**（`#f6f7f4`）与**沉稳深松深色**（`#121b19`）为核心，1px 线性边框替代厚重阴影，严格统一 `20px` 页面网格间距与 `Geist + IBM Plex Mono` 等宽数据排版（完整规范见 [docs/UI-SPEC.md](docs/UI-SPEC.md)）。
- **浅色 / 深色 / 跟随系统一键切换**：顶栏与登录页均内置外观切换按钮，无闪烁响应系统主题偏好。
- **全站原生页面结构级重塑**：
  - **分屏登录控制台**：左侧深松设备铭牌（型号、固件版本、架构、认证通道），右侧独立认证表单，支持中英双语自动切换并完整保留原生 LuCI 认证与 MFA 接口。
  - **自适应状态总览仪表盘**：深松公网 IPv4/IPv6 Hero 卡（一键复制 IP / 协议感知的一键重拨换 IP）、自适应物理网口速率状态、无线双频概览、已安装应用自动发现卡片（未装第三方插件或 x86 无无线/无网口探测时自动优雅降级），并保留「展开原生详情」完整入口。
  - **内置宽带拨号向导（PPPoE / DHCP / 静态 IP）**：在「网络配置 → 宽带与接口」内一步完成宽带拨号配置与一键重拨，自动识别实际 WAN 接口名，底层 100% 写入原生 `network.<wan>`。
  - **统一三段式全局弹窗**：彻底消除 LuCI 弹窗内容错位瀑布流，固定顶栏 + 单列水平键值滚动区 + 固定底栏操作区。
  - **居中命令面板（`Cmd/Ctrl + K`）与侧栏搜索（`/`）**：按 `Cmd/Ctrl + K`（或点击顶栏搜索胶囊）随时呼出居中毛玻璃命令面板，支持模糊跳转任意 LuCI 页面（中英文与拼音别名），并可直接执行「切换深/浅色模式」「外观跟随系统」「一键复制当前公网 IPv4」「退出登录」等快捷操作。
- **第三方复杂插件无侵入视觉融合**：不对第三方插件的内部 DOM/JS 做破坏性重写，通过 `plugin-layout.css` 自动融合 **OpenClash、PassWall / PassWall 2、HomeProxy、Nikki / Mihomo、AdGuard Home、SmartDNS、Tailscale、ZeroTier、Lucky、DDNS-Go、DockerMan、ttyd、Samba4、OAF、SQM** 等常用插件的色板、圆角、按钮、胶囊标签与深色模式，插件升级零冲突。
- **主题本体零强制依赖 + 4 套自研应用可选安装**：仅需 `luci-base` 即可独立运行主题；若需要设备三态分流、SSH 防直连、OpenClash 适配版 OAF 或严格代理联动，可按需在 [extras/](extras/) 中单独安装。

---

## 界面画廊

### 1. 分屏登录控制台（浅色 / 深色）

| 浅色模式 · Light | 深色模式 · Dark |
| :---: | :---: |
| ![登录页浅色](docs/images/login-light.png) | ![登录页深色](docs/images/login-dark.png) |

### 2. 状态总览仪表盘（浅色 / 深色）

| 浅色模式 · Light | 深色模式 · Dark |
| :---: | :---: |
| ![状态总览浅色](docs/images/overview-light.png) | ![状态总览深色](docs/images/overview-dark.png) |

### 3. 宽带拨号向导 & 无线 Wi-Fi 管理

| 宽带与接口（PPPoE 快捷向导 · 浅色） | 宽带与接口（PPPoE 快捷向导 · 深色） |
| :---: | :---: |
| ![宽带拨号浅色](docs/images/wan-wizard-light.png) | ![宽带拨号深色](docs/images/wan-wizard-dark.png) |

| 无线网络管理（密码一键显隐与复制） | 统一三段式全局弹窗 |
| :---: | :---: |
| ![无线管理](docs/images/wireless-light.png) | ![统一弹窗](docs/images/modals-demo.png) |

### 4. 状态监控、网络诊断与系统管理

| 实时带宽监控 | 路由表与策略路由（深色） |
| :---: | :---: |
| ![实时监控](docs/images/realtime-bandwidth.png) | ![路由状态](docs/images/routing-status.png) |

| 一体化网络诊断控制台 | 系统设置与实时时钟 Hero |
| :---: | :---: |
| ![网络诊断](docs/images/network-diagnostics.png) | ![系统设置](docs/images/system-settings.png) |

### 5. 移动端响应式适配（390px 竖屏）

| 状态总览 · 浅色 | 状态总览 · 深色 | L3 透明隧道 · 深色 |
| :---: | :---: | :---: |
| <img src="docs/images/mobile-overview-light.png" alt="移动端状态总览浅色" width="260" /> | <img src="docs/images/mobile-overview-dark.png" alt="移动端状态总览深色" width="260" /> | <img src="docs/images/mobile-l3-dark.png" alt="移动端L3隧道深色" width="260" /> |

---

## 自研可选应用服务（支持按需单独安装）

青岚主题本体完全独立，**不会强制安装或启用任何后端服务**。当您的路由器未安装以下可选服务时，侧栏会自动保持精简，不会出现失效菜单。

我们在 [extras/](extras/) 目录中整理并开源了 4 套围绕 OpenWrt 家庭网关自研的配套应用服务（全部源码均已脱敏，不含任何私密 IP、账号或密钥），您可以按需挑选安装：

| 应用服务 | 简介与核心能力 | 安装方式与文档 |
| --- | --- | --- |
| **1. L3 透明隧道与设备三态分流** | 单设备一键切换「**OpenClash / L3 透明隧道 / 纯直连**」三种网络出口；内置 WireGuard + sing-box、国内 `chnroute` 直连、硬 Kill-Switch 断线防漏、独立 `:5354` 纯净直连 DNS 及静态 DHCP 一键锁定。 | 可选安装 · [extras/l3-tunnel/](extras/l3-tunnel/) |
| **2. 受保护 SSH 目标 (`ssh-guard`)** | 集中管理最多 256 个公网 IPv4（全 TCP 端口）防直连规则；采用「并集防火墙先保后切 + 核心配置校验热加载」事务机制，失败不降级直连，附带可选 macOS 本机 PF 客户端。 | 可选安装 · [extras/ssh-guard/](extras/ssh-guard/) |
| **3. 应用管控 · OAF（OpenClash 适配版）** | 基于 `destan19/OpenAppFilter` v7.0.2 深度适配 OpenClash/Mihomo：DIRECT 与 PROXY 共用每日活跃上网时长额度 + 时段控制，修复 VLAN/MAC 识别异常与 LuCI 滚动跳顶问题。 | 可选补丁编译 · [extras/oaf-openclash/](extras/oaf-openclash/) |
| **4. 严格代理联动 (`strict-follow`)** | 面向独立严格代理 Wi-Fi / 隔离网段的自动订阅跟随与 Fail-Closed 守护，主网络切换 OpenClash 订阅或节点后自动同步并探活，附带脱敏只读状态页。 | 可选安装 · [extras/strict-follow/](extras/strict-follow/) |

### 应用 1：L3 透明隧道与设备三态分流（动态交互演示）

> 支持在 LuCI 面板中对任意局域网设备即时切换 **OpenClash / L3 隧道 / 纯直连**，按模式筛选与搜索，并自动固定静态 DHCP 租约。

<div align="center">
  <img src="docs/images/demo-l3-interactive.gif" alt="L3 透明隧道三态分流实时交互演示" width="960" />
</div>

| L3 透明隧道 · 浅色模式 | L3 透明隧道 · 深色模式 |
| :---: | :---: |
| ![L3透明隧道浅色](docs/images/l3-tunnel-light.png) | ![L3透明隧道深色](docs/images/l3-tunnel-dark.png) |

**可选安装（仅在需要 L3 透明隧道时执行）：**

```sh
# 1. 安装基础依赖
apk add wireguard-tools kmod-wireguard sing-box nftables dnsmasq-full flock

# 2. 将本仓库 extras/l3-tunnel/ 复制到路由器并执行安装脚本
sh /tmp/l3-tunnel/install.sh
```

随后按 [extras/l3-tunnel/README.md](extras/l3-tunnel/README.md) 填入您自己的 WireGuard 与 sing-box 配置即可自动在侧栏激活「L3 透明隧道」入口。

---

### 应用 2 & 3 & 4：受保护 SSH 目标 / 应用管控 OAF / 严格代理联动 / OpenClash 视觉融合

| 受保护 SSH 目标 (`extras/ssh-guard/`) | 严格代理联动 (`extras/strict-follow/`) |
| :---: | :---: |
| ![受保护SSH目标](docs/images/app-ssh-guard.png) | ![严格代理联动](docs/images/app-strict-follow.png) |

| 应用管控 · OAF (`extras/oaf-openclash/`) | 第三方插件无侵入融合（OpenClash 深色） |
| :---: | :---: |
| ![应用管控OAF](docs/images/app-oaf-dashboard.png) | ![OpenClash视觉融合](docs/images/app-openclash.png) |

各应用的详细架构、依赖清单与独立安装步骤请分别查阅：
- 受保护 SSH 目标：[extras/ssh-guard/README.md](extras/ssh-guard/README.md)
- 应用管控 OAF（OpenClash 适配版）：[extras/oaf-openclash/README.md](extras/oaf-openclash/README.md)
- 严格代理联动：[extras/strict-follow/README.md](extras/strict-follow/README.md)

---

## 主题安装指南

已在 **GL.iNet GL-MT6000（OpenWrt 25.12.6 / APK）** 上长期实机验证。安装包架构为 `all` / `noarch`，仅依赖 `luci-base`，同时支持 **OpenWrt 25.12+（`.apk`）** 与 **OpenWrt 24.10 / 23.05 / ImmortalWrt（`.ipk`）**。

### 方式一：安装预编译 Release 包（推荐）

每次发布版本都会通过 GitHub Actions 自动编译并上传 `.apk`（25.12+）与 `.ipk`（24.10/23.05）安装包及 `.sha256` 校验文件至 [GitHub Releases](https://github.com/ywachao/openwrt_luci_ui/releases)。

**OpenWrt 25.12+（使用 `apk`）：**

```sh
cd /tmp || exit 1
ver=v2.1.0-r1
pkg=luci-theme-qinglan-2.1.0-r1.apk
base=https://github.com/ywachao/openwrt_luci_ui/releases/download/$ver
wget -O "$pkg" "$base/$pkg" &&
  wget -O "$pkg.sha256" "$base/$pkg.sha256" &&
  sha256sum -c "$pkg.sha256" &&
  apk add --allow-untrusted "./$pkg"
```

**OpenWrt 24.10 / 23.05 / ImmortalWrt（使用 `opkg`）：**

```sh
cd /tmp || exit 1
ver=v2.1.0-r1
pkg=luci-theme-qinglan_2.1.0-r1_all.ipk
base=https://github.com/ywachao/openwrt_luci_ui/releases/download/$ver
wget -O "$pkg" "$base/$pkg" &&
  wget -O "$pkg.sha256" "$base/$pkg.sha256" &&
  sha256sum -c "$pkg.sha256" &&
  opkg install "./$pkg"
```

### 方式二：从源码使用 OpenWrt SDK 编译

使用与目标固件匹配的 OpenWrt SDK（24.10 或 25.12 均可）：

```sh
git clone https://github.com/ywachao/openwrt_luci_ui.git luci-theme-qinglan
theme_src="$(cd luci-theme-qinglan && pwd -P)"

cd /path/to/openwrt-sdk
./scripts/feeds update luci
./scripts/feeds install luci-base
ln -s "$theme_src" package/luci-theme-qinglan
make defconfig
make package/luci-theme-qinglan/compile V=s
find bin/packages -name 'luci-theme-qinglan*'
```

将生成的 `all` / `noarch` 安装包上传至路由器 `/tmp` 后，按固件包管理器执行 `apk add --allow-untrusted /tmp/luci-theme-qinglan-*.apk` 或 `opkg install /tmp/luci-theme-qinglan_*.ipk` 即可。

### 启用与切换主题

1. 安装完成后，进入 LuCI **系统管理 → 系统设置 → 语言和界面**。
2. 在「设计（Design）」下拉框中选择 **Qinglan**，点击 **保存并应用**。
3. 同一位置可随时切回已安装的 `Argon` 或 `Bootstrap`；卸载正在使用中的青岚时，卸载脚本会自动回退至路由器中仍可用的主题，不会导致 LuCI 白屏。
4. 如需 SQM 简体中文翻译，可额外从官方源安装 `luci-i18n-sqm-zh-cn`。

---

## 仓库结构

```text
.
├── Makefile                      # OpenWrt 主题打包定义（自动忽略 docs/ 与 extras/）
├── ucode/template/themes/qinglan # LuCI ucode 模板（登录页、顶栏、侧栏外框）
├── htdocs/luci-static/qinglan/   # 主题核心样式、页面重塑脚本、字体与 Lucide 图标
├── htdocs/luci-static/resources/ # 原生小组件适配与 L3 透明隧道 LuCI 视图
├── root/                         # 注册脚本、rpcd、条件菜单（L3 按需显示）与许可文件
├── extras/                       # 4 套自研可选应用服务（独立按需安装，源码已脱敏）
│   ├── l3-tunnel/                #   L3 透明隧道与设备三态分流后端
│   ├── ssh-guard/                #   受保护 SSH 目标前后端与 macOS 客户端
│   ├── oaf-openclash/            #   OpenAppFilter OpenClash 适配补丁集
│   └── strict-follow/            #   严格代理联动服务与状态页
├── docs/
│   ├── UI-SPEC.md                # 青岚全局 UI 设计规范标准 v2.0
│   └── images/                   # 全站脱敏截图与动态 GIF 演示
└── tests/                        # 表单布局与控件对齐自动化检查脚本
```

---

## 浏览器兼容性

推荐使用最新版 **Google Chrome / Microsoft Edge / Safari / Firefox**，以获得完整的 CSS 变量、等宽数字对齐（`tabular-nums`）与深浅色平滑过渡体验。

---

## 致谢与开源许可

- 青岚主题衍生自优秀的 [jerrykuku/luci-theme-argon](https://github.com/jerrykuku/luci-theme-argon)（v3.1.4），特此致谢原作者及开源社区。
- 源码、第三方组件、字体与图标的完整许可索引见 [LICENSE.md](LICENSE.md) 与 [NOTICE](root/usr/share/licenses/luci-theme-qinglan/NOTICE)：
  - 主题核心与衍生组件分别遵循 [Apache 2.0](root/usr/share/licenses/luci-theme-qinglan/Apache-2.0.txt) 与 [GPL 2.0](root/usr/share/licenses/luci-theme-qinglan/GPL-2.0.txt)。
  - 图标源自 [Lucide](https://lucide.dev/) / Feather（ISC / MIT，见 [LUCIDE-LICENSE.txt](htdocs/luci-static/qinglan/LUCIDE-LICENSE.txt)）。
  - 内嵌字体遵循 SIL Open Font License 1.1：[Geist](root/usr/share/licenses/luci-theme-qinglan/OFL-Geist.txt) 与 [IBM Plex Mono](root/usr/share/licenses/luci-theme-qinglan/OFL-IBM-Plex-Mono.txt)。
  - `extras/oaf-openclash/` 补丁基于 [destan19/OpenAppFilter](https://github.com/destan19/OpenAppFilter)（GPL-2.0）。
