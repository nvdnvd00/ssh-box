import type {
  HostEntry,
  PortForwardingRule,
  TopologyAnchorSide,
  TopologyDiagram,
  TopologyEdge,
  TopologyEdgeAnchor,
  TopologyEdgeDirection,
  TopologyEdgeRouting,
  TopologyEdgeStyle,
  TopologyExportBundle,
  TopologyExportHostRef,
  TopologyGroup,
  TopologyGroupBorderStyle,
  TopologyGroupKind,
  TopologyMetadataValue,
  TopologyNode,
  TopologyNodeEnv,
  TopologyNodeKind,
  TopologyNodeRole,
  TopologyPointOffset,
  TopologyServiceIcon,
} from "../types.ts";

export const NODE_WIDTH = 216;
export const NODE_HEIGHT = 76;
export const GROUP_MIN_WIDTH = 240;
export const GROUP_MIN_HEIGHT = 160;
export const GRID_SIZE = 16;
export const EDGE_LABEL_AUTO_HIDE_THRESHOLD = 55;
export const LARGE_CLUSTER_GRID_THRESHOLD = 20;

export const ROLE_COLORS: Record<TopologyNodeRole, string> = {
  proxy: "#0ea5e9",
  fe: "#38bdf8",
  be: "#6366f1",
  worker: "#a78bfa",
  db: "#10b981",
  cache: "#f59e0b",
  mq: "#ec4899",
  storage: "#14b8a6",
  monitor: "#8b5cf6",
  vpn: "#06b6d4",
  infra: "#64748b",
  external: "#f43f5e",
};

export const TOPOLOGY_ROLE_OPTIONS: TopologyNodeRole[] = [
  "proxy",
  "vpn",
  "fe",
  "be",
  "worker",
  "db",
  "cache",
  "mq",
  "storage",
  "monitor",
  "infra",
  "external",
];

export const TOPOLOGY_ENV_OPTIONS: TopologyNodeEnv[] = [
  "prod",
  "staging",
  "test",
  "external",
];

export const TOPOLOGY_RUNTIME_PRESETS = [
  "pm2",
  "docker",
  "systemd",
  "process",
  "external",
] as const;

export const TOPOLOGY_PROTOCOL_PRESETS = [
  "http",
  "https",
  "mongo",
  "redis",
  "amqp",
  "pg",
  "mysql",
  "ws",
  "grpc",
  "replica",
  "metrics",
  "tcp",
  "external",
] as const;

export const TOPOLOGY_GROUP_KINDS: TopologyGroupKind[] = [
  "vps",
  "cross-vps",
  "external",
  "logical",
];

export const TOPOLOGY_COLORS = [
  "#38bdf8",
  "#34d399",
  "#a78bfa",
  "#fbbf24",
  "#f87171",
  "#94a3b8",
] as const;

export function isExternalNode(
  node: Pick<TopologyNode, "kind" | "role" | "env">,
): boolean {
  return (
    node.kind === "external" ||
    node.role === "external" ||
    node.env === "external"
  );
}

export function getNodeAccentColor(node: Partial<TopologyNode>): string {
  if (node.kind === "external") return node.color || ROLE_COLORS.external;
  if (node.color) return node.color;
  if (node.role && ROLE_COLORS[node.role]) return ROLE_COLORS[node.role];
  if (node.kind === "machine") return "#34d399";
  return TOPOLOGY_COLORS[0];
}

export function resolveGroupBorderStyle(
  group: Pick<TopologyGroup, "kind" | "borderStyle">,
): TopologyGroupBorderStyle {
  if (group.borderStyle === "solid" || group.borderStyle === "dashed") {
    return group.borderStyle;
  }
  return group.kind === "cross-vps" || group.kind === "external"
    ? "dashed"
    : "solid";
}

export function resolveNodeEffectiveHostId(
  node: Pick<TopologyNode, "hostId" | "groupId">,
  groups: Pick<TopologyGroup, "id" | "hostId">[],
): string | null {
  if (node.hostId) return node.hostId;
  if (!node.groupId) return null;
  const parent = groups.find((g) => g.id === node.groupId);
  return parent?.hostId ?? null;
}

function hasNonEmptyNote(note?: string | null): boolean {
  return Boolean(note && note.trim().length > 0);
}

export function diagramHasNote(diagram: TopologyDiagram): boolean {
  if (hasNonEmptyNote(diagram.note)) return true;
  if (diagram.groups.some((g) => hasNonEmptyNote(g.note))) return true;
  if (diagram.nodes.some((n) => hasNonEmptyNote(n.note))) return true;
  if (diagram.edges.some((e) => hasNonEmptyNote(e.note))) return true;
  return false;
}

export function countExternalNodes(diagram: TopologyDiagram): number {
  return diagram.nodes.filter((n) => isExternalNode(n)).length;
}

export function diagramHasStagingOrTest(diagram: TopologyDiagram): boolean {
  return diagram.nodes.some((n) => n.env === "staging" || n.env === "test");
}

export function diagramIsCrossVps(diagram: TopologyDiagram): boolean {
  if (diagram.groups.some((g) => g.kind === "cross-vps")) return true;
  const vpsGroupCount = diagram.groups.filter(
    (g) => g.kind === "vps" || Boolean(g.hostId),
  ).length;
  if (vpsGroupCount >= 2) return true;
  const groupByNode = new Map<string, string>();
  for (const n of diagram.nodes) {
    if (n.groupId) groupByNode.set(n.id, n.groupId);
  }
  return diagram.edges.some((e) => {
    const sg = groupByNode.get(e.sourceNodeId);
    const tg = groupByNode.get(e.targetNodeId);
    return Boolean(sg && tg && sg !== tg);
  });
}

export interface OneHopNeighborhood {
  focusNodeId: string;
  neighborNodeIds: Set<string>;
  connectedEdgeIds: Set<string>;
}

export function computeOneHopNeighborhood(
  focusNodeId: string,
  edges: Pick<TopologyEdge, "id" | "sourceNodeId" | "targetNodeId">[],
): OneHopNeighborhood {
  const neighborNodeIds = new Set<string>([focusNodeId]);
  const connectedEdgeIds = new Set<string>();
  for (const e of edges) {
    if (e.sourceNodeId === focusNodeId) {
      neighborNodeIds.add(e.targetNodeId);
      connectedEdgeIds.add(e.id);
    } else if (e.targetNodeId === focusNodeId) {
      neighborNodeIds.add(e.sourceNodeId);
      connectedEdgeIds.add(e.id);
    }
  }
  return { focusNodeId, neighborNodeIds, connectedEdgeIds };
}

export interface TopologySearchResult {
  matched: boolean;
  matchedNodeIds: Set<string>;
  matchedGroupIds: Set<string>;
  matchedEdgeIds: Set<string>;
  matchCount: number;
}

export function searchTopologyDiagram(
  diagram: TopologyDiagram,
  rawQuery: string,
): TopologySearchResult {
  const q = rawQuery.trim().toLowerCase();
  const matchedNodeIds = new Set<string>();
  const matchedGroupIds = new Set<string>();
  const matchedEdgeIds = new Set<string>();
  if (!q) {
    return {
      matched: true,
      matchedNodeIds,
      matchedGroupIds,
      matchedEdgeIds,
      matchCount: 0,
    };
  }

  const contains = (val?: string | null) =>
    typeof val === "string" && val.toLowerCase().includes(q);
  const qPort = q.replace(/^:/, "");

  let diagramMetaHit =
    contains(diagram.name) ||
    contains(diagram.category) ||
    contains(diagram.description) ||
    contains(diagram.note) ||
    (diagram.tags ?? []).some((tag) => contains(tag));

  for (const g of diagram.groups) {
    if (
      contains(g.title) ||
      contains(g.subtitle) ||
      contains(g.kind) ||
      contains(g.hostId) ||
      contains(g.note)
    ) {
      matchedGroupIds.add(g.id);
    }
  }

  for (const n of diagram.nodes) {
    const portHit = (n.ports ?? []).some(
      (p) => String(p) === qPort || `:${p}`.includes(q) || String(p).includes(qPort),
    );
    const domainHit = (n.domains ?? []).some((d) => contains(d));
    const metaHit = Object.entries(n.metadata ?? {}).some(([k, v]) => {
      if (contains(k)) return true;
      if (Array.isArray(v)) return v.some((item) => contains(item));
      return contains(v);
    });
    const externalHit = q === "external" && isExternalNode(n);
    if (
      externalHit ||
      contains(n.label) ||
      contains(n.subtitle) ||
      contains(n.kind) ||
      contains(n.runtime) ||
      contains(n.role) ||
      contains(n.env) ||
      contains(n.hostId) ||
      contains(n.note) ||
      portHit ||
      domainHit ||
      metaHit
    ) {
      matchedNodeIds.add(n.id);
    }
  }

  for (const e of diagram.edges) {
    const portHit =
      typeof e.port === "number" &&
      (String(e.port) === qPort || `:${e.port}`.includes(q));
    const evHit = (e.evidence ?? []).some((ev) => contains(ev));
    if (
      contains(e.label) ||
      contains(e.protocol) ||
      contains(e.note) ||
      portHit ||
      evHit
    ) {
      matchedEdgeIds.add(e.id);
    }
  }

  const matchCount =
    matchedNodeIds.size + matchedGroupIds.size + matchedEdgeIds.size;
  return {
    matched: diagramMetaHit || matchCount > 0,
    matchedNodeIds,
    matchedGroupIds,
    matchedEdgeIds,
    matchCount: matchCount || (diagramMetaHit ? 1 : 0),
  };
}

