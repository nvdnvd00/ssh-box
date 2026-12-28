use crate::agent_bridge::{redact_secrets, CommandRisk};
use crate::cli_core::{self, CliPolicy};
use crate::host_store::{self, HostEntry};
use crate::resources::{
    self, ConnectionProxyProfile, IdentityItem, MachineGroup, MachineTag, PortForwardingRule,
    ResourcesStoreData, SnippetExecutionRecord, SnippetItem, SnippetPackage, SshKeyItem,
};
use crate::session_logs::{self, SessionLogMeta, SessionLogPage};
use crate::ssh_pool::{self, KnownHostEntry, SshPool};
use crate::telemetry::{self, DockerContainerDetail, DockerFullSnapshot, ServerMetrics};
use crate::workspace_store;
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn load_enriched_resources() -> ResourcesStoreData {
    let mut store = resources::load_resources();
    resources::apply_port_forward_local_prefs(&mut store, &workspace_store::load_bindings());
    store
}

pub fn resolve_target_workspace(workspace_filter: Option<&str>) -> Result<String, String> {
    match workspace_filter.map(str::trim).filter(|s| !s.is_empty()) {
        Some(w) => cli_core::resolve_workspace_id(w),
        None => Ok(workspace_store::load_workspaces().active_workspace_id),
    }
}

fn optional_workspace_id(workspace_filter: Option<&str>) -> Result<Option<String>, String> {
    match workspace_filter.map(str::trim).filter(|s| !s.is_empty()) {
        Some(w) => Ok(Some(cli_core::resolve_workspace_id(w)?)),
        None => Ok(None),
    }
}

fn ensure_not_read_only_policy(policy: CliPolicy, action: &str) -> Result<(), String> {
    if policy == CliPolicy::ReadOnly {
        return Err(format!(
            "Refused by CLI policy 'read-only': '{action}' modifies local resources."
        ));
    }
    Ok(())
}

fn ensure_destructive_confirmed(action: &str, force_yes: bool) -> Result<(), String> {
    if !force_yes {
        return Err(format!(
            "Refused: '{action}' is destructive. Re-run with --yes to confirm."
        ));
    }
    Ok(())
}

// === Groups ===

pub fn list_groups(workspace: Option<&str>) -> Result<Vec<MachineGroup>, String> {
    let ws_id = optional_workspace_id(workspace)?;
    let store = resources::load_resources();
    Ok(store
        .groups
        .into_iter()
        .filter(|g| ws_id.as_ref().is_none_or(|id| &g.workspace_id == id))
        .collect())
}

pub fn save_group(
    name: String,
    remark: String,
    workspace: Option<&str>,
    policy: CliPolicy,
) -> Result<MachineGroup, String> {
    let ws_id = resolve_target_workspace(workspace)?;
    cli_core::check_store_write_allowed(policy, &ws_id)?;
    let group_name = host_store::normalize_folder_path(&name);
    if group_name.is_empty() {
        return Err("Group name cannot be empty".to_string());
    }
    let path = resources::default_resources_path();
    let existing = resources::load_resources_at(&path)
        .groups
        .into_iter()
        .find(|g| {
            g.workspace_id == ws_id && g.name.eq_ignore_ascii_case(&group_name)
        });
    let id = existing
        .as_ref()
        .map(|g| g.id.clone())
        .unwrap_or_else(|| format!("grp:{}", uuid::Uuid::new_v4()));
    let created_date = existing.as_ref().map(|g| g.created_date).unwrap_or_else(now_unix);
    let group = MachineGroup {
        id: id.clone(),
        name: group_name,
        remark,
        created_date,
        workspace_id: ws_id,
    };
    let updated = resources::upsert_group_at(&path, group)?;
    updated
        .groups
        .into_iter()
        .find(|g| g.id == id)
        .ok_or_else(|| "Saved group not found".to_string())
}

pub fn rename_group(
    old_name: &str,
    new_name: &str,
    workspace: Option<&str>,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws_id = resolve_target_workspace(workspace)?;
    cli_core::check_store_write_allowed(policy, &ws_id)?;
    let path = resources::default_resources_path();
    resources::rename_group_tree_at(&path, old_name, new_name)?;
    host_store::rename_group_in_hosts(old_name, new_name)?;
    Ok(())
}

