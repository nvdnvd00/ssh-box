import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Check,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Container,
  Copy,
  Flame,
  Folder,
  FolderOpen,
  Grip,
  HardDrive,
  KeyRound,
  Layers,
  LayoutGrid,
  List,
  Maximize2,
  Package,
  PanelLeft,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
  Star,
  Tag,
  Terminal as TerminalIcon,
  Waypoints,
  WifiOff,
  X,
} from "lucide-react";
import {
  DashboardDisplayStyle,
  HostEntry,
  ResourcesStoreData,
  ServerMetrics,
  TelemetryStatusEvent,
} from "../types";
import { AppSettingsConfig } from "../themes";
import { getI18n } from "../i18n";
import { buildFolderTree, FolderTreeNode } from "../utils/hostFolders";
import {
  formatRouteBadge,
  formatRouteTooltip,
  resolveConnectionRoute,
} from "../utils/connectionRoute";
import {
  buildFleetRows,
  computeFleetSummary,
  computeFlipOffsets,
  filterAndSortFleetRows,
  FleetGroupBy,
  FleetMachineRow,
  FleetSortBy,
  FleetStatusFilter,
  FlipBox,
  formatSshCommand,
  groupFleetRows,
} from "../utils/dashboardFleet";
import { SelectField } from "./SelectField";

const STORAGE_KEYS = {
  displayStyle: "ssh-box:dashboard-display-style",
  sortBy: "ssh-box:dashboard-sort-by",
  groupBy: "ssh-box:dashboard-group-by",
  pinnedHosts: "ssh-box:dashboard-pinned-hosts",
  railOpen: "ssh-box:dashboard-rail-open",
  collapsedGroups: "ssh-box:dashboard-collapsed-groups",
} as const;

export function formatBytesPerSec(kbps: number): string {
  const bytes = Math.max(0, kbps * 1024);
  if (bytes < 1024) return `${Math.round(bytes)} B/s`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB/s`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function formatRawBytesPerSec(bytes: number): string {
  const b = Math.max(0, bytes);
  if (b < 1024) return `${Math.round(b)} B/s`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB/s`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function formatRssKb(kb: number): string {
  if (!kb || kb <= 0) return "0 K";
  if (kb < 1024) return `${kb} K`;
  if (kb < 1024 * 1024) return `${(kb / 1024).toFixed(1)} M`;
  return `${(kb / (1024 * 1024)).toFixed(2)} G`;
}

export function formatUptime(seconds?: number): string {
  if (!seconds || seconds <= 0) return "—";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export const CircularRingGauge: React.FC<{
  percent: number;
  label: string;
  size?: number;
  strokeWidth?: number;
  color?: string;
}> = ({ percent, label, size = 62, strokeWidth = 5.5, color }) => {
  const clamped = Math.min(
    100,
    Math.max(0, Number.isFinite(percent) ? percent : 0),
  );
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    color ??
    (clamped >= 85 ? "#f43f5e" : clamped >= 65 ? "#f59e0b" : "#22c55e");

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-secondary/90"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="transition-all duration-500 ease-out"
          />
        </svg>
        <span className="absolute text-[11px] font-bold font-mono tabular-nums text-foreground">
          {Math.round(clamped)}%
        </span>
      </div>
      <span className="text-[11px] font-medium text-muted-foreground">
        {label}
      </span>
    </div>
  );
};

const ARC_UNITS = (220 / 360) * 100;

function telemetryHexColor(pct: number, hotThreshold: number): string {
  if (pct >= hotThreshold) return "#f43f5e";
  if (pct >= 65) return "#f59e0b";
  return "#22c55e";
}

const PrecisionArcGauge: React.FC<{
  percent: number;
  label: string;
  hotThreshold?: number;
  size?: number;
  strokeWidth?: number;
}> = ({ percent, label, hotThreshold = 85, size = 56, strokeWidth = 4.5 }) => {
  const clamped = Math.min(
    100,
    Math.max(0, Number.isFinite(percent) ? percent : 0),
  );
  const cx = size / 2;
  const cy = size / 2;
  const radius = (size - strokeWidth) / 2;
  const filledUnits = (clamped / 100) * ARC_UNITS;
  const strokeColor = telemetryHexColor(clamped, hotThreshold);
  const isHot = clamped >= hotThreshold;

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size - 4 }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible -mt-1"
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
            className="fleet-arc-track"
          />
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            pathLength={100}
            fill="transparent"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={`${filledUnits} 100`}
            strokeLinecap="round"
            className="fleet-arc-fill"
            style={{
              filter: `drop-shadow(0 0 ${isHot ? 5 : 3}px ${strokeColor}66)`,
            }}
          />
        </g>
      </svg>
      <span
        className={`absolute top-[15px] text-[12px] font-bold font-mono tabular-nums leading-none ${
          isHot ? "text-rose-400" : "text-foreground"
        }`}
      >
        {Math.round(clamped)}%
      </span>
      <span className="absolute bottom-0 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground leading-none">
        {label}
      </span>
    </div>
  );
};

