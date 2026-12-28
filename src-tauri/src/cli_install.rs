use crate::host_store;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliInstallStatus {
    pub installed: bool,
    pub installed_path: Option<String>,
    pub target_binary: Option<String>,
    pub in_path: bool,
    pub path_hint: Option<String>,
    pub platform: String,
}

fn current_platform() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    }
}

fn cli_binary_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "sshbox.exe"
    } else {
        "sshbox"
    }
}

pub fn find_bundled_cli_binary() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let bin_name = cli_binary_name();
    if let Some(dir) = exe.parent() {
        let sibling = dir.join(bin_name);
        if sibling.is_file() {
            return Some(sibling);
        }
        #[cfg(target_os = "macos")]
        {
            let resources_candidate = dir.join("..").join("Resources").join(bin_name);
            if resources_candidate.is_file() {
                return Some(resources_candidate);
            }
        }
    }
    None
}

pub fn default_install_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        dirs::data_local_dir()
            .unwrap_or_else(|| host_store::app_home_dir().join("AppData").join("Local"))
            .join("SSH Box")
            .join("bin")
            .join(cli_binary_name())
    }
    #[cfg(not(target_os = "windows"))]
    {
        host_store::app_home_dir()
            .join(".local")
            .join("bin")
            .join(cli_binary_name())
    }
}

pub fn dir_in_path(dir: &Path, path_env: &str) -> bool {
    let target = dir.to_string_lossy();
    let trimmed_target = target.trim_end_matches(['/', '\\']);
    std::env::split_paths(path_env).any(|entry| {
        let s = entry.to_string_lossy();
        let trimmed = s.trim_end_matches(['/', '\\']);
        if cfg!(target_os = "windows") {
            trimmed.eq_ignore_ascii_case(trimmed_target)
        } else {
            trimmed == trimmed_target
        }
    })
}

async fn resolve_user_path_env() -> String {
    #[cfg(target_os = "windows")]
    {
        std::env::var("PATH").unwrap_or_default()
    }
    #[cfg(not(target_os = "windows"))]
    {
        crate::agent_runtime::resolve_full_user_path().await
    }
}

fn path_hint_for(install_dir: &Path) -> String {
    if cfg!(target_os = "windows") {
        format!(
            "Add '{}' to your User PATH environment variable and restart your terminal.",
            install_dir.display()
        )
    } else {
        "export PATH=\"$HOME/.local/bin:$PATH\"".to_string()
    }
}

pub async fn get_cli_install_status() -> CliInstallStatus {
    let install_path = default_install_path();
    let installed = std::fs::symlink_metadata(&install_path).is_ok();
    let target_binary = if installed {
        std::fs::read_link(&install_path)
            .ok()
            .map(|p| p.to_string_lossy().to_string())
            .or_else(|| Some(install_path.to_string_lossy().to_string()))
    } else {
        find_bundled_cli_binary().map(|p| p.to_string_lossy().to_string())
    };
    let install_dir = install_path.parent().unwrap_or_else(|| Path::new("."));
    let path_env = resolve_user_path_env().await;
    let in_path = dir_in_path(install_dir, &path_env);

    CliInstallStatus {
        installed,
        installed_path: installed.then(|| install_path.to_string_lossy().to_string()),
        target_binary,
        in_path,
        path_hint: (!in_path).then(|| path_hint_for(install_dir)),
        platform: current_platform().to_string(),
    }
}

#[cfg(unix)]
pub fn install_cli_unix_at(source_bin: &Path, install_path: &Path) -> Result<(), String> {
    if !source_bin.is_file() {
        return Err(format!(
            "Bundled sshbox binary not found at '{}'",
            source_bin.display()
        ));
    }
    if let Some(parent) = install_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create '{}': {e}", parent.display()))?;
    }
    if std::fs::symlink_metadata(install_path).is_ok() {
        std::fs::remove_file(install_path)
            .map_err(|e| format!("Failed to replace '{}': {e}", install_path.display()))?;
    }
    std::os::unix::fs::symlink(source_bin, install_path)
        .map_err(|e| format!("Failed to symlink sshbox CLI: {e}"))?;
    Ok(())
}

