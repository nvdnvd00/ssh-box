use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

static APP_DATA_DIR_OVERRIDE: OnceLock<PathBuf> = OnceLock::new();

pub fn set_app_data_dir(dir: PathBuf) {
    let _ = std::fs::create_dir_all(&dir);
    let _ = APP_DATA_DIR_OVERRIDE.set(dir);
}

/// Identifier before the rename to com.neos.sshbox; its data dir sits next to the current one.
const LEGACY_IDENTIFIER: &str = "com.darien.sshbox";

/// First start after the identifier rename: copy the old data dir into `new_dir` (only while
/// `new_dir` is missing or empty). The old dir is left as is so a rolled-back install still
/// has its data. Returns the dir to use; on a failed copy that is the old dir, so this run
/// still sees the user's data and the copy is retried on the next start.
pub fn migrate_legacy_data_dir(new_dir: PathBuf) -> PathBuf {
    let Some(old_dir) = new_dir.parent().map(|p| p.join(LEGACY_IDENTIFIER)) else {
        return new_dir;
    };
    let _ = std::fs::remove_dir(&new_dir); // only succeeds when it is empty
    if new_dir.exists() || !old_dir.is_dir() {
        return new_dir;
    }
    let mut tmp = new_dir.clone().into_os_string();
    tmp.push(".migrating");
    let tmp = PathBuf::from(tmp);
    let _ = std::fs::remove_dir_all(&tmp); // left over from an interrupted copy
    let copied = copy_dir(&old_dir, &tmp)
        .and_then(|_| rebase_key_paths(&tmp.join("resources.json"), &old_dir, &new_dir))
        .and_then(|_| std::fs::rename(&tmp, &new_dir));
    match copied {
        Ok(()) => new_dir,
        Err(e) => {
            eprintln!(
                "ssh-box: copying {} failed ({e}), using it in place",
                old_dir.display()
            );
            old_dir
        }
    }
}

fn copy_dir(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let to = dst.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &to)?;
        } else {
            std::fs::copy(entry.path(), &to)?; // keeps file mode, e.g. 0600 private keys
        }
    }
    Ok(())
}

// resources.json stores absolute paths of the app-managed keys, so they still point into the
// old dir after the copy. Keys the user keeps elsewhere are left alone.
fn rebase_key_paths(store: &Path, old_dir: &Path, new_dir: &Path) -> std::io::Result<()> {
    let mut data = crate::resources::load_resources_at(store);
    let mut changed = false;
    for key in &mut data.ssh_keys {
        if let Ok(rest) = Path::new(&key.private_key_path).strip_prefix(old_dir) {
            key.private_key_path = new_dir.join(rest).to_string_lossy().to_string();
            changed = true;
        }
    }
    // Only save when something moved: an unreadable file loads as empty and must not be
    // written back over the copy.
    if changed {
        crate::resources::save_resources_at(store, &data).map_err(std::io::Error::other)?;
    }
    Ok(())
}

pub fn app_home_dir() -> PathBuf {
    if let Some(dir) = APP_DATA_DIR_OVERRIDE.get() {
        let home = dir.join("home");
        let _ = std::fs::create_dir_all(&home);
        if cfg!(any(target_os = "android", target_os = "ios")) {
            return home;
        }
    }
    dirs::home_dir().unwrap_or_else(|| {
        let fallback = std::env::temp_dir().join("ssh-box-home");
        let _ = std::fs::create_dir_all(&fallback);
        fallback
    })
}

pub fn app_config_dir() -> PathBuf {
    if let Some(dir) = APP_DATA_DIR_OVERRIDE.get() {
        return dir.clone();
    }
    if let Some(cfg) = dirs::config_dir() {
        return cfg.join("ssh-box");
    }
    app_home_dir().join(".config").join("ssh-box")
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HostEntry {
    pub id: String,
    pub alias: String,
    pub hostname: String,
    pub user: String,
    pub port: u16,
    #[serde(default)]
    pub identity_file: Option<String>,
    #[serde(default)]
    pub identity_agent: Option<String>,
    #[serde(default)]
    pub group: String,
    pub source: HostSource,
    #[serde(default)]
    pub remark: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default = "default_auth_method")]
    pub auth_method: String,
    #[serde(default)]
    pub identity_id: Option<String>,
    #[serde(default)]
    pub ssh_key_id: Option<String>,
    #[serde(default)]
    pub proxy_profile_id: Option<String>,
    #[serde(default)]
    pub jump_host_id: Option<String>,
    #[serde(default = "default_true")]
    pub show_status: bool,
    #[serde(default)]
    pub default_sftp_path: String,
    #[serde(default)]
    pub selected_network_interface: Option<String>,
    #[serde(default)]
    pub selected_volume_device: Option<String>,
    #[serde(default)]
    pub agent_forwarding: bool,
    #[serde(default)]
    pub startup_command: String,
    #[serde(default)]
    pub env_vars: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub note_updated_at: u64,
    #[serde(default)]
    pub created_date: u64,
    #[serde(default = "default_personal_workspace_id")]
    pub workspace_id: String,
    #[serde(default)]
    pub suggested_identity_name: Option<String>,
}

pub fn default_personal_workspace_id() -> String {
    crate::workspace_store::default_personal_workspace_id()
}

fn default_auth_method() -> String {
    "passwordOrKey".to_string()
}

fn default_true() -> bool {
    true
}

