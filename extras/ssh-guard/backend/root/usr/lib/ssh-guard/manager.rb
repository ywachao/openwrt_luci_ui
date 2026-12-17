#!/usr/bin/ruby
# SPDX-License-Identifier: MIT
require_relative 'lib'
File.umask(0077)

def emit(value)
  STDOUT.write(JSON.generate(value) + "\n")
end

begin
  raise SshGuard::Error, 'internal' unless Process.uid.zero?
  if ARGV == %w[rpc list]
    emit({ 'status' => {}, 'apply' => { 'payload' => 'String' } })
    exit 0
  end
  manager = SshGuard::Manager.new
  case ARGV
  when %w[rpc call status], ['status']
    emit(manager.status)
  when %w[rpc call apply]
    payload = SshGuard::Validation.rpc_apply(STDIN.read(SshGuard::MAX_INPUT + 1))
    emit(manager.request(payload))
  when ['apply']
    emit(manager.request(STDIN.read(SshGuard::MAX_INPUT + 1)))
  when ['bootstrap']
    emit(manager.bootstrap)
  when ['recover']
    emit(manager.recover)
  else
    if ARGV.length == 2 && ARGV[0] == 'worker'
      emit(manager.perform(ARGV[1]))
    else
      raise SshGuard::Error, 'invalid_request'
    end
  end
rescue SshGuard::Error => error
  emit({ 'ok' => false, 'error' => error.code, 'message' => error.message })
  exit 1
rescue StandardError
  # Exceptions may contain private YAML snippets or configuration paths.
  emit({ 'ok' => false, 'error' => 'internal', 'message' => SshGuard::TEXT['internal'] })
  exit 1
end
