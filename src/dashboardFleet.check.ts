// Self-check for Dashboard Fleet Command Center utilities. Run: node src/dashboardFleet.check.ts
import {
  buildFleetRows,
  classifyMachineStatus,
  computeFleetSummary,
  computeFlipOffsets,
  filterAndSortFleetRows,
  formatSshCommand,
  groupFleetRows,
  matchesFolderPrefix,
} from "./utils/dashboardFleet.ts";
import type { HostEntry, MachineTag, ServerMetrics } from "./types.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

function makeMetrics(
  hostId: string,
  overrides: Partial<ServerMetrics> = {},
): ServerMetrics {
  return {
    hostId,
    loadOne: 0.5,
    loadFive: 0.4,
    loadFifteen: 0.3,
    cpuPercent: 20,
    cpuUserPercent: 15,
    cpuSystemPercent: 5,
    cpuIowaitPercent: 0,
    cpuModel: "x86_64",
    cpuCores: 4,
    cores: [],
    osName: "Ubuntu 24.04",
    hostname: hostId,
    uptimeSeconds: 3600,
    memUsedMb: 2048,
    memTotalMb: 8192,
    memFreeMb: 4096,
    memCachedMb: 2048,
    memBuffersMb: 0,
    memAvailableMb: 6144,
    swapUsedMb: 0,
    swapTotalMb: 0,
    diskUsedGb: 20,
    diskTotalGb: 100,
    diskPercent: 20,
    volumes: [],
    netRxKbps: 10,
    netTxKbps: 20,
    interfaces: [],
    topProcesses: [],
    gpus: [],
    ...overrides,
  };
}

function makeHost(
  id: string,
  alias: string,
  overrides: Partial<HostEntry> = {},
): HostEntry {
  return {
    id,
    alias,
    hostname: `10.0.0.${alias.length}`,
    user: "root",
    port: 22,
    group: "Prod",
    source: "custom",
    showStatus: true,
    ...overrides,
  };
}

const tags: MachineTag[] = [
  { id: "tag-1", name: "bot", color: "#34d399", createdDate: 0 },
  { id: "tag-2", name: "proxy", color: "#38bdf8", createdDate: 0 },
];

// 1. Hot classification flags CPU >= 80, RAM >= 85, Disk >= 90 with exact reasons
const hotCheck = classifyMachineStatus(
  true,
  makeMetrics("h-hot", {
    cpuPercent: 88,
    memUsedMb: 7200,
    memTotalMb: 8192, // 87.9%
    diskPercent: 95,
  }),
);
check(hotCheck.status === "hot", "High CPU/RAM/Disk must be classified hot");
check(
  hotCheck.hotReasons.join(",") === "cpu,ram,disk",
  `Expected cpu,ram,disk hotReasons, got ${hotCheck.hotReasons.join(",")}`,
);

const standbyCheck = classifyMachineStatus(false, makeMetrics("h-off"));
check(
  standbyCheck.status === "standby" && standbyCheck.cpuPct === 0,
  "Monitor-off host must be standby with zeroed live percentages",
);

const connectingCheck = classifyMachineStatus(true, undefined);
check(
  connectingCheck.status === "connecting",
  "Monitor-on host without metrics must be connecting",
);

// 2. Smart sort puts Pinned -> Hot -> Live -> Connecting -> Standby
const hosts: HostEntry[] = [
  makeHost("h-standby", "alpha-standby", {
    group: "Archive",
    showStatus: false,
    remark: "cold backup",
    tags: ["proxy"],
  }),
  makeHost("h-connecting", "beta-connecting", {
    group: "Production",
    showStatus: true,
  }),
  makeHost("h-live", "gamma-live", {
    group: "Prod/API",
    hostname: "157.66.47.227",
    tags: ["bot"],
  }),
  makeHost("h-hot", "delta-hot", {
    group: "Prod",
    tags: ["bot"],
  }),
  makeHost("h-pinned", "zeta-pinned-standby", {
    group: "Archive",
    showStatus: false,
  }),
];

const metricsMap: Record<string, ServerMetrics> = {
  "h-live": makeMetrics("h-live", { cpuPercent: 30, memUsedMb: 4096, memTotalMb: 8192, netTxKbps: 50, netRxKbps: 100 }),
  "h-hot": makeMetrics("h-hot", { cpuPercent: 92, memUsedMb: 4096, memTotalMb: 8192, netTxKbps: 10, netRxKbps: 20 }),
};

