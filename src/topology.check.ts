// Self-check for Topology utilities. Run: node src/topology.check.ts
import {
  autoArrangeTopology,
  buildTopologyExportBundle,
  chooseOptimalSides,
  computeAllEdgeGeometries,
  computeAutoRouteOverlays,
  computeEdgeGeometry,
  computeGroupBoundsForNodes,
  computeMinGroupSizeForMembers,
  computeOneHopNeighborhood,
  countExternalNodes,
  diagramHasNote,
  diagramHasStagingOrTest,
  diagramIsCrossVps,
  findContainingGroupId,
  fitGroupsToMembers,
  getNodesIntersectingRect,
  importTopologiesFromJson,
  importTopologyFromBundle,
  NODE_HEIGHT,
  NODE_WIDTH,
  projectPointToNodePerimeter,
  reassignNodeGroups,
  resolveGroupBorderStyle,
  resolveNodeEffectiveHostId,
  searchTopologyDiagram,
  snapToGrid,
  upsertConnectionBetweenNodes,
} from "./utils/topology.ts";
import { buildTopologySvg } from "./utils/topologyExport.ts";
import type {
  HostEntry,
  PortForwardingRule,
  TopologyDiagram,
  TopologyGroup,
  TopologyNode,
} from "./types.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

// 1. snapToGrid
check(snapToGrid(0) === 0, "snap 0");
check(snapToGrid(23) === 16, "snap 23 -> 16");
check(snapToGrid(24) === 32, "snap 24 -> 32");

// 2. findContainingGroupId (prefers smallest overlapping group)
const groups: TopologyGroup[] = [
  { id: "outer", title: "VPC", color: "#38bdf8", x: 0, y: 0, width: 600, height: 400 },
  { id: "inner", title: "DB", color: "#34d399", x: 50, y: 50, width: 260, height: 200 },
];
check(
  findContainingGroupId({ x: 60, y: 60 }, groups) === "inner",
  "picks smallest enclosing group",
);
check(
  findContainingGroupId({ x: 350, y: 100 }, groups) === "outer",
  "falls back to outer group",
);
check(
  findContainingGroupId({ x: 800, y: 800 }, groups) === null,
  "returns null outside all groups",
);

// 3. computeEdgeGeometry (single vs parallel curve separation)
const nodeA: TopologyNode = {
  id: "a",
  kind: "machine",
  hostId: "h1",
  label: "bastion",
  subtitle: "203.0.113.1",
  x: 0,
  y: 0,
};
const nodeB: TopologyNode = {
  id: "b",
  kind: "machine",
  hostId: "h2",
  label: "api",
  subtitle: "10.0.0.10",
  x: 400,
  y: 0,
};
const single = computeEdgeGeometry(nodeA, nodeB);
check(single.sx === NODE_WIDTH, "connects from right border of source");
check(single.tx === 400, "connects to left border of target");
check(single.sy === NODE_HEIGHT / 2 && single.ty === NODE_HEIGHT / 2, "vertical center anchor");

const p0 = computeEdgeGeometry(nodeA, nodeB, 0, 2);
const p1 = computeEdgeGeometry(nodeA, nodeB, 1, 2);
check(
  Math.abs(p0.midY - p1.midY) > 10,
  "parallel edges separate curve midpoints cleanly",
);

