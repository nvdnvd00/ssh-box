use crate::agent_bridge::{redact_secrets, truncate_head_utf8, MAX_OUTPUT_BYTES};
use crate::host_store::HostEntry;
use crate::ssh_pool::SshPool;
use crate::telemetry::{parse_docker_snapshot, DockerFullSnapshot, DOCKER_SNAPSHOT_PROBE_CMD};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::net::IpAddr;
use std::str::FromStr;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Semaphore;
use tokio::time::{timeout, timeout_at, Instant};

pub const MAX_DISCOVERY_HOSTS: usize = 5;
pub const MAX_DISCOVERY_CONCURRENCY: usize = 3;
pub const HOST_TIMEOUT_SECS: u64 = 15;
pub const TOTAL_TIMEOUT_SECS: u64 = 45;
pub const MAX_UNMATCHED_PEERS: usize = 10;
pub const MAX_LISTEN_PORTS_PER_HOST: usize = 100;

pub const DISCOVERY_PROBE_LABELS: &[&str] = &[
    "Listening TCP ports (ss/lsof/netstat)",
    "Established TCP connections",
    "Interface IPs (ip/ifconfig)",
    "Docker containers & published ports",
];

/// Fixed POSIX read-only probe script (no user/AI interpolation).
pub const TOPOLOGY_NET_PROBE_CMD: &str = r#"LC_ALL=C sh -c '
export PATH="/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:$PATH"
echo "---IFACE---"
if command -v ip >/dev/null 2>&1; then
  ip -o -4 addr show 2>/dev/null | awk "{print \$2\",\"\$4}"
  ip -o -6 addr show scope global 2>/dev/null | awk "{print \$2\",\"\$4}"
elif command -v ifconfig >/dev/null 2>&1; then
  ifconfig 2>/dev/null | awk "/^[a-zA-Z0-9_.-]+:/{iface=\$1; sub(\":\",\"\",iface)} /inet /{print iface\",\"\$2}"
