<a id="top"></a>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/hero-banner-light.svg" />
  <img alt="SSH Box — The Modern Native SSH Client, Topology Studio & AI Server Workspace" src="docs/readme/hero-banner-dark.svg" width="100%" />
</picture>

<br />

<p align="center">
  <strong>🌐 English</strong>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="README.vi.md"><strong>🇻🇳 Tiếng Việt</strong></a>
</p>

<p align="center">
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest"><img alt="Latest Release" src="https://img.shields.io/github/v/release/nvdnvd00/ssh-box?style=flat-square&logo=github&label=release&color=2563eb" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/releases"><img alt="Total Downloads" src="https://img.shields.io/github/downloads/nvdnvd00/ssh-box/total?style=flat-square&label=downloads&color=4f46e5" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/nvdnvd00/ssh-box?style=flat-square&label=stars&color=0891b2" /></a>
  <a href="#download"><img alt="Platforms" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-10b981?style=flat-square" /></a>
  <a href="#build"><img alt="Built with Rust & Tauri v2" src="https://img.shields.io/badge/built%20with-Rust%20%C2%B7%20Tauri%20v2-8b5cf6?style=flat-square&logo=rust&logoColor=white" /></a>
  <a href="LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-f59e0b?style=flat-square" /></a>
</p>

<p align="center">
  <a href="#download"><strong>⬇️ Download</strong></a>
  &nbsp;·&nbsp;
  <a href="#features"><strong>✨ Features</strong></a>
  &nbsp;·&nbsp;
  <a href="#topology"><strong>🗺️ Topology</strong></a>
  &nbsp;·&nbsp;
  <a href="#ai-mcp"><strong>🤖 AI &amp; MCP</strong></a>
  &nbsp;·&nbsp;
  <a href="#themes"><strong>🎨 Themes</strong></a>
  &nbsp;·&nbsp;
  <a href="#shortcuts"><strong>⌨️ Shortcuts</strong></a>
  &nbsp;·&nbsp;
  <a href="#build"><strong>🛠️ Build</strong></a>
</p>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-workspace-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/hero-workspace-light.svg" />
  <img alt="SSH Box workspace showing nested host sidebar, split SSH and local terminal panes, live network telemetry, and local MCP AI diff preview" src="docs/readme/hero-workspace-dark.svg" width="100%" />
</picture>

<br />

<table>
  <tr>
    <td align="center" width="25%">
      <strong>⚡ Native Core</strong><br />
      <sub>Rust + Tauri v2 + WebGL<br />macOS, Windows &amp; Linux</sub>
    </td>
    <td align="center" width="25%">
      <strong>🤖 27 Local MCP Tools</strong><br />
      <sub>19 Host + 8 Topology<br /><code>127.0.0.1</code> Bearer Loopback</sub>
    </td>
    <td align="center" width="25%">
      <strong>🛡️ Anti-Lockout Guard</strong><br />
      <sub>Preview <code>old → new</code> diffs<br />Auto-verify &amp; rollback</sub>
    </td>
    <td align="center" width="25%">
      <strong>🔐 Zero-Cloud Keychain</strong><br />
      <sub>macOS · Windows · Linux<br />No accounts, no lock-in</sub>
    </td>
  </tr>
</table>

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

## ⚡ Replace 6 Fragmented Tools with One Native Workspace

Instead of juggling a terminal emulator, an SFTP client, a monitoring agent, a diagramming app, manual hardening checklists, and copy-pasted AI prompts, **SSH Box** unifies your entire server workflow inside one cohesive, native desktop app.