impl Default for HostEntry {
    fn default() -> Self {
        Self {
            id: String::new(),
            alias: String::new(),
            hostname: String::new(),
            user: "root".to_string(),
            port: 22,
            identity_file: None,
            identity_agent: None,
            group: "Production".to_string(),
            source: HostSource::Custom,
            remark: String::new(),
            tags: Vec::new(),
            auth_method: default_auth_method(),
            identity_id: None,
            ssh_key_id: None,
            proxy_profile_id: None,
            jump_host_id: None,
            show_status: true,
            default_sftp_path: String::new(),
            selected_network_interface: None,
            selected_volume_device: None,
            agent_forwarding: false,
            startup_command: String::new(),
            env_vars: String::new(),
            note: String::new(),
            note_updated_at: 0,
            created_date: 0,
            workspace_id: default_personal_workspace_id(),
            suggested_identity_name: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum HostSource {
    SshConfig,
    Custom,
}

pub fn parse_ssh_config_str(input: &str) -> Vec<HostEntry> {
    let mut hosts = Vec::new();
    let mut current_aliases: Vec<String> = Vec::new();
    let mut fields: BTreeMap<String, String> = BTreeMap::new();
    let mut wildcard_defaults: BTreeMap<String, String> = BTreeMap::new();
    let mut raw_proxy_jumps: Vec<(usize, String)> = Vec::new();

    let flush = |aliases: &mut Vec<String>,
                 map: &mut BTreeMap<String, String>,
                 defaults: &mut BTreeMap<String, String>,
                 raw_jumps: &mut Vec<(usize, String)>,
                 out: &mut Vec<HostEntry>| {
        for alias in aliases.drain(..) {
            if alias == "*" {
                for (k, v) in map.iter() {
                    defaults.entry(k.clone()).or_insert_with(|| v.clone());
                }
                continue;
            }
            if alias.contains('*') || alias.contains('?') {
                continue;
            }
            let hostname = map
                .get("hostname")
                .cloned()
                .unwrap_or_else(|| alias.clone());
            let user = map
                .get("user")
                .cloned()
                .unwrap_or_else(|| {
                    std::env::var("USER")
                        .or_else(|_| std::env::var("USERNAME"))
                        .unwrap_or_else(|_| "root".into())
                });
            let port = map
                .get("port")
                .and_then(|p| p.parse::<u16>().ok())
                .unwrap_or(22);
            let identity_file = map.get("identityfile").cloned();
            let identity_agent = map.get("identityagent").cloned();
            let agent_forwarding = map
                .get("forwardagent")
                .map(|v| v.eq_ignore_ascii_case("yes") || v.eq_ignore_ascii_case("true"))
                .unwrap_or(false);
            if let Some(pj) = map.get("proxyjump") {
                raw_jumps.push((out.len(), pj.clone()));
            }
            out.push(HostEntry {
                id: format!("sshcfg:{alias}"),
                alias,
                hostname,
                user,
                port,
                identity_file,
                identity_agent,
                agent_forwarding,
                group: "~/.ssh/config".into(),
                source: HostSource::SshConfig,
                ..Default::default()
            });
        }
        map.clear();
    };

    for raw_line in input.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        let mut parts = line.splitn(2, |c: char| c.is_whitespace() || c == '=');
        let key = parts.next().unwrap_or("").trim().to_ascii_lowercase();
        let val = parts
            .next()
            .unwrap_or("")
            .trim()
            .trim_start_matches('=')
            .trim()
            .trim_matches('"');
        if key == "host" {
            flush(
                &mut current_aliases,
                &mut fields,
                &mut wildcard_defaults,
                &mut raw_proxy_jumps,
                &mut hosts,
            );
            current_aliases = val.split_whitespace().map(|s| s.to_string()).collect();
        } else if !current_aliases.is_empty() && !val.is_empty() {
            fields.entry(key).or_insert_with(|| val.to_string());
        }
    }
    flush(
        &mut current_aliases,
        &mut fields,
        &mut wildcard_defaults,
        &mut raw_proxy_jumps,
        &mut hosts,
    );

    let known_aliases: std::collections::HashSet<String> =
        hosts.iter().map(|h| h.alias.clone()).collect();
    let default_proxy_jump = wildcard_defaults.get("proxyjump").cloned();
    let explicit_jump_indices: std::collections::HashMap<usize, String> =
        raw_proxy_jumps.into_iter().collect();

    for (idx, host) in hosts.iter_mut().enumerate() {
        if host.identity_file.is_none() {
            host.identity_file = wildcard_defaults.get("identityfile").cloned();
        }
        if host.identity_agent.is_none() {
            host.identity_agent = wildcard_defaults.get("identityagent").cloned();
        }
        let raw_pj = explicit_jump_indices
            .get(&idx)
            .or(default_proxy_jump.as_ref());
        if let Some(pj) = raw_pj {
            let trimmed = pj.trim();
            if !trimmed.is_empty() && !trimmed.eq_ignore_ascii_case("none") {
                let mapped: Vec<String> = trimmed
                    .split(',')
                    .map(str::trim)
                    .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("none"))
                    .map(|seg| {
                        if !seg.contains('@')
                            && !seg.contains(':')
                            && known_aliases.contains(seg)
                        {
                            format!("sshcfg:{seg}")
                        } else {
                            seg.to_string()
                        }
                    })
                    .collect();
                if !mapped.is_empty() {
                    host.jump_host_id = Some(mapped.join(","));
                }
            }
        }
    }

    hosts
}

pub fn load_merged_hosts(ssh_config_path: &Path, custom_json_path: &Path) -> Vec<HostEntry> {
    let mut result = Vec::new();
    if let Ok(raw) = std::fs::read_to_string(ssh_config_path) {
        result.extend(parse_ssh_config_str(&raw));
    }
    if let Ok(raw) = std::fs::read_to_string(custom_json_path) {
        if let Ok(custom) = serde_json::from_str::<Vec<HostEntry>>(&raw) {
            for mut host in custom {
                let is_sshcfg = host.id.starts_with("sshcfg:");
                if is_sshcfg || host.workspace_id.trim().is_empty() {
                    host.workspace_id = default_personal_workspace_id();
                }
                // An edited ~/.ssh/config host is saved under its sshcfg: id and
                // replaces the parsed one.
                // ponytail: whole-entry override, so later HostName/User/Port edits
                // in ~/.ssh/config are shadowed; overlay only app fields if that bites.
                match result.iter_mut().find(|h| h.id == host.id) {
                    Some(existing) => {
                        *existing = HostEntry {
                            source: HostSource::SshConfig,
                            workspace_id: default_personal_workspace_id(),
                            ..host
                        }
                    }
                    None => result.push(host),
                }
            }
        }
    }
    result
}

pub(crate) fn read_custom_hosts(custom_json_path: &Path) -> Vec<HostEntry> {
    std::fs::read_to_string(custom_json_path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<HostEntry>>(&raw).ok())
        .unwrap_or_default()
}

pub(crate) fn write_custom_hosts(custom_json_path: &Path, list: &[HostEntry]) -> Result<(), String> {
    if let Some(parent) = custom_json_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(list).map_err(|e| e.to_string())?;
    std::fs::write(custom_json_path, json).map_err(|e| e.to_string())
}

pub fn load_materialized_hosts_at(
    ssh_config_path: &Path,
    custom_json_path: &Path,
    bindings: &crate::workspace_store::WorkspaceBindingsStore,
    global_identities: &[crate::resources::IdentityItem],
    global_keys: &[crate::resources::SshKeyItem],
) -> Vec<HostEntry> {
    load_merged_hosts(ssh_config_path, custom_json_path)
        .into_iter()
        .map(|host| {
            if host.source == HostSource::SshConfig
                || host.id.starts_with("sshcfg:")
                || host.workspace_id == crate::workspace_store::PERSONAL_WORKSPACE_ID
            {
                return host;
            }
            let default_binding = crate::workspace_store::WorkspaceLocalBinding::default();
            let ws_binding = bindings
                .workspaces
                .get(&host.workspace_id)
                .unwrap_or(&default_binding);
            crate::workspace_store::apply_local_overlay_to_host(
                &host,
                ws_binding,
                host.suggested_identity_name.as_deref(),
                global_identities,
                global_keys,
            )
        })
        .collect()
}

pub fn upsert_custom_host_at(
    custom_json_path: &Path,
    mut entry: HostEntry,
) -> Result<Vec<HostEntry>, String> {
    entry.source = HostSource::Custom;
    if entry.id.trim().is_empty() {
        entry.id = format!("custom:{}", uuid::Uuid::new_v4());
    }
    if entry.workspace_id.trim().is_empty() {
        entry.workspace_id = default_personal_workspace_id();
    }
    if entry.id.starts_with("sshcfg:")
        && entry.workspace_id != crate::workspace_store::PERSONAL_WORKSPACE_ID
    {
        return Err("Hosts from ~/.ssh/config must stay in the Personal workspace".to_string());
    }
    if entry.group.trim().is_empty() {
        entry.group = "Custom Hosts".into();
    }
    if entry.created_date == 0 {
        entry.created_date = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
    }
    let mut list = read_custom_hosts(custom_json_path);
    if let Some(existing) = list.iter_mut().find(|h| h.id == entry.id) {
        *existing = entry;
    } else {
        list.push(entry);
    }
    write_custom_hosts(custom_json_path, &list)?;
    Ok(list)
}

pub fn delete_custom_host_at(
    custom_json_path: &Path,
    host_id: &str,
) -> Result<Vec<HostEntry>, String> {
    let mut list = read_custom_hosts(custom_json_path);
    list.retain(|h| h.id != host_id);
    write_custom_hosts(custom_json_path, &list)?;
    Ok(list)
}

pub fn update_host_note_at(
    ssh_cfg_path: &Path,
    custom_json_path: &Path,
    host_id: &str,
    note: &str,
) -> Result<Vec<HostEntry>, String> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let updated_at = if note.trim().is_empty() { 0 } else { now };

