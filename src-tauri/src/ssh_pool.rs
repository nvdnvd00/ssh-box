use crate::frame_batcher::{batch_stream_to_sink, ChannelReader};
use crate::host_store::HostEntry;
use crate::resources::{self, PortForwardingRule};
use async_trait::async_trait;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use russh::client::{self, Handle};
use russh::{Channel, ChannelMsg, Disconnect};
use russh_keys::key::PublicKey;
use russh_keys::PublicKeyBase64;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::io::Write;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::mpsc;

pub const MAX_JUMP_DEPTH: usize = 8;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PaneDisconnectedEvent {
    pub pane_id: String,
    pub reason: String,
    pub exit_status: Option<u32>,
}

pub fn parse_inline_jump_spec(spec: &str, default_user: &str) -> Result<HostEntry, String> {
    let trimmed = spec.trim();
    if trimmed.is_empty() {
        return Err("Jump host specification cannot be empty".to_string());
    }
    let (user_part, addr_part) = if let Some((u, rest)) = trimmed.rsplit_once('@') {
        let u = u.trim();
        (
            if u.is_empty() {
                default_user.to_string()
            } else {
                u.to_string()
            },
            rest.trim(),
        )
    } else {
        (default_user.to_string(), trimmed)
    };

    let (hostname, port) = if addr_part.starts_with('[') {
        let Some(end_bracket) = addr_part.find(']') else {
            return Err(format!("Invalid bracketed IPv6 jump host '{trimmed}'"));
        };
        let host_str = &addr_part[1..end_bracket];
        let after = addr_part[end_bracket + 1..].trim();
        let port = if after.is_empty() {
            22
        } else if let Some(p_str) = after.strip_prefix(':') {
            p_str
                .parse::<u16>()
                .ok()
                .filter(|p| *p > 0)
                .ok_or_else(|| format!("Invalid port in jump host '{trimmed}'"))?
        } else {
            return Err(format!("Invalid jump host '{trimmed}'"));
        };
        (host_str.to_string(), port)
    } else if addr_part.matches(':').count() == 1 {
        let (h, p_str) = addr_part.split_once(':').unwrap();
        let port = p_str
            .parse::<u16>()
            .ok()
            .filter(|p| *p > 0)
            .ok_or_else(|| format!("Invalid port in jump host '{trimmed}'"))?;
        (h.trim().to_string(), port)
    } else {
        (addr_part.to_string(), 22)
    };

    if hostname.is_empty() {
        return Err(format!("Missing hostname in jump host '{trimmed}'"));
    }

    Ok(HostEntry {
        id: format!("jump:{trimmed}"),
        alias: trimmed.to_string(),
        hostname,
        user: if user_part.is_empty() {
            "root".to_string()
        } else {
            user_part
        },
        port,
        group: "Jump Host".to_string(),
        ..Default::default()
    })
}

fn find_jump_host_entry<'a>(
    token: &str,
    all_hosts: &'a [HostEntry],
    default_user: &str,
) -> Result<HostEntry, String> {
    if let Some(found) = all_hosts
        .iter()
        .find(|h| h.id == token || h.alias == token)
    {
        return Ok(found.clone());
    }
    if token.starts_with("custom:") || token.starts_with("sshcfg:") {
        return Err(format!("Jump host '{token}' not found"));
    }
    parse_inline_jump_spec(token, default_user)
}

fn resolve_jump_chain_inner(
    current: &HostEntry,
    all_hosts: &[HostEntry],
    visiting: &mut HashSet<String>,
    chain: &mut Vec<HostEntry>,
) -> Result<(), String> {
    let Some(ref raw_jump) = current.jump_host_id else {
        return Ok(());
    };
    let trimmed = raw_jump.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("none") {
        return Ok(());
    }

    let tokens: Vec<&str> = trimmed
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("none"))
        .collect();

    for token in tokens {
        let hop = find_jump_host_entry(token, all_hosts, &current.user)?;
        let hop_key_id = hop.id.clone();
        let hop_key_alias = hop.alias.clone();
        if visiting.contains(&hop_key_id)
            || (!hop_key_alias.is_empty()
                && hop_key_id.starts_with("sshcfg:")
                && visiting.contains(&hop_key_alias))
        {
            return Err(format!(
                "Jump host cycle detected involving '{}'",
                if hop.alias.is_empty() {
                    hop.hostname
                } else {
                    hop.alias
                }
            ));
        }
        if chain.len() >= MAX_JUMP_DEPTH {
            return Err(format!(
                "Jump host chain exceeds maximum depth of {MAX_JUMP_DEPTH} hops"
            ));
        }

        visiting.insert(hop_key_id.clone());
        let inserted_alias =
            !hop_key_alias.is_empty() && visiting.insert(hop_key_alias.clone());
        resolve_jump_chain_inner(&hop, all_hosts, visiting, chain)?;
        visiting.remove(&hop_key_id);
        if inserted_alias {
            visiting.remove(&hop_key_alias);
        }

        if chain.len() >= MAX_JUMP_DEPTH {
            return Err(format!(
                "Jump host chain exceeds maximum depth of {MAX_JUMP_DEPTH} hops"
            ));
        }
        chain.push(hop);
    }

    Ok(())
}

/// Resolves ordered jump hosts `[outermost_bastion, ..., closest_bastion]` before `target`.
pub fn resolve_jump_chain(
    target: &HostEntry,
    all_hosts: &[HostEntry],
) -> Result<Vec<HostEntry>, String> {
    let mut visiting = HashSet::new();
    if !target.id.is_empty() {
        visiting.insert(target.id.clone());
    }
    if !target.alias.is_empty() {
        visiting.insert(target.alias.clone());
    }
    let mut chain = Vec::new();
    resolve_jump_chain_inner(target, all_hosts, &mut visiting, &mut chain)?;
    Ok(chain)
}

pub async fn socks5_handshake<S>(
    stream: &mut S,
    target_host: &str,
    target_port: u16,
    auth: Option<(&str, &str)>,
) -> Result<(), String>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let greeting: &[u8] = if auth.is_some() {
        &[0x05, 0x02, 0x00, 0x02]
    } else {
        &[0x05, 0x01, 0x00]
    };
    stream
        .write_all(greeting)
        .await
        .map_err(|e| format!("SOCKS5 greeting write failed: {e}"))?;
    stream
        .flush()
        .await
        .map_err(|e| format!("SOCKS5 greeting flush failed: {e}"))?;

    let mut choice = [0u8; 2];
    stream
        .read_exact(&mut choice)
        .await
        .map_err(|e| format!("SOCKS5 greeting read failed: {e}"))?;
    if choice[0] != 0x05 {
        return Err(format!("Invalid SOCKS5 version: {}", choice[0]));
    }
    match choice[1] {
        0x00 => {}
        0x02 => {
            let (user, pass) = auth.ok_or_else(|| {
                "SOCKS5 proxy requires username/password authentication".to_string()
            })?;
            let user_b = user.as_bytes();
            let pass_b = pass.as_bytes();
            if user_b.len() > 255 || pass_b.len() > 255 {
                return Err("SOCKS5 credentials exceed 255 bytes".to_string());
            }
            let mut auth_req = Vec::with_capacity(3 + user_b.len() + pass_b.len());
            auth_req.push(0x01);
            auth_req.push(user_b.len() as u8);
            auth_req.extend_from_slice(user_b);
            auth_req.push(pass_b.len() as u8);
            auth_req.extend_from_slice(pass_b);
            stream
                .write_all(&auth_req)
                .await
                .map_err(|e| format!("SOCKS5 auth write failed: {e}"))?;
            stream
                .flush()
                .await
                .map_err(|e| format!("SOCKS5 auth flush failed: {e}"))?;
            let mut auth_rep = [0u8; 2];
            stream
                .read_exact(&mut auth_rep)
                .await
                .map_err(|e| format!("SOCKS5 auth read failed: {e}"))?;
            if auth_rep[0] != 0x01 || auth_rep[1] != 0x00 {
                return Err("SOCKS5 authentication failed".to_string());
            }
        }
        0xFF => {
            return Err("SOCKS5 proxy rejected authentication methods".to_string());
        }
        other => {
            return Err(format!("SOCKS5 proxy selected unsupported auth method: {other}"));
        }
    }

    let mut req = Vec::with_capacity(6 + target_host.len());
    req.extend_from_slice(&[0x05, 0x01, 0x00]);
    if let Ok(ip) = target_host.parse::<IpAddr>() {
        match ip {
            IpAddr::V4(v4) => {
                req.push(0x01);
                req.extend_from_slice(&v4.octets());
            }
            IpAddr::V6(v6) => {
                req.push(0x04);
                req.extend_from_slice(&v6.octets());
            }
        }
    } else {
        let host_b = target_host.as_bytes();
        if host_b.is_empty() || host_b.len() > 255 {
            return Err(format!("Invalid SOCKS5 target hostname '{target_host}'"));
        }
        req.push(0x03);
        req.push(host_b.len() as u8);
        req.extend_from_slice(host_b);
    }
    req.extend_from_slice(&target_port.to_be_bytes());
    stream
        .write_all(&req)
        .await
        .map_err(|e| format!("SOCKS5 CONNECT write failed: {e}"))?;
    stream
        .flush()
        .await
        .map_err(|e| format!("SOCKS5 CONNECT flush failed: {e}"))?;

    let mut head = [0u8; 4];
    stream
        .read_exact(&mut head)
        .await
        .map_err(|e| format!("SOCKS5 CONNECT reply read failed: {e}"))?;
    if head[0] != 0x05 {
        return Err(format!("Invalid SOCKS5 reply version: {}", head[0]));
    }
    if head[1] != 0x00 {
        let msg = match head[1] {
            0x01 => "general SOCKS server failure",
            0x02 => "connection not allowed by ruleset",
            0x03 => "network unreachable",
            0x04 => "host unreachable",
            0x05 => "connection refused",
            0x06 => "TTL expired",
            0x07 => "command not supported",
            0x08 => "address type not supported",
            _ => "unknown error",
        };
        return Err(format!("SOCKS5 CONNECT failed: {msg} (code {})", head[1]));
    }

    match head[3] {
        0x01 => {
            let mut skip = [0u8; 6];
            stream
                .read_exact(&mut skip)
                .await
                .map_err(|e| format!("SOCKS5 IPv4 reply drain failed: {e}"))?;
        }
        0x04 => {
            let mut skip = [0u8; 18];
            stream
                .read_exact(&mut skip)
                .await
                .map_err(|e| format!("SOCKS5 IPv6 reply drain failed: {e}"))?;
        }
        0x03 => {
            let mut len_buf = [0u8; 1];
            stream
                .read_exact(&mut len_buf)
                .await
                .map_err(|e| format!("SOCKS5 domain len read failed: {e}"))?;
            let mut skip = vec![0u8; len_buf[0] as usize + 2];
            stream
                .read_exact(&mut skip)
                .await
                .map_err(|e| format!("SOCKS5 domain reply drain failed: {e}"))?;
        }
        other => {
            return Err(format!("SOCKS5 reply returned unknown ATYP: {other}"));
        }
    }

    Ok(())
}