const rows = buildFleetRows({
  hosts,
  metricsMap,
  pinnedIds: new Set(["h-pinned"]),
});

const smartSorted = filterAndSortFleetRows(rows, {
  statusFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "smart",
});

check(
  smartSorted.map((r) => r.id).join(",") ===
    "h-pinned,h-connecting,h-hot,h-live,h-standby",
  `Smart sort order mismatch: ${smartSorted.map((r) => r.id).join(",")}`,
);

// 2b. Telemetry reload stability: mutating live metrics must NOT reorder smart sort or folder groups
const reloadedMetricsMap: Record<string, ServerMetrics> = {
  "h-connecting": makeMetrics("h-connecting", { cpuPercent: 99 }),
  "h-live": makeMetrics("h-live", { cpuPercent: 88 }),
  "h-hot": makeMetrics("h-hot", { cpuPercent: 5 }),
};
const reloadedRows = buildFleetRows({
  hosts,
  metricsMap: reloadedMetricsMap,
  pinnedIds: new Set(["h-pinned"]),
});
const smartSortedReloaded = filterAndSortFleetRows(reloadedRows, {
  statusFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "smart",
});
check(
  smartSortedReloaded.map((r) => r.id).join(",") ===
    smartSorted.map((r) => r.id).join(","),
  "Smart sort order must remain strictly stable when live telemetry values change",
);

const folderGroupsBefore = groupFleetRows(smartSorted, "folder");
const folderGroupsAfter = groupFleetRows(smartSortedReloaded, "folder");
check(
  folderGroupsAfter.map((g) => g.key).join(",") ===
    folderGroupsBefore.map((g) => g.key).join(","),
  "Folder group order must remain strictly stable when live telemetry values change",
);

// 2c. Natural numeric ordering keeps Bot (#2) before Bot (#10)
const naturalHosts: HostEntry[] = [
  makeHost("b10", "Bot (#10)", { showStatus: true }),
  makeHost("b2", "Bot (#2)", { showStatus: true }),
  makeHost("b1", "Bot (#1)", { showStatus: true }),
];
const naturalSorted = filterAndSortFleetRows(
  buildFleetRows({
    hosts: naturalHosts,
    metricsMap: {},
    pinnedIds: new Set(),
  }),
  {
    statusFilter: "all",
    folderFilter: "ALL",
    tagFilter: "ALL",
    tags,
    searchQuery: "",
    sortBy: "smart",
  },
);
check(
  naturalSorted.map((r) => r.id).join(",") === "b1,b2,b10",
  `Expected natural numeric sort b1,b2,b10, got ${naturalSorted.map((r) => r.id).join(",")}`,
);

// 3. Summary averages CPU/RAM strictly across reporting remote live machines (live 30, hot 92)
const summary = computeFleetSummary(rows);
check(summary.total === 5, `Expected total 5, got ${summary.total}`);
check(summary.liveCount === 2, `Expected liveCount 2, got ${summary.liveCount}`);
check(summary.hotCount === 1, `Expected hotCount 1, got ${summary.hotCount}`);
check(summary.connectingCount === 1, `Expected connectingCount 1, got ${summary.connectingCount}`);
check(summary.standbyCount === 2, `Expected standbyCount 2, got ${summary.standbyCount}`);
check(
  Math.abs(summary.avgCpuPct - (30 + 92) / 2) < 0.01,
  `avgCpuPct must ignore standby/connecting hosts, got ${summary.avgCpuPct}`,
);
check(
  summary.totalTxKbps === 60 && summary.totalRxKbps === 120,
  `Expected net totals 60/120, got ${summary.totalTxKbps}/${summary.totalRxKbps}`,
);

// 4. Nested folder matching: Prod matches Prod and Prod/API, NOT Production
check(matchesFolderPrefix("Prod", "Prod"), "Prod matches Prod");
check(matchesFolderPrefix("Prod/API", "Prod"), "Prod/API matches Prod");
check(!matchesFolderPrefix("Production", "Prod"), "Production must NOT match Prod prefix");

const prodOnly = filterAndSortFleetRows(rows, {
  statusFilter: "all",
  folderFilter: "Prod",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "name",
});
check(
  prodOnly.map((r) => r.id).join(",") === "h-hot,h-live",
  `Expected Prod folder to include only h-hot & h-live, got ${prodOnly.map((r) => r.id).join(",")}`,
);