export interface TopologyServicePreset {
  icon: TopologyServiceIcon;
  label: string;
  labelVi: string;
  subtitle: string;
  color: string;
}

export const TOPOLOGY_SERVICE_PRESETS: TopologyServicePreset[] = [
  {
    icon: "internet",
    label: "Internet",
    labelVi: "Internet",
    subtitle: "Public Traffic",
    color: "#38bdf8",
  },
  {
    icon: "loadBalancer",
    label: "Load Balancer",
    labelVi: "Load Balancer",
    subtitle: "Nginx / HAProxy :443",
    color: "#a78bfa",
  },
  {
    icon: "database",
    label: "Database",
    labelVi: "Cơ sở dữ liệu",
    subtitle: "PostgreSQL / MySQL",
    color: "#34d399",
  },
  {
    icon: "cache",
    label: "Cache / Queue",
    labelVi: "Cache / Queue",
    subtitle: "Redis / RabbitMQ",
    color: "#f87171",
  },
  {
    icon: "gateway",
    label: "VPN / Gateway",
    labelVi: "VPN / Gateway",
    subtitle: "WireGuard / NAT",
    color: "#fbbf24",
  },
  {
    icon: "firewall",
    label: "Firewall / WAF",
    labelVi: "Firewall / WAF",
    subtitle: "Cloudflare / UFW",
    color: "#f87171",
  },
  {
    icon: "storage",
    label: "Object Storage",
    labelVi: "Storage",
    subtitle: "S3 / MinIO / Backup",
    color: "#38bdf8",
  },
  {
    icon: "service",
    label: "External Service",
    labelVi: "Dịch vụ ngoài",
    subtitle: "API / SaaS",
    color: "#94a3b8",
  },
];

export function snapToGrid(value: number, grid = GRID_SIZE): number {
  if (grid <= 0) return value;
  return Math.round(value / grid) * grid;
}

export function clampAnchorOffset(offset: number): number {
  if (!Number.isFinite(offset)) return 0.5;
  return Math.min(0.92, Math.max(0.08, offset));
}

export function resolveAnchorPoint(
  node: Pick<TopologyNode, "x" | "y">,
  anchor: TopologyEdgeAnchor,
): { x: number; y: number; nx: number; ny: number } {
  const off = clampAnchorOffset(anchor.offset);
  switch (anchor.side) {
    case "top":
      return { x: node.x + NODE_WIDTH * off, y: node.y, nx: 0, ny: -1 };
    case "right":
      return { x: node.x + NODE_WIDTH, y: node.y + NODE_HEIGHT * off, nx: 1, ny: 0 };
    case "bottom":
      return { x: node.x + NODE_WIDTH * off, y: node.y + NODE_HEIGHT, nx: 0, ny: 1 };
    case "left":
    default:
      return { x: node.x, y: node.y + NODE_HEIGHT * off, nx: -1, ny: 0 };
  }
}

export function projectPointToNodePerimeter(
  node: Pick<TopologyNode, "x" | "y">,
  worldPoint: { x: number; y: number },
): { anchor: TopologyEdgeAnchor; x: number; y: number; dist: number } {
  const rx = (worldPoint.x - node.x) / NODE_WIDTH;
  const ry = (worldPoint.y - node.y) / NODE_HEIGHT;
  const candidates: { side: TopologyAnchorSide; offset: number }[] = [
    { side: "top", offset: clampAnchorOffset(rx) },
    { side: "right", offset: clampAnchorOffset(ry) },
    { side: "bottom", offset: clampAnchorOffset(rx) },
    { side: "left", offset: clampAnchorOffset(ry) },
  ];

  let best: { anchor: TopologyEdgeAnchor; x: number; y: number; dist: number } | null =
    null;
  for (const cand of candidates) {
    const pt = resolveAnchorPoint(node, cand);
    const dist = Math.hypot(worldPoint.x - pt.x, worldPoint.y - pt.y);
    if (!best || dist < best.dist) {
      best = { anchor: cand, x: pt.x, y: pt.y, dist };
    }
  }
  return best!;
}

export function findContainingGroupId(
  node: { x: number; y: number },
  groups: TopologyGroup[],
): string | null {
  const cx = node.x + NODE_WIDTH / 2;
  const cy = node.y + NODE_HEIGHT / 2;
  let best: { id: string; area: number } | null = null;
  for (const g of groups) {
    const inside =
      cx >= g.x && cx <= g.x + g.width && cy >= g.y && cy <= g.y + g.height;
    if (!inside) continue;
    const area = g.width * g.height;
    if (!best || area < best.area) {
      best = { id: g.id, area };
    }
  }
  return best ? best.id : null;
}

export function reassignNodeGroups(
  nodes: TopologyNode[],
  groups: TopologyGroup[],
): TopologyNode[] {
  return nodes.map((n) => {
    const nextGroupId = findContainingGroupId(n, groups);
    if ((n.groupId ?? null) === nextGroupId) return n;
    return { ...n, groupId: nextGroupId };
  });
}

export function fitGroupsToMembers(
  groups: TopologyGroup[],
  nodes: TopologyNode[],
  targetGroupIds?: Set<string>,
): TopologyGroup[] {
  let changed = false;
  const next = groups.map((g) => {
    if (targetGroupIds && !targetGroupIds.has(g.id)) return g;
    const members = nodes.filter((n) => n.groupId === g.id);
    if (members.length === 0) return g;
    const bounds = computeGroupBoundsForNodes(members, {
      hasSubtitle: Boolean(g.subtitle?.trim()),
    });
    if (
      g.x === bounds.x &&
      g.y === bounds.y &&
      g.width === bounds.width &&
      g.height === bounds.height
    ) {
      return g;
    }
    changed = true;
    return { ...g, ...bounds };
  });
  return changed ? next : groups;
}

export function computeGroupBoundsForNodes(
  nodes: Pick<TopologyNode, "x" | "y">[],
  opts?: { hasSubtitle?: boolean },
): { x: number; y: number; width: number; height: number } {
  if (nodes.length === 0) {
    return { x: 48, y: 48, width: GROUP_MIN_WIDTH, height: GROUP_MIN_HEIGHT };
  }
  const padX = 28;
  const padTop = opts?.hasSubtitle ? 70 : 58;
  const padBottom = 26;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + NODE_WIDTH);
    maxY = Math.max(maxY, n.y + NODE_HEIGHT);
  }
  const rawW = maxX - minX + padX * 2;
  const rawH = maxY - minY + padTop + padBottom;
  const width = Math.max(GROUP_MIN_WIDTH, Math.round(rawW));
  const height = Math.max(GROUP_MIN_HEIGHT, Math.round(rawH));
  const extraW = width - rawW;
  const extraH = height - rawH;
  return {
    x: Math.round(minX - padX - extraW / 2),
    y: Math.round(minY - padTop - extraH / 2),
    width,
    height,
  };
}

export function computeMinGroupSizeForMembers(
  group: Pick<TopologyGroup, "x" | "y">,
  members: Pick<TopologyNode, "x" | "y">[],
): { minWidth: number; minHeight: number } {
  const padRight = 28;
  const padBottom = 26;
  let minWidth = GROUP_MIN_WIDTH;
  let minHeight = GROUP_MIN_HEIGHT;
  for (const m of members) {
    minWidth = Math.max(minWidth, Math.ceil(m.x + NODE_WIDTH + padRight - group.x));
    minHeight = Math.max(minHeight, Math.ceil(m.y + NODE_HEIGHT + padBottom - group.y));
  }
  return { minWidth, minHeight };
}

export function getNodesIntersectingRect(
  nodes: TopologyNode[],
  rect: { x: number; y: number; width: number; height: number },
): string[] {
  const rx1 = rect.x;
  const ry1 = rect.y;
  const rx2 = rect.x + rect.width;
  const ry2 = rect.y + rect.height;
  return nodes
    .filter((n) => {
      const nx1 = n.x;
      const ny1 = n.y;
      const nx2 = n.x + NODE_WIDTH;
      const ny2 = n.y + NODE_HEIGHT;
      return nx1 < rx2 && nx2 > rx1 && ny1 < ry2 && ny2 > ry1;
    })
    .map((n) => n.id);
}

export interface EdgeGeometryOptions {
  sourceAnchor?: TopologyEdgeAnchor | null;
  targetAnchor?: TopologyEdgeAnchor | null;
  controlOffset?: TopologyPointOffset | null;
  routing?: TopologyEdgeRouting;
}

export interface EdgeGeometry {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  baseMx: number;
  baseMy: number;
  cx: number;
  cy: number;
  midX: number;
  midY: number;
  d: string;
}

function defaultAnchorSidePair(
  source: Pick<TopologyNode, "x" | "y">,
  target: Pick<TopologyNode, "x" | "y">,
): { srcSide: TopologyAnchorSide; dstSide: TopologyAnchorSide } {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { srcSide: "right", dstSide: "left" }
      : { srcSide: "left", dstSide: "right" };
  }
  return dy >= 0
    ? { srcSide: "bottom", dstSide: "top" }
    : { srcSide: "top", dstSide: "bottom" };
}