    let mut list = read_custom_hosts(custom_json_path);
    if let Some(entry) = list.iter_mut().find(|h| h.id == host_id) {
        entry.note = note.to_string();
        entry.note_updated_at = updated_at;
    } else {
        let merged = load_merged_hosts(ssh_cfg_path, custom_json_path);
        let Some(mut cloned) = merged.into_iter().find(|h| h.id == host_id) else {
            return Err(format!("Host not found: {host_id}"));
        };
        if cloned.created_date == 0 {
            cloned.created_date = now;
        }
        cloned.note = note.to_string();
        cloned.note_updated_at = updated_at;
        list.push(cloned);
    }

    write_custom_hosts(custom_json_path, &list)?;
    Ok(load_merged_hosts(ssh_cfg_path, custom_json_path))
}

pub fn remove_tag_from_hosts_at(custom_json_path: &Path, tag_name: &str) -> Result<(), String> {
    let mut list = read_custom_hosts(custom_json_path);
    let mut changed = false;
    for host in &mut list {
        let before = host.tags.len();
        host.tags.retain(|t| t != tag_name);
        changed |= host.tags.len() != before;
    }
    // Skip the write when nothing matched, so an unreadable hosts.json is never overwritten.
    if changed {
        write_custom_hosts(custom_json_path, &list)?;
    }
    Ok(())
}

pub const SSH_CONFIG_GROUP: &str = "~/.ssh/config";

pub fn normalize_folder_path(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed == SSH_CONFIG_GROUP {
        return SSH_CONFIG_GROUP.to_string();
    }
    trimmed
        .split('/')
        .map(str::trim)
        .filter(|seg| !seg.is_empty())
        .collect::<Vec<_>>()
        .join("/")
}

pub fn folder_matches_prefix(group: &str, prefix: &str) -> bool {
    let g = normalize_folder_path(group);
    let p = normalize_folder_path(prefix);
    if p.is_empty() {
        return true;
    }
    if g == p {
        return true;
    }
    if p == SSH_CONFIG_GROUP || g == SSH_CONFIG_GROUP {
        return false;
    }
    g.starts_with(&format!("{p}/"))
}

