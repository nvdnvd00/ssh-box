use crate::agent_bridge::{redact_secrets, CommandRisk};
use crate::cli_core::{self, CliPolicy};
use crate::host_store::{self, HostEntry};
use crate::installer::{self, HostOs, InstallAction, InstallerScan, SearchHit};
use crate::resources::{self, TopologyDiagram};
use crate::ssh_pool::SshPool;
use crate::sync_engine::{self, SyncWorkspaceResult, WorkspaceSyncStatus};
use crate::topology_discovery::{self, DiscoveryHostError, TopologyDiscoveryReport};
use crate::vps_config::{
    self, AccessKeysSnapshot, FirewallRuleItem, FirewallSnapshot, SshdApplyStarted, SshdSettings,
    SshdView, SudoMode, VpsProbe,
};
use crate::workspace_store;
use std::time::{SystemTime, UNIX_EPOCH};

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn parse_sudo_mode(raw: &str) -> Result<SudoMode, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "none" => Ok(SudoMode::None),
        "nopasswd" | "nopassword" | "no_password" => Ok(SudoMode::NoPassword),
        "password" | "withpassword" | "with_password" => Ok(SudoMode::WithPassword),
        _ => Err(format!(
            "Invalid sudo mode '{raw}'. Expected: none, nopasswd, or password."
        )),
    }
}

pub fn parse_host_os(raw: &str) -> Result<HostOs, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "linux" => Ok(HostOs::Linux),
        "macos" | "darwin" | "mac" => Ok(HostOs::Macos),
        "windows" | "win" => Ok(HostOs::Windows),
        _ => Err(format!(
            "Invalid OS '{raw}'. Expected: linux, macos, or windows."
        )),
    }
}