| Workflow | Traditional Fragmented Setup | With SSH Box |
| :--- | :--- | :--- |
| **SSH & Split Terminal** | Terminal app + manual `ssh` flags + lost sessions | GPU-accelerated split panes, Saved Workspaces, auto-reconnect & `tmux` |
| **File Transfers & Edits** | Separate SFTP client + download / edit / re-upload | Dual-pane drag-and-drop SFTP, Transfer Queue & built-in code editor |
| **Health & Docker Logs** | Open extra tabs to run `htop`, `df`, `docker logs` | Live CPU / RAM / Disk / RX-TX dashboard & streaming Docker logs (`-f`) |
| **Cluster Architecture** | Stale diagrams in external whiteboard tools | Interactive Topology Map with auto-routes & live multi-host discovery |
| **Server Hardening** | Risky manual edits to `sshd_config` & firewall rules | Visual config studio with `old → new` preview & anti-lockout rollback |
| **AI Ops Assistance** | Copy-pasting raw logs & secrets into web chats | Scoped local MCP bridge, diff preview, `PROD` gate & secret redaction |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="features"></a>

## ✨ Features

### 01 · GPU-Accelerated Terminal, Split Panes & Power Workflow

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>🖥️ Split Workspace &amp; Saved Layouts</h4>
      <p>Split any tab vertically or horizontally into parallel SSH and local shell panes. Save and restore full workspace tab layouts without persisting credentials.</p>
      <h4>⌘K Quick Connect &amp; Regex Search</h4>
      <p>Jump straight into servers from the <strong>Command Palette</strong> using <code>user@host:port</code> or <code>ssh ...</code> syntax. Search terminal scrollback with case sensitivity (<code>Aa</code>), whole word (<code>\b</code>), and regex (<code>.*</code>).</p>
    </td>
    <td width="50%" valign="top">
      <h4>🔄 Resilient Sessions &amp; Logging</h4>
      <p>Automatic reconnect with exponential backoff (<code>2s → 30s</code>, preserving scrollback), optional auto-<code>tmux</code> persistence, custom <strong>Keyword Highlight Rules</strong> (<code>ERROR</code>, <code>WARN</code>, <code>FATAL</code>, <code>PROD</code>), and a full-text <strong>Session Logs Viewer</strong>.</p>
      <h4>🗂️ Nested Folders &amp; Machine Notes</h4>
      <p>Organize hosts inside nested folders, update multiple servers with <strong>Bulk Edit</strong>, and keep XSS-safe <strong>Per-Machine Markdown Notes</strong> with checklists, 1-click paste-to-terminal, and JSON bundle export/import.</p>
    </td>
  </tr>
</table>

<br />

<a id="topology"></a>

### 02 · Cluster Topology Map & Live Multi-Host Discovery

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-topology-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-topology-light.svg" />
  <img alt="Cluster Topology Map with sticky clusters, animated traffic edges, ProxyJump and Port Forward overlays, and live discovery approval card" src="docs/readme/feature-topology-dark.svg" width="100%" />
</picture>

- **Visual Infrastructure Canvas:** Build interactive cluster maps under **Resources** with sticky groups, machine cards, and virtual service presets (`Internet`, `Load Balancer`, `Firewall`, `Gateway`, `Database`, `Cache`, `Storage`, `Service`).
- **Smart Auto-Route Overlays:** Automatically draws live **SSH Jump (`ProxyJump`)** and **Port Forwarding** paths over your diagram with draggable curved, straight, or orthogonal edges and 40-step Undo/Redo (<kbd>⌘Z</kbd> / <kbd>⌘⇧Z</kbd>).
- **AI-Powered Live Discovery:** Run read-only POSIX probes across active SSH sessions to detect listening ports, Docker published ports, and `ESTABLISHED` TCP links—reviewing every proposed node and edge in a dedicated **Discovery Approval Card** before applying.

<details>
<summary><strong>▸ Deep dive: Live discovery guardrails &amp; edge inference</strong></summary>

<br />

- Fixed, read-only probes (`ss` / `lsof` / `netstat`, interface IPs filtering loopback/Docker/VM bridges, and compact Docker ports).
- Strictly limited to active SSH sessions (**max 5 hosts**, concurrency 3, 15s per host / 45s total timeout).
- Distinguishes bidirectional **confirmed** edges (solid) from **inferred** edges (dashed) with `PROD` badges and warnings on every host checkbox.
- Secret redaction, `<untrusted_topology_discovery>` wrapping, live ghost diff preview on the canvas, persistent Audit Log entries, and JSON export/import bundles.

</details>

<br />

