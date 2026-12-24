import type {
  HostEntry,
  HostSource,
  MachineTag,
  ResourcesStoreData,
  ServerMetrics,
} from "../types.ts";
import type { AppLanguage } from "../themes.ts";
import {
  formatRouteBadge,
  formatRouteTooltip,
  resolveConnectionRoute,
} from "./connectionRoute.ts";
import {
  folderMatchesFilter,
  normalizeFolderPath,
  SSH_CONFIG_GROUP,
} from "./hostFolders.ts";

export type MachineAuthKind =
  | "identity"
  | "key"
  | "password"
  | "keyboardInteractive";

export type MachinesQuickFilter =
  | "all"
  | "pinned"
  | "custom"
  | "sshconfig"
  | "routed"
  | "notes";

export type MachinesSortBy = "smart" | "name" | "date" | "host";

export type MachinesGroupBy = "folder" | "auth" | "source" | "none";

export interface MachineInventoryRow {
  id: string;
  host: HostEntry;
  name: string;
  effectiveUser: string;
  subtitle: string;
  group: string;
  source: HostSource;
  tags: string[];
  remark: string;
  hasNote: boolean;
  authKind: MachineAuthKind;
  identityName: string | null;
  sshKeyName: string | null;
  proxyName: string | null;
  isRouted: boolean;
  routeHasCycle: boolean;
  routeBadge: string;
  routeTooltip: string;
  autoUpdate: boolean;
  isLive: boolean;
  pinned: boolean;
  createdDate: number;
}

export interface MachinesInventorySummary {
  total: number;
  customCount: number;
  sshConfigCount: number;
  routedCount: number;
  notedCount: number;
  pinnedCount: number;
  folderCount: number;
  identityCount: number;
  keyCount: number;
  passwordCount: number;
  liveCount: number;
}

export interface MachinesFilterOptions {
  quickFilter: MachinesQuickFilter;
  folderFilter: string;
  tagFilter: string;
  tags: MachineTag[];
  searchQuery: string;
  sortBy: MachinesSortBy;
}

export interface MachinesGroupSection {
  key: string;
  label: string;
  kind: "folder" | "auth" | "source" | "all";
  rows: MachineInventoryRow[];
  routedCount: number;
  notedCount: number;
  customCount: number;
}

