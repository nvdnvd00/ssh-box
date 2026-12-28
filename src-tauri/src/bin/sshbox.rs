use serde_json::{json, Value};
use ssh_box_lib::agent_bridge::{redact_secrets, CommandRisk};
use ssh_box_lib::cli_advanced;
use ssh_box_lib::cli_core::{self, CliPolicy};
use ssh_box_lib::cli_mcp;
use ssh_box_lib::cli_ops;
use ssh_box_lib::host_store::{self, HostEntry, HostSource};
use ssh_box_lib::installer::InstallAction;
use ssh_box_lib::resources::{ConnectionProxyProfile, PortForwardingRule, TopologyDiagram};
use ssh_box_lib::vps_config::SshdSettings;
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
  hosts list [--group G] [--tag T] [--query Q] [--full]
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
  groups list|add|rename|delete           Manage machine groups
  tags list|add|delete                    Manage machine tags
  identities list|add|delete              Manage reusable SSH identities
  keys list|generate|import|export-to-host|delete
                                          Manage SSH keys (never prints private keys)
  proxies list|add|delete                 Manage SOCKS5/HTTP proxy profiles
  known-hosts list|delete|clear           Manage SSH Box known_hosts
  pf list|add|delete|run                  Manage and run port forwarding rules
  snippets list|add|delete|run|packages   Manage and run command snippets
  docker ps|inspect|logs|action <host>    Inspect and manage Docker on a host
  metrics <host>                          Collect server CPU/RAM/disk/net metrics
  ps kill <host> <pid> [--force]          Send SIGTERM/SIGKILL to a remote process
  logs list|read|delete|clear             Inspect and manage session logs
  vps probe|sshd|firewall|keys|users      Manage VPS security, sshd, firewall, users
  topology list|get|save|delete|discover  Manage and discover topology diagrams (list --full for nodes/edges)
  sync status|run|revert <workspace>      Manage Git / Shared Folder workspace sync
  installer scan|search|install|uninstall|enable-service|refresh
                                          Manage packages on remote hosts or local
  mcp                                     Start standalone stdio MCP server (JSON-RPC 2.0)
  help [command]                          Show general or command-specific help
";

fn command_help(cmd: &str) -> Option<&'static str> {
    Some(match cmd {
        "status" => "\
sshbox status [--json]
  Show CLI version, resolved data dir, active policy, active workspace, and counts.
",
        "workspaces" => "\
sshbox workspaces <subcommand>
  list                 List all workspaces with active and read-only status
  active [id|name]     Show or switch the active workspace (blocked in read-only)
",
        "hosts" => "\
sshbox hosts <subcommand> [options]
  list [--group G] [--tag T] [--query Q] [--full]
                       List hosts across all workspaces (compact JSON by default; --full adds notes)
  get <host>           Show host metadata and full markdown note (never secrets)
  add --alias A --host H [--user U] [--port P] [--group G] [--tag T]...
      [--remark R] [--note N] [--password-stdin]
  update <host> [--alias A] [--host H] [--user U] [--port P]
         [--group G] [--remark R] [--note N] [--password-stdin]
  note <host> [--set TEXT | --stdin]
                       Print or update a host's markdown note
  delete <host> --yes  Delete a custom host (destructive)
  test <host>          Verify SSH connectivity and authentication
",
        "exec" => "\
sshbox exec <host> [--timeout SECS] [--] <command...>
  Execute a shell command over SSH. Pass '--' before remote flags like '--help'.
  Policy (standard): high-risk commands require --yes; prod mutations require --allow-prod.
  Use --raw to disable secret redaction.
",
        "sftp" => "\
sshbox sftp <subcommand> [args]
  ls <host> [path]                         List remote directory
  cat <host> <remote-path>                 Read UTF-8 file (max 2 MB, redacted unless --raw)
  write <host> <remote-path> [--content T | --stdin]
  get <host> <remote-path> <local-dir>     Download file/dir into <local-dir>
  put <host> <local-path> <remote-dir>     Upload file/dir into <remote-dir>
  mkdir <host> <remote-path>               Create remote directory
  mv <host> <old-path> <new-path>          Rename/move remote entry
  rm <host> <remote-path> --yes            Delete remote entry (high-risk)
  chmod <host> <mode> <remote-path>        Set octal permissions (e.g. 0644, 755)
",
        "audit" => "\
sshbox audit [--limit N] [--json]
  Read recent CLI/MCP/AI audit log entries from ai-audit.jsonl (max 200).
",
        "groups" => "\
sshbox groups <subcommand>
  list                                     List machine groups
  add --name N [--remark R]                Create or update a group
  rename <old> <new>                       Rename a group tree and update hosts
  delete <id|name> --yes                   Delete a group and reassign hosts to Production
",
        "tags" => "\
sshbox tags <subcommand>
  list                                     List machine tags
  add --name N [--color #HEX]              Create or update a tag
  delete <id|name> --yes                   Delete a tag and strip it from hosts
",
        "identities" => "\
sshbox identities <subcommand>
  list                                     List reusable SSH identities (no passwords)
  add --name N --user U [--key-id K] [--remark R] [--password-stdin]
  delete <id|name> --yes                   Delete an identity
",
        "keys" => "\
sshbox keys <subcommand>
  list                                     List SSH keys metadata & public keys (no private keys)
  generate --name N [--type ed25519|rsa|ecdsa] [--remark R] [--passphrase-stdin]
  import --name N --private-key-file F [--public-key-file P] [--remark R] [--passphrase-stdin]
  export-to-host <key> <host>              Install public key on remote host
  delete <id|name> --yes                   Delete an SSH key
",
        "proxies" => "\
sshbox proxies <subcommand>
  list                                     List SOCKS5/HTTP CONNECT proxy profiles (no passwords)
  add --name N --type socks5|httpConnect --host H --port P [--user U] [--remark R] [--password-stdin]
  delete <id|name> --yes                   Delete a proxy profile
",
        "known-hosts" => "\
sshbox known-hosts <subcommand>
  list                                     List known_hosts entries
  delete <pattern> [--type KEY_TYPE] --yes Delete matching known_hosts entries
  clear --yes                              Clear all known_hosts entries
",
        "pf" => "\
sshbox pf <subcommand>
  list                                     List port forwarding rules
  add --name N --host <host> --mode local|remote|dynamic --local-port P
      [--local-host H] [--remote-host H] [--remote-port P]
      [--target-host H] [--target-port P] [--remark R]
  delete <id|name> --yes                   Delete a port forwarding rule
  run <id|name>                            Run tunnel in foreground (Ctrl+C to stop)
",
        "snippets" => "\
sshbox snippets <subcommand>
  list [--query Q]                         List saved snippets
  add --name N (--code TEXT | --stdin) [--package PKG_ID] [--remark R]
  delete <id|name> --yes                   Delete a snippet
  run <snippet> --host <h>... [--group G] [--code TEXT] [--timeout SECS]
  packages list | add --name N [--remark R] | delete <id|name> --yes
",
        "docker" => "\
sshbox docker <subcommand>
  ps <host>                                Fetch full Docker snapshot
  inspect <host> <container>               Inspect container JSON
  logs <host> <container> [--tail N] [--timestamps]
  action <host> <scope> <action> [target]  scope: container|compose|image|volume|network
                                           rm/prune/down require --yes under standard policy
",
        "metrics" => "\
sshbox metrics <host> [--json]
  Collect live CPU, memory, disk, load, uptime, and process metrics from a Linux host.
",
        "ps" => "\
sshbox ps kill <host> <pid> [--force]
  Send SIGTERM (or SIGKILL with --force/-9, which requires --yes under standard policy).
",
        "logs" => "\
sshbox logs <subcommand>
  list [--query Q]                         List recorded session logs
  read <file> [--offset N] [--max-bytes N] Read a redacted page of a session log
  delete <file> --yes                      Delete one session log
  clear [--older-than-days N] --yes        Clear session logs
",
        "vps" => "\
sshbox vps <subcommand> [args] [--sudo-password-stdin]
  probe <host>
  sshd get|apply <host> --file F | finish <host> [--port P] | revert <host>
  firewall list|add <host> --action allow|deny --port P [--proto P] [--source S]
           delete <host> --index N | enable <host> | disable <host>
  keys list|authorize <host> <user> (--key LINE | --stdin) | revoke <host> <user> <key-body>
  users create <host> <user> [--sudo none|nopasswd|password]
        lock|unlock <host> <user> | sudo <host> <user> <none|nopasswd|password>
  Sudo password is accepted only via --sudo-password-stdin or SSHBOX_SUDO_PASSWORD.
",
        "topology" => "\
sshbox topology <subcommand>
  list [--full]                            List compact summaries (add --full for nodes/edges)
  get <id|name>                            Get full topology diagram JSON
  save --file <topology.json>              Create or update a topology diagram
  delete <id|name> --yes                   Delete a topology diagram
  discover <host>...                       Connect and infer live service/network links
",
        "sync" => "\
sshbox sync <subcommand>
  status <workspace>                       Show pending changes and sync state
  run <workspace> [--mode sync|pullOnly] [--message M]
  revert <workspace> --change-id <id>... --yes
",
        "installer" => "\
sshbox installer <subcommand>
  scan <host|local> [--os linux|macos|windows]
  search <host|local> <query> [--os ...]
  install <host|local> <manager> <package> [--os ...]
  uninstall <host|local> <manager> <package> [--os ...] --yes
  enable-service <host|local> <service> [--os ...]
  refresh <host|local> [--os ...]
",
        "mcp" => "\
sshbox mcp
  Start the standalone stdio MCP server (JSON-RPC 2.0, 55 tools across all workspaces).
  Respects --workspace, --policy, and settings.cliPolicy.
",
        _ => return None,
    })
}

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
    if rest.is_empty() {
        print!("{HELP_TEXT}");
        return Ok(());
    }
    if rest[0] == "help" {
        if let Some(target) = rest.get(1) {
            if let Some(text) = command_help(target) {
                print!("{text}");
                return Ok(());
            }
            return Err((
                format!("Unknown command '{target}'. Run 'sshbox help' for available commands."),
                opts.json,
            ));
        }
        print!("{HELP_TEXT}");
        return Ok(());
    }
    if opts.help || rest.get(1).map(String::as_str) == Some("help") {
        if let Some(text) = command_help(&rest[0]) {
            print!("{text}");
        } else {
            print!("{HELP_TEXT}");
        }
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
        "groups" => handle_groups(sub, &args[args.len().min(2)..], opts, policy),
        "tags" => handle_tags(sub, &args[args.len().min(2)..], opts, policy),
        "identities" => handle_identities(sub, &args[args.len().min(2)..], opts, policy),
        "keys" => handle_keys(sub, &args[args.len().min(2)..], opts, policy).await,
        "proxies" => handle_proxies(sub, &args[args.len().min(2)..], opts, policy),
        "known-hosts" => handle_known_hosts(sub, &args[args.len().min(2)..], opts, policy),
        "pf" => handle_pf(sub, &args[args.len().min(2)..], opts, policy).await,
        "snippets" => handle_snippets(sub, &args[args.len().min(2)..], opts, policy).await,
        "docker" => handle_docker(sub, &args[args.len().min(2)..], opts, policy).await,
        "metrics" => handle_metrics(&args[1..], opts).await,
        "ps" => handle_ps(sub, &args[args.len().min(2)..], opts, policy).await,
        "logs" => handle_logs(sub, &args[args.len().min(2)..], opts, policy),
        "vps" => handle_vps(sub, &args[args.len().min(2)..], opts, policy).await,
        "topology" => handle_topology(sub, &args[args.len().min(2)..], opts, policy).await,
        "sync" => handle_sync(sub, &args[args.len().min(2)..], opts, policy).await,
        "installer" => handle_installer(sub, &args[args.len().min(2)..], opts, policy).await,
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
            let mut full = false;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--group" => group = Some(take_opt_value(rest, &mut i, "--group")?),
                    "--tag" => tag = Some(take_opt_value(rest, &mut i, "--tag")?),
                    "--query" => query = Some(take_opt_value(rest, &mut i, "--query")?),
                    "--full" => full = true,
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
                let list: Vec<Value> = hosts
                    .iter()
                    .map(|h| {
                        if full {
                            cli_core::host_to_safe_json(h)
                        } else {
                            cli_core::host_to_summary_json(h)
                        }
                    })
                    .collect();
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

fn handle_groups(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws = opts.workspace.as_deref();
    match sub {
        "" | "list" => {
            let groups = cli_ops::list_groups(ws)?;
            if opts.json {
                print_json(&json!({ "groups": groups }));
            } else if groups.is_empty() {
                println!("No groups found.");
            } else {
                println!("{:<14} {:<24} {}", "WORKSPACE", "NAME", "REMARK");
                for g in groups {
                    println!("{:<14} {:<24} {}", g.workspace_id, g.name, g.remark);
                }
            }
            Ok(())
        }
        "add" => {
            let mut name = None;
            let mut remark = String::new();
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--name" => name = Some(take_opt_value(rest, &mut i, "--name")?),
                    "--remark" => remark = take_opt_value(rest, &mut i, "--remark")?,
                    other => return Err(format!("Unknown flag '{other}' for 'groups add'")),
                }
                i += 1;
            }
            let name = name.ok_or_else(|| "Missing required --name".to_string())?;
            let saved = cli_ops::save_group(name, remark, ws, policy)?;
            if opts.json {
                print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
            } else {
                println!("Saved group {} ({})", saved.name, saved.id);
            }
            Ok(())
        }
        "rename" => {
            let old_name = rest
                .first()
                .ok_or_else(|| "Usage: sshbox groups rename <old> <new>".to_string())?;
            let new_name = rest
                .get(1)
                .ok_or_else(|| "Usage: sshbox groups rename <old> <new>".to_string())?;
            cli_ops::rename_group(old_name, new_name, ws, policy)?;
            if opts.json {
                print_json(&json!({ "ok": true, "from": old_name, "to": new_name }));
            } else {
                println!("Renamed group '{old_name}' -> '{new_name}'");
            }
            Ok(())
        }
        "delete" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox groups delete <id|name> --yes".to_string())?;
            let deleted = cli_ops::delete_group(target, ws, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "id": deleted.id, "name": deleted.name }));
            } else {
                println!("Deleted group {} ({})", deleted.name, deleted.id);
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown groups subcommand '{other}'. Expected: list, add, rename, delete"
        )),
    }
}

