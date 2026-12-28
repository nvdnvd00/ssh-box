<a id="top"></a>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/hero-banner-light.svg" />
  <img alt="SSH Box — The Modern SSH Client, Topology Studio & AI Server Workspace" src="docs/readme/hero-banner-dark.svg" width="100%" />
</picture>

<br />

<p align="center">
  <strong>🌐 English</strong>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="README.vi.md"><strong>🇻🇳 Tiếng Việt</strong></a>
</p>

<p align="center">
  <a href="https://sshbox.zmon.me/"><img alt="Website" src="https://img.shields.io/badge/website-sshbox.zmon.me-2563eb?style=flat-square" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/releases/latest"><img alt="Latest Release" src="https://img.shields.io/github/v/release/nvdnvd00/ssh-box?style=flat-square&logo=github&label=release&color=2563eb" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/releases"><img alt="Total Downloads" src="https://img.shields.io/github/downloads/nvdnvd00/ssh-box/total?style=flat-square&label=downloads&color=4f46e5" /></a>
  <a href="https://github.com/nvdnvd00/ssh-box/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/nvdnvd00/ssh-box?style=flat-square&label=stars&color=0891b2" /></a>
  <a href="#download"><img alt="Platforms" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-10b981?style=flat-square" /></a>
  <a href="LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-f59e0b?style=flat-square" /></a>
</p>

<p align="center">
  <a href="https://sshbox.zmon.me/"><strong>🌐 Website</strong></a>
  &nbsp;·&nbsp;
  <a href="#download"><strong>⬇️ Download</strong></a>
  &nbsp;·&nbsp;
  <a href="#features"><strong>✨ Features</strong></a>
  &nbsp;·&nbsp;
  <a href="#topology"><strong>🗺️ Topology</strong></a>
  &nbsp;·&nbsp;
  <a href="#ai-assistant"><strong>🤖 AI Assistant</strong></a>
  &nbsp;·&nbsp;
  <a href="#themes"><strong>🎨 Themes</strong></a>
  &nbsp;·&nbsp;
  <a href="#shortcuts"><strong>⌨️ Shortcuts</strong></a>
</p>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-workspace-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/hero-workspace-light.svg" />
  <img alt="SSH Box desktop workspace featuring AppSidebar, WorkspaceSwitcher, split SSH and local terminal panes, live telemetry rings, and built-in AI Assistant diff preview" src="docs/readme/hero-workspace-dark.svg" width="100%" />
</picture>

<br />

<table>
  <tr>
    <td align="center" width="25%">
      <strong>⚡ Fast &amp; Lightweight</strong><br />
      <sub>Responsive desktop app<br />macOS, Windows &amp; Linux</sub>
    </td>
    <td align="center" width="25%">
      <strong>🗺️ Visual Topology</strong><br />
      <sub>Interactive cluster map<br />Smart route overlays</sub>
    </td>
    <td align="center" width="25%">
      <strong>🛡️ Safe Server Config</strong><br />
      <sub>Preview every change<br />Anti-lockout rollback</sub>
    </td>
    <td align="center" width="25%">
      <strong>🔐 Local-First Security</strong><br />
      <sub>System Keychain storage<br />No cloud account needed</sub>
    </td>
  </tr>
</table>

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

## ⚡ Replace 6 Fragmented Tools with One Workspace

Instead of juggling a terminal emulator, an SFTP client, a monitoring tool, a diagramming app, manual hardening checklists, and copy-pasted AI chats, **SSH Box** brings your entire server workflow together in one cohesive desktop app.

| Workflow | Traditional Fragmented Setup | With SSH Box |
| :--- | :--- | :--- |
| **SSH & Split Terminal** | Separate terminal + manual flags + lost sessions | Smooth split panes, Saved Workspaces, auto-reconnect & `tmux` |
| **File Transfers & Edits** | Standalone SFTP client + download / edit / upload | Dual-pane drag-and-drop SFTP, Transfer Queue & built-in editor |
| **Health & Docker Logs** | Extra tabs running `htop`, `df`, `docker logs` | Live CPU / RAM / Disk / RX-TX dashboard & streaming Docker logs (`-f`) |
| **Cluster Architecture** | Outdated diagrams in external whiteboard apps | Interactive Topology Map with auto-routes & one-click server mapping |
| **Visual Server Config** | Risky manual edits to SSH & firewall config files | Guided config studio with `old → new` preview & anti-lockout rollback |
| **Built-in AI Assistant** | Copy-pasting sensitive logs into browser chats | Opt-in sidebar & terminal AI with diff preview, confirmation & masking |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="features"></a>

