use crate::agent_bridge::{redact_secrets, truncate_head_utf8, CommandRisk, MAX_OUTPUT_BYTES};
use crate::cli_core::{self, CliPolicy};
use crate::host_store::HostEntry;
use crate::ssh_pool::SshPool;
use crate::{host_store, sftp, workspace_store};
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

const MCP_PROTOCOL_VERSION: &str = "2024-11-05";

fn tool_definitions() -> Value {
    json!([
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
            "description": "List hosts across all workspaces (or filtered by workspace, group, tag, or query). Never returns secrets.",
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
        }
    ])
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
                    let list: Vec<Value> = hosts.iter().map(cli_core::host_to_safe_json).collect();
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
        assert_eq!(tools.len(), 15);
        assert!(tools.iter().any(|t| t["name"] == "run_ssh_command"));
        assert!(tools.iter().any(|t| t["name"] == "sftp_delete"));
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
