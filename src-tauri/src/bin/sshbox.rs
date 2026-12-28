use serde_json::{json, Value};
use ssh_box_lib::agent_bridge::{redact_secrets, CommandRisk};
use ssh_box_lib::cli_core::{self, CliPolicy};
use ssh_box_lib::cli_mcp;
use ssh_box_lib::host_store::{self, HostEntry, HostSource};
use ssh_box_lib::sftp;
use ssh_box_lib::ssh_pool::SshPool;
use ssh_box_lib::workspace_store;
use std::io::Read;

const HELP_TEXT: &str = "\
sshbox - Standalone CLI & MCP server for SSH Box (works even when the GUI is closed)

USAGE:
  sshbox [GLOBAL OPTIONS] <COMMAND> [SUBCOMMAND] [ARGS]

GLOBAL OPTIONS:
  --json                 Output structured JSON (errors go to stderr as JSON)
  -w, --workspace <ws>   Scope host lookup/actions to workspace id or name (default: all)
  --policy <mode>        Override policy: read-only | standard | full
  --allow-prod           Confirm mutating commands on production hosts (standard policy)
  -y, --yes              Confirm high-risk or destructive operations
  --raw                  Disable secret redaction on exec / sftp cat output
  -h, --help             Show this help message
  -V, --version          Show version

COMMANDS:
  status                                  Show CLI status, data dir, policy, counts
  workspaces list                         List all workspaces
  workspaces active [id|name]             Show or switch the active workspace
  hosts list [--group G] [--tag T] [--query Q]
                                          List hosts across all workspaces
  hosts get <host>                        Show host metadata and note (no secrets)
  hosts add --alias A --host H [--user U] [--port P] [--group G] [--tag T]...
            [--remark R] [--note N] [--password-stdin]
                                          Add a custom host
  hosts update <host> [--alias A] [--host H] [--user U] [--port P]
               [--group G] [--remark R] [--note N]
                                          Update an existing custom host
  hosts note <host> [--set TEXT | --stdin]
                                          Read or update a host's markdown note
  hosts delete <host> --yes               Delete a custom host
  hosts test <host>                       Test SSH connectivity and auth
  exec <host> [--timeout SECS] [--] <cmd...>
                                          Execute a remote command over SSH
  sftp ls <host> [path]                   List remote directory contents
  sftp cat <host> <remote-path>           Read a remote UTF-8 text file (max 2 MB)
  sftp write <host> <remote-path> [--content TEXT | --stdin]
                                          Write a remote UTF-8 text file
  sftp get <host> <remote-path> <local-dir>
                                          Download remote file/dir into <local-dir>
  sftp put <host> <local-path> <remote-dir>
                                          Upload local file/dir into <remote-dir>
  sftp mkdir <host> <remote-path>         Create a remote directory
  sftp mv <host> <old-path> <new-path>    Rename or move a remote file/dir
  sftp rm <host> <remote-path> --yes      Delete a remote file/dir
  sftp chmod <host> <mode> <remote-path>  Change octal permissions (e.g. 0644, 755)
  audit [--limit N]                       Show recent CLI/AI audit log entries
  mcp                                     Start standalone stdio MCP server (JSON-RPC 2.0)
";

#[derive(Default)]
struct GlobalOpts {
    json: bool,
    workspace: Option<String>,
    policy: Option<String>,
    allow_prod: bool,
    yes: bool,
    raw: bool,
    help: bool,
    version: bool,
}

fn parse_global_opts(raw_args: Vec<String>) -> Result<(GlobalOpts, Vec<String>), String> {
    let mut opts = GlobalOpts::default();
    let mut rest = Vec::new();
    let mut after_double_dash = false;
    let mut i = 0;
    while i < raw_args.len() {
        let arg = &raw_args[i];
        if after_double_dash {
            rest.push(arg.clone());
            i += 1;
            continue;
        }
        if arg == "--" {
            after_double_dash = true;
            rest.push(arg.clone());
            i += 1;
            continue;
        }
        match arg.as_str() {
            "--json" => opts.json = true,
            "--allow-prod" => opts.allow_prod = true,
            "-y" | "--yes" => opts.yes = true,
            "--raw" => opts.raw = true,
            "-h" | "--help" => opts.help = true,
            "-V" | "--version" => opts.version = true,
            "-w" | "--workspace" => {
                i += 1;
                let val = raw_args
                    .get(i)
                    .ok_or_else(|| format!("Option '{arg}' requires a value"))?;
                opts.workspace = Some(val.clone());
            }
            "--policy" => {
                i += 1;
                let val = raw_args
                    .get(i)
                    .ok_or_else(|| "Option '--policy' requires a value".to_string())?;
                opts.policy = Some(val.clone());
            }
            other if other.starts_with("--workspace=") => {
                opts.workspace = Some(other["--workspace=".len()..].to_string());
            }
            other if other.starts_with("--policy=") => {
                opts.policy = Some(other["--policy=".len()..].to_string());
            }
            _ => rest.push(arg.clone()),
        }
        i += 1;
    }
    Ok((opts, rest))
}