## ✨ Features

### 01 · Terminal, Split Panes & Daily Workflow

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>🖥️ Split Workspace &amp; Saved Layouts</h4>
      <p>Split any tab vertically or horizontally into parallel SSH and local shell panes. Save and restore full tab layouts without storing credentials.</p>
      <h4>⌘K Quick Connect &amp; Advanced Search</h4>
      <p>Jump straight into any server from the <strong>Command Palette</strong> using <code>user@host:port</code> or <code>ssh ...</code> syntax. Search terminal scrollback with case sensitivity (<code>Aa</code>), whole word (<code>\b</code>), and regex (<code>.*</code>).</p>
    </td>
    <td width="50%" valign="top">
      <h4>🔄 Resilient Sessions &amp; Logging</h4>
      <p>Stay connected with automatic reconnect (preserving scrollback), optional auto-<code>tmux</code> persistence, custom <strong>Keyword Highlight Rules</strong> (<code>ERROR</code>, <code>WARN</code>, <code>FATAL</code>, <code>PROD</code>), and a searchable <strong>Session Logs Viewer</strong>.</p>
      <h4>🗂️ Nested Folders &amp; Machine Notes</h4>
      <p>Organize hosts inside nested folders, update multiple servers with <strong>Bulk Edit</strong>, and keep <strong>Per-Machine Markdown Notes</strong> with interactive checklists, 1-click paste-to-terminal, and bundle export/import.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>↩️ Unified Back/Forward Navigation</h4>
      <p>Move effortlessly across Dashboard, Machine Detail Hub, Resources, Settings, and Terminal tabs with cross-view history (<code>Ctrl+-</code> / <code>Ctrl+⇧+-</code> on macOS, <code>Alt+[</code> / <code>Alt+]</code> on Windows/Linux), contextual return pills, and preserved view state.</p>
    </td>
    <td width="50%" valign="top">
      <h4>🔄 Team Workspaces &amp; Selective Sync</h4>
      <p>Sync via <strong>Git Repo</strong> or <strong>Shared Folder</strong> with per-scope controls (<code>Machines</code>, <code>Notes</code>, <code>Topologies</code>, <code>Snippets</code>, <code>Port Forwards</code>, <code>Layouts</code>), a <strong>Sync Review Popover</strong> for selective push/revert, custom commit messages, delta writes, and <strong>Pull-Only</strong> mode.</p>
    </td>
  </tr>
</table>

<br />

<a id="topology"></a>

### 02 · Cluster Topology Map & Auto-Mapping

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-topology-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-topology-light.svg" />
  <img alt="Interactive Cluster Topology Studio showing external, edge, and core VPS clusters, 1-hop highlighted routes, and Details and Markdown Note inspector" src="docs/readme/feature-topology-dark.svg" width="100%" />
</picture>

- **Process & Cluster Architecture Canvas:** Model VPS clusters (`vps`, `cross-vps`, `external`, `logical` with subtitles, solid/dashed borders, and quick SSH launch) alongside `machine`, `service`, `process`, and `External` nodes featuring role accent bars, `runtime`/`env` badges, `:ports`, and domains.
- **High-Density Navigation & Smart Layout:** Stay productive on 30–60 diagrams and 130+ node / 300+ edge maps with **1-hop neighborhood highlight**, **Focus-only edges**, auto-hidden dense edge labels, cluster-aware **Auto-Layout** (role tiers or compact multi-column grids), inset-aware **Fit to Screen**, collapsible **category** sidebar, global cross-diagram search, and quick filters (`External`, `Cross-VPS`, `Staging/Test`, `Has Note`).
- **Details & Markdown Notes Inspector, Import/Export:** Inspect metadata, searchable/copyable domains, Inbound/Outbound jump links, and auto-saved Markdown notes on every Node, Edge, Group, and Topology (synced via Git with full backward compatibility for legacy `kind: "machine"` maps). Includes **One-Click Auto-Mapping**, single/batch JSON import, and theme-aware **SVG/PNG** export.

<br />

<a id="ai-assistant"></a>

### 03 · Built-in AI Assistant

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-ai-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-ai-light.svg" />
  <img alt="Built-in AI Assistant with AI Sidebar and Embedded AI Terminal modes, secret-redacted server context, proposed config diff, auto-backup, and PROD confirmation" src="docs/readme/feature-ai-dark.svg" width="100%" />