fn handle_tags(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws = opts.workspace.as_deref();
    match sub {
        "" | "list" => {
            let tags = cli_ops::list_tags(ws)?;
            if opts.json {
                print_json(&json!({ "tags": tags }));
            } else if tags.is_empty() {
                println!("No tags found.");
            } else {
                println!("{:<14} {:<20} {}", "WORKSPACE", "NAME", "COLOR");
                for t in tags {
                    println!("{:<14} {:<20} {}", t.workspace_id, t.name, t.color);
                }
            }
            Ok(())
        }
        "add" => {
            let mut name = None;
            let mut color = "#38bdf8".to_string();
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--name" => name = Some(take_opt_value(rest, &mut i, "--name")?),
                    "--color" => color = take_opt_value(rest, &mut i, "--color")?,
                    other => return Err(format!("Unknown flag '{other}' for 'tags add'")),
                }
                i += 1;
            }
            let name = name.ok_or_else(|| "Missing required --name".to_string())?;
            let saved = cli_ops::save_tag(name, color, ws, policy)?;
            if opts.json {
                print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
            } else {
                println!("Saved tag {} ({})", saved.name, saved.id);
            }
            Ok(())
        }
        "delete" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox tags delete <id|name> --yes".to_string())?;
            let deleted = cli_ops::delete_tag(target, ws, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "id": deleted.id, "name": deleted.name }));
            } else {
                println!("Deleted tag {} ({})", deleted.name, deleted.id);
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown tags subcommand '{other}'. Expected: list, add, delete"
        )),
    }
}

fn handle_identities(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    match sub {
        "" | "list" => {
            let items = cli_ops::list_identities();
            if opts.json {
                print_json(&json!({ "identities": items }));
            } else if items.is_empty() {
                println!("No identities found.");
            } else {
                println!("{:<22} {:<16} {:<10} {}", "NAME", "USER", "PASSWORD", "KEY ID");
                for it in items {
                    println!(
                        "{:<22} {:<16} {:<10} {}",
                        it.name,
                        it.user_name,
                        if it.has_password { "yes" } else { "no" },
                        it.ssh_key_id.as_deref().unwrap_or("-")
                    );
                }
            }
            Ok(())
        }
        "add" => {
            let mut name = None;
            let mut user_name = None;
            let mut key_id = None;
            let mut remark = String::new();
            let mut password_stdin = false;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--name" => name = Some(take_opt_value(rest, &mut i, "--name")?),
                    "--user" => user_name = Some(take_opt_value(rest, &mut i, "--user")?),
                    "--key-id" => key_id = Some(take_opt_value(rest, &mut i, "--key-id")?),
                    "--remark" => remark = take_opt_value(rest, &mut i, "--remark")?,
                    "--password-stdin" => password_stdin = true,
                    other => return Err(format!("Unknown flag '{other}' for 'identities add'")),
                }
                i += 1;
            }
            let name = name.ok_or_else(|| "Missing required --name".to_string())?;
            let user_name = user_name.ok_or_else(|| "Missing required --user".to_string())?;
            let password = if password_stdin {
                Some(read_stdin_string()?.trim_end_matches(['\r', '\n']).to_string())
            } else {
                None
            };
            let saved = cli_ops::save_identity(name, user_name, key_id, remark, password, policy)?;
            if opts.json {
                print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
            } else {
                println!("Saved identity {} ({})", saved.name, saved.id);
            }
            Ok(())
        }
        "delete" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox identities delete <id|name> --yes".to_string())?;
            let deleted = cli_ops::delete_identity(target, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "id": deleted.id, "name": deleted.name }));
            } else {
                println!("Deleted identity {} ({})", deleted.name, deleted.id);
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown identities subcommand '{other}'. Expected: list, add, delete"
        )),
    }
}

