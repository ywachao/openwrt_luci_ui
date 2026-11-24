# 青岚 · Qinglan

青岚是面向 OpenWrt 25.12 的独立 LuCI 主题，衍生自 Argon 3.1.4。主题自带登录界面、菜单、字体、图标和页面样式，依赖 `luci-base`。版本以 [Makefile](Makefile) 中的 `PKG_VERSION` 和 `PKG_RELEASE` 为准。

![青岚浅色模式下的无线信道分析，显示两个无线频段和三个示例网络](docs/images/channel-desktop.png)

截图来自隔离测试环境，使用模拟无线网络。[查看手机深色模式](docs/images/channel-mobile-dark.png)

## 安装 r16

已在 GL-MT6000 的 OpenWrt 25.12.6 上验证。安装包架构为 `noarch`，需要 LuCI 和 APK 包管理器。其他固件版本需单独验证。

从 [GitHub Releases](https://github.com/ywachao/openwrt_luci_ui/releases/tag/v1.0.0-r16) 下载 APK 和同名的 `.sha256` 文件。也可以在路由器上执行以下命令。最后一步允许安装这个项目提供的未签名 APK。

```sh
cd /tmp || exit 1
pkg=luci-theme-qinglan-1.0.0-r16.apk
base=https://github.com/ywachao/openwrt_luci_ui/releases/download/v1.0.0-r16
wget -O "$pkg" "$base/$pkg" &&
  wget -O "$pkg.sha256" "$base/$pkg.sha256" &&
  sha256sum -c "$pkg.sha256" &&
  apk add --allow-untrusted "./$pkg"
```

安装后，在 LuCI 的「系统 → 系统 → 语言和界面」选择 **Qinglan**，保存并应用。同一处也可以切回已安装的 Argon 或 Bootstrap。升级固件前可先切到 Bootstrap，升级后再安装匹配的青岚版本。

## 从源码构建

使用与目标固件匹配的 OpenWrt SDK。以 OpenWrt 25.12.6 为例，先在青岚源码目录记录路径，再进入已解压的 SDK 根目录执行：

```sh
theme_src="$(pwd -P)"
cd /path/to/openwrt-sdk
./scripts/feeds update -a
./scripts/feeds install -a
ln -s "$theme_src" package/luci-theme-qinglan
make menuconfig
```

在 `LuCI → Themes` 将 `luci-theme-qinglan` 选为模块（M），保存后编译：

```sh
make package/luci-theme-qinglan/compile V=s
find bin/packages -name 'luci-theme-qinglan-*.apk'
```

产物架构为 `noarch`。将自己构建并核对校验值的 APK 复制到路由器。对于未签名的本地构建，可用 `apk add --allow-untrusted /tmp/<完整安装包文件名>` 安装。在「系统 → 系统 → 语言和界面」选用 Qinglan。安装会登记可选主题；卸载正在使用的青岚时，卸载脚本会选取仍安装且具有页面模板的主题。

## 界面和插件

青岚读取当前账号的 LuCI 权限菜单，生成可搜索的侧栏并在当前浏览器标签页记住菜单位置。路由状态按协议族展示默认出口、路由、邻居和规则，防火墙状态可按链查看规则。带宽页显示对应网卡，进程与日志支持页内查找，状态概览中的「完整详情与操作」保留 LuCI 原有控件。

表单统一输入、选择、开关、按钮、焦点与校验反馈。原生节点处理键盘操作与值提交。登录、权限校验、配置保存和接口调用由 LuCI 与对应插件负责。「应用与服务」按安装情况收录 OpenClash、OAF 等入口，插件的独立控制面板由插件提供。需要 SQM 简体中文界面时，可从对应固件的软件源安装可选的 `luci-i18n-sqm-zh-cn`。

## 源码和预览测试

- [页面模板](ucode/template/themes/qinglan/) 提供登录页和后台外框。
- [主题资源](htdocs/luci-static/qinglan/) 包含导航、页面布局、公共控件、字体和图标。
- [LuCI 模块](htdocs/luci-static/resources/) 提供原生小组件的主题适配。

离线预览是独立的可选测试资产，构建及安装主题只需要本目录。拥有完整的配套预览目录（含 `index.html`、`packages.html` 和附属资源）后，在已能加载 Playwright 且有 Chromium 的环境中运行表单布局测试：

```sh
QINGLAN_PREVIEW_DIR=/path/to/preview node tests/control-groups.cjs
```

如需使用已有 Chromium 可执行文件，可通过 `QINGLAN_CHROMIUM` 指定其路径。

## 来源和许可

源码、第三方组件及素材的许可见[仓库许可证索引](LICENSE.md)。Argon 衍生组件、字体与图标的来源见 [NOTICE](root/usr/share/licenses/luci-theme-qinglan/NOTICE)。

- [Apache 2.0](root/usr/share/licenses/luci-theme-qinglan/Apache-2.0.txt) 和 [GPL 2.0](root/usr/share/licenses/luci-theme-qinglan/GPL-2.0.txt) 对应各自标注的组件。
- Lucide 图标及其 Feather 来源的 ISC、MIT 许可见 [图标许可](htdocs/luci-static/qinglan/LUCIDE-LICENSE.txt)。
- 字体随包分发，许可见 [Geist](root/usr/share/licenses/luci-theme-qinglan/OFL-Geist.txt) 与 [IBM Plex Mono](root/usr/share/licenses/luci-theme-qinglan/OFL-IBM-Plex-Mono.txt) 的 SIL Open Font License。
