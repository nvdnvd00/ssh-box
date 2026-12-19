// Self-check for Wave 2 utilities. Run: node src/wave2.check.ts
import {
  countSavedWorkspacePanes,
  materializeWorkspaceTabs,
  serializeTabsToWorkspace,
} from "./utils/workspaces.ts";
import {
  appendDockerLogChunk,
  classifyDockerLogLine,
  filterDockerLogLines,
  stripAnsiCodes,
} from "./utils/dockerLogs.ts";
import {
  buildFolderTree,
  flattenFolderOptions,
  folderMatchesFilter,
  getParentFolderPath,
  normalizeFolderPath,
  renameFolderPath,
  splitFolderSegments,
} from "./utils/hostFolders.ts";
import type { HostEntry, MachineGroup, WorkspaceTab } from "./types.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

const hosts: HostEntry[] = [
  {
    id: "custom:api",
    alias: "api-1",
    hostname: "10.0.0.1",
    user: "root",
    port: 22,
    group: "Production/EU",
    source: "custom",
  },
  {
    id: "custom:db",
    alias: "db-1",
    hostname: "10.0.0.2",
    user: "postgres",
    port: 5432,
    group: "Production/EU/DB",
    source: "custom",
  },
  {
    id: "sshcfg:edge",
    alias: "edge",
    hostname: "198.51.100.7",
    user: "ubuntu",
    port: 22,
    group: "~/.ssh/config",
    source: "sshconfig",
  },
];

// 1. Saved Workspaces serialize + materialize
const openTabs: WorkspaceTab[] = [
  {
    id: "tab-1",
    title: "Prod Ops",
    activePaneId: "p-1",
    root: {
      type: "split",
      id: "split-1",
      direction: "vertical",
      ratio: 0.95, // should clamp to 0.85
      first: {
        type: "leaf",
        paneId: "p-1",
        kind: "ssh",
        host: hosts[0],
        passwordOverride: "TOP_SECRET_MUST_NOT_PERSIST",
        title: "root@api-1",
        status: "connected",
        reconnectNonce: 3,
      },
      second: {
        type: "split",
        id: "split-2",
        direction: "horizontal",
        ratio: 0.4,
        first: {
          type: "leaf",
          paneId: "p-2",
          kind: "ssh",
          host: {
            id: "quick:dev@10.9.9.9:2222",
            alias: "quick-box",
            hostname: "10.9.9.9",
            user: "dev",
            port: 2222,
            group: "Quick Connect",
            source: "custom",
          },
          passwordOverride: "ANOTHER_SECRET",
          title: "dev@10.9.9.9",
          status: "connected",
          reconnectNonce: 1,
          startupCommand: "htop",
        },
        second: {
          type: "leaf",
          paneId: "p-3",
          kind: "local",
          title: "Local",
          status: "connected",
          reconnectNonce: 0,
        },
      },
    },
  },
  {
    id: "tab-2",
    title: "Gone",
    activePaneId: "p-4",
    root: {
      type: "leaf",
      paneId: "p-4",
      kind: "ssh",
      host: { ...hosts[0], id: "custom:deleted" },
      title: "deleted",
      status: "disconnected",
      reconnectNonce: 0,
    },
  },
];

const serialized = serializeTabsToWorkspace(openTabs, "tab-2");
const rawJson = JSON.stringify(serialized);
check(!rawJson.includes("TOP_SECRET_MUST_NOT_PERSIST"), "must strip passwordOverride");
check(!rawJson.includes("ANOTHER_SECRET"), "must strip quick host passwordOverride");
check(serialized.activeTabIndex === 1, "preserves activeTabIndex");

const ws = {
  id: "ws:1",
  name: "Ops",
  remark: "",
  tabs: serialized.tabs,
  activeTabIndex: 0,
  createdDate: 100,
};
check(countSavedWorkspacePanes(ws) === 4, "counts all panes recursively");

// Materialize with allowLocal=false: skips local pane + deleted host tab, collapses split cleanly
const mat = materializeWorkspaceTabs(ws, hosts, false);
check(mat.tabs.length === 1, "empty tab whose host was deleted must be dropped");
check(mat.skippedPanes === 2, "must count deleted host and disallowed local pane as skipped");
const root = mat.tabs[0].root;
check(root.type === "split" && root.ratio === 0.85, "split ratio should be clamped to 0.85");
check(root.type === "split" && root.first.type === "leaf" && root.first.paneId !== "p-1", "must mint fresh paneId");
check(root.type === "split" && root.second.type === "leaf" && root.second.startupCommand === "htop", "single-child split collapses and preserves startupCommand");

