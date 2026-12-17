# 受保护 SSH 目标：路由器后端

此目录不包含用户节点、目标 IP 或订阅内容。运行时文件保存在路由器本机，默认 root:root 0600；状态目录 0700。

## 安装文件与依赖

将 `root/` 按目录复制到路由器。`usr/sbin/ssh-guard`、`usr/libexec/rpcd/luci.ssh_guard`、`etc/init.d/ssh-guard` 设置 0755；Ruby 源码 root:root 0644。还需要由安装流程提供的固定 helper：

```
/usr/lib/ssh-guard/refresh-node-endpoints
```

它必须在成功时原子写入 root:root 0600 `/etc/ssh-guard/node-endpoints.json`：

```json
{"schema":1,"ips":["8.8.4.4"],"generated_at":1}
```

其中 `ips` 是全部当前 HOME 节点入口解析结果和严格服务 pin IP。任一解析失败时退出非零；后端拒绝继续，不使用陈旧缓存。此例仅说明结构。

依赖 OpenWrt Ruby 3.4（json/yaml/ipaddr/tempfile/timeout/digest/securerandom/fileutils）、curl、uci、nft、现有 direct-guard、OpenClash、strict-proxy。无需额外 Ruby gem。需要 Mihomo 的 `PUT /configs` 接受 `payload` 内联 YAML。

初次安装由 root 执行 `ssh-guard bootstrap`，导入并核对 HOME overwrite、HOME runtime、strict 配置、strict settings、独立防火墙当前列表一致。必须先放宽现有 strict 生成器中“恰好三个目标”的限制为 0..256。bootstrap 不修改目标、网络、Wi-Fi、DNS 或代理服务。

## RPC / CLI

rpcd exec 对象为 `luci.ssh_guard`：

* `status {}`：返回 `schema,version,targets,job,health,client`。
* `apply {"payload":"JSON string"}`：JSON 内容为 `base_version,targets,confirm_removals`。

新项目 `id` 省略或空字符串，由服务器生成。现有项目必须保留原 id。目标仅支持单个公网 IPv4、所有端口；最多 256 项。删除或修改旧 IP 时必须显式 `confirm_removals:true`。用户备注最多 64 个 Unicode 字符，禁止控制/格式字符。

状态示例：

```json
{"version":1,"targets":[],"job":{"state":"success","stage":"complete"},"health":{"firewall":true,"home":true,"strict":true},"client":{"version":1,"pf_version":1,"ssh_version":1,"last_seen":1,"state":"synced"}}
```

`client` 读取 `/etc/ssh-guard/client-status.json` 的上述版本和时间字段；不提供该文件、超过 180 秒无 ACK、版本不一致时明确显示 unknown/offline/pending。后端不会凭路由器成功就宣称 Mac 同步成功。

管理员 CLI：`ssh-guard status`、`ssh-guard bootstrap`、`ssh-guard recover`。`ssh-guard apply` 从 stdin 读与 RPC 相同的内层 payload。`worker <id>` 仅供自身后台工作进程调用，不暴露为 RPC。

## 事务行为

1. 串行检查版本，核对现有配置和已运行的 core，刷新节点入口并拒绝与目标冲突。
2. root 私有恢复目录保存原文件；只生成候选 SSH 规则，先通过两份 core 的 `-t`。
3. 将独立防火墙设为新旧目标 union。此前失败遗留的额外保护也保留。
4. 只替换 HOME 的 SSH IP-CIDR 与对应 REJECT 规则，并热加载；其它 YAML 值（包括 Claude 外国 DoH）保留。
5. 只替换 strict 的 `protected_cidrs` 和 STRICT_SSH IP-CIDR 规则，并热加载；core UID、能力、独立 guard 和节点出口不改。
6. 核对 API 中生效规则和进程 PID，先发布已被 union 保护的 `applied.json` 新版本，再收敛防火墙到新目标。

发布新版本前失败时恢复旧代理文件和生效配置，保持 union 防火墙，应用版本不前进。发布是不可逆提交点：Mac 可能已经读取新版本，后续不能恢复旧 registry 或旧 core 配置。提交后如果旧拦截清理失败，保留 union、保持新版本与两份新 core 配置，返回 `success` 加 `cleanup_pending:true`；后续 recover/应用只前进清理，不能版本回退。恢复也会识别“applied 已公开、journal 尚未标 committed”的掉电边界。

发布前恢复失败时保留 active journal，拒绝下次变更；页面显示固定错误。掉电后 `init.d/ssh-guard` 恢复未完成事务；若后台进程中断，下一次 apply 也先尝试恢复。部署时追加固定维护计划 `*/5 * * * * /usr/sbin/ssh-guard recover >/dev/null 2>&1`，用于重试提交后旧拦截清理。所有失败输出仅含预定义错误，不输出解析片段、curl 响应、凭据、路径或命令 stderr。

整个变更按固定顺序持有 `ssh-guard.lock`、`claude-guard-update.lock`、`strict-proxy-update.lock`、`/tmp/lock/openclash_subs.lock`。不在调用 direct-guard 时外部持有它自身的锁。UCI 写入使用私有 `-t` savedir，并在前后拒绝已有 global staged changes，避免顺带提交 LuCI 未应用内容。HOME 文件写入前检查快照 hash，并在提交前核对 PID。OpenClash 自带订阅锁会 unlink 自己的锁文件，无法仅靠第三方 `flock` 保证串行；部署者应避免在应用目标的短窗口手动更新/切换订阅。并发变更触发核对失败时保持防火墙阻断，不能降为直连。

本插件不修改订阅源、无线、网络、DHCP、全局 DNS 或其它 firewall 区域；不停止或重启任一代理 core。控制器凭据从私有配置读取，经 curl stdin 配置输入；含完整 YAML 的请求体仅通过 0600 临时文件传给 curl，不出现在命令行。

`/etc/ssh-guard/transactions/` 包含配置恢复副本及可能的凭据，不能公开或打包进安装包。当前实现保留恢复历史，管理员定期清理已提交/已恢复任务目录即可，必须保留当前 active journal 对应目录。

## 离线测试

```
/opt/homebrew/opt/ruby/bin/ruby backend/tests/test_backend.rb
```

测试只使用离线虚构配置，不连接目标或路由器。覆盖新增、删除与空列表、字段保留、规则/防火墙先后关系、strict 失败回滚、配置版本发布写失败、节点碰撞、恶意输入、版本冲突、journal 恢复和路径注入拒绝。
