# Changelog

All notable changes to **SSH Box** are documented in this file.

## [0.6.1] - 2026-12-28

### Added
- **In-App Background & Manual Auto-Updates**: SSH Box now checks for updates automatically while open (every 30 minutes, on window focus/wake, and on network reconnect with a 5-minute cooldown) without force-restarting active sessions, supersedes already-staged updates if a newer release arrives, keeps ready-to-restart banners intact on transient network errors, and adds a 1-click **Check for Updates** / **Restart to Update** control in **Settings → About**.
- **Standalone Cross-Platform `sshbox` CLI (macOS, Windows & Linux)**: Full standalone CLI covering all workspaces even when the SSH Box window is closed (`status`, `workspaces`, `hosts`, `exec`, `sftp`, `groups`, `tags`, `identities`, `keys`, `proxies`, `known-hosts`, `pf`, `snippets`, `docker`, `metrics`, `ps`, `logs`, `audit`, `vps`, `topology`, `sync`, `installer`, `help [command]`, and `--json` output with compact list summaries and `--full` option).
- **Standalone Stdio MCP Server (`sshbox mcp`, 55 Tools)**: JSON-RPC 2.0 stdio MCP server spanning all workspaces with multiplexed `SshPool` reuse, compact summary payloads (`list_hosts`, `list_topologies`), zero secret exposure, automatic secret redaction, and shared `ai-audit.jsonl` persistence for external AI agents (Claude Code, Codex, Cursor, Antigravity).
- **Fail-Fast CLI Policy & One-Click Installer in Settings**: Added `read-only` / `standard` / `full` CLI policy (`--policy`, `SSHBOX_POLICY`, `settings.cliPolicy`) that fails fast on high-risk actions (`--yes`) and production host mutations (`--allow-prod`) without blocking on GUI popups, plus a new **SSH Box CLI & External MCP** section in **Settings → AI Agent** for 1-click install/uninstall (`~/.local/bin/sshbox` on macOS/Linux, `%LOCALAPPDATA%\SSH Box\bin\sshbox.exe` + User `PATH` on Windows) and copyable MCP JSON configuration.
- **Automatic Live Reload for Store & SSH Config Files**: Background store watcher (`store_watcher`) detects external or manual edits to `hosts.json`, `~/.ssh/config`, `resources.json`, `workspaces.json`, `workspace_bindings.json`, `settings.json`, and `known_hosts` with JSON validity guards, 2-tick deletion confirmation, deep-equal bailout, and write-back loop suppression — refreshing UI state automatically within ~500ms without interrupting open SSH terminals or SFTP sessions.

## [0.5.1] - 2026-12-26

### Changed
- **Machine Detail Hub — Integrated Docker Tab**: Moved Docker management out of the top-level sidebar and `ResourcesWorkspace` into each SSH host's **Machine Detail Hub** alongside **Monitor**, **Security**, and **Packages** (removing standalone `Local Machine` Docker management and preserving **AI Diagnose** drawer integration). Rebuilt as a dedicated module (`MachineDockerPanel`, `ContainersView`, `ComposeView`, `DockerResourcesView`, `ContainerInspectDrawer`) featuring:
  - Compact engine status strip replacing the redundant `Overview` tab (version, OS/arch, running/stopped/paused counters, optional `10s`/`30s` auto-refresh, and smart empty states distinguishing missing CLI with a 1-click jump to **Packages** vs daemon unavailable errors).
  - Opens directly on **Containers** with dense table view (default) and cards toggle, instant search, state filters, and collapsible **Compose stack** grouping with stack `Start`/`Restart`/`Stop` controls.
  - Slide-over **Container Inspect** drawer (`inspect_docker_container`) showing full ID, command/entrypoint, restart policy, health status, copyable port mappings, filterable env vars with automatic masking for sensitive keys (per-row reveal/copy), mounts, and networks.
  - Per-item loading spinners, real exit-code error propagation in `docker_action`, confirmation dialogs for all destructive `rm` and `prune` actions, **Image Prune**, and full bilingual VI/EN localization.

