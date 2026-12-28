use crate::agent_bridge::{
    classify_command_risk, is_prod_host, redact_secrets, AgentAuditEntry, AgentBridge, CommandRisk,
};
use crate::host_store::{self, HostEntry};
use crate::ssh_pool::SshPool;
use crate::{resources, session_logs, vault, workspace_store};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const APP_IDENTIFIER: &str = "com.neos.sshbox";
pub const DEFAULT_EXEC_TIMEOUT_SECS: u64 = 120;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum CliPolicy {
    ReadOnly,
    #[default]
    Standard,
    Full,
}

impl CliPolicy {
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "read-only" | "readonly" | "read_only" => Some(Self::ReadOnly),
            "standard" => Some(Self::Standard),
            "full" => Some(Self::Full),
            _ => None,
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::ReadOnly => "read-only",
            Self::Standard => "standard",
            Self::Full => "full",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecCommandOutput {
    pub host_id: String,
    pub host_label: String,
    pub workspace_id: String,
    pub risk: CommandRisk,
    pub output: String,
    pub redacted_count: usize,
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn resolve_cli_data_dir() -> PathBuf {
    if let Ok(override_dir) = std::env::var("SSHBOX_DATA_DIR") {
        let trimmed = override_dir.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    let base = dirs::data_dir()
        .unwrap_or_else(|| host_store::app_home_dir().join(".local").join("share"))
        .join(APP_IDENTIFIER);
    host_store::migrate_legacy_data_dir(base)
}

pub fn init_cli_runtime() -> PathBuf {
    let dir = resolve_cli_data_dir();
    host_store::set_app_data_dir(dir.clone());
    let _ = workspace_store::ensure_workspaces_initialized();
    dir
}

pub fn resolve_policy(flag_override: Option<&str>) -> Result<CliPolicy, String> {
    if let Some(raw) = flag_override {
        return CliPolicy::parse(raw).ok_or_else(|| {
            format!("Invalid --policy value '{raw}'. Expected: read-only, standard, or full.")
        });
    }
    if let Ok(env_raw) = std::env::var("SSHBOX_POLICY") {
        if !env_raw.trim().is_empty() {
            return CliPolicy::parse(&env_raw).ok_or_else(|| {
                format!(
                    "Invalid SSHBOX_POLICY value '{env_raw}'. Expected: read-only, standard, or full."
                )
            });
        }
    }
    let disk_policy = host_store::load_ui_settings_at(&host_store::default_settings_path())
        .and_then(|v| {
            v.pointer("/settings/cliPolicy")
                .and_then(Value::as_str)
                .map(String::from)
        });
    Ok(disk_policy
        .as_deref()
        .and_then(CliPolicy::parse)
        .unwrap_or(CliPolicy::Standard))
}

pub fn host_label(host: &HostEntry) -> String {
    let alias = if host.alias.trim().is_empty() {
        host.hostname.trim()
    } else {
        host.alias.trim()
    };
    format!("{}@{alias}", host.user.trim())
}

pub fn risk_label(risk: CommandRisk) -> &'static str {
    match risk {
        CommandRisk::SafeRead => "safeRead",
        CommandRisk::Mutate => "mutate",
        CommandRisk::HighRisk => "highRisk",
    }
}

pub fn check_command_allowed(
    policy: CliPolicy,
    host: &HostEntry,
    command: &str,
    allow_prod: bool,
    force_yes: bool,
) -> Result<CommandRisk, String> {
    let (risk, reasons) = classify_command_risk(command);
    let prod = is_prod_host(&host.tags, &host.alias);
    let label = host_label(host);

    match policy {
        CliPolicy::Full => Ok(risk),
        CliPolicy::ReadOnly => {
            if risk != CommandRisk::SafeRead {
                let reason_text = if reasons.is_empty() {
                    String::new()
                } else {
                    format!(" ({})", reasons.join("; "))
                };
                return Err(format!(
                    "Refused by CLI policy 'read-only': command classified as {}{reason_text} on '{label}'. Change policy with --policy standard|full or in SSH Box Settings.",
                    risk_label(risk)
                ));
            }
            Ok(risk)
        }
        CliPolicy::Standard => {
            if risk == CommandRisk::HighRisk && !force_yes {
                let reason_text = if reasons.is_empty() {
                    String::new()
                } else {
                    format!(" ({})", reasons.join("; "))
                };
                return Err(format!(
                    "Refused: high-risk command{reason_text} on '{label}'. Re-run with --yes to confirm."
                ));
            }
            if prod && risk != CommandRisk::SafeRead && !allow_prod {
                return Err(format!(
                    "Refused: host '{label}' is tagged/named as production and command is '{}'. Re-run with --allow-prod to confirm.",
                    risk_label(risk)
                ));
            }
            Ok(risk)
        }
    }
}

pub fn check_remote_mutation_allowed(
    policy: CliPolicy,
    host: &HostEntry,
    action: &str,
    high_risk: bool,
    allow_prod: bool,
    force_yes: bool,
) -> Result<(), String> {
    let prod = is_prod_host(&host.tags, &host.alias);
    let label = host_label(host);

    match policy {
        CliPolicy::Full => Ok(()),
        CliPolicy::ReadOnly => Err(format!(
            "Refused by CLI policy 'read-only': remote action '{action}' is not allowed on '{label}'."
        )),
        CliPolicy::Standard => {
            if high_risk && !force_yes {
                return Err(format!(
                    "Refused: remote action '{action}' on '{label}' is destructive/high-risk. Re-run with --yes to confirm."
                ));
            }
            if prod && !allow_prod {
                return Err(format!(
                    "Refused: host '{label}' is production and action '{action}' modifies remote state. Re-run with --allow-prod to confirm."
                ));
            }
            Ok(())
        }
    }
}

pub fn check_store_write_allowed_in(
    policy: CliPolicy,
    ws_store: &workspace_store::WorkspacesStoreData,
    workspace_id: &str,
) -> Result<(), String> {
    if policy == CliPolicy::ReadOnly {
        return Err(
            "Refused by CLI policy 'read-only': local store modifications are disabled.".to_string(),
        );
    }
    if workspace_store::is_workspace_read_only(ws_store, workspace_id) {
        return Err(format!(
            "Workspace '{workspace_id}' is read-only. Shared resources cannot be modified."
        ));
    }
    Ok(())
}

pub fn check_store_write_allowed(policy: CliPolicy, workspace_id: &str) -> Result<(), String> {
    let ws_store = workspace_store::load_workspaces();
    check_store_write_allowed_in(policy, &ws_store, workspace_id)
}

pub fn resolve_workspace_id_in(
    ws_store: &workspace_store::WorkspacesStoreData,
    query: &str,
) -> Result<String, String> {
    let q = query.trim();
    if q.is_empty() {
        return Err("Workspace selector cannot be empty".to_string());
    }
    if let Some(ws) = ws_store.workspaces.iter().find(|w| w.id == q) {
        return Ok(ws.id.clone());
    }
    let q_lower = q.to_ascii_lowercase();
    let matches: Vec<&workspace_store::WorkspaceMeta> = ws_store
        .workspaces
        .iter()
        .filter(|w| w.name.trim().to_ascii_lowercase() == q_lower)
        .collect();
    match matches.as_slice() {
        [only] => Ok(only.id.clone()),
        [] => Err(format!("Workspace '{q}' not found.")),
        many => {
            let ids = many
                .iter()
                .map(|w| format!("{} ({})", w.name, w.id))
                .collect::<Vec<_>>()
                .join(", ");
            Err(format!(
                "Workspace name '{q}' is ambiguous: {ids}. Pass the exact workspace id."
            ))
        }
    }
}

pub fn resolve_workspace_id(query: &str) -> Result<String, String> {
    let ws_store = workspace_store::load_workspaces();
    resolve_workspace_id_in(&ws_store, query)
}

pub fn filter_hosts_in(
    hosts: Vec<HostEntry>,
    ws_store: &workspace_store::WorkspacesStoreData,
    workspace: Option<&str>,
    group: Option<&str>,
    tag: Option<&str>,
    query: Option<&str>,
) -> Result<Vec<HostEntry>, String> {
    let ws_id = match workspace.map(str::trim).filter(|s| !s.is_empty()) {
        Some(w) => Some(resolve_workspace_id_in(ws_store, w)?),
        None => None,
    };
    let group_lower = group
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_ascii_lowercase());
    let tag_lower = tag
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_ascii_lowercase());
    let query_lower = query
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_ascii_lowercase());

    Ok(hosts
        .into_iter()
        .filter(|h| {
            if let Some(ref target_ws) = ws_id {
                if &h.workspace_id != target_ws {
                    return false;
                }
            }
            if let Some(ref g) = group_lower {
                let hg = h.group.to_ascii_lowercase();
                if hg != *g && !hg.starts_with(&format!("{g}/")) {
                    return false;
                }
            }
            if let Some(ref t) = tag_lower {
                if !h.tags.iter().any(|ht| ht.to_ascii_lowercase() == *t) {
                    return false;
                }
            }
            if let Some(ref q) = query_lower {
                let hay = format!(
                    "{} {} {} {} {} {}",
                    h.id,
                    h.alias,
                    h.hostname,
                    h.user,
                    h.group,
                    h.tags.join(" ")
                )
                .to_ascii_lowercase();
                if !hay.contains(q) {
                    return false;
                }
            }
            true
        })
        .collect())
}

