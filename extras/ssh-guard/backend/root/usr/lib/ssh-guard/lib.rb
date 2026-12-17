# frozen_string_literal: true
# SPDX-License-Identifier: MIT
# All configurations and transaction files are private. Never log parser errors,
# command output, node credentials, target addresses, or subscription URLs.
require 'json'
require 'yaml'
require 'ipaddr'
require 'fileutils'
require 'securerandom'
require 'tempfile'
require 'timeout'
require 'digest'
require 'tmpdir'

module SshGuard
  MAX_TARGETS = 256
  MAX_GUARDED = 4096
  MAX_INPUT = 131_072
  ACTIVE_STATES = %w[queued running].freeze
  RESERVED = %w[0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8
                169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.0.2.0/24
                192.88.99.0/24 192.168.0.0/16 198.18.0.0/15
                198.51.100.0/24 203.0.113.0/24 224.0.0.0/4 240.0.0.0/4]
    .map { |value| IPAddr.new(value) }.freeze
  TEXT = {
    'invalid_request' => '输入格式无效，现有配置未更改。',
    'invalid_target' => '目标必须是单个公网 IPv4 地址。',
    'invalid_label' => '备注最多 64 个字符，不能包含控制字符。',
    'duplicate_target' => '目标 IP 或标识重复。',
    'too_many_targets' => '最多可管理 256 个目标。',
    'confirm_removals' => '删除目标会移除其 HOME 防直连保护，请先确认。',
    'version_conflict' => '配置已被其他页面修改，请刷新后重试。',
    'busy' => '已有应用任务正在运行，请等待完成。',
    'uninitialized' => '管理页尚未完成初始导入，请联系管理员。',
    'preflight' => '当前配置或节点入口核对失败，现有配置已保留。',
    'node_collision' => '目标与代理节点入口冲突，已拒绝以保护当前网络。',
    'guard_failed' => '独立防火墙核对失败，未继续更改代理配置。',
    'home_failed' => 'HOME 代理配置核对或热加载失败。',
    'strict_failed' => '严格网络代理配置核对或热加载失败。',
    'drift' => '检测到页面外的配置变化，已停止应用。',
    'interrupted' => '上次任务被中断；额外目标拦截保留，配置恢复待核对。',
    'rollback_failed' => '恢复尚未全部完成；请暂勿使用新增目标，并联系管理员核对。',
    'internal' => '应用未完成；已尝试保留新旧目标拦截并恢复原配置。'
  }.freeze

  class Error < StandardError
    attr_reader :code
    def initialize(code)
      @code = TEXT.key?(code) ? code : 'internal'
      super(TEXT.fetch(@code))
    end
  end

  module Validation
    module_function

    def public4?(value)
      return false unless value.is_a?(String) && value.match?(/\A(?:[0-9]{1,3}\.){3}[0-9]{1,3}\z/)
      address = IPAddr.new(value)
      address.ipv4? && address.to_s == value && RESERVED.none? { |range| range.include?(address) }
    rescue IPAddr::InvalidAddressError, ArgumentError
      false
    end

    def targets(value, existing: [], allow_new_ids: false)
      raise Error, 'invalid_request' unless value.is_a?(Array)
      raise Error, 'too_many_targets' unless value.length <= MAX_TARGETS
      old_ids = existing.map { |entry| entry.fetch('id') }
      result = value.map do |entry|
        raise Error, 'invalid_request' unless entry.is_a?(Hash) && (entry.keys - %w[id ip label]).empty?
        raise Error, 'invalid_target' unless public4?(entry['ip'])
        label = entry.fetch('label', '')
        raise Error, 'invalid_label' unless label.is_a?(String) && label.valid_encoding? &&
          label.length <= 64 && label.bytesize <= 256 && !label.match?(/[\p{Cc}\p{Cf}]/)
        id = entry['id']
        id = SecureRandom.hex(12) if id.nil? || id == ''
        raise Error, 'invalid_request' unless id.is_a?(String) && id.match?(/\A[A-Za-z0-9_-]{1,64}\z/)
        unless allow_new_ids || old_ids.include?(id) || !entry.key?('id') || entry['id'].to_s.empty?
          raise Error, 'invalid_request'
        end
        { 'id' => id, 'ip' => entry['ip'], 'label' => label }
      end
      raise Error, 'duplicate_target' unless result.map { |entry| entry['ip'] }.uniq.length == result.length &&
        result.map { |entry| entry['id'] }.uniq.length == result.length
      result
    end

    def registry(value)
      raise Error, 'uninitialized' unless value.is_a?(Hash) && value['schema'] == 1 &&
        value['version'].is_a?(Integer) && value['version'].positive?
      checked = targets(value['targets'], allow_new_ids: true)
      raise Error, 'uninitialized' unless checked == value['targets']
      value
    end

    def payload(value, applied)
      raise Error, 'invalid_request' unless value.is_a?(Hash) &&
        (value.keys - %w[base_version targets confirm_removals]).empty? && value['base_version'].is_a?(Integer)
      raise Error, 'version_conflict' unless value['base_version'] == applied.fetch('version')
      desired = targets(value['targets'], existing: applied.fetch('targets'))
      removed = applied.fetch('targets').any? { |old| desired.none? { |entry| entry['ip'] == old['ip'] } }
      raise Error, 'confirm_removals' if removed && value['confirm_removals'] != true
      { 'schema' => 1, 'version' => applied.fetch('version') + 1, 'targets' => desired }
    end

    def json(text)
      raise Error, 'invalid_request' unless text.is_a?(String) && text.bytesize <= MAX_INPUT
      JSON.parse(text, max_nesting: 16)
    rescue JSON::ParserError, JSON::NestingError, EncodingError
      raise Error, 'invalid_request'
    end

    def rpc_apply(text)
      request = json(text)
      raise Error, 'invalid_request' unless request.is_a?(Hash) &&
        (request.keys - %w[payload ubus_rpc_session]).empty? && request['payload'].is_a?(String)
      if request.key?('ubus_rpc_session')
        session = request['ubus_rpc_session']
        raise Error, 'invalid_request' unless session.is_a?(String) && session.match?(/\A[0-9a-fA-F]{32}\z/)
      end
      # rpcd already authorizes the object/method. Never treat this identifier
      # as a credential here, return it, or pass it to the transaction worker.
      request['payload']
    end
  end

  # Testable, structural rule editing: every unrelated YAML value survives.
  module Rules
    module_function

    def document(bytes)
      raise Error, 'preflight' unless bytes.is_a?(String) && bytes.bytesize <= 8 * 1024 * 1024
      text = bytes.dup.force_encoding(Encoding::UTF_8)
      raise Error, 'preflight' unless text.valid_encoding?
      lines = text.lines
      cursor = lines.first.to_s.chomp == '[YAML]' ? 1 : 0
      cursor += 1 while cursor < lines.length && (lines[cursor].start_with?('#') || lines[cursor].strip.empty?)
      [lines[0...cursor].join, lines[cursor..].to_a.join]
    end

    def parse(bytes)
      _header, yaml = document(bytes)
      value = YAML.safe_load(yaml, permitted_classes: [], permitted_symbols: [], aliases: true)
      raise Error, 'preflight' unless value.is_a?(Hash)
      JSON.parse(JSON.generate(value), max_nesting: 100)
    rescue Psych::Exception, JSON::GeneratorError, JSON::ParserError, ArgumentError
      raise Error, 'preflight'
    end

    def ips(rules, group)
      raise Error, 'preflight' unless rules.is_a?(Array) && rules.all? { |entry| entry.is_a?(String) }
      rules.filter_map do |rule|
        match = rule.match(/\AIP-CIDR,([0-9.]+)\/32,#{Regexp.escape(group)},no-resolve\z/)
        next unless match
        raise Error, 'preflight' unless Validation.public4?(match[1])
        match[1]
      end
    end

    def update(bytes, key, group, old_ips, new_ips, reject:)
      value = parse(bytes)
      rules = value.fetch(key) { raise Error, 'preflight' }
      current = ips(rules, group)
      raise Error, 'drift' unless current.sort == old_ips.sort && current.uniq.length == current.length
      managed = old_ips.flat_map do |ip|
        list = ["IP-CIDR,#{ip}/32,#{group},no-resolve"]
        list << "IP-CIDR,#{ip}/32,REJECT,no-resolve" if reject
        list
      end
      raise Error, 'drift' unless managed.all? { |rule| rules.count(rule) == 1 }
      insertion = rules.index { |rule| managed.include?(rule) }
      if insertion.nil?
        insertion = if group == 'SSH代理'
                      # Preserve Claude's explicit proxy/reject priority when
                      # the registry was empty and no old SSH anchor exists.
                      anchors = rules.each_index.select do |index|
                        rules[index].match?(/\ARULE-SET,Claude_Anthropic,(?:Claude代理|REJECT)(?:,no-resolve)?\z/)
                      end
                      anchors.empty? ? 0 : anchors.last + 1
                    elsif group == 'STRICT_SSH'
                      rules.take_while { |rule| rule.match?(/\ADOMAIN-SUFFIX,[^,]+,STRICT_CLAUDE\z/) }.length
                    else
                      0
                    end
      end
      rest = rules.reject { |rule| managed.include?(rule) }
      generated = new_ips.flat_map do |ip|
        list = ["IP-CIDR,#{ip}/32,#{group},no-resolve"]
        list << "IP-CIDR,#{ip}/32,REJECT,no-resolve" if reject
        list
      end
      value[key] = rest[0, insertion].to_a + generated + rest[insertion..].to_a
      header, _yaml = document(bytes)
      header + YAML.dump(value)
    end
  end

  class Files
    attr_reader :prefix
    def initialize(prefix = '')
      @prefix = prefix
    end

    def path(logical)
      raise Error, 'internal' unless logical.start_with?('/') && !logical.split('/').include?('..')
      prefix + logical
    end

    def ensure_dir(logical)
      actual = path(logical)
      raise Error, 'internal' if File.symlink?(actual)
      FileUtils.mkdir_p(actual, mode: 0700)
      File.chmod(0700, actual)
    end

    def read(logical, limit = 8 * 1024 * 1024)
      actual = path(logical)
      raise Error, 'preflight' unless File.file?(actual) && !File.symlink?(actual) && File.size(actual) <= limit
      File.binread(actual)
    end

    def json(logical, limit = MAX_INPUT)
      JSON.parse(read(logical, limit), max_nesting: 100)
    rescue JSON::ParserError, JSON::NestingError
      raise Error, 'preflight'
    end

    def exists?(logical)
      File.file?(path(logical)) && !File.symlink?(path(logical))
    end

    def metadata(logical)
      stat = File.stat(path(logical))
      { 'uid' => stat.uid, 'gid' => stat.gid, 'mode' => stat.mode & 0777 }
    end

    def atomic(logical, bytes, metadata = { 'uid' => 0, 'gid' => 0, 'mode' => 0600 })
      actual = path(logical)
      raise Error, 'internal' if File.symlink?(actual)
      Tempfile.create(['.ssh-guard-', '.tmp'], File.dirname(actual)) do |file|
        file.binmode
        file.chmod(0600)
        file.write(bytes)
        file.chown(metadata.fetch('uid'), metadata.fetch('gid'))
        file.chmod(metadata.fetch('mode'))
        file.flush
        file.fsync
        File.rename(file.path, actual)
        # Persist the rename before marking the transaction committed.
        File.open(File.dirname(actual), File::RDONLY) { |directory| directory.fsync }
      end
    end

    def write_json(logical, value)
      atomic(logical, JSON.pretty_generate(value) + "\n")
    end

    def lock(logical, nonblock: false)
      actual = path(logical)
      raise Error, 'internal' if File.symlink?(actual)
      FileUtils.mkdir_p(File.dirname(actual), mode: 0755)
      file = File.open(actual, File::RDWR | File::CREAT, 0600)
      file.close_on_exec = true
      flags = File::LOCK_EX | (nonblock ? File::LOCK_NB : 0)
      raise Error, 'busy' unless file.flock(flags)
      yield
    ensure
      file&.close
    end
  end

  class System
    def initialize(files)
      @files = files
    end

    # No shell, no untrusted argv expansion, no retained command output.
    def command(argv, input: nil, timeout: 30, capture: false, env: {})
      result = nil
      Tempfile.create(['ssh-guard-command-', '.tmp']) do |output|
        output.chmod(0600)
        reader, writer = IO.pipe
        pid = Process.spawn(env, *argv, in: reader, out: capture ? output : File::NULL,
                            err: File::NULL, pgroup: true, close_others: true)
        reader.close
        begin
          Timeout.timeout(timeout) do
            writer.write(input) if input
            writer.close
            _done, status = Process.wait2(pid)
            result = [status.success?, capture ? File.binread(output.path, 8 * 1024 * 1024 + 1).to_s : '']
          end
        rescue Timeout::Error, Errno::EPIPE
          Process.kill('KILL', -pid) rescue nil
          Process.wait(pid) rescue nil
          result = [false, '']
        ensure
          writer.close unless writer.closed?
          reader.close unless reader.closed?
        end
      end
      result
    rescue SystemCallError
      [false, '']
    end

    def checked(argv, code, **options)
      ok, output = command(argv, **options)
      raise Error, code unless ok && output.bytesize <= 8 * 1024 * 1024
      output
    end

    def uci(key)
      checked(['uci', '-q', 'get', key], 'preflight', capture: true).strip
    end

    def runtime
      source = uci('openclash.config.config_path')
      raise Error, 'preflight' unless source.match?(%r{\A/etc/openclash/config/[A-Za-z0-9_.-]+\.ya?ml\z})
      '/etc/openclash/' + File.basename(source)
    end

    def guard_ips
      result = uci('direct-guard.ssh_targets.cidr').split
      raise Error, 'preflight' unless result.length <= MAX_GUARDED && result.all? do |cidr|
        cidr.end_with?('/32') && Validation.public4?(cidr.delete_suffix('/32'))
      end
      result.map { |cidr| cidr.delete_suffix('/32') }.uniq
    rescue Error
      # An empty list is valid only in an existing, enabled target section.
      raise unless uci('direct-guard.ssh_targets') == 'target' &&
        command(['uci', '-q', 'get', 'direct-guard.ssh_targets.cidr'], capture: true)[0] == false
      []
    end

    def set_guard(ips)
      raise Error, 'guard_failed' unless uci('direct-guard.main.enabled') == '1' &&
        uci('direct-guard.ssh_targets') == 'target'
      # Never consume or commit a LuCI user's global staged changes. The caller
      # holds claude-guard-update's own lock across the entire transaction.
      raise Error, 'drift' unless checked(['uci', '-q', 'changes', 'direct-guard'], 'guard_failed', capture: true).strip.empty?
      Dir.mktmpdir('ssh-guard-uci-', '/tmp') do |savedir|
        File.chmod(0700, savedir)
        prefix = ['uci', '-q', '-t', savedir]
        if command(prefix + ['get', 'direct-guard.ssh_targets.cidr'], capture: true)[0]
          checked(prefix + ['delete', 'direct-guard.ssh_targets.cidr'], 'guard_failed')
        end
        batch = +"set direct-guard.ssh_targets.enabled='1'\n"
        ips.each do |ip|
          raise Error, 'guard_failed' unless Validation.public4?(ip)
          batch << "add_list direct-guard.ssh_targets.cidr='#{ip}/32'\n"
        end
        checked(prefix + ['batch'], 'guard_failed', input: batch)
        raise Error, 'drift' unless checked(['uci', '-q', 'changes', 'direct-guard'], 'guard_failed', capture: true).strip.empty?
        checked(prefix + ['commit', 'direct-guard'], 'guard_failed')
      end
      checked(['/usr/sbin/direct-guard', 'apply'], 'guard_failed', timeout: 85)
      raise Error, 'guard_failed' unless guard_health(ips)
    end

    def nft
      JSON.parse(checked(['nft', '-j', 'list', 'table', 'inet', 'direct_guard'], 'guard_failed',
                         capture: true, timeout: 5)).fetch('nftables')
    rescue JSON::ParserError, KeyError
      raise Error, 'guard_failed'
    end

    def guard_health(ips)
      data = nft
      chains = data.filter_map { |entry| entry['chain'] }
      return false unless %w[forward output].all? do |name|
        chains.any? { |entry| entry['name'] == name && entry['hook'] == name && entry['prio'] == -10 }
      end
      rules = data.filter_map { |entry| entry['rule'] }
      block_rules = rules.select { |rule| rule['chain'] == 'block' }
      return false if block_rules.any? do |rule|
        rule.fetch('expr', []).any? { |expression| (expression.keys & %w[accept return goto jump]).any? }
      end
      return false unless block_rules.any? do |rule|
        expressions = rule.fetch('expr', [])
        expressions.any? { |expression| expression.key?('reject') } &&
          expressions.all? { |expression| (expression.keys - %w[counter reject]).empty? }
      end
      return false unless %w[forward output].all? do |name|
        chain_rules = rules.select { |rule| rule['chain'] == name }
        safe_returns = chain_rules.all? do |rule|
          expressions = rule.fetch('expr', [])
          next false if expressions.any? { |expression| (expression.keys & %w[accept jump]).any? }
          if expressions.any? { |expression| expression.key?('return') }
            matches = expressions.filter_map { |expression| expression['match'] }
            matches.length == 1 && matches[0]['op'] == '==' &&
              matches[0].dig('left', 'meta', 'key') == 'oifname' && %w[lo br-lan].include?(matches[0]['right'])
          else
            expressions.none? { |expression| expression['goto'] && expression.dig('goto', 'target') != 'block' }
          end
        end
        safe_returns && chain_rules.any? do |rule|
          expression = rule.fetch('expr', [])
          matches = expression.filter_map { |entry| entry['match'] }
          expression.any? { |e| e.dig('goto', 'target') == 'block' } && matches.length == 1 &&
            matches[0]['op'] == '==' && matches[0]['right'] == '@static4' &&
            matches[0].dig('left', 'payload', 'protocol') == 'ip' &&
            matches[0].dig('left', 'payload', 'field') == 'daddr'
        end
      end
      set = data.filter_map { |entry| entry['set'] }.find { |entry| entry['name'] == 'static4' }
      return false unless set
      ranges = set.fetch('elem', []).filter_map do |entry|
        entry = entry['elem']['val'] if entry.is_a?(Hash) && entry['elem'].is_a?(Hash)
        if entry.is_a?(String)
          IPAddr.new(entry)
        elsif entry.is_a?(Hash) && entry['prefix'].is_a?(Hash)
          IPAddr.new("#{entry['prefix']['addr']}/#{entry['prefix']['len']}")
        elsif entry.is_a?(Hash) && entry['range'].is_a?(Array)
          left, right = entry['range'].map { |value| IPAddr.new(value).to_i }
          (left..right)
        end
      end
      ips.all? { |ip| ranges.any? { |range| range.is_a?(Range) ? range.cover?(IPAddr.new(ip).to_i) : range.include?(ip) } }
    rescue Error, IPAddr::InvalidAddressError, TypeError, NoMethodError
      false
    end

    def refresh_endpoints
      checked(['/usr/lib/ssh-guard/refresh-node-endpoints'], 'preflight', timeout: 24)
      data = @files.json('/etc/ssh-guard/node-endpoints.json')
      raise Error, 'preflight' unless data['schema'] == 1 && data['ips'].is_a?(Array) &&
        data['ips'].length.between?(1, 16_384) && data['ips'].all? { |ip| Validation.public4?(ip) } &&
        data['generated_at'].is_a?(Integer) && (Time.now.to_i - data['generated_at']).between?(-30, 120)
      data['ips']
    end

    def pid(name)
      ok, output = command(['pidof', name], capture: true, timeout: 3)
      values = output.split
      ok && !values.empty? && values.all? { |value| value.match?(/\A[0-9]+\z/) } ? values.sort : []
    end

    def controller(config, method, suffix, body: nil, timeout: 15)
      address = config['external-controller'].to_s
      match = address.match(/\A(?:127\.0\.0\.1|0\.0\.0\.0|localhost):([0-9]{1,5})\z/)
      secret = config['secret']
      raise Error, 'preflight' unless match && match[1].to_i.between?(1024, 65535) &&
        secret.is_a?(String) && secret.bytesize.between?(8, 256) && !secret.match?(/[\x00-\x1f\x7f]/)
      config_input = 'header = ' + ("Authorization: Bearer #{secret}").dump + "\n"
      args = ['curl', '--disable', '--config', '-', '--noproxy', '*', '--proxy', '',
              '--fail', '--silent', '--max-time', timeout.to_s, '-X', method]
      args << "http://127.0.0.1:#{match[1]}#{suffix}"
      if body
        Tempfile.create(['ssh-guard-controller-', '.json']) do |file|
          file.chmod(0600)
          file.write(JSON.generate(body))
          file.flush
          checked(args + ['--header', 'Content-Type: application/json', '--data-binary', '@' + file.path],
                  'preflight', input: config_input, capture: true, timeout: timeout + 2)
        end
      else
        checked(args, 'preflight', input: config_input, capture: true, timeout: timeout + 2)
      end
    end

    def validate_core(kind, candidate)
      binary, directory, code = kind == :home ?
        ['/etc/openclash/core/clash_meta', '/etc/openclash', 'home_failed'] :
        ['/usr/lib/strict-proxy/strict-mihomo', '/var/lib/strict-proxy', 'strict_failed']
      checked([binary, '-t', '-d', directory, '-f', candidate], code, timeout: 45,
              env: { 'SAFE_PATHS' => '/usr/share/openclash/ui' })
    end

    def load_core(kind, bytes, runtime)
      code = kind == :home ? 'home_failed' : 'strict_failed'
      bytes = bytes.dup.force_encoding(Encoding::UTF_8)
      raise Error, code unless bytes.valid_encoding?
      # Inline payload avoids widening SAFE_PATHS for the unprivileged strict
      # process. The body is read from a private file, never an argv string.
      controller(Rules.parse(bytes), 'PUT', '/configs?force=true', body: { 'payload' => bytes })
    rescue Error
      raise Error, code
    end

    def core_health(kind, bytes, ips, timeout: 2)
      group = kind == :home ? 'SSH代理' : 'STRICT_SSH'
      rules = JSON.parse(controller(Rules.parse(bytes), 'GET', '/rules', timeout: timeout)).fetch('rules')
      live = rules.filter_map do |rule|
        next unless rule.is_a?(Hash) && rule['proxy'] == group && %w[IPCIDR IP-CIDR].include?(rule['type'])
        rule['payload'].to_s.delete_suffix('/32')
      end
      running = pid(kind == :home ? 'clash_meta' : 'strict-mihomo')
      healthy = live.sort == ips.sort && live.uniq.length == live.length && !running.empty?
      return healthy if kind == :home
      healthy && running.length == 1 && strict_identity?(running[0])
    rescue Error, JSON::ParserError, KeyError, TypeError
      false
    end

    def strict_identity?(pid)
      text = @files.read('/proc/' + pid + '/status', 32_768)
      fields = text.lines.to_h do |line|
        key, value = line.split(':', 2)
        [key, value.to_s.strip]
      end
      fields['Uid'].to_s.split == Array.new(4, '454') && fields['NoNewPrivs'] == '1' &&
        %w[CapEff CapPrm CapAmb].all? { |key| fields[key].to_s.match?(/\A0+\z/) }
    rescue StandardError
      false
    end
  end

  class Manager
    STATE = '/etc/ssh-guard'
    APPLIED = STATE + '/applied.json'
    JOB = STATE + '/job.json'
    JOURNAL = STATE + '/transaction.json'
    CLIENT = STATE + '/client-status.json'
    CLIENT_MODE = STATE + '/client-mode.json'
    LOCK = '/var/lock/ssh-guard.lock'
    STRICT_LOCK = '/var/lock/strict-proxy-update.lock'
    CLAUDE_LOCK = '/var/lock/claude-guard-update.lock'
    SUBS_LOCK = '/tmp/lock/openclash_subs.lock'
    MODULE = '/etc/openclash/overwrite/claude-only'
    STRICT_SETTINGS = '/etc/strict-proxy/settings.json'
    STRICT_CONFIG = '/etc/strict-proxy/config.yaml'

    attr_reader :files, :system
    def initialize(files = Files.new, system = nil)
      @files = files
      @system = system || System.new(files)
      files.ensure_dir(STATE)
      files.ensure_dir(STATE + '/transactions')
    end

    def applied
      raise Error, 'uninitialized' unless files.exists?(APPLIED)
      Validation.registry(files.json(APPLIED))
    end

    def target_ips(registry)
      registry.fetch('targets').map { |entry| entry.fetch('ip') }
    end

    def coordinated
      files.lock(CLAUDE_LOCK) do
        files.lock(STRICT_LOCK) do
          files.lock(SUBS_LOCK) { yield }
        end
      end
    end

    def current_job
      files.exists?(JOB) ? files.json(JOB) : { 'state' => 'idle', 'stage' => 'idle', 'message' => '尚无应用任务。' }
    end

    def job_alive?(job)
      return false unless job['pid'].is_a?(Integer) && job['pid'].positive?
      Process.kill(0, job['pid'])
      command = files.read('/proc/' + job['pid'].to_s + '/cmdline', 4096).split("\0")
      command.include?('/usr/lib/ssh-guard/manager.rb') && command[-2..] == ['worker', job['id']]
    rescue Error, Errno::ESRCH, Errno::EPERM
      false
    end

    def status
      registry = applied
      job = current_job
      if ACTIVE_STATES.include?(job['state']) && !job_alive?(job) && Time.now.to_i - job.fetch('updated_at', 0) > 10
        job = job.merge('state' => 'failed', 'stage' => 'interrupted', 'error' => 'interrupted', 'message' => TEXT['interrupted'])
      end
      ips = target_ips(registry)
      health = {
        'firewall' => system.guard_health(ips),
        'home' => system.core_health(:home, files.read(system.runtime), ips),
        'strict' => system.core_health(:strict, files.read(STRICT_CONFIG), ips)
      }
      { 'schema' => 1, 'version' => registry['version'], 'targets' => registry['targets'],
        'job' => job.reject { |key, _| %w[pid].include?(key) }, 'health' => health, 'client' => client_status(registry['version']) }
    end

    def client_status(version)
      if files.exists?(CLIENT_MODE)
        raise Error, 'preflight' unless (files.metadata(CLIENT_MODE).fetch('mode') & 0077).zero?
        mode = files.json(CLIENT_MODE, 512)
        raise Error, 'preflight' unless mode.is_a?(Hash) && mode.keys.sort == %w[mode schema] && mode['schema'] == 1 && mode['mode'] == 'manual'
        # Manual mode carries no observation of the Mac's current PF state.
        # Old acknowledgement files must never turn it into a synced/offline
        # claim after the periodic client has been removed.
        return { 'mode' => 'manual', 'state' => 'manual', 'version' => 0, 'pf_version' => 0, 'ssh_version' => 0 }
      end
      value = files.exists?(CLIENT) ? files.json(CLIENT) : {}
      raise Error, 'preflight' unless value.is_a?(Hash)
      result = { 'version' => 0, 'pf_version' => 0, 'ssh_version' => 0, 'last_seen' => 0, 'state' => 'unknown' }
      result.keys.each do |key|
        next if key == 'state'
        candidate = value[key]
        result[key] = candidate if candidate.is_a?(Integer) && candidate >= 0
      end
      fresh = (Time.now.to_i - result['last_seen']).between?(0, 180)
      paused = value['state'] == 'paused' && %w[version pf_version ssh_version].all? { |key| value[key].is_a?(Integer) } &&
        value['pf_version'].zero? && value['version'].between?(1, version) && value['ssh_version'].between?(0, value['version'])
      applied_report = value['state'].nil? || value['state'] == 'applied'
      result['state'] = if !fresh
                          result['last_seen'].zero? ? 'unknown' : 'offline'
                        elsif paused
                          'paused'
                        elsif applied_report && result['version'] == version && result['pf_version'] == version && result['ssh_version'] == version
                          'synced'
                        else
                          'pending'
                        end
      result
    rescue Error, TypeError
      { 'version' => 0, 'pf_version' => 0, 'ssh_version' => 0, 'last_seen' => 0, 'state' => 'unknown' }
    end

    def stage(id, name, message, state: 'running', error: nil)
      current = current_job
      raise Error, 'internal' unless current['id'] == id
      value = current.merge('state' => state, 'stage' => name, 'message' => message, 'updated_at' => Time.now.to_i)
      value['error'] = error if error
      files.write_json(JOB, value)
    end

    def request(payload_text, spawn: true)
      files.lock(LOCK, nonblock: true) do
        old_job = current_job
        if ACTIVE_STATES.include?(old_job['state'])
          raise Error, 'busy' if job_alive?(old_job)
          coordinated { recover_locked }
        elsif cleanup_pending?
          coordinated { recover_locked }
        end
        raise Error, 'interrupted' if unresolved?
        registry = applied
        desired = Validation.payload(Validation.json(payload_text), registry)
        id = SecureRandom.hex(16)
        directory = STATE + '/transactions/' + id
        files.ensure_dir(directory)
        files.write_json(directory + '/desired.json', desired)
        files.write_json(JOB, { 'id' => id, 'state' => 'queued', 'stage' => 'queued',
                               'message' => '任务已排队，正在核对现有配置。', 'updated_at' => Time.now.to_i })
        if spawn
          pid = Process.spawn('/usr/bin/ruby', '/usr/lib/ssh-guard/manager.rb', 'worker', id,
                              in: File::NULL, out: File::NULL, err: File::NULL,
                              pgroup: true, close_others: true)
          Process.detach(pid)
          job = current_job.merge('pid' => pid)
          files.write_json(JOB, job)
        end
        { 'ok' => true, 'job' => { 'id' => id, 'state' => 'queued' }, 'version' => registry['version'] }
      rescue SystemCallError
        stage(id, 'failed', TEXT['internal'], state: 'failed', error: 'internal') if id
        raise Error, 'internal'
      end
    end

    def unresolved?
      files.exists?(JOURNAL) && files.json(JOURNAL)['state'] == 'active'
    end

    def cleanup_pending?
      files.exists?(JOURNAL) && files.json(JOURNAL)['state'] == 'committed_pending_cleanup'
    end

    def published?(journal)
      applied == journal.fetch('desired')
    end

    def bootstrap
      files.lock(LOCK, nonblock: true) do
        raise Error, 'busy' if files.exists?(APPLIED)
        coordinated do
          runtime = system.runtime
          home = Rules.ips(Rules.parse(files.read(MODULE)).fetch('rules!'), 'SSH代理')
          raise Error, 'preflight' unless home.length <= MAX_TARGETS && home.uniq.length == home.length
          verify_state(home, runtime)
          registry = { 'schema' => 1, 'version' => 1, 'targets' => home.map do |ip|
            { 'id' => SecureRandom.hex(12), 'ip' => ip, 'label' => '' }
          end }
          files.write_json(APPLIED, registry)
          { 'ok' => true, 'version' => 1, 'count' => home.length }
        end
      end
    end

    def verify_state(ips, runtime, allow_guard_extras: false)
      { MODULE => ['rules!', 'SSH代理'], runtime => ['rules', 'SSH代理'],
        STRICT_CONFIG => ['rules', 'STRICT_SSH'] }.each do |path, (key, group)|
        actual = Rules.ips(Rules.parse(files.read(path)).fetch(key), group)
        raise Error, 'drift' unless actual.sort == ips.sort && actual.uniq.length == actual.length
      end
      settings_ips = files.json(STRICT_SETTINGS).fetch('protected_cidrs').map { |cidr| cidr.delete_suffix('/32') }
      configured_guard = system.guard_ips
      matches = allow_guard_extras ? (ips - configured_guard).empty? : configured_guard.sort == ips.sort
      raise Error, 'drift' unless settings_ips.sort == ips.sort && matches
      raise Error, 'guard_failed' unless system.guard_health(ips)
      raise Error, 'home_failed' unless system.core_health(:home, files.read(runtime), ips)
      raise Error, 'strict_failed' unless system.core_health(:strict, files.read(STRICT_CONFIG), ips)
    rescue KeyError, NoMethodError
      raise Error, 'preflight'
    end

    def snapshot(directory, runtime, old, desired)
      paths = { 'home_module' => MODULE, 'home_runtime' => runtime,
                'strict_settings' => STRICT_SETTINGS, 'strict_config' => STRICT_CONFIG }
      entries = paths.to_h do |name, path|
        bytes = files.read(path)
        files.atomic(directory + '/' + name + '.before', bytes)
        [name, { 'path' => path, 'metadata' => files.metadata(path), 'sha256' => Digest::SHA256.hexdigest(bytes) }]
      end
      journal = { 'schema' => 1, 'state' => 'active', 'id' => File.basename(directory),
                  'directory' => directory, 'runtime' => runtime, 'entries' => entries,
                  'old' => old, 'desired' => desired,
                  'union' => (target_ips(old) + target_ips(desired) + system.guard_ips).uniq }
      raise Error, 'preflight' if journal['union'].length > MAX_GUARDED
      files.write_json(JOURNAL, journal)
      journal
    end

    def prepare(journal)
      directory = journal.fetch('directory')
      old_ips = target_ips(journal.fetch('old'))
      new_ips = target_ips(journal.fetch('desired'))
      candidates = {
        'home_module' => Rules.update(files.read(directory + '/home_module.before'), 'rules!', 'SSH代理', old_ips, new_ips, reject: true),
        'home_runtime' => Rules.update(files.read(directory + '/home_runtime.before'), 'rules', 'SSH代理', old_ips, new_ips, reject: true),
        'strict_config' => Rules.update(files.read(directory + '/strict_config.before'), 'rules', 'STRICT_SSH', old_ips, new_ips, reject: false)
      }
      settings = files.json(directory + '/strict_settings.before')
      settings['protected_cidrs'] = new_ips.map { |ip| ip + '/32' }
      candidates['strict_settings'] = JSON.pretty_generate(settings) + "\n"
      candidates.each { |name, bytes| files.atomic(directory + '/' + name + '.next', bytes) }
      system.validate_core(:home, files.path(directory + '/home_runtime.next'))
      system.validate_core(:strict, files.path(directory + '/strict_config.next'))
      candidates
    end

    def replace_entry(journal, name, bytes)
      entry = journal.fetch('entries').fetch(name)
      raise Error, 'drift' unless Digest::SHA256.hexdigest(files.read(entry.fetch('path'))) == entry.fetch('sha256')
      files.atomic(entry.fetch('path'), bytes, entry.fetch('metadata'))
    end

    def perform(id)
      raise Error, 'invalid_request' unless id.match?(/\A[a-f0-9]{32}\z/)
      files.lock(LOCK, nonblock: true) do
        raise Error, 'invalid_request' unless current_job['id'] == id && current_job['state'] == 'queued'
        coordinated do
          registry = applied
          directory = STATE + '/transactions/' + id
          desired = Validation.registry(files.json(directory + '/desired.json'))
          raise Error, 'version_conflict' unless desired['version'] == registry['version'] + 1
          stage(id, 'preflight', '核对当前规则、代理运行状态与节点入口。')
          endpoints = system.refresh_endpoints
          raise Error, 'node_collision' unless (target_ips(desired) & endpoints).empty?
          runtime = system.runtime
          verify_state(target_ips(registry), runtime, allow_guard_extras: true)
          pids = { home: system.pid('clash_meta'), strict: system.pid('strict-mihomo') }
          journal = snapshot(directory, runtime, registry, desired)
          candidates = prepare(journal)
          stage(id, 'protect', '先启用新旧目标的独立防火墙保护。')
          system.set_guard(journal.fetch('union'))
          stage(id, 'home', '热加载 HOME 的 SSH 分流，其它配置保持现有值。')
          replace_entry(journal, 'home_module', candidates.fetch('home_module'))
          replace_entry(journal, 'home_runtime', candidates.fetch('home_runtime'))
          system.load_core(:home, candidates.fetch('home_runtime'), runtime)
          raise Error, 'home_failed' unless system.core_health(:home, candidates.fetch('home_runtime'), target_ips(desired), timeout: 10)
          stage(id, 'strict', '热加载严格网络的 SSH 出口规则。')
          replace_entry(journal, 'strict_settings', candidates.fetch('strict_settings'))
          replace_entry(journal, 'strict_config', candidates.fetch('strict_config'))
          system.load_core(:strict, candidates.fetch('strict_config'), STRICT_CONFIG)
          raise Error, 'strict_failed' unless system.core_health(:strict, candidates.fetch('strict_config'), target_ips(desired), timeout: 10)
          raise Error, 'drift' unless pids == { home: system.pid('clash_meta'), strict: system.pid('strict-mihomo') }
          stage(id, 'commit', '发布已受独立拦截保护的统一版本，再清理旧拦截。')
          # Publication is irreversible: a Mac may already have consumed this
          # version and correctly refuse a subsequent downgrade. Union still
          # covers every published target until cleanup succeeds.
          files.write_json(APPLIED, desired)
          finish_commit(journal)
        rescue StandardError => error
          # Even an fsync error after rename can mean the new version was
          # published. Detect it before considering a rollback.
          if journal && published?(journal)
            return finish_commit(journal)
          end
          code = error.is_a?(Error) ? error.code : 'internal'
          failed_stage = current_job['stage']
          restored = journal ? rollback(journal) : true
          code = 'rollback_failed' unless restored
          union_protected = journal ? system.guard_health(journal.fetch('union')) : nil
          message = TEXT.fetch(code)
          message += ' 已恢复原代理配置，新旧目标的独立拦截仍保留。' if journal && restored && union_protected
          stage(id, 'failed', message, state: 'failed', error: code)
          job = current_job.merge('failed_stage' => failed_stage, 'rollback_complete' => restored,
                                  'union_protected' => union_protected)
          files.write_json(JOB, job)
          { 'ok' => false, 'error' => code, 'message' => TEXT.fetch(code) }
        end
      end
    end

    def finish_commit(journal)
      id = journal.fetch('id')
      pending = false
      begin
        system.set_guard(target_ips(journal.fetch('desired')))
      rescue StandardError
        # Keeping old, additional rejects is safe. Never restore old proxy
        # files or an older registry once the new version was published.
        pending = true
      end
      protected = system.guard_health(target_ips(journal.fetch('desired')))
      pending ||= !protected
      journal['state'] = pending ? 'committed_pending_cleanup' : 'committed'
      files.write_json(JOURNAL, journal)
      if protected
        message = pending ? '新配置已生效；旧目标的额外拦截暂留，将在后续维护时重试清理。' :
          '路由器配置已应用；Mac 白名单同步状态见下方。'
        stage(id, 'complete', message, state: 'success')
      else
        stage(id, 'protection_check', '新版本已发布，但独立拦截核对未通过；请暂勿使用这些目标并联系管理员。',
              state: 'failed', error: 'guard_failed')
      end
      files.write_json(JOB, current_job.merge('cleanup_pending' => pending, 'committed' => true,
                                              'union_protected' => system.guard_health(journal.fetch('union'))))
      { 'ok' => protected, 'version' => journal.fetch('desired').fetch('version'), 'cleanup_pending' => pending }
    end

    # A failed transaction retains union(old,new), including after restoration.
    # No full firewall, DNS, wireless or network configuration is restored.
    def rollback(journal, reload: true)
      safe = true
      begin
        system.set_guard(journal.fetch('union'))
      rescue StandardError
        safe = false
      end
      journal.fetch('entries').each do |name, entry|
        begin
          files.atomic(entry.fetch('path'), files.read(journal.fetch('directory') + '/' + name + '.before'), entry.fetch('metadata'))
        rescue StandardError
          safe = false
        end
      end
      if reload
        [[:home, 'home_runtime', 'clash_meta'], [:strict, 'strict_config', 'strict-mihomo']].each do |kind, name, process|
          next if system.pid(process).empty?
          begin
            entry = journal.fetch('entries').fetch(name)
            system.load_core(kind, files.read(entry.fetch('path')), entry.fetch('path'))
            safe = false unless system.core_health(kind, files.read(entry.fetch('path')), target_ips(journal.fetch('old')), timeout: 10)
          rescue StandardError
            safe = false
          end
        end
      end
      begin
        files.write_json(APPLIED, journal.fetch('old'))
        journal['state'] = safe ? 'rolled_back' : 'active'
        files.write_json(JOURNAL, journal)
      rescue StandardError
        safe = false
      end
      safe
    end

    def recover
      files.lock(LOCK, nonblock: true) do
        coordinated { recover_locked }
      end
    end

    def recover_locked
      if files.exists?(JOURNAL)
        previous = files.json(JOURNAL)
        if %w[committed committed_pending_cleanup].include?(previous['state']) && applied == previous['old']
          # A persisted commit journal also prevents downgrading if publication
          # was observable before a filesystem fsync error or power failure.
          validate_journal(previous)
          system.set_guard(previous.fetch('union'))
          files.write_json(APPLIED, previous.fetch('desired'))
          return finish_commit(previous).merge('recovered' => true)
        end
      end
      unless unresolved? || cleanup_pending?
        job = current_job
        if ACTIVE_STATES.include?(job['state']) && !job_alive?(job)
          stage(job['id'], 'failed', TEXT['interrupted'], state: 'failed', error: 'interrupted')
        end
        return { 'ok' => true, 'recovered' => false }
      end
      journal = files.json(JOURNAL)
      validate_journal(journal)
      if published?(journal)
        result = finish_commit(journal)
        return result.merge('recovered' => !result['cleanup_pending'])
      end
      # A published newer version must never be overwritten by a stale journal.
      raise Error, 'interrupted' unless applied == journal.fetch('old')
      ok = rollback(journal)
      stage(journal['id'], 'failed', ok ? TEXT['interrupted'] : TEXT['rollback_failed'], state: 'failed',
            error: ok ? 'interrupted' : 'rollback_failed')
      { 'ok' => ok, 'recovered' => ok }
    end

    def validate_journal(journal)
      raise Error, 'preflight' unless journal['schema'] == 1 && journal['id'].to_s.match?(/\A[a-f0-9]{32}\z/) &&
        journal['directory'] == STATE + '/transactions/' + journal['id'] &&
        journal['runtime'].to_s.match?(%r{\A/etc/openclash/[A-Za-z0-9_.-]+\.ya?ml\z})
      expected = { 'home_module' => MODULE, 'home_runtime' => journal['runtime'],
                   'strict_settings' => STRICT_SETTINGS, 'strict_config' => STRICT_CONFIG }
      raise Error, 'preflight' unless journal.fetch('entries').keys.sort == expected.keys.sort
      expected.each do |key, path|
        entry = journal.fetch('entries').fetch(key)
        raise Error, 'preflight' unless entry['path'] == path && entry['metadata'].is_a?(Hash) &&
          %w[uid gid mode].all? { |field| entry['metadata'][field].is_a?(Integer) && entry['metadata'][field] >= 0 }
      end
      old = Validation.registry(journal.fetch('old'))
      desired = Validation.registry(journal.fetch('desired'))
      required = (target_ips(old) + target_ips(desired)).uniq
      raise Error, 'preflight' unless journal['union'].is_a?(Array) && journal['union'].length <= MAX_GUARDED &&
        journal['union'].all? { |ip| Validation.public4?(ip) } && (required - journal['union']).empty?
    rescue KeyError, NoMethodError
      raise Error, 'preflight'
    end
  end
end