### Fixed
- **Packages Tab Search Input Overlap**: Fixed the search icon overlapping placeholder text inside `InstallerStudio` (`pl-10!` override against unlayered `.ui-input` padding).

## [0.5.0] - 2026-12-26

### Added
- **Unified Back/Forward Navigation & View-State Preservation**: Added a cross-view navigation history stack (up to 30 entries) spanning Dashboard, Machine Detail Hub, Resources, Settings, and Terminal tabs with customizable shortcuts (`Ctrl+-` / `Ctrl+Shift+-` on macOS, `Alt+[` / `Alt+]` on Windows/Linux), contextual return pills (`NavReturnPill`), and preserved per-view state when jumping between views.
- **Selective Workspace Sync, Scopes, Review Popover & Pull-Only Mode**: Configure per-workspace **Sync Scopes** (`Machines`, `Notes`, `Topologies`, `Snippets`, `Port Forwards`, `Layouts`—with `Notes` tied to `Machines`) and custom auto-sync debounce delays (`autoSyncDelaySecs`). Added **Sync Review Popover** (`SyncReviewPopover`) to inspect pending added/modified/deleted changes grouped by scope, selectively sync chosen items with dependent Machine/Note pairing (`merge_3way_selective`), write custom Git commit messages, revert individual pending changes back to base (`revert_workspace_sync_changes`), run **Pull Only** syncs (`pullOnly`), and perform delta-only writes.

### Changed
- **Machine Detail Hub — Integrated Security & Packages Tabs**: Consolidated standalone VPS Configuration (`VpsConfigWorkspace`) into each host's **Machine Detail Hub** alongside **Monitor** as dedicated **Security** and **Packages** tabs (`MachineDetailTab`). The new **Security** tab (`MachineSecurityPanel`) provides a unified `sudo` unlock card, live status summary cards for **SSH Login**, **Firewall**, and **Users & SSH Keys**, and shared-session studios (`useVpsHostSession`); the **Packages** tab embeds the host-scoped **Tool Installer** (`InstallerStudio`).

## [0.4.1] - 2026-12-26

### Added
- **Process, External & Cluster-Level Topology Schema**: Extended `TopologyDiagram` (`category`, `note`, `tags`), `TopologyGroup` (`subtitle`, `hostId`, `kind`: `vps`/`cross-vps`/`external`/`logical`, `borderStyle`: `solid`/`dashed`, `note`), `TopologyNode` (`kind`: `machine`/`service`/`process`/`external`, `runtime`, `role`, `env`, `ports`, `domains`, `note`, `metadata`), and `TopologyEdge` (`protocol`, `port`, `note`, `evidence`) with full backward compatibility (`serde` defaults, omitting null fields) for legacy `kind: "machine"` `topologies/*.json` files in Git sync.
- **2-Tab Right Inspector Drawer & Markdown Notes**: Inspect and edit **Details** and auto-saved Markdown **Notes** (Edit/Preview, formatting toolbar, checklists, code copy, Git-synced) across Node, Edge, Group, and Topology selections, featuring Inbound/Outbound jump focus, searchable/copyable domains, `External` warning callouts, metadata editing (secret-key guarded), and quick SSH Terminal launch from nodes or clusters.
- **Multi-Topology Sidebar & Global Search**: Collapsible left **Diagrams** sidebar grouped by `category` with node/edge/`External`/note badges, global cross-diagram search (diagram name, cluster/IP, process, port, domain, note, evidence, `external`) with canvas highlight & jump-to-next, quick filters (`All`, `External`, `Cross-VPS`, `Staging/Test`, `Has Note`), plus quick `Process` and `External` placement in the Palette tab.
- **Batch JSON Import & SVG/PNG Export**: Import single or batch topology JSON files atomically (`save_topologies_batch`, stripping secret metadata keys) and export standalone theme-aware **SVG** or **PNG** images (`export_topology_asset`).

