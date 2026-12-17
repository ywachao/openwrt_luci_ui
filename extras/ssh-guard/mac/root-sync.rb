#!/usr/bin/ruby
# frozen_string_literal: true

# Shared local PF helpers. The former periodic entry point is deliberately
# network-free; manual.rb is the only caller of the router manifest GET.
require_relative 'common'

module SSHGuardRoot
  module_function

  def root_paths
    ['/Library', '/Library/Application Support', SSHGuard::ROOT, SSHGuard::PF_DIR, '/etc/pf.anchors'].each do |path|
      SSHGuard.secure_directory(File.realpath(path))
      SSHGuard.fail!('symlink_component_directory') if File.symlink?(path)
    end
  end

  def configuration
    root_paths
    path = File.join(SSHGuard::ROOT, 'enrollment.json')
    stat = File.lstat(path)
    SSHGuard.fail!('unsafe_enrollment_mode') unless (stat.mode & 0o077).zero?
    SSHGuard.enrollment(SSHGuard.bounded_json(path, owner: 0))
  end

  def pf_enabled?
    SSHGuard.run('/sbin/pfctl', '-s', 'info').match?(/^Status:\s+Enabled\b/)
  end

  def anchor_hook_ready?
    first = SSHGuard.run('/sbin/pfctl', '-sr').lines.map(&:split).find { |fields| %w[anchor pass block match].include?(fields.first) }
    first && ['anchor "com.apple/*"', 'anchor "com.apple/*" all'].include?(first.join(' '))
  end

  def root_file(path)
    File.open(path, File::RDONLY | File::NOFOLLOW) do |file|
      stat = file.stat
      maximum = path == SSHGuard::PF_RULES ? SSHGuard::MAX_PF_BYTES : SSHGuard::MAX_JSON
      SSHGuard.fail!('unsafe_privileged_file') unless stat.file? && stat.uid.zero? && (stat.mode & 0o022).zero? && stat.size <= maximum
      file.read
    end
  end

  def live_pf
    SSHGuard.run('/sbin/pfctl', '-a', SSHGuard::PF_ANCHOR, '-sr').lines.map(&:strip)
  end

  def clear_pf
    SSHGuard.fail!('missing_apple_anchor_hook') unless anchor_hook_ready?
    SSHGuard.run('/sbin/pfctl', '-a', SSHGuard::PF_ANCHOR, '-f', '/dev/null')
    SSHGuard.fail!('pause_verification_failed') unless live_pf.empty?
  end

  def persist_pf(ips)
    wanted = SSHGuard.pf_policy(ips)
    SSHGuard.atomic_write(SSHGuard::PF_RULES, wanted, mode: 0o644, uid: 0, gid: 0) unless root_file(SSHGuard::PF_RULES) == wanted
  end

  def load_pf(ips, previous: nil)
    SSHGuard.fail!('missing_apple_anchor_hook') unless anchor_hook_ready?
    wanted = SSHGuard.pf_policy(ips)
    enabled = pf_enabled?
    unless enabled && live_pf == wanted.lines.map(&:strip)
      Tempfile.create(['.ssh-guard-', '.pf'], '/etc/pf.anchors') do |file|
        file.chmod(0o600)
        file.write(wanted)
        file.flush
        file.fsync
        SSHGuard.run('/sbin/pfctl', '-n', '-a', SSHGuard::PF_ANCHOR, '-f', file.path)
        SSHGuard.run('/sbin/pfctl', '-a', SSHGuard::PF_ANCHOR, '-f', file.path)
        unless enabled
          out, err, status = Open3.capture3('/sbin/pfctl', '-E')
          token = (out + err)[/^\s*Token\s*:\s*(\d+)\s*$/, 1]
          SSHGuard.fail!('pf_enable_failed') unless status.success? && token
          SSHGuard.atomic_write(SSHGuard::PF_TOKEN, token + "\n", mode: 0o600, uid: 0, gid: 0)
        end
      end
    end
    SSHGuard.fail!('pf_verification_failed') unless pf_enabled? && live_pf == wanted.lines.map(&:strip)
    additions = previous ? ips - previous : ips
    additions.each do |ip|
      SSHGuard.run('/sbin/pfctl', '-k', '0.0.0.0/0', '-k', ip)
      SSHGuard.run('/sbin/pfctl', '-k', ip)
    end
    persist_pf(ips)
  end

  def publish(config, applied)
    public_root = File.join(SSHGuard::ROOT, 'public')
    user_root = File.join(public_root, config.fetch('uid').to_s)
    SSHGuard.secure_directory(public_root)
    SSHGuard.secure_directory(user_root)
    user = SSHGuard.account(config.fetch('uid'))
    SSHGuard.atomic_write(File.join(user_root, 'manifest.json'), JSON.generate(applied) + "\n", mode: 0o400, uid: user.uid, gid: user.gid)
  end

  def publish_protection(config, state, version, count)
    SSHGuard.fail!('invalid_protection_state') unless %w[active paused unknown].include?(state)
    SSHGuard.version(version)
    public_root = File.join(SSHGuard::ROOT, 'public')
    user_root = File.join(public_root, config.fetch('uid').to_s)
    SSHGuard.secure_directory(public_root)
    SSHGuard.secure_directory(user_root)
    status = {'schema' => 1, 'state' => state, 'version' => version,
              'timestamp' => Time.now.to_i, 'target_count' => count}
    SSHGuard.atomic_write(File.join(user_root, 'protection.json'), JSON.generate(status) + "\n", mode: 0o644, uid: 0, gid: 0)
    status
  end

  def user_status(config, applied)
    path = File.join(config.fetch('home'), '.config/clash-protected-targets/ssh-guard-status.json')
    data = SSHGuard.bounded_json(path, owner: config.fetch('uid'), maximum: 2048)
    allowed = %w[schema version ssh_version state updated_at]
    return false unless data.is_a?(Hash) && data.keys.sort == allowed.sort && data['schema'] == 1 && data['state'] == 'applied'
    %w[version ssh_version updated_at].each { |key| SSHGuard.version(data[key]) }
    data['version'] == applied.fetch('version') && data['ssh_version'] == applied.fetch('version')
  rescue Errno::ENOENT, ArgumentError, JSON::ParserError
    false
  end

  def cached_manifest
    path = File.join(SSHGuard::ROOT, 'last-applied.json')
    return nil unless File.exist?(path)
    SSHGuard.manifest(JSON.parse(root_file(path)))
  end

  def check_version(applied, previous)
    return unless previous
    SSHGuard.fail!('router_version_rollback') if applied.fetch('version') < previous.fetch('version')
    if applied.fetch('version') == previous.fetch('version')
      SSHGuard.fail!('router_version_reused') unless applied.fetch('targets') == previous.fetch('targets')
    end
  end

  # Compatibility for an older installed entry point during the one-time
  # upgrade: even if its old launchd job fires, it never contacts the router.
  def run_once(config)
    require_relative 'manual'
    SSHGuardManual.boot_locked(config, wait: false)
  end

  def main
    SSHGuard.fail!('root_required') unless Process.euid.zero?
    SSHGuard.fail!('usage') unless ARGV == ['run']
    config = configuration
    require_relative 'manual'
    SSHGuardManual.with_lock(nonblock: true) { SSHGuardManual.boot_locked(config) }
  end
end

if $PROGRAM_NAME == __FILE__
  begin
    SSHGuardRoot.main
  rescue StandardError => error
    warn "SSH Guard 本地开机恢复未完成（#{SSHGuard.safe_error(error)}）。"
    exit 1
  end
end
