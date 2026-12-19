// Self-check for Wave 3 utilities. Run: node src/wave3.check.ts
import {
  formatRouteBadge,
  formatRouteTooltip,
  resolveConnectionRoute,
} from "./utils/connectionRoute.ts";
import {
  compileHighlightRules,
  DEFAULT_HIGHLIGHT_RULES,
  findHighlightSpans,
  sanitizeHighlightRules,
  splitLineWithHighlights,
} from "./utils/highlightRules.ts";
import {
  clearFinishedTransfers,
  createTransferQueueItem,
  enqueueTransfers,
  markTransferCancelled,
  markTransferCompleted,
  markTransferFailed,
  markTransferRunning,
  removeTransferItem,
  retryAllFailed,
  retryTransferItem,
  summarizeTransferQueue,
  updateTransferProgress,
} from "./utils/transferQueue.ts";
import {
  computeReconnectDelaySecs,
  shouldAutoReconnect,
} from "./utils/terminalReconnect.ts";
import { filterSessionLogLines } from "./utils/sessionLogs.ts";
import { parseAppSettings } from "./themes.ts";
import type { ConnectionProxyProfile, HostEntry } from "./types.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

// 1. Connection Route Resolution & Formatting
const proxies: ConnectionProxyProfile[] = [
  {
    id: "proxy:s5",
    name: "Corp SOCKS",
    remark: "",
    proxyType: "socks5",
    host: "127.0.0.1",
    port: 1080,
    authenticationMethod: "none",
    username: "",
    createdDate: 0,
  },
  {
    id: "proxy:http",
    name: "Corp HTTP",
    remark: "",
    proxyType: "httpConnect",
    host: "127.0.0.1",
    port: 8080,
    authenticationMethod: "usernamePassword",
    username: "ops",
    createdDate: 0,
  },
];

const bastion: HostEntry = {
  id: "custom:bastion",
  alias: "bastion",
  hostname: "203.0.113.1",
  user: "jump",
  port: 22,
  group: "Infra",
  source: "custom",
};
const mid: HostEntry = {
  id: "custom:mid",
  alias: "mid",
  hostname: "10.0.0.2",
  user: "ops",
  port: 22,
  jumpHostId: "custom:bastion",
  group: "Infra",
  source: "custom",
};
const appDirect: HostEntry = {
  id: "custom:direct",
  alias: "direct",
  hostname: "10.0.0.10",
  user: "root",
  port: 22,
  group: "Prod",
  source: "custom",
};
const appViaBastion: HostEntry = {
  id: "custom:app-b",
  alias: "app-b",
  hostname: "10.0.1.10",
  user: "ubuntu",
  port: 22,
  jumpHostId: "custom:bastion",
  group: "Prod",
  source: "custom",
};
const appViaMulti: HostEntry = {
  id: "custom:app-m",
  alias: "app-m",
  hostname: "10.0.2.10",
  user: "ubuntu",
  port: 22,
  jumpHostId: "custom:mid",
  proxyProfileId: "proxy:s5",
  group: "Prod",
  source: "custom",
};
const appViaHttp: HostEntry = {
  id: "custom:app-h",
  alias: "app-h",
  hostname: "10.0.3.10",
  user: "ubuntu",
  port: 22,
  proxyProfileId: "proxy:http",
  group: "Prod",
  source: "custom",
};
const selfCycle: HostEntry = {
  id: "custom:self",
  alias: "self",
  hostname: "10.0.4.1",
  user: "root",
  port: 22,
  jumpHostId: "custom:self",
  group: "Test",
  source: "custom",
};
const cycA: HostEntry = {
  id: "custom:ca",
  alias: "ca",
  hostname: "10.0.4.2",
  user: "root",
  port: 22,
  jumpHostId: "custom:cb",
  group: "Test",
  source: "custom",
};
const cycB: HostEntry = {
  id: "custom:cb",
  alias: "cb",
  hostname: "10.0.4.3",
  user: "root",
  port: 22,
  jumpHostId: "custom:ca",
  group: "Test",
  source: "custom",
};

const allHosts = [bastion, mid, appDirect, appViaBastion, appViaMulti, appViaHttp, selfCycle, cycA, cycB];

const rDirect = resolveConnectionRoute(appDirect, allHosts, proxies);
check(rDirect.isDirect && !rDirect.hasCycle && formatRouteBadge(rDirect, "en") === "", "direct host badge should be empty");
check(formatRouteTooltip(rDirect, "vi") === "Kết nối trực tiếp", "direct tooltip VI");

const rSingle = resolveConnectionRoute(appViaBastion, allHosts, proxies);
check(!rSingle.isDirect && rSingle.hops.join(",") === "bastion", "single bastion hop");
check(formatRouteBadge(rSingle, "en") === "via bastion", "single bastion badge");