fn read_stdin_string() -> Result<String, String> {
    let mut buf = String::new();
    std::io::stdin()
        .read_to_string(&mut buf)
        .map_err(|e| format!("Failed reading stdin: {e}"))?;
    Ok(buf)
}

fn take_opt_value(args: &[String], i: &mut usize, flag: &str) -> Result<String, String> {
    *i += 1;
    args.get(*i)
        .cloned()
        .ok_or_else(|| format!("Option '{flag}' requires a value"))
}

fn print_json(value: &Value) {
    println!(
        "{}",
        serde_json::to_string_pretty(value).unwrap_or_else(|_| value.to_string())
    );
}

fn print_host_table(hosts: &[HostEntry]) {
    if hosts.is_empty() {
        println!("No hosts found.");
        return;
    }
    println!(
        "{:<14} {:<22} {:<24} {:<16} {}",
        "WORKSPACE", "ALIAS", "ENDPOINT", "GROUP", "TAGS"
    );
    for h in hosts {
        let tags = if h.tags.is_empty() {
            "-".to_string()
        } else {
            h.tags.join(",")
        };
        let group = if h.group.is_empty() { "-" } else { &h.group };
        println!(
            "{:<14} {:<22} {:<24} {:<16} {}",
            h.workspace_id,
            h.alias,
            format!("{}@{}:{}", h.user, h.hostname, h.port),
            group,
            tags
        );
    }
}

async fn run(args: Vec<String>) -> Result<(), (String, bool)> {
    let (opts, rest) = parse_global_opts(args).map_err(|e| (e, false))?;
    if opts.version {
        if opts.json {
            print_json(&json!({ "name": "sshbox", "version": env!("CARGO_PKG_VERSION") }));
        } else {
            println!("sshbox {}", env!("CARGO_PKG_VERSION"));
        }
        return Ok(());
    }
    if opts.help || rest.is_empty() {
        print!("{HELP_TEXT}");
        return Ok(());
    }

    cli_core::init_cli_runtime();
    let policy = cli_core::resolve_policy(opts.policy.as_deref()).map_err(|e| (e, opts.json))?;

    dispatch(rest, &opts, policy)
        .await
        .map_err(|e| (e, opts.json))
}

async fn dispatch(args: Vec<String>, opts: &GlobalOpts, policy: CliPolicy) -> Result<(), String> {
    let cmd = args[0].as_str();
    let sub = args.get(1).map(String::as_str).unwrap_or("");
    let ws_filter = opts.workspace.as_deref();

    match cmd {
        "status" => {
            let ws_store = workspace_store::load_workspaces();
            let hosts = host_store::load_all_hosts();
            let data_dir = host_store::app_config_dir();
            if opts.json {
                print_json(&json!({
                    "version": env!("CARGO_PKG_VERSION"),
                    "dataDir": data_dir.to_string_lossy(),
                    "policy": policy.as_str(),
                    "workspaceFilter": ws_filter,
                    "activeWorkspaceId": ws_store.active_workspace_id,
                    "workspaceCount": ws_store.workspaces.len(),
                    "hostCount": hosts.len(),
                }));
            } else {
                println!("sshbox {}", env!("CARGO_PKG_VERSION"));
                println!("Data dir:         {}", data_dir.display());
                println!("Policy:           {}", policy.as_str());
                println!("Active workspace: {}", ws_store.active_workspace_id);
                println!("Workspaces:       {}", ws_store.workspaces.len());
                println!("Hosts:            {}", hosts.len());
            }
            Ok(())
        }
        "workspaces" => handle_workspaces(sub, &args[args.len().min(2)..], opts, policy),
        "hosts" => handle_hosts(sub, &args[args.len().min(2)..], opts, policy).await,
        "exec" => handle_exec(&args[1..], opts, policy).await,
        "sftp" => handle_sftp(sub, &args[args.len().min(2)..], opts, policy).await,
        "audit" => handle_audit(&args[1..], opts),
        "mcp" => cli_mcp::run_stdio_mcp(policy, opts.workspace.clone()).await,
        other => Err(format!(
            "Unknown command '{other}'. Run 'sshbox --help' for usage."
        )),
    }
}