pub async fn http_connect_handshake<S>(
    stream: &mut S,
    target_host: &str,
    target_port: u16,
    auth: Option<(&str, &str)>,
) -> Result<(), String>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let authority = if target_host.contains(':') && !target_host.starts_with('[') {
        format!("[{target_host}]:{target_port}")
    } else {
        format!("{target_host}:{target_port}")
    };

    let mut req = format!(
        "CONNECT {authority} HTTP/1.1\r\nHost: {authority}\r\nProxy-Connection: Keep-Alive\r\n"
    );
    if let Some((user, pass)) = auth {
        let token = BASE64.encode(format!("{user}:{pass}").as_bytes());
        req.push_str(&format!("Proxy-Authorization: Basic {token}\r\n"));
    }
    req.push_str("\r\n");

    stream
        .write_all(req.as_bytes())
        .await
        .map_err(|e| format!("HTTP CONNECT write failed: {e}"))?;
    stream
        .flush()
        .await
        .map_err(|e| format!("HTTP CONNECT flush failed: {e}"))?;

    // Read 1 byte at a time until \r\n\r\n so we never consume bytes from the SSH server banner.
    let mut header_bytes = Vec::with_capacity(256);
    let mut byte = [0u8; 1];
    loop {
        if header_bytes.len() >= 16 * 1024 {
            return Err("HTTP proxy response header exceeded 16 KiB".to_string());
        }
        let n = stream
            .read(&mut byte)
            .await
            .map_err(|e| format!("HTTP CONNECT read failed: {e}"))?;
        if n == 0 {
            return Err("HTTP proxy closed connection during CONNECT handshake".to_string());
        }
        header_bytes.push(byte[0]);
        if header_bytes.ends_with(b"\r\n\r\n") {
            break;
        }
    }

    let header_str = String::from_utf8_lossy(&header_bytes);
    let status_line = header_str.lines().next().unwrap_or("").trim();
    let code = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|c| c.parse::<u16>().ok())
        .unwrap_or(0);

    if (200..=299).contains(&code) {
        return Ok(());
    }
    if code == 407 {
        return Err("HTTP proxy authentication required (407)".to_string());
    }
    Err(format!("HTTP CONNECT failed: {status_line}"))
}

async fn dial_tcp_or_proxy(
    target_host: &str,
    target_port: u16,
    proxy_profile_id: Option<&str>,
    store: &resources::ResourcesStoreData,
) -> Result<tokio::net::TcpStream, String> {
    let Some(pid) = proxy_profile_id.map(str::trim).filter(|s| !s.is_empty()) else {
        let socket = tokio::net::TcpStream::connect((target_host, target_port))
            .await
            .map_err(|e| format!("TCP connection failed to {target_host}:{target_port}: {e}"))?;
        // Keystrokes are tiny packets; without this, Nagle holds them until the server ACKs.
        socket
            .set_nodelay(true)
            .map_err(|e| format!("Failed to set TCP_NODELAY: {e}"))?;
        return Ok(socket);
    };

    let profile = store
        .proxy_profiles
        .iter()
        .find(|p| p.id == pid)
        .ok_or_else(|| format!("Proxy profile '{pid}' not found"))?;

    let mut socket = tokio::net::TcpStream::connect((profile.host.as_str(), profile.port))
        .await
        .map_err(|e| {
            format!(
                "Failed to reach proxy '{}' ({}:{}): {e}",
                profile.name, profile.host, profile.port
            )
        })?;
    socket
        .set_nodelay(true)
        .map_err(|e| format!("Failed to set TCP_NODELAY on proxy socket: {e}"))?;

    let pw = if profile.authentication_method == "usernamePassword" {
        crate::vault::get_secret(&format!("proxy:{}", profile.id))
            .ok()
            .flatten()
    } else {
        None
    };
    let auth = if profile.authentication_method == "usernamePassword" {
        Some((profile.username.as_str(), pw.as_deref().unwrap_or("")))
    } else {
        None
    };

    match profile.proxy_type.as_str() {
        "socks5" => socks5_handshake(&mut socket, target_host, target_port, auth).await?,
        "httpConnect" | "http" => {
            http_connect_handshake(&mut socket, target_host, target_port, auth).await?
        }
        other => {
            return Err(format!("Unsupported proxy type '{other}'"));
        }
    }

    Ok(socket)
}

pub fn effective_host_for_rule(rule: &PortForwardingRule, host: &HostEntry) -> HostEntry {
    if let Some(ref pid) = rule.connection_proxy_profile_id {
        let clean = pid.trim();
        if !clean.is_empty() && host.proxy_profile_id.as_deref() != Some(clean) {
            let mut cloned = host.clone();
            cloned.proxy_profile_id = Some(clean.to_string());
            cloned.id = format!("{}::proxy:{clean}", resources::base_host_id(&host.id));
            return cloned;
        }
    }
    host.clone()
}

pub fn expand_tilde_path_with(raw: &str, home: &Path) -> PathBuf {
    if let Some(stripped) = raw.strip_prefix("~/") {
        return home.join(stripped);
    }
    PathBuf::from(raw)
}

pub fn expand_tilde_path(raw: &str) -> PathBuf {
    expand_tilde_path_with(raw, &crate::host_store::app_home_dir())
}

pub fn resolve_agent_sockets(
    host: &HostEntry,
    env_sock: Option<&str>,
    home: &Path,
) -> Vec<PathBuf> {
    if let Some(ref ia) = host.identity_agent {
        if ia.trim().eq_ignore_ascii_case("none") {
            return Vec::new();
        }
    }

    let mut sockets = Vec::new();
    let mut push_unique = |p: PathBuf| {
        if !p.as_os_str().is_empty() && !sockets.contains(&p) {
            sockets.push(p);
        }
    };

    if let Some(ref ia) = host.identity_agent {
        let trimmed = ia.trim();
        if !trimmed.is_empty() && !trimmed.eq_ignore_ascii_case("SSH_AUTH_SOCK") {
            push_unique(expand_tilde_path_with(trimmed, home));
        }
    } else if let Ok(raw_cfg) = std::fs::read_to_string(home.join(".ssh").join("config")) {
        for line in raw_cfg.lines() {
            let clean = line.split('#').next().unwrap_or("").trim();
            let mut parts = clean.splitn(2, |c: char| c.is_whitespace() || c == '=');
            if parts
                .next()
                .unwrap_or("")
                .trim()
                .eq_ignore_ascii_case("identityagent")
            {
                let val = parts
                    .next()
                    .unwrap_or("")
                    .trim()
                    .trim_start_matches('=')
                    .trim()
                    .trim_matches('"');
                if !val.is_empty()
                    && !val.eq_ignore_ascii_case("none")
                    && !val.eq_ignore_ascii_case("SSH_AUTH_SOCK")
                {
                    push_unique(expand_tilde_path_with(val, home));
                }
            }
        }
    }

    let is_apple_launchd = env_sock
        .map(|s| s.contains("com.apple.launchd"))
        .unwrap_or(false);

    if !is_apple_launchd {
        if let Some(s) = env_sock {
            push_unique(expand_tilde_path_with(s.trim(), home));
        }
    }

    for rel in [
        "Library/Containers/com.bitwarden.desktop/Data/.bitwarden-ssh-agent.sock",
        ".bitwarden-ssh-agent.sock",
        "Library/Group Containers/2BUA8C4S2C.com.1password/t/agent.sock",
        ".1password/agent.sock",
    ] {
        let candidate = home.join(rel);
        if candidate.exists() {
            push_unique(candidate);
        }
    }

    if is_apple_launchd {
        if let Some(s) = env_sock {
            push_unique(expand_tilde_path_with(s.trim(), home));
        }
    }

    sockets
}

pub fn default_known_hosts_path() -> PathBuf {
    crate::host_store::app_home_dir()
        .join(".ssh")
        .join("known_hosts")
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct KnownHostEntry {
    pub id: String,
    pub host_pattern: String,
    pub key_type: String,
    pub fingerprint: String,
    pub public_key_base64: String,
    pub line_index: usize,
}

pub fn compute_base64_fingerprint(key_base64: &str) -> String {
    let raw_bytes = BASE64
        .decode(key_base64.trim())
        .unwrap_or_else(|_| key_base64.as_bytes().to_vec());
    let digest = Sha256::digest(&raw_bytes);
    format!("SHA256:{}", BASE64.encode(digest).trim_end_matches('='))
}

pub fn list_known_hosts_at(known_hosts_path: &Path) -> Vec<KnownHostEntry> {
    let mut entries = Vec::new();
    let Ok(raw) = std::fs::read_to_string(known_hosts_path) else {
        return entries;
    };
    for (idx, line) in raw.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let parts: Vec<&str> = trimmed.split_whitespace().collect();
        if parts.len() >= 3 {
            let host_pattern = parts[0].to_string();
            let key_type = parts[1].to_string();
            let public_key_base64 = parts[2].to_string();
            let fingerprint = compute_base64_fingerprint(&public_key_base64);
            entries.push(KnownHostEntry {
                id: format!("kh:{idx}:{host_pattern}:{key_type}"),
                host_pattern,
                key_type,
                fingerprint,
                public_key_base64,
                line_index: idx,
            });
        }
    }
    entries
}

pub fn delete_known_host_at(
    known_hosts_path: &Path,
    host_pattern: &str,
    key_type: &str,
) -> Result<Vec<KnownHostEntry>, String> {
    if !known_hosts_path.exists() {
        return Ok(Vec::new());
    }
    let raw = std::fs::read_to_string(known_hosts_path).map_err(|e| e.to_string())?;
    let mut kept_lines = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            kept_lines.push(line);
            continue;
        }
        let parts: Vec<&str> = trimmed.split_whitespace().collect();
        if parts.len() >= 3 && parts[0] == host_pattern && parts[1] == key_type {
            continue;
        }
        kept_lines.push(line);
    }
    let updated = if kept_lines.is_empty() {
        String::new()
    } else {
        format!("{}\n", kept_lines.join("\n"))
    };
    std::fs::write(known_hosts_path, updated).map_err(|e| e.to_string())?;
    Ok(list_known_hosts_at(known_hosts_path))
}

pub fn clear_known_hosts_at(known_hosts_path: &Path) -> Result<Vec<KnownHostEntry>, String> {
    if known_hosts_path.exists() {
        std::fs::write(known_hosts_path, "").map_err(|e| e.to_string())?;
    }
    Ok(Vec::new())
}

pub fn parse_env_vars_pairs(raw: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let clean = trimmed.strip_prefix("export ").unwrap_or(trimmed).trim();
        if let Some((k, v)) = clean.split_once('=') {
            let key = k.trim();
            let val = v.trim().trim_matches('"').trim_matches('\'');
            if !key.is_empty()
                && key
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_')
            {
                out.push((key.to_string(), val.to_string()));
            }
        }
    }
    out
}

pub const TMUX_AUTO_ATTACH_CMD: &str =
    "[ -z \"$TMUX\" ] && command -v tmux >/dev/null 2>&1 && tmux new-session -A -s ssh-box";

pub fn build_shell_init_line(
    env_vars: &str,
    startup_command: &str,
    use_tmux: bool,
) -> Option<String> {
    let mut parts = Vec::new();
    for (k, v) in parse_env_vars_pairs(env_vars) {
        let quoted_v = format!("'{}'", v.replace('\'', "'\\''"));
        parts.push(format!("export {k}={quoted_v}"));
    }
    let cmd = startup_command.trim();
    if !cmd.is_empty() {
        parts.push(cmd.to_string());
    }
    if use_tmux && !cmd.contains("tmux") {
        parts.push(TMUX_AUTO_ATTACH_CMD.to_string());
    }
    if parts.is_empty() {
        None
    } else {
        Some(format!("{}\n", parts.join(" && ")))
    }
}