// 4. computeAutoRouteOverlays (ProxyJump + PortForwarding, ignoring loopback)
const hosts: HostEntry[] = [
  {
    id: "h1",
    alias: "bastion",
    hostname: "203.0.113.1",
    user: "ops",
    port: 22,
    group: "Edge",
    source: "custom",
  },
  {
    id: "h2",
    alias: "api-1",
    hostname: "10.0.0.10",
    user: "ubuntu",
    port: 22,
    group: "Prod",
    source: "custom",
    jumpHostId: "h1",
  },
  {
    id: "h3",
    alias: "db-1",
    hostname: "10.0.0.20",
    user: "postgres",
    port: 22,
    group: "Prod",
    source: "custom",
  },
];
const pfRules: PortForwardingRule[] = [
  {
    id: "pf1",
    name: "DB tunnel",
    remark: "",
    mode: "local",
    machineId: "h2",
    localHost: "127.0.0.1",
    localPort: 15432,
    remoteHost: "127.0.0.1",
    remotePort: 0,
    targetHost: "10.0.0.20",
    targetPort: 5432,
    autoStart: false,
    createdDate: 0,
    status: "running",
  },
  {
    id: "pf-loop",
    name: "Loopback ignore",
    remark: "",
    mode: "local",
    machineId: "h2",
    localHost: "127.0.0.1",
    localPort: 18080,
    remoteHost: "127.0.0.1",
    remotePort: 0,
    targetHost: "127.0.0.1",
    targetPort: 8080,
    autoStart: false,
    createdDate: 0,
    status: "idle",
  },
];
const nodeC: TopologyNode = {
  id: "c",
  kind: "machine",
  hostId: "h3",
  label: "db-1",
  subtitle: "10.0.0.20",
  x: 700,
  y: 0,
};
const autoRoutes = computeAutoRouteOverlays([nodeA, nodeB, nodeC], hosts, pfRules);
check(autoRoutes.length === 2, `expected 2 auto routes, got ${autoRoutes.length}`);
check(
  autoRoutes.some(
    (r) => r.kind === "proxyJump" && r.sourceNodeId === "a" && r.targetNodeId === "b",
  ),
  "detects ProxyJump route between placed nodes",
);
check(
  autoRoutes.some(
    (r) =>
      r.kind === "portForward" &&
      r.sourceNodeId === "b" &&
      r.targetNodeId === "c" &&
      r.active &&
      r.label === "PF :15432 → :5432",
  ),
  "detects active PortForwarding tunnel to target host",
);

// 5. autoArrangeTopology resizes groups and separates nodes
const messy: TopologyDiagram = {
  id: "topo:1",
  name: "Messy",
  description: "",
  groups: [
    { id: "g1", title: "App", color: "#38bdf8", x: 0, y: 0, width: 100, height: 100 },
  ],
  nodes: [
    { ...nodeA, groupId: "g1", x: 0, y: 0 },
    { ...nodeB, groupId: "g1", x: 0, y: 0 },
    { ...nodeC, groupId: null, x: 0, y: 0 },
  ],
  edges: [
    {
      id: "e1",
      sourceNodeId: "a",
      targetNodeId: "b",
      label: "SSH",
      direction: "forward",
      style: "solid",
      color: "#38bdf8",
    },
  ],
  showAutoRoutes: true,
  createdDate: 1,
  updatedDate: 1,
};
const arranged = autoArrangeTopology(messy, hosts);
const g1 = arranged.groups[0];
check(g1.width >= 240 && g1.height >= 160, "group resized to fit members");
const arrA = arranged.nodes.find((n) => n.id === "a")!;
const arrB = arranged.nodes.find((n) => n.id === "b")!;
const arrC = arranged.nodes.find((n) => n.id === "c")!;
check(arrA.x !== arrB.x || arrA.y !== arrB.y, "grouped nodes do not overlap");
check(arrC.y > g1.y + g1.height, "ungrouped node placed cleanly below groups");

// 6. Export/Import remapping (exact ID, alias fallback, endpoint fallback, unlinked)
const bundle = buildTopologyExportBundle(
  {
    ...arranged,
    nodes: [
      ...arranged.nodes,
      {
        id: "svc1",
        kind: "service",
        label: "Internet",
        subtitle: "Public",
        serviceIcon: "internet",
        x: 0,
        y: 0,
      },
      {
        id: "unmatched",
        kind: "machine",
        hostId: "old:gone",
        label: "legacy-box",
        subtitle: "root@192.0.2.99:22",
        x: 0,
        y: 0,
      },
    ],
  },
  hosts,
);
const serialized = JSON.stringify(bundle);
check(!serialized.includes("password"), "export contains no password field");
check(bundle.hostRefs.length === 3, "exports host refs for known machine nodes");

// Simulate another device where ids changed
const localOtherDevice: HostEntry[] = [
  { ...hosts[0], id: "other:bastion" }, // matches by alias
  { ...hosts[1], id: "other:api", alias: "api-prod" }, // matches by user@hostname:port via hostRefs
];
const imported = importTopologyFromBundle(JSON.parse(serialized), localOtherDevice);
check(
  imported.nodes.find((n) => n.id === "a")?.hostId === "other:bastion",
  "remaps machine node by alias fallback",
);
check(
  imported.nodes.find((n) => n.id === "b")?.hostId === "other:api",
  "remaps machine node by user@hostname:port fallback",
);
check(
  imported.nodes.find((n) => n.id === "c")?.hostId === null,
  "keeps unmatched machine node as unlinked",
);
check(
  imported.nodes.find((n) => n.id === "unmatched")?.hostId === null,
  "keeps missing host node as unlinked",
);
check(
  imported.nodes.find((n) => n.id === "svc1")?.kind === "service",
  "preserves virtual service node",
);