export function computeEdgeGeometry(
  source: Pick<TopologyNode, "x" | "y">,
  target: Pick<TopologyNode, "x" | "y">,
  parallelIndex = 0,
  parallelCount = 1,
  options?: EdgeGeometryOptions,
): EdgeGeometry {
  const autoSides = defaultAnchorSidePair(source, target);
  const srcPt = resolveAnchorPoint(
    source,
    options?.sourceAnchor ?? { side: autoSides.srcSide, offset: 0.5 },
  );
  const dstPt = resolveAnchorPoint(
    target,
    options?.targetAnchor ?? { side: autoSides.dstSide, offset: 0.5 },
  );

  const sx = srcPt.x;
  const sy = srcPt.y;
  const tx = dstPt.x;
  const ty = dstPt.y;
  const baseMx = (sx + tx) / 2;
  const baseMy = (sy + ty) / 2;

  const segDx = tx - sx;
  const segDy = ty - sy;
  const len = Math.hypot(segDx, segDy) || 1;
  const perpX = -segDy / len;
  const perpY = segDx / len;
  const parallelOffset =
    parallelCount > 1 ? (parallelIndex - (parallelCount - 1) / 2) * 38 : 0;

  const hasCustomControl = Boolean(
    options?.controlOffset &&
      (Math.abs(options.controlOffset.dx) > 0.5 ||
        Math.abs(options.controlOffset.dy) > 0.5),
  );
  const routing: TopologyEdgeRouting = options?.routing ?? "curved";

  // Orthogonal (90-degree elbow) routing
  if (routing === "orthogonal") {
    const startHorizontal = srcPt.nx !== 0;
    const endHorizontal = dstPt.nx !== 0;
    const shiftX = (options?.controlOffset?.dx ?? 0) + (startHorizontal ? perpX * parallelOffset : 0);
    const shiftY = (options?.controlOffset?.dy ?? 0) + (!startHorizontal ? perpY * parallelOffset : 0);

    if (startHorizontal && endHorizontal) {
      const midLaneX = baseMx + shiftX;
      const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${midLaneX.toFixed(1)} ${sy.toFixed(1)} L ${midLaneX.toFixed(1)} ${ty.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`;
      return { sx, sy, tx, ty, baseMx, baseMy, cx: midLaneX, cy: baseMy, midX: midLaneX, midY: baseMy, d };
    }
    if (!startHorizontal && !endHorizontal) {
      const midLaneY = baseMy + shiftY;
      const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${sx.toFixed(1)} ${midLaneY.toFixed(1)} L ${tx.toFixed(1)} ${midLaneY.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`;
      return { sx, sy, tx, ty, baseMx, baseMy, cx: baseMx, cy: midLaneY, midX: baseMx, midY: midLaneY, d };
    }
    // Mixed horizontal/vertical L-shape with optional elbow nudge
    const elbowX = startHorizontal ? tx : sx;
    const elbowY = startHorizontal ? sy : ty;
    const cx = elbowX + (options?.controlOffset?.dx ?? 0);
    const cy = elbowY + (options?.controlOffset?.dy ?? 0);
    if (hasCustomControl) {
      const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${cx.toFixed(1)} ${cy.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`;
      return { sx, sy, tx, ty, baseMx, baseMy, cx, cy, midX: cx, midY: cy, d };
    }
    const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${elbowX.toFixed(1)} ${elbowY.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`;
    return {
      sx,
      sy,
      tx,
      ty,
      baseMx,
      baseMy,
      cx: elbowX,
      cy: elbowY,
      midX: (sx + elbowX + tx) / 3,
      midY: (sy + elbowY + ty) / 3,
      d,
    };
  }

  // Straight routing (bends smoothly if user dragged bend handle or parallel edges overlap)
  if (routing === "straight") {
    if (!hasCustomControl && parallelOffset === 0) {
      const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`;
      return { sx, sy, tx, ty, baseMx, baseMy, cx: baseMx, cy: baseMy, midX: baseMx, midY: baseMy, d };
    }
    const cx = baseMx + (options?.controlOffset?.dx ?? 0) + perpX * parallelOffset;
    const cy = baseMy + (options?.controlOffset?.dy ?? 0) + perpY * parallelOffset;
    const midX = 0.25 * sx + 0.5 * cx + 0.25 * tx;
    const midY = 0.25 * sy + 0.5 * cy + 0.25 * ty;
    const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
    return { sx, sy, tx, ty, baseMx, baseMy, cx, cy, midX, midY, d };
  }

  // Curved routing (default)
  if (hasCustomControl || parallelOffset !== 0) {
    const cx = baseMx + (options?.controlOffset?.dx ?? 0) + perpX * parallelOffset;
    const cy = baseMy + (options?.controlOffset?.dy ?? 0) + perpY * parallelOffset;
    const midX = 0.25 * sx + 0.5 * cx + 0.25 * tx;
    const midY = 0.25 * sy + 0.5 * cy + 0.25 * ty;
    const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
    return { sx, sy, tx, ty, baseMx, baseMy, cx, cy, midX, midY, d };
  }

  // Outward cubic Bezier when anchors are customized so arrows never clip through node boxes
  const hasCustomAnchors = Boolean(options?.sourceAnchor || options?.targetAnchor);
  if (hasCustomAnchors) {
    const pull = Math.max(40, Math.min(140, len * 0.35));
    const c1x = sx + srcPt.nx * pull;
    const c1y = sy + srcPt.ny * pull;
    const c2x = tx + dstPt.nx * pull;
    const c2y = ty + dstPt.ny * pull;
    const midX = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
    const midY = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ty;
    const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
    return { sx, sy, tx, ty, baseMx, baseMy, cx: (c1x + c2x) / 2, cy: (c1y + c2y) / 2, midX, midY, d };
  }

  const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${baseMx.toFixed(1)} ${baseMy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
  return { sx, sy, tx, ty, baseMx, baseMy, cx: baseMx, cy: baseMy, midX: baseMx, midY: baseMy, d };
}

export interface AutoRoutableEdgeInput {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  routing?: TopologyEdgeRouting;
}

/**
 * Picks optimal source/target sides normalized by card aspect ratio (216x76),
 * so diagonal layouts choose natural top/bottom vs left/right attachments.
 */
export function chooseOptimalSides(
  source: Pick<TopologyNode, "x" | "y">,
  target: Pick<TopologyNode, "x" | "y">,
): { srcSide: TopologyAnchorSide; dstSide: TopologyAnchorSide } {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const normX = Math.abs(dx) / (NODE_WIDTH * 0.85);
  const normY = Math.abs(dy) / (NODE_HEIGHT * 0.85);
  if (normX >= normY) {
    return dx >= 0
      ? { srcSide: "right", dstSide: "left" }
      : { srcSide: "left", dstSide: "right" };
  }
  return dy >= 0
    ? { srcSide: "bottom", dstSide: "top" }
    : { srcSide: "top", dstSide: "bottom" };
}

function spreadPortOffset(index: number, count: number): number {
  if (count <= 1) return 0.5;
  if (count === 2) return index === 0 ? 0.34 : 0.66;
  return 0.2 + (index / (count - 1)) * 0.6;
}

function pointHitsNodeBox(
  px: number,
  py: number,
  node: Pick<TopologyNode, "x" | "y">,
  margin = 16,
): boolean {
  return (
    px >= node.x - margin &&
    px <= node.x + NODE_WIDTH + margin &&
    py >= node.y - margin &&
    py <= node.y + NODE_HEIGHT + margin
  );
}

function countCurveObstacleHits(
  sampleAt: (t: number) => { x: number; y: number },
  obstacles: Pick<TopologyNode, "id" | "x" | "y">[],
): { hits: number; firstObstacle: Pick<TopologyNode, "id" | "x" | "y"> | null } {
  if (obstacles.length === 0) return { hits: 0, firstObstacle: null };
  let hits = 0;
  let firstObstacle: Pick<TopologyNode, "id" | "x" | "y"> | null = null;
  const ts = [0.14, 0.26, 0.38, 0.5, 0.62, 0.74, 0.86];
  for (const obs of obstacles) {
    for (const t of ts) {
      const pt = sampleAt(t);
      if (pointHitsNodeBox(pt.x, pt.y, obs, 16)) {
        hits += 1;
        if (!firstObstacle) firstObstacle = obs;
        break;
      }
    }
  }
  return { hits, firstObstacle };
}

function sampleQuad(
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  tx: number,
  ty: number,
  t: number,
): { x: number; y: number } {
  const mt = 1 - t;
  return {
    x: mt * mt * sx + 2 * mt * t * cx + t * t * tx,
    y: mt * mt * sy + 2 * mt * t * cy + t * t * ty,
  };
}

function sampleCubic(
  sx: number,
  sy: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  tx: number,
  ty: number,
  t: number,
): { x: number; y: number } {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * sx + 3 * mt2 * t * c1x + 3 * mt * t2 * c2x + t2 * t * tx,
    y: mt2 * mt * sy + 3 * mt2 * t * c1y + 3 * mt * t2 * c2y + t2 * t * ty,
  };
}

function samplePolyline(
  pts: { x: number; y: number }[],
  t: number,
): { x: number; y: number } {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return pts[0];
  let total = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segLens.push(l);
    total += l;
  }
  if (total === 0) return pts[0];
  let targetDist = t * total;
  for (let i = 0; i < segLens.length; i += 1) {
    if (targetDist <= segLens[i] || i === segLens.length - 1) {
      const ratio = segLens[i] > 0 ? targetDist / segLens[i] : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * ratio,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * ratio,
      };
    }
    targetDist -= segLens[i];
  }
  return pts[pts.length - 1];
}

/**
 * Smart automatic connection router:
 * 1. Picks natural side pair normalized by card aspect ratio.
 * 2. Spreads multiple connections evenly along each node side sorted by neighbor position.
 * 3. Fans parallel edges between the same node pair apart.
 * 4. Automatically detours around any intermediate node blocking the path.
 */
export function computeAllEdgeGeometries(
  edges: AutoRoutableEdgeInput[],
  nodes: Pick<TopologyNode, "id" | "x" | "y">[],
): Map<string, EdgeGeometry> {
  const result = new Map<string, EdgeGeometry>();
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  type ValidEdge = {
    input: AutoRoutableEdgeInput;
    source: Pick<TopologyNode, "id" | "x" | "y">;
    target: Pick<TopologyNode, "id" | "x" | "y">;
    srcSide: TopologyAnchorSide;
    dstSide: TopologyAnchorSide;
    pairKey: string;
  };

  const valid: ValidEdge[] = [];
  for (const input of edges) {
    const source = nodeById.get(input.sourceNodeId);
    const target = nodeById.get(input.targetNodeId);
    if (!source || !target || source.id === target.id) continue;
    const { srcSide, dstSide } = chooseOptimalSides(source, target);
    const pairKey = [source.id, target.id].sort().join("::");
    valid.push({ input, source, target, srcSide, dstSide, pairKey });
  }

  // Pass 2: Spread endpoints sharing the same (nodeId, side) sorted by opposite node axis
  type PortEntry = { edgeId: string; isSource: boolean; sortKey: number };
  const buckets = new Map<string, PortEntry[]>();
  const addToBucket = (
    nodeId: string,
    side: TopologyAnchorSide,
    edgeId: string,
    isSource: boolean,
    other: Pick<TopologyNode, "x" | "y">,
  ) => {
    const key = `${nodeId}:${side}`;
    const list = buckets.get(key) ?? [];
    const sortKey =
      side === "top" || side === "bottom"
        ? other.x + NODE_WIDTH / 2
        : other.y + NODE_HEIGHT / 2;
    list.push({ edgeId, isSource, sortKey });
    buckets.set(key, list);
  };

  for (const ve of valid) {
    addToBucket(ve.source.id, ve.srcSide, ve.input.id, true, ve.target);
    addToBucket(ve.target.id, ve.dstSide, ve.input.id, false, ve.source);
  }

  const srcOffsets = new Map<string, number>();
  const dstOffsets = new Map<string, number>();
  for (const list of buckets.values()) {
    list.sort((a, b) =>
      a.sortKey !== b.sortKey
        ? a.sortKey - b.sortKey
        : a.edgeId.localeCompare(b.edgeId),
    );
    list.forEach((entry, idx) => {
      const off = spreadPortOffset(idx, list.length);
      if (entry.isSource) srcOffsets.set(entry.edgeId, off);
      else dstOffsets.set(entry.edgeId, off);
    });
  }

  // Track parallel edge indices per unordered pair
  const pairCounts = new Map<string, number>();
  for (const ve of valid) {
    pairCounts.set(ve.pairKey, (pairCounts.get(ve.pairKey) ?? 0) + 1);
  }
  const pairIndices = new Map<string, number>();

  // Pass 3: Compute clean curves with automatic obstacle avoidance (fast path for dense graphs)
  const isDenseGraph = edges.length > 60 || nodes.length > 40;
  const detourMags = [88, 152, 224, 304, 390];

  for (const ve of valid) {
    const pIdx = pairIndices.get(ve.pairKey) ?? 0;
    pairIndices.set(ve.pairKey, pIdx + 1);
    const pTotal = pairCounts.get(ve.pairKey) ?? 1;

    const srcPt = resolveAnchorPoint(ve.source, {
      side: ve.srcSide,
      offset: srcOffsets.get(ve.input.id) ?? 0.5,
    });
    const dstPt = resolveAnchorPoint(ve.target, {
      side: ve.dstSide,
      offset: dstOffsets.get(ve.input.id) ?? 0.5,
    });

    const sx = srcPt.x;
    const sy = srcPt.y;
    const tx = dstPt.x;
    const ty = dstPt.y;
    const baseMx = (sx + tx) / 2;
    const baseMy = (sy + ty) / 2;
    const dx = tx - sx;
    const dy = ty - sy;
    const len = Math.hypot(dx, dy) || 1;
    // Canonical normal pointing in a consistent direction for the unordered pair (minId -> maxId)
    const minId = ve.source.id < ve.target.id ? ve.source.id : ve.target.id;
    const isForward = ve.source.id === minId;
    const cdx = isForward ? dx : -dx;
    const cdy = isForward ? dy : -dy;
    const perpX = -cdy / len;
    const perpY = cdx / len;
    // Align curve bow direction with the spread port side so parallel edges bow apart () instead of crossing ><
    const pairMidX = (ve.source.x + ve.target.x) / 2 + NODE_WIDTH / 2;
    const pairMidY = (ve.source.y + ve.target.y) / 2 + NODE_HEIGHT / 2;
    const portSideSign =
      (baseMx - pairMidX) * perpX + (baseMy - pairMidY) * perpY >= 0 ? 1 : -1;
    const parallelMag =
      pTotal > 1 ? Math.abs(pIdx - (pTotal - 1) / 2) * 52 : 0;
    const parallelOffset =
      pTotal > 1
        ? (baseMx === pairMidX && baseMy === pairMidY
            ? (pIdx - (pTotal - 1) / 2) * 52
            : portSideSign * parallelMag)
        : 0;

    const routing: TopologyEdgeRouting = ve.input.routing ?? "curved";

    // Fast dense-graph path: avoids O(E * N * 70) obstacle detours on 130+ node / 300+ edge maps.
    if (isDenseGraph) {
      if (routing === "straight" && parallelOffset === 0) {
        result.set(ve.input.id, {
          sx,
          sy,
          tx,
          ty,
          baseMx,
          baseMy,
          cx: baseMx,
          cy: baseMy,
          midX: baseMx,
          midY: baseMy,
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`,
        });
      } else if (routing === "orthogonal") {
        const horiz = srcPt.nx !== 0;
        const pts = horiz
          ? [
              { x: sx, y: sy },
              { x: baseMx + parallelOffset, y: sy },
              { x: baseMx + parallelOffset, y: ty },
              { x: tx, y: ty },
            ]
          : [
              { x: sx, y: sy },
              { x: sx, y: baseMy + parallelOffset },
              { x: tx, y: baseMy + parallelOffset },
              { x: tx, y: ty },
            ];
        const mid = samplePolyline(pts, 0.5);
        result.set(ve.input.id, {
          sx,
          sy,
          tx,
          ty,
          baseMx,
          baseMy,
          cx: mid.x,
          cy: mid.y,
          midX: mid.x,
          midY: mid.y,
          d: pts
            .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
            .join(" "),
        });
      } else if (parallelOffset === 0) {
        const pull = Math.max(32, Math.min(110, len * 0.32));
        const c1x = sx + srcPt.nx * pull;
        const c1y = sy + srcPt.ny * pull;
        const c2x = tx + dstPt.nx * pull;
        const c2y = ty + dstPt.ny * pull;
        const mid = sampleCubic(sx, sy, c1x, c1y, c2x, c2y, tx, ty, 0.5);
        result.set(ve.input.id, {
          sx,
          sy,
          tx,
          ty,
          baseMx,
          baseMy,
          cx: (c1x + c2x) / 2,
          cy: (c1y + c2y) / 2,
          midX: mid.x,
          midY: mid.y,
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`,
        });
      } else {
        const cx = baseMx + perpX * parallelOffset;
        const cy = baseMy + perpY * parallelOffset;
        const mid = sampleQuad(sx, sy, cx, cy, tx, ty, 0.5);
        result.set(ve.input.id, {
          sx,
          sy,
          tx,
          ty,
          baseMx,
          baseMy,
          cx,
          cy,
          midX: mid.x,
          midY: mid.y,
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`,
        });
      }
      continue;
    }

    const obstacles = nodes.filter(
      (n) => n.id !== ve.source.id && n.id !== ve.target.id,
    );

    if (routing === "straight") {
      if (parallelOffset === 0) {
        const hitInfo = countCurveObstacleHits(
          (t) => ({ x: sx + dx * t, y: sy + dy * t }),
          obstacles,
        );
        if (hitInfo.hits === 0) {
          result.set(ve.input.id, {
            sx,
            sy,
            tx,
            ty,
            baseMx,
            baseMy,
            cx: baseMx,
            cy: baseMy,
            midX: baseMx,
            midY: baseMy,
            d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`,
          });
          continue;
        }
      } else {
        const cx = baseMx + perpX * parallelOffset;
        const cy = baseMy + perpY * parallelOffset;
        const hitInfo = countCurveObstacleHits(
          (t) => sampleQuad(sx, sy, cx, cy, tx, ty, t),
          obstacles,
        );
        if (hitInfo.hits === 0) {
          const mid = sampleQuad(sx, sy, cx, cy, tx, ty, 0.5);
          result.set(ve.input.id, {
            sx,
            sy,
            tx,
            ty,
            baseMx,
            baseMy,
            cx,
            cy,
            midX: mid.x,
            midY: mid.y,
            d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`,
          });
          continue;
        }
      }
      // Fall through to smart quadratic detour below if straight line is blocked.
    }

    if (routing === "orthogonal") {
      const horiz = srcPt.nx !== 0;
      const makePts = (shift: number): { x: number; y: number }[] =>
        horiz
          ? [
              { x: sx, y: sy },
              { x: baseMx + shift, y: sy },
              { x: baseMx + shift, y: ty },
              { x: tx, y: ty },
            ]
          : [
              { x: sx, y: sy },
              { x: sx, y: baseMy + shift },
              { x: tx, y: baseMy + shift },
              { x: tx, y: ty },
            ];
      const basePts = makePts(parallelOffset);
      const baseHits = countCurveObstacleHits(
        (t) => samplePolyline(basePts, t),
        obstacles,
      );
      let chosenPts = basePts;
      if (baseHits.hits > 0 && baseHits.firstObstacle) {
        const obs = baseHits.firstObstacle;
        const preferred = horiz
          ? obs.x + NODE_WIDTH / 2 >= baseMx
            ? -1
            : 1
          : obs.y + NODE_HEIGHT / 2 >= baseMy
            ? -1
            : 1;
        let bestHits = baseHits.hits;
        for (const mag of detourMags) {
          for (const sign of [preferred, -preferred]) {
            const candPts = makePts(sign * mag);
            const info = countCurveObstacleHits(
              (t) => samplePolyline(candPts, t),
              obstacles,
            );
            if (info.hits === 0) {
              chosenPts = candPts;
              bestHits = 0;
              break;
            }
            if (info.hits < bestHits) {
              bestHits = info.hits;
              chosenPts = candPts;
            }
          }
          if (bestHits === 0) break;
        }
      }
      const mid = samplePolyline(chosenPts, 0.5);
      const d = chosenPts
        .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(" ");
      result.set(ve.input.id, {
        sx,
        sy,
        tx,
        ty,
        baseMx,
        baseMy,
        cx: mid.x,
        cy: mid.y,
        midX: mid.x,
        midY: mid.y,
        d,
      });
      continue;
    }

    // Default curved mode: outward cubic Bezier S-curve (or parallel quadratic fan)
    if (parallelOffset === 0 && routing === "curved") {
      const pull = Math.max(36, Math.min(120, len * 0.35));
      const c1x = sx + srcPt.nx * pull;
      const c1y = sy + srcPt.ny * pull;
      const c2x = tx + dstPt.nx * pull;
      const c2y = ty + dstPt.ny * pull;
      const hitInfo = countCurveObstacleHits(
        (t) => sampleCubic(sx, sy, c1x, c1y, c2x, c2y, tx, ty, t),
        obstacles,
      );
      if (hitInfo.hits === 0) {
        const mid = sampleCubic(sx, sy, c1x, c1y, c2x, c2y, tx, ty, 0.5);
        result.set(ve.input.id, {
          sx,
          sy,
          tx,
          ty,
          baseMx,
          baseMy,
          cx: (c1x + c2x) / 2,
          cy: (c1y + c2y) / 2,
          midX: mid.x,
          midY: mid.y,
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`,
        });
        continue;
      }
    }

    // Parallel curve or obstacle detour (quadratic Bezier around blocking node)
    const initCx = baseMx + perpX * parallelOffset;
    const initCy = baseMy + perpY * parallelOffset;
    const initHits = countCurveObstacleHits(
      (t) => sampleQuad(sx, sy, initCx, initCy, tx, ty, t),
      obstacles,
    );
    let chosenCx = initCx;
    let chosenCy = initCy;

    if (initHits.hits > 0 && initHits.firstObstacle) {
      const obs = initHits.firstObstacle;
      const obsRel =
        (obs.x + NODE_WIDTH / 2 - baseMx) * perpX +
        (obs.y + NODE_HEIGHT / 2 - baseMy) * perpY;
      // Bend away from the obstacle's center side relative to the chord
      const preferred = obsRel >= 0 ? -1 : 1;
      let bestHits = initHits.hits;
      for (const mag of detourMags) {
        for (const sign of [preferred, -preferred]) {
          const cx = baseMx + perpX * (parallelOffset + sign * mag);
          const cy = baseMy + perpY * (parallelOffset + sign * mag);
          const info = countCurveObstacleHits(
            (t) => sampleQuad(sx, sy, cx, cy, tx, ty, t),
            obstacles,
          );
          if (info.hits === 0) {
            chosenCx = cx;
            chosenCy = cy;
            bestHits = 0;
            break;
          }
          if (info.hits < bestHits) {
            bestHits = info.hits;
            chosenCx = cx;
            chosenCy = cy;
          }
        }
        if (bestHits === 0) break;
      }
    }

    const mid = sampleQuad(sx, sy, chosenCx, chosenCy, tx, ty, 0.5);
    result.set(ve.input.id, {
      sx,
      sy,
      tx,
      ty,
      baseMx,
      baseMy,
      cx: chosenCx,
      cy: chosenCy,
      midX: mid.x,
      midY: mid.y,
      d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${chosenCx.toFixed(1)} ${chosenCy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`,
    });
  }

  return result;
}

export interface AutoRouteEdge {
  id: string;
  kind: "proxyJump" | "portForward";
  sourceNodeId: string;
  targetNodeId: string;
  label: string;
  active: boolean;
}

function isLoopbackHost(raw: string): boolean {
  const lower = raw.trim().toLowerCase();
  return !lower || lower === "127.0.0.1" || lower === "localhost" || lower === "::1";
}

export function computeAutoRouteOverlays(
  nodes: TopologyNode[],
  hosts: HostEntry[],
  portForwardingRules: PortForwardingRule[],
): AutoRouteEdge[] {
  const hostById = new Map(hosts.map((h) => [h.id, h]));
  const nodeByHostId = new Map<string, TopologyNode>();
  const nodeByAlias = new Map<string, TopologyNode>();
  const nodeByHostname = new Map<string, TopologyNode>();

  for (const node of nodes) {
    if (node.kind !== "machine" || !node.hostId) continue;
    nodeByHostId.set(node.hostId, node);
    const host = hostById.get(node.hostId);
    if (!host) continue;
    if (host.alias) nodeByAlias.set(host.alias.toLowerCase(), node);
    if (host.hostname) nodeByHostname.set(host.hostname.toLowerCase(), node);
  }

  const out: AutoRouteEdge[] = [];
  const seenKeys = new Set<string>();

  for (const targetNode of nodes) {
    if (targetNode.kind !== "machine" || !targetNode.hostId) continue;
    const host = hostById.get(targetNode.hostId);
    const rawJump = host?.jumpHostId?.trim();
    if (!rawJump || rawJump.toLowerCase() === "none") continue;
    const tokens = rawJump
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.toLowerCase() !== "none");

    for (const token of tokens) {
      const sourceNode =
        nodeByHostId.get(token) ??
        nodeByAlias.get(token.toLowerCase()) ??
        nodeByHostname.get(token.toLowerCase());
      if (!sourceNode || sourceNode.id === targetNode.id) continue;
      const key = `jump:${sourceNode.id}->${targetNode.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      out.push({
        id: `auto:${key}`,
        kind: "proxyJump",
        sourceNodeId: sourceNode.id,
        targetNodeId: targetNode.id,
        label: "SSH Jump",
        active: true,
      });
    }
  }

  for (const rule of portForwardingRules) {
    if (rule.mode === "dynamic") continue;
    const sourceNode = nodeByHostId.get(rule.machineId);
    if (!sourceNode) continue;
    if (isLoopbackHost(rule.targetHost)) continue;
    const targetNode = nodeByHostname.get(rule.targetHost.trim().toLowerCase());
    if (!targetNode || targetNode.id === sourceNode.id) continue;
    const key = `pf:${rule.id}:${sourceNode.id}->${targetNode.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    out.push({
      id: `auto:${key}`,
      kind: "portForward",
      sourceNodeId: sourceNode.id,
      targetNodeId: targetNode.id,
      label: `PF :${rule.localPort} → :${rule.targetPort}`,
      active: rule.status === "running",
    });
  }

  return out;
}

function computeJumpDepth(
  hostId: string | null | undefined,
  hostById: Map<string, HostEntry>,
  visiting = new Set<string>(),
): number {
  if (!hostId || visiting.has(hostId)) return 0;
  const host = hostById.get(hostId);
  const rawJump = host?.jumpHostId?.trim();
  if (!rawJump || rawJump.toLowerCase() === "none") return 0;
  visiting.add(hostId);
  const tokens = rawJump
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.toLowerCase() !== "none");
  let maxParent = 0;
  for (const token of tokens) {
    const parent =
      hostById.get(token) ??
      Array.from(hostById.values()).find((h) => h.alias === token);
    if (parent) {
      maxParent = Math.max(
        maxParent,
        computeJumpDepth(parent.id, hostById, visiting) + 1,
      );
    }
  }
  visiting.delete(hostId);
  return maxParent;
}

function nodeRoleTier(node: TopologyNode): number {
  if (node.kind === "external" || node.role === "external" || node.env === "external") {
    return 5;
  }
  switch (node.role) {
    case "proxy":
    case "vpn":
      return 0;
    case "fe":
      return 1;
    case "be":
      return 2;
    case "worker":
    case "infra":
      return 3;
    case "db":
    case "cache":
    case "mq":
    case "storage":
    case "monitor":
      return 4;
    default:
      break;
  }
  if (node.kind === "service") {
    switch (node.serviceIcon) {
      case "internet":
      case "firewall":
      case "gateway":
      case "loadBalancer":
        return 0;
      case "database":
      case "cache":
      case "storage":
        return 4;
      default:
        return 2;
    }
  }
  return 2;
}

function groupMacroColumn(group: TopologyGroup, members: TopologyNode[]): number {
  const title = group.title || "";
  const externalCount = members.filter((m) => isExternalNode(m)).length;
  if (
    group.kind === "external" ||
    /external/i.test(title) ||
    (members.length > 0 && externalCount > members.length / 2)
  ) {
    return 3;
  }
  const dbCount = members.filter(
    (m) => m.role === "db" || m.role === "storage",
  ).length;
  if (
    /\b(db|database|mongo|postgres|pg|mysql|mariadb|redis|replica)\b/i.test(title) ||
    (members.length > 0 && dbCount > members.length / 2)
  ) {
    return 2;
  }
  const infraCount = members.filter(
    (m) =>
      m.role === "infra" ||
      m.role === "monitor" ||
      m.role === "vpn" ||
      m.role === "mq" ||
      m.role === "cache",
  ).length;
  if (
    group.kind === "cross-vps" ||
    /\b(cross|infra|monitor|vpn|shared|gateway)\b/i.test(title) ||
    (members.length > 0 && infraCount > members.length / 2)
  ) {
    return 1;
  }
  return 0;
}

export function autoArrangeTopology(
  diagram: TopologyDiagram,
  hosts: HostEntry[],
): TopologyDiagram {
  const hostById = new Map(hosts.map((h) => [h.id, h]));
  const gapX = 32;
  const gapY = 24;
  const groupPadX = 24;
  const groupPadBottom = 24;
  const groupGapX = 72;
  const groupGapY = 48;
  const startX = 48;
  const startY = 48;

  const nextNodesMap = new Map<string, TopologyNode>(
    diagram.nodes.map((n) => [n.id, { ...n }]),
  );

  type LaidOutCluster = {
    group: TopologyGroup;
    col: number;
    width: number;
    height: number;
    relPositions: { id: string; rx: number; ry: number }[];
  };

  const laidOutClusters: LaidOutCluster[] = diagram.groups.map((group) => {
    const members = diagram.nodes
      .filter((n) => n.groupId === group.id)
      .slice()
      .sort((a, b) => {
        const ta = nodeRoleTier(a);
        const tb = nodeRoleTier(b);
        if (ta !== tb) return ta - tb;
        return a.label.localeCompare(b.label);
      });
    const headerPad = group.subtitle?.trim() ? 70 : 56;
    const relPositions: { id: string; rx: number; ry: number }[] = [];

    let innerW = NODE_WIDTH;
    let innerH = NODE_HEIGHT;

    if (members.length === 0) {
      return {
        group,
        col: groupMacroColumn(group, members),
        width: Math.max(GROUP_MIN_WIDTH, group.width || 320),
        height: Math.max(GROUP_MIN_HEIGHT, group.height || 192),
        relPositions,
      };
    }

    if (members.length > LARGE_CLUSTER_GRID_THRESHOLD) {
      // Compact multi-column grid for large clusters (> 20 nodes) so it doesn't stretch vertically.
      const cols = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(members.length * 1.15))));
      const rows = Math.ceil(members.length / cols);
      innerW = cols * NODE_WIDTH + Math.max(0, cols - 1) * gapX;
      innerH = rows * NODE_HEIGHT + Math.max(0, rows - 1) * gapY;
      members.forEach((m, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        relPositions.push({
          id: m.id,
          rx: groupPadX + c * (NODE_WIDTH + gapX),
          ry: headerPad + r * (NODE_HEIGHT + gapY),
        });
      });
    } else {
      const tierBuckets = new Map<number, TopologyNode[]>();
      for (const m of members) {
        const t = nodeRoleTier(m);
        const list = tierBuckets.get(t) ?? [];
        list.push(m);
        tierBuckets.set(t, list);
      }

      if (tierBuckets.size >= 2) {
        // Tier columns left-to-right: Proxy/VPN -> FE -> BE -> Worker -> DB/Cache/MQ/Monitor -> External
        const sortedTiers = Array.from(tierBuckets.keys()).sort((a, b) => a - b);
        const maxRowsPerSubCol = 5;
        let subColCursor = 0;
        let maxRowsUsed = 1;
        for (const t of sortedTiers) {
          const list = tierBuckets.get(t)!;
          const subCols = Math.ceil(list.length / maxRowsPerSubCol);
          list.forEach((m, idx) => {
            const sc = Math.floor(idx / maxRowsPerSubCol);
            const r = idx % maxRowsPerSubCol;
            relPositions.push({
              id: m.id,
              rx: groupPadX + (subColCursor + sc) * (NODE_WIDTH + gapX),
              ry: headerPad + r * (NODE_HEIGHT + gapY),
            });
            maxRowsUsed = Math.max(maxRowsUsed, r + 1);
          });
          subColCursor += subCols;
        }
        innerW =
          subColCursor * NODE_WIDTH + Math.max(0, subColCursor - 1) * gapX;
        innerH =
          maxRowsUsed * NODE_HEIGHT + Math.max(0, maxRowsUsed - 1) * gapY;
      } else {
        // Legacy homogeneous cluster: neat 1–2 column grid
        const cols = members.length <= 1 ? 1 : 2;
        const rows = Math.max(1, Math.ceil(members.length / cols));
        innerW = cols * NODE_WIDTH + Math.max(0, cols - 1) * gapX;
        innerH = rows * NODE_HEIGHT + Math.max(0, rows - 1) * gapY;
        members.forEach((m, idx) => {
          const c = idx % cols;
          const r = Math.floor(idx / cols);
          relPositions.push({
            id: m.id,
            rx: groupPadX + c * (NODE_WIDTH + gapX),
            ry: headerPad + r * (NODE_HEIGHT + gapY),
          });
        });
      }
    }

    const width = Math.max(
      GROUP_MIN_WIDTH,
      snapToGrid(groupPadX * 2 + innerW),
    );
    const height = Math.max(
      GROUP_MIN_HEIGHT,
      snapToGrid(headerPad + groupPadBottom + innerH),
    );

    return {
      group,
      col: groupMacroColumn(group, members),
      width,
      height,
      relPositions,
    };
  });

  // Group clusters into macro columns: 0 Primary VPS -> 1 Cross-VPS Infra -> 2 DB Cluster -> 3 EXTERNAL
  const macroColumns = new Map<number, LaidOutCluster[]>();
  for (const lc of laidOutClusters) {
    const list = macroColumns.get(lc.col) ?? [];
    list.push(lc);
    macroColumns.set(lc.col, list);
  }
  const sortedMacroCols = Array.from(macroColumns.keys()).sort((a, b) => a - b);

  const nextGroups: TopologyGroup[] = [];
  const nextGroupById = new Map<string, TopologyGroup>();
  let cursorX = startX;
  let maxGroupBottom = startY;

  for (const mc of sortedMacroCols) {
    const list = macroColumns.get(mc)!;
    const colWidth = Math.max(...list.map((c) => c.width));
    let cursorY = startY;
    for (const lc of list) {
      const gx = snapToGrid(cursorX);
      const gy = snapToGrid(cursorY);
      for (const rp of lc.relPositions) {
        const updated = nextNodesMap.get(rp.id);
        if (updated) {
          updated.x = snapToGrid(gx + rp.rx);
          updated.y = snapToGrid(gy + rp.ry);
        }
      }
      const nextG: TopologyGroup = {
        ...lc.group,
        x: gx,
        y: gy,
        width: lc.width,
        height: lc.height,
      };
      nextGroupById.set(nextG.id, nextG);
      cursorY = gy + lc.height + groupGapY;
      maxGroupBottom = Math.max(maxGroupBottom, gy + lc.height);
    }
    cursorX = snapToGrid(cursorX + colWidth + groupGapX);
  }

  for (const g of diagram.groups) {
    const updated = nextGroupById.get(g.id);
    if (updated) nextGroups.push(updated);
  }

  const groupIdSet = new Set(diagram.groups.map((g) => g.id));
  const ungrouped = diagram.nodes
    .filter((n) => !n.groupId || !groupIdSet.has(n.groupId))
    .sort((a, b) => {
      const da = a.kind === "machine" ? computeJumpDepth(a.hostId, hostById) : nodeRoleTier(a);
      const db = b.kind === "machine" ? computeJumpDepth(b.hostId, hostById) : nodeRoleTier(b);
      if (da !== db) return da - db;
      return a.label.localeCompare(b.label);
    });

  const ungroupedY =
    nextGroups.length > 0 ? snapToGrid(maxGroupBottom + 64) : snapToGrid(startY);
  const ungroupedCols = Math.max(
    1,
    Math.min(5, Math.ceil(Math.sqrt(ungrouped.length || 1))),
  );

  ungrouped.forEach((node, idx) => {
    const col = idx % ungroupedCols;
    const row = Math.floor(idx / ungroupedCols);
    const updated = nextNodesMap.get(node.id);
    if (updated) {
      updated.groupId = null;
      updated.x = snapToGrid(startX + col * (NODE_WIDTH + gapX));
      updated.y = snapToGrid(ungroupedY + row * (NODE_HEIGHT + gapY));
    }
  });

  return {
    ...diagram,
    groups: nextGroups,
    nodes: diagram.nodes.map((n) => nextNodesMap.get(n.id) ?? n),
  };
}