pub fn delete_group(
    id_or_name: &str,
    workspace: Option<&str>,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<MachineGroup, String> {
    ensure_destructive_confirmed("delete group", force_yes)?;
    let ws_id = optional_workspace_id(workspace)?;
    let path = resources::default_resources_path();
    let target = resources::load_resources_at(&path)
        .groups
        .into_iter()
        .find(|g| {
            ws_id.as_ref().is_none_or(|id| &g.workspace_id == id)
                && (g.id == id_or_name || g.name.eq_ignore_ascii_case(id_or_name))
        })
        .ok_or_else(|| format!("Group '{id_or_name}' not found."))?;
    cli_core::check_store_write_allowed(policy, &target.workspace_id)?;
    resources::delete_group_tree_at(&path, &target.name)?;
    host_store::reassign_deleted_group_in_hosts(&target.name, "Production")?;
    Ok(target)
}

// === Tags ===

pub fn list_tags(workspace: Option<&str>) -> Result<Vec<MachineTag>, String> {
    let ws_id = optional_workspace_id(workspace)?;
    let store = resources::load_resources();
    Ok(store
        .tags
        .into_iter()
        .filter(|t| ws_id.as_ref().is_none_or(|id| &t.workspace_id == id))
        .collect())
}

pub fn save_tag(
    name: String,
    color: String,
    workspace: Option<&str>,
    policy: CliPolicy,
) -> Result<MachineTag, String> {
    let ws_id = resolve_target_workspace(workspace)?;
    cli_core::check_store_write_allowed(policy, &ws_id)?;
    let clean = name.trim().to_string();
    if clean.is_empty() {
        return Err("Tag name cannot be empty".to_string());
    }
    let path = resources::default_resources_path();
    let existing = resources::load_resources_at(&path)
        .tags
        .into_iter()
        .find(|t| t.workspace_id == ws_id && t.name.eq_ignore_ascii_case(&clean));
    let id = existing
        .as_ref()
        .map(|t| t.id.clone())
        .unwrap_or_else(|| format!("tag:{}", uuid::Uuid::new_v4()));
    let created_date = existing.as_ref().map(|t| t.created_date).unwrap_or_else(now_unix);
    let tag = MachineTag {
        id: id.clone(),
        name: clean,
        color,
        created_date,
        workspace_id: ws_id,
    };
    let updated = resources::upsert_tag_at(&path, tag)?;
    updated
        .tags
        .into_iter()
        .find(|t| t.id == id)
        .ok_or_else(|| "Saved tag not found".to_string())
}

pub fn delete_tag(
    id_or_name: &str,
    workspace: Option<&str>,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<MachineTag, String> {
    ensure_destructive_confirmed("delete tag", force_yes)?;
    let ws_id = optional_workspace_id(workspace)?;
    let path = resources::default_resources_path();
    let target = resources::load_resources_at(&path)
        .tags
        .into_iter()
        .find(|t| {
            ws_id.as_ref().is_none_or(|id| &t.workspace_id == id)
                && (t.id == id_or_name || t.name.eq_ignore_ascii_case(id_or_name))
        })
        .ok_or_else(|| format!("Tag '{id_or_name}' not found."))?;
    cli_core::check_store_write_allowed(policy, &target.workspace_id)?;
    resources::delete_tag_at(&path, &target.id)?;
    host_store::remove_tag_from_hosts(&target.name)?;
    Ok(target)
}

// === Identities ===

pub fn list_identities() -> Vec<IdentityItem> {
    resources::load_resources().identities
}

pub fn save_identity(
    name: String,
    user_name: String,
    ssh_key_id: Option<String>,
    remark: String,
    password: Option<String>,
    policy: CliPolicy,
) -> Result<IdentityItem, String> {
    ensure_not_read_only_policy(policy, "save identity")?;
    let path = resources::default_resources_path();
    let clean_name = name.trim().to_string();
    if clean_name.is_empty() {
        return Err("Identity name cannot be empty".to_string());
    }
    let existing = resources::load_resources_at(&path)
        .identities
        .into_iter()
        .find(|i| i.name.eq_ignore_ascii_case(&clean_name));
    let id = existing
        .as_ref()
        .map(|i| i.id.clone())
        .unwrap_or_else(|| format!("id:{}", uuid::Uuid::new_v4()));
    let has_password = existing.as_ref().is_some_and(|i| i.has_password)
        || password.as_ref().is_some_and(|p| !p.is_empty());
    let created_date = existing.as_ref().map(|i| i.created_date).unwrap_or_else(now_unix);
    let item = IdentityItem {
        id: id.clone(),
        name: clean_name,
        remark,
        user_name: user_name.trim().to_string(),
        ssh_key_id,
        has_password,
        created_date,
    };
    let updated = resources::upsert_identity_at(&path, item, password)?;
    updated
        .identities
        .into_iter()
        .find(|i| i.id == id)
        .ok_or_else(|| "Saved identity not found".to_string())
}

pub fn delete_identity(
    id_or_name: &str,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<IdentityItem, String> {
    ensure_not_read_only_policy(policy, "delete identity")?;
    ensure_destructive_confirmed("delete identity", force_yes)?;
    let path = resources::default_resources_path();
    let target = resources::load_resources_at(&path)
        .identities
        .into_iter()
        .find(|i| i.id == id_or_name || i.name.eq_ignore_ascii_case(id_or_name))
        .ok_or_else(|| format!("Identity '{id_or_name}' not found."))?;
    resources::delete_identity_at(&path, &target.id)?;
    Ok(target)
}

// === SSH Keys ===

pub fn list_ssh_keys() -> Vec<SshKeyItem> {
    resources::load_resources().ssh_keys
}

pub fn resolve_ssh_key(id_or_name: &str) -> Result<SshKeyItem, String> {
    resources::load_resources()
        .ssh_keys
        .into_iter()
        .find(|k| k.id == id_or_name || k.name.eq_ignore_ascii_case(id_or_name))
        .ok_or_else(|| format!("SSH key '{id_or_name}' not found."))
}

pub fn generate_ssh_key(
    name: String,
    key_type: String,
    remark: String,
    passphrase: Option<String>,
    policy: CliPolicy,
) -> Result<SshKeyItem, String> {
    ensure_not_read_only_policy(policy, "generate ssh key")?;
    let store = resources::generate_ssh_key_at(
        &resources::default_resources_path(),
        &resources::default_keys_dir(),
        name.clone(),
        remark,
        key_type,
        passphrase,
    )?;
    store
        .ssh_keys
        .into_iter()
        .rev()
        .find(|k| k.name.eq_ignore_ascii_case(name.trim()))
        .ok_or_else(|| "Generated SSH key not found".to_string())
}

pub fn import_ssh_key(
    name: String,
    private_key: String,
    public_key: Option<String>,
    remark: String,
    passphrase: Option<String>,
    policy: CliPolicy,
) -> Result<SshKeyItem, String> {
    ensure_not_read_only_policy(policy, "import ssh key")?;
    let store = resources::import_ssh_key_at(
        &resources::default_resources_path(),
        &resources::default_keys_dir(),
        None,
        name.clone(),
        remark,
        private_key,
        public_key,
        passphrase,
    )?;
    store
        .ssh_keys
        .into_iter()
        .rev()
        .find(|k| k.name.eq_ignore_ascii_case(name.trim()))
        .ok_or_else(|| "Imported SSH key not found".to_string())
}

pub fn delete_ssh_key(
    id_or_name: &str,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<SshKeyItem, String> {
    ensure_not_read_only_policy(policy, "delete ssh key")?;
    ensure_destructive_confirmed("delete ssh key", force_yes)?;
    let target = resolve_ssh_key(id_or_name)?;
    resources::delete_ssh_key_at(&resources::default_resources_path(), &target.id)?;
    Ok(target)
}

pub async fn export_ssh_key_to_host(
    pool: &SshPool,
    key_id_or_name: &str,
    host: &HostEntry,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<SshKeyItem, String> {
    let key = resolve_ssh_key(key_id_or_name)?;
    if let Err(err) = cli_core::check_remote_mutation_allowed(
        policy,
        host,
        "keys export-to-host",
        false,
        allow_prod,
        force_yes,
    ) {
        cli_core::record_audit(
            "cli:keys_export",
            host,
            &key.name,
            CommandRisk::Mutate,
            "denied",
            &err,
        );
        return Err(err);
    }
    pool.export_public_key_to_host(host, &key.public_key, None)
        .await?;
    cli_core::record_audit(
        "cli:keys_export",
        host,
        &key.name,
        CommandRisk::Mutate,
        "run",
        "ok",
    );
    Ok(key)
}

// === Proxy Profiles ===

pub fn list_proxy_profiles() -> Vec<ConnectionProxyProfile> {
    resources::load_resources().proxy_profiles
}

pub fn save_proxy_profile(
    mut profile: ConnectionProxyProfile,
    password: Option<String>,
    policy: CliPolicy,
) -> Result<ConnectionProxyProfile, String> {
    ensure_not_read_only_policy(policy, "save proxy profile")?;
    let path = resources::default_resources_path();
    let existing = resources::load_resources_at(&path)
        .proxy_profiles
        .into_iter()
        .find(|p| p.id == profile.id || p.name.eq_ignore_ascii_case(profile.name.trim()));
    if profile.id.trim().is_empty() {
        profile.id = existing
            .as_ref()
            .map(|p| p.id.clone())
            .unwrap_or_else(|| format!("proxy:{}", uuid::Uuid::new_v4()));
    }
    let id = profile.id.clone();
    profile.has_password = existing.as_ref().is_some_and(|p| p.has_password)
        || password.as_ref().is_some_and(|p| !p.is_empty());
    let updated = resources::upsert_proxy_profile_at(&path, profile, password)?;
    updated
        .proxy_profiles
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| "Saved proxy profile not found".to_string())
}

pub fn delete_proxy_profile(
    id_or_name: &str,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<ConnectionProxyProfile, String> {
    ensure_not_read_only_policy(policy, "delete proxy profile")?;
    ensure_destructive_confirmed("delete proxy profile", force_yes)?;
    let path = resources::default_resources_path();
    let target = resources::load_resources_at(&path)
        .proxy_profiles
        .into_iter()
        .find(|p| p.id == id_or_name || p.name.eq_ignore_ascii_case(id_or_name))
        .ok_or_else(|| format!("Proxy profile '{id_or_name}' not found."))?;
    resources::delete_proxy_profile_at(&path, &target.id)?;
    Ok(target)
}

// === Known Hosts ===

pub fn list_known_hosts() -> Vec<KnownHostEntry> {
    ssh_pool::list_known_hosts_at(&ssh_pool::default_known_hosts_path())
}

pub fn delete_known_host(
    host_pattern: &str,
    key_type: Option<&str>,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<Vec<KnownHostEntry>, String> {
    ensure_not_read_only_policy(policy, "delete known host")?;
    ensure_destructive_confirmed("delete known host", force_yes)?;
    let kh_path = ssh_pool::default_known_hosts_path();
    let existing = ssh_pool::list_known_hosts_at(&kh_path);
    let targets: Vec<KnownHostEntry> = existing
        .into_iter()
        .filter(|e| {
            e.host_pattern == host_pattern
                && key_type.is_none_or(|kt| e.key_type == kt)
        })
        .collect();
    if targets.is_empty() {
        return Err(format!("No known_hosts entry matched '{host_pattern}'."));
    }
    let mut remaining = Vec::new();
    for entry in targets {
        remaining = ssh_pool::delete_known_host_at(&kh_path, &entry.host_pattern, &entry.key_type)?;
    }
    Ok(remaining)
}

pub fn clear_known_hosts(policy: CliPolicy, force_yes: bool) -> Result<Vec<KnownHostEntry>, String> {
    ensure_not_read_only_policy(policy, "clear known hosts")?;
    ensure_destructive_confirmed("clear known hosts", force_yes)?;
    ssh_pool::clear_known_hosts_at(&ssh_pool::default_known_hosts_path())
}

// === Port Forwarding ===

pub fn list_port_forwards(workspace: Option<&str>) -> Result<Vec<PortForwardingRule>, String> {
    let ws_id = optional_workspace_id(workspace)?;
    let store = load_enriched_resources();
    Ok(store
        .port_forwarding_rules
        .into_iter()
        .filter(|r| ws_id.as_ref().is_none_or(|id| &r.workspace_id == id))
        .collect())
}

pub fn resolve_port_forward(
    id_or_name: &str,
    workspace: Option<&str>,
) -> Result<PortForwardingRule, String> {
    let rules = list_port_forwards(workspace)?;
    rules
        .into_iter()
        .find(|r| r.id == id_or_name || r.name.eq_ignore_ascii_case(id_or_name))
        .ok_or_else(|| format!("Port forwarding rule '{id_or_name}' not found."))
}

pub fn save_port_forward(
    mut rule: PortForwardingRule,
    policy: CliPolicy,
) -> Result<PortForwardingRule, String> {
    if rule.id.trim().is_empty() {
        rule.id = format!("pf:{}", uuid::Uuid::new_v4());
    }
    if rule.workspace_id.trim().is_empty() {
        rule.workspace_id = workspace_store::load_workspaces().active_workspace_id;
    }
    if rule.created_date == 0 {
        rule.created_date = now_unix();
    }
    let rule_id = rule.id.clone();
    cli_core::check_store_write_allowed(policy, &rule.workspace_id)?;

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
        rule.auto_start = false;
        rule.connection_proxy_profile_id = None;
    }

    let path = resources::default_resources_path();
    let updated = resources::upsert_port_forwarding_rule_at(&path, rule)?;
    updated
        .port_forwarding_rules
        .into_iter()
        .find(|r| r.id == rule_id)
        .ok_or_else(|| "Saved port forwarding rule not found".to_string())
}

pub fn delete_port_forward(
    id_or_name: &str,
    workspace: Option<&str>,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<PortForwardingRule, String> {
    ensure_destructive_confirmed("delete port forwarding rule", force_yes)?;
    let rule = resolve_port_forward(id_or_name, workspace)?;
    cli_core::check_store_write_allowed(policy, &rule.workspace_id)?;
    resources::delete_port_forwarding_rule_at(&resources::default_resources_path(), &rule.id)?;
    Ok(rule)
}

pub async fn run_port_forward_foreground<F>(
    pool: &SshPool,
    id_or_name: &str,
    workspace: Option<&str>,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
    on_started: F,
) -> Result<(), String>
where
    F: FnOnce(&PortForwardingRule, &HostEntry),
{
    let rule = resolve_port_forward(id_or_name, workspace)?;
    let host = cli_core::resolve_host(&rule.machine_id, None)?;
    if rule.mode == "remote" {
        cli_core::check_remote_mutation_allowed(
            policy,
            &host,
            "pf run (remote)",
            false,
            allow_prod,
            force_yes,
        )?;
    }
    pool.start_port_forward(&rule, &host).await?;
    on_started(&rule, &host);
    let _ = tokio::signal::ctrl_c().await;
    pool.stop_port_forward(&rule.id);
    Ok(())
}

// === Snippets & Packages ===

pub fn filter_snippets_in(
    snippets: Vec<SnippetItem>,
    workspace_id: Option<&str>,
    query: Option<&str>,
) -> Vec<SnippetItem> {
    let q_lower = query
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_ascii_lowercase());
    snippets
        .into_iter()
        .filter(|s| {
            if let Some(ws) = workspace_id {
                if s.workspace_id != ws {
                    return false;
                }
            }
            if let Some(ref q) = q_lower {
                let hay = format!("{} {} {} {}", s.id, s.name, s.remark, s.code)
                    .to_ascii_lowercase();
                if !hay.contains(q) {
                    return false;
                }
            }
            true
        })
        .collect()
}

pub fn resolve_snippet_in(
    snippets: &[SnippetItem],
    id_or_name: &str,
    workspace_id: Option<&str>,
) -> Result<SnippetItem, String> {
    let candidates: Vec<&SnippetItem> = snippets
        .iter()
        .filter(|s| workspace_id.is_none_or(|ws| s.workspace_id == ws))
        .collect();
    if let Some(exact) = candidates.iter().find(|s| s.id == id_or_name) {
        return Ok((*exact).clone());
    }
    let matches: Vec<&SnippetItem> = candidates
        .into_iter()
        .filter(|s| s.name.eq_ignore_ascii_case(id_or_name))
        .collect();
    match matches.as_slice() {
        [only] => Ok((*only).clone()),
        [] => Err(format!("Snippet '{id_or_name}' not found.")),
        many => {
            let list = many
                .iter()
                .map(|s| format!("(workspace={}, id={})", s.workspace_id, s.id))
                .collect::<Vec<_>>()
                .join(", ");
            Err(format!(
                "Snippet '{id_or_name}' is ambiguous: {list}. Pass --workspace <id> or the exact id."
            ))
        }
    }
}

pub fn list_snippet_packages(workspace: Option<&str>) -> Result<Vec<SnippetPackage>, String> {
    let ws_id = optional_workspace_id(workspace)?;
    let store = resources::load_resources();
    Ok(store
        .snippet_packages
        .into_iter()
        .filter(|p| ws_id.as_ref().is_none_or(|id| &p.workspace_id == id))
        .collect())
}

pub fn save_snippet_package(
    name: String,
    remark: String,
    workspace: Option<&str>,
    policy: CliPolicy,
) -> Result<SnippetPackage, String> {
    let ws_id = resolve_target_workspace(workspace)?;
    cli_core::check_store_write_allowed(policy, &ws_id)?;
    let clean = name.trim().to_string();
    if clean.is_empty() {
        return Err("Snippet package name cannot be empty".to_string());
    }
    let path = resources::default_resources_path();
    let existing = resources::load_resources_at(&path)
        .snippet_packages
        .into_iter()
        .find(|p| p.workspace_id == ws_id && p.name.eq_ignore_ascii_case(&clean));
    let id = existing
        .as_ref()
        .map(|p| p.id.clone())
        .unwrap_or_else(|| format!("pkg:{}", uuid::Uuid::new_v4()));
    let created_date = existing.as_ref().map(|p| p.created_date).unwrap_or_else(now_unix);
    let pkg = SnippetPackage {
        id: id.clone(),
        name: clean,
        remark,
        created_date,
        workspace_id: ws_id,
    };
    let updated = resources::upsert_snippet_package_at(&path, pkg)?;
    updated
        .snippet_packages
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| "Saved snippet package not found".to_string())
}

pub fn delete_snippet_package(
    id_or_name: &str,
    workspace: Option<&str>,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<SnippetPackage, String> {
    ensure_destructive_confirmed("delete snippet package", force_yes)?;
    let ws_id = optional_workspace_id(workspace)?;
    let path = resources::default_resources_path();
    let target = resources::load_resources_at(&path)
        .snippet_packages
        .into_iter()
        .find(|p| {
            ws_id.as_ref().is_none_or(|id| &p.workspace_id == id)
                && (p.id == id_or_name || p.name.eq_ignore_ascii_case(id_or_name))
        })
        .ok_or_else(|| format!("Snippet package '{id_or_name}' not found."))?;
    cli_core::check_store_write_allowed(policy, &target.workspace_id)?;
    resources::delete_snippet_package_at(&path, &target.id)?;
    Ok(target)
}

pub fn list_snippets(workspace: Option<&str>, query: Option<&str>) -> Result<Vec<SnippetItem>, String> {
    let ws_id = optional_workspace_id(workspace)?;
    let store = resources::load_resources();
    Ok(filter_snippets_in(store.snippets, ws_id.as_deref(), query))
}

pub fn resolve_snippet(id_or_name: &str, workspace: Option<&str>) -> Result<SnippetItem, String> {
    let ws_id = optional_workspace_id(workspace)?;
    let store = resources::load_resources();
    resolve_snippet_in(&store.snippets, id_or_name, ws_id.as_deref())
}

pub fn save_snippet(
    name: String,
    code: String,
    package_id: Option<String>,
    remark: String,
    workspace: Option<&str>,
    policy: CliPolicy,
) -> Result<SnippetItem, String> {
    let ws_id = resolve_target_workspace(workspace)?;
    cli_core::check_store_write_allowed(policy, &ws_id)?;
    let clean = name.trim().to_string();
    if clean.is_empty() {
        return Err("Snippet name cannot be empty".to_string());
    }
    let path = resources::default_resources_path();
    let existing = resources::load_resources_at(&path)
        .snippets
        .into_iter()
        .find(|s| s.workspace_id == ws_id && s.name.eq_ignore_ascii_case(&clean));
    let id = existing
        .as_ref()
        .map(|s| s.id.clone())
        .unwrap_or_else(|| format!("snip:{}", uuid::Uuid::new_v4()));
    let created_date = existing.as_ref().map(|s| s.created_date).unwrap_or_else(now_unix);
    let item = SnippetItem {
        id: id.clone(),
        name: clean,
        remark,
        code,
        package_id,
        created_date,
        workspace_id: ws_id,
    };
    let updated = resources::upsert_snippet_at(&path, item)?;
    updated
        .snippets
        .into_iter()
        .find(|s| s.id == id)
        .ok_or_else(|| "Saved snippet not found".to_string())
}

pub fn delete_snippet(
    id_or_name: &str,
    workspace: Option<&str>,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<SnippetItem, String> {
    ensure_destructive_confirmed("delete snippet", force_yes)?;
    let target = resolve_snippet(id_or_name, workspace)?;
    cli_core::check_store_write_allowed(policy, &target.workspace_id)?;
    resources::delete_snippet_at(&resources::default_resources_path(), &target.id)?;
    Ok(target)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnippetRunResult {
    pub host_id: String,
    pub alias: String,
    pub status: String,
    pub output: String,
    pub redacted_count: usize,
}

#[allow(clippy::too_many_arguments)]
pub async fn run_snippet(
    pool: &SshPool,
    snippet: &SnippetItem,
    targets: &[HostEntry],
    code_override: Option<&str>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
    raw_output: bool,
    timeout_secs: u64,
) -> Vec<SnippetRunResult> {
    let effective_code = code_override
        .filter(|c| !c.trim().is_empty())
        .unwrap_or(&snippet.code);
    let res_path = resources::default_resources_path();
    let now = now_unix();
    let mut results = Vec::with_capacity(targets.len());

    for host in targets {
        let outcome = cli_core::exec_ssh_command(
            pool,
            host,
            effective_code,
            tool,
            policy,
            allow_prod,
            force_yes,
            raw_output,
            timeout_secs,
        )
        .await;
        let (status, output, redacted_count) = match outcome {
            Ok(res) => ("finished".to_string(), res.output, res.redacted_count),
            Err(err) => ("failed".to_string(), err, 0),
        };
        let persisted_output = redact_secrets(&output).0;
        let _ = resources::record_snippet_execution_at(
            &res_path,
            SnippetExecutionRecord {
                id: format!("exec:{}", uuid::Uuid::new_v4()),
                snippet_id: snippet.id.clone(),
                snippet_name: snippet.name.clone(),
                machine_id: host.id.clone(),
                machine_name: host.alias.clone(),
                execution_date: now,
                status: status.clone(),
                result: if persisted_output.trim().is_empty() {
                    "(completed with no output)".to_string()
                } else {
                    persisted_output
                },
            },
        );
        results.push(SnippetRunResult {
            host_id: host.id.clone(),
            alias: host.alias.clone(),
            status,
            output,
            redacted_count,
        });
    }
    results
}

// === Docker ===

pub fn build_docker_action_cmd(scope: &str, action: &str, target: &str) -> Result<(String, bool), String> {
    let safe_target = target.replace('\'', "'\\''");
    let subcmd = match (scope, action) {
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
    let high_risk = matches!(action, "rm" | "prune" | "down");
    let full_cmd = format!(
        "export PATH=\"$HOME/.docker/bin:/usr/local/bin:/opt/homebrew/bin:$PATH\"; {subcmd} 2>&1; rc=$?; printf '\\n__SSHBOX_DOCKER_RC__%d__\\n' \"$rc\""
    );
    Ok((full_cmd, high_risk))
}

pub async fn fetch_docker_snapshot(
    pool: &SshPool,
    host: &HostEntry,
) -> Result<DockerFullSnapshot, String> {
    let raw = pool
        .exec_on_host(host, telemetry::DOCKER_SNAPSHOT_PROBE_CMD)
        .await?;
    Ok(telemetry::parse_docker_snapshot(&raw))
}

pub async fn inspect_docker_container(
    pool: &SshPool,
    host: &HostEntry,
    container_id: &str,
) -> Result<DockerContainerDetail, String> {
    let trimmed = container_id.trim();
    if trimmed.is_empty() {
        return Err("Container ID is required".to_string());
    }
    let safe_id = trimmed.replace('\'', "'\\''");
    let cmd = format!(
        "export PATH=\"$HOME/.docker/bin:/usr/local/bin:/opt/homebrew/bin:$PATH\"; docker container inspect '{safe_id}' 2>&1; rc=$?; printf '\\n__SSHBOX_DOCKER_RC__%d__\\n' \"$rc\""
    );
    let raw = pool.exec_on_host(host, &cmd).await?;
    let json = telemetry::unwrap_docker_cmd_result(&raw)?;
    telemetry::parse_docker_container_inspect(&json)
}

pub async fn read_docker_logs(
    pool: &SshPool,
    host: &HostEntry,
    container_id: &str,
    tail: u32,
    timestamps: bool,
    raw_output: bool,
) -> Result<(String, usize), String> {
    let cmd = crate::build_docker_logs_cmd(container_id, tail, false, timestamps);
    let raw = pool.exec_on_host(host, &cmd).await?;
    Ok(if raw_output {
        (raw, 0)
    } else {
        redact_secrets(&raw)
    })
}

#[allow(clippy::too_many_arguments)]
pub async fn run_docker_action(
    pool: &SshPool,
    host: &HostEntry,
    scope: &str,
    action: &str,
    target: &str,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<DockerFullSnapshot, String> {
    let (full_cmd, high_risk) = build_docker_action_cmd(scope, action, target)?;
    let desc = format!("docker {scope} {action} {target}");
    if let Err(err) = cli_core::check_remote_mutation_allowed(
        policy, host, &desc, high_risk, allow_prod, force_yes,
    ) {
        cli_core::record_audit(
            tool,
            host,
            &desc,
            if high_risk {
                CommandRisk::HighRisk
            } else {
                CommandRisk::Mutate
            },
            "denied",
            &err,
        );
        return Err(err);
    }
    let out = pool.exec_on_host(host, &full_cmd).await?;
    telemetry::unwrap_docker_cmd_result(&out)?;
    cli_core::record_audit(
        tool,
        host,
        &desc,
        if high_risk {
            CommandRisk::HighRisk
        } else {
            CommandRisk::Mutate
        },
        "run",
        "ok",
    );
    fetch_docker_snapshot(pool, host).await
}

// === Telemetry & Processes ===

pub async fn fetch_host_metrics(pool: &SshPool, host: &HostEntry) -> Result<ServerMetrics, String> {
    let raw = pool.exec_on_host(host, telemetry::TELEMETRY_PROBE_CMD).await?;
    Ok(telemetry::parse_linux_snapshot(&host.id, &raw, None, 1.0).0)
}

#[allow(clippy::too_many_arguments)]
pub async fn kill_remote_process(
    pool: &SshPool,
    host: &HostEntry,
    pid: u32,
    force: bool,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<String, String> {
    let sig = if force { "-9" } else { "-15" };
    let desc = format!("kill {sig} {pid}");
    let risk = if force {
        CommandRisk::HighRisk
    } else {
        CommandRisk::Mutate
    };
    if let Err(err) =
        cli_core::check_remote_mutation_allowed(policy, host, &desc, force, allow_prod, force_yes)
    {
        cli_core::record_audit(tool, host, &desc, risk, "denied", &err);
        return Err(err);
    }
    let out = pool.exec_on_host(host, &format!("kill {sig} {pid} 2>&1")).await?;
    let (redacted, _) = redact_secrets(&out);
    cli_core::record_audit(tool, host, &desc, risk, "run", "ok");
    Ok(redacted)
}

// === Session Logs ===

pub fn list_session_logs(query: Option<&str>) -> Result<Vec<SessionLogMeta>, String> {
    session_logs::list_session_logs_at(&session_logs::default_session_logs_dir(), query)
}

pub fn read_session_log(
    file_name: &str,
    offset: Option<u64>,
    max_bytes: Option<u64>,
    raw_output: bool,
) -> Result<(SessionLogPage, usize), String> {
    let mut page = session_logs::read_session_log_at(
        &session_logs::default_session_logs_dir(),
        file_name,
        offset,
        max_bytes,
    )?;
    if raw_output {
        return Ok((page, 0));
    }
    let (redacted, count) = redact_secrets(&page.content);
    page.content = redacted;
    Ok((page, count))
}

pub fn delete_session_log(
    file_name: &str,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<Vec<SessionLogMeta>, String> {
    ensure_not_read_only_policy(policy, "delete session log")?;
    ensure_destructive_confirmed("delete session log", force_yes)?;
    session_logs::delete_session_log_at(&session_logs::default_session_logs_dir(), file_name)
}

pub fn clear_session_logs(
    older_than_days: Option<u64>,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<usize, String> {
    ensure_not_read_only_policy(policy, "clear session logs")?;
    ensure_destructive_confirmed("clear session logs", force_yes)?;
    let dir = session_logs::default_session_logs_dir();
    let before = session_logs::list_session_logs_at(&dir, None)?.len();
    let after = session_logs::clear_session_logs_at(&dir, older_than_days)?.len();
    Ok(before.saturating_sub(after))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn prod_host() -> HostEntry {
        HostEntry {
            id: "custom:p".to_string(),
            alias: "prod-web".to_string(),
            hostname: "10.0.0.10".to_string(),
            user: "deploy".to_string(),
            tags: vec!["prod".to_string()],
            ..Default::default()
        }
    }

    #[test]
    fn docker_action_policy_treats_rm_prune_down_as_high_risk() {
        let (_, rm_hr) = build_docker_action_cmd("container", "rm", "web").unwrap();
        let (_, prune_hr) = build_docker_action_cmd("image", "prune", "").unwrap();
        let (_, down_hr) = build_docker_action_cmd("compose", "down", "app").unwrap();
        let (_, restart_hr) = build_docker_action_cmd("container", "restart", "web").unwrap();
        assert!(rm_hr);
        assert!(prune_hr);
        assert!(down_hr);
        assert!(!restart_hr);

        let prod = prod_host();
        let err = cli_core::check_remote_mutation_allowed(
            CliPolicy::Standard,
            &prod,
            "docker container rm web",
            rm_hr,
            false,
            false,
        )
        .unwrap_err();
        assert!(err.contains("--yes"));
    }

    #[test]
    fn kill_process_policy_requires_yes_when_force_and_allow_prod_on_prod() {
        let prod = prod_host();
        let dev = HostEntry {
            id: "custom:d".to_string(),
            alias: "dev-box".to_string(),
            hostname: "10.0.0.20".to_string(),
            user: "ubuntu".to_string(),
            tags: vec!["dev".to_string()],
            ..Default::default()
        };
        let force_err = cli_core::check_remote_mutation_allowed(
            CliPolicy::Standard,
            &dev,
            "kill -9 1234",
            true,
            false,
            false,
        )
        .unwrap_err();
        assert!(force_err.contains("--yes"));

        let prod_err = cli_core::check_remote_mutation_allowed(
            CliPolicy::Standard,
            &prod,
            "kill -15 1234",
            false,
            false,
            false,
        )
        .unwrap_err();
        assert!(prod_err.contains("--allow-prod"));
    }

    #[test]
    fn validate_docker_action_rejects_unknown_scope_or_action() {
        assert!(build_docker_action_cmd("container", "exec", "web").is_err());
        assert!(build_docker_action_cmd("pod", "delete", "web").is_err());
    }

    #[test]
    fn snippet_resolution_and_filtering_respect_workspace() {
        let list = vec![
            SnippetItem {
                id: "snip:1".to_string(),
                name: "disk-check".to_string(),
                remark: "Check disk usage".to_string(),
                code: "df -h".to_string(),
                package_id: None,
                created_date: 0,
                workspace_id: "personal".to_string(),
            },
            SnippetItem {
                id: "snip:2".to_string(),
                name: "disk-check".to_string(),
                remark: "Team disk".to_string(),
                code: "df -hT".to_string(),
                package_id: None,
                created_date: 0,
                workspace_id: "team".to_string(),
            },
        ];

        assert!(resolve_snippet_in(&list, "disk-check", None).is_err());
        let team_snip = resolve_snippet_in(&list, "disk-check", Some("team")).unwrap();
        assert_eq!(team_snip.id, "snip:2");
        assert_eq!(filter_snippets_in(list, Some("personal"), Some("disk")).len(), 1);
    }
}
