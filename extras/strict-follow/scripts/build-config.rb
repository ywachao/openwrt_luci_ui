#!/usr/bin/env ruby
# Input files and the generated configuration contain secrets. Never log values.
require 'yaml'
require 'json'
require 'ipaddr'
require 'tempfile'

class StrictBuildError < StandardError; end

def ensure_value(condition, message)
  raise StrictBuildError, message unless condition
end

def text_value(value, limit = 255)
  value.is_a?(String) && !value.empty? && value.valid_encoding? &&
    value.bytesize <= limit && value !~ /[\x00-\x1f\x7f]/
end

def domain_value(value)
  value.is_a?(String) && value.bytesize <= 253 &&
    value.split('.', -1).all? { |label| label =~ /\A[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\z/ }
end

def ip_value(value)
  IPAddr.new(value)
rescue ArgumentError, IPAddr::InvalidAddressError
  nil
end

def validate_tree(value, depth = 0, budget = [0])
  budget[0] += 1
  ensure_value(depth <= 32 && budget[0] <= 100_000, 'Input structure exceeds bounds')
  case value
  when Hash
    ensure_value(value.keys.all? { |key| key.is_a?(String) }, 'Invalid mapping keys')
    value.each_value { |child| validate_tree(child, depth + 1, budget) }
  when Array
    value.each { |child| validate_tree(child, depth + 1, budget) }
  when String, Integer, Float, TrueClass, FalseClass, NilClass
    ensure_value(!value.is_a?(String) || value.valid_encoding?, 'Invalid text encoding')
  else
    raise StrictBuildError, 'Unsupported scalar value'
  end
end

def option_hash(node, name)
  node[name] ||= {}
  ensure_value(node[name].is_a?(Hash), 'Invalid transport options')
  node[name]
end

def existing_host(headers)
  ensure_value(headers.is_a?(Hash), 'Invalid transport headers')
  key = headers.keys.find { |candidate| candidate.downcase == 'host' }
  return nil unless key
  value = headers[key]
  value = value.first if value.is_a?(Array)
  ensure_value(text_value(value), 'Invalid transport host')
  value
end

def preserve_xhttp_identity(node, original_host)
  # Mihomo v1.19.34 keeps the TCP dial target separate from both TLS SNI and
  # HTTP authority. Preserve their original defaults before replacing server.
  ensure_value(node['tls'] == true, 'XHTTP requires TLS in strict mode')
  options = option_hash(node, 'xhttp-opts')
  known = %w[path host mode headers no-grpc-header x-padding-bytes
    x-padding-obfs-mode x-padding-key x-padding-header x-padding-placement
    x-padding-method uplink-http-method session-placement session-key
    session-table session-length seq-placement seq-key uplink-data-placement
    uplink-data-key uplink-chunk-size sc-max-each-post-bytes
    sc-min-posts-interval-ms reuse-settings download-settings]
  ensure_value((options.keys - known).empty?, 'Unsupported XHTTP options')
  # download-settings may override server/port and select another dialer target.
  # The independent guard only permits the selected node's single TCP tuple.
  ensure_value(options['download-settings'].nil?, 'Additional XHTTP download transport unsupported')
  ensure_value([nil, '', 'auto', 'packet-up', 'stream-up', 'stream-one'].include?(options['mode']),
    'Unsupported XHTTP mode')
  alpn = node['alpn']
  ensure_value(alpn.nil? || (alpn.is_a?(Array) &&
    alpn.all? { |protocol| %w[h2 http/1.1].include?(protocol) }), 'TCP XHTTP ALPN required')
  # Dynamic ECH may perform an additional bootstrap lookup before the tunnel
  # exists. Extra TLS wrappers are outside this single-target transport subset.
  %w[ech-opts shadow-tls-opts restls-opts jls-opts].each do |key|
    ensure_value(node[key].nil? || (node[key].is_a?(Hash) && node[key].empty?),
      'Unsupported XHTTP security wrapper')
  end
  ensure_value(node['servername'].nil? || node['servername'] == '' || text_value(node['servername']),
    'Invalid XHTTP TLS identity')
  ensure_value(options['host'].nil? || options['host'] == '' || text_value(options['host']),
    'Invalid XHTTP authority')
  tls_identity = text_value(node['servername']) ? node['servername'] : original_host
  request_host = options['host'].to_s.empty? ? tls_identity : options['host']
  ensure_value(text_value(tls_identity) && text_value(request_host), 'Invalid XHTTP identity')
  ensure_value(request_host !~ /[\s\/?#@]/, 'Invalid XHTTP authority')
  if options['headers']
    ensure_value(options['headers'].is_a?(Hash) && options['headers'].all? { |key, value|
      key.match?(/\A[!#$%&'*+.^_`|~0-9A-Za-z-]+\z/) && value.is_a?(String) &&
        value.valid_encoding? && value !~ /[\x00-\x1f\x7f]/
    }, 'Invalid XHTTP headers')
  end
  # Explicit SNI and authority can intentionally differ; never conflate them.
  node['servername'] = tls_identity if domain_value(original_host) && !ip_value(original_host) &&
    !text_value(node['servername'])
  options['host'] = request_host if options['host'].to_s.empty?
end

def preserve_transport_identity(node, original_host, type)
  network = node.fetch('network', 'tcp')
  if network == 'xhttp'
    ensure_value(type == 'vless', 'XHTTP requires VLESS')
    preserve_xhttp_identity(node, original_host)
    return
  end
  if %w[vmess vless].include?(type)
    ensure_value(%w[tcp ws http h2 grpc].include?(network), 'Unsupported transport network')
  elsif type == 'trojan'
    ensure_value(%w[tcp ws grpc].include?(network), 'Unsupported Trojan transport')
  end
  if type == 'ss' && node['plugin']
    ensure_value(%w[obfs v2ray-plugin shadow-tls restls].include?(node['plugin']), 'Unsupported SS plugin')
  end
  return unless domain_value(original_host) && !ip_value(original_host)
  if %w[vmess vless].include?(type)
    host = original_host
    if network == 'ws'
      ws = option_hash(node, 'ws-opts')
      headers = option_hash(ws, 'headers')
      host = existing_host(headers) || original_host
      headers['Host'] = original_host unless existing_host(headers)
    elsif network == 'http'
      http = option_hash(node, 'http-opts')
      headers = option_hash(http, 'headers')
      headers['Host'] = [original_host] unless existing_host(headers)
    elsif network == 'h2'
      h2 = option_hash(node, 'h2-opts')
      # A missing h2 authority has transport-specific defaults; do not guess.
      ensure_value(h2['host'].is_a?(Array) && !h2['host'].empty?, 'Explicit h2 hosts required')
    end
    node['servername'] = host unless text_value(node['servername'])
  elsif %w[trojan hysteria hysteria2 tuic http].include?(type)
    node['sni'] = original_host unless text_value(node['sni'])
  elsif type == 'socks5'
    # Mihomo 1.19.34 has no socks5 SNI override; pinning its TLS host is unsafe.
    ensure_value(node['tls'] != true, 'TLS SOCKS hostname pinning unsupported')
  elsif type == 'ss' && node['plugin']
    plugin = node['plugin']
    ensure_value(%w[obfs v2ray-plugin shadow-tls restls].include?(plugin), 'Unsupported SS plugin')
    opts = option_hash(node, 'plugin-opts')
    opts['host'] = original_host unless text_value(opts['host'])
  end
end

def private_ranges
  %w[0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16
     172.16.0.0/12 192.0.0.0/24 192.0.2.0/24 192.168.0.0/16 198.18.0.0/15
     198.51.100.0/24 203.0.113.0/24 224.0.0.0/4 240.0.0.0/4]
end

begin
  ensure_value(ARGV.length == 3, 'Expected three file arguments')
  source_path, settings_path, output_path = ARGV
  ensure_value(File.size(source_path) <= 8 * 1024 * 1024, 'Subscription too large')
  ensure_value(File.size(settings_path) <= 128 * 1024, 'Settings too large')
  source = YAML.safe_load(File.read(source_path), permitted_classes: [], permitted_symbols: [], aliases: true)
  settings = JSON.parse(File.read(settings_path))
  validate_tree(source)
  validate_tree(settings)
  ensure_value(source.is_a?(Hash) && settings.is_a?(Hash), 'Expected input mappings')
  raw_nodes = source['proxies']
  selected = settings['nodes']
  ensure_value(raw_nodes.is_a?(Array) && raw_nodes.length <= 4096, 'Invalid source nodes')
  ensure_value(selected.is_a?(Array) && selected.length.between?(1, 16), 'Invalid selected nodes')
  reserved = %w[DIRECT REJECT GLOBAL COMPATIBLE STRICT_GENERAL STRICT_CLAUDE STRICT_SSH]
  selected_names = selected.map do |entry|
    ensure_value(entry.is_a?(Hash) && text_value(entry['name'], 256), 'Invalid selected node entry')
    ensure_value(!reserved.include?(entry['name']), 'Reserved node name')
    address = ip_value(entry['ip'])
    ensure_value(address && address.ipv4? && !entry['ip'].include?('/'), 'IPv4 endpoint required')
    entry['name']
  end
  ensure_value(selected_names.uniq.length == selected_names.length, 'Duplicate selected nodes')
  group_nodes = %w[general_node claude_node ssh_node].map do |key|
    name = settings[key]
    ensure_value(selected_names.include?(name), 'Selected group node missing')
    name
  end
  allowed_types = %w[ss vmess vless trojan http socks5 hysteria hysteria2 tuic]
  output_nodes = selected.map do |entry|
    matches = raw_nodes.select { |candidate| candidate.is_a?(Hash) && candidate['name'] == entry['name'] }
    ensure_value(matches.length == 1, 'Selected node missing or ambiguous')
    node = Marshal.load(Marshal.dump(matches.first))
    type = node['type']
    ensure_value(allowed_types.include?(type), 'Unsupported node type')
    ensure_value(text_value(node['server']), 'Invalid node server')
    ensure_value(node['port'].is_a?(Integer) && node['port'].between?(1, 65535), 'Invalid node port')
    ensure_value(!node['dialer-proxy'] || node['dialer-proxy'].empty?, 'Chained dialer unsupported')
    ensure_value(!node['ports'] || node['ports'].to_s.empty?, 'Port hopping unsupported')
    ensure_value(!node['realm-opts'] || node['realm-opts'].empty?, 'Additional endpoint unsupported')
    original_server = node['server']
    original_ip = ip_value(original_server)
    if original_ip
      ensure_value(original_ip == ip_value(entry['ip']), 'Literal endpoint changed')
    else
      ensure_value(domain_value(original_server), 'Invalid endpoint hostname')
    end
    preserve_transport_identity(node, original_server, type)
    node['server'] = entry['ip']
    node['udp'] = false
    node.delete('dialer-proxy')
    node.delete('routing-mark')
    node.delete('interface-name')
    node
  end
  domains = settings['claude_domains']
  ensure_value(domains.is_a?(Array) && domains.length.between?(5, 256), 'Invalid Claude domains')
  ensure_value(domains.all? { |domain| domain_value(domain) && !ip_value(domain) }, 'Invalid Claude domain')
  domains = domains.map(&:downcase).uniq.sort
  ensure_value(%w[claude.ai anthropic.com].all? { |domain| domains.include?(domain) }, 'Claude roots missing')
  protected = settings['protected_cidrs']
  ensure_value(protected.is_a?(Array) && protected.length.between?(0, 256), 'Invalid SSH target count')
  ensure_value(protected.uniq.length == protected.length, 'Duplicate SSH targets')
  protected.each do |cidr|
    ensure_value(cidr.is_a?(String) && cidr.end_with?('/32'), 'Single IPv4 target required')
    addr = ip_value(cidr)
    ensure_value(addr && addr.ipv4?, 'Invalid SSH target')
  end
  users = settings['socks_users']
  ensure_value(users.is_a?(Array) && users.length.between?(1, 4), 'SOCKS authentication required')
  users.each do |user|
    ensure_value(user.is_a?(Hash) && user.keys.sort == %w[password username], 'Invalid SOCKS user')
    ensure_value(text_value(user['username']) && text_value(user['password']), 'Invalid SOCKS credentials')
    ensure_value(user['username'].bytesize <= 255 && user['password'].bytesize <= 255, 'SOCKS credentials too long')
  end
  secret = settings['controller_secret']
  ensure_value(text_value(secret, 256) && secret.bytesize >= 24, 'Strong controller secret required')
  ports = %w[redir_port dns_port socks_port controller_port].map do |key|
    port = settings[key]
    ensure_value(port.is_a?(Integer) && port.between?(1024, 65535), 'Unprivileged port required')
    port
  end
  ensure_value(ports.uniq.length == 4, 'Listener ports must differ')
  groups = %w[STRICT_GENERAL STRICT_CLAUDE STRICT_SSH].each_with_index.map do |name, index|
    {'name' => name, 'type' => 'select', 'proxies' => [group_nodes[index]], 'empty-fallback' => 'REJECT'}
  end
  rules = domains.map { |domain| "DOMAIN-SUFFIX,#{domain},STRICT_CLAUDE" }
  rules.concat(protected.map { |cidr| "IP-CIDR,#{cidr},STRICT_SSH,no-resolve" })
  rules.concat(private_ranges.map { |cidr| "IP-CIDR,#{cidr},REJECT,no-resolve" })
  rules << 'IP-CIDR6,::/0,REJECT,no-resolve'
  rules << 'MATCH,STRICT_GENERAL'
  doh = ['https://1.1.1.1/dns-query#STRICT_GENERAL', 'https://8.8.8.8/dns-query#STRICT_GENERAL']
  config = {
    'mode' => 'rule', 'log-level' => 'warning', 'ipv6' => false,
    'allow-lan' => true, 'bind-address' => '0.0.0.0', 'redir-port' => ports[0],
    'external-controller' => "127.0.0.1:#{ports[3]}", 'secret' => secret,
    'profile' => {'store-selected' => false, 'store-fake-ip' => false},
    'dns' => {
      'enable' => true, 'listen' => "0.0.0.0:#{ports[1]}", 'ipv6' => false,
      'enhanced-mode' => 'redir-host', 'use-system-hosts' => false, 'use-hosts' => false,
      'respect-rules' => false,
      'default-nameserver' => doh,
      'nameserver' => doh,
      'proxy-server-nameserver' => doh,
      'direct-nameserver' => doh,
      'direct-nameserver-follow-policy' => false,
      'fallback' => []
    },
    'sniffer' => {
      'enable' => true, 'force-dns-mapping' => true, 'parse-pure-ip' => true,
      'override-destination' => true,
      'sniff' => {'HTTP' => {'ports' => [80, '8080-8880']}, 'TLS' => {'ports' => [443, 8443]}}
    },
    'proxies' => output_nodes, 'proxy-groups' => groups, 'rules' => rules,
    'listeners' => [{
      'name' => 'strict-ssh-socks', 'type' => 'socks', 'listen' => '0.0.0.0',
      'port' => ports[2], 'udp' => false, 'proxy' => 'STRICT_SSH', 'users' => users
    }]
  }
  # Remove shared Ruby references so the output needs no YAML anchors/aliases.
  output = YAML.dump(JSON.parse(JSON.generate(config)))
  directory = File.dirname(File.expand_path(output_path))
  Tempfile.create(['.strict-config-', '.yaml'], directory) do |file|
    file.chmod(0600)
    file.write(output)
    file.flush
    file.fsync
    file.close
    File.rename(file.path, output_path)
  end
  File.chmod(0600, output_path)
  puts JSON.generate({'ok' => true, 'nodes' => output_nodes.length, 'groups' => groups.length,
                      'claude_domains' => domains.length, 'ssh_targets' => protected.length,
                      'rules' => rules.length, 'output_mode' => '0600'})
rescue StandardError => error
  # YAML/parser exceptions may contain input snippets and credentials.
  warn "Strict configuration build failed (#{error.class.name}). No input values logged."
  exit 1
end