async fn handle_keys(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    match sub {
        "" | "list" => {
            let keys = cli_ops::list_ssh_keys();
            if opts.json {
                print_json(&json!({ "sshKeys": keys }));
            } else if keys.is_empty() {
                println!("No SSH keys found.");
            } else {
                println!("{:<22} {:<10} {}", "NAME", "TYPE", "FINGERPRINT");
                for k in keys {
                    println!("{:<22} {:<10} {}", k.name, k.key_type, k.fingerprint);
                }
            }
            Ok(())
        }
        "generate" => {
            let mut name = None;
            let mut key_type = "ed25519".to_string();
            let mut remark = String::new();
            let mut passphrase_stdin = false;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--name" => name = Some(take_opt_value(rest, &mut i, "--name")?),
                    "--type" => key_type = take_opt_value(rest, &mut i, "--type")?,
                    "--remark" => remark = take_opt_value(rest, &mut i, "--remark")?,
                    "--passphrase-stdin" => passphrase_stdin = true,
                    other => return Err(format!("Unknown flag '{other}' for 'keys generate'")),
                }
                i += 1;
            }
            let name = name.ok_or_else(|| "Missing required --name".to_string())?;
            let passphrase = if passphrase_stdin {
                Some(read_stdin_string()?.trim_end_matches(['\r', '\n']).to_string())
            } else {
                None
            };
            let saved = cli_ops::generate_ssh_key(name, key_type, remark, passphrase, policy)?;
            if opts.json {
                print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
            } else {
                println!("Generated SSH key {} ({})", saved.name, saved.fingerprint);
            }
            Ok(())
        }
        "import" => {
            let mut name = None;
            let mut priv_file = None;
            let mut pub_file = None;
            let mut remark = String::new();
            let mut passphrase_stdin = false;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--name" => name = Some(take_opt_value(rest, &mut i, "--name")?),
                    "--private-key-file" => {
                        priv_file = Some(take_opt_value(rest, &mut i, "--private-key-file")?)
                    }
                    "--public-key-file" => {
                        pub_file = Some(take_opt_value(rest, &mut i, "--public-key-file")?)
                    }
                    "--remark" => remark = take_opt_value(rest, &mut i, "--remark")?,
                    "--passphrase-stdin" => passphrase_stdin = true,
                    other => return Err(format!("Unknown flag '{other}' for 'keys import'")),
                }
                i += 1;
            }
            let name = name.ok_or_else(|| "Missing required --name".to_string())?;
            let priv_path =
                priv_file.ok_or_else(|| "Missing required --private-key-file".to_string())?;
            let private_key = std::fs::read_to_string(&priv_path)
                .map_err(|e| format!("Failed to read '{priv_path}': {e}"))?;
            let public_key = match pub_file {
                Some(p) => Some(
                    std::fs::read_to_string(&p)
                        .map_err(|e| format!("Failed to read '{p}': {e}"))?,
                ),
                None => None,
            };
            let passphrase = if passphrase_stdin {
                Some(read_stdin_string()?.trim_end_matches(['\r', '\n']).to_string())
            } else {
                None
            };
            let saved =
                cli_ops::import_ssh_key(name, private_key, public_key, remark, passphrase, policy)?;
            if opts.json {
                print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
            } else {
                println!("Imported SSH key {} ({})", saved.name, saved.fingerprint);
            }
            Ok(())
        }
        "export-to-host" => {
            let key_q = rest
                .first()
                .ok_or_else(|| "Usage: sshbox keys export-to-host <key> <host>".to_string())?;
            let host_q = rest
                .get(1)
                .ok_or_else(|| "Usage: sshbox keys export-to-host <key> <host>".to_string())?;
            let host = cli_core::resolve_host(host_q, opts.workspace.as_deref())?;
            let pool = SshPool::default();
            let key =
                cli_ops::export_ssh_key_to_host(&pool, key_q, &host, policy, opts.allow_prod, opts.yes)
                    .await?;
            if opts.json {
                print_json(&json!({ "ok": true, "keyId": key.id, "keyName": key.name, "hostId": host.id }));
            } else {
                println!("Exported public key '{}' to {}", key.name, host.alias);
            }
            Ok(())
        }
        "delete" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox keys delete <id|name> --yes".to_string())?;
            let deleted = cli_ops::delete_ssh_key(target, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "id": deleted.id, "name": deleted.name }));
            } else {
                println!("Deleted SSH key {} ({})", deleted.name, deleted.id);
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown keys subcommand '{other}'. Expected: list, generate, import, export-to-host, delete"
        )),
    }
}

fn handle_proxies(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    match sub {
        "" | "list" => {
            let items = cli_ops::list_proxy_profiles();
            if opts.json {
                print_json(&json!({ "proxyProfiles": items }));
            } else if items.is_empty() {
                println!("No proxy profiles found.");
            } else {
                println!("{:<22} {:<12} {}", "NAME", "TYPE", "ENDPOINT");
                for p in items {
                    println!("{:<22} {:<12} {}:{}", p.name, p.proxy_type, p.host, p.port);
                }
            }
            Ok(())
        }
        "add" => {
            let mut name = None;
            let mut proxy_type = "socks5".to_string();
            let mut host = None;
            let mut port: Option<u16> = None;
            let mut username = String::new();
            let mut remark = String::new();
            let mut password_stdin = false;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--name" => name = Some(take_opt_value(rest, &mut i, "--name")?),
                    "--type" => proxy_type = take_opt_value(rest, &mut i, "--type")?,
                    "--host" => host = Some(take_opt_value(rest, &mut i, "--host")?),
                    "--port" => {
                        let raw = take_opt_value(rest, &mut i, "--port")?;
                        port = Some(raw.parse::<u16>().map_err(|_| format!("Invalid port '{raw}'"))?);
                    }
                    "--user" => username = take_opt_value(rest, &mut i, "--user")?,
                    "--remark" => remark = take_opt_value(rest, &mut i, "--remark")?,
                    "--password-stdin" => password_stdin = true,
                    other => return Err(format!("Unknown flag '{other}' for 'proxies add'")),
                }
                i += 1;
            }
            let name = name.ok_or_else(|| "Missing required --name".to_string())?;
            let host = host.ok_or_else(|| "Missing required --host".to_string())?;
            let port = port.ok_or_else(|| "Missing required --port".to_string())?;
            if proxy_type != "socks5" && proxy_type != "httpConnect" {
                return Err("Invalid --type: expected 'socks5' or 'httpConnect'".to_string());
            }
            let password = if password_stdin {
                Some(read_stdin_string()?.trim_end_matches(['\r', '\n']).to_string())
            } else {
                None
            };
            let auth_method = if !username.is_empty() || password.is_some() {
                "usernamePassword".to_string()
            } else {
                "none".to_string()
            };
            let saved = cli_ops::save_proxy_profile(
                ConnectionProxyProfile {
                    id: String::new(),
                    name,
                    remark,
                    proxy_type,
                    host,
                    port,
                    authentication_method: auth_method,
                    username,
                    has_password: false,
                    created_date: 0,
                },
                password,
                policy,
            )?;
            if opts.json {
                print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
            } else {
                println!("Saved proxy profile {} ({})", saved.name, saved.id);
            }
            Ok(())
        }
        "delete" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox proxies delete <id|name> --yes".to_string())?;
            let deleted = cli_ops::delete_proxy_profile(target, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "id": deleted.id, "name": deleted.name }));
            } else {
                println!("Deleted proxy profile {} ({})", deleted.name, deleted.id);
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown proxies subcommand '{other}'. Expected: list, add, delete"
        )),
    }
}