function compareNatural(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function buildMachineInventoryRows(params: {
  hosts: HostEntry[];
  resources: ResourcesStoreData;
  metricsMap?: Record<string, ServerMetrics>;
  pinnedIds: Set<string>;
  language?: AppLanguage;
}): MachineInventoryRow[] {
  const { hosts, resources, metricsMap, pinnedIds, language = "vi" } = params;

  return hosts.map((host) => {
    const identity = host.identityId
      ? (resources.identities.find((i) => i.id === host.identityId) ?? null)
      : null;
    const sshKey = host.sshKeyId
      ? (resources.sshKeys.find((k) => k.id === host.sshKeyId) ?? null)
      : null;
    const proxy = host.proxyProfileId
      ? (resources.proxyProfiles.find((p) => p.id === host.proxyProfileId) ??
        null)
      : null;

    const effectiveUser = identity?.userName || host.user;
    const route = resolveConnectionRoute(host, hosts, resources.proxyProfiles);
    const routeBadge = route.isDirect ? "" : formatRouteBadge(route, language);
    const routeTooltip = route.isDirect
      ? ""
      : formatRouteTooltip(route, language);

    let authKind: MachineAuthKind;
    if (host.authMethod === "identity" || Boolean(identity)) {
      authKind = "identity";
    } else if (host.authMethod === "keyboardInteractive") {
      authKind = "keyboardInteractive";
    } else if (Boolean(sshKey) || Boolean(host.identityFile)) {
      authKind = "key";
    } else {
      authKind = "password";
    }

    const autoUpdate = host.showStatus !== false;
    const isLive = Boolean(autoUpdate && metricsMap?.[host.id]);
    const group = normalizeFolderPath(host.group || "") || "Ungrouped";

    return {
      id: host.id,
      host,
      name: host.alias || host.hostname,
      effectiveUser,
      subtitle: `${effectiveUser}@${host.hostname}:${host.port}`,
      group,
      source: host.source,
      tags: host.tags ?? [],
      remark: host.remark ?? "",
      hasNote: (host.note ?? "").trim().length > 0,
      authKind,
      identityName: identity?.name ?? null,
      sshKeyName: sshKey?.name ?? null,
      proxyName: proxy?.name ?? null,
      isRouted: !route.isDirect,
      routeHasCycle: route.hasCycle,
      routeBadge,
      routeTooltip,
      autoUpdate,
      isLive,
      pinned: pinnedIds.has(host.id),
      createdDate: host.createdDate ?? 0,
    };
  });
}

export function computeMachinesSummary(
  rows: MachineInventoryRow[],
): MachinesInventorySummary {
  let customCount = 0;
  let sshConfigCount = 0;
  let routedCount = 0;
  let notedCount = 0;
  let pinnedCount = 0;
  let identityCount = 0;
  let keyCount = 0;
  let passwordCount = 0;
  let liveCount = 0;
  const folders = new Set<string>();

  for (const row of rows) {
    folders.add(row.group);
    if (row.source === "custom") customCount += 1;
    else sshConfigCount += 1;
    if (row.isRouted) routedCount += 1;
    if (row.hasNote) notedCount += 1;
    if (row.pinned) pinnedCount += 1;
    if (row.isLive) liveCount += 1;

    if (row.authKind === "identity") identityCount += 1;
    else if (row.authKind === "key") keyCount += 1;
    else passwordCount += 1;
  }

  return {
    total: rows.length,
    customCount,
    sshConfigCount,
    routedCount,
    notedCount,
    pinnedCount,
    folderCount: folders.size,
    identityCount,
    keyCount,
    passwordCount,
    liveCount,
  };
}

export function filterAndSortMachineRows(
  rows: MachineInventoryRow[],
  options: MachinesFilterOptions,
): MachineInventoryRow[] {
  const {
    quickFilter,
    folderFilter,
    tagFilter,
    tags,
    searchQuery,
    sortBy,
  } = options;
  const q = searchQuery.trim().toLowerCase();
  const matchedTag =
    tagFilter !== "ALL" && tagFilter !== "NO_TAGS"
      ? tags.find((t) => t.name === tagFilter || t.id === tagFilter)
      : undefined;

  const filtered = rows.filter((row) => {
    if (quickFilter === "pinned" && !row.pinned) return false;
    if (quickFilter === "custom" && row.source !== "custom") return false;
    if (quickFilter === "sshconfig" && row.source !== "sshconfig") return false;
    if (quickFilter === "routed" && !row.isRouted) return false;
    if (quickFilter === "notes" && !row.hasNote) return false;

    if (folderFilter && folderFilter !== "ALL") {
      if (!folderMatchesFilter(row.group, folderFilter)) return false;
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
      row.host.hostname.toLowerCase().includes(q) ||
      row.host.user.toLowerCase().includes(q) ||
      row.effectiveUser.toLowerCase().includes(q) ||
      row.group.toLowerCase().includes(q) ||
      row.tags.some((t) => t.toLowerCase().includes(q)) ||
      row.remark.toLowerCase().includes(q) ||
      (row.host.note ?? "").toLowerCase().includes(q) ||
      (row.identityName ?? "").toLowerCase().includes(q) ||
      (row.sshKeyName ?? "").toLowerCase().includes(q) ||
      (row.proxyName ?? "").toLowerCase().includes(q)
    );
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sortBy === "smart") {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const nameDiff = compareNatural(a.name, b.name);
      if (nameDiff !== 0) return nameDiff;
      return a.id.localeCompare(b.id);
    }

    if (sortBy === "name") {
      const nameDiff = compareNatural(a.name, b.name);
      if (nameDiff !== 0) return nameDiff;
      return a.id.localeCompare(b.id);
    }

    if (sortBy === "date") {
      if (a.createdDate !== b.createdDate) {
        return b.createdDate - a.createdDate;
      }
      const nameDiff = compareNatural(a.name, b.name);
      if (nameDiff !== 0) return nameDiff;
      return a.id.localeCompare(b.id);
    }

    // sortBy === "host"
    const hostDiff = compareNatural(a.host.hostname, b.host.hostname);
    if (hostDiff !== 0) return hostDiff;
    if (a.host.port !== b.host.port) return a.host.port - b.host.port;
    const nameDiff = compareNatural(a.name, b.name);
    if (nameDiff !== 0) return nameDiff;
    return a.id.localeCompare(b.id);
  });

  return sorted;
}

