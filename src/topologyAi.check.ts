// Self-check for Topology AI patch/layout/diff engine. Run: node src/topologyAi.check.ts
import type { HostEntry, TopologyAiProposal, TopologyDiagram } from "./types.ts";
import { buildTopologyPreview, describeTopologyAiOp } from "./utils/topologyAi.ts";
import { NODE_HEIGHT, NODE_WIDTH } from "./utils/topology.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

const hosts: HostEntry[] = [
  {
    id: "h-web1",
    alias: "web-1",
    hostname: "10.0.1.10",
    user: "deploy",
    port: 22,
    group: "Prod",
    source: "custom",
    tags: ["prod", "web"],
  },
  {
    id: "h-db1",
    alias: "db-1",
    hostname: "10.0.2.20",
    user: "postgres",
    port: 22,
    group: "Prod",
    source: "custom",
    tags: ["prod", "db"],
  },
];

// 1. create_diagram with tempId cross-references & layered left->right ordering
const createProposal: TopologyAiProposal = {
  proposalId: "topo-prop:1111aaaa",
  summary: "Dựng cụm Prod",
  mode: "create_diagram",
  diagramName: "Prod Cluster",
  operations: [
    { op: "add_service_node", tempId: "tmp:inet", serviceIcon: "internet", label: "Internet" },
    { op: "add_service_node", tempId: "tmp:lb", serviceIcon: "loadBalancer", label: "LB" },
    { op: "add_group", tempId: "tmp:app", title: "App Cluster" },
    { op: "add_machine_node", tempId: "tmp:web", hostId: "h-web1", groupId: "tmp:app" },
    { op: "add_service_node", tempId: "tmp:db", serviceIcon: "database", label: "PG" },
    { op: "add_edge", sourceNodeId: "tmp:inet", targetNodeId: "tmp:lb", label: "HTTPS" },
    { op: "add_edge", sourceNodeId: "tmp:lb", targetNodeId: "tmp:web", label: "HTTP" },
    { op: "add_edge", sourceNodeId: "tmp:web", targetNodeId: "tmp:db", label: "5432" },
  ],
  createdAt: 1700000000,
};

const created = buildTopologyPreview(null, createProposal, hosts);
check(created.mode === "create_diagram", "mode is create_diagram");
check(created.previewDiagram.name === "Prod Cluster", "diagram name matches");
check(created.stats.groupsAdded === 1, "groupsAdded === 1");
check(created.stats.nodesAdded === 4, "nodesAdded === 4");
check(created.stats.edgesAdded === 3, "edgesAdded === 3");
check(created.warnings.length === 0, "no warnings on valid create_diagram");

const inet = created.previewDiagram.nodes.find((n) => n.label === "Internet")!;
const lb = created.previewDiagram.nodes.find((n) => n.label === "LB")!;
const web = created.previewDiagram.nodes.find((n) => n.hostId === "h-web1")!;
const db = created.previewDiagram.nodes.find((n) => n.label === "PG")!;
check(inet.x < lb.x && lb.x < web.x && web.x < db.x, "left->right layered order");

const appGrp = created.previewDiagram.groups[0];
check(
  web.x >= appGrp.x &&
    web.x + NODE_WIDTH <= appGrp.x + appGrp.width &&
    web.y >= appGrp.y &&
    web.y + NODE_HEIGHT <= appGrp.y + appGrp.height,
  "group frame encloses member node",
);

