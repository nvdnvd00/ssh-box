use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const DEFAULT_PAGE_BYTES: u64 = 262_144;
const MAX_PAGE_BYTES: u64 = 1_048_576;
const MAX_SEARCH_SCAN_BYTES: u64 = 4 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionLogMeta {
    pub file_name: String,
    pub host_label: String,
    pub size_bytes: u64,
    pub modified_at: u64,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionLogPage {
    pub file_name: String,
    pub content: String,
    pub offset: u64,
    pub next_offset: u64,
    pub total_bytes: u64,
    pub has_more: bool,
}

pub fn default_session_logs_dir() -> PathBuf {
    crate::host_store::app_config_dir().join("session-logs")
}

pub fn validate_log_file_name(file_name: &str) -> Result<String, String> {
    let trimmed = file_name.trim();
    if trimmed.is_empty() {
        return Err("Log file name cannot be empty".to_string());
    }
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains("..") || trimmed.contains('\0') {
        return Err(format!("Invalid log file name '{trimmed}'"));
    }
    if !trimmed.ends_with(".log") {
        return Err(format!("Log file name must end with .log: '{trimmed}'"));
    }
    Ok(trimmed.to_string())
}

pub fn extract_host_label(file_name: &str) -> String {
    let stem = file_name.strip_suffix(".log").unwrap_or(file_name);
    if let Some((prefix, suffix)) = stem.rsplit_once('-') {
        if !prefix.is_empty() && !suffix.is_empty() && suffix.chars().all(|c| c.is_ascii_digit()) {
            return prefix.to_string();
        }
    }
    stem.to_string()
}

fn file_matches_query(path: &Path, lower_query: &str) -> bool {
    let Ok(file) = File::open(path) else {
        return false;
    };
    let mut reader = file.take(MAX_SEARCH_SCAN_BYTES);
    let mut buf = Vec::new();
    if reader.read_to_end(&mut buf).is_err() {
        return false;
    }
    String::from_utf8_lossy(&buf)
        .to_lowercase()
        .contains(lower_query)
}

fn modified_unix_secs(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn list_session_logs_at(dir: &Path, query: Option<&str>) -> Result<Vec<SessionLogMeta>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let q = query
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());

    let mut items = Vec::new();
    let entries = fs::read_dir(dir).map_err(|e| format!("Failed to read session logs dir: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !file_name.ends_with(".log") {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let host_label = extract_host_label(&file_name);
        if let Some(ref lower_q) = q {
            let name_hit = file_name.to_lowercase().contains(lower_q)
                || host_label.to_lowercase().contains(lower_q);
            if !name_hit && !file_matches_query(&path, lower_q) {
                continue;
            }
        }
        items.push(SessionLogMeta {
            file_name,
            host_label,
            size_bytes: meta.len(),
            modified_at: modified_unix_secs(&meta),
            path: path.to_string_lossy().to_string(),
        });
    }

    items.sort_by(|a, b| {
        b.modified_at
            .cmp(&a.modified_at)
            .then_with(|| b.file_name.cmp(&a.file_name))
    });
    Ok(items)
}

pub fn read_session_log_at(
    dir: &Path,
    file_name: &str,
    offset: Option<u64>,
    max_bytes: Option<u64>,
) -> Result<SessionLogPage, String> {
    let valid_name = validate_log_file_name(file_name)?;
    let full_path = dir.join(&valid_name);
    if !full_path.is_file() {
        return Err(format!("Session log '{valid_name}' not found"));
    }

    let mut file = File::open(&full_path).map_err(|e| format!("Failed to open log: {e}"))?;
    let total_bytes = file.metadata().map_err(|e| e.to_string())?.len();
    let start = offset.unwrap_or(0).min(total_bytes);
    let limit = max_bytes
        .unwrap_or(DEFAULT_PAGE_BYTES)
        .clamp(1, MAX_PAGE_BYTES);

    file.seek(SeekFrom::Start(start))
        .map_err(|e| format!("Failed to seek log: {e}"))?;
    let mut buf = Vec::with_capacity(limit.min(total_bytes.saturating_sub(start)) as usize);
    file.take(limit)
        .read_to_end(&mut buf)
        .map_err(|e| format!("Failed to read log: {e}"))?;

    let reached_eof = start.saturating_add(buf.len() as u64) >= total_bytes;
    let (content, consumed) = match std::str::from_utf8(&buf) {
        Ok(s) => (s.to_string(), buf.len()),
        Err(err) => {
            let valid_up_to = err.valid_up_to();
            // If an error occurs near the end and there are more bytes, pause at the char boundary.
            if !reached_eof && err.error_len().is_none() && valid_up_to > 0 {
                let s = String::from_utf8_lossy(&buf[..valid_up_to]).to_string();
                (s, valid_up_to)
            } else {
                (String::from_utf8_lossy(&buf).to_string(), buf.len())
            }
        }
    };

    let next_offset = start.saturating_add(consumed as u64);
    Ok(SessionLogPage {
        file_name: valid_name,
        content,
        offset: start,
        next_offset,
        total_bytes,
        has_more: next_offset < total_bytes,
    })
}

pub fn delete_session_log_at(dir: &Path, file_name: &str) -> Result<Vec<SessionLogMeta>, String> {
    let valid_name = validate_log_file_name(file_name)?;
    let full_path = dir.join(&valid_name);
    if full_path.exists() {
        fs::remove_file(&full_path).map_err(|e| format!("Failed to delete log: {e}"))?;
    }
    list_session_logs_at(dir, None)
}

pub fn clear_session_logs_at(
    dir: &Path,
    older_than_days: Option<u64>,
) -> Result<Vec<SessionLogMeta>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let cutoff = older_than_days
        .filter(|d| *d > 0)
        .map(|d| now.saturating_sub(d.saturating_mul(86_400)));

    let entries = fs::read_dir(dir).map_err(|e| format!("Failed to read session logs dir: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.ends_with(".log") {
            continue;
        }
        let should_delete = match cutoff {
            None => true,
            Some(cut) => entry
                .metadata()
                .ok()
                .map(|m| modified_unix_secs(&m) <= cut)
                .unwrap_or(false),
        };
        if should_delete {
            let _ = fs::remove_file(&path);
        }
    }
    list_session_logs_at(dir, None)
}