export function buildTopologyExportBundle(
  diagram: TopologyDiagram,
  hosts: HostEntry[],
): TopologyExportBundle {
  const hostById = new Map(hosts.map((h) => [h.id, h]));
  const seenHostIds = new Set<string>();
  const hostRefs: TopologyExportHostRef[] = [];

  const pushHostRef = (hostId?: string | null) => {
    if (!hostId || seenHostIds.has(hostId)) return;
    const host = hostById.get(hostId);
    if (!host) return;
    seenHostIds.add(host.id);
    hostRefs.push({
      id: host.id,
      alias: host.alias,
      hostname: host.hostname,
      user: host.user,
      port: host.port,
      group: host.group,
    });
  };

  for (const g of diagram.groups) {
    pushHostRef(g.hostId);
  }
  for (const node of diagram.nodes) {
    pushHostRef(node.hostId);
  }

  return {
    type: "ssh-box/topology",
    version: 1,
    exportedAt: Math.floor(Date.now() / 1000),
    diagram: {
      ...diagram,
      tags: diagram.tags ? [...diagram.tags] : undefined,
      nodes: diagram.nodes.map((n) => ({
        ...n,
        ports: n.ports ? [...n.ports] : undefined,
        domains: n.domains ? [...n.domains] : undefined,
        metadata: n.metadata ? cloneMetadata(n.metadata) : undefined,
      })),
      groups: diagram.groups.map((g) => ({ ...g })),
      edges: diagram.edges.map((e) => ({
        ...e,
        evidence: e.evidence ? [...e.evidence] : undefined,
        sourceAnchor: e.sourceAnchor ? { ...e.sourceAnchor } : null,
        targetAnchor: e.targetAnchor ? { ...e.targetAnchor } : null,
        controlOffset: e.controlOffset ? { ...e.controlOffset } : null,
      })),
    },
    hostRefs,
  };
}

