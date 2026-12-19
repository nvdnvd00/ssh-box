use crate::agent_bridge::AiSidebarEvent;
use crate::agent_runtime::{cleanup_session_dir, default_agent_sessions_dir, resolve_full_user_path};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{oneshot, watch};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AcpRuntimeKind {
    Opencode,
    Gemini,
    ClaudeAcp,
    CodexAcp,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedAcpRuntime {
    pub kind: AcpRuntimeKind,
    pub id: String,
    pub label: String,
    pub available: bool,
    pub executable_path: Option<String>,
    pub args: Vec<String>,
    pub note: Option<String>,
}

fn find_bin_in_path(name: &str, full_path: &str) -> Option<PathBuf> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return None;
    }
    let direct = Path::new(trimmed);
    if (trimmed.contains('/') || trimmed.contains('\\')) && direct.is_file() {
        return Some(direct.to_path_buf());
    }
    let candidates: Vec<String> = if cfg!(target_os = "windows") && direct.extension().is_none() {
        vec![
            format!("{trimmed}.exe"),
            format!("{trimmed}.cmd"),
            format!("{trimmed}.bat"),
            trimmed.to_string(),
        ]
    } else {
        vec![trimmed.to_string()]
    };
    for dir in std::env::split_paths(full_path) {
        for cand in &candidates {
            let p = dir.join(cand);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

pub async fn detect_acp_runtimes() -> Vec<DetectedAcpRuntime> {
    let full_path = resolve_full_user_path().await;
    let specs: Vec<(AcpRuntimeKind, &str, &str, &str, Vec<String>, &str)> = vec![
        (
            AcpRuntimeKind::Opencode,
            "opencode",
            "OpenCode (ACP)",
            "opencode",
            vec!["acp".to_string()],
            "Install OpenCode (`opencode acp`) to use in Sidebar mode.",
        ),
        (
            AcpRuntimeKind::Gemini,
            "gemini",
            "Gemini CLI (ACP)",
            "gemini",
            vec!["--acp".to_string()],
            "Install Gemini CLI (`gemini --acp`) to use in Sidebar mode.",
        ),
        (
            AcpRuntimeKind::ClaudeAcp,
            "claude-agent-acp",
            "Claude Agent (ACP)",
            "claude-agent-acp",
            vec![],
            "Optional adapter package `claude-agent-acp` not found in PATH.",
        ),
        (
            AcpRuntimeKind::CodexAcp,
            "codex-acp",
            "Codex (ACP)",
            "codex-acp",
            vec![],
            "Optional adapter package `codex-acp` not found in PATH.",
        ),
    ];

    let mut out = Vec::new();
    for (kind, id, label, bin, args, missing_note) in specs {
        let found = find_bin_in_path(bin, &full_path);
        let available = found.is_some();
        out.push(DetectedAcpRuntime {
            kind,
            id: id.to_string(),
            label: label.to_string(),
            available,
            executable_path: found.map(|p| p.to_string_lossy().to_string()),
            args,
            note: if !available {
                Some(missing_note.to_string())
            } else {
                None
            },
        });
    }

    out
}

pub fn build_acp_session_new_params(cwd: &Path, mcp_url: &str, mcp_token: &str) -> Value {
    json!({
        "cwd": cwd.to_string_lossy().to_string(),
        "mcpServers": [
            {
                "name": "ssh-box",
                "type": "http",
                "url": mcp_url,
                "headers": [
                    { "name": "Authorization", "value": format!("Bearer {mcp_token}") }
                ]
            }
        ]
    })
}

fn extract_content_text(val: Option<&Value>) -> Option<String> {
    let v = val?;
    if let Some(s) = v.as_str() {
        return (!s.is_empty()).then(|| s.to_string());
    }
    if let Some(s) = v.get("text").and_then(Value::as_str) {
        return (!s.is_empty()).then(|| s.to_string());
    }
    None
}

/// Pure parser mapping ACP `session/update` notification params to `AiSidebarEvent`.
pub fn parse_acp_session_update(params: &Value) -> Option<AiSidebarEvent> {
    let update = params.get("update").unwrap_or(params);
    let kind = update
        .get("sessionUpdate")
        .or_else(|| update.get("type"))
        .and_then(Value::as_str)?;

    match kind {
        "agent_message_chunk" => {
            let text = extract_content_text(update.get("content"))?;
            Some(AiSidebarEvent::TextDelta { text })
        }
        "agent_thought_chunk" => {
            let text = extract_content_text(update.get("content"))?;
            Some(AiSidebarEvent::ThoughtDelta { text })
        }
        "tool_call" | "tool_call_update" => {
            let id = update
                .get("toolCallId")
                .or_else(|| update.get("id"))
                .and_then(Value::as_str)
                .unwrap_or("tool")
                .to_string();
            let name = update
                .get("name")
                .or_else(|| update.get("kind"))
                .and_then(Value::as_str)
                .unwrap_or("tool")
                .to_string();
            let title = update
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or(&name)
                .to_string();
            let status = update
                .get("status")
                .and_then(Value::as_str)
                .unwrap_or("in_progress")
                .to_string();
            let summary = update
                .pointer("/rawOutput")
                .and_then(Value::as_str)
                .map(|s| s.chars().take(120).collect::<String>());
            Some(AiSidebarEvent::ToolCall {
                id,
                name,
                title,
                status,
                summary,
            })
        }
        _ => None,
    }
}

type EventSink = Arc<dyn Fn(AiSidebarEvent) + Send + Sync>;

struct ActiveAcpSession {
    runtime_kind: AcpRuntimeKind,
    acp_session_id: String,
    session_dir: PathBuf,
    stdin: Arc<tokio::sync::Mutex<ChildStdin>>,
    child: Arc<tokio::sync::Mutex<Child>>,
    pending: Arc<Mutex<HashMap<i64, oneshot::Sender<Result<Value, String>>>>>,
    active_sink: Arc<Mutex<Option<EventSink>>>,
    next_id: AtomicI64,
}

#[derive(Default)]
pub struct AcpSessionManager {
    sessions: Arc<tokio::sync::Mutex<HashMap<String, Arc<ActiveAcpSession>>>>,
}

impl AcpSessionManager {
    pub async fn has_active_sessions(&self) -> bool {
        !self.sessions.lock().await.is_empty()
    }

    pub async fn close_session(&self, session_id: &str) {
        let removed = self.sessions.lock().await.remove(session_id);
        if let Some(sess) = removed {
            let mut child = sess.child.lock().await;
            let _ = child.kill().await;
            cleanup_session_dir(&sess.session_dir);
        }
    }

    async fn send_rpc(
        sess: &ActiveAcpSession,
        method: &str,
        params: Value,
        timeout_secs: u64,
    ) -> Result<Value, String> {
        let id = sess.next_id.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = oneshot::channel();
        sess.pending.lock().unwrap().insert(id, tx);

        let payload = json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params,
        });
        let mut line = serde_json::to_string(&payload).map_err(|e| e.to_string())?;
        line.push('\n');

        {
            let mut stdin = sess.stdin.lock().await;
            stdin
                .write_all(line.as_bytes())
                .await
                .map_err(|e| format!("Failed writing to ACP agent stdin: {e}"))?;
            stdin
                .flush()
                .await
                .map_err(|e| format!("Failed flushing ACP agent stdin: {e}"))?;
        }

        match tokio::time::timeout(Duration::from_secs(timeout_secs), rx).await {
            Ok(Ok(res)) => res,
            Ok(Err(_)) => Err("ACP agent closed unexpectedly".to_string()),
            Err(_) => {
                sess.pending.lock().unwrap().remove(&id);
                Err(format!("ACP request '{method}' timed out after {timeout_secs}s"))
            }
        }
    }

    async fn ensure_session(
        &self,
        session_id: &str,
        runtime_kind: AcpRuntimeKind,
        mcp_url: &str,
        mcp_token: &str,
    ) -> Result<Arc<ActiveAcpSession>, String> {
        {
            let map = self.sessions.lock().await;
            if let Some(existing) = map.get(session_id) {
                if existing.runtime_kind == runtime_kind {
                    return Ok(existing.clone());
                }
            }
        }
        // Close stale session if switching ACP runtime
        self.close_session(session_id).await;

        let runtimes = detect_acp_runtimes().await;
        let rt = runtimes
            .into_iter()
            .find(|r| r.kind == runtime_kind)
            .ok_or_else(|| "Requested ACP runtime not supported".to_string())?;
        if !rt.available {
            return Err(rt
                .note
                .unwrap_or_else(|| format!("{} is not installed", rt.label)));
        }
        let exe = rt.executable_path.unwrap_or_default();
        let full_path = resolve_full_user_path().await;

        let session_dir = default_agent_sessions_dir().join(format!("acp-{session_id}"));
        std::fs::create_dir_all(&session_dir)
            .map_err(|e| format!("Failed to create ACP session dir: {e}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&session_dir, std::fs::Permissions::from_mode(0o700));
        }

        let mut cmd = Command::new(&exe);
        cmd.args(&rt.args)
            .current_dir(&session_dir)
            .env("PATH", &full_path)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x0800_0000);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to spawn ACP agent '{}': {e}", rt.label))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Failed to open ACP agent stdin".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to open ACP agent stdout".to_string())?;

        let stdin_arc = Arc::new(tokio::sync::Mutex::new(stdin));
        let child_arc = Arc::new(tokio::sync::Mutex::new(child));
        let pending_arc: Arc<Mutex<HashMap<i64, oneshot::Sender<Result<Value, String>>>>> =
            Arc::new(Mutex::new(HashMap::new()));
        let active_sink: Arc<Mutex<Option<EventSink>>> = Arc::new(Mutex::new(None));

        // Reader task dispatching JSON-RPC responses, session/update, and permission requests
        let pending_bg = pending_arc.clone();
        let sink_bg = active_sink.clone();
        let stdin_bg = stdin_arc.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let Ok(msg) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                let method = msg.get("method").and_then(Value::as_str);
                let id = msg.get("id").cloned();

                if let (Some("session/update"), Some(params)) = (method, msg.get("params")) {
                    if let Some(ev) = parse_acp_session_update(params) {
                        if let Some(sink) = sink_bg.lock().unwrap().clone() {
                            sink(ev);
                        }
                    }
                    continue;
                }

                // Handle permission requests safely: allow ssh-box MCP calls (gated by SSH Box Approval Gate),
                // reject arbitrary local host permissions by default.
                if let (Some("session/request_permission"), Some(req_id)) = (method, id.clone()) {
                    let params = msg.get("params").unwrap_or(&Value::Null);
                    let title = params
                        .pointer("/toolCall/title")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    let is_ssh_box_mcp = title.contains("ssh-box") || title.contains("ssh_box");
                    let outcome = if is_ssh_box_mcp {
                        let option_id = params
                            .get("options")
                            .and_then(Value::as_array)
                            .and_then(|opts| {
                                opts.iter().find(|o| {
                                    matches!(
                                        o.get("kind").and_then(Value::as_str),
                                        Some("allow_once" | "allow")
                                    )
                                })
                            })
                            .and_then(|o| o.get("optionId").and_then(Value::as_str))
                            .unwrap_or("allow_once");
                        json!({ "outcome": "selected", "optionId": option_id })
                    } else {
                        json!({ "outcome": "cancelled" })
                    };
                    let reply = json!({
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": { "outcome": outcome }
                    });
                    if let Ok(mut raw) = serde_json::to_string(&reply) {
                        raw.push('\n');
                        let mut s = stdin_bg.lock().await;
                        let _ = s.write_all(raw.as_bytes()).await;
                        let _ = s.flush().await;
                    }
                    continue;
                }

                // Standard JSON-RPC response
                if let Some(resp_id) = id.as_ref().and_then(Value::as_i64) {
                    if let Some(tx) = pending_bg.lock().unwrap().remove(&resp_id) {
                        if let Some(err) = msg.get("error") {
                            let err_msg = err
                                .get("message")
                                .and_then(Value::as_str)
                                .unwrap_or("ACP error")
                                .to_string();
                            let _ = tx.send(Err(err_msg));
                        } else {
                            let _ = tx.send(Ok(msg.get("result").cloned().unwrap_or(Value::Null)));
                        }
                    }
                }
            }
            // Fail any remaining pending callers on EOF
            let mut map = pending_bg.lock().unwrap();
            for (_, tx) in map.drain() {
                let _ = tx.send(Err("ACP agent exited".to_string()));
            }
        });

        let sess = Arc::new(ActiveAcpSession {
            runtime_kind,
            acp_session_id: String::new(),
            session_dir: session_dir.clone(),
            stdin: stdin_arc,
            child: child_arc,
            pending: pending_arc,
            active_sink,
            next_id: AtomicI64::new(1),
        });

        // 1. Initialize
        Self::send_rpc(
            &sess,
            "initialize",
            json!({
                "protocolVersion": 1,
                "clientInfo": { "name": "ssh-box", "version": env!("CARGO_PKG_VERSION") },
                "clientCapabilities": {}
            }),
            20,
        )
        .await
        .map_err(|e| {
            cleanup_session_dir(&session_dir);
            e
        })?;

        // 2. session/new with ssh-box loopback MCP server attached
        let created = Self::send_rpc(
            &sess,
            "session/new",
            build_acp_session_new_params(&session_dir, mcp_url, mcp_token),
            25,
        )
        .await
        .map_err(|e| {
            cleanup_session_dir(&session_dir);
            e
        })?;

        let acp_sid = created
            .get("sessionId")
            .and_then(Value::as_str)
            .ok_or_else(|| "ACP agent did not return sessionId".to_string())?
            .to_string();

        let finalized = Arc::new(ActiveAcpSession {
            runtime_kind: sess.runtime_kind,
            acp_session_id: acp_sid,
            session_dir: sess.session_dir.clone(),
            stdin: sess.stdin.clone(),
            child: sess.child.clone(),
            pending: sess.pending.clone(),
            active_sink: sess.active_sink.clone(),
            next_id: AtomicI64::new(sess.next_id.load(Ordering::Relaxed)),
        });

        self.sessions
            .lock()
            .await
            .insert(session_id.to_string(), finalized.clone());
        Ok(finalized)
    }

    pub async fn send_prompt(
        &self,
        session_id: &str,
        runtime_kind: AcpRuntimeKind,
        mcp_url: &str,
        mcp_token: &str,
        prompt_text: &str,
        mut cancel_rx: watch::Receiver<bool>,
        emit: impl Fn(AiSidebarEvent) + Send + Sync + 'static,
    ) {
        let sess = match self
            .ensure_session(session_id, runtime_kind, mcp_url, mcp_token)
            .await
        {
            Ok(s) => s,
            Err(e) => {
                emit(AiSidebarEvent::Error { message: e });
                return;
            }
        };

        let sink: EventSink = Arc::new(emit);
        *sess.active_sink.lock().unwrap() = Some(sink.clone());

        let acp_sid = sess.acp_session_id.clone();
        let prompt_fut = Self::send_rpc(
            &sess,
            "session/prompt",
            json!({
                "sessionId": acp_sid,
                "prompt": [{ "type": "text", "text": prompt_text }]
            }),
            180,
        );

        let outcome = tokio::select! {
            res = prompt_fut => Some(res),
            _ = cancel_rx.changed() => {
                if *cancel_rx.borrow() {
                    let cancel_notif = json!({
                        "jsonrpc": "2.0",
                        "method": "session/cancel",
                        "params": { "sessionId": sess.acp_session_id }
                    });
                    if let Ok(mut raw) = serde_json::to_string(&cancel_notif) {
                        raw.push('\n');
                        let mut s = sess.stdin.lock().await;
                        let _ = s.write_all(raw.as_bytes()).await;
                        let _ = s.flush().await;
                    }
                    None
                } else {
                    Some(Ok(Value::Null))
                }
            }
        };

        *sess.active_sink.lock().unwrap() = None;

        match outcome {
            None => sink(AiSidebarEvent::Done {
                stop_reason: "cancelled".to_string(),
            }),
            Some(Ok(val)) => {
                let stop_reason = val
                    .get("stopReason")
                    .and_then(Value::as_str)
                    .unwrap_or("end_turn")
                    .to_string();
                sink(AiSidebarEvent::Done { stop_reason });
            }
            Some(Err(err)) => sink(AiSidebarEvent::Error { message: err }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_acp_session_update_variants() {
        let msg = parse_acp_session_update(&json!({
            "update": { "sessionUpdate": "agent_message_chunk", "content": { "type": "text", "text": "Hi" } }
        }));
        assert_eq!(msg, Some(AiSidebarEvent::TextDelta { text: "Hi".into() }));

        let msg_str = parse_acp_session_update(&json!({
            "update": { "sessionUpdate": "agent_message_chunk", "content": "Hello" }
        }));
        assert_eq!(msg_str, Some(AiSidebarEvent::TextDelta { text: "Hello".into() }));

        let thought = parse_acp_session_update(&json!({
            "update": { "sessionUpdate": "agent_thought_chunk", "content": "Thinking" }
        }));
        assert_eq!(thought, Some(AiSidebarEvent::ThoughtDelta { text: "Thinking".into() }));

        let tc = parse_acp_session_update(&json!({
            "update": {
                "sessionUpdate": "tool_call",
                "toolCallId": "tc1",
                "name": "read_docker_logs",
                "title": "Reading logs",
                "status": "pending"
            }
        }));
        assert_eq!(
            tc,
            Some(AiSidebarEvent::ToolCall {
                id: "tc1".into(),
                name: "read_docker_logs".into(),
                title: "Reading logs".into(),
                status: "pending".into(),
                summary: None,
            })
        );
    }

    #[test]
    fn builds_acp_session_new_params_with_loopback_mcp_server() {
        let params = build_acp_session_new_params(
            Path::new("/tmp/ssh-box-acp"),
            "http://127.0.0.1:43210/mcp",
            "tok-abc",
        );
        assert_eq!(params["cwd"], "/tmp/ssh-box-acp");
        assert_eq!(params["mcpServers"][0]["name"], "ssh-box");
        assert_eq!(params["mcpServers"][0]["type"], "http");
        assert_eq!(params["mcpServers"][0]["url"], "http://127.0.0.1:43210/mcp");
        assert_eq!(
            params["mcpServers"][0]["headers"][0]["value"],
            "Bearer tok-abc"
        );
    }
}
