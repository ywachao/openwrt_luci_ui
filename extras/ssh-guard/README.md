# 受保护 SSH 目标 (`ssh-guard` / `luci-app-ssh-guard`)

面向 OpenWrt + OpenClash 环境的独立公网 IPv4 防直连插件，用于集中管理最多 **256 个公网 IPv4 目标**（保护全部 TCP 端口），并支持事务化热更新与可选 macOS 本机 PF 防护客户端。

## 目录结构

- [frontend/](frontend/)：LuCI 前端界面（`admin/services/ssh_guard`）、最小权限 RPC ACL、菜单定义与 OpenWrt SDK `Makefile`。
- [backend/](backend/)：路由器端事务校验、防直连同步、`luci.ssh_guard` rpcd 执行后端与详细架构文档（见 [backend/README.md](backend/README.md)）。
- [mac/](mac/)：可选 macOS 本机 PF 规则手动开关、按需拉取名单与安装脚本（见 [mac/README.md](mac/README.md)）。

## 核心特性

- **先保后切事务机制**：变更目标时按版本串行执行——先将独立防火墙扩展为新旧目标并集，再通过核心配置校验（`-t`）并热加载代理规则，核对生效 PID 与规则后发布新版本，最后才收敛旧阻断。
- **失败不降级直连**：任何提交前异常自动回滚代理配置并保留并集防火墙阻断；掉电或进程中断可通过 `ssh-guard recover` 与开机启动脚本自动恢复。
- **严格输入与安全边界**：仅接受单个公网 IPv4，校验节点入口不冲突；控制器凭据经临时 `0600` 文件与标准输入传递，绝不出现在命令行或日志中。
- **配套 macOS 手动同步**：无常驻联网轮询任务，按需通过固定证书公钥的 HTTPS 拉取路由器已应用名单并更新本机 PF 规则。

## 可选安装方式

### 1. 编译安装 LuCI 前端（`luci-app-ssh-guard`）

将 `frontend/` 放入 OpenWrt SDK 的 `package/luci-app-ssh-guard/`，编译生成 `noarch` 安装包：

```sh
make package/luci-app-ssh-guard/compile V=s
```

### 2. 部署路由器后端

将 `backend/root/` 下文件按对应路径部署到路由器，设置可执行权限：

```sh
chmod 0755 /usr/sbin/ssh-guard /usr/libexec/rpcd/luci.ssh_guard /etc/init.d/ssh-guard
```

安装依赖（OpenWrt Ruby 标准库 + `curl` + `nftables`），按 [backend/README.md](backend/README.md) 提供 `/usr/lib/ssh-guard/refresh-node-endpoints` 后，由 root 执行初始化：

```sh
ssh-guard bootstrap
/etc/init.d/ssh-guard enable
/etc/init.d/rpcd restart
```

> [!NOTE]
> 运行时生成的 `/etc/ssh-guard/` 登记表、Token、事务恢复目录及 macOS `enrollment.json` 均属于私密运行数据，请妥善保存在本地，切勿提交到公开仓库。