<a id="ai-mcp"></a>

### 03 · Built-in AI Assistant & 27-Tool Local MCP Bridge

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-ai-mcp-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-ai-mcp-light.svg" />
  <img alt="Architecture diagram of SSH Box AI Sidebar and Embedded AI Terminal connecting via a loopback MCP bridge to 19 host tools and 8 topology tools" src="docs/readme/feature-ai-mcp-dark.svg" width="100%" />
</picture>

- **Two Opt-In Modes:** Use the native **AI Sidebar** (Ollama, OpenAI-compatible, Anthropic, MiniMax, or ACP agents: OpenCode, Gemini CLI, Claude Agent, Codex) or the **Embedded AI Terminal** (Claude Code, Codex, OpenCode) with full macOS Vietnamese IME support.
- **Zero-Trust Loopback Isolation:** Connects exclusively over an ephemeral `127.0.0.1` MCP bridge with a 256-bit Bearer token. Topology AI and Host AI run in strictly separated scopes—Topology AI never receives shell or SFTP execution tools.
- **Built-In Safety Guarantees:** 1-to-1 split-pane isolation (`#1`/`#2` & `✦ AI` badges), deterministic Approval Gate with `PROD` host protection, pure-Rust secret redaction, automatic timestamped backups with 1-click Rollback on file edits, and persistent redacted Audit Logs.

<details>
<summary><strong>▸ Expand full list: 19 Host MCP Tools &amp; 8 Topology MCP Tools</strong></summary>

<br />

**Host Scope (19 Tools)**

| Category | Tools |
| :--- | :--- |
| **Context & Diagnostics** | `get_active_context`, `read_terminal_tail`, `get_host_diagnostics`, `list_listening_ports` |
| **Containers & Services** | `read_docker_logs`, `manage_docker_container`, `inspect_systemd_services`, `manage_systemd_service` |
| **Command Execution** | `stage_command`, `run_ssh_command` *(approval-gated)* |
| **Remote Files & Safe Edits** | `list_remote_dir`, `search_remote_files`, `read_remote_file`, `propose_file_edit` *(diff + backup + rollback)* |
| **Security & App Data** | `inspect_vps_security`, `check_vps_change_safety`, `search_snippets`, `list_port_forwards`, `search_session_logs` |

**Topology Scope (8 Tools — Isolated)**

| Category | Tools |
| :--- | :--- |
| **Inspection & Context** | `get_topology_context`, `list_topology_inventory`, `get_host_notes`, `get_topology_diagram` |
| **Audit & Auto-Routes** | `audit_topology_diagram`, `get_topology_auto_routes` |
| **Preview & Live Discovery** | `propose_topology_patch` *(ghost diff preview)*, `discover_live_topology` *(gated multi-host probe)* |

</details>

<br />

### 04 · Live Telemetry, Docker, Visual VPS Hardening & Dual-Pane SFTP

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-ops-sftp-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-ops-sftp-light.svg" />
  <img alt="Three bento cards displaying live server telemetry and Docker containers, visual VPS hardening with anti-lockout verification, and dual-pane SFTP with syntax-highlighted editor" src="docs/readme/feature-ops-sftp-dark.svg" width="100%" />
</picture>

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>📊 Live Telemetry &amp; Docker Control</h4>
      <p>Track per-core CPU load, RAM &amp; Swap, Disk usage, live RX/TX throughput, CPU temperature, and top processes. Manage containers/images and stream live Docker logs (<code>-f</code>, timestamps, search, filter, download <code>.log</code>).</p>
      <h4>🛡️ Safe VPS Hardening (Multi-OS)</h4>
      <p>Visually manage <strong>SSH settings</strong>, <strong>Firewall rules</strong>, and <strong>Users &amp; SSH Keys</strong> on Linux, macOS, and Windows. Preview every <code>old → new</code> diff—SSH Box verifies connectivity before committing and rolls back automatically if a change would lock you out.</p>
    </td>
    <td width="50%" valign="top">
      <h4>📂 Dual-Pane SFTP &amp; Code Editor</h4>
      <p>Browse Local ↔ Remote side-by-side with multi-select bulk Upload, Download, <code>chmod</code>, and Delete. Drag-and-drop between panes or straight from your OS, backed by a collapsible <strong>Transfer Queue</strong> (speed, progress, cancel, retry).</p>
      <h4>🧰 Built-in Syntax Editor</h4>
      <p>Edit remote config files and scripts directly inside SSH Box with syntax highlighting and visual permission controls—no external editor detour required.</p>
    </td>
  </tr>
