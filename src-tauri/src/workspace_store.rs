use crate::host_store::{normalize_folder_path, HostEntry, HostSource};
use crate::resources::{IdentityItem, SshKeyItem};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const PERSONAL_WORKSPACE_ID: &str = "personal";
pub const WORKSPACE_SCHEMA_VERSION: u32 = 1;
pub const ORPHAN_RETENTION_SECS: u64 = 30 * 24 * 3600;

pub fn default_personal_workspace_id() -> String {
    PERSONAL_WORKSPACE_ID.to_string()
}

fn default_branch() -> String {
    "main".to_string()
}

fn default_true() -> bool {
    true
}

fn default_git_auto_sync_delay_secs() -> u32 {
    60
}

fn default_folder_auto_sync_delay_secs() -> u32 {
    30
}

fn clamp_auto_sync_delay_secs(secs: u32, default_secs: u32) -> u32 {
    if secs == 0 {
        default_secs
    } else {
        secs.clamp(10, 300)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncScopeConfig {
    #[serde(default = "default_true")]
    pub machines: bool,
    #[serde(default = "default_true")]
    pub notes: bool,
    #[serde(default = "default_true")]
    pub topologies: bool,
    #[serde(default = "default_true")]
    pub snippets: bool,
    #[serde(default = "default_true")]
    pub port_forwards: bool,
    #[serde(default = "default_true")]
    pub layouts: bool,
}

impl Default for SyncScopeConfig {
    fn default() -> Self {
        Self {
            machines: true,
            notes: true,
            topologies: true,
            snippets: true,
            port_forwards: true,
            layouts: true,
        }
    }
}

impl SyncScopeConfig {
    pub fn effective(&self) -> Self {
        Self {
            machines: self.machines,
            notes: self.notes && self.machines,
            topologies: self.topologies,
            snippets: self.snippets,
            port_forwards: self.port_forwards,
            layouts: self.layouts,
        }
    }
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceMeta {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub remark: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    pub sync: WorkspaceSyncConfig,
    #[serde(default)]
    pub created_date: u64,
    #[serde(default)]
    pub updated_date: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum WorkspaceSyncConfig {
    LocalOnly,
    Git(GitSyncConfig),
    SharedFolder(FolderSyncConfig),
}

impl WorkspaceSyncConfig {
    pub fn effective_scopes(&self) -> SyncScopeConfig {
        match self {
            WorkspaceSyncConfig::LocalOnly => SyncScopeConfig::default(),
            WorkspaceSyncConfig::Git(cfg) => cfg.sync_scopes.effective(),
            WorkspaceSyncConfig::SharedFolder(cfg) => cfg.sync_scopes.effective(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitSyncConfig {
    pub repo_url: String,
    #[serde(default = "default_branch")]
    pub branch: String,
    #[serde(default)]
    pub subdir: String,
    pub auth_mode: GitAuthMode,
    #[serde(default)]
    pub read_only: bool,
    #[serde(default = "default_true")]
    pub auto_pull_on_launch: bool,
    #[serde(default)]
    pub auto_sync_interval_mins: u32,
    #[serde(default)]
    pub auto_sync_on_change: bool,
    #[serde(default = "default_git_auto_sync_delay_secs")]
    pub auto_sync_delay_secs: u32,
    #[serde(default)]
    pub sync_scopes: SyncScopeConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum GitAuthMode {
    System,
    SshKey {
        ssh_key_id: String,
    },
    HttpsPat {
        #[serde(default)]
        username: Option<String>,
        // PAT is NEVER stored here — only in vault.enc at "sync:git-pat:<workspaceId>"
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FolderSyncConfig {
    pub folder_path: String,
    #[serde(default)]
    pub read_only: bool,
    #[serde(default = "default_true")]
    pub auto_sync_on_launch: bool,
    #[serde(default)]
    pub auto_sync_on_change: bool,
    #[serde(default = "default_folder_auto_sync_delay_secs")]
    pub auto_sync_delay_secs: u32,
    #[serde(default)]
    pub sync_scopes: SyncScopeConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspacesStoreData {
    #[serde(default = "default_personal_workspace_id")]
    pub active_workspace_id: String,
    #[serde(default)]
    pub workspaces: Vec<WorkspaceMeta>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInviteConfig {
    #[serde(rename = "type")]
    pub bundle_type: String, // "ssh-box/workspace-invite"
    pub version: u32,        // 1
    pub name: String,
    pub transport: String,   // "git"
    pub repo_url: String,
    pub branch: String,
    #[serde(default)]
    pub subdir: String,
}

pub fn build_workspace_invite(meta: &WorkspaceMeta) -> Result<WorkspaceInviteConfig, String> {
    let WorkspaceSyncConfig::Git(cfg) = &meta.sync else {
        return Err("Only Git workspaces can export an invite config.".to_string());
    };
    let repo_url = validate_repo_url_no_embedded_creds(&cfg.repo_url)?;
    let subdir = validate_relative_subdir(&cfg.subdir)?;
    let branch = if cfg.branch.trim().is_empty() {
        default_branch()
    } else {
        cfg.branch.trim().to_string()
    };
    Ok(WorkspaceInviteConfig {
        bundle_type: "ssh-box/workspace-invite".to_string(),
        version: WORKSPACE_SCHEMA_VERSION,
        name: meta.name.clone(),
        transport: "git".to_string(),
        repo_url,
        branch,
        subdir,
    })
}

pub fn parse_workspace_invite_json(raw: &str) -> Result<WorkspaceInviteConfig, String> {
    let mut invite: WorkspaceInviteConfig =
        serde_json::from_str(raw).map_err(|e| format!("Invalid invite config JSON: {e}"))?;
    if invite.bundle_type != "ssh-box/workspace-invite" {
        return Err("Unsupported invite config type.".to_string());
    }
    if invite.version != WORKSPACE_SCHEMA_VERSION {
        return Err(format!(
            "Unsupported invite config version: {}",
            invite.version
        ));
    }
    if invite.transport != "git" {
        return Err("Only git invite configs are supported.".to_string());
    }
    invite.name = invite.name.trim().to_string();
    if invite.name.is_empty() {
        return Err("Invite config is missing workspace name.".to_string());
    }
    invite.repo_url = validate_repo_url_no_embedded_creds(&invite.repo_url)?;
    invite.subdir = validate_relative_subdir(&invite.subdir)?;
    invite.branch = if invite.branch.trim().is_empty() {
        default_branch()
    } else {
        invite.branch.trim().to_string()
    };
    Ok(invite)
}

impl Default for WorkspacesStoreData {
    fn default() -> Self {
        Self {
            active_workspace_id: default_personal_workspace_id(),
            workspaces: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceBindingsStore {
    #[serde(default)]
    pub workspaces: BTreeMap<String, WorkspaceLocalBinding>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceLocalBinding {
    #[serde(default)]
    pub default_auth: LocalAuthBinding,
    #[serde(default)]
    pub folders: BTreeMap<String, LocalAuthBinding>,
    #[serde(default)]
    pub hosts: BTreeMap<String, LocalAuthBinding>,
    #[serde(default)]
    pub host_prefs: BTreeMap<String, LocalHostPrefs>,
    #[serde(default)]
    pub port_forward_prefs: BTreeMap<String, LocalPortForwardPrefs>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalAuthBinding {
    #[serde(default)]
    pub user: Option<String>,
    #[serde(default)]
    pub auth_method: Option<String>,
    #[serde(default)]
    pub identity_id: Option<String>,
    #[serde(default)]
    pub ssh_key_id: Option<String>,
    #[serde(default)]
    pub identity_file: Option<String>,
    #[serde(default)]
    pub identity_agent: Option<String>,
    #[serde(default)]
    pub proxy_profile_id: Option<String>,
}

impl LocalAuthBinding {
    pub fn is_empty(&self) -> bool {
        let has = |o: &Option<String>| o.as_deref().is_some_and(|s| !s.trim().is_empty());
        !has(&self.user)
            && !has(&self.auth_method)
            && !has(&self.identity_id)
            && !has(&self.ssh_key_id)
            && !has(&self.identity_file)
            && !has(&self.identity_agent)
            && !has(&self.proxy_profile_id)
    }

    pub fn normalized(&self) -> Self {
        let clean = |o: &Option<String>| {
            o.as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned)
        };
        Self {
            user: clean(&self.user),
            auth_method: clean(&self.auth_method),
            identity_id: clean(&self.identity_id),
            ssh_key_id: clean(&self.ssh_key_id),
            identity_file: clean(&self.identity_file),
            identity_agent: clean(&self.identity_agent),
            proxy_profile_id: clean(&self.proxy_profile_id),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalHostPrefs {
    #[serde(default)]
    pub startup_command: String,
    #[serde(default)]
    pub env_vars: String,
    #[serde(default = "default_true")]
    pub show_status: bool,
    #[serde(default)]
    pub selected_network_interface: Option<String>,
    #[serde(default)]
    pub selected_volume_device: Option<String>,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub orphaned_at: Option<u64>,
}

impl Default for LocalHostPrefs {
    fn default() -> Self {
        Self {
            startup_command: String::new(),
            env_vars: String::new(),
            show_status: true,
            selected_network_interface: None,
            selected_volume_device: None,
            pinned: false,
            orphaned_at: None,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalPortForwardPrefs {
    #[serde(default)]
    pub auto_start: bool,
    #[serde(default)]
    pub connection_proxy_profile_id: Option<String>,
}

pub fn default_workspaces_path() -> PathBuf {
    crate::host_store::app_config_dir().join("workspaces.json")
}

pub fn default_bindings_path() -> PathBuf {
    crate::host_store::app_config_dir().join("workspace_bindings.json")
}

pub fn personal_workspace_meta(now: u64) -> WorkspaceMeta {
    WorkspaceMeta {
        id: PERSONAL_WORKSPACE_ID.to_string(),
        name: "Personal".to_string(),
        remark: String::new(),
        icon: None,
        color: None,
        sync: WorkspaceSyncConfig::LocalOnly,
        created_date: now,
        updated_date: now,
    }
}

fn write_json_pretty<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}

pub fn load_workspaces_at(path: &Path) -> WorkspacesStoreData {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<WorkspacesStoreData>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_workspaces_at(path: &Path, data: &WorkspacesStoreData) -> Result<(), String> {
    write_json_pretty(path, data)
}

pub fn load_workspaces() -> WorkspacesStoreData {
    load_workspaces_at(&default_workspaces_path())
}

pub fn load_bindings_at(path: &Path) -> WorkspaceBindingsStore {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<WorkspaceBindingsStore>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_bindings_at(path: &Path, data: &WorkspaceBindingsStore) -> Result<(), String> {
    write_json_pretty(path, data)
}

pub fn load_bindings() -> WorkspaceBindingsStore {
    load_bindings_at(&default_bindings_path())
}

pub fn ensure_workspaces_initialized_at(path: &Path) -> Result<WorkspacesStoreData, String> {
    let mut store = if path.exists() {
        load_workspaces_at(path)
    } else {
        WorkspacesStoreData::default()
    };
    let mut changed = !path.exists();

    if !store.workspaces.iter().any(|w| w.id == PERSONAL_WORKSPACE_ID) {
        store.workspaces.insert(0, personal_workspace_meta(now_unix()));
        changed = true;
    }

    if store.active_workspace_id.trim().is_empty()
        || !store
            .workspaces
            .iter()
            .any(|w| w.id == store.active_workspace_id)
    {
        store.active_workspace_id = PERSONAL_WORKSPACE_ID.to_string();
        changed = true;
    }

    if changed {
        save_workspaces_at(path, &store)?;
    }
    Ok(store)
}

pub fn ensure_workspaces_initialized() -> Result<WorkspacesStoreData, String> {
    ensure_workspaces_initialized_at(&default_workspaces_path())
}

pub fn validate_repo_url_no_embedded_creds(url: &str) -> Result<String, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("Repository URL cannot be empty".to_string());
    }
    if trimmed.starts_with('-') {
        return Err("Repository URL cannot start with '-'".to_string());
    }
    if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("Repository URL cannot contain whitespace or control characters".to_string());
    }
    if let Some((scheme, rest)) = trimmed.split_once("://") {
        let scheme_lc = scheme.to_ascii_lowercase();
        let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
        if let Some((userinfo, _host)) = authority.rsplit_once('@') {
            match scheme_lc.as_str() {
                "http" | "https" => {
                    return Err(
                        "Repository URL must not contain embedded credentials or tokens. Use the HTTPS + PAT auth mode instead."
                            .to_string(),
                    );
                }
                "ssh" if userinfo.contains(':') => {
                    return Err(
                        "SSH repository URL must not contain an embedded password.".to_string(),
                    );
                }
                _ => {}
            }
        }
    }
    Ok(trimmed.to_string())
}

pub fn validate_relative_subdir(subdir: &str) -> Result<String, String> {
    let trimmed = subdir.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.chars().any(char::is_control) {
        return Err("Subfolder path contains invalid control characters".to_string());
    }
    if trimmed.starts_with('/') || trimmed.contains('\\') || trimmed.contains(':') {
        return Err("Subfolder must be a relative POSIX path without ':', '\\', or leading '/'".to_string());
    }
    let mut parts = Vec::new();
    for raw_seg in trimmed.split('/') {
        let seg = raw_seg.trim();
        if seg.is_empty() {
            continue;
        }
        if seg == "." || seg == ".." {
            return Err("Subfolder path cannot contain '.' or '..' segments".to_string());
        }
        parts.push(seg);
    }
    Ok(parts.join("/"))
}

pub fn is_workspace_read_only(store: &WorkspacesStoreData, workspace_id: &str) -> bool {
    let Some(ws) = store.workspaces.iter().find(|w| w.id == workspace_id) else {
        return false;
    };
    match &ws.sync {
        WorkspaceSyncConfig::LocalOnly => false,
        WorkspaceSyncConfig::Git(cfg) => cfg.read_only,
        WorkspaceSyncConfig::SharedFolder(cfg) => cfg.read_only,
    }
}

pub fn upsert_workspace_meta_at(
    path: &Path,
    mut meta: WorkspaceMeta,
) -> Result<WorkspacesStoreData, String> {
    let mut store = ensure_workspaces_initialized_at(path)?;
    meta.name = meta.name.trim().to_string();
    if meta.name.is_empty() {
        return Err("Workspace name cannot be empty".to_string());
    }
    if meta.id.trim().is_empty() {
        meta.id = format!("ws-{}", uuid::Uuid::new_v4());
    }
    if meta.id == PERSONAL_WORKSPACE_ID {
        meta.sync = WorkspaceSyncConfig::LocalOnly;
    } else {
        match &mut meta.sync {
            WorkspaceSyncConfig::LocalOnly => {}
            WorkspaceSyncConfig::Git(cfg) => {
                cfg.repo_url = validate_repo_url_no_embedded_creds(&cfg.repo_url)?;
                cfg.subdir = validate_relative_subdir(&cfg.subdir)?;
                if cfg.branch.trim().is_empty() {
                    cfg.branch = default_branch();
                } else {
                    cfg.branch = cfg.branch.trim().to_string();
                }
                cfg.auto_sync_delay_secs = clamp_auto_sync_delay_secs(
                    cfg.auto_sync_delay_secs,
                    default_git_auto_sync_delay_secs(),
                );
                cfg.sync_scopes = cfg.sync_scopes.effective();
            }
            WorkspaceSyncConfig::SharedFolder(cfg) => {
                cfg.folder_path = cfg.folder_path.trim().to_string();
                if cfg.folder_path.is_empty() {
                    return Err("Shared folder path cannot be empty".to_string());
                }
                cfg.auto_sync_delay_secs = clamp_auto_sync_delay_secs(
                    cfg.auto_sync_delay_secs,
                    default_folder_auto_sync_delay_secs(),
                );
                cfg.sync_scopes = cfg.sync_scopes.effective();
            }
        }
    }
    let now = now_unix();
    if meta.created_date == 0 {
        meta.created_date = now;
    }
    meta.updated_date = now;

    if let Some(existing) = store.workspaces.iter_mut().find(|w| w.id == meta.id) {
        meta.created_date = if existing.created_date > 0 {
            existing.created_date
        } else {
            now
        };
        *existing = meta;
    } else {
        store.workspaces.push(meta);
    }
    save_workspaces_at(path, &store)?;
    Ok(store)
}

pub fn delete_workspace_meta_at(
    ws_path: &Path,
    bindings_path: &Path,
    workspace_id: &str,
) -> Result<WorkspacesStoreData, String> {
    if workspace_id == PERSONAL_WORKSPACE_ID {
        return Err("Cannot delete the Personal workspace".to_string());
    }
    let mut store = ensure_workspaces_initialized_at(ws_path)?;
    store.workspaces.retain(|w| w.id != workspace_id);
    if store.active_workspace_id == workspace_id {
        store.active_workspace_id = PERSONAL_WORKSPACE_ID.to_string();
    }
    save_workspaces_at(ws_path, &store)?;

    let mut bindings = load_bindings_at(bindings_path);
    if bindings.workspaces.remove(workspace_id).is_some() {
        save_bindings_at(bindings_path, &bindings)?;
    }
    Ok(store)
}

pub fn set_active_workspace_at(
    path: &Path,
    workspace_id: &str,
) -> Result<WorkspacesStoreData, String> {
    let mut store = ensure_workspaces_initialized_at(path)?;
    if !store.workspaces.iter().any(|w| w.id == workspace_id) {
        return Err(format!("Workspace not found: {workspace_id}"));
    }
    store.active_workspace_id = workspace_id.to_string();
    save_workspaces_at(path, &store)?;
    Ok(store)
}

pub fn upsert_workspace_binding_at(
    path: &Path,
    workspace_id: &str,
    scope: &str,
    target_id: Option<&str>,
    binding: LocalAuthBinding,
) -> Result<WorkspaceLocalBinding, String> {
    let mut store = load_bindings_at(path);
    let clean = binding.normalized();
    let ws = store
        .workspaces
        .entry(workspace_id.to_string())
        .or_default();

    match scope {
        "workspace" => {
            ws.default_auth = clean;
        }
        "folder" => {
            let folder = target_id
                .map(normalize_folder_path)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Folder path is required for folder binding".to_string())?;
            if clean.is_empty() {
                ws.folders.remove(&folder);
            } else {
                ws.folders.insert(folder, clean);
            }
        }
        "host" => {
            let host_id = target_id
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Host ID is required for host binding".to_string())?;
            if clean.is_empty() {
                ws.hosts.remove(host_id);
            } else {
                ws.hosts.insert(host_id.to_string(), clean);
            }
        }
        other => {
            return Err(format!("Invalid binding scope: {other}"));
        }
    }

    let snapshot = ws.clone();
    save_bindings_at(path, &store)?;
    Ok(snapshot)
}

pub fn delete_workspace_binding_at(
    path: &Path,
    workspace_id: &str,
    scope: &str,
    target_id: Option<&str>,
) -> Result<WorkspaceLocalBinding, String> {
    upsert_workspace_binding_at(path, workspace_id, scope, target_id, LocalAuthBinding::default())
}

fn overlay_auth(base: &mut LocalAuthBinding, higher: &LocalAuthBinding) {
    let apply = |dst: &mut Option<String>, src: &Option<String>| {
        if let Some(val) = src.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            *dst = Some(val.to_string());
        }
    };
    apply(&mut base.user, &higher.user);
    apply(&mut base.auth_method, &higher.auth_method);
    apply(&mut base.identity_id, &higher.identity_id);
    apply(&mut base.ssh_key_id, &higher.ssh_key_id);
    apply(&mut base.identity_file, &higher.identity_file);
    apply(&mut base.identity_agent, &higher.identity_agent);
    apply(&mut base.proxy_profile_id, &higher.proxy_profile_id);
}

fn folder_ancestors_shallow_to_deep(folder_path: &str) -> Vec<String> {
    let norm = normalize_folder_path(folder_path);
    if norm.is_empty() {
        return Vec::new();
    }
    if norm == crate::host_store::SSH_CONFIG_GROUP {
        return vec![norm];
    }
    let segs: Vec<&str> = norm.split('/').collect();
    let mut out = Vec::with_capacity(segs.len());
    let mut built = String::new();
    for seg in segs {
        if !built.is_empty() {
            built.push('/');
        }
        built.push_str(seg);
        out.push(built.clone());
    }
    out
}

fn apply_suggested_identity_fallback(
    resolved: &mut LocalAuthBinding,
    suggested_identity_name: Option<&str>,
    global_identities: &[IdentityItem],
    global_keys: &[SshKeyItem],
) {
    if resolved.identity_id.is_some() || resolved.ssh_key_id.is_some() {
        return;
    }
    let Some(target) = suggested_identity_name
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return;
    };
    let target_lc = target.to_lowercase();

    let id_matches: Vec<&IdentityItem> = global_identities
        .iter()
        .filter(|i| i.name.trim().to_lowercase() == target_lc)
        .collect();
    let key_matches: Vec<&SshKeyItem> = global_keys
        .iter()
        .filter(|k| k.name.trim().to_lowercase() == target_lc)
        .collect();

    if id_matches.len() + key_matches.len() != 1 {
        return;
    }
    if let Some(id_item) = id_matches.first() {
        resolved.identity_id = Some(id_item.id.clone());
        if resolved.auth_method.is_none() {
            resolved.auth_method = Some("identity".to_string());
        }
    } else if let Some(key_item) = key_matches.first() {
        resolved.ssh_key_id = Some(key_item.id.clone());
    }
}

pub fn resolve_local_auth_without_host(
    ws_binding: &WorkspaceLocalBinding,
    folder_path: &str,
    suggested_identity_name: Option<&str>,
    global_identities: &[IdentityItem],
    global_keys: &[SshKeyItem],
) -> LocalAuthBinding {
    let mut resolved = ws_binding.default_auth.normalized();
    for ancestor in folder_ancestors_shallow_to_deep(folder_path) {
        if let Some(folder_binding) = ws_binding.folders.get(&ancestor) {
            overlay_auth(&mut resolved, folder_binding);
        }
    }
    apply_suggested_identity_fallback(
        &mut resolved,
        suggested_identity_name,
        global_identities,
        global_keys,
    );
    resolved
}

pub fn resolve_local_auth(
    ws_binding: &WorkspaceLocalBinding,
    folder_path: &str,
    host_id: &str,
    suggested_identity_name: Option<&str>,
    global_identities: &[IdentityItem],
    global_keys: &[SshKeyItem],
) -> LocalAuthBinding {
    let mut resolved = ws_binding.default_auth.normalized();
    for ancestor in folder_ancestors_shallow_to_deep(folder_path) {
        if let Some(folder_binding) = ws_binding.folders.get(&ancestor) {
            overlay_auth(&mut resolved, folder_binding);
        }
    }
    if let Some(host_binding) = ws_binding.hosts.get(host_id) {
        overlay_auth(&mut resolved, host_binding);
    }
    apply_suggested_identity_fallback(
        &mut resolved,
        suggested_identity_name,
        global_identities,
        global_keys,
    );
    resolved
}

pub fn extract_host_local_overlay(host: &HostEntry) -> (LocalAuthBinding, LocalHostPrefs, HostEntry) {
    let auth = LocalAuthBinding {
        user: Some(host.user.clone()),
        auth_method: Some(host.auth_method.clone()),
        identity_id: host.identity_id.clone(),
        ssh_key_id: host.ssh_key_id.clone(),
        identity_file: host.identity_file.clone(),
        identity_agent: host.identity_agent.clone(),
        proxy_profile_id: host.proxy_profile_id.clone(),
    }
    .normalized();
    let prefs = LocalHostPrefs {
        startup_command: host.startup_command.clone(),
        env_vars: host.env_vars.clone(),
        show_status: host.show_status,
        selected_network_interface: host.selected_network_interface.clone(),
        selected_volume_device: host.selected_volume_device.clone(),
        pinned: false,
        orphaned_at: None,
    };
    let shared = HostEntry {
        user: String::new(),
        auth_method: "passwordOrKey".to_string(),
        identity_id: None,
        ssh_key_id: None,
        identity_file: None,
        identity_agent: None,
        proxy_profile_id: None,
        startup_command: String::new(),
        env_vars: String::new(),
        show_status: true,
        selected_network_interface: None,
        selected_volume_device: None,
        source: HostSource::Custom,
        ..host.clone()
    };
    (auth, prefs, shared)
}

pub fn apply_local_overlay_to_host(
    host: &HostEntry,
    ws_binding: &WorkspaceLocalBinding,
    suggested_identity_name: Option<&str>,
    global_identities: &[IdentityItem],
    global_keys: &[SshKeyItem],
) -> HostEntry {
    let auth = resolve_local_auth(
        ws_binding,
        &host.group,
        &host.id,
        suggested_identity_name,
        global_identities,
        global_keys,
    );
    let mut out = host.clone();
    if let Some(u) = auth.user {
        out.user = u;
    }
    if let Some(m) = auth.auth_method {
        out.auth_method = m;
    }
    if auth.identity_id.is_some() {
        out.identity_id = auth.identity_id;
    }
    if auth.ssh_key_id.is_some() {
        out.ssh_key_id = auth.ssh_key_id;
    }
    if auth.identity_file.is_some() {
        out.identity_file = auth.identity_file;
    }
    if auth.identity_agent.is_some() {
        out.identity_agent = auth.identity_agent;
    }
    if auth.proxy_profile_id.is_some() {
        out.proxy_profile_id = auth.proxy_profile_id;
    }
    if let Some(prefs) = ws_binding.host_prefs.get(&host.id) {
        out.startup_command = prefs.startup_command.clone();
        out.env_vars = prefs.env_vars.clone();
        out.show_status = prefs.show_status;
        out.selected_network_interface = prefs.selected_network_interface.clone();
        out.selected_volume_device = prefs.selected_volume_device.clone();
    }
    out
}

pub fn update_host_local_overlay_in_binding(
    ws_binding: &mut WorkspaceLocalBinding,
    incoming_host: &HostEntry,
    suggested_identity_name: Option<&str>,
    global_identities: &[IdentityItem],
    global_keys: &[SshKeyItem],
) -> HostEntry {
    let inherited = resolve_local_auth_without_host(
        ws_binding,
        &incoming_host.group,
        suggested_identity_name,
        global_identities,
        global_keys,
    );
    let (auth, mut prefs, shared) = extract_host_local_overlay(incoming_host);

    let diff_field = |next: &Option<String>, base: &Option<String>| -> Option<String> {
        if next == base {
            None
        } else {
            next.clone()
        }
    };

    let host_override = LocalAuthBinding {
        user: diff_field(&auth.user, &inherited.user),
        auth_method: diff_field(&auth.auth_method, &inherited.auth_method),
        identity_id: diff_field(&auth.identity_id, &inherited.identity_id),
        ssh_key_id: diff_field(&auth.ssh_key_id, &inherited.ssh_key_id),
        identity_file: diff_field(&auth.identity_file, &inherited.identity_file),
        identity_agent: diff_field(&auth.identity_agent, &inherited.identity_agent),
        proxy_profile_id: diff_field(&auth.proxy_profile_id, &inherited.proxy_profile_id),
    };

    if host_override.is_empty() {
        ws_binding.hosts.remove(&incoming_host.id);
    } else {
        ws_binding
            .hosts
            .insert(incoming_host.id.clone(), host_override);
    }

    if let Some(prev) = ws_binding.host_prefs.get(&incoming_host.id) {
        prefs.pinned = prev.pinned;
    }
    prefs.orphaned_at = None;
    ws_binding
        .host_prefs
        .insert(incoming_host.id.clone(), prefs);

    shared
}

pub fn mark_orphaned_host(ws_binding: &mut WorkspaceLocalBinding, host_id: &str, now: u64) {
    let prefs = ws_binding.host_prefs.entry(host_id.to_string()).or_default();
    if prefs.orphaned_at.is_none() {
        prefs.orphaned_at = Some(now);
    }
}

pub fn prune_expired_orphans(ws_binding: &mut WorkspaceLocalBinding, now: u64) -> usize {
    let expired: Vec<String> = ws_binding
        .host_prefs
        .iter()
        .filter_map(|(id, prefs)| {
            prefs.orphaned_at.and_then(|at| {
                if now.saturating_sub(at) >= ORPHAN_RETENTION_SECS {
                    Some(id.clone())
                } else {
                    None
                }
            })
        })
        .collect();
    let count = expired.len();
    for id in expired {
        ws_binding.host_prefs.remove(&id);
        ws_binding.hosts.remove(&id);
    }
    count
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ssh-box-ws-{tag}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn make_identity(id: &str, name: &str, user_name: &str) -> IdentityItem {
        IdentityItem {
            id: id.into(),
            name: name.into(),
            remark: String::new(),
            user_name: user_name.into(),
            ssh_key_id: None,
            has_password: false,
            created_date: 0,
        }
    }

    fn make_key(id: &str, name: &str) -> SshKeyItem {
        SshKeyItem {
            id: id.into(),
            name: name.into(),
            remark: String::new(),
            key_type: "ed25519".into(),
            public_key: "ssh-ed25519 AAAA".into(),
            private_key_path: "/tmp/nonexistent".into(),
            fingerprint: "SHA256:test".into(),
            has_passphrase: false,
            created_date: 0,
        }
    }

    #[test]
    fn migration_creates_personal_workspace_and_is_idempotent() {
        let dir = temp_dir("migration");
        let path = dir.join("workspaces.json");

        let first = ensure_workspaces_initialized_at(&path).unwrap();
        assert_eq!(first.active_workspace_id, PERSONAL_WORKSPACE_ID);
        assert_eq!(first.workspaces.len(), 1);
        assert_eq!(first.workspaces[0].id, PERSONAL_WORKSPACE_ID);
        assert_eq!(first.workspaces[0].name, "Personal");
        assert_eq!(first.workspaces[0].sync, WorkspaceSyncConfig::LocalOnly);

        let team = WorkspaceMeta {
            id: "team-prod".into(),
            name: "Team Prod".into(),
            remark: "Shared prod".into(),
            icon: None,
            color: Some("#38bdf8".into()),
            sync: WorkspaceSyncConfig::LocalOnly,
            created_date: 10,
            updated_date: 10,
        };
        upsert_workspace_meta_at(&path, team).unwrap();
        set_active_workspace_at(&path, "team-prod").unwrap();

        let second = ensure_workspaces_initialized_at(&path).unwrap();
        assert_eq!(second.active_workspace_id, "team-prod");
        assert_eq!(second.workspaces.len(), 2);
        assert_eq!(
            second
                .workspaces
                .iter()
                .filter(|w| w.id == PERSONAL_WORKSPACE_ID)
                .count(),
            1
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn local_auth_cascade_priority_host_over_deep_folder_over_shallow_over_default() {
        let identities = vec![
            make_identity("id:ops", "Prod Ops", "ops"),
            make_identity("id:dup1", "Shared Key", "a"),
            make_identity("id:dup2", "shared key", "b"),
        ];
        let keys = vec![make_key("key:bastion", "Bastion ED25519")];

        let mut ws = WorkspaceLocalBinding::default();
        ws.default_auth = LocalAuthBinding {
            user: Some("default-user".into()),
            auth_method: Some("passwordOrKey".into()),
            proxy_profile_id: Some("proxy:default".into()),
            ..Default::default()
        };
        ws.folders.insert(
            "Prod".into(),
            LocalAuthBinding {
                user: Some("prod-user".into()),
                proxy_profile_id: Some("proxy:prod".into()),
                ..Default::default()
            },
        );
        ws.folders.insert(
            "Prod/API".into(),
            LocalAuthBinding {
                user: Some("api-user".into()),
                ssh_key_id: Some("key:api".into()),
                ..Default::default()
            },
        );
        ws.folders.insert(
            "Prod/API/EU".into(),
            LocalAuthBinding {
                user: Some("eu-user".into()),
                ..Default::default()
            },
        );
        ws.hosts.insert(
            "custom:h1".into(),
            LocalAuthBinding {
                user: Some("host-user".into()),
                ..Default::default()
            },
        );

        let resolved = resolve_local_auth(
            &ws,
            " Prod / API / EU/ ",
            "custom:h1",
            None,
            &identities,
            &keys,
        );
        assert_eq!(resolved.user.as_deref(), Some("host-user"));
        assert_eq!(resolved.ssh_key_id.as_deref(), Some("key:api"));
        assert_eq!(resolved.proxy_profile_id.as_deref(), Some("proxy:prod"));
        assert_eq!(resolved.auth_method.as_deref(), Some("passwordOrKey"));

        // Without host override, deepest folder wins
        let no_host = resolve_local_auth(
            &ws,
            "Prod/API/EU",
            "custom:other",
            Some("prod ops"),
            &identities,
            &keys,
        );
        assert_eq!(no_host.user.as_deref(), Some("eu-user"));
        // Unique suggested identity fills identity_id only when neither identity_id nor ssh_key_id is set
        assert_eq!(no_host.identity_id, None);
        assert_eq!(no_host.ssh_key_id.as_deref(), Some("key:api"));

        // Suggested identity matches uniquely case-insensitively when unset
        let suggested_id = resolve_local_auth(
            &WorkspaceLocalBinding::default(),
            "Other",
            "custom:h2",
            Some("prod ops"),
            &identities,
            &keys,
        );
        assert_eq!(suggested_id.identity_id.as_deref(), Some("id:ops"));
        assert_eq!(suggested_id.auth_method.as_deref(), Some("identity"));

        // Suggested key matches uniquely case-insensitively when unset
        let suggested_key = resolve_local_auth(
            &WorkspaceLocalBinding::default(),
            "Other",
            "custom:h3",
            Some("BASTION ed25519"),
            &identities,
            &keys,
        );
        assert_eq!(suggested_key.ssh_key_id.as_deref(), Some("key:bastion"));

        // Ambiguous match (2 identities share same name case-insensitively) must NOT auto-select
        let ambiguous = resolve_local_auth(
            &WorkspaceLocalBinding::default(),
            "Other",
            "custom:h4",
            Some("shared key"),
            &identities,
            &keys,
        );
        assert_eq!(ambiguous.identity_id, None);
        assert_eq!(ambiguous.ssh_key_id, None);
    }

    #[test]
    fn soft_orphan_keeps_binding_for_30_days_then_prunes() {
        let mut ws = WorkspaceLocalBinding::default();
        ws.hosts.insert(
            "custom:old".into(),
            LocalAuthBinding {
                user: Some("alice".into()),
                ..Default::default()
            },
        );
        ws.hosts.insert(
            "custom:recent".into(),
            LocalAuthBinding {
                user: Some("bob".into()),
                ..Default::default()
            },
        );
        ws.host_prefs.insert("custom:old".into(), LocalHostPrefs::default());
        ws.host_prefs
            .insert("custom:recent".into(), LocalHostPrefs::default());

        let t0 = 1_700_000_000;
        mark_orphaned_host(&mut ws, "custom:old", t0);
        mark_orphaned_host(&mut ws, "custom:recent", t0 + 100);

        let just_before = t0 + ORPHAN_RETENTION_SECS - 1;
        assert_eq!(prune_expired_orphans(&mut ws, just_before), 0);
        assert!(ws.hosts.contains_key("custom:old"));
        assert!(ws.host_prefs.contains_key("custom:old"));

        let at_expiry = t0 + ORPHAN_RETENTION_SECS;
        assert_eq!(prune_expired_orphans(&mut ws, at_expiry), 1);
        assert!(!ws.hosts.contains_key("custom:old"));
        assert!(!ws.host_prefs.contains_key("custom:old"));
        assert!(ws.hosts.contains_key("custom:recent"));
        assert!(ws.host_prefs.contains_key("custom:recent"));
    }

    #[test]
    fn rejects_repo_url_with_embedded_credentials() {
        assert!(validate_repo_url_no_embedded_creds("https://token@github.com/org/repo.git").is_err());
        assert!(
            validate_repo_url_no_embedded_creds("https://user:pass@gitlab.com/org/repo.git").is_err()
        );
        assert!(validate_repo_url_no_embedded_creds("http://u:p@host/r.git").is_err());
        assert!(validate_repo_url_no_embedded_creds("ssh://user:pass@host/org/repo.git").is_err());
        assert!(validate_repo_url_no_embedded_creds("-u=evil").is_err());
        assert!(validate_repo_url_no_embedded_creds("   ").is_err());

        assert!(validate_repo_url_no_embedded_creds("https://github.com/org/repo.git").is_ok());
        assert!(validate_repo_url_no_embedded_creds("git@github.com:org/repo.git").is_ok());
        assert!(validate_repo_url_no_embedded_creds("ssh://git@gitlab.com/org/repo.git").is_ok());
    }

    #[test]
    fn rejects_subdir_path_traversal() {
        assert!(validate_relative_subdir("../outside").is_err());
        assert!(validate_relative_subdir("a/../b").is_err());
        assert!(validate_relative_subdir("/abs/path").is_err());
        assert!(validate_relative_subdir(r"a\b").is_err());
        assert!(validate_relative_subdir("C:foo").is_err());
        assert!(validate_relative_subdir("bad\npath").is_err());

        assert_eq!(validate_relative_subdir("").unwrap(), "");
        assert_eq!(
            validate_relative_subdir("workspaces/prod").unwrap(),
            "workspaces/prod"
        );
        assert_eq!(
            validate_relative_subdir(" workspaces / prod/ ").unwrap(),
            "workspaces/prod"
        );
    }

    #[test]
    fn sync_config_serde_roundtrip() {
        let local: WorkspaceSyncConfig = serde_json::from_str(r#"{"kind":"localOnly"}"#).unwrap();
        assert_eq!(local, WorkspaceSyncConfig::LocalOnly);

        let git = WorkspaceSyncConfig::Git(GitSyncConfig {
            repo_url: "https://github.com/org/infra.git".into(),
            branch: "main".into(),
            subdir: "workspaces/prod".into(),
            auth_mode: GitAuthMode::HttpsPat {
                username: Some("oauth2".into()),
            },
            read_only: true,
            auto_pull_on_launch: true,
            auto_sync_interval_mins: 15,
            auto_sync_on_change: false,
            auto_sync_delay_secs: 60,
            sync_scopes: SyncScopeConfig::default(),
        });
        let git_json = serde_json::to_string(&git).unwrap();
        assert!(git_json.contains(r#""kind":"git""#));
        assert!(git_json.contains(r#""type":"httpsPat""#));
        assert_eq!(
            serde_json::from_str::<WorkspaceSyncConfig>(&git_json).unwrap(),
            git
        );

        let folder = WorkspaceSyncConfig::SharedFolder(FolderSyncConfig {
            folder_path: "/tmp/shared-ws".into(),
            read_only: false,
            auto_sync_on_launch: true,
            auto_sync_on_change: false,
            auto_sync_delay_secs: 30,
            sync_scopes: SyncScopeConfig::default(),
        });
        let folder_json = serde_json::to_string(&folder).unwrap();
        assert!(folder_json.contains(r#""kind":"sharedFolder""#));
        assert_eq!(
            serde_json::from_str::<WorkspaceSyncConfig>(&folder_json).unwrap(),
            folder
        );
    }

    #[test]
    fn sync_scopes_default_effective_and_backward_compat_serde() {
        let def = SyncScopeConfig::default();
        assert!(def.machines && def.notes && def.topologies && def.snippets && def.port_forwards && def.layouts);

        let no_machines = SyncScopeConfig {
            machines: false,
            notes: true,
            ..Default::default()
        };
        assert!(!no_machines.effective().notes);

        // Legacy folder config omitting new fields defaults auto_sync_on_change to false and all scopes true
        let legacy_folder: WorkspaceSyncConfig =
            serde_json::from_str(r#"{"kind":"sharedFolder","folderPath":"/tmp/s"}"#).unwrap();
        match legacy_folder {
            WorkspaceSyncConfig::SharedFolder(cfg) => {
                assert!(!cfg.auto_sync_on_change);
                assert_eq!(cfg.auto_sync_delay_secs, 30);
                assert_eq!(cfg.sync_scopes, SyncScopeConfig::default());
            }
            _ => panic!("expected SharedFolder"),
        }

        // Legacy git config omitting new fields
        let legacy_git: WorkspaceSyncConfig = serde_json::from_str(
            r#"{"kind":"git","repoUrl":"https://github.com/org/repo.git","authMode":{"type":"system"}}"#,
        )
        .unwrap();
        match legacy_git {
            WorkspaceSyncConfig::Git(cfg) => {
                assert!(!cfg.auto_sync_on_change);
                assert_eq!(cfg.auto_sync_delay_secs, 60);
                assert_eq!(cfg.sync_scopes, SyncScopeConfig::default());
            }
            _ => panic!("expected Git"),
        }

        // Clamping via upsert_workspace_meta_at
        let dir = temp_dir("clamp");
        let path = dir.join("workspaces.json");
        let meta = WorkspaceMeta {
            id: "team-clamp".into(),
            name: "Clamp".into(),
            remark: String::new(),
            icon: None,
            color: None,
            sync: WorkspaceSyncConfig::SharedFolder(FolderSyncConfig {
                folder_path: "/tmp/s".into(),
                read_only: false,
                auto_sync_on_launch: true,
                auto_sync_on_change: true,
                auto_sync_delay_secs: 2,
                sync_scopes: SyncScopeConfig {
                    machines: false,
                    notes: true,
                    ..Default::default()
                },
            }),
            created_date: 1,
            updated_date: 1,
        };
        let store = upsert_workspace_meta_at(&path, meta).unwrap();
        let saved = store.workspaces.iter().find(|w| w.id == "team-clamp").unwrap();
        match &saved.sync {
            WorkspaceSyncConfig::SharedFolder(cfg) => {
                assert_eq!(cfg.auto_sync_delay_secs, 10);
                assert!(!cfg.sync_scopes.notes);
            }
            _ => panic!("expected SharedFolder"),
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn extract_and_materialize_preserves_inherited_defaults_without_locking_host_override() {
        let mut ws = WorkspaceLocalBinding::default();
        ws.default_auth = LocalAuthBinding {
            user: Some("team-user".into()),
            auth_method: Some("passwordOrKey".into()),
            ..Default::default()
        };
        ws.folders.insert(
            "Prod".into(),
            LocalAuthBinding {
                ssh_key_id: Some("key:prod".into()),
                ..Default::default()
            },
        );
        let base_host = HostEntry {
            id: "custom:w1".into(),
            alias: "web-1".into(),
            hostname: "10.0.0.1".into(),
            user: "team-user".into(),
            port: 22,
            group: "Prod".into(),
            ssh_key_id: Some("key:prod".into()),
            startup_command: "htop".into(),
            env_vars: "FOO=bar".into(),
            show_status: false,
            ..Default::default()
        };

        let sanitized =
            update_host_local_overlay_in_binding(&mut ws, &base_host, None, &[], &[]);
        assert_eq!(sanitized.user, "");
        assert_eq!(sanitized.ssh_key_id, None);
        assert_eq!(sanitized.startup_command, "");
        assert_eq!(sanitized.env_vars, "");
        assert!(sanitized.show_status);
        // Because user & ssh_key_id matched inherited folder/workspace defaults, no host override was locked
        assert!(!ws.hosts.contains_key("custom:w1"));
        let prefs = ws.host_prefs.get("custom:w1").unwrap();
        assert_eq!(prefs.startup_command, "htop");
        assert_eq!(prefs.env_vars, "FOO=bar");
        assert!(!prefs.show_status);

        // Changing folder/workspace default now flows through cleanly to web-1
        ws.default_auth.user = Some("rotated-user".into());
        let materialized = apply_local_overlay_to_host(&sanitized, &ws, None, &[], &[]);
        assert_eq!(materialized.user, "rotated-user");
        assert_eq!(materialized.ssh_key_id.as_deref(), Some("key:prod"));
        assert_eq!(materialized.startup_command, "htop");
        assert_eq!(materialized.env_vars, "FOO=bar");
        assert!(!materialized.show_status);

        // Explicit host user override is recorded only for the changed field
        let mut edited = materialized.clone();
        edited.user = "override-user".into();
        let _ = update_host_local_overlay_in_binding(&mut ws, &edited, None, &[], &[]);
        let host_ov = ws.hosts.get("custom:w1").unwrap();
        assert_eq!(host_ov.user.as_deref(), Some("override-user"));
        assert_eq!(host_ov.ssh_key_id, None);

        // Default LocalHostPrefs keeps show_status = true
        assert!(LocalHostPrefs::default().show_status);
    }
}