// 5. Tag filtering and multi-field search
const noTags = filterAndSortFleetRows(rows, {
  statusFilter: "all",
  folderFilter: "ALL",
  tagFilter: "NO_TAGS",
  tags,
  searchQuery: "",
  sortBy: "name",
});
check(
  noTags.every((r) => r.tags.length === 0) && noTags.length === 2,
  `NO_TAGS filter mismatch: ${noTags.map((r) => r.id).join(",")}`,
);

const searchByIp = filterAndSortFleetRows(rows, {
  statusFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "157.66.47.227",
  sortBy: "smart",
});
check(
  searchByIp.length === 1 && searchByIp[0].id === "h-live",
  "Search by IP must match h-live",
);

const searchByRemark = filterAndSortFleetRows(rows, {
  statusFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "cold backup",
  sortBy: "smart",
});
check(
  searchByRemark.length === 1 && searchByRemark[0].id === "h-standby",
  "Search by remark must match h-standby",
);

// 6. Grouping surfaces monitored folders (natural name order), then all-standby folders
const folderGroups = groupFleetRows(smartSorted, "folder");
check(
  folderGroups[0].label === "Prod",
  `Expected monitored folder Prod before Prod/API, got ${folderGroups[0].label}`,
);
check(
  folderGroups[1].label === "Prod/API",
  `Expected monitored folder Prod/API before Production, got ${folderGroups[1].label}`,
);
check(
  folderGroups[2].label === "Production",
  `Expected monitored folder Production before standby Archive, got ${folderGroups[2].label}`,
);
check(
  folderGroups[3].label === "Archive",
  `Expected standby folder Archive last, got ${folderGroups[3].label}`,
);

const statusGroups = groupFleetRows(smartSorted, "status");
check(
  statusGroups.map((g) => g.key).join(",") ===
    "status:hot,status:live,status:connecting,status:standby",
  `Status group ordering mismatch: ${statusGroups.map((g) => g.key).join(",")}`,
);

// 7. SSH command formatting omits default port 22 and includes custom ports
check(
  formatSshCommand(makeHost("a", "a", { user: "ubuntu", hostname: "1.2.3.4", port: 22 })) ===
    "ssh ubuntu@1.2.3.4",
  "Port 22 should be omitted from SSH command",
);
check(
  formatSshCommand(makeHost("b", "b", { user: "evg-user", hostname: "154.212.161.44", port: 2222 })) ===
    "ssh evg-user@154.212.161.44 -p 2222",
  "Custom port must be appended with -p",
);

// 8. Display-precision metric tie-stabilization prevents sub-1% noise swaps
const noiseHosts: HostEntry[] = [
  makeHost("n-b", "node-b", { showStatus: true }),
  makeHost("n-a", "node-a", { showStatus: true }),
  makeHost("n-c", "node-c", { showStatus: true }),
];
const noiseSorted = filterAndSortFleetRows(
  buildFleetRows({
    hosts: noiseHosts,
    metricsMap: {
      "n-a": makeMetrics("n-a", { cpuPercent: 12.1 }),
      "n-b": makeMetrics("n-b", { cpuPercent: 12.4 }),
      "n-c": makeMetrics("n-c", { cpuPercent: 13.0 }),
    },
    pinnedIds: new Set(),
  }),
  {
    statusFilter: "all",
    folderFilter: "ALL",
    tagFilter: "ALL",
    tags,
    searchQuery: "",
    sortBy: "cpu",
  },
);
check(
  noiseSorted.map((r) => r.id).join(",") === "n-c,n-a,n-b",
  `Expected rounded CPU sort n-c,n-a,n-b, got ${noiseSorted.map((r) => r.id).join(",")}`,
);