</picture>

- **Two Opt-In Modes:** Work in the native **AI Sidebar** (bring your own local model like Ollama, or providers like OpenAI, Anthropic, and MiniMax) or launch the **Embedded AI Terminal** (Claude Code, Codex, OpenCode) with full macOS Vietnamese typing support.
- **Practical Server Help:** Diagnose errors from terminal output and metrics, inspect Docker and service logs, draft config edits, run security checkups, and keep your cluster topology maps organized.
- **Always Under Your Control:** Sensitive values stay automatically masked, file edits show a clear diff preview with automatic backup and 1-click Rollback, and actions on `PROD` hosts always ask for your explicit confirmation first.

<br />

### 04 · Live Monitoring, Docker, Visual Server Config & Dual-Pane SFTP

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/feature-ops-sftp-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/feature-ops-sftp-light.svg" />
  <img alt="Machine Detail Hub with Monitor circular gauges, 28-segment per-core CPU LEDs, Docker Compose stacks, Safe Server Config, and Dual-Pane SFTP with built-in code editor" src="docs/readme/feature-ops-sftp-dark.svg" width="100%" />
</picture>

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>📊 Live Monitoring &amp; Docker Control</h4>
      <p>Track per-core CPU load, RAM &amp; Swap, Disk usage, live RX/TX speeds, CPU temperature, and top processes. Manage Docker directly inside each SSH host's <strong>Machine Detail Hub</strong> with compact table/card views, search, <strong>Compose stack</strong> grouping, a <strong>Container Inspect</strong> drawer (full ports, mounts, networks, and secret-masked env vars), live logs (<code>-f</code>, timestamps, search, download <code>.log</code>), container shell, and safe remove/prune confirmations.</p>
      <h4>🛡️ Safe Server Config (Machine Detail Hub)</h4>
      <p>Integrated directly into each host's <strong>Machine Detail Hub</strong> alongside <strong>Monitor</strong>: the <strong>Security</strong> tab combines <strong>SSH Login</strong>, <strong>Firewall</strong>, and <strong>Users &amp; SSH Keys</strong> with live status cards and a unified <code>sudo</code> unlock, while the <strong>Packages</strong> tab embeds the host-scoped <strong>Tool Installer</strong>. Every change previews an <code>old → new</code> diff with connectivity checks and automatic anti-lockout rollback.</p>
    </td>
    <td width="50%" valign="top">
      <h4>📂 Dual-Pane SFTP &amp; Transfer Queue</h4>
      <p>Browse Local ↔ Remote side-by-side with multi-select bulk Upload, Download, <code>chmod</code>, and Delete. Drag-and-drop between panes or straight from your desktop, backed by a collapsible <strong>Transfer Queue</strong> (speed, progress, cancel, retry).</p>
      <h4>🧰 Built-in Code Editor</h4>
      <p>Edit remote config files and scripts directly inside SSH Box with syntax highlighting and visual permission controls—no external editor detour required.</p>
    </td>
  </tr>
</table>

<details>
<summary><strong>▸ One-Click Tool Installer catalog</strong></summary>

<br />

Check which essential security and developer tools are missing on your remote servers or local computer and install them in one batch with live progress output:
`UFW` · `Fail2ban` · `Unattended Upgrades` · `Docker` · `Git` · `Node.js` · `Nginx` · `Tailscale` · `Claude Code` · `tmux` · `ripgrep` · `htop` — and more.

</details>

<details>
<summary><strong>▸ Security &amp; Network Toolkit</strong></summary>

<br />

- **Instant `~/.ssh/config` Sync:** Automatically imports your existing hosts (including `ProxyJump`) and keeps them organized with nested folders and color tags.
- **System Keychain Storage:** Passwords, SSH key passphrases, and API keys are stored in a local AES-256-GCM encrypted vault unlocked by a single master key in **macOS Keychain**, **Windows Credential Manager**, or **Linux Secret Service**.
- **Complete SSH Toolbox:** Built-in **SSH Key Generator**, reusable **Identities**, multi-hop **Jump Hosts (Bastion)** with route badges, **SOCKS5 / HTTP CONNECT Proxies**, visual **Port Forwarding** (`Local`, `Remote`, `Dynamic`) with health checks & auto-reconnect, **Parameterized Snippets** (`{{var:default}}`), and **Encrypted Backup Export/Import**.

</details>

<details>
<summary><strong>▸ Standalone CLI &amp; External MCP (<code>sshbox</code>)</strong></summary>