#[cfg(target_os = "windows")]
async fn update_windows_user_path(bin_dir: &Path, add: bool) -> Result<(), String> {
    let dir_str = bin_dir.to_string_lossy().replace('\'', "''");
    let script = if add {
        format!(
            "$d = '{dir_str}'; $p = [Environment]::GetEnvironmentVariable('Path', 'User'); \
            $parts = @(); if ($p) {{ $parts = $p -split ';' | Where-Object {{ $_ -ne '' }} }}; \
            if (-not ($parts | Where-Object {{ $_.TrimEnd('\\') -ieq $d.TrimEnd('\\') }})) {{ \
              $parts += $d; \
              [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User') \
            }}"
        )
    } else {
        format!(
            "$d = '{dir_str}'; $p = [Environment]::GetEnvironmentVariable('Path', 'User'); \
            if ($p) {{ \
              $parts = $p -split ';' | Where-Object {{ $_ -ne '' -and $_.TrimEnd('\\') -ine $d.TrimEnd('\\') }}; \
              [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User') \
            }}"
        )
    };
    let output = tokio::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output()
        .await
        .map_err(|e| format!("Failed to run PowerShell to update PATH: {e}"))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Failed to update Windows User PATH: {}", err.trim()));
    }
    Ok(())
}

pub async fn install_cli() -> Result<CliInstallStatus, String> {
    let source = find_bundled_cli_binary().ok_or_else(|| {
        format!(
            "Bundled '{}' binary was not found next to the SSH Box executable. Build it with `cargo build --bin sshbox` or install from a release build.",
            cli_binary_name()
        )
    })?;
    let install_path = default_install_path();

    #[cfg(unix)]
    {
        install_cli_unix_at(&source, &install_path)?;
    }

    #[cfg(target_os = "windows")]
    {
        let bin_dir = install_path
            .parent()
            .ok_or_else(|| "Install path has no parent directory".to_string())?;
        std::fs::create_dir_all(bin_dir)
            .map_err(|e| format!("Failed to create '{}': {e}", bin_dir.display()))?;
        std::fs::copy(&source, &install_path)
            .map_err(|e| format!("Failed to copy sshbox.exe: {e}"))?;
        let _ = update_windows_user_path(bin_dir, true).await;
    }

    Ok(get_cli_install_status().await)
}

pub async fn uninstall_cli() -> Result<CliInstallStatus, String> {
    let install_path = default_install_path();
    if std::fs::symlink_metadata(&install_path).is_ok() {
        std::fs::remove_file(&install_path)
            .map_err(|e| format!("Failed to remove '{}': {e}", install_path.display()))?;
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(bin_dir) = install_path.parent() {
            let _ = update_windows_user_path(bin_dir, false).await;
        }
    }
    Ok(get_cli_install_status().await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_dir_in_path_list() {
        let sep = if cfg!(target_os = "windows") { ";" } else { ":" };
        let path_env = format!("/usr/bin{sep}/Users/demo/.local/bin/{sep}/opt/homebrew/bin");
        assert!(dir_in_path(Path::new("/Users/demo/.local/bin"), &path_env));
        assert!(!dir_in_path(Path::new("/Users/demo/.cargo/bin"), &path_env));
    }

    #[cfg(unix)]
    #[test]
    fn install_and_uninstall_unix_symlink_roundtrip() {
        let dir = std::env::temp_dir().join(format!(
            "ssh-box-cli-install-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("sshbox");
        let dst = dir.join("bin").join("sshbox");
        std::fs::write(&src, "#!/bin/sh\necho ok\n").unwrap();

        install_cli_unix_at(&src, &dst).unwrap();
        assert_eq!(std::fs::read_link(&dst).unwrap(), src);

        // Reinstalling replaces existing symlink cleanly.
        install_cli_unix_at(&src, &dst).unwrap();
        assert_eq!(std::fs::read_link(&dst).unwrap(), src);

        std::fs::remove_file(&dst).unwrap();
        assert!(std::fs::symlink_metadata(&dst).is_err());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
