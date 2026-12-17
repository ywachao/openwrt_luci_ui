#!/usr/bin/env ruby
# frozen_string_literal: true

# Generate an atomic, independent nftables guard. No router commands are run.
require 'json'
require 'ipaddr'
require 'securerandom'

RESERVED4 = %w[
  0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16
  172.16.0.0/12 192.0.0.0/24 192.0.2.0/24 192.88.99.0/24
  192.168.0.0/16 198.18.0.0/15 198.51.100.0/24 203.0.113.0/24
  224.0.0.0/4 240.0.0.0/4
].freeze
PRIVATE4 = %w[10.0.0.0/8 172.16.0.0/12 192.168.0.0/16].map { |v| IPAddr.new(v) }.freeze

def integer_field(object, key, minimum, maximum)
  value = object.fetch(key)
  raise ArgumentError, "invalid #{key}" unless value.is_a?(Integer) && value.between?(minimum, maximum)
  value
end

def ipv4_field(value, field)
  raise ArgumentError, "invalid #{field}" unless value.is_a?(String) && value.match?(/\A\d{1,3}(?:\.\d{1,3}){3}\z/)
  ip = IPAddr.new(value)
  raise ArgumentError, "invalid #{field}" unless ip.ipv4? && ip.to_s == value
  ip
rescue IPAddr::InvalidAddressError
  raise ArgumentError, "invalid #{field}"
end

