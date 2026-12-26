use crate::sync_engine::{
    encode_fs_id, RemotePullResult, SyncTransport, TransportPushResult, TransportTestResult,
    MAX_SYNC_FILES, MAX_SYNC_FILE_BYTES, SYNC_ENTITY_DIRS,
};
use crate::vault;
use crate::workspace_store::{
    validate_relative_subdir, validate_repo_url_no_embedded_creds, GitAuthMode, GitSyncConfig,
};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tokio::process::Command;

pub const GIT_CMD_TIMEOUT_SECS: u64 = 30;

pub fn git_pat_vault_key(workspace_id: &str) -> String {
    format!("sync:git-pat:{workspace_id}")
}

pub fn default_sync_repos_dir() -> PathBuf {
    crate::host_store::app_config_dir().join("sync_repos")
}

pub fn git_repo_clone_dir_in(repos_dir: &Path, workspace_id: &str) -> Result<PathBuf, String> {
    let encoded = encode_fs_id(workspace_id)?;
    Ok(repos_dir.join(encoded))
}

pub fn delete_git_repo_clone_dir_in(repos_dir: &Path, workspace_id: &str) -> Result<(), String> {
    if let Ok(path) = git_repo_clone_dir_in(repos_dir, workspace_id) {
        if path.exists() {
            std::fs::remove_dir_all(&path).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Scrubs raw PAT values and any URL-embedded `scheme://userinfo@` credentials
/// before returning git error output to logs or frontend.
pub fn redact_git_secrets(msg: &str, pat: Option<&str>) -> String {
    let mut out = msg.to_string();
    if let Some(secret) = pat.map(str::trim).filter(|s| !s.is_empty()) {
        out = out.replace(secret, "[REDACTED]");
    }
    for scheme in ["https://", "http://", "ssh://"] {
        let mut search_from = 0;
        while let Some(rel) = out[search_from..].find(scheme) {
            let start = search_from + rel + scheme.len();
            let rest = &out[start..];
            let end_rel = rest
                .find(|c: char| c.is_whitespace() || matches!(c, '/' | '\'' | '"' | ')' | ']'))
                .unwrap_or(rest.len());
            let authority = &rest[..end_rel];
            if let Some(at_rel) = authority.rfind('@') {
                let userinfo = &authority[..at_rel];
                if userinfo != "[REDACTED]"
                    && (scheme != "ssh://" || userinfo.contains(':'))
                {
                    out.replace_range(start..start + at_rel, "[REDACTED]");
                    search_from = start + "[REDACTED]".len() + 1;
                    continue;
                }
            }
            search_from = start + end_rel;
        }
    }
    out
}

/// RAII wrapper for a temporary `GIT_ASKPASS` script deleted immediately when dropped.
pub struct AskPassGuard {
    dir: PathBuf,
    pub script_path: PathBuf,
}

impl AskPassGuard {
    pub fn create() -> Result<Self, String> {
        let dir = std::env::temp_dir().join(format!("sshbox-askpass-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
            let script_path = dir.join("askpass.sh");
            let body = "#!/bin/sh\ncase \"$1\" in\n  *Username*|*username*) printf '%s\\n' \"$SSHBOX_GIT_USER\" ;;\n  *) printf '%s\\n' \"$SSHBOX_GIT_PAT\" ;;\nesac\n";
            std::fs::write(&script_path, body).map_err(|e| {
                let _ = std::fs::remove_dir_all(&dir);
                e.to_string()
            })?;
            let _ =
                std::fs::set_permissions(&script_path, std::fs::Permissions::from_mode(0o700));
            Ok(Self { dir, script_path })
        }
        #[cfg(windows)]
        {
            let script_path = dir.join("askpass.cmd");
            let body = "@echo off\r\necho %~1 | findstr /I \"Username\" >nul\r\nif %errorlevel%==0 (echo %SSHBOX_GIT_USER%) else (echo %SSHBOX_GIT_PAT%)\r\n";
            std::fs::write(&script_path, body).map_err(|e| {
                let _ = std::fs::remove_dir_all(&dir);
                e.to_string()
            })?;
            Ok(Self { dir, script_path })
        }
    }
}

impl Drop for AskPassGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.script_path);
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn shell_quote_single(raw: &str) -> String {
    format!("'{}'", raw.replace('\'', "'\\''"))
}

struct GitOutput {
    success: bool,
    stdout: String,
    stderr: String,
}

pub struct GitCliTransport {
    pub workspace_id: String,
    pub config: GitSyncConfig,
    pub clone_dir: PathBuf,
    pub pat_override: Option<String>,
    pub ssh_key_path_override: Option<PathBuf>,
}

impl GitCliTransport {
    pub fn from_workspace(
        workspace_id: &str,
        mut config: GitSyncConfig,
        pat_override: Option<String>,
    ) -> Result<Self, String> {
        config.repo_url = validate_repo_url_no_embedded_creds(&config.repo_url)?;
        config.subdir = validate_relative_subdir(&config.subdir)?;
        if config.branch.trim().is_empty() {
            config.branch = "main".to_string();
        } else {
            config.branch = config.branch.trim().to_string();
        }
        let clone_dir = git_repo_clone_dir_in(&default_sync_repos_dir(), workspace_id)?;
        Ok(Self {
            workspace_id: workspace_id.to_string(),
            config,
            clone_dir,
            pat_override,
            ssh_key_path_override: None,
        })
    }

    pub fn with_clone_dir(
        workspace_id: &str,
        mut config: GitSyncConfig,
        clone_dir: PathBuf,
        pat_override: Option<String>,
        ssh_key_path_override: Option<PathBuf>,
    ) -> Result<Self, String> {
        config.repo_url = validate_repo_url_no_embedded_creds(&config.repo_url)?;
        config.subdir = validate_relative_subdir(&config.subdir)?;
        if config.branch.trim().is_empty() {
            config.branch = "main".to_string();
        } else {
            config.branch = config.branch.trim().to_string();
        }
        Ok(Self {
            workspace_id: workspace_id.to_string(),
            config,
            clone_dir,
            pat_override,
            ssh_key_path_override,
        })
    }

    fn resolve_pat(&self) -> Result<Option<String>, String> {
        if let Some(p) = self
            .pat_override
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            return Ok(Some(p.to_string()));
        }
        match &self.config.auth_mode {
            GitAuthMode::HttpsPat { .. } => {
                let stored = vault::get_secret(&git_pat_vault_key(&self.workspace_id))?
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                if stored.is_none() {
                    return Err(
                        "No Git Personal Access Token saved for this workspace. Enter a PAT in workspace settings."
                            .to_string(),
                    );
                }
                Ok(stored)
            }
            _ => Ok(None),
        }
    }

    fn resolve_ssh_key_path(&self, ssh_key_id: &str) -> Result<PathBuf, String> {
        if let Some(ref p) = self.ssh_key_path_override {
            return Ok(p.clone());
        }
        let store = crate::resources::load_resources();
        let item = store
            .ssh_keys
            .iter()
            .find(|k| k.id == ssh_key_id)
            .ok_or_else(|| format!("Selected SSH key '{ssh_key_id}' was not found."))?;
        let path = PathBuf::from(&item.private_key_path);
        if !path.is_file() {
            return Err(format!(
                "SSH private key file is missing: {}",
                path.display()
            ));
        }
        Ok(path)
    }

    fn target_root(&self) -> PathBuf {
        if self.config.subdir.is_empty() {
            self.clone_dir.clone()
        } else {
            self.clone_dir.join(&self.config.subdir)
        }
    }

    async fn run_git(&self, cwd: Option<&Path>, args: &[&str]) -> Result<GitOutput, String> {
        let mut cmd = Command::new("git");
        cmd.args(args);
        if let Some(dir) = cwd {
            cmd.current_dir(dir);
        }
        cmd.env("GIT_TERMINAL_PROMPT", "0");
        cmd.env("LC_ALL", "C");

        let mut _askpass_guard: Option<AskPassGuard> = None;
        let mut active_pat: Option<String> = None;

        match &self.config.auth_mode {
            GitAuthMode::System => {}
            GitAuthMode::SshKey { ssh_key_id } => {
                let key_path = self.resolve_ssh_key_path(ssh_key_id)?;
                let ssh_cmd = format!(
                    "ssh -i {} -o IdentitiesOnly=yes -o BatchMode=yes",
                    shell_quote_single(&key_path.to_string_lossy())
                );
                cmd.env("GIT_SSH_COMMAND", ssh_cmd);
            }
            GitAuthMode::HttpsPat { username } => {
                if let Some(pat) = self.resolve_pat()? {
                    let guard = AskPassGuard::create()?;
                    let user = username
                        .as_deref()
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .unwrap_or("git");
                    cmd.env("GIT_ASKPASS", &guard.script_path);
                    cmd.env("SSHBOX_GIT_USER", user);
                    cmd.env("SSHBOX_GIT_PAT", &pat);
                    active_pat = Some(pat);
                    _askpass_guard = Some(guard);
                }
            }
        }

        let fut = cmd.output();
        let output = match tokio::time::timeout(Duration::from_secs(GIT_CMD_TIMEOUT_SECS), fut).await
        {
            Ok(Ok(out)) => out,
            Ok(Err(e)) if e.kind() == std::io::ErrorKind::NotFound => {
                return Err(
                    "Git CLI ('git') was not found on PATH. Please install Git to use Git Sync."
                        .to_string(),
                );
            }
            Ok(Err(e)) => {
                return Err(redact_git_secrets(
                    &format!("Failed to execute git: {e}"),
                    active_pat.as_deref(),
                ));
            }
            Err(_) => {
                return Err(format!(
                    "Git command timed out after {GIT_CMD_TIMEOUT_SECS}s."
                ));
            }
        };

        let stdout = redact_git_secrets(
            &String::from_utf8_lossy(&output.stdout),
            active_pat.as_deref(),
        );
        let stderr = redact_git_secrets(
            &String::from_utf8_lossy(&output.stderr),
            active_pat.as_deref(),
        );
        Ok(GitOutput {
            success: output.status.success(),
            stdout,
            stderr,
        })
    }

    async fn init_empty_local_repo(&self) -> Result<(), String> {
        std::fs::create_dir_all(&self.clone_dir).map_err(|e| e.to_string())?;
        let init = self
            .run_git(Some(&self.clone_dir), &["init"])
            .await?;
        if !init.success {
            return Err(format!("git init failed: {}", init.stderr.trim()));
        }
        let _ = self
            .run_git(Some(&self.clone_dir), &["remote", "remove", "origin"])
            .await;
        let add_remote = self
            .run_git(
                Some(&self.clone_dir),
                &["remote", "add", "origin", &self.config.repo_url],
            )
            .await?;
        if !add_remote.success {
            return Err(format!(
                "git remote add failed: {}",
                add_remote.stderr.trim()
            ));
        }
        let checkout = self
            .run_git(
                Some(&self.clone_dir),
                &["checkout", "-B", &self.config.branch],
            )
            .await?;
        if !checkout.success {
            return Err(format!(
                "git checkout failed: {}",
                checkout.stderr.trim()
            ));
        }
        Ok(())
    }

    async fn ensure_local_repo(&self) -> Result<(), String> {
        if !self.clone_dir.join(".git").exists() {
            self.init_empty_local_repo().await
        } else {
            let set_url = self
                .run_git(
                    Some(&self.clone_dir),
                    &["remote", "set-url", "origin", &self.config.repo_url],
                )
                .await?;
            if !set_url.success {
                let _ = self
                    .run_git(
                        Some(&self.clone_dir),
                        &["remote", "add", "origin", &self.config.repo_url],
                    )
                    .await;
            }
            Ok(())
        }
    }
}

#[async_trait::async_trait]
impl SyncTransport for GitCliTransport {
    async fn test_connection(&self) -> Result<TransportTestResult, String> {
        let start = Instant::now();
        let res = self
            .run_git(
                None,
                &[
                    "ls-remote",
                    "--heads",
                    "--",
                    &self.config.repo_url,
                    &self.config.branch,
                ],
            )
            .await;
        let latency_ms = start.elapsed().as_millis() as u64;
        match res {
            Ok(out) if out.success => {
                if !out.stdout.trim().is_empty() {
                    Ok(TransportTestResult {
                        ok: true,
                        message: format!("Connected to branch '{}'", self.config.branch),
                        latency_ms,
                        writable: !self.config.read_only,
                        empty_remote: false,
                    })
                } else {
                    Ok(TransportTestResult {
                        ok: true,
                        message: format!(
                            "Connected (branch '{}' not initialized yet — ready to push)",
                            self.config.branch
                        ),
                        latency_ms,
                        writable: !self.config.read_only,
                        empty_remote: true,
                    })
                }
            }
            Ok(out) => Ok(TransportTestResult {
                ok: false,
                message: classify_git_error(&out.stderr),
                latency_ms,
                writable: false,
                empty_remote: true,
            }),
            Err(err) => Ok(TransportTestResult {
                ok: false,
                message: err,
                latency_ms,
                writable: false,
                empty_remote: true,
            }),
        }
    }

    async fn pull_snapshot(&self) -> Result<RemotePullResult, String> {
        if !self.clone_dir.join(".git").exists() {
            if let Some(parent) = self.clone_dir.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let clone_str = self.clone_dir.to_string_lossy().to_string();
            let cloned = self
                .run_git(
                    None,
                    &[
                        "clone",
                        "--branch",
                        &self.config.branch,
                        "--single-branch",
                        "--",
                        &self.config.repo_url,
                        &clone_str,
                    ],
                )
                .await?;
            if !cloned.success {
                let err_lc = cloned.stderr.to_ascii_lowercase();
                if err_lc.contains("not found in upstream")
                    || err_lc.contains("remote branch")
                    || err_lc.contains("empty repository")
                {
                    if self.clone_dir.exists() {
                        let _ = std::fs::remove_dir_all(&self.clone_dir);
                    }
                    self.init_empty_local_repo().await?;
                    return Ok(RemotePullResult {
                        files: BTreeMap::new(),
                        warnings: Vec::new(),
                        is_empty_remote: true,
                    });
                }
                return Err(classify_git_error(&cloned.stderr));
            }
        } else {
            self.ensure_local_repo().await?;
            let fetched = self
                .run_git(
                    Some(&self.clone_dir),
                    &["fetch", "origin", &self.config.branch],
                )
                .await?;
            if !fetched.success {
                let err_lc = fetched.stderr.to_ascii_lowercase();
                if err_lc.contains("couldn't find remote ref") {
                    return Ok(RemotePullResult {
                        files: BTreeMap::new(),
                        warnings: Vec::new(),
                        is_empty_remote: true,
                    });
                }
                return Err(classify_git_error(&fetched.stderr));
            }
            let checkout = self
                .run_git(
                    Some(&self.clone_dir),
                    &["checkout", "-B", &self.config.branch, "FETCH_HEAD"],
                )
                .await?;
            if !checkout.success {
                return Err(classify_git_error(&checkout.stderr));
            }
            let _ = self
                .run_git(Some(&self.clone_dir), &["clean", "-fd"])
                .await;
        }

        let target = self.target_root();
        let files = read_canonical_tree(&target)?;
        let is_empty_remote = files.is_empty();
        Ok(RemotePullResult {
            files,
            warnings: Vec::new(),
            is_empty_remote,
        })
    }

    async fn push_snapshot(
        &self,
        files: &BTreeMap<String, String>,
        commit_message: &str,
    ) -> Result<TransportPushResult, String> {
        if self.config.read_only {
            return Err("Workspace is read-only. Pushing to Git is disabled.".to_string());
        }
        self.ensure_local_repo().await?;

        let target = self.target_root();
        std::fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        write_canonical_tree(&target, files)?;

        let scope = if self.config.subdir.is_empty() {
            "."
        } else {
            self.config.subdir.as_str()
        };

        let status = self
            .run_git(Some(&self.clone_dir), &["status", "--porcelain", "--", scope])
            .await?;
        if !status.success {
            return Err(classify_git_error(&status.stderr));
        }
        if status.stdout.trim().is_empty() {
            return Ok(TransportPushResult {
                pushed_files: 0,
                commit_hash: None,
                non_fast_forward: false,
            });
        }

        let add = self
            .run_git(Some(&self.clone_dir), &["add", "-A", "--", scope])
            .await?;
        if !add.success {
            return Err(classify_git_error(&add.stderr));
        }

        let has_author = self
            .run_git(Some(&self.clone_dir), &["config", "user.name"])
            .await
            .is_ok_and(|o| o.success && !o.stdout.trim().is_empty());
        let commit = if has_author {
            self.run_git(Some(&self.clone_dir), &["commit", "-m", commit_message])
                .await?
        } else {
            self.run_git(
                Some(&self.clone_dir),
                &[
                    "-c",
                    "user.name=ssh-box",
                    "-c",
                    "user.email=ssh-box@local",
                    "commit",
                    "-m",
                    commit_message,
                ],
            )
            .await?
        };
        if !commit.success {
            return Err(classify_git_error(&commit.stderr));
        }

        let refspec = format!("HEAD:{}", self.config.branch);
        let push = self
            .run_git(Some(&self.clone_dir), &["push", "-u", "origin", &refspec])
            .await?;
        if !push.success {
            let err_lc = push.stderr.to_ascii_lowercase();
            if err_lc.contains("non-fast-forward")
                || err_lc.contains("fetch first")
                || err_lc.contains("updates were rejected")
                || err_lc.contains("cannot lock ref")
            {
                return Ok(TransportPushResult {
                    pushed_files: 0,
                    commit_hash: None,
                    non_fast_forward: true,
                });
            }
            if err_lc.contains("protected branch")
                || err_lc.contains("permission")
                || err_lc.contains("403")
                || err_lc.contains("denied")
                || err_lc.contains("pre-receive")
            {
                return Err(format!(
                    "Push denied (check repository permissions or branch protection, or enable Read-Only mode). Details: {}",
                    push.stderr.trim()
                ));
            }
            return Err(classify_git_error(&push.stderr));
        }

        let rev = self
            .run_git(Some(&self.clone_dir), &["rev-parse", "--short", "HEAD"])
            .await
            .ok()
            .filter(|o| o.success)
            .map(|o| o.stdout.trim().to_string())
            .filter(|s| !s.is_empty());

        Ok(TransportPushResult {
            pushed_files: files.len(),
            commit_hash: rev,
            non_fast_forward: false,
        })
    }
}

fn classify_git_error(stderr: &str) -> String {
    let trimmed = stderr.trim();
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("permission denied (publickey)") {
        return "SSH authentication failed (check your SSH key, passphrase, or ssh-agent)."
            .to_string();
    }
    if lower.contains("authentication failed") || lower.contains("could not read username") {
        return "Git authentication failed (check your username and Personal Access Token)."
            .to_string();
    }
    if lower.contains("repository not found") || lower.contains("does not appear to be a git repository") {
        return format!("Repository not found or inaccessible: {trimmed}");
    }
    if trimmed.is_empty() {
        "Git operation failed with no error output.".to_string()
    } else {
        trimmed.to_string()
    }
}

fn read_canonical_tree(root: &Path) -> Result<BTreeMap<String, String>, String> {
    let mut files = BTreeMap::new();
    let manifest_path = root.join("workspace.json");
    if manifest_path.is_file() {
        let meta = std::fs::metadata(&manifest_path).map_err(|e| e.to_string())?;
        if meta.len() as usize > MAX_SYNC_FILE_BYTES {
            return Err("workspace.json exceeds 2 MB limit".to_string());
        }
        files.insert(
            "workspace.json".to_string(),
            std::fs::read_to_string(&manifest_path).map_err(|e| e.to_string())?,
        );
    }
    for dir_name in SYNC_ENTITY_DIRS {
        let dir_path = root.join(dir_name);
        if !dir_path.is_dir() {
            continue;
        }
        let entries = std::fs::read_dir(&dir_path).map_err(|e| e.to_string())?;
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(name) = entry.file_name().to_str().map(ToOwned::to_owned) else {
                continue;
            };
            if name.starts_with('.') || !(name.ends_with(".json") || name.ends_with(".md")) {
                continue;
            }
            let rel = format!("{dir_name}/{name}");
            let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
            if meta.len() as usize > MAX_SYNC_FILE_BYTES {
                return Err(format!("Sync file '{rel}' exceeds 2 MB limit"));
            }
            if files.len() >= MAX_SYNC_FILES {
                return Err(format!("Repository exceeds max sync file limit ({MAX_SYNC_FILES})"));
            }
            files.insert(rel, std::fs::read_to_string(&path).map_err(|e| e.to_string())?);
        }
    }
    Ok(files)
}

fn write_canonical_tree(root: &Path, files: &BTreeMap<String, String>) -> Result<(), String> {
    for (rel, content) in files {
        if rel != "workspace.json" {
            let Some((dir, file)) = rel.split_once('/') else {
                return Err(format!("Invalid sync file path: {rel}"));
            };
            if !SYNC_ENTITY_DIRS.contains(&dir)
                || file.contains('/')
                || file.contains('\\')
                || file.contains("..")
            {
                return Err(format!("Unsafe sync file path: {rel}"));
            }
        }
        if content.len() > MAX_SYNC_FILE_BYTES {
            return Err(format!("Sync file '{rel}' exceeds 2 MB limit"));
        }
        let target = root.join(rel);
        if target.is_file()
            && std::fs::read_to_string(&target).ok().as_deref() == Some(content.as_str())
        {
            continue;
        }
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        std::fs::write(&target, content).map_err(|e| e.to_string())?;
    }

    for dir_name in SYNC_ENTITY_DIRS {
        let dir_path = root.join(dir_name);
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
                if name.starts_with('.') || !(name.ends_with(".json") || name.ends_with(".md")) {
                    continue;
                }
                let rel = format!("{dir_name}/{name}");
                if !files.contains_key(&rel) {
                    let _ = std::fs::remove_file(&path);
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ssh-box-git-{tag}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn init_bare_repo(path: &Path) {
        std::fs::create_dir_all(path).unwrap();
        let status = std::process::Command::new("git")
            .args(["init", "--bare", "--initial-branch=main"])
            .arg(path)
            .status()
            .unwrap();
        assert!(status.success(), "git init --bare failed");
    }

    fn make_cfg(repo_url: &str, subdir: &str, read_only: bool) -> GitSyncConfig {
        GitSyncConfig {
            repo_url: repo_url.to_string(),
            branch: "main".to_string(),
            subdir: subdir.to_string(),
            auth_mode: GitAuthMode::System,
            read_only,
            auto_pull_on_launch: true,
            auto_sync_interval_mins: 0,
            auto_sync_on_change: false,
            auto_sync_delay_secs: 60,
            sync_scopes: crate::workspace_store::SyncScopeConfig::default(),
        }
    }

    #[tokio::test]
    async fn git_transport_test_connection_clone_push_and_second_client_pull() {
        let root = temp_dir("roundtrip");
        let bare = root.join("remote.git");
        init_bare_repo(&bare);
        let url = format!("file://{}", bare.display());

        let client_a =
            GitCliTransport::with_clone_dir("ws-a", make_cfg(&url, "", false), root.join("a"), None, None)
                .unwrap();
        let conn = client_a.test_connection().await.unwrap();
        assert!(conn.ok);
        assert!(conn.empty_remote);

        let pull_empty = client_a.pull_snapshot().await.unwrap();
        assert!(pull_empty.is_empty_remote);

        let mut files = BTreeMap::new();
        files.insert("workspace.json".into(), "{\"schemaVersion\":1}\n".into());
        files.insert("machines/custom__1.json".into(), "{\"id\":\"custom:1\"}\n".into());
        let pushed = client_a.push_snapshot(&files, "init").await.unwrap();
        assert_eq!(pushed.pushed_files, 2);
        assert!(pushed.commit_hash.is_some());
        assert!(!pushed.non_fast_forward);

        let client_b =
            GitCliTransport::with_clone_dir("ws-b", make_cfg(&url, "", false), root.join("b"), None, None)
                .unwrap();
        let conn_b = client_b.test_connection().await.unwrap();
        assert!(conn_b.ok);
        assert!(!conn_b.empty_remote);

        let pulled_b = client_b.pull_snapshot().await.unwrap();
        assert_eq!(pulled_b.files, files);

        let _ = std::fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn git_transport_supports_monorepo_subdir_isolation() {
        let root = temp_dir("monorepo");
        let bare = root.join("mono.git");
        init_bare_repo(&bare);
        let url = format!("file://{}", bare.display());

        let prod = GitCliTransport::with_clone_dir(
            "ws-prod",
            make_cfg(&url, "workspaces/prod", false),
            root.join("prod"),
            None,
            None,
        )
        .unwrap();
        let mut prod_files = BTreeMap::new();
        prod_files.insert("workspace.json".into(), "{\"name\":\"Prod\"}\n".into());
        prod.push_snapshot(&prod_files, "add prod").await.unwrap();

        let stg = GitCliTransport::with_clone_dir(
            "ws-stg",
            make_cfg(&url, "workspaces/staging", false),
            root.join("stg"),
            None,
            None,
        )
        .unwrap();
        let stg_before = stg.pull_snapshot().await.unwrap();
        assert!(stg_before.is_empty_remote);

        let mut stg_files = BTreeMap::new();
        stg_files.insert("workspace.json".into(), "{\"name\":\"Staging\"}\n".into());
        stg.push_snapshot(&stg_files, "add staging").await.unwrap();

        let prod_after = prod.pull_snapshot().await.unwrap();
        assert_eq!(prod_after.files, prod_files);
        let stg_after = stg.pull_snapshot().await.unwrap();
        assert_eq!(stg_after.files, stg_files);

        let _ = std::fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn git_transport_retries_non_fast_forward_push_once() {
        let root = temp_dir("nff");
        let bare = root.join("nff.git");
        init_bare_repo(&bare);
        let url = format!("file://{}", bare.display());

        let a = GitCliTransport::with_clone_dir("ws-a", make_cfg(&url, "", false), root.join("a"), None, None)
            .unwrap();
        let mut base = BTreeMap::new();
        base.insert("workspace.json".into(), "{\"v\":1}\n".into());
        a.push_snapshot(&base, "base").await.unwrap();

        let b = GitCliTransport::with_clone_dir("ws-b", make_cfg(&url, "", false), root.join("b"), None, None)
            .unwrap();
        let _ = b.pull_snapshot().await.unwrap();

        // A advances remote
        let mut a_next = base.clone();
        a_next.insert("machines/custom__a.json".into(), "{\"id\":\"custom:a\"}\n".into());
        a.push_snapshot(&a_next, "a change").await.unwrap();

        // B pushes stale branch -> signaled as non_fast_forward
        let mut b_next = base;
        b_next.insert("machines/custom__b.json".into(), "{\"id\":\"custom:b\"}\n".into());
        let first_try = b.push_snapshot(&b_next, "b change").await.unwrap();
        assert!(first_try.non_fast_forward);

        // Retry after pull + merge succeeds cleanly
        let pulled = b.pull_snapshot().await.unwrap();
        let mut merged = pulled.files;
        merged.insert("machines/custom__b.json".into(), "{\"id\":\"custom:b\"}\n".into());
        let second_try = b.push_snapshot(&merged, "b merged").await.unwrap();
        assert!(!second_try.non_fast_forward);
        assert!(second_try.commit_hash.is_some());

        let _ = std::fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn git_transport_read_only_refuses_push() {
        let root = temp_dir("ro");
        let bare = root.join("ro.git");
        init_bare_repo(&bare);
        let url = format!("file://{}", bare.display());

        let ro = GitCliTransport::with_clone_dir("ws-ro", make_cfg(&url, "", true), root.join("ro"), None, None)
            .unwrap();
        let mut files = BTreeMap::new();
        files.insert("workspace.json".into(), "{}\n".into());
        assert!(ro.push_snapshot(&files, "blocked").await.is_err());

        let _ = std::fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn git_transport_askpass_script_is_removed_and_git_config_has_no_pat() {
        let script_path;
        let dir_path;
        {
            let guard = AskPassGuard::create().unwrap();
            script_path = guard.script_path.clone();
            dir_path = guard.dir.clone();
            assert!(script_path.is_file());
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mode = std::fs::metadata(&script_path).unwrap().permissions().mode() & 0o777;
                assert_eq!(mode, 0o700);
            }
        }
        assert!(!script_path.exists());
        assert!(!dir_path.exists());

        let secret = "glpat-supersecret1234567890";
        let scrubbed = redact_git_secrets(
            "fatal: https://oauth2:glpat-supersecret1234567890@gitlab.com/org/repo.git failed: glpat-supersecret1234567890",
            Some(secret),
        );
        assert!(!scrubbed.contains(secret));
        assert!(scrubbed.contains("[REDACTED]"));

        // Verify local clone .git/config never contains PAT
        let root = temp_dir("cfg-pat");
        let bare = root.join("cfg.git");
        init_bare_repo(&bare);
        let url = format!("file://{}", bare.display());
        let mut cfg = make_cfg(&url, "", false);
        cfg.auth_mode = GitAuthMode::HttpsPat {
            username: Some("oauth2".into()),
        };
        let t = GitCliTransport::with_clone_dir(
            "ws-pat",
            cfg,
            root.join("clone"),
            Some(secret.into()),
            None,
        )
        .unwrap();
        let mut files = BTreeMap::new();
        files.insert("workspace.json".into(), "{}\n".into());
        t.push_snapshot(&files, "init").await.unwrap();
        let git_config = std::fs::read_to_string(root.join("clone/.git/config")).unwrap();
        assert!(!git_config.contains(secret));

        let _ = std::fs::remove_dir_all(&root);
    }
}