pub fn filter_hosts(
    workspace: Option<&str>,
    group: Option<&str>,
    tag: Option<&str>,
    query: Option<&str>,
) -> Result<Vec<HostEntry>, String> {
    let hosts = host_store::load_all_hosts();
    let ws_store = workspace_store::load_workspaces();
    filter_hosts_in(hosts, &ws_store, workspace, group, tag, query)
}

pub fn resolve_host_in(
    hosts: &[HostEntry],
    ws_store: &workspace_store::WorkspacesStoreData,
    query: &str,
    workspace_filter: Option<&str>,
) -> Result<HostEntry, String> {
    let q = query.trim();
    if q.is_empty() {
        return Err("Host selector cannot be empty".to_string());
    }
    let candidates = filter_hosts_in(hosts.to_vec(), ws_store, workspace_filter, None, None, None)?;

    if let Some(exact_id) = candidates.iter().find(|h| h.id == q) {
        return Ok(exact_id.clone());
    }

    let q_lower = q.to_ascii_lowercase();
    let by_alias: Vec<&HostEntry> = candidates
        .iter()
        .filter(|h| h.alias.trim().to_ascii_lowercase() == q_lower)
        .collect();
    if let Some(host) = pick_unique_host(q, &by_alias)? {
        return Ok(host);
    }

    let by_hostname: Vec<&HostEntry> = candidates
        .iter()
        .filter(|h| h.hostname.trim().to_ascii_lowercase() == q_lower)
        .collect();
    if let Some(host) = pick_unique_host(q, &by_hostname)? {
        return Ok(host);
    }

    Err(format!(
        "Host '{q}' not found{}. Run 'sshbox hosts list' to inspect available hosts.",
        workspace_filter
            .map(|w| format!(" in workspace '{w}'"))
            .unwrap_or_default()
    ))
}

