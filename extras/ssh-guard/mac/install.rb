#!/usr/bin/ruby
# frozen_string_literal: true

require_relative 'common'
require_relative 'root-sync'
require_relative 'control'
require 'securerandom'
require 'digest'

module SSHGuardInstall
  CONTROL_WRAPPERS = %w[开启SSH保护.command 暂停SSH保护.command 更新SSH目标名单.command 查看SSH保护状态.command].freeze
  OBSOLETE_WRAPPERS = %w[暂停SSH拦截.command 恢复SSH拦截.command].freeze
  BOOT_LABEL = 'local.clash-verge.protected-targets'
  module_function

  def user_file(path, user, maximum: SSHGuard::MAX_JSON)
    File.open(path, File::RDONLY | File::NOFOLLOW) do |file|
      stat = file.stat
      SSHGuard.fail!('unsafe_install_source') unless stat.file? && stat.uid == user.uid && (stat.mode & 0o022).zero? && stat.nlink == 1 && stat.size <= maximum
      file.read
    end
  end

  def make_root_directory(path, mode: 0o755)
    SSHGuard.secure_directory(path, mode: mode, create: true)
  end

  def run_command_as_user(user, *args)
    pid = fork do
      Process.groups = [user.gid]
      Process::GID.change_privilege(user.gid)
      Process::UID.change_privilege(user.uid)
      ENV['HOME'] = user.dir
      ENV['USER'] = user.name
      ENV['LOGNAME'] = user.name
      ENV['PATH'] = '/usr/bin:/bin:/usr/sbin:/sbin'
      STDOUT.reopen(File::NULL, 'w')
      STDERR.reopen(File::NULL, 'w')
      exec(*args)
    end
    _pid, status = Process.wait2(pid)
    SSHGuard.fail!('unprivileged_install_failed') unless status.success?
  end

  def user_directory(path, user)
    Dir.mkdir(path, 0o700) unless File.exist?(path)
    stat = File.lstat(path)
    SSHGuard.fail!('unsafe_controls_directory') unless stat.directory? && stat.uid == user.uid && (stat.mode & 0o022).zero?
  end

  def write_control_wrappers(user, contents)
    SSHGuard.fail!('wrong_controls_user') unless Process.uid == user.uid && Process.euid == user.uid
    applications = File.join(user.dir, 'Applications')
    controls = File.join(applications, 'SSH 保护')
    user_directory(user.dir, user)
    user_directory(applications, user)
    user_directory(controls, user)
    backups = File.join(user.dir, '.config/clash-protected-targets/backups')
    user_directory(backups, user)
    backup = File.join(backups, "ssh-guard-controls-#{Time.now.to_i}-#{SecureRandom.hex(4)}")
    user_directory(backup, user)
    contents.each do |name, bytes|
      SSHGuard.fail!('invalid_controls_name') unless CONTROL_WRAPPERS.include?(name)
      path = File.join(controls, name)
      if File.exist?(path) || File.symlink?(path)
        previous = user_file(path, user, maximum: 16_384)
        SSHGuard.atomic_write(File.join(backup, name), previous, mode: 0o600, uid: user.uid, gid: user.gid)
      end
      SSHGuard.atomic_write(path, bytes, mode: 0o755, uid: user.uid, gid: user.gid)
    end
    OBSOLETE_WRAPPERS.each do |name|
      path = File.join(controls, name)
      next unless File.exist?(path) || File.symlink?(path)
      previous = user_file(path, user, maximum: 16_384)
      SSHGuard.atomic_write(File.join(backup, name), previous, mode: 0o600, uid: user.uid, gid: user.gid)
      File.unlink(path)
    end
  end

  def install_control_wrappers(user, contents)
    # User-owned shortcuts are written only after dropping root privileges.
    # Their privileged target remains the fixed, root-owned control.rb.
    pid = fork do
      begin
        Process.groups = [user.gid]
        Process::GID.change_privilege(user.gid)
        Process::UID.change_privilege(user.uid)
        ENV['HOME'] = user.dir
        write_control_wrappers(user, contents)
        exit! 0
      rescue StandardError
        exit! 1
      end
    end
    _pid, status = Process.wait2(pid)
    SSHGuard.fail!('controls_install_failed') unless status.success?
  end

  def initial_alignment(config)
    user = SSHGuard.account(config.fetch('uid'))
    base = File.join(user.dir, '.config/clash-protected-targets')
    # Purely local preflight: installation never downloads or reports a state.
    applied = SSHGuard.manifest(JSON.parse(SSHGuardRoot.root_file(File.join(SSHGuard::ROOT, 'last-applied.json'))))
    wanted = applied.fetch('targets').map { |entry| entry.fetch('ip') }.sort
    targets = SSHGuard.addresses(user_file(File.join(base, 'targets.txt'), user)).sort
    ssh = SSHGuard.ssh_addresses(user_file(File.join(base, 'ssh.config'), user)).sort
    pf_order = SSHGuard.pf_addresses(SSHGuardRoot.root_file(SSHGuard::PF_RULES))
    SSHGuard.fail!('initial_target_lists_differ') unless [targets, ssh, pf_order.sort].all? { |list| list == wanted }
    user_file(File.join(base, 'ssh-proxy.py'), user)
    SSHGuard.fail!('missing_pf_launch_daemon') unless File.file?('/Library/LaunchDaemons/local.clash-verge.protected-targets.plist')
    SSHGuard.fail!('pf_not_active') unless SSHGuardRoot.pf_enabled? && SSHGuardRoot.anchor_hook_ready?
    live = SSHGuard.run('/sbin/pfctl', '-a', SSHGuard::PF_ANCHOR, '-sr').lines.map(&:strip)
    SSHGuard.fail!('unexpected_live_pf_rules') unless live == SSHGuard.pf_policy(pf_order).lines.map(&:strip)
    applied
  end

  def registered?(domain)
    _out, _err, result = Open3.capture3('/bin/launchctl', 'print', domain)
    result.success?
  end

  def stop_job(domain, user: nil)
    if registered?(domain)
      if user
        run_command_as_user(user, '/bin/launchctl', 'bootout', domain)
      else
        SSHGuard.run('/bin/launchctl', 'bootout', domain)
      end
    end
    SSHGuard.fail!('legacy_job_still_registered') if registered?(domain)
  end

  def remove_user_agent(user, path)
    pid = fork do
      begin
        Process.groups = [user.gid]
        Process::GID.change_privilege(user.gid)
        Process::UID.change_privilege(user.uid)
        parent = File.dirname(path)
        user_directory(parent, user)
        user_file(path, user)
        File.unlink(path)
        exit! 0
      rescue StandardError
        exit! 1
      end
    end
    _pid, result = Process.wait2(pid)
    SSHGuard.fail!('legacy_user_agent_removal_failed') unless result.success?
  end

  def retire_periodic_jobs(user, backup)
    root_path, user_path = periodic_paths(user)
    if File.exist?(root_path) || File.symlink?(root_path)
      SSHGuard.atomic_write(File.join(backup, 'previous-root-daemon.plist'), SSHGuardRoot.root_file(root_path), mode: 0o600, uid: 0, gid: 0)
    end
    if File.exist?(user_path) || File.symlink?(user_path)
      SSHGuard.atomic_write(File.join(backup, 'previous-user-agent.plist'), user_file(user_path, user), mode: 0o600, uid: 0, gid: 0)
    end
    stop_job("system/#{SSHGuard::ROOT_LABEL}")
    stop_job("gui/#{user.uid}/#{SSHGuard::USER_LABEL}", user: user)
    File.unlink(root_path) if File.exist?(root_path)
    remove_user_agent(user, user_path) if File.exist?(user_path)
    SSHGuard.fail!('legacy_periodic_plist_retained') if File.exist?(root_path) || File.exist?(user_path)
  end

  def periodic_paths(user)
    [File.join('/Library/LaunchDaemons', SSHGuard::ROOT_LABEL + '.plist'),
     File.join(user.dir, 'Library/LaunchAgents', SSHGuard::USER_LABEL + '.plist')]
  end

  def boot_plist
    <<~XML
      <?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
      <plist version="1.0"><dict>
      <key>Label</key><string>#{BOOT_LABEL}</string>
      <key>ProgramArguments</key><array><string>/usr/bin/ruby</string><string>#{SSHGuard::ROOT}/control.rb</string><string>boot</string></array>
      <key>RunAtLoad</key><true/>
      <key>ProcessType</key><string>Background</string>
      </dict></plist>
    XML
  end

  def install_boot_job(backup)
    path = File.join('/Library/LaunchDaemons', BOOT_LABEL + '.plist')
    if File.exist?(path) || File.symlink?(path)
      SSHGuard.atomic_write(File.join(backup, 'previous-pf-boot.plist'), SSHGuardRoot.root_file(path), mode: 0o600, uid: 0, gid: 0)
    end
    helper = File.join(SSHGuard::PF_DIR, 'pf-control')
    SSHGuard.atomic_write(File.join(backup, 'previous-pf-control'), SSHGuardRoot.root_file(helper), mode: 0o600, uid: 0, gid: 0) if File.file?(helper)
    stop_job("system/#{BOOT_LABEL}")
    SSHGuard.atomic_write(path, boot_plist, mode: 0o644, uid: 0, gid: 0)
    SSHGuard.run('/usr/bin/plutil', '-lint', path)
    SSHGuard.run('/bin/launchctl', 'bootstrap', 'system', path)
    SSHGuard.fail!('manual_boot_registration_failed') unless registered?("system/#{BOOT_LABEL}")
    path
  end

  def write_install_check(user, report)
    path = File.join(SSHGuard::ROOT, 'public', user.uid.to_s, 'manual-install-check.json')
    SSHGuard.atomic_write(path, JSON.generate(report) + "\n", mode: 0o644, uid: 0, gid: 0)
  end

  def validate_manual_switches(config, applied)
    ips = applied.fetch('targets').map { |entry| entry.fetch('ip') }
    before = Digest::SHA256.hexdigest(SSHGuard.run('/sbin/pfctl', '-sr'))
    report = {'schema' => 1, 'success' => false, 'transitions' => [], 'timestamp' => Time.now.to_i}
    %w[resume pause resume pause].each do |action|
      result = if action == 'resume'
                 SSHGuardControl.resume_locked(config, synchronize: false)
               else
                 SSHGuardControl.pause_locked(config)
               end
      expected_state = action == 'resume' ? 'active' : 'paused'
      live = SSHGuard.run('/sbin/pfctl', '-a', SSHGuard::PF_ANCHOR, '-sr').lines.map(&:strip)
      expected = expected_state == 'paused' ? [] : SSHGuard.pf_policy(ips).lines.map(&:strip)
      SSHGuard.fail!('manual_switch_validation_failed') unless result.fetch('state') == expected_state && live == expected
      report['transitions'] << {'action' => action, 'state' => expected_state, 'anchor_verified' => true}
    end
    after = Digest::SHA256.hexdigest(SSHGuard.run('/sbin/pfctl', '-sr'))
    report['global_pf_unchanged'] = before == after
    SSHGuard.fail!('global_pf_changed_during_validation') unless report['global_pf_unchanged']
    report
  rescue StandardError
    report ||= {'schema' => 1, 'success' => false, 'transitions' => [], 'timestamp' => Time.now.to_i}
    begin
      recovered = SSHGuardControl.resume_locked(config, synchronize: false)
      report['failure_recovery'] = recovered.fetch('state') == 'active' ? 'active' : 'unconfirmed'
    rescue StandardError
      report['failure_recovery'] = 'unconfirmed'
    end
    write_install_check(SSHGuard.account(config.fetch('uid')), report)
    SSHGuard.fail!('manual_switch_validation_failed')
  end

  def install(config, source)
    user = SSHGuard.account(config.fetch('uid'))
    runtime = %w[common.rb root-sync.rb user-sync.rb control.rb manual.rb].to_h do |name|
      [name, user_file(File.join(source, name), user)]
    end
    wrappers = CONTROL_WRAPPERS.to_h do |name|
      [name, user_file(File.join(source, name), user, maximum: 16_384)]
    end
    applied = initial_alignment(config)
    ['/Library', '/Library/Application Support', '/Library/LaunchDaemons'].each do |path|
      SSHGuard.secure_directory(path)
    end
    make_root_directory(SSHGuard::ROOT)
    make_root_directory(File.join(SSHGuard::ROOT, 'public'))
    make_root_directory(File.join(SSHGuard::ROOT, 'public', user.uid.to_s))
    make_root_directory(File.join(SSHGuard::ROOT, 'backups'), mode: 0o700)
    backup = File.join(SSHGuard::ROOT, 'backups', "install-#{Time.now.to_i}-#{SecureRandom.hex(4)}")
    make_root_directory(backup, mode: 0o700)
    SSHGuard.atomic_write(File.join(backup, 'original-pf-rules'), SSHGuardRoot.root_file(SSHGuard::PF_RULES), mode: 0o600, uid: 0, gid: 0)
    %w[targets.txt ssh.config].each do |name|
      original = user_file(File.join(user.dir, '.config/clash-protected-targets', name), user)
      SSHGuard.atomic_write(File.join(backup, 'previous-' + name), original, mode: 0o600, uid: 0, gid: 0)
    end
    %w[last-applied.json manual-state.json].each do |name|
      original = File.join(SSHGuard::ROOT, name)
      next unless File.file?(original)
      SSHGuard.atomic_write(File.join(backup, 'previous-' + name), SSHGuardRoot.root_file(original), mode: 0o600, uid: 0, gid: 0)
    end
    retire_periodic_jobs(user, backup)
    runtime.each do |name, contents|
      existing = File.join(SSHGuard::ROOT, name)
      if File.exist?(existing)
        SSHGuard.atomic_write(File.join(backup, name), SSHGuardRoot.root_file(existing), mode: 0o600, uid: 0, gid: 0)
      end
      SSHGuard.atomic_write(existing, contents, mode: 0o755, uid: 0, gid: 0)
    end
    config_path = File.join(SSHGuard::ROOT, 'enrollment.json')
    if File.exist?(config_path)
      SSHGuard.atomic_write(File.join(backup, 'previous-enrollment.json'), SSHGuardRoot.root_file(config_path), mode: 0o600, uid: 0, gid: 0)
    end
    SSHGuard.atomic_write(config_path, JSON.generate(config) + "\n", mode: 0o600, uid: 0, gid: 0)
    client = {'schema' => 1, 'uid' => user.uid, 'home' => user.dir}
    SSHGuard.atomic_write(File.join(SSHGuard::ROOT, 'public', user.uid.to_s, 'client.json'), JSON.generate(client) + "\n", mode: 0o644, uid: 0, gid: 0)
    SSHGuardRoot.publish(config, applied)
    install_control_wrappers(user, wrappers)
    # The owner is at HOME and authorized validating both local modes, ending
    # paused. These functions never connect to the router and reuse this lock.
    testing_started = true
    report = validate_manual_switches(config, applied)
    boot_path = install_boot_job(backup)
    boot = JSON.parse(SSHGuard.run('/usr/bin/plutil', '-convert', 'json', '-o', '-', boot_path))
    report['boot_once_no_interval'] = boot['RunAtLoad'] == true && !boot.key?('StartInterval') && !boot.key?('StartCalendarInterval') && !boot.key?('KeepAlive') &&
      boot['ProgramArguments'] == ['/usr/bin/ruby', File.join(SSHGuard::ROOT, 'control.rb'), 'boot']
    report['two_periodic_jobs_absent'] = !registered?("system/#{SSHGuard::ROOT_LABEL}") && !registered?("gui/#{user.uid}/#{SSHGuard::USER_LABEL}") &&
      periodic_paths(user).none? { |path| File.exist?(path) || File.symlink?(path) }
    SSHGuard.fail!('periodic_job_registered') unless report['two_periodic_jobs_absent']
    SSHGuard.fail!('unexpected_boot_job') unless report['boot_once_no_interval']
    report['success'] = true
    report['state'] = 'paused'
    write_install_check(user, report)
    puts "SSH Guard 纯手动控制已安装；已有 #{applied.fetch('targets').length} 个目标保持不变。"
    puts '已移除两个每 30 秒运行的任务；不会自动联网、上报状态或切换模式。'
    puts '当前本机 SSH 保护：暂停。家庭路由器保护保持不变。'
    puts '开机任务仅在启动时恢复上次本机选择，无定时器。四个操作入口位于 ~/Applications/SSH 保护/。'
  rescue StandardError
    if testing_started
      begin
        restored = SSHGuardControl.resume_locked(config, synchronize: false)
        recovery = restored.fetch('state') == 'active' ? 'active' : 'unconfirmed'
      rescue StandardError
        recovery = 'unconfirmed'
      end
      report ||= {'schema' => 1, 'transitions' => [], 'timestamp' => Time.now.to_i}
      report['success'] = false
      report['failure_recovery'] = recovery
      write_install_check(user, report)
    end
    raise
  end

  def load_install_enrollment(argument, user)
    if argument == '--installed'
      config = SSHGuardRoot.configuration
    else
      stat = File.lstat(argument)
      SSHGuard.fail!('unsafe_enrollment_source') unless stat.uid == user.uid && (stat.mode & 0o077).zero?
      config = SSHGuard.enrollment(JSON.parse(user_file(argument, user)))
    end
    SSHGuard.fail!('wrong_enrollment_user') unless config.fetch('uid') == user.uid
    config
  end

  def main
    SSHGuard.fail!('sudo_required') unless Process.euid.zero?
    SSHGuard.fail!('usage') unless ARGV.length == 1
    source = File.realpath(File.dirname(__FILE__))
    uid = Integer(ENV.fetch('SUDO_UID'), 10)
    user = SSHGuard.account(uid)
    config = load_install_enrollment(ARGV[0], user)
    SSHGuard.secure_directory(SSHGuard::PF_DIR)
    File.open(File.join(SSHGuard::PF_DIR, '.lock'), File::RDWR | File::CREAT | File::NOFOLLOW, 0o600) do |file|
      lock = file.stat
      SSHGuard.fail!('unsafe_pf_lock') unless lock.file? && lock.uid.zero? && lock.nlink == 1 && (lock.mode & 0o077).zero?
      file.flock(File::LOCK_EX)
      install(config, source)
    end
  end
end

if $PROGRAM_NAME == __FILE__
  begin
    SSHGuardInstall.main
  rescue StandardError => error
    warn "SSH Guard 安装未完成，请先确认本机当前保护状态（#{SSHGuard.safe_error(error)}）。"
    exit 1
  end
end
