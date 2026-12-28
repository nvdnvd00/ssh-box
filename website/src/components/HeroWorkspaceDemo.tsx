import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  GitBranch,
  HardDrive,
  Home,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  PanelLeft,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  Server,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Upload,
  Waypoints,
} from "lucide-react";
import type { Lang } from "../content";

interface HostCardSpec {
  id: string;
  name: string;
  env: "PROD" | "STG";
  ip: string;
  user: string;
  route: string;
  cpu: number;
  ram: number;
  disk: number;
  rx: string;
  tx: string;
  uptime: string;
  latency: string;
  containers: { name: string; status: string; port: string }[];
  warnLine: string;
  diffFile: string;
  diffOld: string;
  diffNew: string;
}

const FLEET_HOSTS: HostCardSpec[] = [
  {
    id: "prod-api-01",
    name: "prod-api-01",
    env: "PROD",
    ip: "10.24.0.12",
    user: "neos",
    route: "bastion-sg → prod-api-01",
    cpu: 24,
    ram: 38,
    disk: 42,
    rx: "18.4 MB/s",
    tx: "6.2 MB/s",
    uptime: "42d 11h",
    latency: "12.4ms",
    containers: [
      { name: "api-v2", status: "Up 14d (healthy)", port: ":8080" },
      { name: "nginx-edge", status: "Up 14d", port: ":443" },
      { name: "redis-7", status: "Up 14d", port: ":6379" },
    ],
    warnLine: "upstream timed out (15s) on /v2/stream",
    diffFile: "/etc/nginx/conf.d/api.conf",
    diffOld: "proxy_read_timeout 15s;",
    diffNew: "proxy_read_timeout 60s;",
  },
  {
    id: "prod-db-01",
    name: "prod-db-01",
    env: "PROD",
    ip: "10.24.0.44",
    user: "admin",
    route: "bastion-sg → prod-db-01",
    cpu: 68,
    ram: 74,
    disk: 61,
    rx: "34.1 MB/s",
    tx: "28.7 MB/s",
    uptime: "88d 04h",
    latency: "14.1ms",
    containers: [
      { name: "postgres-16", status: "Up 38d (healthy)", port: ":5432" },
      { name: "pgbouncer", status: "Up 38d", port: ":6432" },
    ],
    warnLine: "checkpoint sync took 2.1s (shared_buffers near 80%)",
    diffFile: "/etc/postgresql/16/main/postgresql.conf",
    diffOld: "max_wal_size = 1GB",
    diffNew: "max_wal_size = 4GB",
  },
  {
    id: "edge-proxy-01",
    name: "edge-proxy-01",
    env: "PROD",
    ip: "198.51.100.8",
    user: "ops",
    route: "direct · tls 1.3",
    cpu: 16,
    ram: 46,
    disk: 29,
    rx: "52.0 MB/s",
    tx: "49.4 MB/s",
    uptime: "22d 19h",
    latency: "6.8ms",
    containers: [
      { name: "caddy-edge", status: "Up 22d (healthy)", port: ":443" },
      { name: "fail2ban", status: "Up 22d", port: "host" },
    ],
    warnLine: "rate limit burst triggered from 203.0.113.45",
    diffFile: "/etc/caddy/Caddyfile",
    diffOld: "rate_limit 120r/m",
    diffNew: "rate_limit 90r/m",
  },
  {
    id: "stg-worker-02",
    name: "stg-worker-02",
    env: "STG",
    ip: "10.28.1.9",
    user: "dev",
    route: "wireguard → stg-worker-02",
    cpu: 12,
    ram: 31,
    disk: 54,
    rx: "3.1 MB/s",
    tx: "1.4 MB/s",
    uptime: "4d 06h",
    latency: "18.2ms",
    containers: [
      { name: "worker-queue", status: "Up 4d (healthy)", port: "internal" },
    ],
    warnLine: "retry queue depth at 14 jobs (email-digest)",
    diffFile: "/srv/worker/compose.yml",
    diffOld: "CONCURRENCY: 2",
    diffNew: "CONCURRENCY: 4",
  },
];