<br />

- **Standalone Across All Workspaces:** Runs on **macOS, Windows, and Linux** even when the SSH Box window is closed. Edits to hosts, resources, workspaces, settings, or `~/.ssh/config` automatically live-reload into any open SSH Box window within ~500ms.
- **One-Click Install:** Go to **Settings → AI Agent → Install CLI** to install `sshbox` into `~/.local/bin/sshbox` (macOS/Linux) or `%LOCALAPPDATA%\SSH Box\bin\sshbox.exe` (Windows, auto-adds to User `PATH`).
- **Full Command Coverage:** Supports `status`, `workspaces`, `hosts`, `exec`, `sftp`, `groups`, `tags`, `identities`, `keys`, `proxies`, `known-hosts`, `pf`, `snippets`, `docker`, `metrics`, `ps`, `logs`, `audit`, `vps`, `topology`, `sync`, `installer`, and `mcp` (use `--json` for structured output).
- **Fail-Fast Safety Policy:** Defaults to `standard` (selectable between `read-only` / `standard` / `full` in Settings, `SSHBOX_POLICY`, or `--policy`). Never blocks waiting for a GUI popup — refuses high-risk actions without `--yes` and production mutations without `--allow-prod`, never prints vault secrets or private keys, redacts secrets in output, and logs to `ai-audit.jsonl`.

```bash
sshbox hosts list --json
sshbox exec prod-api -- "uptime"
sshbox sftp ls prod-api /etc/nginx
sshbox docker ps prod-api
sshbox pf run pg-tunnel
sshbox vps probe prod-api
sshbox topology discover prod-api db-1
sshbox sync status team-workspace
sshbox installer scan prod-api
```

- **Stdio MCP Server (55 tools):** Add `sshbox mcp` to Claude Code, Codex, Cursor, or Antigravity:

```json
{
  "mcpServers": {
    "sshbox": {
      "command": "sshbox",
      "args": ["mcp"]
    }
  }
}
```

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
  <img alt="Gallery of 6 SSH Box app themes including Obsidian, Zinc, Carbon, Midnight, Daylight, and Paper, 6 accent colors, and 8 terminal color presets" src="docs/readme/themes-gallery-dark.svg" width="100%" />
</picture>

<p align="center">
  <strong>Dark / Light / System Mode</strong>
  &nbsp;·&nbsp;
  <strong>Nerd Fonts Ready</strong> (<code>SF Mono</code>, <code>JetBrains Mono</code>, <code>Menlo</code>, <code>Fira Code</code>)
  &nbsp;·&nbsp;
  <strong>Customizable Keybindings</strong>
  &nbsp;·&nbsp;
  <strong>Instant EN / VI Switching</strong>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/divider-light.svg" />
  <img alt="" src="docs/readme/divider-dark.svg" width="100%" />
</picture>

<a id="download"></a>

## ⬇️ Download

Get the latest version from [**GitHub Releases**](https://github.com/nvdnvd00/ssh-box/releases/latest):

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
> - **macOS Keychain Prompt on Update:** Because the macOS release is ad-hoc signed, updating asks for Keychain access at most once for `vault:master-key` (click **Always Allow**).
> - **Linux AppImage:** Mark the file executable before launching:
>   ```bash
>   chmod +x ssh-box.AppImage && ./ssh-box.AppImage
>   ```
> - **Seamless Auto-Updates & Changelog:** SSH Box downloads updates in the background without interrupting open SSH sessions and shows a **What's New** popup after upgrading (also available anytime in **Settings → About**).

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
| **Toggle Sidebar** | <kbd>⌘</kbd> <kbd>B</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd> |
| **Find in Terminal** | <kbd>⌘</kbd> <kbd>F</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> |
| **Navigate Back / Forward** | <kbd>Ctrl</kbd> + <kbd>-</kbd> &nbsp;/&nbsp; <kbd>Ctrl</kbd> + <kbd>⇧</kbd> + <kbd>-</kbd> | <kbd>Alt</kbd> + <kbd>[</kbd> &nbsp;/&nbsp; <kbd>Alt</kbd> + <kbd>]</kbd> |
| **Open Settings** | <kbd>⌘</kbd> <kbd>,</kbd> | <kbd>Ctrl</kbd> + <kbd>,</kbd> |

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
    <a href="https://sshbox.zmon.me/"><strong>Website</strong></a>
    &nbsp;·&nbsp;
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