const SECRET_META_KEY_RE =
  /^(?:password|passwd|pwd|secret|token|access_token|auth_token|api_key|apikey|private_key|ssh_key|credential|credentials)$/i;

function cloneMetadata(
  meta: Record<string, TopologyMetadataValue>,
): Record<string, TopologyMetadataValue> {
  const out: Record<string, TopologyMetadataValue> = {};
  for (const [k, v] of Object.entries(meta)) {
    out[k] = Array.isArray(v) ? [...v] : v;
  }
  return out;
}

function sanitizeStringArray(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizePortArray(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<number>();
  const cleaned: number[] = [];
  for (const item of raw) {
    const num = Number(item);
    if (Number.isInteger(num) && num > 0 && num <= 65535 && !seen.has(num)) {
      seen.add(num);
      cleaned.push(num);
    }
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeMetadata(
  raw: unknown,
): Record<string, TopologyMetadataValue> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, TopologyMetadataValue> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const k = key.trim();
    if (!k || SECRET_META_KEY_RE.test(k)) continue;
    if (typeof value === "string") {
      if (value.trim()) out[k] = value;
    } else if (Array.isArray(value)) {
      const list = value
        .filter((item): item is string => typeof item === "string")
        .map((s) => s.trim())
        .filter(Boolean);
      if (list.length > 0) out[k] = list;
    } else if (typeof value === "number" || typeof value === "boolean") {
      out[k] = String(value);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function asValidNodeKind(raw: unknown): TopologyNodeKind {
  if (
    raw === "service" ||
    raw === "process" ||
    raw === "external" ||
    raw === "machine"
  ) {
    return raw;
  }
  return "machine";
}

function asValidNodeRole(raw: unknown): TopologyNodeRole | undefined {
  if (typeof raw !== "string") return undefined;
  return TOPOLOGY_ROLE_OPTIONS.includes(raw as TopologyNodeRole)
    ? (raw as TopologyNodeRole)
    : undefined;
}

function asValidNodeEnv(raw: unknown): TopologyNodeEnv | undefined {
  if (typeof raw !== "string") return undefined;
  return TOPOLOGY_ENV_OPTIONS.includes(raw as TopologyNodeEnv)
    ? (raw as TopologyNodeEnv)
    : undefined;
}

function asValidGroupKind(raw: unknown): TopologyGroupKind | undefined {
  if (typeof raw !== "string") return undefined;
  return TOPOLOGY_GROUP_KINDS.includes(raw as TopologyGroupKind)
    ? (raw as TopologyGroupKind)
    : undefined;
}

function asValidGroupBorderStyle(
  raw: unknown,
): TopologyGroupBorderStyle | undefined {
  return raw === "solid" || raw === "dashed" ? raw : undefined;
}

function asOptionalText(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  return raw.trim().length > 0 ? raw : undefined;
}

function asValidDirection(raw: unknown): TopologyEdgeDirection {
  return raw === "both" || raw === "none" ? raw : "forward";
}

function asValidStyle(raw: unknown): TopologyEdgeStyle {
  return raw === "dashed" ? "dashed" : "solid";
}

function asValidRouting(raw: unknown): TopologyEdgeRouting {
  return raw === "straight" || raw === "orthogonal" ? raw : "curved";
}

function sanitizeAnchor(raw: unknown): TopologyEdgeAnchor | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as { side?: unknown; offset?: unknown };
  const side = candidate.side;
  if (side !== "top" && side !== "right" && side !== "bottom" && side !== "left") {
    return null;
  }
  return {
    side,
    offset: clampAnchorOffset(Number(candidate.offset)),
  };
}

function sanitizePointOffset(raw: unknown): TopologyPointOffset | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as { dx?: unknown; dy?: unknown };
  if (!Number.isFinite(candidate.dx) || !Number.isFinite(candidate.dy)) {
    return null;
  }
  return { dx: Number(candidate.dx), dy: Number(candidate.dy) };
}

export interface UpsertConnectionResult {
  edges: TopologyEdge[];
  edgeId: string | null;
  action: "created" | "upgradedToBoth" | "exists" | "ignored";
}

/**
 * Enforces at most 1 custom connection per unordered pair of nodes.
 * - Same direction already exists -> keeps existing edge (no duplicate).
 * - Reverse direction already exists -> upgrades it to bidirectional (`both`).
 * - Self-loop -> ignored.
 */
export function upsertConnectionBetweenNodes(
  edges: TopologyEdge[],
  sourceNodeId: string,
  targetNodeId: string,
  createEdge: () => TopologyEdge,
): UpsertConnectionResult {
  if (!sourceNodeId || !targetNodeId || sourceNodeId === targetNodeId) {
    return { edges, edgeId: null, action: "ignored" };
  }
  const existingIdx = edges.findIndex(
    (e) =>
      (e.sourceNodeId === sourceNodeId && e.targetNodeId === targetNodeId) ||
      (e.sourceNodeId === targetNodeId && e.targetNodeId === sourceNodeId),
  );
  if (existingIdx >= 0) {
    const existing = edges[existingIdx];
    const isReverse =
      existing.sourceNodeId === targetNodeId &&
      existing.targetNodeId === sourceNodeId;
    if (isReverse && existing.direction !== "both") {
      const next = edges.map((e, i) =>
        i === existingIdx ? { ...e, direction: "both" as const } : e,
      );
      return { edges: next, edgeId: existing.id, action: "upgradedToBoth" };
    }
    return { edges, edgeId: existing.id, action: "exists" };
  }
  const created = createEdge();
  return { edges: [...edges, created], edgeId: created.id, action: "created" };
}

function normalizeSingleDiagram(
  src: Partial<TopologyDiagram>,
  hostRefs: TopologyExportHostRef[],
  localHosts: HostEntry[],
  indexSuffix = "",
): TopologyDiagram {
  if (
    !Array.isArray(src.nodes) ||
    !Array.isArray(src.groups) ||
    !Array.isArray(src.edges)
  ) {
    throw new Error("Topology diagram is missing nodes, groups, or edges");
  }

  const refById = new Map<string, TopologyExportHostRef>();
  for (const r of hostRefs) {
    if (r && typeof r.id === "string") {
      refById.set(r.id, r);
    }
  }

  const hostById = new Map(localHosts.map((h) => [h.id, h]));
  const hostByAlias = new Map<string, HostEntry>();
  const hostByEndpoint = new Map<string, HostEntry>();
  for (const h of localHosts) {
    if (h.alias) hostByAlias.set(h.alias.trim().toLowerCase(), h);
    const ep = `${h.user}@${h.hostname}:${h.port}`.toLowerCase();
    hostByEndpoint.set(ep, h);
  }

  const resolveHost = (
    hostId: string | null | undefined,
    labelHint?: string,
  ): HostEntry | undefined => {
    const ref = hostId ? refById.get(hostId) : undefined;
    let matched: HostEntry | undefined;
    if (hostId) matched = hostById.get(hostId);
    if (!matched && ref?.alias) {
      matched = hostByAlias.get(ref.alias.trim().toLowerCase());
    }
    if (!matched && typeof labelHint === "string" && labelHint.trim()) {
      matched = hostByAlias.get(labelHint.trim().toLowerCase());
    }
    if (!matched && ref) {
      const ep = `${ref.user}@${ref.hostname}:${ref.port}`.toLowerCase();
      matched = hostByEndpoint.get(ep);
    }
    return matched;
  };

  const now = Math.floor(Date.now() / 1000);
  const rand = Math.random().toString(36).slice(2, 8);
  const groupIds = new Set<string>();

  const groups: TopologyGroup[] = src.groups.map((g, idx) => {
    const id = typeof g.id === "string" && g.id.trim() ? g.id : `grp-${idx}`;
    groupIds.add(id);
    const matchedGroupHost = resolveHost(g.hostId, g.title);
    const kind = asValidGroupKind(g.kind);
    const borderStyle = asValidGroupBorderStyle(g.borderStyle);
    const subtitle = asOptionalText(g.subtitle);
    const note = asOptionalText(g.note);
    return {
      id,
      title: typeof g.title === "string" ? g.title : "Cluster",
      color: typeof g.color === "string" && g.color ? g.color : TOPOLOGY_COLORS[0],
      x: Number.isFinite(g.x) ? g.x : 48,
      y: Number.isFinite(g.y) ? g.y : 48,
      width: Math.max(GROUP_MIN_WIDTH, Number.isFinite(g.width) ? g.width : 320),
      height: Math.max(
        GROUP_MIN_HEIGHT,
        Number.isFinite(g.height) ? g.height : 220,
      ),
      ...(subtitle !== undefined ? { subtitle } : {}),
      ...(g.hostId !== undefined
        ? { hostId: matchedGroupHost ? matchedGroupHost.id : g.hostId ?? null }
        : {}),
      ...(kind !== undefined ? { kind } : {}),
      ...(borderStyle !== undefined ? { borderStyle } : {}),
      ...(note !== undefined ? { note } : {}),
    };
  });

  const nodeIds = new Set<string>();
  const nodes: TopologyNode[] = src.nodes.map((n, idx) => {
    const id = typeof n.id === "string" && n.id.trim() ? n.id : `node-${idx}`;
    nodeIds.add(id);
    const kind = asValidNodeKind(n.kind);
    const groupId =
      typeof n.groupId === "string" && groupIds.has(n.groupId)
        ? n.groupId
        : null;
    const runtime = asOptionalText(n.runtime);
    const role = asValidNodeRole(n.role);
    const env = asValidNodeEnv(n.env);
    const ports = sanitizePortArray(n.ports);
    const domains = sanitizeStringArray(n.domains);
    const note = asOptionalText(n.note);
    const metadata = sanitizeMetadata(n.metadata);

    const extra: Partial<TopologyNode> = {
      ...(runtime !== undefined ? { runtime } : {}),
      ...(role !== undefined ? { role } : {}),
      ...(env !== undefined ? { env } : {}),
      ...(ports !== undefined ? { ports } : {}),
      ...(domains !== undefined ? { domains } : {}),
      ...(note !== undefined ? { note } : {}),
      ...(metadata !== undefined ? { metadata } : {}),
    };

    if (kind === "machine") {
      const ref = n.hostId ? refById.get(n.hostId) : undefined;
      const matched = resolveHost(n.hostId, n.label);
      return {
        id,
        kind: "machine",
        hostId: matched ? matched.id : null,
        label:
          matched?.alias ||
          (typeof n.label === "string" && n.label ? n.label : ref?.alias ?? "Node"),
        subtitle: matched
          ? `${matched.user}@${matched.hostname}:${matched.port}`
          : typeof n.subtitle === "string" && n.subtitle
            ? n.subtitle
            : ref
              ? `${ref.user}@${ref.hostname}:${ref.port}`
              : "",
        serviceIcon: null,
        x: Number.isFinite(n.x) ? n.x : 48 + idx * 48,
        y: Number.isFinite(n.y) ? n.y : 48 + idx * 32,
        groupId,
        color: typeof n.color === "string" ? n.color : null,
        ...extra,
      };
    }

    const matchedNodeHost = n.hostId ? resolveHost(n.hostId) : undefined;
    return {
      id,
      kind,
      hostId: matchedNodeHost ? matchedNodeHost.id : n.hostId ?? null,
      label:
        typeof n.label === "string" && n.label
          ? n.label
          : kind === "external"
            ? "External"
            : kind === "process"
              ? "Process"
              : "Service",
      subtitle: typeof n.subtitle === "string" ? n.subtitle : "",
      serviceIcon: (n.serviceIcon as TopologyServiceIcon) ?? (kind === "service" ? "service" : null),
      x: Number.isFinite(n.x) ? n.x : 48 + idx * 48,
      y: Number.isFinite(n.y) ? n.y : 48 + idx * 32,
      groupId,
      color: typeof n.color === "string" ? n.color : null,
      ...extra,
    };
  });

  let edges: TopologyEdge[] = [];
  for (let idx = 0; idx < src.edges.length; idx += 1) {
    const e = src.edges[idx];
    if (
      typeof e.sourceNodeId !== "string" ||
      typeof e.targetNodeId !== "string" ||
      e.sourceNodeId === e.targetNodeId ||
      !nodeIds.has(e.sourceNodeId) ||
      !nodeIds.has(e.targetNodeId)
    ) {
      continue;
    }
    const protocol = asOptionalText(e.protocol);
    const portNum = Number(e.port);
    const port =
      Number.isInteger(portNum) && portNum > 0 && portNum <= 65535
        ? portNum
        : undefined;
    const note = asOptionalText(e.note);
    const evidence = sanitizeStringArray(e.evidence);

    const candidate: TopologyEdge = {
      id: typeof e.id === "string" && e.id.trim() ? e.id : `edge-${idx}`,
      sourceNodeId: e.sourceNodeId,
      targetNodeId: e.targetNodeId,
      label: typeof e.label === "string" ? e.label : "",
      direction: asValidDirection(e.direction),
      style: asValidStyle(e.style),
      color: typeof e.color === "string" && e.color ? e.color : TOPOLOGY_COLORS[0],
      sourceAnchor: sanitizeAnchor(e.sourceAnchor),
      targetAnchor: sanitizeAnchor(e.targetAnchor),
      controlOffset: sanitizePointOffset(e.controlOffset),
      routing: asValidRouting(e.routing),
      ...(protocol !== undefined ? { protocol } : {}),
      ...(port !== undefined ? { port } : {}),
      ...(note !== undefined ? { note } : {}),
      ...(evidence !== undefined ? { evidence } : {}),
    };
    edges = upsertConnectionBetweenNodes(
      edges,
      candidate.sourceNodeId,
      candidate.targetNodeId,
      () => candidate,
    ).edges;
  }

  const category = asOptionalText(src.category);
  const note = asOptionalText(src.note);
  const tags = sanitizeStringArray(src.tags);

  return {
    id: `topo:${now}-${rand}${indexSuffix}`,
    name:
      typeof src.name === "string" && src.name.trim()
        ? src.name.trim()
        : "Imported Topology",
    description: typeof src.description === "string" ? src.description : "",
    nodes,
    groups,
    edges,
    showAutoRoutes: src.showAutoRoutes !== false,
    createdDate: now,
    updatedDate: now,
    ...(category !== undefined ? { category } : {}),
    ...(note !== undefined ? { note } : {}),
    ...(tags !== undefined ? { tags } : {}),
  };
}

export function importTopologyFromBundle(
  raw: unknown,
  localHosts: HostEntry[],
): TopologyDiagram {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid topology JSON file");
  }
  const bundle = raw as Partial<TopologyExportBundle>;
  if (bundle.type !== "ssh-box/topology" || !bundle.diagram) {
    throw new Error("Not an ssh-box topology export file");
  }
  const hostRefs = Array.isArray(bundle.hostRefs) ? bundle.hostRefs : [];
  return normalizeSingleDiagram(bundle.diagram, hostRefs, localHosts);
}

/**
 * Flexible importer for single or batch topology JSON files:
 * - `ssh-box/topology` v1 bundle
 * - `ssh-box/topology-batch` bundle (`{ type, diagrams: [...], hostRefs? }`)
 * - `{ topologies: [...] }`
 * - Raw array of `TopologyDiagram` objects
 * - Single raw `TopologyDiagram` object (e.g. `topologies/*.json` or audit tool output)
 */
export function importTopologiesFromJson(
  raw: unknown,
  localHosts: HostEntry[],
): TopologyDiagram[] {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid topology JSON file");
  }
  if (Array.isArray(raw)) {
    if (raw.length === 0) {
      throw new Error("Topology JSON array is empty");
    }
    return raw.map((item, idx) => {
      if (!item || typeof item !== "object") {
        throw new Error(`Invalid diagram entry at index ${idx}`);
      }
      const obj = item as Record<string, unknown>;
      if (obj.type === "ssh-box/topology" && obj.diagram) {
        return normalizeSingleDiagram(
          obj.diagram as Partial<TopologyDiagram>,
          Array.isArray(obj.hostRefs) ? (obj.hostRefs as TopologyExportHostRef[]) : [],
          localHosts,
          `-${idx}`,
        );
      }
      return normalizeSingleDiagram(
        obj as Partial<TopologyDiagram>,
        [],
        localHosts,
        `-${idx}`,
      );
    });
  }

  const obj = raw as Record<string, unknown>;
  if (obj.type === "ssh-box/topology" && obj.diagram) {
    return [
      normalizeSingleDiagram(
        obj.diagram as Partial<TopologyDiagram>,
        Array.isArray(obj.hostRefs) ? (obj.hostRefs as TopologyExportHostRef[]) : [],
        localHosts,
      ),
    ];
  }

  if (obj.type === "ssh-box/topology-batch" && Array.isArray(obj.diagrams)) {
    const refs = Array.isArray(obj.hostRefs)
      ? (obj.hostRefs as TopologyExportHostRef[])
      : [];
    if (obj.diagrams.length === 0) {
      throw new Error("Topology batch has no diagrams");
    }
    return obj.diagrams.map((d, idx) =>
      normalizeSingleDiagram(d as Partial<TopologyDiagram>, refs, localHosts, `-${idx}`),
    );
  }

  if (Array.isArray(obj.topologies)) {
    if (obj.topologies.length === 0) {
      throw new Error("Topology list is empty");
    }
    return obj.topologies.map((d, idx) =>
      normalizeSingleDiagram(d as Partial<TopologyDiagram>, [], localHosts, `-${idx}`),
    );
  }

  if (
    Array.isArray(obj.nodes) &&
    Array.isArray(obj.groups) &&
    Array.isArray(obj.edges)
  ) {
    return [
      normalizeSingleDiagram(obj as Partial<TopologyDiagram>, [], localHosts),
    ];
  }

  throw new Error("Unrecognized topology JSON format");
}