fn pick_unique_host(query: &str, matches: &[&HostEntry]) -> Result<Option<HostEntry>, String> {
    match matches {
        [] => Ok(None),
        [only] => Ok(Some((*only).clone())),
        many => {
            let list = many
                .iter()
                .map(|h| {
                    format!(
                        "(workspace={}, id={}, alias={}, hostname={})",
                        h.workspace_id, h.id, h.alias, h.hostname
                    )
                })
                .collect::<Vec<_>>()
                .join(", ");
            Err(format!(
                "Host '{query}' is ambiguous across multiple entries: {list}. Re-run with --workspace <id> or pass the exact host id."
            ))
        }
    }
}

pub fn resolve_host(query: &str, workspace_filter: Option<&str>) -> Result<HostEntry, String> {
    let hosts = host_store::load_all_hosts();
    let ws_store = workspace_store::load_workspaces();
    resolve_host_in(&hosts, &ws_store, query, workspace_filter)
}

pub fn host_to_summary_json(host: &HostEntry) -> Value {
    json!({
        "id": host.id,
        "workspaceId": host.workspace_id,
        "alias": host.alias,
        "hostname": host.hostname,
        "user": host.user,
        "port": host.port,
        "group": host.group,
        "tags": host.tags,
        "authMethod": host.auth_method,
        "source": host.source,
        "remark": host.remark,
        "hasNote": !host.note.trim().is_empty(),
        "isProd": is_prod_host(&host.tags, &host.alias),
    })
}

