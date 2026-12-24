pub mod agent_acp;
pub mod agent_bridge;
pub mod agent_llm;
pub mod agent_mcp;
pub mod agent_runtime;
pub mod frame_batcher;
pub mod host_store;
pub mod installer;
pub mod local_pty;
pub mod resources;
pub mod session_logs;
pub mod sftp;
pub mod ssh_pool;
pub mod telemetry;
pub mod topology_discovery;
pub mod vault;
pub mod vps_config;
pub mod vps_guard;
pub mod vps_macos;
pub mod vps_support;
pub mod vps_windows;

use host_store::{BulkHostPatch, HostEntry};
use local_pty::LocalPtyManager;
use resources::{
    ConnectionProxyProfile, IdentityItem, MachineGroup, MachineTag, MachinesExportBundle,
    PortForwardingRule, ResourcesStoreData, SavedWorkspace, SnippetExecutionRecord, SnippetItem,
    SnippetPackage, TopologyDiagram,
};
use serde::{Deserialize, Serialize};
use sftp::{SftpListResponse, SftpTransferProgress, SftpTransferResult};
use ssh_pool::{KnownHostEntry, SshPool};
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::ipc::Channel;
use tauri::{Emitter, State};
use telemetry::{DockerFullSnapshot, ServerMetrics};
use tokio::sync::mpsc;
use vps_config::{
    AccessKeysSnapshot, FirewallRuleItem, FirewallSnapshot, SshdApplyStarted, SshdSettings, SshdView, SudoMode, VpsProbe,
};

