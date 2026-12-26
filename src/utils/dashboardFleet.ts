import type {
  HostEntry,
  MachineTag,
  ServerMetrics,
  TelemetryStatusEvent,
} from "../types.ts";

export type FleetMachineStatus =
  | "hot"
  | "live"
  | "connecting"
  | "offline"
  | "auth_error"
  | "missing_auth"
  | "unsupported"
  | "standby";
export type FleetStatusFilter = "all" | "live" | "hot" | "standby" | "pinned";
export type FleetSortBy = "smart" | "cpu" | "ram" | "disk" | "net" | "name";
export type FleetGroupBy = "folder" | "status" | "none";
export type FleetHotReason = "cpu" | "ram" | "disk";

export const HOT_THRESHOLDS = {
  cpu: 80,
  ram: 85,
  disk: 90,
} as const;

export interface FleetMachineRow {
  id: string;
  name: string;
  subtitle: string;
  hostObj: HostEntry | null;
  group: string;
  tags: string[];
  remark: string;
  hasNote: boolean;
  autoUpdate: boolean;
  metrics?: ServerMetrics;
  telemetryStatus?: TelemetryStatusEvent;
  cpuPct: number;
  ramPct: number;
  diskPct: number;
  netTotalKbps: number;
  status: FleetMachineStatus;
  isHot: boolean;
  hotReasons: FleetHotReason[];
  pinned: boolean;
}

export interface FleetSummary {
  total: number;
  liveCount: number;
  healthyLiveCount: number;
  hotCount: number;
  connectingCount: number;
  issueCount: number;
  standbyCount: number;
  pinnedCount: number;
  avgCpuPct: number;
  avgRamPct: number;
  totalTxKbps: number;
  totalRxKbps: number;
}

export interface FleetFilterOptions {
  statusFilter: FleetStatusFilter;
  folderFilter: string;
  tagFilter: string;
  tags: MachineTag[];
  searchQuery: string;
  sortBy: FleetSortBy;
}

export interface FleetGroupSection {
  key: string;
  label: string;
  kind: "folder" | "status" | "all";
  rows: FleetMachineRow[];
  liveCount: number;
  hotCount: number;
  standbyCount: number;
}

const SSH_CONFIG_GROUP = "~/.ssh/config";

function clampPercent(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function normalizeFolder(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "Ungrouped";
  if (trimmed === SSH_CONFIG_GROUP) return SSH_CONFIG_GROUP;
  const cleaned = trimmed
    .split("/")
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0)
    .join("/");
  return cleaned || "Ungrouped";
}

function computeRamPercent(metrics: ServerMetrics | undefined): number {
  if (!metrics || !metrics.memTotalMb || metrics.memTotalMb <= 0) return 0;
  return clampPercent((metrics.memUsedMb / metrics.memTotalMb) * 100);
}

export function classifyMachineStatus(
  autoUpdate: boolean,
  metrics: ServerMetrics | undefined,
  telemetryStatus?: TelemetryStatusEvent,
): {
  status: FleetMachineStatus;
  isHot: boolean;
  hotReasons: FleetHotReason[];
  cpuPct: number;
  ramPct: number;
  diskPct: number;
} {
  if (!autoUpdate) {
    return {
      status: "standby",
      isHot: false,
      hotReasons: [],
      cpuPct: 0,
      ramPct: 0,
      diskPct: 0,
    };
  }
  if (!metrics) {
    const state = telemetryStatus?.state;
    const mappedStatus: FleetMachineStatus =
      state === "offline" ||
      state === "auth_error" ||
      state === "missing_auth" ||
      state === "unsupported"
        ? state
        : "connecting";
    return {
      status: mappedStatus,
      isHot: false,
      hotReasons: [],
      cpuPct: 0,
      ramPct: 0,
      diskPct: 0,
    };
  }

  const cpuPct = clampPercent(metrics.cpuPercent);
  const ramPct = computeRamPercent(metrics);
  const diskPct = clampPercent(metrics.diskPercent);
  const hotReasons: FleetHotReason[] = [];
  if (cpuPct >= HOT_THRESHOLDS.cpu) hotReasons.push("cpu");
  if (ramPct >= HOT_THRESHOLDS.ram) hotReasons.push("ram");
  if (diskPct >= HOT_THRESHOLDS.disk) hotReasons.push("disk");

  const isHot = hotReasons.length > 0;
  return {
    status: isHot ? "hot" : "live",
    isHot,
    hotReasons,
    cpuPct,
    ramPct,
    diskPct,
  };
}

