#!/bin/bash
set -euo pipefail
SSH_GUARD_SOURCE_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
printf '%s\n' '升级为纯手动 SSH 保护：移除两个自动同步任务，安装并验证本机开关。'
printf '%s\n' '升级验证结束后，本机保护保持暂停；家庭路由器保护不变。'
printf '%s\n' 'sudo 提示请输入 Mac 登录密码；无需路由器密码，不保存密码。'
exec /usr/bin/sudo /usr/bin/ruby "$SSH_GUARD_SOURCE_DIR/install.rb" --installed