### Changed
- **High-Density Topology Canvas & Smart Auto-Layout**: Crisp 3-line node cards with role accent bars, `staging`/`test`/`external` visual cues, ellipsis-safe cluster headers, **1-hop neighborhood highlight**, **`Focus-only edges`** mode (auto-enabled above 55 edges), automatic edge-label hiding on dense maps, fast dense-graph edge routing for 130+ nodes / 300+ edges, smart cluster-aware **Auto-Layout** (role-tier columns for ≤20 nodes, compact multi-column grid for >20 nodes, macro columns `Primary VPS → Cross-VPS Infra → DB Cluster → EXTERNAL`), and inset-aware **Fit to Screen** with zoom down to 12%.

## [0.4.0] - 2026-12-26

### Added
- **Unified Workspaces & Team Sync (Desktop Milestone 1)**: Switch seamlessly between `Personal` and team/project workspaces synced via **Git Repo** (`System` SSH agent, `SSH Key`, or `HTTPS + PAT` stored in `vault.enc` and injected via ephemeral RAII `GIT_ASKPASS`) or **Shared Folder** (iCloud / Dropbox / Google Drive / NAS) with atomic writes, canonical JSON + Markdown notes sync, 3-way conflict resolution (`SyncConflictModal`), Pre-Push Secret Guard (`SecretGuardModal`), read-only workspace protection, unsynced `↑N` change indicator, optional debounced auto-sync on edit, and strict credential isolation (passwords, keys, identities, proxies, `startupCommand`/`envVars`, and `~/.ssh/config` never sync).
- **1-Click Copy IP & Dedicated Address Strip**: Copy bare hostnames/IPs directly (without `user@` or `ssh`) across **Dashboard** and **Machines** cards, tables, and WYSIWYG Quick-Peek Details (`IP` and `SSH` rows).
- **Smart Auto-Monitoring Safeguards**: Active-workspace-scoped telemetry polling with remote concurrency cap (max 8 parallel probes + startup stagger), pre-flight missing-auth skip, automatic auth-error / host-key circuit breaker (prevents `fail2ban` lockouts & 2FA prompt spam), unsupported-host detection, exponential backoff (`5s → 120s`) on offline hosts, live `telemetry-status` badges, 1-click Retry, and per-host Pause/Resume monitor control inside Details.

### Changed
- **Redesigned Dashboard & Machines Ticket UX**: Differentiated `List` (command table), `Compact` (recessed 1-row `CPU · RAM · Disk` bar tiles with high-contrast tracks and hover tooltips), and `Grid` (220° precision arc gauges with live CPU/RAM sparklines, 10-segment Disk capacity meter, real specs, and wrap-safe Uptime/Network/Tags footer). Removed redundant card-level monitor toggles, note badges, and Localhost monitoring (Local remains Terminal-only).
- **Responsive Details Dock & Navigator Rail Motion**: Upgraded Quick-Peek Details and left Quick Views / Folders / Tags rail to 1-shot layout reserve + GPU-composited slides + FLIP card transitions (eliminating List reflow stutter and desktop card overlap), added clear selected-card / active-row animations, smooth folder tree accordions, and grounded hover polish.

## [0.3.1] - 2026-12-24

### Changed
- **Single-Keychain Master Key Vault (`vault.enc`)**: Passwords, SSH key passphrases, proxy credentials, and API keys are now stored in a local AES-256-GCM encrypted vault (`vault.enc`, atomic `0600` writes on Unix) unlocked by a single OS Keychain master key (`vault:master-key`), reducing macOS ad-hoc signed update Keychain prompts to at most one.
- **Automatic Legacy Secret Migration**: Existing per-item OS Keychain entries (including pre-rename `com.darien.sshbox` entries) and legacy fallback entries are transparently migrated into `vault.enc` on first read and cleaned up afterward, with strict protection against overwriting `vault.enc` if the master key is missing.
- **Documentation**: Updated `README.md` and `README.vi.md` to document the encrypted vault architecture and macOS update Keychain prompt behavior.