export function buildFleetRows(params: {
  hosts: HostEntry[];
  metricsMap: Record<string, ServerMetrics>;
  telemetryStatusMap?: Record<string, TelemetryStatusEvent>;
  pinnedIds: Set<string>;
}): FleetMachineRow[] {
  const { hosts, metricsMap, telemetryStatusMap = {}, pinnedIds } = params;

  return hosts.map((host) => {
    const autoUpdate = host.showStatus !== false;
    const m = autoUpdate ? metricsMap[host.id] : undefined;
    const telemetryStatus = autoUpdate ? telemetryStatusMap[host.id] : undefined;
    const state = classifyMachineStatus(autoUpdate, m, telemetryStatus);
    const noteText = (host.note ?? "").trim();

    return {
      id: host.id,
      name: host.alias || host.hostname,
      subtitle: `${host.user}@${host.hostname}:${host.port}`,
      hostObj: host,
      group: normalizeFolder(host.group),
      tags: host.tags ?? [],
      remark: host.remark ?? "",
      hasNote: noteText.length > 0,
      autoUpdate,
      metrics: m,
      telemetryStatus,
      cpuPct: state.cpuPct,
      ramPct: state.ramPct,
      diskPct: state.diskPct,
      netTotalKbps: m
        ? Math.max(0, m.netTxKbps) + Math.max(0, m.netRxKbps)
        : 0,
      status: state.status,
      isHot: state.isHot,
      hotReasons: state.hotReasons,
      pinned: pinnedIds.has(host.id),
    };
  });
}

export function computeFleetSummary(rows: FleetMachineRow[]): FleetSummary {
  let healthyLiveCount = 0;
  let hotCount = 0;
  let connectingCount = 0;
  let issueCount = 0;
  let standbyCount = 0;
  let pinnedCount = 0;
  let reportingCount = 0;
  let cpuSum = 0;
  let ramSum = 0;
  let totalTxKbps = 0;
  let totalRxKbps = 0;

  for (const row of rows) {
    if (row.pinned) pinnedCount += 1;
    if (row.status === "hot") hotCount += 1;
    else if (row.status === "live") healthyLiveCount += 1;
    else if (row.status === "connecting") connectingCount += 1;
    else if (
      row.status === "offline" ||
      row.status === "auth_error" ||
      row.status === "missing_auth" ||
      row.status === "unsupported"
    ) {
      issueCount += 1;
    } else standbyCount += 1;

    if (row.metrics) {
      reportingCount += 1;
      cpuSum += row.cpuPct;
      ramSum += row.ramPct;
      totalTxKbps += Math.max(0, row.metrics.netTxKbps);
      totalRxKbps += Math.max(0, row.metrics.netRxKbps);
    }
  }

  const liveCount = healthyLiveCount + hotCount;
  return {
    total: rows.length,
    liveCount,
    healthyLiveCount,
    hotCount,
    connectingCount,
    issueCount,
    standbyCount,
    pinnedCount,
    avgCpuPct: reportingCount > 0 ? cpuSum / reportingCount : 0,
    avgRamPct: reportingCount > 0 ? ramSum / reportingCount : 0,
    totalTxKbps,
    totalRxKbps,
  };
}

export function matchesFolderPrefix(
  hostGroup: string,
  filterFolder: string,
): boolean {
  if (!filterFolder || filterFolder === "ALL") return true;
  const g = normalizeFolder(hostGroup);
  const f = normalizeFolder(filterFolder);
  if (g === f) return true;
  if (f === SSH_CONFIG_GROUP || g === SSH_CONFIG_GROUP) return false;
  return g.startsWith(`${f}/`);
}