fn handle_known_hosts(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    match sub {
        "" | "list" => {
            let entries = cli_ops::list_known_hosts();
            if opts.json {
                print_json(&json!({ "knownHosts": entries }));
            } else if entries.is_empty() {
                println!("known_hosts is empty.");
            } else {
                println!("{:<28} {:<18} {}", "HOST", "KEY TYPE", "FINGERPRINT");
                for e in entries {
                    println!("{:<28} {:<18} {}", e.host_pattern, e.key_type, e.fingerprint);
                }
            }
            Ok(())
        }
        "delete" => {
            let pattern = rest
                .first()
                .ok_or_else(|| "Usage: sshbox known-hosts delete <pattern> [--type T] --yes".to_string())?;
            let mut key_type = None;
            let mut i = 1;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--type" => key_type = Some(take_opt_value(rest, &mut i, "--type")?),
                    other => return Err(format!("Unknown flag '{other}' for 'known-hosts delete'")),
                }
                i += 1;
            }
            let remaining = cli_ops::delete_known_host(pattern, key_type.as_deref(), policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "remaining": remaining.len() }));
            } else {
                println!("Removed '{pattern}' from known_hosts ({} remaining).", remaining.len());
            }
            Ok(())
        }
        "clear" => {
            cli_ops::clear_known_hosts(policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "cleared": true }));
            } else {
                println!("Cleared known_hosts.");
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown known-hosts subcommand '{other}'. Expected: list, delete, clear"
        )),
    }
}

async fn handle_pf(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws = opts.workspace.as_deref();
    match sub {
        "" | "list" => {
            let rules = cli_ops::list_port_forwards(ws)?;
            if opts.json {
                print_json(&json!({ "portForwards": rules }));
            } else if rules.is_empty() {
                println!("No port forwarding rules found.");
            } else {
                println!(
                    "{:<14} {:<20} {:<8} {:<20} {}",
                    "WORKSPACE", "NAME", "MODE", "LOCAL", "TARGET/REMOTE"
                );
                for r in rules {
                    let remote = if r.mode == "remote" {
                        format!("{}:{}", r.remote_host, r.remote_port)
                    } else if r.mode == "dynamic" {
                        "(socks5)".to_string()
                    } else {
                        format!("{}:{}", r.target_host, r.target_port)
                    };
                    println!(
                        "{:<14} {:<20} {:<8} {:<20} {}",
                        r.workspace_id,
                        r.name,
                        r.mode,
                        format!("{}:{}", r.local_host, r.local_port),
                        remote
                    );
                }
            }
            Ok(())
        }
        "add" => {
            let mut name = None;
            let mut host_q = None;
            let mut mode = "local".to_string();
            let mut local_host = "127.0.0.1".to_string();
            let mut local_port: Option<u16> = None;
            let mut remote_host = "127.0.0.1".to_string();
            let mut remote_port: u16 = 0;
            let mut target_host = "127.0.0.1".to_string();
            let mut target_port: u16 = 0;
            let mut remark = String::new();
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--name" => name = Some(take_opt_value(rest, &mut i, "--name")?),
                    "--host" => host_q = Some(take_opt_value(rest, &mut i, "--host")?),
                    "--mode" => mode = take_opt_value(rest, &mut i, "--mode")?,
                    "--local-host" => local_host = take_opt_value(rest, &mut i, "--local-host")?,
                    "--local-port" => {
                        let raw = take_opt_value(rest, &mut i, "--local-port")?;
                        local_port = Some(
                            raw.parse::<u16>()
                                .map_err(|_| format!("Invalid --local-port '{raw}'"))?,
                        );
                    }
                    "--remote-host" => remote_host = take_opt_value(rest, &mut i, "--remote-host")?,
                    "--remote-port" => {
                        let raw = take_opt_value(rest, &mut i, "--remote-port")?;
                        remote_port = raw
                            .parse::<u16>()
                            .map_err(|_| format!("Invalid --remote-port '{raw}'"))?;
                    }
                    "--target-host" => target_host = take_opt_value(rest, &mut i, "--target-host")?,
                    "--target-port" => {
                        let raw = take_opt_value(rest, &mut i, "--target-port")?;
                        target_port = raw
                            .parse::<u16>()
                            .map_err(|_| format!("Invalid --target-port '{raw}'"))?;
                    }
                    "--remark" => remark = take_opt_value(rest, &mut i, "--remark")?,
                    other => return Err(format!("Unknown flag '{other}' for 'pf add'")),
                }
                i += 1;
            }
            let name = name.ok_or_else(|| "Missing required --name".to_string())?;
            let host_q = host_q.ok_or_else(|| "Missing required --host".to_string())?;
            let local_port =
                local_port.ok_or_else(|| "Missing required --local-port".to_string())?;
            if !matches!(mode.as_str(), "local" | "remote" | "dynamic") {
                return Err("Invalid --mode: expected local, remote, or dynamic".to_string());
            }
            let host = cli_core::resolve_host(&host_q, ws)?;
            let workspace_id = cli_ops::resolve_target_workspace(ws)?;
            let rule = PortForwardingRule {
                id: String::new(),
                name,
                remark,
                mode,
                machine_id: host.id,
                local_host,
                local_port,
                remote_host,
                remote_port,
                target_host,
                target_port,
                connection_proxy_profile_id: None,
                auto_start: false,
                auto_reconnect: true,
                created_date: 0,
                last_started_date: None,
                status: "idle".to_string(),
                health_status: "unknown".to_string(),
                latency_ms: None,
                reconnect_attempts: 0,
                last_checked_at: None,
                error_message: None,
                workspace_id,
            };
            let saved = cli_ops::save_port_forward(rule, policy)?;
            if opts.json {
                print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
            } else {
                println!("Saved port forward rule {} ({})", saved.name, saved.id);
            }
            Ok(())
        }
        "delete" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox pf delete <id|name> --yes".to_string())?;
            let deleted = cli_ops::delete_port_forward(target, ws, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "id": deleted.id, "name": deleted.name }));
            } else {
                println!("Deleted port forward rule {} ({})", deleted.name, deleted.id);
            }
            Ok(())
        }
        "run" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox pf run <id|name>".to_string())?;
            let pool = SshPool::default();
            cli_ops::run_port_forward_foreground(
                &pool,
                target,
                ws,
                policy,
                opts.allow_prod,
                opts.yes,
                |rule, host| {
                    eprintln!(
                        "Forwarding '{}' ({}) via {} on {}:{} — press Ctrl+C to stop.",
                        rule.name, rule.mode, host.alias, rule.local_host, rule.local_port
                    );
                },
            )
            .await
        }
        other => Err(format!(
            "Unknown pf subcommand '{other}'. Expected: list, add, delete, run"
        )),
    }
}