const MiniSparkline: React.FC<{
  points: number[];
  current: number;
  hotThreshold?: number;
}> = ({ points, current, hotThreshold = 85 }) => {
  const gradId = useId();
  const safeCurrent = Math.min(
    100,
    Math.max(0, Number.isFinite(current) ? current : 0),
  );
  const series =
    points.length >= 2
      ? points.slice(-24).map((v) => Math.min(100, Math.max(0, v)))
      : [safeCurrent, safeCurrent];

  const strokeColor = telemetryHexColor(safeCurrent, hotThreshold);
  const width = 100;
  const height = 22;
  const padTop = 3;
  const padBottom = 2;
  const usableH = height - padTop - padBottom;

  const coords = series.map((val, i) => {
    const x = series.length > 1 ? (i / (series.length - 1)) * width : width;
    const y = padTop + usableH - (val / 100) * usableH;
    return { x, y };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;
  const last = coords[coords.length - 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="w-full h-[18px] overflow-visible"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={last.x}
        cy={last.y}
        r="2.2"
        fill={strokeColor}
        style={{ filter: `drop-shadow(0 0 3px ${strokeColor})` }}
      />
    </svg>
  );
};

export interface DashboardFleetOverviewProps {
  hosts: HostEntry[];
  resources: ResourcesStoreData;
  metricsMap: Record<string, ServerMetrics>;
  cpuHistoryMap?: Record<string, number[]>;
  memHistoryMap?: Record<string, number[]>;
  telemetryStatusMap?: Record<string, TelemetryStatusEvent>;
  appSettings: AppSettingsConfig;
  onToggleHostMonitor?: (hostId: string, enabled: boolean) => void;
  onRetryHostMonitor?: (hostId: string) => void;
  onSelectHost: (hostId: string | null) => void;
  onConnectHostTerminal: (host: HostEntry) => void;
  onOpenAddMachine: () => void;
  onOpenDockerManager: (hostId: string) => void;
  onOpenSftpManager?: (hostId: string) => void;
  onOpenSecurity?: (hostId: string) => void;
  onOpenPackages?: (hostId: string) => void;
}

function readJsonArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

function metricBarColor(pct: number): string {
  if (pct >= 85) return "bg-rose-500";
  if (pct >= 65) return "bg-amber-400";
  return "bg-emerald-500";
}

function handleSpotlightMove(e: React.MouseEvent<HTMLDivElement>): void {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  el.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
  el.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
}

function getCopy(lang: "vi" | "en") {
  if (lang === "vi") {
    return {
      all: "Tất cả",
      live: "Live",
      hot: "Nóng",
      standby: "Chờ",
      pinned: "Đã ghim",
      searchPlaceholder: "Tìm tên, IP, tag, nhóm...",
      addMachine: "Thêm máy",
      groupPrefix: "Nhóm",
      sortPrefix: "Sắp xếp",
      groupTooltip: "Gom nhóm danh sách máy",
      sortTooltip: "Thứ tự sắp xếp máy",
      groupFolder: "Thư mục",
      groupStatus: "Trạng thái",
      groupNone: "Phẳng",
      sortSmart: "Thông minh",
      sortCpu: "CPU ↓",
      sortRam: "RAM ↓",
      sortDisk: "Disk ↓",
      sortNet: "Mạng ↓",
      sortName: "Tên A–Z",
      viewList: "Bảng mật độ cao",
      viewCompact: "Lưới gọn thông minh",
      viewGrid: "Lưới telemetry chi tiết",
      toggleRail: "Ẩn/hiện điều hướng",
      avgCpu: "CPU TB",
      avgRam: "RAM TB",
      hotAlert: (n: number) => `${n} máy cần chú ý`,
      expandAll: "Mở hết",
      collapseAll: "Thu gọn",
      resetFilters: "Xóa bộ lọc",
      quickViews: "Xem nhanh",
      allFleet: "Toàn bộ Fleet",
      liveTelemetry: "Đang giám sát",
      needsAttention: "Cần chú ý",
      folders: "Thư mục",
      tags: "Tags",
      noTags: "Chưa gắn tag",
      pinnedStrip: "Ghim truy cập nhanh",
      standbyLabel: "Tạm dừng",
      connectingLabel: "Đang kết nối...",
      missingAuth: "Chưa cấu hình auth",
      authError: "Lỗi xác thực",
      offline: "Offline",
      unsupported: "Không hỗ trợ monitor",
      retryNow: "Thử lại",
      retryIn: (s: number) => `Thử lại ${s}s`,
      pauseMonitor: "Tạm dừng monitor",
      resumeMonitor: "Bật lại monitor",
      monitorSection: "Giám sát tự động",
      monitorActiveHint: "Tự động cập nhật CPU, RAM, Disk trực tiếp.",
      enableMonitor: "Bật giám sát",
      telemetryPaused: "Tạm dừng giám sát",
      telemetryPausedHint: "Tắt tự động kiểm tra (phù hợp máy 2FA/YubiKey/Router).",
      diskIo: "Disk I/O",
      openTerminal: "Mở Terminal",
      openSsh: "Mở SSH Terminal",
      fullMonitor: "Giám sát chi tiết",
      copySsh: "Sao chép lệnh SSH",
      copyIp: "Sao chép IP",
      copiedIp: "Đã sao chép IP!",
      copied: "Đã chép!",
      pin: "Ghim máy",
      unpin: "Bỏ ghim",
      machine: "Máy chủ",
      meta: "Nhóm / Route",
      network: "Mạng",
      actions: "Thao tác",
      topProcesses: "Tiến trình nặng nhất",
      noProcesses: "Chưa có dữ liệu tiến trình.",
      emptyTitle: "Không tìm thấy máy phù hợp",
      emptyDesc: "Thử xóa bộ lọc hoặc đổi từ khóa tìm kiếm.",
      emptyWorkspaceTitle: "Chưa có máy chủ nào trong workspace này",
      emptyWorkspaceDesc: "Thêm máy chủ mới hoặc đồng bộ từ nguồn của workspace.",
      showing: (shown: number, total: number) =>
        `Hiển thị ${shown} / ${total} máy`,
      noGroup: "Chưa phân nhóm",
      hintSearch: "Tìm",
      hintNav: "Di chuyển",
      hintPeek: "Xem nhanh",
      hintPin: "Ghim",
      hintView: "Chế độ",
      hintRail: "Rail",
      enableShort: "Bật",
      doubleClickHint: "Nhấn đúp mở Full Monitor",
      statusLabels: {
        hot: "Cần chú ý",
        live: "Live Telemetry",
        connecting: "Đang kết nối",
        offline: "Offline",
        auth_error: "Lỗi xác thực",
        missing_auth: "Chưa cấu hình auth",
        unsupported: "Không hỗ trợ monitor",
        standby: "Tạm dừng monitor",
      },
      monitorOnTip: "Đang bật tự cập nhật (Bấm để tắt)",
      monitorOffTip: "Đang tắt tự cập nhật (Bấm để bật)",
      specs: "Cấu hình",
      uptime: "Uptime",
      load: "Load",
      cores: "Nhân",
      metadata: "Thông tin",
      group: "Nhóm",
      route: "Tuyến kết nối",
      remark: "Ghi chú ngắn",
      note: "Ghi chú",
    };
  }
  return {
    all: "All",
    live: "Live",
    hot: "Hot",
    standby: "Standby",
    pinned: "Pinned",
    searchPlaceholder: "Search alias, IP, tag, folder...",
    addMachine: "Add Machine",
    groupPrefix: "Group",
    sortPrefix: "Sort",
    groupTooltip: "Group machines by",
    sortTooltip: "Sort machines by",
    groupFolder: "Folder",
    groupStatus: "Status",
    groupNone: "Flat",
    sortSmart: "Smart",
    sortCpu: "CPU ↓",
    sortRam: "RAM ↓",
    sortDisk: "Disk ↓",
    sortNet: "Net ↓",
    sortName: "Name A–Z",
    viewList: "Command Table",
    viewCompact: "Smart Compact Grid",
    viewGrid: "Detailed Telemetry Grid",
    toggleRail: "Toggle fleet rail",
    avgCpu: "Avg CPU",
    avgRam: "Avg RAM",
    hotAlert: (n: number) => `${n} Hot`,
    expandAll: "Expand all",
    collapseAll: "Collapse all",
    resetFilters: "Reset filters",
    quickViews: "Quick Views",
    allFleet: "All Fleet",
    liveTelemetry: "Live Telemetry",
    needsAttention: "Needs Attention",
    folders: "Folders",
    tags: "Tags",
    noTags: "No Tags",
    pinnedStrip: "Pinned Quick-Launch",
    standbyLabel: "Standby",
    connectingLabel: "Connecting...",
    missingAuth: "Auth required",
    authError: "Auth failed",
    offline: "Offline",
    unsupported: "Monitor unsupported",
    retryNow: "Retry",
    retryIn: (s: number) => `Retry ${s}s`,
    pauseMonitor: "Pause monitor",
    resumeMonitor: "Resume monitor",
    monitorSection: "Auto-Monitoring",
    monitorActiveHint: "Live CPU, RAM, and Disk polling is active.",
    enableMonitor: "Enable monitor",
    telemetryPaused: "Monitoring Paused",
    telemetryPausedHint: "Paused locally (ideal for 2FA/YubiKey/router hosts).",
    diskIo: "Disk I/O",
    openTerminal: "Terminal",
    openSsh: "Open SSH Terminal",
    fullMonitor: "Full Monitor",
    copySsh: "Copy SSH command",
    copyIp: "Copy IP",
    copiedIp: "IP copied!",
    copied: "Copied!",
    pin: "Pin host",
    unpin: "Unpin host",
    machine: "Machine",
    meta: "Folder / Route",
    network: "Network",
    actions: "Actions",
    topProcesses: "Top Processes",
    noProcesses: "No process telemetry yet.",
    emptyTitle: "No machines match filters",
    emptyDesc: "Clear active filters or try a different search term.",
    emptyWorkspaceTitle: "No machines in this workspace yet",
    emptyWorkspaceDesc: "Add a machine or sync from this workspace's source.",
    showing: (shown: number, total: number) =>
      `Showing ${shown} of ${total} machines`,
    noGroup: "Ungrouped",
    hintSearch: "Search",
    hintNav: "Move",
    hintPeek: "Peek",
    hintPin: "Pin",
    hintView: "View",
    hintRail: "Rail",
    enableShort: "Enable",
    doubleClickHint: "Double-click for Full Monitor",
    statusLabels: {
      hot: "Needs Attention",
      live: "Live Telemetry",
      connecting: "Connecting",
      offline: "Offline",
      auth_error: "Auth Failed",
      missing_auth: "Auth Required",
      unsupported: "Monitor Unsupported",
      standby: "Monitoring Paused",
    },
    monitorOnTip: "Auto-update monitor: On (Click to turn off)",
    monitorOffTip: "Auto-update monitor: Off (Click to turn on)",
    specs: "Specs",
    uptime: "Uptime",
    load: "Load",
    cores: "Cores",
    metadata: "Metadata",
    group: "Folder",
    route: "Route",
    remark: "Remark",
    note: "Note",
  };
}

const MachineStatusIcon: React.FC<{
  status: FleetMachineRow["status"];
  size?: "sm" | "md" | "lg";
  title?: string;
}> = ({ status, size = "md", title }) => {
  const boxClass =
    size === "sm"
      ? "w-7 h-7 rounded-lg"
      : size === "lg"
        ? "w-9 h-9 rounded-xl"
        : "w-8 h-8 rounded-xl";
  const iconClass =
    size === "sm"
      ? "w-3.5 h-3.5"
      : size === "lg"
        ? "w-4.5 h-4.5"
        : "w-4 h-4";
  const dotSizeClass = size === "sm" ? "w-2 h-2" : "w-2.5 h-2.5";

  const surfaceClass =
    status === "hot"
      ? "bg-rose-500/16 border-rose-500/45 text-rose-400"
      : status === "live"
        ? "bg-emerald-500/14 border-emerald-500/35 text-emerald-400"
        : status === "connecting"
          ? "bg-amber-500/14 border-amber-500/35 text-amber-400"
          : status === "auth_error" || status === "offline"
            ? "bg-rose-500/10 border-rose-500/30 text-rose-400/85"
            : status === "missing_auth"
              ? "bg-amber-500/10 border-amber-500/30 text-amber-400/85"
              : "bg-secondary/85 border-border/80 text-muted-foreground/70";

  return (
    <div
      title={title}
      className={`relative shrink-0 inline-flex items-center justify-center border transition-colors ${boxClass} ${surfaceClass}`}
    >
      <Server className={iconClass} />
      {status === "live" && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 rounded-full bg-emerald-400 ring-2 ring-card fleet-beacon-live ${dotSizeClass}`}
        />
      )}
      {status === "hot" && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 rounded-full bg-rose-500 ring-2 ring-card fleet-beacon-hot ${dotSizeClass}`}
        />
      )}
      {status === "connecting" && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 rounded-full bg-amber-400 ring-2 ring-card animate-pulse ${dotSizeClass}`}
        />
      )}
      {(status === "offline" || status === "auth_error") && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 rounded-full bg-rose-400/90 ring-2 ring-card ${dotSizeClass}`}
        />
      )}
      {status === "missing_auth" && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 rounded-full bg-amber-400/85 ring-2 ring-card ${dotSizeClass}`}
        />
      )}
    </div>
  );
};

const StatusBeacon: React.FC<{ status: FleetMachineRow["status"] }> = ({
  status,
}) => {
  if (status === "hot") {
    return (
      <span className="fleet-beacon-wrap fleet-beacon-hot">
        <span className="w-2 h-2 rounded-full bg-rose-500" />
      </span>
    );
  }
  if (status === "live") {
    return (
      <span className="fleet-beacon-wrap fleet-beacon-live">
        <span className="w-2 h-2 rounded-full bg-emerald-400" />
      </span>
    );
  }
  if (status === "connecting") {
    return (
      <span className="fleet-beacon-wrap">
        <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
      </span>
    );
  }
  if (status === "offline" || status === "auth_error") {
    return (
      <span className="fleet-beacon-wrap">
        <span className="w-2 h-2 rounded-full bg-rose-400/85" />
      </span>
    );
  }
  if (status === "missing_auth") {
    return (
      <span className="fleet-beacon-wrap">
        <span className="w-2 h-2 rounded-full bg-amber-400/85" />
      </span>
    );
  }
  return (
    <span className="fleet-beacon-wrap">
      <span className="w-2 h-2 rounded-full bg-muted-foreground/45" />
    </span>
  );
};

export const DashboardFleetOverview: React.FC<DashboardFleetOverviewProps> = ({
  hosts,
  resources,
  metricsMap,
  cpuHistoryMap,
  memHistoryMap,
  telemetryStatusMap,
  appSettings,
  onToggleHostMonitor,
  onRetryHostMonitor,
  onSelectHost,
  onConnectHostTerminal,
  onOpenAddMachine,
  onOpenDockerManager,
  onOpenSftpManager,
  onOpenSecurity,
  onOpenPackages,
}) => {
  const lang = appSettings.language === "en" ? "en" : "vi";
  const t = getI18n(appSettings.language);
  const c = useMemo(() => getCopy(lang), [lang]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [displayStyle, setDisplayStyle] = useState<DashboardDisplayStyle>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.displayStyle);
      if (saved === "grid" || saved === "compact" || saved === "list") {
        return saved;
      }
    } catch {
      // ignore
    }
    return hosts.length >= 16 ? "list" : "compact";
  });

  const [sortBy, setSortBy] = useState<FleetSortBy>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.sortBy);
      if (
        saved === "smart" ||
        saved === "cpu" ||
        saved === "ram" ||
        saved === "disk" ||
        saved === "net" ||
        saved === "name"
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return "smart";
  });

  const [groupBy, setGroupBy] = useState<FleetGroupBy>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.groupBy);
      if (saved === "folder" || saved === "status" || saved === "none") {
        return saved;
      }
    } catch {
      // ignore
    }
    const distinctGroups = new Set(hosts.map((h) => (h.group || "").trim()));
    return distinctGroups.size > 1 ? "folder" : "none";
  });

  const [pinnedList, setPinnedList] = useState<string[]>(() =>
    readJsonArray(STORAGE_KEYS.pinnedHosts),
  );
  const pinnedIds = useMemo(() => new Set(pinnedList), [pinnedList]);

  const [railOpen, setRailOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.railOpen);
      if (saved === "true") return true;
      if (saved === "false") return false;
    } catch {
      // ignore
    }
    return typeof window !== "undefined" ? window.innerWidth >= 1100 : true;
  });
  const [railDockReserved, setRailDockReserved] = useState(railOpen);

  useEffect(() => {
    if (railOpen) {
      setRailDockReserved(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setRailDockReserved(false);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [railOpen]);

  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () => new Set(readJsonArray(STORAGE_KEYS.collapsedGroups)),
  );
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(),
  );

  const [statusFilter, setStatusFilter] = useState<FleetStatusFilter>("all");
  const [folderFilter, setFolderFilter] = useState<string>("ALL");
  const [tagFilter, setTagFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [peekHostId, setPeekHostId] = useState<string | null>(null);
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedIpId, setCopiedIpId] = useState<string | null>(null);

  const handleSetDisplayStyle = useCallback((next: DashboardDisplayStyle) => {
    setDisplayStyle(next);
    writeStorage(STORAGE_KEYS.displayStyle, next);
  }, []);

  const handleSetSortBy = useCallback((next: FleetSortBy) => {
    setSortBy(next);
    writeStorage(STORAGE_KEYS.sortBy, next);
  }, []);

  const handleSetGroupBy = useCallback((next: FleetGroupBy) => {
    setGroupBy(next);
    writeStorage(STORAGE_KEYS.groupBy, next);
  }, []);

  const handleToggleRail = useCallback(() => {
    setRailOpen((prev) => {
      const next = !prev;
      writeStorage(STORAGE_KEYS.railOpen, String(next));
      return next;
    });
  }, []);

  const handleTogglePin = useCallback((hostId: string) => {
    setPinnedList((prev) => {
      const next = prev.includes(hostId)
        ? prev.filter((id) => id !== hostId)
        : [hostId, ...prev];
      writeStorage(STORAGE_KEYS.pinnedHosts, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleToggleGroupCollapsed = useCallback((key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      writeStorage(STORAGE_KEYS.collapsedGroups, JSON.stringify(Array.from(next)));
      return next;
    });
  }, []);

  const allRows = useMemo(
    () =>
      buildFleetRows({
        hosts,
        metricsMap,
        telemetryStatusMap,
        pinnedIds,
      }),
    [hosts, metricsMap, telemetryStatusMap, pinnedIds],
  );

  const summary = useMemo(() => computeFleetSummary(allRows), [allRows]);

  const filteredRows = useMemo(
    () =>
      filterAndSortFleetRows(allRows, {
        statusFilter,
        folderFilter,
        tagFilter,
        tags: resources.tags,
        searchQuery,
        sortBy,
      }),
    [allRows, statusFilter, folderFilter, tagFilter, resources.tags, searchQuery, sortBy],
  );

  const sections = useMemo(
    () => groupFleetRows(filteredRows, groupBy),
    [filteredRows, groupBy],
  );

  const pinnedRows = useMemo(
    () => allRows.filter((r) => r.pinned),
    [allRows],
  );

  const visibleRowOrder = useMemo(() => {
    const out: FleetMachineRow[] = [];
    for (const sec of sections) {
      if (groupBy !== "none" && collapsedGroups.has(sec.key)) continue;
      out.push(...sec.rows);
    }
    return out;
  }, [sections, groupBy, collapsedGroups]);

  const peekRow = useMemo(
    () => (peekHostId ? allRows.find((r) => r.id === peekHostId) ?? null : null),
    [allRows, peekHostId],
  );
  const lastPeekRowRef = useRef<FleetMachineRow | null>(null);
  if (peekRow) {
    lastPeekRowRef.current = peekRow;
  }
  const activePeekRow = peekRow ?? lastPeekRowRef.current;
  const isPeekOpen = Boolean(peekRow);
  const [peekDockReserved, setPeekDockReserved] = useState(false);

  useEffect(() => {
    if (isPeekOpen) {
      setPeekDockReserved(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setPeekDockReserved(false);
    }, 210);
    return () => window.clearTimeout(timer);
  }, [isPeekOpen]);

  const folderTree = useMemo(
    () => buildFolderTree(resources.groups, hosts),
    [resources.groups, hosts],
  );

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const prevFlipBoxesRef = useRef<Map<string, FlipBox>>(new Map());
  const prevDisplayStyleRef = useRef<DashboardDisplayStyle>(displayStyle);
  const activeFlipAnimsRef = useRef<WeakMap<HTMLElement, Animation>>(
    new WeakMap(),
  );

  const layoutOrderKey = useMemo(
    () =>
      sections
        .map(
          (s) =>
            `${s.key}:${
              collapsedGroups.has(s.key)
                ? "0"
                : s.rows.map((r) => r.id).join(",")
            }`,
        )
        .join("|"),
    [sections, collapsedGroups],
  );

  useLayoutEffect(() => {
    const container = canvasRef.current;
    if (!container) return;

    const targets = Array.from(
      container.querySelectorAll<HTMLElement>(
        "[data-fleet-row-id], [data-fleet-section-header]",
      ),
    );

    // Cancel active FLIP transforms first so measurements reflect true post-layout coords.
    for (const el of targets) {
      const running = activeFlipAnimsRef.current.get(el);
      if (running) {
        running.cancel();
        activeFlipAnimsRef.current.delete(el);
      }
      el.classList.remove("fleet-flip-moving");
    }

    const cRect = container.getBoundingClientRect();
    const nextBoxes = new Map<string, FlipBox>();
    const elMap = new Map<string, HTMLElement>();

    for (const el of targets) {
      const key = el.dataset.fleetRowId
        ? `row:${el.dataset.fleetRowId}`
        : `sec:${el.dataset.fleetSectionHeader}`;
      const r = el.getBoundingClientRect();
      nextBoxes.set(key, {
        left: r.left - cRect.left + container.scrollLeft,
        top: r.top - cRect.top + container.scrollTop,
        height: r.height,
      });
      elMap.set(key, el);
    }

    if (prevDisplayStyleRef.current !== displayStyle) {
      prevDisplayStyleRef.current = displayStyle;
      prevFlipBoxesRef.current = nextBoxes;
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (!prefersReduced && prevFlipBoxesRef.current.size > 0) {
      const deltas = computeFlipOffsets(
        prevFlipBoxesRef.current,
        nextBoxes,
        container.scrollTop,
        container.scrollTop + container.clientHeight,
      );

      for (const { id, dx, dy } of deltas) {
        const el = elMap.get(id);
        if (!el || typeof el.animate !== "function") continue;
        const dist = Math.hypot(dx, dy);
        const duration = Math.min(480, Math.max(280, 260 + dist * 0.45));
        el.classList.add("fleet-flip-moving");
        const anim = el.animate(
          [
            { transform: `translate3d(${dx}px, ${dy}px, 0)` },
            { transform: "translate3d(0, 0, 0)" },
          ],
          {
            duration,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          },
        );
        activeFlipAnimsRef.current.set(el, anim);
        const cleanup = () => {
          el.classList.remove("fleet-flip-moving");
          if (activeFlipAnimsRef.current.get(el) === anim) {
            activeFlipAnimsRef.current.delete(el);
          }
        };
        anim.onfinish = cleanup;
        anim.oncancel = cleanup;
      }
    }

    prevFlipBoxesRef.current = nextBoxes;
  }, [layoutOrderKey, displayStyle, groupBy, sortBy, peekDockReserved, railDockReserved]);

  // Auto-expand root folders containing children once
  const autoExpandedRef = useRef(false);
  useEffect(() => {
    if (autoExpandedRef.current || folderTree.length === 0) return;
    const parents = folderTree
      .filter((n) => n.children.length > 0)
      .map((n) => n.fullPath);
    if (parents.length > 0) {
      autoExpandedRef.current = true;
      setExpandedFolders((prev) => new Set([...prev, ...parents]));
    }
  }, [folderTree]);

  // Compute live count per folder prefix for the rail
  const folderLiveMap = useMemo(() => {
    const map = new Map<string, { live: number; total: number }>();
    for (const row of allRows) {
      const isLive = row.status === "live" || row.status === "hot";
      const segs = row.group.split("/");
      let acc = "";
      for (const seg of segs) {
        acc = acc ? `${acc}/${seg}` : seg;
        const entry = map.get(acc) ?? { live: 0, total: 0 };
        entry.total += 1;
        if (isLive) entry.live += 1;
        map.set(acc, entry);
      }
    }
    return map;
  }, [allRows]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let untagged = 0;
    for (const row of allRows) {
      if (row.tags.length === 0) {
        untagged += 1;
        continue;
      }
      for (const tName of row.tags) {
        counts.set(tName, (counts.get(tName) ?? 0) + 1);
      }
    }
    return { counts, untagged };
  }, [allRows]);

  const routeMap = useMemo(() => {
    const map = new Map<string, { badge: string; tooltip: string; hasCycle: boolean }>();
    for (const h of hosts) {
      const route = resolveConnectionRoute(h, hosts, resources.proxyProfiles);
      if (route.isDirect) continue;
      const badge = formatRouteBadge(route, lang);
      if (!badge) continue;
      map.set(h.id, {
        badge,
        tooltip: formatRouteTooltip(route, lang),
        hasCycle: route.hasCycle,
      });
    }
    return map;
  }, [hosts, resources.proxyProfiles, lang]);

  const tagColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const tag of resources.tags) {
      map.set(tag.name, tag.color);
      map.set(tag.id, tag.color);
    }
    return map;
  }, [resources.tags]);

  const hasActiveFilters =
    statusFilter !== "all" ||
    folderFilter !== "ALL" ||
    tagFilter !== "ALL" ||
    searchQuery.trim().length > 0;

  const handleResetFilters = useCallback(() => {
    setStatusFilter("all");
    setFolderFilter("ALL");
    setTagFilter("ALL");
    setSearchQuery("");
  }, []);

  const handleConnectRow = useCallback(
    (row: FleetMachineRow) => {
      if (row.hostObj) {
        onConnectHostTerminal(row.hostObj);
      }
    },
    [onConnectHostTerminal],
  );

  const handleCopySsh = useCallback((row: FleetMachineRow) => {
    if (!row.hostObj) return;
    const cmd = formatSshCommand(row.hostObj);
    navigator.clipboard?.writeText(cmd).catch(() => undefined);
    setCopiedId(row.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === row.id ? null : prev));
    }, 1500);
  }, []);

  const handleCopyIp = useCallback((row: FleetMachineRow) => {
    const host = row.hostObj?.hostname.trim();
    if (!host) return;
    navigator.clipboard?.writeText(host).catch(() => undefined);
    setCopiedIpId(row.id);
    window.setTimeout(() => {
      setCopiedIpId((prev) => (prev === row.id ? null : prev));
    }, 1500);
  }, []);

  const renderCopyIpAction = (row: FleetMachineRow) => {
    const host = row.hostObj?.hostname.trim();
    if (!host) return null;
    const copied = copiedIpId === row.id;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleCopyIp(row);
        }}
        title={copied ? c.copiedIp : `${c.copyIp}: ${host}`}
        aria-label={`${c.copyIp}: ${host}`}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
          copied
            ? "bg-emerald-500/15 text-emerald-400 fleet-copy-pop"
            : "bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-foreground"
        }`}
      >
        {copied ? (
          <Check className="w-3.5 h-3.5" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
    );
  };

  const renderAddressStrip = (row: FleetMachineRow) => {
    if (!row.hostObj) {
      return (
        <div className="surface-recessed rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 min-h-[30px]">
          <span className="text-[11px] font-mono text-muted-foreground truncate">
            {row.subtitle}
          </span>
          <span className="text-[9.5px] font-mono uppercase tracking-wider text-muted-foreground/70 shrink-0">
            local
          </span>
        </div>
      );
    }

    const ip = row.hostObj.hostname.trim();
    const port = row.hostObj.port;
    const user = row.hostObj.user.trim();
    const copied = copiedIpId === row.id;

    return (
      <div className="surface-recessed rounded-xl pl-2.5 pr-1 py-1 flex items-center justify-between gap-2 min-h-[30px]">
        <div className="flex items-center gap-1 min-w-0 font-mono text-[11px]">
          <span className="font-semibold text-foreground truncate">
            {ip || "—"}
          </span>
          {port !== 22 && (
            <span className="text-muted-foreground/75 shrink-0">:{port}</span>
          )}
          {user && (
            <span className="text-muted-foreground/65 truncate shrink-1">
              · {user}
            </span>
          )}
        </div>
        {ip && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleCopyIp(row);
            }}
            title={copied ? c.copiedIp : `${c.copyIp}: ${ip}`}
            aria-label={`${c.copyIp}: ${ip}`}
            className={`shrink-0 h-5.5 px-2 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-95 ${
              copied
                ? "bg-emerald-500/18 text-emerald-400 fleet-copy-pop"
                : "bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-foreground"
            }`}
          >
            {copied ? (
              <>
                <Check className="w-2.5 h-2.5" />
                <span>IP</span>
              </>
            ) : (
              <>
                <Copy className="w-2.5 h-2.5" />
                <span>IP</span>
              </>
            )}
          </button>
        )}
      </div>
    );
  };

  const renderStatusPill = (
    row: FleetMachineRow,
    opts?: { showRetry?: boolean; compact?: boolean },
  ) => {
    const showRetry = opts?.showRetry !== false;
    const errMsg = row.telemetryStatus?.message;
    const retryIn = row.telemetryStatus?.retryInSecs;

    let tone = "bg-secondary/80 text-muted-foreground border-border/70";
    let label: string = c.standbyLabel;
    let icon: React.ReactNode = <Pause className="w-3 h-3 shrink-0" />;
    let canRetry = false;

    if (row.status === "connecting") {
      tone = "bg-amber-500/10 text-amber-400 border-amber-500/25";
      label = c.connectingLabel;
      icon = (
        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
      );
    } else if (row.status === "offline") {
      tone = "bg-rose-500/10 text-rose-400 border-rose-500/25";
      label = retryIn ? `${c.offline} · ${c.retryIn(retryIn)}` : c.offline;
      icon = <WifiOff className="w-3 h-3 shrink-0" />;
      canRetry = true;
    } else if (row.status === "auth_error") {
      tone = "bg-rose-500/12 text-rose-400 border-rose-500/30";
      label = c.authError;
      icon = <KeyRound className="w-3 h-3 shrink-0" />;
      canRetry = true;
    } else if (row.status === "missing_auth") {
      tone = "bg-amber-500/10 text-amber-400 border-amber-500/25";
      label = c.missingAuth;
      icon = <KeyRound className="w-3 h-3 shrink-0" />;
      canRetry = true;
    } else if (row.status === "unsupported") {
      tone = "bg-secondary/85 text-muted-foreground border-border/70";
      label = c.unsupported;
      icon = <Ban className="w-3 h-3 shrink-0" />;
    }

    return (
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span
          title={errMsg || label}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium border truncate ${tone}`}
        >
          {icon}
          <span className="truncate">{label}</span>
        </span>
        {showRetry && canRetry && onRetryHostMonitor && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRetryHostMonitor(row.id);
            }}
            title={c.retryNow}
            className="shrink-0 h-5.5 px-2 rounded-lg bg-secondary hover:bg-accent border border-border/70 text-[10px] font-semibold text-foreground inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-95"
          >
            <RefreshCw className="w-2.5 h-2.5" />
            <span>{c.retryNow}</span>
          </button>
        )}
        {showRetry && row.status === "standby" && onToggleHostMonitor && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleHostMonitor(row.id, true);
            }}
            className="shrink-0 h-5.5 px-2 rounded-lg bg-primary/14 hover:bg-primary/24 text-primary text-[10px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-95"
          >
            <Play className="w-2.5 h-2.5" />
            <span>{c.enableShort}</span>
          </button>
        )}
      </div>
    );
  };

  const renderCompactMetricTiles = (row: FleetMachineRow) => {
    const m = row.metrics;
    if (m) {
      const items = [
        {
          key: "CPU",
          pct: row.cpuPct,
          hot: row.cpuPct >= 80,
          tip: `CPU ${row.cpuPct.toFixed(1)}% • ${m.cpuCores}c${
            !m.osName.startsWith("Windows")
              ? ` • load ${m.loadOne.toFixed(2)}`
              : ""
          }`,
        },
        {
          key: "RAM",
          pct: row.ramPct,
          hot: row.ramPct >= 85,
          tip: `RAM ${row.ramPct.toFixed(1)}% • ${(m.memUsedMb / 1024).toFixed(
            1,
          )} / ${(m.memTotalMb / 1024).toFixed(1)} GB`,
        },
        {
          key: "Disk",
          pct: row.diskPct,
          hot: row.diskPct >= 90,
          tip: `Disk ${row.diskPct.toFixed(1)}% • ${m.diskUsedGb.toFixed(
            1,
          )} / ${m.diskTotalGb.toFixed(1)} GB`,
        },
      ];

      return (
        <div className="grid grid-cols-3 gap-1.5">
          {items.map((item) => (
            <div
              key={item.key}
              title={item.tip}
              className="surface-recessed rounded-xl px-2 py-1.5 space-y-1.5 min-w-0 transition-colors hover:border-primary/35"
            >
              <div className="flex items-baseline justify-between gap-1 leading-none">
                <span className="text-[9.5px] font-medium uppercase tracking-wider text-muted-foreground">
                  {item.key}
                </span>
                <span
                  className={`text-[10.5px] font-mono tabular-nums font-bold ${
                    item.hot ? "text-rose-400" : "text-foreground"
                  }`}
                >
                  {Math.round(item.pct)}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full fleet-bar-track overflow-hidden">
                <div
                  className={`h-full rounded-full fleet-bar-fill ${
                    item.hot ? "fleet-bar-hot" : ""
                  } ${metricBarColor(item.pct)}`}
                  style={{ width: `${item.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (row.status === "connecting") {
      return (
        <div className="grid grid-cols-3 gap-1.5" title={c.connectingLabel}>
          {["CPU", "RAM", "Disk"].map((lbl) => (
            <div
              key={lbl}
              className="surface-recessed rounded-xl px-2 py-1.5 space-y-1.5 min-w-0"
            >
              <div className="flex items-baseline justify-between gap-1 leading-none">
                <span className="text-[9.5px] font-medium uppercase tracking-wider text-muted-foreground/65">
                  {lbl}
                </span>
                <span className="text-[10px] font-mono text-muted-foreground/50">
                  ···
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full fleet-skeleton-bar" />
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="min-h-[38px] flex items-center">
        <div className="surface-recessed rounded-xl px-2.5 py-1.5 w-full">
          {renderStatusPill(row)}
        </div>
      </div>
    );
  };

  const renderGridTelemetryDeck = (row: FleetMachineRow) => {
    const m = row.metrics;
    if (m) {
      const freeDiskGb = Math.max(0, m.diskTotalGb - m.diskUsedGb);
      const cpuSub = `${m.cpuCores}c${
        !m.osName.startsWith("Windows") ? ` · ${m.loadOne.toFixed(2)}` : ""
      }`;
      const ramSub = `${(m.memUsedMb / 1024).toFixed(1)}/${(
        m.memTotalMb / 1024
      ).toFixed(0)}G`;
      const diskSub = `${Math.round(m.diskUsedGb)}/${Math.round(
        m.diskTotalGb,
      )}G`;
      const diskSegments = 10;
      const activeSegments = Math.round((row.diskPct / 100) * diskSegments);
      const diskFillClass =
        row.diskPct >= 90
          ? "bg-rose-500"
          : row.diskPct >= 65
            ? "bg-amber-400"
            : "bg-emerald-500";

      return (
        <div className="grid grid-cols-3 gap-2">
          {/* Pod 1: CPU Arc + Live Sparkline */}
          <div
            title={`CPU ${row.cpuPct.toFixed(1)}% • ${m.cpuCores}c${
              !m.osName.startsWith("Windows")
                ? ` • load ${m.loadOne.toFixed(2)}`
                : ""
            }`}
            className="surface-recessed rounded-xl px-2 py-2.5 flex flex-col items-center gap-1.5 min-w-0 transition-colors hover:border-primary/35"
          >
            <PrecisionArcGauge
              percent={row.cpuPct}
              label="CPU"
              hotThreshold={80}
            />
            <div className="w-full px-0.5">
              <MiniSparkline
                points={cpuHistoryMap?.[row.id] ?? []}
                current={row.cpuPct}
                hotThreshold={80}
              />
            </div>
            <div className="text-[9.5px] font-mono tabular-nums text-muted-foreground/90 truncate max-w-full leading-none">
              {cpuSub}
            </div>
          </div>

          {/* Pod 2: RAM Arc + Live Sparkline */}
          <div
            title={`RAM ${row.ramPct.toFixed(1)}% • ${(
              m.memUsedMb / 1024
            ).toFixed(1)} / ${(m.memTotalMb / 1024).toFixed(1)} GB`}
            className="surface-recessed rounded-xl px-2 py-2.5 flex flex-col items-center gap-1.5 min-w-0 transition-colors hover:border-primary/35"
          >
            <PrecisionArcGauge
              percent={row.ramPct}
              label="RAM"
              hotThreshold={85}
            />
            <div className="w-full px-0.5">
              <MiniSparkline
                points={memHistoryMap?.[row.id] ?? []}
                current={row.ramPct}
                hotThreshold={85}
              />
            </div>
            <div className="text-[9.5px] font-mono tabular-nums text-muted-foreground/90 truncate max-w-full leading-none">
              {ramSub}
            </div>
          </div>

          {/* Pod 3: Disk Arc + 10-Segment Capacity Meter */}
          <div
            title={`Disk ${row.diskPct.toFixed(1)}% • ${m.diskUsedGb.toFixed(
              1,
            )} / ${m.diskTotalGb.toFixed(1)} GB (${freeDiskGb.toFixed(
              1,
            )} GB free)`}
            className="surface-recessed rounded-xl px-2 py-2.5 flex flex-col items-center gap-1.5 min-w-0 transition-colors hover:border-primary/35"
          >
            <PrecisionArcGauge
              percent={row.diskPct}
              label="Disk"
              hotThreshold={90}
            />
            <div className="w-full h-[18px] px-1 flex items-center gap-[2.5px]">
              {Array.from({ length: diskSegments }).map((_, i) => (
                <span
                  key={i}
                  className={`flex-1 h-2.5 rounded-[2px] transition-colors duration-300 ${
                    i < activeSegments ? diskFillClass : "fleet-bar-track"
                  }`}
                />
              ))}
            </div>
            <div className="text-[9.5px] font-mono tabular-nums text-muted-foreground/90 truncate max-w-full leading-none">
              {diskSub}
            </div>
          </div>
        </div>
      );
    }

    if (row.status === "connecting") {
      return (
        <div className="grid grid-cols-3 gap-2" title={c.connectingLabel}>
          {["CPU", "RAM", "Disk"].map((lbl) => (
            <div
              key={lbl}
              className="surface-recessed rounded-xl px-2 py-2.5 flex flex-col items-center gap-1.5 min-w-0"
            >
              <div className="relative flex items-center justify-center w-[56px] h-[52px]">
                <svg
                  width={56}
                  height={56}
                  viewBox="0 0 56 56"
                  className="overflow-visible -mt-1"
                >
                  <g transform="rotate(160 28 28)">
                    <circle
                      cx={28}
                      cy={28}
                      r={25.75}
                      pathLength={100}
                      fill="transparent"
                      strokeWidth={4.5}
                      strokeDasharray={`${ARC_UNITS} 100`}
                      strokeLinecap="round"
                      className="fleet-arc-track"
                    />
                  </g>
                </svg>
                <span className="absolute top-[15px] text-[10.5px] font-mono text-muted-foreground/50 leading-none">
                  ···
                </span>
                <span className="absolute bottom-0 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/65 leading-none">
                  {lbl}
                </span>
              </div>
              <div className="w-full h-[18px] flex items-center px-1">
                <div className="w-full h-1.5 rounded-full fleet-skeleton-bar" />
              </div>
              <div className="text-[9.5px] font-mono text-muted-foreground/45 leading-none">
                ···
              </div>
            </div>
          ))}
        </div>
      );
    }

    const hint =
      row.telemetryStatus?.message ||
      (row.status === "standby" ? c.telemetryPausedHint : "");
    return (
      <div className="surface-recessed rounded-xl px-3 py-2.5 space-y-1">
        {renderStatusPill(row)}
        {hint && (
          <div className="text-[10.5px] text-muted-foreground truncate">
            {hint}
          </div>
        )}
      </div>
    );
  };

  const allExpanded = useMemo(
    () =>
      groupBy === "none" ||
      sections.every((sec) => !collapsedGroups.has(sec.key)),
    [groupBy, sections, collapsedGroups],
  );

  const handleToggleAllGroups = useCallback(() => {
    if (allExpanded) {
      const next = new Set(sections.map((s) => s.key));
      setCollapsedGroups(next);
      writeStorage(STORAGE_KEYS.collapsedGroups, JSON.stringify(Array.from(next)));
    } else {
      setCollapsedGroups(new Set());
      writeStorage(STORAGE_KEYS.collapsedGroups, "[]");
    }
  }, [allExpanded, sections]);

  // Keyboard Command Navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "Escape") {
        if (isEditable && target === searchInputRef.current) {
          setSearchQuery("");
          target.blur();
          return;
        }
        if (peekHostId) {
          setPeekHostId(null);
          return;
        }
        if (hasActiveFilters) {
          handleResetFilters();
          return;
        }
        setFocusedRowId(null);
        return;
      }

      if (isEditable) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === "1") {
        handleSetDisplayStyle("list");
        return;
      }
      if (e.key === "2") {
        handleSetDisplayStyle("compact");
        return;
      }
      if (e.key === "3") {
        handleSetDisplayStyle("grid");
        return;
      }
      if (e.key === "[") {
        handleToggleRail();
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (visibleRowOrder.length === 0) return;
        e.preventDefault();
        const currIdx = focusedRowId
          ? visibleRowOrder.findIndex((r) => r.id === focusedRowId)
          : -1;
        const nextIdx =
          e.key === "ArrowDown"
            ? Math.min(visibleRowOrder.length - 1, currIdx + 1)
            : currIdx <= 0
              ? 0
              : currIdx - 1;
        const nextId = visibleRowOrder[nextIdx].id;
        setFocusedRowId(nextId);
        const el = document.querySelector<HTMLElement>(
          `[data-fleet-row-id="${CSS.escape(nextId)}"]`,
        );
        el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        return;
      }

      if (e.key === " ") {
        const targetId = focusedRowId ?? peekHostId;
        if (!targetId) return;
        e.preventDefault();
        setPeekHostId((prev) => (prev === targetId ? null : targetId));
        return;
      }

      if (e.key === "p" || e.key === "P") {
        const targetId = focusedRowId ?? peekHostId;
        if (!targetId) return;
        e.preventDefault();
        handleTogglePin(targetId);
        return;
      }

      if (e.key === "Enter") {
        const targetId = focusedRowId ?? peekHostId;
        if (!targetId) return;
        const row = allRows.find((r) => r.id === targetId);
        if (row) {
          e.preventDefault();
          handleConnectRow(row);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    visibleRowOrder,
    focusedRowId,
    peekHostId,
    allRows,
    hasActiveFilters,
    handleResetFilters,
    handleSetDisplayStyle,
    handleToggleRail,
    handleTogglePin,
    handleConnectRow,
  ]);

  const renderPinBtn = (row: FleetMachineRow, compact = true, revealOnHover = false) => (
    <button
      type="button"
      data-visible={row.pinned ? "true" : "false"}
      onClick={(e) => {
        e.stopPropagation();
        handleTogglePin(row.id);
      }}
      title={row.pinned ? c.unpin : c.pin}
      aria-label={row.pinned ? c.unpin : c.pin}
      className={`shrink-0 transition-colors cursor-pointer active:scale-95 ${
        revealOnHover ? "fleet-action-reveal" : ""
      } ${compact ? "p-1.5 rounded-lg" : "p-2 rounded-xl"} ${
        row.pinned
          ? "bg-amber-500/15 text-amber-400 hover:bg-amber-500/25"
          : "bg-secondary/80 text-muted-foreground/60 hover:bg-accent hover:text-amber-400"
      }`}
    >
      <Star
        className={compact ? "w-3.5 h-3.5" : "w-4 h-4"}
        fill={row.pinned ? "currentColor" : "none"}
      />
    </button>
  );

  const renderFolderTree = (nodes: FolderTreeNode[]): React.ReactNode =>
    nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = expandedFolders.has(node.fullPath);
      const isActive = folderFilter === node.fullPath;
      const counts = folderLiveMap.get(node.fullPath) ?? {
        live: 0,
        total: node.totalCount,
      };
      return (
        <div key={node.fullPath}>
          <button
            type="button"
            data-active={isActive ? "true" : "false"}
            style={{ paddingLeft: `${8 + node.depth * 12}px` }}
            onClick={() =>
              setFolderFilter((prev) =>
                prev === node.fullPath ? "ALL" : node.fullPath,
              )
            }
            className={`fleet-rail-item w-full flex items-center justify-between gap-1.5 pr-2 py-1.5 rounded-xl text-xs cursor-pointer ${
              isActive
                ? "bg-primary/15 text-foreground font-semibold border border-primary/30"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {hasChildren ? (
                <span
                  role="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedFolders((prev) => {
                      const next = new Set(prev);
                      if (next.has(node.fullPath)) next.delete(node.fullPath);
                      else next.add(node.fullPath);
                      return next;
                    });
                  }}
                  className="p-0.5 rounded hover:bg-secondary shrink-0"
                >
                  <ChevronRight
                    className={`w-3 h-3 transition-transform duration-200 ${
                      isExpanded ? "rotate-90 text-primary" : ""
                    }`}
                  />
                </span>
              ) : (
                <span className="w-4 shrink-0" />
              )}
              {isActive || (hasChildren && isExpanded) ? (
                <FolderOpen className="w-3.5 h-3.5 text-primary shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{node.name}</span>
            </span>
            <span className="inline-flex items-center gap-1 shrink-0 text-[10px] font-mono tabular-nums text-muted-foreground">
              {counts.live > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              )}
              <span>
                {counts.live > 0 ? `${counts.live}/${counts.total}` : counts.total}
              </span>
            </span>
          </button>
          {hasChildren && (
            <div
              className="fleet-tree-children"
              data-open={isExpanded ? "true" : "false"}
            >
              <div>
                <div className="mt-0.5 space-y-0.5">
                  {renderFolderTree(node.children)}
                </div>
              </div>
            </div>
          )}
        </div>
      );
    });

  const healthyPct =
    summary.total > 0 ? (summary.healthyLiveCount / summary.total) * 100 : 0;
  const hotPct =
    summary.total > 0 ? (summary.hotCount / summary.total) * 100 : 0;
  const connectingPct =
    summary.total > 0 ? (summary.connectingCount / summary.total) * 100 : 0;
  const issuePct =
    summary.total > 0 ? (summary.issueCount / summary.total) * 100 : 0;

  return (
    <div className="flex flex-col h-full w-full bg-background text-foreground overflow-hidden select-none ui-fade-slide">
      {/* 1. COMMAND HEADER BAR */}
      <div className="min-h-13 py-2 shrink-0 px-4 border-b border-border/80 bg-header/60 backdrop-blur-md flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleRail}
            title={`${c.toggleRail} ([)`}
            className={`h-8 w-8 inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer ${
              railOpen
                ? "bg-primary/15 text-primary border-primary/35"
                : "bg-secondary/80 text-muted-foreground hover:text-foreground border-border"
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>

          {/* Status Segmented Control */}
          <div
            role="tablist"
            aria-label="Fleet status filter"
            className="h-8 inline-flex items-center rounded-xl bg-secondary/80 p-0.5 border border-border gap-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === "all"}
              onClick={() => setStatusFilter("all")}
              className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                statusFilter === "all"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{c.all}</span>
              <span className="font-mono tabular-nums text-[10px] opacity-75">
                {summary.total}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === "live"}
              onClick={() => setStatusFilter("live")}
              className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                statusFilter === "live"
                  ? "bg-card text-emerald-400 shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>{c.live}</span>
              <span className="font-mono tabular-nums text-[10px] opacity-80">
                {summary.liveCount}
              </span>
            </button>
            {summary.hotCount > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === "hot"}
                onClick={() => setStatusFilter("hot")}
                className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  statusFilter === "hot"
                    ? "bg-rose-500/20 text-rose-400 shadow-2xs"
                    : "text-rose-400/90 hover:bg-rose-500/10"
                }`}
              >
                <Flame className="w-3 h-3" />
                <span>{c.hot}</span>
                <span className="font-mono tabular-nums text-[10px]">
                  {summary.hotCount}
                </span>
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === "standby"}
              onClick={() => setStatusFilter("standby")}
              className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                statusFilter === "standby"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50" />
              <span>{c.standby}</span>
              <span className="font-mono tabular-nums text-[10px] opacity-75">
                {summary.standbyCount + summary.connectingCount}
              </span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Search Input with / hint */}
          <div className="relative w-52 lg:w-60">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={c.searchPlaceholder}
              className="w-full h-8 pl-8 pr-12 rounded-xl bg-secondary/80 border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            ) : (
              <span className="fleet-keycap absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
                /
              </span>
            )}
          </div>

          {/* Group By */}
          <div className="min-w-[140px]">
            <SelectField
              size="sm"
              value={groupBy}
              prefixIcon={
                <Layers className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              }
              prefixLabel={c.groupPrefix}
              title={c.groupTooltip}
              ariaLabel={c.groupTooltip}
              minMenuWidth={168}
              onChange={(v) => handleSetGroupBy(v as FleetGroupBy)}
              options={[
                { value: "folder", label: c.groupFolder },
                { value: "status", label: c.groupStatus },
                { value: "none", label: c.groupNone },
              ]}
            />
          </div>

          {/* Sort By */}
          <div className="min-w-[144px]">
            <SelectField
              size="sm"
              value={sortBy}
              prefixIcon={
                <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              }
              prefixLabel={c.sortPrefix}
              title={c.sortTooltip}
              ariaLabel={c.sortTooltip}
              minMenuWidth={168}
              onChange={(v) => handleSetSortBy(v as FleetSortBy)}
              options={[
                { value: "smart", label: c.sortSmart },
                { value: "cpu", label: c.sortCpu },
                { value: "ram", label: c.sortRam },
                { value: "disk", label: c.sortDisk },
                { value: "net", label: c.sortNet },
                { value: "name", label: c.sortName },
              ]}
            />
          </div>

          {/* View Mode Switcher */}
          <div
            role="group"
            aria-label="Dashboard display mode"
            className="h-8 inline-flex items-center rounded-xl bg-secondary/80 p-0.5 border border-border"
          >
            <button
              type="button"
              onClick={() => handleSetDisplayStyle("list")}
              title={`${c.viewList} (1)`}
              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                displayStyle === "list"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleSetDisplayStyle("compact")}
              title={`${c.viewCompact} (2)`}
              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                displayStyle === "compact"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Grip className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleSetDisplayStyle("grid")}
              title={`${c.viewGrid} (3)`}
              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                displayStyle === "grid"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenAddMachine}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-xs hover:opacity-95 transition-all cursor-pointer active:scale-97"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{c.addMachine}</span>
          </button>
        </div>
      </div>

      {/* 2. SLIM FLEET TELEMETRY RIBBON (~42px) */}
      <div className="shrink-0 min-h-[42px] px-4 py-1.5 border-b border-border/70 bg-card/45 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {/* Health Spectrum Bar */}
          <div
            className="w-28 sm:w-36 h-2 rounded-full bg-secondary overflow-hidden flex shrink-0 ring-1 ring-inset ring-border/70"
            title={`${c.live}: ${summary.healthyLiveCount} • ${c.hot}: ${summary.hotCount} • ${c.standby}: ${summary.standbyCount}`}
          >
            <div
              className="fleet-spectrum-segment h-full bg-emerald-400"
              style={{ width: `${healthyPct}%` }}
            />
            <div
              className="fleet-spectrum-segment h-full bg-rose-500"
              style={{ width: `${hotPct}%` }}
            />
            <div
              className="fleet-spectrum-segment h-full bg-amber-400/70"
              style={{ width: `${connectingPct}%` }}
            />
            <div
              className="fleet-spectrum-segment h-full bg-rose-400/45"
              style={{ width: `${issuePct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-[11.5px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="text-muted-foreground font-sans text-[11px]">
                {c.live}
              </span>
              <strong className="text-emerald-400">{summary.liveCount}</strong>
              <span className="text-muted-foreground">/ {summary.total}</span>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <span className="text-muted-foreground font-sans text-[11px]">
                {c.avgCpu}
              </span>
              <strong
                className={
                  summary.avgCpuPct >= 80
                    ? "text-rose-400"
                    : summary.avgCpuPct >= 65
                      ? "text-amber-400"
                      : "text-foreground"
                }
              >
                {summary.liveCount > 0
                  ? `${Math.round(summary.avgCpuPct)}%`
                  : "—"}
              </strong>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <span className="text-muted-foreground font-sans text-[11px]">
                {c.avgRam}
              </span>
              <strong
                className={
                  summary.avgRamPct >= 85
                    ? "text-rose-400"
                    : summary.avgRamPct >= 65
                      ? "text-amber-400"
                      : "text-foreground"
                }
              >
                {summary.liveCount > 0
                  ? `${Math.round(summary.avgRamPct)}%`
                  : "—"}
              </strong>
            </span>

            <span className="hidden md:inline-flex items-center gap-2 text-[11px]">
              <span className="text-emerald-400">
                ↑ {formatBytesPerSec(summary.totalTxKbps)}
              </span>
              <span className="text-sky-400">
                ↓ {formatBytesPerSec(summary.totalRxKbps)}
              </span>
            </span>
          </div>

          {summary.hotCount > 0 && (
            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) => (prev === "hot" ? "all" : "hot"))
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-400 text-[11px] font-semibold hover:bg-rose-500/25 transition-colors cursor-pointer"
            >
              <AlertTriangle className="w-3 h-3 animate-pulse" />
              <span>{c.hotAlert(summary.hotCount)}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-6 px-2 rounded-lg bg-secondary hover:bg-accent border border-border text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <X className="w-3 h-3" />
              <span>{c.resetFilters}</span>
            </button>
          )}
          {groupBy !== "none" && sections.length > 1 && (
            <button
              type="button"
              onClick={handleToggleAllGroups}
              className="h-6 px-2 rounded-lg bg-secondary/80 hover:bg-accent border border-border text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              {allExpanded ? (
                <>
                  <ChevronsDownUp className="w-3 h-3" />
                  <span>{c.collapseAll}</span>
                </>
              ) : (
                <>
                  <ChevronsUpDown className="w-3 h-3" />
                  <span>{c.expandAll}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* 3. MAIN WORKSPACE SPLIT */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* LEFT FLEET NAVIGATOR RAIL */}
        <div
          data-open={railOpen ? "true" : "false"}
          data-reserved={railDockReserved ? "true" : "false"}
          aria-hidden={!railOpen}
          className="fleet-rail-dock"
        >
          <aside className="fleet-rail-panel border-r border-border/80 bg-card/45 flex flex-col overflow-y-auto p-3 space-y-4">
            {/* Quick Views */}
            <div className="space-y-1">
              <div className="px-2 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                {c.quickViews}
              </div>
              <button
                type="button"
                data-active={
                  statusFilter === "all" &&
                  folderFilter === "ALL" &&
                  tagFilter === "ALL"
                    ? "true"
                    : "false"
                }
                onClick={() => {
                  setStatusFilter("all");
                  setFolderFilter("ALL");
                  setTagFilter("ALL");
                }}
                className={`fleet-rail-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer ${
                  statusFilter === "all" &&
                  folderFilter === "ALL" &&
                  tagFilter === "ALL"
                    ? "bg-primary/15 text-foreground font-semibold border border-primary/30"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Server className="w-3.5 h-3.5 text-primary" />
                  <span>{c.allFleet}</span>
                </span>
                <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                  {summary.total}
                </span>
              </button>

              <button
                type="button"
                data-active={statusFilter === "pinned" ? "true" : "false"}
                onClick={() =>
                  setStatusFilter((p) => (p === "pinned" ? "all" : "pinned"))
                }
                className={`fleet-rail-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer ${
                  statusFilter === "pinned"
                    ? "bg-amber-500/15 text-amber-400 font-semibold border border-amber-500/35"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Star className="w-3.5 h-3.5 text-amber-400" />
                  <span>{c.pinned}</span>
                </span>
                <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                  {summary.pinnedCount}
                </span>
              </button>

              <button
                type="button"
                data-active={statusFilter === "live" ? "true" : "false"}
                onClick={() =>
                  setStatusFilter((p) => (p === "live" ? "all" : "live"))
                }
                className={`fleet-rail-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer ${
                  statusFilter === "live"
                    ? "bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/35"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2">
                  <StatusBeacon status="live" />
                  <span>{c.liveTelemetry}</span>
                </span>
                <span className="text-[10px] font-mono tabular-nums text-emerald-400">
                  {summary.liveCount}
                </span>
              </button>

              {summary.hotCount > 0 && (
                <button
                  type="button"
                  data-active={statusFilter === "hot" ? "true" : "false"}
                  onClick={() =>
                    setStatusFilter((p) => (p === "hot" ? "all" : "hot"))
                  }
                  className={`fleet-rail-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer ${
                    statusFilter === "hot"
                      ? "bg-rose-500/15 text-rose-400 font-semibold border border-rose-500/35"
                      : "text-rose-400 hover:bg-rose-500/10 border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <StatusBeacon status="hot" />
                    <span>{c.needsAttention}</span>
                  </span>
                  <span className="text-[10px] font-mono tabular-nums font-bold">
                    {summary.hotCount}
                  </span>
                </button>
              )}
            </div>

            {/* Folders Tree */}
            <div className="space-y-1">
              <div className="px-2 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                {c.folders}
              </div>
              <div className="space-y-0.5">{renderFolderTree(folderTree)}</div>
            </div>

            {/* Tags */}
            <div className="space-y-1.5">
              <div className="px-2 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                {c.tags}
              </div>
              <div className="flex flex-wrap gap-1.5 px-1">
                {resources.tags.map((tag) => {
                  const count = tagCounts.counts.get(tag.name) ?? 0;
                  const active = tagFilter === tag.name;
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() =>
                        setTagFilter((p) => (p === tag.name ? "ALL" : tag.name))
                      }
                      className={`fleet-tag-chip inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] border cursor-pointer ${
                        active
                          ? "bg-primary/15 text-foreground border-primary/40 font-semibold"
                          : "bg-secondary/70 text-muted-foreground hover:text-foreground border-border/70"
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: tag.color }}
                      />
                      <span className="truncate max-w-[110px]">{tag.name}</span>
                      <span className="font-mono text-[10px] opacity-70">
                        {count}
                      </span>
                    </button>
                  );
                })}
                {tagCounts.untagged > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setTagFilter((p) => (p === "NO_TAGS" ? "ALL" : "NO_TAGS"))
                    }
                    className={`fleet-tag-chip inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] border cursor-pointer ${
                      tagFilter === "NO_TAGS"
                        ? "bg-primary/15 text-foreground border-primary/40 font-semibold"
                        : "bg-secondary/70 text-muted-foreground hover:text-foreground border-border/70"
                    }`}
                  >
                    <Tag className="w-2.5 h-2.5 opacity-60" />
                    <span>{c.noTags}</span>
                    <span className="font-mono text-[10px] opacity-70">
                      {tagCounts.untagged}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>

        {/* CENTER SCROLLABLE FLEET CANVAS */}
        <div
          ref={canvasRef}
          className="flex-1 overflow-y-auto min-w-0 p-4 space-y-4"
        >
          {/* Pinned Quick-Launch Strip */}
          {pinnedRows.length > 0 && statusFilter !== "pinned" && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400/90 px-0.5">
                <Star className="w-3 h-3" fill="currentColor" />
                <span>{c.pinnedStrip}</span>
                <span className="text-muted-foreground">({pinnedRows.length})</span>
              </div>
              <div className="flex items-stretch gap-2.5 overflow-x-auto pt-1 pb-2.5 px-1 -mt-1 -mx-1 no-scrollbar">
                {pinnedRows.map((row) => (
                  <div
                    key={`pin-${row.id}`}
                    onClick={() => {
                      setFocusedRowId(row.id);
                      setPeekHostId(row.id);
                    }}
                    onDoubleClick={() => onSelectHost(row.id)}
                    className={`fleet-spotlight-card surface-card rounded-xl px-3 py-2.5 min-w-[248px] max-w-[290px] shrink-0 flex items-center justify-between gap-2.5 cursor-pointer ${
                      peekHostId === row.id
                        ? "fleet-selected-card"
                        : "hover:border-amber-400/50"
                    }`}
                    onMouseMove={handleSpotlightMove}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MachineStatusIcon
                        status={row.status}
                        size="sm"
                        title={c.statusLabels[row.status]}
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-bold text-foreground truncate">
                          {row.name}
                        </div>
                        <div className="text-[10.5px] font-mono text-muted-foreground truncate">
                          {row.subtitle}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-muted-foreground">
                          {row.metrics
                            ? `CPU ${Math.round(row.cpuPct)}% • RAM ${Math.round(row.ramPct)}%`
                            : c.statusLabels[row.status]}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTogglePin(row.id);
                        }}
                        title={c.unpin}
                        className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-500/15 cursor-pointer transition-colors"
                      >
                        <Star className="w-3.5 h-3.5" fill="currentColor" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleConnectRow(row);
                        }}
                        title={c.openTerminal}
                        className="p-1.5 rounded-lg bg-primary/15 text-primary hover:bg-primary hover:text-primary-foreground cursor-pointer transition-colors"
                      >
                        <TerminalIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty State */}
          {filteredRows.length === 0 ? (
            <div className="surface-card rounded-2xl border-dashed p-12 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-secondary flex items-center justify-center text-muted-foreground">
                {summary.total === 0 ? (
                  <Server className="w-5 h-5" />
                ) : (
                  <Search className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-foreground">
                  {summary.total === 0 ? c.emptyWorkspaceTitle : c.emptyTitle}
                </div>
                <p className="text-xs text-muted-foreground">
                  {summary.total === 0 ? c.emptyWorkspaceDesc : c.emptyDesc}
                </p>
              </div>
              {summary.total === 0 ? (
                <button
                  type="button"
                  onClick={onOpenAddMachine}
                  className="h-8 px-3.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer inline-flex items-center gap-1.5 active:scale-95 transition-transform"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{c.addMachine}</span>
                </button>
              ) : (
                hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="h-8 px-3.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
                  >
                    {c.resetFilters}
                  </button>
                )
              )}
            </div>
          ) : (
            <div key={displayStyle} className="space-y-3.5 ui-fade-slide">
              {sections.map((section) => {
                const isOpen =
                  groupBy === "none" || !collapsedGroups.has(section.key);
                const sectionLivePct =
                  section.rows.length > 0
                    ? ((section.liveCount - section.hotCount) /
                        section.rows.length) *
                      100
                    : 0;
                const sectionHotPct =
                  section.rows.length > 0
                    ? (section.hotCount / section.rows.length) * 100
                    : 0;

                const sectionLabel =
                  section.kind === "status"
                    ? c.statusLabels[
                        section.key.replace(
                          "status:",
                          "",
                        ) as keyof typeof c.statusLabels
                      ] ?? section.label
                    : section.label === "Ungrouped"
                      ? c.noGroup
                      : section.label;

                return (
                  <section key={section.key} className="space-y-2">
                    {groupBy !== "none" && (
                      <button
                        type="button"
                        data-fleet-section-header={section.key}
                        onClick={() => handleToggleGroupCollapsed(section.key)}
                        className="w-full flex items-center justify-between gap-3 px-3 py-1.5 rounded-xl bg-card/75 hover:bg-accent/55 border border-border/75 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ChevronRight
                            className={`w-3.5 h-3.5 text-muted-foreground transition-transform duration-200 ${
                              isOpen ? "rotate-90 text-primary" : ""
                            }`}
                          />
                          {section.kind === "status" ? (
                            <StatusBeacon
                              status={
                                section.key.replace(
                                  "status:",
                                  "",
                                ) as FleetMachineRow["status"]
                              }
                            />
                          ) : (
                            <Folder className="w-3.5 h-3.5 text-primary shrink-0" />
                          )}
                          <span className="text-xs font-bold text-foreground truncate">
                            {sectionLabel}
                          </span>
                          <span className="text-[10.5px] font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-secondary text-muted-foreground">
                            {section.liveCount > 0
                              ? `${section.liveCount}/${section.rows.length}`
                              : section.rows.length}
                          </span>
                          {section.hotCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-400 text-[10px] font-mono font-semibold">
                              <Flame className="w-2.5 h-2.5" />
                              {section.hotCount}
                            </span>
                          )}
                        </div>

                        <div className="w-20 h-1.5 rounded-full bg-secondary overflow-hidden flex shrink-0">
                          <div
                            className="fleet-spectrum-segment h-full bg-emerald-400"
                            style={{ width: `${Math.max(0, sectionLivePct)}%` }}
                          />
                          <div
                            className="fleet-spectrum-segment h-full bg-rose-500"
                            style={{ width: `${Math.max(0, sectionHotPct)}%` }}
                          />
                        </div>
                      </button>
                    )}

                    <div
                      className="fleet-accordion-body"
                      data-open={isOpen ? "true" : "false"}
                    >
                      <div>
                        {/* VIEW 1: COMMAND TABLE */}
                        {displayStyle === "list" && (
                          <div className="surface-card rounded-2xl overflow-x-auto">
                            <table className="w-full text-left border-separate border-spacing-0 text-xs">
                              <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur-xs text-[10.5px] font-mono uppercase tracking-wider text-muted-foreground">
                                <tr>
                                  <th className="py-2.5 px-3 font-semibold border-b border-border/70">
                                    {c.machine}
                                  </th>
                                  <th className="py-2.5 px-2.5 font-semibold hidden lg:table-cell border-b border-border/70">
                                    {c.meta}
                                  </th>
                                  <th className="py-2.5 px-2.5 font-semibold border-b border-border/70">
                                    CPU
                                  </th>
                                  <th className="py-2.5 px-2.5 font-semibold border-b border-border/70">
                                    RAM
                                  </th>
                                  <th className="py-2.5 px-2.5 font-semibold hidden xl:table-cell border-b border-border/70">
                                    Disk
                                  </th>
                                  <th className="py-2.5 px-2.5 font-semibold hidden md:table-cell border-b border-border/70">
                                    {c.network}
                                  </th>
                                  <th className="py-2.5 px-3 font-semibold text-right border-b border-border/70">
                                    {c.actions}
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {section.rows.map((row) => {
                                  const m = row.metrics;
                                  const isPeeked = peekHostId === row.id;
                                  const isFocused =
                                    focusedRowId === row.id && !isPeeked;
                                  const route = routeMap.get(row.id);

                                  return (
                                    <tr
                                      key={row.id}
                                      data-fleet-row-id={row.id}
                                      onClick={() => {
                                        setFocusedRowId(row.id);
                                        setPeekHostId(row.id);
                                      }}
                                      onDoubleClick={() => onSelectHost(row.id)}
                                      className={`group h-[48px] transition-colors cursor-pointer ${
                                        isPeeked
                                          ? "fleet-row-active"
                                          : isFocused
                                            ? "bg-accent/55"
                                            : "hover:bg-accent/45"
                                      }`}
                                    >
                                      <td className="py-1.5 px-3 min-w-[240px] border-b border-border/45 group-last:border-b-0">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <MachineStatusIcon
                                            status={row.status}
                                            size="sm"
                                            title={c.statusLabels[row.status]}
                                          />
                                          <div className="min-w-0">
                                            <div className="text-[12.5px] font-semibold text-foreground flex items-center gap-1.5">
                                              <span className="truncate max-w-[300px]">
                                                {row.name}
                                              </span>
                                              {row.pinned && (
                                                <Star
                                                  className="w-3 h-3 text-amber-400 shrink-0"
                                                  fill="currentColor"
                                                />
                                              )}
                                            </div>
                                            <div className="text-[10.5px] font-mono text-muted-foreground truncate max-w-[300px]">
                                              {row.subtitle}
                                            </div>
                                          </div>
                                        </div>
                                      </td>

                                      <td className="py-1.5 px-2.5 hidden lg:table-cell max-w-[210px] border-b border-border/45 group-last:border-b-0">
                                        <div className="flex flex-wrap items-center gap-1">
                                          {groupBy !== "folder" && (
                                            <span className="px-1.5 py-0.5 rounded-md bg-secondary/90 text-[10px] text-muted-foreground truncate max-w-[110px]">
                                              {row.group}
                                            </span>
                                          )}
                                          {route && (
                                            <span
                                              title={route.tooltip}
                                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] border ${
                                                route.hasCycle
                                                  ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                                                  : "bg-primary/10 text-primary border-primary/25"
                                              }`}
                                            >
                                              <Waypoints className="w-2.5 h-2.5" />
                                              {route.badge}
                                            </span>
                                          )}
                                          {row.tags.slice(0, 2).map((tName) => (
                                            <span
                                              key={tName}
                                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-secondary text-[10px] text-muted-foreground"
                                            >
                                              <span
                                                className="w-1.5 h-1.5 rounded-full"
                                                style={{
                                                  backgroundColor:
                                                    tagColorMap.get(tName) ??
                                                    "#38bdf8",
                                                }}
                                              />
                                              {tName}
                                            </span>
                                          ))}
                                          {row.tags.length > 2 && (
                                            <span className="text-[10px] font-mono text-muted-foreground">
                                              +{row.tags.length - 2}
                                            </span>
                                          )}
                                        </div>
                                      </td>

                                      {m ? (
                                        <>
                                          <td className="py-1.5 px-2.5 min-w-[96px] border-b border-border/45 group-last:border-b-0">
                                            <div className="flex items-center gap-1.5">
                                              <div className="w-12 h-1.5 rounded-full fleet-bar-track overflow-hidden">
                                                <div
                                                  className={`h-full rounded-full fleet-bar-fill ${metricBarColor(
                                                    row.cpuPct,
                                                  )}`}
                                                  style={{
                                                    width: `${row.cpuPct}%`,
                                                  }}
                                                />
                                              </div>
                                              <span className="font-mono tabular-nums font-semibold text-[11px] text-foreground w-8 text-right">
                                                {Math.round(row.cpuPct)}%
                                              </span>
                                            </div>
                                          </td>
                                          <td className="py-1.5 px-2.5 min-w-[104px] border-b border-border/45 group-last:border-b-0">
                                            <div className="flex items-center gap-1.5">
                                              <div className="w-12 h-1.5 rounded-full fleet-bar-track overflow-hidden">
                                                <div
                                                  className={`h-full rounded-full fleet-bar-fill ${metricBarColor(
                                                    row.ramPct,
                                                  )}`}
                                                  style={{
                                                    width: `${row.ramPct}%`,
                                                  }}
                                                />
                                              </div>
                                              <span className="font-mono tabular-nums text-[11px] text-foreground w-8 text-right">
                                                {Math.round(row.ramPct)}%
                                              </span>
                                            </div>
                                          </td>
                                          <td className="py-1.5 px-2.5 hidden xl:table-cell min-w-[92px] border-b border-border/45 group-last:border-b-0">
                                            <div className="flex items-center gap-1.5">
                                              <div className="w-11 h-1.5 rounded-full fleet-bar-track overflow-hidden">
                                                <div
                                                  className={`h-full rounded-full fleet-bar-fill ${metricBarColor(
                                                    row.diskPct,
                                                  )}`}
                                                  style={{
                                                    width: `${row.diskPct}%`,
                                                  }}
                                                />
                                              </div>
                                              <span className="font-mono tabular-nums text-[11px] text-foreground w-8 text-right">
                                                {Math.round(row.diskPct)}%
                                              </span>
                                            </div>
                                          </td>
                                          <td className="py-1.5 px-2.5 hidden md:table-cell font-mono tabular-nums text-[10.5px] whitespace-nowrap border-b border-border/45 group-last:border-b-0">
                                            <span className="text-emerald-400">
                                              ↑ {formatBytesPerSec(m.netTxKbps)}
                                            </span>
                                            <span className="text-muted-foreground mx-1">
                                              ·
                                            </span>
                                            <span className="text-sky-400">
                                              ↓ {formatBytesPerSec(m.netRxKbps)}
                                            </span>
                                          </td>
                                        </>
                                      ) : (
                                        <td
                                          colSpan={4}
                                          className="py-1.5 px-2.5 border-b border-border/45 group-last:border-b-0"
                                        >
                                          {renderStatusPill(row)}
                                        </td>
                                      )}

                                      <td
                                        className="py-1.5 px-3 text-right whitespace-nowrap border-b border-border/45 group-last:border-b-0"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <div className="inline-flex items-center justify-end gap-1">
                                          {renderCopyIpAction(row)}
                                          {renderPinBtn(row, true, true)}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleConnectRow(row)
                                            }
                                            title={c.openTerminal}
                                            className="p-1.5 rounded-lg bg-secondary/90 hover:bg-primary hover:text-primary-foreground text-muted-foreground transition-colors cursor-pointer active:scale-95"
                                          >
                                            <TerminalIcon className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* VIEW 2: SMART COMPACT MATRIX (Clean recessed bar tiles, raw values in tooltip) */}
                        {displayStyle === "compact" && (
                          <div className="grid grid-cols-[repeat(auto-fill,minmax(252px,1fr))] gap-2.5">
                            {section.rows.map((row, idx) => {
                              const isPeeked = peekHostId === row.id;
                              const isFocused =
                                focusedRowId === row.id && !isPeeked;
                              const ip = row.hostObj?.hostname.trim() ?? "";
                              const port = row.hostObj?.port ?? 22;
                              const copied = copiedIpId === row.id;

                              return (
                                <div
                                  key={row.id}
                                  data-fleet-row-id={row.id}
                                  style={
                                    {
                                      "--stagger-i": Math.min(idx, 11),
                                    } as React.CSSProperties
                                  }
                                  onMouseMove={handleSpotlightMove}
                                  onClick={() => {
                                    setFocusedRowId(row.id);
                                    setPeekHostId(row.id);
                                  }}
                                  onDoubleClick={() => onSelectHost(row.id)}
                                  className={`group fleet-stagger-item fleet-spotlight-card surface-card rounded-2xl p-2.5 flex flex-col gap-2 cursor-pointer ${
                                    isPeeked
                                      ? "fleet-selected-card"
                                      : isFocused
                                        ? "border-primary/45 ring-1 ring-primary/25"
                                        : "hover:border-primary/45"
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-1.5">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <MachineStatusIcon
                                        status={row.status}
                                        size="sm"
                                        title={c.statusLabels[row.status]}
                                      />
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1 min-w-0">
                                          <span className="text-[12px] font-bold text-foreground leading-tight truncate">
                                            {row.name}
                                          </span>
                                        </div>
                                        {row.hostObj && ip ? (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleCopyIp(row);
                                            }}
                                            title={
                                              copied
                                                ? c.copiedIp
                                                : `${c.copyIp}: ${ip}`
                                            }
                                            className={`mt-0.5 inline-flex items-center gap-1 max-w-full text-[10px] font-mono leading-tight transition-colors cursor-pointer ${
                                              copied
                                                ? "text-emerald-400"
                                                : "text-muted-foreground hover:text-foreground"
                                            }`}
                                          >
                                            <span className="truncate">
                                              {ip}
                                              {port !== 22 ? `:${port}` : ""}
                                            </span>
                                            {copied ? (
                                              <Check className="w-2.5 h-2.5 shrink-0 fleet-copy-pop" />
                                            ) : (
                                              <Copy className="w-2.5 h-2.5 shrink-0 opacity-0 group-hover:opacity-75 transition-opacity" />
                                            )}
                                          </button>
                                        ) : (
                                          <div className="mt-0.5 text-[10px] font-mono text-muted-foreground truncate leading-tight">
                                            {row.subtitle}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-0.5 shrink-0">
                                      {renderPinBtn(row, true, true)}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleConnectRow(row);
                                        }}
                                        title={c.openTerminal}
                                        className="p-1.5 rounded-lg bg-secondary/90 hover:bg-primary hover:text-primary-foreground text-muted-foreground transition-colors cursor-pointer active:scale-95"
                                      >
                                        <TerminalIcon className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {renderCompactMetricTiles(row)}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* VIEW 3: ELEVATED TELEMETRY GRID (Arc Gauge + Live Sparkline Deck) */}
                        {displayStyle === "grid" && (
                          <div className="grid grid-cols-[repeat(auto-fill,minmax(350px,1fr))] gap-3.5">
                            {section.rows.map((row, idx) => {
                              const m = row.metrics;
                              const isPeeked = peekHostId === row.id;
                              const isFocused =
                                focusedRowId === row.id && !isPeeked;
                              const route = routeMap.get(row.id);
                              const showFolderChip = groupBy !== "folder";
                              const hasMetaChips = Boolean(
                                route || showFolderChip || row.tags.length > 0,
                              );
                              const showFooter = Boolean(
                                m || row.remark || hasMetaChips,
                              );

                              return (
                                <div
                                  key={row.id}
                                  data-fleet-row-id={row.id}
                                  style={
                                    {
                                      "--stagger-i": Math.min(idx, 11),
                                    } as React.CSSProperties
                                  }
                                  onMouseMove={handleSpotlightMove}
                                  onClick={() => {
                                    setFocusedRowId(row.id);
                                    setPeekHostId(row.id);
                                  }}
                                  onDoubleClick={() => onSelectHost(row.id)}
                                  className={`group fleet-stagger-item fleet-spotlight-card surface-card rounded-2xl p-4 flex flex-col gap-3 cursor-pointer ${
                                    isPeeked
                                      ? "fleet-selected-card"
                                      : isFocused
                                        ? "border-primary/45 ring-1 ring-primary/25"
                                        : row.isHot
                                          ? "border-rose-500/30 hover:border-rose-500/55"
                                          : "hover:border-primary/45"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <MachineStatusIcon
                                        status={row.status}
                                        size="md"
                                        title={c.statusLabels[row.status]}
                                      />
                                      <div className="min-w-0 flex items-center gap-1.5">
                                        <span className="text-[13.5px] font-bold text-foreground leading-snug truncate">
                                          {row.name}
                                        </span>
                                        {row.isHot && row.hotReasons[0] && (
                                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-400 text-[9.5px] font-mono font-bold uppercase shrink-0">
                                            <Flame className="w-2.5 h-2.5" />
                                            {row.hotReasons[0]}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {renderPinBtn(row, true, true)}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleConnectRow(row);
                                        }}
                                        title={c.openTerminal}
                                        className="h-7 px-2.5 rounded-lg bg-secondary/90 hover:bg-primary hover:text-primary-foreground text-foreground/85 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95"
                                      >
                                        <TerminalIcon className="w-3.5 h-3.5" />
                                        <span>SSH</span>
                                      </button>
                                    </div>
                                  </div>

                                  {renderAddressStrip(row)}
                                  {renderGridTelemetryDeck(row)}

                                  {showFooter && (
                                    <div className="pt-2.5 border-t border-border/50 space-y-2">
                                      {m ? (
                                        <div className="flex items-center justify-between gap-3 text-[10.5px] font-mono tabular-nums text-muted-foreground">
                                          <span className="whitespace-nowrap">
                                            {formatUptime(m.uptimeSeconds)}
                                          </span>
                                          <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
                                            <span className="text-emerald-400">
                                              ↑ {formatBytesPerSec(m.netTxKbps)}
                                            </span>
                                            <span className="text-sky-400">
                                              ↓ {formatBytesPerSec(m.netRxKbps)}
                                            </span>
                                          </span>
                                        </div>
                                      ) : row.remark ? (
                                        <div className="text-[10.5px] text-muted-foreground truncate">
                                          {row.remark}
                                        </div>
                                      ) : null}

                                      {hasMetaChips && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {route && (
                                            <span
                                              title={route.tooltip}
                                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[10px]"
                                            >
                                              <Waypoints className="w-2.5 h-2.5 shrink-0" />
                                              <span>{route.badge}</span>
                                            </span>
                                          )}
                                          {showFolderChip && (
                                            <span
                                              title={
                                                row.group === "Ungrouped"
                                                  ? c.noGroup
                                                  : row.group
                                              }
                                              className="px-2 py-0.5 rounded-md bg-secondary/90 text-[10px] text-muted-foreground truncate max-w-[180px]"
                                            >
                                              {row.group === "Ungrouped"
                                                ? c.noGroup
                                                : row.group}
                                            </span>
                                          )}
                                          {row.tags.slice(0, 3).map((tName) => (
                                            <span
                                              key={tName}
                                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary text-[10px] text-muted-foreground"
                                            >
                                              <span
                                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                                style={{
                                                  backgroundColor:
                                                    tagColorMap.get(tName) ??
                                                    "#38bdf8",
                                                }}
                                              />
                                              <span>{tName}</span>
                                            </span>
                                          ))}
                                          {row.tags.length > 3 && (
                                            <span className="px-1.5 py-0.5 rounded-full bg-secondary/75 text-[10px] font-mono text-muted-foreground">
                                              +{row.tags.length - 3}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT QUICK-PEEK TELEMETRY RESPONSIVE DOCK */}
        <div
          data-open={isPeekOpen ? "true" : "false"}
          aria-hidden="true"
          onClick={() => setPeekHostId(null)}
          className="fleet-peek-scrim lg:hidden"
        />
        <div
          data-open={isPeekOpen ? "true" : "false"}
          data-reserved={peekDockReserved ? "true" : "false"}
          aria-hidden={!isPeekOpen}
          className="fleet-peek-dock"
        >
          <aside className="fleet-peek-panel bg-card/95 backdrop-blur-xl flex flex-col overflow-y-auto">
          {activePeekRow && (
            <div
              key={activePeekRow.id}
              className="fleet-peek-swap p-4 space-y-4 flex flex-col flex-1"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <MachineStatusIcon
                    status={activePeekRow.status}
                    size="lg"
                    title={c.statusLabels[activePeekRow.status]}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-foreground break-words leading-snug">
                      {activePeekRow.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {c.statusLabels[activePeekRow.status]}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {renderPinBtn(activePeekRow, true)}
                  <button
                    type="button"
                    onClick={() => setPeekHostId(null)}
                    className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                    aria-label="Close quick peek"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Address + Copy IP / Copy SSH Command (WYSIWYG rows) */}
              {activePeekRow.hostObj ? (
                <div className="surface-recessed rounded-xl divide-y divide-border/50 overflow-hidden">
                  {activePeekRow.hostObj.hostname.trim() && (
                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[9.5px] font-mono font-bold uppercase tracking-wider text-muted-foreground/75 w-7 shrink-0">
                          IP
                        </span>
                        <span className="text-[11px] font-mono text-foreground truncate">
                          {activePeekRow.hostObj.hostname}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyIp(activePeekRow)}
                        title={
                          copiedIpId === activePeekRow.id
                            ? c.copiedIp
                            : `${c.copyIp}: ${activePeekRow.hostObj.hostname}`
                        }
                        className={`shrink-0 p-1.5 rounded-lg transition-colors cursor-pointer ${
                          copiedIpId === activePeekRow.id
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {copiedIpId === activePeekRow.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[9.5px] font-mono font-bold uppercase tracking-wider text-muted-foreground/75 w-7 shrink-0">
                        SSH
                      </span>
                      <span className="text-[11px] font-mono text-muted-foreground truncate">
                        {formatSshCommand(activePeekRow.hostObj)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopySsh(activePeekRow)}
                      title={copiedId === activePeekRow.id ? c.copied : c.copySsh}
                      className={`shrink-0 p-1.5 rounded-lg transition-colors cursor-pointer ${
                        copiedId === activePeekRow.id
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {copiedId === activePeekRow.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="surface-recessed rounded-xl px-3 py-2">
                  <span className="text-[11px] font-mono text-foreground break-all">
                    {activePeekRow.subtitle}
                  </span>
                </div>
              )}

              {/* Action Grid */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleConnectRow(activePeekRow)}
                  className="w-full h-9 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 transition-all cursor-pointer active:scale-98"
                >
                  <TerminalIcon className="w-3.5 h-3.5" />
                  <span>{c.openSsh}</span>
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectHost(activePeekRow.id)}
                    className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Maximize2 className="w-3.5 h-3.5 text-primary" />
                    <span>{c.fullMonitor}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDockerManager(activePeekRow.id)}
                    className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Container className="w-3.5 h-3.5 text-sky-400" />
                    <span>Docker</span>
                  </button>
                  {onOpenSftpManager && (
                    <button
                      type="button"
                      onClick={() => onOpenSftpManager(activePeekRow.id)}
                      className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <HardDrive className="w-3.5 h-3.5 text-amber-400" />
                      <span>SFTP</span>
                    </button>
                  )}
                  {onOpenSecurity && (
                    <button
                      type="button"
                      onClick={() => onOpenSecurity(activePeekRow.id)}
                      className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Shield className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="truncate">{t.machineTabSecurity}</span>
                    </button>
                  )}
                  {onOpenPackages && (
                    <button
                      type="button"
                      onClick={() => onOpenPackages(activePeekRow.id)}
                      className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Package className="w-3.5 h-3.5 text-violet-400" />
                      <span className="truncate">{t.machineTabPackages}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Live Telemetry OR Standby CTA */}
              {activePeekRow.metrics ? (
                <div className="space-y-3.5 pt-2 border-t border-border/60">
                  <div className="flex items-center justify-around py-1">
                    <CircularRingGauge
                      percent={activePeekRow.cpuPct}
                      label="CPU"
                      size={60}
                    />
                    <CircularRingGauge
                      percent={activePeekRow.ramPct}
                      label="RAM"
                      size={60}
                    />
                    <CircularRingGauge
                      percent={activePeekRow.diskPct}
                      label="Disk"
                      size={60}
                    />
                  </div>

                  <div className="surface-recessed rounded-xl p-3 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">{c.specs}</span>
                      <span className="font-mono font-semibold text-foreground">
                        {activePeekRow.metrics.cpuCores}c •{" "}
                        {(activePeekRow.metrics.memTotalMb / 1024).toFixed(1)}G RAM
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">{c.uptime}</span>
                      <span className="font-mono text-foreground">
                        {formatUptime(activePeekRow.metrics.uptimeSeconds)}
                      </span>
                    </div>
                    {!activePeekRow.metrics.osName.startsWith("Windows") && (
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">{c.load}</span>
                        <span className="font-mono text-foreground">
                          {activePeekRow.metrics.loadOne.toFixed(2)} /{" "}
                          {activePeekRow.metrics.loadFive.toFixed(2)} /{" "}
                          {activePeekRow.metrics.loadFifteen.toFixed(2)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">{c.network}</span>
                      <span className="inline-flex items-center gap-2 font-mono">
                        <span className="text-emerald-400 inline-flex items-center gap-0.5">
                          <ArrowUp className="w-3 h-3" />
                          {formatBytesPerSec(activePeekRow.metrics.netTxKbps)}
                        </span>
                        <span className="text-sky-400 inline-flex items-center gap-0.5">
                          <ArrowDown className="w-3 h-3" />
                          {formatBytesPerSec(activePeekRow.metrics.netRxKbps)}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">{c.diskIo}</span>
                      <span className="inline-flex items-center gap-2 font-mono text-muted-foreground">
                        <span>
                          R{" "}
                          {formatRawBytesPerSec(
                            activePeekRow.metrics.volumes?.[0]?.readBytesPerSec ?? 0,
                          )}
                        </span>
                        <span>
                          W{" "}
                          {formatRawBytesPerSec(
                            activePeekRow.metrics.volumes?.[0]?.writeBytesPerSec ?? 0,
                          )}
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Top 4 Processes Mini Table */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                      {c.topProcesses}
                    </div>
                    {activePeekRow.metrics.topProcesses.length === 0 ? (
                      <div className="text-[11px] text-muted-foreground">
                        {c.noProcesses}
                      </div>
                    ) : (
                      <div className="surface-recessed rounded-xl overflow-hidden">
                        <table className="w-full text-[11px] font-mono tabular-nums">
                          <tbody className="divide-y divide-border/45">
                            {activePeekRow.metrics.topProcesses
                              .slice(0, 4)
                              .map((proc) => (
                                <tr key={proc.pid}>
                                  <td className="py-1.5 px-2.5 text-foreground font-semibold truncate max-w-[140px]">
                                    {proc.command}
                                  </td>
                                  <td className="py-1.5 px-2 text-right text-emerald-400">
                                    {proc.cpuPct.toFixed(1)}%
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right text-muted-foreground">
                                    {formatRssKb(proc.rssKb)}
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="dot-grid-bg rounded-xl border border-dashed border-border/80 bg-secondary/25 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5 min-w-0">
                      <StatusBeacon status={activePeekRow.status} />
                      <span className="truncate">
                        {c.statusLabels[activePeekRow.status]}
                      </span>
                    </div>
                    {activePeekRow.telemetryStatus?.retryInSecs && (
                      <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                        {c.retryIn(activePeekRow.telemetryStatus.retryInSecs)}
                      </span>
                    )}
                  </div>
                  {(activePeekRow.telemetryStatus?.message ||
                    activePeekRow.status === "standby") && (
                    <p className="text-[11px] text-muted-foreground leading-relaxed break-words">
                      {activePeekRow.telemetryStatus?.message || c.telemetryPausedHint}
                    </p>
                  )}
                </div>
              )}

              {/* Auto-Monitoring Opt-Out & Retry Control (moved cleanly into Details) */}
              {(onToggleHostMonitor || onRetryHostMonitor) && (
                <div className="surface-recessed rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                      <Activity className="w-3 h-3 text-primary" />
                      <span>{c.monitorSection}</span>
                    </div>
                    <StatusBeacon status={activePeekRow.status} />
                  </div>
                  <p className="text-[10.5px] text-muted-foreground leading-snug">
                    {activePeekRow.autoUpdate
                      ? c.monitorActiveHint
                      : c.telemetryPausedHint}
                  </p>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    {onRetryHostMonitor &&
                      (activePeekRow.status === "offline" ||
                        activePeekRow.status === "auth_error" ||
                        activePeekRow.status === "missing_auth") && (
                        <button
                          type="button"
                          onClick={() => onRetryHostMonitor(activePeekRow.id)}
                          className="flex-1 h-7 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 border border-primary/30 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{c.retryNow}</span>
                        </button>
                      )}
                    {onToggleHostMonitor && (
                      <button
                        type="button"
                        onClick={() =>
                          onToggleHostMonitor(activePeekRow.id, !activePeekRow.autoUpdate)
                        }
                        className={`flex-1 h-7 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95 ${
                          activePeekRow.autoUpdate
                            ? "bg-secondary hover:bg-accent text-foreground border border-border"
                            : "bg-primary/15 text-primary hover:bg-primary/25 border border-primary/35"
                        }`}
                      >
                        {activePeekRow.autoUpdate ? (
                          <>
                            <Pause className="w-3 h-3" />
                            <span>{c.pauseMonitor}</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" />
                            <span>{c.resumeMonitor}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Metadata Block */}
              <div className="pt-2 border-t border-border/60 space-y-2 text-[11px]">
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  {c.metadata}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{c.group}</span>
                  <span className="px-2 py-0.5 rounded-md bg-secondary text-foreground font-medium truncate max-w-[200px]">
                    {activePeekRow.group}
                  </span>
                </div>
                {routeMap.get(activePeekRow.id) && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{c.route}</span>
                    <span
                      title={routeMap.get(activePeekRow.id)!.tooltip}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/12 text-primary text-[10.5px]"
                    >
                      <Waypoints className="w-3 h-3" />
                      {routeMap.get(activePeekRow.id)!.badge}
                    </span>
                  </div>
                )}
                {activePeekRow.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {activePeekRow.tags.map((tName) => (
                      <span
                        key={tName}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary text-[10.5px] text-foreground"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{
                            backgroundColor: tagColorMap.get(tName) ?? "#38bdf8",
                          }}
                        />
                        {tName}
                      </span>
                    ))}
                  </div>
                )}
                {activePeekRow.remark && (
                  <div className="text-muted-foreground pt-1 leading-relaxed">
                    <span className="font-semibold text-foreground/80">
                      {c.remark}:{" "}
                    </span>
                    {activePeekRow.remark}
                  </div>
                )}
                {activePeekRow.hasNote && activePeekRow.hostObj?.note && (
                  <div className="surface-recessed rounded-lg p-2 text-[10.5px] font-mono text-muted-foreground line-clamp-4 whitespace-pre-wrap">
                    {activePeekRow.hostObj.note}
                  </div>
                )}
              </div>
            </div>
          )}
          </aside>
        </div>
      </div>

      {/* 4. BOTTOM KEYBOARD SHORTCUT & STATUS BAR */}
      <div className="h-7 shrink-0 px-4 border-t border-border/75 bg-header/70 flex items-center justify-between gap-3 text-[10.5px] text-muted-foreground">
        <div className="flex items-center gap-2 font-mono tabular-nums truncate">
          <span>{c.showing(filteredRows.length, summary.total)}</span>
          <span className="hidden sm:inline opacity-60">•</span>
          <span className="hidden sm:inline opacity-80">
            {c.doubleClickHint}
          </span>
        </div>

        <div className="hidden md:flex items-center gap-3 shrink-0">
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">/</span>
            <span>{c.hintSearch}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">↑↓</span>
            <span>{c.hintNav}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">↵</span>
            <span>SSH</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">Space</span>
            <span>{c.hintPeek}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">P</span>
            <span>{c.hintPin}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">1–3</span>
            <span>{c.hintView}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">[</span>
            <span>{c.hintRail}</span>
          </span>
        </div>
      </div>
    </div>
  );
};