let threw = false;
try {
  importTopologyFromBundle({ type: "wrong" }, localOtherDevice);
} catch {
  threw = true;
}
check(threw, "rejects invalid bundle type");

// 7. projectPointToNodePerimeter (all 4 sides + clamping corners)
const pTop = projectPointToNodePerimeter(nodeA, { x: 40, y: -12 });
check(pTop.anchor.side === "top" && pTop.anchor.offset > 0.08 && pTop.anchor.offset < 0.92, "projects to top border");
const pCorner = projectPointToNodePerimeter(nodeA, { x: 0, y: -20 });
check(pCorner.anchor.offset === 0.08, "clamps anchor offset to minimum 0.08");
const pBottom = projectPointToNodePerimeter(nodeA, { x: NODE_WIDTH - 2, y: NODE_HEIGHT + 25 });
check(pBottom.anchor.side === "bottom" && pBottom.anchor.offset === 0.92, "clamps anchor offset to maximum 0.92");
const pLeft = projectPointToNodePerimeter(nodeA, { x: -10, y: NODE_HEIGHT / 2 });
check(pLeft.anchor.side === "left", "projects to left border");
const pRight = projectPointToNodePerimeter(nodeA, { x: NODE_WIDTH + 10, y: NODE_HEIGHT / 2 });
check(pRight.anchor.side === "right", "projects to right border");

// 8. computeEdgeGeometry with custom anchors, bend controlOffset, straight & orthogonal
const customCurved = computeEdgeGeometry(nodeA, nodeB, 0, 1, {
  sourceAnchor: { side: "top", offset: 0.25 },
  targetAnchor: { side: "top", offset: 0.75 },
  routing: "curved",
});
check(customCurved.d.includes(" C "), "uses outward cubic Bezier for custom anchors");
check(customCurved.sy === 0 && customCurved.ty === 0, "anchors precisely to top border");

const bent = computeEdgeGeometry(nodeA, nodeB, 0, 1, {
  controlOffset: { dx: 0, dy: -80 },
  routing: "curved",
});
check(bent.midY < single.midY - 20, "controlOffset bends curved edge upward");

const straight = computeEdgeGeometry(nodeA, nodeB, 0, 1, { routing: "straight" });
check(straight.d.includes(" L ") && !straight.d.includes(" Q "), "straight routing emits straight line");

const ortho = computeEdgeGeometry(nodeA, nodeB, 0, 1, {
  routing: "orthogonal",
  controlOffset: { dx: 20, dy: 0 },
});
check((ortho.d.match(/ L /g) ?? []).length === 3, "orthogonal routing emits 90-degree elbow path");

// 9. computeGroupBoundsForNodes & getNodesIntersectingRect
const bounds = computeGroupBoundsForNodes([nodeA, nodeB]);
check(
  bounds.x < nodeA.x &&
    bounds.y < nodeA.y &&
    bounds.x + bounds.width > nodeB.x + NODE_WIDTH &&
    bounds.y + bounds.height > nodeB.y + NODE_HEIGHT,
  "group bounds wrap all selected nodes with padding",
);
const hitIds = getNodesIntersectingRect([nodeA, nodeB, nodeC], {
  x: -10,
  y: -10,
  width: 450,
  height: 120,
});
check(
  hitIds.includes("a") && hitIds.includes("b") && !hitIds.includes("c"),
  "marquee selection hits only intersecting nodes",
);

