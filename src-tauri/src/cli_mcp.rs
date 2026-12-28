use crate::agent_bridge::{redact_secrets, truncate_head_utf8, CommandRisk, MAX_OUTPUT_BYTES};
use crate::cli_advanced;
use crate::cli_core::{self, CliPolicy};
use crate::cli_ops;
use crate::installer::InstallAction;
use crate::vps_config::{FirewallRuleItem, SshdSettings};
use crate::host_store::HostEntry;
use crate::ssh_pool::SshPool;
use crate::{host_store, sftp, workspace_store};
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

const MCP_PROTOCOL_VERSION: &str = "2024-11-05";

fn tool_definitions() -> Value {
    let mut tools = match json!([
        {
            "name": "status",
            "description": "Show SSH Box CLI status, policy, data directory, workspace count, and host count.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "list_workspaces",
            "description": "List all SSH Box workspaces with sync kind and read-only status.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "list_hosts",
            "description": "List compact host summaries across all workspaces (or filtered by workspace, group, tag, or query). Call get_host for full notes. Never returns secrets.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "workspace": { "type": "string", "description": "Workspace id or name" },
                    "group": { "type": "string", "description": "Group name or prefix" },
                    "tag": { "type": "string", "description": "Tag name" },
                    "query": { "type": "string", "description": "Substring search across alias, hostname, user, group, tags" }
                }
            }
        },
        {
            "name": "get_host",
            "description": "Get metadata and note for a single host (never returns secrets).",
            "inputSchema": {
                "type": "object",
                "required": ["host"],
                "properties": {
                    "host": { "type": "string", "description": "Host id, alias, or hostname" },
                    "workspace": { "type": "string", "description": "Optional workspace id or name" }
                }
            }
        },
        {
            "name": "update_host_note",
            "description": "Update the markdown note attached to a host.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "note"],
                "properties": {
                    "host": { "type": "string" },
                    "note": { "type": "string" },
                    "workspace": { "type": "string" }
                }
            }
        },
        {
            "name": "test_host_connection",
            "description": "Verify SSH connectivity and authentication to a host.",
            "inputSchema": {
                "type": "object",
                "required": ["host"],
                "properties": {
                    "host": { "type": "string" },
                    "workspace": { "type": "string" }
                }
            }
        },
        {
            "name": "run_ssh_command",
            "description": "Run a shell command over SSH on any host across all workspaces. Fail-fast policy blocks high-risk commands unless yes=true and prod mutations unless allow_prod=true.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "command"],
                "properties": {
                    "host": { "type": "string" },
                    "command": { "type": "string" },
                    "workspace": { "type": "string" },
                    "allow_prod": { "type": "boolean" },
                    "yes": { "type": "boolean" },
                    "timeout_secs": { "type": "integer", "minimum": 1, "maximum": 3600 }
                }
            }
        },
        {
            "name": "sftp_list_dir",
            "description": "List files and directories on a remote host.",
            "inputSchema": {
                "type": "object",
                "required": ["host"],
                "properties": {
                    "host": { "type": "string" },
                    "path": { "type": "string" },
                    "workspace": { "type": "string" }
                }
            }
        },
        {
            "name": "sftp_read_file",
            "description": "Read a UTF-8 text file (up to 2 MB) from a remote host with secret redaction.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "path"],
                "properties": {
                    "host": { "type": "string" },
                    "path": { "type": "string" },
                    "workspace": { "type": "string" }
                }
            }
        },
        {
            "name": "sftp_write_file",
            "description": "Write a UTF-8 text file to a remote host.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "path", "content"],
                "properties": {
                    "host": { "type": "string" },
                    "path": { "type": "string" },
                    "content": { "type": "string" },
                    "workspace": { "type": "string" },
                    "allow_prod": { "type": "boolean" },
                    "yes": { "type": "boolean" }
                }
            }
        },
        {
            "name": "sftp_mkdir",
            "description": "Create a directory (with parents) on a remote host.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "path"],
                "properties": {
                    "host": { "type": "string" },
                    "path": { "type": "string" },
                    "workspace": { "type": "string" },
                    "allow_prod": { "type": "boolean" },
                    "yes": { "type": "boolean" }
                }
            }
        },
        {
            "name": "sftp_rename",
            "description": "Rename or move a file/directory on a remote host.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "old_path", "new_path"],
                "properties": {
                    "host": { "type": "string" },
                    "old_path": { "type": "string" },
                    "new_path": { "type": "string" },
                    "workspace": { "type": "string" },
                    "allow_prod": { "type": "boolean" },
                    "yes": { "type": "boolean" }
                }
            }
        },
        {
            "name": "sftp_delete",
            "description": "Delete a file or directory on a remote host (destructive: requires yes=true under standard policy).",
            "inputSchema": {
                "type": "object",
                "required": ["host", "path"],
                "properties": {
                    "host": { "type": "string" },
                    "path": { "type": "string" },
                    "workspace": { "type": "string" },
                    "allow_prod": { "type": "boolean" },
                    "yes": { "type": "boolean" }
                }
            }
        },
        {
            "name": "sftp_chmod",
            "description": "Change octal permissions (e.g. 0644, 755) on a remote file or directory.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "path", "mode"],
                "properties": {
                    "host": { "type": "string" },
                    "path": { "type": "string" },
                    "mode": { "type": "string" },
                    "workspace": { "type": "string" },
                    "allow_prod": { "type": "boolean" },
                    "yes": { "type": "boolean" }
                }
            }
        },
        {
            "name": "get_audit_log",
            "description": "Read recent CLI/AI audit log entries.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "limit": { "type": "integer", "minimum": 1, "maximum": 200 }
                }
            }
        },
        {
            "name": "list_groups",
            "description": "List machine groups across all workspaces (or filtered by workspace).",
            "inputSchema": { "type": "object", "properties": { "workspace": { "type": "string" } } }
        },
        {
            "name": "list_tags",
            "description": "List machine tags across all workspaces (or filtered by workspace).",
            "inputSchema": { "type": "object", "properties": { "workspace": { "type": "string" } } }
        },
        {
            "name": "list_identities",
            "description": "List saved identities metadata (never returns passwords).",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "list_ssh_keys",
            "description": "List saved SSH keys metadata and public keys (never returns private keys or passphrases).",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "list_proxy_profiles",
            "description": "List saved proxy profiles metadata (never returns passwords).",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "list_known_hosts",
            "description": "List entries in SSH Box known_hosts.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "list_port_forwards",
            "description": "List configured port forwarding rules across all workspaces.",
            "inputSchema": { "type": "object", "properties": { "workspace": { "type": "string" } } }
        },
        {
            "name": "list_snippets",
            "description": "List saved command snippets across all workspaces.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "workspace": { "type": "string" },
                    "query": { "type": "string" }
                }
            }
        },
        {
            "name": "run_snippet",
            "description": "Run a saved snippet on one or more hosts (fail-fast policy enforced per host).",
            "inputSchema": {
                "type": "object",
                "required": ["snippet"],
                "properties": {
                    "snippet": { "type": "string", "description": "Snippet id or name" },
                    "host": { "type": "string" },
                    "hosts": { "type": "array", "items": { "type": "string" } },
                    "code_override": { "type": "string" },
                    "workspace": { "type": "string" },
                    "allow_prod": { "type": "boolean" },
                    "yes": { "type": "boolean" },
                    "timeout_secs": { "type": "integer", "minimum": 1, "maximum": 3600 }
                }
            }
        },
        {
            "name": "docker_snapshot",
            "description": "Fetch full Docker snapshot (containers, compose stacks, images, volumes, networks) from a host.",
            "inputSchema": {
                "type": "object",
                "required": ["host"],
                "properties": { "host": { "type": "string" }, "workspace": { "type": "string" } }
            }
        },
        {
            "name": "docker_inspect",
            "description": "Inspect a Docker container on a host.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "container_id"],
                "properties": {
                    "host": { "type": "string" },
                    "container_id": { "type": "string" },
                    "workspace": { "type": "string" }
                }
            }
        },
        {
            "name": "docker_logs",
            "description": "Read recent logs from a Docker container (secret-redacted).",
            "inputSchema": {
                "type": "object",
                "required": ["host", "container_id"],
                "properties": {
                    "host": { "type": "string" },
                    "container_id": { "type": "string" },
                    "tail": { "type": "integer", "minimum": 1, "maximum": 10000 },
                    "timestamps": { "type": "boolean" },
                    "workspace": { "type": "string" }
                }
            }
        },
        {
            "name": "docker_action",
            "description": "Run a Docker action (start/stop/restart/rm/prune/up/down) on container/compose/image/volume/network.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "scope", "action"],
                "properties": {
                    "host": { "type": "string" },
                    "scope": { "type": "string" },
                    "action": { "type": "string" },
                    "target": { "type": "string" },
                    "workspace": { "type": "string" },
                    "allow_prod": { "type": "boolean" },
                    "yes": { "type": "boolean" }
                }
            }
        },
        {
            "name": "get_host_metrics",
            "description": "Collect live CPU, memory, disk, network, and process metrics from a remote Linux host.",
            "inputSchema": {
                "type": "object",
                "required": ["host"],
                "properties": { "host": { "type": "string" }, "workspace": { "type": "string" } }
            }
        },
        {
            "name": "kill_process",
            "description": "Send SIGTERM (or SIGKILL when force=true) to a process PID on a remote host.",
            "inputSchema": {
                "type": "object",
                "required": ["host", "pid"],
                "properties": {
                    "host": { "type": "string" },
                    "pid": { "type": "integer" },
                    "force": { "type": "boolean" },
                    "workspace": { "type": "string" },
                    "allow_prod": { "type": "boolean" },
                    "yes": { "type": "boolean" }
                }
            }
        },
        {
            "name": "list_session_logs",
            "description": "List recorded SSH Box session logs.",
            "inputSchema": { "type": "object", "properties": { "query": { "type": "string" } } }
        },
        {
            "name": "read_session_log",
            "description": "Read a page of a recorded session log with secret redaction.",
            "inputSchema": {
                "type": "object",
                "required": ["file_name"],
                "properties": {
                    "file_name": { "type": "string" },
                    "offset": { "type": "integer", "minimum": 0 },
                    "max_bytes": { "type": "integer", "minimum": 1, "maximum": 1048576 }
                }
            }
        }
    ]) {
        Value::Array(items) => items,
        _ => Vec::new(),
    };
    if let Value::Array(extra) = json!([
        {
            "name": "vps_probe",
            "description": "Probe VPS OS, privilege status, and capabilities.",
            "inputSchema": { "type": "object", "required": ["host"], "properties": { "host": { "type": "string" }, "workspace": { "type": "string" } } }
        },
        {
            "name": "vps_get_sshd",
            "description": "Inspect effective sshd settings on a host.",
            "inputSchema": { "type": "object", "required": ["host"], "properties": { "host": { "type": "string" }, "workspace": { "type": "string" } } }
        },
        {
            "name": "vps_apply_sshd",
            "description": "Apply sshd settings with automatic rollback timer (high-risk: requires yes=true).",
            "inputSchema": { "type": "object", "required": ["host", "desired"], "properties": { "host": { "type": "string" }, "desired": { "type": "object" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_finish_sshd",
            "description": "Confirm and commit a pending sshd change.",
            "inputSchema": { "type": "object", "required": ["host"], "properties": { "host": { "type": "string" }, "new_port": { "type": "integer" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_revert_sshd",
            "description": "Revert a pending sshd change immediately (high-risk: requires yes=true).",
            "inputSchema": { "type": "object", "required": ["host"], "properties": { "host": { "type": "string" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_get_firewall",
            "description": "Inspect firewall status and rules on a host.",
            "inputSchema": { "type": "object", "required": ["host"], "properties": { "host": { "type": "string" }, "workspace": { "type": "string" } } }
        },
        {
            "name": "vps_add_firewall_rule",
            "description": "Add a firewall rule on a host.",
            "inputSchema": { "type": "object", "required": ["host", "action", "port"], "properties": { "host": { "type": "string" }, "action": { "type": "string" }, "source": { "type": "string" }, "port": { "type": "string" }, "proto": { "type": "string" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_delete_firewall_rule",
            "description": "Delete a firewall rule on a host (high-risk: requires yes=true).",
            "inputSchema": { "type": "object", "required": ["host", "rule"], "properties": { "host": { "type": "string" }, "rule": { "type": "object" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_set_firewall_state",
            "description": "Enable or disable the firewall on a host (disabling requires yes=true).",
            "inputSchema": { "type": "object", "required": ["host", "enable"], "properties": { "host": { "type": "string" }, "enable": { "type": "boolean" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_get_access_keys",
            "description": "Inspect Linux users and authorized SSH keys on a host.",
            "inputSchema": { "type": "object", "required": ["host"], "properties": { "host": { "type": "string" }, "workspace": { "type": "string" } } }
        },
        {
            "name": "vps_authorize_key",
            "description": "Authorize a public SSH key for a Linux user on a host.",
            "inputSchema": { "type": "object", "required": ["host", "username", "key_line"], "properties": { "host": { "type": "string" }, "username": { "type": "string" }, "key_line": { "type": "string" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_revoke_key",
            "description": "Revoke an authorized SSH key from a Linux user (high-risk: requires yes=true).",
            "inputSchema": { "type": "object", "required": ["host", "username", "key_body"], "properties": { "host": { "type": "string" }, "username": { "type": "string" }, "key_body": { "type": "string" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_create_user",
            "description": "Create a Linux user on a host.",
            "inputSchema": { "type": "object", "required": ["host", "username"], "properties": { "host": { "type": "string" }, "username": { "type": "string" }, "sudo": { "type": "string" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_set_user_lock",
            "description": "Lock or unlock a Linux user account on a host.",
            "inputSchema": { "type": "object", "required": ["host", "username", "lock"], "properties": { "host": { "type": "string" }, "username": { "type": "string" }, "lock": { "type": "boolean" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "vps_set_user_sudo",
            "description": "Change sudo privilege mode for a Linux user (high-risk: requires yes=true).",
            "inputSchema": { "type": "object", "required": ["host", "username", "sudo"], "properties": { "host": { "type": "string" }, "username": { "type": "string" }, "sudo": { "type": "string" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        },
        {
            "name": "list_topologies",
            "description": "List compact topology diagram summaries across all workspaces. Call get_topology for full nodes and edges.",
            "inputSchema": { "type": "object", "properties": { "workspace": { "type": "string" } } }
        },
        {
            "name": "get_topology",
            "description": "Get full nodes, groups, and edges of a topology diagram.",
            "inputSchema": { "type": "object", "required": ["topology"], "properties": { "topology": { "type": "string" }, "workspace": { "type": "string" } } }
        },
        {
            "name": "discover_live_topology",
            "description": "Connect to one or more hosts and infer live network/service topology links.",
            "inputSchema": { "type": "object", "required": ["hosts"], "properties": { "hosts": { "type": "array", "items": { "type": "string" } }, "workspace": { "type": "string" } } }
        },
        {
            "name": "workspace_sync_status",
            "description": "Inspect pending sync changes and status for a workspace.",
            "inputSchema": { "type": "object", "required": ["workspace"], "properties": { "workspace": { "type": "string" } } }
        },
        {
            "name": "sync_workspace",
            "description": "Sync or pull-only a workspace configured with Git or Shared Folder.",
            "inputSchema": { "type": "object", "required": ["workspace"], "properties": { "workspace": { "type": "string" }, "mode": { "type": "string" }, "commit_message": { "type": "string" } } }
        },
        {
            "name": "installer_scan",
            "description": "Scan package managers and installed tools on a host or local machine.",
            "inputSchema": { "type": "object", "required": ["host"], "properties": { "host": { "type": "string" }, "os": { "type": "string" }, "workspace": { "type": "string" } } }
        },
        {
            "name": "installer_search",
            "description": "Search installable packages on a host or local machine.",
            "inputSchema": { "type": "object", "required": ["host", "query"], "properties": { "host": { "type": "string" }, "query": { "type": "string" }, "os": { "type": "string" }, "present": { "type": "array", "items": { "type": "string" } }, "workspace": { "type": "string" } } }
        },
        {
            "name": "installer_run",
            "description": "Install, uninstall, enable service, or refresh package managers on a host or local machine.",
            "inputSchema": { "type": "object", "required": ["host", "action"], "properties": { "host": { "type": "string" }, "os": { "type": "string" }, "action": { "type": "object" }, "workspace": { "type": "string" }, "allow_prod": { "type": "boolean" }, "yes": { "type": "boolean" } } }
        }
    ]) {
        tools.extend(extra);
    }
    Value::Array(tools)
}

fn opt_str<'a>(args: &'a Value, key: &str, default_ws: Option<&'a str>) -> Option<&'a str> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or(default_ws)
}

fn req_str<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| format!("Missing required string argument '{key}'"))
}

fn flag_bool(args: &Value, key: &str) -> bool {
    args.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn json_text(value: Value) -> (String, bool) {
    let serialized = serde_json::to_string_pretty(&value).unwrap_or_else(|_| value.to_string());
    (truncate_head_utf8(&serialized, MAX_OUTPUT_BYTES).to_string(), false)
}

fn err_text(msg: String) -> (String, bool) {
    (msg, true)
}

fn resolve_target(args: &Value, default_ws: Option<&str>) -> Result<HostEntry, String> {
    let host_q = req_str(args, "host")?;
    let ws = opt_str(args, "workspace", default_ws);
    cli_core::resolve_host(host_q, ws)
}

async fn execute_tool(
    name: &str,
    args: &Value,
    pool: &SshPool,
    policy: CliPolicy,
    default_ws: Option<&str>,
) -> (String, bool) {
    match name {
        "status" => {
            let ws_store = workspace_store::load_workspaces();
            let hosts = host_store::load_all_hosts();
            json_text(json!({
                "version": env!("CARGO_PKG_VERSION"),
                "dataDir": host_store::app_config_dir().to_string_lossy(),
                "policy": policy.as_str(),
                "workspaceFilter": default_ws,
                "activeWorkspaceId": ws_store.active_workspace_id,
                "workspaceCount": ws_store.workspaces.len(),
                "hostCount": hosts.len(),
            }))
        }
        "list_workspaces" => {
            let ws_store = workspace_store::load_workspaces();
            let list: Vec<Value> = ws_store
                .workspaces
                .iter()
                .map(|w| {
                    json!({
                        "id": w.id,
                        "name": w.name,
                        "active": w.id == ws_store.active_workspace_id,
                        "readOnly": workspace_store::is_workspace_read_only(&ws_store, &w.id),
                        "sync": w.sync,
                    })
                })
                .collect();
            json_text(json!({ "workspaces": list }))
        }
        "list_hosts" => {
            let ws = opt_str(args, "workspace", default_ws);
            let group = args.get("group").and_then(Value::as_str);
            let tag = args.get("tag").and_then(Value::as_str);
            let query = args.get("query").and_then(Value::as_str);
            match cli_core::filter_hosts(ws, group, tag, query) {
                Ok(hosts) => {
                    let list: Vec<Value> = hosts.iter().map(cli_core::host_to_summary_json).collect();
                    json_text(json!({ "hosts": list }))
                }
                Err(e) => err_text(e),
            }
        }
        "get_host" => match resolve_target(args, default_ws) {
            Ok(host) => json_text(cli_core::host_to_safe_json(&host)),
            Err(e) => err_text(e),
        },
        "update_host_note" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let note = args.get("note").and_then(Value::as_str).unwrap_or("");
            match cli_core::update_host_note_from_cli(&host, note, policy) {
                Ok(updated) => json_text(cli_core::host_to_safe_json(&updated)),
                Err(e) => err_text(e),
            }
        }
        "test_host_connection" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            match pool.test_connection(&host, None).await {
                Ok(fp) => json_text(json!({
                    "ok": true,
                    "hostId": host.id,
                    "alias": host.alias,
                    "fingerprint": fp
                })),
                Err(e) => err_text(e),
            }
        }
        "run_ssh_command" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let command = match req_str(args, "command") {
                Ok(c) => c,
                Err(e) => return err_text(e),
            };
            let allow_prod = flag_bool(args, "allow_prod");
            let force_yes = flag_bool(args, "yes");
            let timeout = args
                .get("timeout_secs")
                .and_then(Value::as_u64)
                .unwrap_or(cli_core::DEFAULT_EXEC_TIMEOUT_SECS);
            match cli_core::exec_ssh_command(
                pool,
                &host,
                command,
                "mcp:run_ssh_command",
                policy,
                allow_prod,
                force_yes,
                false,
                timeout,
            )
            .await
            {
                Ok(res) => {
                    let truncated = truncate_head_utf8(&res.output, MAX_OUTPUT_BYTES).to_string();
                    json_text(json!({
                        "hostId": res.host_id,
                        "hostLabel": res.host_label,
                        "workspaceId": res.workspace_id,
                        "risk": cli_core::risk_label(res.risk),
                        "redactedCount": res.redacted_count,
                        "output": truncated,
                    }))
                }
                Err(e) => err_text(e),
            }
        }
        "sftp_list_dir" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let path = args.get("path").and_then(Value::as_str).unwrap_or("");
            match sftp::list_dir(pool, &host.id, path).await {
                Ok(resp) => json_text(serde_json::to_value(resp).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "sftp_read_file" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let path = match req_str(args, "path") {
                Ok(p) => p,
                Err(e) => return err_text(e),
            };
            match sftp::read_text_file(pool, &host.id, path).await {
                Ok(content) => {
                    let (redacted, count) = redact_secrets(&content);
                    cli_core::record_audit(
                        "mcp:sftp_read_file",
                        &host,
                        path,
                        CommandRisk::SafeRead,
                        "run",
                        &format!("ok ({} bytes, redacted {count})", redacted.len()),
                    );
                    json_text(json!({
                        "path": path,
                        "redactedCount": count,
                        "content": truncate_head_utf8(&redacted, MAX_OUTPUT_BYTES),
                    }))
                }
                Err(e) => err_text(e),
            }
        }
        "sftp_write_file" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let path = match req_str(args, "path") {
                Ok(p) => p,
                Err(e) => return err_text(e),
            };
            let content = args.get("content").and_then(Value::as_str).unwrap_or("");
            if let Err(e) = cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp_write_file",
                false,
                flag_bool(args, "allow_prod"),
                flag_bool(args, "yes"),
            ) {
                cli_core::record_audit(
                    "mcp:sftp_write_file",
                    &host,
                    path,
                    CommandRisk::Mutate,
                    "denied",
                    &e,
                );
                return err_text(e);
            }
            match sftp::write_text_file(pool, &host.id, path, content).await {
                Ok(()) => {
                    cli_core::record_audit(
                        "mcp:sftp_write_file",
                        &host,
                        path,
                        CommandRisk::Mutate,
                        "run",
                        &format!("wrote {} bytes", content.len()),
                    );
                    json_text(json!({ "ok": true, "path": path, "bytes": content.len() }))
                }
                Err(e) => err_text(e),
            }
        }
        "sftp_mkdir" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let path = match req_str(args, "path") {
                Ok(p) => p,
                Err(e) => return err_text(e),
            };
            if let Err(e) = cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp_mkdir",
                false,
                flag_bool(args, "allow_prod"),
                flag_bool(args, "yes"),
            ) {
                return err_text(e);
            }
            match sftp::mkdir(pool, &host.id, path).await {
                Ok(()) => {
                    cli_core::record_audit(
                        "mcp:sftp_mkdir",
                        &host,
                        path,
                        CommandRisk::Mutate,
                        "run",
                        "ok",
                    );
                    json_text(json!({ "ok": true, "path": path }))
                }
                Err(e) => err_text(e),
            }
        }
        "sftp_rename" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let old_path = match req_str(args, "old_path") {
                Ok(p) => p,
                Err(e) => return err_text(e),
            };
            let new_path = match req_str(args, "new_path") {
                Ok(p) => p,
                Err(e) => return err_text(e),
            };
            if let Err(e) = cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp_rename",
                false,
                flag_bool(args, "allow_prod"),
                flag_bool(args, "yes"),
            ) {
                return err_text(e);
            }
            match sftp::rename_entry(pool, &host.id, old_path, new_path).await {
                Ok(()) => {
                    cli_core::record_audit(
                        "mcp:sftp_rename",
                        &host,
                        &format!("{old_path} -> {new_path}"),
                        CommandRisk::Mutate,
                        "run",
                        "ok",
                    );
                    json_text(json!({ "ok": true, "oldPath": old_path, "newPath": new_path }))
                }
                Err(e) => err_text(e),
            }
        }
        "sftp_delete" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let path = match req_str(args, "path") {
                Ok(p) => p,
                Err(e) => return err_text(e),
            };
            if let Err(e) = cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp_delete",
                true,
                flag_bool(args, "allow_prod"),
                flag_bool(args, "yes"),
            ) {
                cli_core::record_audit(
                    "mcp:sftp_delete",
                    &host,
                    path,
                    CommandRisk::HighRisk,
                    "denied",
                    &e,
                );
                return err_text(e);
            }
            match sftp::delete_entry(pool, &host.id, path).await {
                Ok(()) => {
                    cli_core::record_audit(
                        "mcp:sftp_delete",
                        &host,
                        path,
                        CommandRisk::HighRisk,
                        "run",
                        "ok",
                    );
                    json_text(json!({ "ok": true, "path": path }))
                }
                Err(e) => err_text(e),
            }
        }
        "sftp_chmod" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let path = match req_str(args, "path") {
                Ok(p) => p,
                Err(e) => return err_text(e),
            };
            let mode = match req_str(args, "mode") {
                Ok(m) => m,
                Err(e) => return err_text(e),
            };
            if let Err(e) = cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp_chmod",
                false,
                flag_bool(args, "allow_prod"),
                flag_bool(args, "yes"),
            ) {
                return err_text(e);
            }
            match sftp::chmod_entry(pool, &host.id, path, mode).await {
                Ok(()) => {
                    cli_core::record_audit(
                        "mcp:sftp_chmod",
                        &host,
                        &format!("{mode} {path}"),
                        CommandRisk::Mutate,
                        "run",
                        "ok",
                    );
                    json_text(json!({ "ok": true, "path": path, "mode": mode }))
                }
                Err(e) => err_text(e),
            }
        }
        "get_audit_log" => {
            let limit = args.get("limit").and_then(Value::as_u64).unwrap_or(50) as usize;
            json_text(json!({ "entries": cli_core::read_audit_log(limit) }))
        }
        "list_groups" => match cli_ops::list_groups(opt_str(args, "workspace", default_ws)) {
            Ok(groups) => json_text(json!({ "groups": groups })),
            Err(e) => err_text(e),
        },
        "list_tags" => match cli_ops::list_tags(opt_str(args, "workspace", default_ws)) {
            Ok(tags) => json_text(json!({ "tags": tags })),
            Err(e) => err_text(e),
        },
        "list_identities" => json_text(json!({ "identities": cli_ops::list_identities() })),
        "list_ssh_keys" => json_text(json!({ "sshKeys": cli_ops::list_ssh_keys() })),
        "list_proxy_profiles" => json_text(json!({ "proxyProfiles": cli_ops::list_proxy_profiles() })),
        "list_known_hosts" => json_text(json!({ "knownHosts": cli_ops::list_known_hosts() })),
        "list_port_forwards" => {
            match cli_ops::list_port_forwards(opt_str(args, "workspace", default_ws)) {
                Ok(rules) => json_text(json!({ "portForwards": rules })),
                Err(e) => err_text(e),
            }
        }
        "list_snippets" => {
            let ws = opt_str(args, "workspace", default_ws);
            let query = args.get("query").and_then(Value::as_str);
            match cli_ops::list_snippets(ws, query) {
                Ok(snippets) => json_text(json!({ "snippets": snippets })),
                Err(e) => err_text(e),
            }
        }
        "run_snippet" => {
            let snip_q = match req_str(args, "snippet") {
                Ok(s) => s,
                Err(e) => return err_text(e),
            };
            let ws = opt_str(args, "workspace", default_ws);
            let snippet = match cli_ops::resolve_snippet(snip_q, ws) {
                Ok(s) => s,
                Err(e) => return err_text(e),
            };
            let mut host_queries: Vec<String> = Vec::new();
            if let Some(h) = args.get("host").and_then(Value::as_str) {
                if !h.trim().is_empty() {
                    host_queries.push(h.trim().to_string());
                }
            }
            if let Some(arr) = args.get("hosts").and_then(Value::as_array) {
                for item in arr {
                    if let Some(h) = item.as_str() {
                        if !h.trim().is_empty() {
                            host_queries.push(h.trim().to_string());
                        }
                    }
                }
            }
            if host_queries.is_empty() {
                return err_text("Provide 'host' or non-empty 'hosts' array".to_string());
            }
            let mut targets = Vec::new();
            for hq in host_queries {
                match cli_core::resolve_host(&hq, ws) {
                    Ok(h) => targets.push(h),
                    Err(e) => return err_text(e),
                }
            }
            let code_override = args.get("code_override").and_then(Value::as_str);
            let timeout = args
                .get("timeout_secs")
                .and_then(Value::as_u64)
                .unwrap_or(cli_core::DEFAULT_EXEC_TIMEOUT_SECS);
            let results = cli_ops::run_snippet(
                pool,
                &snippet,
                &targets,
                code_override,
                "mcp:run_snippet",
                policy,
                flag_bool(args, "allow_prod"),
                flag_bool(args, "yes"),
                false,
                timeout,
            )
            .await;
            json_text(json!({ "snippet": snippet.name, "results": results }))
        }
        "docker_snapshot" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            match cli_ops::fetch_docker_snapshot(pool, &host).await {
                Ok(snap) => json_text(serde_json::to_value(snap).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "docker_inspect" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let cid = match req_str(args, "container_id") {
                Ok(c) => c,
                Err(e) => return err_text(e),
            };
            match cli_ops::inspect_docker_container(pool, &host, cid).await {
                Ok(detail) => json_text(serde_json::to_value(detail).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "docker_logs" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let cid = match req_str(args, "container_id") {
                Ok(c) => c,
                Err(e) => return err_text(e),
            };
            let tail = args.get("tail").and_then(Value::as_u64).unwrap_or(200) as u32;
            let timestamps = flag_bool(args, "timestamps");
            match cli_ops::read_docker_logs(pool, &host, cid, tail, timestamps, false).await {
                Ok((out, count)) => json_text(json!({
                    "containerId": cid,
                    "redactedCount": count,
                    "logs": truncate_head_utf8(&out, MAX_OUTPUT_BYTES),
                })),
                Err(e) => err_text(e),
            }
        }
        "docker_action" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let scope = match req_str(args, "scope") {
                Ok(s) => s,
                Err(e) => return err_text(e),
            };
            let action = match req_str(args, "action") {
                Ok(a) => a,
                Err(e) => return err_text(e),
            };
            let target = args.get("target").and_then(Value::as_str).unwrap_or("");
            match cli_ops::run_docker_action(
                pool,
                &host,
                scope,
                action,
                target,
                "mcp:docker_action",
                policy,
                flag_bool(args, "allow_prod"),
                flag_bool(args, "yes"),
            )
            .await
            {
                Ok(snap) => json_text(serde_json::to_value(snap).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "get_host_metrics" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            match cli_ops::fetch_host_metrics(pool, &host).await {
                Ok(m) => json_text(serde_json::to_value(m).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "kill_process" => {
            let host = match resolve_target(args, default_ws) {
                Ok(h) => h,
                Err(e) => return err_text(e),
            };
            let pid = match args.get("pid").and_then(Value::as_u64) {
                Some(p) if p > 0 && p <= u32::MAX as u64 => p as u32,
                _ => return err_text("Invalid or missing 'pid'".to_string()),
            };
            let force = flag_bool(args, "force");
            match cli_ops::kill_remote_process(
                pool,
                &host,
                pid,
                force,
                "mcp:kill_process",
                policy,
                flag_bool(args, "allow_prod"),
                flag_bool(args, "yes"),
            )
            .await
            {
                Ok(out) => json_text(json!({ "ok": true, "pid": pid, "force": force, "output": out })),
                Err(e) => err_text(e),
            }
        }
        "list_session_logs" => {
            let query = args.get("query").and_then(Value::as_str);
            match cli_ops::list_session_logs(query) {
                Ok(logs) => json_text(json!({ "logs": logs })),
                Err(e) => err_text(e),
            }
        }
        "read_session_log" => {
            let file_name = match req_str(args, "file_name") {
                Ok(f) => f,
                Err(e) => return err_text(e),
            };
            let offset = args.get("offset").and_then(Value::as_u64);
            let max_bytes = args.get("max_bytes").and_then(Value::as_u64);
            match cli_ops::read_session_log(file_name, offset, max_bytes, false) {
                Ok((page, count)) => json_text(json!({
                    "fileName": page.file_name,
                    "offset": page.offset,
                    "nextOffset": page.next_offset,
                    "totalBytes": page.total_bytes,
                    "hasMore": page.has_more,
                    "redactedCount": count,
                    "content": page.content,
                })),
                Err(e) => err_text(e),
            }
        }
        "vps_probe" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let sudo_pw = cli_advanced::resolve_sudo_password(None);
            match cli_advanced::vps_probe(pool, &host, sudo_pw).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_get_sshd" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let sudo_pw = cli_advanced::resolve_sudo_password(None);
            match cli_advanced::vps_get_sshd(pool, &host, sudo_pw).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_apply_sshd" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let desired: SshdSettings = match args.get("desired").cloned().ok_or_else(|| "Missing 'desired'".to_string()).and_then(|v| serde_json::from_value(v).map_err(|e| e.to_string())) {
                Ok(d) => d,
                Err(e) => return err_text(e),
            };
            match cli_advanced::vps_apply_sshd(pool, &host, desired, cli_advanced::resolve_sudo_password(None), "mcp:vps_apply_sshd", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_finish_sshd" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let new_port = args.get("new_port").and_then(Value::as_u64).map(|p| p as u16);
            match cli_advanced::vps_finish_sshd(pool, &host, new_port, cli_advanced::resolve_sudo_password(None), "mcp:vps_finish_sshd", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_revert_sshd" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            match cli_advanced::vps_revert_sshd(pool, &host, cli_advanced::resolve_sudo_password(None), "mcp:vps_revert_sshd", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_get_firewall" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            match cli_advanced::vps_get_firewall(pool, &host, cli_advanced::resolve_sudo_password(None)).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_add_firewall_rule" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let action = match req_str(args, "action") { Ok(v) => v.to_string(), Err(e) => return err_text(e) };
            let port = match req_str(args, "port") { Ok(v) => v.to_string(), Err(e) => return err_text(e) };
            let source = args.get("source").and_then(Value::as_str).unwrap_or("Anywhere").to_string();
            let proto = args.get("proto").and_then(Value::as_str).unwrap_or("tcp").to_string();
            match cli_advanced::vps_add_firewall_rule(pool, &host, action, source, port, proto, cli_advanced::resolve_sudo_password(None), "mcp:vps_add_firewall_rule", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_delete_firewall_rule" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let rule: FirewallRuleItem = match args.get("rule").cloned().ok_or_else(|| "Missing 'rule'".to_string()).and_then(|v| serde_json::from_value(v).map_err(|e| e.to_string())) {
                Ok(r) => r,
                Err(e) => return err_text(e),
            };
            match cli_advanced::vps_delete_firewall_rule(pool, &host, rule, cli_advanced::resolve_sudo_password(None), "mcp:vps_delete_firewall_rule", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_set_firewall_state" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let enable = flag_bool(args, "enable");
            match cli_advanced::vps_set_firewall_state(pool, &host, enable, cli_advanced::resolve_sudo_password(None), "mcp:vps_set_firewall_state", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_get_access_keys" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            match cli_advanced::vps_get_access_keys(pool, &host, cli_advanced::resolve_sudo_password(None)).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_authorize_key" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let username = match req_str(args, "username") { Ok(v) => v.to_string(), Err(e) => return err_text(e) };
            let key_line = match req_str(args, "key_line") { Ok(v) => v.to_string(), Err(e) => return err_text(e) };
            match cli_advanced::vps_authorize_key(pool, &host, username, key_line, cli_advanced::resolve_sudo_password(None), "mcp:vps_authorize_key", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_revoke_key" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let username = match req_str(args, "username") { Ok(v) => v.to_string(), Err(e) => return err_text(e) };
            let key_body = match req_str(args, "key_body") { Ok(v) => v.to_string(), Err(e) => return err_text(e) };
            match cli_advanced::vps_revoke_key(pool, &host, username, key_body, cli_advanced::resolve_sudo_password(None), "mcp:vps_revoke_key", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_create_user" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let username = match req_str(args, "username") { Ok(v) => v.to_string(), Err(e) => return err_text(e) };
            let sudo = match cli_advanced::parse_sudo_mode(args.get("sudo").and_then(Value::as_str).unwrap_or("none")) {
                Ok(m) => m,
                Err(e) => return err_text(e),
            };
            match cli_advanced::vps_create_user(pool, &host, username, sudo, None, cli_advanced::resolve_sudo_password(None), "mcp:vps_create_user", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_set_user_lock" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let username = match req_str(args, "username") { Ok(v) => v.to_string(), Err(e) => return err_text(e) };
            let lock = flag_bool(args, "lock");
            match cli_advanced::vps_set_user_lock(pool, &host, username, lock, cli_advanced::resolve_sudo_password(None), "mcp:vps_set_user_lock", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "vps_set_user_sudo" => {
            let host = match resolve_target(args, default_ws) { Ok(h) => h, Err(e) => return err_text(e) };
            let username = match req_str(args, "username") { Ok(v) => v.to_string(), Err(e) => return err_text(e) };
            let sudo = match cli_advanced::parse_sudo_mode(match req_str(args, "sudo") { Ok(s) => s, Err(e) => return err_text(e) }) {
                Ok(m) => m,
                Err(e) => return err_text(e),
            };
            match cli_advanced::vps_set_user_sudo(pool, &host, username, sudo, None, cli_advanced::resolve_sudo_password(None), "mcp:vps_set_user_sudo", policy, flag_bool(args, "allow_prod"), flag_bool(args, "yes")).await {
                Ok(v) => json_text(serde_json::to_value(v).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "list_topologies" => match cli_advanced::list_topologies(opt_str(args, "workspace", default_ws)) {
            Ok(diagrams) => {
                let summaries: Vec<Value> = diagrams
                    .iter()
                    .map(cli_advanced::topology_to_summary_json)
                    .collect();
                json_text(json!({ "topologies": summaries }))
            }
            Err(e) => err_text(e),
        },
        "get_topology" => {
            let topo = match req_str(args, "topology") { Ok(t) => t, Err(e) => return err_text(e) };
            match cli_advanced::get_topology(topo, opt_str(args, "workspace", default_ws)) {
                Ok(d) => json_text(serde_json::to_value(d).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "discover_live_topology" => {
            let hosts: Vec<String> = args
                .get("hosts")
                .and_then(Value::as_array)
                .map(|arr| arr.iter().filter_map(Value::as_str).map(String::from).collect())
                .unwrap_or_default();
            match cli_advanced::discover_live_topology(pool, &hosts, opt_str(args, "workspace", default_ws)).await {
                Ok(r) => json_text(serde_json::to_value(r).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "workspace_sync_status" => {
            let ws = match req_str(args, "workspace") { Ok(w) => w, Err(e) => return err_text(e) };
            match cli_advanced::get_sync_status(ws) {
                Ok(s) => json_text(serde_json::to_value(s).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "sync_workspace" => {
            let ws = match req_str(args, "workspace") { Ok(w) => w, Err(e) => return err_text(e) };
            let mode = args.get("mode").and_then(Value::as_str).unwrap_or("sync");
            let msg = args.get("commit_message").and_then(Value::as_str);
            match cli_advanced::run_sync(ws, mode, msg, policy).await {
                Ok(r) => json_text(serde_json::to_value(r).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "installer_scan" => {
            let host_q = match req_str(args, "host") { Ok(h) => h, Err(e) => return err_text(e) };
            let os_opt = match args.get("os").and_then(Value::as_str) {
                Some(raw) => match cli_advanced::parse_host_os(raw) { Ok(o) => Some(o), Err(e) => return err_text(e) },
                None => None,
            };
            match cli_advanced::installer_scan(pool, host_q, opt_str(args, "workspace", default_ws), os_opt).await {
                Ok(s) => json_text(serde_json::to_value(s).unwrap_or_else(|_| json!({}))),
                Err(e) => err_text(e),
            }
        }
        "installer_search" => {
            let host_q = match req_str(args, "host") { Ok(h) => h, Err(e) => return err_text(e) };
            let query = match req_str(args, "query") { Ok(q) => q.to_string(), Err(e) => return err_text(e) };
            let os_opt = match args.get("os").and_then(Value::as_str) {
                Some(raw) => match cli_advanced::parse_host_os(raw) { Ok(o) => Some(o), Err(e) => return err_text(e) },
                None => None,
            };
            let present: Vec<String> = args
                .get("present")
                .and_then(Value::as_array)
                .map(|arr| arr.iter().filter_map(Value::as_str).map(String::from).collect())
                .unwrap_or_default();
            match cli_advanced::installer_search(pool, host_q, opt_str(args, "workspace", default_ws), os_opt, present, query).await {
                Ok(hits) => json_text(json!({ "hits": hits })),
                Err(e) => err_text(e),
            }
        }
        "installer_run" => {
            let host_q = match req_str(args, "host") { Ok(h) => h, Err(e) => return err_text(e) };
            let action: InstallAction = match args.get("action").cloned().ok_or_else(|| "Missing 'action'".to_string()).and_then(|v| serde_json::from_value(v).map_err(|e| e.to_string())) {
                Ok(a) => a,
                Err(e) => return err_text(e),
            };
            let os_opt = match args.get("os").and_then(Value::as_str) {
                Some(raw) => match cli_advanced::parse_host_os(raw) { Ok(o) => Some(o), Err(e) => return err_text(e) },
                None => None,
            };
            match cli_advanced::installer_run(
                pool,
                host_q,
                opt_str(args, "workspace", default_ws),
                os_opt,
                action,
                cli_advanced::resolve_sudo_password(None),
                "mcp:installer_run",
                policy,
                flag_bool(args, "allow_prod"),
                flag_bool(args, "yes"),
            )
            .await
            {
                Ok(out) => json_text(json!({ "ok": true, "output": truncate_head_utf8(&out, MAX_OUTPUT_BYTES) })),
                Err(e) => err_text(e),
            }
        }
        other => err_text(format!("Unknown tool: {other}")),
    }
}

pub async fn handle_mcp_message(
    raw: &str,
    pool: &SshPool,
    policy: CliPolicy,
    default_workspace: Option<&str>,
) -> Option<String> {
    let parsed: Value = match serde_json::from_str(raw) {
        Ok(v) => v,
        Err(e) => {
            return Some(
                json!({
                    "jsonrpc": "2.0",
                    "id": Value::Null,
                    "error": { "code": -32700, "message": format!("Parse error: {e}") }
                })
                .to_string(),
            );
        }
    };

    let method = parsed.get("method").and_then(Value::as_str).unwrap_or("");
    let id = match parsed.get("id") {
        Some(v) => v.clone(),
        None => return None,
    };

    let response = match method {
        "initialize" => {
            let protocol_version = parsed
                .pointer("/params/protocolVersion")
                .and_then(Value::as_str)
                .unwrap_or(MCP_PROTOCOL_VERSION);
            json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {
                    "protocolVersion": protocol_version,
                    "capabilities": { "tools": {} },
                    "serverInfo": {
                        "name": "sshbox",
                        "version": env!("CARGO_PKG_VERSION")
                    }
                }
            })
        }
        "ping" => json!({ "jsonrpc": "2.0", "id": id, "result": {} }),
        "tools/list" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": { "tools": tool_definitions() }
        }),
        "tools/call" => {
            let tool_name = parsed
                .pointer("/params/name")
                .and_then(Value::as_str)
                .unwrap_or("");
            let args = parsed
                .pointer("/params/arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));
            let (text, is_error) =
                execute_tool(tool_name, &args, pool, policy, default_workspace).await;
            json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {
                    "content": [{ "type": "text", "text": text }],
                    "isError": is_error
                }
            })
        }
        _ => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32601, "message": format!("Method not found: {method}") }
        }),
    };

    Some(response.to_string())
}

pub async fn run_stdio_mcp(
    policy: CliPolicy,
    workspace_filter: Option<String>,
) -> Result<(), String> {
    let pool = SshPool::default();
    let stdin = tokio::io::stdin();
    let mut stdout = tokio::io::stdout();
    let mut lines = BufReader::new(stdin).lines();

    while let Some(line) = lines
        .next_line()
        .await
        .map_err(|e| format!("Failed reading stdin: {e}"))?
    {
        if line.trim().is_empty() {
            continue;
        }
        if let Some(resp) =
            handle_mcp_message(&line, &pool, policy, workspace_filter.as_deref()).await
        {
            stdout
                .write_all(resp.as_bytes())
                .await
                .map_err(|e| format!("Failed writing stdout: {e}"))?;
            stdout
                .write_all(b"\n")
                .await
                .map_err(|e| format!("Failed writing newline: {e}"))?;
            stdout
                .flush()
                .await
                .map_err(|e| format!("Failed flushing stdout: {e}"))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn mcp_initialize_and_tools_list_return_valid_jsonrpc() {
        let pool = SshPool::default();
        let init_raw = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}"#;
        let init_resp: Value = serde_json::from_str(
            &handle_mcp_message(init_raw, &pool, CliPolicy::Standard, None)
                .await
                .unwrap(),
        )
        .unwrap();
        assert_eq!(init_resp["result"]["serverInfo"]["name"], "sshbox");

        let list_raw = r#"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#;
        let list_resp: Value = serde_json::from_str(
            &handle_mcp_message(list_raw, &pool, CliPolicy::Standard, None)
                .await
                .unwrap(),
        )
        .unwrap();
        let tools = list_resp["result"]["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 55);
        assert!(tools.iter().any(|t| t["name"] == "run_ssh_command"));
        assert!(tools.iter().any(|t| t["name"] == "sftp_delete"));
        assert!(tools.iter().any(|t| t["name"] == "docker_snapshot"));
        assert!(tools.iter().any(|t| t["name"] == "run_snippet"));
        assert!(tools.iter().any(|t| t["name"] == "get_host_metrics"));
        assert!(tools.iter().any(|t| t["name"] == "list_port_forwards"));
        assert!(tools.iter().any(|t| t["name"] == "read_session_log"));
        assert!(tools.iter().any(|t| t["name"] == "vps_probe"));
        assert!(tools.iter().any(|t| t["name"] == "discover_live_topology"));
        assert!(tools.iter().any(|t| t["name"] == "sync_workspace"));
        assert!(tools.iter().any(|t| t["name"] == "installer_scan"));
    }

    #[tokio::test]
    async fn mcp_notifications_return_none() {
        let pool = SshPool::default();
        let notif = r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#;
        assert!(handle_mcp_message(notif, &pool, CliPolicy::Standard, None)
            .await
            .is_none());
    }

    #[tokio::test]
    async fn mcp_status_and_list_workspaces_work_without_gui() {
        let pool = SshPool::default();
        let status_raw =
            r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"status","arguments":{}}}"#;
        let status_resp: Value = serde_json::from_str(
            &handle_mcp_message(status_raw, &pool, CliPolicy::ReadOnly, None)
                .await
                .unwrap(),
        )
        .unwrap();
        assert_eq!(status_resp["result"]["isError"], false);
        let text = status_resp["result"]["content"][0]["text"].as_str().unwrap();
        let payload: Value = serde_json::from_str(text).unwrap();
        assert_eq!(payload["policy"], "read-only");

        let ws_raw = r#"{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_workspaces","arguments":{}}}"#;
        let ws_resp: Value = serde_json::from_str(
            &handle_mcp_message(ws_raw, &pool, CliPolicy::ReadOnly, None)
                .await
                .unwrap(),
        )
        .unwrap();
        assert_eq!(ws_resp["result"]["isError"], false);
    }

    #[tokio::test]
    async fn mcp_run_ssh_command_refuses_high_risk_and_prod_fail_fast() {
        let prod_host = HostEntry {
            id: "custom:test-prod".to_string(),
            alias: "prod-web".to_string(),
            hostname: "10.9.9.9".to_string(),
            user: "deploy".to_string(),
            tags: vec!["prod".to_string()],
            ..Default::default()
        };
        let hr_err = cli_core::check_command_allowed(
            CliPolicy::Standard,
            &prod_host,
            "rm -rf /tmp/danger",
            false,
            false,
        )
        .unwrap_err();
        assert!(hr_err.contains("--yes"));

        let prod_err = cli_core::check_command_allowed(
            CliPolicy::Standard,
            &prod_host,
            "systemctl restart nginx",
            false,
            false,
        )
        .unwrap_err();
        assert!(prod_err.contains("--allow-prod"));
    }
}
