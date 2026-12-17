#!/usr/bin/ruby
# frozen_string_literal: true

require_relative 'common'
require_relative 'root-sync'
require_relative 'manual'

module SSHGuardControl
  module_function

  def resume_locked(config, synchronize: false)
    SSHGuardManual.resume_locked(config, synchronize: synchronize)
  end

  def pause_locked(config)
    SSHGuardManual.pause_locked(config)
  end

  def authorize_owner!(config)
    uid = Integer(ENV.fetch('SUDO_UID', ''), 10)
    SSHGuard.fail!('owner_sudo_required') unless uid == config.fetch('uid')
  rescue ArgumentError
    SSHGuard.fail!('owner_sudo_required')
  end

  def main
    SSHGuard.fail!('root_required') unless Process.euid.zero?
    SSHGuard.fail!('usage') unless ARGV.length == 1 && %w[pause resume status sync boot].include?(ARGV[0])
    config = SSHGuardRoot.configuration
    action = ARGV.fetch(0)
    authorize_owner!(config) if %w[pause resume sync].include?(action)
    status = SSHGuardManual.with_lock do
      case action
      when 'pause' then SSHGuardManual.pause_locked(config)
      when 'resume' then SSHGuardManual.resume_locked(config)
      when 'sync' then SSHGuardManual.sync_locked(config)
      when 'boot' then SSHGuardManual.boot_locked(config)
      else SSHGuardManual.status_locked(config)
      end
    end
    puts JSON.generate(status)
    puts "本地名单快照版本：#{status.fetch('snapshot_version')}；当前已知版本：#{status.fetch('version')}。" if action != 'boot'
    puts '本机名单已按本次手动请求更新。' if action == 'sync'
    case status.fetch('state')
    when 'paused'
      puts '本机 SSH 防直连规则已暂停；路由器保护保持不变。重启后仍保留此手动选择。'
    when 'active'
      puts '本机 SSH 防直连保护已开启并完成校验；未启动定时同步。'
    else
      warn '本机保护状态未通过校验，请勿据此判断防直连已生效。'
      exit 1
    end
  end
end

if $PROGRAM_NAME == __FILE__
  begin
    SSHGuardControl.main
  rescue StandardError => error
    warn "SSH Guard 操作未完成（#{SSHGuard.safe_error(error)}）。未关闭系统 PF。"
    exit 1
  end
end
