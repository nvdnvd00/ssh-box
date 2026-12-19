# Changelog

All notable changes to **SSH Box** are documented in this file.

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