const ARC_UNITS = (220 / 360) * 100;

function telemetryColor(pct: number): string {
  if (pct >= 85) return "#f43f5e";
  if (pct >= 65) return "#f59e0b";
  return "#22c55e";
}

/** Exact 220° PrecisionArcGauge matching src/components/DashboardFleetOverview.tsx */
function PrecisionArcGauge({
  percent,
  label,
}: {
  percent: number;
  label: string;
}) {
  const size = 50;
  const strokeWidth = 4;
  const cx = size / 2;
  const cy = size / 2;
  const radius = (size - strokeWidth) / 2;
  const filledUnits = (Math.min(100, Math.max(0, percent)) / 100) * ARC_UNITS;
  const color = telemetryColor(percent);

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size - 6 }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="overflow-visible"
          aria-hidden="true"
        >
          <g transform={`rotate(160 ${cx} ${cy})`}>
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              pathLength={100}
              fill="transparent"
              strokeWidth={strokeWidth}
              strokeDasharray={`${ARC_UNITS} 100`}
              strokeLinecap="round"
              className="stroke-slate-300 dark:stroke-slate-800"
            />
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              pathLength={100}
              fill="transparent"
              stroke={color}
              strokeWidth={strokeWidth}
              strokeDasharray={`${filledUnits} 100`}
              strokeLinecap="round"
              className="transition-all duration-500"
            />
          </g>
        </svg>
        <span className="absolute pt-0.5 font-mono text-[10px] font-bold tabular-nums text-slate-900 dark:text-slate-100">
          {percent}%
        </span>
      </div>
      <span className="text-[9.5px] font-medium text-slate-500 dark:text-slate-400">
        {label}
      </span>
    </div>
  );
}

type HomeView = "dashboard" | "machines" | "topology" | "sftp";

