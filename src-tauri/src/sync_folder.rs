use crate::sync_engine::{
    RemotePullResult, SyncTransport, TransportPushResult, TransportTestResult, MAX_SYNC_FILES,
    MAX_SYNC_FILE_BYTES, SYNC_ENTITY_DIRS,
};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Instant;

pub struct SharedFolderTransport {
    pub folder_path: PathBuf,
    pub read_only: bool,
}

impl SharedFolderTransport {
    pub fn new(folder_path: impl Into<PathBuf>, read_only: bool) -> Self {
        Self {
            folder_path: folder_path.into(),
            read_only,
        }
    }
}

#[async_trait::async_trait]
impl SyncTransport for SharedFolderTransport {
    async fn test_connection(&self) -> Result<TransportTestResult, String> {
        let start = Instant::now();
        if !self.folder_path.exists() {
            return Ok(TransportTestResult {
                ok: false,
                message: format!("Folder does not exist: {}", self.folder_path.display()),
                latency_ms: start.elapsed().as_millis() as u64,
                writable: false,
                empty_remote: true,
            });
        }
        if !self.folder_path.is_dir() {
            return Ok(TransportTestResult {
                ok: false,
                message: format!("Path is not a directory: {}", self.folder_path.display()),
                latency_ms: start.elapsed().as_millis() as u64,
                writable: false,
                empty_remote: true,
            });
        }
        if let Err(e) = std::fs::read_dir(&self.folder_path) {
            return Ok(TransportTestResult {
                ok: false,
                message: format!("Folder is not readable: {e}"),
                latency_ms: start.elapsed().as_millis() as u64,
                writable: false,
                empty_remote: true,
            });
        }

        let writable = if self.read_only {
            false
        } else {
            let probe = self
                .folder_path
                .join(format!(".sshbox-probe-{}.tmp", uuid::Uuid::new_v4()));
            match std::fs::write(&probe, b"ok") {
                Ok(()) => {
                    let _ = std::fs::remove_file(&probe);
                    true
                }
                Err(_) => false,
            }
        };
        let empty_remote = !self.folder_path.join("workspace.json").exists();
        let message = if self.read_only {
            "Connected (read-only)".to_string()
        } else if !writable {
            "Folder is readable, but not writable".to_string()
        } else if empty_remote {
            "Connected (empty folder — ready to initialize)".to_string()
        } else {
            "Connected (read/write)".to_string()
        };

        Ok(TransportTestResult {
            ok: self.read_only || writable,
            message,
            latency_ms: start.elapsed().as_millis() as u64,
            writable,
            empty_remote,
        })
    }

    async fn pull_snapshot(&self) -> Result<RemotePullResult, String> {
        if !self.folder_path.is_dir() {
            return Err(format!(
                "Shared folder not found: {}",
                self.folder_path.display()
            ));
        }

        let mut files = BTreeMap::new();
        let mut warnings = Vec::new();

        let manifest_path = self.folder_path.join("workspace.json");
        if manifest_path.is_file() {
            let content = read_checked_file(&manifest_path, "workspace.json")?;
            files.insert("workspace.json".to_string(), content);
        }

        for dir_name in SYNC_ENTITY_DIRS {
            let dir_path = self.folder_path.join(dir_name);
            if !dir_path.is_dir() {
                continue;
            }
            let entries = std::fs::read_dir(&dir_path)
                .map_err(|e| format!("Failed to read {dir_name}: {e}"))?;
            let mut names = BTreeSet::new();
            let mut entry_list = Vec::new();
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_file() {
                    continue;
                }
                let Some(name) = entry.file_name().to_str().map(ToOwned::to_owned) else {
                    continue;
                };
                if should_ignore_filename(&name) {
                    continue;
                }
                names.insert(name.clone());
                entry_list.push((name, path));
            }

            for (name, path) in entry_list {
                let rel = format!("{dir_name}/{name}");
                if is_cloud_conflict_filename(&name, &names) {
                    warnings.push(format!("Detected conflicted copy (skipped): {rel}"));
                    continue;
                }
                if !(name.ends_with(".json") || name.ends_with(".md")) {
                    continue;
                }
                if files.len() >= MAX_SYNC_FILES {
                    return Err(format!(
                        "Shared folder exceeds max sync file limit ({MAX_SYNC_FILES})"
                    ));
                }
                let content = read_checked_file(&path, &rel)?;
                files.insert(rel, content);
            }
        }