// 10. Export/Import preserves freeform anchors, controlOffset and routing
const customEdgeDiag: TopologyDiagram = {
  ...arranged,
  edges: [
    {
      id: "e-custom",
      sourceNodeId: "a",
      targetNodeId: "b",
      label: "mTLS",
      direction: "both",
      style: "dashed",
      color: "#a78bfa",
      sourceAnchor: { side: "bottom", offset: 0.3 },
      targetAnchor: { side: "left", offset: 0.8 },
      controlOffset: { dx: 12, dy: 44 },
      routing: "orthogonal",
    },
  ],
};
const roundTripBundle = buildTopologyExportBundle(customEdgeDiag, hosts);
const roundTripImported = importTopologyFromBundle(
  JSON.parse(JSON.stringify(roundTripBundle)),
  hosts,
);
const rtEdge = roundTripImported.edges[0];
check(
  rtEdge.routing === "orthogonal" &&
    rtEdge.sourceAnchor?.side === "bottom" &&
    rtEdge.sourceAnchor?.offset === 0.3 &&
    rtEdge.targetAnchor?.side === "left" &&
    rtEdge.targetAnchor?.offset === 0.8 &&
    rtEdge.controlOffset?.dx === 12 &&
    rtEdge.controlOffset?.dy === 44,
  "export/import preserves custom anchors, bend offset and routing",
);

// 11. reassignNodeGroups detaches nodes outside shrunken group & attaches newly enclosed nodes
const shrinkGroup: TopologyGroup[] = [
  { id: "g-shrink", title: "Small", color: "#38bdf8", x: 0, y: 0, width: 250, height: 180 },
];
const reassignedAfterShrink = reassignNodeGroups(
  [
    { ...nodeA, x: 10, y: 10, groupId: "g-shrink" },
    { ...nodeB, x: 400, y: 10, groupId: "g-shrink" },
  ],
  shrinkGroup,
);
check(
  reassignedAfterShrink[0].groupId === "g-shrink" &&
    reassignedAfterShrink[1].groupId === null,
  "detaches node outside shrunken group",
);
const expandGroup: TopologyGroup[] = [
  { id: "g-shrink", title: "Expanded", color: "#38bdf8", x: 0, y: 0, width: 700, height: 220 },
];
const reassignedAfterExpand = reassignNodeGroups(reassignedAfterShrink, expandGroup);
check(
  reassignedAfterExpand[0].groupId === "g-shrink" &&
    reassignedAfterExpand[1].groupId === "g-shrink",
  "attaches node inside expanded group",
);

// 12. Smart auto-routing: optimal side selection, port spreading, parallel separation, obstacle avoidance
const optHoriz = chooseOptimalSides({ x: 0, y: 0 }, { x: 400, y: 40 });
check(optHoriz.srcSide === "right" && optHoriz.dstSide === "left", "picks horizontal sides");
const optVert = chooseOptimalSides({ x: 0, y: 0 }, { x: 80, y: 180 });
check(optVert.srcSide === "bottom" && optVert.dstSide === "top", "picks vertical sides using card aspect ratio");

// Port spreading: 2 nodes above left/right entering target's top side spread cleanly without crossing
const spreadNodes: TopologyNode[] = [
  { id: "left", kind: "service", label: "L", subtitle: "", x: 0, y: 0 },
  { id: "right", kind: "service", label: "R", subtitle: "", x: 500, y: 0 },
  { id: "mid", kind: "service", label: "M", subtitle: "", x: 250, y: 240 },
];
const spreadMap = computeAllEdgeGeometries(
  [
    { id: "e-left", sourceNodeId: "left", targetNodeId: "mid", routing: "curved" },
    { id: "e-right", sourceNodeId: "right", targetNodeId: "mid", routing: "curved" },
  ],
  spreadNodes,
);
check(
  spreadMap.get("e-left")!.tx < spreadMap.get("e-right")!.tx,
  "spreads multiple target ports sorted by source position to avoid crossings",
);

// Obstacle avoidance: middle node directly between A and B forces curve detour outside obstacle
const obsNodes: TopologyNode[] = [
  { id: "src", kind: "service", label: "S", subtitle: "", x: 0, y: 100 },
  { id: "mid", kind: "service", label: "O", subtitle: "", x: 300, y: 100 },
  { id: "dst", kind: "service", label: "D", subtitle: "", x: 600, y: 100 },
];
const obsMap = computeAllEdgeGeometries(
  [{ id: "e-obs", sourceNodeId: "src", targetNodeId: "dst", routing: "curved" }],
  obsNodes,
);
const obsGeom = obsMap.get("e-obs")!;
check(
  obsGeom.midY < 100 - 8 || obsGeom.midY > 100 + NODE_HEIGHT + 8,
  `auto-routes around blocking intermediate node (midY=${obsGeom.midY})`,
);

