<div align="center">

# Qinglan · Modern Minimalist Theme for OpenWrt LuCI

**A precision 1px architectural LuCI theme for OpenWrt 24.10 / 25.12+ (with optional gateway services)**

Warm Mineral Light · Deep Pine Dark · 100% Native LuCI Compatibility · Non-Invasive Plugin Fusion

[简体中文](README.md) · **English** · [**🚀 Live Interactive Demo**](https://ywachao.github.io/openwrt_luci_ui/) · [UI Design Spec](docs/UI-SPEC.md) · [Changelog](CHANGELOG.md)

[![Live Demo](https://img.shields.io/badge/Live_Demo-Try_Now-116653?style=flat-square)](https://ywachao.github.io/openwrt_luci_ui/)
[![OpenWrt](https://img.shields.io/badge/OpenWrt-24.10%20%7C%2025.12%2B-116653?style=flat-square&logo=openwrt&logoColor=white)](https://openwrt.org/)
[![Version](https://img.shields.io/badge/Qinglan-v2.1.0-17604d?style=flat-square)](Makefile)
[![Architecture](https://img.shields.io/badge/Arch-all%20%2F%20noarch-28624d?style=flat-square)](Makefile)
[![License](https://img.shields.io/badge/License-Apache--2.0%20%7C%20GPL--2.0-566963?style=flat-square)](LICENSE.md)

</div>

---

## Walkthrough Demo (Overview & Light / Dark Switching)

> All demos and screenshots are captured from a sanitized local preview environment using RFC 5737 / RFC 3849 documentation IP ranges and synthetic devices.

<div align="center">
  <img src="docs/images/demo-walkthrough.gif" alt="Qinglan Theme v2 Walkthrough Demo" width="960" />
</div>

---

## Key Features

- **Precision Dual-Mode Visual System**: Built around **Warm Mineral Light** (`#f6f7f4`) and **Deep Pine Dark** (`#121b19`), replacing heavy drop shadows with crisp `1px` hairline borders, uniform `20px` vertical rhythm, and `Geist + IBM Plex Mono` (`tabular-nums`) data typography (see [docs/UI-SPEC.md](docs/UI-SPEC.md)).
- **Flicker-Free Light / Dark / System Toggle**: Instant appearance switcher built into both the top bar and login screen.
- **Architectural Redesign of Native LuCI Pages**:
  - **Split Login Console**: Device plaque on the left (model, firmware, platform, auth channel) and a clean authentication form on the right, preserving 100% of native LuCI Auth and MFA plugin interfaces.
  - **Adaptive Overview Dashboard**: Deep-pine WAN IPv4/IPv6 Hero card (one-click IP copy & protocol-aware PPPoE redial / DHCP renew), auto-fit Ethernet port grid, Wi-Fi overview, auto-discovered installed apps (with graceful fallback on clean routers and x86 soft routers), plus a full **Show Native Details** drawer.
  - **Built-in WAN Quick Setup Wizard**: Configure PPPoE, DHCP, or Static IP in one step inside **Network → WAN & Interfaces**, writing directly to native UCI `network.<wan>`.
  - **Unified 3-Part Global Modals**: Eliminates misaligned multi-column LuCI modal layouts with a pinned header, single-column scrollable key-value body, and pinned footer actions.
  - **Centered Command Palette (`Cmd/Ctrl + K`) & Sidebar Search (`/`)**: Press `Cmd/Ctrl + K` (or click the topbar pill) anywhere to launch a frosted command palette with full keyboard navigation (`↑↓ ↵ ESC`), fuzzy page search, and instant actions (toggle Dark/Light/System theme, copy current public WAN IPv4 from any page, or log out).
- **Non-Invasive Third-Party Plugin Fusion**: Harmonizes colors, borders, tabs, and dark mode across third-party LuCI plugins (**OpenClash, PassWall / PassWall 2, HomeProxy, Nikki / Mihomo, AdGuard Home, SmartDNS, Tailscale, ZeroTier, Lucky, DDNS-Go, DockerMan, ttyd, Samba4, OAF, SQM**, etc.) via `plugin-layout.css` without mutating plugin DOM or breaking plugin upgrades.
- **Zero Mandatory Dependencies**: The core theme only requires `luci-base`. All 4 self-hosted optional gateway services in [extras/](extras/) are strictly opt-in.

---

## Gallery

### 1. Split Login Console (Light / Dark)

| Light Mode | Dark Mode |
| :---: | :---: |
| ![Login Light](docs/images/login-light.png) | ![Login Dark](docs/images/login-dark.png) |

### 2. Overview Dashboard (Light / Dark)

| Light Mode | Dark Mode |
| :---: | :---: |
| ![Overview Light](docs/images/overview-light.png) | ![Overview Dark](docs/images/overview-dark.png) |

### 3. WAN Quick Setup, Wireless & Global Modals

| WAN Quick Setup (Light) | WAN Quick Setup (Dark) |
| :---: | :---: |
| ![WAN Wizard Light](docs/images/wan-wizard-light.png) | ![WAN Wizard Dark](docs/images/wan-wizard-dark.png) |

| Wireless Management | Unified 3-Part Modal |
| :---: | :---: |
| ![Wireless Light](docs/images/wireless-light.png) | ![Modals Demo](docs/images/modals-demo.png) |

### 4. Monitoring, Diagnostics, System & Mobile (390px)

| Realtime Bandwidth | Routing Status (Dark) |
| :---: | :---: |
| ![Realtime Bandwidth](docs/images/realtime-bandwidth.png) | ![Routing Status](docs/images/routing-status.png) |

| Network Diagnostics | System Settings |
| :---: | :---: |
| ![Network Diagnostics](docs/images/network-diagnostics.png) | ![System Settings](docs/images/system-settings.png) |

| Mobile Overview (Light) | Mobile Overview (Dark) | Mobile L3 Tunnel (Dark) |
| :---: | :---: | :---: |
| <img src="docs/images/mobile-overview-light.png" alt="Mobile Overview Light" width="260" /> | <img src="docs/images/mobile-overview-dark.png" alt="Mobile Overview Dark" width="260" /> | <img src="docs/images/mobile-l3-dark.png" alt="Mobile L3 Dark" width="260" /> |

---

## Installation

`luci-theme-qinglan` is architecture-independent (`all` / `noarch`) and only depends on `luci-base`. Prebuilt packages for both **OpenWrt 25.12+ (`.apk`)** and **OpenWrt 24.10 / 23.05 (`.ipk`)** are published on [GitHub Releases](https://github.com/ywachao/openwrt_luci_ui/releases).

### Option A: OpenWrt 25.12+ (`apk`)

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

### Option B: OpenWrt 24.10 / 23.05 / ImmortalWrt (`opkg`)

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

### Option C: Build from Source with OpenWrt SDK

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

### Activate Theme

1. Open LuCI and navigate to **System → System → Language and Style**.
2. Select **Qinglan** in the **Design** dropdown and click **Save & Apply**.
3. Uninstalling Qinglan while active automatically falls back to another installed theme (`Argon` or `Bootstrap`) so LuCI will never blank out.

---

## Optional Gateway Services (`extras/`)

The theme itself installs **zero backend services**. If you want the companion home-gateway tools shown in the gallery, each service in [extras/](extras/) can be installed independently:

| Service | Description | Docs |
| --- | --- | --- |
| **L3 Transparent Tunnel** | Per-device 3-state routing (**OpenClash / L3 Tunnel / Pure Direct**), WireGuard + sing-box, hard kill-switch, and `:5354` pure direct DNS | [extras/l3-tunnel/](extras/l3-tunnel/) |
| **Protected SSH (`ssh-guard`)** | Fail-closed direct-bypass guard for up to 256 public IPv4 targets with atomic reload and optional macOS PF sync | [extras/ssh-guard/](extras/ssh-guard/) |
| **App Control · OAF (OpenClash edition)** | OpenAppFilter v7.0.2 patches for OpenClash/Mihomo shared quota, VLAN/MAC fixes, and LuCI scroll fixes | [extras/oaf-openclash/](extras/oaf-openclash/) |
| **Strict Proxy Follow (`strict-follow`)** | Automatic subscription follow and fail-closed guard for isolated strict-proxy Wi-Fi/VLAN segments | [extras/strict-follow/](extras/strict-follow/) |

---

## Credits & License

- Derived from [jerrykuku/luci-theme-argon](https://github.com/jerrykuku/luci-theme-argon) (v3.1.4). Thanks to the original author and the OpenWrt community!
- Core theme & derivatives: [Apache-2.0](root/usr/share/licenses/luci-theme-qinglan/Apache-2.0.txt) & [GPL-2.0-or-later](root/usr/share/licenses/luci-theme-qinglan/GPL-2.0.txt) (full index in [LICENSE.md](LICENSE.md) & [NOTICE](root/usr/share/licenses/luci-theme-qinglan/NOTICE)).
- Icons: [Lucide](https://lucide.dev/) / Feather (ISC / MIT). Fonts: [Geist](root/usr/share/licenses/luci-theme-qinglan/OFL-Geist.txt) & [IBM Plex Mono](root/usr/share/licenses/luci-theme-qinglan/OFL-IBM-Plex-Mono.txt) (OFL-1.1).
