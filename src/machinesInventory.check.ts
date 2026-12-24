// Self-check for Machines Inventory utilities. Run: node src/machinesInventory.check.ts
import {
  buildMachineInventoryRows,
  computeMachinesSummary,
  filterAndSortMachineRows,
  formatMachineSshCommand,
  groupMachineRows,
} from "./utils/machinesInventory.ts";
import type {
  HostEntry,
  MachineTag,
  ResourcesStoreData,
  ServerMetrics,
} from "./types.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

function makeMetrics(hostId: string): ServerMetrics {
  return {
    hostId,
    loadOne: 0.2,
    loadFive: 0.2,
    loadFifteen: 0.2,
    cpuPercent: 15,
    cpuUserPercent: 10,
    cpuSystemPercent: 5,
    cpuIowaitPercent: 0,
    cpuModel: "x86_64",
    cpuCores: 2,
    cores: [],
    osName: "Ubuntu 24.04",
    hostname: hostId,
    uptimeSeconds: 1200,
    memUsedMb: 1024,
    memTotalMb: 4096,
    memFreeMb: 2048,
    memCachedMb: 1024,
    memBuffersMb: 0,
    memAvailableMb: 3072,
    swapUsedMb: 0,
    swapTotalMb: 0,
    diskUsedGb: 10,
    diskTotalGb: 50,
    diskPercent: 20,
    volumes: [],
    netRxKbps: 5,
    netTxKbps: 5,
    interfaces: [],
    topProcesses: [],
    gpus: [],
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
    hostname: `10.0.0.${id.length}`,
    user: "root",
    port: 22,
    group: "Prod",
    source: "custom",
    showStatus: true,
    ...overrides,
  };
}

const tags: MachineTag[] = [
  { id: "tag-1", name: "api", color: "#38bdf8", createdDate: 0 },
  { id: "tag-2", name: "db", color: "#34d399", createdDate: 0 },
];

const resources: ResourcesStoreData = {
  groups: [],
  tags,
  identities: [
    {
      id: "id-1",
      name: "Ops Admin",
      remark: "",
      userName: "ubuntu",
      createdDate: 0,
    },
  ],
  sshKeys: [
    {
      id: "key-1",
      name: "prod-ed25519",
      remark: "",
      keyType: "ed25519",
      publicKey: "ssh-ed25519 AAA...",
      privateKeyPath: "/tmp/id_ed25519",
      fingerprint: "SHA256:abc",
      createdDate: 0,
    },
  ],
  proxyProfiles: [
    {
      id: "px-1",
      name: "Corp SOCKS",
      remark: "",
      proxyType: "socks5",
      host: "127.0.0.1",
      port: 1080,
      authenticationMethod: "none",
      username: "",
      createdDate: 0,
    },
  ],
  portForwardingRules: [],
  snippetPackages: [],
  snippets: [],
  snippetHistory: [],
  savedWorkspaces: [],
};

const hosts: HostEntry[] = [
  makeHost("h-id", "Bot (#10)", {
    hostname: "10.0.2.10",
    group: "Prod/API",
    identityId: "id-1",
    authMethod: "identity",
    tags: ["api"],
    note: "Restart nginx after deploy",
    createdDate: 300,
  }),
  makeHost("h-key", "Bot (#2)", {
    hostname: "10.0.1.5",
    port: 2222,
    group: "Prod",
    sshKeyId: "key-1",
    proxyProfileId: "px-1",
    remark: "primary worker",
    tags: ["api", "db"],
    createdDate: 200,
  }),
  makeHost("h-filekey", "SSH Config Node", {
    hostname: "192.168.1.9",
    group: "~/.ssh/config",
    source: "sshconfig",
    identityFile: "~/.ssh/id_rsa",
    createdDate: 100,
  }),
  makeHost("h-pwd", "Staging Box", {
    hostname: "10.0.1.2",
    group: "Production",
    createdDate: 400,
    showStatus: false,
  }),
  makeHost("h-kbd", "Cycle Jump", {
    hostname: "10.0.3.1",
    group: "Ungrouped",
    authMethod: "keyboardInteractive",
    jumpHostId: "h-kbd",
    createdDate: 50,
  }),
];