pub fn resolve_sudo_password(from_stdin: Option<String>) -> Option<String> {
    if let Some(pw) = from_stdin {
        let trimmed = pw.trim_end_matches(['\r', '\n']);
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    std::env::var("SSHBOX_SUDO_PASSWORD")
        .ok()
        .filter(|s| !s.is_empty())
}

fn guard_vps_mutation(
    policy: CliPolicy,
    host: &HostEntry,
    tool: &str,
    action: &str,
    high_risk: bool,
    allow_prod: bool,
    force_yes: bool,
) -> Result<(), String> {
    let risk = if high_risk {
        CommandRisk::HighRisk
    } else {
        CommandRisk::Mutate
    };
    if let Err(err) = cli_core::check_remote_mutation_allowed(
        policy, host, action, high_risk, allow_prod, force_yes,
    ) {
        cli_core::record_audit(tool, host, action, risk, "denied", &err);
        return Err(err);
    }
    Ok(())
}

// === VPS Config Studio ===

pub async fn vps_probe(
    pool: &SshPool,
    host: &HostEntry,
    sudo_pw: Option<String>,
) -> Result<VpsProbe, String> {
    vps_config::probe(&host.id, pool, sudo_pw).await
}

pub async fn vps_get_sshd(
    pool: &SshPool,
    host: &HostEntry,
    sudo_pw: Option<String>,
) -> Result<SshdView, String> {
    vps_config::get_sshd_view(&host.id, pool, sudo_pw).await
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_apply_sshd(
    pool: &SshPool,
    host: &HostEntry,
    desired: SshdSettings,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<SshdApplyStarted, String> {
    guard_vps_mutation(policy, host, tool, "vps sshd apply", true, allow_prod, force_yes)?;
    let res = vps_config::apply_sshd_settings(&host.id, pool, sudo_pw, desired).await;
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, "vps sshd apply", CommandRisk::HighRisk, "run", outcome);
    res
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_finish_sshd(
    pool: &SshPool,
    host: &HostEntry,
    new_port: Option<u16>,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<SshdView, String> {
    guard_vps_mutation(policy, host, tool, "vps sshd finish", false, allow_prod, force_yes)?;
    let res = vps_config::finish_sshd_apply(&host.id, pool, sudo_pw, new_port).await;
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, "vps sshd finish", CommandRisk::Mutate, "run", outcome);
    res
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_revert_sshd(
    pool: &SshPool,
    host: &HostEntry,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<SshdView, String> {
    guard_vps_mutation(policy, host, tool, "vps sshd revert", true, allow_prod, force_yes)?;
    let res = vps_config::revert_sshd_settings(&host.id, pool, sudo_pw).await;
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, "vps sshd revert", CommandRisk::HighRisk, "run", outcome);
    res
}

pub async fn vps_get_firewall(
    pool: &SshPool,
    host: &HostEntry,
    sudo_pw: Option<String>,
) -> Result<FirewallSnapshot, String> {
    vps_config::get_firewall_snapshot(&host.id, pool, sudo_pw).await
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_add_firewall_rule(
    pool: &SshPool,
    host: &HostEntry,
    action: String,
    source: String,
    port: String,
    proto: String,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<FirewallSnapshot, String> {
    let desc = format!("vps firewall add {action} {port}/{proto}");
    guard_vps_mutation(policy, host, tool, &desc, false, allow_prod, force_yes)?;
    let res =
        vps_config::add_firewall_rule(&host.id, pool, sudo_pw, action, source, port, proto).await;
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, &desc, CommandRisk::Mutate, "run", outcome);
    res
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_delete_firewall_rule(
    pool: &SshPool,
    host: &HostEntry,
    rule: FirewallRuleItem,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<FirewallSnapshot, String> {
    let desc = format!("vps firewall delete #{} ({})", rule.index, rule.to_port);
    guard_vps_mutation(policy, host, tool, &desc, true, allow_prod, force_yes)?;
    let res = vps_config::delete_firewall_rule(&host.id, pool, sudo_pw, rule).await;
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, &desc, CommandRisk::HighRisk, "run", outcome);
    res
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_set_firewall_state(
    pool: &SshPool,
    host: &HostEntry,
    enable: bool,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<FirewallSnapshot, String> {
    let high_risk = !enable;
    let desc = if enable {
        "vps firewall enable"
    } else {
        "vps firewall disable"
    };
    guard_vps_mutation(policy, host, tool, desc, high_risk, allow_prod, force_yes)?;
    let res = vps_config::set_firewall_state(&host.id, pool, sudo_pw, enable).await;
    let risk = if high_risk {
        CommandRisk::HighRisk
    } else {
        CommandRisk::Mutate
    };
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, desc, risk, "run", outcome);
    res
}

pub async fn vps_get_access_keys(
    pool: &SshPool,
    host: &HostEntry,
    sudo_pw: Option<String>,
) -> Result<AccessKeysSnapshot, String> {
    vps_config::get_access_keys_snapshot(&host.id, pool, sudo_pw).await
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_authorize_key(
    pool: &SshPool,
    host: &HostEntry,
    username: String,
    key_line: String,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<AccessKeysSnapshot, String> {
    let desc = format!("vps keys authorize {username}");
    guard_vps_mutation(policy, host, tool, &desc, false, allow_prod, force_yes)?;
    let res = vps_config::authorize_ssh_key(&host.id, pool, sudo_pw, username, key_line).await;
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, &desc, CommandRisk::Mutate, "run", outcome);
    res
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_revoke_key(
    pool: &SshPool,
    host: &HostEntry,
    username: String,
    key_body: String,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<AccessKeysSnapshot, String> {
    let desc = format!("vps keys revoke {username}");
    guard_vps_mutation(policy, host, tool, &desc, true, allow_prod, force_yes)?;
    let res = vps_config::revoke_ssh_key(&host.id, pool, sudo_pw, username, key_body).await;
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, &desc, CommandRisk::HighRisk, "run", outcome);
    res
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_create_user(
    pool: &SshPool,
    host: &HostEntry,
    username: String,
    sudo: SudoMode,
    user_password: Option<String>,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<AccessKeysSnapshot, String> {
    let desc = format!("vps users create {username}");
    guard_vps_mutation(policy, host, tool, &desc, false, allow_prod, force_yes)?;
    let res =
        vps_config::create_linux_user(&host.id, pool, sudo_pw, username, sudo, user_password).await;
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, &desc, CommandRisk::Mutate, "run", outcome);
    res
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_set_user_lock(
    pool: &SshPool,
    host: &HostEntry,
    username: String,
    lock: bool,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<AccessKeysSnapshot, String> {
    let desc = if lock {
        format!("vps users lock {username}")
    } else {
        format!("vps users unlock {username}")
    };
    guard_vps_mutation(policy, host, tool, &desc, lock, allow_prod, force_yes)?;
    let res = vps_config::set_user_lock(&host.id, pool, sudo_pw, username, lock).await;
    let risk = if lock {
        CommandRisk::HighRisk
    } else {
        CommandRisk::Mutate
    };
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, &desc, risk, "run", outcome);
    res
}

#[allow(clippy::too_many_arguments)]
pub async fn vps_set_user_sudo(
    pool: &SshPool,
    host: &HostEntry,
    username: String,
    sudo: SudoMode,
    user_password: Option<String>,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<AccessKeysSnapshot, String> {
    let desc = format!("vps users sudo {username}");
    guard_vps_mutation(policy, host, tool, &desc, true, allow_prod, force_yes)?;
    let res =
        vps_config::set_user_sudo(&host.id, pool, sudo_pw, username, sudo, user_password).await;
    let outcome = if res.is_ok() { "ok" } else { "error" };
    cli_core::record_audit(tool, host, &desc, CommandRisk::HighRisk, "run", outcome);
    res
}

// === Topology ===

pub fn topology_to_summary_json(diagram: &TopologyDiagram) -> serde_json::Value {
    serde_json::json!({
        "id": diagram.id,
        "workspaceId": diagram.workspace_id,
        "name": diagram.name,
        "description": diagram.description,
        "category": diagram.category,
        "tags": diagram.tags,
        "nodeCount": diagram.nodes.len(),
        "groupCount": diagram.groups.len(),
        "edgeCount": diagram.edges.len(),
        "createdDate": diagram.created_date,
        "updatedDate": diagram.updated_date,
    })
}

pub fn list_topologies_in(
    diagrams: Vec<TopologyDiagram>,
    workspace_id: Option<&str>,
) -> Vec<TopologyDiagram> {
    diagrams
        .into_iter()
        .filter(|d| workspace_id.is_none_or(|id| d.workspace_id == id))
        .collect()
}

pub fn list_topologies(workspace: Option<&str>) -> Result<Vec<TopologyDiagram>, String> {
    let ws_id = match workspace.map(str::trim).filter(|s| !s.is_empty()) {
        Some(w) => Some(cli_core::resolve_workspace_id(w)?),
        None => None,
    };
    let store = resources::load_resources();
    Ok(list_topologies_in(store.topologies, ws_id.as_deref()))
}

pub fn get_topology(id_or_name: &str, workspace: Option<&str>) -> Result<TopologyDiagram, String> {
    let list = list_topologies(workspace)?;
    if let Some(exact) = list.iter().find(|d| d.id == id_or_name) {
        return Ok(exact.clone());
    }
    list.into_iter()
        .find(|d| d.name.eq_ignore_ascii_case(id_or_name))
        .ok_or_else(|| format!("Topology '{id_or_name}' not found."))
}

pub fn save_topology(
    mut diagram: TopologyDiagram,
    workspace: Option<&str>,
    policy: CliPolicy,
) -> Result<TopologyDiagram, String> {
    if diagram.id.trim().is_empty() {
        diagram.id = format!("topo:{}", uuid::Uuid::new_v4());
    }
    if let Some(w) = workspace.map(str::trim).filter(|s| !s.is_empty()) {
        diagram.workspace_id = cli_core::resolve_workspace_id(w)?;
    } else if diagram.workspace_id.trim().is_empty() {
        diagram.workspace_id = workspace_store::load_workspaces().active_workspace_id;
    }
    let now = now_unix();
    if diagram.created_date == 0 {
        diagram.created_date = now;
    }
    diagram.updated_date = now;
    let id = diagram.id.clone();
    cli_core::check_store_write_allowed(policy, &diagram.workspace_id)?;
    let updated = resources::upsert_topology_at(&resources::default_resources_path(), diagram)?;
    updated
        .topologies
        .into_iter()
        .find(|d| d.id == id)
        .ok_or_else(|| "Saved topology not found".to_string())
}

pub fn delete_topology(
    id_or_name: &str,
    workspace: Option<&str>,
    policy: CliPolicy,
    force_yes: bool,
) -> Result<TopologyDiagram, String> {
    if !force_yes {
        return Err(format!(
            "Refused: deleting topology '{id_or_name}' is destructive. Re-run with --yes to confirm."
        ));
    }
    let target = get_topology(id_or_name, workspace)?;
    cli_core::check_store_write_allowed(policy, &target.workspace_id)?;
    resources::delete_topology_at(&resources::default_resources_path(), &target.id)?;
    Ok(target)
}

pub async fn discover_live_topology(
    pool: &SshPool,
    host_queries: &[String],
    workspace: Option<&str>,
) -> Result<TopologyDiscoveryReport, String> {
    if host_queries.is_empty() {
        return Err("Provide at least one host to discover topology.".to_string());
    }
    let all_hosts = host_store::load_all_hosts();
    let mut connected = Vec::new();
    let mut connect_errors = Vec::new();
    for q in host_queries {
        let host = cli_core::resolve_host(q, workspace)?;
        if connected.iter().any(|h: &HostEntry| h.id == host.id) {
            continue;
        }
        match pool.get_or_connect(&host, None).await {
            Ok(_) => connected.push(host),
            Err(err) => connect_errors.push(DiscoveryHostError {
                host_id: host.id,
                alias: host.alias,
                error: err,
            }),
        }
    }
    let mut report = topology_discovery::run_live_discovery(connected, &all_hosts, pool).await;
    report.errors.extend(connect_errors);
    Ok(report)
}

// === Workspace Sync ===

pub fn get_sync_status(workspace: &str) -> Result<WorkspaceSyncStatus, String> {
    let ws_id = cli_core::resolve_workspace_id(workspace)?;
    if ws_id == workspace_store::PERSONAL_WORKSPACE_ID {
        return Ok(WorkspaceSyncStatus {
            pending_changes: 0,
            local_hash: String::new(),
            read_only: false,
            changes: Vec::new(),
            has_base: false,
        });
    }
    let ws_store = workspace_store::ensure_workspaces_initialized()?;
    let meta = ws_store
        .workspaces
        .iter()
        .find(|w| w.id == ws_id)
        .ok_or_else(|| format!("Workspace '{ws_id}' not found."))?;
    if matches!(meta.sync, workspace_store::WorkspaceSyncConfig::LocalOnly) {
        return Ok(WorkspaceSyncStatus {
            pending_changes: 0,
            local_hash: String::new(),
            read_only: false,
            changes: Vec::new(),
            has_base: false,
        });
    }
    let base_snap =
        sync_engine::load_base_snapshot_at(&sync_engine::default_sync_state_dir(), &ws_id);
    let (_, custom_cfg) = host_store::default_paths();
    let custom_hosts = host_store::read_custom_hosts(&custom_cfg);
    let res_store = resources::load_resources();
    sync_engine::compute_workspace_sync_status(meta, &custom_hosts, &res_store, base_snap.as_ref())
}

pub async fn run_sync(
    workspace: &str,
    mode: &str,
    commit_message: Option<&str>,
    policy: CliPolicy,
) -> Result<SyncWorkspaceResult, String> {
    let ws_id = cli_core::resolve_workspace_id(workspace)?;
    if policy == CliPolicy::ReadOnly && mode != "pullOnly" {
        return Err(
            "Refused by CLI policy 'read-only': sync push is disabled (use --mode pullOnly)."
                .to_string(),
        );
    }
    crate::execute_workspace_sync(&ws_id, mode, None, commit_message, None, &[]).await
}

pub fn revert_sync_changes(
    workspace: &str,
    change_ids: &[String],
    policy: CliPolicy,
    force_yes: bool,
) -> Result<WorkspaceSyncStatus, String> {
    if policy == CliPolicy::ReadOnly {
        return Err("Refused by CLI policy 'read-only': sync revert is disabled.".to_string());
    }
    if !force_yes {
        return Err("Refused: reverting sync changes is destructive. Re-run with --yes.".to_string());
    }
    let ws_id = cli_core::resolve_workspace_id(workspace)?;
    if ws_id == workspace_store::PERSONAL_WORKSPACE_ID {
        return Err("Personal workspace is local-only and has no sync base.".to_string());
    }
    let base_snap = sync_engine::load_base_snapshot_at(&sync_engine::default_sync_state_dir(), &ws_id)
        .ok_or_else(|| "No synced base snapshot found to revert to.".to_string())?;
    let (_, custom_cfg) = host_store::default_paths();
    let res_path = resources::default_resources_path();
    let mut custom_hosts = host_store::read_custom_hosts(&custom_cfg);
    let mut res_store = resources::load_resources_at(&res_path);
    sync_engine::revert_changes_from_base(
        &ws_id,
        &base_snap,
        change_ids,
        &mut custom_hosts,
        &mut res_store,
    );
    host_store::write_custom_hosts(&custom_cfg, &custom_hosts)?;
    resources::save_resources_at(&res_path, &res_store)?;
    get_sync_status(&ws_id)
}

// === Software Installer ===

pub fn check_installer_action_allowed(
    policy: CliPolicy,
    host: Option<&HostEntry>,
    action: &InstallAction,
    allow_prod: bool,
    force_yes: bool,
) -> Result<(), String> {
    if matches!(action, InstallAction::Refresh) {
        return Ok(());
    }
    let high_risk = matches!(action, InstallAction::Uninstall { .. });
    if let Some(h) = host {
        cli_core::check_remote_mutation_allowed(
            policy,
            h,
            "installer run",
            high_risk,
            allow_prod,
            force_yes,
        )
    } else {
        if policy == CliPolicy::ReadOnly {
            return Err(
                "Refused by CLI policy 'read-only': local installer mutations are disabled."
                    .to_string(),
            );
        }
        if high_risk && policy == CliPolicy::Standard && !force_yes {
            return Err(
                "Refused: uninstalling a local package is destructive. Re-run with --yes."
                    .to_string(),
            );
        }
        Ok(())
    }
}

pub fn resolve_installer_target(
    host_q: &str,
    workspace: Option<&str>,
) -> Result<(String, Option<HostEntry>), String> {
    if host_q.trim().eq_ignore_ascii_case("local") {
        return Ok(("local".to_string(), None));
    }
    let host = cli_core::resolve_host(host_q, workspace)?;
    Ok((host.id.clone(), Some(host)))
}

fn resolve_installer_os(host: Option<&HostEntry>, os_opt: Option<HostOs>) -> HostOs {
    os_opt.unwrap_or_else(|| {
        if host.is_none() {
            installer::local_os()
        } else {
            HostOs::Linux
        }
    })
}

pub async fn installer_scan(
    pool: &SshPool,
    host_q: &str,
    workspace: Option<&str>,
    os_opt: Option<HostOs>,
) -> Result<InstallerScan, String> {
    let (host_id, host) = resolve_installer_target(host_q, workspace)?;
    let os = resolve_installer_os(host.as_ref(), os_opt);
    installer::scan(&host_id, pool, os).await
}

pub async fn installer_search(
    pool: &SshPool,
    host_q: &str,
    workspace: Option<&str>,
    os_opt: Option<HostOs>,
    present: Vec<String>,
    query: String,
) -> Result<Vec<SearchHit>, String> {
    let (host_id, host) = resolve_installer_target(host_q, workspace)?;
    let os = resolve_installer_os(host.as_ref(), os_opt);
    let mgrs = if present.is_empty() {
        installer::managers_for(os)
            .iter()
            .map(|s| (*s).to_string())
            .collect()
    } else {
        present
    };
    installer::search(&host_id, pool, os, mgrs, query).await
}

#[allow(clippy::too_many_arguments)]
pub async fn installer_run(
    pool: &SshPool,
    host_q: &str,
    workspace: Option<&str>,
    os_opt: Option<HostOs>,
    action: InstallAction,
    sudo_pw: Option<String>,
    tool: &str,
    policy: CliPolicy,
    allow_prod: bool,
    force_yes: bool,
) -> Result<String, String> {
    let (host_id, host) = resolve_installer_target(host_q, workspace)?;
    let os = resolve_installer_os(host.as_ref(), os_opt);
    if let Err(err) = check_installer_action_allowed(policy, host.as_ref(), &action, allow_prod, force_yes) {
        if let Some(ref h) = host {
            let risk = if matches!(action, InstallAction::Uninstall { .. }) {
                CommandRisk::HighRisk
            } else {
                CommandRisk::Mutate
            };
            cli_core::record_audit(tool, h, &format!("{action:?}"), risk, "denied", &err);
        }
        return Err(err);
    }
    let out = installer::run_action(&host_id, pool, os, action.clone(), sudo_pw, |_| {}).await?;
    let (redacted, _) = redact_secrets(&out);
    if let Some(ref h) = host {
        let risk = if matches!(action, InstallAction::Uninstall { .. }) {
            CommandRisk::HighRisk
        } else {
            CommandRisk::Mutate
        };
        cli_core::record_audit(tool, h, &format!("{action:?}"), risk, "run", "ok");
    }
    Ok(redacted)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn prod_host() -> HostEntry {
        HostEntry {
            id: "custom:pvps".to_string(),
            alias: "prod-vps".to_string(),
            hostname: "10.0.0.50".to_string(),
            user: "deploy".to_string(),
            tags: vec!["prod".to_string()],
            ..Default::default()
        }
    }

    #[test]
    fn parse_host_os_and_sudo_mode_handle_variants() {
        assert_eq!(parse_host_os("linux").unwrap(), HostOs::Linux);
        assert_eq!(parse_host_os("darwin").unwrap(), HostOs::Macos);
        assert_eq!(parse_host_os("win").unwrap(), HostOs::Windows);
        assert!(parse_host_os("plan9").is_err());

        assert_eq!(parse_sudo_mode("none").unwrap(), SudoMode::None);
        assert_eq!(parse_sudo_mode("nopasswd").unwrap(), SudoMode::NoPassword);
        assert_eq!(parse_sudo_mode("withPassword").unwrap(), SudoMode::WithPassword);
        assert!(parse_sudo_mode("bogus").is_err());
    }

    #[test]
    fn vps_high_risk_mutations_require_yes_and_allow_prod() {
        let prod = prod_host();
        let err = guard_vps_mutation(
            CliPolicy::Standard,
            &prod,
            "cli:vps",
            "vps firewall disable",
            true,
            false,
            false,
        )
        .unwrap_err();
        assert!(err.contains("--yes"));

        let err_prod = guard_vps_mutation(
            CliPolicy::Standard,
            &prod,
            "cli:vps",
            "vps firewall disable",
            true,
            false,
            true,
        )
        .unwrap_err();
        assert!(err_prod.contains("--allow-prod"));

        assert!(guard_vps_mutation(
            CliPolicy::Standard,
            &prod,
            "cli:vps",
            "vps firewall disable",
            true,
            true,
            true,
        )
        .is_ok());
    }

    #[test]
    fn installer_uninstall_requires_yes_and_respects_read_only() {
        let prod = prod_host();
        let uninstall = InstallAction::Uninstall {
            manager: "apt".to_string(),
            package: "curl".to_string(),
        };
        assert!(check_installer_action_allowed(
            CliPolicy::Standard,
            Some(&prod),
            &uninstall,
            false,
            false
        )
        .is_err());
        assert!(check_installer_action_allowed(
            CliPolicy::ReadOnly,
            Some(&prod),
            &uninstall,
            true,
            true
        )
        .is_err());
        assert!(check_installer_action_allowed(
            CliPolicy::ReadOnly,
            Some(&prod),
            &InstallAction::Refresh,
            false,
            false
        )
        .is_ok());
        assert!(check_installer_action_allowed(
            CliPolicy::Standard,
            Some(&prod),
            &uninstall,
            true,
            true
        )
        .is_ok());
    }

    #[test]
    fn topology_list_filters_by_workspace() {
        let list = vec![
            TopologyDiagram {
                id: "topo:1".to_string(),
                name: "Home".to_string(),
                workspace_id: "personal".to_string(),
                ..Default::default()
            },
            TopologyDiagram {
                id: "topo:2".to_string(),
                name: "Team".to_string(),
                workspace_id: "team".to_string(),
                ..Default::default()
            },
        ];
        assert_eq!(list_topologies_in(list.clone(), None).len(), 2);
        assert_eq!(list_topologies_in(list, Some("team")).len(), 1);
    }

    #[test]
    fn topology_summary_json_omits_nodes_and_edges_arrays() {
        let mut d = TopologyDiagram {
            id: "topo:1".to_string(),
            name: "Core".to_string(),
            workspace_id: "personal".to_string(),
            ..Default::default()
        };
        d.nodes.push(crate::resources::TopologyNode {
            id: "n1".to_string(),
            kind: "machine".to_string(),
            label: "API".to_string(),
            ..Default::default()
        });
        let summary = topology_to_summary_json(&d);
        assert_eq!(summary["nodeCount"], 1);
        assert_eq!(summary["edgeCount"], 0);
        assert!(summary.get("nodes").is_none());
        assert!(summary.get("edges").is_none());
    }
}