async fn handle_snippets(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws = opts.workspace.as_deref();
    match sub {
        "" | "list" => {
            let mut query = None;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--query" => query = Some(take_opt_value(rest, &mut i, "--query")?),
                    other => return Err(format!("Unknown flag '{other}' for 'snippets list'")),
                }
                i += 1;
            }
            let items = cli_ops::list_snippets(ws, query.as_deref())?;
            if opts.json {
                print_json(&json!({ "snippets": items }));
            } else if items.is_empty() {
                println!("No snippets found.");
            } else {
                println!("{:<14} {:<24} {}", "WORKSPACE", "NAME", "REMARK");
                for s in items {
                    println!("{:<14} {:<24} {}", s.workspace_id, s.name, s.remark);
                }
            }
            Ok(())
        }
        "add" => {
            let mut name = None;
            let mut code = None;
            let mut use_stdin = false;
            let mut package_id = None;
            let mut remark = String::new();
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--name" => name = Some(take_opt_value(rest, &mut i, "--name")?),
                    "--code" => code = Some(take_opt_value(rest, &mut i, "--code")?),
                    "--stdin" => use_stdin = true,
                    "--package" => package_id = Some(take_opt_value(rest, &mut i, "--package")?),
                    "--remark" => remark = take_opt_value(rest, &mut i, "--remark")?,
                    other => return Err(format!("Unknown flag '{other}' for 'snippets add'")),
                }
                i += 1;
            }
            let name = name.ok_or_else(|| "Missing required --name".to_string())?;
            let code = if let Some(c) = code {
                c
            } else if use_stdin {
                read_stdin_string()?
            } else {
                return Err("Provide --code <text> or --stdin".to_string());
            };
            let saved = cli_ops::save_snippet(name, code, package_id, remark, ws, policy)?;
            if opts.json {
                print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
            } else {
                println!("Saved snippet {} ({})", saved.name, saved.id);
            }
            Ok(())
        }
        "delete" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox snippets delete <id|name> --yes".to_string())?;
            let deleted = cli_ops::delete_snippet(target, ws, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "id": deleted.id, "name": deleted.name }));
            } else {
                println!("Deleted snippet {} ({})", deleted.name, deleted.id);
            }
            Ok(())
        }
        "run" => {
            let target = rest.first().ok_or_else(|| {
                "Usage: sshbox snippets run <snippet> --host <h>... [--group G] [--code C] [--timeout SECS]".to_string()
            })?;
            let mut host_queries = Vec::new();
            let mut group = None;
            let mut code_override = None;
            let mut timeout = cli_core::DEFAULT_EXEC_TIMEOUT_SECS;
            let mut i = 1;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--host" => host_queries.push(take_opt_value(rest, &mut i, "--host")?),
                    "--group" => group = Some(take_opt_value(rest, &mut i, "--group")?),
                    "--code" => code_override = Some(take_opt_value(rest, &mut i, "--code")?),
                    "--timeout" => {
                        let raw = take_opt_value(rest, &mut i, "--timeout")?;
                        timeout = raw.parse::<u64>().map_err(|_| format!("Invalid --timeout '{raw}'"))?;
                    }
                    other => return Err(format!("Unknown flag '{other}' for 'snippets run'")),
                }
                i += 1;
            }
            let snippet = cli_ops::resolve_snippet(target, ws)?;
            let mut targets = Vec::new();
            for hq in host_queries {
                let h = cli_core::resolve_host(&hq, ws)?;
                if !targets.iter().any(|t: &HostEntry| t.id == h.id) {
                    targets.push(h);
                }
            }
            if let Some(ref g) = group {
                for h in cli_core::filter_hosts(ws, Some(g), None, None)? {
                    if !targets.iter().any(|t| t.id == h.id) {
                        targets.push(h);
                    }
                }
            }
            if targets.is_empty() {
                return Err("Specify at least one --host <host> or --group <group>".to_string());
            }
            let pool = SshPool::default();
            let results = cli_ops::run_snippet(
                &pool,
                &snippet,
                &targets,
                code_override.as_deref(),
                "cli:snippets_run",
                policy,
                opts.allow_prod,
                opts.yes,
                opts.raw,
                timeout,
            )
            .await;
            let any_failed = results.iter().any(|r| r.status != "finished");
            if opts.json {
                print_json(&json!({ "snippet": snippet.name, "results": results }));
            } else {
                for r in &results {
                    println!("=== {} [{}] ===", r.alias, r.status);
                    println!("{}", r.output.trim_end());
                }
            }
            if any_failed {
                return Err("One or more snippet executions failed.".to_string());
            }
            Ok(())
        }
        "packages" => {
            let psub = rest.first().map(String::as_str).unwrap_or("list");
            let prest = &rest[rest.len().min(1)..];
            match psub {
                "list" => {
                    let pkgs = cli_ops::list_snippet_packages(ws)?;
                    if opts.json {
                        print_json(&json!({ "packages": pkgs }));
                    } else if pkgs.is_empty() {
                        println!("No snippet packages found.");
                    } else {
                        for p in pkgs {
                            println!("{:<14} {:<24} {}", p.workspace_id, p.name, p.remark);
                        }
                    }
                    Ok(())
                }
                "add" => {
                    let mut name = None;
                    let mut remark = String::new();
                    let mut i = 0;
                    while i < prest.len() {
                        match prest[i].as_str() {
                            "--name" => name = Some(take_opt_value(prest, &mut i, "--name")?),
                            "--remark" => remark = take_opt_value(prest, &mut i, "--remark")?,
                            other => return Err(format!("Unknown flag '{other}' for 'snippets packages add'")),
                        }
                        i += 1;
                    }
                    let name = name.ok_or_else(|| "Missing required --name".to_string())?;
                    let saved = cli_ops::save_snippet_package(name, remark, ws, policy)?;
                    if opts.json {
                        print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
                    } else {
                        println!("Saved snippet package {} ({})", saved.name, saved.id);
                    }
                    Ok(())
                }
                "delete" => {
                    let target = prest.first().ok_or_else(|| {
                        "Usage: sshbox snippets packages delete <id|name> --yes".to_string()
                    })?;
                    let deleted = cli_ops::delete_snippet_package(target, ws, policy, opts.yes)?;
                    if opts.json {
                        print_json(&json!({ "deleted": true, "id": deleted.id, "name": deleted.name }));
                    } else {
                        println!("Deleted snippet package {} ({})", deleted.name, deleted.id);
                    }
                    Ok(())
                }
                other => Err(format!(
                    "Unknown snippets packages subcommand '{other}'. Expected: list, add, delete"
                )),
            }
        }
        other => Err(format!(
            "Unknown snippets subcommand '{other}'. Expected: list, add, delete, run, packages"
        )),
    }
}

async fn handle_docker(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws = opts.workspace.as_deref();
    let pool = SshPool::default();
    match sub {
        "ps" => {
            let host_q = rest
                .first()
                .ok_or_else(|| "Usage: sshbox docker ps <host>".to_string())?;
            let host = cli_core::resolve_host(host_q, ws)?;
            let snap = cli_ops::fetch_docker_snapshot(&pool, &host).await?;
            if opts.json {
                print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
            } else {
                println!(
                    "Docker {} ({} running / {} total)",
                    snap.server_version, snap.running_containers, snap.containers.len()
                );
                for c in snap.containers {
                    let short_id: String = c.id.chars().take(12).collect();
                    println!("{:<14} {:<24} {:<10} {}", short_id, c.name, c.state, c.image);
                }
            }
            Ok(())
        }
        "inspect" => {
            let host_q = rest
                .first()
                .ok_or_else(|| "Usage: sshbox docker inspect <host> <container>".to_string())?;
            let cid = rest
                .get(1)
                .ok_or_else(|| "Usage: sshbox docker inspect <host> <container>".to_string())?;
            let host = cli_core::resolve_host(host_q, ws)?;
            let detail = cli_ops::inspect_docker_container(&pool, &host, cid).await?;
            print_json(&serde_json::to_value(detail).unwrap_or_else(|_| json!({})));
            Ok(())
        }
        "logs" => {
            let host_q = rest.first().ok_or_else(|| {
                "Usage: sshbox docker logs <host> <container> [--tail N] [--timestamps]"
                    .to_string()
            })?;
            let cid = rest.get(1).ok_or_else(|| {
                "Usage: sshbox docker logs <host> <container> [--tail N] [--timestamps]"
                    .to_string()
            })?;
            let mut tail = 200u32;
            let mut timestamps = false;
            let mut i = 2;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--tail" => {
                        let raw = take_opt_value(rest, &mut i, "--tail")?;
                        tail = raw.parse::<u32>().map_err(|_| format!("Invalid --tail '{raw}'"))?;
                    }
                    "--timestamps" | "-t" => timestamps = true,
                    other => return Err(format!("Unknown flag '{other}' for 'docker logs'")),
                }
                i += 1;
            }
            let host = cli_core::resolve_host(host_q, ws)?;
            let (out, count) =
                cli_ops::read_docker_logs(&pool, &host, cid, tail, timestamps, opts.raw).await?;
            if opts.json {
                print_json(&json!({ "containerId": cid, "redactedCount": count, "logs": out }));
            } else {
                print!("{out}");
                if !out.is_empty() && !out.ends_with('\n') {
                    println!();
                }
            }
            Ok(())
        }
        "action" => {
            let host_q = rest.first().ok_or_else(|| {
                "Usage: sshbox docker action <host> <scope> <action> [target]".to_string()
            })?;
            let scope = rest.get(1).ok_or_else(|| {
                "Usage: sshbox docker action <host> <scope> <action> [target]".to_string()
            })?;
            let action = rest.get(2).ok_or_else(|| {
                "Usage: sshbox docker action <host> <scope> <action> [target]".to_string()
            })?;
            let target = rest.get(3).map(String::as_str).unwrap_or("");
            let host = cli_core::resolve_host(host_q, ws)?;
            let snap = cli_ops::run_docker_action(
                &pool,
                &host,
                scope,
                action,
                target,
                "cli:docker_action",
                policy,
                opts.allow_prod,
                opts.yes,
            )
            .await?;
            if opts.json {
                print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
            } else {
                println!(
                    "OK: docker {scope} {action} {target} on {} ({} containers)",
                    host.alias,
                    snap.containers.len()
                );
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown docker subcommand '{other}'. Expected: ps, inspect, logs, action"
        )),
    }
}

async fn handle_metrics(args: &[String], opts: &GlobalOpts) -> Result<(), String> {
    let host_q = args
        .first()
        .ok_or_else(|| "Usage: sshbox metrics <host>".to_string())?;
    let host = cli_core::resolve_host(host_q, opts.workspace.as_deref())?;
    let pool = SshPool::default();
    let m = cli_ops::fetch_host_metrics(&pool, &host).await?;
    if opts.json {
        print_json(&serde_json::to_value(m).unwrap_or_else(|_| json!({})));
    } else {
        println!("{} ({})", host.alias, m.os_name);
        println!("CPU:    {:.1}% ({} cores)", m.cpu_percent, m.cpu_cores);
        println!("RAM:    {} / {} MiB", m.mem_used_mb, m.mem_total_mb);
        println!("Disk:   {:.1} / {:.1} GiB", m.disk_used_gb, m.disk_total_gb);
        println!("Uptime: {}s", m.uptime_seconds);
        println!("Load:   {:.2} {:.2} {:.2}", m.load_one, m.load_five, m.load_fifteen);
    }
    Ok(())
}