function buildSectionStats(rows: MachineInventoryRow[]): {
  routedCount: number;
  notedCount: number;
  customCount: number;
} {
  let routedCount = 0;
  let notedCount = 0;
  let customCount = 0;
  for (const r of rows) {
    if (r.isRouted) routedCount += 1;
    if (r.hasNote) notedCount += 1;
    if (r.source === "custom") customCount += 1;
  }
  return { routedCount, notedCount, customCount };
}

export function groupMachineRows(
  rows: MachineInventoryRow[],
  groupBy: MachinesGroupBy,
): MachinesGroupSection[] {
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

  if (groupBy === "auth") {
    const order: { key: MachineAuthKind; label: string }[] = [
      { key: "identity", label: "Identity" },
      { key: "key", label: "SSH Key" },
      { key: "password", label: "Password / Default" },
      { key: "keyboardInteractive", label: "Keyboard Interactive" },
    ];
    const buckets = new Map<MachineAuthKind, MachineInventoryRow[]>();
    for (const r of rows) {
      const list = buckets.get(r.authKind) ?? [];
      list.push(r);
      buckets.set(r.authKind, list);
    }
    const sections: MachinesGroupSection[] = [];
    for (const item of order) {
      const bucketRows = buckets.get(item.key);
      if (!bucketRows || bucketRows.length === 0) continue;
      sections.push({
        key: `auth:${item.key}`,
        label: item.label,
        kind: "auth",
        rows: bucketRows,
        ...buildSectionStats(bucketRows),
      });
    }
    return sections;
  }

  if (groupBy === "source") {
    const order: { key: HostSource; label: string }[] = [
      { key: "custom", label: "Custom" },
      { key: "sshconfig", label: "SSH Config" },
    ];
    const buckets = new Map<HostSource, MachineInventoryRow[]>();
    for (const r of rows) {
      const list = buckets.get(r.source) ?? [];
      list.push(r);
      buckets.set(r.source, list);
    }
    const sections: MachinesGroupSection[] = [];
    for (const item of order) {
      const bucketRows = buckets.get(item.key);
      if (!bucketRows || bucketRows.length === 0) continue;
      sections.push({
        key: `source:${item.key}`,
        label: item.label,
        kind: "source",
        rows: bucketRows,
        ...buildSectionStats(bucketRows),
      });
    }
    return sections;
  }

  // groupBy === "folder"
  const folderMap = new Map<string, MachineInventoryRow[]>();
  for (const r of rows) {
    const list = folderMap.get(r.group) ?? [];
    list.push(r);
    folderMap.set(r.group, list);
  }

  const sections: MachinesGroupSection[] = Array.from(folderMap.entries()).map(
    ([folder, folderRows]) => ({
      key: `folder:${folder}`,
      label: folder,
      kind: "folder",
      rows: folderRows,
      ...buildSectionStats(folderRows),
    }),
  );

  sections.sort((a, b) => {
    const aRank =
      a.label === SSH_CONFIG_GROUP ? 1 : a.label === "Ungrouped" ? 2 : 0;
    const bRank =
      b.label === SSH_CONFIG_GROUP ? 1 : b.label === "Ungrouped" ? 2 : 0;
    if (aRank !== bRank) return aRank - bRank;
    return compareNatural(a.label, b.label);
  });

  return sections;
}

export function formatMachineSshCommand(
  host: HostEntry,
  effectiveUser?: string,
): string {
  const user = effectiveUser || host.user;
  const base = `ssh ${user}@${host.hostname}`;
  return host.port !== 22 ? `${base} -p ${host.port}` : base;
}