export function HeroWorkspaceDemo({
  lang,
  onOpenPalette,
}: {
  lang: Lang;
  onOpenPalette: () => void;
}) {
  const isVi = lang === "vi";
  const [surface, setSurface] = useState<"home" | "terminal">("home");
  const [homeView, setHomeView] = useState<HomeView>("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [hostId, setHostId] = useState<string>("prod-api-01");
  const [aiOpen, setAiOpen] = useState(true);
  const [approvedHosts, setApprovedHosts] = useState<Record<string, boolean>>({});
  const [lastCmd, setLastCmd] = useState<"docker" | "uptime" | "probe">("docker");
  const [uploadPct, setUploadPct] = useState(72);
  const [uploading, setUploading] = useState(false);

  const host = FLEET_HOSTS.find((h) => h.id === hostId) ?? FLEET_HOSTS[0];
  const isApproved = Boolean(approvedHosts[host.id]);

  useEffect(() => {
    if (!uploading) return;
    const id = window.setInterval(() => {
      setUploadPct((p) => {
        if (p >= 100) {
          setUploading(false);
          return 100;
        }
        return Math.min(100, p + 10);
      });
    }, 120);
    return () => window.clearInterval(id);
  }, [uploading]);

  const openHostTerminal = (id: string) => {
    setHostId(id);
    setSurface("terminal");
  };

  const navItems: {
    id: string;
    label: string;
    icon: typeof LayoutDashboard;
    color: string;
    count?: number;
    view?: HomeView;
  }[] = [
    {
      id: "dashboard",
      label: isVi ? "Bảng điều khiển" : "Dashboard",
      icon: LayoutDashboard,
      color: "text-emerald-400",
      view: "dashboard",
    },
    {
      id: "machines",
      label: isVi ? "Máy chủ (Hosts)" : "Machines",
      icon: Server,
      color: "text-emerald-400",
      count: 4,
      view: "machines",
    },
    {
      id: "topology",
      label: "Topology",
      icon: Waypoints,
      color: "text-violet-400",
      count: 3,
      view: "topology",
    },
    {
      id: "keychain",
      label: isVi ? "Kho khóa" : "Keychain",
      icon: KeyRound,
      color: "text-amber-400",
      count: 6,
    },
    {
      id: "snippets",
      label: isVi ? "Đoạn lệnh" : "Snippets",
      icon: Code2,
      color: "text-rose-400",
      count: 14,
    },
    {
      id: "pf",
      label: isVi ? "Chuyển tiếp cổng" : "Port Forwarding",
      icon: GitBranch,
      color: "text-indigo-400",
      count: 3,
    },
    {
      id: "sftp",
      label: isVi ? "Truyền tệp SFTP" : "SFTP",
      icon: HardDrive,
      color: "text-amber-400",
      view: "sftp",
    },
    {
      id: "logs",
      label: isVi ? "Nhật ký phiên" : "Session Logs",
      icon: ScrollText,
      color: "text-cyan-400",
    },
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[#f8fafc] text-slate-900 shadow-2xl shadow-slate-900/15 dark:bg-[#0b0e14] dark:text-slate-100 dark:shadow-black/70">
      {/* Real SSH Box Top Tab Bar (h-11, Termius-style pinned Home + session tabs) */}
      <div className="flex h-11 items-center justify-between gap-2 border-b border-slate-200/90 bg-slate-100/95 px-3 dark:border-[#232f46]/80 dark:bg-[#080a0f]/95">
        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
          {/* macOS traffic lights */}
          <div className="mr-1.5 flex shrink-0 items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          </div>

          {surface === "home" && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              title={isVi ? "Thu gọn / mở rộng thanh bên" : "Toggle sidebar"}
              className={`hidden h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition md:inline-flex ${
                sidebarCollapsed
                  ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : "border-transparent bg-slate-200/70 text-slate-500 hover:text-slate-900 dark:bg-[#171f30]/60 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Back / Forward arrows */}
          <div className="hidden shrink-0 items-center gap-0.5 text-slate-400 sm:flex">
            <button
              type="button"
              onClick={() => setSurface("home")}
              aria-label="Back"
              className="inline-flex h-7 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-slate-200/70 dark:hover:bg-[#222d42]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSurface("terminal")}
              aria-label="Forward"
              className="inline-flex h-7 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-slate-200/70 dark:hover:bg-[#222d42]"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Pinned Home tab with real Emerald bottom indicator */}
          <button
            type="button"
            onClick={() => setSurface("home")}
            className={`relative flex h-8 shrink-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg px-2.5 text-xs font-medium transition ${
              surface === "home"
                ? "border border-slate-300 bg-white text-slate-900 shadow-2xs dark:border-[#232f46] dark:bg-[#101520] dark:text-slate-100"
                : "border border-transparent bg-slate-200/60 text-slate-500 hover:text-slate-900 dark:bg-[#171f30]/55 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            {surface === "home" && (
              <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-emerald-500" />
            )}
            <Home className="h-3.5 w-3.5 text-emerald-500" />
            <span>{isVi ? "Trang chủ" : "Home"}</span>
          </button>

          {/* Real Workspace Switcher pill */}
          <div className="hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300/80 bg-slate-200/65 px-2.5 text-xs font-medium text-slate-700 lg:flex dark:border-[#232f46]/80 dark:bg-[#171f30]/65 dark:text-slate-200">
            <span>Personal</span>
            <span className="inline-flex items-center gap-0.5 rounded bg-slate-300/70 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 dark:bg-[#1c2538] dark:text-slate-400">
              <Lock className="h-2.5 w-2.5" />
              Local
            </span>
            <ChevronDown className="h-3 w-3 opacity-60" />
          </div>

          {/* Active Session Tab with PROD pill & split pane count */}
          <button
            type="button"
            onClick={() => setSurface("terminal")}
            className={`relative flex h-8 shrink-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg px-2.5 text-xs font-medium transition ${
              surface === "terminal"
                ? "border border-slate-300 bg-white text-slate-900 shadow-2xs dark:border-[#232f46] dark:bg-[#101520] dark:text-slate-100"
                : "border border-transparent bg-slate-200/60 text-slate-500 hover:text-slate-900 dark:bg-[#171f30]/55 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            {surface === "terminal" && (
              <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-emerald-500" />
            )}
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]" />
            <span className="font-mono">{host.name}</span>
            <span
              className={`rounded px-1 font-mono text-[9px] font-bold ${
                host.env === "PROD"
                  ? "bg-rose-500/15 text-rose-500 dark:text-rose-400"
                  : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
              }`}
            >
              {host.env}
            </span>
            <span className="rounded bg-emerald-500/15 px-1 font-mono text-[9.5px] font-semibold text-emerald-600 dark:text-emerald-400">
              2
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenPalette}
            aria-label="Quick Connect"
            className="hidden h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 sm:inline-flex dark:text-slate-400 dark:hover:bg-[#222d42] dark:hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right Titlebar Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          {surface === "terminal" && (
            <span className="hidden h-7 items-center gap-1 rounded-lg border border-slate-300/80 bg-slate-200/65 px-2 text-[11px] font-medium text-slate-600 sm:inline-flex dark:border-[#232f46]/80 dark:bg-[#171f30]/75 dark:text-slate-300">
              <SlidersHorizontal className="h-3 w-3" />
              <span>Tools</span>
            </span>
          )}
          <span className="hidden h-7 items-center gap-1 rounded-lg border border-slate-300/80 bg-slate-200/65 px-2 text-[11px] text-slate-600 xl:inline-flex dark:border-[#232f46]/80 dark:bg-[#171f30]/75 dark:text-slate-300">
            <Layers className="h-3.5 w-3.5 text-emerald-500" />
            <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
              2
            </span>
          </span>
          <button
            type="button"
            onClick={onOpenPalette}
            className="hidden h-7 cursor-pointer items-center gap-1 rounded-lg border border-slate-300/80 bg-slate-200/65 px-2 text-[11px] font-medium text-slate-600 transition hover:text-slate-900 sm:inline-flex dark:border-[#232f46]/80 dark:bg-[#171f30]/75 dark:text-slate-300 dark:hover:text-white"
          >
            <Search className="h-3 w-3" />
            <kbd className="font-mono text-[10px]">⌘K</kbd>
          </button>
          <button
            type="button"
            onClick={() => {
              setSurface("terminal");
              setAiOpen((v) => !v);
            }}
            className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition ${
              surface === "terminal" && aiOpen
                ? "border-violet-500/45 bg-violet-500/15 text-violet-600 dark:text-violet-300"
                : "border-slate-300/80 bg-slate-200/65 text-slate-600 hover:text-violet-500 dark:border-[#232f46]/80 dark:bg-[#171f30]/75 dark:text-slate-300 dark:hover:text-violet-300"
            }`}
          >
            <Sparkles className="h-3 w-3 text-violet-400" />
            <span className="hidden sm:inline">
              {surface === "terminal" && aiOpen ? "AI Active" : "AI"}
            </span>
          </button>
        </div>
      </div>

      {/* App Main Shell */}
      <div className="flex min-h-[430px]">
        {/* Real Left AppSidebar (shown in Home views) */}
        {surface === "home" && (
          <aside
            className={`hidden shrink-0 flex-col justify-between border-r border-slate-200/90 bg-slate-100/80 p-2.5 transition-[width] duration-200 md:flex dark:border-[#232f46]/80 dark:bg-[#080a0f]/85 ${
              sidebarCollapsed ? "w-[56px]" : "w-[214px]"
            }`}
          >
            <div className="space-y-0.5">
              {!sidebarCollapsed && (
                <div className="px-2.5 pt-0.5 pb-1.5 font-mono text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400/75">
                  Workspace
                </div>
              )}

              {navItems.map((item) => {
                const Icon = item.icon;
                const active = Boolean(item.view && homeView === item.view);
                const interactive = Boolean(item.view);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!interactive}
                    onClick={() => item.view && setHomeView(item.view)}
                    title={item.label}
                    className={`relative flex h-8.5 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[12px] font-medium transition ${
                      interactive ? "cursor-pointer" : "cursor-default opacity-80"
                    } ${
                      active
                        ? "border border-emerald-500/25 bg-white text-slate-900 shadow-2xs dark:bg-[#101520] dark:text-slate-100"
                        : "border border-transparent text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1c2538]/60 dark:hover:text-slate-100"
                    }`}
                  >
                    {active && (
                      <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)]" />
                    )}
                    <Icon className={`h-4 w-4 shrink-0 ${item.color}`} />
                    {!sidebarCollapsed && (
                      <>
                        <span className="flex-1 truncate">{item.label}</span>
                        {item.count !== undefined && (
                          <span className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                            {item.count}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 space-y-2">
              {!sidebarCollapsed && (
                <div className="rounded-xl border border-slate-200/90 bg-white/80 p-2.5 dark:border-[#232f46]/80 dark:bg-[#101520]/80">
                  <div className="flex items-center justify-between text-[9.5px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    <span>Active Tunnels</span>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  </div>
                  <div className="mt-1 font-mono text-[10.5px] text-slate-700 dark:text-slate-300">
                    :5432 → prod-db-01
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-500">
                    ~/.ssh/config synced
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2.5 border-t border-slate-200/80 px-2.5 pt-2 text-[12px] font-medium text-slate-600 dark:border-[#232f46]/70 dark:text-slate-400">
                <Settings className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && (
                  <>
                    <span className="flex-1">{isVi ? "Cài đặt" : "Settings"}</span>
                    <kbd className="font-mono text-[10px] opacity-60">⌘,</kbd>
                  </>
                )}
              </div>
            </div>
          </aside>
        )}

        {/* Active Center Pane */}
        <div className="flex min-w-0 flex-1 flex-col">
          {surface === "home" && homeView === "dashboard" && (
            <div className="flex flex-1 flex-col justify-between p-4">
              <div>
                {/* Real Dashboard Fleet toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-700 dark:text-emerald-300">
                      {isVi ? "Tất cả" : "All"} <span className="font-mono">4</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-600 dark:border-[#232f46] dark:bg-[#101520] dark:text-slate-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Live <span className="font-mono">4</span>
                    </span>
                    <span className="hidden rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-500 sm:inline-flex dark:border-[#232f46] dark:bg-[#101520] dark:text-slate-400">
                      {isVi ? "Chờ" : "Idle"} 0
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-400 sm:flex dark:border-[#232f46] dark:bg-[#151c2c]">
                      <Search className="h-3 w-3" />
                      <span>{isVi ? "Tìm máy chủ..." : "Filter hosts..."}</span>
                      <kbd className="rounded bg-slate-100 px-1 font-mono text-[9.5px] dark:bg-[#1c2538]">
                        /
                      </kbd>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenPalette}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-emerald-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{isVi ? "Thêm máy" : "Add Machine"}</span>
                    </button>
                  </div>
                </div>

                {/* 4 Real Telemetry Fleet Cards with 220° PrecisionArcGauge */}
                <div className="grid gap-3 sm:grid-cols-2">
                  {FLEET_HOSTS.map((h) => (
                    <div
                      key={h.id}
                      className="group rounded-xl border border-slate-200/90 bg-white p-3.5 transition hover:border-emerald-500/45 dark:border-[#232f46] dark:bg-[#101520]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]" />
                            <span className="truncate font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                              {h.name}
                            </span>
                            <span
                              className={`rounded px-1 py-0.2 font-mono text-[9px] font-bold ${
                                h.env === "PROD"
                                  ? "bg-rose-500/15 text-rose-500 dark:text-rose-400"
                                  : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                              }`}
                            >
                              {h.env}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {h.ip} · up {h.uptime}
                          </div>
                        </div>
                        <span className="font-mono text-[10px] tabular-nums text-emerald-600 dark:text-emerald-400">
                          {h.latency}
                        </span>
                      </div>

                      <div className="mt-3 flex items-center justify-around rounded-lg bg-slate-50/90 px-2 py-2 dark:bg-[#0b0e14]/70">
                        <PrecisionArcGauge percent={h.cpu} label="CPU" />
                        <PrecisionArcGauge percent={h.ram} label="RAM" />
                        <PrecisionArcGauge percent={h.disk} label="Disk" />
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                          ↓ {h.rx} · ↑ {h.tx}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openHostTerminal(h.id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-1 font-mono text-[10px] font-bold text-emerald-700 transition hover:bg-emerald-500/25 dark:text-emerald-300"
                          >
                            <Terminal className="h-3 w-3" />
                            SSH
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHostId(h.id);
                              setHomeView("sftp");
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-2 py-1 font-mono text-[10px] font-semibold text-slate-600 transition hover:border-amber-500/40 hover:text-amber-600 dark:border-[#232f46] dark:text-slate-300 dark:hover:text-amber-300"
                          >
                            SFTP
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Real Dashboard keyboard hint bar */}
              <div className="mt-3 hidden flex-wrap items-center gap-3 border-t border-slate-200/80 pt-2.5 font-mono text-[10px] text-slate-500 sm:flex dark:border-[#232f46]/70 dark:text-slate-400">
                <span>
                  <kbd className="rounded border border-slate-300 px-1 dark:border-[#232f46]">/</kbd>{" "}
                  {isVi ? "Tìm" : "Search"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 px-1 dark:border-[#232f46]">↑↓</kbd>{" "}
                  {isVi ? "Di chuyển" : "Move"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 px-1 dark:border-[#232f46]">↵</kbd>{" "}
                  SSH
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 px-1 dark:border-[#232f46]">Space</kbd>{" "}
                  {isVi ? "Xem nhanh" : "Quick View"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 px-1 dark:border-[#232f46]">P</kbd>{" "}
                  {isVi ? "Ghim" : "Pin"}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 px-1 dark:border-[#232f46]">1–3</kbd>{" "}
                  {isVi ? "Chế độ" : "Layout"}
                </span>
              </div>
            </div>
          )}

          {surface === "home" && homeView === "machines" && (
            <div className="flex-1 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-bold">
                  {isVi ? "Danh sách máy chủ (Hosts)" : "Machines Inventory"}
                </span>
                <span className="font-mono text-[11px] text-emerald-500">
                  ~/.ssh/config synced
                </span>
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232f46] dark:bg-[#101520]">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[10px] text-slate-500 uppercase dark:border-[#232f46] dark:bg-[#171f30]/60 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Alias</th>
                      <th className="px-3 py-2">Host</th>
                      <th className="hidden px-3 py-2 sm:table-cell">Route</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#232f46]">
                    {FLEET_HOSTS.map((h) => (
                      <tr key={h.id}>
                        <td className="px-3 py-2.5 font-semibold">{h.name}</td>
                        <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                          {h.user}@{h.ip}
                        </td>
                        <td className="hidden px-3 py-2.5 text-slate-500 sm:table-cell dark:text-slate-400">
                          {h.route}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => openHostTerminal(h.id)}
                            className="cursor-pointer rounded-md bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-300"
                          >
                            Connect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {surface === "home" && homeView === "topology" && (
            <div className="flex flex-1 flex-col items-center justify-center bg-[#0b0e14] p-6 text-slate-100">
              <div className="w-full max-w-xl space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-violet-300">
                    <Waypoints className="h-4 w-4" />
                    Production Cluster Map
                  </span>
                  <span className="font-mono text-[10px] text-emerald-400">
                    ● 4 hosts · live routes
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {FLEET_HOSTS.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => openHostTerminal(h.id)}
                      className="cursor-pointer rounded-xl border border-violet-500/35 bg-[#101520] p-3 text-left transition hover:border-emerald-400"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        <span className="truncate font-mono text-[10.5px] font-bold">
                          {h.name}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[9.5px] text-slate-400">
                        {h.latency} · {h.env}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {surface === "home" && homeView === "sftp" && (
            <div className="flex flex-1 flex-col justify-between p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232f46] dark:bg-[#101520]">
                  <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] font-semibold dark:border-[#232f46] dark:bg-[#171f30]/60">
                    Local · ~/deploy
                  </div>
                  <div className="divide-y divide-slate-200 font-mono text-xs dark:divide-[#232f46]">
                    {["nginx.conf", "docker-compose.yml", "api-v2.tar.gz"].map((f) => (
                      <div key={f} className="flex justify-between px-3 py-2">
                        <span>{f}</span>
                        <span className="text-[10px] text-slate-400">0644</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232f46] dark:bg-[#101520]">
                  <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] font-semibold dark:border-[#232f46] dark:bg-[#171f30]/60">
                    {host.name}:/srv/app
                  </div>
                  <div className="divide-y divide-slate-200 font-mono text-xs dark:divide-[#232f46]">
                    {["nginx.conf", ".env.prod 🔒", "deploy.sh"].map((f) => (
                      <div key={f} className="flex justify-between px-3 py-2">
                        <span>{f}</span>
                        <span className="text-[10px] text-slate-400">remote</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-[#232f46] dark:bg-[#101520]">
                <div className="flex-1">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span>api-v2.tar.gz → {host.name}</span>
                    <span className="tabular-nums text-emerald-500">
                      {uploadPct}% {uploadPct === 100 ? "✓" : "· 42.6 MB/s"}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-150"
                      style={{ width: `${uploadPct}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUploadPct(10);
                    setUploading(true);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload</span>
                </button>
              </div>
            </div>
          )}

          {surface === "terminal" && (
            <div className="flex flex-1 flex-col lg:flex-row">
              <div className="flex min-w-0 flex-1 flex-col bg-[#0b0e14] text-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232f46] bg-[#0e131d] px-3.5 py-1.5 font-mono text-[11px]">
                  <div className="flex flex-wrap items-center gap-3 tabular-nums">
                    <span className="text-slate-400">
                      CPU <strong className="text-emerald-400">{host.cpu}%</strong>
                    </span>
                    <span className="text-slate-400">
                      RAM <strong className="text-cyan-400">{host.ram}%</strong>
                    </span>
                    <span className="hidden text-slate-400 sm:inline">
                      RX <strong className="text-blue-400">{host.rx}</strong>
                    </span>
                  </div>
                  <span className="rounded bg-[#171f30] px-2 py-0.5 text-[10px] text-slate-300">
                    {host.route}
                  </span>
                </div>

                <div className="flex-1 p-3.5 font-mono text-xs leading-6">
                  <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "docker", label: "docker compose ps" },
                        { id: "uptime", label: "uptime" },
                        { id: "probe", label: "sshbox vps probe" },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setLastCmd(c.id)}
                        className={`cursor-pointer rounded border px-2 py-0.5 text-[10px] transition ${
                          lastCmd === c.id
                            ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                            : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>

                  <div>
                    <span className="text-emerald-400">
                      {host.user}@{host.name}
                    </span>
                    <span className="text-slate-500">:~$ </span>
                    <span className="text-slate-100">
                      {lastCmd === "docker"
                        ? "docker compose ps"
                        : lastCmd === "uptime"
                          ? "uptime -p"
                          : `sshbox vps probe ${host.name} --json`}
                    </span>
                  </div>

                  {lastCmd === "docker" && (
                    <div className="mt-1 space-y-0.5 text-[11px]">
                      {host.containers.map((c) => (
                        <div key={c.name} className="flex flex-wrap gap-x-4">
                          <span className="w-28 text-cyan-300">{c.name}</span>
                          <span className="w-36 text-emerald-400">{c.status}</span>
                          <span className="text-slate-400">{c.port}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {lastCmd === "uptime" && (
                    <div className="mt-1 text-[11px] text-slate-300">
                      up {host.uptime} · load 0.42 0.38 0.31 · memory {host.ram}% used
                    </div>
                  )}
                  {lastCmd === "probe" && (
                    <pre className="mt-1 text-[11px] text-cyan-300">
                      {`{ "host": "${host.name}", "ssh": "key-only", "ufw": "active" }`}
                    </pre>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-bold text-amber-300">
                      WARN
                    </span>
                    <span className="text-slate-300">{host.warnLine}</span>
                  </div>
                  <div className="mt-2 flex items-center">
                    <span className="text-emerald-400">
                      {host.user}@{host.name}
                    </span>
                    <span className="text-slate-500">:~$ </span>
                    <span className="caret-blink ml-1 inline-block h-3.5 w-2 bg-emerald-400" />
                  </div>
                </div>

                {/* Bottom Split Local Shell Pane */}
                <div className="border-t border-[#232f46] bg-[#080a0f] px-3.5 py-2 font-mono text-[11px] leading-5">
                  <span className="text-violet-400">~/ssh-box</span>
                  <span className="text-slate-500"> $ </span>
                  <span className="text-slate-200">sshbox pf status --json</span>
                  <div className="text-emerald-400">
                    {`{"tunnel":"pg-tunnel","local":5432,"state":"healthy"}`}
                  </div>
                </div>
              </div>

              {aiOpen && (
                <div className="hidden w-64 shrink-0 flex-col justify-between border-l border-[#232f46] bg-[#0e131e] p-3 text-slate-100 lg:flex">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-violet-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        AI Assistant
                      </span>
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">
                        MASKED
                      </span>
                    </div>
                    <p className="rounded-xl border border-[#232f46] bg-[#101520] p-2.5 text-[11px] text-slate-300">
                      {isVi
                        ? `Chẩn đoán ${host.name}. Secret DB_PASS=•••••••• đã tự che.`
                        : `Diagnosed ${host.name}. Secret DB_PASS=•••••••• auto-masked.`}
                    </p>
                    <div className="overflow-hidden rounded-xl border border-[#232f46] bg-[#0b0e14] font-mono text-[10px]">
                      <div className="border-b border-[#232f46] px-2.5 py-1 text-slate-400">
                        {host.diffFile}
                      </div>
                      <div className="bg-rose-500/15 px-2.5 py-1 text-rose-300">
                        - {host.diffOld}
                      </div>
                      <div className="bg-emerald-500/15 px-2.5 py-1 text-emerald-300">
                        + {host.diffNew}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setApprovedHosts((p) => ({ ...p, [host.id]: !p[host.id] }))
                      }
                      className={`inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        isApproved
                          ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "bg-violet-600 text-white hover:bg-violet-500"
                      }`}
                    >
                      {isApproved ? (
                        <>
                          <RotateCcw className="h-3 w-3" />
                          <span>{isVi ? "Hoàn tác 1 chạm" : "1-Click Rollback"}</span>
                        </>
                      ) : (
                        <>
                          <Check className="h-3 w-3" />
                          <span>
                            {isVi ? `Duyệt (${host.env})` : `Approve (${host.env})`}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Exact Real 28px Bottom Status Bar */}
      <div className="flex h-7 items-center justify-between gap-2 border-t border-slate-200/90 bg-slate-100/95 px-3.5 font-mono text-[10.5px] tabular-nums text-slate-500 dark:border-[#232f46]/80 dark:bg-[#080a0f]/95 dark:text-slate-400">
        <span className="inline-flex items-center gap-2 truncate">
          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]" />
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            SSH Box
          </span>
          <span>· 4 hosts · 2 sessions</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
          <Lock className="h-3 w-3" />
          <span>OS Keychain Protected</span>
        </span>
      </div>
    </div>
  );
}
