# Mac 手动 SSH 保护

此组件只在用户主动操作时管理 Mac 的受保护 SSH 目标。它保留原 `ssh-proxy.py`、`router-socks.json`、`~/.ssh/config` 及用户名、端口、私钥设置；不开启定时同步，不主动向路由器报告本机状态。

## 当前设备升级

执行 `bash '/绝对路径/upgrade.command'`，在 sudo 提示时输入 Mac 登录密码。升级复用已经存在的 root 登记信息和目标快照，不需要再次提供路由器密码、订阅或 SOCKS 凭据。

安装器先确认现有 PF、白名单、SSH Include 与 root 目标快照一致，再备份源文件和配置。它停止并移走旧 `local.ssh-guard.sync` 与 `local.ssh-guard.client` 两个每 30 秒运行的任务，安装手动控制程序，实际验证开启／暂停开关，最后按用户当前在 HOME 的选择保持 **本机保护暂停**。家庭路由器防直连保护保持不变。

旧 `local.clash-verge.protected-targets` 开机任务改为只执行本地 `control.rb boot` 一次，恢复上次手动选择；没有 `StartInterval`、`StartCalendarInterval` 或 `KeepAlive`，不联网、不定时检查，也不根据 Wi-Fi 自动切换模式。重启会保留上次的开启或暂停选择。

此安装流程针对已经完成目标迁移和登记的当前设备；首次部署到其它 Mac 需要先准备一致的本地规则、名单和 root 目标快照。

## 四个本机操作入口

在访达中打开 `~/Applications/SSH 保护/`，双击：

- **开启SSH保护.command**：只用本机已保存的目标名单，立即加载独立 PF 拦截，并检查实际状态。离线可用。
- **暂停SSH保护.command**：只清空这组 SSH 目标所在的 PF anchor，保留其它系统防火墙规则；家庭路由器保护继续生效。
- **更新SSH目标名单.command**：主动连接家庭路由器下载名单一次，同步本机目标、SSH Include 及开启状态下的 PF。当前开启／暂停选择不改变。
- **查看SSH保护状态.command**：检查当前模式和实际 PF 规则，不联网。

操作需要 sudo 时，只在本机输入 Mac 登录密码。组件不保存密码，不增加免密 sudo 配置。入口使用固定 root 控制脚本路径；结果显示后按回车关闭窗口。

暂停时，家庭 HOME／HOME-STRICT 可以让 FinalShell 的普通 IPv4 连接交给路由器透明代理。终端 SSH 的 `ProxyCommand` 仍保留，`ssh -i` 私钥、用户名和端口照常使用。**离开家庭网络前请手动开启本机保护**；暂停状态不会在换 Wi-Fi 或重启后自动改变。

## 手动更新名单

在路由器页面新增、修改或删除目标，只会即时更新路由器。要把变化应用到这台 Mac，连接 HOME 后主动运行“更新SSH目标名单”。新增目标尚未手动更新前，不能假定本机 PF 已经保护它。

手动更新使用强制 SPKI pin 的 HTTPS，只读取 `https://192.168.1.1:19443/cgi-bin/ssh-guard-sync`。自签证书例外始终与正确 pin 配对，Bearer token 从 stdin 传给 curl，不进入进程参数。不会向路由器 POST 本机状态。路由器无法从本页面判断 Mac 当前是否开启保护。

开启模式下，先把新旧目标并集加入 PF，再更新用户的白名单和 SSH Include，最后收敛旧阻断。暂停模式下，只更新保存的名单与 SSH Include，保持独立 anchor 为空。网络错误、证书不匹配、无效或回退的版本不会清空原名单或意外解除现有保护。

目标仅支持 0～256 个独立公网 IPv4，不支持域名、IPv6、CIDR 或私网地址。旧 `clash-targets add/sync` 不是新的权威入口，请通过路由器管理页维护名单，再主动同步到 Mac。

## 状态、备份和卸载

root 安装目录为 `/Library/Application Support/SSHGuard`，登记 token 与内部状态 root `0600`，脚本 root `0755`。暂停／开启选择保存在 root 私有 `manual-state.json`。公开的安装验证记录 `public/<uid>/manual-install-check.json` 不包含目标 IP 或 token，记录开关验证、旧任务移除和单次开机任务检查。

安装备份在 root 私有 `backups/install-*`，其中包括旧脚本、登记信息、PF 规则、名单、SSH Include 与旧任务 plist。旧入口覆盖前备份到 `~/.config/clash-protected-targets/backups/ssh-guard-controls-*`。

本地终端也可运行 `sudo /usr/bin/ruby '/Library/Application Support/SSHGuard/control.rb' resume`，将末尾动作换为 `pause`、`sync` 或 `status`。不应使用 `pfctl -d` 关闭整个系统 PF。

卸载时应明确保留还是解除最后的本机 SSH 拦截，不能把删除控制程序当成暂停方法。旧 PF helper 和备份仍保留，但不再由旧的周期任务调用。

离线开发验证：`ruby tests/test_sync.rb`、`ruby tests/test_manual.rb`、`ruby tests/test_install_controls.rb`。这些测试仅操作临时目录和模拟命令，不更改实际 PF、launchd 或网络。