// 2. Docker Live Logs chunking, ANSI stripping & filtering
check(
  stripAnsiCodes("\x1b[32mINFO\x1b[0m server ready") === "INFO server ready",
  "strips ANSI escape codes cleanly",
);
let logLines: string[] = [];
let rem = "";
const c1 = appendDockerLogChunk(logLines, rem, "line1\r\nlin", 3);
logLines = c1.lines;
rem = c1.remainder;
check(logLines.length === 1 && logLines[0] === "line1" && rem === "lin", "buffers incomplete trailing line");
const c2 = appendDockerLogChunk(logLines, rem, "e2\nline3\nline4\n", 3);
logLines = c2.lines;
rem = c2.remainder;
check(
  JSON.stringify(logLines) === JSON.stringify(["line2", "line3", "line4"]) && rem === "",
  "stitches split chunk and enforces maxLines ring buffer",
);
check(
  filterDockerLogLines(["\x1b[31mERROR\x1b[0m boom", "INFO ok"], "error").length === 1,
  "filters ignoring ANSI sequences and case",
);
check(classifyDockerLogLine("\x1b[31mERROR\x1b[0m db timeout") === "error", "classifies ERROR lines");
check(classifyDockerLogLine("fatal: crash loop") === "error", "classifies fatal lines as error");
check(classifyDockerLogLine("WARN retrying request") === "warn", "classifies WARN lines");
check(classifyDockerLogLine("INFO listening on :8080") === "info", "classifies INFO lines");
check(classifyDockerLogLine("plain heartbeat line") === "default", "classifies unmarked lines as default");

// 3. Nested Host Folders & ~/.ssh/config atomicity
check(normalizeFolderPath("  Production / EU // ") === "Production/EU", "normalizes folder path");
check(normalizeFolderPath("~/.ssh/config") === "~/.ssh/config", "keeps ~/.ssh/config verbatim");
check(
  JSON.stringify(splitFolderSegments("~/.ssh/config")) === JSON.stringify(["~/.ssh/config"]),
  "~/.ssh/config must be a single atomic segment",
);
check(
  JSON.stringify(splitFolderSegments("Production/EU/DB")) === JSON.stringify(["Production", "EU", "DB"]),
  "splits nested folder path into segments",
);
check(getParentFolderPath("Production/EU/DB") === "Production/EU", "parent of nested folder");
check(getParentFolderPath("Production") === null, "parent of root folder is null");
check(getParentFolderPath("~/.ssh/config") === null, "parent of ~/.ssh/config is null");
check(folderMatchesFilter("Production/EU/DB", "Production"), "parent filter includes descendants");
check(!folderMatchesFilter("Production2", "Production"), "prefix check must respect slash boundary");
check(!folderMatchesFilter("~/.ssh/config", "~/.ssh"), "~/.ssh must not match ~/.ssh/config");
check(renameFolderPath("Production/EU/DB", "Production", "Cloud") === "Cloud/EU/DB", "renames subtree path");

const groups: MachineGroup[] = [
  { id: "g1", name: "Empty/Child", remark: "", createdDate: 0 },
];
const tree = buildFolderTree(groups, hosts);
check(tree.length === 3, "tree should have Empty, Production, and ~/.ssh/config roots");
check(tree[tree.length - 1].fullPath === "~/.ssh/config" && tree[tree.length - 1].isSpecial === true, "~/.ssh/config sorts last and is marked special");
const prod = tree.find((n) => n.name === "Production")!;
check(prod.totalCount === 2 && prod.directCount === 0, "Production recursive count should equal 2");
check(prod.children[0].name === "EU" && prod.children[0].directCount === 1 && prod.children[0].totalCount === 2, "EU counts direct + DB child");
const opts = flattenFolderOptions(tree);
check(opts.some((o) => o.value === "Production/EU/DB"), "flattened options include leaf nested folder");

console.log("wave2: all checks passed");