// 9. computeFlipOffsets computes exact deltas, skips <=1px moves, and culls off-viewport items
const prevFlip = new Map([
  ["row:a", { left: 0, top: 100, height: 48 }],
  ["row:b", { left: 0, top: 200, height: 48 }],
  ["row:still", { left: 10, top: 300, height: 48 }],
  ["row:offscreen", { left: 0, top: 2400, height: 48 }],
  ["row:entering", { left: 0, top: 1800, height: 48 }],
]);
const nextFlip = new Map([
  ["row:a", { left: 20, top: 250, height: 48 }],
  ["row:b", { left: 0, top: 100, height: 48 }],
  ["row:still", { left: 10.5, top: 300.5, height: 48 }],
  ["row:offscreen", { left: 0, top: 2500, height: 48 }],
  ["row:entering", { left: 0, top: 420, height: 48 }],
]);
const deltas = computeFlipOffsets(prevFlip, nextFlip, 0, 800, 320);
const deltaById = new Map(deltas.map((d) => [d.id, d]));
check(
  deltas.length === 3,
  `Expected 3 visible FLIP deltas (a, b, entering), got ${deltas.length}: ${deltas.map((d) => d.id).join(",")}`,
);
check(
  deltaById.get("row:a")?.dx === -20 && deltaById.get("row:a")?.dy === -150,
  "Delta for row:a must equal prev - next",
);
check(
  deltaById.get("row:b")?.dx === 0 && deltaById.get("row:b")?.dy === 100,
  "Delta for row:b must equal prev - next",
);
check(!deltaById.has("row:still"), "Sub-pixel movement must be skipped");
check(!deltaById.has("row:offscreen"), "Offscreen movement must be culled");
check(deltaById.has("row:entering"), "Item entering viewport must animate");

// 10. Telemetry safeguard statuses classify, summarize, filter, and group without dropping rows
const guardHosts: HostEntry[] = [
  makeHost("g-miss", "team-no-auth", { showStatus: true }),
  makeHost("g-auth", "prod-2fa", { showStatus: true }),
  makeHost("g-off", "vpn-node", { showStatus: true }),
  makeHost("g-unsup", "mikrotik-gw", { showStatus: true }),
  makeHost("g-pause", "manual-off", { showStatus: false }),
];
const guardRows = buildFleetRows({
  hosts: guardHosts,
  metricsMap: {},
  telemetryStatusMap: {
    "g-miss": { hostId: "g-miss", state: "missing_auth", message: "Missing user" },
    "g-auth": { hostId: "g-auth", state: "auth_error", message: "Authentication failed" },
    "g-off": { hostId: "g-off", state: "offline", message: "Timed out", retryInSecs: 15 },
    "g-unsup": { hostId: "g-unsup", state: "unsupported", message: "No shell probe" },
  },
  pinnedIds: new Set(),
});
const guardById = new Map(guardRows.map((r) => [r.id, r]));
check(guardById.get("g-miss")?.status === "missing_auth", "Expected missing_auth status");
check(guardById.get("g-auth")?.status === "auth_error", "Expected auth_error status");
check(guardById.get("g-off")?.status === "offline", "Expected offline status");
check(guardById.get("g-unsup")?.status === "unsupported", "Expected unsupported status");
check(guardById.get("g-pause")?.status === "standby", "Paused host must stay standby");
check(guardById.get("g-off")?.telemetryStatus?.retryInSecs === 15, "Telemetry status metadata preserved");

const guardSummary = computeFleetSummary(guardRows);
check(
  guardSummary.issueCount === 4,
  `Expected issueCount=4 (missing_auth, auth_error, offline, unsupported), got ${guardSummary.issueCount}`,
);

const guardStatusGroups = groupFleetRows(guardRows, "status");
check(
  guardStatusGroups.map((g) => g.key).join(",") ===
    "status:offline,status:auth_error,status:missing_auth,status:unsupported,status:standby",
  `Unexpected guard status groups: ${guardStatusGroups.map((g) => g.key).join(",")}`,
);
check(
  guardStatusGroups.reduce((acc, g) => acc + g.rows.length, 0) === guardRows.length,
  "groupFleetRows by status must not drop any row",
);

const guardFilteredStandby = filterAndSortFleetRows(guardRows, {
  statusFilter: "standby",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "smart",
});
check(
  guardFilteredStandby.length === guardRows.length,
  `Expected standby filter to include all non-live/issue rows, got ${guardFilteredStandby.length}`,
);

// 11. Localhost is never included in Dashboard fleet rows even if local metrics exist
const emptyFleetRows = buildFleetRows({
  hosts: [],
  metricsMap: { local: makeMetrics("local") },
  pinnedIds: new Set(["local"]),
});
check(
  emptyFleetRows.length === 0,
  `Expected empty rows when hosts=[], got ${emptyFleetRows.length}`,
);
const emptyFleetSummary = computeFleetSummary(emptyFleetRows);
check(
  emptyFleetSummary.total === 0 &&
    emptyFleetSummary.liveCount === 0 &&
    emptyFleetSummary.pinnedCount === 0,
  `Expected zeroed summary for empty fleet, got ${JSON.stringify(emptyFleetSummary)}`,
);

console.log("dashboardFleet: all checks passed");