// Both print "p<pid>" and "c<name>" lines so one parser reads either
fn port_owner_cmd(port: u16) -> String {
    if cfg!(target_os = "windows") {
        format!(
            "$p = (Get-NetTCPConnection -LocalPort {port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess; if ($p) {{ \"p$p\"; \"c\" + (Get-Process -Id $p).ProcessName }}"
        )
    } else {
        format!("lsof -nP -iTCP:{port} -sTCP:LISTEN -Fpc 2>/dev/null")
    }
}

pub fn parse_port_owner(raw: &str) -> Option<(u32, String)> {
    let mut pid = None;
    for line in raw.lines().map(str::trim) {
        if let Some(p) = line.strip_prefix('p') {
            pid = p.parse::<u32>().ok();
        } else if let (Some(id), Some(name)) = (pid, line.strip_prefix('c')) {
            return Some((id, name.to_string()));
        }
    }
    pid.map(|id| (id, "another process".to_string()))
}

pub fn verify_tofu_host_key(
    known_hosts_path: &Path,
    host_port_id: &str,
    key_type: &str,
    key_base64: &str,
) -> Result<String, String> {
    let raw_bytes = BASE64
        .decode(key_base64.trim())
        .unwrap_or_else(|_| key_base64.as_bytes().to_vec());
    let digest = Sha256::digest(&raw_bytes);
    let fingerprint = format!("SHA256:{}", BASE64.encode(digest).trim_end_matches('='));

    if let Ok(existing) = std::fs::read_to_string(known_hosts_path) {
        for line in existing.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            let parts: Vec<&str> = trimmed.split_whitespace().collect();
            if parts.len() >= 3 {
                let hosts_col = parts[0];
                let recorded_type = parts[1];
                let recorded_b64 = parts[2];
                let host_matches = hosts_col.split(',').any(|h| h == host_port_id);
                if host_matches && recorded_type == key_type {
                    if recorded_b64 == key_base64.trim() {
                        return Ok(fingerprint);
                    } else {
                        return Err(format!(
                            "REMOTE HOST IDENTIFICATION HAS CHANGED for {host_port_id}! Expected key does not match {fingerprint}"
                        ));
                    }
                }
            }
        }
    }

    if let Some(parent) = known_hosts_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(known_hosts_path)
        .map_err(|e| e.to_string())?;
    writeln!(file, "{} {} {}", host_port_id, key_type, key_base64.trim())
        .map_err(|e| e.to_string())?;

    Ok(fingerprint)
}

// ssh -R: the server listens on remote_host:remote_port and every connection it accepts is
// dialed from this machine to target_host:target_port; local_host/local_port belong to -L/-D
fn remote_forward_spec(rule: &PortForwardingRule) -> Result<(String, u32, String, u16), String> {
    if rule.remote_port == 0 || rule.target_port == 0 {
        // Port 0 would make the server pick a random port that no incoming channel maps back to
        return Err("Remote forwarding needs a remote port and a target port".to_string());
    }
    let or_loopback = |h: &str| {
        if h.trim().is_empty() {
            "127.0.0.1".to_string()
        } else {
            h.trim().to_string()
        }
    };
    Ok((
        or_loopback(&rule.remote_host),
        rule.remote_port as u32,
        or_loopback(&rule.target_host),
        rule.target_port,
    ))
}

pub struct SshClientHandler {
    host_port_id: String,
    fingerprint_out: Arc<Mutex<Option<String>>>,
    host_key_err: Arc<Mutex<Option<String>>>,
    // Server-side port of each -R forward on this session -> local target to dial
    remote_forwards: Arc<Mutex<HashMap<u32, (String, u16)>>>,
}

#[async_trait]
impl client::Handler for SshClientHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKey,
    ) -> Result<bool, Self::Error> {
        let key_type = server_public_key.name();
        let key_b64 = server_public_key.public_key_base64();
        let kh_path = default_known_hosts_path();
        match verify_tofu_host_key(&kh_path, &self.host_port_id, key_type, &key_b64) {
            Ok(fp) => {
                *self.fingerprint_out.lock().unwrap() = Some(fp);
                Ok(true)
            }
            Err(err_msg) => {
                *self.host_key_err.lock().unwrap() = Some(err_msg);
                Ok(false)
            }
        }
    }

    async fn server_channel_open_forwarded_tcpip(
        &mut self,
        mut channel: Channel<client::Msg>,
        _connected_address: &str,
        connected_port: u32,
        _originator_address: &str,
        _originator_port: u32,
        _session: &mut client::Session,
    ) -> Result<(), Self::Error> {
        let target = self
            .remote_forwards
            .lock()
            .unwrap()
            .get(&connected_port)
            .cloned();
        // Off the session loop: a slow connect here would stall every channel on this host
        tokio::spawn(async move {
            let tcp = match target {
                Some((host, port)) => tokio::net::TcpStream::connect((host.as_str(), port))
                    .await
                    .ok(),
                None => None,
            };
            let Some(mut tcp) = tcp else {
                let _ = channel.close().await;
                return;
            };
            let writer = channel.make_writer();
            let mut io = tokio::io::join(channel.make_reader(), writer);
            let _ = tokio::io::copy_bidirectional(&mut tcp, &mut io).await;
            drop(io);
            // Dropping a russh channel sends no CLOSE, so a reset target would hang the remote client
            let _ = channel.close().await;
        });
        Ok(())
    }
}

enum SshPaneCommand {
    Input(Vec<u8>),
    Resize(u16, u16),
    Close,
}

// How the session authenticated; the VPS lockout guard must not disable this method.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum AuthUsed {
    Password,
    #[serde(rename_all = "camelCase")]
    Key { public_key_body: String },
}

pub struct MultiplexedSession {
    pub host_id: String,
    pub fingerprint: String,
    pub auth_used: AuthUsed,
    pub handle: tokio::sync::Mutex<Handle<SshClientHandler>>,
    jump_handles: tokio::sync::Mutex<Vec<Handle<SshClientHandler>>>,
    remote_forwards: Arc<Mutex<HashMap<u32, (String, u16)>>>,
}