// 2. Duplicate hostId reuses node and maps tempId; duplicate/self-loop edge skipped with warning
const base: TopologyDiagram = {
  id: "topo:base",
  name: "Existing",
  description: "",
  groups: [{ id: "g1", title: "Core", color: "#38bdf8", x: 100, y: 100, width: 320, height: 220 }],
  nodes: [
    {
      id: "n-web",
      kind: "machine",
      hostId: "h-web1",
      label: "web-1",
      subtitle: "deploy@10.0.1.10:22",
      serviceIcon: null,
      x: 160,
      y: 160,
      groupId: "g1",
      color: null,
    },
    {
      id: "n-db",
      kind: "machine",
      hostId: "h-db1",
      label: "db-1",
      subtitle: "postgres@10.0.2.20:22",
      serviceIcon: null,
      x: 520,
      y: 160,
      groupId: null,
      color: null,
    },
  ],
  edges: [
    {
      id: "e1",
      sourceNodeId: "n-web",
      targetNodeId: "n-db",
      label: "SQL",
      direction: "forward",
      style: "solid",
      color: "#38bdf8",
    },
  ],
  showAutoRoutes: true,
  createdDate: 1,
  updatedDate: 1,
};

const dupPreview = buildTopologyPreview(
  base,
  {
    proposalId: "topo-prop:2222bbbb",
    summary: "Dup check",
    mode: "update_active",
    baseDiagramId: "topo:base",
    operations: [
      { op: "add_machine_node", tempId: "tmp:dup", hostId: "h-web1" },
      { op: "add_edge", sourceNodeId: "tmp:dup", targetNodeId: "n-db", label: "sql" },
      { op: "add_edge", sourceNodeId: "tmp:dup", targetNodeId: "n-web", label: "self" },
    ],
    createdAt: 2,
  },
  hosts,
);
check(dupPreview.previewDiagram.nodes.length === 2, "duplicate host not added");
check(dupPreview.previewDiagram.edges.length === 1, "duplicate/self-loop edges skipped");
check(dupPreview.warnings.length === 3, "3 warnings emitted for duplicate/self-loop");

// 3. update_node distinguishes groupId: undefined vs null
const relabelPreview = buildTopologyPreview(
  base,
  {
    proposalId: "topo-prop:3333cccc",
    summary: "Detach and relabel",
    mode: "update_active",
    baseDiagramId: "topo:base",
    operations: [
      { op: "update_node", nodeId: "n-web", label: "web-primary" },
      { op: "update_node", nodeId: "n-db", color: "#34d399" },
    ],
    createdAt: 3,
  },
  hosts,
);
check(relabelPreview.previewDiagram.nodes.find((n) => n.id === "n-web")!.groupId === "g1", "omitted groupId kept");
check(relabelPreview.stats.nodesUpdated === 2, "nodesUpdated === 2");

const realDetach = buildTopologyPreview(
  base,
  {
    proposalId: "topo-prop:4444dddd",
    summary: "Detach web",
    mode: "update_active",
    baseDiagramId: "topo:base",
    operations: [{ op: "update_node", nodeId: "n-web", groupId: null }],
    createdAt: 4,
  },
  hosts,
);
check(realDetach.previewDiagram.nodes.find((n) => n.id === "n-web")!.groupId === null, "null groupId detaches");

// 4. delete_group preserves members; delete_node removes incident edges
const delPreview = buildTopologyPreview(
  base,
  {
    proposalId: "topo-prop:5555eeee",
    summary: "Delete group and db",
    mode: "update_active",
    baseDiagramId: "topo:base",
    operations: [
      { op: "delete_group", groupId: "g1" },
      { op: "delete_node", nodeId: "n-db" },
    ],
    createdAt: 5,
  },
  hosts,
);
check(delPreview.stats.groupsRemoved === 1, "groupsRemoved === 1");
check(delPreview.stats.nodesRemoved === 1, "nodesRemoved === 1");
check(delPreview.stats.edgesRemoved === 1, "edgesRemoved === 1");
check(delPreview.previewDiagram.nodes.length === 1, "remaining node preserved");
check(delPreview.previewDiagram.nodes[0].groupId === null, "member detached when group deleted");

