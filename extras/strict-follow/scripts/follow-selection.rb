#!/usr/bin/env ruby
# Source credentials remain private and never appear in diagnostics or metadata.
require 'yaml'
require 'json'
require 'digest'

module StrictFollowSelection
  class Error < StandardError
    attr_reader :code
    def initialize(code)
      @code = code
      super(code)
    end
  end

  ROLE_GROUPS = {'general_node' => '通用代理', 'claude_node' => 'Claude代理', 'ssh_node' => 'SSH代理'}.freeze
  GROUP_TYPES = %w[Selector URLTest Fallback].freeze
  FORBIDDEN = %w[DIRECT REJECT GLOBAL COMPATIBLE PASS].freeze
  SOURCE_ROOT = '/etc/openclash/config'.freeze
  RUNTIME_ROOT = '/etc/openclash'.freeze
  MAX_CONFIG = 8 * 1024 * 1024
  MAX_CONTROLLER = 8 * 1024 * 1024

  def self.fail!(code)
    raise Error, code
  end

  def self.error_result(error, environment = nil)
    code = error.is_a?(Error) ? error.code : 'selection_unavailable'
    category = if %w[invalid_selection unsupported_group ambiguous_node].include?(code)
      'invalid_selection'
    elsif %w[home_not_ready invalid_controller controller_unavailable selection_changed selection_unavailable source_runtime_mismatch endpoint_resolution].include?(code)
      'transient_home'
    else
      'source_invalid'
    end
    result = {'ok' => false, 'category' => category, 'code' => code}
    begin
      result.merge!(source_snapshot(environment)) if environment
    rescue StandardError
      # A safe error must not depend on the source remaining readable.
    end
    result
  end

  def self.source_snapshot(environment = Environment.new)
    source_path, = environment.paths(environment.active_path)
    {'source_path' => source_path, 'source_sha256' => Digest::SHA256.hexdigest(environment.read(source_path))}
  end

  def self.text?(value, maximum = 256)
    value.is_a?(String) && value.valid_encoding? && value.bytesize.between?(1, maximum) &&
      value !~ /[\x00-\x1f\x7f]/
  end

  def self.validate_tree(value, depth = 0, budget = [0])
    budget[0] += 1
    fail!('invalid_structure') if depth > 32 || budget[0] > 150_000
    case value
    when Hash
      fail!('invalid_structure') unless value.keys.all? { |key| key.is_a?(String) }
      value.each_value { |child| validate_tree(child, depth + 1, budget) }
    when Array
      value.each { |child| validate_tree(child, depth + 1, budget) }
    when String
      fail!('invalid_structure') unless value.valid_encoding?
    when Integer, TrueClass, FalseClass, NilClass
    when Float
      fail!('invalid_structure') unless value.finite?
    else
      fail!('invalid_structure')
    end
  end

  def self.canonical(value)
    case value
    when Hash
      value.keys.sort.each_with_object({}) { |key, output| output[key] = canonical(value[key]) }
    when Array
      value.map { |child| canonical(child) }
    else
      value
    end
  end

  def self.fingerprint(value)
    Digest::SHA256.hexdigest(JSON.generate(canonical(value)))
  end

  def self.yaml(text)
    value = YAML.safe_load(text, permitted_classes: [], permitted_symbols: [], aliases: true)
    validate_tree(value)
    fail!('invalid_configuration') unless value.is_a?(Hash)
    value
  rescue Psych::Exception, ArgumentError
    fail!('invalid_configuration')
  end

  # Test roots are explicit dependency injection, never an environment/CLI option.
  # The production CLI always constructs Environment.new with the fixed roots.
  class Environment
    attr_reader :owner_uid
    def initialize(test_root: nil, active_path: nil, controller: nil, process: nil)
      @test_root = test_root && File.realpath(test_root)
      @owner_uid = @test_root ? Process.uid : 0
      @active = active_path
      @controller = controller
      @process = process
      StrictFollowSelection.fail!('root_required') unless @test_root || Process.uid.zero?
    end

    def physical(logical)
      StrictFollowSelection.fail!('invalid_path') unless logical.is_a?(String) && logical.start_with?('/')
      @test_root ? File.join(@test_root, logical.delete_prefix('/')) : logical
    end

    def active_path
      return @active.call if @active
      value = IO.popen(['uci', '-q', 'get', 'openclash.config.config_path'], err: File::NULL, &:read).strip
      StrictFollowSelection.fail!('source_unavailable') unless $?.success?
      value
    end

    def check_directory(logical, mode: nil)
      path = physical(logical)
      metadata = File.lstat(path)
      StrictFollowSelection.fail!('unsafe_path') unless metadata.directory? && !metadata.symlink? &&
        metadata.uid == owner_uid && (metadata.mode & 0022).zero? &&
        (!mode || (metadata.mode & 0777) == mode) && File.realpath(path) == path
      path
    rescue SystemCallError
      StrictFollowSelection.fail!('unsafe_path')
    end

    def read(logical, maximum = MAX_CONFIG)
      path = physical(logical)
      File.open(path, File::RDONLY | File::NOFOLLOW | File::NONBLOCK) do |file|
        metadata = file.stat
        StrictFollowSelection.fail!('unsafe_file') unless metadata.file? && metadata.uid == owner_uid &&
          (metadata.mode & 0022).zero? && metadata.size <= maximum
        value = file.read(maximum + 1).force_encoding(Encoding::UTF_8)
        StrictFollowSelection.fail!('unsafe_file') unless value.bytesize <= maximum && value.valid_encoding?
        value
      end
    rescue SystemCallError
      StrictFollowSelection.fail!('file_unavailable')
    end

    def paths(source)
      StrictFollowSelection.fail!('invalid_source_path') unless source.is_a?(String) &&
        source.match?(%r{\A/etc/openclash/config/[A-Za-z0-9][A-Za-z0-9_.-]*\.ya?ml\z})
      check_directory(RUNTIME_ROOT)
      check_directory(SOURCE_ROOT)
      runtime = RUNTIME_ROOT + '/' + File.basename(source)
      [source, runtime]
    end

    def process(runtime)
      return @process.call(runtime) if @process
      matches = []
      Dir['/proc/[0-9]*/comm'].each do |entry|
        begin
          next unless %w[clash clash_meta mihomo].include?(File.read(entry).strip)
          pid = entry.split('/')[2]
          arguments = File.binread('/proc/' + pid + '/cmdline').split("\0")
          next unless arguments.length == 5 && arguments[1, 4] == ['-d', RUNTIME_ROOT, '-f', runtime]
          next unless arguments[0].start_with?(RUNTIME_ROOT + '/')
          status = File.read('/proc/' + pid + '/status')
          next unless status.match?(/^Uid:\s+0\s+0\s+0\s+0\s*$/)
          stat = File.read('/proc/' + pid + '/stat').match(/\A\d+ \(.*\) (.*)\z/m)
          next unless stat
          start = stat[1].split[19]
          next unless start && start.match?(/\A\d+\z/)
          matches << {'pid' => pid, 'start' => start}
        rescue SystemCallError
          next
        end
      end
      StrictFollowSelection.fail!('home_not_ready') unless matches.length == 1
      matches.first
    end

    def proxies(runtime)
      return @controller.call(runtime) if @controller
      address = runtime['external-controller']
      match = address.is_a?(String) && address.match(/\A(?:0\.0\.0\.0|127\.0\.0\.1|192\.168\.1\.1):(\d{2,5})\z/)
      StrictFollowSelection.fail!('invalid_controller') unless match && match[1].to_i.between?(1024, 65_535)
      token = runtime['secret']
      StrictFollowSelection.fail!('invalid_controller') unless StrictFollowSelection.text?(token, 1024)
      # Authenticate locally only. The token is stdin data, never argv or output.
      argv = ['curl', '--disable', '--silent', '--max-time', '6', '--proxy', '', '--config', '-',
              'http://127.0.0.1:' + match[1] + '/proxies']
      output = IO.popen(argv, 'r+', err: File::NULL) do |pipe|
        pipe.write('header = ' + JSON.generate('Authorization: Bearer ' + token) + "\n")
        pipe.close_write
        pipe.read(MAX_CONTROLLER + 1)
      end
      StrictFollowSelection.fail!('controller_unavailable') unless $?.success? && output.bytesize <= MAX_CONTROLLER
      result = JSON.parse(output)
      StrictFollowSelection.fail!('controller_unavailable') unless result.is_a?(Hash) && result['proxies'].is_a?(Hash)
      result['proxies']
    rescue JSON::ParserError, SystemCallError, IOError
      StrictFollowSelection.fail!('controller_unavailable')
    end
  end

  class Selector
    def initialize(environment = Environment.new)
      @environment = environment
    end

    def leaf(name, graph, node_names, visiting = [])
      StrictFollowSelection.fail!('invalid_selection') unless StrictFollowSelection.text?(name) &&
        !FORBIDDEN.include?(name) && visiting.length < 16 && !visiting.include?(name)
      entry = graph[name]
      StrictFollowSelection.fail!('invalid_selection') unless entry.is_a?(Hash)
      if node_names.include?(name)
        StrictFollowSelection.fail!('invalid_selection') if GROUP_TYPES.include?(entry['type']) ||
          %w[Direct Reject RejectDrop Pass Compatible LoadBalance Smart].include?(entry['type'])
        return name
      end
      StrictFollowSelection.fail!('unsupported_group') unless GROUP_TYPES.include?(entry['type'])
      next_name = entry['now']
      StrictFollowSelection.fail!('invalid_selection') unless entry['all'].is_a?(Array) && entry['all'].include?(next_name)
      leaf(next_name, graph, node_names, visiting + [name])
    end

    def capture
      source_path, runtime_path = @environment.paths(@environment.active_path)
      source_text = @environment.read(source_path)
      source = StrictFollowSelection.yaml(source_text)
      begin
        runtime_text = @environment.read(runtime_path)
        runtime = StrictFollowSelection.yaml(runtime_text)
      rescue Error
        StrictFollowSelection.fail!('home_not_ready')
      end
      raw_nodes = source['proxies']
      nodes = runtime['proxies']
      [[raw_nodes, 'unsupported_source'], [nodes, 'home_not_ready']].each do |list, error_code|
        StrictFollowSelection.fail!(error_code) unless list.is_a?(Array) && list.length.between?(1, 4096) &&
          list.all? { |node| node.is_a?(Hash) && StrictFollowSelection.text?(node['name']) }
        StrictFollowSelection.fail!('ambiguous_node') unless list.map { |node| node['name'] }.uniq.length == list.length
      end
      home = @environment.process(runtime_path)
      graph = @environment.proxies(runtime)
      names = nodes.map { |node| node.fetch('name') }
      roles = ROLE_GROUPS.each_with_object({}) { |(role, group), output| output[role] = leaf(group, graph, names) }
      # A single source still follows the live groups, including explicit rejects.
      if raw_nodes.length == 1
        StrictFollowSelection.fail!('source_runtime_mismatch') unless roles.values.uniq == [raw_nodes.first['name']]
      end
      selected = roles.values.uniq.map do |name|
        node = nodes.find { |candidate| candidate['name'] == name }
        raw = raw_nodes.find { |candidate| candidate['name'] == name }
        StrictFollowSelection.fail!('source_runtime_mismatch') unless raw
        # OpenClash may set UDP policy, but authentication, server and transport
        # from a newly selected subscription must not come from an old runtime.
        StrictFollowSelection.fail!('source_runtime_mismatch') unless raw.all? { |key, value| key == 'udp' || node[key] == value }
        StrictFollowSelection.fail!('unsupported_transport') unless %w[vless vmess trojan ss http socks5].include?(node['type']) &&
          !%w[kcp quic].include?(node.fetch('network', 'tcp'))
        expected_type = {'ss' => 'shadowsocks', 'vmess' => 'vmess', 'vless' => 'vless',
                         'trojan' => 'trojan', 'http' => 'http', 'socks5' => 'socks5'}.fetch(node['type'])
        StrictFollowSelection.fail!('source_runtime_mismatch') unless graph.fetch(name).fetch('type', '').to_s.downcase == expected_type
        node
      end
      source_sha = Digest::SHA256.hexdigest(source_text)
      runtime_sha = Digest::SHA256.hexdigest(runtime_text)
      metadata = {
        'schema' => 1, 'source_path' => source_path, 'source_sha256' => source_sha,
        'runtime_path' => runtime_path, 'runtime_sha256' => runtime_sha,
        'home_pid' => home.fetch('pid'), 'home_start' => home.fetch('start'),
        'role_names' => roles,
        'node_fingerprints' => selected.each_with_object({}) { |node, hash| hash[node.fetch('name')] = StrictFollowSelection.fingerprint(node) }
      }
      metadata['identity'] = StrictFollowSelection.fingerprint({
        'source_path' => source_path, 'source_sha256' => source_sha,
        'role_names' => roles, 'nodes' => selected
      })
      begin
        stable = @environment.active_path == source_path &&
          Digest::SHA256.hexdigest(@environment.read(source_path)) == source_sha &&
          Digest::SHA256.hexdigest(@environment.read(runtime_path)) == runtime_sha &&
          @environment.process(runtime_path) == home
      rescue Error
        stable = false
      end
      StrictFollowSelection.fail!('selection_changed') unless stable
      {'metadata' => metadata, 'nodes' => selected, 'roles' => roles}
    rescue Error
      raise
    rescue StandardError
      StrictFollowSelection.fail!('selection_unavailable')
    end

    def verify(expected)
      StrictFollowSelection.fail!('invalid_snapshot') unless expected.is_a?(Hash) && expected['schema'] == 1
      fresh = capture.fetch('metadata')
      keys = %w[identity source_path source_sha256 runtime_path runtime_sha256 home_pid home_start role_names node_fingerprints]
      StrictFollowSelection.fail!('selection_changed') unless keys.all? { |key| expected[key] == fresh[key] }
      true
    end
  end

  def self.read_stage_selection(path, environment = Environment.new)
    fail!('invalid_stage') unless path.is_a?(String) && path.match?(%r{\A/tmp/strict-prepare\.[A-Za-z0-9]+/selection\.json\z})
    environment.check_directory(File.dirname(path), mode: 0700)
    JSON.parse(environment.read(path, 131_072))
  rescue JSON::ParserError
    fail!('invalid_snapshot')
  end
end

if $PROGRAM_NAME == __FILE__
  begin
    environment = StrictFollowSelection::Environment.new
    selector = StrictFollowSelection::Selector.new(environment)
    if ARGV == ['source']
      puts JSON.generate(StrictFollowSelection.source_snapshot(environment))
    elsif ARGV == ['capture']
      puts JSON.generate(selector.capture.fetch('metadata'))
    elsif ARGV.length == 2 && ARGV[0] == 'verify'
      expected = StrictFollowSelection.read_stage_selection(ARGV[1], environment)
      selector.verify(expected)
      puts JSON.generate({'verified' => true, 'identity' => expected.fetch('identity')})
    else
      StrictFollowSelection.fail!('invalid_arguments')
    end
  rescue StandardError => error
    result = StrictFollowSelection.error_result(error, environment)
    puts JSON.generate(result)
    warn 'STRICT_SELECTION_' + result.fetch('code').upcase
    exit 1
  end
end