// Parallel edges between same pair fan apart
const parMap = computeAllEdgeGeometries(
  [
    { id: "p1", sourceNodeId: "src", targetNodeId: "dst", routing: "curved" },
    { id: "p2", sourceNodeId: "dst", targetNodeId: "src", routing: "curved" },
  ],
  [obsNodes[0], obsNodes[2]],
);
check(
  Math.abs(parMap.get("p1")!.midY - parMap.get("p2")!.midY) > 12,
  "fans opposing parallel edges apart cleanly",
);

// 13. fitGroupsToMembers expands and shrinks clusters smoothly around member nodes
const stickyGroup: TopologyGroup[] = [
  { id: "g-fit", title: "Cluster", color: "#38bdf8", x: 0, y: 0, width: 300, height: 200 },
  { id: "g-empty", title: "Empty", color: "#34d399", x: 500, y: 500, width: 280, height: 180 },
];
const expandedFit = fitGroupsToMembers(stickyGroup, [
  { ...nodeA, x: 20, y: 60, groupId: "g-fit" },
  { ...nodeB, x: 600, y: 60, groupId: "g-fit" },
]);
check(
  expandedFit[0].x + expandedFit[0].width > 600 + NODE_WIDTH &&
    expandedFit[1].x === 500,
  "expands cluster when member node moves outward and leaves empty cluster unchanged",
);
const shrunkFit = fitGroupsToMembers(
  expandedFit,
  [
    { ...nodeA, x: 20, y: 60, groupId: "g-fit" },
    { ...nodeB, x: 600, y: 60, groupId: null },
  ],
  new Set(["g-fit"]),
);
check(
  shrunkFit[0].width < expandedFit[0].width,
  "shrinks cluster when member node is detached",
);

// 14. computeMinGroupSizeForMembers prevents manual resize past member nodes
const emptyMin = computeMinGroupSizeForMembers({ x: 100, y: 100 }, []);
check(
  emptyMin.minWidth === 240 && emptyMin.minHeight === 160,
  "empty cluster uses base minimum size",
);
const filledMin = computeMinGroupSizeForMembers(
  { x: 0, y: 0 },
  [
    { x: 40, y: 60 },
    { x: 320, y: 200 },
  ],
);
check(
  filledMin.minWidth === 320 + NODE_WIDTH + 28 &&
    filledMin.minHeight === 200 + NODE_HEIGHT + 26,
  "clamps minimum cluster size to enclose rightmost and bottommost member with padding",
);

// 15. upsertConnectionBetweenNodes enforces max 1 connection per unordered node pair
const makeEdge = (id: string, sourceNodeId: string, targetNodeId: string) => ({
  id,
  sourceNodeId,
  targetNodeId,
  label: "",
  direction: "forward" as const,
  style: "solid" as const,
  color: "#38bdf8",
});
const selfRes = upsertConnectionBetweenNodes([], "a", "a", () => makeEdge("e0", "a", "a"));
check(selfRes.action === "ignored" && selfRes.edges.length === 0, "ignores self-loop");

const firstRes = upsertConnectionBetweenNodes([], "a", "b", () => makeEdge("e1", "a", "b"));
check(
  firstRes.action === "created" && firstRes.edges.length === 1 && firstRes.edgeId === "e1",
  "creates initial edge A -> B",
);
const dupRes = upsertConnectionBetweenNodes(firstRes.edges, "a", "b", () => makeEdge("e2", "a", "b"));
check(
  dupRes.action === "exists" && dupRes.edges.length === 1 && dupRes.edgeId === "e1",
  "blocks duplicate same-direction edge A -> B",
);
const revRes = upsertConnectionBetweenNodes(dupRes.edges, "b", "a", () => makeEdge("e3", "b", "a"));
check(
  revRes.action === "upgradedToBoth" &&
    revRes.edges.length === 1 &&
    revRes.edges[0].direction === "both" &&
    revRes.edgeId === "e1",
  "upgrades existing A -> B to bidirectional when user drags B -> A",
);
const revAgainRes = upsertConnectionBetweenNodes(revRes.edges, "b", "a", () => makeEdge("e4", "b", "a"));
check(
  revAgainRes.action === "exists" && revAgainRes.edges.length === 1,
  "does not duplicate when already bidirectional",
);

