<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/ssh-box-logo-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/brand/ssh-box-logo-light.svg" />
  <img alt="SSH Box" src="docs/brand/ssh-box-logo-dark.svg" width="360" />
</picture>

<br />

### The Modern SSH Client, 120fps Terminal & Server Manager
*Fast, native, and crafted for developers and sysadmins on macOS, Windows, and Linux.*

[![Latest Release](https://img.shields.io/github/v/release/nvdnvd00/ssh-box?style=flat-square&logo=github&label=release&color=2563eb)](https://github.com/nvdnvd00/ssh-box/releases/latest)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-10b981?style=flat-square)](#download)
[![License](https://img.shields.io/badge/license-Apache--2.0-f59e0b?style=flat-square)](LICENSE)

<p align="center">
  <strong>🌐 English</strong>
  &nbsp;·&nbsp;
  <a href="README.vi.md"><strong>🇻🇳 Tiếng Việt</strong></a>
</p>

<p align="center">
  <a href="#download"><strong>⬇️ Download</strong></a>
  &nbsp;·&nbsp;
  <a href="#features"><strong>✨ Features</strong></a>
  &nbsp;·&nbsp;
  <a href="#shortcuts"><strong>⌨️ Shortcuts</strong></a>
  &nbsp;·&nbsp;
  <a href="#build"><strong>🛠️ Build</strong></a>
</p>

</div>

---

## ⚡ Why SSH Box?

**SSH Box** brings together the speed of a native **120fps GPU-accelerated terminal** and an **all-in-one server workspace**. Instead of switching between a terminal emulator, an SFTP client, a server monitor, and manual config files, everything you need to manage your servers lives in one lightweight desktop app.

---

<a id="download"></a>

## ⬇️ Download

Get the latest version from [**GitHub Releases**](https://github.com/nvdnvd00/ssh-box/releases/latest):

| Platform | Package | Download |
| :--- | :--- | :--- |
| **macOS** (`Apple Silicon` & `Intel`) | Universal `.dmg` | [**Download `ssh-box.dmg`**](https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.dmg) |
| **Windows** (`64-bit`) | Installer `.exe` | [**Download `ssh-box-setup.exe`**](https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box-setup.exe) |
| **Linux** (`x86_64`) | `.AppImage` (Portable & Auto-Update) | [**Download `ssh-box.AppImage`**](https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.AppImage) |
| **Linux** (`x86_64`) | Debian / Ubuntu `.deb` | [**Download `ssh-box.deb`**](https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.deb) |

> [!TIP]
> - **macOS First Launch:** If Gatekeeper blocks the app on first open, run:
>   ```bash
>   xattr -cr "/Applications/SSH Box.app"
>   ```
> - **Linux AppImage:** Mark the file executable before launching:
>   ```bash
>   chmod +x ssh-box.AppImage && ./ssh-box.AppImage
>   ```
> - **Auto-Updates & Changelog:** SSH Box automatically downloads and installs new releases without interrupting open SSH sessions, and opens a **What's New** changelog popup after updating (also viewable anytime in **Settings → About**).

---

<a id="features"></a>

## ✨ Features

### 🖥️ 120fps Terminal & Split Panes
- **Silky-Smooth Rendering:** GPU-powered terminal that stays fast and responsive even under heavy logs, `btop`, `tmux`, or `nvim`.
- **Flexible Split Workspace & Saved Workspaces:** Split any tab vertically or horizontally into multiple SSH and local shell panes, and save/restore tab layouts without storing credentials.
- **Quick Connect & Advanced Search:** Jump into any server from the **Command Palette** (`⌘K` / `Ctrl+Shift+P`) with `user@host:port` or `ssh ...` syntax, and search terminal scrollback with case sensitivity (`Aa`), whole word (`\b`), and regex (`.*`).
- **Always Ready:** Automatic reconnect with exponential backoff (preserving scrollback), optional automatic `tmux` session persistence, custom **Keyword Highlight Rules**, and a **Session Logs Viewer** with full-text search.

### 📊 Live Server Dashboard & Docker Control
- **Real-Time Health Monitoring:** Track CPU load per core, RAM & Swap, Disk usage, live Network RX/TX speeds, CPU temperature, and top processes at a glance.
- **Docker Manager & Live Logs:** Inspect running and stopped containers or images, perform start/stop/restart/remove actions, and stream live container logs (`-f`, timestamps, search, filter, download `.log`).
- **Organized Host Management & Notes:** Group servers into **Nested Folders**, update multiple hosts at once with **Bulk Edit**, and keep **Per-Machine Markdown Notes** (interactive checklists, code copy/paste-to-terminal, and bundle export/import).
- **Cluster Topology Map:** Visual network & cluster map under **Resources** with sticky clusters, virtual service presets, automatic SSH Jump & Port Forwarding overlays, draggable curved/straight/orthogonal edges, 40-step Undo/Redo, and JSON export/import.

### 🛡️ Visual Server Config & One-Click Tool Installer
- **Safe Server Hardening:** Visually configure **SSH settings**, **Firewall rules**, and **Users & SSH Access Keys** across Linux, macOS, and Windows servers.
- **Anti-Lockout Protection:** Preview every change (`old → new`) before applying. SSH Box verifies new settings before committing and automatically rolls back if a change would disconnect you.
- **One-Click Tool Installer:** Audit and install essential security and developer tools (`UFW`, `Fail2ban`, `Unattended Upgrades`, `Docker`, `Git`, `Node.js`, `Nginx`, `Tailscale`, `Claude Code`, `tmux`, `ripgrep`, `htop`, and more) on remote servers or your local machine with live terminal progress output.

### 📂 Dual-Pane SFTP File Manager
- **Side-by-Side Local ↔ Remote Browser:** Multi-select files and folders for bulk Upload, Download, `chmod`, and Delete.
- **Drag-and-Drop & Transfer Queue:** Drag directly between panes or from your OS into target folders, backed by a collapsible **Transfer Queue** with live speed, progress, cancel, and retry controls.
- **Built-in Code Editor & Permissions:** Edit remote text files with syntax highlighting right inside the app, manage folders, and update file permissions (`chmod`) visually.

### ✨ Built-in AI Assistant & Local MCP Bridge
- **Two Flexible Modes (Opt-In):** Use the native **AI Sidebar** (Ollama, OpenAI-compatible, Anthropic, MiniMax, or ACP tools like OpenCode / Gemini CLI / Claude Agent / Codex) or the embedded **AI Terminal** (Claude Code, Codex, OpenCode) with full Vietnamese IME support on macOS.
- **19 Host + 8 Topology Scoped MCP Tools:** Session-scoped loopback bridge (`127.0.0.1` + ephemeral Bearer token) covering terminal tail, host diagnostics, Docker & systemd inspection/lifecycle, listening ports, SFTP browse/search/read, **Diff-Preview file edits with auto-backup & 1-click Rollback**, read-only **VPS Security Audit** & **`vps_guard` dry-run**, Snippets, Port Forwarding, Session Logs, and **Cluster Topology Map AI** (live ghost/diff preview + gated multi-host `discover_live_topology` with per-host **Discovery Approval Card**).
- **Safety First:** Strict 1-to-1 split-pane isolation (`#1`/`#2` & `✦ AI` badges), Approval Gate with `PROD` protection, pure-Rust secret redaction, and persistent redacted Audit Logs stored alongside Session Logs.

### 🔐 Keychain Security & Network Toolbox
- **Instant `~/.ssh/config` Sync:** Automatically imports your existing SSH config (including `ProxyJump`) and lets you organize servers with nested folders and color tags.
- **Native System Keychain:** Passwords and SSH key passphrases are protected by **macOS Keychain**, **Windows Credential Manager**, or **Linux Secret Service**.
- **Complete SSH Toolkit:** Built-in **SSH Key Generator**, reusable **Identities**, multi-hop **Jump Hosts (Bastion)** with cycle detection & route badges, **SOCKS5 / HTTP CONNECT Proxies**, visual **Port Forwarding** (`Local`, `Remote`, `Dynamic`) with health check & auto-reconnect, **Parameterized Snippets** (`{{var:default}}`), and **Encrypted Backup Export/Import**.

### 🎨 Designed to Fit Your Workflow
- **Themes & Colors:** Choose from **5 App Themes** (Dark & Light), **6 Accent Colors**, and **8 Terminal Color Schemes** (`Monokai`, `Tokyo Night`, `Catppuccin Mocha`, `Dracula`, `One Dark`, `Nord`, `Obsidian`, `Solarized Light`).
- **Typography & Localization:** Built-in support for Nerd Fonts, customizable keyboard shortcuts, and instant switching between **English** and **Tiếng Việt**.

---

<a id="shortcuts"></a>

## ⌨️ Keyboard Shortcuts

All shortcuts can be customized in **Settings → Shortcuts**.

| Action | macOS | Windows / Linux |
| :--- | :--- | :--- |
| **Command Palette** | `⌘ K` | `Ctrl + Shift + P` |
| **New Local Tab** | `⌘ T` | `Ctrl + Shift + T` |
| **Split Vertically / Horizontally** | `⌘ D` / `⌘ ⇧ D` | `Alt + Shift + =` / `Alt + Shift + -` |
| **Close Active Pane** | `⌘ W` | `Ctrl + Shift + W` |
| **Next / Previous Pane** | `⌘ ]` / `⌘ [` | `Alt + →` / `Alt + ←` |
| **Next / Previous Tab** | `⌘ ⇧ ]` / `⌘ ⇧ [` | `Ctrl + Tab` / `Ctrl + Shift + Tab` |
| **Switch to Tab 1 – 9** | `⌘ 1` … `⌘ 9` | `Ctrl + Alt + 1` … `9` |
| **Toggle Server Monitor** | `⌘ I` | `Ctrl + Shift + I` |
| **Find in Terminal** | `⌘ F` | `Ctrl + Shift + F` |
| **Open Settings** | `⌘ ,` | `Ctrl + ,` |

---

<a id="build"></a>

## 🛠️ Build from Source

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

---

## 📄 License

Distributed under the [**Apache License 2.0**](LICENSE). Copyright © 2026 **Neos Nguyen** ([`@nvdnvd00`](https://github.com/nvdnvd00)).

---

<div align="center">
  <sub>Crafted with ❤️ by Neos Nguyen · <a href="https://github.com/nvdnvd00/ssh-box">github.com/nvdnvd00/ssh-box</a></sub>
</div>
