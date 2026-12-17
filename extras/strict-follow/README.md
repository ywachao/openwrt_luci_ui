# 严格代理联动 (`strict-follow`)

面向需要在家庭网络中额外划分「严格代理专用无线 / 隔离网段」的高级用户，本可选服务提供：

- **独立严格代理核心与 Fail-Closed 守护**：专用出口实例与独立防火墙阻断链，代理核心未就绪或切换失败时严格阻断直连漏出。
- **OpenClash 订阅自动跟随**：在主网络切换订阅源或主选节点后，通过事务化状态机自动捕获、校验、热构建并探活严格代理配置，保持角色出口一致。
- **只读状态监控页（`admin/services/strict_follow`）**：自动脱敏隐藏 IP/URL/UUID 等敏感节点名，以青岚视觉风格展示联动状态、主节点与严格出口映射及各角色分工。

## 目录结构

- [luci/controller/strict_follow.lua](luci/controller/strict_follow.lua)：LuCI 控制器（仅当 `/usr/share/strict-proxy/follow-state.rb` 存在时注册菜单，默认只读 GET 状态接口）。
- [luci/view/strict_follow.htm](luci/view/strict_follow.htm)：LuCI 状态仪表页视图模板。
- [scripts/](scripts/)：订阅跟随状态机（`follow-state.rb`、`follow-selection.rb`、`follow-probe.rb`）、配置与防火墙构建器（`build-config.rb`、`build-guard.rb`、`prepare-settings.rb`）以及 procd 启动脚本（`strict-proxy.init`、`strict-guard.init`、`strict-proxy-follow`、`strict-proxy-update`）。

## 可选安装概览

1. 安装依赖：`ruby`（含 `json` / `yaml` / `ipaddr` / `timeout` 等标准库）、`nftables`、`curl` 以及已配置的 OpenClash。
2. 将 `scripts/` 中的 Ruby 模块放入 `/usr/share/strict-proxy/`，将 `strict-proxy.init` / `strict-guard.init` 放入 `/etc/init.d/`，将 `strict-proxy-follow` / `strict-proxy-update` 放入 `/usr/sbin/` 并赋予 `0755` 权限。
3. 将 `luci/controller/strict_follow.lua` 放入 `/usr/lib/lua/luci/controller/strict_follow.lua`，将 `luci/view/strict_follow.htm` 放入 `/usr/lib/lua/luci/view/strict_follow.htm`（需具备 LuCI Lua 兼容层）。
4. 在本地配置独立隔离网段、严格无线接口及本地私有密钥（切勿写入公开仓库），启用 `strict-guard` 与 `strict-proxy` 服务后刷新 LuCI，即可在 **应用与服务 → 严格代理联动** 查看实时联动状态。