        let is_empty_remote = !files.contains_key("workspace.json") && files.is_empty();
        Ok(RemotePullResult {
            files,
            warnings,
            is_empty_remote,
        })
    }

    async fn push_snapshot(
        &self,
        files: &BTreeMap<String, String>,
        _commit_message: &str,
    ) -> Result<TransportPushResult, String> {
        if self.read_only {
            return Err("Workspace is read-only. Cannot write to shared folder.".to_string());
        }
        if !self.folder_path.is_dir() {
            return Err(format!(
                "Shared folder not found: {}",
                self.folder_path.display()
            ));
        }

        let mut written_or_deleted = 0usize;
        for (rel, content) in files {
            validate_canonical_rel_path(rel)?;
            if content.len() > MAX_SYNC_FILE_BYTES {
                return Err(format!(
                    "Sync file '{rel}' exceeds 2 MB limit ({} bytes)",
                    content.len()
                ));
            }
            let target = self.folder_path.join(rel);
            if target.is_file()
                && std::fs::read_to_string(&target).ok().as_deref() == Some(content.as_str())
            {
                continue;
            }
            write_atomic(&target, content.as_bytes())?;
            written_or_deleted += 1;
        }

        // Clean stale canonical files ONLY inside SYNC_ENTITY_DIRS (never touch unrelated user files)
        for dir_name in SYNC_ENTITY_DIRS {
            let dir_path = self.folder_path.join(dir_name);
            if !dir_path.is_dir() {
                continue;
            }
            if let Ok(entries) = std::fs::read_dir(&dir_path) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if !path.is_file() {
                        continue;
                    }
                    let Some(name) = entry.file_name().to_str().map(ToOwned::to_owned) else {
                        continue;
                    };
                    if should_ignore_filename(&name) {
                        continue;
                    }
                    if !(name.ends_with(".json") || name.ends_with(".md")) {
                        continue;
                    }
                    let rel = format!("{dir_name}/{name}");
                    if !files.contains_key(&rel) {
                        if std::fs::remove_file(&path).is_ok() {
                            written_or_deleted += 1;
                        }
                    }
                }
            }
        }

        Ok(TransportPushResult {
            pushed_files: written_or_deleted,
            commit_hash: None,
            non_fast_forward: false,
        })
    }
}

fn read_checked_file(path: &Path, rel: &str) -> Result<String, String> {
    let meta = std::fs::metadata(path).map_err(|e| format!("Failed to stat {rel}: {e}"))?;
    if meta.len() as usize > MAX_SYNC_FILE_BYTES {
        return Err(format!(
            "Sync file '{rel}' exceeds 2 MB limit ({} bytes)",
            meta.len()
        ));
    }
    std::fs::read_to_string(path).map_err(|e| format!("Failed to read {rel}: {e}"))
}

fn validate_canonical_rel_path(rel: &str) -> Result<(), String> {
    if rel == "workspace.json" {
        return Ok(());
    }
    let Some((dir, file)) = rel.split_once('/') else {
        return Err(format!("Unexpected sync path: {rel}"));
    };
    if !SYNC_ENTITY_DIRS.contains(&dir)
        || file.is_empty()
        || file.contains('/')
        || file.contains('\\')
        || file.contains("..")
    {
        return Err(format!("Invalid canonical sync path: {rel}"));
    }
    Ok(())
}

fn write_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    let parent = target
        .parent()
        .ok_or_else(|| format!("Invalid target path: {}", target.display()))?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let tmp_name = format!(
        ".{}.sshbox.{}.tmp",
        target
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("sync"),
        std::process::id()
    );
    let tmp_path = parent.join(tmp_name);
    {
        let mut file = std::fs::File::create(&tmp_path).map_err(|e| e.to_string())?;
        file.write_all(bytes).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
    }
    std::fs::rename(&tmp_path, target).map_err(|e| {
        let _ = std::fs::remove_file(&tmp_path);
        e.to_string()
    })
}

fn should_ignore_filename(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with('.')
        || lower == "thumbs.db"
        || lower == "desktop.ini"
        || lower.ends_with(".tmp")
        || lower.ends_with(".part")
        || lower.ends_with(".download")
}