const rMulti = resolveConnectionRoute(appViaMulti, allHosts, proxies);
check(rMulti.proxyType === "socks5" && rMulti.hops.join(",") === "bastion,mid", "multi-hop + SOCKS5 route order");
check(formatRouteBadge(rMulti, "en") === "via SOCKS5 → bastion → mid", "multi-hop + SOCKS5 badge");
check(formatRouteTooltip(rMulti, "en").includes("Corp SOCKS (SOCKS5)"), "tooltip includes proxy name");
check(formatRouteTooltip(rMulti, "vi").startsWith("Lộ trình:"), "VI tooltip uses Vietnamese prefix");

const rHttp = resolveConnectionRoute(appViaHttp, allHosts, proxies);
check(formatRouteBadge(rHttp, "en") === "via HTTP", "HTTP CONNECT badge");

const rSelf = resolveConnectionRoute(selfCycle, allHosts, proxies);
check(rSelf.hasCycle && formatRouteBadge(rSelf, "en") === "Jump cycle", "self cycle detected");
check(formatRouteBadge(rSelf, "vi") === "Lỗi vòng lặp jump", "self cycle VI badge");

const rTwo = resolveConnectionRoute(cycA, allHosts, proxies);
check(rTwo.hasCycle && rTwo.cyclePath.includes("cb"), "2-node cycle detected");

// 2. Keyword Highlight Rules
check(DEFAULT_HIGHLIGHT_RULES.length === 4, "default rules include ERROR, FATAL, WARN, PROD");
check(
  DEFAULT_HIGHLIGHT_RULES.some((r) => r.pattern === "ERROR" && r.color === "danger") &&
    DEFAULT_HIGHLIGHT_RULES.some((r) => r.pattern === "FATAL" && r.color === "danger") &&
    DEFAULT_HIGHLIGHT_RULES.some((r) => r.pattern === "WARN" && r.color === "warning") &&
    DEFAULT_HIGHLIGHT_RULES.some((r) => r.pattern === "PROD" && r.color === "purple"),
  "default highlight patterns and semantic colors match spec",
);

const customRules = [
  { id: "r1", pattern: "ERR-\\d+", color: "danger" as const, isRegex: true, caseSensitive: false, enabled: true },
  { id: "r2", pattern: "PROD", color: "purple" as const, isRegex: false, caseSensitive: true, enabled: true },
  { id: "r3", pattern: "[invalid", color: "warning" as const, isRegex: true, caseSensitive: false, enabled: true },
  { id: "r4", pattern: "^", color: "info" as const, isRegex: true, caseSensitive: false, enabled: true },
  { id: "r5", pattern: "WARN", color: "warning" as const, isRegex: false, caseSensitive: false, enabled: false },
];
const compiled = compileHighlightRules(customRules);
check(compiled[2].error !== null && compiled[2].regex === null, "invalid regex must report error safely without throwing");

const sample = "2026-12-19 PROD api err-502 WARN prod";
const spans = findHighlightSpans(sample, compiled);
check(spans.length === 2, "only enabled case-valid rules match (PROD + err-502, skips WARN and lowercase prod and zero-length ^)");
check(spans[0].color === "purple" && sample.slice(spans[0].start, spans[0].end) === "PROD", "case-sensitive PROD matched");
check(spans[1].color === "danger" && sample.slice(spans[1].start, spans[1].end) === "err-502", "regex err-502 matched");

const segsNoSearch = splitLineWithHighlights(sample, compiled, "");
check(segsNoSearch.map((s) => s.text).join("") === sample, "splitLineWithHighlights preserves exact text (no search)");
const segsWithSearch = splitLineWithHighlights(sample, compiled, "502");
check(segsWithSearch.map((s) => s.text).join("") === sample, "splitLineWithHighlights preserves exact text (with overlapping search)");
check(segsWithSearch.some((s) => s.kind === "search" && s.text === "502"), "search query takes visual precedence over overlapping rule");

const sanitizedFallback = sanitizeHighlightRules("corrupt");
check(sanitizedFallback.length === DEFAULT_HIGHLIGHT_RULES.length, "sanitizeHighlightRules falls back to defaults on invalid input");
const sanitizedCustom = sanitizeHighlightRules([{ pattern: "OK", color: "not-a-color" }]);
check(sanitizedCustom.length === 1 && sanitizedCustom[0].color === "warning" && sanitizedCustom[0].enabled === true, "sanitizeHighlightRules normalizes invalid color and missing enabled flag");

// 3. SFTP Transfer Queue state machine
let q = enqueueTransfers([], [
  createTransferQueueItem({ id: "t1", direction: "upload", fileName: "a.tar", sourceHostId: "local", sourcePath: "/a.tar", targetHostId: "h1", targetDir: "/tmp", preferFastSync: true }),
  createTransferQueueItem({ id: "t2", direction: "download", fileName: "b.log", sourceHostId: "h1", sourcePath: "/b.log", targetHostId: "local", targetDir: "/tmp", preferFastSync: false }),
  createTransferQueueItem({ id: "t3", direction: "upload", fileName: "c.env", sourceHostId: "local", sourcePath: "/c.env", targetHostId: "h1", targetDir: "/etc", preferFastSync: true }),
]);
check(q.length === 3 && summarizeTransferQueue(q).queued === 3, "enqueue adds 3 queued items");

