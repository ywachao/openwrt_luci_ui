module("luci.controller.strict_follow", package.seeall)

local HTTP = require "luci.http"
local JSON = require "luci.jsonc"
local SYS = require "luci.sys"
local UCI = require "luci.model.uci"
local FS = require "nixio.fs"

local STATUSES = {
  ["uninitialized"] = true, ["needs-sync"] = true, ["paused"] = true,
  ["pending"] = true, ["blocked"] = true, ["synced"] = true, ["error"] = true
}
local ERRORS = {}
for code in string.gmatch([[prepare_failed capture_failed build_failed config_failed core_check_failed
guard_check_failed source_changed selection_changed apply_failed probe_failed rollback_failed busy
stopped intent_unavailable startup_mismatch candidate_invalid recovery_failed timeout internal_error
invalid_selection verification_failed health_failed transaction_failed transaction_interrupted
home_selection_unavailable switching_subscription state_write_failed strict_stop_failed
preparation_failed config_build_failed guard_build_failed core_validation_failed
guard_validation_failed state_changed home_selection_changed backup_failed
transaction_prepare_failed manually_paused config_install_failed strict_start_failed
strict_health_failed client_probe_failed transaction_commit_failed]], "%S+") do
  ERRORS[code] = true
end
local ROLES = { "general_node", "claude_node", "ssh_node" }

function index()
  if not FS.access("/usr/share/strict-proxy/follow-state.rb") then return end
  -- Inherit /admin authentication. No public route, RPC ACL or write endpoint.
  local page = entry({"admin", "services", "strict_follow"}, template("strict_follow"), _("严格代理联动"), 75)
  page.dependent = true
  entry({"admin", "services", "strict_follow", "status"}, call("action_status")).leaf = true
end

local function label(value)
  if type(value) ~= "string" or #value < 1 or #value > 256 or value:find("[%z\001-\031\127]") then return nil end
  if value:find("://", 1, true) or value:find("%d+%.%d+%.%d+%.%d+") or
     value:find("%x%x%x%x%x%x%x%x%-%x%x%x%x%-%x%x%x%x%-%x%x%x%x%-%x%x%x%x%x%x%x%x%x%x%x%x") then
    return "名称已隐藏"
  end
  return value
end

local function basename(value)
  if type(value) ~= "string" then return nil end
  return value:match("^/etc/openclash/config/([%w][%w_.%-]*%.ya?ml)$")
end

local function project(raw, current_source)
  local result = { status = "unavailable", current_source = basename(current_source) }
  if type(raw) ~= "table" then return result end
  for _, key in ipairs({ "desired_running", "running", "blocked", "pending" }) do
    if type(raw[key]) == "boolean" then result[key] = raw[key] end
  end
  if STATUSES[raw.status] then result.status = raw.status end
  if type(raw.error) == "string" then result.error = ERRORS[raw.error] and raw.error or "internal_error" end
  if type(raw.updated_at) == "string" and raw.updated_at:match("^%d%d%d%d%-%d%d%-%d%dT%d%d:%d%d:%d%dZ$") then
    result.updated_at = raw.updated_at
  end
  if type(raw.applied) == "table" then
    local roles = {}
    if type(raw.applied.role_names) == "table" then
      for _, key in ipairs(ROLES) do roles[key] = label(raw.applied.role_names[key]) end
    end
    result.applied = { source = basename(raw.applied.source_path), role_names = roles }
  end
  return result
end

function action_status()
  if HTTP.getenv("REQUEST_METHOD") ~= "GET" then
    HTTP.status(405, "Method Not Allowed")
    HTTP.header("Allow", "GET")
    HTTP.prepare_content("application/json")
    HTTP.write_json({ status = "unavailable" })
    return
  end
  -- This is a fixed read-only command. No request parameters reach the shell.
  local output = SYS.exec("timeout 5 ruby /usr/share/strict-proxy/follow-state.rb status 2>/dev/null")
  local raw
  if type(output) == "string" and #output <= 65536 then
    local ok, value = pcall(JSON.parse, output)
    if ok then raw = value end
  end
  local current_source = UCI.cursor():get("openclash", "config", "config_path")
  HTTP.header("Cache-Control", "no-store")
  HTTP.header("X-Content-Type-Options", "nosniff")
  HTTP.prepare_content("application/json")
  HTTP.write_json(project(raw, current_source))
end