// Import deduplicates duplicate/reverse edges into a single bidirectional edge
const dupImport = importTopologyFromBundle(
  {
    type: "ssh-box/topology",
    version: 1,
    exportedAt: 1,
    diagram: {
      id: "t1",
      name: "Dup Test",
      description: "",
      groups: [],
      nodes: [nodeA, nodeB],
      edges: [makeEdge("x1", "a", "b"), makeEdge("x2", "b", "a"), makeEdge("x3", "a", "b")],
      showAutoRoutes: true,
      createdDate: 1,
      updatedDate: 1,
    },
    hostRefs: [],
  },
  hosts,
);
check(
  dupImport.edges.length === 1 && dupImport.edges[0].direction === "both",
  "import merges reverse edges between same node pair into one bidirectional edge",
);

// 16. Extended schema round-trip + secret key stripping on import
const extendedDiag: TopologyDiagram = {
  id: "topo:rr88",
  name: "RR88 Core",
  description: "Process-level map",
  category: "RR88",
  note: "# Overview\nMain prod topology",
  tags: ["prod", "pm2"],
  showAutoRoutes: true,
  createdDate: 10,
  updatedDate: 20,
  groups: [
    {
      id: "g-vps1",
      title: "VPS-13",
      subtitle: "16vCPU · 31GB · WG 10.203.70.13",
      hostId: "h1",
      kind: "vps",
      color: "#38bdf8",
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    },
    {
      id: "g-cross",
      title: "Cross Infra",
      kind: "cross-vps",
      color: "#a78bfa",
      x: 0,
      y: 0,
      width: 300,
      height: 200,
    },
    {
      id: "g-db",
      title: "DB Replica",
      kind: "vps",
      color: "#10b981",
      x: 0,
      y: 0,
      width: 300,
      height: 200,
    },
    {
      id: "g-ext",
      title: "EXTERNAL",
      kind: "external",
      color: "#f43f5e",
      x: 0,
      y: 0,
      width: 300,
      height: 200,
    },
  ],
  nodes: [
    {
      id: "p-nginx",
      kind: "process",
      role: "proxy",
      runtime: "systemd",
      env: "prod",
      ports: [80, 443],
      domains: ["api.rr88.test", "admin.rr88.test"],
      label: "nginx",
      subtitle: "Reverse proxy",
      groupId: "g-vps1",
      x: 0,
      y: 0,
    },
    {
      id: "p-fe",
      kind: "process",
      role: "fe",
      runtime: "pm2",
      env: "staging",
      ports: [3000],
      label: "web-fe",
      subtitle: "",
      groupId: "g-vps1",
      x: 0,
      y: 0,
    },
    {
      id: "p-be",
      kind: "process",
      role: "be",
      runtime: "docker",
      env: "prod",
      ports: [4000],
      label: "api-be",
      subtitle: "",
      groupId: "g-vps1",
      note: "Core REST API",
      metadata: { cwd: "/opt/api", inboundCallers: ["nginx"] },
      x: 0,
      y: 0,
    },
    {
      id: "p-mon",
      kind: "process",
      role: "monitor",
      runtime: "docker",
      ports: [9090],
      label: "prometheus",
      subtitle: "",
      groupId: "g-cross",
      x: 0,
      y: 0,
    },
    {
      id: "p-db",
      kind: "process",
      role: "db",
      runtime: "systemd",
      ports: [27017],
      label: "mongo-primary",
      subtitle: "",
      groupId: "g-db",
      x: 0,
      y: 0,
    },
    {
      id: "p-ext",
      kind: "external",
      role: "external",
      env: "external",
      label: "partner-webhook",
      subtitle: "",
      note: "External — chưa có thông tin hạ tầng",
      groupId: "g-ext",
      x: 0,
      y: 0,
    },
  ],
  edges: [
    {
      id: "e1",
      sourceNodeId: "p-nginx",
      targetNodeId: "p-fe",
      label: "https",
      protocol: "https",
      port: 443,
      evidence: ["nginx:api.rr88.test"],
      direction: "forward",
      style: "solid",
      color: "#38bdf8",
    },
    {
      id: "e2",
      sourceNodeId: "p-nginx",
      targetNodeId: "p-be",
      label: "http",
      protocol: "http",
      port: 4000,
      direction: "forward",
      style: "solid",
      color: "#6366f1",
    },
    {
      id: "e3",
      sourceNodeId: "p-be",
      targetNodeId: "p-db",
      label: "mongo:27017",
      protocol: "mongo",
      port: 27017,
      evidence: ["env:MONGO_URI"],
      note: "Replica set connection",
      direction: "forward",
      style: "solid",
      color: "#10b981",
    },
    {
      id: "e4",
      sourceNodeId: "p-be",
      targetNodeId: "p-ext",
      label: "webhook",
      protocol: "external",
      direction: "forward",
      style: "dashed",
      color: "#f43f5e",
    },
    {
      id: "e5",
      sourceNodeId: "p-mon",
      targetNodeId: "p-be",
      label: "metrics",
      protocol: "metrics",
      port: 9090,
      direction: "forward",
      style: "dashed",
      color: "#8b5cf6",
    },
  ],
};