// 5. Incremental placement preserves existing coordinates and puts source LB left of web-1
const incPreview = buildTopologyPreview(
  base,
  {
    proposalId: "topo-prop:6666ffff",
    summary: "Add LB in front",
    mode: "update_active",
    baseDiagramId: "topo:base",
    operations: [
      { op: "add_service_node", tempId: "tmp:lb", serviceIcon: "loadBalancer", label: "Nginx LB" },
      { op: "add_edge", sourceNodeId: "tmp:lb", targetNodeId: "n-web", label: "HTTPS" },
    ],
    createdAt: 6,
  },
  hosts,
);
const prevWeb = incPreview.previewDiagram.nodes.find((n) => n.id === "n-web")!;
const prevDb = incPreview.previewDiagram.nodes.find((n) => n.id === "n-db")!;
const addedLb = incPreview.previewDiagram.nodes.find((n) => n.label === "Nginx LB")!;
check(prevWeb.x === 160 && prevWeb.y === 160, "existing web-1 coords preserved");
check(prevDb.x === 520 && prevDb.y === 160, "existing db-1 coords preserved");
check(addedLb.x + NODE_WIDTH <= prevWeb.x, "LB placed left of web-1");

// 6. Invalid IDs warn without throwing + grid auto_arrange + describeTopologyAiOp
const badPreview = buildTopologyPreview(
  base,
  {
    proposalId: "topo-prop:7777gggg",
    summary: "Bad refs + grid",
    mode: "update_active",
    baseDiagramId: "topo:base",
    operations: [
      { op: "update_group", groupId: "nope", title: "X" },
      { op: "delete_edge", edgeId: "nope" },
      { op: "add_machine_node", hostId: "missing" },
      { op: "auto_arrange", layout: "grid" },
    ],
    createdAt: 7,
  },
  hosts,
);
check(badPreview.warnings.length === 3, "3 warnings for bad refs");
check(
  describeTopologyAiOp({ op: "add_machine_node", hostId: "h-web1" }, hosts, "vi").includes("web-1"),
  "describeTopologyAiOp resolves host alias",
);

// 7. Regression: explicit JSON nulls from older payloads never leak null into Rust-required String fields
const nullPayloadPreview = buildTopologyPreview(
  base,
  {
    proposalId: "topo-prop:8888hhhh",
    summary: "Null guard test",
    mode: "update_active",
    baseDiagramId: "topo:base",
    operations: [
      {
        op: "add_service_node",
        tempId: "tmp:svc-null",
        serviceIcon: "loadBalancer",
        label: "LB-Null",
        subtitle: null,
        color: null,
        groupId: null,
        tier: null,
      } as unknown as TopologyAiProposal["operations"][number],
      {
        op: "add_machine_node",
        hostId: "h-web1",
        groupId: null,
        color: null,
        tier: null,
      } as unknown as TopologyAiProposal["operations"][number],
      {
        op: "add_edge",
        sourceNodeId: "tmp:svc-null",
        targetNodeId: "n-web",
        label: null,
        color: null,
      } as unknown as TopologyAiProposal["operations"][number],
    ],
    createdAt: 8,
  },
  hosts,
);
const pd = nullPayloadPreview.previewDiagram;
check(typeof pd.name === "string" && typeof pd.description === "string", "diagram strings non-null");
for (const g of pd.groups) {
  check(typeof g.title === "string" && typeof g.color === "string", "group strings non-null");
}
for (const n of pd.nodes) {
  check(typeof n.label === "string" && typeof n.subtitle === "string", "node strings non-null");
}
for (const e of pd.edges) {
  check(
    typeof e.label === "string" &&
      typeof e.color === "string" &&
      typeof e.direction === "string" &&
      typeof e.style === "string" &&
      (e.routing === undefined || typeof e.routing === "string"),
    "edge strings non-null",
  );
}
const addedNullEdge = pd.edges.find((e) => e.id !== "e1")!;
check(addedNullEdge.routing === "curved", "added edge routing defaults to curved");
const lbNull = pd.nodes.find((n) => n.label === "LB-Null")!;
check(lbNull.subtitle === "Nginx / HAProxy :443", "null subtitle falls back to preset");
check(pd.nodes.find((n) => n.id === "n-web")!.groupId === "g1", "null groupId on add_machine_node reuse keeps group");

console.log("topologyAi.check.ts passed");