q = markTransferRunning(q, "t1");
q = updateTransferProgress(q, "t1", {
  transferId: "t1",
  fileName: "a.tar",
  direction: "upload",
  mode: "fast_sync",
  modeDetail: "zstream",
  bytesTransferred: 500,
  totalBytes: 1000,
  speedBytesPerSec: 2500,
  percent: 50,
  status: "running",
});
let sum = summarizeTransferQueue(q);
check(sum.running === 1 && sum.queued === 2 && sum.activeSpeedBytesPerSec === 2500 && sum.overallPercent === 17, "running progress summary");

q = markTransferCompleted(q, "t1", 1000, 5000, "fast_sync", "done");
q = markTransferFailed(q, "t2", "network reset");
q = markTransferCancelled(q, "t3");
sum = summarizeTransferQueue(q);
check(sum.completed === 1 && sum.failed === 1 && sum.cancelled === 1, "completed/failed/cancelled counts");

q = retryTransferItem(q, "t2");
check(q.find((i) => i.id === "t2")?.status === "queued" && !q.find((i) => i.id === "t2")?.errorMessage, "retryTransferItem resets failed item to queued");

q = markTransferFailed(q, "t2", "boom");
q = retryAllFailed(q);
check(q.filter((i) => i.status === "queued").length === 2, "retryAllFailed requeues failed and cancelled items");

q = clearFinishedTransfers(q);
check(q.length === 2 && q.every((i) => i.status === "queued"), "clearFinishedTransfers removes completed item");

q = removeTransferItem(q, "t3");
check(q.length === 1 && q[0].id === "t2", "removeTransferItem removes target item");

// 4. Terminal Auto-Reconnect backoff & eligibility
check(computeReconnectDelaySecs(1) === 2, "attempt 1 = 2s");
check(computeReconnectDelaySecs(2) === 4, "attempt 2 = 4s");
check(computeReconnectDelaySecs(3) === 8, "attempt 3 = 8s");
check(computeReconnectDelaySecs(4) === 16, "attempt 4 = 16s");
check(computeReconnectDelaySecs(5) === 30, "attempt 5 = 30s");
check(computeReconnectDelaySecs(9) === 30, "attempt 9 capped at 30s");

check(!shouldAutoReconnect("clean exit", 0), "exitStatus 0 must not auto-reconnect");
check(!shouldAutoReconnect("Authentication failed for root@10.0.0.1", null), "auth failure must not auto-reconnect");
check(!shouldAutoReconnect("REMOTE HOST IDENTIFICATION HAS CHANGED!", null), "host key mismatch must not auto-reconnect");
check(!shouldAutoReconnect("Jump host cycle detected involving 'a'", null), "jump cycle must not auto-reconnect");
check(shouldAutoReconnect("SSH transport disconnected", null), "transport drop should auto-reconnect");
check(shouldAutoReconnect("Connection timed out to 10.0.0.1:22", 255), "non-zero exit timeout should auto-reconnect");

// 5. Session Logs filtering
const rawLogLines = [
  "\x1b[32mINFO\x1b[0m server started on :8080",
  "\x1b[31mERROR\x1b[0m database connection lost",
  "\x1b[33mWARN\x1b[0m retrying query #2",
  "plain debug output",
];
const allLog = filterSessionLogLines(rawLogLines, "", "all");
check(allLog.length === 4 && allLog[0].text === "INFO server started on :8080", "strips ANSI and keeps all lines");
const errOnly = filterSessionLogLines(rawLogLines, "", "error");
check(errOnly.length === 1 && errOnly[0].lineNumber === 2, "error filter preserves 1-based line number");
const warnQuery = filterSessionLogLines(rawLogLines, "query", "warn");
check(warnQuery.length === 1 && warnQuery[0].lineNumber === 3, "combines level filter and case-insensitive query");

// 6. Backward compatibility of parseAppSettings with Wave 2 settings.json
const legacySettings = parseAppSettings({
  language: "en",
  fastSyncEnabled: false,
  copyOnSelect: true,
});
check(legacySettings.language === "en" && legacySettings.fastSyncEnabled === false && legacySettings.copyOnSelect === true, "preserves existing settings fields");
check(legacySettings.autoReconnectEnabled === true, "defaults autoReconnectEnabled to true");
check(legacySettings.highlightRulesEnabled === true, "defaults highlightRulesEnabled to true");
check(legacySettings.highlightRules.length === DEFAULT_HIGHLIGHT_RULES.length, "defaults highlightRules when absent in legacy JSON");

console.log("wave3: all checks passed");