const rows = buildMachineInventoryRows({
  hosts,
  resources,
  metricsMap: { "h-id": makeMetrics("h-id"), "h-pwd": makeMetrics("h-pwd") },
  pinnedIds: new Set(["h-pwd"]),
  language: "en",
});

// 1. Auth classification & effectiveUser resolution
const byId = new Map(rows.map((r) => [r.id, r]));
check(byId.get("h-id")?.authKind === "identity", "h-id must be identity auth");
check(
  byId.get("h-id")?.effectiveUser === "ubuntu" &&
    byId.get("h-id")?.subtitle === "ubuntu@10.0.2.10:22",
  "h-id must inherit effectiveUser from linked Identity",
);
check(byId.get("h-key")?.authKind === "key", "h-key via sshKeyId must be key auth");
check(
  byId.get("h-filekey")?.authKind === "key",
  "h-filekey via identityFile must be key auth",
);
check(byId.get("h-pwd")?.authKind === "password", "h-pwd must default to password auth");
check(
  byId.get("h-kbd")?.authKind === "keyboardInteractive",
  "h-kbd must be keyboardInteractive auth",
);
check(
  byId.get("h-id")?.isLive === true && byId.get("h-pwd")?.isLive === false,
  "isLive must require showStatus !== false and metrics present",
);

// 2. Route detection (proxy + cycle)
check(
  byId.get("h-key")?.isRouted === true &&
    byId.get("h-key")?.proxyName === "Corp SOCKS",
  "h-key must be detected as routed via Corp SOCKS",
);
check(
  byId.get("h-kbd")?.isRouted === true && byId.get("h-kbd")?.routeHasCycle === true,
  "h-kbd self-jump must flag routeHasCycle",
);
check(byId.get("h-pwd")?.isRouted === false, "h-pwd must be direct (not routed)");

// 3. Summary counters
const summary = computeMachinesSummary(rows);
check(summary.total === 5, `Expected total 5, got ${summary.total}`);
check(summary.customCount === 4, `Expected customCount 4, got ${summary.customCount}`);
check(summary.sshConfigCount === 1, `Expected sshConfigCount 1, got ${summary.sshConfigCount}`);
check(summary.routedCount === 2, `Expected routedCount 2, got ${summary.routedCount}`);
check(summary.notedCount === 1, `Expected notedCount 1, got ${summary.notedCount}`);
check(summary.pinnedCount === 1, `Expected pinnedCount 1, got ${summary.pinnedCount}`);
check(summary.folderCount === 5, `Expected folderCount 5, got ${summary.folderCount}`);
check(summary.identityCount === 1, `Expected identityCount 1, got ${summary.identityCount}`);
check(summary.keyCount === 2, `Expected keyCount 2, got ${summary.keyCount}`);
check(summary.passwordCount === 2, `Expected passwordCount 2 (password + kbd), got ${summary.passwordCount}`);
check(summary.liveCount === 1, `Expected liveCount 1, got ${summary.liveCount}`);

// 4. Quick filters, nested folder prefix, tag + NO_TAGS, and multi-field search
const pinnedOnly = filterAndSortMachineRows(rows, {
  quickFilter: "pinned",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "smart",
});
check(
  pinnedOnly.map((r) => r.id).join(",") === "h-pwd",
  "pinned quick filter must only include h-pwd",
);

const routedOnly = filterAndSortMachineRows(rows, {
  quickFilter: "routed",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "name",
});
check(
  routedOnly.map((r) => r.id).join(",") === "h-key,h-kbd",
  `routed filter mismatch: ${routedOnly.map((r) => r.id).join(",")}`,
);

const notesOnly = filterAndSortMachineRows(rows, {
  quickFilter: "notes",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "name",
});
check(
  notesOnly.map((r) => r.id).join(",") === "h-id",
  "notes filter must only include h-id",
);