## [0.3.0] - 2026-12-24

### Added
- **App Dark / Light / System Theme Mode**: Independent `Dark`, `Light`, and `System` appearance modes with remembered dark/light surface theme pairs (6 app themes: `Zinc`, `Obsidian`, `Carbon`, `Midnight`, `Daylight`, `Paper`), zero-flash startup theme initialization (`index.html`), native window theme sync (`core:window:allow-set-theme`), and a 1-click titlebar mode toggle—completely decoupled from terminal color presets.
- **Fleet Overview Dashboard & Unified Machines Workspace**: Redesigned **Dashboard** fleet overview and **Machines** inventory views featuring `List`, `Compact`, and `Grid` layouts, collapsible folder rail, quick filters (`All`, `Custom`, `SSH Config`, `Routed`, `Notes`, `Pinned`), sorting, grouping, host pinning, circular live telemetry gauges, and 1-click SSH command copy.
- **Collapsible App Sidebar & Streamlined Titlebar UX**: Collapsible left navigation sidebar (`AppSidebar`) with animated toggle glyph, floating tooltips, active tunnels indicator, Settings sub-navigation, customizable `Toggle Sidebar` shortcut (`⌘B` / `Ctrl+Shift+B`), unified header **Tools** menu (`System Monitor`, `SFTP File Manager`, `Broadcast Input`), and consolidated terminal pane overflow actions (`More Actions` / `Touch Extra Keys`).

### Changed
- **Obsidian Dark & Zinc Light Design System & Unified Terminal/TUI Chrome**: Harmonized desktop UI surfaces, custom `SelectField` dropdowns, and unified Terminal/TUI pane chrome across App, AI Drawer, Dashboard, SFTP, Split Workspace, Terminal, Topology Canvas, and VPS Config.
- **Redesigned Documentation**: Updated `README.md` and `README.vi.md` with adaptive dark/light SVG visuals focused on end-user workflows.

## [0.2.10] - 2026-12-24

### Added
- **Cluster Topology Map**: Visual network & cluster map workspace under **Resources** with sticky clusters/groups, machine & virtual service presets (`Internet`, `Load Balancer`, `Firewall`, `Gateway`, `Database`, `Cache`, `Storage`, `Service`), smart auto-route overlays from SSH Jump (`ProxyJump`) & Port Forwarding rules, customizable curved/straight/orthogonal edges with draggable anchors, Inspector panel, 40-step Undo/Redo (`⌘Z`/`⌘⇧Z`), and JSON export/import bundles.
- **Topology AI Assistant (8 Scoped MCP Tools & Live Diff Preview)**: Dedicated `topology` workspace scope inside the AI Drawer (isolated from the 19 host tools) exposing `get_topology_context`, `list_topology_inventory` (with `isConnected` status & redacted host notes toggle), `get_host_notes`, `get_topology_diagram`, `audit_topology_diagram`, `get_topology_auto_routes`, and `propose_topology_patch` with deterministic incremental/layered layout and live ghost/diff preview on `TopologyCanvas` before clicking **Apply**.
- **Live Multi-Host Topology Discovery (`discover_live_topology`)**: Fixed read-only POSIX probes (`ss`/`lsof`/`netstat` listening & `ESTABLISHED` TCP, interface IPs filtering loopback/Docker/macOS VM bridges, and compact Docker published ports) restricted strictly to active SSH sessions (max 5 hosts, concurrency 3, 15s/host, 45s total), gated by a dedicated **Discovery Approval Card** with per-host checkboxes and `PROD` badges/warnings, bidirectional edge inference (`confirmed` solid vs `inferred` dashed), secret redaction, `<untrusted_topology_discovery>` wrapping, and persistent Audit Log entries.

## [0.2.9] - 2026-12-24