function compareNaturalName(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function filterAndSortFleetRows(
  rows: FleetMachineRow[],
  options: FleetFilterOptions,
): FleetMachineRow[] {
  const { statusFilter, folderFilter, tagFilter, tags, searchQuery, sortBy } =
    options;
  const q = searchQuery.trim().toLowerCase();
  const matchedTag =
    tagFilter !== "ALL" && tagFilter !== "NO_TAGS"
      ? tags.find((t) => t.name === tagFilter || t.id === tagFilter)
      : undefined;

  const filtered = rows.filter((row) => {
    if (statusFilter === "live") {
      if (row.status !== "live" && row.status !== "hot") return false;
    } else if (statusFilter === "hot") {
      if (row.status !== "hot") return false;
    } else if (statusFilter === "standby") {
      if (
        row.status !== "standby" &&
        row.status !== "connecting" &&
        row.status !== "offline" &&
        row.status !== "auth_error" &&
        row.status !== "missing_auth" &&
        row.status !== "unsupported"
      ) {
        return false;
      }
    } else if (statusFilter === "pinned") {
      if (!row.pinned) return false;
    }

    if (folderFilter && folderFilter !== "ALL") {
      if (!matchesFolderPrefix(row.group, folderFilter)) {
        return false;
      }
    }

    if (tagFilter === "NO_TAGS") {
      if (row.tags.length > 0) return false;
    } else if (tagFilter !== "ALL") {
      const hasTag =
        row.tags.includes(tagFilter) ||
        (matchedTag
          ? row.tags.includes(matchedTag.name) ||
            row.tags.includes(matchedTag.id)
          : false);
      if (!hasTag) return false;
    }

    if (!q) return true;
    return (
      row.name.toLowerCase().includes(q) ||
      row.subtitle.toLowerCase().includes(q) ||
      row.group.toLowerCase().includes(q) ||
      row.tags.some((t) => t.toLowerCase().includes(q)) ||
      row.remark.toLowerCase().includes(q) ||
      (row.hostObj?.hostname ?? "").toLowerCase().includes(q) ||
      (row.hostObj?.user ?? "").toLowerCase().includes(q) ||
      (row.hostObj?.note ?? "").toLowerCase().includes(q)
    );
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sortBy === "smart") {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.autoUpdate !== b.autoUpdate) return a.autoUpdate ? -1 : 1;
      const nameDiff = compareNaturalName(a.name, b.name);
      if (nameDiff !== 0) return nameDiff;
      return a.id.localeCompare(b.id);
    }

    if (sortBy === "name") {
      const nameDiff = compareNaturalName(a.name, b.name);
      if (nameDiff !== 0) return nameDiff;
      return a.id.localeCompare(b.id);
    }

    const aLive = Boolean(a.metrics);
    const bLive = Boolean(b.metrics);
    if (aLive !== bLive) return aLive ? -1 : 1;

    if (sortBy === "cpu") {
      const diff = Math.round(b.cpuPct) - Math.round(a.cpuPct);
      if (diff !== 0) return diff;
    } else if (sortBy === "ram") {
      const diff = Math.round(b.ramPct) - Math.round(a.ramPct);
      if (diff !== 0) return diff;
    } else if (sortBy === "disk") {
      const diff = Math.round(b.diskPct) - Math.round(a.diskPct);
      if (diff !== 0) return diff;
    } else if (sortBy === "net") {
      const diff =
        Math.round(b.netTotalKbps * 10) - Math.round(a.netTotalKbps * 10);
      if (diff !== 0) return diff;
    }

    const nameDiff = compareNaturalName(a.name, b.name);
    if (nameDiff !== 0) return nameDiff;
    return a.id.localeCompare(b.id);
  });

  return sorted;
}

