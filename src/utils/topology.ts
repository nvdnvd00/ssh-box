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
  TopologyNode,
  TopologyPointOffset,
  TopologyServiceIcon,
} from "../types.ts";

export const NODE_WIDTH = 216;
export const NODE_HEIGHT = 76;
export const GROUP_MIN_WIDTH = 240;
export const GROUP_MIN_HEIGHT = 160;
export const GRID_SIZE = 16;

export const TOPOLOGY_COLORS = [
  "#38bdf8",
  "#34d399",
  "#a78bfa",
  "#fbbf24",
  "#f87171",
  "#94a3b8",
] as const;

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
    const bounds = computeGroupBoundsForNodes(members);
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
): { x: number; y: number; width: number; height: number } {
  if (nodes.length === 0) {
    return { x: 48, y: 48, width: GROUP_MIN_WIDTH, height: GROUP_MIN_HEIGHT };
  }
  const padX = 28;
  const padTop = 58;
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

  // Pass 3: Compute clean curves with automatic obstacle avoidance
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

    const obstacles = nodes.filter(
      (n) => n.id !== ve.source.id && n.id !== ve.target.id,
    );
    const routing: TopologyEdgeRouting = ve.input.routing ?? "curved";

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

export function autoArrangeTopology(
  diagram: TopologyDiagram,
  hosts: HostEntry[],
): TopologyDiagram {
  const hostById = new Map(hosts.map((h) => [h.id, h]));
  const gapX = 32;
  const gapY = 28;
  const groupPadX = 24;
  const groupHeaderPad = 56;
  const groupPadBottom = 24;
  const groupGapX = 48;
  const startX = 48;
  const startY = 48;

  const nextNodesMap = new Map<string, TopologyNode>(
    diagram.nodes.map((n) => [n.id, { ...n }]),
  );
  const nextGroups: TopologyGroup[] = [];

  let cursorX = startX;
  let maxGroupBottom = startY;

  for (const group of diagram.groups) {
    const members = diagram.nodes.filter((n) => n.groupId === group.id);
    const cols = members.length <= 1 ? 1 : 2;
    const rows = Math.max(1, Math.ceil(members.length / cols));
    const width = Math.max(
      GROUP_MIN_WIDTH,
      snapToGrid(groupPadX * 2 + cols * NODE_WIDTH + Math.max(0, cols - 1) * gapX),
    );
    const height = Math.max(
      GROUP_MIN_HEIGHT,
      snapToGrid(
        groupHeaderPad +
          groupPadBottom +
          rows * NODE_HEIGHT +
          Math.max(0, rows - 1) * gapY,
      ),
    );

    members.forEach((member, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const updated = nextNodesMap.get(member.id);
      if (updated) {
        updated.x = snapToGrid(cursorX + groupPadX + col * (NODE_WIDTH + gapX));
        updated.y = snapToGrid(
          startY + groupHeaderPad + row * (NODE_HEIGHT + gapY),
        );
      }
    });

    nextGroups.push({
      ...group,
      x: snapToGrid(cursorX),
      y: snapToGrid(startY),
      width,
      height,
    });
    cursorX += width + groupGapX;
    maxGroupBottom = Math.max(maxGroupBottom, startY + height);
  }

  const groupIdSet = new Set(diagram.groups.map((g) => g.id));
  const ungrouped = diagram.nodes
    .filter((n) => !n.groupId || !groupIdSet.has(n.groupId))
    .sort((a, b) => {
      const da = a.kind === "machine" ? computeJumpDepth(a.hostId, hostById) : -1;
      const db = b.kind === "machine" ? computeJumpDepth(b.hostId, hostById) : -1;
      if (da !== db) return da - db;
      return a.label.localeCompare(b.label);
    });

  const ungroupedY =
    nextGroups.length > 0 ? snapToGrid(maxGroupBottom + 64) : snapToGrid(startY);
  const ungroupedCols = Math.max(
    1,
    Math.min(4, Math.ceil(Math.sqrt(ungrouped.length || 1))),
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

  for (const node of diagram.nodes) {
    if (node.kind !== "machine" || !node.hostId || seenHostIds.has(node.hostId)) {
      continue;
    }
    const host = hostById.get(node.hostId);
    if (!host) continue;
    seenHostIds.add(host.id);
    hostRefs.push({
      id: host.id,
      alias: host.alias,
      hostname: host.hostname,
      user: host.user,
      port: host.port,
      group: host.group,
    });
  }

  return {
    type: "ssh-box/topology",
    version: 1,
    exportedAt: Math.floor(Date.now() / 1000),
    diagram: {
      ...diagram,
      nodes: diagram.nodes.map((n) => ({ ...n })),
      groups: diagram.groups.map((g) => ({ ...g })),
      edges: diagram.edges.map((e) => ({
        ...e,
        sourceAnchor: e.sourceAnchor ? { ...e.sourceAnchor } : null,
        targetAnchor: e.targetAnchor ? { ...e.targetAnchor } : null,
        controlOffset: e.controlOffset ? { ...e.controlOffset } : null,
      })),
    },
    hostRefs,
  };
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
  const src = bundle.diagram as Partial<TopologyDiagram>;
  if (
    !Array.isArray(src.nodes) ||
    !Array.isArray(src.groups) ||
    !Array.isArray(src.edges)
  ) {
    throw new Error("Topology bundle is missing nodes, groups, or edges");
  }

  const hostRefs = Array.isArray(bundle.hostRefs) ? bundle.hostRefs : [];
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

  const now = Math.floor(Date.now() / 1000);
  const rand = Math.random().toString(36).slice(2, 8);
  const groupIds = new Set<string>();

  const groups: TopologyGroup[] = src.groups.map((g, idx) => {
    const id = typeof g.id === "string" && g.id.trim() ? g.id : `grp-${idx}`;
    groupIds.add(id);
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
    };
  });

  const nodeIds = new Set<string>();
  const nodes: TopologyNode[] = src.nodes.map((n, idx) => {
    const id = typeof n.id === "string" && n.id.trim() ? n.id : `node-${idx}`;
    nodeIds.add(id);
    const kind = n.kind === "service" ? "service" : "machine";
    const groupId =
      typeof n.groupId === "string" && groupIds.has(n.groupId)
        ? n.groupId
        : null;

    if (kind === "machine") {
      const ref = n.hostId ? refById.get(n.hostId) : undefined;
      let matched: HostEntry | undefined;
      if (n.hostId) {
        matched = hostById.get(n.hostId);
      }
      if (!matched && ref?.alias) {
        matched = hostByAlias.get(ref.alias.trim().toLowerCase());
      }
      if (!matched && typeof n.label === "string" && n.label.trim()) {
        matched = hostByAlias.get(n.label.trim().toLowerCase());
      }
      if (!matched && ref) {
        const ep = `${ref.user}@${ref.hostname}:${ref.port}`.toLowerCase();
        matched = hostByEndpoint.get(ep);
      }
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
      };
    }

    return {
      id,
      kind: "service",
      hostId: null,
      label: typeof n.label === "string" && n.label ? n.label : "Service",
      subtitle: typeof n.subtitle === "string" ? n.subtitle : "",
      serviceIcon: (n.serviceIcon as TopologyServiceIcon) ?? "service",
      x: Number.isFinite(n.x) ? n.x : 48 + idx * 48,
      y: Number.isFinite(n.y) ? n.y : 48 + idx * 32,
      groupId,
      color: typeof n.color === "string" ? n.color : null,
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
    };
    edges = upsertConnectionBetweenNodes(
      edges,
      candidate.sourceNodeId,
      candidate.targetNodeId,
      () => candidate,
    ).edges;
  }

  return {
    id: `topo:${now}-${rand}`,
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
  };
}