fn is_cloud_conflict_filename(name: &str, siblings: &BTreeSet<String>) -> bool {
    let lower = name.to_ascii_lowercase();
    if lower.contains("conflicted copy") || lower.contains("conflict") {
        return true;
    }
    // Pattern like "<stem> (1).json" alongside "<stem>.json"
    for ext in [".json", ".md"] {
        if let Some(stem) = name.strip_suffix(ext) {
            if let Some(open) = stem.rfind(" (") {
                if let Some(num) = stem[open + 2..].strip_suffix(')') {
                    if !num.is_empty() && num.chars().all(|c| c.is_ascii_digit()) {
                        let base_name = format!("{}{ext}", &stem[..open]);
                        if siblings.contains(&base_name) {
                            return true;
                        }
                    }
                }
            }
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ssh-box-sf-{tag}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn shared_folder_test_connection_checks_read_write_and_missing_dir() {
        let missing = std::env::temp_dir().join(format!("ssh-box-missing-{}", uuid::Uuid::new_v4()));
        let res_missing = SharedFolderTransport::new(&missing, false)
            .test_connection()
            .await
            .unwrap();
        assert!(!res_missing.ok);

        let dir = temp_dir("conn");
        let res_rw = SharedFolderTransport::new(&dir, false)
            .test_connection()
            .await
            .unwrap();
        assert!(res_rw.ok);
        assert!(res_rw.writable);
        assert!(res_rw.empty_remote);

        let res_ro = SharedFolderTransport::new(&dir, true)
            .test_connection()
            .await
            .unwrap();
        assert!(res_ro.ok);
        assert!(!res_ro.writable);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn shared_folder_push_writes_atomically_and_cleans_stale_canonical_files() {
        let dir = temp_dir("push");
        let transport = SharedFolderTransport::new(&dir, false);

        // Unrelated user file must survive push cleanup
        std::fs::write(dir.join("README.txt"), "keep me").unwrap();
        std::fs::create_dir_all(dir.join("machines")).unwrap();
        std::fs::write(dir.join("machines/custom__stale.json"), "{}").unwrap();
        std::fs::write(dir.join("machines/notes.txt"), "user text").unwrap();

        let mut files = BTreeMap::new();
        files.insert("workspace.json".into(), "{\"schemaVersion\":1}\n".into());
        files.insert("machines/custom__1.json".into(), "{\"id\":\"custom:1\"}\n".into());

        let push = transport.push_snapshot(&files, "sync").await.unwrap();
        assert_eq!(push.pushed_files, 3); // 2 written + 1 stale deleted
        assert!(dir.join("workspace.json").exists());
        assert!(dir.join("machines/custom__1.json").exists());
        assert!(!dir.join("machines/custom__stale.json").exists());
        assert_eq!(std::fs::read_to_string(dir.join("README.txt")).unwrap(), "keep me");
        assert_eq!(
            std::fs::read_to_string(dir.join("machines/notes.txt")).unwrap(),
            "user text"
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn shared_folder_pull_ignores_dotfiles_and_warns_on_conflicted_copy() {
        let dir = temp_dir("pull");
        std::fs::create_dir_all(dir.join("machines")).unwrap();
        std::fs::write(dir.join("workspace.json"), "{\"schemaVersion\":1}\n").unwrap();
        std::fs::write(dir.join("machines/custom__1.json"), "{\"id\":\"custom:1\"}\n").unwrap();
        std::fs::write(
            dir.join("machines/custom__1 (conflicted copy).json"),
            "{\"id\":\"custom:1\"}\n",
        )
        .unwrap();
        std::fs::write(dir.join("machines/custom__1 (1).json"), "{\"id\":\"custom:1\"}\n").unwrap();
        std::fs::write(dir.join("machines/.DS_Store"), "junk").unwrap();
        std::fs::write(dir.join("machines/Thumbs.db"), "junk").unwrap();
        std::fs::write(dir.join("machines/desktop.ini"), "junk").unwrap();
        std::fs::write(dir.join("machines/partial.tmp"), "junk").unwrap();
        std::fs::write(dir.join("machines/partial.part"), "junk").unwrap();
        std::fs::write(dir.join("machines/partial.download"), "junk").unwrap();

        let pulled = SharedFolderTransport::new(&dir, false)
            .pull_snapshot()
            .await
            .unwrap();
        assert!(!pulled.is_empty_remote);
        assert_eq!(pulled.files.len(), 2);
        assert!(pulled.files.contains_key("workspace.json"));
        assert!(pulled.files.contains_key("machines/custom__1.json"));
        assert_eq!(pulled.warnings.len(), 2);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn shared_folder_push_rejects_when_read_only() {
        let dir = temp_dir("ro");
        let mut files = BTreeMap::new();
        files.insert("workspace.json".into(), "{}".into());

        let err = SharedFolderTransport::new(&dir, true)
            .push_snapshot(&files, "blocked")
            .await;
        assert!(err.is_err());
        assert!(!dir.join("workspace.json").exists());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn shared_folder_push_skips_unchanged_files_delta_write() {
        let dir = temp_dir("delta");
        let transport = SharedFolderTransport::new(&dir, false);
        let mut files = BTreeMap::new();
        files.insert("workspace.json".into(), "{\"schemaVersion\":1}\n".into());
        files.insert("machines/custom__1.json".into(), "{\"id\":\"custom:1\"}\n".into());

        let first = transport.push_snapshot(&files, "first").await.unwrap();
        assert_eq!(first.pushed_files, 2);
        let mtime_before = std::fs::metadata(dir.join("machines/custom__1.json"))
            .unwrap()
            .modified()
            .unwrap();

        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        let second = transport.push_snapshot(&files, "second").await.unwrap();
        assert_eq!(second.pushed_files, 0);
        let mtime_after = std::fs::metadata(dir.join("machines/custom__1.json"))
            .unwrap()
            .modified()
            .unwrap();
        assert_eq!(mtime_before, mtime_after);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
