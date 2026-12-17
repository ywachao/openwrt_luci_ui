#!/bin/bash
set -euo pipefail
SSH_GUARD_SOURCE_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
if [[ ! -f "$SSH_GUARD_SOURCE_DIR/enrollment.json" ]]; then
  printf '%s\n' '缺少本机 enrollment.json。请先完成路由器同步服务登记，不要在聊天中粘贴令牌。' >&2
  exit 1
fi
printf '%s\n' '即将安装已准备好的纯手动 SSH 保护组件并验证开关，结束后本机保护暂停。'
printf '%s\n' 'sudo 提示请输入本机 Mac 登录密码，输入时不会显示。'
exec /usr/bin/sudo /usr/bin/ruby "$SSH_GUARD_SOURCE_DIR/install.rb" "$SSH_GUARD_SOURCE_DIR/enrollment.json"
