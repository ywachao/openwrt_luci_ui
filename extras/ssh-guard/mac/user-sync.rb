#!/usr/bin/ruby
# frozen_string_literal: true

require_relative 'common'

module SSHGuardUser
  class Cancelled < StandardError; end
  module_function

  def directory(path, mode: 0o700)
    Dir.mkdir(path, mode) unless File.exist?(path)
    stat = File.lstat(path)
    SSHGuard.fail!('unsafe_user_directory') unless stat.directory? && stat.uid == Process.uid && (stat.mode & 0o022).zero?
  end

  def own_file(path)
    File.open(path, File::RDONLY | File::NOFOLLOW) do |file|
      stat = file.stat
      SSHGuard.fail!('unsafe_user_file') unless stat.file? && stat.uid == Process.uid && stat.nlink == 1 && stat.size <= SSHGuard::MAX_JSON
      file.read
    end
  end

  def context(uid)
    user = SSHGuard.account(Integer(uid, 10))
    SSHGuard.fail!('wrong_user') unless Process.uid == user.uid && Process.euid == user.uid
    client = SSHGuard.bounded_json(File.join(SSHGuard::ROOT, 'public', user.uid.to_s, 'client.json'), owner: 0)
    SSHGuard.fail!('invalid_client_config') unless client == {'schema' => 1, 'uid' => user.uid, 'home' => user.dir}
    directory(File.join(user.dir, '.config'))
    base = File.join(user.dir, '.config/clash-protected-targets')
    directory(base)
    [user, base]
  end

  def run_once(user, base)
    path = File.join(SSHGuard::ROOT, 'public', user.uid.to_s, 'manifest.json')
    applied = SSHGuard.manifest(SSHGuard.bounded_json(path, owner: user.uid))
    ips = applied.fetch('targets').map { |entry| entry.fetch('ip') }
    target_path = File.join(base, 'targets.txt')
    ssh_path = File.join(base, 'ssh.config')
    old_targets = own_file(target_path)
    old_ssh = own_file(ssh_path)
    SSHGuard.addresses(old_targets)
    new_ssh = SSHGuard.replace_ssh(old_ssh, ips)
    helper = File.join(base, 'ssh-proxy.py')
    own_file(helper) # Preserve this existing helper byte-for-byte.
    begin
      SSHGuard.atomic_write(target_path, ips.join("\n") + (ips.empty? ? '' : "\n"), mode: 0o600, uid: user.uid, gid: user.gid)
      SSHGuard.atomic_write(ssh_path, new_ssh, mode: 0o600, uid: user.uid, gid: user.gid)
      SSHGuard.fail!('user_write_verification_failed') unless SSHGuard.addresses(own_file(target_path)) == ips && SSHGuard.ssh_addresses(own_file(ssh_path)) == ips
    rescue StandardError
      SSHGuard.atomic_write(target_path, old_targets, mode: 0o600, uid: user.uid, gid: user.gid)
      SSHGuard.atomic_write(ssh_path, old_ssh, mode: 0o600, uid: user.uid, gid: user.gid)
      raise
    end
    status = {'schema' => 1, 'version' => applied.fetch('version'), 'ssh_version' => applied.fetch('version'), 'state' => 'applied', 'updated_at' => Time.now.to_i}
    SSHGuard.atomic_write(File.join(base, 'ssh-guard-status.json'), JSON.generate(status) + "\n", mode: 0o600, uid: user.uid, gid: user.gid)
  end

  def main
    SSHGuard.fail!('usage') unless ARGV.length == 2 && ARGV[0] == 'run'
    user, base = context(ARGV[1])
    handlers = {}
    %w[TERM INT].each do |signal|
      handlers[signal] = Signal.trap(signal) { raise Cancelled, 'user_sync_cancelled' }
    end
    begin
      File.open(File.join(base, '.ssh-guard-sync.lock'), File::RDWR | File::CREAT | File::NOFOLLOW, 0o600) do |file|
        SSHGuard.fail!('unsafe_user_lock') unless file.stat.file? && file.stat.uid == user.uid
        return unless file.flock(File::LOCK_EX | File::LOCK_NB)
        run_once(user, base)
      end
    ensure
      handlers.each { |signal, previous| Signal.trap(signal, previous) }
    end
  end

end

if $PROGRAM_NAME == __FILE__
  begin
    SSHGuardUser.main
  rescue StandardError => error
    warn "SSHGuard user sync retained previous configuration (#{SSHGuard.safe_error(error)})."
    exit 1
  end
end