pub fn host_to_safe_json(host: &HostEntry) -> Value {
    json!({
        "id": host.id,
        "workspaceId": host.workspace_id,
        "alias": host.alias,
        "hostname": host.hostname,
        "user": host.user,
        "port": host.port,
        "group": host.group,
        "tags": host.tags,
        "authMethod": host.auth_method,
        "source": host.source,
        "remark": host.remark,
        "note": host.note,
        "jumpHostId": host.jump_host_id,
        "proxyProfileId": host.proxy_profile_id,
        "identityId": host.identity_id,
        "sshKeyId": host.ssh_key_id,
        "defaultSftpPath": host.default_sftp_path,
        "isProd": is_prod_host(&host.tags, &host.alias),
    })
}

pub fn save_host_from_cli(
    mut host: HostEntry,
    password: Option<String>,
    policy: CliPolicy,
) -> Result<HostEntry, String> {
    let is_new = host.id.trim().is_empty();
    let custom_id = if is_new {
        format!("custom:{}", uuid::Uuid::new_v4())
    } else {
        host.id.clone()
    };
    host.id = custom_id.clone();
    if custom_id.starts_with("sshcfg:") || host.workspace_id.trim().is_empty() {
        host.workspace_id = workspace_store::default_personal_workspace_id();
    }
    if host.created_date == 0 {
        host.created_date = now_unix();
    }

    check_store_write_allowed(policy, &host.workspace_id)?;

    if let Some(pw) = password {
        let trimmed = pw.trim();
        if !trimmed.is_empty() {
            vault::set_host_secret(&custom_id, trimmed)?;
        }
    }

    if host.workspace_id != workspace_store::PERSONAL_WORKSPACE_ID {
        let res = resources::load_resources();
        let bindings_path = workspace_store::default_bindings_path();
        let mut bindings = workspace_store::load_bindings_at(&bindings_path);
        let ws_binding = bindings
            .workspaces
            .entry(host.workspace_id.clone())
            .or_default();
        let suggested = host.suggested_identity_name.clone();
        let sanitized = workspace_store::update_host_local_overlay_in_binding(
            ws_binding,
            &host,
            suggested.as_deref(),
            &res.identities,
            &res.ssh_keys,
        );
        workspace_store::save_bindings_at(&bindings_path, &bindings)?;
        host_store::upsert_custom_host(sanitized)?;
    } else {
        host_store::upsert_custom_host(host)?;
    }

    resolve_host(&custom_id, None)
}