### Added
- **Per-Machine Markdown Notes**: Keep one Markdown runbook page per saved machine (`custom` and `~/.ssh/config`) with Edit/Preview toggle, quick formatting toolbar, interactive task checklists (`- [ ]` / `- [x]`), zero-dependency XSS-safe Markdown rendering (safe `http`/`https` links only), fenced code blocks with 1-click Copy and Paste-to-Terminal (without auto-Enter), debounced auto-save with safe host-switch flushing, and full bilingual VI/EN UI.
- **Terminal Right Drawer & Machines Modal**: Access and edit notes directly alongside an active SSH session (mutually exclusive with Monitor and AI drawers, with an amber indicator dot when a host has a note) or from Machines List and Grid views (`Esc` to close), plus note search across Machines, Host Sidebar, and Command Palette.
- **Export & Import Bundle Support**: Machine notes (`note`, `noteUpdatedAt`) are automatically included in machine export/import JSON bundles with Note badges and summary counts in the transfer modal; importing legacy backups with empty notes preserves existing local notes.

## [0.2.8] - 2026-12-19

### Added
- **Built-in AI Assistant (Sidebar & Embedded Terminal)**: Opt-in AI Sidebar supporting API Key / Local Ollama (Ollama, OpenAI-compatible, Anthropic, MiniMax) and ACP tools (OpenCode, Gemini CLI, Claude Agent, Codex), plus embedded interactive AI Terminal (Claude Code, Codex, OpenCode) with full macOS Vietnamese IME support (Telex/VNI, EVKey/OpenKey).
- **Local Session-Scoped MCP Bridge (19 Structured Tools)**: Ephemeral loopback MCP server (`127.0.0.1` + 256-bit Bearer token) exposing 19 host-scoped tools: active context, terminal tail, host diagnostics, Docker logs & gated lifecycle (`start`/`stop`/`restart`), systemd/journalctl inspection & gated lifecycle (`start`/`stop`/`restart`/`reload`), listening ports, SFTP directory listing/search/read, **SFTP Diff-Preview file edits with automatic timestamped backup & 1-click Rollback**, read-only **VPS Security Audit** & **`vps_guard` anti-lockout dry-run**, Snippets search, Port Forwarding rules, and host-scoped Session Logs search.
- **Safety, Audit Persistence & 1-to-1 Split-Pane Isolation**: Approval Gate with `PROD` host protection and deterministic risk classification, pure-Rust secret redactor, persistent redacted AI Audit Log (`ai-audit.jsonl` + `session-logs/ai-audit-<host>.log`), per-pane isolated chat threads with `#1`/`#2` & `✦ AI` badges, and pinned Terminal AI target with explicit switch banner.

### Changed
- Optimized desktop layouts across Settings, VPS Config, Dashboard, and Resources; simplified AI settings into mode-scoped progressive disclosure; fixed approval queue overflow clipping and MCP server restart/StrictMode lifecycle race.

## [0.2.7] - 2026-12-19

### Added
- **Automatic Zero-Click Updates**: Downloads new releases automatically on launch with a live progress pill in the header. Installs and relaunches immediately when no SSH/terminal tabs are open; when active SSH sessions exist, defers restart without interrupting sessions (applies silently on disk for macOS/Linux, applies on window close for Windows NSIS, plus a header restart pill to restart immediately).
- **Post-Update Changelog Popup**: Automatically opens a bilingual "What's New" modal on the first launch after upgrading to a newer version (never shown on fresh installs or dev downgrades), supporting multi-version jumps, bundled `CHANGELOG.md` entries, and fallback release notes from `latest.json`.
- **In-App Changelog History**: Added a **View Changelog** button in **Settings → About** to browse full release history anytime (`Esc` to close).

### Changed
- Updated `.github/workflows/release.yml` to populate the `notes` field in `latest.json` from `CHANGELOG.md` (with automatic GitHub release notes fallback).
- Added `core:window:allow-destroy` to `src-tauri/capabilities/desktop.json` to support deferred update installation on Windows window close.

## [0.2.6] - 2026-12-19