pub fn sanitize_log_host_slug(host_label: &str) -> String {
    let raw: String = host_label
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = raw.trim_matches(|c: char| c == '_' || c == '.' || c == '-');
    let slug = if trimmed.is_empty() { "local" } else { trimmed };
    slug.chars().take(48).collect()
}

pub fn append_ai_audit_line_at(dir: &Path, host_label: &str, line: &str) -> Result<PathBuf, String> {
    use std::fs::OpenOptions;
    use std::io::Write;

    fs::create_dir_all(dir).map_err(|e| format!("Failed to create session logs dir: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir, fs::Permissions::from_mode(0o700));
    }

    let slug = sanitize_log_host_slug(host_label);
    let path = dir.join(format!("ai-audit-{slug}.log"));
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("Failed to open AI audit session log: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    writeln!(file, "{line}").map_err(|e| format!("Failed to write AI audit session log: {e}"))?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_searches_paginates_deletes_and_clears_session_logs() {
        let tmp = std::env::temp_dir().join(format!("ssh-box-logs-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();

        let f1 = tmp.join("prod-api-1700000001.log");
        let f2 = tmp.join("staging-db-1700000002.log");
        fs::write(&f1, "INFO booted\nERROR database timeout\nKết nối lỗi\n").unwrap();
        fs::write(&f2, "INFO ok\nWARN slow query\n").unwrap();
        // Non-.log files must be ignored
        fs::write(tmp.join("notes.txt"), "ERROR ignored").unwrap();

        // List all
        let all = list_session_logs_at(&tmp, None).unwrap();
        assert_eq!(all.len(), 2);
        let prod_meta = all.iter().find(|m| m.file_name == "prod-api-1700000001.log").unwrap();
        assert_eq!(prod_meta.host_label, "prod-api");

        // Full-text search
        let err_hits = list_session_logs_at(&tmp, Some("database timeout")).unwrap();
        assert_eq!(err_hits.len(), 1);
        assert_eq!(err_hits[0].file_name, "prod-api-1700000001.log");

        let host_hits = list_session_logs_at(&tmp, Some("staging")).unwrap();
        assert_eq!(host_hits.len(), 1);
        assert_eq!(host_hits[0].host_label, "staging-db");

        // UTF-8 safe pagination
        let mut combined = String::new();
        let mut offset = 0u64;
        loop {
            let page = read_session_log_at(&tmp, "prod-api-1700000001.log", Some(offset), Some(10)).unwrap();
            combined.push_str(&page.content);
            if !page.has_more {
                break;
            }
            assert!(page.next_offset > offset);
            offset = page.next_offset;
        }
        assert_eq!(combined, "INFO booted\nERROR database timeout\nKết nối lỗi\n");

        // Path traversal rejected
        assert!(read_session_log_at(&tmp, "../secret.log", None, None).is_err());
        assert!(delete_session_log_at(&tmp, "foo/bar.log").is_err());
        assert!(validate_log_file_name("notes.txt").is_err());

        // Delete single
        let after_del = delete_session_log_at(&tmp, "staging-db-1700000002.log").unwrap();
        assert_eq!(after_del.len(), 1);

        // Clear older than 30 days keeps fresh file
        let kept = clear_session_logs_at(&tmp, Some(30)).unwrap();
        assert_eq!(kept.len(), 1);

        // Clear all removes everything
        let cleared = clear_session_logs_at(&tmp, None).unwrap();
        assert!(cleared.is_empty());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn appends_ai_audit_line_visible_in_session_logs() {
        let tmp = std::env::temp_dir().join(format!("ssh-box-ai-audit-log-{}", uuid::Uuid::new_v4()));
        let path = append_ai_audit_line_at(&tmp, "root@Prod API:22", "[1] [AI:run_ssh_command] ok")
            .unwrap();
        assert!(path.exists());
        let file_name = path.file_name().unwrap().to_string_lossy().to_string();
        assert!(file_name.starts_with("ai-audit-") && file_name.ends_with(".log"));

        let listed = list_session_logs_at(&tmp, Some("AI:run_ssh_command")).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].file_name, file_name);

        let page = read_session_log_at(&tmp, &file_name, Some(0), None).unwrap();
        assert!(page.content.contains("[AI:run_ssh_command] ok"));

        let _ = fs::remove_dir_all(&tmp);
    }
}