fn handle_workspaces(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    match sub {
        "" | "list" => {
            let ws_store = workspace_store::load_workspaces();
            if opts.json {
                let list: Vec<Value> = ws_store
                    .workspaces
                    .iter()
                    .map(|w| {
                        json!({
                            "id": w.id,
                            "name": w.name,
                            "active": w.id == ws_store.active_workspace_id,
                            "readOnly": workspace_store::is_workspace_read_only(&ws_store, &w.id),
                            "sync": w.sync,
                        })
                    })
                    .collect();
                print_json(&json!({ "workspaces": list }));
            } else {
                println!("{:<18} {:<24} {:<8} {}", "ID", "NAME", "ACTIVE", "READ-ONLY");
                for w in &ws_store.workspaces {
                    let active = if w.id == ws_store.active_workspace_id {
                        "yes"
                    } else {
                        "no"
                    };
                    let ro = if workspace_store::is_workspace_read_only(&ws_store, &w.id) {
                        "yes"
                    } else {
                        "no"
                    };
                    println!("{:<18} {:<24} {:<8} {}", w.id, w.name, active, ro);
                }
            }
            Ok(())
        }
        "active" => {
            if let Some(target) = rest.first() {
                if policy == CliPolicy::ReadOnly {
                    return Err(
                        "Refused by CLI policy 'read-only': cannot change active workspace."
                            .to_string(),
                    );
                }
                let ws_id = cli_core::resolve_workspace_id(target)?;
                let mut ws_store = workspace_store::load_workspaces();
                ws_store.active_workspace_id = ws_id.clone();
                workspace_store::save_workspaces_at(
                    &workspace_store::default_workspaces_path(),
                    &ws_store,
                )?;
                if opts.json {
                    print_json(&json!({ "activeWorkspaceId": ws_id }));
                } else {
                    println!("Active workspace set to {ws_id}");
                }
            } else {
                let ws_store = workspace_store::load_workspaces();
                if opts.json {
                    print_json(&json!({ "activeWorkspaceId": ws_store.active_workspace_id }));
                } else {
                    println!("{}", ws_store.active_workspace_id);
                }
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown workspaces subcommand '{other}'. Expected: list, active"
        )),
    }
}

