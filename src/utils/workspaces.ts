import type {
  HostEntry,
  PaneNode,
  SavedPaneNode,
  SavedWorkspace,
  SavedWorkspaceTab,
  WorkspaceTab,
} from "../types";

function makePaneId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `pane-${crypto.randomUUID()}`;
  }
  return `pane-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clampRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  return Math.min(0.85, Math.max(0.15, ratio));
}

function serializeNode(node: PaneNode): SavedPaneNode {
  if (node.type === "leaf") {
    if (node.kind === "local") {
      return {
        type: "leaf",
        kind: "local",
        title: node.title,
        startupCommand: node.startupCommand ?? null,
      };
    }
    const isQuick = node.host?.id.startsWith("quick:");
    return {
      type: "leaf",
      kind: "ssh",
      hostId: isQuick ? null : (node.host?.id ?? null),
      quickHost:
        isQuick && node.host
          ? {
              alias: node.host.alias || node.host.hostname,
              hostname: node.host.hostname,
              user: node.host.user || "root",
              port: node.host.port || 22,
            }
          : null,
      title: node.title,
      startupCommand: node.startupCommand ?? null,
    };
  }
  return {
    type: "split",
    direction: node.direction,
    ratio: clampRatio(node.ratio),
    first: serializeNode(node.first),
    second: serializeNode(node.second),
  };
}

export function serializeTabsToWorkspace(
  tabs: WorkspaceTab[],
  activeTabId: string,
): { tabs: SavedWorkspaceTab[]; activeTabIndex: number } {
  const savedTabs: SavedWorkspaceTab[] = tabs.map((tab) => ({
    title: tab.title,
    root: serializeNode(tab.root),
  }));
  const foundIdx = tabs.findIndex((t) => t.id === activeTabId);
  return {
    tabs: savedTabs,
    activeTabIndex: foundIdx >= 0 ? foundIdx : 0,
  };
}

function firstLeafPaneId(node: PaneNode): string {
  return node.type === "leaf" ? node.paneId : firstLeafPaneId(node.first);
}

function materializeNode(
  node: SavedPaneNode,
  hostMap: Map<string, HostEntry>,
  allowLocal: boolean,
): { node: PaneNode | null; skipped: number } {
  if (node.type === "leaf") {
    const paneId = makePaneId();
    if (node.kind === "local") {
      if (!allowLocal) {
        return { node: null, skipped: 1 };
      }
      return {
        node: {
          type: "leaf",
          paneId,
          kind: "local",
          title: node.title || "Local Shell",
          status: "connecting",
          reconnectNonce: 0,
          startupCommand: node.startupCommand ?? undefined,
        },
        skipped: 0,
      };
    }

    let resolvedHost: HostEntry | undefined;
    if (node.hostId) {
      resolvedHost = hostMap.get(node.hostId);
    } else if (node.quickHost) {
      resolvedHost = {
        id: `quick:${node.quickHost.user}@${node.quickHost.hostname}:${node.quickHost.port}`,
        alias: node.quickHost.alias || node.quickHost.hostname,
        hostname: node.quickHost.hostname,
        user: node.quickHost.user || "root",
        port: node.quickHost.port || 22,
        group: "Quick Connect",
        source: "custom",
      };
    }
    if (!resolvedHost) {
      return { node: null, skipped: 1 };
    }
    return {
      node: {
        type: "leaf",
        paneId,
        kind: "ssh",
        host: resolvedHost,
        title:
          node.title ||
          `${resolvedHost.user}@${resolvedHost.alias || resolvedHost.hostname}`,
        status: "connecting",
        reconnectNonce: 0,
        startupCommand: node.startupCommand ?? undefined,
      },
      skipped: 0,
    };
  }

  const firstRes = materializeNode(node.first, hostMap, allowLocal);
  const secondRes = materializeNode(node.second, hostMap, allowLocal);
  const skipped = firstRes.skipped + secondRes.skipped;

  if (!firstRes.node && !secondRes.node) {
    return { node: null, skipped };
  }
  if (!firstRes.node) {
    return { node: secondRes.node, skipped };
  }
  if (!secondRes.node) {
    return { node: firstRes.node, skipped };
  }
  return {
    node: {
      type: "split",
      id: `split-${makePaneId()}`,
      direction: node.direction === "horizontal" ? "horizontal" : "vertical",
      ratio: clampRatio(node.ratio),
      first: firstRes.node,
      second: secondRes.node,
    },
    skipped,
  };
}

export function materializeWorkspaceTabs(
  workspace: SavedWorkspace,
  hosts: HostEntry[],
  allowLocal = true,
): { tabs: WorkspaceTab[]; activeTabId: string; skippedPanes: number } {
  const hostMap = new Map(hosts.map((h) => [h.id, h]));
  const tabs: WorkspaceTab[] = [];
  let skippedPanes = 0;
  let activeTabId = "";

  workspace.tabs.forEach((savedTab, idx) => {
    const res = materializeNode(savedTab.root, hostMap, allowLocal);
    skippedPanes += res.skipped;
    if (!res.node) return;
    const leafId = firstLeafPaneId(res.node);
    const tab: WorkspaceTab = {
      id: `tab-${leafId}`,
      title: savedTab.title || "Workspace",
      root: res.node,
      activePaneId: leafId,
    };
    tabs.push(tab);
    if (idx === workspace.activeTabIndex) {
      activeTabId = tab.id;
    }
  });

  if (!activeTabId && tabs.length > 0) {
    activeTabId = tabs[0].id;
  }
  return { tabs, activeTabId, skippedPanes };
}

function countNodePanes(node: SavedPaneNode): number {
  return node.type === "leaf"
    ? 1
    : countNodePanes(node.first) + countNodePanes(node.second);
}

export function countSavedWorkspacePanes(workspace: SavedWorkspace): number {
  return workspace.tabs.reduce((sum, tab) => sum + countNodePanes(tab.root), 0);
}