function buildSectionStats(rows: FleetMachineRow[]): {
  liveCount: number;
  hotCount: number;
  standbyCount: number;
} {
  let liveCount = 0;
  let hotCount = 0;
  let standbyCount = 0;
  for (const r of rows) {
    if (r.status === "hot") {
      hotCount += 1;
      liveCount += 1;
    } else if (r.status === "live") {
      liveCount += 1;
    } else {
      standbyCount += 1;
    }
  }
  return { liveCount, hotCount, standbyCount };
}

export function groupFleetRows(
  rows: FleetMachineRow[],
  groupBy: FleetGroupBy,
): FleetGroupSection[] {
  if (groupBy === "none") {
    return [
      {
        key: "all",
        label: "All Machines",
        kind: "all",
        rows,
        ...buildSectionStats(rows),
      },
    ];
  }

  if (groupBy === "status") {
    const order: { key: FleetMachineStatus; label: string }[] = [
      { key: "hot", label: "Needs Attention" },
      { key: "live", label: "Live Telemetry" },
      { key: "connecting", label: "Connecting" },
      { key: "offline", label: "Offline" },
      { key: "auth_error", label: "Auth Failed" },
      { key: "missing_auth", label: "Auth Required" },
      { key: "unsupported", label: "Monitor Unsupported" },
      { key: "standby", label: "Standby / Monitor Off" },
    ];
    const buckets = new Map<FleetMachineStatus, FleetMachineRow[]>();
    for (const r of rows) {
      const list = buckets.get(r.status) ?? [];
      list.push(r);
      buckets.set(r.status, list);
    }
    const sections: FleetGroupSection[] = [];
    for (const item of order) {
      const bucketRows = buckets.get(item.key);
      if (!bucketRows || bucketRows.length === 0) continue;
      sections.push({
        key: `status:${item.key}`,
        label: item.label,
        kind: "status",
        rows: bucketRows,
        ...buildSectionStats(bucketRows),
      });
    }
    return sections;
  }

  // groupBy === "folder"
  const folderMap = new Map<string, FleetMachineRow[]>();
  for (const r of rows) {
    const list = folderMap.get(r.group) ?? [];
    list.push(r);
    folderMap.set(r.group, list);
  }

  const sections: FleetGroupSection[] = Array.from(folderMap.entries()).map(
    ([folder, folderRows]) => ({
      key: `folder:${folder}`,
      label: folder,
      kind: "folder",
      rows: folderRows,
      ...buildSectionStats(folderRows),
    }),
  );

  sections.sort((a, b) => {
    const aHasMonitored = a.rows.some((r) => r.autoUpdate);
    const bHasMonitored = b.rows.some((r) => r.autoUpdate);
    if (aHasMonitored !== bHasMonitored) return aHasMonitored ? -1 : 1;
    return compareNaturalName(a.label, b.label);
  });

  return sections;
}

export function formatSshCommand(host: HostEntry): string {
  const base = `ssh ${host.user}@${host.hostname}`;
  return host.port !== 22 ? `${base} -p ${host.port}` : base;
}

export interface FlipBox {
  left: number;
  top: number;
  height: number;
}

export interface FlipDelta {
  id: string;
  dx: number;
  dy: number;
}

export function computeFlipOffsets(
  prevMap: Map<string, FlipBox>,
  nextMap: Map<string, FlipBox>,
  visibleTop: number,
  visibleBottom: number,
  bufferPx = 320,
): FlipDelta[] {
  const minY = visibleTop - bufferPx;
  const maxY = visibleBottom + bufferPx;
  const deltas: FlipDelta[] = [];

  for (const [id, next] of nextMap.entries()) {
    const prev = prevMap.get(id);
    if (!prev) continue;
    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) continue;

    const prevInView = prev.top + prev.height >= minY && prev.top <= maxY;
    const nextInView = next.top + next.height >= minY && next.top <= maxY;
    if (!prevInView && !nextInView) continue;

    deltas.push({ id, dx, dy });
  }

  return deltas;
}