async fn handle_hosts(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws_filter = opts.workspace.as_deref();
    match sub {
        "" | "list" => {
            let mut group = None;
            let mut tag = None;
            let mut query = None;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--group" => group = Some(take_opt_value(rest, &mut i, "--group")?),
                    "--tag" => tag = Some(take_opt_value(rest, &mut i, "--tag")?),
                    "--query" => query = Some(take_opt_value(rest, &mut i, "--query")?),
                    other => return Err(format!("Unknown flag '{other}' for 'hosts list'")),
                }
                i += 1;
            }
            let hosts = cli_core::filter_hosts(
                ws_filter,
                group.as_deref(),
                tag.as_deref(),
                query.as_deref(),
            )?;
            if opts.json {
                let list: Vec<Value> = hosts.iter().map(cli_core::host_to_safe_json).collect();
                print_json(&json!({ "hosts": list }));
            } else {
                print_host_table(&hosts);
            }
            Ok(())
        }
        "get" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox hosts get <host>".to_string())?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            if opts.json {
                print_json(&cli_core::host_to_safe_json(&host));
            } else {
                println!("ID:        {}", host.id);
                println!("Workspace: {}", host.workspace_id);
                println!("Alias:     {}", host.alias);
                println!("Endpoint:  {}@{}:{}", host.user, host.hostname, host.port);
                println!("Group:     {}", host.group);
                println!("Tags:      {}", host.tags.join(", "));
                if !host.remark.is_empty() {
                    println!("Remark:    {}", host.remark);
                }
                if !host.note.is_empty() {
                    println!("Note:\n{}", host.note);
                }
            }
            Ok(())
        }
        "add" => {
            let mut alias = None;
            let mut hostname = None;
            let mut user = "root".to_string();
            let mut port: u16 = 22;
            let mut group = "Production".to_string();
            let mut tags = Vec::new();
            let mut remark = String::new();
            let mut note = String::new();
            let mut password_stdin = false;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--alias" => alias = Some(take_opt_value(rest, &mut i, "--alias")?),
                    "--host" | "--hostname" => {
                        hostname = Some(take_opt_value(rest, &mut i, "--host")?)
                    }
                    "--user" => user = take_opt_value(rest, &mut i, "--user")?,
                    "--port" => {
                        let raw = take_opt_value(rest, &mut i, "--port")?;
                        port = raw
                            .parse::<u16>()
                            .map_err(|_| format!("Invalid port '{raw}'"))?;
                    }
                    "--group" => group = take_opt_value(rest, &mut i, "--group")?,
                    "--tag" => tags.push(take_opt_value(rest, &mut i, "--tag")?),
                    "--remark" => remark = take_opt_value(rest, &mut i, "--remark")?,
                    "--note" => note = take_opt_value(rest, &mut i, "--note")?,
                    "--password-stdin" => password_stdin = true,
                    other => return Err(format!("Unknown flag '{other}' for 'hosts add'")),
                }
                i += 1;
            }
            let alias = alias.ok_or_else(|| "Missing required --alias".to_string())?;
            let hostname = hostname.ok_or_else(|| "Missing required --host".to_string())?;
            let workspace_id = match ws_filter {
                Some(w) => cli_core::resolve_workspace_id(w)?,
                None => workspace_store::load_workspaces().active_workspace_id,
            };
            let password = if password_stdin {
                Some(read_stdin_string()?.trim_end_matches(['\r', '\n']).to_string())
            } else {
                None
            };
            let entry = HostEntry {
                alias,
                hostname,
                user,
                port,
                group,
                tags,
                remark,
                note,
                source: HostSource::Custom,
                workspace_id,
                ..Default::default()
            };
            let saved = cli_core::save_host_from_cli(entry, password, policy)?;
            if opts.json {
                print_json(&cli_core::host_to_safe_json(&saved));
            } else {
                println!(
                    "Saved host {} ({}@{}:{}) in workspace {}",
                    saved.alias, saved.user, saved.hostname, saved.port, saved.workspace_id
                );
            }
            Ok(())
        }
        "update" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox hosts update <host> [flags]".to_string())?;
            let mut host = cli_core::resolve_host(target, ws_filter)?;
            if host.id.starts_with("sshcfg:") {
                return Err(
                    "Hosts from ~/.ssh/config cannot be updated directly via 'hosts update'."
                        .to_string(),
                );
            }
            let mut password = None;
            let mut i = 1;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--alias" => host.alias = take_opt_value(rest, &mut i, "--alias")?,
                    "--host" | "--hostname" => {
                        host.hostname = take_opt_value(rest, &mut i, "--host")?
                    }
                    "--user" => host.user = take_opt_value(rest, &mut i, "--user")?,
                    "--port" => {
                        let raw = take_opt_value(rest, &mut i, "--port")?;
                        host.port = raw
                            .parse::<u16>()
                            .map_err(|_| format!("Invalid port '{raw}'"))?;
                    }
                    "--group" => host.group = take_opt_value(rest, &mut i, "--group")?,
                    "--remark" => host.remark = take_opt_value(rest, &mut i, "--remark")?,
                    "--note" => host.note = take_opt_value(rest, &mut i, "--note")?,
                    "--password-stdin" => {
                        password =
                            Some(read_stdin_string()?.trim_end_matches(['\r', '\n']).to_string());
                    }
                    other => return Err(format!("Unknown flag '{other}' for 'hosts update'")),
                }
                i += 1;
            }
            let saved = cli_core::save_host_from_cli(host, password, policy)?;
            if opts.json {
                print_json(&cli_core::host_to_safe_json(&saved));
            } else {
                println!("Updated host {} ({})", saved.alias, saved.id);
            }
            Ok(())
        }
        "note" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox hosts note <host> [--set TEXT | --stdin]".to_string())?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            let mut new_note: Option<String> = None;
            let mut i = 1;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--set" => new_note = Some(take_opt_value(rest, &mut i, "--set")?),
                    "--stdin" => new_note = Some(read_stdin_string()?),
                    other => return Err(format!("Unknown flag '{other}' for 'hosts note'")),
                }
                i += 1;
            }
            if let Some(note_text) = new_note {
                let updated = cli_core::update_host_note_from_cli(&host, &note_text, policy)?;
                if opts.json {
                    print_json(&cli_core::host_to_safe_json(&updated));
                } else {
                    println!("Updated note for {}", updated.alias);
                }
            } else if opts.json {
                print_json(&json!({ "id": host.id, "alias": host.alias, "note": host.note }));
            } else {
                print!("{}", host.note);
                if !host.note.is_empty() && !host.note.ends_with('\n') {
                    println!();
                }
            }
            Ok(())
        }
        "delete" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox hosts delete <host> --yes".to_string())?;
            let resolved = cli_core::resolve_host(target, ws_filter)?;
            let deleted = cli_core::delete_host_from_cli(&resolved.id, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "id": deleted.id, "alias": deleted.alias }));
            } else {
                println!("Deleted host {} ({})", deleted.alias, deleted.id);
            }
            Ok(())
        }
        "test" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox hosts test <host>".to_string())?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            let pool = SshPool::default();
            let fp = pool.test_connection(&host, None).await?;
            if opts.json {
                print_json(&json!({
                    "ok": true,
                    "id": host.id,
                    "alias": host.alias,
                    "fingerprint": fp
                }));
            } else {
                println!("OK: {} ({}) fingerprint={fp}", host.alias, host.hostname);
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown hosts subcommand '{other}'. Expected: list, get, add, update, note, delete, test"
        )),
    }
}

