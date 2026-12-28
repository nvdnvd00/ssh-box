use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use tauri::Emitter;

pub const STORE_CHANGED_EVENT: &str = "sshbox:store-changed";
const POLL_INTERVAL: Duration = Duration::from_millis(500);
const DELETION_CONFIRM_TICKS: u8 = 2;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StoreChangedEvent {
    pub hosts: bool,
    pub resources: bool,
    pub workspaces: bool,
    pub settings: bool,
    pub known_hosts: bool,
}

impl StoreChangedEvent {
    pub fn any(&self) -> bool {
        self.hosts || self.resources || self.workspaces || self.settings || self.known_hosts
    }
}

#[derive(Debug, Clone)]
pub struct StoreWatchPaths {
    pub hosts_json: PathBuf,
    pub ssh_config: PathBuf,
    pub resources_json: PathBuf,
    pub workspaces_json: PathBuf,
    pub workspace_bindings_json: PathBuf,
    pub settings_json: PathBuf,
    pub known_hosts: PathBuf,
}

impl StoreWatchPaths {
    pub fn default_paths() -> Self {
        let (ssh_config, hosts_json) = crate::host_store::default_paths();
        Self {
            hosts_json,
            ssh_config,
            resources_json: crate::resources::default_resources_path(),
            workspaces_json: crate::workspace_store::default_workspaces_path(),
            workspace_bindings_json: crate::workspace_store::default_bindings_path(),
            settings_json: crate::host_store::default_settings_path(),
            known_hosts: crate::ssh_pool::default_known_hosts_path(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum WatchedKind {
    HostsJson,
    SshConfig,
    ResourcesJson,
    WorkspacesJson,
    WorkspaceBindingsJson,
    SettingsJson,
    KnownHosts,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct FileStamp {
    len: u64,
    modified: Option<SystemTime>,
    #[cfg(unix)]
    ino: u64,
    #[cfg(unix)]
    ctime: i64,
    #[cfg(unix)]
    ctime_nsec: i64,
}

impl FileStamp {
    fn from_metadata(meta: &std::fs::Metadata) -> Self {
        Self {
            len: meta.len(),
            modified: meta.modified().ok(),
            #[cfg(unix)]
            ino: {
                use std::os::unix::fs::MetadataExt;
                meta.ino()
            },
            #[cfg(unix)]
            ctime: {
                use std::os::unix::fs::MetadataExt;
                meta.ctime()
            },
            #[cfg(unix)]
            ctime_nsec: {
                use std::os::unix::fs::MetadataExt;
                meta.ctime_nsec()
            },
        }
    }
}

fn sha256_bytes(bytes: &[u8]) -> [u8; 32] {
    let digest = Sha256::digest(bytes);
    let mut out = [0u8; 32];
    out.copy_from_slice(&digest);
    out
}

fn is_valid_payload(kind: WatchedKind, bytes: &[u8]) -> bool {
    match kind {
        WatchedKind::HostsJson => {
            serde_json::from_slice::<Vec<crate::host_store::HostEntry>>(bytes).is_ok()
        }
        WatchedKind::ResourcesJson => {
            serde_json::from_slice::<crate::resources::ResourcesStoreData>(bytes).is_ok()
        }
        WatchedKind::WorkspacesJson => {
            serde_json::from_slice::<crate::workspace_store::WorkspacesStoreData>(bytes)
                .map(|data| !data.workspaces.is_empty())
                .unwrap_or(false)
        }
        WatchedKind::WorkspaceBindingsJson => {
            serde_json::from_slice::<crate::workspace_store::WorkspaceBindingsStore>(bytes).is_ok()
        }
        WatchedKind::SettingsJson => serde_json::from_slice::<serde_json::Value>(bytes)
            .map(|val| val.is_object())
            .unwrap_or(false),
        WatchedKind::SshConfig | WatchedKind::KnownHosts => std::str::from_utf8(bytes).is_ok(),
    }
}

struct TrackedFile {
    kind: WatchedKind,
    path: PathBuf,
    last_stamp: Option<FileStamp>,
    last_valid_hash: Option<[u8; 32]>,
    missing_streak: u8,
}

impl TrackedFile {
    fn snapshot(kind: WatchedKind, path: PathBuf) -> Self {
        let mut last_stamp = None;
        let mut last_valid_hash = None;
        if let Ok(meta) = std::fs::metadata(&path) {
            let stamp = FileStamp::from_metadata(&meta);
            if let Ok(bytes) = std::fs::read(&path) {
                last_stamp = Some(stamp);
                if is_valid_payload(kind, &bytes) {
                    last_valid_hash = Some(sha256_bytes(&bytes));
                }
            }
        }
        Self {
            kind,
            path,
            last_stamp,
            last_valid_hash,
            missing_streak: 0,
        }
    }

    fn poll(&mut self) -> bool {
        match std::fs::metadata(&self.path) {
            Err(err) if err.kind() == ErrorKind::NotFound => {
                if self.last_valid_hash.is_some() {
                    self.missing_streak = self.missing_streak.saturating_add(1);
                    if self.missing_streak >= DELETION_CONFIRM_TICKS {
                        self.last_stamp = None;
                        self.last_valid_hash = None;
                        self.missing_streak = 0;
                        return true;
                    }
                    return false;
                }
                self.last_stamp = None;
                self.missing_streak = 0;
                false
            }
            Err(_) => false,
            Ok(meta) => {
                self.missing_streak = 0;
                let stamp = FileStamp::from_metadata(&meta);
                if self.last_stamp.as_ref() == Some(&stamp) && self.last_valid_hash.is_some() {
                    return false;
                }
                let Ok(bytes) = std::fs::read(&self.path) else {
                    return false;
                };
                if !is_valid_payload(self.kind, &bytes) {
                    self.last_stamp = Some(stamp);
                    return false;
                }
                let hash = sha256_bytes(&bytes);
                self.last_stamp = Some(stamp);
                if self.last_valid_hash != Some(hash) {
                    self.last_valid_hash = Some(hash);
                    return true;
                }
                false
            }
        }
    }
}

pub struct StoreWatcher {
    files: Vec<TrackedFile>,
}

impl StoreWatcher {
    pub fn new(paths: StoreWatchPaths) -> Self {
        let files = vec![
            TrackedFile::snapshot(WatchedKind::HostsJson, paths.hosts_json),
            TrackedFile::snapshot(WatchedKind::SshConfig, paths.ssh_config),
            TrackedFile::snapshot(WatchedKind::ResourcesJson, paths.resources_json),
            TrackedFile::snapshot(WatchedKind::WorkspacesJson, paths.workspaces_json),
            TrackedFile::snapshot(
                WatchedKind::WorkspaceBindingsJson,
                paths.workspace_bindings_json,
            ),
            TrackedFile::snapshot(WatchedKind::SettingsJson, paths.settings_json),
            TrackedFile::snapshot(WatchedKind::KnownHosts, paths.known_hosts),
        ];
        Self { files }
    }

    pub fn poll_changes(&mut self) -> Option<StoreChangedEvent> {
        let mut ev = StoreChangedEvent::default();
        for file in &mut self.files {
            if !file.poll() {
                continue;
            }
            match file.kind {
                WatchedKind::HostsJson | WatchedKind::SshConfig => {
                    ev.hosts = true;
                }
                WatchedKind::ResourcesJson => {
                    ev.resources = true;
                    ev.hosts = true;
                }
                WatchedKind::WorkspacesJson => {
                    ev.workspaces = true;
                }
                WatchedKind::WorkspaceBindingsJson => {
                    ev.hosts = true;
                    ev.resources = true;
                }
                WatchedKind::SettingsJson => {
                    ev.settings = true;
                }
                WatchedKind::KnownHosts => {
                    ev.known_hosts = true;
                }
            }
        }
        ev.any().then_some(ev)
    }
}

pub fn spawn_store_watcher(app: tauri::AppHandle) {
    let paths = StoreWatchPaths::default_paths();
    tauri::async_runtime::spawn(async move {
        let mut watcher = StoreWatcher::new(paths);
        let mut interval = tokio::time::interval(POLL_INTERVAL);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        interval.tick().await;
        loop {
            interval.tick().await;
            if let Some(ev) = watcher.poll_changes() {
                let _ = app.emit(STORE_CHANGED_EVENT, ev);
            }
        }
    });
}

#[allow(dead_code)]
fn _ensure_path_ref(_: &Path) {}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "ssh-box-store-watcher-{name}-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn test_paths(dir: &Path) -> StoreWatchPaths {
        StoreWatchPaths {
            hosts_json: dir.join("hosts.json"),
            ssh_config: dir.join(".ssh").join("config"),
            resources_json: dir.join("resources.json"),
            workspaces_json: dir.join("workspaces.json"),
            workspace_bindings_json: dir.join("workspace_bindings.json"),
            settings_json: dir.join("settings.json"),
            known_hosts: dir.join("known_hosts"),
        }
    }

    fn write_valid_baseline(paths: &StoreWatchPaths) {
        std::fs::write(&paths.hosts_json, "[]").unwrap();
        std::fs::write(&paths.resources_json, "{}").unwrap();
        std::fs::write(
            &paths.workspaces_json,
            r#"{"activeWorkspaceId":"personal","workspaces":[{"id":"personal","name":"Personal","sync":{"kind":"localOnly"}}]}"#,
        )
        .unwrap();
        std::fs::write(&paths.workspace_bindings_json, "{}").unwrap();
        std::fs::write(&paths.settings_json, r#"{"settings":{}}"#).unwrap();
        std::fs::write(&paths.known_hosts, "example.com ssh-ed25519 AAAA\n").unwrap();
    }

    fn sample_host_json(id: &str) -> String {
        format!(
            r#"[{{"id":"{id}","alias":"api","hostname":"10.0.0.1","user":"root","port":22,"source":"custom"}}]"#
        )
    }

    #[test]
    fn no_change_returns_none() {
        let dir = temp_dir("noop");
        let paths = test_paths(&dir);
        write_valid_baseline(&paths);

        let mut watcher = StoreWatcher::new(paths);
        assert_eq!(watcher.poll_changes(), None);
        assert_eq!(watcher.poll_changes(), None);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn resources_edit_emits_resources_and_hosts_then_quiets() {
        let dir = temp_dir("resources");
        let paths = test_paths(&dir);
        write_valid_baseline(&paths);

        let mut watcher = StoreWatcher::new(paths.clone());
        std::fs::write(
            &paths.resources_json,
            r#"{"groups":[{"id":"g1","name":"Prod"}]}"#,
        )
        .unwrap();

        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                hosts: true,
                resources: true,
                ..Default::default()
            })
        );
        assert_eq!(watcher.poll_changes(), None);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn invalid_json_is_ignored_and_recovers_when_fixed() {
        let dir = temp_dir("invalid-json");
        let paths = test_paths(&dir);
        write_valid_baseline(&paths);

        let mut watcher = StoreWatcher::new(paths.clone());

        // Broken JSON must not trigger a reload.
        std::fs::write(&paths.hosts_json, r#"[{"id":"broken""#).unwrap();
        assert_eq!(watcher.poll_changes(), None);
        assert_eq!(watcher.poll_changes(), None);

        // Empty workspaces array is also rejected.
        std::fs::write(
            &paths.workspaces_json,
            r#"{"activeWorkspaceId":"personal","workspaces":[]}"#,
        )
        .unwrap();
        assert_eq!(watcher.poll_changes(), None);

        // Fixing hosts.json emits hosts change immediately.
        std::fs::write(&paths.hosts_json, sample_host_json("custom:fixed")).unwrap();
        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                hosts: true,
                ..Default::default()
            })
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn atomic_rename_over_hosts_json_is_detected() {
        let dir = temp_dir("atomic-rename");
        let paths = test_paths(&dir);
        write_valid_baseline(&paths);

        let mut watcher = StoreWatcher::new(paths.clone());
        let tmp = dir.join("hosts.json.tmp");
        std::fs::write(&tmp, sample_host_json("custom:renamed")).unwrap();
        std::fs::rename(&tmp, &paths.hosts_json).unwrap();

        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                hosts: true,
                ..Default::default()
            })
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn missing_ssh_config_created_later_is_detected() {
        let dir = temp_dir("ssh-config-created");
        let paths = test_paths(&dir);
        write_valid_baseline(&paths);

        let mut watcher = StoreWatcher::new(paths.clone());
        assert_eq!(watcher.poll_changes(), None);

        std::fs::create_dir_all(paths.ssh_config.parent().unwrap()).unwrap();
        std::fs::write(&paths.ssh_config, "Host bastion\n  HostName 10.0.0.2\n").unwrap();

        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                hosts: true,
                ..Default::default()
            })
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn deletion_requires_two_consecutive_missing_ticks() {
        let dir = temp_dir("delete-debounce");
        let paths = test_paths(&dir);
        write_valid_baseline(&paths);

        let mut watcher = StoreWatcher::new(paths.clone());

        // Transient delete + recreate before second tick produces no event.
        std::fs::remove_file(&paths.known_hosts).unwrap();
        assert_eq!(watcher.poll_changes(), None);
        std::fs::write(&paths.known_hosts, "example.com ssh-ed25519 AAAA\n").unwrap();
        assert_eq!(watcher.poll_changes(), None);

        // Two consecutive missing ticks confirm deletion and emit once.
        std::fs::remove_file(&paths.known_hosts).unwrap();
        assert_eq!(watcher.poll_changes(), None);
        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                known_hosts: true,
                ..Default::default()
            })
        );
        assert_eq!(watcher.poll_changes(), None);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn bindings_workspaces_settings_and_known_hosts_fan_out_correctly() {
        let dir = temp_dir("fanout");
        let paths = test_paths(&dir);
        write_valid_baseline(&paths);

        let mut watcher = StoreWatcher::new(paths.clone());

        std::fs::write(
            &paths.workspace_bindings_json,
            r#"{"personal":{"hostPrefs":{}}}"#,
        )
        .unwrap();
        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                hosts: true,
                resources: true,
                ..Default::default()
            })
        );

        std::fs::write(
            &paths.workspaces_json,
            r#"{"activeWorkspaceId":"personal","workspaces":[{"id":"personal","name":"Personal Home","sync":{"kind":"localOnly"}}]}"#,
        )
        .unwrap();
        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                workspaces: true,
                ..Default::default()
            })
        );

        std::fs::write(&paths.settings_json, r#"{"settings":{"language":"vi"}}"#).unwrap();
        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                settings: true,
                ..Default::default()
            })
        );

        std::fs::write(&paths.known_hosts, "new.host ssh-ed25519 BBBB\n").unwrap();
        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                known_hosts: true,
                ..Default::default()
            })
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn multiple_files_changed_in_one_tick_are_coalesced() {
        let dir = temp_dir("coalesce");
        let paths = test_paths(&dir);
        write_valid_baseline(&paths);

        let mut watcher = StoreWatcher::new(paths.clone());
        std::fs::write(&paths.hosts_json, sample_host_json("custom:multi")).unwrap();
        std::fs::write(&paths.settings_json, r#"{"settings":{"language":"en"}}"#).unwrap();
        std::fs::write(&paths.known_hosts, "multi.host ssh-ed25519 CCCC\n").unwrap();

        assert_eq!(
            watcher.poll_changes(),
            Some(StoreChangedEvent {
                hosts: true,
                resources: false,
                workspaces: false,
                settings: true,
                known_hosts: true,
            })
        );
        assert_eq!(watcher.poll_changes(), None);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
