pub mod agent_acp;
pub mod agent_bridge;
pub mod agent_llm;
pub mod agent_mcp;
pub mod agent_runtime;
pub mod cli_advanced;
pub mod cli_core;
pub mod cli_install;
pub mod cli_mcp;
pub mod cli_ops;
pub mod frame_batcher;
pub mod host_store;
pub mod installer;
pub mod local_pty;
pub mod resources;
pub mod session_logs;
pub mod sftp;
pub mod ssh_pool;
pub mod store_watcher;
pub mod sync_engine;
pub mod sync_folder;
pub mod sync_git;
pub mod telemetry;
pub mod topology_discovery;
pub mod vault;
pub mod workspace_store;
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveWorkspacePayload {
    pub workspace: workspace_store::WorkspaceMeta,
    pub hosts: Vec<HostEntry>,
    pub resources: ResourcesStoreData,
    pub bindings: workspace_store::WorkspaceLocalBinding,
}

fn enrich_resources(mut store: ResourcesStoreData, pool: &SshPool) -> ResourcesStoreData {
    resources::apply_port_forward_local_prefs(&mut store, &workspace_store::load_bindings());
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

fn resolve_new_item_workspace_id(is_new: bool, incoming_ws_id: &str) -> String {
    let trimmed = incoming_ws_id.trim();
    if is_new && (trimmed.is_empty() || trimmed == workspace_store::PERSONAL_WORKSPACE_ID) {
        let active = workspace_store::load_workspaces().active_workspace_id;
        if !active.trim().is_empty() {
            return active;
        }
    }
    if trimmed.is_empty() {
        workspace_store::default_personal_workspace_id()
    } else {
        trimmed.to_string()
    }
}

fn ensure_workspace_writable(workspace_id: &str) -> Result<(), String> {
    let ws_store = workspace_store::load_workspaces();
    if workspace_store::is_workspace_read_only(&ws_store, workspace_id) {
        return Err(
            "This workspace is read-only. Shared resources cannot be modified.".to_string(),
        );
    }
    Ok(())
}

fn shared_host_fields_equal(a: &HostEntry, b: &HostEntry) -> bool {
    a.alias == b.alias
        && a.hostname == b.hostname
        && a.port == b.port
        && a.group == b.group
        && a.remark == b.remark
        && a.tags == b.tags
        && a.jump_host_id == b.jump_host_id
        && a.default_sftp_path == b.default_sftp_path
        && a.agent_forwarding == b.agent_forwarding
        && a.suggested_identity_name == b.suggested_identity_name
        && a.note == b.note
        && a.workspace_id == b.workspace_id
}

fn shared_pf_fields_equal(a: &PortForwardingRule, b: &PortForwardingRule) -> bool {
    a.name == b.name
        && a.remark == b.remark
        && a.mode == b.mode
        && a.machine_id == b.machine_id
        && a.local_host == b.local_host
        && a.local_port == b.local_port
        && a.remote_host == b.remote_host
        && a.remote_port == b.remote_port
        && a.target_host == b.target_host
        && a.target_port == b.target_port
        && a.auto_reconnect == b.auto_reconnect
        && a.workspace_id == b.workspace_id
}

fn build_active_workspace_payload(
    ws_store: &workspace_store::WorkspacesStoreData,
    workspace_id: &str,
    pool: &SshPool,
) -> Result<ActiveWorkspacePayload, String> {
    let workspace = ws_store
        .workspaces
        .iter()
        .find(|w| w.id == workspace_id)
        .cloned()
        .ok_or_else(|| format!("Workspace not found: {workspace_id}"))?;
    let bindings_store = workspace_store::load_bindings();
    let bindings = bindings_store
        .workspaces
        .get(workspace_id)
        .cloned()
        .unwrap_or_default();
    let hosts: Vec<HostEntry> = host_store::load_all_hosts()
        .into_iter()
        .filter(|h| h.workspace_id == workspace_id)
        .collect();
    let filtered = resources::filter_resources_for_workspace(&resources::load_resources(), workspace_id);
    let resources = enrich_resources(filtered, pool);
    Ok(ActiveWorkspacePayload {
        workspace,
        hosts,
        resources,
        bindings,
    })
}

#[tauri::command]
fn list_workspaces() -> Result<workspace_store::WorkspacesStoreData, String> {
    workspace_store::ensure_workspaces_initialized()
}

#[tauri::command]
fn get_active_workspace() -> Result<workspace_store::WorkspaceMeta, String> {
    let store = workspace_store::ensure_workspaces_initialized()?;
    if let Some(ws) = store
        .workspaces
        .iter()
        .find(|w| w.id == store.active_workspace_id)
    {
        return Ok(ws.clone());
    }
    store
        .workspaces
        .iter()
        .find(|w| w.id == workspace_store::PERSONAL_WORKSPACE_ID)
        .cloned()
        .ok_or_else(|| "Personal workspace missing".to_string())
}

#[tauri::command]
fn set_active_workspace(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<ActiveWorkspacePayload, String> {
    let store = workspace_store::set_active_workspace_at(
        &workspace_store::default_workspaces_path(),
        &workspace_id,
    )?;
    build_active_workspace_payload(&store, &workspace_id, &state.ssh_pool)
}

#[tauri::command]
fn save_workspace_config(
    meta: workspace_store::WorkspaceMeta,
) -> Result<workspace_store::WorkspacesStoreData, String> {
    workspace_store::upsert_workspace_meta_at(&workspace_store::default_workspaces_path(), meta)
}

#[tauri::command]
fn delete_workspace_config(
    workspace_id: String,
) -> Result<workspace_store::WorkspacesStoreData, String> {
    let store = workspace_store::delete_workspace_meta_at(
        &workspace_store::default_workspaces_path(),
        &workspace_store::default_bindings_path(),
        &workspace_id,
    )?;
    let _ = sync_engine::delete_base_snapshot_at(
        &sync_engine::default_sync_state_dir(),
        &workspace_id,
    );
    let _ = sync_git::delete_git_repo_clone_dir_in(
        &sync_git::default_sync_repos_dir(),
        &workspace_id,
    );
    let _ = vault::delete_secret(&sync_git::git_pat_vault_key(&workspace_id));
    Ok(store)
}

#[tauri::command]
fn set_workspace_git_pat(workspace_id: String, pat: String) -> Result<(), String> {
    let clean_ws = workspace_id.trim();
    if clean_ws.is_empty() || clean_ws == workspace_store::PERSONAL_WORKSPACE_ID {
        return Err("Invalid workspace ID for Git PAT.".to_string());
    }
    let clean_pat = pat.trim();
    if clean_pat.is_empty() {
        return Err("Git Personal Access Token cannot be empty.".to_string());
    }
    vault::set_secret(&sync_git::git_pat_vault_key(clean_ws), clean_pat)
}

#[tauri::command]
fn delete_workspace_git_pat(workspace_id: String) -> Result<(), String> {
    let clean_ws = workspace_id.trim();
    if clean_ws.is_empty() {
        return Ok(());
    }
    let _ = vault::delete_secret(&sync_git::git_pat_vault_key(clean_ws));
    Ok(())
}

#[tauri::command]
fn has_workspace_git_pat(workspace_id: String) -> Result<bool, String> {
    let clean_ws = workspace_id.trim();
    if clean_ws.is_empty() {
        return Ok(false);
    }
    Ok(vault::get_secret(&sync_git::git_pat_vault_key(clean_ws))?
        .is_some_and(|s| !s.trim().is_empty()))
}

#[tauri::command]
fn export_workspace_invite(workspace_id: String) -> Result<String, String> {
    let ws_store = workspace_store::ensure_workspaces_initialized()?;
    let meta = ws_store
        .workspaces
        .iter()
        .find(|w| w.id == workspace_id)
        .ok_or_else(|| format!("Workspace not found: {workspace_id}"))?;
    let invite = workspace_store::build_workspace_invite(meta)?;
    serde_json::to_string_pretty(&invite).map_err(|e| e.to_string())
}

#[tauri::command]
fn parse_workspace_invite(
    raw_json: String,
) -> Result<workspace_store::WorkspaceInviteConfig, String> {
    workspace_store::parse_workspace_invite_json(&raw_json)
}

#[tauri::command]
async fn pick_workspace_sync_folder(
    #[allow(unused_variables)] app: tauri::AppHandle,
) -> Result<Option<String>, String> {
    #[cfg(not(mobile))]
    {
        use tauri_plugin_dialog::DialogExt;
        let picked = app.dialog().file().blocking_pick_folder();
        match picked {
            Some(fp) => {
                let path = fp
                    .into_path()
                    .map_err(|e| format!("Invalid folder path: {e}"))?;
                Ok(Some(path.to_string_lossy().to_string()))
            }
            None => Ok(None),
        }
    }
    #[cfg(mobile)]
    {
        Err("Shared folder sync is only available on Desktop.".to_string())
    }
}

fn build_transport(
    workspace_id: &str,
    sync: &workspace_store::WorkspaceSyncConfig,
    pat_override: Option<String>,
) -> Result<(Box<dyn sync_engine::SyncTransport>, bool), String> {
    match sync {
        workspace_store::WorkspaceSyncConfig::LocalOnly => {
            Err("This workspace is Local Only and has no sync transport configured.".to_string())
        }
        workspace_store::WorkspaceSyncConfig::SharedFolder(cfg) => Ok((
            Box::new(sync_folder::SharedFolderTransport::new(
                cfg.folder_path.trim(),
                cfg.read_only,
            )),
            cfg.read_only,
        )),
        workspace_store::WorkspaceSyncConfig::Git(cfg) => {
            let read_only = cfg.read_only;
            let transport =
                sync_git::GitCliTransport::from_workspace(workspace_id, cfg.clone(), pat_override)?;
            Ok((Box::new(transport), read_only))
        }
    }
}

#[tauri::command]
async fn test_workspace_sync_connection(
    sync: workspace_store::WorkspaceSyncConfig,
    pat_override: Option<String>,
    workspace_id: Option<String>,
) -> Result<sync_engine::TransportTestResult, String> {
    let ws_id = workspace_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("test-conn");
    let (transport, _) = build_transport(ws_id, &sync, pat_override)?;
    transport.test_connection().await
}

pub(crate) async fn execute_workspace_sync(
    workspace_id: &str,
    mode: &str,
    selected_change_ids: Option<&[String]>,
    commit_message: Option<&str>,
    resolutions: Option<&[sync_engine::SyncConflictResolution]>,
    override_secret_ids: &[String],
) -> Result<sync_engine::SyncWorkspaceResult, String> {
    if workspace_id == workspace_store::PERSONAL_WORKSPACE_ID {
        return Err("Personal workspace is local-only and cannot be synced.".to_string());
    }
    let ws_store = workspace_store::ensure_workspaces_initialized()?;
    let meta = ws_store
        .workspaces
        .iter()
        .find(|w| w.id == workspace_id)
        .cloned()
        .ok_or_else(|| format!("Workspace not found: {workspace_id}"))?;
    let (transport, read_only) = build_transport(workspace_id, &meta.sync, None)?;
    let scopes = meta.sync.effective_scopes();
    let pull_only = mode == "pullOnly" || read_only;
    let selected_set: Option<std::collections::BTreeSet<String>> = selected_change_ids
        .map(|ids| ids.iter().cloned().collect());
    let resolution_map: std::collections::BTreeMap<String, sync_engine::SyncConflictResolutionChoice> =
        resolutions
            .map(|list| {
                list.iter()
                    .map(|r| (r.conflict_id.clone(), r.choice.clone()))
                    .collect()
            })
            .unwrap_or_default();

    let state_dir = sync_engine::default_sync_state_dir();
    let (_, custom_cfg) = host_store::default_paths();
    let res_path = resources::default_resources_path();
    let bindings_path = workspace_store::default_bindings_path();

    for attempt in 0..2 {
        let remote_pull = transport.pull_snapshot().await?;
        let remote_snap = if remote_pull.is_empty_remote {
            sync_engine::CanonicalWorkspaceSnapshot {
                manifest: sync_engine::SharedWorkspaceManifest {
                    schema_version: workspace_store::WORKSPACE_SCHEMA_VERSION,
                    workspace_id: meta.id.clone(),
                    name: meta.name.clone(),
                    remark: meta.remark.clone(),
                    groups: Vec::new(),
                    tags: Vec::new(),
                    snippet_packages: Vec::new(),
                },
                machines: Default::default(),
                notes: Default::default(),
                topologies: Default::default(),
                snippets: Default::default(),
                port_forwards: Default::default(),
                layouts: Default::default(),
            }
        } else {
            sync_engine::files_to_snapshot(&remote_pull.files, &meta)?
        };

        let base_snap = sync_engine::load_base_snapshot_at(&state_dir, workspace_id);
        let mut custom_hosts = host_store::read_custom_hosts(&custom_cfg);
        let mut res_store = resources::load_resources_at(&res_path);
        let mut bindings_store = workspace_store::load_bindings_at(&bindings_path);

        let local_snap = sync_engine::extract_workspace_snapshot(&meta, &custom_hosts, &res_store);

        let outcome = sync_engine::merge_3way_selective(
            base_snap.as_ref(),
            &local_snap,
            &remote_snap,
            &scopes,
            pull_only,
            selected_set.as_ref(),
            &resolution_map,
        );

        let mut all_warnings = remote_pull.warnings;
        all_warnings.extend(outcome.warnings);

        if !outcome.conflicts.is_empty() {
            return Ok(sync_engine::SyncWorkspaceResult {
                status: "conflict".to_string(),
                summary: outcome.summary,
                warnings: all_warnings,
                conflicts: outcome.conflicts,
                secret_findings: Vec::new(),
            });
        }

        if !pull_only
            && !read_only
            && (outcome.has_local_changes_to_push || remote_pull.is_empty_remote)
        {
            let scoped_files =
                sync_engine::snapshot_to_scoped_files(&outcome.remote_merged, &scopes)?;
            let findings = sync_engine::scan_files_for_secrets(&scoped_files, override_secret_ids);
            if !findings.is_empty() {
                return Ok(sync_engine::SyncWorkspaceResult {
                    status: "secretBlocked".to_string(),
                    summary: outcome.summary,
                    warnings: all_warnings,
                    conflicts: Vec::new(),
                    secret_findings: findings,
                });
            }
            let full_merged_files = sync_engine::snapshot_to_files(&outcome.remote_merged)?;
            let commit_msg = commit_message
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| {
                    format!(
                        "ssh-box sync: {} (+{} / -{} / ~{})",
                        meta.name,
                        outcome.summary.pushed,
                        outcome.summary.deleted,
                        outcome.summary.auto_merged
                    )
                });
            let push_res = transport.push_snapshot(&full_merged_files, &commit_msg).await?;
            if push_res.non_fast_forward {
                if attempt == 0 {
                    continue;
                }
                return Err(
                    "Remote repository changed concurrently (non-fast-forward). Please click Sync again."
                        .to_string(),
                );
            }
        }

        let should_write_local = base_snap.is_none() || outcome.local_next != local_snap;
        if should_write_local {
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            sync_engine::apply_workspace_snapshot_scoped(
                workspace_id,
                &outcome.local_next,
                &scopes,
                &mut custom_hosts,
                &mut res_store,
                &mut bindings_store,
                now,
            );
            host_store::write_custom_hosts(&custom_cfg, &custom_hosts)?;
            resources::save_resources_at(&res_path, &res_store)?;
            workspace_store::save_bindings_at(&bindings_path, &bindings_store)?;
        }
        if base_snap.as_ref() != Some(&outcome.base_next) {
            sync_engine::save_base_snapshot_at(&state_dir, workspace_id, &outcome.base_next)?;
        }

        return Ok(sync_engine::SyncWorkspaceResult {
            status: "synced".to_string(),
            summary: outcome.summary,
            warnings: all_warnings,
            conflicts: Vec::new(),
            secret_findings: Vec::new(),
        });
    }

    Err("Sync failed after retry.".to_string())
}

#[tauri::command]
async fn sync_workspace(
    workspace_id: String,
    mode: Option<String>,
    selected_change_ids: Option<Vec<String>>,
    commit_message: Option<String>,
    override_secret_ids: Option<Vec<String>>,
) -> Result<sync_engine::SyncWorkspaceResult, String> {
    let overrides = override_secret_ids.unwrap_or_default();
    execute_workspace_sync(
        &workspace_id,
        mode.as_deref().unwrap_or("sync"),
        selected_change_ids.as_deref(),
        commit_message.as_deref(),
        None,
        &overrides,
    )
    .await
}

#[tauri::command]
async fn resolve_workspace_sync_conflicts(
    workspace_id: String,
    resolutions: Vec<sync_engine::SyncConflictResolution>,
    mode: Option<String>,
    selected_change_ids: Option<Vec<String>>,
    commit_message: Option<String>,
    override_secret_ids: Option<Vec<String>>,
) -> Result<sync_engine::SyncWorkspaceResult, String> {
    let overrides = override_secret_ids.unwrap_or_default();
    execute_workspace_sync(
        &workspace_id,
        mode.as_deref().unwrap_or("sync"),
        selected_change_ids.as_deref(),
        commit_message.as_deref(),
        Some(&resolutions),
        &overrides,
    )
    .await
}

#[tauri::command]
fn get_workspace_sync_status(
    workspace_id: String,
) -> Result<sync_engine::WorkspaceSyncStatus, String> {
    if workspace_id == workspace_store::PERSONAL_WORKSPACE_ID {
        return Ok(sync_engine::WorkspaceSyncStatus {
            pending_changes: 0,
            local_hash: String::new(),
            read_only: false,
            changes: Vec::new(),
            has_base: false,
        });
    }
    let ws_store = workspace_store::ensure_workspaces_initialized()?;
    let Some(meta) = ws_store.workspaces.iter().find(|w| w.id == workspace_id) else {
        return Ok(sync_engine::WorkspaceSyncStatus {
            pending_changes: 0,
            local_hash: String::new(),
            read_only: false,
            changes: Vec::new(),
            has_base: false,
        });
    };
    if matches!(meta.sync, workspace_store::WorkspaceSyncConfig::LocalOnly) {
        return Ok(sync_engine::WorkspaceSyncStatus {
            pending_changes: 0,
            local_hash: String::new(),
            read_only: false,
            changes: Vec::new(),
            has_base: false,
        });
    }
    let base_snap =
        sync_engine::load_base_snapshot_at(&sync_engine::default_sync_state_dir(), &workspace_id);
    let (_, custom_cfg) = host_store::default_paths();
    let custom_hosts = host_store::read_custom_hosts(&custom_cfg);
    let res_store = resources::load_resources();
    sync_engine::compute_workspace_sync_status(meta, &custom_hosts, &res_store, base_snap.as_ref())
}

#[tauri::command]
fn revert_workspace_sync_changes(
    workspace_id: String,
    change_ids: Vec<String>,
) -> Result<sync_engine::WorkspaceSyncStatus, String> {
    if workspace_id == workspace_store::PERSONAL_WORKSPACE_ID {
        return Err("Personal workspace is local-only and has no sync base.".to_string());
    }
    let ws_store = workspace_store::ensure_workspaces_initialized()?;
    let meta = ws_store
        .workspaces
        .iter()
        .find(|w| w.id == workspace_id)
        .ok_or_else(|| format!("Workspace not found: {workspace_id}"))?;
    let base_snap =
        sync_engine::load_base_snapshot_at(&sync_engine::default_sync_state_dir(), &workspace_id)
            .ok_or_else(|| "No synced base snapshot found to revert to.".to_string())?;
    let (_, custom_cfg) = host_store::default_paths();
    let res_path = resources::default_resources_path();
    let mut custom_hosts = host_store::read_custom_hosts(&custom_cfg);
    let mut res_store = resources::load_resources_at(&res_path);

    sync_engine::revert_changes_from_base(
        &workspace_id,
        &base_snap,
        &change_ids,
        &mut custom_hosts,
        &mut res_store,
    );
    host_store::write_custom_hosts(&custom_cfg, &custom_hosts)?;
    resources::save_resources_at(&res_path, &res_store)?;
    sync_engine::compute_workspace_sync_status(meta, &custom_hosts, &res_store, Some(&base_snap))
}

#[tauri::command]
fn get_workspace_bindings(
    workspace_id: String,
) -> Result<workspace_store::WorkspaceLocalBinding, String> {
    Ok(workspace_store::load_bindings()
        .workspaces
        .get(&workspace_id)
        .cloned()
        .unwrap_or_default())
}

#[tauri::command]
fn save_workspace_binding(
    workspace_id: String,
    scope: String,
    target_id: Option<String>,
    binding: workspace_store::LocalAuthBinding,
) -> Result<workspace_store::WorkspaceLocalBinding, String> {
    workspace_store::upsert_workspace_binding_at(
        &workspace_store::default_bindings_path(),
        &workspace_id,
        &scope,
        target_id.as_deref(),
        binding,
    )
}

#[tauri::command]
fn delete_workspace_binding(
    workspace_id: String,
    scope: String,
    target_id: Option<String>,
) -> Result<workspace_store::WorkspaceLocalBinding, String> {
    workspace_store::delete_workspace_binding_at(
        &workspace_store::default_bindings_path(),
        &workspace_id,
        &scope,
        target_id.as_deref(),
    )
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
    let is_new = host.id.trim().is_empty();
    let custom_id = if is_new {
        format!("custom:{}", uuid::Uuid::new_v4())
    } else {
        host.id.clone()
    };
    let mut updated = host;
    updated.id = custom_id.clone();
    updated.workspace_id = if custom_id.starts_with("sshcfg:") {
        workspace_store::default_personal_workspace_id()
    } else {
        resolve_new_item_workspace_id(is_new, &updated.workspace_id)
    };

    let (_, custom_cfg) = host_store::default_paths();
    let existing = host_store::read_custom_hosts(&custom_cfg)
        .into_iter()
        .find(|h| h.id == custom_id);
    let ws_store = workspace_store::load_workspaces();
    let is_ro = workspace_store::is_workspace_read_only(&ws_store, &updated.workspace_id);

    if is_ro {
        let can_update_local_only = existing
            .as_ref()
            .is_some_and(|prev| shared_host_fields_equal(prev, &updated));
        if !can_update_local_only {
            return Err(
                "This workspace is read-only. Shared machine fields cannot be modified."
                    .to_string(),
            );
        }
    }

    if let Some(pw) = secret {
        if !pw.trim().is_empty() {
            vault::set_host_secret(&custom_id, pw.trim())?;
        }
    }

    if updated.workspace_id != workspace_store::PERSONAL_WORKSPACE_ID {
        let res = resources::load_resources();
        let bindings_path = workspace_store::default_bindings_path();
        let mut bindings = workspace_store::load_bindings_at(&bindings_path);
        let ws_binding = bindings
            .workspaces
            .entry(updated.workspace_id.clone())
            .or_default();
        let suggested = updated.suggested_identity_name.clone();
        let sanitized = workspace_store::update_host_local_overlay_in_binding(
            ws_binding,
            &updated,
            suggested.as_deref(),
            &res.identities,
            &res.ssh_keys,
        );
        workspace_store::save_bindings_at(&bindings_path, &bindings)?;
        if is_ro {
            return Ok(host_store::load_all_hosts());
        }
        return host_store::upsert_custom_host(sanitized);
    }

    host_store::upsert_custom_host(updated)
}

#[tauri::command]
fn delete_host(host_id: String) -> Result<Vec<HostEntry>, String> {
    let (_, custom_cfg) = host_store::default_paths();
    if let Some(existing) = host_store::read_custom_hosts(&custom_cfg)
        .into_iter()
        .find(|h| h.id == host_id)
    {
        ensure_workspace_writable(&existing.workspace_id)?;
    }
    let _ = vault::delete_host_secret(&host_id);
    host_store::delete_custom_host(&host_id)
}

#[tauri::command]
fn update_host_note(host_id: String, note: String) -> Result<Vec<HostEntry>, String> {
    let (_, custom_cfg) = host_store::default_paths();
    if let Some(existing) = host_store::read_custom_hosts(&custom_cfg)
        .into_iter()
        .find(|h| h.id == host_id)
    {
        ensure_workspace_writable(&existing.workspace_id)?;
    }
    host_store::update_host_note(&host_id, &note)
}

#[tauri::command]
fn bulk_update_hosts(
    host_ids: Vec<String>,
    patch: BulkHostPatch,
) -> Result<Vec<HostEntry>, String> {
    let has_shared_patch = patch.group.is_some()
        || patch.add_tags.as_ref().is_some_and(|v| !v.is_empty())
        || patch.remove_tags.as_ref().is_some_and(|v| !v.is_empty())
        || patch.port.is_some()
        || patch.agent_forwarding.is_some();
    let has_local_patch = patch.user.is_some()
        || patch.auth_method.is_some()
        || patch.identity_id.is_some()
        || patch.ssh_key_id.is_some()
        || patch.proxy_profile_id.is_some()
        || patch.show_status.is_some();

    let (_, custom_cfg) = host_store::default_paths();
    let stored_hosts = host_store::read_custom_hosts(&custom_cfg);
    let ws_store = workspace_store::load_workspaces();

    let mut non_personal_targets: Vec<HostEntry> = Vec::new();
    let mut all_targets_ro_local_only = !host_ids.is_empty() && !has_shared_patch;
    for hid in &host_ids {
        if let Some(h) = stored_hosts.iter().find(|item| &item.id == hid) {
            let is_ro = workspace_store::is_workspace_read_only(&ws_store, &h.workspace_id);
            if is_ro && has_shared_patch {
                return Err(
                    "One or more selected machines belong to a read-only workspace.".to_string(),
                );
            }
            if !is_ro {
                all_targets_ro_local_only = false;
            }
            if h.workspace_id != workspace_store::PERSONAL_WORKSPACE_ID {
                non_personal_targets.push(h.clone());
            }
        } else {
            all_targets_ro_local_only = false;
        }
    }

    if has_local_patch && !non_personal_targets.is_empty() {
        let bindings_path = workspace_store::default_bindings_path();
        let mut bindings = workspace_store::load_bindings_at(&bindings_path);
        for h in &non_personal_targets {
            let ws_binding = bindings
                .workspaces
                .entry(h.workspace_id.clone())
                .or_default();
            if patch.user.is_some()
                || patch.auth_method.is_some()
                || patch.identity_id.is_some()
                || patch.ssh_key_id.is_some()
                || patch.proxy_profile_id.is_some()
            {
                let ov = ws_binding.hosts.entry(h.id.clone()).or_default();
                if let Some(ref u) = patch.user {
                    let clean = u.trim();
                    if !clean.is_empty() {
                        ov.user = Some(clean.to_string());
                    }
                }
                if let Some(ref m) = patch.auth_method {
                    let clean = m.trim();
                    if !clean.is_empty() {
                        ov.auth_method = Some(clean.to_string());
                    }
                }
                if let Some(ref id_opt) = patch.identity_id {
                    ov.identity_id = id_opt.clone().filter(|s| !s.trim().is_empty());
                }
                if let Some(ref key_opt) = patch.ssh_key_id {
                    ov.ssh_key_id = key_opt.clone().filter(|s| !s.trim().is_empty());
                }
                if let Some(ref px_opt) = patch.proxy_profile_id {
                    ov.proxy_profile_id = px_opt.clone().filter(|s| !s.trim().is_empty());
                }
                if ov.is_empty() {
                    ws_binding.hosts.remove(&h.id);
                }
            }
            if let Some(show_status) = patch.show_status {
                ws_binding
                    .host_prefs
                    .entry(h.id.clone())
                    .or_default()
                    .show_status = show_status;
            }
        }
        workspace_store::save_bindings_at(&bindings_path, &bindings)?;
    }

    if all_targets_ro_local_only {
        return Ok(host_store::load_all_hosts());
    }

    // For non-personal hosts, keep local auth/prefs out of hosts.json
    if !has_shared_patch && non_personal_targets.len() == host_ids.len() {
        return Ok(host_store::load_all_hosts());
    }

    host_store::bulk_update_hosts(&host_ids, &patch)
}

#[tauri::command]
fn bulk_delete_hosts(host_ids: Vec<String>) -> Result<Vec<HostEntry>, String> {
    let (_, custom_cfg) = host_store::default_paths();
    let stored_hosts = host_store::read_custom_hosts(&custom_cfg);
    for host_id in &host_ids {
        if let Some(h) = stored_hosts.iter().find(|item| &item.id == host_id) {
            ensure_workspace_writable(&h.workspace_id)?;
        }
    }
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
    mut group: MachineGroup,
) -> Result<ResourcesStoreData, String> {
    group.workspace_id =
        resolve_new_item_workspace_id(group.id.trim().is_empty(), &group.workspace_id);
    ensure_workspace_writable(&group.workspace_id)?;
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
    let loaded = resources::load_resources_at(&path);
    if let Some(g) = loaded.groups.iter().find(|g| g.id == group_id) {
        ensure_workspace_writable(&g.workspace_id)?;
    }
    let target_folder = folder_path
        .map(|s| host_store::normalize_folder_path(&s))
        .filter(|s| !s.is_empty())
        .or_else(|| {
            loaded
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
    ensure_workspace_writable(&workspace_store::load_workspaces().active_workspace_id)?;
    let store = resources::rename_group_tree_at(&res_path, &old_path, &new_path)?;
    host_store::rename_group_in_hosts(&old_path, &new_path)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_workspace(
    state: State<'_, AppState>,
    mut workspace: SavedWorkspace,
) -> Result<ResourcesStoreData, String> {
    workspace.workspace_id =
        resolve_new_item_workspace_id(workspace.id.trim().is_empty(), &workspace.workspace_id);
    ensure_workspace_writable(&workspace.workspace_id)?;
    let store = resources::upsert_workspace_at(&resources::default_resources_path(), workspace)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_workspace(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<ResourcesStoreData, String> {
    let res_path = resources::default_resources_path();
    if let Some(ws) = resources::load_resources_at(&res_path)
        .saved_workspaces
        .iter()
        .find(|w| w.id == workspace_id)
    {
        ensure_workspace_writable(&ws.workspace_id)?;
    }
    let store = resources::delete_workspace_at(&res_path, &workspace_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_topology(
    state: State<'_, AppState>,
    mut diagram: TopologyDiagram,
) -> Result<ResourcesStoreData, String> {
    diagram.workspace_id =
        resolve_new_item_workspace_id(diagram.id.trim().is_empty(), &diagram.workspace_id);
    ensure_workspace_writable(&diagram.workspace_id)?;
    let store = resources::upsert_topology_at(&resources::default_resources_path(), diagram)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_topologies_batch(
    state: State<'_, AppState>,
    mut diagrams: Vec<TopologyDiagram>,
) -> Result<ResourcesStoreData, String> {
    for diagram in &mut diagrams {
        diagram.workspace_id =
            resolve_new_item_workspace_id(diagram.id.trim().is_empty(), &diagram.workspace_id);
        ensure_workspace_writable(&diagram.workspace_id)?;
    }
    let store =
        resources::upsert_topologies_batch_at(&resources::default_resources_path(), diagrams)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_topology(
    state: State<'_, AppState>,
    topology_id: String,
) -> Result<ResourcesStoreData, String> {
    let res_path = resources::default_resources_path();
    if let Some(tp) = resources::load_resources_at(&res_path)
        .topologies
        .iter()
        .find(|t| t.id == topology_id)
    {
        ensure_workspace_writable(&tp.workspace_id)?;
    }
    let store = resources::delete_topology_at(&res_path, &topology_id)?;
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
async fn export_topology_asset(
    app: tauri::AppHandle,
    content: String,
    encoding: String,
    file_name: String,
    filter_name: String,
    extension: String,
) -> Result<bool, String> {
    use base64::Engine;
    use std::io::Write;
    use tauri_plugin_dialog::DialogExt;
    use tauri_plugin_fs::FsExt;
    let bytes = if encoding == "base64" {
        base64::engine::general_purpose::STANDARD
            .decode(content.trim())
            .map_err(|e| format!("Invalid base64 payload: {e}"))?
    } else if encoding == "utf8" {
        content.into_bytes()
    } else {
        return Err(format!("Unsupported encoding: {encoding}"));
    };
    let Some(picked) = app
        .dialog()
        .file()
        .set_file_name(file_name)
        .add_filter(filter_name, &[extension.as_str()])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let mut opts = tauri_plugin_fs::OpenOptions::new();
    opts.read(false).write(true).create(true).truncate(true);
    let mut file = app
        .fs()
        .open(picked, opts)
        .map_err(|e| format!("Cannot save to this location: {e}"))?;
    file.write_all(&bytes).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn save_machine_tag(
    state: State<'_, AppState>,
    mut tag: MachineTag,
) -> Result<ResourcesStoreData, String> {
    tag.workspace_id = resolve_new_item_workspace_id(tag.id.trim().is_empty(), &tag.workspace_id);
    ensure_workspace_writable(&tag.workspace_id)?;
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
        ensure_workspace_writable(&tag.workspace_id)?;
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
    mut rule: PortForwardingRule,
) -> Result<ResourcesStoreData, String> {
    let is_new = rule.id.trim().is_empty();
    let rule_id = if is_new {
        format!("pf:{}", uuid::Uuid::new_v4())
    } else {
        rule.id.clone()
    };
    rule.id = rule_id.clone();
    rule.workspace_id = resolve_new_item_workspace_id(is_new, &rule.workspace_id);

    let res_path = resources::default_resources_path();
    let existing = resources::load_resources_at(&res_path)
        .port_forwarding_rules
        .into_iter()
        .find(|r| r.id == rule_id);
    let ws_store = workspace_store::load_workspaces();
    let is_ro = workspace_store::is_workspace_read_only(&ws_store, &rule.workspace_id);

    if is_ro {
        let can_update_local_only = existing
            .as_ref()
            .is_some_and(|prev| shared_pf_fields_equal(prev, &rule));
        if !can_update_local_only {
            return Err(
                "This workspace is read-only. Shared port-forwarding fields cannot be modified."
                    .to_string(),
            );
        }
    }

    if rule.workspace_id != workspace_store::PERSONAL_WORKSPACE_ID {
        let bindings_path = workspace_store::default_bindings_path();
        let mut bindings = workspace_store::load_bindings_at(&bindings_path);
        bindings
            .workspaces
            .entry(rule.workspace_id.clone())
            .or_default()
            .port_forward_prefs
            .insert(
                rule.id.clone(),
                workspace_store::LocalPortForwardPrefs {
                    auto_start: rule.auto_start,
                    connection_proxy_profile_id: rule.connection_proxy_profile_id.clone(),
                },
            );
        workspace_store::save_bindings_at(&bindings_path, &bindings)?;
        if is_ro {
            return Ok(enrich_resources(resources::load_resources_at(&res_path), &state.ssh_pool));
        }
        rule.auto_start = false;
        rule.connection_proxy_profile_id = None;
    }

    let store = resources::upsert_port_forwarding_rule_at(&res_path, rule)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_port_forwarding_rule(
    state: State<'_, AppState>,
    rule_id: String,
) -> Result<ResourcesStoreData, String> {
    let res_path = resources::default_resources_path();
    if let Some(existing) = resources::load_resources_at(&res_path)
        .port_forwarding_rules
        .into_iter()
        .find(|r| r.id == rule_id)
    {
        ensure_workspace_writable(&existing.workspace_id)?;
    }
    state.ssh_pool.stop_port_forward(&rule_id);
    let store = resources::delete_port_forwarding_rule_at(&res_path, &rule_id)?;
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
    mut pkg: SnippetPackage,
) -> Result<ResourcesStoreData, String> {
    pkg.workspace_id = resolve_new_item_workspace_id(pkg.id.trim().is_empty(), &pkg.workspace_id);
    ensure_workspace_writable(&pkg.workspace_id)?;
    let store = resources::upsert_snippet_package_at(&resources::default_resources_path(), pkg)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_snippet_package(
    state: State<'_, AppState>,
    package_id: String,
) -> Result<ResourcesStoreData, String> {
    let res_path = resources::default_resources_path();
    if let Some(pkg) = resources::load_resources_at(&res_path)
        .snippet_packages
        .iter()
        .find(|p| p.id == package_id)
    {
        ensure_workspace_writable(&pkg.workspace_id)?;
    }
    let store = resources::delete_snippet_package_at(&res_path, &package_id)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn save_snippet(
    state: State<'_, AppState>,
    mut snippet: SnippetItem,
) -> Result<ResourcesStoreData, String> {
    snippet.workspace_id =
        resolve_new_item_workspace_id(snippet.id.trim().is_empty(), &snippet.workspace_id);
    ensure_workspace_writable(&snippet.workspace_id)?;
    let store = resources::upsert_snippet_at(&resources::default_resources_path(), snippet)?;
    Ok(enrich_resources(store, &state.ssh_pool))
}

#[tauri::command]
async fn delete_snippet(
    state: State<'_, AppState>,
    snippet_id: String,
) -> Result<ResourcesStoreData, String> {
    let res_path = resources::default_resources_path();
    if let Some(snip) = resources::load_resources_at(&res_path)
        .snippets
        .iter()
        .find(|s| s.id == snippet_id)
    {
        ensure_workspace_writable(&snip.workspace_id)?;
    }
    let store = resources::delete_snippet_at(&res_path, &snippet_id)?;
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
        ("image", "prune") => "docker image prune -f".to_string(),
        ("volume", "rm") => format!("docker volume rm -f '{safe_target}'"),
        ("volume", "prune") => "docker volume prune -f".to_string(),
        ("network", "rm") => format!("docker network rm '{safe_target}'"),
        _ => return Err(format!("Unsupported docker action: {scope}/{action}")),
    };
    let full_cmd = format!(
        "export PATH=\"$HOME/.docker/bin:/usr/local/bin:/opt/homebrew/bin:$PATH\"; {subcmd} 2>&1; rc=$?; printf '\\n__SSHBOX_DOCKER_RC__%d__\\n' \"$rc\""
    );
    let out = telemetry::run_host_or_local_cmd(&host_id, &state.ssh_pool, &full_cmd).await?;
    telemetry::unwrap_docker_cmd_result(&out)?;
    fetch_docker_snapshot(state, host_id).await
}

#[tauri::command]
async fn inspect_docker_container(
    state: State<'_, AppState>,
    host_id: String,
    container_id: String,
) -> Result<telemetry::DockerContainerDetail, String> {
    let trimmed = container_id.trim();
    if trimmed.is_empty() {
        return Err("Container ID is required".to_string());
    }
    let safe_id = trimmed.replace('\'', "'\\''");
    let full_cmd = format!(
        "export PATH=\"$HOME/.docker/bin:/usr/local/bin:/opt/homebrew/bin:$PATH\"; docker container inspect '{safe_id}' 2>&1; rc=$?; printf '\\n__SSHBOX_DOCKER_RC__%d__\\n' \"$rc\""
    );
    let raw = telemetry::run_host_or_local_cmd(&host_id, &state.ssh_pool, &full_cmd).await?;
    let json = telemetry::unwrap_docker_cmd_result(&raw)?;
    telemetry::parse_docker_container_inspect(&json)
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
    app: tauri::AppHandle,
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
    telemetry::start_monitoring(app, host_id, state.ssh_pool.clone(), secs, on_metrics, stop_rx);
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
async fn get_cli_install_status() -> Result<cli_install::CliInstallStatus, String> {
    Ok(cli_install::get_cli_install_status().await)
}

#[tauri::command]
async fn install_cli_command() -> Result<cli_install::CliInstallStatus, String> {
    cli_install::install_cli().await
}

#[tauri::command]
async fn uninstall_cli_command() -> Result<cli_install::CliInstallStatus, String> {
    cli_install::uninstall_cli().await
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
                let _ = workspace_store::ensure_workspaces_initialized();
            }
            let app_state = app.state::<AppState>();
            app_state.agent_bridge.set_app_handle(app.handle().clone());
            app_state.agent_bridge.enable_persistence(
                host_store::app_config_dir(),
                session_logs::default_session_logs_dir(),
            );
            store_watcher::spawn_store_watcher(app.handle().clone());
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            Ok(())
        })
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            list_workspaces,
            get_active_workspace,
            set_active_workspace,
            save_workspace_config,
            delete_workspace_config,
            get_workspace_bindings,
            save_workspace_binding,
            delete_workspace_binding,
            set_workspace_git_pat,
            delete_workspace_git_pat,
            has_workspace_git_pat,
            export_workspace_invite,
            parse_workspace_invite,
            pick_workspace_sync_folder,
            test_workspace_sync_connection,
            sync_workspace,
            resolve_workspace_sync_conflicts,
            get_workspace_sync_status,
            revert_workspace_sync_changes,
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
            save_topologies_batch,
            delete_topology,
            export_topology_file,
            export_topology_asset,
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
            inspect_docker_container,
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
            get_cli_install_status,
            install_cli_command,
            uninstall_cli_command,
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
