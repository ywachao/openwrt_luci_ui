# 受保护 SSH 目标 · LuCI 页面

源码使用 OpenWrt 25.12 的 LuCI JavaScript view、rpc 和 poll 模块，无外部资源。安装后位于“服务 → 受保护 SSH 目标”，可使用 Argon 或其它标准 LuCI 主题。

页面路径保持 `admin/services/ssh_guard`，加载的模块为 `www/luci-static/resources/view/services/ssh_guard_v4.js`。使用版本化模块文件名可避免浏览器沿用旧缓存。首次安装新增 ACL 后，已有 LuCI 会话可能需要退出并重新登录才能显示菜单。

依赖后端软件包 `ssh-guard` 提供 ubus 对象 `luci.ssh_guard`，本目录不是脱离后端单独运行的演示。ACL 只授予 `status` 读取与 `apply` 写入，不授予任意文件、命令或 UCI 权限。

## SDK 打包

将本目录放到 SDK 的 `package/luci-app-ssh-guard/`，同时加入后端 `ssh-guard` 软件包，选择相应软件包后运行：

```sh
make package/luci-app-ssh-guard/compile V=s
```

`PKGARCH:=all`，前端仅安装静态 JS、样式表、菜单及 ACL。实际部署由父目录的部署流程同时安装后端、进行配置备份并验证保护。

## 界面约定

- 单项使用可选名称（最多 64 个字符）、单个公网 IPv4，最多 256 项；后台再次执行权威校验。新增目标的 ID 由后台生成，前端仅使用临时草稿编号。
- 页面编辑仅影响草稿，“保存并应用”才提交。
- 删除和替换原 IP 均在提交前确认解除 HOME 保护。
- 提交包含已读取的版本号，版本冲突时保留草稿并提示重新读取。
- 每 3 秒读取状态；后台更新不会覆盖尚未提交的草稿。
- 异步任务仅在状态成功且目标列表与请求匹配时结束页面等待。
- 防火墙、HOME、HOME-STRICT 和 Mac 同步分开显示；缺少字段显示未知。
- 当前部署采用本机手动模式：后端返回 `mode:manual,state:manual` 时，只说明路由器不监测 Mac；页面不显示最近报告、离线过期或“已同步”保护状态。Mac 本机需手动开启、暂停和更新名单。
- 手动模式由路由器私有 `/etc/ssh-guard/client-mode.json` 的 `{"schema":1,"mode":"manual"}` 启用，优先于任何旧客户端报告。该标志不是客户端可写或可远程控制的字段。
- 仅在旧自动模式兼容分支中：Mac 当前版本、PF 版本、SSH 版本均匹配，且 3 分钟内收到正常报告，才显示 Mac 已同步。
- 旧自动模式的暂停兼容分支中，只在近期收到合法 `paused` 报告时显示黄色暂停提示；SSH 配置同步单独显示。过期报告显示离线／未知，不能误报保护开启或当前仍暂停。
- 页面没有远程暂停／恢复 RPC；本机控制需在 Mac 上操作，名单同步令牌不能关闭本机保护或修改路由器目标。
- 所有目标和服务消息均通过 DOM 文本节点渲染，不拼接用户 HTML。
