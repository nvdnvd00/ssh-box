export type Lang = "en" | "vi";
export type Theme = "dark" | "light";
export type OsKey = "macos" | "windows" | "linux";

export const REPO_URL = "https://github.com/nvdnvd00/ssh-box";
export const RELEASES_URL = "https://github.com/nvdnvd00/ssh-box/releases/latest";
export const CHANGELOG_URL =
  "https://github.com/nvdnvd00/ssh-box/blob/main/CHANGELOG.md";
export const ISSUES_URL = "https://github.com/nvdnvd00/ssh-box/issues";
export const LICENSE_URL = "https://github.com/nvdnvd00/ssh-box/blob/main/LICENSE";

export const DOWNLOAD_URLS = {
  macos:
    "https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.dmg",
  windows:
    "https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box-setup.exe",
  linuxAppImage:
    "https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.AppImage",
  linuxDeb:
    "https://github.com/nvdnvd00/ssh-box/releases/latest/download/ssh-box.deb",
} as const;

export const CLI_SNIPPET = `sshbox hosts list --json
sshbox exec prod-api -- "uptime"
sshbox sftp ls prod-api /etc/nginx
sshbox docker ps prod-api
sshbox pf run pg-tunnel
sshbox vps probe prod-api
sshbox topology discover prod-api db-1
sshbox sync status team-workspace
sshbox installer scan prod-api`;

export const MCP_SNIPPET = `{
  "mcpServers": {
    "sshbox": {
      "command": "sshbox",
      "args": ["mcp"]
    }
  }
}`;

export const TOOL_INSTALLER_PACKAGES = [
  "UFW",
  "Fail2ban",
  "Unattended Upgrades",
  "Docker",
  "Git",
  "Node.js",
  "Nginx",
  "Tailscale",
  "Claude Code",
  "tmux",
  "ripgrep",
  "htop",
] as const;

export interface ShortcutItem {
  id: string;
  mac: string[];
  win: string[];
}

export const SHORTCUTS: ShortcutItem[] = [
  { id: "palette", mac: ["⌘", "K"], win: ["Ctrl", "Shift", "P"] },
  { id: "newTab", mac: ["⌘", "T"], win: ["Ctrl", "Shift", "T"] },
  {
    id: "split",
    mac: ["⌘", "D", "/", "⌘", "⇧", "D"],
    win: ["Alt", "Shift", "=", "/", "Alt", "Shift", "-"],
  },
  { id: "closePane", mac: ["⌘", "W"], win: ["Ctrl", "Shift", "W"] },
  {
    id: "switchPane",
    mac: ["⌘", "]", "/", "⌘", "["],
    win: ["Alt", "→", "/", "Alt", "←"],
  },
  {
    id: "switchTab",
    mac: ["⌘", "⇧", "]", "/", "⌘", "⇧", "["],
    win: ["Ctrl", "Tab", "/", "Ctrl", "Shift", "Tab"],
  },
  {
    id: "tabNum",
    mac: ["⌘", "1–9"],
    win: ["Ctrl", "Alt", "1–9"],
  },
  { id: "monitor", mac: ["⌘", "I"], win: ["Ctrl", "Shift", "I"] },
  { id: "sidebar", mac: ["⌘", "B"], win: ["Ctrl", "Shift", "B"] },
  { id: "find", mac: ["⌘", "F"], win: ["Ctrl", "Shift", "F"] },
  {
    id: "history",
    mac: ["Ctrl", "-", "/", "Ctrl", "⇧", "-"],
    win: ["Alt", "[", "/", "Alt", "]"],
  },
  { id: "settings", mac: ["⌘", ","], win: ["Ctrl", ","] },
];

export interface ComparisonRow {
  workflow: string;
  traditional: string;
  sshBox: string;
}

export interface FeatureItem {
  title: string;
  description: string;
}

export interface DownloadOption {
  id: "macos" | "windows" | "linuxAppImage" | "linuxDeb";
  os: OsKey;
  title: string;
  subtitle: string;
  ext: string;
  url: string;
}

export interface SiteContent {
  nav: {
    features: string;
    topology: string;
    ai: string;
    cli: string;
    faq: string;
    download: string;
    github: string;
    themeToggle: string;
  };
  hero: {
    licenseBadge: string;
    titleLine1: string;
    titleLine2: string;
    subtitle: string;
    downloadFor: Record<OsKey, string>;
    allDownloads: string;
    starOnGithub: string;
    heroAlt: string;
    pillars: { title: string; subtitle: string }[];
    telemetry: [
      { label: string; baseValue: string; unit?: string },
      { label: string; baseValue: string; unit?: string },
      { label: string; baseValue: string; unit?: string },
      { label: string; baseValue: string; unit?: string },
    ];
    stageChips: [
      { value: string; label: string; accent: "emerald" | "cyan" },
      { value: string; label: string; accent: "emerald" | "cyan" },
    ];
  };
  comparison: {
    eyebrow: string;
    title: string;
    subtitle: string;
    colWorkflow: string;
    colTraditional: string;
    colSshBox: string;
    rows: ComparisonRow[];
  };
  features: {
    eyebrow: string;
    title: string;
    subtitle: string;
    cards: FeatureItem[];
  };
  topology: {
    eyebrow: string;
    title: string;
    subtitle: string;
    imgAlt: string;
    points: FeatureItem[];
  };
  ai: {
    eyebrow: string;
    title: string;
    subtitle: string;
    imgAlt: string;
    points: FeatureItem[];
  };
  ops: {
    eyebrow: string;
    title: string;
    subtitle: string;
    imgAlt: string;
    cards: FeatureItem[];
    installerLabel: string;
    installerNote: string;
    securityLabel: string;
    securityItems: string[];
  };
  cli: {
    eyebrow: string;
    title: string;
    subtitle: string;
    points: FeatureItem[];
    tabCli: string;
    tabMcp: string;
    copy: string;
    copied: string;
    installHint: string;
  };
  themes: {
    eyebrow: string;
    title: string;
    subtitle: string;
    imgAlt: string;
    badges: string[];
  };
  download: {
    eyebrow: string;
    title: string;
    subtitle: string;
    recommended: string;
    downloadBtn: string;
    viewAllReleases: string;
    options: DownloadOption[];
    tipsTitle: string;
    macosGatekeeperLabel: string;
    linuxAppImageLabel: string;
    macosKeychainNote: string;
    autoUpdateNote: string;
  };
  shortcuts: {
    eyebrow: string;
    title: string;
    subtitle: string;
    tabMac: string;
    tabWin: string;
    colAction: string;
    colKeys: string;
    labels: Record<string, string>;
  };
  faq: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: { q: string; a: string }[];
  };
  footer: {
    tagline: string;
    license: string;
    releases: string;
    changelog: string;
    issues: string;
    backToTop: string;
    copyright: string;
  };
}