pub struct AppState {
    pub local_pty: LocalPtyManager,
    pub ssh_pool: SshPool,
    pub telemetry_stops: Mutex<HashMap<String, mpsc::Sender<()>>>,
    pub docker_log_stops: Arc<Mutex<HashMap<String, mpsc::Sender<()>>>>,
    pub sftp_cancellations: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    pub agent_bridge: Arc<agent_bridge::AgentBridge>,
    pub agent_mcp: Arc<tokio::sync::Mutex<Option<agent_mcp::McpServerHandle>>>,
    pub agent_session_dirs: Mutex<HashMap<String, std::path::PathBuf>>,
    pub acp_sessions: Arc<agent_acp::AcpSessionManager>,
    pub ai_sidebar_cancels: Mutex<HashMap<String, tokio::sync::watch::Sender<bool>>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            local_pty: LocalPtyManager::default(),
            ssh_pool: SshPool::default(),
            telemetry_stops: Mutex::new(HashMap::new()),
            docker_log_stops: Arc::new(Mutex::new(HashMap::new())),
            sftp_cancellations: Arc::new(Mutex::new(HashMap::new())),
            agent_bridge: agent_bridge::shared_bridge(),
            agent_mcp: Arc::new(tokio::sync::Mutex::new(None)),
            agent_session_dirs: Mutex::new(HashMap::new()),
            acp_sessions: Arc::new(agent_acp::AcpSessionManager::default()),
            ai_sidebar_cancels: Mutex::new(HashMap::new()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DockerLogEvent {
    pub chunk: String,
    pub closed: bool,
    pub error: Option<String>,
}

pub fn build_docker_logs_cmd(
    container_id: &str,
    tail: u32,
    follow: bool,
    timestamps: bool,
) -> String {
    let safe_id = container_id.replace('\'', "'\\''");
    let lines = tail.clamp(1, 10000);
    let mut flags = format!("--tail {lines}");
    if follow {
        flags.push_str(" -f");
    }
    if timestamps {
        flags.push_str(" -t");
    }
    format!(
        "export PATH=\"$HOME/.docker/bin:/usr/local/bin:/opt/homebrew/bin:$PATH\"; docker logs {flags} '{safe_id}' 2>&1"
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenSshPaneResponse {
    pub fingerprint: String,
}

fn enrich_resources(mut store: ResourcesStoreData, pool: &SshPool) -> ResourcesStoreData {
    for rule in &mut store.port_forwarding_rules {
        if let Some(rt) = pool.get_port_forward_state(&rule.id) {
            rule.status = rt.status;
            rule.health_status = rt.health;
            rule.latency_ms = rt.latency_ms;
            rule.reconnect_attempts = rt.reconnect_attempts;
            rule.last_checked_at = rt.last_checked_at;
            rule.error_message = rt.error_message;
        } else if rule.status == "running" || rule.status == "reconnecting" {
            rule.status = "stopped".to_string();
            rule.health_status = "unknown".to_string();
            rule.latency_ms = None;
            rule.reconnect_attempts = 0;
        }
    }
    store
}

#[tauri::command]
fn list_hosts() -> Result<Vec<HostEntry>, String> {
    Ok(host_store::load_all_hosts())
}

#[tauri::command]
fn get_ui_settings() -> Option<serde_json::Value> {
    host_store::load_ui_settings_at(&host_store::default_settings_path())
}

#[tauri::command]
fn save_ui_settings(data: serde_json::Value) -> Result<(), String> {
    host_store::save_ui_settings_at(&host_store::default_settings_path(), &data)
}

#[tauri::command]
fn save_host(host: HostEntry, secret: Option<String>) -> Result<Vec<HostEntry>, String> {
    let custom_id = if host.id.trim().is_empty() {
        format!("custom:{}", uuid::Uuid::new_v4())
    } else {
        host.id.clone()
    };
    if let Some(pw) = secret {
        if !pw.trim().is_empty() {
            vault::set_host_secret(&custom_id, pw.trim())?;
        }
    }
    let mut updated = host;
    updated.id = custom_id;
    host_store::upsert_custom_host(updated)
}

#[tauri::command]
fn delete_host(host_id: String) -> Result<Vec<HostEntry>, String> {
    let _ = vault::delete_host_secret(&host_id);
    host_store::delete_custom_host(&host_id)
}

#[tauri::command]
fn update_host_note(host_id: String, note: String) -> Result<Vec<HostEntry>, String> {
    host_store::update_host_note(&host_id, &note)
}

#[tauri::command]
fn bulk_update_hosts(
    host_ids: Vec<String>,
    patch: BulkHostPatch,
) -> Result<Vec<HostEntry>, String> {
    host_store::bulk_update_hosts(&host_ids, &patch)
}

#[tauri::command]
fn bulk_delete_hosts(host_ids: Vec<String>) -> Result<Vec<HostEntry>, String> {
    for host_id in &host_ids {
        if !host_id.starts_with("sshcfg:") {
            let _ = vault::delete_host_secret(host_id);
        }
    }
    host_store::bulk_delete_hosts(&host_ids)
}

// Returns false when the user cancels the save dialog.
#[tauri::command]
async fn export_machines_bundle(
    app: tauri::AppHandle,
    hosts: Vec<HostEntry>,
    include_identities: bool,
    include_ssh_keys: bool,
    passphrase: Option<String>,
    file_name: String,
) -> Result<bool, String> {
    use std::io::Write;
    use tauri_plugin_dialog::DialogExt;
    use tauri_plugin_fs::FsExt;
    let bundle = resources::export_machines_bundle_at(
        &resources::default_resources_path(),
        hosts,
        include_identities,
        include_ssh_keys,
        passphrase,
    )?;
    let Some(picked) = app
        .dialog()
        .file()
        .set_file_name(file_name)
        .add_filter("JSON", &["json"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let json = serde_json::to_string_pretty(&bundle).map_err(|e| e.to_string())?;
    // fs().open also takes the content:// URI the Android dialog returns.
    let mut opts = tauri_plugin_fs::OpenOptions::new();
    opts.read(false).write(true).create(true).truncate(true);
    let mut file = app
        .fs()
        .open(picked, opts)
        .map_err(|e| format!("Cannot save to this location: {e}"))?;
    file.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn import_machines_bundle(
    bundle: MachinesExportBundle,
    selected_indices: Vec<usize>,
    include_identities: bool,
    include_ssh_keys: bool,
    passphrase: Option<String>,
) -> Result<(), String> {
    let (ssh_cfg, custom_cfg) = host_store::default_paths();
    resources::import_machines_bundle_at(
        &ssh_cfg,
        &custom_cfg,
        &resources::default_resources_path(),
        &resources::default_keys_dir(),
        bundle,
        selected_indices,
        include_identities,
        include_ssh_keys,
        passphrase,
    )
}

#[tauri::command]
async fn get_resources(state: State<'_, AppState>) -> Result<ResourcesStoreData, String> {
    let store = resources::load_resources();
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_machine_group(
    state: State<'_, AppState>,
    group: MachineGroup,
) -> Result<ResourcesStoreData, String> {
    let store = resources::upsert_group_at(&resources::default_resources_path(), group)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_machine_group(
    state: State<'_, AppState>,
    group_id: String,
    folder_path: Option<String>,
) -> Result<ResourcesStoreData, String> {
    let path = resources::default_resources_path();
    let target_folder = folder_path
        .map(|s| host_store::normalize_folder_path(&s))
        .filter(|s| !s.is_empty())
        .or_else(|| {
            resources::load_resources_at(&path)
                .groups
                .into_iter()
                .find(|g| g.id == group_id)
                .map(|g| host_store::normalize_folder_path(&g.name))
        });

    let store = if let Some(ref folder) = target_folder {
        let fallback = if folder == host_store::SSH_CONFIG_GROUP {
            "Custom Hosts".to_string()
        } else {
            folder
                .rsplit_once('/')
                .map(|(parent, _)| parent.to_string())
                .unwrap_or_else(|| "Custom Hosts".to_string())
        };
        let _ = host_store::reassign_deleted_group_in_hosts(folder, &fallback);
        resources::delete_group_tree_at(&path, folder)?
    } else {
        resources::delete_group_at(&path, &group_id)?
    };
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn rename_machine_group(
    state: State<'_, AppState>,
    old_path: String,
    new_path: String,
) -> Result<ResourcesStoreData, String> {
    let res_path = resources::default_resources_path();
    let store = resources::rename_group_tree_at(&res_path, &old_path, &new_path)?;
    host_store::rename_group_in_hosts(&old_path, &new_path)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_workspace(
    state: State<'_, AppState>,
    workspace: SavedWorkspace,
) -> Result<ResourcesStoreData, String> {
    let store = resources::upsert_workspace_at(&resources::default_resources_path(), workspace)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_workspace(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<ResourcesStoreData, String> {
    let store =
        resources::delete_workspace_at(&resources::default_resources_path(), &workspace_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_topology(
    state: State<'_, AppState>,
    diagram: TopologyDiagram,
) -> Result<ResourcesStoreData, String> {
    let store = resources::upsert_topology_at(&resources::default_resources_path(), diagram)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_topology(
    state: State<'_, AppState>,
    topology_id: String,
) -> Result<ResourcesStoreData, String> {
    let store =
        resources::delete_topology_at(&resources::default_resources_path(), &topology_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn export_topology_file(
    app: tauri::AppHandle,
    payload: serde_json::Value,
    file_name: String,
) -> Result<bool, String> {
    use std::io::Write;
    use tauri_plugin_dialog::DialogExt;
    use tauri_plugin_fs::FsExt;
    let Some(picked) = app
        .dialog()
        .file()
        .set_file_name(file_name)
        .add_filter("JSON", &["json"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let json = serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())?;
    let mut opts = tauri_plugin_fs::OpenOptions::new();
    opts.read(false).write(true).create(true).truncate(true);
    let mut file = app
        .fs()
        .open(picked, opts)
        .map_err(|e| format!("Cannot save to this location: {e}"))?;
    file.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn save_machine_tag(
    state: State<'_, AppState>,
    tag: MachineTag,
) -> Result<ResourcesStoreData, String> {
    let store = resources::upsert_tag_at(&resources::default_resources_path(), tag)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_machine_tag(
    state: State<'_, AppState>,
    tag_id: String,
) -> Result<ResourcesStoreData, String> {
    let path = resources::default_resources_path();
    // Machines reference tags by name, so drop it from them too.
    if let Some(tag) = resources::load_resources_at(&path)
        .tags
        .into_iter()
        .find(|t| t.id == tag_id)
    {
        host_store::remove_tag_from_hosts(&tag.name)?;
    }
    let store = resources::delete_tag_at(&path, &tag_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_identity(
    state: State<'_, AppState>,
    identity: IdentityItem,
    password: Option<String>,
) -> Result<ResourcesStoreData, String> {
    let store = resources::upsert_identity_at(
        &resources::default_resources_path(),
        identity,
        password,
    )?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_identity(
    state: State<'_, AppState>,
    identity_id: String,
) -> Result<ResourcesStoreData, String> {
    let store = resources::delete_identity_at(&resources::default_resources_path(), &identity_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn generate_ssh_key(
    state: State<'_, AppState>,
    name: String,
    remark: String,
    key_type: String,
    passphrase: Option<String>,
) -> Result<ResourcesStoreData, String> {
    let store = resources::generate_ssh_key_at(
        &resources::default_resources_path(),
        &resources::default_keys_dir(),
        name,
        remark,
        key_type,
        passphrase,
    )?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn import_ssh_key(
    state: State<'_, AppState>,
    key_id: Option<String>,
    name: String,
    remark: String,
    private_key: String,
    public_key: Option<String>,
    passphrase: Option<String>,
) -> Result<ResourcesStoreData, String> {
    let store = resources::import_ssh_key_at(
        &resources::default_resources_path(),
        &resources::default_keys_dir(),
        key_id,
        name,
        remark,
        private_key,
        public_key,
        passphrase,
    )?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_ssh_key(
    state: State<'_, AppState>,
    key_id: String,
) -> Result<ResourcesStoreData, String> {
    let store = resources::delete_ssh_key_at(&resources::default_resources_path(), &key_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_proxy_profile(
    state: State<'_, AppState>,
    profile: ConnectionProxyProfile,
    password: Option<String>,
) -> Result<ResourcesStoreData, String> {
    let store = resources::upsert_proxy_profile_at(
        &resources::default_resources_path(),
        profile,
        password,
    )?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_proxy_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<ResourcesStoreData, String> {
    let store =
        resources::delete_proxy_profile_at(&resources::default_resources_path(), &profile_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_port_forwarding_rule(
    state: State<'_, AppState>,
    rule: PortForwardingRule,
) -> Result<ResourcesStoreData, String> {
    let store =
        resources::upsert_port_forwarding_rule_at(&resources::default_resources_path(), rule)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_port_forwarding_rule(
    state: State<'_, AppState>,
    rule_id: String,
) -> Result<ResourcesStoreData, String> {
    state.ssh_pool.stop_port_forward(&rule_id);
    let store = resources::delete_port_forwarding_rule_at(
        &resources::default_resources_path(),
        &rule_id,
    )?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn toggle_port_forwarding_rule(
    state: State<'_, AppState>,
    rule_id: String,
    active: bool,
) -> Result<ResourcesStoreData, String> {
    let path = resources::default_resources_path();
    let mut store = resources::load_resources_at(&path);
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    if let Some(rule) = store
        .port_forwarding_rules
        .iter_mut()
        .find(|r| r.id == rule_id)
    {
        if !active {
            state.ssh_pool.stop_port_forward(&rule_id);
            rule.status = "stopped".to_string();
            rule.error_message = None;
        } else {
            let hosts = host_store::load_all_hosts();
            let host = hosts
                .iter()
                .find(|h| h.id == rule.machine_id)
                .ok_or_else(|| format!("Target machine '{}' not found", rule.machine_id))?;
            match state.ssh_pool.start_port_forward(rule, host).await {
                Ok(_) => {
                    rule.status = "running".to_string();
                    rule.last_started_date = Some(now);
                    rule.error_message = None;
                }
                Err(err) => {
                    rule.status = "failed".to_string();
                    rule.error_message = Some(err.clone());
                    let _ = resources::save_resources_at(&path, &store);
                    return Err(err);
                }
            }
        }
        resources::save_resources_at(&path, &store)?;
    }
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn check_port_forwarding_health(
    state: State<'_, AppState>,
    rule_id: Option<String>,
) -> Result<ResourcesStoreData, String> {
    if let Some(id) = rule_id {
        let _ = state.ssh_pool.check_port_forward_health(&id).await;
    } else {
        for id in state.ssh_pool.active_port_forward_ids() {
            let _ = state.ssh_pool.check_port_forward_health(&id).await;
        }
    }
    let store = resources::load_resources();
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_snippet_package(
    state: State<'_, AppState>,
    pkg: SnippetPackage,
) -> Result<ResourcesStoreData, String> {
    let store = resources::upsert_snippet_package_at(&resources::default_resources_path(), pkg)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_snippet_package(
    state: State<'_, AppState>,
    package_id: String,
) -> Result<ResourcesStoreData, String> {
    let store =
        resources::delete_snippet_package_at(&resources::default_resources_path(), &package_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_snippet(
    state: State<'_, AppState>,
    snippet: SnippetItem,
) -> Result<ResourcesStoreData, String> {
    let store = resources::upsert_snippet_at(&resources::default_resources_path(), snippet)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_snippet(
    state: State<'_, AppState>,
    snippet_id: String,
) -> Result<ResourcesStoreData, String> {
    let store = resources::delete_snippet_at(&resources::default_resources_path(), &snippet_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn execute_snippet_batch(
    state: State<'_, AppState>,
    snippet_id: String,
    machine_ids: Vec<String>,
    group_names: Vec<String>,
    code_override: Option<String>,
) -> Result<ResourcesStoreData, String> {
    let path = resources::default_resources_path();
    let store = resources::load_resources_at(&path);
    let snippet = store
        .snippets
        .iter()
        .find(|s| s.id == snippet_id)
        .cloned()
        .ok_or_else(|| "Snippet not found".to_string())?;
    let effective_code = code_override
        .filter(|c| !c.trim().is_empty())
        .unwrap_or_else(|| snippet.code.clone());

    let all_hosts = host_store::load_all_hosts();
    let mut target_ids: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    for mid in machine_ids {
        if seen.insert(mid.clone()) {
            target_ids.push(mid);
        }
    }
    if !group_names.is_empty() {
        for h in &all_hosts {
            if group_names.iter().any(|g| g == &h.group) && seen.insert(h.id.clone()) {
                target_ids.push(h.id.clone());
            }
        }
    }

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    for tid in target_ids {
        let machine_name = if tid == "local" {
            "Local Machine".to_string()
        } else {
            all_hosts
                .iter()
                .find(|h| h.id == tid)
                .map(|h| h.alias.clone())
                .unwrap_or_else(|| tid.clone())
        };

        let exec_res = telemetry::run_host_or_local_cmd(&tid, &state.ssh_pool, &effective_code).await;
        let (status, result) = match exec_res {
            Ok(out) => (
                "finished".to_string(),
                if out.trim().is_empty() {
                    "(completed with no output)".to_string()
                } else {
                    out
                },
            ),
            Err(err) => ("failed".to_string(), err),
        };

        let record = SnippetExecutionRecord {
            id: format!("exec:{}", uuid::Uuid::new_v4()),
            snippet_id: snippet.id.clone(),
            snippet_name: snippet.name.clone(),
            machine_id: tid,
            machine_name,
            execution_date: now,
            status,
            result,
        };
        let _ = resources::record_snippet_execution_at(&path, record);
    }

    let updated = resources::load_resources_at(&path);
    Ok(enrich_resources(updated, &state.ssh_pool))
}

#[tauri::command]
async fn fetch_docker_snapshot(
    state: State<'_, AppState>,
    host_id: String,
) -> Result<DockerFullSnapshot, String> {
    let raw = telemetry::run_host_or_local_cmd(
        &host_id,
        &state.ssh_pool,
        telemetry::DOCKER_SNAPSHOT_PROBE_CMD,
    )
    .await?;
    Ok(telemetry::parse_docker_snapshot(&raw))
}

#[tauri::command]
async fn docker_action(
    state: State<'_, AppState>,
    host_id: String,
    scope: String,  // "container" | "compose" | "image" | "volume" | "network"
    action: String, // "start" | "stop" | "restart" | "rm" | "prune" | "up" | "down"
    target: String,
) -> Result<DockerFullSnapshot, String> {
    let safe_target = target.replace('\'', "'\\''");
    let subcmd = match (scope.as_str(), action.as_str()) {
        ("container", "start") => format!("docker container start '{safe_target}'"),
        ("container", "stop") => format!("docker container stop '{safe_target}'"),
        ("container", "restart") => format!("docker container restart '{safe_target}'"),
        ("container", "rm") => format!("docker container rm -f '{safe_target}'"),
        ("compose", "restart") => format!("docker compose -p '{safe_target}' restart"),
        ("compose", "stop") | ("compose", "down") => {
            format!("docker compose -p '{safe_target}' stop")
        }
        ("compose", "start") | ("compose", "up") => {
            format!("docker compose -p '{safe_target}' start")
        }
        ("image", "rm") => format!("docker image rm -f '{safe_target}'"),
        ("volume", "rm") => format!("docker volume rm -f '{safe_target}'"),
        ("volume", "prune") => "docker volume prune -f".to_string(),
        ("network", "rm") => format!("docker network rm '{safe_target}'"),
        _ => return Err(format!("Unsupported docker action: {scope}/{action}")),
    };
    let full_cmd = format!(
        "export PATH=\"$HOME/.docker/bin:/usr/local/bin:/opt/homebrew/bin:$PATH\"; {subcmd} 2>&1"
    );
    let _ = telemetry::run_host_or_local_cmd(&host_id, &state.ssh_pool, &full_cmd).await?;
    fetch_docker_snapshot(state, host_id).await
}

#[tauri::command]
async fn docker_logs(
    state: State<'_, AppState>,
    host_id: String,
    container_id: String,
    tail: Option<u32>,
) -> Result<String, String> {
    let cmd = build_docker_logs_cmd(&container_id, tail.unwrap_or(200), false, false);
    telemetry::run_host_or_local_cmd(&host_id, &state.ssh_pool, &cmd).await
}

#[tauri::command]
async fn start_docker_logs_stream(
    state: State<'_, AppState>,
    stream_id: String,
    host_id: String,
    container_id: String,
    tail: Option<u32>,
    follow: bool,
    timestamps: bool,
    on_log: Channel<DockerLogEvent>,
) -> Result<(), String> {
    {
        let mut stops = state.docker_log_stops.lock().unwrap();
        if let Some(prev) = stops.remove(&stream_id) {
            let _ = prev.try_send(());
        }
    }

    let (stop_tx, mut stop_rx) = mpsc::channel::<()>(1);
    let lines = tail.unwrap_or(250).clamp(1, 10000);
    let cmd = build_docker_logs_cmd(&container_id, lines, follow, timestamps);

    if host_id == "local" || host_id.trim().is_empty() {
        let win_cmd = {
            let safe_id = container_id.replace('\'', "''");
            let mut flags = format!("--tail {lines}");
            if follow {
                flags.push_str(" -f");
            }
            if timestamps {
                flags.push_str(" -t");
            }
            format!("docker logs {flags} '{safe_id}' 2>&1")
        };

        #[cfg(target_os = "windows")]
        let mut command = {
            let mut c = tokio::process::Command::new("powershell.exe");
            c.args(["-NoProfile", "-NonInteractive", "-Command", &win_cmd])
                .creation_flags(0x0800_0000);
            c
        };
        #[cfg(not(target_os = "windows"))]
        let mut command = {
            let _ = win_cmd;
            let sh_bin = if cfg!(target_os = "android") && std::path::Path::new("/system/bin/sh").exists() {
                "/system/bin/sh"
            } else {
                "sh"
            };
            let mut c = tokio::process::Command::new(sh_bin);
            c.arg("-c").arg(&cmd);
            c
        };

        let mut child = command
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("Failed to spawn docker logs: {e}"))?;

        let mut stdout = child.stdout.take();
        let mut stderr = child.stderr.take();

        state
            .docker_log_stops
            .lock()
            .unwrap()
            .insert(stream_id.clone(), stop_tx);

        let stops_ref = state.docker_log_stops.clone();
        let stream_id_clone = stream_id.clone();
        tokio::spawn(async move {
            use tokio::io::AsyncReadExt;
            let mut out_buf = [0u8; 4096];
            let mut err_buf = [0u8; 4096];
            loop {
                if stdout.is_none() && stderr.is_none() {
                    break;
                }
                tokio::select! {
                    _ = stop_rx.recv() => {
                        let _ = child.kill().await;
                        stops_ref.lock().unwrap().remove(&stream_id_clone);
                        return;
                    }
                    res = async { stdout.as_mut().unwrap().read(&mut out_buf).await }, if stdout.is_some() => {
                        match res {
                            Ok(0) | Err(_) => stdout = None,
                            Ok(n) => {
                                let chunk = String::from_utf8_lossy(&out_buf[..n]).to_string();
                                if on_log.send(DockerLogEvent { chunk, closed: false, error: None }).is_err() {
                                    let _ = child.kill().await;
                                    stops_ref.lock().unwrap().remove(&stream_id_clone);
                                    return;
                                }
                            }
                        }
                    }
                    res = async { stderr.as_mut().unwrap().read(&mut err_buf).await }, if stderr.is_some() => {
                        match res {
                            Ok(0) | Err(_) => stderr = None,
                            Ok(n) => {
                                let chunk = String::from_utf8_lossy(&err_buf[..n]).to_string();
                                if on_log.send(DockerLogEvent { chunk, closed: false, error: None }).is_err() {
                                    let _ = child.kill().await;
                                    stops_ref.lock().unwrap().remove(&stream_id_clone);
                                    return;
                                }
                            }
                        }
                    }
                }
            }
            let _ = child.wait().await;
            stops_ref.lock().unwrap().remove(&stream_id_clone);
            let _ = on_log.send(DockerLogEvent {
                chunk: String::new(),
                closed: true,
                error: None,
            });
        });
        return Ok(());
    }

    let hosts = host_store::load_all_hosts();
    let host = hosts
        .into_iter()
        .find(|h| h.id == host_id)
        .ok_or_else(|| format!("Host '{host_id}' not found"))?;
    let mut channel = state.ssh_pool.open_exec_channel(&host, &cmd).await?;

    state
        .docker_log_stops
        .lock()
        .unwrap()
        .insert(stream_id.clone(), stop_tx);

    let stops_ref = state.docker_log_stops.clone();
    tokio::spawn(async move {
        use russh::ChannelMsg;
        loop {
            tokio::select! {
                _ = stop_rx.recv() => {
                    let _ = channel.close().await;
                    break;
                }
                msg = channel.wait() => {
                    match msg {
                        Some(ChannelMsg::Data { data }) | Some(ChannelMsg::ExtendedData { data, .. }) => {
                            let chunk = String::from_utf8_lossy(&data).to_string();
                            if on_log.send(DockerLogEvent { chunk, closed: false, error: None }).is_err() {
                                let _ = channel.close().await;
                                break;
                            }
                        }
                        Some(ChannelMsg::Eof) | Some(ChannelMsg::Close) | None => {
                            let _ = on_log.send(DockerLogEvent {
                                chunk: String::new(),
                                closed: true,
                                error: None,
                            });
                            break;
                        }
                        _ => {}
                    }
                }
            }
        }
        stops_ref.lock().unwrap().remove(&stream_id);
    });
    Ok(())
}

#[tauri::command]
fn stop_docker_logs_stream(state: State<'_, AppState>, stream_id: String) -> Result<(), String> {
    if let Some(tx) = state.docker_log_stops.lock().unwrap().remove(&stream_id) {
        let _ = tx.try_send(());
    }
    Ok(())
}

#[tauri::command]
async fn kill_process(
    state: State<'_, AppState>,
    host_id: String,
    pid: u32,
    force: bool,
) -> Result<String, String> {
    let sig = if force { "-9" } else { "-15" };
    let cmd = format!("kill {sig} {pid} 2>&1");
    telemetry::run_host_or_local_cmd(&host_id, &state.ssh_pool, &cmd).await
}

#[tauri::command]
async fn spawn_local_pty(
    state: State<'_, AppState>,
    pane_id: String,
    cols: u16,
    rows: u16,
    shell: Option<String>,
    use_tmux: Option<bool>,
    on_data: Channel<Vec<u8>>,
) -> Result<(), String> {
    let bridge = state.agent_bridge.clone();
    let pane_id_buf = pane_id.clone();
    state.local_pty.spawn_pane(
        pane_id,
        cols,
        rows,
        shell.as_deref(),
        use_tmux.unwrap_or(false),
        move |chunk| {
            bridge.append_pane_output(&pane_id_buf, &chunk);
            on_data.send(chunk).is_ok()
        },
    )
}

#[tauri::command]
async fn list_local_shells() -> Vec<local_pty::LocalShellOption> {
    local_pty::list_local_shells().await
}

#[tauri::command]
async fn connect_ssh_pane(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    pane_id: String,
    host: HostEntry,
    cols: u16,
    rows: u16,
    password: Option<String>,
    use_tmux: Option<bool>,
    on_data: Channel<Vec<u8>>,
) -> Result<OpenSshPaneResponse, String> {
    let bridge = state.agent_bridge.clone();
    let pane_id_buf = pane_id.clone();
    let fingerprint = state
        .ssh_pool
        .open_pty_pane(
            pane_id,
            &host,
            cols,
            rows,
            password,
            use_tmux.unwrap_or(false),
            move |chunk| {
                bridge.append_pane_output(&pane_id_buf, &chunk);
                on_data.send(chunk).is_ok()
            },
            move |ev| {
                let _ = app.emit("ssh-pane-disconnected", ev);
            },
        )
        .await?;
    Ok(OpenSshPaneResponse { fingerprint })
}

#[tauri::command]
async fn test_ssh_connection(
    state: State<'_, AppState>,
    host: HostEntry,
    secret: Option<String>,
) -> Result<String, String> {
    let password = secret
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    state.ssh_pool.test_connection(&host, password).await
}

#[tauri::command]
fn write_pane_input(
    state: State<'_, AppState>,
    pane_id: String,
    data: Vec<u8>,
) -> Result<(), String> {
    if state.local_pty.write_input(&pane_id, &data).is_ok() {
        return Ok(());
    }
    state.ssh_pool.write_input(&pane_id, &data)
}

#[tauri::command]
fn resize_pane(
    state: State<'_, AppState>,
    pane_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    if state.local_pty.resize(&pane_id, cols, rows).is_ok() {
        return Ok(());
    }
    state.ssh_pool.resize(&pane_id, cols, rows)
}

#[tauri::command]
async fn close_pane(state: State<'_, AppState>, pane_id: String) -> Result<(), String> {
    state.agent_bridge.remove_pane_output(&pane_id);
    if !state.local_pty.close(&pane_id) {
        state.ssh_pool.close_pane(&pane_id).await;
    }
    Ok(())
}

#[tauri::command]
async fn subscribe_telemetry(
    state: State<'_, AppState>,
    host_id: String,
    interval_secs: Option<u64>,
    on_metrics: Channel<ServerMetrics>,
) -> Result<(), String> {
    let (stop_tx, stop_rx) = mpsc::channel::<()>(1);
    {
        let mut stops = state.telemetry_stops.lock().unwrap();
        if let Some(prev_stop) = stops.remove(&host_id) {
            let _ = prev_stop.try_send(());
        }
        stops.insert(host_id.clone(), stop_tx);
    }
    let secs = interval_secs.unwrap_or(2).clamp(1, 60);
    telemetry::start_monitoring(host_id, state.ssh_pool.clone(), secs, on_metrics, stop_rx);
    Ok(())
}

#[tauri::command]
fn unsubscribe_telemetry(state: State<'_, AppState>, host_id: String) -> Result<(), String> {
    let mut stops = state.telemetry_stops.lock().unwrap();
    if let Some(prev_stop) = stops.remove(&host_id) {
        let _ = prev_stop.try_send(());
    }
    Ok(())
}

#[tauri::command]
async fn sftp_list_dir(
    state: State<'_, AppState>,
    host_id: String,
    path: String,
) -> Result<SftpListResponse, String> {
    sftp::list_dir(&state.ssh_pool, &host_id, &path).await
}

#[tauri::command]
async fn sftp_mkdir(
    state: State<'_, AppState>,
    host_id: String,
    path: String,
) -> Result<(), String> {
    sftp::mkdir(&state.ssh_pool, &host_id, &path).await
}

#[tauri::command]
async fn sftp_rename(
    state: State<'_, AppState>,
    host_id: String,
    old_path: String,
    new_path: String,
) -> Result<(), String> {
    sftp::rename_entry(&state.ssh_pool, &host_id, &old_path, &new_path).await
}

#[tauri::command]
async fn sftp_delete(
    state: State<'_, AppState>,
    host_id: String,
    path: String,
) -> Result<(), String> {
    sftp::delete_entry(&state.ssh_pool, &host_id, &path).await
}

#[tauri::command]
async fn sftp_chmod(
    state: State<'_, AppState>,
    host_id: String,
    path: String,
    mode: String,
) -> Result<(), String> {
    sftp::chmod_entry(&state.ssh_pool, &host_id, &path, &mode).await
}

#[tauri::command]
async fn sftp_read_text(
    state: State<'_, AppState>,
    host_id: String,
    path: String,
) -> Result<String, String> {
    sftp::read_text_file(&state.ssh_pool, &host_id, &path).await
}

#[tauri::command]
async fn sftp_write_text(
    state: State<'_, AppState>,
    host_id: String,
    path: String,
    content: String,
) -> Result<(), String> {
    sftp::write_text_file(&state.ssh_pool, &host_id, &path, &content).await
}

struct CancelGuard {
    registry: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    key: String,
}

impl Drop for CancelGuard {
    fn drop(&mut self) {
        self.registry.lock().unwrap().remove(&self.key);
    }
}

#[tauri::command]
async fn sftp_transfer(
    state: State<'_, AppState>,
    source_host_id: String,
    source_path: String,
    target_host_id: String,
    target_dir: String,
    prefer_fast_sync: Option<bool>,
    transfer_id: Option<String>,
    on_progress: Channel<SftpTransferProgress>,
) -> Result<SftpTransferResult, String> {
    let fast_sync = prefer_fast_sync.unwrap_or(true);
    let effective_id = transfer_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("tx:{}", uuid::Uuid::new_v4()));
    let cancel_flag = Arc::new(AtomicBool::new(false));
    state
        .sftp_cancellations
        .lock()
        .unwrap()
        .insert(effective_id.clone(), cancel_flag.clone());
    let _guard = CancelGuard {
        registry: state.sftp_cancellations.clone(),
        key: effective_id.clone(),
    };
    sftp::transfer_entry_with_progress_cancelable(
        &state.ssh_pool,
        &source_host_id,
        &source_path,
        &target_host_id,
        &target_dir,
        fast_sync,
        Some(effective_id),
        Some(cancel_flag),
        move |ev| {
            let _ = on_progress.send(ev);
        },
    )
    .await
}

#[tauri::command]
fn sftp_cancel_transfer(state: State<'_, AppState>, transfer_id: String) -> Result<bool, String> {
    if let Some(flag) = state.sftp_cancellations.lock().unwrap().get(&transfer_id) {
        flag.store(true, Ordering::Relaxed);
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
fn list_known_hosts() -> Result<Vec<KnownHostEntry>, String> {
    Ok(ssh_pool::list_known_hosts_at(
        &ssh_pool::default_known_hosts_path(),
    ))
}

#[tauri::command]
fn delete_known_host(
    host_pattern: String,
    key_type: String,
) -> Result<Vec<KnownHostEntry>, String> {
    ssh_pool::delete_known_host_at(
        &ssh_pool::default_known_hosts_path(),
        &host_pattern,
        &key_type,
    )
}

#[tauri::command]
fn clear_known_hosts() -> Result<Vec<KnownHostEntry>, String> {
    ssh_pool::clear_known_hosts_at(&ssh_pool::default_known_hosts_path())
}

#[tauri::command]
async fn export_ssh_key_to_host(
    state: State<'_, AppState>,
    key_id: String,
    host_id: String,
    password: Option<String>,
) -> Result<Vec<HostEntry>, String> {
    let store = resources::load_resources();
    let key_item = store
        .ssh_keys
        .iter()
        .find(|k| k.id == key_id)
        .ok_or_else(|| format!("SSH Key '{key_id}' not found"))?;
    let all_hosts = host_store::load_all_hosts();
    let mut host = all_hosts
        .into_iter()
        .find(|h| h.id == host_id)
        .ok_or_else(|| format!("Host '{host_id}' not found"))?;

    state
        .ssh_pool
        .export_public_key_to_host(&host, &key_item.public_key, password)
        .await?;

    if host.source == host_store::HostSource::Custom {
        host.ssh_key_id = Some(key_id);
        let _ = host_store::upsert_custom_host(host);
    }
    Ok(host_store::load_all_hosts())
}

#[tauri::command]
fn save_session_log(
    host_label: String,
    content: String,
    append: Option<bool>,
    file_name: Option<String>,
) -> Result<String, String> {
    use std::io::Write;
    let logs_dir = host_store::app_config_dir().join("session-logs");
    std::fs::create_dir_all(&logs_dir).map_err(|e| e.to_string())?;
    let safe_label: String = host_label
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let fname = match file_name {
        Some(raw) => session_logs::validate_log_file_name(&raw)?,
        None => {
            let ts = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            format!("{safe_label}-{ts}.log")
        }
    };
    let full_path = logs_dir.join(fname);
    if append.unwrap_or(false) {
        let mut f = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&full_path)
            .map_err(|e| e.to_string())?;
        f.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
    } else {
        std::fs::write(&full_path, content.as_bytes()).map_err(|e| e.to_string())?;
    }
    Ok(full_path.to_string_lossy().to_string())
}

#[tauri::command]
fn list_session_logs(query: Option<String>) -> Result<Vec<session_logs::SessionLogMeta>, String> {
    session_logs::list_session_logs_at(
        &session_logs::default_session_logs_dir(),
        query.as_deref(),
    )
}

#[tauri::command]
fn read_session_log(
    file_name: String,
    offset: Option<u64>,
    max_bytes: Option<u64>,
) -> Result<session_logs::SessionLogPage, String> {
    session_logs::read_session_log_at(
        &session_logs::default_session_logs_dir(),
        &file_name,
        offset,
        max_bytes,
    )
}

#[tauri::command]
fn delete_session_log(file_name: String) -> Result<Vec<session_logs::SessionLogMeta>, String> {
    session_logs::delete_session_log_at(&session_logs::default_session_logs_dir(), &file_name)
}

#[tauri::command]
fn clear_session_logs(
    older_than_days: Option<u64>,
) -> Result<Vec<session_logs::SessionLogMeta>, String> {
    session_logs::clear_session_logs_at(&session_logs::default_session_logs_dir(), older_than_days)
}

#[tauri::command]
fn installer_local_os() -> installer::HostOs {
    installer::local_os()
}

#[tauri::command]
async fn installer_scan(
    state: State<'_, AppState>,
    host_id: String,
    os: installer::HostOs,
) -> Result<installer::InstallerScan, String> {
    installer::scan(&host_id, &state.ssh_pool, os).await
}

#[tauri::command]
async fn installer_search(
    state: State<'_, AppState>,
    host_id: String,
    os: installer::HostOs,
    present: Vec<String>,
    query: String,
) -> Result<Vec<installer::SearchHit>, String> {
    installer::search(&host_id, &state.ssh_pool, os, present, query).await
}

#[tauri::command]
async fn installer_run(
    state: State<'_, AppState>,
    host_id: String,
    os: installer::HostOs,
    action: installer::InstallAction,
    sudo_password: Option<String>,
    on_output: Channel<String>,
) -> Result<String, String> {
    installer::run_action(&host_id, &state.ssh_pool, os, action, sudo_password, |chunk| {
        let _ = on_output.send(chunk.to_string());
    })
    .await
}

#[tauri::command]
async fn vps_probe(
    state: State<'_, AppState>,
    host_id: String,
    sudo_password: Option<String>,
) -> Result<VpsProbe, String> {
    vps_config::probe(&host_id, &state.ssh_pool, sudo_password).await
}

#[tauri::command]
async fn vps_get_sshd_settings(
    state: State<'_, AppState>,
    host_id: String,
    sudo_password: Option<String>,
) -> Result<SshdView, String> {
    vps_config::get_sshd_view(&host_id, &state.ssh_pool, sudo_password).await
}

#[tauri::command]
async fn vps_apply_sshd_settings(
    state: State<'_, AppState>,
    host_id: String,
    desired: SshdSettings,
    sudo_password: Option<String>,
) -> Result<SshdApplyStarted, String> {
    vps_config::apply_sshd_settings(&host_id, &state.ssh_pool, sudo_password, desired).await
}

#[tauri::command]
async fn vps_finish_sshd_apply(
    state: State<'_, AppState>,
    host_id: String,
    new_port: Option<u16>,
    sudo_password: Option<String>,
) -> Result<SshdView, String> {
    vps_config::finish_sshd_apply(&host_id, &state.ssh_pool, sudo_password, new_port).await
}

#[tauri::command]
async fn vps_revert_sshd_settings(
    state: State<'_, AppState>,
    host_id: String,
    sudo_password: Option<String>,
) -> Result<SshdView, String> {
    vps_config::revert_sshd_settings(&host_id, &state.ssh_pool, sudo_password).await
}

#[tauri::command]
async fn vps_get_firewall_snapshot(
    state: State<'_, AppState>,
    host_id: String,
    sudo_password: Option<String>,
) -> Result<FirewallSnapshot, String> {
    vps_config::get_firewall_snapshot(&host_id, &state.ssh_pool, sudo_password).await
}

#[tauri::command]
async fn vps_add_firewall_rule(
    state: State<'_, AppState>,
    host_id: String,
    action: String,
    source: String,
    port: String,
    proto: String,
    sudo_password: Option<String>,
) -> Result<FirewallSnapshot, String> {
    vps_config::add_firewall_rule(&host_id, &state.ssh_pool, sudo_password, action, source, port, proto).await
}

#[tauri::command]
async fn vps_delete_firewall_rule(
    state: State<'_, AppState>,
    host_id: String,
    rule: FirewallRuleItem,
    sudo_password: Option<String>,
) -> Result<FirewallSnapshot, String> {
    vps_config::delete_firewall_rule(&host_id, &state.ssh_pool, sudo_password, rule).await
}

#[tauri::command]
async fn vps_set_firewall_state(
    state: State<'_, AppState>,
    host_id: String,
    enable: bool,
    sudo_password: Option<String>,
) -> Result<FirewallSnapshot, String> {
    vps_config::set_firewall_state(&host_id, &state.ssh_pool, sudo_password, enable).await
}

#[tauri::command]
async fn vps_get_access_keys_snapshot(
    state: State<'_, AppState>,
    host_id: String,
    sudo_password: Option<String>,
) -> Result<AccessKeysSnapshot, String> {
    vps_config::get_access_keys_snapshot(&host_id, &state.ssh_pool, sudo_password).await
}

#[tauri::command]
async fn vps_authorize_ssh_key(
    state: State<'_, AppState>,
    host_id: String,
    username: String,
    key_line: String,
    sudo_password: Option<String>,
) -> Result<AccessKeysSnapshot, String> {
    vps_config::authorize_ssh_key(&host_id, &state.ssh_pool, sudo_password, username, key_line).await
}

#[tauri::command]
async fn vps_revoke_ssh_key(
    state: State<'_, AppState>,
    host_id: String,
    username: String,
    key_body: String,
    sudo_password: Option<String>,
) -> Result<AccessKeysSnapshot, String> {
    vps_config::revoke_ssh_key(&host_id, &state.ssh_pool, sudo_password, username, key_body).await
}

#[tauri::command]
async fn vps_create_linux_user(
    state: State<'_, AppState>,
    host_id: String,
    username: String,
    sudo: SudoMode,
    password: Option<String>,
    sudo_password: Option<String>,
) -> Result<AccessKeysSnapshot, String> {
    vps_config::create_linux_user(&host_id, &state.ssh_pool, sudo_password, username, sudo, password).await
}

#[tauri::command]
async fn vps_set_user_lock(
    state: State<'_, AppState>,
    host_id: String,
    username: String,
    lock: bool,
    sudo_password: Option<String>,
) -> Result<AccessKeysSnapshot, String> {
    vps_config::set_user_lock(&host_id, &state.ssh_pool, sudo_password, username, lock).await
}

#[tauri::command]
async fn vps_set_user_sudo(
    state: State<'_, AppState>,
    host_id: String,
    username: String,
    sudo: SudoMode,
    password: Option<String>,
    sudo_password: Option<String>,
) -> Result<AccessKeysSnapshot, String> {
    vps_config::set_user_sudo(&host_id, &state.ssh_pool, sudo_password, username, sudo, password).await
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartAgentSessionResponse {
    pub session_id: String,
    pub pane_id: String,
    pub runtime_id: String,
    pub runtime_label: String,
    pub mcp_port: u16,
}

#[tauri::command]
async fn detect_agent_runtimes(
    overrides: agent_runtime::AgentRuntimeOverrides,
) -> Result<Vec<agent_runtime::DetectedAgentRuntime>, String> {
    Ok(agent_runtime::detect_runtimes(&overrides).await)
}

async fn maybe_shutdown_mcp_locked(
    state: &AppState,
    mcp_guard: &mut Option<agent_mcp::McpServerHandle>,
) {
    let tui_empty = state.agent_session_dirs.lock().unwrap().is_empty();
    let sidebar_idle = state.ai_sidebar_cancels.lock().unwrap().is_empty();
    if tui_empty && sidebar_idle && !state.acp_sessions.has_active_sessions().await {
        if let Some(mut h) = mcp_guard.take() {
            h.shutdown();
        }
    }
}

async fn release_tui_session_and_maybe_stop_mcp(state: &AppState, session_id: &str) {
    let removed_dir = {
        let mut mcp_guard = state.agent_mcp.lock().await;
        let removed_dir = state.agent_session_dirs.lock().unwrap().remove(session_id);
        maybe_shutdown_mcp_locked(state, &mut mcp_guard).await;
        removed_dir
    };
    if let Some(dir) = removed_dir {
        agent_runtime::cleanup_session_dir(&dir);
    }
}

#[tauri::command]
async fn start_agent_session(
    state: State<'_, AppState>,
    runtime_kind: agent_runtime::AgentRuntimeKind,
    overrides: agent_runtime::AgentRuntimeOverrides,
    cols: u16,
    rows: u16,
    on_data: Channel<Vec<u8>>,
) -> Result<StartAgentSessionResponse, String> {
    let runtimes = agent_runtime::detect_runtimes(&overrides).await;
    let runtime = runtimes
        .into_iter()
        .find(|r| r.kind == runtime_kind)
        .ok_or_else(|| "Requested agent runtime not supported".to_string())?;
    if !runtime.available {
        return Err(runtime.note.unwrap_or_else(|| {
            format!("{} is not installed or not found in PATH", runtime.label)
        }));
    }

    let resolved_path = agent_runtime::resolve_full_user_path().await;
    let session_id = uuid::Uuid::new_v4().to_string();
    let pane_id = format!("agent:{session_id}");
    let sessions_root = agent_runtime::default_agent_sessions_dir();
    let session_dir = sessions_root.join(&session_id);

    let (mcp_url, mcp_token, mcp_port) = {
        let mut mcp_guard = state.agent_mcp.lock().await;
        if mcp_guard.is_none() {
            let handle = agent_mcp::start_mcp_server(
                state.agent_bridge.clone(),
                state.ssh_pool.clone(),
                state.local_pty.clone(),
            )
            .await?;
            *mcp_guard = Some(handle);
        }
        let h = mcp_guard.as_ref().unwrap();
        let info = (h.url(), h.token.clone(), h.port);
        state
            .agent_session_dirs
            .lock()
            .unwrap()
            .insert(session_id.clone(), session_dir);
        info
    };

    let ctx = state.agent_bridge.get_context();
    let active_summary = match (&ctx.host_label, &ctx.os_info) {
        (Some(label), Some(os)) => format!("{label} ({os})"),
        (Some(label), None) => label.clone(),
        _ => "No active host selected".to_string(),
    };

    let launch = match agent_runtime::prepare_agent_launch_at(
        &sessions_root,
        &session_id,
        runtime_kind,
        &runtime,
        &overrides,
        &mcp_url,
        &mcp_token,
        &active_summary,
        &resolved_path,
    ) {
        Ok(launch) => launch,
        Err(err) => {
            release_tui_session_and_maybe_stop_mcp(&state, &session_id).await;
            return Err(err);
        }
    };

    if let Err(err) = state.local_pty.spawn_command(
        pane_id.clone(),
        launch.program,
        launch.args,
        Some(launch.cwd),
        launch.env_overrides,
        cols,
        rows,
        move |chunk| on_data.send(chunk).is_ok(),
    ) {
        release_tui_session_and_maybe_stop_mcp(&state, &session_id).await;
        return Err(err);
    }

    Ok(StartAgentSessionResponse {
        session_id,
        pane_id,
        runtime_id: runtime.id,
        runtime_label: runtime.label,
        mcp_port,
    })
}

#[tauri::command]
async fn stop_agent_session(state: State<'_, AppState>, session_id: String) -> Result<(), String> {
    let pane_id = format!("agent:{session_id}");
    state.local_pty.close(&pane_id);
    release_tui_session_and_maybe_stop_mcp(&state, &session_id).await;
    Ok(())
}

#[tauri::command]
async fn detect_acp_runtimes() -> Result<Vec<agent_acp::DetectedAcpRuntime>, String> {
    Ok(agent_acp::detect_acp_runtimes().await)
}

#[tauri::command]
fn set_ai_provider_api_key(provider_id: String, api_key: String) -> Result<(), String> {
    let id = provider_id.trim();
    let key = api_key.trim();
    if id.is_empty() {
        return Err("Provider ID cannot be empty".to_string());
    }
    if key.is_empty() {
        return Err("API key cannot be empty".to_string());
    }
    vault::set_secret(&format!("ai:apikey:{id}"), key)
}

#[tauri::command]
fn has_ai_provider_api_key(provider_id: String) -> Result<bool, String> {
    let id = provider_id.trim();
    if id.is_empty() {
        return Ok(false);
    }
    Ok(vault::get_secret(&format!("ai:apikey:{id}"))?
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false))
}

#[tauri::command]
fn delete_ai_provider_api_key(provider_id: String) -> Result<(), String> {
    let id = provider_id.trim();
    if id.is_empty() {
        return Ok(());
    }
    vault::delete_secret(&format!("ai:apikey:{id}"))
}

#[tauri::command]
async fn ai_sidebar_send_message(
    state: State<'_, AppState>,
    session_id: String,
    backend: String,
    llm_config: Option<agent_llm::LlmRequestConfig>,
    acp_runtime: Option<agent_acp::AcpRuntimeKind>,
    history: Vec<agent_llm::ChatHistoryMessage>,
    prompt: String,
    on_event: Channel<agent_bridge::AiSidebarEvent>,
) -> Result<(), String> {
    let (cancel_tx, cancel_rx) = tokio::sync::watch::channel(false);
    if let Some(prev) = state
        .ai_sidebar_cancels
        .lock()
        .unwrap()
        .insert(session_id.clone(), cancel_tx)
    {
        let _ = prev.send(true);
    }

    let emit = move |ev: agent_bridge::AiSidebarEvent| {
        let _ = on_event.send(ev);
    };

    if backend == "acp" {
        let (mcp_url, mcp_token) = {
            let mut guard = state.agent_mcp.lock().await;
            if guard.is_none() {
                let handle = agent_mcp::start_mcp_server(
                    state.agent_bridge.clone(),
                    state.ssh_pool.clone(),
                    state.local_pty.clone(),
                )
                .await?;
                *guard = Some(handle);
            }
            let h = guard.as_ref().unwrap();
            (h.url(), h.token.clone())
        };
        let rt_kind = acp_runtime.unwrap_or(agent_acp::AcpRuntimeKind::Opencode);
        state
            .acp_sessions
            .send_prompt(
                &session_id,
                rt_kind,
                &mcp_url,
                &mcp_token,
                &prompt,
                cancel_rx,
                emit,
            )
            .await;
    } else {
        let cfg = llm_config.ok_or_else(|| "Missing LLM configuration".to_string())?;
        agent_llm::run_llm_turn(
            cfg,
            history,
            state.agent_bridge.clone(),
            state.ssh_pool.clone(),
            state.local_pty.clone(),
            cancel_rx,
            emit,
        )
        .await;
    }

    state.ai_sidebar_cancels.lock().unwrap().remove(&session_id);
    Ok(())
}

#[tauri::command]
fn ai_sidebar_cancel(state: State<'_, AppState>, session_id: String) -> Result<(), String> {
    if let Some(tx) = state.ai_sidebar_cancels.lock().unwrap().get(&session_id) {
        let _ = tx.send(true);
    }
    Ok(())
}

#[tauri::command]
async fn ai_sidebar_reset_session(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<(), String> {
    if let Some(tx) = state.ai_sidebar_cancels.lock().unwrap().remove(&session_id) {
        let _ = tx.send(true);
    }
    state.acp_sessions.close_session(&session_id).await;
    let mut mcp_guard = state.agent_mcp.lock().await;
    maybe_shutdown_mcp_locked(&state, &mut mcp_guard).await;
    Ok(())
}

#[tauri::command]
fn stage_command_from_ui(
    state: State<'_, AppState>,
    pane_id: Option<String>,
    command: String,
    explanation: String,
) -> Result<String, String> {
    state.agent_bridge.stage_command(
        &state.ssh_pool,
        &state.local_pty,
        pane_id.as_deref(),
        &command,
        &explanation,
    )
}

#[tauri::command]
async fn run_command_from_ui(
    state: State<'_, AppState>,
    host_id: Option<String>,
    command: String,
    reason: String,
) -> Result<String, String> {
    state
        .agent_bridge
        .run_ssh_command(
            &state.ssh_pool,
            &state.local_pty,
            host_id.as_deref(),
            &command,
            &reason,
            30,
        )
        .await
}

#[tauri::command]
fn sync_agent_context(
    state: State<'_, AppState>,
    context: agent_bridge::AgentActiveContext,
) -> Result<(), String> {
    state.agent_bridge.set_context(context);
    Ok(())
}

#[tauri::command]
fn resolve_agent_approval(
    state: State<'_, AppState>,
    request_id: String,
    decision: agent_bridge::ApprovalDecision,
) -> Result<(), String> {
    state.agent_bridge.resolve_approval(&request_id, decision)
}

#[tauri::command]
fn update_agent_policy(
    state: State<'_, AppState>,
    policy: agent_bridge::AgentExecutionPolicy,
    protect_prod_hosts: bool,
) -> Result<(), String> {
    state
        .agent_bridge
        .update_policy(policy, protect_prod_hosts);
    Ok(())
}

#[tauri::command]
fn get_agent_audit_log(
    state: State<'_, AppState>,
) -> Result<Vec<agent_bridge::AgentAuditEntry>, String> {
    Ok(state.agent_bridge.get_audit_log())
}

#[tauri::command]
fn resolve_agent_file_edit(
    state: State<'_, AppState>,
    request_id: String,
    decision: agent_bridge::FileEditDecision,
) -> Result<(), String> {
    state
        .agent_bridge
        .resolve_file_edit_approval(&request_id, decision)
}

#[tauri::command]
fn resolve_topology_discovery(
    state: State<'_, AppState>,
    request_id: String,
    decision: agent_bridge::TopologyDiscoveryDecision,
) -> Result<(), String> {
    state
        .agent_bridge
        .resolve_topology_discovery_approval(&request_id, decision)
}

#[tauri::command]
async fn rollback_agent_file_edit(
    state: State<'_, AppState>,
    backup_id: String,
) -> Result<String, String> {
    state
        .agent_bridge
        .rollback_file_edit(&state.ssh_pool, &backup_id)
        .await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            use tauri::Manager;
            if let Ok(app_dir) = app.path().app_data_dir() {
                host_store::set_app_data_dir(host_store::migrate_legacy_data_dir(app_dir));
            }
            let app_state = app.state::<AppState>();
            app_state.agent_bridge.set_app_handle(app.handle().clone());
            app_state.agent_bridge.enable_persistence(
                host_store::app_config_dir(),
                session_logs::default_session_logs_dir(),
            );
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            Ok(())
        })
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            list_hosts,
            get_ui_settings,
            save_ui_settings,
            save_host,
            delete_host,
            update_host_note,
            bulk_update_hosts,
            bulk_delete_hosts,
            export_machines_bundle,
            import_machines_bundle,
            get_resources,
            save_machine_group,
            delete_machine_group,
            rename_machine_group,
            save_workspace,
            delete_workspace,
            save_topology,
            delete_topology,
            export_topology_file,
            save_machine_tag,
            delete_machine_tag,
            save_identity,
            delete_identity,
            generate_ssh_key,
            import_ssh_key,
            delete_ssh_key,
            save_proxy_profile,
            delete_proxy_profile,
            save_port_forwarding_rule,
            delete_port_forwarding_rule,
            toggle_port_forwarding_rule,
            check_port_forwarding_health,
            save_snippet_package,
            delete_snippet_package,
            save_snippet,
            delete_snippet,
            execute_snippet_batch,
            fetch_docker_snapshot,
            docker_action,
            docker_logs,
            start_docker_logs_stream,
            stop_docker_logs_stream,
            kill_process,
            spawn_local_pty,
            list_local_shells,
            connect_ssh_pane,
            test_ssh_connection,
            write_pane_input,
            resize_pane,
            close_pane,
            subscribe_telemetry,
            unsubscribe_telemetry,
            sftp_list_dir,
            sftp_mkdir,
            sftp_rename,
            sftp_delete,
            sftp_chmod,
            sftp_read_text,
            sftp_write_text,
            sftp_transfer,
            sftp_cancel_transfer,
            list_known_hosts,
            delete_known_host,
            clear_known_hosts,
            export_ssh_key_to_host,
            save_session_log,
            list_session_logs,
            read_session_log,
            delete_session_log,
            clear_session_logs,
            installer_local_os,
            installer_scan,
            installer_search,
            installer_run,
            vps_probe,
            vps_get_sshd_settings,
            vps_apply_sshd_settings,
            vps_finish_sshd_apply,
            vps_revert_sshd_settings,
            vps_get_firewall_snapshot,
            vps_add_firewall_rule,
            vps_delete_firewall_rule,
            vps_set_firewall_state,
            vps_get_access_keys_snapshot,
            vps_authorize_ssh_key,
            vps_revoke_ssh_key,
            vps_create_linux_user,
            vps_set_user_lock,
            vps_set_user_sudo,
            detect_agent_runtimes,
            start_agent_session,
            stop_agent_session,
            sync_agent_context,
            resolve_agent_approval,
            resolve_agent_file_edit,
            resolve_topology_discovery,
            rollback_agent_file_edit,
            update_agent_policy,
            get_agent_audit_log,
            detect_acp_runtimes,
            set_ai_provider_api_key,
            has_ai_provider_api_key,
            delete_ai_provider_api_key,
            ai_sidebar_send_message,
            ai_sidebar_cancel,
            ai_sidebar_reset_session,
            stage_command_from_ui,
            run_command_from_ui,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::build_docker_logs_cmd;

    #[test]
    fn builds_safe_docker_logs_command_with_flags_and_clamped_tail() {
        let cmd = build_docker_logs_cmd("abc'def", 250, true, true);
        assert!(cmd.contains("docker logs --tail 250 -f -t 'abc'\\''def' 2>&1"));

        let clamped_low = build_docker_logs_cmd("cid", 0, false, false);
        assert!(clamped_low.contains("--tail 1 'cid'"));
        assert!(!clamped_low.contains(" -f"));
        assert!(!clamped_low.contains(" -t"));

        let clamped_high = build_docker_logs_cmd("cid", 99999, true, false);
        assert!(clamped_high.contains("--tail 10000 -f 'cid'"));
    }
}

#[cfg(test)]
mod agent_mcp_lifecycle_tests {
    use super::{agent_mcp, release_tui_session_and_maybe_stop_mcp, AppState};
    use std::path::PathBuf;

    async fn reserve_session(state: &AppState, session_id: &str) -> u16 {
        let mut mcp_guard = state.agent_mcp.lock().await;
        if mcp_guard.is_none() {
            let handle = agent_mcp::start_mcp_server(
                state.agent_bridge.clone(),
                state.ssh_pool.clone(),
                state.local_pty.clone(),
            )
            .await
            .unwrap();
            *mcp_guard = Some(handle);
        }
        let port = mcp_guard.as_ref().unwrap().port;
        state.agent_session_dirs.lock().unwrap().insert(
            session_id.to_string(),
            PathBuf::from(format!("/tmp/ssh-box-nonexistent-session-{session_id}")),
        );
        port
    }

    #[tokio::test]
    async fn mcp_survives_overlapping_session_stop_and_shuts_down_when_last_ends() {
        let state = AppState::default();
        let port1 = reserve_session(&state, "s1").await;
        let port2 = reserve_session(&state, "s2").await;
        assert_eq!(port1, port2);

        release_tui_session_and_maybe_stop_mcp(&state, "s1").await;
        assert!(state.agent_mcp.lock().await.is_some());
        assert!(tokio::net::TcpStream::connect(("127.0.0.1", port1))
            .await
            .is_ok());

        release_tui_session_and_maybe_stop_mcp(&state, "s2").await;
        assert!(state.agent_mcp.lock().await.is_none());
    }
}
