import type {
  HostEntry,
  TopologyAiDiffStats,
  TopologyAiOp,
  TopologyAiPreview,
  TopologyAiProposal,
  TopologyDiagram,
  TopologyEdge,
  TopologyEdgeDirection,
  TopologyEdgeRouting,
  TopologyEdgeStyle,
  TopologyGroup,
  TopologyNode,
  TopologyServiceIcon,
} from "../types.ts";
import {
  autoArrangeTopology,
  computeGroupBoundsForNodes,
  fitGroupsToMembers,
  GRID_SIZE,
  GROUP_MIN_HEIGHT,
  GROUP_MIN_WIDTH,
  NODE_HEIGHT,
  NODE_WIDTH,
  snapToGrid,
  TOPOLOGY_COLORS,
  TOPOLOGY_SERVICE_PRESETS,
} from "./topology.ts";

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const VALID_ICONS = new Set<TopologyServiceIcon>([
  "internet",
  "loadBalancer",
  "database",
  "cache",
  "gateway",
  "firewall",
  "storage",
  "service",
]);

function shortProposalKey(proposalId: string): string {
  const cleaned = proposalId.replace(/[^a-zA-Z0-9]/g, "");
  return (cleaned.slice(-8) || "prop").toLowerCase();
}

function cloneDiagram(d: TopologyDiagram): TopologyDiagram {
  return {
    ...d,
    groups: d.groups.map((g) => ({ ...g })),
    nodes: d.nodes.map((n) => ({ ...n })),
    edges: d.edges.map((e) => ({
      ...e,
      sourceAnchor: e.sourceAnchor ? { ...e.sourceAnchor } : null,
      targetAnchor: e.targetAnchor ? { ...e.targetAnchor } : null,
      controlOffset: e.controlOffset ? { ...e.controlOffset } : null,
    })),
  };
}

function rectsOverlap(a: Rect, b: Rect, margin: number): boolean {
  return (
    a.x < b.x + b.width + margin &&
    a.x + a.width + margin > b.x &&
    a.y < b.y + b.height + margin &&
    a.y + a.height + margin > b.y
  );
}

function findNonOverlappingPosition(
  preferred: { x: number; y: number },
  occupied: Rect[],
  margin = 28,
): { x: number; y: number } {
  const baseX = snapToGrid(preferred.x);
  const baseY = snapToGrid(preferred.y);
  const fits = (x: number, y: number) => {
    const cand: Rect = { x, y, width: NODE_WIDTH, height: NODE_HEIGHT };
    return !occupied.some((r) => rectsOverlap(cand, r, margin));
  };
  if (fits(baseX, baseY)) return { x: baseX, y: baseY };

  const stepX = NODE_WIDTH + 48;
  const stepY = NODE_HEIGHT + 32;
  for (let ring = 1; ring <= 14; ring++) {
    const candidates: { x: number; y: number }[] = [
      { x: baseX, y: baseY + ring * stepY },
      { x: baseX, y: baseY - ring * stepY },
      { x: baseX + ring * stepX, y: baseY },
      { x: baseX - ring * stepX, y: baseY },
    ];
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue;
        candidates.push({
          x: baseX + dx * (GRID_SIZE * 4),
          y: baseY + dy * (GRID_SIZE * 3),
        });
      }
    }
    for (const c of candidates) {
      const sx = snapToGrid(c.x);
      const sy = snapToGrid(c.y);
      if (fits(sx, sy)) return { x: sx, y: sy };
    }
  }
  return { x: baseX, y: snapToGrid(baseY + 15 * stepY) };
}

function seedTierForNode(node: TopologyNode): number {
  if (node.kind === "machine") return 2;
  switch (node.serviceIcon) {
    case "internet":
    case "firewall":
      return 0;
    case "gateway":
    case "loadBalancer":
      return 1;
    case "database":
    case "cache":
    case "storage":
      return 3;
    case "service":
    default:
      return 2;
  }
}