export const CONTENT: Record<Lang, SiteContent> = {
  en: {
    nav: {
      features: "Features",
      topology: "Topology",
      ai: "AI",
      cli: "CLI & MCP",
      faq: "FAQ",
      download: "Download",
      github: "GitHub",
      themeToggle: "Toggle color theme",
    },
    hero: {
      licenseBadge: "Apache-2.0 Open Source",
      titleLine1: "The Modern SSH Client,",
      titleLine2: "Topology Studio & AI Workspace",
      subtitle:
        "Replace 6 fragmented tools with one fast, local-first desktop app for macOS, Windows, and Linux — combining split terminals, dual-pane SFTP, live Docker telemetry, cluster maps, safe server config, and an opt-in AI assistant.",
      downloadFor: {
        macos: "Download for macOS",
        windows: "Download for Windows",
        linux: "Download for Linux",
      },
      allDownloads: "All Platforms",
      starOnGithub: "View on GitHub",
      heroAlt:
        "SSH Box desktop workspace showing nested host sidebar, split SSH and local terminal panes, live network telemetry, and built-in AI assistant diff preview",
      pillars: [
        {
          title: "Fast & Lightweight",
          subtitle: "macOS, Windows & Linux",
        },
        {
          title: "Visual Topology",
          subtitle: "Interactive cluster maps",
        },
        {
          title: "Safe Server Config",
          subtitle: "Anti-lockout rollback",
        },
        {
          title: "Local-First Security",
          subtitle: "Keychain-backed vault",
        },
      ],
      telemetry: [
        { label: "SSH Latency", baseValue: "12.4", unit: "ms" },
        { label: "CLI Live Reload", baseValue: "480", unit: "ms" },
        { label: "MCP Server", baseValue: "55", unit: "tools" },
        { label: "Vault Cipher", baseValue: "AES-256" },
      ],
      stageChips: [
        { value: "12.4ms", label: "ProxyJump · 3 hops", accent: "cyan" },
        { value: "14 online", label: "Docker · healthy", accent: "emerald" },
      ],
    },
    comparison: {
      eyebrow: "All-in-One Workspace",
      title: "Replace 6 fragmented tools with one app",
      subtitle:
        "Stop juggling terminal emulators, standalone SFTP clients, monitoring tabs, outdated whiteboard diagrams, manual hardening checklists, and browser AI chats.",
      colWorkflow: "Workflow",
      colTraditional: "Traditional Setup",
      colSshBox: "With SSH Box",
      rows: [
        {
          workflow: "SSH & Split Terminal",
          traditional: "Separate terminal + manual flags + lost sessions",
          sshBox: "Smooth split panes, Saved Workspaces, auto-reconnect & tmux",
        },
        {
          workflow: "File Transfers & Edits",
          traditional: "Standalone SFTP client + download / edit / upload",
          sshBox: "Dual-pane drag-and-drop SFTP, Transfer Queue & built-in editor",
        },
        {
          workflow: "Health & Docker Logs",
          traditional: "Extra tabs running htop, df, docker logs",
          sshBox: "Live CPU / RAM / Disk / RX-TX dashboard & streaming Docker logs (-f)",
        },
        {
          workflow: "Cluster Architecture",
          traditional: "Outdated diagrams in external whiteboard apps",
          sshBox: "Interactive Topology Map with auto-routes & one-click mapping",
        },
        {
          workflow: "Visual Server Config",
          traditional: "Risky manual edits to SSH & firewall config files",
          sshBox: "Guided config studio with old → new preview & anti-lockout rollback",
        },
        {
          workflow: "Built-in AI Assistant",
          traditional: "Copy-pasting sensitive logs into browser chats",
          sshBox: "Opt-in sidebar & terminal AI with diff preview, confirmation & masking",
        },
      ],
    },
    features: {
      eyebrow: "01 · Terminal & Daily Workflow",
      title: "Built for speed, clarity, and resilience",
      subtitle:
        "Every workflow you reach for during incident response or daily server ops sits right under your fingertips.",
      cards: [
        {
          title: "Split Workspace & Saved Layouts",
          description:
            "Split any tab vertically or horizontally into parallel SSH and local shell panes. Save and restore full tab layouts without storing credentials.",
        },
        {
          title: "⌘K Quick Connect & Regex Search",
          description:
            "Jump straight into any server from the Command Palette using user@host:port or ssh ... syntax. Search scrollback with case sensitivity, whole word, and regex.",
        },
        {
          title: "Resilient Sessions & Logging",
          description:
            "Stay connected with automatic reconnect (preserving scrollback), optional auto-tmux persistence, custom keyword highlight rules, and a searchable Session Logs Viewer.",
        },
        {
          title: "Nested Folders & Markdown Notes",
          description:
            "Organize hosts inside nested folders, update multiple servers with Bulk Edit, and keep per-machine Markdown notes with interactive checklists and 1-click paste-to-terminal.",
        },
        {
          title: "Unified Back / Forward Navigation",
          description:
            "Move smoothly across Dashboard, Machine Detail Hub, Resources, Settings, and Terminal tabs with cross-view history and preserved view state.",
        },
        {
          title: "Team Workspaces & Selective Sync",
          description:
            "Sync via Git Repo or Shared Folder with per-scope controls (Machines, Notes, Topologies, Snippets, Port Forwards, Layouts), review popover, and Pull-Only mode.",
        },
      ],
    },
    topology: {
      eyebrow: "02 · Cluster Topology Studio",
      title: "See your entire architecture in one interactive canvas",
      subtitle:
        "Model VPS clusters, services, processes, and external dependencies with smart layouts and real-time route overlays.",
      imgAlt:
        "Cluster Topology Map with sticky clusters, animated route paths, Jump and Port Forward overlays, and Auto-Map Servers preview card",
      points: [
        {
          title: "Process & Cluster Modeling",
          description:
            "Group processes and containers into vps, cross-vps, external, or logical clusters with quick SSH launch, role accent bars, runtime/env badges, ports, and domains.",
        },
        {
          title: "High-Density Navigation",
          description:
            "Handle 30–60 diagrams and 130+ node / 300+ edge maps with 1-hop neighborhood highlight, focus-only edges, cluster-aware Auto-Layout, and inset-aware Fit to Screen.",
        },
        {
          title: "Inspector, Notes & Export",
          description:
            "Auto-saved Markdown notes on every Node, Edge, Group, and Topology (Git-synced), one-click Auto-Mapping, JSON batch import, and theme-aware SVG/PNG export.",
        },
      ],
    },
    ai: {
      eyebrow: "03 · Built-in AI Assistant",
      title: "Opt-in AI that respects your production guardrails",
      subtitle:
        "Use local models or your preferred provider directly alongside your live terminals—always masked, always reviewable, never autonomous on PROD.",
      imgAlt:
        "Built-in AI Assistant with Sidebar and Embedded Terminal modes, diff preview with production confirmation, and practical server workflows",
      points: [
        {
          title: "Two Opt-In Modes",
          description:
            "Work in the native AI Sidebar (Ollama, OpenAI, Anthropic, MiniMax) or launch the Embedded AI Terminal (Claude Code, Codex, OpenCode) with full macOS Vietnamese typing support.",
        },
        {
          title: "Practical Server Help",
          description:
            "Diagnose errors from terminal output and metrics, inspect Docker and service logs, draft config edits, run security checkups, and organize cluster topology maps.",
        },
        {
          title: "Always Under Your Control",
          description:
            "Sensitive values stay masked automatically, file edits show a diff preview with backup and 1-click Rollback, and actions on PROD hosts always require explicit confirmation.",
        },
      ],
    },
    ops: {
      eyebrow: "04 · Operations, Config & SFTP",
      title: "Live telemetry, Docker control, safe hardening & dual-pane SFTP",
      subtitle:
        "Everything inside each host's Machine Detail Hub—so you inspect, edit, transfer, and harden without opening five separate windows.",
      imgAlt:
        "Three bento cards displaying live server telemetry and Docker containers, visual server config with anti-lockout verification, and dual-pane SFTP with built-in editor",
      cards: [
        {
          title: "Live Monitoring & Docker Control",
          description:
            "Track per-core CPU, RAM & Swap, Disk, live RX/TX, temperature, and top processes. Manage Docker with Compose grouping, secret-masked Inspect drawer, streaming logs (-f), and container shell.",
        },
        {
          title: "Safe Server Config",
          description:
            "Configure SSH Login, Firewall, and Users & SSH Keys with live status cards and unified sudo unlock. Every change previews an old → new diff with automatic anti-lockout rollback.",
        },
        {
          title: "Dual-Pane SFTP & Transfer Queue",
          description:
            "Browse Local ↔ Remote side-by-side with multi-select Upload, Download, chmod, and Delete. Drag-and-drop from desktop, backed by a collapsible Transfer Queue with retry.",
        },
        {
          title: "Built-in Code Editor",
          description:
            "Edit remote config files and scripts right inside SSH Box with syntax highlighting and visual permission controls—no external editor detour needed.",
        },
      ],
      installerLabel: "One-Click Tool Installer Catalog",
      installerNote:
        "Scan what's missing on remote servers or your local machine and batch-install with live progress:",
      securityLabel: "Security & Network Toolkit",
      securityItems: [
        "Instant ~/.ssh/config sync (with ProxyJump)",
        "AES-256-GCM vault unlocked via OS Keychain / Credential Manager / Secret Service",
        "SSH Key Generator & reusable Identities",
        "Multi-hop Jump Hosts & SOCKS5 / HTTP CONNECT Proxies",
        "Visual Port Forwarding (Local / Remote / Dynamic) with health checks",
        "Parameterized Snippets ({{var:default}}) & encrypted backups",
      ],
    },
    cli: {
      eyebrow: "CLI & Model Context Protocol",
      title: "Standalone sshbox CLI & 55-tool MCP server",
      subtitle:
        "Automate SSH Box from scripts or connect Claude Code, Codex, Cursor, and Antigravity directly—even when the desktop window is closed.",
      points: [
        {
          title: "Cross-Platform & Headless",
          description:
            "Runs on macOS, Windows, and Linux across all workspaces. Edits live-reload into any open SSH Box window within ~500ms.",
        },
        {
          title: "Full Command Coverage",
          description:
            "Supports hosts, exec, sftp, docker, metrics, ps, logs, pf, snippets, vps, topology, sync, installer, audit, and mcp with structured --json output.",
        },
        {
          title: "Fail-Fast Safety Policy",
          description:
            "Defaults to standard (read-only / standard / full). Never prints secrets, redacts output, refuses dangerous actions without --yes or PROD mutations without --allow-prod, and logs to ai-audit.jsonl.",
        },
      ],
      tabCli: "CLI Examples",
      tabMcp: "MCP Config (55 tools)",
      copy: "Copy",
      copied: "Copied",
      installHint: "One-click install inside the app: Settings → AI Agent → Install CLI",
    },
    themes: {
      eyebrow: "Themes & Customization",
      title: "Crafted to match the way you work",
      subtitle:
        "Switch seamlessly between 6 app themes (Dark, Light & System), 6 accent colors, and 8 terminal color presets.",
      imgAlt:
        "Gallery of 6 SSH Box app themes (Dark, Light & System mode), 6 accent colors, and 8 terminal color presets",
      badges: [
        "Dark / Light / System",
        "Nerd Fonts Ready",
        "Customizable Keybindings",
        "Instant EN / VI Switching",
      ],
    },
    download: {
      eyebrow: "Download",
      title: "Get SSH Box for your desktop",
      subtitle:
        "Free, open source under Apache-2.0, with seamless background auto-updates that never interrupt open SSH sessions.",
      recommended: "Recommended",
      downloadBtn: "Download",
      viewAllReleases: "View all releases & checksums on GitHub",
      options: [
        {
          id: "macos",
          os: "macos",
          title: "macOS",
          subtitle: "Universal (Apple Silicon & Intel)",
          ext: ".dmg",
          url: DOWNLOAD_URLS.macos,
        },
        {
          id: "windows",
          os: "windows",
          title: "Windows",
          subtitle: "64-bit Installer (NSIS)",
          ext: ".exe",
          url: DOWNLOAD_URLS.windows,
        },
        {
          id: "linuxAppImage",
          os: "linux",
          title: "Linux AppImage",
          subtitle: "Portable single executable",
          ext: ".AppImage",
          url: DOWNLOAD_URLS.linuxAppImage,
        },
        {
          id: "linuxDeb",
          os: "linux",
          title: "Linux Debian / Ubuntu",
          subtitle: "System package (.deb)",
          ext: ".deb",
          url: DOWNLOAD_URLS.linuxDeb,
        },
      ],
      tipsTitle: "Quick install notes",
      macosGatekeeperLabel: "macOS first launch (if Gatekeeper blocks the app):",
      linuxAppImageLabel: "Linux AppImage (mark executable before running):",
      macosKeychainNote:
        "macOS Keychain: Because builds are ad-hoc signed, updating prompts at most once for vault:master-key (click Always Allow).",
      autoUpdateNote:
        "Auto-updates download in the background without dropping active SSH sessions and display a What's New dialog after upgrading.",
    },
    shortcuts: {
      eyebrow: "Keyboard Shortcuts",
      title: "Stay on the keyboard",
      subtitle: "Every shortcut can be customized in Settings → Shortcuts.",
      tabMac: "macOS",
      tabWin: "Windows / Linux",
      colAction: "Action",
      colKeys: "Shortcut",
      labels: {
        palette: "Command Palette",
        newTab: "New Local Tab",
        split: "Split Vertically / Horizontally",
        closePane: "Close Active Pane",
        switchPane: "Next / Previous Pane",
        switchTab: "Next / Previous Tab",
        tabNum: "Switch to Tab 1 – 9",
        monitor: "Toggle Server Monitor",
        sidebar: "Toggle Sidebar",
        find: "Find in Terminal",
        history: "Navigate Back / Forward",
        settings: "Open Settings",
      },
    },
    faq: {
      eyebrow: "FAQ",
      title: "Frequently asked questions",
      subtitle:
        "Straight answers about licensing, security, AI guardrails, and platform support.",
      items: [
        {
          q: "Is SSH Box free and open source?",
          a: "Yes. SSH Box is completely free and open source under the Apache License 2.0. You can download prebuilt installers for macOS, Windows, and Linux from GitHub Releases or inspect and build the source code yourself.",
        },
        {
          q: "How are SSH passwords, passphrases, and API keys stored?",
          a: "All secrets are encrypted locally inside an AES-256-GCM vault unlocked by a single master key stored in your operating system keychain (macOS Keychain, Windows Credential Manager, or Linux Secret Service). No credentials are written into saved layouts or synced repositories.",
        },
        {
          q: "Does SSH Box require a cloud account or telemetry?",
          a: "No. SSH Box is strictly local-first and works offline without creating an account. Team workspace sync is optional and uses your own Git repository or shared folder with selective per-scope review.",
        },
        {
          q: "Which AI providers and external MCP clients are supported?",
          a: "The opt-in AI Sidebar supports local models like Ollama as well as OpenAI, Anthropic, and MiniMax. The embedded AI Terminal runs Claude Code, Codex, and OpenCode. The standalone sshbox CLI also exposes a 55-tool stdio MCP server for Claude Code, Codex, Cursor, and Antigravity.",
        },
        {
          q: "How does Safe Server Config prevent getting locked out of a VPS?",
          a: "Before applying changes to SSH login, firewall rules, or users and keys, SSH Box previews an old → new diff, validates configuration syntax, verifies live connectivity after reload, and automatically rolls back if connectivity fails.",
        },
        {
          q: "Which operating systems and architectures are supported?",
          a: "SSH Box ships as a Universal macOS .dmg (Apple Silicon and Intel), a 64-bit Windows NSIS installer (.exe), and Linux .AppImage and .deb packages built on Ubuntu 22.04 (glibc 2.35) for broad distro compatibility.",
        },
      ],
    },
    footer: {
      tagline: "Modern SSH Client, Topology Studio & AI Server Workspace.",
      license: "Apache-2.0 License",
      releases: "Releases",
      changelog: "Changelog",
      issues: "Issues",
      backToTop: "Back to top",
      copyright: "© 2026 Neos Nguyen (@nvdnvd00)",
    },
  },
  vi: {
    nav: {
      features: "Tính năng",
      topology: "Sơ đồ mạng",
      ai: "Trợ lý AI",
      cli: "CLI & MCP",
      faq: "Hỏi đáp",
      download: "Tải xuống",
      github: "GitHub",
      themeToggle: "Đổi giao diện Sáng / Tối",
    },
    hero: {
      licenseBadge: "Mã nguồn mở Apache-2.0",
      titleLine1: "Ứng dụng SSH hiện đại,",
      titleLine2: "Sơ đồ cụm & Trợ lý AI",
      subtitle:
        "Thay thế 6 công cụ rời rạc bằng một ứng dụng desktop nhanh, bảo mật cục bộ cho macOS, Windows và Linux — gom đủ chia khung terminal, SFTP 2 cột, giám sát Docker, bản đồ Topology, cấu hình an toàn và trợ lý AI tuỳ chọn.",
      downloadFor: {
        macos: "Tải cho macOS",
        windows: "Tải cho Windows",
        linux: "Tải cho Linux",
      },
      allDownloads: "Tất cả nền tảng",
      starOnGithub: "Xem trên GitHub",
      heroAlt:
        "Không gian làm việc SSH Box với danh sách máy chủ lồng nhau, chia khung SSH và shell cục bộ, biểu đồ mạng và trợ lý AI xem trước khác biệt",
      pillars: [
        {
          title: "Nhanh & Gọn nhẹ",
          subtitle: "macOS, Windows & Linux",
        },
        {
          title: "Sơ đồ trực quan",
          subtitle: "Bản đồ cụm tương tác",
        },
        {
          title: "Cấu hình an toàn",
          subtitle: "Tự hoàn tác chống khoá",
        },
        {
          title: "Bảo mật cục bộ",
          subtitle: "Lưu bằng Keychain hệ thống",
        },
      ],
      telemetry: [
        { label: "Độ trễ SSH", baseValue: "12.4", unit: "ms" },
        { label: "Đồng bộ CLI", baseValue: "480", unit: "ms" },
        { label: "MCP Server", baseValue: "55", unit: "tools" },
        { label: "Mã hoá Vault", baseValue: "AES-256" },
      ],
      stageChips: [
        { value: "12.4ms", label: "ProxyJump · 3 hop", accent: "cyan" },
        { value: "14 online", label: "Docker · ổn định", accent: "emerald" },
      ],
    },
    comparison: {
      eyebrow: "Không gian làm việc hợp nhất",
      title: "Thay thế 6 công cụ rời rạc bằng một ứng dụng",
      subtitle:
        "Không còn phải chuyển qua lại giữa Terminal, SFTP client, tab giám sát, app vẽ sơ đồ lỗi thời, checklist cấu hình thủ công và cửa sổ chat AI bên ngoài.",
      colWorkflow: "Quy trình",
      colTraditional: "Cách làm rời rạc truyền thống",
      colSshBox: "Với SSH Box",
      rows: [
        {
          workflow: "SSH & Chia màn hình",
          traditional: "App terminal riêng + gõ cờ thủ công + dễ mất phiên",
          sshBox: "Split pane mượt mà, Saved Workspaces, tự kết nối lại & tmux",
        },
        {
          workflow: "Truyền & sửa file",
          traditional: "Mở riêng app SFTP + tải về / sửa / tải lên lại",
          sshBox: "SFTP 2 cột kéo thả, Transfer Queue & trình sửa mã tích hợp",
        },
        {
          workflow: "Giám sát & Docker",
          traditional: "Mở thêm tab chạy htop, df, docker logs",
          sshBox: "Bảng CPU / RAM / Disk / RX-TX & Live Docker logs (-f)",
        },
        {
          workflow: "Sơ đồ cụm mạng",
          traditional: "Sơ đồ vẽ tay lỗi thời trên công cụ bên ngoài",
          sshBox: "Bản đồ Topology tương tác kèm auto-routes & tự vẽ 1 chạm",
        },
        {
          workflow: "Cấu hình máy chủ",
          traditional: "Sửa tay file SSH & tường lửa dễ bị khoá truy cập",
          sshBox: "Studio trực quan xem trước cũ → mới & tự rollback chống khoá",
        },
        {
          workflow: "Trợ lý AI tích hợp",
          traditional: "Copy-paste log nhạy cảm sang trình duyệt web",
          sshBox: "AI sidebar & terminal tuỳ chọn, xem diff, duyệt & che dữ liệu",
        },
      ],
    },
    features: {
      eyebrow: "01 · Terminal & Quy trình hằng ngày",
      title: "Tối ưu cho tốc độ, rõ ràng và bền bỉ",
      subtitle:
        "Mọi công cụ bạn cần khi xử lý sự cố hay vận hành máy chủ hằng ngày đều sẵn sàng trong một cửa sổ.",
      cards: [
        {
          title: "Split Workspace & Lưu bố cục",
          description:
            "Chia dọc hoặc ngang bất kỳ tab nào thành nhiều khung SSH và shell cục bộ song song. Lưu và khôi phục toàn bộ bố cục tab mà không lưu mật khẩu.",
        },
        {
          title: "⌘K Kết nối nhanh & Tìm Regex",
          description:
            "Mở nhanh bất kỳ server nào qua Bảng lệnh nhanh bằng cú pháp user@host:port hoặc ssh ... . Tìm kiếm scrollback hỗ trợ hoa/thường, nguyên từ và regex.",
        },
        {
          title: "Phiên bền vững & Nhật ký phiên",
          description:
            "Làm việc liên tục với tự kết nối lại (giữ nguyên scrollback), tuỳ chọn tự gắn tmux, tô sáng từ khoá tuỳ chỉnh và trình xem Session Logs hỗ trợ tìm kiếm.",
        },
        {
          title: "Thư mục lồng nhau & Ghi chú Markdown",
          description:
            "Tổ chức server theo thư mục lồng nhau, cập nhật hàng loạt bằng Bulk Edit và lưu ghi chú Markdown từng máy kèm checklist và dán lệnh 1 chạm.",
        },
        {
          title: "Điều hướng Quay lại / Đi tới thống nhất",
          description:
            "Di chuyển mượt giữa Dashboard, Machine Detail Hub, Tài nguyên, Cài đặt và các tab Terminal với lịch sử xuyên suốt và giữ nguyên trạng thái.",
        },
        {
          title: "Workspace nhóm & Đồng bộ chọn lọc",
          description:
            "Đồng bộ qua Git Repo hoặc Thư mục dùng chung theo từng phạm vi (Machines, Notes, Topologies, Snippets, Port Forwards, Layouts), kèm Sync Review và Pull-Only.",
        },
      ],
    },
    topology: {
      eyebrow: "02 · Sơ đồ cụm mạng",
      title: "Nhìn toàn cảnh kiến trúc trên một bản đồ tương tác",
      subtitle:
        "Mô hình hoá cụm VPS, service, process và hệ thống bên ngoài với bố cục thông minh và lớp định tuyến trực quan.",
      imgAlt:
        "Sơ đồ Cluster Topology Map với cụm nhóm dính kết, luồng gói tin động, lớp ProxyJump / Port Forwarding và thẻ Auto-Map Servers",
      points: [
        {
          title: "Mô hình mức Process & Cluster",
          description:
            "Gom tiến trình/container vào cụm vps, cross-vps, external hoặc logical kèm mở SSH nhanh, thanh màu role, badge runtime/env, ports và domain.",
        },
        {
          title: "Điều hướng mật độ cao",
          description:
            "Làm việc mượt với 30–60 sơ đồ và map 130+ node / 300+ edge nhờ 1-hop highlight, focus-only edges, Auto-Layout theo cụm và Fit to Screen không che khuất.",
        },
        {
          title: "Inspector, Ghi chú & Xuất/Nhập",
          description:
            "Ghi chú Markdown tự lưu cho từng Node, Edge, Group và Topology (đồng bộ Git), tự động dựng sơ đồ 1 chạm, Import JSON batch và Export SVG/PNG.",
        },
      ],
    },
    ai: {
      eyebrow: "03 · Trợ lý AI tích hợp",
      title: "AI tuỳ chọn, luôn đặt an toàn Production lên trước",
      subtitle:
        "Dùng mô hình cục bộ hoặc nhà cung cấp bạn tin cậy ngay cạnh terminal — luôn che bí mật, luôn xem trước khác biệt, không tự ý tác động máy PROD.",
      imgAlt:
        "Trợ lý AI tích hợp với chế độ Sidebar và Terminal, xem trước khác biệt kèm xác nhận Production và các tác vụ máy chủ thiết thực",
      points: [
        {
          title: "Hai chế độ linh hoạt",
          description:
            "Dùng AI Sidebar gốc (Ollama, OpenAI, Anthropic, MiniMax) hoặc Terminal AI nhúng (Claude Code, Codex, OpenCode) hỗ trợ đầy đủ bộ gõ tiếng Việt trên macOS.",
        },
        {
          title: "Hỗ trợ thực tế cho vận hành",
          description:
            "Chẩn đoán lỗi từ log và số liệu máy chủ, kiểm tra log Docker/dịch vụ, soạn sửa file cấu hình, rà soát bảo mật và sắp xếp sơ đồ cụm mạng.",
        },
        {
          title: "Luôn trong tầm kiểm soát",
          description:
            "Dữ liệu nhạy cảm được tự động che ẩn, mọi chỉnh sửa đều hiện diff kèm sao lưu & Hoàn tác 1 chạm, và thao tác trên máy PROD luôn cần xác nhận.",
        },
      ],
    },
    ops: {
      eyebrow: "04 · Giám sát, Cấu hình & SFTP",
      title: "Theo dõi live, quản lý Docker, bảo mật chống khoá & SFTP 2 cột",
      subtitle:
        "Tất cả nằm gọn trong Machine Detail Hub của từng máy — kiểm tra, chỉnh sửa, truyền file và hardening không cần mở nhiều cửa sổ rời.",
      imgAlt:
        "Ba thẻ Bento giới thiệu giám sát máy chủ và Docker logs, cấu hình bảo mật chống tự khoá máy, và trình quản lý SFTP 2 cột kèm trình sửa mã",
      cards: [
        {
          title: "Giám sát Live & Quản lý Docker",
          description:
            "Theo dõi CPU từng nhân, RAM & Swap, Disk, tốc độ RX/TX, nhiệt độ và top tiến trình. Quản lý Docker theo Compose stack, Inspect tự che secret, log live (-f) và shell container.",
        },
        {
          title: "Cấu hình máy chủ an toàn",
          description:
            "Chỉnh Đăng nhập SSH, Tường lửa và Tài khoản & Khoá với thẻ trạng thái trực tiếp và mở khoá sudo thống nhất. Xem trước diff cũ → mới và tự rollback chống khoá.",
        },
        {
          title: "SFTP 2 cột & Hàng đợi truyền tệp",
          description:
            "Duyệt song song Local ↔ Remote, Upload, Download, chmod và xoá hàng loạt. Kéo thả từ máy tính, quản lý tiến trình qua Transfer Queue kèm thử lại.",
        },
        {
          title: "Trình sửa mã tích hợp",
          description:
            "Sửa trực tiếp file cấu hình và script từ xa ngay trong ứng dụng với tô sáng cú pháp và phân quyền trực quan, không cần thoát ra app ngoài.",
        },
      ],
      installerLabel: "Danh mục cài đặt công cụ 1 chạm (Tool Installer)",
      installerNote:
        "Quét các gói còn thiếu trên máy chủ từ xa hoặc máy cục bộ và cài hàng loạt kèm tiến trình trực tiếp:",
      securityLabel: "Bảo mật & Bộ công cụ mạng chuyên sâu",
      securityItems: [
        "Tự động đồng bộ ~/.ssh/config (bao gồm ProxyJump)",
        "Vault mã hoá AES-256-GCM mở khoá bằng Keychain / Credential Manager / Secret Service",
        "Tạo SSH Key & Định danh (Identities) tái sử dụng",
        "Jump Host (Bastion) nhiều hop & Proxy SOCKS5 / HTTP CONNECT",
        "Port Forwarding trực quan (Local / Remote / Dynamic) kèm kiểm tra sức khoẻ",
        "Kho Snippets có biến ({{var:default}}) & sao lưu mã hoá",
      ],
    },
    cli: {
      eyebrow: "CLI & Model Context Protocol",
      title: "CLI sshbox độc lập & MCP server 55 công cụ",
      subtitle:
        "Tự động hoá SSH Box từ script hoặc kết nối trực tiếp Claude Code, Codex, Cursor, Antigravity — ngay cả khi đã tắt cửa sổ desktop.",
      points: [
        {
          title: "Đa nền tảng & Chạy độc lập",
          description:
            "Hoạt động trên macOS, Windows và Linux trên mọi workspace. Mọi thay đổi tự động đồng bộ vào cửa sổ SSH Box đang mở sau ~500ms.",
        },
        {
          title: "Bao phủ toàn bộ tính năng",
          description:
            "Hỗ trợ hosts, exec, sftp, docker, metrics, ps, logs, pf, snippets, vps, topology, sync, installer, audit và mcp kèm xuất --json chuẩn.",
        },
        {
          title: "Chính sách Fail-Fast an toàn",
          description:
            "Mặc định là standard (read-only / standard / full). Không lộ secret, tự che dữ liệu nhạy cảm, từ chối thao tác nguy hiểm nếu thiếu --yes hoặc sửa PROD thiếu --allow-prod, và ghi ai-audit.jsonl.",
        },
      ],
      tabCli: "Ví dụ lệnh CLI",
      tabMcp: "Cấu hình MCP (55 tool)",
      copy: "Sao chép",
      copied: "Đã chép",
      installHint: "Cài đặt 1 chạm trong app: Cài đặt → Trợ lý AI → Cài đặt CLI",
    },
    themes: {
      eyebrow: "Giao diện & Cá nhân hoá",
      title: "Tuỳ biến đúng phong cách làm việc của bạn",
      subtitle:
        "Chuyển đổi mượt giữa 6 chủ đề ứng dụng (Tối, Sáng & Hệ thống), 6 màu nhấn và 8 bảng màu terminal.",
      imgAlt:
        "Bộ sưu tập 6 chủ đề ứng dụng (chế độ Tối, Sáng & Hệ thống), 6 màu nhấn và 8 bảng màu terminal của SSH Box",
      badges: [
        "Tối / Sáng / Hệ thống",
        "Hỗ trợ sẵn Nerd Fonts",
        "Tuỳ biến mọi phím tắt",
        "Chuyển đổi nhanh EN / VI",
      ],
    },
    download: {
      eyebrow: "Tải xuống",
      title: "Cài SSH Box trên máy tính của bạn",
      subtitle:
        "Miễn phí, mã nguồn mở Apache-2.0, tự động cập nhật ngầm mà không làm gián đoạn phiên SSH đang mở.",
      recommended: "Khuyên dùng",
      downloadBtn: "Tải về",
      viewAllReleases: "Xem toàn bộ bản phát hành & checksum trên GitHub",
      options: [
        {
          id: "macos",
          os: "macos",
          title: "macOS",
          subtitle: "Universal (Apple Silicon & Intel)",
          ext: ".dmg",
          url: DOWNLOAD_URLS.macos,
        },
        {
          id: "windows",
          os: "windows",
          title: "Windows",
          subtitle: "Bộ cài 64-bit (NSIS)",
          ext: ".exe",
          url: DOWNLOAD_URLS.windows,
        },
        {
          id: "linuxAppImage",
          os: "linux",
          title: "Linux AppImage",
          subtitle: "File chạy độc lập di động",
          ext: ".AppImage",
          url: DOWNLOAD_URLS.linuxAppImage,
        },
        {
          id: "linuxDeb",
          os: "linux",
          title: "Linux Debian / Ubuntu",
          subtitle: "Gói cài đặt hệ thống (.deb)",
          ext: ".deb",
          url: DOWNLOAD_URLS.linuxDeb,
        },
      ],
      tipsTitle: "Lưu ý cài đặt nhanh",
      macosGatekeeperLabel: "Mở lần đầu trên macOS (nếu Gatekeeper chặn):",
      linuxAppImageLabel: "Linux AppImage (cấp quyền thực thi trước khi mở):",
      macosKeychainNote:
        "Keychain trên macOS: Vì bản build được ký ad-hoc, khi cập nhật chỉ hỏi quyền vault:master-key tối đa 1 lần (chọn Always Allow).",
      autoUpdateNote:
        "Tự động cập nhật chạy ngầm không làm đứt phiên SSH đang mở và hiển thị hộp thoại Có gì mới sau khi nâng cấp.",
    },
    shortcuts: {
      eyebrow: "Phím tắt thông dụng",
      title: "Làm việc nhanh ngay trên bàn phím",
      subtitle: "Bạn có thể tuỳ chỉnh lại toàn bộ phím tắt trong Cài đặt → Phím tắt.",
      tabMac: "macOS",
      tabWin: "Windows / Linux",
      colAction: "Thao tác",
      colKeys: "Phím tắt",
      labels: {
        palette: "Bảng lệnh nhanh (Command Palette)",
        newTab: "Mở tab Local mới",
        split: "Chia dọc / Chia ngang khung",
        closePane: "Đóng khung hiện tại",
        switchPane: "Chuyển khung kế / trước",
        switchTab: "Chuyển tab kế / trước",
        tabNum: "Chuyển nhanh tới Tab 1 – 9",
        monitor: "Bật/tắt bảng giám sát máy chủ",
        sidebar: "Thu gọn / mở rộng thanh bên",
        find: "Tìm kiếm trong Terminal",
        history: "Quay lại / Đi tới màn hình",
        settings: "Mở Cài đặt",
      },
    },
    faq: {
      eyebrow: "Hỏi đáp",
      title: "Câu hỏi thường gặp",
      subtitle:
        "Giải đáp nhanh về giấy phép, bảo mật dữ liệu, giới hạn AI và nền tảng hỗ trợ.",
      items: [
        {
          q: "SSH Box có miễn phí và mã nguồn mở không?",
          a: "Có. SSH Box hoàn toàn miễn phí và mã nguồn mở theo giấy phép Apache License 2.0. Bạn có thể tải bộ cài cho macOS, Windows và Linux từ GitHub Releases hoặc tự xem mã nguồn và build lại.",
        },
        {
          q: "Mật khẩu SSH, passphrase và API key được lưu ở đâu?",
          a: "Mọi bí mật được mã hoá cục bộ bằng AES-256-GCM trong vault trên máy bạn, mở khoá bằng một master key duy nhất lưu trong Keychain hệ thống (macOS Keychain, Windows Credential Manager hoặc Linux Secret Service). Không có mật khẩu nào bị ghi vào layout hay repo đồng bộ.",
        },
        {
          q: "SSH Box có bắt buộc tạo tài khoản cloud không?",
          a: "Không. SSH Box hoạt động hoàn toàn cục bộ (local-first) và không cần đăng nhập cloud. Tính năng đồng bộ workspace nhóm là tuỳ chọn, chạy qua Git repo hoặc thư mục dùng chung của riêng bạn.",
        },
        {
          q: "Ứng dụng hỗ trợ những nhà cung cấp AI và MCP client nào?",
          a: "AI Sidebar tuỳ chọn hỗ trợ mô hình cục bộ như Ollama cùng OpenAI, Anthropic và MiniMax. Terminal AI nhúng chạy Claude Code, Codex và OpenCode. CLI sshbox độc lập còn cung cấp stdio MCP server gồm 55 công cụ cho Claude Code, Codex, Cursor và Antigravity.",
        },
        {
          q: "Cấu hình máy chủ an toàn chống tự khoá VPS như thế nào?",
          a: "Trước khi áp dụng thay đổi lên SSH login, tường lửa hay tài khoản và khoá, SSH Box hiển thị bản xem trước diff cũ → mới, kiểm tra cú pháp, xác minh kết nối thực sau khi reload và tự động hoàn tác nếu kết nối thất bại.",
        },
        {
          q: "SSH Box hỗ trợ những hệ điều hành và kiến trúc nào?",
          a: "SSH Box phát hành bản macOS Universal .dmg (Apple Silicon & Intel), bộ cài Windows 64-bit NSIS (.exe), và gói Linux .AppImage / .deb build trên Ubuntu 22.04 (glibc 2.35) tương thích rộng rãi.",
        },
      ],
    },
    footer: {
      tagline: "Ứng dụng Quản lý SSH, Sơ đồ Cụm mạng & Trợ lý AI Hiện đại.",
      license: "Giấy phép Apache-2.0",
      releases: "Bản phát hành",
      changelog: "Changelog",
      issues: "Báo lỗi",
      backToTop: "Về đầu trang",
      copyright: "© 2026 Neos Nguyen (@nvdnvd00)",
    },
  },
};
