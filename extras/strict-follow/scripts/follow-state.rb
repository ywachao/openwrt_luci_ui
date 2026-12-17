#!/usr/bin/env ruby
# frozen_string_literal: true

# Private transaction state for the strict subscription follower. No node
# credentials, YAML exceptions, or arbitrary error strings are ever emitted.
require 'json'
require 'yaml'
require 'digest'
require 'securerandom'
require 'ipaddr'

module StrictFollow
  class StateError < StandardError; end

  class State
    ROOT = '/etc/strict-proxy'
    SOURCE_ROOT = '/etc/openclash/config'
    STAGE_PREFIX = '/tmp/strict-prepare.'
    FILES = %w[config.yaml settings.json source.yaml guard-settings.json guard.nft selection.json].freeze
    ERRORS = %w[
      prepare_failed capture_failed build_failed config_failed core_check_failed
      guard_check_failed source_changed selection_changed apply_failed probe_failed
      rollback_failed busy stopped intent_unavailable startup_mismatch
      candidate_invalid recovery_failed timeout internal_error invalid_selection
      verification_failed health_failed transaction_failed
      transaction_interrupted home_selection_unavailable switching_subscription
      state_write_failed strict_stop_failed preparation_failed config_build_failed
      guard_build_failed core_validation_failed guard_validation_failed state_changed
      home_selection_changed backup_failed transaction_prepare_failed manually_paused
      config_install_failed strict_start_failed strict_health_failed client_probe_failed
      transaction_commit_failed
    ].freeze
    HEX = /\A[0-9a-f]{64}\z/
    ROLES = %w[general_node claude_node ssh_node].freeze

    def initialize(root: ROOT, source_root: SOURCE_ROOT, stage_prefix: STAGE_PREFIX,
                   active_source_reader: nil, running_reader: nil,
                   expected_uid: 0, clock: nil)
      @root = File.expand_path(root)
      @source_root = File.expand_path(source_root)
      @stage_prefix = stage_prefix
      @expected_uid = expected_uid
      @active_source_reader = active_source_reader || method(:uci_source)
      @running_reader = running_reader || method(:strict_running?)
      @clock = clock || -> { Time.now.utc.strftime('%Y-%m-%dT%H:%M:%SZ') }
    end

    def init
      locked do
        state = read_state
        unless state
          running = @running_reader.call == true
          state = blank_state.merge('desired_running' => running,
            'status' => running ? 'needs-sync' : 'paused')
          write_state(state)
        end
        public_state(state)
      end
    end

    def desired?
      locked { (read_state || {})['desired_running'] == true }
    end

    def intent(on)
      raise StateError unless on == true || on == false
      locked do
        state = read_state || blank_state
        state['desired_running'] = on
        state['status'] = if !on
                            'paused'
                          elsif state['blocked'] || pending?
                            'blocked'
                          elsif state['applied']
                            'synced'
                          else
                            'needs-sync'
                          end
        write_state(state)
        public_state(state)
      end
    end

    # Compare logical source/selection identity only, not DNS pin addresses.
    def same?(stage)
      locked do
        selection = stage_selection(stage)
        state = read_state || {}
        state.dig('applied', 'identity') == selection['identity']
      end
    end

    # No controller is needed to distinguish an active subscription change.
    def source_current?
      locked do
        applied = (read_state || {})['applied']
        applied && source_matches?(applied)
      end
    end

    def begin_transaction(stage)
      locked do
        state = require_state
        raise StateError unless state['desired_running'] == true
        selection = stage_selection(stage)
        manifest = build_manifest(stage)
        pending = {
          'version' => 1, 'kind' => 'candidate', 'started_at' => now,
          'selection' => selection, 'manifest' => manifest
        }
        atomic_json(pending_path, pending)
        state['blocked'] = true
        state['status'] = 'pending'
        state['requested'] = selection
        state.delete('error')
        write_state(state)
        {'ok' => true, 'status' => 'pending'}
      end
    end

    def finish(stage)
      locked do
        state = require_state
        raise StateError unless state['desired_running'] == true
        selection = stage_selection(stage)
        pending = read_pending
        raise StateError unless pending && pending['kind'] == 'candidate'
        raise StateError unless pending['selection'] == selection
        raise StateError unless valid_manifest?(pending['manifest'])
        raise StateError unless build_manifest(stage) == pending['manifest']
        raise StateError unless build_manifest(@root, installed: true) == pending['manifest']
        raise StateError unless source_matches?(selection)
        state['blocked'] = false
        state['status'] = 'synced'
        state['applied'] = selection
        state['manifest'] = pending['manifest']
        state['requested'] = selection
        state.delete('error')
        # If interruption occurs before unlink, the remaining pending marker
        # still blocks boot until the follower completes another transaction.
        write_state(state)
        secure_stat(pending_path, modes: [0o600])
        File.unlink(pending_path)
        fsync_directory
        {'ok' => true, 'status' => 'synced'}
      end
    end

    def error(code, block: false)
      locked do
        state = require_state
        code = ERRORS.include?(code) ? code : 'internal_error'
        if block && state['desired_running'] == true
          # A stub cannot authorize a transaction start. It survives reboot
          # when preparation failed before any complete candidate existed.
          atomic_json(pending_path, {
            'version' => 1, 'kind' => 'blocked', 'started_at' => now,
            'error' => code
          })
        end
        state['blocked'] = true if block || pending?
        state['status'] = if state['desired_running'] != true
                            'paused'
                          elsif state['blocked']
                            'blocked'
                          else
                            'error'
                          end
        state['error'] = code
        write_state(state)
        public_state(state)
      end
    end

    def startup_check(internal: false, transaction: false)
      locked do
        state = require_state
        return false unless state['desired_running'] == true
        pending = read_pending
        if pending
          return false unless internal && transaction
          return false unless pending['kind'] == 'candidate' && valid_manifest?(pending['manifest'])
          return false unless build_manifest(@root, installed: true) == pending['manifest']
          return source_matches?(pending.fetch('selection'))
        end
        return false if state['blocked']
        return false unless state['applied'] && valid_manifest?(state['manifest'])
        return false unless build_manifest(@root, installed: true) == state['manifest']
        source_matches?(state['applied'])
      end
    end

    def status
      locked do
        public_state(read_state || blank_state).merge('pending' => pending?,
          'running' => @running_reader.call == true)
      end
    end

    def healthy
      locked do
        state = require_state
        return false unless state['desired_running'] == true && !state['blocked'] && !pending?
        return false unless state['applied'] && valid_manifest?(state['manifest'])
        return false unless build_manifest(@root, installed: true) == state['manifest']
        return false unless source_matches?(state['applied'])
        if state['status'] != 'synced' || state.key?('error')
          state['status'] = 'synced'
          state.delete('error')
          write_state(state)
        end
        true
      end
    end

    private

    def blank_state
      {'version' => 1, 'desired_running' => false, 'blocked' => false,
       'status' => 'uninitialized', 'updated_at' => now}
    end

    def now
      @clock.call
    end

    def state_path
      File.join(@root, 'follow-state.json')
    end

    def pending_path
      File.join(@root, 'follow-pending.json')
    end

    def ensure_directory(path, private_mode: false)
      s = File.lstat(path)
      raise StateError unless s.directory? && !s.symlink? && s.uid == @expected_uid
      raise StateError unless (s.mode & 0o022).zero?
      raise StateError if private_mode && (s.mode & 0o777) != 0o700
      raise StateError unless File.realpath(path) == File.expand_path(path)
      true
    end

    def secure_stat(path, modes: nil)
      s = File.lstat(path)
      raise StateError unless s.file? && !s.symlink? && s.uid == @expected_uid
      raise StateError unless (s.mode & 0o022).zero?
      raise StateError if modes && !modes.include?(s.mode & 0o777)
      s
    end

    def read_secure(path, limit:, modes: nil)
      s = secure_stat(path, modes: modes)
      raise StateError if s.size > limit
      value = File.binread(path)
      raise StateError if value.bytesize > limit
      value.force_encoding(Encoding::UTF_8)
      raise StateError unless value.valid_encoding?
      value
    end

    def read_json(path, optional: false)
      return nil if optional && !File.exist?(path) && !File.symlink?(path)
      value = JSON.parse(read_secure(path, limit: 1_048_576, modes: [0o600]))
      raise StateError unless value.is_a?(Hash)
      value
    end

    def read_state
      state = read_json(state_path, optional: true)
      return nil unless state
      raise StateError unless state['version'] == 1 &&
        [true, false].include?(state['desired_running']) &&
        [true, false].include?(state['blocked'])
      state
    end

    def require_state
      read_state || raise(StateError)
    end

    def pending?
      File.exist?(pending_path) || File.symlink?(pending_path)
    end

    def read_pending
      p = read_json(pending_path, optional: true)
      return nil unless p
      raise StateError unless p['version'] == 1 && %w[candidate blocked].include?(p['kind'])
      p
    end

    def locked
      ensure_directory(@root)
      lock_path = File.join(@root, '.follow-state.lock')
      flags = File::RDWR | File::CREAT
      flags |= File::NOFOLLOW if defined?(File::NOFOLLOW)
      File.open(lock_path, flags, 0o600) do |lock|
        secure_stat(lock_path, modes: [0o600])
        lock.flock(File::LOCK_EX)
        yield
      ensure
        lock.flock(File::LOCK_UN) rescue nil
      end
    end

    def atomic_json(path, value)
      if File.exist?(path) || File.symlink?(path)
        secure_stat(path, modes: [0o600])
      end
      temporary = File.join(@root, '.follow-state-' + SecureRandom.hex(12))
      begin
        File.open(temporary, File::WRONLY | File::CREAT | File::EXCL, 0o600) do |file|
          file.write(JSON.pretty_generate(value) + "\n")
          file.flush
          file.fsync
        end
        File.rename(temporary, path)
        fsync_directory
      ensure
        File.unlink(temporary) if File.exist?(temporary)
      end
    end

    def fsync_directory
      File.open(@root, File::RDONLY) { |directory| directory.fsync }
    rescue Errno::EINVAL, Errno::EBADF
      # macOS fixture filesystems may not implement directory fsync. Linux
      # overlayfs does; data file fsync is still mandatory on both platforms.
      nil
    end

    def write_state(state)
      state['updated_at'] = now
      atomic_json(state_path, state)
    end

    def text?(value, limit = 256)
      value.is_a?(String) && !value.empty? && value.valid_encoding? &&
        value.bytesize <= limit && value !~ /[\x00-\x1f\x7f]/
    end

    def selection(value)
      raise StateError unless value.is_a?(Hash) && value['schema'] == 1
      %w[identity source_sha256 runtime_sha256].each do |key|
        raise StateError unless value[key].is_a?(String) && value[key].match?(HEX)
      end
      source_path = value['source_path']
      raise StateError unless text?(source_path, 4096) && source_path.start_with?(@source_root + '/') &&
        source_path.end_with?('.yaml', '.yml') && File.expand_path(source_path) == source_path &&
        File.dirname(source_path) == @source_root && !File.basename(source_path).start_with?('.')
      runtime_path = value['runtime_path']
      raise StateError unless text?(runtime_path, 4096) &&
        runtime_path == File.join(File.dirname(@source_root), File.basename(source_path))
      %w[home_pid home_start].each do |key|
        raise StateError unless value[key].is_a?(String) && value[key].match?(/\A[0-9]{1,24}\z/)
      end
      roles = value['role_names']
      raise StateError unless roles.is_a?(Hash) && roles.keys.sort == ROLES.sort &&
        roles.values.all? { |name| text?(name) }
      fingerprints = value['node_fingerprints']
      raise StateError unless fingerprints.is_a?(Hash) && fingerprints.length.between?(1, 16) &&
        fingerprints.keys.sort == roles.values.uniq.sort && fingerprints.values.all? { |v| v.is_a?(String) && v.match?(HEX) }
      value.select { |key, _| %w[schema identity source_path source_sha256 runtime_path runtime_sha256 home_pid home_start role_names node_fingerprints].include?(key) }
    end

    def stage_selection(stage)
      validate_stage(stage)
      selection(read_json(File.join(stage, 'selection.json')))
    end

    def validate_stage(stage)
      raise StateError unless text?(stage, 4096) && File.expand_path(stage) == stage &&
        stage.start_with?(@stage_prefix) && stage[@stage_prefix.length..].to_s.match?(/\A[a-zA-Z0-9._-]+\z/)
      ensure_directory(stage, private_mode: true)
    end

    def canonical(value, depth = 0, budget = [0])
      budget[0] += 1
      raise StateError if depth > 48 || budget[0] > 200_000
      case value
      when Hash
        raise StateError unless value.keys.all? { |key| key.is_a?(String) }
        value.keys.sort.to_h { |key| [key, canonical(value[key], depth + 1, budget)] }
      when Array
        value.map { |entry| canonical(entry, depth + 1, budget) }
      when String, Integer, Float, TrueClass, FalseClass, NilClass
        value
      else
        raise StateError
      end
    end

    def ssh_rule?(rule)
      return false unless rule.is_a?(String)
      match = rule.match(/\AIP-CIDR,([0-9]+(?:\.[0-9]+){3})\/32,STRICT_SSH,no-resolve\z/)
      return false unless match
      ip = IPAddr.new(match[1])
      ip.ipv4? && ip.to_s == match[1]
    rescue IPAddr::InvalidAddressError
      false
    end

    def file_digest(directory, name, installed: false)
      path = File.join(directory, name)
      modes = name == 'config.yaml' && installed ? [0o600, 0o640] : [0o600]
      bytes = read_secure(path, limit: 8_388_608, modes: modes)
      if name == 'config.yaml'
        value = YAML.safe_load(bytes, aliases: true)
        raise StateError unless value.is_a?(Hash)
        value = value.dup
        value['rules'] = value['rules'].reject { |rule| ssh_rule?(rule) } if value['rules'].is_a?(Array)
        bytes = JSON.generate(canonical(value))
      elsif name == 'settings.json'
        value = JSON.parse(bytes)
        raise StateError unless value.is_a?(Hash)
        value = value.dup
        value.delete('protected_cidrs')
        bytes = JSON.generate(canonical(value))
      end
      Digest::SHA256.hexdigest(bytes)
    end

    def build_manifest(directory, installed: false)
      validate_stage(directory) unless installed
      FILES.to_h { |name| [name, file_digest(directory, name, installed: installed)] }
    end

    def valid_manifest?(manifest)
      manifest.is_a?(Hash) && manifest.keys.sort == FILES.sort &&
        manifest.values.all? { |v| v.is_a?(String) && v.match?(HEX) }
    end

    def current_source
      path = @active_source_reader.call
      raise StateError unless text?(path, 4096) && path.start_with?(@source_root + '/') &&
        path.end_with?('.yaml', '.yml') && File.expand_path(path) == path &&
        File.dirname(path) == @source_root && !File.basename(path).start_with?('.')
      ensure_directory(@source_root)
      raise StateError unless File.realpath(path) == path
      bytes = read_secure(path, limit: 8_388_608)
      [path, Digest::SHA256.hexdigest(bytes)]
    end

    def source_matches?(selected)
      selected = selection(selected)
      path, sha = current_source
      path == selected['source_path'] && sha == selected['source_sha256']
    end

    def uci_source
      value = IO.popen(['uci', '-q', 'get', 'openclash.config.config_path'], err: File::NULL, &:read)
      raise StateError unless $?.success?
      value.strip
    end

    def strict_running?
      output = IO.popen(['pidof', 'strict-mihomo'], err: File::NULL, &:read)
      $?.success? && output.strip.match?(/\A[0-9]+\z/)
    rescue SystemCallError
      false
    end

    def public_state(state)
      value = state.select { |key, _| %w[version desired_running blocked status updated_at error].include?(key) }
      %w[applied requested].each { |key| value[key] = selection(state[key]) if state[key] }
      value
    end
  end

  def self.run_cli(argv)
    raise StateError unless Process.uid.zero?
    state = State.new
    command = argv.shift
    case command
    when 'init'
      raise StateError unless argv.empty?
      puts JSON.generate(state.init)
    when 'desired'
      raise StateError unless argv.empty?
      return state.desired? ? 0 : 1
    when 'intent'
      raise StateError unless argv.length == 1 && %w[on off].include?(argv[0])
      puts JSON.generate(state.intent(argv[0] == 'on'))
    when 'same'
      raise StateError unless argv.length == 1
      return state.same?(argv[0]) ? 0 : 1
    when 'source-current'
      raise StateError unless argv.empty?
      return state.source_current? ? 0 : 1
    when 'begin'
      raise StateError unless argv.length == 1
      puts JSON.generate(state.begin_transaction(argv[0]))
    when 'finish'
      raise StateError unless argv.length == 1
      puts JSON.generate(state.finish(argv[0]))
    when 'error', 'block', 'blocked'
      raise StateError unless argv.length == 1
      puts JSON.generate(state.error(argv[0], block: command != 'error'))
    when 'startup-check'
      raise StateError unless argv.empty?
      return state.startup_check(internal: ENV['STRICT_PROXY_INTERNAL'] == '1',
        transaction: ENV['STRICT_PROXY_TRANSACTION'] == '1') ? 0 : 1
    when 'status'
      raise StateError unless argv.empty?
      puts JSON.generate(state.status)
    when 'healthy'
      raise StateError unless argv.empty?
      return state.healthy ? 0 : 1
    else
      raise StateError
    end
    0
  rescue StandardError
    warn 'Strict follow state operation failed; no input values logged.'
    1
  end
end

exit StrictFollow.run_cli(ARGV) if $PROGRAM_NAME == __FILE__