</table>

<details>
<summary><strong>▸ One-Click Tool Installer catalog</strong></summary>

<br />

Audit missing security and developer packages on remote servers or your local machine and batch-install them with live streaming terminal output and progress bars:
`UFW` · `Fail2ban` · `Unattended Upgrades` · `Docker` · `Git` · `Node.js` · `Nginx` · `Tailscale` · `Claude Code` · `tmux` · `ripgrep` · `htop` — and more.

</details>

<details>
<summary><strong>▸ Keychain Security &amp; Network Toolbox</strong></summary>

<br />

- **Instant `~/.ssh/config` Sync:** Imports existing hosts (including single and multi-hop `ProxyJump` directives) and organizes them cleanly with nested folders and color tags.
- **Native OS Keychain:** Passwords and SSH key passphrases are stored in **macOS Keychain**, **Windows Credential Manager**, or **Linux Secret Service**.
- **Full SSH Toolkit:** Built-in **SSH Key Generator**, reusable **Identities**, multi-hop **Jump Hosts (Bastion)** with cycle detection & route badges, **SOCKS5 / HTTP CONNECT Proxies**, visual **Port Forwarding** (`Local`, `Remote`, `Dynamic`) with health checks & auto-reconnect, **Parameterized Snippets** (`{{var:default}}`), and **Encrypted Backup Export/Import**.

</details>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="themes"></a>

## 🎨 Themes, Accents & Customization

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/themes-gallery-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/themes-gallery-light.svg" />
  <img alt="Gallery of 5 SSH Box app themes, 6 accent colors, and 8 terminal color presets" src="docs/readme/themes-gallery-dark.svg" width="100%" />
</picture>

<p align="center">
  <strong>Nerd Fonts Ready</strong> (<code>SF Mono</code>, <code>JetBrains Mono</code>, <code>Menlo</code>, <code>Fira Code</code>)
  &nbsp;·&nbsp;
  <strong>Customizable Keybindings</strong>
  &nbsp;·&nbsp;
  <strong>Instant EN / VI Localization</strong>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="download"></a>

## ⬇️ Download