def generate(config)
  required = %w[uid bridge subnet gateway home_gateway redir_port dns_port socks_port home_socks_port controller_port allowed_nodes4]
  raise ArgumentError, 'invalid configuration fields' unless config.is_a?(Hash) && config.keys.sort == required.sort
  uid = integer_field(config, 'uid', 1, 4_294_967_294)
  bridge = config.fetch('bridge')
  raise ArgumentError, 'invalid bridge' unless bridge.is_a?(String) && bridge.match?(/\Abr-[A-Za-z0-9_.-]{1,12}\z/) && bridge.bytesize <= 15

  subnet_text = config.fetch('subnet')
  raise ArgumentError, 'invalid subnet' unless subnet_text.is_a?(String) && subnet_text.match?(/\A\d{1,3}(?:\.\d{1,3}){3}\/(?:1[6-9]|2\d|30)\z/)
  subnet = IPAddr.new(subnet_text)
  prefix = subnet_text.split('/').last.to_i
  raise ArgumentError, 'invalid subnet' unless subnet.ipv4? && subnet_text == "#{subnet}/#{prefix}" &&
    PRIVATE4.any? { |range| range.include?(subnet.to_range.first) && range.include?(subnet.to_range.last) }

  gateway = ipv4_field(config.fetch('gateway'), 'gateway')
  home_gateway = ipv4_field(config.fetch('home_gateway'), 'home_gateway')
  raise ArgumentError, 'invalid gateway/subnet relationship' unless subnet.include?(gateway) &&
    gateway != subnet.to_range.first && gateway != subnet.to_range.last && !subnet.include?(home_gateway)
  raise ArgumentError, 'invalid home_gateway' unless PRIVATE4.any? { |range| range.include?(home_gateway) }

  ports = %w[redir_port dns_port socks_port controller_port].to_h do |key|
    [key, integer_field(config, key, 1024, 65_535)]
  end
  raise ArgumentError, 'duplicate listener ports' unless ports.values.uniq.length == ports.length
  home_socks = integer_field(config, 'home_socks_port', 1024, 65_535)
  nodes = config.fetch('allowed_nodes4')
  raise ArgumentError, 'invalid allowed_nodes4' unless nodes.is_a?(Array) && nodes.length.between?(1, 256)
  reserved = RESERVED4.map { |value| IPAddr.new(value) }
  nodes = nodes.map do |node|
    raise ArgumentError, 'invalid allowed_nodes4 entry' unless node.is_a?(Hash) && node.keys.sort == %w[ip port]
    ip = ipv4_field(node.fetch('ip'), 'allowed_nodes4 ip')
    raise ArgumentError, 'non-public allowed_nodes4 ip' if reserved.any? { |range| range.include?(ip) }
    port = integer_field(node, 'port', 1, 65_535)
    [ip.to_s, port]
  end.uniq.sort_by { |ip, port| [IPAddr.new(ip).to_i, port] }

  redir, dns, socks, controller = ports.values_at('redir_port', 'dns_port', 'socks_port', 'controller_port')
  table = 'inet strict_guard'
  lines = [
    '# Generated strict Wi-Fi guard. Apply this entire file in one nft -f transaction.',
    '# TCP proxy only; unsupported UDP and every strict-network IPv6 path fail closed.',
    "add table #{table}",
    "add set #{table} allow_nodes4 { type ipv4_addr . inet_service; }",
    "add set #{table} reserved4 { type ipv4_addr; flags interval; auto-merge; }",
    "add chain #{table} ingress_guard { type filter hook prerouting priority -190; policy accept; }",
    "add chain #{table} strict_nat { type nat hook prerouting priority -175; policy accept; }",
    "add chain #{table} strict_input { type filter hook input priority -190; policy accept; }",
    "add chain #{table} strict_forward { type filter hook forward priority -190; policy accept; }",
    "add chain #{table} strict_output { type filter hook output priority -190; policy accept; }",
    "add chain #{table} uid_output",
    *%w[ingress_guard strict_nat strict_input strict_forward strict_output uid_output].map { |chain| "flush chain #{table} #{chain}" },
    "flush set #{table} allow_nodes4",
    "flush set #{table} reserved4",
    "add element #{table} allow_nodes4 { #{nodes.map { |ip, port| "#{ip} . #{port}" }.join(', ')} }",
    "add element #{table} reserved4 { #{RESERVED4.join(', ')} }",

    # DHCP before assignment is the only permitted source outside the strict subnet.
    "add rule #{table} ingress_guard iifname \"#{bridge}\" meta nfproto ipv6 counter drop",
    "add rule #{table} ingress_guard iifname \"#{bridge}\" ip saddr 0.0.0.0 ip daddr 255.255.255.255 udp sport 68 udp dport 67 counter accept",
    "add rule #{table} ingress_guard iifname \"#{bridge}\" ip saddr != #{subnet_text} counter drop",

    # This NAT priority precedes OpenClash's mangle/TPROXY and normal dstnat hooks.
    "add rule #{table} strict_nat iifname \"#{bridge}\" meta nfproto ipv4 meta l4proto { tcp, udp } th dport 53 counter redirect to :#{dns}",
    "add rule #{table} strict_nat iifname \"#{bridge}\" ip daddr #{home_gateway} tcp dport #{home_socks} counter redirect to :#{socks}",
    # A dedicated, authenticated read-only manifest service, never LuCI/admin.
    "add rule #{table} strict_nat iifname \"#{bridge}\" ip daddr #{home_gateway} tcp dport 19443 counter redirect to :19443",
    "add rule #{table} strict_nat iifname \"#{bridge}\" ip daddr @reserved4 counter return",
    "add rule #{table} strict_nat iifname \"#{bridge}\" fib daddr type local counter return",
    "add rule #{table} strict_nat iifname \"#{bridge}\" meta nfproto ipv4 meta l4proto tcp counter redirect to :#{redir}",

    # No generic established/related allowance: only our exact redirected services.
    "add rule #{table} strict_input iifname \"#{bridge}\" meta nfproto ipv6 counter drop",
    "add rule #{table} strict_input iifname \"#{bridge}\" ip daddr { #{gateway}, 255.255.255.255 } udp sport 68 udp dport 67 counter accept",
    "add rule #{table} strict_input iifname \"#{bridge}\" ct direction original ct status dnat ip daddr #{gateway} tcp dport { #{redir}, #{dns}, #{socks} } counter accept",
    "add rule #{table} strict_input iifname \"#{bridge}\" ct direction original ct status dnat ip daddr #{gateway} udp dport #{dns} counter accept",
    "add rule #{table} strict_input iifname \"#{bridge}\" ct direction original ip daddr #{gateway} tcp dport 19443 counter accept",
    "add rule #{table} strict_input iifname \"#{bridge}\" counter reject with icmpx type admin-prohibited",

    # A missing redirection or dead proxy can never expose an ordinary WAN path.
    "add rule #{table} strict_forward iifname \"#{bridge}\" meta nfproto ipv6 counter drop",
    "add rule #{table} strict_forward oifname \"#{bridge}\" meta nfproto ipv6 counter drop",
    "add rule #{table} strict_forward iifname \"#{bridge}\" counter reject with icmpx type admin-prohibited",
    "add rule #{table} strict_forward oifname \"#{bridge}\" counter reject with icmpx type admin-prohibited",

    # Run after conntrack lookup (-200) and before OpenClash's output rewriting.
    "add rule #{table} strict_output oifname \"#{bridge}\" meta nfproto ipv6 counter drop",
    "add rule #{table} strict_output meta skuid #{uid} counter jump uid_output",
    "add rule #{table} uid_output meta nfproto ipv6 counter reject with icmpx type admin-prohibited",
    "add rule #{table} uid_output meta nfproto ipv4 meta l4proto tcp ip daddr . tcp dport @allow_nodes4 counter accept",
    "add rule #{table} uid_output oifname \"#{bridge}\" ip daddr #{subnet_text} ct direction reply tcp sport { #{redir}, #{dns}, #{socks} } counter accept",
    "add rule #{table} uid_output oifname \"#{bridge}\" ip daddr #{subnet_text} ct direction reply udp sport #{dns} counter accept",
    "add rule #{table} uid_output oifname \"lo\" ip saddr 127.0.0.1 ip daddr 127.0.0.1 ct direction reply tcp sport #{controller} counter accept",
    "add rule #{table} uid_output counter reject with icmpx type admin-prohibited",
    ''
  ]
  lines.join("\n")
rescue IPAddr::InvalidAddressError
  raise ArgumentError, 'invalid subnet'
end

begin
  raise ArgumentError, 'usage: build-guard.rb private-input.json output.nft' unless ARGV.length == 2
  input, output = ARGV.map { |value| File.expand_path(value) }
  raise ArgumentError, 'input and output must differ' if input == output
  raise ArgumentError, 'configuration too large' if File.size(input) > 1_048_576
  config = JSON.parse(File.binread(input))
  result = generate(config)
  temporary = File.join(File.dirname(output), ".strict-guard-#{Process.pid}-#{SecureRandom.hex(8)}")
  begin
    File.open(temporary, File::WRONLY | File::CREAT | File::EXCL, 0o600) do |file|
      file.write(result)
      file.flush
      file.fsync
    end
    File.rename(temporary, output)
    File.chmod(0o600, output)
  ensure
    File.unlink(temporary) if File.exist?(temporary)
  end
rescue ArgumentError, KeyError, JSON::ParserError, SystemCallError => e
  # Deliberately omit input values: endpoint metadata belongs in private files.
  warn "strict guard generation failed (#{e.class}): #{e.is_a?(ArgumentError) || e.is_a?(KeyError) ? e.message : 'invalid or unavailable input/output'}"
  exit 1
end