impl MultiplexedSession {
    async fn disconnect_all(&self, reason: &str) {
        let h = self.handle.lock().await;
        let _ = h.disconnect(Disconnect::ByApplication, reason, "en").await;
        drop(h);
        let jumps = self.jump_handles.lock().await;
        for jh in jumps.iter().rev() {
            let _ = jh.disconnect(Disconnect::ByApplication, reason, "en").await;
        }
    }
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn tunnel_reconnect_backoff(attempt: u32) -> Duration {
    let secs = match attempt {
        0 | 1 => 2,
        2 => 4,
        3 => 8,
        4 => 16,
        _ => 30,
    };
    Duration::from_secs(secs)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TunnelRuntimeState {
    pub status: String, // "running" | "reconnecting" | "failed" | "stopped"
    pub health: String, // "healthy" | "degraded" | "reconnecting" | "down"
    pub latency_ms: Option<u64>,
    pub reconnect_attempts: u32,
    pub last_checked_at: Option<u64>,
    pub error_message: Option<String>,
}

#[derive(Default, Clone)]
pub struct SshPool {
    sessions: Arc<tokio::sync::Mutex<HashMap<String, Arc<MultiplexedSession>>>>,
    pane_txs: Arc<Mutex<HashMap<String, (String, mpsc::UnboundedSender<SshPaneCommand>)>>>,
    forward_stops: Arc<Mutex<HashMap<String, tokio::sync::watch::Sender<bool>>>>,
    forward_states: Arc<Mutex<HashMap<String, TunnelRuntimeState>>>,
    forward_meta: Arc<Mutex<HashMap<String, (PortForwardingRule, HostEntry)>>>,
}

impl SshPool {
    pub async fn get_or_connect(
        &self,
        host: &HostEntry,
        password_override: Option<String>,
    ) -> Result<Arc<MultiplexedSession>, String> {
        {
            let map = self.sessions.lock().await;
            if let Some(existing) = map.get(&host.id) {
                let h = existing.handle.lock().await;
                if !h.is_closed() {
                    drop(h);
                    return Ok(existing.clone());
                }
            }
        }

        let (handle, jump_handles, fp, remote_forwards, auth_used) =
            Self::connect_new(host, password_override).await?;
        let session = Arc::new(MultiplexedSession {
            host_id: host.id.clone(),
            fingerprint: fp,
            auth_used,
            handle: tokio::sync::Mutex::new(handle),
            jump_handles: tokio::sync::Mutex::new(jump_handles),
            remote_forwards,
        });

        self.sessions
            .lock()
            .await
            .insert(host.id.clone(), session.clone());
        Ok(session)
    }

    pub async fn reconnect_host_session(
        &self,
        host: &HostEntry,
    ) -> Result<Arc<MultiplexedSession>, String> {
        if let Some(old) = self.sessions.lock().await.remove(&host.id) {
            old.disconnect_all("Reconnecting tunnel").await;
        }
        let (handle, jump_handles, fp, remote_forwards, auth_used) =
            Self::connect_new(host, None).await?;
        let session = Arc::new(MultiplexedSession {
            host_id: host.id.clone(),
            fingerprint: fp,
            auth_used,
            handle: tokio::sync::Mutex::new(handle),
            jump_handles: tokio::sync::Mutex::new(jump_handles),
            remote_forwards,
        });
        self.sessions
            .lock()
            .await
            .insert(host.id.clone(), session.clone());
        Ok(session)
    }

    /// Probes SSH transport liveness via an ephemeral session channel open/close,
    /// avoiding empty TCP connections to forwarded DB/service ports.
    pub async fn probe_session_rtt(&self, host_id: &str) -> Result<u64, String> {
        let session = {
            let map = self.sessions.lock().await;
            map.get(host_id)
                .cloned()
                .ok_or_else(|| format!("No active SSH session for {host_id}"))?
        };
        let started = Instant::now();
        let probe_res = tokio::time::timeout(Duration::from_secs(5), async {
            let handle = session.handle.lock().await;
            if handle.is_closed() {
                return Err("SSH session is closed".to_string());
            }
            let channel = handle
                .channel_open_session()
                .await
                .map_err(|e| format!("SSH health probe failed: {e}"))?;
            drop(handle);
            let _ = channel.close().await;
            Ok(())
        })
        .await;

        match probe_res {
            Ok(Ok(())) => Ok(started.elapsed().as_millis() as u64),
            Ok(Err(err)) => {
                self.evict_session_if_same(host_id, &session).await;
                Err(err)
            }
            Err(_) => {
                self.evict_session_if_same(host_id, &session).await;
                Err("SSH health probe timed out".to_string())
            }
        }
    }

    async fn evict_session_if_same(&self, host_id: &str, expected: &Arc<MultiplexedSession>) {
        let mut map = self.sessions.lock().await;
        if let Some(current) = map.get(host_id) {
            if Arc::ptr_eq(current, expected) {
                map.remove(host_id);
            }
        }
    }

    // Connects and authenticates without touching the pool (the form's host may be unsaved).
    pub async fn test_connection(
        &self,
        host: &HostEntry,
        password_override: Option<String>,
    ) -> Result<String, String> {
        let (handle, jump_handles, fp, _, _) = Self::connect_new(host, password_override).await?;
        let _ = handle
            .disconnect(Disconnect::ByApplication, "Connection test", "en")
            .await;
        for jh in jump_handles.into_iter().rev() {
            let _ = jh
                .disconnect(Disconnect::ByApplication, "Connection test", "en")
                .await;
        }
        Ok(fp)
    }

    // Like test_connection, but also opens a session and runs `command`: login alone does not
    // prove a shell works (MaxSessions 0 or ForceCommand authenticate, then refuse sessions).
    pub async fn test_exec(&self, host: &HostEntry, command: &str) -> Result<String, String> {
        let (handle, jump_handles, fp, _, _) = Self::connect_new(host, None).await?;
        let result = async {
            let mut channel = handle
                .channel_open_session()
                .await
                .map_err(|e| format!("Failed to open channel ({e})"))?;
            channel
                .exec(true, command)
                .await
                .map_err(|e| format!("Failed to exec ({e})"))?;
            let mut code = None;
            while let Some(msg) = channel.wait().await {
                if let ChannelMsg::ExitStatus { exit_status } = msg {
                    code = Some(exit_status);
                }
            }
            match code {
                Some(0) => Ok(()),
                other => Err(format!("`{command}` did not succeed (exit {other:?})")),
            }
        }
        .await;
        let _ = handle
            .disconnect(Disconnect::ByApplication, "Connection test", "en")
            .await;
        for jh in jump_handles.into_iter().rev() {
            let _ = jh
                .disconnect(Disconnect::ByApplication, "Connection test", "en")
                .await;
        }
        result.map(|_| fp)
    }

    async fn connect_ssh_over_stream<S>(
        stream: S,
        host: &HostEntry,
        store: &resources::ResourcesStoreData,
        password_override: Option<String>,
        timeout_secs: u64,
    ) -> Result<
        (
            Handle<SshClientHandler>,
            String,
            Arc<Mutex<HashMap<u32, (String, u16)>>>,
            AuthUsed,
        ),
        String,
    >
    where
        S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
    {
        let config = Arc::new(client::Config {
            keepalive_interval: Some(Duration::from_secs(15)),
            keepalive_max: 3,
            ..Default::default()
        });

        let host_port_id = if host.port == 22 {
            host.hostname.clone()
        } else {
            format!("[{}]:{}", host.hostname, host.port)
        };

        let fingerprint_out = Arc::new(Mutex::new(None));
        let host_key_err = Arc::new(Mutex::new(None));
        let remote_forwards = Arc::new(Mutex::new(HashMap::new()));
        let handler = SshClientHandler {
            host_port_id,
            fingerprint_out: fingerprint_out.clone(),
            host_key_err: host_key_err.clone(),
            remote_forwards: remote_forwards.clone(),
        };

        let mut handle = tokio::time::timeout(
            Duration::from_secs(timeout_secs),
            client::connect_stream(config, stream, handler),
        )
        .await
        .map_err(|_| format!("Connection timed out to {}:{}", host.hostname, host.port))?
        .map_err(|e| {
            if let Some(hk_err) = host_key_err.lock().unwrap().clone() {
                hk_err
            } else {
                format!("SSH connection failed: {e}")
            }
        })?;

        let resolved = resources::resolve_host_credentials_from(store, host, password_override);
        let Some(auth_used) = Self::authenticate_session(&mut handle, host, &resolved).await?
        else {
            return Err(format!(
                "Authentication failed for {}@{}:{} (tried SSH Agent, Identity/SSHKey, IdentityFile, and Keychain/Password)",
                resolved.user, host.hostname, host.port
            ));
        };

        let fp = fingerprint_out
            .lock()
            .unwrap()
            .clone()
            .unwrap_or_else(|| "SHA256:verified".to_string());

        Ok((handle, fp, remote_forwards, auth_used))
    }

    async fn connect_new(
        host: &HostEntry,
        password_override: Option<String>,
    ) -> Result<
        (
            Handle<SshClientHandler>,
            Vec<Handle<SshClientHandler>>,
            String,
            Arc<Mutex<HashMap<u32, (String, u16)>>>,
            AuthUsed,
        ),
        String,
    > {
        let store = resources::load_resources();
        let all_hosts = crate::host_store::load_all_hosts();
        let jump_chain = resolve_jump_chain(host, &all_hosts)?;

        let timeout_secs = 12u64;

        if jump_chain.is_empty() {
            let socket = tokio::time::timeout(
                Duration::from_secs(timeout_secs),
                dial_tcp_or_proxy(
                    host.hostname.as_str(),
                    host.port,
                    host.proxy_profile_id.as_deref(),
                    &store,
                ),
            )
            .await
            .map_err(|_| format!("Connection timed out to {}:{}", host.hostname, host.port))??;

            let (handle, fp, remote_forwards, auth_used) = Self::connect_ssh_over_stream(
                socket,
                host,
                &store,
                password_override,
                timeout_secs,
            )
            .await?;
            return Ok((handle, Vec::new(), fp, remote_forwards, auth_used));
        }

        // First hop uses its own proxy profile if set, otherwise inherits the target host's proxy.
        let first_hop = &jump_chain[0];
        let first_proxy = first_hop
            .proxy_profile_id
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .or_else(|| {
                host.proxy_profile_id
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
            });

        let first_socket = tokio::time::timeout(
            Duration::from_secs(timeout_secs),
            dial_tcp_or_proxy(
                first_hop.hostname.as_str(),
                first_hop.port,
                first_proxy,
                &store,
            ),
        )
        .await
        .map_err(|_| {
            format!(
                "Connection timed out to jump host {}:{}",
                first_hop.hostname, first_hop.port
            )
        })??;

        let (mut prev_handle, _, _, _) =
            Self::connect_ssh_over_stream(first_socket, first_hop, &store, None, timeout_secs)
                .await
                .map_err(|e| format!("Jump host '{}' failed: {e}", first_hop.alias))?;

        let mut jump_handles: Vec<Handle<SshClientHandler>> = Vec::new();
        let remaining: Vec<(&HostEntry, bool)> = jump_chain[1..]
            .iter()
            .map(|h| (h, false))
            .chain(std::iter::once((host, true)))
            .collect();

        for (hop, is_target) in remaining {
            let channel = match tokio::time::timeout(
                Duration::from_secs(timeout_secs),
                prev_handle.channel_open_direct_tcpip(
                    hop.hostname.as_str(),
                    hop.port as u32,
                    "127.0.0.1",
                    0,
                ),
            )
            .await
            {
                Ok(Ok(ch)) => ch,
                Ok(Err(e)) => {
                    let _ = prev_handle
                        .disconnect(Disconnect::ByApplication, "Jump channel failed", "en")
                        .await;
                    for jh in jump_handles.into_iter().rev() {
                        let _ = jh
                            .disconnect(Disconnect::ByApplication, "Jump channel failed", "en")
                            .await;
                    }
                    return Err(format!(
                        "Jump tunnel to {}:{} failed: {e}",
                        hop.hostname, hop.port
                    ));
                }
                Err(_) => {
                    let _ = prev_handle
                        .disconnect(Disconnect::ByApplication, "Jump channel timed out", "en")
                        .await;
                    for jh in jump_handles.into_iter().rev() {
                        let _ = jh
                            .disconnect(Disconnect::ByApplication, "Jump channel timed out", "en")
                            .await;
                    }
                    return Err(format!(
                        "Jump tunnel timed out reaching {}:{}",
                        hop.hostname, hop.port
                    ));
                }
            };

            let stream = channel.into_stream();
            let pw = if is_target {
                password_override.clone()
            } else {
                None
            };
            let next_res =
                Self::connect_ssh_over_stream(stream, hop, &store, pw, timeout_secs).await;
            match next_res {
                Ok((next_handle, fp, remote_forwards, auth_used)) => {
                    jump_handles.push(prev_handle);
                    if is_target {
                        return Ok((next_handle, jump_handles, fp, remote_forwards, auth_used));
                    }
                    prev_handle = next_handle;
                }
                Err(e) => {
                    let _ = prev_handle
                        .disconnect(Disconnect::ByApplication, "Jump hop failed", "en")
                        .await;
                    for jh in jump_handles.into_iter().rev() {
                        let _ = jh
                            .disconnect(Disconnect::ByApplication, "Jump hop failed", "en")
                            .await;
                    }
                    return Err(if is_target {
                        e
                    } else {
                        format!("Jump host '{}' failed: {e}", hop.alias)
                    });
                }
            }
        }

        unreachable!("remaining always ends with target host")
    }

    async fn authenticate_session(
        handle: &mut Handle<SshClientHandler>,
        host: &HostEntry,
        resolved: &resources::ResolvedHostCredentials,
    ) -> Result<Option<AuthUsed>, String> {
        let auth_user = &resolved.user;
        let secret = resolved.secret.as_deref();

        // 1. Try Managed SSH Keys (from Identity or Host sshKeyId)
        for (key_path, key_pass) in &resolved.key_paths {
            if !key_path.exists() {
                continue;
            }
            let key_res = russh_keys::load_secret_key(key_path, key_pass.as_deref())
                .or_else(|_| russh_keys::load_secret_key(key_path, secret));
            if let Ok(key_pair) = key_res {
                let public_key_body = key_pair
                    .clone_public_key()
                    .map(|k| k.public_key_base64())
                    .unwrap_or_default();
                if let Ok(true) = handle
                    .authenticate_publickey(auth_user, Arc::new(key_pair))
                    .await
                {
                    return Ok(Some(AuthUsed::Key { public_key_body }));
                }
            }
        }

        // 2. Try SSH Agent (IdentityAgent, Bitwarden/1Password sockets, and SSH_AUTH_SOCK on Unix)
        #[cfg(unix)]
        {
            let env_sock = std::env::var("SSH_AUTH_SOCK").ok();
            let home = crate::host_store::app_home_dir();
            for sock in resolve_agent_sockets(host, env_sock.as_deref(), &home) {
                if let Ok(stream) = tokio::net::UnixStream::connect(&sock).await {
                    let mut agent = russh_keys::agent::client::AgentClient::connect(stream);
                    if let Ok(identities) = agent.request_identities().await {
                        for pubkey in identities {
                            let public_key_body = pubkey.public_key_base64();
                            let (returned_agent, res) =
                                handle.authenticate_future(auth_user, pubkey, agent).await;
                            agent = returned_agent;
                            if res.unwrap_or(false) {
                                return Ok(Some(AuthUsed::Key { public_key_body }));
                            }
                        }
                    }
                }
            }
        }

        // 3. Try Private Keys (~/.ssh/id_* or configured IdentityFile)
        let mut candidate_paths = Vec::new();
        if let Some(ref custom_id) = host.identity_file {
            candidate_paths.push(expand_tilde_path(custom_id));
        }
        let home = crate::host_store::app_home_dir();
        if home.exists() {
            let ssh_dir = home.join(".ssh");
            for name in ["id_ed25519", "id_rsa", "id_ecdsa"] {
                let p = ssh_dir.join(name);
                if !candidate_paths.contains(&p) {
                    candidate_paths.push(p);
                }
            }
        }

        for key_path in candidate_paths {
            if !key_path.exists() {
                continue;
            }
            let key_res = russh_keys::load_secret_key(&key_path, None)
                .or_else(|_| russh_keys::load_secret_key(&key_path, secret));
            if let Ok(key_pair) = key_res {
                let public_key_body = key_pair
                    .clone_public_key()
                    .map(|k| k.public_key_base64())
                    .unwrap_or_default();
                if let Ok(true) = handle
                    .authenticate_publickey(auth_user, Arc::new(key_pair))
                    .await
                {
                    return Ok(Some(AuthUsed::Key { public_key_body }));
                }
            }
        }

        // 4. Try Password
        if let Some(pw) = secret {
            if !pw.is_empty() {
                if let Ok(true) = handle.authenticate_password(auth_user, pw).await {
                    return Ok(Some(AuthUsed::Password));
                }
            }
        }

        Ok(None)
    }

    pub async fn open_pty_pane<F, D>(
        &self,
        pane_id: String,
        host: &HostEntry,
        cols: u16,
        rows: u16,
        password_override: Option<String>,
        use_tmux: bool,
        mut on_output: F,
        on_disconnect: D,
    ) -> Result<String, String>
    where
        F: FnMut(Vec<u8>) -> bool + Send + 'static,
        D: FnOnce(PaneDisconnectedEvent) + Send + 'static,
    {
        let session = self.get_or_connect(host, password_override).await?;
        let fingerprint = session.fingerprint.clone();

        let mut channel = {
            let handle = session.handle.lock().await;
            handle
                .channel_open_session()
                .await
                .map_err(|e| format!("Failed to open multiplexed SSH channel: {e}"))?
        };

        channel
            .request_pty(
                false,
                "xterm-256color",
                cols as u32,
                rows as u32,
                0,
                0,
                &[],
            )
            .await
            .map_err(|e| format!("Failed to request PTY: {e}"))?;

        if host.agent_forwarding {
            let _ = channel.agent_forward(false).await;
        }

        let _ = channel.set_env(false, "COLORTERM", "truecolor").await;
        let _ = channel.set_env(false, "CLICOLOR", "1").await;
        let _ = channel.set_env(false, "LANG", "en_US.UTF-8").await;
        for (k, v) in parse_env_vars_pairs(&host.env_vars) {
            let _ = channel.set_env(false, &k, &v).await;
        }

        channel
            .request_shell(false)
            .await
            .map_err(|e| format!("Failed to request shell: {e}"))?;

        if let Some(init_line) =
            build_shell_init_line(&host.env_vars, &host.startup_command, use_tmux)
        {
            let _ = channel.data(init_line.as_bytes()).await;
        }

        let (cmd_tx, mut cmd_rx) = mpsc::unbounded_channel::<SshPaneCommand>();
        let (bytes_tx, bytes_rx) = mpsc::channel::<Vec<u8>>(64);
        let (shutdown_tx, shutdown_rx) = mpsc::channel::<()>(1);

        self.pane_txs
            .lock()
            .unwrap()
            .insert(pane_id.clone(), (host.id.clone(), cmd_tx));

        tokio::spawn(async move {
            let stream_reader = ChannelReader::new(bytes_rx);
            let _ = batch_stream_to_sink(stream_reader, move |chunk| on_output(chunk), shutdown_rx)
                .await;
        });

        let pane_txs_ref = self.pane_txs.clone();
        let sessions_ref = self.sessions.clone();
        let session_ref = session.clone();
        let host_id_clone = host.id.clone();
        let pane_id_clone = pane_id.clone();
        tokio::spawn(async move {
            let mut user_closed = false;
            let mut last_exit_status: Option<u32> = None;
            let mut disconnect_reason = "Connection closed by remote host".to_string();
            loop {
                tokio::select! {
                    biased;
                    some_cmd = cmd_rx.recv() => {
                        match some_cmd {
                            Some(SshPaneCommand::Input(data)) => {
                                if channel.data(&data[..]).await.is_err() {
                                    disconnect_reason = "SSH channel write failed".to_string();
                                    break;
                                }
                            }
                            Some(SshPaneCommand::Resize(c, r)) => {
                                let _ = channel.window_change(c as u32, r as u32, 0, 0).await;
                            }
                            Some(SshPaneCommand::Close) | None => {
                                user_closed = true;
                                let _ = channel.close().await;
                                break;
                            }
                        }
                    }
                    msg = channel.wait() => {
                        match msg {
                            Some(ChannelMsg::Data { data }) => {
                                if bytes_tx.send(data.to_vec()).await.is_err() {
                                    user_closed = true;
                                    break;
                                }
                            }
                            Some(ChannelMsg::ExtendedData { data, .. }) => {
                                if bytes_tx.send(data.to_vec()).await.is_err() {
                                    user_closed = true;
                                    break;
                                }
                            }
                            Some(ChannelMsg::ExitStatus { exit_status }) => {
                                last_exit_status = Some(exit_status);
                            }
                            Some(ChannelMsg::Eof) => {
                                disconnect_reason = "Remote host closed SSH channel (EOF)".to_string();
                                break;
                            }
                            Some(ChannelMsg::Close) => {
                                disconnect_reason = "SSH channel closed by remote host".to_string();
                                break;
                            }
                            None => {
                                disconnect_reason = "SSH transport disconnected".to_string();
                                break;
                            }
                            _ => {}
                        }
                    }
                }
            }
            let _ = shutdown_tx.send(()).await;
            pane_txs_ref.lock().unwrap().remove(&pane_id_clone);
            if !user_closed {
                let is_closed = {
                    let h = session_ref.handle.lock().await;
                    h.is_closed()
                };
                if is_closed {
                    let mut map = sessions_ref.lock().await;
                    if let Some(current) = map.get(&host_id_clone) {
                        if Arc::ptr_eq(current, &session_ref) {
                            map.remove(&host_id_clone);
                        }
                    }
                }
                on_disconnect(PaneDisconnectedEvent {
                    pane_id: pane_id_clone,
                    reason: disconnect_reason,
                    exit_status: last_exit_status,
                });
            }
        });

        Ok(fingerprint)
    }

    pub fn write_input(&self, pane_id: &str, data: &[u8]) -> Result<(), String> {
        let map = self.pane_txs.lock().unwrap();
        let (_, tx) = map.get(pane_id).ok_or("SSH pane not found")?;
        tx.send(SshPaneCommand::Input(data.to_vec()))
            .map_err(|e| e.to_string())
    }

    pub fn resize(&self, pane_id: &str, cols: u16, rows: u16) -> Result<(), String> {
        let map = self.pane_txs.lock().unwrap();
        let (_, tx) = map.get(pane_id).ok_or("SSH pane not found")?;
        tx.send(SshPaneCommand::Resize(cols, rows))
            .map_err(|e| e.to_string())
    }

    pub async fn close_pane(&self, pane_id: &str) -> bool {
        let removed = self.pane_txs.lock().unwrap().remove(pane_id);
        if let Some((host_id, tx)) = removed {
            let _ = tx.send(SshPaneCommand::Close);
            let still_has_panes = self
                .pane_txs
                .lock()
                .unwrap()
                .values()
                .any(|(h, _)| h == &host_id);
            if !still_has_panes {
                if let Some(sess) = self.sessions.lock().await.remove(&host_id) {
                    sess.disconnect_all("All panes closed").await;
                }
            }
            true
        } else {
            false
        }
    }

    pub async fn session_auth(&self, host_id: &str) -> Option<AuthUsed> {
        let map = self.sessions.lock().await;
        map.get(host_id).map(|s| s.auth_used.clone())
    }

    pub async fn session_fingerprint(&self, host_id: &str) -> Option<String> {
        let map = self.sessions.lock().await;
        map.get(host_id).map(|s| s.fingerprint.clone())
    }

    pub async fn has_active_session(&self, host_id: &str) -> bool {
        let map = self.sessions.lock().await;
        if let Some(sess) = map.get(host_id) {
            let h = sess.handle.lock().await;
            !h.is_closed()
        } else {
            false
        }
    }

    pub async fn exec_command(&self, host_id: &str, command: &str) -> Result<String, String> {
        let session = {
            let map = self.sessions.lock().await;
            map.get(host_id)
                .cloned()
                .ok_or_else(|| format!("No active SSH session for {host_id}"))?
        };

        let mut channel = {
            let handle = session.handle.lock().await;
            handle
                .channel_open_session()
                .await
                .map_err(|e| format!("Failed to open exec channel: {e}"))?
        };

        channel
            .exec(true, command)
            .await
            .map_err(|e| format!("Failed to exec telemetry command: {e}"))?;

        let mut out = Vec::new();
        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::Data { data } | ChannelMsg::ExtendedData { data, .. } => {
                    out.extend_from_slice(&data)
                }
                ChannelMsg::Eof | ChannelMsg::Close => break,
                _ => {}
            }
        }
        Ok(String::from_utf8_lossy(&out).to_string())
    }