async fn handle_ps(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    match sub {
        "kill" => {
            let host_q = rest
                .first()
                .ok_or_else(|| "Usage: sshbox ps kill <host> <pid> [--force]".to_string())?;
            let pid_raw = rest
                .get(1)
                .ok_or_else(|| "Usage: sshbox ps kill <host> <pid> [--force]".to_string())?;
            let pid = pid_raw
                .parse::<u32>()
                .map_err(|_| format!("Invalid PID '{pid_raw}'"))?;
            let force = rest[2..].iter().any(|a| a == "--force" || a == "-9");
            let host = cli_core::resolve_host(host_q, opts.workspace.as_deref())?;
            let pool = SshPool::default();
            let out = cli_ops::kill_remote_process(
                &pool,
                &host,
                pid,
                force,
                "cli:ps_kill",
                policy,
                opts.allow_prod,
                opts.yes,
            )
            .await?;
            if opts.json {
                print_json(&json!({ "ok": true, "pid": pid, "force": force, "output": out }));
            } else {
                println!(
                    "Sent {} to PID {pid} on {}",
                    if force { "SIGKILL" } else { "SIGTERM" },
                    host.alias
                );
            }
            Ok(())
        }
        other => Err(format!("Unknown ps subcommand '{other}'. Expected: kill")),
    }
}

fn handle_logs(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    match sub {
        "" | "list" => {
            let mut query = None;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--query" => query = Some(take_opt_value(rest, &mut i, "--query")?),
                    other => return Err(format!("Unknown flag '{other}' for 'logs list'")),
                }
                i += 1;
            }
            let logs = cli_ops::list_session_logs(query.as_deref())?;
            if opts.json {
                print_json(&json!({ "logs": logs }));
            } else if logs.is_empty() {
                println!("No session logs found.");
            } else {
                for l in logs {
                    println!("{:>10}  {}  ({})", l.size_bytes, l.file_name, l.host_label);
                }
            }
            Ok(())
        }
        "read" => {
            let file_name = rest
                .first()
                .ok_or_else(|| "Usage: sshbox logs read <file> [--offset N] [--max-bytes N]".to_string())?;
            let mut offset = None;
            let mut max_bytes = None;
            let mut i = 1;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--offset" => {
                        let raw = take_opt_value(rest, &mut i, "--offset")?;
                        offset = Some(raw.parse::<u64>().map_err(|_| format!("Invalid --offset '{raw}'"))?);
                    }
                    "--max-bytes" => {
                        let raw = take_opt_value(rest, &mut i, "--max-bytes")?;
                        max_bytes = Some(raw.parse::<u64>().map_err(|_| format!("Invalid --max-bytes '{raw}'"))?);
                    }
                    other => return Err(format!("Unknown flag '{other}' for 'logs read'")),
                }
                i += 1;
            }
            let (page, count) = cli_ops::read_session_log(file_name, offset, max_bytes, opts.raw)?;
            if opts.json {
                print_json(&json!({
                    "fileName": page.file_name,
                    "offset": page.offset,
                    "nextOffset": page.next_offset,
                    "totalBytes": page.total_bytes,
                    "hasMore": page.has_more,
                    "redactedCount": count,
                    "content": page.content,
                }));
            } else {
                print!("{}", page.content);
                if !page.content.is_empty() && !page.content.ends_with('\n') {
                    println!();
                }
            }
            Ok(())
        }
        "delete" => {
            let file_name = rest
                .first()
                .ok_or_else(|| "Usage: sshbox logs delete <file> --yes".to_string())?;
            let remaining = cli_ops::delete_session_log(file_name, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "remaining": remaining.len() }));
            } else {
                println!("Deleted session log '{file_name}'.");
            }
            Ok(())
        }
        "clear" => {
            let mut older_than_days = None;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--older-than-days" => {
                        let raw = take_opt_value(rest, &mut i, "--older-than-days")?;
                        older_than_days = Some(
                            raw.parse::<u64>()
                                .map_err(|_| format!("Invalid --older-than-days '{raw}'"))?,
                        );
                    }
                    other => return Err(format!("Unknown flag '{other}' for 'logs clear'")),
                }
                i += 1;
            }
            let removed = cli_ops::clear_session_logs(older_than_days, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "cleared": true, "removed": removed }));
            } else {
                println!("Removed {removed} session log(s).");
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown logs subcommand '{other}'. Expected: list, read, delete, clear"
        )),
    }
}

