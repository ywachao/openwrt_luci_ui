# frozen_string_literal: true

require 'json'
require 'ipaddr'
require 'etc'
require 'open3'
require 'tempfile'
require 'fileutils'

module SSHGuard
  ROOT = '/Library/Application Support/SSHGuard'
  PF_DIR = '/Library/Application Support/ClashProtectedTargets'
  PF_ANCHOR = 'com.apple/000.clash-verge-protected-targets'
  PF_RULES = '/etc/pf.anchors/local.clash-verge.protected-targets'
  PF_TOKEN = '/var/run/local.clash-verge.protected-targets.token'
  PAUSE_FILE = '/var/run/local.ssh-guard.pause.json'
  ROOT_LABEL = 'local.ssh-guard.sync'
  USER_LABEL = 'local.ssh-guard.client'
  BEGIN_MARKER = '# BEGIN SSH-GUARD MANAGED TARGETS'
  END_MARKER = '# END SSH-GUARD MANAGED TARGETS'
  MAX_JSON = 131_072
  MAX_PF_TARGETS = 4096
  MAX_PF_BYTES = 2 * 1024 * 1024
  DENY = %w[0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.0.2.0/24 192.88.99.0/24 192.168.0.0/16 198.18.0.0/15 198.51.100.0/24 203.0.113.0/24 224.0.0.0/4 240.0.0.0/4].map { |v| IPAddr.new(v) }.freeze

  module_function

  def fail!(code)
    raise ArgumentError, code
  end

  def safe_error(error)
    value = error.message.to_s
    value.match?(/\A[a-z][a-z_]{0,63}\z/) ? value : error.class.name
  end

  def ipv4(value)
    fail!('invalid_ipv4') unless value.is_a?(String) && value.match?(/\A(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}\z/)
    fail!('invalid_ipv4') if value.split('.').any? { |part| part.to_i > 255 }
    ip = IPAddr.new(value)
    fail!('nonpublic_ipv4') if DENY.any? { |range| range.include?(ip) }
    value
  end

  def version(value)
    fail!('invalid_version') unless value.is_a?(Integer) && value >= 0 && value <= 9_007_199_254_740_991
    value
  end

  def manifest(input)
    fail!('invalid_manifest') unless input.is_a?(Hash) && (input.keys - %w[schema version targets]).empty? && input['schema'] == 1
    version(input['version'])
    list = input['targets']
    fail!('invalid_targets') unless list.is_a?(Array) && list.length <= 256
    ids = []
    ips = []
    list.each do |entry|
      fail!('invalid_target') unless entry.is_a?(Hash) && (entry.keys - %w[id ip label]).empty?
      id = entry['id']
      label = entry.fetch('label', '')
      fail!('invalid_id') unless id.is_a?(String) && id.match?(/\A[A-Za-z0-9_-]{1,64}\z/)
      fail!('invalid_label') unless label.is_a?(String) && label.valid_encoding? && label.length <= 64 && label.bytesize <= 256 && !label.match?(/[\p{Cc}\p{Cf}]/)
      ids << id
      ips << ipv4(entry['ip'])
    end
    fail!('duplicate_target') unless ips.uniq.length == ips.length && ids.uniq.length == ids.length
    input
  end

  def account(uid)
    fail!('invalid_uid') unless uid.is_a?(Integer) && uid >= 500 && uid < 2_147_483_647
    result = Etc.getpwuid(uid)
    fail!('invalid_home') unless result.dir.start_with?('/Users/') && !result.dir.match?(/[\r\n\x00]/)
    result
  end

  def enrollment(input)
    fail!('invalid_enrollment') unless input.is_a?(Hash) && input.keys.sort == %w[schema uid home url pin token].sort && input['schema'] == 1
    user = account(input['uid'])
    fail!('wrong_home') unless input['home'] == user.dir
    fail!('invalid_sync_url') unless input['url'] == 'https://192.168.1.1:19443/cgi-bin/ssh-guard-sync'
    fail!('missing_tls_pin') unless input['pin'].is_a?(String) && input['pin'].match?(/\Asha256\/\/[A-Za-z0-9+\/]{43}=\z/)
    fail!('invalid_token') unless input['token'].is_a?(String) && input['token'].match?(/\A[A-Za-z0-9_-]{32,256}\z/)
    input
  end

  def bounded_json(path, owner:, maximum: MAX_JSON)
    File.open(path, File::RDONLY | File::NOFOLLOW) do |file|
      stat = file.stat
      fail!('unsafe_json_file') unless stat.file? && stat.uid == owner && stat.size <= maximum && stat.nlink == 1
      contents = file.read(maximum + 1)
      fail!('oversize_json') if contents.bytesize > maximum
      JSON.parse(contents)
    end
  end

  def secure_directory(path, mode: 0o755, create: false)
    if create && !File.exist?(path)
      Dir.mkdir(path, mode)
      File.chown(0, 0, path)
    end
    stat = File.lstat(path)
    fail!('unsafe_root_directory') unless stat.directory? && stat.uid.zero? && (stat.mode & 0o022).zero?
  end

  def atomic_write(path, contents, mode:, uid:, gid:)
    Tempfile.create(['.ssh-guard-', '.tmp'], File.dirname(path)) do |file|
      file.chmod(mode)
      file.chown(uid, gid)
      file.write(contents)
      file.flush
      file.fsync
      File.rename(file.path, path)
    end
  end

  def run(*args, stdin: nil)
    stdout, _stderr, status = Open3.capture3(*args, stdin_data: stdin.to_s)
    fail!('command_failed') unless status.success?
    stdout
  end

  def curl(config, method: 'GET', body: nil)
    enrollment(config)
    # Token is supplied over an anonymous stdin pipe, never process arguments.
    lines = ["url = \"#{config.fetch('url')}\"", 'insecure', 'silent', 'fail', 'proxy = ""', 'noproxy = "*"', 'proto = "=https"', 'connect-timeout = 4', 'max-time = 15', 'max-filesize = 131072',
             "pinnedpubkey = \"#{config.fetch('pin')}\"", "header = \"Authorization: Bearer #{config.fetch('token')}\"", "request = \"#{method}\""]
    if body
      fail!('invalid_post_method') unless method == 'POST'
      lines << 'header = "Content-Type: application/json"'
      escaped = JSON.generate(body).gsub('\\', '\\\\').gsub('"', '\\"')
      lines << "data = \"#{escaped}\""
    end
    output = run('/usr/bin/curl', '--config', '-', stdin: lines.join("\n") + "\n")
    fail!('oversize_response') if output.bytesize > MAX_JSON
    JSON.parse(output)
  end

  def addresses(input, maximum: 256)
    list = input.lines.map(&:strip).reject { |line| line.empty? || line.start_with?('#') }
    fail!('too_many_targets') if list.length > maximum
    list.each { |ip| ipv4(ip) }
    fail!('duplicate_target') unless list.uniq.length == list.length
    list
  end

  def pf_policy(ips)
    fail!('too_many_pf_targets') unless ips.is_a?(Array) && ips.length <= MAX_PF_TARGETS
    ips.flat_map do |ip|
      ipv4(ip)
      ["pass out quick on utun1024 inet from any to #{ip} no state", "pass in quick on utun1024 inet from #{ip} to any no state", "block drop out quick inet from any to #{ip}", "block drop in quick inet from #{ip} to any"]
    end.join("\n") + (ips.empty? ? '' : "\n")
  end

  def pf_addresses(contents)
    ips = contents.scan(/^pass out quick on utun1024 inet from any to ([0-9.]+) no state$/).flatten
    addresses(ips.join("\n"), maximum: MAX_PF_TARGETS)
    fail!('unexpected_pf_rules') unless pf_policy(ips) == contents
    ips
  end

  def ssh_blocks(ips)
    ips.map do |ip|
      ipv4(ip)
      "Host #{ip}\n    ProxyCommand /opt/homebrew/bin/python3 -B \"${HOME}/.config/clash-protected-targets/ssh-proxy.py\" %h %p\n    ControlPath none\n"
    end.join("\n")
  end

  def ssh_addresses(contents)
    body = contents
    if contents.include?(BEGIN_MARKER) || contents.include?(END_MARKER)
      fail!('invalid_managed_block') unless contents.scan(BEGIN_MARKER).length == 1 && contents.scan(END_MARKER).length == 1
      body = contents.split(BEGIN_MARKER + "\n", 2)[1]&.split(END_MARKER, 2)&.first
      fail!('invalid_managed_block') unless body
    end
    ips = body.scan(/^Host ([0-9.]+)$/).flatten
    addresses(ips.join("\n"))
    fail!('unexpected_ssh_include') unless body.strip == ssh_blocks(ips).strip
    ips
  end

  def replace_ssh(contents, ips)
    ssh_addresses(contents) # Refuse to silently overwrite unrelated settings.
    block = BEGIN_MARKER + "\n" + ssh_blocks(ips) + END_MARKER + "\n"
    return block unless contents.include?(BEGIN_MARKER)
    before, rest = contents.split(BEGIN_MARKER + "\n", 2)
    _old, after = rest.split(END_MARKER + "\n", 2)
    fail!('invalid_managed_block') unless after
    before + block + after
  end

end