Download the latest release from [**GitHub Releases**](https://github.com/nvdnvd00/ssh-box/releases/latest):

<p align="center">
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.dmg"><img alt="Download for macOS (Universal .dmg)" src="docs/readme/dl-macos.svg" width="215" /></a>&nbsp;
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box-setup.exe"><img alt="Download for Windows (64-bit .exe)" src="docs/readme/dl-windows.svg" width="215" /></a>&nbsp;
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.AppImage"><img alt="Download for Linux (.AppImage)" src="docs/readme/dl-linux-appimage.svg" width="215" /></a>&nbsp;
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.deb"><img alt="Download for Linux (.deb)" src="docs/readme/dl-linux-deb.svg" width="215" /></a>
</p>

> [!TIP]
> - **macOS First Launch:** If Gatekeeper blocks the app on first open, run:
>   ```bash
>   xattr -cr "/Applications/SSH Box.app"
>   ```
> - **Linux AppImage:** Make the file executable before launching:
>   ```bash
>   chmod +x ssh-box.AppImage && ./ssh-box.AppImage
>   ```
> - **Zero-Click Auto-Updates & Changelog:** SSH Box downloads updates in the background without interrupting open SSH sessions and shows a bilingual **What's New** popup after upgrading (also available anytime in **Settings → About**).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="shortcuts"></a>

## ⌨️ Keyboard Shortcuts

All shortcuts can be customized in **Settings → Shortcuts**.

| Action | macOS | Windows / Linux |
| :--- | :---: | :---: |
| **Command Palette** | <kbd>⌘</kbd> <kbd>K</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd> |
| **New Local Tab** | <kbd>⌘</kbd> <kbd>T</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd> |
| **Split Vertically / Horizontally** | <kbd>⌘</kbd> <kbd>D</kbd> &nbsp;/&nbsp; <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>D</kbd> | <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>=</kbd> &nbsp;/&nbsp; <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>-</kbd> |
| **Close Active Pane** | <kbd>⌘</kbd> <kbd>W</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>W</kbd> |
| **Next / Previous Pane** | <kbd>⌘</kbd> <kbd>]</kbd> &nbsp;/&nbsp; <kbd>⌘</kbd> <kbd>[</kbd> | <kbd>Alt</kbd> + <kbd>→</kbd> &nbsp;/&nbsp; <kbd>Alt</kbd> + <kbd>←</kbd> |
| **Next / Previous Tab** | <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>]</kbd> &nbsp;/&nbsp; <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>[</kbd> | <kbd>Ctrl</kbd> + <kbd>Tab</kbd> &nbsp;/&nbsp; <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Tab</kbd> |
| **Switch to Tab 1 – 9** | <kbd>⌘</kbd> <kbd>1</kbd> … <kbd>9</kbd> | <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>1</kbd> … <kbd>9</kbd> |
| **Toggle Server Monitor** | <kbd>⌘</kbd> <kbd>I</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>I</kbd> |
| **Find in Terminal** | <kbd>⌘</kbd> <kbd>F</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> |
| **Open Settings** | <kbd>⌘</kbd> <kbd>,</kbd> | <kbd>Ctrl</kbd> + <kbd>,</kbd> |

<a id="build"></a>

## 🛠️ Tech Stack & Build from Source

<p>
  <img alt="Rust" src="https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white" />
  <img alt="Tauri v2" src="https://img.shields.io/badge/Tauri%20v2-24C8DB?style=flat-square&logo=tauri&logoColor=0f172a" />
  <img alt="React 18" src="https://img.shields.io/badge/React%2018-61DAFB?style=flat-square&logo=react&logoColor=0f172a" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS v4" src="https://img.shields.io/badge/Tailwind%20v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" />
  <img alt="xterm.js" src="https://img.shields.io/badge/xterm.js-16161e?style=flat-square&logo=gnubash&logoColor=34d399" />
  <img alt="russh" src="https://img.shields.io/badge/russh-4f46e5?style=flat-square" />
</p>

Requires **Node.js 20+** and **Rust (stable)**.

```bash
git clone https://github.com/nvdnvd00/ssh-box.git
cd ssh-box
npm install

# Run in development mode
npx tauri dev

# Build desktop installer
npx tauri build
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

## 📈 Star History

<div align="center">

<a href="https://star-history.com/#nvdnvd00/ssh-box&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=nvdnvd00/ssh-box&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=nvdnvd00/ssh-box&type=Date" />
    <img alt="SSH Box Star History Chart" src="https://api.star-history.com/svg?repos=nvdnvd00/ssh-box&type=Date&theme=dark" width="82%" />
  </picture>
</a>

</div>

---

## 📄 License

Distributed under the [**Apache License 2.0**](LICENSE). Copyright © 2026 **Neos Nguyen** ([`@nvdnvd00`](https://github.com/nvdnvd00)).

<div align="center">
  <p>
    <a href="https://github.com/nvdnvd00/ssh-box"><strong>⭐ Star on GitHub</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/nvdnvd00/ssh-box/releases/latest"><strong>Releases</strong></a>
    &nbsp;·&nbsp;
    <a href="CHANGELOG.md"><strong>Changelog</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/nvdnvd00/ssh-box/issues"><strong>Issues</strong></a>
    &nbsp;·&nbsp;
    <a href="#top"><strong>↑ Back to Top</strong></a>
  </p>
  <sub>Crafted with ❤️ by Neos Nguyen · <a href="https://github.com/nvdnvd00/ssh-box">github.com/nvdnvd00/ssh-box</a></sub>
</div>