function applyLayeredLayout(
  diagram: TopologyDiagram,
  tierHints: Map<string, number>,
  groupTierHints: Map<string, number>,
): TopologyDiagram {
  if (diagram.nodes.length === 0 && diagram.groups.length === 0) {
    return diagram;
  }

  const nodeTier = new Map<string, number>();
  for (const n of diagram.nodes) {
    const hint = tierHints.get(n.id);
    if (hint !== undefined && Number.isFinite(hint)) {
      nodeTier.set(n.id, Math.max(0, Math.round(hint)));
    } else if (n.groupId && groupTierHints.has(n.groupId)) {
      nodeTier.set(n.id, Math.max(0, Math.round(groupTierHints.get(n.groupId)!)));
    } else {
      nodeTier.set(n.id, seedTierForNode(n));
    }
  }

  // Relax along directed edges so sources sit left of targets unless explicitly hinted.
  for (let iter = 0; iter < diagram.nodes.length + 2; iter++) {
    let changed = false;
    for (const e of diagram.edges) {
      if (e.direction === "none" || e.direction === "both") continue;
      if (tierHints.has(e.targetNodeId)) continue;
      const srcT = nodeTier.get(e.sourceNodeId);
      const dstT = nodeTier.get(e.targetNodeId);
      if (srcT !== undefined && dstT !== undefined && dstT <= srcT) {
        nodeTier.set(e.targetNodeId, Math.min(8, srcT + 1));
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Compact occupied tiers to contiguous column indices 0..k-1.
  const distinctTiers = Array.from(new Set(nodeTier.values())).sort((a, b) => a - b);
  const compactTier = new Map<number, number>();
  distinctTiers.forEach((t, idx) => compactTier.set(t, idx));

  const groupIdSet = new Set(diagram.groups.map((g) => g.id));
  type Unit =
    | { kind: "group"; group: TopologyGroup; members: TopologyNode[]; tier: number; width: number; height: number }
    | { kind: "node"; node: TopologyNode; tier: number; width: number; height: number };

  const gapX = 32;
  const gapY = 28;
  const groupPadX = 28;
  const groupHeaderPad = 58;
  const groupPadBottom = 26;
  const units: Unit[] = [];

  for (const g of diagram.groups) {
    const members = diagram.nodes.filter((n) => n.groupId === g.id);
    if (members.length === 0) {
      const t = groupTierHints.get(g.id) ?? 0;
      units.push({
        kind: "group",
        group: g,
        members,
        tier: compactTier.get(t) ?? t,
        width: Math.max(GROUP_MIN_WIDTH, g.width),
        height: Math.max(GROUP_MIN_HEIGHT, g.height),
      });
      continue;
    }
    const gHint = groupTierHints.get(g.id);
    const avgTier =
      gHint !== undefined
        ? Math.max(0, Math.round(gHint))
        : Math.round(
            members.reduce((sum, m) => sum + (nodeTier.get(m.id) ?? 2), 0) /
              members.length,
          );
    const cols = members.length <= 2 ? 1 : 2;
    const rows = Math.ceil(members.length / cols);
    const width = Math.max(
      GROUP_MIN_WIDTH,
      snapToGrid(groupPadX * 2 + cols * NODE_WIDTH + Math.max(0, cols - 1) * gapX),
    );
    const height = Math.max(
      GROUP_MIN_HEIGHT,
      snapToGrid(
        groupHeaderPad + groupPadBottom + rows * NODE_HEIGHT + Math.max(0, rows - 1) * gapY,
      ),
    );
    const colIdx = compactTier.get(avgTier) ?? avgTier;
    units.push({ kind: "group", group: g, members, tier: colIdx, width, height });
  }

  for (const n of diagram.nodes) {
    if (n.groupId && groupIdSet.has(n.groupId)) continue;
    const rawT = nodeTier.get(n.id) ?? 2;
    units.push({
      kind: "node",
      node: n,
      tier: compactTier.get(rawT) ?? rawT,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    });
  }

  const columns = new Map<number, Unit[]>();
  for (const u of units) {
    const list = columns.get(u.tier) ?? [];
    list.push(u);
    columns.set(u.tier, list);
  }
  const sortedCols = Array.from(columns.keys()).sort((a, b) => a - b);

  const unitGapY = 36;
  const layerGapX = 96;
  const colHeights = new Map<number, number>();
  let maxColHeight = 0;
  for (const c of sortedCols) {
    const list = columns.get(c)!;
    const h =
      list.reduce((sum, u) => sum + u.height, 0) +
      Math.max(0, list.length - 1) * unitGapY;
    colHeights.set(c, h);
    maxColHeight = Math.max(maxColHeight, h);
  }

  const nextNodes = new Map(diagram.nodes.map((n) => [n.id, { ...n }]));
  const nextGroups = new Map(diagram.groups.map((g) => [g.id, { ...g }]));
  let cursorX = 64;

  for (const c of sortedCols) {
    const list = columns.get(c)!;
    const colWidth = Math.max(...list.map((u) => u.width));
    const colH = colHeights.get(c)!;
    let cursorY = snapToGrid(64 + (maxColHeight - colH) / 2);

    for (const u of list) {
      const ux = snapToGrid(cursorX + (colWidth - u.width) / 2);
      if (u.kind === "node") {
        const target = nextNodes.get(u.node.id);
        if (target) {
          target.x = ux;
          target.y = cursorY;
        }
      } else {
        const gTarget = nextGroups.get(u.group.id);
        if (gTarget) {
          gTarget.x = ux;
          gTarget.y = cursorY;
          gTarget.width = u.width;
          gTarget.height = u.height;
        }
        const cols = u.members.length <= 2 ? 1 : 2;
        u.members.forEach((m, idx) => {
          const target = nextNodes.get(m.id);
          if (target) {
            target.x = snapToGrid(ux + groupPadX + (idx % cols) * (NODE_WIDTH + gapX));
            target.y = snapToGrid(
              cursorY + groupHeaderPad + Math.floor(idx / cols) * (NODE_HEIGHT + gapY),
            );
          }
        });
      }
      cursorY = snapToGrid(cursorY + u.height + unitGapY);
    }
    cursorX = snapToGrid(cursorX + colWidth + layerGapX);
  }

  const arrangedNodes = diagram.nodes.map((n) => nextNodes.get(n.id) ?? n);
  const arrangedGroups = fitGroupsToMembers(
    diagram.groups.map((g) => nextGroups.get(g.id) ?? g),
    arrangedNodes,
  );
  return {
    ...diagram,
    nodes: arrangedNodes,
    groups: arrangedGroups,
  };
}

function nodesEqual(a: TopologyNode, b: TopologyNode): boolean {
  return (
    a.label === b.label &&
    a.subtitle === b.subtitle &&
    (a.serviceIcon ?? null) === (b.serviceIcon ?? null) &&
    (a.groupId ?? null) === (b.groupId ?? null) &&
    (a.color ?? null) === (b.color ?? null)
  );
}

function groupsEqual(a: TopologyGroup, b: TopologyGroup): boolean {
  return a.title === b.title && a.color === b.color;
}

function edgesEqual(a: TopologyEdge, b: TopologyEdge): boolean {
  return (
    a.sourceNodeId === b.sourceNodeId &&
    a.targetNodeId === b.targetNodeId &&
    a.label === b.label &&
    a.direction === b.direction &&
    a.style === b.style &&
    a.color === b.color &&
    (a.routing ?? "curved") === (b.routing ?? "curved")
  );
}

function asDirection(raw?: string): TopologyEdgeDirection {
  return raw === "both" || raw === "none" ? raw : "forward";
}

function asStyle(raw?: string): TopologyEdgeStyle {
  return raw === "dashed" ? "dashed" : "solid";
}

function asRouting(raw?: string): TopologyEdgeRouting {
  return raw === "straight" || raw === "orthogonal" ? raw : "curved";
}

export function buildTopologyPreview(
  baseDiagram: TopologyDiagram | null,
  proposal: TopologyAiProposal,
  hosts: HostEntry[],
): TopologyAiPreview {
  const key = shortProposalKey(proposal.proposalId);
  const hostById = new Map(hosts.map((h) => [h.id, h]));
  const isCreate = proposal.mode === "create_diagram" || baseDiagram === null;
  const now = Math.floor(Date.now() / 1000);

  const initial: TopologyDiagram = isCreate
    ? {
        id: `topo:${key}`,
        name: proposal.diagramName?.trim() || "AI Topology",
        description: "",
        nodes: [],
        groups: [],
        edges: [],
        showAutoRoutes: true,
        createdDate: now,
        updatedDate: now,
      }
    : cloneDiagram(baseDiagram);

  const next = cloneDiagram(initial);
  const idMap = new Map<string, string>();
  const resolveId = (raw: string | null | undefined): string | null => {
    if (!raw) return null;
    return idMap.get(raw) ?? raw;
  };

  const warnings: string[] = [];
  const addedGroupSet = new Set<string>();
  const addedNodeSet = new Set<string>();
  const touchedGroupIds = new Set<string>();
  const tierHints = new Map<string, number>();
  const groupTierHints = new Map<string, number>();
  let autoArrangeRequested: "layered" | "grid" | null = null;
  let seq = 0;

  for (const op of proposal.operations) {
    seq += 1;
    switch (op.op) {
      case "update_diagram_meta": {
        if (typeof op.name === "string" && op.name.trim()) next.name = op.name.trim();
        if (typeof op.description === "string") next.description = op.description;
        if (typeof op.showAutoRoutes === "boolean") next.showAutoRoutes = op.showAutoRoutes;
        break;
      }
      case "add_group": {
        const title = typeof op.title === "string" ? op.title.trim() : "";
        if (!title) {
          warnings.push(`Skipped add_group #${seq}: empty title.`);
          break;
        }
        const id = `ai:${key}:grp:${seq}`;
        if (op.tempId) idMap.set(op.tempId, id);
        if (typeof op.tier === "number" && Number.isFinite(op.tier)) {
          groupTierHints.set(id, op.tier);
        }
        next.groups.push({
          id,
          title,
          color:
            (typeof op.color === "string" && op.color.trim()) ||
            TOPOLOGY_COLORS[next.groups.length % TOPOLOGY_COLORS.length],
          x: 48,
          y: 48,
          width: GROUP_MIN_WIDTH,
          height: GROUP_MIN_HEIGHT,
        });
        addedGroupSet.add(id);
        touchedGroupIds.add(id);
        break;
      }
      case "update_group": {
        const gid = resolveId(op.groupId);
        const target = gid ? next.groups.find((g) => g.id === gid) : undefined;
        if (!target) {
          warnings.push(`Skipped update_group: group '${op.groupId}' not found.`);
          break;
        }
        if (typeof op.title === "string" && op.title.trim()) target.title = op.title.trim();
        if (typeof op.color === "string" && op.color.trim()) target.color = op.color.trim();
        break;
      }
      case "delete_group": {
        const gid = resolveId(op.groupId);
        const exists = gid ? next.groups.some((g) => g.id === gid) : false;
        if (!gid || !exists) {
          warnings.push(`Skipped delete_group: group '${op.groupId}' not found.`);
          break;
        }
        next.groups = next.groups.filter((g) => g.id !== gid);
        next.nodes = next.nodes.map((n) => (n.groupId === gid ? { ...n, groupId: null } : n));
        addedGroupSet.delete(gid);
        touchedGroupIds.delete(gid);
        break;
      }
      case "add_machine_node": {
        const host = hostById.get(op.hostId);
        if (!host) {
          warnings.push(`Skipped add_machine_node: host '${op.hostId}' not found.`);
          break;
        }
        const resolvedGroup = resolveId(op.groupId);
        const validGroupId =
          resolvedGroup && next.groups.some((g) => g.id === resolvedGroup)
            ? resolvedGroup
            : null;
        if (op.groupId && !validGroupId) {
          warnings.push(`Group '${op.groupId}' not found for host '${host.alias}'; placed ungrouped.`);
        }

        const existing = next.nodes.find((n) => n.kind === "machine" && n.hostId === host.id);
        if (existing) {
          if (op.tempId) idMap.set(op.tempId, existing.id);
          if (
            typeof op.groupId === "string" &&
            op.groupId.length > 0 &&
            existing.groupId !== validGroupId
          ) {
            if (existing.groupId) touchedGroupIds.add(existing.groupId);
            existing.groupId = validGroupId;
            if (validGroupId) touchedGroupIds.add(validGroupId);
          }
          if (typeof op.color === "string") existing.color = op.color;
          if (typeof op.tier === "number" && Number.isFinite(op.tier)) {
            tierHints.set(existing.id, op.tier);
          }
          warnings.push(`Host '${host.alias}' already exists on the map; reused existing node.`);
          break;
        }

        const id = `ai:${key}:node:${seq}`;
        if (op.tempId) idMap.set(op.tempId, id);
        if (typeof op.tier === "number" && Number.isFinite(op.tier)) {
          tierHints.set(id, op.tier);
        }
        next.nodes.push({
          id,
          kind: "machine",
          hostId: host.id,
          label: host.alias,
          subtitle: `${host.user}@${host.hostname}:${host.port}`,
          serviceIcon: null,
          x: 0,
          y: 0,
          groupId: validGroupId,
          color: typeof op.color === "string" ? op.color : null,
        });
        addedNodeSet.add(id);
        if (validGroupId) touchedGroupIds.add(validGroupId);
        break;
      }
      case "add_service_node": {
        const icon: TopologyServiceIcon = VALID_ICONS.has(op.serviceIcon)
          ? op.serviceIcon
          : "service";
        const preset =
          TOPOLOGY_SERVICE_PRESETS.find((p) => p.icon === icon) ??
          TOPOLOGY_SERVICE_PRESETS[TOPOLOGY_SERVICE_PRESETS.length - 1];
        const label =
          (typeof op.label === "string" ? op.label.trim() : "") || preset.label;
        const resolvedGroup = resolveId(op.groupId);
        const validGroupId =
          resolvedGroup && next.groups.some((g) => g.id === resolvedGroup)
            ? resolvedGroup
            : null;
        if (op.groupId && !validGroupId) {
          warnings.push(`Group '${op.groupId}' not found for service '${label}'; placed ungrouped.`);
        }
        const id = `ai:${key}:svc:${seq}`;
        if (op.tempId) idMap.set(op.tempId, id);
        if (typeof op.tier === "number" && Number.isFinite(op.tier)) {
          tierHints.set(id, op.tier);
        }
        next.nodes.push({
          id,
          kind: "service",
          hostId: null,
          label,
          subtitle: typeof op.subtitle === "string" ? op.subtitle : preset.subtitle,
          serviceIcon: icon,
          x: 0,
          y: 0,
          groupId: validGroupId,
          color: typeof op.color === "string" ? op.color : preset.color,
        });
        addedNodeSet.add(id);
        if (validGroupId) touchedGroupIds.add(validGroupId);
        break;
      }
      case "update_node": {
        const nid = resolveId(op.nodeId);
        const target = nid ? next.nodes.find((n) => n.id === nid) : undefined;
        if (!target) {
          warnings.push(`Skipped update_node: node '${op.nodeId}' not found.`);
          break;
        }
        if (typeof op.label === "string" && op.label.trim()) target.label = op.label.trim();
        if (typeof op.subtitle === "string") target.subtitle = op.subtitle;
        if (op.serviceIcon && target.kind === "service" && VALID_ICONS.has(op.serviceIcon)) {
          target.serviceIcon = op.serviceIcon;
        }
        if ("color" in op && op.color !== undefined) {
          target.color = op.color;
        }
        if ("groupId" in op && op.groupId !== undefined) {
          const oldGid = target.groupId ?? null;
          if (op.groupId === null) {
            if (oldGid) touchedGroupIds.add(oldGid);
            target.groupId = null;
          } else {
            const newGid = resolveId(op.groupId);
            if (newGid && next.groups.some((g) => g.id === newGid)) {
              if (oldGid) touchedGroupIds.add(oldGid);
              target.groupId = newGid;
              touchedGroupIds.add(newGid);
            } else {
              warnings.push(`Group '${op.groupId}' not found for update_node '${target.label}'.`);
            }
          }
        }
        break;
      }
      case "delete_node": {
        const nid = resolveId(op.nodeId);
        const target = nid ? next.nodes.find((n) => n.id === nid) : undefined;
        if (!nid || !target) {
          warnings.push(`Skipped delete_node: node '${op.nodeId}' not found.`);
          break;
        }
        if (target.groupId) touchedGroupIds.add(target.groupId);
        next.nodes = next.nodes.filter((n) => n.id !== nid);
        next.edges = next.edges.filter(
          (e) => e.sourceNodeId !== nid && e.targetNodeId !== nid,
        );
        addedNodeSet.delete(nid);
        break;
      }
      case "add_edge": {
        const srcId = resolveId(op.sourceNodeId);
        const dstId = resolveId(op.targetNodeId);
        if (!srcId || !next.nodes.some((n) => n.id === srcId)) {
          warnings.push(`Skipped add_edge: source '${op.sourceNodeId}' not found.`);
          break;
        }
        if (!dstId || !next.nodes.some((n) => n.id === dstId)) {
          warnings.push(`Skipped add_edge: target '${op.targetNodeId}' not found.`);
          break;
        }
        if (srcId === dstId) {
          warnings.push(`Skipped self-loop edge on '${srcId}'.`);
          break;
        }
        const label = typeof op.label === "string" ? op.label.trim() : "";
        const dup = next.edges.some(
          (e) =>
            e.sourceNodeId === srcId &&
            e.targetNodeId === dstId &&
            e.label.trim().toLowerCase() === label.toLowerCase(),
        );
        if (dup) {
          warnings.push(`Skipped duplicate edge '${label || "link"}' between existing nodes.`);
          break;
        }
        next.edges.push({
          id: `ai:${key}:edge:${seq}`,
          sourceNodeId: srcId,
          targetNodeId: dstId,
          label,
          direction: asDirection(op.direction),
          style: asStyle(op.style),
          color:
            (typeof op.color === "string" && op.color.trim()) ||
            TOPOLOGY_COLORS[0],
          sourceAnchor: null,
          targetAnchor: null,
          controlOffset: null,
          routing: asRouting(op.routing),
        });
        break;
      }
      case "update_edge": {
        const target = next.edges.find((e) => e.id === op.edgeId);
        if (!target) {
          warnings.push(`Skipped update_edge: edge '${op.edgeId}' not found.`);
          break;
        }
        if (typeof op.label === "string") target.label = op.label.trim();
        if (op.direction) target.direction = asDirection(op.direction);
        if (op.style) target.style = asStyle(op.style);
        if (typeof op.color === "string" && op.color.trim()) target.color = op.color.trim();
        if (op.routing) target.routing = asRouting(op.routing);
        if (op.swap) {
          const prevSrc = target.sourceNodeId;
          target.sourceNodeId = target.targetNodeId;
          target.targetNodeId = prevSrc;
          target.sourceAnchor = null;
          target.targetAnchor = null;
          target.controlOffset = null;
        }
        break;
      }
      case "delete_edge": {
        const exists = next.edges.some((e) => e.id === op.edgeId);
        if (!exists) {
          warnings.push(`Skipped delete_edge: edge '${op.edgeId}' not found.`);
          break;
        }
        next.edges = next.edges.filter((e) => e.id !== op.edgeId);
        break;
      }
      case "auto_arrange": {
        autoArrangeRequested = op.layout === "grid" ? "grid" : "layered";
        break;
      }
    }
  }

  // Layout step
  let finalDiagram = next;
  if (isCreate || autoArrangeRequested === "layered") {
    finalDiagram = applyLayeredLayout(finalDiagram, tierHints, groupTierHints);
  } else if (autoArrangeRequested === "grid") {
    finalDiagram = autoArrangeTopology(finalDiagram, hosts);
  } else {
    // Incremental placement: keep existing untouched node & group positions intact.
    const existingNodeMap = new Map(initial.nodes.map((n) => [n.id, n]));
    const occupied: Rect[] = finalDiagram.nodes
      .filter((n) => !addedNodeSet.has(n.id))
      .map((n) => ({ x: n.x, y: n.y, width: NODE_WIDTH, height: NODE_HEIGHT }));

    let maxRight = 48;
    let minTop = 48;
    if (occupied.length > 0) {
      maxRight = Math.max(...occupied.map((r) => r.x + r.width));
      minTop = Math.min(...occupied.map((r) => r.y));
    }
    for (const g of finalDiagram.groups) {
      if (!addedGroupSet.has(g.id)) {
        maxRight = Math.max(maxRight, g.x + g.width);
      }
    }

    // 1. Place newly added members inside already-existing groups.
    const existingGroupsById = new Map(
      initial.groups.map((g) => [g.id, g]),
    );
    for (const n of finalDiagram.nodes) {
      if (!addedNodeSet.has(n.id) || !n.groupId) continue;
      if (addedGroupSet.has(n.groupId)) continue;
      const grp = existingGroupsById.get(n.groupId);
      if (!grp) continue;
      const preferred = {
        x: grp.x + 28,
        y: grp.y + 58,
      };
      const pos = findNonOverlappingPosition(preferred, occupied, 24);
      n.x = pos.x;
      n.y = pos.y;
      occupied.push({ x: n.x, y: n.y, width: NODE_WIDTH, height: NODE_HEIGHT });
    }

    // 2. Place newly created groups (new members in 1-2 cols; existing members stay put).
    let groupCursorX = snapToGrid(maxRight + 88);
    let groupCursorY = snapToGrid(minTop);
    for (const g of finalDiagram.groups) {
      if (!addedGroupSet.has(g.id)) continue;
      const members = finalDiagram.nodes.filter((n) => n.groupId === g.id);
      const newMembers = members.filter((n) => addedNodeSet.has(n.id));
      const existingMembers = members.filter((n) => !addedNodeSet.has(n.id));
      if (newMembers.length > 0) {
        const anchorX =
          existingMembers.length > 0
            ? snapToGrid(Math.max(...existingMembers.map((m) => m.x + NODE_WIDTH)) + 32)
            : snapToGrid(groupCursorX + 28);
        const anchorY =
          existingMembers.length > 0
            ? snapToGrid(Math.min(...existingMembers.map((m) => m.y)))
            : snapToGrid(groupCursorY + 58);
        const cols = newMembers.length <= 2 ? 1 : 2;
        newMembers.forEach((m, idx) => {
          const pref = {
            x: anchorX + (idx % cols) * (NODE_WIDTH + 32),
            y: anchorY + Math.floor(idx / cols) * (NODE_HEIGHT + 28),
          };
          const pos = findNonOverlappingPosition(pref, occupied, 24);
          m.x = pos.x;
          m.y = pos.y;
          occupied.push({ x: m.x, y: m.y, width: NODE_WIDTH, height: NODE_HEIGHT });
        });
      }
      if (members.length > 0) {
        const bounds = computeGroupBoundsForNodes(members);
        g.x = bounds.x;
        g.y = bounds.y;
        g.width = bounds.width;
        g.height = bounds.height;
        groupCursorY = snapToGrid(Math.max(groupCursorY, g.y + g.height + 40));
      } else {
        g.x = groupCursorX;
        g.y = groupCursorY;
        groupCursorX = snapToGrid(groupCursorX + g.width + 48);
      }
    }

    // 3. Place newly added ungrouped nodes relative to linked existing nodes.
    let ungroupedIndex = 0;
    for (const n of finalDiagram.nodes) {
      if (!addedNodeSet.has(n.id) || n.groupId) continue;
      const outTargets = finalDiagram.edges
        .filter((e) => e.sourceNodeId === n.id)
        .map((e) => existingNodeMap.get(e.targetNodeId))
        .filter((x): x is TopologyNode => Boolean(x));
      const inSources = finalDiagram.edges
        .filter((e) => e.targetNodeId === n.id)
        .map((e) => existingNodeMap.get(e.sourceNodeId))
        .filter((x): x is TopologyNode => Boolean(x));

      let preferred: { x: number; y: number };
      if (outTargets.length > 0 && inSources.length === 0) {
        const minX = Math.min(...outTargets.map((t) => t.x));
        const avgY = outTargets.reduce((s, t) => s + t.y, 0) / outTargets.length;
        preferred = { x: minX - NODE_WIDTH - 88, y: avgY };
      } else if (inSources.length > 0 && outTargets.length === 0) {
        const maxX = Math.max(...inSources.map((s) => s.x + NODE_WIDTH));
        const avgY = inSources.reduce((s, t) => s + t.y, 0) / inSources.length;
        preferred = { x: maxX + 88, y: avgY };
      } else if (outTargets.length > 0 && inSources.length > 0) {
        const all = [...outTargets, ...inSources];
        preferred = {
          x: all.reduce((s, t) => s + t.x, 0) / all.length,
          y: all.reduce((s, t) => s + t.y, 0) / all.length,
        };
      } else {
        preferred = {
          x: maxRight + 88 + (ungroupedIndex % 2) * (NODE_WIDTH + 32),
          y: minTop + Math.floor(ungroupedIndex / 2) * (NODE_HEIGHT + 28),
        };
        ungroupedIndex += 1;
      }

      const pos = findNonOverlappingPosition(preferred, occupied, 28);
      n.x = pos.x;
      n.y = pos.y;
      occupied.push({ x: n.x, y: n.y, width: NODE_WIDTH, height: NODE_HEIGHT });
    }

    if (touchedGroupIds.size > 0) {
      finalDiagram.groups = fitGroupsToMembers(
        finalDiagram.groups,
        finalDiagram.nodes,
        touchedGroupIds,
      );
    }
  }

  // Build exact diff sets relative to initial diagram.
  const baseGroupsById = new Map(initial.groups.map((g) => [g.id, g]));
  const baseNodesById = new Map(initial.nodes.map((n) => [n.id, n]));
  const baseEdgesById = new Map(initial.edges.map((e) => [e.id, e]));

  const nextGroupIds = new Set(finalDiagram.groups.map((g) => g.id));
  const nextNodeIds = new Set(finalDiagram.nodes.map((n) => n.id));
  const nextEdgeIds = new Set(finalDiagram.edges.map((e) => e.id));

  const addedGroupIds = new Set<string>();
  const updatedGroupIds = new Set<string>();
  for (const g of finalDiagram.groups) {
    const prev = baseGroupsById.get(g.id);
    if (!prev) addedGroupIds.add(g.id);
    else if (!groupsEqual(prev, g)) updatedGroupIds.add(g.id);
  }
  const removedGroups = initial.groups.filter((g) => !nextGroupIds.has(g.id));

  const addedNodeIds = new Set<string>();
  const updatedNodeIds = new Set<string>();
  for (const n of finalDiagram.nodes) {
    const prev = baseNodesById.get(n.id);
    if (!prev) addedNodeIds.add(n.id);
    else if (!nodesEqual(prev, n)) updatedNodeIds.add(n.id);
  }
  const removedNodes = initial.nodes.filter((n) => !nextNodeIds.has(n.id));

  const addedEdgeIds = new Set<string>();
  const updatedEdgeIds = new Set<string>();
  for (const e of finalDiagram.edges) {
    const prev = baseEdgesById.get(e.id);
    if (!prev) addedEdgeIds.add(e.id);
    else if (!edgesEqual(prev, e)) updatedEdgeIds.add(e.id);
  }
  const removedEdges = initial.edges.filter((e) => !nextEdgeIds.has(e.id));

  const stats: TopologyAiDiffStats = {
    groupsAdded: addedGroupIds.size,
    groupsUpdated: updatedGroupIds.size,
    groupsRemoved: removedGroups.length,
    nodesAdded: addedNodeIds.size,
    nodesUpdated: updatedNodeIds.size,
    nodesRemoved: removedNodes.length,
    edgesAdded: addedEdgeIds.size,
    edgesUpdated: updatedEdgeIds.size,
    edgesRemoved: removedEdges.length,
  };

  return {
    proposalId: proposal.proposalId,
    mode: isCreate ? "create_diagram" : "update_active",
    summary: proposal.summary,
    baseDiagramId: isCreate ? null : initial.id,
    previewDiagram: finalDiagram,
    addedGroupIds,
    updatedGroupIds,
    removedGroups,
    addedNodeIds,
    updatedNodeIds,
    removedNodes,
    addedEdgeIds,
    updatedEdgeIds,
    removedEdges,
    warnings,
    stats,
  };
}

export function describeTopologyAiOp(
  op: TopologyAiOp,
  hosts: HostEntry[],
  language: "en" | "vi",
): string {
  const hostName = (id: string) =>
    hosts.find((h) => h.id === id)?.alias ?? id;
  const vi = language === "vi";
  switch (op.op) {
    case "update_diagram_meta":
      return vi
        ? `Cập nhật thông tin sơ đồ${op.name ? `: "${op.name}"` : ""}`
        : `Update diagram metadata${op.name ? `: "${op.name}"` : ""}`;
    case "add_group":
      return vi ? `+ Cụm "${op.title}"` : `+ Cluster "${op.title}"`;
    case "update_group":
      return vi
        ? `Sửa cụm ${op.title ? `"${op.title}"` : op.groupId}`
        : `Update cluster ${op.title ? `"${op.title}"` : op.groupId}`;
    case "delete_group":
      return vi ? `- Xoá khung cụm ${op.groupId}` : `- Remove cluster frame ${op.groupId}`;
    case "add_machine_node":
      return vi
        ? `+ Máy ${hostName(op.hostId)}${op.groupId ? ` → ${op.groupId}` : ""}`
        : `+ Machine ${hostName(op.hostId)}${op.groupId ? ` → ${op.groupId}` : ""}`;
    case "add_service_node":
      return vi
        ? `+ Dịch vụ "${op.label}" (${op.serviceIcon})`
        : `+ Service "${op.label}" (${op.serviceIcon})`;
    case "update_node":
      return vi
        ? `Sửa node ${op.label ? `"${op.label}"` : op.nodeId}${op.groupId === null ? " (tách khỏi cụm)" : ""}`
        : `Update node ${op.label ? `"${op.label}"` : op.nodeId}${op.groupId === null ? " (detach from cluster)" : ""}`;
    case "delete_node":
      return vi ? `- Xoá node ${op.nodeId}` : `- Remove node ${op.nodeId}`;
    case "add_edge":
      return vi
        ? `+ Nối ${op.sourceNodeId} → ${op.targetNodeId}${op.label ? ` (${op.label})` : ""}`
        : `+ Link ${op.sourceNodeId} → ${op.targetNodeId}${op.label ? ` (${op.label})` : ""}`;
    case "update_edge":
      return vi
        ? `Sửa kết nối ${op.edgeId}${op.label ? ` (${op.label})` : ""}${op.swap ? " (đảo chiều)" : ""}`
        : `Update link ${op.edgeId}${op.label ? ` (${op.label})` : ""}${op.swap ? " (swap)" : ""}`;
    case "delete_edge":
      return vi ? `- Xoá kết nối ${op.edgeId}` : `- Remove link ${op.edgeId}`;
    case "auto_arrange":
      return vi
        ? `Sắp xếp lại bố cục (${op.layout === "grid" ? "lưới" : "luồng trái → phải"})`
        : `Auto-arrange layout (${op.layout === "grid" ? "grid" : "layered left → right"})`;
  }
}