    pub async fn exec_on_host(&self, host: &HostEntry, command: &str) -> Result<String, String> {
        let _ = self.get_or_connect(host, None).await?;
        self.exec_command(&host.id, command).await
    }

    pub async fn open_exec_channel(
        &self,
        host: &HostEntry,
        command: &str,
    ) -> Result<russh::Channel<client::Msg>, String> {
        let session = self.get_or_connect(host, None).await?;
        let channel = {
            let handle = session.handle.lock().await;
            handle
                .channel_open_session()
                .await
                .map_err(|e| format!("Failed to open SSH channel: {e}"))?
        };
        channel
            .exec(true, command)
            .await
            .map_err(|e| format!("Failed to exec SSH command: {e}"))?;
        Ok(channel)
    }

    pub async fn export_public_key_to_host(
        &self,
        host: &HostEntry,
        public_key: &str,
        password_override: Option<String>,
    ) -> Result<(), String> {
        let clean_pub = public_key.trim();
        if clean_pub.is_empty() {
            return Err("Public key is empty".to_string());
        }
        let session = self.get_or_connect(host, password_override).await?;
        let mut channel = {
            let handle = session.handle.lock().await;
            handle
                .channel_open_session()
                .await
                .map_err(|e| format!("Failed to open SSH channel: {e}"))?
        };
        let quoted_pub = format!("'{}'", clean_pub.replace('\'', "'\\''"));
        let cmd = format!(
            "umask 077; mkdir -p ~/.ssh && chmod 700 ~/.ssh && touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys && (grep -qxF {quoted_pub} ~/.ssh/authorized_keys || printf '%s\\n' {quoted_pub} >> ~/.ssh/authorized_keys)"
        );
        channel
            .exec(true, cmd.as_str())
            .await
            .map_err(|e| format!("Failed to install public key on host: {e}"))?;

        let mut stderr_buf = Vec::new();
        let mut exit_code: Option<u32> = None;
        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::ExtendedData { data, .. } => stderr_buf.extend_from_slice(&data),
                ChannelMsg::ExitStatus { exit_status } => exit_code = Some(exit_status),
                ChannelMsg::Close => break,
                _ => {}
            }
        }
        if let Some(code) = exit_code {
            if code != 0 {
                let err_msg = String::from_utf8_lossy(&stderr_buf).trim().to_string();
                return Err(if err_msg.is_empty() {
                    format!("Remote ssh-copy-id exited with code {code}")
                } else {
                    err_msg
                });
            }
        }
        Ok(())
    }

    pub async fn exec_bytes_on_host(
        &self,
        host: &HostEntry,
        command: &str,
        stdin_data: Option<&[u8]>,
    ) -> Result<Vec<u8>, String> {
        self.exec_bytes_streaming_on_host(host, command, stdin_data, |_| {}).await
    }

    pub async fn exec_bytes_streaming_on_host(
        &self,
        host: &HostEntry,
        command: &str,
        stdin_data: Option<&[u8]>,
        mut on_chunk: impl FnMut(&str) + Send,
    ) -> Result<Vec<u8>, String> {
        let session = self.get_or_connect(host, None).await?;
        let mut channel = {
            let handle = session.handle.lock().await;
            handle
                .channel_open_session()
                .await
                .map_err(|e| format!("Failed to open SSH channel: {e}"))?
        };

        channel
            .exec(true, command)
            .await
            .map_err(|e| format!("Failed to exec SSH command: {e}"))?;

        if let Some(input) = stdin_data {
            for chunk in input.chunks(32768) {
                channel
                    .data(chunk)
                    .await
                    .map_err(|e| format!("Failed to stream data to remote host: {e}"))?;
            }
            let _ = channel.eof().await;
        }

        let mut stdout_buf = Vec::new();
        let mut stderr_buf = Vec::new();
        let mut exit_code: Option<u32> = None;

        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::Data { data } => {
                    on_chunk(&String::from_utf8_lossy(&data));
                    stdout_buf.extend_from_slice(&data);
                }
                ChannelMsg::ExtendedData { data, .. } => {
                    on_chunk(&String::from_utf8_lossy(&data));
                    stderr_buf.extend_from_slice(&data);
                }
                ChannelMsg::ExitStatus { exit_status } => exit_code = Some(exit_status),
                ChannelMsg::Close => break,
                _ => {}
            }
        }

        if let Some(code) = exit_code {
            if code != 0 {
                let err_text = String::from_utf8_lossy(&stderr_buf).trim().to_string();
                let out_text = String::from_utf8_lossy(&stdout_buf).trim().to_string();
                let detail = if !err_text.is_empty() {
                    err_text
                } else if !out_text.is_empty() {
                    out_text
                } else {
                    format!("Remote command exited with status {code}")
                };
                return Err(detail);
            }
        }

        Ok(stdout_buf)
    }

    pub async fn start_port_forward(
        &self,
        rule: &PortForwardingRule,
        host: &HostEntry,
    ) -> Result<(), String> {
        let effective_host = effective_host_for_rule(rule, host);
        let host = &effective_host;
        if rule.mode == "remote" {
            return self.start_remote_forward(rule, host).await;
        }

        self.stop_port_forward(&rule.id);
        // Fails fast on bad credentials; each connection below re-fetches the session
        self.get_or_connect(host, None).await?;
        let pool = self.clone();
        let host = host.clone();
        let bind_addr = format!(
            "{}:{}",
            if rule.local_host.trim().is_empty() {
                "127.0.0.1"
            } else {
                rule.local_host.trim()
            },
            rule.local_port
        );
        let listener = match tokio::net::TcpListener::bind(&bind_addr).await {
            Ok(listener) => listener,
            Err(e) if e.kind() == std::io::ErrorKind::AddrInUse => {
                let raw = crate::telemetry::run_host_or_local_cmd(
                    "local",
                    self,
                    &port_owner_cmd(rule.local_port),
                )
                .await
                .unwrap_or_default();
                return Err(match parse_port_owner(&raw) {
                    Some((pid, name)) => format!(
                        "Local port {} is already in use by {name} (PID {pid})",
                        rule.local_port
                    ),
                    None => format!("Failed to bind {bind_addr}: {e}"),
                });
            }
            Err(e) => return Err(format!("Failed to bind {bind_addr}: {e}")),
        };

        let (stop_tx, mut stop_rx) = tokio::sync::watch::channel(false);
        let watchdog_rx = stop_rx.clone();
        self.forward_stops
            .lock()
            .unwrap()
            .insert(rule.id.clone(), stop_tx.clone());
        self.forward_meta
            .lock()
            .unwrap()
            .insert(rule.id.clone(), (rule.clone(), host.clone()));

        let initial_rtt = self.probe_session_rtt(&host.id).await.ok();
        self.forward_states.lock().unwrap().insert(
            rule.id.clone(),
            TunnelRuntimeState {
                status: "running".to_string(),
                health: "healthy".to_string(),
                latency_ms: initial_rtt,
                reconnect_attempts: 0,
                last_checked_at: Some(now_unix_secs()),
                error_message: None,
            },
        );

        let mode = rule.mode.clone();
        let target_host = if rule.target_host.trim().is_empty() {
            "127.0.0.1".to_string()
        } else {
            rule.target_host.trim().to_string()
        };
        let target_port = if rule.target_port == 0 {
            rule.remote_port
        } else {
            rule.target_port
        };

        self.spawn_tunnel_watchdog(
            rule.clone(),
            host.clone(),
            None,
            stop_tx,
            watchdog_rx,
        );

        tokio::spawn(async move {
            loop {
                tokio::select! {
                    changed = stop_rx.changed() => {
                        if changed.is_err() || *stop_rx.borrow() {
                            break;
                        }
                    }
                    accept_res = listener.accept() => {
                        let Ok((mut tcp_stream, peer_addr)) = accept_res else { break };
                        let pool_cl = pool.clone();
                        let host_cl = host.clone();
                        let mode_cl = mode.clone();
                        let thost = target_host.clone();
                        let tport = target_port;
                        tokio::spawn(async move {
                            let (dest_host, dest_port) = if mode_cl == "dynamic" {
                                // Minimal SOCKS5 handshake
                                let mut greeting = [0u8; 2];
                                if tcp_stream.read_exact(&mut greeting).await.is_err() || greeting[0] != 5 {
                                    return;
                                }
                                let nmethods = greeting[1] as usize;
                                let mut methods = vec![0u8; nmethods];
                                if tcp_stream.read_exact(&mut methods).await.is_err() {
                                    return;
                                }
                                let _ = tcp_stream.write_all(&[5, 0]).await;
                                let mut req_head = [0u8; 4];
                                if tcp_stream.read_exact(&mut req_head).await.is_err() || req_head[1] != 1 {
                                    return;
                                }
                                let dhost = match req_head[3] {
                                    1 => {
                                        let mut ip = [0u8; 4];
                                        if tcp_stream.read_exact(&mut ip).await.is_err() { return; }
                                        format!("{}.{}.{}.{}", ip[0], ip[1], ip[2], ip[3])
                                    }
                                    3 => {
                                        let mut len = [0u8; 1];
                                        if tcp_stream.read_exact(&mut len).await.is_err() { return; }
                                        let mut dom = vec![0u8; len[0] as usize];
                                        if tcp_stream.read_exact(&mut dom).await.is_err() { return; }
                                        String::from_utf8_lossy(&dom).to_string()
                                    }
                                    _ => return,
                                };
                                let mut port_buf = [0u8; 2];
                                if tcp_stream.read_exact(&mut port_buf).await.is_err() { return; }
                                let dport = u16::from_be_bytes(port_buf);
                                let _ = tcp_stream.write_all(&[5, 0, 0, 1, 0, 0, 0, 0, 0, 0]).await;
                                (dhost, dport)
                            } else {
                                (thost, tport)
                            };

                            // ponytail: a burst of connections right after a drop may each open
                            // a session (last one cached wins); add a per-host connect lock if it matters
                            let Ok(sess) = pool_cl.get_or_connect(&host_cl, None).await else {
                                return;
                            };
                            let channel_res = {
                                let h = sess.handle.lock().await;
                                h.channel_open_direct_tcpip(
                                    &dest_host,
                                    dest_port as u32,
                                    &peer_addr.ip().to_string(),
                                    peer_addr.port() as u32,
                                ).await
                            };
                            let Ok(mut channel) = channel_res else { return };
                            let mut buf = vec![0u8; 16384];
                            loop {
                                tokio::select! {
                                    n_res = tcp_stream.read(&mut buf) => {
                                        match n_res {
                                            Ok(0) | Err(_) => {
                                                let _ = channel.eof().await;
                                                break;
                                            }
                                            Ok(n) => {
                                                if channel.data(&buf[..n]).await.is_err() {
                                                    break;
                                                }
                                            }
                                        }
                                    }
                                    msg = channel.wait() => {
                                        match msg {
                                            Some(ChannelMsg::Data { data }) => {
                                                if tcp_stream.write_all(&data).await.is_err() {
                                                    break;
                                                }
                                            }
                                            Some(ChannelMsg::Eof) | Some(ChannelMsg::Close) | None => break,
                                            _ => {}
                                        }
                                    }
                                }
                            }
                            let _ = channel.close().await;
                        });
                    }
                }
            }
        });

        Ok(())
    }

    // The server owns the listener; SshClientHandler pipes each forwarded-tcpip channel it opens.
    // ponytail: restarting a still-running rule on the same port races the old cancel against
    // the new request; the UI only starts stopped rules, await the old stop task if that changes
    async fn start_remote_forward(
        &self,
        rule: &PortForwardingRule,
        host: &HostEntry,
    ) -> Result<(), String> {
        let effective_host = effective_host_for_rule(rule, host);
        let host = &effective_host;
        let (bind_host, port, target_host, target_port) = remote_forward_spec(rule)?;
        self.stop_port_forward(&rule.id);
        let session = self.get_or_connect(host, None).await?;
        // Mapped before asking so a connection that beats the server's reply still finds its target
        session
            .remote_forwards
            .lock()
            .unwrap()
            .insert(port, (target_host, target_port));
        let res = session
            .handle
            .lock()
            .await
            .tcpip_forward(bind_host.clone(), port)
            .await;
        if let Err(e) = res {
            session.remote_forwards.lock().unwrap().remove(&port);
            return Err(format!(
                "Server refused to listen on {bind_host}:{port}: {e}"
            ));
        }

        let (stop_tx, mut stop_rx) = tokio::sync::watch::channel(false);
        let watchdog_rx = stop_rx.clone();
        self.forward_stops
            .lock()
            .unwrap()
            .insert(rule.id.clone(), stop_tx.clone());
        self.forward_meta
            .lock()
            .unwrap()
            .insert(rule.id.clone(), (rule.clone(), host.clone()));

        let initial_rtt = self.probe_session_rtt(&host.id).await.ok();
        self.forward_states.lock().unwrap().insert(
            rule.id.clone(),
            TunnelRuntimeState {
                status: "running".to_string(),
                health: "healthy".to_string(),
                latency_ms: initial_rtt,
                reconnect_attempts: 0,
                last_checked_at: Some(now_unix_secs()),
                error_message: None,
            },
        );

        let active_session = Arc::new(tokio::sync::Mutex::new(session));
        let remote_spec = remote_forward_spec(rule)?;
        self.spawn_tunnel_watchdog(
            rule.clone(),
            host.clone(),
            Some((active_session.clone(), remote_spec)),
            stop_tx,
            watchdog_rx,
        );

        tokio::spawn(async move {
            loop {
                match stop_rx.changed().await {
                    Ok(()) if *stop_rx.borrow() => break,
                    Err(_) => break,
                    _ => {}
                }
            }
            let sess = active_session.lock().await.clone();
            sess.remote_forwards.lock().unwrap().remove(&port);
            let h = sess.handle.lock().await;
            let _ = h.cancel_tcpip_forward(bind_host, port).await;
        });
        Ok(())
    }

    fn spawn_tunnel_watchdog(
        &self,
        rule: PortForwardingRule,
        host: HostEntry,
        remote: Option<(
            Arc<tokio::sync::Mutex<Arc<MultiplexedSession>>>,
            (String, u32, String, u16),
        )>,
        stop_tx: tokio::sync::watch::Sender<bool>,
        mut stop_rx: tokio::sync::watch::Receiver<bool>,
    ) {
        let pool = self.clone();
        let rule_id = rule.id.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(15));
            interval.tick().await; // skip immediate first tick (just probed on start)
            let mut attempt: u32 = 0;

            loop {
                tokio::select! {
                    changed = stop_rx.changed() => {
                        if changed.is_err() || *stop_rx.borrow() {
                            break;
                        }
                    }
                    _ = interval.tick() => {
                        match pool.probe_session_rtt(&host.id).await {
                            Ok(ms) => {
                                attempt = 0;
                                pool.update_forward_state(&rule_id, TunnelRuntimeState {
                                    status: "running".to_string(),
                                    health: "healthy".to_string(),
                                    latency_ms: Some(ms),
                                    reconnect_attempts: 0,
                                    last_checked_at: Some(now_unix_secs()),
                                    error_message: None,
                                });
                            }
                            Err(err) => {
                                if !rule.auto_reconnect {
                                    pool.update_forward_state(&rule_id, TunnelRuntimeState {
                                        status: "failed".to_string(),
                                        health: "down".to_string(),
                                        latency_ms: None,
                                        reconnect_attempts: 0,
                                        last_checked_at: Some(now_unix_secs()),
                                        error_message: Some(err),
                                    });
                                    pool.forward_stops.lock().unwrap().remove(&rule_id);
                                    let _ = stop_tx.send(true);
                                    break;
                                }

                                // Auto-reconnect loop with exponential backoff (2s, 4s, 8s, 16s, 30s)
                                let mut last_err = err;
                                loop {
                                    if *stop_rx.borrow() {
                                        return;
                                    }
                                    attempt = attempt.saturating_add(1);
                                    pool.update_forward_state(&rule_id, TunnelRuntimeState {
                                        status: "reconnecting".to_string(),
                                        health: "reconnecting".to_string(),
                                        latency_ms: None,
                                        reconnect_attempts: attempt,
                                        last_checked_at: Some(now_unix_secs()),
                                        error_message: Some(last_err.clone()),
                                    });

                                    let wait = tunnel_reconnect_backoff(attempt);
                                    tokio::select! {
                                        changed = stop_rx.changed() => {
                                            if changed.is_err() || *stop_rx.borrow() {
                                                return;
                                            }
                                        }
                                        _ = tokio::time::sleep(wait) => {}
                                    }

                                    let connect_started = Instant::now();
                                    match pool.reconnect_host_session(&host).await {
                                        Ok(new_sess) => {
                                            if *stop_rx.borrow() {
                                                return;
                                            }
                                            if let Some((ref sess_slot, (ref bhost, bport, ref thost, tport))) = remote {
                                                new_sess
                                                    .remote_forwards
                                                    .lock()
                                                    .unwrap()
                                                    .insert(bport, (thost.clone(), tport));
                                                let fwd_res = new_sess
                                                    .handle
                                                    .lock()
                                                    .await
                                                    .tcpip_forward(bhost.clone(), bport)
                                                    .await;
                                                if let Err(e) = fwd_res {
                                                    new_sess.remote_forwards.lock().unwrap().remove(&bport);
                                                    last_err = format!("Server refused to re-bind {bhost}:{bport}: {e}");
                                                    continue;
                                                }
                                                *sess_slot.lock().await = new_sess;
                                            }
                                            let rtt = pool
                                                .probe_session_rtt(&host.id)
                                                .await
                                                .unwrap_or_else(|_| connect_started.elapsed().as_millis() as u64);
                                            attempt = 0;
                                            pool.update_forward_state(&rule_id, TunnelRuntimeState {
                                                status: "running".to_string(),
                                                health: "healthy".to_string(),
                                                latency_ms: Some(rtt),
                                                reconnect_attempts: 0,
                                                last_checked_at: Some(now_unix_secs()),
                                                error_message: None,
                                            });
                                            break;
                                        }
                                        Err(e) => {
                                            last_err = e;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        });
    }

    fn update_forward_state(&self, rule_id: &str, state: TunnelRuntimeState) {
        if self.forward_stops.lock().unwrap().contains_key(rule_id) {
            self.forward_states
                .lock()
                .unwrap()
                .insert(rule_id.to_string(), state);
        }
    }

    pub fn stop_port_forward(&self, rule_id: &str) -> bool {
        self.forward_meta.lock().unwrap().remove(rule_id);
        self.forward_states.lock().unwrap().remove(rule_id);
        if let Some(tx) = self.forward_stops.lock().unwrap().remove(rule_id) {
            let _ = tx.send(true);
            true
        } else {
            false
        }
    }

    pub fn is_port_forward_active(&self, rule_id: &str) -> bool {
        self.forward_stops.lock().unwrap().contains_key(rule_id)
    }

    pub fn get_port_forward_state(&self, rule_id: &str) -> Option<TunnelRuntimeState> {
        self.forward_states.lock().unwrap().get(rule_id).cloned()
    }

    pub fn active_port_forward_ids(&self) -> Vec<String> {
        self.forward_stops.lock().unwrap().keys().cloned().collect()
    }

    pub async fn check_port_forward_health(&self, rule_id: &str) -> Option<TunnelRuntimeState> {
        let meta = self.forward_meta.lock().unwrap().get(rule_id).cloned()?;
        let (_rule, host) = meta;
        if !self.is_port_forward_active(rule_id) {
            return None;
        }
        let next_state = match self.probe_session_rtt(&host.id).await {
            Ok(ms) => TunnelRuntimeState {
                status: "running".to_string(),
                health: "healthy".to_string(),
                latency_ms: Some(ms),
                reconnect_attempts: 0,
                last_checked_at: Some(now_unix_secs()),
                error_message: None,
            },
            Err(err) => TunnelRuntimeState {
                status: if _rule.auto_reconnect {
                    "reconnecting".to_string()
                } else {
                    "failed".to_string()
                },
                health: if _rule.auto_reconnect {
                    "degraded".to_string()
                } else {
                    "down".to_string()
                },
                latency_ms: None,
                reconnect_attempts: 0,
                last_checked_at: Some(now_unix_secs()),
                error_message: Some(err),
            },
        };
        self.update_forward_state(rule_id, next_state.clone());
        Some(next_state)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tofu_records_new_host_key_and_rejects_mismatch() {
        let tmp_dir =
            std::env::temp_dir().join(format!("ssh-box-tofu-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let kh_path = tmp_dir.join("known_hosts");

        let fp1 = verify_tofu_host_key(
            &kh_path,
            "[10.0.1.25]:2222",
            "ssh-ed25519",
            "AAAAC3NzaC1lZDI1NTE5AAAAIExampleKeyDataOne",
        )
        .expect("first connection should succeed via TOFU");
        assert!(fp1.starts_with("SHA256:"));

        let fp2 = verify_tofu_host_key(
            &kh_path,
            "[10.0.1.25]:2222",
            "ssh-ed25519",
            "AAAAC3NzaC1lZDI1NTE5AAAAIExampleKeyDataOne",
        )
        .expect("subsequent connection with same key should succeed");
        assert_eq!(fp1, fp2);

        let err = verify_tofu_host_key(
            &kh_path,
            "[10.0.1.25]:2222",
            "ssh-ed25519",
            "AAAAC3NzaC1lZDI1NTE5AAAAIDifferentAttackerKey",
        )
        .expect_err("changed host key must be rejected");
        assert!(err.contains("IDENTIFICATION HAS CHANGED"));

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn remote_rule_listens_on_remote_fields_and_dials_target() {
        // Remote rules used to run as -L on local_host:local_port; those fields must stay unused here
        let rule = |remote_port: u16, remote_host: &str| -> PortForwardingRule {
            serde_json::from_value(serde_json::json!({
                "id": "r1", "name": "share dev server", "mode": "remote", "machineId": "m1",
                "localHost": "10.9.9.9", "localPort": 1111,
                "remoteHost": remote_host, "remotePort": remote_port,
                "targetHost": "", "targetPort": 3000,
            }))
            .unwrap()
        };
        assert_eq!(
            remote_forward_spec(&rule(8080, "0.0.0.0")),
            Ok(("0.0.0.0".into(), 8080, "127.0.0.1".into(), 3000))
        );
        // Blank bind host stays on the server's loopback, like `ssh -R 8080:...`
        assert_eq!(
            remote_forward_spec(&rule(8080, " ")).map(|s| s.0),
            Ok("127.0.0.1".into())
        );
        // Rules saved without remotePort load as 0: refuse instead of silently dropping traffic
        assert!(remote_forward_spec(&rule(0, "127.0.0.1")).is_err());
    }

    #[test]
    fn manages_known_hosts_list_delete_and_clear() {
        let tmp_dir =
            std::env::temp_dir().join(format!("ssh-box-kh-mgr-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp_dir).unwrap();
        let kh_path = tmp_dir.join("known_hosts");

        let _ = verify_tofu_host_key(
            &kh_path,
            "192.168.1.10",
            "ssh-ed25519",
            "AAAAC3NzaC1lZDI1NTE5AAAAIKeyOne",
        )
        .unwrap();
        let _ = verify_tofu_host_key(
            &kh_path,
            "[10.0.0.5]:2222",
            "ecdsa-sha2-nistp256",
            "AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIKeyTwo",
        )
        .unwrap();

        let list = list_known_hosts_at(&kh_path);
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].host_pattern, "192.168.1.10");
        assert_eq!(list[1].host_pattern, "[10.0.0.5]:2222");

        let after_del = delete_known_host_at(&kh_path, "192.168.1.10", "ssh-ed25519").unwrap();
        assert_eq!(after_del.len(), 1);
        assert_eq!(after_del[0].host_pattern, "[10.0.0.5]:2222");

        let after_clear = clear_known_hosts_at(&kh_path).unwrap();
        assert!(after_clear.is_empty());

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn builds_shell_init_line_from_env_vars_and_startup_command() {
        let env_raw = "APP_ENV=production\nexport TZ=\"Asia/Ho_Chi_Minh\"\n# comment";
        let cmd = "tmux attach -t main || tmux new -s main";
        let init = build_shell_init_line(env_raw, cmd, false).unwrap();
        assert_eq!(
            init,
            "export APP_ENV='production' && export TZ='Asia/Ho_Chi_Minh' && tmux attach -t main || tmux new -s main\n"
        );
        assert!(build_shell_init_line("", "   ", false).is_none());

        // When use_tmux is enabled, appends auto-attach command unless startup_command already invokes tmux
        let tmux_only = build_shell_init_line("", "", true).unwrap();
        assert_eq!(tmux_only, format!("{TMUX_AUTO_ATTACH_CMD}\n"));

        let with_custom_tmux = build_shell_init_line("", cmd, true).unwrap();
        assert_eq!(with_custom_tmux, format!("{cmd}\n"));
    }

    #[test]
    fn expands_tilde_to_user_home() {
        let expanded = expand_tilde_path("~/.ssh/id_ed25519");
        assert!(!expanded.to_string_lossy().starts_with("~/"));
        assert!(expanded.to_string_lossy().ends_with(".ssh/id_ed25519"));
    }

    #[test]
    fn resolves_identity_agent_and_bitwarden_sockets_alongside_launchd() {
        let tmp_home =
            std::env::temp_dir().join(format!("ssh-box-agent-test-{}", uuid::Uuid::new_v4()));
        let bw_dir = tmp_home.join("Library/Containers/com.bitwarden.desktop/Data");
        std::fs::create_dir_all(&bw_dir).unwrap();
        let bw_sock = bw_dir.join(".bitwarden-ssh-agent.sock");
        std::fs::write(&bw_sock, b"").unwrap();

        let host = HostEntry {
            alias: "example-vps".into(),
            hostname: "203.0.113.10".into(),
            user: "root".into(),
            identity_agent: Some(
                "~/Library/Containers/com.bitwarden.desktop/Data/.bitwarden-ssh-agent.sock".into(),
            ),
            ..Default::default()
        };

        let sockets = resolve_agent_sockets(
            &host,
            Some("/var/run/com.apple.launchd.test/Listeners"),
            &tmp_home,
        );
        assert_eq!(sockets.first(), Some(&bw_sock));
        assert!(sockets.contains(&PathBuf::from("/var/run/com.apple.launchd.test/Listeners")));

        let custom_host = HostEntry::default();
        let fallback_sockets = resolve_agent_sockets(
            &custom_host,
            Some("/var/run/com.apple.launchd.test/Listeners"),
            &tmp_home,
        );
        assert!(fallback_sockets.contains(&bw_sock));

        let _ = std::fs::remove_dir_all(&tmp_home);
    }

    #[test]
    fn names_the_process_holding_a_busy_forward_port() {
        // lsof always adds an "f" (fd) line; PowerShell output arrives with CRLF
        assert_eq!(
            parse_port_owner("p4821\ncnode\nf23\n"),
            Some((4821, "node".to_string()))
        );
        assert_eq!(
            parse_port_owner("p912\r\ncpostgres\r\n"),
            Some((912, "postgres".to_string()))
        );
        // No listener found (or lsof missing): caller falls back to the raw bind error
        assert_eq!(parse_port_owner(""), None);
        assert_eq!(parse_port_owner("sh: lsof: not found"), None);
    }

    #[test]
    fn tunnel_reconnect_backoff_scales_and_caps_at_30s() {
        assert_eq!(tunnel_reconnect_backoff(0), Duration::from_secs(2));
        assert_eq!(tunnel_reconnect_backoff(1), Duration::from_secs(2));
        assert_eq!(tunnel_reconnect_backoff(2), Duration::from_secs(4));
        assert_eq!(tunnel_reconnect_backoff(3), Duration::from_secs(8));
        assert_eq!(tunnel_reconnect_backoff(4), Duration::from_secs(16));
        assert_eq!(tunnel_reconnect_backoff(5), Duration::from_secs(30));
        assert_eq!(tunnel_reconnect_backoff(99), Duration::from_secs(30));
    }

    #[test]
    fn resolves_multi_hop_jump_chain_and_detects_cycles() {
        let bastion = HostEntry {
            id: "custom:bastion".into(),
            alias: "bastion".into(),
            hostname: "203.0.113.10".into(),
            user: "jump".into(),
            port: 22,
            ..Default::default()
        };
        let mid = HostEntry {
            id: "custom:mid".into(),
            alias: "mid".into(),
            hostname: "10.0.0.2".into(),
            user: "ops".into(),
            port: 2222,
            jump_host_id: Some("custom:bastion".into()),
            ..Default::default()
        };
        let app = HostEntry {
            id: "custom:app".into(),
            alias: "app".into(),
            hostname: "10.0.1.50".into(),
            user: "deploy".into(),
            port: 22,
            jump_host_id: Some("custom:mid".into()),
            ..Default::default()
        };

        let all = vec![bastion.clone(), mid.clone(), app.clone()];
        let chain = resolve_jump_chain(&app, &all).unwrap();
        assert_eq!(chain.len(), 2);
        assert_eq!(chain[0].id, "custom:bastion");
        assert_eq!(chain[1].id, "custom:mid");

        // Inline comma-separated ProxyJump spec
        let inline_app = HostEntry {
            id: "custom:inline".into(),
            alias: "inline-app".into(),
            hostname: "10.0.2.5".into(),
            user: "root".into(),
            port: 22,
            jump_host_id: Some("ops@198.51.100.2:2202,[::1]:2222".into()),
            ..Default::default()
        };
        let inline_chain = resolve_jump_chain(&inline_app, &all).unwrap();
        assert_eq!(inline_chain.len(), 2);
        assert_eq!(inline_chain[0].user, "ops");
        assert_eq!(inline_chain[0].hostname, "198.51.100.2");
        assert_eq!(inline_chain[0].port, 2202);
        assert_eq!(inline_chain[1].hostname, "::1");
        assert_eq!(inline_chain[1].port, 2222);

        // Self-cycle A -> A
        let self_cycle = HostEntry {
            id: "custom:self".into(),
            alias: "self".into(),
            jump_host_id: Some("custom:self".into()),
            ..Default::default()
        };
        assert!(resolve_jump_chain(&self_cycle, &[self_cycle.clone()])
            .unwrap_err()
            .contains("cycle"));

        // 2-node cycle A -> B -> A
        let a = HostEntry {
            id: "custom:a".into(),
            alias: "a".into(),
            jump_host_id: Some("custom:b".into()),
            ..Default::default()
        };
        let b = HostEntry {
            id: "custom:b".into(),
            alias: "b".into(),
            jump_host_id: Some("custom:a".into()),
            ..Default::default()
        };
        assert!(resolve_jump_chain(&a, &[a.clone(), b])
            .unwrap_err()
            .contains("cycle"));

        // Missing referenced host
        let missing = HostEntry {
            id: "custom:m".into(),
            alias: "m".into(),
            jump_host_id: Some("custom:does-not-exist".into()),
            ..Default::default()
        };
        assert!(resolve_jump_chain(&missing, &all)
            .unwrap_err()
            .contains("not found"));
    }

    #[tokio::test]
    async fn socks5_handshake_succeeds_without_auth_and_with_user_pass() {
        // Case 1: no-auth domain target
        let (mut client, mut server) = tokio::io::duplex(1024);
        let server_task = tokio::spawn(async move {
            let mut g = [0u8; 3];
            server.read_exact(&mut g).await.unwrap();
            assert_eq!(g, [0x05, 0x01, 0x00]);
            server.write_all(&[0x05, 0x00]).await.unwrap();

            let mut head = [0u8; 4];
            server.read_exact(&mut head).await.unwrap();
            assert_eq!(head, [0x05, 0x01, 0x00, 0x03]);
            let mut dlen = [0u8; 1];
            server.read_exact(&mut dlen).await.unwrap();
            let mut dom = vec![0u8; dlen[0] as usize];
            server.read_exact(&mut dom).await.unwrap();
            assert_eq!(dom, b"example.com");
            let mut port = [0u8; 2];
            server.read_exact(&mut port).await.unwrap();
            assert_eq!(u16::from_be_bytes(port), 2222);

            server
                .write_all(&[0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0x00, 0x16])
                .await
                .unwrap();
        });
        socks5_handshake(&mut client, "example.com", 2222, None)
            .await
            .expect("no-auth socks5 handshake should succeed");
        server_task.await.unwrap();

        // Case 2: username/password IPv4 target
        let (mut client, mut server) = tokio::io::duplex(1024);
        let server_task = tokio::spawn(async move {
            let mut g = [0u8; 4];
            server.read_exact(&mut g).await.unwrap();
            assert_eq!(g, [0x05, 0x02, 0x00, 0x02]);
            server.write_all(&[0x05, 0x02]).await.unwrap();

            let mut auth = [0u8; 1 + 1 + 5 + 1 + 6];
            server.read_exact(&mut auth).await.unwrap();
            assert_eq!(&auth, b"\x01\x05alice\x06s3cr3t");
            server.write_all(&[0x01, 0x00]).await.unwrap();

            let mut req = [0u8; 10];
            server.read_exact(&mut req).await.unwrap();
            assert_eq!(req, [0x05, 0x01, 0x00, 0x01, 10, 0, 0, 5, 0x00, 0x16]);
            server
                .write_all(&[0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0])
                .await
                .unwrap();
        });
        socks5_handshake(&mut client, "10.0.0.5", 22, Some(("alice", "s3cr3t")))
            .await
            .expect("auth socks5 handshake should succeed");
        server_task.await.unwrap();

        // Case 3: auth rejection
        let (mut client, mut server) = tokio::io::duplex(1024);
        let server_task = tokio::spawn(async move {
            let mut g = [0u8; 4];
            server.read_exact(&mut g).await.unwrap();
            server.write_all(&[0x05, 0x02]).await.unwrap();
            let mut buf = [0u8; 9];
            server.read_exact(&mut buf).await.unwrap();
            server.write_all(&[0x01, 0x01]).await.unwrap();
        });
        let err = socks5_handshake(&mut client, "10.0.0.5", 22, Some(("bob", "bad")))
            .await
            .unwrap_err();
        assert!(err.contains("authentication failed"));
        server_task.await.unwrap();
    }

    #[tokio::test]
    async fn http_connect_handshake_succeeds_and_preserves_trailing_ssh_banner() {
        let (mut client, mut server) = tokio::io::duplex(1024);
        let expected_auth = format!("Proxy-Authorization: Basic {}", BASE64.encode(b"alice:pw"));
        let server_task = tokio::spawn(async move {
            let mut buf = vec![0u8; 512];
            let n = server.read(&mut buf).await.unwrap();
            let req = String::from_utf8_lossy(&buf[..n]);
            assert!(req.starts_with("CONNECT 10.0.0.9:22 HTTP/1.1\r\n"));
            assert!(req.contains(&expected_auth));
            // Write HTTP 200 header immediately followed by an SSH server banner.
            server
                .write_all(b"HTTP/1.1 200 Connection Established\r\n\r\nSSH-2.0-OpenSSH_9.6\r\n")
                .await
                .unwrap();
        });

        http_connect_handshake(&mut client, "10.0.0.9", 22, Some(("alice", "pw")))
            .await
            .expect("HTTP CONNECT should succeed");

        let mut banner = vec![0u8; 21];
        client.read_exact(&mut banner).await.unwrap();
        assert_eq!(&banner, b"SSH-2.0-OpenSSH_9.6\r\n");
        server_task.await.unwrap();

        // 407 auth required case
        let (mut client, mut server) = tokio::io::duplex(1024);
        let server_task = tokio::spawn(async move {
            let mut buf = vec![0u8; 512];
            let _ = server.read(&mut buf).await.unwrap();
            server
                .write_all(b"HTTP/1.1 407 Proxy Authentication Required\r\n\r\n")
                .await
                .unwrap();
        });
        let err = http_connect_handshake(&mut client, "10.0.0.9", 22, None)
            .await
            .unwrap_err();
        assert!(err.contains("407"));
        server_task.await.unwrap();
    }

    #[test]
    fn effective_host_for_rule_isolates_proxy_override_session_key() {
        let host = HostEntry {
            id: "custom:db".into(),
            proxy_profile_id: None,
            ..Default::default()
        };
        let rule: PortForwardingRule = serde_json::from_value(serde_json::json!({
            "id": "r1",
            "name": "db-via-proxy",
            "mode": "local",
            "machineId": "custom:db",
            "localHost": "127.0.0.1",
            "localPort": 5432,
            "targetHost": "127.0.0.1",
            "targetPort": 5432,
            "connectionProxyProfileId": "proxy:corp"
        }))
        .unwrap();

        let eff = effective_host_for_rule(&rule, &host);
        assert_eq!(eff.proxy_profile_id.as_deref(), Some("proxy:corp"));
        assert_eq!(eff.id, "custom:db::proxy:proxy:corp");
        assert_eq!(resources::base_host_id(&eff.id), "custom:db");
    }
}
