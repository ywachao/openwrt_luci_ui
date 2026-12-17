#!/usr/bin/ruby
# frozen_string_literal: true

require_relative 'common'
require_relative 'root-sync'
require 'timeout'

module SSHGuardManual
  STATE = File.join(SSHGuard::ROOT, 'manual-state.json')
  OBSERVED = File.join(SSHGuard::ROOT, 'last-observed.json')
  module_function

  def with_lock(nonblock: false)
    File.open(File.join(SSHGuard::PF_DIR, '.lock'), File::RDWR | File::CREAT | File::NOFOLLOW, 0o600) do |file|
      stat = file.stat
      SSHGuard.fail!('unsafe_lock') unless stat.file? && stat.uid.zero? && stat.nlink == 1 && (stat.mode & 0o077).zero?
      flags = File::LOCK_EX | (nonblock ? File::LOCK_NB : 0)
      return false unless file.flock(flags)
      yield
    end
  end

  def requested_state
    File.open(STATE, File::RDONLY | File::NOFOLLOW) do |file|
      stat = file.stat
      return 'active' unless stat.file? && stat.uid.zero? && stat.nlink == 1 && (stat.mode & 0o077).zero? && stat.size <= 2048
      data = JSON.parse(file.read(2049))
      return 'active' unless data.is_a?(Hash) && data.keys.sort == %w[schema state] && data['schema'] == 1 && %w[active paused].include?(data['state'])
      data.fetch('state')
    end
  rescue Errno::ENOENT, Errno::ELOOP, ArgumentError, JSON::ParserError
    'active'
  end

  def write_state(state)
    SSHGuard.fail!('invalid_manual_state') unless %w[active paused].include?(state)
    data = {'schema' => 1, 'state' => state}
    SSHGuard.atomic_write(STATE, JSON.generate(data) + "\n", mode: 0o600, uid: 0, gid: 0)
    SSHGuard.fail!('manual_state_verification_failed') unless requested_state == state
  end

  def observed_manifest
    return nil unless File.exist?(OBSERVED)
    SSHGuard.manifest(JSON.parse(SSHGuardRoot.root_file(OBSERVED)))
  end

  def known_state(config)
    ips = SSHGuard.pf_addresses(SSHGuardRoot.root_file(SSHGuard::PF_RULES))
    # The published user-owned copy is an input for the unprivileged writer,
    # never a root authority. Only root snapshots can add restored PF targets.
    manifests = [SSHGuardRoot.cached_manifest, observed_manifest].compact
    manifests.each { |manifest| ips.concat(manifest.fetch('targets').map { |target| target.fetch('ip') }) }
    [ips.uniq, manifests.max_by { |manifest| manifest.fetch('version') }]
  end

  def status_locked(config)
    ips, latest = known_state(config)
    persistent = SSHGuard.pf_addresses(SSHGuardRoot.root_file(SSHGuard::PF_RULES))
    requested = requested_state
    live = SSHGuardRoot.live_pf
    state = if requested == 'paused' && live.empty?
              'paused'
            elsif requested == 'active' && SSHGuardRoot.pf_enabled? && SSHGuardRoot.anchor_hook_ready? &&
                  live == SSHGuard.pf_policy(persistent).lines.map(&:strip) && (ips - persistent).empty?
              'active'
            else
              'unknown'
            end
    applied = SSHGuardRoot.cached_manifest
    {'schema' => 1, 'state' => state, 'requested_state' => requested,
     'version' => latest ? latest.fetch('version') : 0,
     'snapshot_version' => applied ? applied.fetch('version') : 0,
     'timestamp' => Time.now.to_i, 'target_count' => ips.length}
  end

  def publish_status(config)
    status = status_locked(config)
    SSHGuardRoot.publish_protection(config, status.fetch('state'), status.fetch('version'), status.fetch('target_count'))
    status
  end

  def resume_locked(config, synchronize: false)
    # synchronize is retained for compatibility with the installer API. Resume
    # is always local, including when an older caller supplies true.
    ips, _latest = known_state(config)
    write_state('active')
    SSHGuardRoot.load_pf(ips, previous: [])
    status = publish_status(config)
    SSHGuard.fail!('resume_verification_failed') unless status.fetch('state') == 'active'
    status
  end

  def pause_locked(config)
    ips, _latest = known_state(config)
    SSHGuardRoot.load_pf(ips, previous: ips) unless requested_state == 'paused'
    begin
      write_state('paused')
      SSHGuardRoot.clear_pf
      status = publish_status(config)
      SSHGuard.fail!('pause_verification_failed') unless status.fetch('state') == 'paused'
      status
    rescue StandardError
      begin
        resume_locked(config)
      rescue StandardError
        SSHGuard.fail!('pause_restore_failed')
      end
      SSHGuard.fail!('pause_failed_protection_restored')
    end
  end

  def wait_for_anchor
    30.times do |attempt|
      return true if SSHGuardRoot.anchor_hook_ready?
      sleep 1 if attempt < 29
    end
    SSHGuard.fail!('missing_apple_anchor_hook')
  end

  def boot_locked(config, wait: true)
    wait_for_anchor if wait
    if requested_state == 'paused'
      SSHGuardRoot.clear_pf
      status = publish_status(config)
      SSHGuard.fail!('pause_verification_failed') unless status.fetch('state') == 'paused'
      status
    else
      resume_locked(config)
    end
  end

  def run_user_once(config)
    user = SSHGuard.account(config.fetch('uid'))
    script = File.join(SSHGuard::ROOT, 'user-sync.rb')
    stat = File.lstat(script)
    SSHGuard.fail!('unsafe_user_sync_script') unless stat.file? && stat.uid.zero? && (stat.mode & 0o022).zero?
    pid = fork do
      Process.groups = [user.gid]
      Process::GID.change_privilege(user.gid)
      Process::UID.change_privilege(user.uid)
      ENV['HOME'] = user.dir
      ENV['USER'] = user.name
      ENV['LOGNAME'] = user.name
      ENV['PATH'] = '/usr/bin:/bin:/usr/sbin:/sbin'
      exec('/usr/bin/ruby', script, 'run', user.uid.to_s)
    end
    begin
      _pid, result = Timeout.timeout(30) { Process.wait2(pid) }
      SSHGuard.fail!('user_sync_failed') unless result.success?
    rescue Timeout::Error
      Process.kill('TERM', pid) rescue nil
      Process.wait(pid) rescue nil
      SSHGuard.fail!('user_sync_timeout')
    end
  end

  def user_file(path, uid)
    File.open(path, File::RDONLY | File::NOFOLLOW) do |file|
      stat = file.stat
      SSHGuard.fail!('unsafe_user_snapshot') unless stat.file? && stat.uid == uid && stat.nlink == 1 &&
        (stat.mode & 0o022).zero? && stat.size <= SSHGuard::MAX_JSON
      contents = file.read(SSHGuard::MAX_JSON + 1).to_s
      SSHGuard.fail!('oversize_user_snapshot') if contents.bytesize > SSHGuard::MAX_JSON
      contents
    end
  end

  def verify_user_snapshot(config, applied)
    base = File.join(config.fetch('home'), '.config/clash-protected-targets')
    uid = config.fetch('uid')
    wanted = applied.fetch('targets').map { |target| target.fetch('ip') }
    actual = SSHGuard.addresses(user_file(File.join(base, 'targets.txt'), uid))
    ssh = SSHGuard.ssh_addresses(user_file(File.join(base, 'ssh.config'), uid))
    SSHGuard.fail!('user_sync_verification_failed') unless actual == wanted && ssh == wanted && SSHGuardRoot.user_status(config, applied)
  end

  def sync_locked(config)
    state = requested_state
    existing = SSHGuard.pf_addresses(SSHGuardRoot.root_file(SSHGuard::PF_RULES))
    # Only this explicit command contacts the router. There is deliberately no
    # POST/ACK, periodic launchd work, router-side polling or background retry.
    state == 'paused' ? SSHGuardRoot.clear_pf : SSHGuardRoot.load_pf(existing, previous: existing)
    applied = SSHGuard.manifest(SSHGuard.curl(config))
    [SSHGuardRoot.cached_manifest, observed_manifest].compact.each { |previous| SSHGuardRoot.check_version(applied, previous) }
    wanted = applied.fetch('targets').map { |target| target.fetch('ip') }
    union = (existing + wanted).uniq
    state == 'paused' ? SSHGuardRoot.persist_pf(union) : SSHGuardRoot.load_pf(union, previous: existing)
    # A published version cannot later be reused or rolled back, even if the
    # unprivileged writer or final cleanup fails after publication.
    SSHGuard.atomic_write(OBSERVED, JSON.generate(applied) + "\n", mode: 0o600, uid: 0, gid: 0)
    SSHGuardRoot.publish(config, applied)
    run_user_once(config)
    verify_user_snapshot(config, applied)
    SSHGuard.atomic_write(File.join(SSHGuard::ROOT, 'last-applied.json'), JSON.generate(applied) + "\n", mode: 0o600, uid: 0, gid: 0)
    if state == 'paused'
      SSHGuardRoot.persist_pf(wanted)
      SSHGuardRoot.clear_pf
    else
      SSHGuardRoot.load_pf(wanted, previous: union)
    end
    status = publish_status(config)
    SSHGuard.fail!('manual_sync_state_mismatch') unless status.fetch('state') == state
    status
  rescue StandardError
    begin
      publish_status(config)
    rescue StandardError
      # Keep the original failure; no cached list or extra PF block is removed.
    end
    raise
  end
end
