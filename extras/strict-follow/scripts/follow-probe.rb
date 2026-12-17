#!/usr/bin/env ruby
# Runs only in the maintenance client namespace. Never logs credentials/targets.
require 'json'
require_relative 'probe-client'

begin
  raise ArgumentError unless ARGV == ['/etc/strict-proxy/settings.json']
  settings = JSON.parse(File.read(ARGV.first))
  dns, addresses = StrictClientProbe.dns_probe
  general = StrictClientProbe.http_probe(StrictClientProbe::HTTP_TARGETS.first)
  claude = StrictClientProbe.http_probe(StrictClientProbe::HTTP_TARGETS.find { |t| t.first == 'anthropic_api' })
  # An application refusal still proves the proxy/DNS/TLS path is usable.
  claude['ok'] = claude['curl_exit'] == 0 && claude['http_code'].between?(200, 499)
  ssh = StrictClientProbe.socks_web_probe(addresses.first, settings.fetch('socks_users').first)
  result = {'ok' => dns['ok'] && general['ok'] && claude['ok'] && ssh['ok'],
            'dns' => dns, 'general' => general, 'claude' => claude, 'ssh_transport' => ssh}
  puts JSON.generate(result)
  exit(result['ok'] ? 0 : 1)
rescue StandardError => error
  puts JSON.generate({'ok' => false, 'error_class' => error.class.name})
  exit 1
end