check(resolveGroupBorderStyle(extendedDiag.groups[0]) === "solid", "vps group defaults to solid");
check(resolveGroupBorderStyle(extendedDiag.groups[1]) === "dashed", "cross-vps group defaults to dashed");
check(resolveGroupBorderStyle(extendedDiag.groups[3]) === "dashed", "external group defaults to dashed");
check(resolveNodeEffectiveHostId(extendedDiag.nodes[0], extendedDiag.groups) === "h1", "process inherits hostId from cluster");
check(countExternalNodes(extendedDiag) === 1, "counts external nodes");
check(diagramIsCrossVps(extendedDiag) === true, "detects cross-vps diagram");
check(diagramHasStagingOrTest(extendedDiag) === true, "detects staging/test diagram");
check(diagramHasNote(extendedDiag) === true, "detects diagram with notes");

// 17. Small 6-node role-tiered & macro-column auto-layout
const smallArranged = autoArrangeTopology(extendedDiag, hosts);
const smallNginx = smallArranged.nodes.find((n) => n.id === "p-nginx")!;
const smallFe = smallArranged.nodes.find((n) => n.id === "p-fe")!;
const smallBe = smallArranged.nodes.find((n) => n.id === "p-be")!;
check(
  smallNginx.x < smallFe.x && smallFe.x < smallBe.x,
  "small cluster arranges Proxy -> FE -> BE left to right",
);
const gVps = smallArranged.groups.find((g) => g.id === "g-vps1")!;
const gCross = smallArranged.groups.find((g) => g.id === "g-cross")!;
const gDb = smallArranged.groups.find((g) => g.id === "g-db")!;
const gExt = smallArranged.groups.find((g) => g.id === "g-ext")!;
check(
  gVps.x < gCross.x && gCross.x < gDb.x && gDb.x < gExt.x,
  "macro columns arrange Primary VPS -> Cross-VPS -> DB -> EXTERNAL",
);

// 18. 1-hop neighborhood highlight & global search
const nb = computeOneHopNeighborhood("p-be", extendedDiag.edges);
check(
  nb.neighborNodeIds.has("p-be") &&
    nb.neighborNodeIds.has("p-nginx") &&
    nb.neighborNodeIds.has("p-db") &&
    nb.neighborNodeIds.has("p-ext") &&
    nb.neighborNodeIds.has("p-mon") &&
    !nb.neighborNodeIds.has("p-fe") &&
    nb.connectedEdgeIds.size === 4,
  "1-hop neighborhood selects direct inbound/outbound peers only",
);
check(
  searchTopologyDiagram(extendedDiag, "api.rr88.test").matchedNodeIds.has("p-nginx"),
  "search finds node by domain",
);
check(
  searchTopologyDiagram(extendedDiag, ":27017").matchedNodeIds.has("p-db"),
  "search finds node by port",
);
check(
  searchTopologyDiagram(extendedDiag, "external").matchedNodeIds.has("p-ext"),
  "search finds external nodes by keyword",
);
check(
  searchTopologyDiagram(extendedDiag, "env:MONGO_URI").matchedEdgeIds.has("e3"),
  "search finds edge by evidence",
);

// 19. Flexible single & batch JSON import + secret stripping
const rawWithSecret = {
  ...extendedDiag,
  nodes: [
    ...extendedDiag.nodes.slice(0, 1).map((n) => ({
      ...n,
      metadata: { cwd: "/opt/nginx", password: "leaked", api_key: "secret" },
    })),
    ...extendedDiag.nodes.slice(1),
  ],
};
const batchImported = importTopologiesFromJson([rawWithSecret, messy], hosts);
check(batchImported.length === 2, "batch import accepts raw JSON array");
check(
  batchImported[0].category === "RR88" &&
    batchImported[0].nodes[0].metadata?.cwd === "/opt/nginx" &&
    !("password" in (batchImported[0].nodes[0].metadata ?? {})) &&
    !("api_key" in (batchImported[0].nodes[0].metadata ?? {})),
  "import preserves extended fields and strips secret metadata keys",
);