async fn handle_exec(args: &[String], opts: &GlobalOpts, policy: CliPolicy) -> Result<(), String> {
    let target = args
        .first()
        .ok_or_else(|| "Usage: sshbox exec <host> [--timeout SECS] [--] <command...>".to_string())?;
    let mut timeout_secs = cli_core::DEFAULT_EXEC_TIMEOUT_SECS;
    let mut cmd_parts = Vec::new();
    let mut after_dash = false;
    let mut i = 1;
    while i < args.len() {
        let a = &args[i];
        if !after_dash && a == "--" {
            after_dash = true;
            i += 1;
            continue;
        }
        if !after_dash && a == "--timeout" {
            let raw = take_opt_value(args, &mut i, "--timeout")?;
            timeout_secs = raw
                .parse::<u64>()
                .map_err(|_| format!("Invalid timeout '{raw}'"))?;
            i += 1;
            continue;
        }
        cmd_parts.push(a.clone());
        i += 1;
    }
    if cmd_parts.is_empty() {
        return Err("Missing remote command. Usage: sshbox exec <host> -- <command>".to_string());
    }
    let command = cmd_parts.join(" ");
    let host = cli_core::resolve_host(target, opts.workspace.as_deref())?;
    let pool = SshPool::default();
    let res = cli_core::exec_ssh_command(
        &pool,
        &host,
        &command,
        "cli:exec",
        policy,
        opts.allow_prod,
        opts.yes,
        opts.raw,
        timeout_secs,
    )
    .await?;
    if opts.json {
        print_json(&json!({
            "hostId": res.host_id,
            "hostLabel": res.host_label,
            "workspaceId": res.workspace_id,
            "risk": cli_core::risk_label(res.risk),
            "redactedCount": res.redacted_count,
            "output": res.output,
        }));
    } else {
        print!("{}", res.output);
        if !res.output.is_empty() && !res.output.ends_with('\n') {
            println!();
        }
    }
    Ok(())
}