const prodOnly = filterAndSortMachineRows(rows, {
  quickFilter: "all",
  folderFilter: "Prod",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "name",
});
check(
  prodOnly.map((r) => r.id).join(",") === "h-key,h-id",
  `Prod folder must match Prod and Prod/API, NOT Production; got ${prodOnly.map((r) => r.id).join(",")}`,
);

const noTags = filterAndSortMachineRows(rows, {
  quickFilter: "all",
  folderFilter: "ALL",
  tagFilter: "NO_TAGS",
  tags,
  searchQuery: "",
  sortBy: "name",
});
check(noTags.length === 3, `Expected 3 untagged hosts, got ${noTags.length}`);

const byNote = filterAndSortMachineRows(rows, {
  quickFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "restart nginx",
  sortBy: "smart",
});
check(byNote.map((r) => r.id).join(",") === "h-id", "Search must match note content");

const byIdentity = filterAndSortMachineRows(rows, {
  quickFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "ops admin",
  sortBy: "smart",
});
check(byIdentity.map((r) => r.id).join(",") === "h-id", "Search must match identityName");

const byProxy = filterAndSortMachineRows(rows, {
  quickFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "corp socks",
  sortBy: "smart",
});
check(byProxy.map((r) => r.id).join(",") === "h-key", "Search must match proxyName");

const byRemark = filterAndSortMachineRows(rows, {
  quickFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "primary worker",
  sortBy: "smart",
});
check(byRemark.map((r) => r.id).join(",") === "h-key", "Search must match remark");

// 5. Sorting: smart (pinned first + natural numeric), date desc, host
const smartSorted = filterAndSortMachineRows(rows, {
  quickFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "smart",
});
check(
  smartSorted.map((r) => r.id).join(",") === "h-pwd,h-key,h-id,h-kbd,h-filekey",
  `Smart sort mismatch: ${smartSorted.map((r) => r.id).join(",")}`,
);

const dateSorted = filterAndSortMachineRows(rows, {
  quickFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "date",
});
check(
  dateSorted.map((r) => r.id).join(",") === "h-pwd,h-id,h-key,h-filekey,h-kbd",
  `Date sort mismatch: ${dateSorted.map((r) => r.id).join(",")}`,
);

const hostSorted = filterAndSortMachineRows(rows, {
  quickFilter: "all",
  folderFilter: "ALL",
  tagFilter: "ALL",
  tags,
  searchQuery: "",
  sortBy: "host",
});
check(
  hostSorted.map((r) => r.id).join(",") === "h-pwd,h-key,h-id,h-kbd,h-filekey",
  `Host sort mismatch: ${hostSorted.map((r) => r.id).join(",")}`,
);

// 6. Grouping: folder (~/.ssh/config & Ungrouped last), auth, source, none
const folderGroups = groupMachineRows(smartSorted, "folder");
check(
  folderGroups.map((g) => g.label).join(",") ===
    "Prod,Prod/API,Production,~/.ssh/config,Ungrouped",
  `Folder group order mismatch: ${folderGroups.map((g) => g.label).join(",")}`,
);

const authGroups = groupMachineRows(smartSorted, "auth");
check(
  authGroups.map((g) => g.key).join(",") ===
    "auth:identity,auth:key,auth:password,auth:keyboardInteractive",
  `Auth group order mismatch: ${authGroups.map((g) => g.key).join(",")}`,
);

const sourceGroups = groupMachineRows(smartSorted, "source");
check(
  sourceGroups.map((g) => g.key).join(",") === "source:custom,source:sshconfig",
  `Source group order mismatch: ${sourceGroups.map((g) => g.key).join(",")}`,
);

const noneGroups = groupMachineRows(smartSorted, "none");
check(
  noneGroups.length === 1 && noneGroups[0].key === "all",
  "None group must return a single 'all' section",
);

// 7. SSH command formatting
check(
  formatMachineSshCommand(hosts[0], "ubuntu") === "ssh ubuntu@10.0.2.10",
  "Default port 22 must be omitted and effectiveUser respected",
);
check(
  formatMachineSshCommand(hosts[1]) === "ssh root@10.0.1.5 -p 2222",
  "Non-22 port must be appended with -p",
);

console.log("machinesInventory: all checks passed");