pub fn rename_folder_prefix(group: &str, old_prefix: &str, new_prefix: &str) -> Option<String> {
    let g = normalize_folder_path(group);
    let old_p = normalize_folder_path(old_prefix);
    let new_p = normalize_folder_path(new_prefix);
    if old_p.is_empty() || new_p.is_empty() {
        return None;
    }
    if g == old_p {
        return Some(new_p);
    }
    if old_p == SSH_CONFIG_GROUP || g == SSH_CONFIG_GROUP {
        return None;
    }
    g.strip_prefix(&format!("{old_p}/"))
        .map(|rest| format!("{new_p}/{rest}"))
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkHostPatch {
    pub group: Option<String>,
    pub add_tags: Option<Vec<String>>,
    pub remove_tags: Option<Vec<String>>,
    pub user: Option<String>,
    pub port: Option<u16>,
    pub auth_method: Option<String>,
    pub identity_id: Option<Option<String>>,
    pub ssh_key_id: Option<Option<String>>,
    pub proxy_profile_id: Option<Option<String>>,
    pub show_status: Option<bool>,
    pub agent_forwarding: Option<bool>,
}

pub fn bulk_update_hosts_at(
    ssh_cfg_path: &Path,
    custom_json_path: &Path,
    host_ids: &[String],
    patch: &BulkHostPatch,
) -> Result<Vec<HostEntry>, String> {
    if host_ids.is_empty() {
        return Ok(load_merged_hosts(ssh_cfg_path, custom_json_path));
    }
    let merged = load_merged_hosts(ssh_cfg_path, custom_json_path);
    let mut list = read_custom_hosts(custom_json_path);
    let mut changed = false;

    let normalized_group = patch
        .group
        .as_deref()
        .map(normalize_folder_path)
        .filter(|g| !g.is_empty());

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    for host_id in host_ids {
        let Some(pos) = list.iter().position(|h| &h.id == host_id) else {
            let Some(mut cloned) = merged.iter().find(|h| &h.id == host_id).cloned() else {
                continue;
            };
            if cloned.created_date == 0 {
                cloned.created_date = now;
            }
            apply_bulk_patch_to_host(&mut cloned, patch, normalized_group.as_deref());
            list.push(cloned);
            changed = true;
            continue;
        };
        apply_bulk_patch_to_host(&mut list[pos], patch, normalized_group.as_deref());
        changed = true;
    }

    if changed {
        write_custom_hosts(custom_json_path, &list)?;
    }
    Ok(load_merged_hosts(ssh_cfg_path, custom_json_path))
}

fn apply_bulk_patch_to_host(
    host: &mut HostEntry,
    patch: &BulkHostPatch,
    normalized_group: Option<&str>,
) {
    if let Some(group) = normalized_group {
        host.group = group.to_string();
    }
    if let Some(ref remove_tags) = patch.remove_tags {
        if !remove_tags.is_empty() {
            host.tags.retain(|t| !remove_tags.contains(t));
        }
    }
    if let Some(ref add_tags) = patch.add_tags {
        for tag in add_tags {
            let clean = tag.trim();
            if !clean.is_empty() && !host.tags.iter().any(|t| t == clean) {
                host.tags.push(clean.to_string());
            }
        }
    }
    if let Some(ref user) = patch.user {
        let clean = user.trim();
        if !clean.is_empty() {
            host.user = clean.to_string();
        }
    }
    if let Some(port) = patch.port {
        if port > 0 {
            host.port = port;
        }
    }
    if let Some(ref auth_method) = patch.auth_method {
        let clean = auth_method.trim();
        if !clean.is_empty() {
            host.auth_method = clean.to_string();
        }
    }
    if let Some(ref identity_id) = patch.identity_id {
        host.identity_id = identity_id.clone().filter(|s| !s.trim().is_empty());
    }
    if let Some(ref ssh_key_id) = patch.ssh_key_id {
        host.ssh_key_id = ssh_key_id.clone().filter(|s| !s.trim().is_empty());
    }
    if let Some(ref proxy_profile_id) = patch.proxy_profile_id {
        host.proxy_profile_id = proxy_profile_id.clone().filter(|s| !s.trim().is_empty());
    }
    if let Some(show_status) = patch.show_status {
        host.show_status = show_status;
    }
    if let Some(agent_forwarding) = patch.agent_forwarding {
        host.agent_forwarding = agent_forwarding;
    }
}

pub fn bulk_delete_hosts_at(
    ssh_cfg_path: &Path,
    custom_json_path: &Path,
    host_ids: &[String],
) -> Result<Vec<HostEntry>, String> {
    let delete_ids: Vec<&str> = host_ids
        .iter()
        .map(String::as_str)
        .filter(|id| !id.starts_with("sshcfg:"))
        .collect();
    if delete_ids.is_empty() {
        return Ok(load_merged_hosts(ssh_cfg_path, custom_json_path));
    }
    let mut list = read_custom_hosts(custom_json_path);
    let before = list.len();
    list.retain(|h| !delete_ids.contains(&h.id.as_str()));
    if list.len() != before {
        write_custom_hosts(custom_json_path, &list)?;
    }
    Ok(load_merged_hosts(ssh_cfg_path, custom_json_path))
}

pub fn rename_group_in_hosts_at(
    ssh_cfg_path: &Path,
    custom_json_path: &Path,
    old_prefix: &str,
    new_prefix: &str,
) -> Result<(), String> {
    let old_norm = normalize_folder_path(old_prefix);
    let new_norm = normalize_folder_path(new_prefix);
    if old_norm.is_empty() || new_norm.is_empty() || old_norm == new_norm {
        return Ok(());
    }
    let merged = load_merged_hosts(ssh_cfg_path, custom_json_path);
    let mut list = read_custom_hosts(custom_json_path);
    let mut changed = false;

    for host in &mut list {
        if let Some(next_group) = rename_folder_prefix(&host.group, &old_norm, &new_norm) {
            host.group = next_group;
            changed = true;
        }
    }
    for host in merged {
        if list.iter().any(|existing| existing.id == host.id) {
            continue;
        }
        if let Some(next_group) = rename_folder_prefix(&host.group, &old_norm, &new_norm) {
            let mut overridden = host;
            overridden.group = next_group;
            list.push(overridden);
            changed = true;
        }
    }

    if changed {
        write_custom_hosts(custom_json_path, &list)?;
    }
    Ok(())
}

pub fn reassign_deleted_group_in_hosts_at(
    custom_json_path: &Path,
    deleted_prefix: &str,
    fallback_group: &str,
) -> Result<(), String> {
    let deleted_norm = normalize_folder_path(deleted_prefix);
    if deleted_norm.is_empty() {
        return Ok(());
    }
    let fallback_norm = normalize_folder_path(fallback_group);
    let target = if fallback_norm.is_empty() {
        "Custom Hosts".to_string()
    } else {
        fallback_norm
    };
    let mut list = read_custom_hosts(custom_json_path);
    let mut changed = false;
    for host in &mut list {
        if folder_matches_prefix(&host.group, &deleted_norm) {
            host.group = target.clone();
            changed = true;
        }
    }
    if changed {
        write_custom_hosts(custom_json_path, &list)?;
    }
    Ok(())
}

pub fn default_paths() -> (PathBuf, PathBuf) {
    let home = app_home_dir();
    let ssh_cfg = home.join(".ssh").join("config");
    let custom_cfg = app_config_dir().join("hosts.json");
    (ssh_cfg, custom_cfg)
}

pub fn load_all_hosts() -> Vec<HostEntry> {
    let (ssh_cfg, custom_cfg) = default_paths();
    let bindings = crate::workspace_store::load_bindings();
    let res = crate::resources::load_resources();
    load_materialized_hosts_at(&ssh_cfg, &custom_cfg, &bindings, &res.identities, &res.ssh_keys)
}

pub fn upsert_custom_host(entry: HostEntry) -> Result<Vec<HostEntry>, String> {
    let (_, custom_cfg) = default_paths();
    upsert_custom_host_at(&custom_cfg, entry)?;
    Ok(load_all_hosts())
}

pub fn remove_tag_from_hosts(tag_name: &str) -> Result<(), String> {
    let (_, custom_cfg) = default_paths();
    remove_tag_from_hosts_at(&custom_cfg, tag_name)
}

pub fn delete_custom_host(host_id: &str) -> Result<Vec<HostEntry>, String> {
    let (_, custom_cfg) = default_paths();
    delete_custom_host_at(&custom_cfg, host_id)?;
    Ok(load_all_hosts())
}

pub fn update_host_note(host_id: &str, note: &str) -> Result<Vec<HostEntry>, String> {
    let (ssh_cfg, custom_cfg) = default_paths();
    update_host_note_at(&ssh_cfg, &custom_cfg, host_id, note)?;
    Ok(load_all_hosts())
}

pub fn bulk_update_hosts(
    host_ids: &[String],
    patch: &BulkHostPatch,
) -> Result<Vec<HostEntry>, String> {
    let (ssh_cfg, custom_cfg) = default_paths();
    bulk_update_hosts_at(&ssh_cfg, &custom_cfg, host_ids, patch)?;
    Ok(load_all_hosts())
}

pub fn bulk_delete_hosts(host_ids: &[String]) -> Result<Vec<HostEntry>, String> {
    let (ssh_cfg, custom_cfg) = default_paths();
    bulk_delete_hosts_at(&ssh_cfg, &custom_cfg, host_ids)?;
    Ok(load_all_hosts())
}

pub fn rename_group_in_hosts(old_prefix: &str, new_prefix: &str) -> Result<(), String> {
    let (ssh_cfg, custom_cfg) = default_paths();
    rename_group_in_hosts_at(&ssh_cfg, &custom_cfg, old_prefix, new_prefix)
}

pub fn reassign_deleted_group_in_hosts(
    deleted_prefix: &str,
    fallback_group: &str,
) -> Result<(), String> {
    let (_, custom_cfg) = default_paths();
    reassign_deleted_group_in_hosts_at(&custom_cfg, deleted_prefix, fallback_group)
}

pub fn default_settings_path() -> PathBuf {
    app_config_dir().join("settings.json")
}

pub fn load_ui_settings_at(path: &Path) -> Option<serde_json::Value> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
}