async fn handle_sftp(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws_filter = opts.workspace.as_deref();
    let pool = SshPool::default();

    match sub {
        "ls" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox sftp ls <host> [path]".to_string())?;
            let path = rest.get(1).map(String::as_str).unwrap_or("");
            let host = cli_core::resolve_host(target, ws_filter)?;
            let resp = sftp::list_dir(&pool, &host.id, path).await?;
            if opts.json {
                print_json(&serde_json::to_value(resp).unwrap_or_else(|_| json!({})));
            } else {
                println!("{}", resp.cwd);
                for entry in resp.entries {
                    let kind = match entry.kind.as_str() {
                        "dir" => "d",
                        "symlink" => "l",
                        _ => "-",
                    };
                    println!("{kind} {:>10}  {}", entry.size, entry.name);
                }
            }
            Ok(())
        }
        "cat" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox sftp cat <host> <remote-path>".to_string())?;
            let path = rest
                .get(1)
                .ok_or_else(|| "Usage: sshbox sftp cat <host> <remote-path>".to_string())?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            let content = sftp::read_text_file(&pool, &host.id, path).await?;
            let (out, count) = if opts.raw {
                (content, 0)
            } else {
                redact_secrets(&content)
            };
            cli_core::record_audit(
                "cli:sftp_cat",
                &host,
                path,
                CommandRisk::SafeRead,
                "run",
                &format!("ok ({} bytes, redacted {count})", out.len()),
            );
            if opts.json {
                print_json(&json!({ "path": path, "redactedCount": count, "content": out }));
            } else {
                print!("{out}");
                if !out.is_empty() && !out.ends_with('\n') {
                    println!();
                }
            }
            Ok(())
        }
        "write" => {
            let target = rest.first().ok_or_else(|| {
                "Usage: sshbox sftp write <host> <remote-path> [--content TEXT | --stdin]"
                    .to_string()
            })?;
            let path = rest.get(1).ok_or_else(|| {
                "Usage: sshbox sftp write <host> <remote-path> [--content TEXT | --stdin]"
                    .to_string()
            })?;
            let mut content: Option<String> = None;
            let mut i = 2;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--content" => content = Some(take_opt_value(rest, &mut i, "--content")?),
                    "--stdin" => content = Some(read_stdin_string()?),
                    other => return Err(format!("Unknown flag '{other}' for 'sftp write'")),
                }
                i += 1;
            }
            let content = match content {
                Some(c) => c,
                None => read_stdin_string()?,
            };
            let host = cli_core::resolve_host(target, ws_filter)?;
            cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp write",
                false,
                opts.allow_prod,
                opts.yes,
            )?;
            sftp::write_text_file(&pool, &host.id, path, &content).await?;
            cli_core::record_audit(
                "cli:sftp_write",
                &host,
                path,
                CommandRisk::Mutate,
                "run",
                &format!("wrote {} bytes", content.len()),
            );
            if opts.json {
                print_json(&json!({ "ok": true, "path": path, "bytes": content.len() }));
            } else {
                println!("Wrote {} bytes to {}:{}", content.len(), host.alias, path);
            }
            Ok(())
        }
        "get" => {
            let target = rest.first().ok_or_else(|| {
                "Usage: sshbox sftp get <host> <remote-path> <local-dir>".to_string()
            })?;
            let remote_path = rest.get(1).ok_or_else(|| {
                "Usage: sshbox sftp get <host> <remote-path> <local-dir>".to_string()
            })?;
            let local_dir = rest.get(2).ok_or_else(|| {
                "Usage: sshbox sftp get <host> <remote-path> <local-dir>".to_string()
            })?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            let res = sftp::transfer_entry(&pool, &host.id, remote_path, "local", local_dir).await?;
            if opts.json {
                print_json(&serde_json::to_value(res).unwrap_or_else(|_| json!({})));
            } else {
                println!("Downloaded {}:{} -> {}", host.alias, remote_path, local_dir);
            }
            Ok(())
        }
        "put" => {
            let target = rest.first().ok_or_else(|| {
                "Usage: sshbox sftp put <host> <local-path> <remote-dir>".to_string()
            })?;
            let local_path = rest.get(1).ok_or_else(|| {
                "Usage: sshbox sftp put <host> <local-path> <remote-dir>".to_string()
            })?;
            let remote_dir = rest.get(2).ok_or_else(|| {
                "Usage: sshbox sftp put <host> <local-path> <remote-dir>".to_string()
            })?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp put",
                false,
                opts.allow_prod,
                opts.yes,
            )?;
            let res = sftp::transfer_entry(&pool, "local", local_path, &host.id, remote_dir).await?;
            cli_core::record_audit(
                "cli:sftp_put",
                &host,
                &format!("{local_path} -> {remote_dir}"),
                CommandRisk::Mutate,
                "run",
                "ok",
            );
            if opts.json {
                print_json(&serde_json::to_value(res).unwrap_or_else(|_| json!({})));
            } else {
                println!("Uploaded {} -> {}:{}", local_path, host.alias, remote_dir);
            }
            Ok(())
        }
        "mkdir" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox sftp mkdir <host> <remote-path>".to_string())?;
            let path = rest
                .get(1)
                .ok_or_else(|| "Usage: sshbox sftp mkdir <host> <remote-path>".to_string())?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp mkdir",
                false,
                opts.allow_prod,
                opts.yes,
            )?;
            sftp::mkdir(&pool, &host.id, path).await?;
            if opts.json {
                print_json(&json!({ "ok": true, "path": path }));
            } else {
                println!("Created {}:{}", host.alias, path);
            }
            Ok(())
        }
        "mv" => {
            let target = rest.first().ok_or_else(|| {
                "Usage: sshbox sftp mv <host> <old-path> <new-path>".to_string()
            })?;
            let old_path = rest.get(1).ok_or_else(|| {
                "Usage: sshbox sftp mv <host> <old-path> <new-path>".to_string()
            })?;
            let new_path = rest.get(2).ok_or_else(|| {
                "Usage: sshbox sftp mv <host> <old-path> <new-path>".to_string()
            })?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp mv",
                false,
                opts.allow_prod,
                opts.yes,
            )?;
            sftp::rename_entry(&pool, &host.id, old_path, new_path).await?;
            if opts.json {
                print_json(&json!({ "ok": true, "oldPath": old_path, "newPath": new_path }));
            } else {
                println!("Moved {}:{} -> {}", host.alias, old_path, new_path);
            }
            Ok(())
        }
        "rm" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox sftp rm <host> <remote-path> --yes".to_string())?;
            let path = rest
                .get(1)
                .ok_or_else(|| "Usage: sshbox sftp rm <host> <remote-path> --yes".to_string())?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp rm",
                true,
                opts.allow_prod,
                opts.yes,
            )?;
            sftp::delete_entry(&pool, &host.id, path).await?;
            cli_core::record_audit(
                "cli:sftp_rm",
                &host,
                path,
                CommandRisk::HighRisk,
                "run",
                "ok",
            );
            if opts.json {
                print_json(&json!({ "ok": true, "path": path }));
            } else {
                println!("Deleted {}:{}", host.alias, path);
            }
            Ok(())
        }
        "chmod" => {
            let target = rest.first().ok_or_else(|| {
                "Usage: sshbox sftp chmod <host> <mode> <remote-path>".to_string()
            })?;
            let mode = rest.get(1).ok_or_else(|| {
                "Usage: sshbox sftp chmod <host> <mode> <remote-path>".to_string()
            })?;
            let path = rest.get(2).ok_or_else(|| {
                "Usage: sshbox sftp chmod <host> <mode> <remote-path>".to_string()
            })?;
            let host = cli_core::resolve_host(target, ws_filter)?;
            cli_core::check_remote_mutation_allowed(
                policy,
                &host,
                "sftp chmod",
                false,
                opts.allow_prod,
                opts.yes,
            )?;
            sftp::chmod_entry(&pool, &host.id, path, mode).await?;
            if opts.json {
                print_json(&json!({ "ok": true, "mode": mode, "path": path }));
            } else {
                println!("Changed mode of {}:{} to {}", host.alias, path, mode);
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown sftp subcommand '{other}'. Expected: ls, cat, write, get, put, mkdir, mv, rm, chmod"
        )),
    }
}

fn handle_audit(args: &[String], opts: &GlobalOpts) -> Result<(), String> {
    let mut limit = 50usize;
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--limit" => {
                let raw = take_opt_value(args, &mut i, "--limit")?;
                limit = raw
                    .parse::<usize>()
                    .map_err(|_| format!("Invalid limit '{raw}'"))?;
            }
            other => return Err(format!("Unknown flag '{other}' for 'audit'")),
        }
        i += 1;
    }
    let entries = cli_core::read_audit_log(limit);
    if opts.json {
        print_json(&json!({ "entries": entries }));
    } else if entries.is_empty() {
        println!("Audit log is empty.");
    } else {
        for e in entries {
            println!(
                "[{}] {} {} {} host={} :: {} => {}",
                e.timestamp,
                e.tool,
                cli_core::risk_label(e.risk),
                e.decision,
                e.host_label,
                e.command,
                e.outcome
            );
        }
    }
    Ok(())
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Err((msg, as_json)) = run(args).await {
        if as_json {
            eprintln!("{}", json!({ "error": msg }));
        } else {
            eprintln!("error: {msg}");
        }
        std::process::exit(1);
    }
}