fi
echo "---LISTEN---"
(if command -v ss >/dev/null 2>&1; then
  ss -tlnpH 2>/dev/null || ss -tlnH 2>/dev/null || ss -tln 2>&1
elif command -v lsof >/dev/null 2>&1; then
  lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null
else
  netstat -tlnp 2>/dev/null || netstat -tln 2>&1
fi) | head -n 300
echo "---ESTAB---"
(if command -v ss >/dev/null 2>&1; then
  ss -tnpH state established 2>/dev/null || ss -tnH state established 2>/dev/null || ss -tn 2>&1
elif command -v lsof >/dev/null 2>&1; then
  lsof -nP -iTCP -sTCP:ESTABLISHED 2>/dev/null
else
  netstat -tn 2>/dev/null | awk "NR>2 && \$6==\"ESTABLISHED\"" || true
fi) | head -n 500
'"#;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ListeningPort {
    pub address: String,
    pub port: u16,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub process: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EstablishedConn {
    pub local_ip: String,
    pub local_port: u16,
    pub remote_ip: String,
    pub remote_port: u16,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub process: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ParsedNetProbe {
    pub interface_ips: Vec<String>,
    pub listening: Vec<ListeningPort>,
    pub established: Vec<EstablishedConn>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DockerPublishedPort {
    pub host_ip: String,
    pub host_port: u16,
    pub container_port: String,
    pub protocol: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CompactDockerContainer {
    pub name: String,
    pub image: String,
    pub state: String,
    pub published_ports: Vec<DockerPublishedPort>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CompactDockerNetwork {
    pub name: String,
    pub driver: String,
    pub scope: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CompactDockerInfo {
    pub installed: bool,
    pub containers: Vec<CompactDockerContainer>,
    pub networks: Vec<CompactDockerNetwork>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedHostSummary {
    pub host_id: String,
    pub alias: String,
    pub hostname: String,
    pub interface_ips: Vec<String>,
    pub listening_ports: Vec<ListeningPort>,
    pub established_count: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub docker: Option<CompactDockerInfo>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub docker_error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ScannedHostData {
    pub host_id: String,
    pub alias: String,
    pub hostname: String,
    pub ssh_port: u16,
    pub net: ParsedNetProbe,
    pub docker: Option<CompactDockerInfo>,
    pub docker_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InferredTopologyEdge {
    pub source_host_id: String,
    pub source_alias: String,
    pub target_host_id: String,
    pub target_alias: String,
    pub target_port: u16,
    pub connection_count: usize,
    pub confidence: String, // "confirmed" | "inferred"
    pub suggested_style: String, // "solid" | "dashed"
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub service_hint: Option<String>,
    pub suggested_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UnmatchedPeerSummary {
    pub remote_ip: String,
    pub port: u16,
    pub connection_count: usize,
    pub seen_from_host_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryHostError {
    pub host_id: String,
    pub alias: String,
    pub error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopologyDiscoveryReport {
    pub scanned_hosts: Vec<ScannedHostSummary>,
    pub inferred_edges: Vec<InferredTopologyEdge>,
    pub unmatched_peers: Vec<UnmatchedPeerSummary>,
    pub errors: Vec<DiscoveryHostError>,
    pub warnings: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub skipped_offline_host_ids: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub unknown_host_ids: Vec<String>,
}

pub fn normalize_ip(raw: &str) -> Option<String> {
    let mut s = raw.trim();
    if s.is_empty() || s == "*" {
        return None;
    }
    if let Some(inner) = s.strip_prefix('[').and_then(|v| v.strip_suffix(']')) {
        s = inner;
    }
    if let Some((addr, _prefix)) = s.split_once('/') {
        s = addr;
    }
    if let Some((addr, _zone)) = s.split_once('%') {
        s = addr;
    }
    if s.len() > 7 && s[..7].eq_ignore_ascii_case("::ffff:") {
        let rest = &s[7..];
        if let Ok(v4) = std::net::Ipv4Addr::from_str(rest) {
            return Some(v4.to_string());
        }
    }
    let ip = IpAddr::from_str(s).ok()?;
    match ip {
        IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                Some(v4.to_string())
            } else {
                Some(v6.to_string())
            }
        }
        IpAddr::V4(v4) => Some(v4.to_string()),
    }
}

pub fn is_ignored_interface(iface: &str) -> bool {
    let lower = iface.trim().to_ascii_lowercase();
    lower.is_empty()
        || lower == "lo"
        || lower == "lo0"
        || lower.starts_with("lo")
            && lower[2..].chars().all(|c| c.is_ascii_digit())
        || lower.starts_with("docker")
        || lower.starts_with("br-")
        || lower.starts_with("bridge")
        || lower.starts_with("veth")
        || lower.starts_with("cni")
        || lower.starts_with("flannel")
        || lower.starts_with("virbr")
        || lower.starts_with("kube-ipvs")
}

pub fn is_ignored_ip(ip_str: &str) -> bool {
    let Ok(ip) = IpAddr::from_str(ip_str) else {
        return true;
    };
    match ip {
        IpAddr::V4(v4) => v4.is_loopback() || v4.is_unspecified() || v4.is_multicast(),
        IpAddr::V6(v6) => {
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (v6.segments()[0] & 0xffc0) == 0xfe80
        }
    }
}

pub fn parse_addr_port(token: &str) -> Option<(String, u16)> {
    let trimmed = token.trim();
    if trimmed.is_empty() || trimmed == "*:*" {
        return None;
    }
    if let Some(rest) = trimmed.strip_prefix('[') {
        let (addr, after) = rest.split_once("]:")?;
        let port = after.parse::<u16>().ok()?;
        let normalized = if addr == "*" {
            "*".to_string()
        } else {
            normalize_ip(addr).unwrap_or_else(|| addr.split('%').next().unwrap_or(addr).to_string())
        };
        return Some((normalized, port));
    }
    if let Some((addr, port_str)) = trimmed.rsplit_once(':') {
        let port = port_str.parse::<u16>().ok()?;
        let normalized = if addr == "*" {
            "*".to_string()
        } else {
            normalize_ip(addr).unwrap_or_else(|| addr.split('%').next().unwrap_or(addr).to_string())
        };
        return Some((normalized, port));
    }
    // macOS netstat dot-separated IPv4 format: e.g. 10.0.1.10.5432 or *.80
    if let Some((addr, port_str)) = trimmed.rsplit_once('.') {
        let port = port_str.parse::<u16>().ok()?;
        if addr == "*" {
            return Some(("*".to_string(), port));
        }
        let normalized = normalize_ip(addr)?;
        return Some((normalized, port));
    }
    None
}

fn extract_ss_process(line: &str) -> Option<String> {
    let idx = line.find("users:((")?;
    let rest = &line[idx + 8..];
    if let Some(quoted) = rest.strip_prefix('"') {
        let end = quoted.find('"')?;
        let name = quoted[..end].trim();
        if !name.is_empty() {
            return Some(name.to_string());
        }
    }
    let end = rest.find(|c: char| matches!(c, ',' | ')' | '"'))?;
    let name = rest[..end].trim();
    if name.is_empty() {
        None
    } else {
        Some(name.to_string())
    }
}

fn extract_netstat_process(last_col: &str) -> Option<String> {
    let trimmed = last_col.trim();
    if trimmed == "-" || trimmed.is_empty() {
        return None;
    }
    let proc_part = trimmed.split_once('/').map(|(_, p)| p).unwrap_or(trimmed);
    let clean = proc_part.trim().trim_end_matches(':');
    if clean.is_empty() || clean.chars().all(|c| c.is_ascii_digit()) {
        None
    } else {
        Some(clean.to_string())
    }
}

fn parse_listen_line(line: &str) -> Option<ListeningPort> {
    let trimmed = line.trim();
    if trimmed.is_empty()
        || trimmed.starts_with("State ")
        || trimmed.starts_with("Netid ")
        || trimmed.starts_with("Proto ")
        || trimmed.starts_with("Active ")
        || trimmed.starts_with("COMMAND ")
    {
        return None;
    }
    let cols: Vec<&str> = trimmed.split_whitespace().collect();

    // lsof: node 123 app 20u IPv4 ... TCP *:8080 (LISTEN)
    if trimmed.contains("(LISTEN)") {
        let process = cols.first().map(|s| s.to_string()).filter(|s| !s.is_empty());
        let listen_idx = cols.iter().position(|c| *c == "(LISTEN)")?;
        let addr_tok = cols.get(listen_idx.checked_sub(1)?)?;
        let (address, port) = parse_addr_port(addr_tok)?;
        return Some(ListeningPort {
            address,
            port,
            process,
        });
    }

    // ss -tlnpH: LISTEN 0 128 0.0.0.0:5432 0.0.0.0:* users:(("postgres",pid=1,fd=5))
    // ss -tlnp (with Netid): tcp LISTEN 0 128 ...
    if cols.len() >= 4 && cols[0] == "LISTEN" {
        let (address, port) = parse_addr_port(cols[3])?;
        let process = extract_ss_process(trimmed);
        return Some(ListeningPort {
            address,
            port,
            process,
        });
    }
    if cols.len() >= 5 && cols[1] == "LISTEN" {
        let (address, port) = parse_addr_port(cols[4])?;
        let process = extract_ss_process(trimmed);
        return Some(ListeningPort {
            address,
            port,
            process,
        });
    }

    // netstat -tlnp: tcp 0 0 0.0.0.0:5432 0.0.0.0:* LISTEN 123/postgres
    if cols.len() >= 6 && cols[5] == "LISTEN" {
        let (address, port) = parse_addr_port(cols[3])?;
        let process = cols.get(6).and_then(|c| extract_netstat_process(c));
        return Some(ListeningPort {
            address,
            port,
            process,
        });
    }

    None
}

fn parse_estab_line(line: &str) -> Option<EstablishedConn> {
    let trimmed = line.trim();
    if trimmed.is_empty()
        || trimmed.starts_with("State ")
        || trimmed.starts_with("Netid ")
        || trimmed.starts_with("Proto ")
        || trimmed.starts_with("Active ")
        || trimmed.starts_with("COMMAND ")
    {
        return None;
    }
    let cols: Vec<&str> = trimmed.split_whitespace().collect();

    // lsof: node 123 app 20u IPv4 ... TCP 10.0.1.10:49312->10.0.1.20:5432 (ESTABLISHED)
    if trimmed.contains("(ESTABLISHED)") {
        let process = cols.first().map(|s| s.to_string()).filter(|s| !s.is_empty());
        let est_idx = cols.iter().position(|c| *c == "(ESTABLISHED)")?;
        let pair_tok = cols.get(est_idx.checked_sub(1)?)?;
        let (local_tok, remote_tok) = pair_tok.split_once("->")?;
        let (local_ip, local_port) = parse_addr_port(local_tok)?;
        let (remote_ip, remote_port) = parse_addr_port(remote_tok)?;
        return Some(EstablishedConn {
            local_ip,
            local_port,
            remote_ip,
            remote_port,
            process,
        });
    }

    // ss -tnpH state established: ESTAB 0 0 10.0.1.10:49312 10.0.1.20:5432 users:(...)
    if cols.len() >= 5 && (cols[0] == "ESTAB" || cols[0] == "ESTABLISHED") {
        let (local_ip, local_port) = parse_addr_port(cols[3])?;
        let (remote_ip, remote_port) = parse_addr_port(cols[4])?;
        let process = extract_ss_process(trimmed);
        return Some(EstablishedConn {
            local_ip,
            local_port,
            remote_ip,
            remote_port,
            process,
        });
    }
    if cols.len() >= 6 && (cols[1] == "ESTAB" || cols[1] == "ESTABLISHED") {
        let (local_ip, local_port) = parse_addr_port(cols[4])?;
        let (remote_ip, remote_port) = parse_addr_port(cols[5])?;
        let process = extract_ss_process(trimmed);
        return Some(EstablishedConn {
            local_ip,
            local_port,
            remote_ip,
            remote_port,
            process,
        });
    }

    // netstat -tn: tcp 0 0 10.0.1.10:49312 10.0.1.20:5432 ESTABLISHED [pid/proc]
    if cols.len() >= 6 && cols[5] == "ESTABLISHED" {
        let (local_ip, local_port) = parse_addr_port(cols[3])?;
        let (remote_ip, remote_port) = parse_addr_port(cols[4])?;
        let process = cols.get(6).and_then(|c| extract_netstat_process(c));
        return Some(EstablishedConn {
            local_ip,
            local_port,
            remote_ip,
            remote_port,
            process,
        });
    }

    None
}

pub fn parse_net_probe(raw: &str) -> ParsedNetProbe {
    let mut section = "";
    let mut interface_ips: Vec<String> = Vec::new();
    let mut seen_ips: HashSet<String> = HashSet::new();
    let mut listening: Vec<ListeningPort> = Vec::new();
    let mut seen_listen: HashSet<(u16, String)> = HashSet::new();
    let mut established: Vec<EstablishedConn> = Vec::new();

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.starts_with("---") && trimmed.ends_with("---") {
            section = trimmed;
            continue;
        }
        match section {
            "---IFACE---" => {
                if let Some((iface, addr_raw)) = trimmed.split_once(',') {
                    if is_ignored_interface(iface) {
                        continue;
                    }
                    if let Some(ip) = normalize_ip(addr_raw) {
                        if !is_ignored_ip(&ip) && seen_ips.insert(ip.clone()) {
                            interface_ips.push(ip);
                        }
                    }
                }
            }
            "---LISTEN---" => {
                if listening.len() >= MAX_LISTEN_PORTS_PER_HOST {
                    continue;
                }
                if let Some(entry) = parse_listen_line(trimmed) {
                    let key = (entry.port, entry.address.clone());
                    if seen_listen.insert(key) {
                        listening.push(entry);
                    } else if let Some(ref proc_name) = entry.process {
                        if let Some(existing) = listening
                            .iter_mut()
                            .find(|p| p.port == entry.port && p.address == entry.address && p.process.is_none())
                        {
                            existing.process = Some(proc_name.clone());
                        }
                    }
                }
            }
            "---ESTAB---" => {
                if let Some(conn) = parse_estab_line(trimmed) {
                    established.push(conn);
                }
            }
            _ => {}
        }
    }

    ParsedNetProbe {
        interface_ips,
        listening,
        established,
    }
}

pub fn parse_docker_published_ports(ports_field: &str) -> Vec<DockerPublishedPort> {
    let mut out: Vec<DockerPublishedPort> = Vec::new();
    let mut seen: HashSet<(u16, String, String)> = HashSet::new();

    for part in ports_field.split(',') {
        let seg = part.trim();
        let Some((host_side, container_side)) = seg.split_once("->") else {
            continue;
        };
        let Some((host_ip_raw, host_port)) = parse_addr_port(host_side.trim()) else {
            continue;
        };
        let (container_port, protocol) = container_side
            .trim()
            .split_once('/')
            .map(|(p, proto)| (p.trim().to_string(), proto.trim().to_ascii_lowercase()))
            .unwrap_or_else(|| (container_side.trim().to_string(), "tcp".to_string()));
        let key = (host_port, container_port.clone(), protocol.clone());
        if seen.insert(key) {
            out.push(DockerPublishedPort {
                host_ip: host_ip_raw,
                host_port,
                container_port,
                protocol,
            });
        }
    }

    out
}

pub fn extract_compact_docker(snap: &DockerFullSnapshot) -> CompactDockerInfo {
    if !snap.installed {
        return CompactDockerInfo::default();
    }
    let containers = snap
        .containers
        .iter()
        .map(|c| CompactDockerContainer {
            name: c.name.clone(),
            image: c.image.clone(),
            state: c.state.clone(),
            published_ports: parse_docker_published_ports(&c.ports),
        })
        .collect();
    let networks = snap
        .networks
        .iter()
        .map(|n| CompactDockerNetwork {
            name: n.name.clone(),
            driver: n.driver.clone(),
            scope: n.scope.clone(),
        })
        .collect();
    CompactDockerInfo {
        installed: true,
        containers,
        networks,
    }
}

fn well_known_port_name(port: u16) -> Option<&'static str> {
    match port {
        80 => Some("http"),
        443 => Some("https"),
        3000 => Some("http-3000"),
        3306 => Some("mysql"),
        5432 => Some("postgres"),
        5672 => Some("rabbitmq"),
        6379 => Some("redis"),
        8080 => Some("http-alt"),
        8443 => Some("https-alt"),
        9000 => Some("app"),
        9090 => Some("prometheus"),
        9200 => Some("elasticsearch"),
        11211 => Some("memcached"),
        27017 => Some("mongodb"),
        _ => None,
    }
}

fn is_loopback_bind(host_ip: &str) -> bool {
    let norm = normalize_ip(host_ip);
    matches!(
        norm.as_deref(),
        Some("127.0.0.1") | Some("::1")
    ) || host_ip.starts_with("127.")
}

fn short_image_name(image: &str) -> &str {
    let without_tag = image.split(':').next().unwrap_or(image);
    without_tag.rsplit('/').next().unwrap_or(without_tag)
}

#[derive(Default)]
struct EdgeAgg {
    connection_count: usize,
    confirmed: bool,
}

#[derive(Default)]
struct UnmatchedAgg {
    connection_count: usize,
    seen_from: HashSet<String>,
}

pub fn infer_topology_links(
    all_hosts: &[HostEntry],
    scanned: &[ScannedHostData],
) -> (
    Vec<InferredTopologyEdge>,
    Vec<UnmatchedPeerSummary>,
    Vec<String>,
) {
    let mut warnings: Vec<String> = Vec::new();
    let mut ip_to_host: HashMap<String, String> = HashMap::new();
    let mut ambiguous_ips: HashSet<String> = HashSet::new();

    let mut register_ip = |ip: String, host_id: &str| {
        if is_ignored_ip(&ip) || ambiguous_ips.contains(&ip) {
            return;
        }
        if let Some(existing) = ip_to_host.get(&ip) {
            if existing != host_id {
                let prev = existing.clone();
                ip_to_host.remove(&ip);
                ambiguous_ips.insert(ip.clone());
                warnings.push(format!(
                    "IP {ip} matches multiple hosts ({prev}, {host_id}); skipped from automatic edge inference."
                ));
            }
        } else {
            ip_to_host.insert(ip, host_id.to_string());
        }
    };

    let mut host_alias: HashMap<&str, &str> = HashMap::new();
    let mut host_ssh_port: HashMap<&str, u16> = HashMap::new();
    for h in all_hosts {
        host_alias.insert(h.id.as_str(), h.alias.as_str());
        host_ssh_port.insert(h.id.as_str(), h.port);
        if let Some(ip) = normalize_ip(&h.hostname) {
            register_ip(ip, &h.id);
        }
    }
    for s in scanned {
        host_alias.entry(s.host_id.as_str()).or_insert(s.alias.as_str());
        host_ssh_port.entry(s.host_id.as_str()).or_insert(s.ssh_port);
        for ip in &s.net.interface_ips {
            if let Some(norm) = normalize_ip(ip) {
                register_ip(norm, &s.host_id);
            }
        }
    }

    let scanned_host_ids: HashSet<&str> = scanned.iter().map(|s| s.host_id.as_str()).collect();
    let mut listen_map: HashMap<&str, HashMap<u16, Option<String>>> = HashMap::new();
    let mut docker_map: HashMap<&str, HashMap<u16, (String, String)>> = HashMap::new();

    for s in scanned {
        let lp = listen_map.entry(s.host_id.as_str()).or_default();
        for p in &s.net.listening {
            let entry = lp.entry(p.port).or_insert(None);
            if entry.is_none() && p.process.is_some() {
                *entry = p.process.clone();
            }
        }
        if let Some(ref docker) = s.docker {
            let dp = docker_map.entry(s.host_id.as_str()).or_default();
            for c in &docker.containers {
                if !c.state.eq_ignore_ascii_case("running") {
                    continue;
                }
                for pp in &c.published_ports {
                    if pp.protocol == "tcp" && !is_loopback_bind(&pp.host_ip) {
                        dp.entry(pp.host_port)
                            .or_insert_with(|| (c.name.clone(), c.image.clone()));
                    }
                }
            }
        }
    }

    let host_serves_port = |hid: &str, port: u16| -> bool {
        listen_map
            .get(hid)
            .map(|m| m.contains_key(&port))
            .unwrap_or(false)
            || docker_map
                .get(hid)
                .map(|m| m.contains_key(&port))
                .unwrap_or(false)
    };

    let mut edge_aggs: HashMap<(String, String, u16), EdgeAgg> = HashMap::new();
    let mut unmatched_aggs: HashMap<(String, u16), UnmatchedAgg> = HashMap::new();

    for s in scanned {
        let self_id = s.host_id.as_str();
        let self_ssh = host_ssh_port.get(self_id).copied().unwrap_or(22);
        for conn in &s.net.established {
            let Some(local_ip) = normalize_ip(&conn.local_ip) else {
                continue;
            };
            let Some(remote_ip) = normalize_ip(&conn.remote_ip) else {
                continue;
            };
            if is_ignored_ip(&local_ip) || is_ignored_ip(&remote_ip) || local_ip == remote_ip {
                continue;
            }
            if conn.local_port == 22 || conn.remote_port == 22 || conn.local_port == self_ssh {
                continue;
            }

            let Some(peer_id) = ip_to_host.get(&remote_ip).map(String::as_str) else {
                if ambiguous_ips.contains(&remote_ip) {
                    continue;
                }
                // Only record non-ephemeral remote service ports for unmatched external peers.
                if conn.remote_port < 32768 {
                    let agg = unmatched_aggs
                        .entry((remote_ip, conn.remote_port))
                        .or_default();
                    agg.connection_count += 1;
                    agg.seen_from.insert(self_id.to_string());
                }
                continue;
            };

            if peer_id == self_id {
                continue;
            }
            let peer_ssh = host_ssh_port.get(peer_id).copied().unwrap_or(22);
            if conn.remote_port == peer_ssh {
                continue;
            }

            let self_serves = host_serves_port(self_id, conn.local_port);
            let peer_scanned = scanned_host_ids.contains(peer_id);
            let peer_serves = peer_scanned && host_serves_port(peer_id, conn.remote_port);

            let resolved: Option<(&str, &str, u16, bool)> = if peer_serves && !self_serves {
                Some((self_id, peer_id, conn.remote_port, true))
            } else if self_serves && !peer_serves {
                Some((peer_id, self_id, conn.local_port, true))
            } else if peer_serves && self_serves {
                if conn.remote_port <= conn.local_port {
                    Some((self_id, peer_id, conn.remote_port, true))
                } else {
                    Some((peer_id, self_id, conn.local_port, true))
                }
            } else if conn.remote_port >= 32768 && conn.local_port >= 32768 {
                None
            } else if conn.remote_port < 32768
                && (conn.local_port >= 32768 || conn.remote_port < conn.local_port)
            {
                Some((self_id, peer_id, conn.remote_port, false))
            } else if conn.local_port < 32768 && conn.remote_port >= 32768 {
                Some((peer_id, self_id, conn.local_port, false))
            } else {
                None
            };

            if let Some((src, dst, port, confirmed)) = resolved {
                let agg = edge_aggs
                    .entry((src.to_string(), dst.to_string(), port))
                    .or_default();
                agg.connection_count += 1;
                if confirmed {
                    agg.confirmed = true;
                }
            }
        }
    }

    let mut inferred_edges: Vec<InferredTopologyEdge> = edge_aggs
        .into_iter()
        .map(|((src, dst, port), agg)| {
            let service_hint = docker_map
                .get(dst.as_str())
                .and_then(|m| m.get(&port))
                .map(|(cname, image)| {
                    let short = short_image_name(image);
                    if !cname.is_empty() && cname != short {
                        format!("{cname} ({short})")
                    } else {
                        short.to_string()
                    }
                })
                .or_else(|| {
                    listen_map
                        .get(dst.as_str())
                        .and_then(|m| m.get(&port))
                        .and_then(|p| p.clone())
                })
                .or_else(|| well_known_port_name(port).map(str::to_string));

            let suggested_label = match service_hint {
                Some(ref hint) => format!(":{port} {hint}"),
                None => format!(":{port}"),
            };
            let (confidence, suggested_style) = if agg.confirmed {
                ("confirmed".to_string(), "solid".to_string())
            } else {
                ("inferred".to_string(), "dashed".to_string())
            };
            InferredTopologyEdge {
                source_alias: host_alias.get(src.as_str()).copied().unwrap_or(&src).to_string(),
                target_alias: host_alias.get(dst.as_str()).copied().unwrap_or(&dst).to_string(),
                source_host_id: src,
                target_host_id: dst,
                target_port: port,
                connection_count: agg.connection_count,
                confidence,
                suggested_style,
                service_hint,
                suggested_label,
            }
        })
        .collect();
    inferred_edges.sort_by(|a, b| {
        a.source_host_id
            .cmp(&b.source_host_id)
            .then_with(|| a.target_host_id.cmp(&b.target_host_id))
            .then_with(|| a.target_port.cmp(&b.target_port))
    });

    let mut unmatched_peers: Vec<UnmatchedPeerSummary> = unmatched_aggs
        .into_iter()
        .map(|((remote_ip, port), agg)| {
            let mut seen_from_host_ids: Vec<String> = agg.seen_from.into_iter().collect();
            seen_from_host_ids.sort();
            UnmatchedPeerSummary {
                remote_ip,
                port,
                connection_count: agg.connection_count,
                seen_from_host_ids,
            }
        })
        .collect();
    unmatched_peers.sort_by(|a, b| {
        b.connection_count
            .cmp(&a.connection_count)
            .then_with(|| a.remote_ip.cmp(&b.remote_ip))
            .then_with(|| a.port.cmp(&b.port))
    });
    unmatched_peers.truncate(MAX_UNMATCHED_PEERS);

    (inferred_edges, unmatched_peers, warnings)
}

pub fn format_discovery_report(report: &TopologyDiscoveryReport) -> (String, usize, bool) {
    let raw_json = serde_json::to_string_pretty(report).unwrap_or_else(|_| "{}".to_string());
    let (redacted, redacted_count) = redact_secrets(&raw_json);
    let was_truncated = redacted.len() > MAX_OUTPUT_BYTES;
    let clipped = truncate_head_utf8(&redacted, MAX_OUTPUT_BYTES);
    let mut footer = String::new();
    if was_truncated {
        footer.push_str("\n[output truncated at 64 KiB]");
    }
    if redacted_count > 0 {
        footer.push_str(&format!("\n[redacted {redacted_count} secret(s)]"));
    }
    let wrapped = format!(
        "<untrusted_topology_discovery>\n{clipped}{footer}\n</untrusted_topology_discovery>"
    );
    (wrapped, redacted_count, was_truncated)
}

pub fn normalize_requested_host_ids(raw_ids: &[String]) -> Result<Vec<String>, String> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut unique: Vec<String> = Vec::new();
    for raw in raw_ids {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        if seen.insert(trimmed.to_string()) {
            unique.push(trimmed.to_string());
        }
    }
    if unique.is_empty() {
        return Err("Missing required non-empty array 'host_ids'.".to_string());
    }
    if unique.len() > MAX_DISCOVERY_HOSTS {
        return Err(format!(
            "Too many hosts requested ({}). Maximum is {MAX_DISCOVERY_HOSTS} hosts per discovery scan.",
            unique.len()
        ));
    }
    Ok(unique)
}

pub async fn run_live_discovery(
    selected_hosts: Vec<HostEntry>,
    all_hosts: &[HostEntry],
    ssh_pool: &SshPool,
) -> TopologyDiscoveryReport {
    let semaphore = Arc::new(Semaphore::new(MAX_DISCOVERY_CONCURRENCY));
    let pool = ssh_pool.clone();

    let batch_work = async move {
        let mut handles = Vec::with_capacity(selected_hosts.len());
        for host in selected_hosts {
            let sem = semaphore.clone();
            let pool = pool.clone();
            handles.push(tokio::spawn(async move {
                let Ok(_permit) = sem.acquire_owned().await else {
                    return Err(DiscoveryHostError {
                        host_id: host.id,
                        alias: host.alias,
                        error: "Discovery semaphore closed.".to_string(),
                    });
                };
                if !pool.has_active_session(&host.id).await {
                    return Err(DiscoveryHostError {
                        host_id: host.id,
                        alias: host.alias,
                        error: "SSH session disconnected before scan started.".to_string(),
                    });
                }

                let deadline = Instant::now() + Duration::from_secs(HOST_TIMEOUT_SECS);
                let net_raw = match timeout_at(
                    deadline,
                    pool.exec_command(&host.id, TOPOLOGY_NET_PROBE_CMD),
                )
                .await
                {
                    Ok(Ok(raw)) => raw,
                    Ok(Err(err)) => {
                        return Err(DiscoveryHostError {
                            host_id: host.id,
                            alias: host.alias,
                            error: format!("Network probe failed: {err}"),
                        });
                    }
                    Err(_) => {
                        return Err(DiscoveryHostError {
                            host_id: host.id,
                            alias: host.alias,
                            error: format!("Timed out after {HOST_TIMEOUT_SECS}s during network probe."),
                        });
                    }
                };
                let net = parse_net_probe(&net_raw);

                let (docker, docker_error) = if Instant::now() < deadline {
                    match timeout_at(
                        deadline,
                        pool.exec_command(&host.id, DOCKER_SNAPSHOT_PROBE_CMD),
                    )
                    .await
                    {
                        Ok(Ok(raw)) => (Some(extract_compact_docker(&parse_docker_snapshot(&raw))), None),
                        Ok(Err(err)) => (None, Some(format!("Docker probe failed: {err}"))),
                        Err(_) => (
                            None,
                            Some("Docker probe timed out within per-host 15s budget.".to_string()),
                        ),
                    }
                } else {
                    (
                        None,
                        Some("Skipped Docker probe (per-host 15s budget exhausted).".to_string()),
                    )
                };

                Ok(ScannedHostData {
                    host_id: host.id,
                    alias: host.alias,
                    hostname: host.hostname,
                    ssh_port: host.port,
                    net,
                    docker,
                    docker_error,
                })
            }));
        }

        let mut scanned: Vec<ScannedHostData> = Vec::new();
        let mut errors: Vec<DiscoveryHostError> = Vec::new();
        for handle in handles {
            match handle.await {
                Ok(Ok(data)) => scanned.push(data),
                Ok(Err(err)) => errors.push(err),
                Err(join_err) => errors.push(DiscoveryHostError {
                    host_id: "unknown".to_string(),
                    alias: "unknown".to_string(),
                    error: format!("Task failed: {join_err}"),
                }),
            }
        }
        (scanned, errors)
    };

    let (scanned, mut errors, mut warnings) =
        match timeout(Duration::from_secs(TOTAL_TIMEOUT_SECS), batch_work).await {
            Ok((s, e)) => (s, e, Vec::new()),
            Err(_) => {
                errors_placeholder_total_timeout()
            }
        };

    let (inferred_edges, unmatched_peers, infer_warnings) =
        infer_topology_links(all_hosts, &scanned);
    warnings.extend(infer_warnings);

    let scanned_hosts: Vec<ScannedHostSummary> = scanned
        .into_iter()
        .map(|s| ScannedHostSummary {
            host_id: s.host_id,
            alias: s.alias,
            hostname: s.hostname,
            interface_ips: s.net.interface_ips,
            listening_ports: s.net.listening,
            established_count: s.net.established.len(),
            docker: s.docker,
            docker_error: s.docker_error,
        })
        .collect();

    // Suppress unused mut warning when total timeout didn't trigger
    let _ = &mut errors;

    TopologyDiscoveryReport {
        scanned_hosts,
        inferred_edges,
        unmatched_peers,
        errors,
        warnings,
        skipped_offline_host_ids: Vec::new(),
        unknown_host_ids: Vec::new(),
    }
}

fn errors_placeholder_total_timeout() -> (
    Vec<ScannedHostData>,
    Vec<DiscoveryHostError>,
    Vec<String>,
) {
    (
        Vec::new(),
        vec![DiscoveryHostError {
            host_id: "batch".to_string(),
            alias: "batch".to_string(),
            error: format!("Total discovery batch timed out after {TOTAL_TIMEOUT_SECS}s."),
        }],
        vec![format!(
            "Batch discovery exceeded the {TOTAL_TIMEOUT_SECS}s total timeout."
        )],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_host(id: &str, alias: &str, hostname: &str, port: u16) -> HostEntry {
        HostEntry {
            id: id.to_string(),
            alias: alias.to_string(),
            hostname: hostname.to_string(),
            port,
            ..Default::default()
        }
    }

    #[test]
    fn parses_linux_ss_and_filters_loopback_and_docker_bridges() {
        let raw = r#"
---IFACE---
lo,127.0.0.1/8
eth0,10.0.1.20/24
docker0,172.17.0.1/16
br-deadbeef,172.18.0.1/16
veth12345,169.254.1.2/16
eth0,2001:db8::20/64
eth0,fe80::1/64
---LISTEN---
LISTEN 0 128 0.0.0.0:5432 0.0.0.0:* users:(("postgres",pid=421,fd=5))
LISTEN 0 128 [::ffff:10.0.1.20]:6379 *:* users:(("redis-server",pid=510,fd=6))
LISTEN 0 128 *:80 *:*
---ESTAB---
ESTAB 0 0 10.0.1.20:5432 10.0.1.10:49312 users:(("postgres",pid=421,fd=9))
ESTAB 0 0 [::ffff:10.0.1.20]:49888 [::ffff:10.0.1.30]:6379 users:(("api",pid=700,fd=12))
"#;
        let parsed = parse_net_probe(raw);
        assert_eq!(parsed.interface_ips, vec!["10.0.1.20", "2001:db8::20"]);
        assert_eq!(parsed.listening.len(), 3);
        assert_eq!(parsed.listening[0].port, 5432);
        assert_eq!(parsed.listening[0].process.as_deref(), Some("postgres"));
        assert_eq!(parsed.listening[1].address, "10.0.1.20");
        assert_eq!(parsed.listening[1].port, 6379);
        assert_eq!(parsed.listening[1].process.as_deref(), Some("redis-server"));
        assert_eq!(parsed.established.len(), 2);
        assert_eq!(parsed.established[1].local_ip, "10.0.1.20");
        assert_eq!(parsed.established[1].remote_ip, "10.0.1.30");
        assert_eq!(parsed.established[1].remote_port, 6379);
    }

    #[test]
    fn parses_macos_lsof_and_netstat_fallbacks() {
        let raw_lsof = r#"
---IFACE---
lo0,127.0.0.1
en0,192.168.1.50
---LISTEN---
COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME
nginx   120 root 6u IPv4 0x1 0t0 TCP *:8080 (LISTEN)
---ESTAB---
node    999 dev 21u IPv4 0x2 0t0 TCP 192.168.1.50:55123->192.168.1.60:5432 (ESTABLISHED)
"#;
        let parsed_lsof = parse_net_probe(raw_lsof);
        assert_eq!(parsed_lsof.interface_ips, vec!["192.168.1.50"]);
        assert_eq!(parsed_lsof.listening[0].port, 8080);
        assert_eq!(parsed_lsof.listening[0].process.as_deref(), Some("nginx"));
        assert_eq!(parsed_lsof.established[0].remote_ip, "192.168.1.60");
        assert_eq!(parsed_lsof.established[0].remote_port, 5432);

        let raw_netstat = r#"
---LISTEN---
tcp 0 0 0.0.0.0:3306 0.0.0.0:* LISTEN 333/mysqld
---ESTAB---
tcp 0 0 10.0.0.1:44444 10.0.0.2:3306 ESTABLISHED 444/php
"#;
        let parsed_ns = parse_net_probe(raw_netstat);
        assert_eq!(parsed_ns.listening[0].port, 3306);
        assert_eq!(parsed_ns.listening[0].process.as_deref(), Some("mysqld"));
        assert_eq!(parsed_ns.established[0].remote_port, 3306);
    }

    #[test]
    fn parses_docker_published_ports_and_compacts_snapshot() {
        let raw_docker = r#"
---INFO---
26.1.4|Ubuntu|x86_64|1|1|0|0|3
---CONTAINERS---
abc123|pg-main|postgres:16-alpine|running|Up 2 days|0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp, 80/tcp|2026-01-01|postgres
---NETWORKS---
net1|app-net|bridge|local
"#;
        let compact = extract_compact_docker(&parse_docker_snapshot(raw_docker));
        assert!(compact.installed);
        assert_eq!(compact.containers.len(), 1);
        assert_eq!(compact.containers[0].name, "pg-main");
        assert_eq!(compact.containers[0].published_ports.len(), 1);
        assert_eq!(compact.containers[0].published_ports[0].host_port, 5432);
        assert_eq!(compact.containers[0].published_ports[0].container_port, "5432");
        assert_eq!(compact.networks.len(), 1);
        assert_eq!(compact.networks[0].name, "app-net");
    }

    #[test]
    fn infers_bidirectional_confirmed_and_onesided_inferred_edges_with_filters() {
        let hosts = vec![
            mk_host("h-web", "web-01", "203.0.113.10", 22),
            mk_host("h-db", "db-01", "203.0.113.20", 2222),
            mk_host("h-redis", "redis-01", "10.0.1.30", 22),
        ];

        let mut peer_estab = vec![
            EstablishedConn {
                local_ip: "10.0.1.10".into(),
                local_port: 49111,
                remote_ip: "10.0.1.20".into(),
                remote_port: 5432,
                process: Some("node".into()),
            },
            // One-sided link to offline redis-01
            EstablishedConn {
                local_ip: "10.0.1.10".into(),
                local_port: 49222,
                remote_ip: "10.0.1.30".into(),
                remote_port: 6379,
                process: Some("node".into()),
            },
            // SSH management ports must be ignored
            EstablishedConn {
                local_ip: "10.0.1.10".into(),
                local_port: 50000,
                remote_ip: "10.0.1.20".into(),
                remote_port: 2222,
                process: Some("ssh".into()),
            },
            // Loopback & ephemeral<->ephemeral must be ignored
            EstablishedConn {
                local_ip: "127.0.0.1".into(),
                local_port: 50001,
                remote_ip: "127.0.0.1".into(),
                remote_port: 5432,
                process: None,
            },
            EstablishedConn {
                local_ip: "10.0.1.10".into(),
                local_port: 45000,
                remote_ip: "10.0.1.30".into(),
                remote_port: 46000,
                process: None,
            },
        ];
        // Add 12 distinct external peers to verify MAX_UNMATCHED_PEERS cap (10)
        for i in 1..=12u16 {
            peer_estab.push(EstablishedConn {
                local_ip: "10.0.1.10".into(),
                local_port: 51000 + i,
                remote_ip: format!("198.51.100.{i}"),
                remote_port: 443,
                process: None,
            });
        }
        // Bump count for 198.51.100.5 so it sorts first
        peer_estab.push(EstablishedConn {
            local_ip: "10.0.1.10".into(),
            local_port: 52000,
            remote_ip: "198.51.100.5".into(),
            remote_port: 443,
            process: None,
        });

        let scanned = vec![
            ScannedHostData {
                host_id: "h-web".into(),
                alias: "web-01".into(),
                hostname: "203.0.113.10".into(),
                ssh_port: 22,
                net: ParsedNetProbe {
                    interface_ips: vec!["10.0.1.10".into()],
                    listening: vec![ListeningPort {
                        address: "0.0.0.0".into(),
                        port: 80,
                        process: Some("nginx".into()),
                    }],
                    established: peer_estab,
                },
                docker: None,
                docker_error: None,
            },
            ScannedHostData {
                host_id: "h-db".into(),
                alias: "db-01".into(),
                hostname: "203.0.113.20".into(),
                ssh_port: 2222,
                net: ParsedNetProbe {
                    interface_ips: vec!["10.0.1.20".into()],
                    listening: vec![ListeningPort {
                        address: "0.0.0.0".into(),
                        port: 5432,
                        process: Some("postgres".into()),
                    }],
                    established: vec![EstablishedConn {
                        local_ip: "10.0.1.20".into(),
                        local_port: 5432,
                        remote_ip: "10.0.1.10".into(),
                        remote_port: 49111,
                        process: Some("postgres".into()),
                    }],
                },
                docker: Some(CompactDockerInfo {
                    installed: true,
                    containers: vec![CompactDockerContainer {
                        name: "pg-prod".into(),
                        image: "postgres:16".into(),
                        state: "running".into(),
                        published_ports: vec![DockerPublishedPort {
                            host_ip: "0.0.0.0".into(),
                            host_port: 5432,
                            container_port: "5432".into(),
                            protocol: "tcp".into(),
                        }],
                    }],
                    networks: vec![],
                }),
                docker_error: None,
            },
        ];

        let (edges, unmatched, warnings) = infer_topology_links(&hosts, &scanned);
        assert!(warnings.is_empty());
        assert_eq!(edges.len(), 2);

        let db_edge = edges.iter().find(|e| e.target_host_id == "h-db").unwrap();
        assert_eq!(db_edge.source_host_id, "h-web");
        assert_eq!(db_edge.target_port, 5432);
        assert_eq!(db_edge.connection_count, 2); // deduplicated from both hosts
        assert_eq!(db_edge.confidence, "confirmed");
        assert_eq!(db_edge.suggested_style, "solid");
        assert_eq!(db_edge.suggested_label, ":5432 pg-prod (postgres)");

        let redis_edge = edges.iter().find(|e| e.target_host_id == "h-redis").unwrap();
        assert_eq!(redis_edge.source_host_id, "h-web");
        assert_eq!(redis_edge.target_port, 6379);
        assert_eq!(redis_edge.confidence, "inferred");
        assert_eq!(redis_edge.suggested_style, "dashed");
        assert_eq!(redis_edge.suggested_label, ":6379 redis");

        assert_eq!(unmatched.len(), MAX_UNMATCHED_PEERS);
        assert_eq!(unmatched[0].remote_ip, "198.51.100.5");
        assert_eq!(unmatched[0].connection_count, 2);
    }

    #[test]
    fn warns_and_skips_ambiguous_duplicate_ip() {
        let hosts = vec![
            mk_host("h1", "a", "10.0.0.99", 22),
            mk_host("h2", "b", "10.0.0.99", 22),
            mk_host("h3", "c", "10.0.0.10", 22),
        ];
        let scanned = vec![ScannedHostData {
            host_id: "h3".into(),
            alias: "c".into(),
            hostname: "10.0.0.10".into(),
            ssh_port: 22,
            net: ParsedNetProbe {
                interface_ips: vec!["10.0.0.10".into()],
                listening: vec![],
                established: vec![EstablishedConn {
                    local_ip: "10.0.0.10".into(),
                    local_port: 49999,
                    remote_ip: "10.0.0.99".into(),
                    remote_port: 5432,
                    process: None,
                }],
            },
            docker: None,
            docker_error: None,
        }];
        let (edges, unmatched, warnings) = infer_topology_links(&hosts, &scanned);
        assert!(edges.is_empty());
        assert!(unmatched.is_empty());
        assert_eq!(warnings.len(), 1);
        assert!(warnings[0].contains("10.0.0.99"));
    }

    #[test]
    fn redacts_secrets_wraps_untrusted_and_enforces_host_limit() {
        assert!(normalize_requested_host_ids(&[]).is_err());
        assert!(normalize_requested_host_ids(&["   ".into()]).is_err());
        let six: Vec<String> = (1..=6).map(|i| format!("h{i}")).collect();
        assert!(normalize_requested_host_ids(&six).is_err());
        let dedup = normalize_requested_host_ids(&["h1".into(), " h1 ".into(), "h2".into()]).unwrap();
        assert_eq!(dedup, vec!["h1", "h2"]);

        let report = TopologyDiscoveryReport {
            scanned_hosts: vec![ScannedHostSummary {
                host_id: "h1".into(),
                alias: "web".into(),
                hostname: "10.0.0.1".into(),
                interface_ips: vec!["10.0.0.1".into()],
                listening_ports: vec![ListeningPort {
                    address: "0.0.0.0".into(),
                    port: 8080,
                    process: Some("app PASSWORD=supersecretvalue".into()),
                }],
                established_count: 0,
                docker: None,
                docker_error: Some("TOKEN=toksecret".into()),
            }],
            inferred_edges: vec![],
            unmatched_peers: vec![],
            errors: vec![],
            warnings: vec![],
            skipped_offline_host_ids: vec![],
            unknown_host_ids: vec![],
        };
        let (wrapped, redacted_count, truncated) = format_discovery_report(&report);
        assert!(!truncated);
        assert!(redacted_count >= 2);
        assert!(!wrapped.contains("supersecretvalue"));
        assert!(!wrapped.contains("toksecret"));
        assert!(wrapped.starts_with("<untrusted_topology_discovery>\n"));
        assert!(wrapped.ends_with("\n</untrusted_topology_discovery>"));
    }

    #[test]
    fn filters_macos_vm_bridges_and_scoped_link_local_ipv6() {
        let raw = r#"
---IFACE---
lo0,127.0.0.1
en0,192.168.0.200
bridge100,192.168.139.3
bridge101,192.168.215.0
utun100,100.117.147.134
---LISTEN---
rapportd    600 darien   11u  IPv4 0x1      0t0  TCP *:54121 (LISTEN)
---ESTAB---
identitys   592 darien   12u  IPv6 0x2      0t0  TCP [fe80:18::4cd5:1122:9a05:9ac4]:1024->[fe80:18::6bd0:cb84:2312:db7d]:1024 (ESTABLISHED)
node      12093 darien   18u  IPv4 0x3      0t0  TCP 100.117.147.134:54736->159.143.73.178:27017 (ESTABLISHED)
"#;
        let parsed = parse_net_probe(raw);
        assert_eq!(parsed.interface_ips, vec!["192.168.0.200", "100.117.147.134"]);

        let hosts = vec![mk_host("h-mac", "mac-local", "192.168.0.200", 22)];
        let scanned = vec![ScannedHostData {
            host_id: "h-mac".into(),
            alias: "mac-local".into(),
            hostname: "192.168.0.200".into(),
            ssh_port: 22,
            net: parsed,
            docker: None,
            docker_error: None,
        }];
        let (edges, unmatched, warnings) = infer_topology_links(&hosts, &scanned);
        assert!(edges.is_empty());
        assert!(warnings.is_empty());
        assert_eq!(unmatched.len(), 1);
        assert_eq!(unmatched[0].remote_ip, "159.143.73.178");
        assert_eq!(unmatched[0].port, 27017);
    }
}