pub fn delete_host_from_cli(
    host_id: &str,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<HostEntry, String> {
    if !force_yes {
        return Err(format!(
            "Refused: deleting host '{host_id}' is destructive. Re-run with --yes to confirm."
        ));
    }
    let existing = resolve_host(host_id, None)?;
    if existing.id.starts_with("sshcfg:") {
        return Err(format!(
            "Refused: host '{}' comes from ~/.ssh/config and cannot be deleted from hosts.json.",
            existing.alias
        ));
    }
    check_store_write_allowed(policy, &existing.workspace_id)?;
    host_store::delete_custom_host(&existing.id)?;
    Ok(existing)
}

pub fn update_host_note_from_cli(
    host: &HostEntry,
    note: &str,
    policy: CliPolicy,
) -> Result<HostEntry, String> {
    check_store_write_allowed(policy, &host.workspace_id)?;
    host_store::update_host_note(&host.id, note)?;
    resolve_host(&host.id, None)
}

fn persistent_bridge() -> AgentBridge {
    let bridge = AgentBridge::default();
    bridge.enable_persistence(
        host_store::app_config_dir(),
        session_logs::default_session_logs_dir(),
    );
    bridge
}

pub fn record_audit(
    tool: &str,
    host: &HostEntry,
    command: &str,
    risk: CommandRisk,
    decision: &str,
    outcome: &str,
) {
    let bridge = persistent_bridge();
    bridge.append_audit_entry(AgentAuditEntry {
        id: uuid::Uuid::new_v4().to_string(),
        timestamp: now_unix(),
        host_id: host.id.clone(),
        host_label: host_label(host),
        tool: tool.to_string(),
        command: command.to_string(),
        risk,
        decision: decision.to_string(),
        outcome: outcome.to_string(),
    });
}

pub fn read_audit_log(limit: usize) -> Vec<AgentAuditEntry> {
    let all = persistent_bridge().get_audit_log();
    let keep = limit.clamp(1, 200);
    let start = all.len().saturating_sub(keep);
    all.into_iter().skip(start).collect()
}

#[allow(clippy::too_many_arguments)]
pub async fn exec_ssh_command(
    pool: &SshPool,
    host: &HostEntry,
    command: &str,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
    raw_output: bool,
    timeout_secs: u64,
) -> Result<ExecCommandOutput, String> {
    let risk = match check_command_allowed(policy, host, command, allow_prod, force_yes) {
        Ok(r) => r,
        Err(err) => {
            let (classified, _) = classify_command_risk(command);
            record_audit(tool, host, command, classified, "denied", &err);
            return Err(err);
        }
    };

    let wait = Duration::from_secs(timeout_secs.clamp(1, 3600));
    let raw = match tokio::time::timeout(wait, pool.exec_on_host(host, command)).await {
        Ok(Ok(out)) => out,
        Ok(Err(err)) => {
            record_audit(tool, host, command, risk, "error", &err);
            return Err(err);
        }
        Err(_) => {
            let msg = format!("Command timed out after {}s", wait.as_secs());
            record_audit(tool, host, command, risk, "timeout", &msg);
            return Err(msg);
        }
    };

    let (output, redacted_count) = if raw_output {
        (raw, 0)
    } else {
        redact_secrets(&raw)
    };
    let summary = if redacted_count > 0 {
        format!("ok ({} bytes, redacted {redacted_count})", output.len())
    } else {
        format!("ok ({} bytes)", output.len())
    };
    record_audit(tool, host, command, risk, "run", &summary);

    Ok(ExecCommandOutput {
        host_id: host.id.clone(),
        host_label: host_label(host),
        workspace_id: host.workspace_id.clone(),
        risk,
        output,
        redacted_count,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace_store::{
        GitAuthMode, GitSyncConfig, SyncScopeConfig, WorkspaceMeta, WorkspaceSyncConfig,
        WorkspacesStoreData,
    };

    fn make_host(id: &str, ws: &str, alias: &str, hostname: &str, tags: &[&str]) -> HostEntry {
        HostEntry {
            id: id.to_string(),
            workspace_id: ws.to_string(),
            alias: alias.to_string(),
            hostname: hostname.to_string(),
            user: "deploy".to_string(),
            port: 22,
            tags: tags.iter().map(|t| (*t).to_string()).collect(),
            ..Default::default()
        }
    }

    fn make_ws_store() -> WorkspacesStoreData {
        WorkspacesStoreData {
            active_workspace_id: "personal".to_string(),
            workspaces: vec![
                WorkspaceMeta {
                    id: "personal".to_string(),
                    name: "Personal".to_string(),
                    remark: String::new(),
                    icon: None,
                    color: None,
                    sync: WorkspaceSyncConfig::LocalOnly,
                    created_date: 0,
                    updated_date: 0,
                },
                WorkspaceMeta {
                    id: "team-ro".to_string(),
                    name: "Team RO".to_string(),
                    remark: String::new(),
                    icon: None,
                    color: None,
                    sync: WorkspaceSyncConfig::Git(GitSyncConfig {
                        repo_url: "https://example.com/team.git".to_string(),
                        branch: "main".to_string(),
                        subdir: String::new(),
                        auth_mode: GitAuthMode::System,
                        read_only: true,
                        auto_pull_on_launch: true,
                        auto_sync_interval_mins: 0,
                        auto_sync_on_change: false,
                        auto_sync_delay_secs: 60,
                        sync_scopes: SyncScopeConfig::default(),
                    }),
                    created_date: 0,
                    updated_date: 0,
                },
            ],
        }
    }

    #[test]
    fn policy_parses_cli_and_settings_variants() {
        assert_eq!(CliPolicy::parse("read-only"), Some(CliPolicy::ReadOnly));
        assert_eq!(CliPolicy::parse("readonly"), Some(CliPolicy::ReadOnly));
        assert_eq!(CliPolicy::parse("readOnly"), Some(CliPolicy::ReadOnly));
        assert_eq!(CliPolicy::parse("STANDARD"), Some(CliPolicy::Standard));
        assert_eq!(CliPolicy::parse("full"), Some(CliPolicy::Full));
        assert_eq!(CliPolicy::parse("unknown"), None);
    }

    #[test]
    fn policy_enforces_read_only_prod_and_high_risk_fail_fast() {
        let dev = make_host("custom:dev", "personal", "dev-api", "10.0.0.1", &["dev"]);
        let prod = make_host("custom:prod", "personal", "prod-api", "10.0.0.2", &["prod"]);

        // ReadOnly allows SafeRead, denies Mutate/HighRisk.
        assert!(check_command_allowed(CliPolicy::ReadOnly, &prod, "uptime", false, false).is_ok());
        assert!(check_command_allowed(
            CliPolicy::ReadOnly,
            &dev,
            "systemctl restart nginx",
            true,
            true
        )
        .is_err());

        // Standard allows SafeRead on prod, denies Mutate on prod without --allow-prod.
        assert!(check_command_allowed(CliPolicy::Standard, &prod, "uname -a", false, false).is_ok());
        let prod_err = check_command_allowed(
            CliPolicy::Standard,
            &prod,
            "systemctl restart nginx",
            false,
            false,
        )
        .unwrap_err();
        assert!(prod_err.contains("--allow-prod"));
        assert!(check_command_allowed(
            CliPolicy::Standard,
            &prod,
            "systemctl restart nginx",
            true,
            false
        )
        .is_ok());

        // HighRisk requires --yes in Standard.
        let hr_err =
            check_command_allowed(CliPolicy::Standard, &dev, "rm -rf /tmp/foo", false, false)
                .unwrap_err();
        assert!(hr_err.contains("--yes"));
        assert!(
            check_command_allowed(CliPolicy::Standard, &dev, "rm -rf /tmp/foo", false, true)
                .is_ok()
        );

        // Full permits immediately.
        assert!(
            check_command_allowed(CliPolicy::Full, &prod, "rm -rf /tmp/foo", false, false).is_ok()
        );
    }

    #[test]
    fn resolve_host_searches_all_workspaces_and_detects_ambiguity() {
        let ws = make_ws_store();
        let hosts = vec![
            make_host("custom:p1", "personal", "api", "10.0.0.1", &[]),
            make_host("custom:t1", "team-ro", "api", "10.0.1.1", &["prod"]),
            make_host("custom:t2", "team-ro", "db-ro", "10.0.1.2", &[]),
        ];

        // Unique host in another workspace resolves seamlessly.
        let db = resolve_host_in(&hosts, &ws, "db-ro", None).unwrap();
        assert_eq!(db.id, "custom:t2");

        // Exact ID bypasses alias ambiguity.
        let by_id = resolve_host_in(&hosts, &ws, "custom:p1", None).unwrap();
        assert_eq!(by_id.id, "custom:p1");

        // Duplicate alias errors with actionable guidance.
        let amb = resolve_host_in(&hosts, &ws, "api", None).unwrap_err();
        assert!(amb.contains("ambiguous"));
        assert!(amb.contains("--workspace"));

        // Workspace name or id narrows to the right host.
        let scoped = resolve_host_in(&hosts, &ws, "api", Some("Team RO")).unwrap();
        assert_eq!(scoped.id, "custom:t1");
    }

    #[test]
    fn store_write_guard_blocks_read_only_policy_and_read_only_workspace() {
        let ws = make_ws_store();
        assert!(check_store_write_allowed_in(CliPolicy::Standard, &ws, "personal").is_ok());
        assert!(check_store_write_allowed_in(CliPolicy::ReadOnly, &ws, "personal").is_err());
        assert!(check_store_write_allowed_in(CliPolicy::Full, &ws, "team-ro").is_err());
    }

    #[test]
    fn host_summary_json_omits_note_body_and_sets_has_note() {
        let mut h = make_host("custom:1", "personal", "api", "10.0.0.1", &["prod"]);
        h.note = "Long runbook markdown...".repeat(200);
        let summary = host_to_summary_json(&h);
        assert_eq!(summary["hasNote"], true);
        assert!(summary.get("note").is_none());
        assert_eq!(summary["isProd"], true);

        let full = host_to_safe_json(&h);
        assert!(full["note"].as_str().unwrap().contains("Long runbook"));
    }
}