// 20. Large-scale stress test: 135 nodes & 320 edges (auto-layout + routing + SVG dark/light)
const bigNodes: TopologyNode[] = [];
const bigEdges: TopologyDiagram["edges"] = [];
const bigGroups: TopologyGroup[] = [
  { id: "big-vps", title: "Big VPS", kind: "vps", color: "#38bdf8", x: 0, y: 0, width: 400, height: 300 },
  { id: "big-db", title: "DB Cluster", kind: "vps", color: "#10b981", x: 0, y: 0, width: 400, height: 300 },
  { id: "big-ext", title: "EXTERNAL", kind: "external", color: "#f43f5e", x: 0, y: 0, width: 400, height: 300 },
];
for (let i = 0; i < 135; i += 1) {
  const gid = i < 100 ? "big-vps" : i < 125 ? "big-db" : "big-ext";
  bigNodes.push({
    id: `bn-${i}`,
    kind: gid === "big-ext" ? "external" : "process",
    role: gid === "big-ext" ? "external" : gid === "big-db" ? "db" : i % 3 === 0 ? "fe" : "be",
    runtime: gid === "big-ext" ? "external" : i % 2 === 0 ? "pm2" : "docker",
    env: i % 10 === 0 ? "staging" : "prod",
    ports: [3000 + i],
    domains: i % 5 === 0 ? [`svc-${i}.example.com`, `alt-${i}.example.com`] : undefined,
    label: `service-${i}`,
    subtitle: "",
    groupId: gid,
    x: 0,
    y: 0,
  });
}
for (let i = 0; i < 320; i += 1) {
  const s = i % 135;
  const t = (i * 7 + 13) % 135;
  if (s === t) continue;
  bigEdges.push({
    id: `be-${i}`,
    sourceNodeId: `bn-${s}`,
    targetNodeId: `bn-${t}`,
    label: `edge-${i}`,
    protocol: "http",
    port: 3000 + t,
    direction: "forward",
    style: "solid",
    color: "#38bdf8",
  });
}
const bigDiagram: TopologyDiagram = {
  id: "topo:big",
  name: "Scale 135n 320e",
  description: "",
  category: "Scale",
  groups: bigGroups,
  nodes: bigNodes,
  edges: bigEdges,
  showAutoRoutes: false,
  createdDate: 1,
  updatedDate: 1,
};

const t0 = Date.now();
const bigArranged = autoArrangeTopology(bigDiagram, hosts);
const bigGeoms = computeAllEdgeGeometries(bigArranged.edges, bigArranged.nodes);
const elapsedMs = Date.now() - t0;
check(bigGeoms.size === bigEdges.length, `routed all ${bigEdges.length} edges on 135-node graph`);
check(elapsedMs < 2000, `large layout + routing took ${elapsedMs}ms (< 2000ms)`);
const bigVpsGroup = bigArranged.groups.find((g) => g.id === "big-vps")!;
check(
  bigVpsGroup.width > bigVpsGroup.height * 0.8,
  "large cluster (>20 nodes) uses compact multi-column grid",
);

const darkSvg = buildTopologySvg(smallArranged, hosts, [], {
  themeMode: "dark",
  bgHex: "#0b0e14",
  cardHex: "#101520",
  borderHex: "#232f46",
  fgHex: "#f1f5f9",
  mutedFgHex: "#94a3b8",
});
const lightSvg = buildTopologySvg(bigArranged, hosts, [], {
  themeMode: "light",
  bgHex: "#f8fafc",
  cardHex: "#ffffff",
  borderHex: "#cbd5e1",
  fgHex: "#0f172a",
  mutedFgHex: "#64748b",
});
check(darkSvg.svg.includes("<svg") && darkSvg.svg.includes("RR88"), "dark SVG renders small extended diagram");
check(lightSvg.svg.includes("<svg") && lightSvg.svg.includes("Scale 135n 320e"), "light SVG renders 135-node diagram");
check(!lightSvg.svg.includes("edge-0"), "SVG auto-hides edge labels on dense 320-edge diagram");

console.log("topology.check.ts passed");