### Added
- **SSH Jump Host (`ProxyJump`) & Connection Proxy (SOCKS5 / HTTP CONNECT)**:
  - Real multi-hop bastion chaining over `channel_open_direct_tcpip` with cycle detection and max depth guard.
  - Parses `ProxyJump` directives from `~/.ssh/config` (single hop, comma-separated multi-hop, inline `user@host:port`, wildcard inheritance, ignores `none`).
  - Real RFC 1928/1929 SOCKS5 handshake (no-auth & username/password from vault) and HTTP CONNECT handshake preserving trailing SSH banner bytes.
  - Port Forwarding rules now honor `connectionProxyProfileId` using isolated SSH sessions.
  - Route badges and tooltips (`via Bastion` / `via SOCKS5` / `via HTTP` / cycle warning) on Host cards, Host edit form preview, Terminal pane header, and real Jump/Proxy Test Connection.
- **Session Logs Viewer & Full-Text Search**:
  - Browse recorded `session-logs/*.log` files from Resources or directly from the Terminal pane header (`Esc` to close).
  - Full-text search across host labels and file contents, UTF-8-safe paginated reading, level filters (`All`/`Error`/`Warn`/`Info`), line wrap, Copy, Download `.log`, single-file delete, and cleanup (`> 7 days`, `> 30 days`, `Clear all`).
- **SFTP Multi-Select, Drag-and-Drop & Transfer Queue**:
  - Bulk Upload, Download, `chmod`, and Delete with checkbox, Shift-click, and Cmd/Ctrl-click selection.
  - Cross-pane drag-and-drop into panes or specific folders, plus OS drag-and-drop while transfers are active.
  - Collapsible Transfer Queue showing running/queued/completed/failed/cancelled counts, live speed, progress bar, Cancel (`sftp_cancel_transfer`), Retry, Retry Failed, and Clear Done.
- **Terminal Auto-Reconnect & Custom Keyword Highlight Rules**:
  - Exponential backoff auto-reconnect banner (`2s → 4s → 8s → 16s → 30s`, max 8 attempts) on unexpected SSH disconnects with **Reconnect now** / **Cancel**, preserving existing scrollback.
  - Configurable literal/regex keyword highlight rules (defaults: `ERROR`, `FATAL`, `WARN`, `PROD`) with semantic Dark/Light CSS tokens, Settings editor, quick Terminal header toggle, and live xterm decorations.
- **Wave 1 & Wave 2 Productivity Upgrades**:
  - Quick Connect parser (`user@host:port` / `ssh ...`) in Command Palette.
  - Parameterized Snippets (`{{var:default}}`).
  - Advanced Terminal Search (`Aa`, `\b`, `.*`).
  - Syntax-highlighted SFTP Code Editor.
  - Saved Workspaces (layout serialize/restore without persisting secrets).
  - Live Docker Container Logs viewer (`-f`, timestamps, filter, search, download `.log`).
  - Nested Host Folders and Bulk Edit Hosts modal.
  - Tunnel health checks and auto-reconnect with exponential backoff.

### Changed
- Full Obsidian Dark and Zinc Light semantic CSS token coverage across new Wave 1–3 components.
- Complete bilingual VI/EN localization for all new features and modals (`Esc` closes every modal).
- Updated `README.md` and `README.vi.md` to reflect Wave 1–3 capabilities and Linux downloads.
- Added automated **Linux (`x86_64`)** release builds (`ssh-box.AppImage` + `ssh-box.deb` + `linux-x86_64` updater entry in `latest.json`) on `ubuntu-22.04` in `.github/workflows/release.yml`.

## [0.2.5] and earlier
- Automated GitHub Actions releases for macOS Universal (`.dmg` + `.app.tar.gz`) and Windows NSIS (`-setup.exe`) with Tauri updater (`latest.json`).
- Apache-2.0 license, redesigned About page, and live terminal output streaming with progress bar for Tool Installer (PR #12, PR #14).