async fn handle_vps(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws = opts.workspace.as_deref();
    let pool = SshPool::default();
    let has_sudo_stdin = rest.iter().any(|a| a == "--sudo-password-stdin");
    let sudo_pw_from_stdin = if has_sudo_stdin {
        Some(read_stdin_string()?)
    } else {
        None
    };
    let sudo_pw = cli_advanced::resolve_sudo_password(sudo_pw_from_stdin);
    let clean: Vec<String> = rest
        .iter()
        .filter(|a| a.as_str() != "--sudo-password-stdin")
        .cloned()
        .collect();

    match sub {
        "probe" => {
            let host_q = clean
                .first()
                .ok_or_else(|| "Usage: sshbox vps probe <host> [--sudo-password-stdin]".to_string())?;
            let host = cli_core::resolve_host(host_q, ws)?;
            let res = cli_advanced::vps_probe(&pool, &host, sudo_pw).await?;
            print_json(&serde_json::to_value(res).unwrap_or_else(|_| json!({})));
            Ok(())
        }
        "sshd" => {
            let action = clean.first().map(String::as_str).unwrap_or("get");
            let host_q = clean.get(1).ok_or_else(|| {
                "Usage: sshbox vps sshd get|apply|finish|revert <host> [flags]".to_string()
            })?;
            let host = cli_core::resolve_host(host_q, ws)?;
            match action {
                "get" => {
                    let v = cli_advanced::vps_get_sshd(&pool, &host, sudo_pw).await?;
                    print_json(&serde_json::to_value(v).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "apply" => {
                    let mut file_path = None;
                    let mut i = 2;
                    while i < clean.len() {
                        match clean[i].as_str() {
                            "--file" => file_path = Some(take_opt_value(&clean, &mut i, "--file")?),
                            other => return Err(format!("Unknown flag '{other}' for 'vps sshd apply'")),
                        }
                        i += 1;
                    }
                    let path = file_path.ok_or_else(|| "Missing required --file <sshd.json>".to_string())?;
                    let raw = std::fs::read_to_string(&path)
                        .map_err(|e| format!("Failed to read '{path}': {e}"))?;
                    let desired: SshdSettings = serde_json::from_str(&raw)
                        .map_err(|e| format!("Invalid SshdSettings JSON: {e}"))?;
                    let started = cli_advanced::vps_apply_sshd(
                        &pool,
                        &host,
                        desired,
                        sudo_pw,
                        "cli:vps_sshd_apply",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(started).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "finish" => {
                    let mut new_port = None;
                    let mut i = 2;
                    while i < clean.len() {
                        match clean[i].as_str() {
                            "--port" => {
                                let raw = take_opt_value(&clean, &mut i, "--port")?;
                                new_port = Some(raw.parse::<u16>().map_err(|_| format!("Invalid --port '{raw}'"))?);
                            }
                            other => return Err(format!("Unknown flag '{other}' for 'vps sshd finish'")),
                        }
                        i += 1;
                    }
                    let v = cli_advanced::vps_finish_sshd(
                        &pool,
                        &host,
                        new_port,
                        sudo_pw,
                        "cli:vps_sshd_finish",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(v).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "revert" => {
                    let v = cli_advanced::vps_revert_sshd(
                        &pool,
                        &host,
                        sudo_pw,
                        "cli:vps_sshd_revert",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(v).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                other => Err(format!("Unknown vps sshd action '{other}'")),
            }
        }
        "firewall" => {
            let action = clean.first().map(String::as_str).unwrap_or("list");
            let host_q = clean.get(1).ok_or_else(|| {
                "Usage: sshbox vps firewall list|add|delete|enable|disable <host> [flags]".to_string()
            })?;
            let host = cli_core::resolve_host(host_q, ws)?;
            match action {
                "list" => {
                    let snap = cli_advanced::vps_get_firewall(&pool, &host, sudo_pw).await?;
                    print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "add" => {
                    let mut fw_action = "allow".to_string();
                    let mut source = "Anywhere".to_string();
                    let mut port = None;
                    let mut proto = "tcp".to_string();
                    let mut i = 2;
                    while i < clean.len() {
                        match clean[i].as_str() {
                            "--action" => fw_action = take_opt_value(&clean, &mut i, "--action")?,
                            "--source" => source = take_opt_value(&clean, &mut i, "--source")?,
                            "--port" => port = Some(take_opt_value(&clean, &mut i, "--port")?),
                            "--proto" => proto = take_opt_value(&clean, &mut i, "--proto")?,
                            other => return Err(format!("Unknown flag '{other}' for 'vps firewall add'")),
                        }
                        i += 1;
                    }
                    let port = port.ok_or_else(|| "Missing required --port".to_string())?;
                    let snap = cli_advanced::vps_add_firewall_rule(
                        &pool,
                        &host,
                        fw_action,
                        source,
                        port,
                        proto,
                        sudo_pw,
                        "cli:vps_fw_add",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "delete" => {
                    let mut index: Option<u32> = None;
                    let mut i = 2;
                    while i < clean.len() {
                        match clean[i].as_str() {
                            "--index" => {
                                let raw = take_opt_value(&clean, &mut i, "--index")?;
                                index = Some(raw.parse::<u32>().map_err(|_| format!("Invalid --index '{raw}'"))?);
                            }
                            other => return Err(format!("Unknown flag '{other}' for 'vps firewall delete'")),
                        }
                        i += 1;
                    }
                    let target_idx = index.ok_or_else(|| "Missing required --index <n>".to_string())?;
                    // Enforce policy fail-fast before connecting to fetch rule list.
                    cli_core::check_remote_mutation_allowed(
                        policy,
                        &host,
                        &format!("vps firewall delete #{target_idx}"),
                        true,
                        opts.allow_prod,
                        opts.yes,
                    )?;
                    let snap = cli_advanced::vps_get_firewall(&pool, &host, sudo_pw.clone()).await?;
                    let rule = snap
                        .rules
                        .into_iter()
                        .find(|r| r.index == target_idx)
                        .ok_or_else(|| format!("Firewall rule index {target_idx} not found."))?;
                    let updated = cli_advanced::vps_delete_firewall_rule(
                        &pool,
                        &host,
                        rule,
                        sudo_pw,
                        "cli:vps_fw_delete",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(updated).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "enable" | "disable" => {
                    let enable = action == "enable";
                    let snap = cli_advanced::vps_set_firewall_state(
                        &pool,
                        &host,
                        enable,
                        sudo_pw,
                        "cli:vps_fw_state",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                other => Err(format!("Unknown vps firewall action '{other}'")),
            }
        }
        "keys" => {
            let action = clean.first().map(String::as_str).unwrap_or("list");
            let host_q = clean.get(1).ok_or_else(|| {
                "Usage: sshbox vps keys list|authorize|revoke <host> [args]".to_string()
            })?;
            let host = cli_core::resolve_host(host_q, ws)?;
            match action {
                "list" => {
                    let snap = cli_advanced::vps_get_access_keys(&pool, &host, sudo_pw).await?;
                    print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "authorize" => {
                    let username = clean
                        .get(2)
                        .ok_or_else(|| "Usage: sshbox vps keys authorize <host> <user> (--key LINE | --stdin)".to_string())?;
                    let mut key_line = None;
                    let mut use_stdin = false;
                    let mut i = 3;
                    while i < clean.len() {
                        match clean[i].as_str() {
                            "--key" => key_line = Some(take_opt_value(&clean, &mut i, "--key")?),
                            "--stdin" => use_stdin = true,
                            other => return Err(format!("Unknown flag '{other}' for 'vps keys authorize'")),
                        }
                        i += 1;
                    }
                    let line = if let Some(k) = key_line {
                        k
                    } else if use_stdin {
                        read_stdin_string()?
                    } else {
                        return Err("Provide --key <pubkey-line> or --stdin".to_string());
                    };
                    let snap = cli_advanced::vps_authorize_key(
                        &pool,
                        &host,
                        username.clone(),
                        line,
                        sudo_pw,
                        "cli:vps_keys_auth",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "revoke" => {
                    let username = clean
                        .get(2)
                        .ok_or_else(|| "Usage: sshbox vps keys revoke <host> <user> <key-body>".to_string())?;
                    let key_body = clean
                        .get(3)
                        .ok_or_else(|| "Usage: sshbox vps keys revoke <host> <user> <key-body>".to_string())?;
                    let snap = cli_advanced::vps_revoke_key(
                        &pool,
                        &host,
                        username.clone(),
                        key_body.clone(),
                        sudo_pw,
                        "cli:vps_keys_revoke",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                other => Err(format!("Unknown vps keys action '{other}'")),
            }
        }
        "users" => {
            let action = clean.first().map(String::as_str).unwrap_or("");
            let host_q = clean.get(1).ok_or_else(|| {
                "Usage: sshbox vps users create|lock|unlock|sudo <host> <user> [flags]".to_string()
            })?;
            let username = clean.get(2).ok_or_else(|| {
                "Usage: sshbox vps users create|lock|unlock|sudo <host> <user> [flags]".to_string()
            })?;
            let host = cli_core::resolve_host(host_q, ws)?;
            match action {
                "create" => {
                    let mut sudo_str = "none".to_string();
                    let mut i = 3;
                    while i < clean.len() {
                        match clean[i].as_str() {
                            "--sudo" => sudo_str = take_opt_value(&clean, &mut i, "--sudo")?,
                            other => return Err(format!("Unknown flag '{other}' for 'vps users create'")),
                        }
                        i += 1;
                    }
                    let sudo = cli_advanced::parse_sudo_mode(&sudo_str)?;
                    let snap = cli_advanced::vps_create_user(
                        &pool,
                        &host,
                        username.clone(),
                        sudo,
                        None,
                        sudo_pw,
                        "cli:vps_users_create",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "lock" | "unlock" => {
                    let lock = action == "lock";
                    let snap = cli_advanced::vps_set_user_lock(
                        &pool,
                        &host,
                        username.clone(),
                        lock,
                        sudo_pw,
                        "cli:vps_users_lock",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                "sudo" => {
                    let sudo_str = clean
                        .get(3)
                        .ok_or_else(|| "Usage: sshbox vps users sudo <host> <user> <none|nopasswd|password>".to_string())?;
                    let sudo = cli_advanced::parse_sudo_mode(sudo_str)?;
                    let snap = cli_advanced::vps_set_user_sudo(
                        &pool,
                        &host,
                        username.clone(),
                        sudo,
                        None,
                        sudo_pw,
                        "cli:vps_users_sudo",
                        policy,
                        opts.allow_prod,
                        opts.yes,
                    )
                    .await?;
                    print_json(&serde_json::to_value(snap).unwrap_or_else(|_| json!({})));
                    Ok(())
                }
                other => Err(format!("Unknown vps users action '{other}'")),
            }
        }
        other => Err(format!(
            "Unknown vps subcommand '{other}'. Expected: probe, sshd, firewall, keys, users"
        )),
    }
}

async fn handle_topology(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws = opts.workspace.as_deref();
    match sub {
        "" | "list" => {
            let mut full = false;
            for arg in rest {
                if arg == "--full" {
                    full = true;
                } else {
                    return Err(format!("Unknown flag '{arg}' for 'topology list'"));
                }
            }
            let list = cli_advanced::list_topologies(ws)?;
            if opts.json {
                if full {
                    print_json(&json!({ "topologies": list }));
                } else {
                    let summaries: Vec<Value> = list
                        .iter()
                        .map(cli_advanced::topology_to_summary_json)
                        .collect();
                    print_json(&json!({ "topologies": summaries }));
                }
            } else if list.is_empty() {
                println!("No topology diagrams found.");
            } else {
                println!("{:<14} {:<24} {:<8} {}", "WORKSPACE", "NAME", "NODES", "EDGES");
                for d in list {
                    println!(
                        "{:<14} {:<24} {:<8} {}",
                        d.workspace_id,
                        d.name,
                        d.nodes.len(),
                        d.edges.len()
                    );
                }
            }
            Ok(())
        }
        "get" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox topology get <id|name>".to_string())?;
            let d = cli_advanced::get_topology(target, ws)?;
            print_json(&serde_json::to_value(d).unwrap_or_else(|_| json!({})));
            Ok(())
        }
        "save" => {
            let mut file_path = None;
            let mut i = 0;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--file" => file_path = Some(take_opt_value(rest, &mut i, "--file")?),
                    other => return Err(format!("Unknown flag '{other}' for 'topology save'")),
                }
                i += 1;
            }
            let path = file_path.ok_or_else(|| "Missing required --file <topology.json>".to_string())?;
            let raw = std::fs::read_to_string(&path)
                .map_err(|e| format!("Failed to read '{path}': {e}"))?;
            let diagram: TopologyDiagram = serde_json::from_str(&raw)
                .map_err(|e| format!("Invalid TopologyDiagram JSON: {e}"))?;
            let saved = cli_advanced::save_topology(diagram, ws, policy)?;
            if opts.json {
                print_json(&serde_json::to_value(saved).unwrap_or_else(|_| json!({})));
            } else {
                println!("Saved topology '{}' ({})", saved.name, saved.id);
            }
            Ok(())
        }
        "delete" => {
            let target = rest
                .first()
                .ok_or_else(|| "Usage: sshbox topology delete <id|name> --yes".to_string())?;
            let deleted = cli_advanced::delete_topology(target, ws, policy, opts.yes)?;
            if opts.json {
                print_json(&json!({ "deleted": true, "id": deleted.id, "name": deleted.name }));
            } else {
                println!("Deleted topology '{}' ({})", deleted.name, deleted.id);
            }
            Ok(())
        }
        "discover" => {
            if rest.is_empty() {
                return Err("Usage: sshbox topology discover <host>...".to_string());
            }
            let pool = SshPool::default();
            let report = cli_advanced::discover_live_topology(&pool, rest, ws).await?;
            print_json(&serde_json::to_value(report).unwrap_or_else(|_| json!({})));
            Ok(())
        }
        other => Err(format!(
            "Unknown topology subcommand '{other}'. Expected: list, get, save, delete, discover"
        )),
    }
}

async fn handle_sync(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    match sub {
        "status" => {
            let ws_q = rest
                .first()
                .map(String::as_str)
                .or(opts.workspace.as_deref())
                .ok_or_else(|| "Usage: sshbox sync status <workspace>".to_string())?;
            let status = cli_advanced::get_sync_status(ws_q)?;
            if opts.json {
                print_json(&serde_json::to_value(status).unwrap_or_else(|_| json!({})));
            } else {
                println!(
                    "Workspace '{}': pending={} readOnly={} hasBase={}",
                    ws_q, status.pending_changes, status.read_only, status.has_base
                );
            }
            Ok(())
        }
        "run" => {
            let ws_q = rest
                .first()
                .map(String::as_str)
                .ok_or_else(|| "Usage: sshbox sync run <workspace> [--mode sync|pullOnly] [--message M]".to_string())?;
            let mut mode = "sync".to_string();
            let mut message = None;
            let mut i = 1;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--mode" => mode = take_opt_value(rest, &mut i, "--mode")?,
                    "--message" | "-m" => message = Some(take_opt_value(rest, &mut i, "--message")?),
                    other => return Err(format!("Unknown flag '{other}' for 'sync run'")),
                }
                i += 1;
            }
            let res = cli_advanced::run_sync(ws_q, &mode, message.as_deref(), policy).await?;
            print_json(&serde_json::to_value(res).unwrap_or_else(|_| json!({})));
            Ok(())
        }
        "revert" => {
            let ws_q = rest
                .first()
                .map(String::as_str)
                .ok_or_else(|| "Usage: sshbox sync revert <workspace> --change-id <id>... --yes".to_string())?;
            let mut ids = Vec::new();
            let mut i = 1;
            while i < rest.len() {
                match rest[i].as_str() {
                    "--change-id" => ids.push(take_opt_value(rest, &mut i, "--change-id")?),
                    other => return Err(format!("Unknown flag '{other}' for 'sync revert'")),
                }
                i += 1;
            }
            if ids.is_empty() {
                return Err("Provide at least one --change-id <id>".to_string());
            }
            let status = cli_advanced::revert_sync_changes(ws_q, &ids, policy, opts.yes)?;
            print_json(&serde_json::to_value(status).unwrap_or_else(|_| json!({})));
            Ok(())
        }
        other => Err(format!(
            "Unknown sync subcommand '{other}'. Expected: status, run, revert"
        )),
    }
}

async fn handle_installer(
    sub: &str,
    rest: &[String],
    opts: &GlobalOpts,
    policy: CliPolicy,
) -> Result<(), String> {
    let ws = opts.workspace.as_deref();
    let pool = SshPool::default();
    let mut os_opt = None;
    let mut clean = Vec::new();
    let mut i = 0;
    while i < rest.len() {
        if rest[i] == "--os" {
            let raw = take_opt_value(rest, &mut i, "--os")?;
            os_opt = Some(cli_advanced::parse_host_os(&raw)?);
        } else {
            clean.push(rest[i].clone());
        }
        i += 1;
    }

    match sub {
        "scan" => {
            let host_q = clean
                .first()
                .ok_or_else(|| "Usage: sshbox installer scan <host|local> [--os linux|macos|windows]".to_string())?;
            let scan = cli_advanced::installer_scan(&pool, host_q, ws, os_opt).await?;
            print_json(&serde_json::to_value(scan).unwrap_or_else(|_| json!({})));
            Ok(())
        }
        "search" => {
            let host_q = clean
                .first()
                .ok_or_else(|| "Usage: sshbox installer search <host|local> <query> [--os ...]".to_string())?;
            let query = clean
                .get(1)
                .ok_or_else(|| "Usage: sshbox installer search <host|local> <query> [--os ...]".to_string())?;
            let hits = cli_advanced::installer_search(&pool, host_q, ws, os_opt, Vec::new(), query.clone()).await?;
            print_json(&json!({ "hits": hits }));
            Ok(())
        }
        "install" | "uninstall" => {
            let host_q = clean
                .first()
                .ok_or_else(|| format!("Usage: sshbox installer {sub} <host|local> <manager> <package> [--os ...]"))?;
            let manager = clean
                .get(1)
                .ok_or_else(|| format!("Usage: sshbox installer {sub} <host|local> <manager> <package> [--os ...]"))?;
            let package = clean
                .get(2)
                .ok_or_else(|| format!("Usage: sshbox installer {sub} <host|local> <manager> <package> [--os ...]"))?;
            let action = if sub == "install" {
                InstallAction::Install {
                    manager: manager.clone(),
                    package: package.clone(),
                }
            } else {
                InstallAction::Uninstall {
                    manager: manager.clone(),
                    package: package.clone(),
                }
            };
            let out = cli_advanced::installer_run(
                &pool,
                host_q,
                ws,
                os_opt,
                action,
                cli_advanced::resolve_sudo_password(None),
                "cli:installer",
                policy,
                opts.allow_prod,
                opts.yes,
            )
            .await?;
            if opts.json {
                print_json(&json!({ "ok": true, "output": out }));
            } else {
                print!("{out}");
                if !out.is_empty() && !out.ends_with('\n') {
                    println!();
                }
            }
            Ok(())
        }
        "enable-service" => {
            let host_q = clean
                .first()
                .ok_or_else(|| "Usage: sshbox installer enable-service <host|local> <service> [--os ...]".to_string())?;
            let service = clean
                .get(1)
                .ok_or_else(|| "Usage: sshbox installer enable-service <host|local> <service> [--os ...]".to_string())?;
            let out = cli_advanced::installer_run(
                &pool,
                host_q,
                ws,
                os_opt,
                InstallAction::EnableService {
                    service: service.clone(),
                },
                cli_advanced::resolve_sudo_password(None),
                "cli:installer",
                policy,
                opts.allow_prod,
                opts.yes,
            )
            .await?;
            if opts.json {
                print_json(&json!({ "ok": true, "output": out }));
            } else {
                print!("{out}");
            }
            Ok(())
        }
        "refresh" => {
            let host_q = clean
                .first()
                .ok_or_else(|| "Usage: sshbox installer refresh <host|local> [--os ...]".to_string())?;
            let out = cli_advanced::installer_run(
                &pool,
                host_q,
                ws,
                os_opt,
                InstallAction::Refresh,
                cli_advanced::resolve_sudo_password(None),
                "cli:installer",
                policy,
                opts.allow_prod,
                opts.yes,
            )
            .await?;
            if opts.json {
                print_json(&json!({ "ok": true, "output": out }));
            } else {
                print!("{out}");
            }
            Ok(())
        }
        other => Err(format!(
            "Unknown installer subcommand '{other}'. Expected: scan, search, install, uninstall, enable-service, refresh"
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn help_exists_for_all_top_level_commands() {
        let cmds = [
            "status",
            "workspaces",
            "hosts",
            "exec",
            "sftp",
            "audit",
            "groups",
            "tags",
            "identities",
            "keys",
            "proxies",
            "known-hosts",
            "pf",
            "snippets",
            "docker",
            "metrics",
            "ps",
            "logs",
            "vps",
            "topology",
            "sync",
            "installer",
            "mcp",
        ];
        for cmd in cmds {
            assert!(
                command_help(cmd).is_some(),
                "missing help text for command '{cmd}'"
            );
        }
        assert!(command_help("nonexistent").is_none());
    }

    #[test]
    fn double_dash_preserves_remote_help_flag() {
        let args = vec!["exec", "api", "--", "ls", "--help"]
            .into_iter()
            .map(String::from)
            .collect();
        let (opts, rest) = parse_global_opts(args).unwrap();
        assert!(!opts.help);
        assert_eq!(rest, vec!["exec", "api", "--", "ls", "--help"]);
    }

    #[test]
    fn subcommand_help_flag_sets_help_for_target_command() {
        let args = vec!["hosts", "--help"]
            .into_iter()
            .map(String::from)
            .collect();
        let (opts, rest) = parse_global_opts(args).unwrap();
        assert!(opts.help);
        assert_eq!(rest, vec!["hosts"]);
    }
}
