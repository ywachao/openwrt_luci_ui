#!/usr/bin/env ruby
# Private staging only: no services, firewall, subscriptions or DNS are changed.
require_relative 'follow-selection'
require 'ipaddr'
require 'socket'
require 'securerandom'

module StrictFollowPrepare
  ROOT = '/etc/strict-proxy'.freeze
  RESERVED = %w[0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8
    169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.0.2.0/24
    192.88.99.0/24 192.168.0.0/16 198.18.0.0/15 198.51.100.0/24
    203.0.113.0/24 224.0.0.0/4 240.0.0.0/4].map { |value| IPAddr.new(value) }.freeze

  def self.write_private(path, value)
    temporary = path + '.new-' + SecureRandom.hex(6)
    begin
      File.open(temporary, File::WRONLY | File::CREAT | File::EXCL, 0600) { |file| file.write(value); file.flush; file.fsync }
      File.rename(temporary, path)
    ensure
      File.unlink(temporary) if File.exist?(temporary)
    end
  end

  def self.stage_path(stage, environment)
    StrictFollowSelection.fail!('invalid_stage') unless stage.is_a?(String) && stage.match?(%r{\A/tmp/strict-prepare\.[A-Za-z0-9]+\z})
    environment.check_directory(stage, mode: 0700)
  end

  def self.public4?(value)
    return false unless value.is_a?(String) && value.match?(/\A\d{1,3}(?:\.\d{1,3}){3}\z/)
    ip = IPAddr.new(value)
    ip.ipv4? && ip.to_s == value && RESERVED.none? { |range| range.include?(ip) }
  rescue IPAddr::InvalidAddressError, ArgumentError
    false
  end

  def self.resolve_node(host)
    return [host] if public4?(host)
    StrictFollowSelection.fail!('source_invalid') unless host.is_a?(String) && host.bytesize.between?(1, 253) &&
      !host.match?(/\A[0-9.]+\z/) && host.split('.', -1).all? { |part| part.match?(/\A[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\z/) }
    values = Socket.getaddrinfo(host, nil, Socket::AF_INET, Socket::SOCK_STREAM).map { |entry| entry[3] }
    # Resolve only node-entry hosts. Client destination DNS remains proxied.
    values = values.select { |value| public4?(value) }.uniq.sort_by { |value| IPAddr.new(value).to_i }
    StrictFollowSelection.fail!('endpoint_resolution') if values.empty?
    values
  rescue SocketError, SystemCallError
    StrictFollowSelection.fail!('endpoint_resolution')
  end

  def self.prepare(stage, environment: StrictFollowSelection::Environment.new, resolver: nil)
    directory = stage_path(stage, environment)
    selector = StrictFollowSelection::Selector.new(environment)
    selection = selector.capture
    metadata = selection.fetch('metadata')
    # This exists even if later endpoint resolution/build validation fails.
    write_private(directory + '/selection.json', JSON.pretty_generate(metadata) + "\n")
    previous = JSON.parse(environment.read(ROOT + '/settings.json', 131_072))
    StrictFollowSelection.fail!('source_invalid') unless previous.is_a?(Hash)
    old_nodes = previous.fetch('nodes', [])
    StrictFollowSelection.fail!('source_invalid') unless old_nodes.is_a?(Array) && old_nodes.length <= 16 && old_nodes.all? { |entry| entry.is_a?(Hash) }
    nodes = selection.fetch('nodes')
    resolve = resolver || method(:resolve_node)
    dns_cache = {}
    selected = nodes.map do |node|
      host = node.fetch('server')
      port = node.fetch('port')
      StrictFollowSelection.fail!('source_invalid') unless host.is_a?(String) && port.is_a?(Integer) && port.between?(1, 65_535)
      addresses = dns_cache[host] ||= resolve.call(host)
      StrictFollowSelection.fail!('endpoint_resolution') unless addresses.is_a?(Array) && !addresses.empty? && addresses.all? { |ip| public4?(ip) }
      addresses = addresses.uniq.sort_by { |ip| IPAddr.new(ip).to_i }
      fingerprint = metadata.fetch('node_fingerprints').fetch(node.fetch('name'))
      old = old_nodes.find do |entry|
        entry.is_a?(Hash) && entry['name'] == node['name'] && entry['server'] == host &&
          entry['port'] == port && entry['node_identity'] == fingerprint && addresses.include?(entry['ip'])
      end
      {'name' => node.fetch('name'), 'ip' => old ? old.fetch('ip') : addresses.first,
       'server' => host, 'port' => port, 'node_identity' => fingerprint}
    end
    mod = StrictFollowSelection.yaml(environment.read('/etc/openclash/overwrite/claude-only').lines.drop(1).join)
    listener = mod.fetch('listeners+').find { |entry| entry.is_a?(Hash) && entry['name'] == 'ssh-protected-targets' }
    users = listener.fetch('users')
    protected = mod.fetch('rules!').map do |rule|
      match = rule.is_a?(String) && rule.match(/\AIP-CIDR,([0-9.]+\/32),SSH代理,no-resolve\z/)
      match && match[1]
    end.compact.uniq
    StrictFollowSelection.fail!('source_invalid') unless protected.length.between?(0, 256)
    payload = StrictFollowSelection.yaml(environment.read('/etc/openclash/rule_provider/Claude_Anthropic_guard.yaml')).fetch('payload')
    StrictFollowSelection.fail!('source_invalid') unless payload.is_a?(Array) && payload.all? { |item| item.is_a?(String) }
    domains = payload.map { |item| item.sub(/\A\+?\./, '').sub(/\ADOMAIN-SUFFIX,/, '') }.uniq.sort
    settings = {
      'nodes' => selected, 'protected_cidrs' => protected, 'claude_domains' => domains,
      'socks_users' => users, 'controller_secret' => previous.fetch('controller_secret'),
      'redir_port' => 18992, 'dns_port' => 18993, 'socks_port' => 18997, 'controller_port' => 19090,
      'selection_identity' => metadata.fetch('identity')
    }
    selection.fetch('roles').each { |role, name| settings[role] = name }
    endpoints = selected.map { |entry| {'ip' => entry.fetch('ip'), 'port' => entry.fetch('port')} }.uniq
    guard = {'uid' => 454, 'bridge' => 'br-strict', 'subnet' => '192.168.50.0/24',
      'gateway' => '192.168.50.1', 'home_gateway' => '192.168.1.1', 'home_socks_port' => 17897,
      'redir_port' => 18992, 'dns_port' => 18993, 'socks_port' => 18997,
      'controller_port' => 19090, 'allowed_nodes4' => endpoints}
    selector.verify(metadata)
    write_private(directory + '/source.yaml', YAML.dump({'proxies' => JSON.parse(JSON.generate(nodes))}))
    write_private(directory + '/settings.json', JSON.pretty_generate(settings) + "\n")
    write_private(directory + '/guard-settings.json', JSON.pretty_generate(guard) + "\n")
    {'prepared' => true, 'identity' => metadata.fetch('identity'), 'nodes' => selected.length,
     'endpoint_tuples' => endpoints.length, 'claude_domains' => domains.length, 'ssh_targets' => protected.length}
  rescue StandardError => error
    error = StrictFollowSelection::Error.new('preparation_invalid') unless error.is_a?(StrictFollowSelection::Error)
    if directory
      write_private(directory + '/selection-error.json', JSON.pretty_generate(StrictFollowSelection.error_result(error, environment)) + "\n")
    end
    raise error
  end
end

if $PROGRAM_NAME == __FILE__
  begin
    StrictFollowSelection.fail!('invalid_arguments') unless ARGV.length == 1
    File.umask(0077)
    environment = StrictFollowSelection::Environment.new
    puts JSON.generate(StrictFollowPrepare.prepare(ARGV[0], environment: environment))
  rescue StandardError => error
    result = StrictFollowSelection.error_result(error, environment)
    puts JSON.generate(result)
    warn 'STRICT_PREPARATION_' + result.fetch('code').upcase
    exit 1
  end
end