pub fn save_ui_settings_at(path: &Path, data: &serde_json::Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hosts_and_skips_wildcards() {
        let sample = r#"
            Host *
                ServerAliveInterval 60

            Host prod-api
                HostName 10.0.1.25
                User ubuntu
                Port 2222
                IdentityFile ~/.ssh/id_ed25519

            Host staging-db
                HostName db.internal
        "#;
        let parsed = parse_ssh_config_str(sample);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].alias, "prod-api");
        assert_eq!(parsed[0].hostname, "10.0.1.25");
        assert_eq!(parsed[0].user, "ubuntu");
        assert_eq!(parsed[0].port, 2222);
        assert_eq!(
            parsed[0].identity_file.as_deref(),
            Some("~/.ssh/id_ed25519")
        );
        assert_eq!(parsed[1].alias, "staging-db");
        assert_eq!(parsed[1].port, 22);
    }

    #[test]
    fn inherits_wildcard_identity_agent_from_ssh_config() {
        let sample = r#"
            Host example-vps
                HostName 203.0.113.10
                User root

            Host *
                IdentityAgent ~/Library/Containers/com.bitwarden.desktop/Data/.bitwarden-ssh-agent.sock
        "#;
        let parsed = parse_ssh_config_str(sample);
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].alias, "example-vps");
        assert_eq!(
            parsed[0].identity_agent.as_deref(),
            Some("~/Library/Containers/com.bitwarden.desktop/Data/.bitwarden-ssh-agent.sock")
        );
    }

    #[test]
    fn merges_ssh_config_and_upserts_custom_hosts_in_json() {
        let tmp_dir = std::env::temp_dir().join(format!("ssh-box-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let ssh_cfg = tmp_dir.join("config");
        let custom_json = tmp_dir.join("hosts.json");

        std::fs::write(
            &ssh_cfg,
            "Host edge-node\n  HostName 192.168.1.10\n  User admin\n",
        )
        .unwrap();

        let custom_host = HostEntry {
            id: "custom:1".into(),
            alias: "my-vps".into(),
            hostname: "203.0.113.5".into(),
            user: "root".into(),
            port: 22022,
            identity_file: None,
            group: "Production".into(),
            source: HostSource::Custom,
            ..Default::default()
        };

        upsert_custom_host_at(&custom_json, custom_host.clone()).unwrap();
        let merged = load_merged_hosts(&ssh_cfg, &custom_json);
        assert_eq!(merged.len(), 2);
        assert_eq!(merged[0].alias, "edge-node");
        assert_eq!(merged[1].alias, "my-vps");

        delete_custom_host_at(&custom_json, "custom:1").unwrap();
        let after_delete = load_merged_hosts(&ssh_cfg, &custom_json);
        assert_eq!(after_delete.len(), 1);
        assert_eq!(after_delete[0].alias, "edge-node");

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn editing_ssh_config_host_overrides_it_instead_of_duplicating() {
        // Tagging a ~/.ssh/config host saves it to hosts.json under the same
        // id; the list must still show one machine, carrying the edits.
        let tmp_dir = std::env::temp_dir().join(format!("ssh-box-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let ssh_cfg = tmp_dir.join("config");
        let custom_json = tmp_dir.join("hosts.json");
        std::fs::write(&ssh_cfg, "Host example-vps\n  HostName 203.0.113.10\n  User root\n").unwrap();

        let mut edited = parse_ssh_config_str(&std::fs::read_to_string(&ssh_cfg).unwrap())
            .remove(0);
        edited.tags = vec!["111".into()];
        upsert_custom_host_at(&custom_json, edited).unwrap();

        let merged = load_merged_hosts(&ssh_cfg, &custom_json);
        assert_eq!(merged.len(), 1);
        assert_eq!(merged[0].id, "sshcfg:example-vps");
        assert_eq!(merged[0].tags, vec!["111".to_string()]);
        // Still an ssh-config machine: no delete button, not exported.
        assert_eq!(merged[0].source, HostSource::SshConfig);

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn deleting_a_tag_strips_it_from_machines() {
        // Machines store tags by name; once the tag is deleted in Settings it
        // has no checkbox in the machine form, so a leftover could never be removed.
        let tmp_dir = std::env::temp_dir().join(format!("ssh-box-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let custom_json = tmp_dir.join("hosts.json");
        let host = |id: &str, tags: &[&str]| HostEntry {
            id: id.into(),
            tags: tags.iter().map(|t| t.to_string()).collect(),
            ..Default::default()
        };
        upsert_custom_host_at(&custom_json, host("custom:a", &["111", "prod"])).unwrap();
        upsert_custom_host_at(&custom_json, host("sshcfg:example-vps", &["111"])).unwrap();

        remove_tag_from_hosts_at(&custom_json, "111").unwrap();

        let hosts = read_custom_hosts(&custom_json);
        assert_eq!(hosts[0].tags, vec!["prod".to_string()]);
        assert!(hosts[1].tags.is_empty());

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn roundtrips_ui_settings_json_on_disk() {
        let tmp_dir = std::env::temp_dir().join(format!("ssh-box-test-{}", uuid::Uuid::new_v4()));
        let settings_path = tmp_dir.join("settings.json");

        assert_eq!(load_ui_settings_at(&settings_path), None);

        let payload = serde_json::json!({
            "theme": { "appTheme": "midnight-dark", "accentColor": "violet" },
            "settings": { "language": "vi", "fontSize": 14 }
        });
        save_ui_settings_at(&settings_path, &payload).unwrap();
        assert_eq!(load_ui_settings_at(&settings_path), Some(payload));

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    // Users updating from the com.darien.sshbox build must keep their hosts and private keys,
    // the old dir must survive for a rollback, and a later start must never overwrite data
    // the user saved after the move.
    #[test]
    fn copies_legacy_identifier_data_dir_once() {
        let root = std::env::temp_dir().join(format!("ssh-box-test-{}", uuid::Uuid::new_v4()));
        let old_dir = root.join(LEGACY_IDENTIFIER);
        let new_dir = root.join("com.neos.sshbox");
        let managed_key = old_dir.join("keys").join("id_test");
        std::fs::create_dir_all(old_dir.join("keys")).unwrap();
        std::fs::write(old_dir.join("hosts.json"), "old-hosts").unwrap();
        std::fs::write(&managed_key, "PRIVATE").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::Permissions::from_mode(0o600);
            std::fs::set_permissions(&managed_key, mode).unwrap();
        }
        let resources = serde_json::json!({ "sshKeys": [
            { "id": "k1", "name": "managed", "keyType": "ed25519", "publicKey": "",
              "privateKeyPath": managed_key.to_string_lossy() },
            { "id": "k2", "name": "user-owned", "keyType": "ed25519", "publicKey": "",
              "privateKeyPath": "/home/someone/.ssh/id_ed25519" }
        ]});
        std::fs::write(old_dir.join("resources.json"), resources.to_string()).unwrap();
        std::fs::create_dir_all(&new_dir).unwrap(); // an empty dir does not count as a store

        assert_eq!(migrate_legacy_data_dir(new_dir.clone()), new_dir);
        assert_eq!(
            std::fs::read_to_string(new_dir.join("hosts.json")).unwrap(),
            "old-hosts"
        );
        let key = new_dir.join("keys").join("id_test");
        assert_eq!(std::fs::read_to_string(&key).unwrap(), "PRIVATE");
        // A key path left pointing into the old dir breaks once the user deletes that dir.
        let keys = crate::resources::load_resources_at(&new_dir.join("resources.json")).ssh_keys;
        assert_eq!(PathBuf::from(&keys[0].private_key_path), key);
        assert_eq!(keys[1].private_key_path, "/home/someone/.ssh/id_ed25519");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&key).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        assert!(old_dir.join("hosts.json").exists());

        std::fs::write(new_dir.join("hosts.json"), "edited-after-move").unwrap();
        assert_eq!(migrate_legacy_data_dir(new_dir.clone()), new_dir);
        assert_eq!(
            std::fs::read_to_string(new_dir.join("hosts.json")).unwrap(),
            "edited-after-move"
        );

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn normalizes_nested_folders_and_keeps_ssh_config_atomic() {
        assert_eq!(normalize_folder_path("  Production / EU // "), "Production/EU");
        assert_eq!(normalize_folder_path("~/.ssh/config"), "~/.ssh/config");
        assert!(folder_matches_prefix("Production/EU/Web", "Production"));
        assert!(folder_matches_prefix("Production", "Production"));
        assert!(!folder_matches_prefix("Production2", "Production"));
        assert!(folder_matches_prefix("~/.ssh/config", "~/.ssh/config"));
        assert!(!folder_matches_prefix("~/.ssh/config", "~/.ssh"));
        assert_eq!(
            rename_folder_prefix("Production/EU/Web", "Production", "Prod"),
            Some("Prod/EU/Web".into())
        );
        assert_eq!(
            rename_folder_prefix("~/.ssh/config", "~/.ssh", "other"),
            None
        );
    }

    #[test]
    fn bulk_updates_and_deletes_hosts_safely() {
        let tmp_dir =
            std::env::temp_dir().join(format!("ssh-box-bulk-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let ssh_cfg = tmp_dir.join("config");
        let custom_json = tmp_dir.join("hosts.json");
        std::fs::write(&ssh_cfg, "Host cfg-node\n  HostName 10.0.0.2\n  User ec2-user\n").unwrap();

        upsert_custom_host_at(
            &custom_json,
            HostEntry {
                id: "custom:a".into(),
                alias: "a".into(),
                hostname: "10.0.0.10".into(),
                user: "root".into(),
                port: 22,
                group: "Production/EU".into(),
                tags: vec!["legacy".into(), "web".into()],
                ..Default::default()
            },
        )
        .unwrap();

        let updated = bulk_update_hosts_at(
            &ssh_cfg,
            &custom_json,
            &["custom:a".into(), "sshcfg:cfg-node".into()],
            &BulkHostPatch {
                group: Some(" Production / APAC ".into()),
                add_tags: Some(vec!["web".into(), "k8s".into()]),
                remove_tags: Some(vec!["legacy".into()]),
                port: Some(2222),
                show_status: Some(false),
                ..Default::default()
            },
        )
        .unwrap();

        let a = updated.iter().find(|h| h.id == "custom:a").unwrap();
        assert_eq!(a.group, "Production/APAC");
        assert_eq!(a.port, 2222);
        assert_eq!(a.tags, vec!["web".to_string(), "k8s".to_string()]);
        assert!(!a.show_status);
        assert_eq!(a.user, "root");

        let cfg = updated.iter().find(|h| h.id == "sshcfg:cfg-node").unwrap();
        assert_eq!(cfg.source, HostSource::SshConfig);
        assert_eq!(cfg.group, "Production/APAC");
        assert_eq!(cfg.tags, vec!["web".to_string(), "k8s".to_string()]);

        rename_group_in_hosts_at(&ssh_cfg, &custom_json, "Production", "Cloud").unwrap();
        let renamed = load_merged_hosts(&ssh_cfg, &custom_json);
        assert_eq!(
            renamed.iter().find(|h| h.id == "custom:a").unwrap().group,
            "Cloud/APAC"
        );

        reassign_deleted_group_in_hosts_at(&custom_json, "Cloud/APAC", "Cloud").unwrap();
        let reassigned = load_merged_hosts(&ssh_cfg, &custom_json);
        assert_eq!(
            reassigned.iter().find(|h| h.id == "custom:a").unwrap().group,
            "Cloud"
        );

        // Bulk delete must remove custom hosts and never drop ~/.ssh/config base hosts
        let after_del = bulk_delete_hosts_at(
            &ssh_cfg,
            &custom_json,
            &["custom:a".into(), "sshcfg:cfg-node".into()],
        )
        .unwrap();
        assert!(after_del.iter().all(|h| h.id != "custom:a"));
        assert!(after_del.iter().any(|h| h.id == "sshcfg:cfg-node"));

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn parses_proxy_jump_single_and_multi_hop_and_ignores_none() {
        let sample = r#"
            Host bastion
                HostName 203.0.113.1
                User jumpuser

            Host jump2
                HostName 10.0.0.2
                User ops

            Host app-single
                HostName 10.0.1.10
                ProxyJump bastion

            Host app-multi
                HostName 10.0.2.20
                ProxyJump bastion,jump2

            Host app-inline
                HostName 10.0.3.30
                ProxyJump ubuntu@10.1.2.3:2222

            Host app-direct
                HostName 198.51.100.5
                ProxyJump none

            Host app-inherited
                HostName 10.0.4.40

            Host *
                ProxyJump bastion
        "#;

        let parsed = parse_ssh_config_str(sample);
        let find = |alias: &str| parsed.iter().find(|h| h.alias == alias).unwrap();

        assert_eq!(find("app-single").jump_host_id.as_deref(), Some("sshcfg:bastion"));
        assert_eq!(
            find("app-multi").jump_host_id.as_deref(),
            Some("sshcfg:bastion,sshcfg:jump2")
        );
        assert_eq!(
            find("app-inline").jump_host_id.as_deref(),
            Some("ubuntu@10.1.2.3:2222")
        );
        assert_eq!(find("app-direct").jump_host_id, None);
        assert_eq!(find("app-inherited").jump_host_id.as_deref(), Some("sshcfg:bastion"));
    }

    #[test]
    fn update_host_note_persists_for_custom_and_sshconfig_hosts() {
        let tmp_dir =
            std::env::temp_dir().join(format!("ssh-box-note-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let ssh_cfg = tmp_dir.join("config");
        let custom_json = tmp_dir.join("hosts.json");

        std::fs::write(
            &ssh_cfg,
            "Host bastion\n    HostName 203.0.113.10\n    User ops\n",
        )
        .unwrap();

        upsert_custom_host_at(
            &custom_json,
            HostEntry {
                id: "custom:web1".into(),
                alias: "web1".into(),
                hostname: "10.0.0.1".into(),
                user: "root".into(),
                port: 22,
                group: "Prod".into(),
                ..Default::default()
            },
        )
        .unwrap();

        // Custom host note save
        let after_custom = update_host_note_at(
            &ssh_cfg,
            &custom_json,
            "custom:web1",
            "# Web 1\n- [ ] Check nginx",
        )
        .unwrap();
        let web1 = after_custom.iter().find(|h| h.id == "custom:web1").unwrap();
        assert_eq!(web1.note, "# Web 1\n- [ ] Check nginx");
        assert!(web1.note_updated_at > 0);

        // ~/.ssh/config host note save (creates override in hosts.json)
        let after_sshcfg = update_host_note_at(
            &ssh_cfg,
            &custom_json,
            "sshcfg:bastion",
            "Bastion jump node",
        )
        .unwrap();
        let bastion = after_sshcfg
            .iter()
            .find(|h| h.id == "sshcfg:bastion")
            .unwrap();
        assert_eq!(bastion.note, "Bastion jump node");
        assert!(bastion.note_updated_at > 0);
        assert_eq!(bastion.source, HostSource::SshConfig);

        // Clearing note (whitespace) resets note_updated_at to 0
        let after_clear =
            update_host_note_at(&ssh_cfg, &custom_json, "custom:web1", "   \n  ").unwrap();
        let web1_cleared = after_clear.iter().find(|h| h.id == "custom:web1").unwrap();
        assert_eq!(web1_cleared.note, "   \n  ");
        assert_eq!(web1_cleared.note_updated_at, 0);

        // Unknown host returns Err
        let err = update_host_note_at(&ssh_cfg, &custom_json, "missing:id", "hi");
        assert!(err.is_err());

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn legacy_hosts_default_to_personal_and_sshcfg_cannot_move_to_team_workspace() {
        let legacy: HostEntry = serde_json::from_str(
            r#"{
                "id": "custom:old",
                "alias": "old-vps",
                "hostname": "10.0.0.5",
                "user": "ubuntu",
                "port": 22,
                "group": "Prod",
                "source": "custom"
            }"#,
        )
        .unwrap();
        assert_eq!(legacy.workspace_id, "personal");
        assert_eq!(legacy.suggested_identity_name, None);

        let tmp_dir =
            std::env::temp_dir().join(format!("ssh-box-ws-lock-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let ssh_cfg = tmp_dir.join("config");
        let custom_json = tmp_dir.join("hosts.json");
        std::fs::write(&ssh_cfg, "Host local-ssh\n  HostName 10.0.0.2\n  User dev\n").unwrap();

        let move_err = upsert_custom_host_at(
            &custom_json,
            HostEntry {
                id: "sshcfg:local-ssh".into(),
                alias: "local-ssh".into(),
                hostname: "10.0.0.2".into(),
                user: "dev".into(),
                port: 22,
                workspace_id: "team-prod".into(),
                ..Default::default()
            },
        );
        assert!(move_err.is_err());

        // Even if hosts.json was hand-edited, load_merged_hosts pins sshcfg:* back to personal
        write_custom_hosts(
            &custom_json,
            &[
                HostEntry {
                    id: "sshcfg:local-ssh".into(),
                    alias: "local-ssh".into(),
                    hostname: "10.0.0.2".into(),
                    user: "dev".into(),
                    port: 22,
                    workspace_id: "team-prod".into(),
                    source: HostSource::SshConfig,
                    ..Default::default()
                },
                HostEntry {
                    id: "custom:team-1".into(),
                    alias: "team-api".into(),
                    hostname: "10.1.0.5".into(),
                    user: String::new(),
                    port: 22,
                    group: "Prod/API".into(),
                    workspace_id: "team-prod".into(),
                    ..Default::default()
                },
            ],
        )
        .unwrap();

        let mut bindings = crate::workspace_store::WorkspaceBindingsStore::default();
        let ws_binding = bindings
            .workspaces
            .entry("team-prod".into())
            .or_default();
        ws_binding.default_auth.user = Some("team-member".into());
        ws_binding.folders.insert(
            "Prod".into(),
            crate::workspace_store::LocalAuthBinding {
                ssh_key_id: Some("key:team".into()),
                ..Default::default()
            },
        );

        let loaded = load_materialized_hosts_at(&ssh_cfg, &custom_json, &bindings, &[], &[]);
        let sshcfg_host = loaded.iter().find(|h| h.id == "sshcfg:local-ssh").unwrap();
        assert_eq!(sshcfg_host.workspace_id, "personal");
        assert_eq!(sshcfg_host.user, "dev");

        let team_host = loaded.iter().find(|h| h.id == "custom:team-1").unwrap();
        assert_eq!(team_host.workspace_id, "team-prod");
        assert_eq!(team_host.user, "team-member");
        assert_eq!(team_host.ssh_key_id.as_deref(), Some("key:team"));

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }
}
