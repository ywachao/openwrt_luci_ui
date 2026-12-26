# Changelog

All notable changes to **Qinglan Theme (`luci-theme-qinglan`)** are documented in this file.

## [2.1.0-r1] - 2026-12-27

### Added
- **Centered Command Palette (`Cmd/Ctrl + K`)**: Upgraded `Cmd/Ctrl + K` (plus a compact topbar trigger pill) into a centered frosted-glass command palette with full keyboard navigation (`↑↓ ↵ ESC`), fuzzy search across all LuCI pages, and instant quick actions (switch Light/Dark/System theme, copy current WAN IPv4 from any page, log out) with subtle toast feedback.
- **GitHub Pages Interactive Live Demo**: Added a zero-dependency, RFC 5737 sanitized interactive multi-page sandbox (`docs/demo/index.html`) and automated GitHub Pages workflow (`.github/workflows/pages.yml`) showcasing Overview, L3 3-state switching, WAN Quick Setup, Split Login, Unified 3-Part Modal, Bilingual switching, Dark/Light mode, and the `Cmd/Ctrl + K` Command Palette.
- **One-Click WAN Redial / IP Renewal**: Added a protocol-aware reconnect button (`Redial WAN` for PPPoE / `Renew IP` for DHCP, auto-hidden on Static IP) to both the Overview Hero card and the WAN Quick Setup wizard, with automatic logical WAN interface discovery and live IP polling.
- **Universal Third-Party Plugin Fusion**: Expanded `plugin-layout.css` and `header.ut` to harmonize all `admin/services/*`, `admin/vpn/*`, `admin/nas/*`, and `admin/docker/*` pages automatically via non-invasive CSS tokens, plus dedicated sidebar icons, search aliases, and overview metadata for PassWall / PassWall 2, HomeProxy, Nikki / Mihomo, AdGuard Home, SmartDNS, Tailscale, ZeroTier, Lucky, DDNS / DDNS-Go, DockerMan, ttyd, Samba4, and iStore.
- **Full Bilingual UI & Documentation**: Added English UI localization to the split login console (`sysauth.ut`), Overview dashboard (`overview.js`), and WAN Quick Setup wizard (`wan-wizard.js`), alongside a dedicated [README_EN.md](README_EN.md).
- **Automated Dual-Format CI/CD**: Added GitHub Actions workflow (`.github/workflows/build-release.yml`) for JS/JSON/Shell syntax checks and automated builds of both **OpenWrt 25.12 `.apk`** and **OpenWrt 24.10 `.ipk`** (`noarch` / `all`) packages with `.sha256` checksums.

### Fixed
- **Mobile Horizontal Scroll & Right-Side Action Column Accessibility**:
  - Fixed OAF **上网控制 (`mac_filter/rules`)** and **应用过滤 (`app_filter/rules`)** where `.cbi-section.cbi-tblsection { overflow: hidden }` clipped the right-side `.rule-actions` column on mobile viewports; enabled touch-friendly horizontal scrolling on `.rules-list`, OAF `app_record` (overriding `table-layout: fixed` collision on `<900px`), `feature` tables, and `#add-rule-modal` time-rule rows.
  - Replaced `overflow: hidden` traps on mobile (`<= 820px`) with touch-friendly horizontal scrolling across OpenClash tables, all third-party LuCI plugin sections (`admin/services/*`, `admin/vpn/*`, `admin/nas/*`, `admin/docker/*`), native Interfaces/Devices/Static Routes/Packages/Firewall/Admin tables, and Realtime Connections (`.qw-conn-table`).
  - Added mobile responsive stacking for Wireless Clients (`.qlw-client-row`) and Network Global Options (`#cbi-network-globals .cbi-value`) so right-side buttons and controls stay reachable on narrow screens.

### Improved
- **Hide Redundant Argon Config Menu**: Automatically hides `luci-app-argon-config` (`admin/system/argon*`) entries from Qinglan's sidebar and Command Palette while Qinglan is the active theme (switching back to Argon still preserves it untouched).
- **Clean General-Purpose Overview**: Removed personal hardware/service assumptions from `overview.js` and `overview.css`:
  - Routers without the optional L3 Tunnel backend now show a live **Wireless & Gateway** summary card and **Realtime Bandwidth** header button instead of inactive L3 entries.
  - Routers without third-party plugins display real built-in **Quick Shortcuts** instead of static placeholder links.
  - Removed hardcoded GL-MT6000 model/6-port fallbacks; physical Ethernet port grids now use responsive `auto-fit` columns and gracefully collapse when hardware port telemetry or Wi-Fi radios are absent (e.g., x86 soft routers).

## [2.0.0-r1] - 2026-12-18

### Added
- Complete v2.0 architectural redesign (`docs/UI-SPEC.md`): warm mineral light (`#f6f7f4`) & deep pine dark (`#121b19`) palettes, 1px hairline surfaces, strict 20px vertical rhythm, and Geist + IBM Plex Mono tabular typography.
- Split login console with live device specs and instant theme toggle.
- Native Overview dashboard with deep-pine WAN Hero card, physical port status, Wi-Fi overview, auto-discovered services, and expandable native LuCI details drawer.
- Built-in WAN Quick Setup wizard (PPPoE / DHCP / Static IP) writing directly to native UCI `network.wan`.
- Unified 3-part LuCI modal dialog layout and `/` / `Cmd+K` searchable sidebar.
- Optional, decoupled `extras/` suite (`l3-tunnel`, `ssh-guard`, `oaf-openclash`, `strict-follow`).
- OpenWrt buildroot signature in `Makefile` for direct SDK discovery.

## [1.0.0-r18] - 2026-11-26

### Added
- Initial public release of `luci-theme-qinglan` with L3 tunnel view, three-state direct bypass management, and OpenWrt 25.12 LuCI theme packaging.
