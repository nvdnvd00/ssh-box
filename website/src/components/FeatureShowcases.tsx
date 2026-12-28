import { useState } from "react";
import {
  Activity,
  Check,
  Container,
  FolderOpen,
  Lock,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { Lang } from "../content";

/* ============================================================================
   1. CLUSTER TOPOLOGY STUDIO DEMO
   ============================================================================ */

interface TopoNode {
  id: string;
  label: string;
  cluster: "external" | "edge" | "core";
  role: string;
  runtime: string;
  env: "EXT" | "PROD";
  port: string;
  domain: string;
  x: number;
  y: number;
  accent: string;
  noteEn: string;
  noteVi: string;
}

interface TopoEdge {
  from: string;
  to: string;
  label: string;
  crossVps?: boolean;
  external?: boolean;
}

const TOPO_NODES: TopoNode[] = [
  {
    id: "cf",
    label: "cloudflare",
    cluster: "external",
    role: "DNS / WAF",
    runtime: "Edge CDN",
    env: "EXT",
    port: ":443",
    domain: "api.zmon.me",
    x: 92,
    y: 165,
    accent: "#22d3ee",
    noteEn: "- Proxy enabled (Full strict TLS)\n- Rate limit rule: 90 req/m on /v2/*",
    noteVi: "- Bật Proxy (Full strict TLS)\n- Giới hạn tốc độ: 90 req/m trên /v2/*",
  },
  {
    id: "nginx",
    label: "nginx-edge",
    cluster: "edge",
    role: "Reverse Proxy",
    runtime: "Docker",
    env: "PROD",
    port: ":443",
    domain: "prod-edge-01",
    x: 278,
    y: 165,
    accent: "#3b82f6",
    noteEn: "- HTTP/3 enabled\n- Upstream keepalive 64 conns",
    noteVi: "- Đã bật HTTP/3\n- Upstream keepalive 64 kết nối",
  },
  {
    id: "api",
    label: "api-gateway",
    cluster: "core",
    role: "API Service",
    runtime: "Node 22",
    env: "PROD",
    port: ":8080",
    domain: "prod-core-02",
    x: 495,
    y: 105,
    accent: "#6366f1",
    noteEn: "- Auto-restart: unless-stopped\n- Connected via bastion-sg ProxyJump",
    noteVi: "- Tự khởi động lại: unless-stopped\n- Kết nối qua ProxyJump bastion-sg",
  },
  {
    id: "worker",
    label: "job-worker",
    cluster: "core",
    role: "Queue Worker",
    runtime: "Rust",
    env: "PROD",
    port: "internal",
    domain: "prod-core-02",
    x: 495,
    y: 230,
    accent: "#a78bfa",
    noteEn: "- Consumes Redis streams\n- Max concurrency: 8 threads",
    noteVi: "- Xử lý hàng đợi Redis streams\n- Đồng thời tối đa: 8 luồng",
  },
  {
    id: "pg",
    label: "postgres-16",
    cluster: "core",
    role: "Primary DB",
    runtime: "Docker",
    env: "PROD",
    port: ":5432",
    domain: "db.internal",
    x: 688,
    y: 105,
    accent: "#34d399",
    noteEn: "- Daily WAL snapshot to S3\n- Local PF tunnel: :5432 → db:5432",
    noteVi: "- Backup WAL hằng ngày lên S3\n- Tunnel nội bộ: :5432 → db:5432",
  },
  {
    id: "redis",
    label: "redis-7",
    cluster: "core",
    role: "Cache / Queue",
    runtime: "Docker",
    env: "PROD",
    port: ":6379",
    domain: "cache.internal",
    x: 688,
    y: 230,
    accent: "#f59e0b",
    noteEn: "- AOF persistence everysec\n- maxmemory-policy: allkeys-lru",
    noteVi: "- Lưu AOF mỗi giây\n- maxmemory-policy: allkeys-lru",
  },
];

const TOPO_EDGES: TopoEdge[] = [
  { from: "cf", to: "nginx", label: "HTTPS", external: true },
  { from: "nginx", to: "api", label: "ProxyJump", crossVps: true },
  { from: "nginx", to: "worker", label: "gRPC", crossVps: true },
  { from: "api", to: "pg", label: "PF :5432" },
  { from: "api", to: "redis", label: ":6379" },
  { from: "worker", to: "redis", label: "stream" },
  { from: "worker", to: "pg", label: "batch" },
];

export function TopologyStudioDemo({ lang }: { lang: Lang }) {
  const isVi = lang === "vi";
  const [selectedId, setSelectedId] = useState<string>("api");
  const [filter, setFilter] = useState<"all" | "focus" | "external" | "cross">(
    "all",
  );
  const [inspectorTab, setInspectorTab] = useState<"details" | "note">("details");
  const [scanning, setScanning] = useState(false);

  const selected =
    TOPO_NODES.find((n) => n.id === selectedId) ?? TOPO_NODES[2];

  const neighborIds = new Set<string>([selectedId]);
  const connectedEdges = TOPO_EDGES.filter((e) => {
    const hits = e.from === selectedId || e.to === selectedId;
    if (hits) {
      neighborIds.add(e.from);
      neighborIds.add(e.to);
    }
    return hits;
  });

  const handleScan = () => {
    setScanning(true);
    window.setTimeout(() => setScanning(false), 900);
  };

  const edgeVisible = (e: TopoEdge) => {
    if (filter === "external") return Boolean(e.external);
    if (filter === "cross") return Boolean(e.crossVps);
    if (filter === "focus") return e.from === selectedId || e.to === selectedId;
    return true;
  };

  const nodeDimmed = (n: TopoNode) => {
    if (filter === "external") return n.cluster !== "external" && n.id !== "nginx";
    if (filter === "cross") return n.id !== "nginx" && n.id !== "api" && n.id !== "worker";
    if (filter === "focus") return !neighborIds.has(n.id);
    return false;
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl shadow-slate-900/10 dark:shadow-black/50">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-slate-100/90 px-4 py-2.5 dark:bg-[#080a0f]">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", en: "All", vi: "Tất cả" },
              { id: "focus", en: "1-Hop Focus", vi: "Tập trung 1-Hop" },
              { id: "external", en: "External", vi: "External" },
              { id: "cross", en: "Cross-VPS", vi: "Xuyên VPS" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                filter === f.id
                  ? "bg-blue-600 text-white"
                  : "border border-[var(--border)] bg-[var(--surface)] text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {isVi ? f.vi : f.en}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-[11px] text-slate-500 sm:inline dark:text-slate-400">
            6 nodes · 7 routes
          </span>
          <button
            type="button"
            onClick={handleScan}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:text-cyan-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
            <span>
              {scanning
                ? isVi
                  ? "Đang quét..."
                  : "Scanning..."
                : isVi
                  ? "Auto-Map"
                  : "Auto-Map Scan"}
            </span>
          </button>
        </div>
      </div>

      {/* Canvas + Inspector */}
      <div className="grid lg:grid-cols-12">
        <div className="overflow-x-auto bg-[#0b0e14] p-3 lg:col-span-8">
          <svg
            viewBox="0 0 780 320"
            className="h-auto w-full min-w-[600px]"
            role="img"
            aria-label={
              isVi
                ? "Sơ đồ cụm mạng tương tác SSH Box"
                : "Interactive SSH Box cluster topology canvas"
            }
          >
            {/* Subtle dot background */}
            <defs>
              <pattern
                id="topoDots"
                width="22"
                height="22"
                patternUnits="userSpaceOnUse"
              >
                <circle cx="1" cy="1" r="1" fill="#334155" fillOpacity="0.45" />
              </pattern>
            </defs>
            <rect width="780" height="320" fill="url(#topoDots)" />

            {/* Cluster boxes */}
            <rect
              x="22"
              y="72"
              width="140"
              height="186"
              rx="14"
              fill="#0f172a"
              fillOpacity="0.55"
              stroke="#22d3ee"
              strokeOpacity="0.35"
              strokeDasharray="5 4"
            />
            <text
              x="34"
              y="92"
              fill="#67e8f9"
              fontSize="10"
              fontFamily="ui-monospace, monospace"
              fontWeight="700"
            >
              EXTERNAL
            </text>

            <rect
              x="198"
              y="72"
              width="160"
              height="186"
              rx="14"
              fill="#0f172a"
              fillOpacity="0.65"
              stroke="#3b82f6"
              strokeOpacity="0.45"
            />
            <text
              x="210"
              y="92"
              fill="#93c5fd"
              fontSize="10"
              fontFamily="ui-monospace, monospace"
              fontWeight="700"
            >
              VPS · prod-edge-01
            </text>
            <text
              x="210"
              y="106"
              fill="#64748b"
              fontSize="9"
              fontFamily="ui-monospace, monospace"
            >
              2 vCPU · 4 GB
            </text>

            <rect
              x="408"
              y="32"
              width="350"
              height="256"
              rx="14"
              fill="#0f172a"
              fillOpacity="0.65"
              stroke="#6366f1"
              strokeOpacity="0.45"
            />
            <text
              x="422"
              y="52"
              fill="#a5b4fc"
              fontSize="10"
              fontFamily="ui-monospace, monospace"
              fontWeight="700"
            >
              VPS · prod-core-02
            </text>
            <text
              x="422"
              y="66"
              fill="#64748b"
              fontSize="9"
              fontFamily="ui-monospace, monospace"
            >
              8 vCPU · 16 GB · bastion-sg
            </text>

            {/* Edges */}
            {TOPO_EDGES.map((e) => {
              const from = TOPO_NODES.find((n) => n.id === e.from)!;
              const to = TOPO_NODES.find((n) => n.id === e.to)!;
              const active =
                e.from === selectedId || e.to === selectedId;
              const visible = edgeVisible(e);
              const mx = (from.x + to.x) / 2;
              const d = `M ${from.x} ${from.y} C ${mx} ${from.y}, ${mx} ${to.y}, ${to.x} ${to.y}`;
              return (
                <g
                  key={`${e.from}-${e.to}`}
                  opacity={visible ? (active ? 1 : 0.45) : 0.1}
                  className="transition-opacity duration-300"
                >
                  <path
                    d={d}
                    fill="none"
                    stroke={active ? "#22d3ee" : "#475569"}
                    strokeWidth={active ? 2.2 : 1.4}
                  />
                  {active && visible && (
                    <path
                      d={d}
                      fill="none"
                      stroke="#a5f3fc"
                      strokeWidth="2"
                      strokeDasharray="6 8"
                      className="dash-flow"
                    />
                  )}
                </g>
              );
            })}

            {/* Nodes */}
            {TOPO_NODES.map((n) => {
              const isSelected = n.id === selectedId;
              const dimmed = nodeDimmed(n);
              return (
                <g
                  key={n.id}
                  onClick={() => setSelectedId(n.id)}
                  opacity={dimmed ? 0.25 : 1}
                  className="cursor-pointer transition-opacity duration-300"
                >
                  <rect
                    x={n.x - 58}
                    y={n.y - 26}
                    width="116"
                    height="52"
                    rx="10"
                    fill="#111827"
                    stroke={isSelected ? n.accent : "#334155"}
                    strokeWidth={isSelected ? 2 : 1.2}
                  />
                  <rect
                    x={n.x - 58}
                    y={n.y - 26}
                    width="5"
                    height="52"
                    rx="3"
                    fill={n.accent}
                  />
                  <text
                    x={n.x - 45}
                    y={n.y - 4}
                    fill="#f8fafc"
                    fontSize="11"
                    fontFamily="ui-monospace, monospace"
                    fontWeight="700"
                  >
                    {n.label}
                  </text>
                  <text
                    x={n.x - 45}
                    y={n.y + 13}
                    fill="#94a3b8"
                    fontSize="9.5"
                    fontFamily="ui-monospace, monospace"
                  >
                    {n.runtime} · {n.port}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Right Inspector */}
        <aside className="flex flex-col border-t border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-4 lg:border-t-0 lg:border-l">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: selected.accent }}
              />
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                {selected.label}
              </span>
            </div>
            <span className="rounded bg-blue-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-700 dark:text-blue-300">
              {selected.env}
            </span>
          </div>

          <div className="mt-3 inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setInspectorTab("details")}
              className={`flex-1 cursor-pointer rounded-md px-2.5 py-1 transition ${
                inspectorTab === "details"
                  ? "bg-[var(--surface)] font-semibold text-slate-900 shadow-xs dark:text-slate-100"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              {isVi ? "Chi tiết" : "Details"}
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab("note")}
              className={`flex-1 cursor-pointer rounded-md px-2.5 py-1 transition ${
                inspectorTab === "note"
                  ? "bg-[var(--surface)] font-semibold text-slate-900 shadow-xs dark:text-slate-100"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              {isVi ? "Ghi chú" : "Markdown Note"}
            </button>
          </div>

          {inspectorTab === "details" ? (
            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 p-2">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    Role
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">
                    {selected.role}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 p-2">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    Port / Host
                  </div>
                  <div className="mt-0.5 font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {selected.port}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {isVi ? "Liên kết 1-hop" : "1-Hop Links"}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {connectedEdges.map((e) => {
                    const targetId =
                      e.from === selected.id ? e.to : e.from;
                    return (
                      <button
                        key={`${e.from}-${e.to}`}
                        type="button"
                        onClick={() => setSelectedId(targetId)}
                        className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 font-mono text-[10px] text-slate-700 transition hover:border-cyan-500/50 hover:text-cyan-600 dark:text-slate-300 dark:hover:text-cyan-300"
                      >
                        {e.from === selected.id ? "→" : "←"} {targetId} ({e.label})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isVi
                  ? "Nhấn vào bất kỳ node nào trên sơ đồ để xem luồng kết nối."
                  : "Click any node on the canvas to highlight 1-hop routes."}
              </div>
            </div>
          ) : (
            <pre className="mt-4 flex-1 whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
              {isVi ? selected.noteVi : selected.noteEn}
            </pre>
          )}
        </aside>
      </div>
    </div>
  );
}

/* ============================================================================
   2. BUILT-IN AI ASSISTANT DEMO
   ============================================================================ */

export function AiAssistantDemo({ lang }: { lang: Lang }) {
  const isVi = lang === "vi";
  const [mode, setMode] = useState<"sidebar" | "terminal">("sidebar");
  const [provider, setProvider] = useState("Ollama (Local)");
  const [runtime, setRuntime] = useState("Claude Code");
  const [applied, setApplied] = useState(false);

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl shadow-slate-900/10 dark:shadow-black/50">
      {/* Mode bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-slate-100/90 px-4 py-2.5 dark:bg-[#080a0f]">
        <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMode("sidebar")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 transition ${
              mode === "sidebar"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Sidebar</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("terminal")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 transition ${
              mode === "terminal"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>{isVi ? "Terminal AI nhúng" : "Embedded AI Terminal"}</span>
          </button>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-3 w-3" />
          {isVi ? "Bảo vệ PROD · Đang bật" : "PROD Guard · Active"}
        </span>
      </div>

      {mode === "sidebar" ? (
        <div className="grid lg:grid-cols-12">
          {/* Context & Provider pane */}
          <div className="border-b border-[var(--border)] p-5 lg:col-span-5 lg:border-r lg:border-b-0">
            <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              {isVi ? "Chọn mô hình" : "Model Provider"}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["Ollama (Local)", "Claude", "OpenAI", "MiniMax"].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProvider(p)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    provider === p
                      ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                      : "border-[var(--border)] bg-[var(--surface-muted)] text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                <span>CONTEXT · prod-api-01 [PROD]</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <Lock className="h-2.5 w-2.5" />
                  redacted
                </span>
              </div>
              <div className="font-mono text-[11px]">
                <div>API_KEY=<span className="text-amber-600 dark:text-amber-400">sk-••••••••</span></div>
                <div>DB_PASS=<span className="text-amber-600 dark:text-amber-400">••••••••</span></div>
                <div className="mt-1 text-slate-500 dark:text-slate-400">
                  [WARN] upstream timed out (15s) on /v2/stream
                </div>
              </div>
            </div>
          </div>

          {/* Diff preview & confirmation */}
          <div className="flex flex-col justify-between p-5 lg:col-span-7">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {provider} · {isVi ? "Đề xuất bản vá" : "Proposed Config Diff"}
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  /etc/nginx/conf.d/api.conf
                </span>
              </div>

              <div className="mt-3 overflow-hidden rounded-xl border border-slate-800 bg-[#0b0e14] font-mono text-xs leading-6">
                <div className="border-b border-slate-800 bg-[#080a0f] px-3.5 py-1.5 text-[10px] text-slate-400">
                  diff --git a/api.conf b/api.conf
                </div>
                <div className="px-3.5 py-1 text-slate-400">
                  {"  location /v2/stream {"}
                </div>
                <div className="bg-rose-500/15 px-3.5 py-1 text-rose-300">
                  -   proxy_read_timeout 15s;
                </div>
                <div className="bg-emerald-500/15 px-3.5 py-1 text-emerald-300">
                  +   proxy_read_timeout 60s;
                </div>
                <div className="bg-emerald-500/15 px-3.5 py-1 text-emerald-300">
                  +   proxy_buffering off;
                </div>
                <div className="px-3.5 py-1 text-slate-400">{"  }"}</div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <span className={applied ? "text-emerald-600 dark:text-emerald-400" : ""}>
                  {applied ? "✓" : "○"} Backup
                </span>
                <span>→</span>
                <span className={applied ? "text-emerald-600 dark:text-emerald-400" : ""}>
                  {applied ? "✓" : "○"} Reload
                </span>
                <span>→</span>
                <span className={applied ? "text-emerald-600 dark:text-emerald-400" : ""}>
                  {applied ? "✓ 200 OK" : "○ Healthcheck"}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setApplied((v) => !v)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  applied
                    ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-indigo-600 text-white hover:bg-indigo-500"
                }`}
              >
                {applied ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{isVi ? "Hoàn tác 1 chạm" : "1-Click Rollback"}</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>
                      {isVi ? "Xác nhận áp dụng (PROD)" : "Confirm Apply on PROD"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-[#0b0e14] p-5 font-mono text-xs leading-6 text-slate-200">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {["Claude Code", "Codex", "OpenCode"].map((rt) => (
                <button
                  key={rt}
                  type="button"
                  onClick={() => setRuntime(rt)}
                  className={`cursor-pointer rounded-md border px-2.5 py-1 text-[11px] transition ${
                    runtime === rt
                      ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-300"
                      : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {rt}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-slate-400">
              sshbox mcp · 55 tools · policy=standard
            </span>
          </div>

          <div className="space-y-1.5 text-[11px]">
            <div className="text-slate-400">
              $ {runtime.toLowerCase().replace(/\s+/g, "-")} --mcp sshbox
            </div>
            <div className="text-cyan-300">
              ▸ tool_call: sshbox.docker.logs {"{"} host: &quot;prod-api-01&quot;, container: &quot;api-v2&quot;, tail: 40 {"}"}
            </div>
            <div className="text-emerald-400">
              ✓ redacted 3 secret patterns · returned 40 lines (182ms)
            </div>
            <div className="text-cyan-300">
              ▸ tool_call: sshbox.vps.probe {"{"} host: &quot;prod-api-01&quot; {"}"}
            </div>
            <div className="text-amber-300">
              ⚠ mutation on PROD requires explicit --allow-prod confirmation
            </div>
            <div className="flex items-center text-slate-100">
              <span>{runtime} &gt; </span>
              <span className="caret-blink ml-1 inline-block h-3.5 w-2 bg-indigo-400" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. REAL MACHINE DETAIL HUB DEMO (MONITOR · DOCKER · SECURITY · PACKAGES)
   ============================================================================ */

const DOCKER_CONTAINERS = [
  {
    name: "api-v2",
    status: "Up 14d",
    cpu: "12.4%",
    mem: "412 MB",
    env: "12 env · 4 masked",
    logs: [
      "12:41:02 INFO  GET /v2/health 200 (1.8ms)",
      "12:41:05 INFO  ws pool active=48 queued=0",
      "12:41:09 WARN  upstream /v2/stream waited 15s",
    ],
  },
  {
    name: "nginx-edge",
    status: "Up 14d",
    cpu: "3.1%",
    mem: "64 MB",
    env: "4 env · 0 masked",
    logs: [
      "12:41:01 INFO  TLS 1.3 handshake cached",
      "12:41:04 INFO  HTTP/3 QUIC stream active",
      "12:41:08 INFO  proxy_cache HIT 94.2%",
    ],
  },
  {
    name: "redis-7",
    status: "Up 38d",
    cpu: "1.9%",
    mem: "188 MB",
    env: "6 env · 2 masked",
    logs: [
      "12:40:55 INFO  AOF rewrite completed in 42ms",
      "12:41:03 INFO  connected_clients=26 ops/s=1420",
      "12:41:10 INFO  used_memory_peak=210MB",
    ],
  },
  {
    name: "postgres-16",
    status: "Up 38d",
    cpu: "7.8%",
    mem: "1.6 GB",
    env: "9 env · 3 masked",
    logs: [
      "12:40:48 INFO  checkpoint complete: wrote 128 buffers",
      "12:41:00 INFO  replication lag 0.4ms (sync)",
      "12:41:07 INFO  active connections 18/200",
    ],
  },
];

const PACKAGE_ITEMS = [
  { id: "docker", name: "Docker", status: "installed" as const },
  { id: "nginx", name: "Nginx", status: "installed" as const },
  { id: "ufw", name: "UFW Firewall", status: "installed" as const },
  { id: "fail2ban", name: "Fail2ban", status: "missing" as const },
  { id: "tailscale", name: "Tailscale", status: "missing" as const },
  { id: "tmux", name: "tmux", status: "installed" as const },
  { id: "rg", name: "ripgrep", status: "missing" as const },
  { id: "htop", name: "htop", status: "installed" as const },
];

/** Exact CircularRingGauge matching src/components/DashboardFleetOverview.tsx */
function CircularRingGauge({ percent, label }: { percent: number; label: string }) {
  const size = 62;
  const strokeWidth = 5.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;
  const strokeColor =
    percent >= 85 ? "#f43f5e" : percent >= 65 ? "#f59e0b" : "#22c55e";

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            strokeWidth={strokeWidth}
            className="stroke-slate-200 dark:stroke-slate-800"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="transition-all duration-500"
          />
        </svg>
        <span className="absolute font-mono text-[11px] font-bold tabular-nums text-slate-900 dark:text-slate-100">
          {percent}%
        </span>
      </div>
      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
        {label}
      </span>
    </div>
  );
}

/** Exact 28-segment LED Core Bar matching src/components/DashboardWorkspace.tsx */
function SegmentedCoreBar({ percent, segments = 28 }: { percent: number; segments?: number }) {
  const activeCount = Math.round((percent / 100) * segments);
  return (
    <div className="flex h-3.5 w-full items-center gap-[3px]">
      {Array.from({ length: segments }).map((_, idx) => {
        const isLit = idx < activeCount;
        const barColor = !isLit
          ? "bg-slate-200 dark:bg-slate-800/80"
          : idx / segments > 0.85
            ? "bg-rose-500"
            : idx / segments > 0.65
              ? "bg-amber-400"
              : "bg-emerald-500";
        return (
          <span
            key={idx}
            className={`h-full flex-1 rounded-[2px] transition-colors duration-300 ${barColor}`}
          />
        );
      })}
    </div>
  );
}

export function OpsHubDemo({ lang }: { lang: Lang }) {
  const isVi = lang === "vi";
  const [tab, setTab] = useState<"monitor" | "docker" | "security" | "packages">("monitor");
  const [activeContainer, setActiveContainer] = useState("api-v2");
  const [secFlags, setSecFlags] = useState({
    disableRoot: true,
    keyOnly: true,
    ufw: true,
    fail2ban: true,
  });
  const [verifiedStep, setVerifiedStep] = useState(0);
  const [installedIds, setInstalledIds] = useState<Record<string, boolean>>({});

  const container =
    DOCKER_CONTAINERS.find((c) => c.name === activeContainer) ??
    DOCKER_CONTAINERS[0];

  const runVerify = () => {
    setVerifiedStep(1);
    window.setTimeout(() => setVerifiedStep(2), 450);
    window.setTimeout(() => setVerifiedStep(3), 900);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl shadow-slate-900/10 dark:shadow-black/50">
      {/* Real Machine Detail Hub Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-slate-100/90 px-4 py-2.5 dark:bg-[#080a0f]">
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]" />
          <span>prod-api-01</span>
          <span className="rounded bg-rose-500/15 px-1 text-[9px] font-bold text-rose-500">
            PROD
          </span>
          <span className="hidden text-slate-400 sm:inline">10.24.0.12 · bastion-sg</span>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-xs font-semibold">
          {(
            [
              { id: "monitor", icon: Activity, en: "Monitor", vi: "Giám sát" },
              { id: "docker", icon: Container, en: "Docker", vi: "Docker" },
              { id: "security", icon: ShieldCheck, en: "Security", vi: "Bảo mật" },
              { id: "packages", icon: Package, en: "Packages", vi: "Gói phần mềm" },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
                  tab === item.id
                    ? "bg-emerald-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{isVi ? item.vi : item.en}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Body */}
      {tab === "monitor" && (
        <div className="grid gap-5 p-5 lg:grid-cols-12">
          <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 lg:col-span-5">
            <div className="grid w-full grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-2">
              <CircularRingGauge percent={24} label="CPU" />
              <CircularRingGauge percent={38} label="RAM" />
              <CircularRingGauge percent={71} label="Disk" />
              <CircularRingGauge percent={8} label="Swap" />
            </div>
            <div className="mt-4 flex w-full justify-between border-t border-[var(--border)] pt-3 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              <span>↓ 18.4 MB/s</span>
              <span>↑ 6.2 MB/s</span>
              <span>48°C</span>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 lg:col-span-7">
            <div>
              <div className="mb-3 flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
                <span>Per-Core CPU Load (28-segment LED)</span>
                <span className="font-mono text-[10px] text-emerald-500">
                  4 vCPU · load 0.42 0.38 0.31
                </span>
              </div>
              <div className="space-y-3">
                {[
                  { id: "Core 0", pct: 32 },
                  { id: "Core 1", pct: 18 },
                  { id: "Core 2", pct: 74 },
                  { id: "Core 3", pct: 89 },
                ].map((core) => (
                  <div key={core.id} className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px] tabular-nums">
                      <span className="text-slate-600 dark:text-slate-300">{core.id}</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {core.pct}%
                      </span>
                    </div>
                    <SegmentedCoreBar percent={core.pct} />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              <span>up 42d 11h 18m</span>
              <span>Ubuntu 24.04 LTS · x86_64</span>
            </div>
          </div>
        </div>
      )}

      {tab === "docker" && (
        <div className="grid gap-4 p-5 lg:grid-cols-12">
          <div className="overflow-hidden rounded-xl border border-[var(--border)] lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[11px] font-semibold">
              <span>Compose: prod-stack</span>
              <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                {container.env}
              </span>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {DOCKER_CONTAINERS.map((c) => {
                const active = c.name === container.name;
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setActiveContainer(c.name)}
                    className={`flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left font-mono text-xs transition ${
                      active
                        ? "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
                        : "hover:bg-[var(--surface-muted)]/60"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span className="font-semibold">{c.name}</span>
                    </span>
                    <span className="flex gap-3 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{c.cpu}</span>
                      <span>{c.mem}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[#232f46] bg-[#0b0e14] p-4 font-mono text-xs leading-6 text-slate-300 lg:col-span-7">
            <div className="mb-2 flex items-center justify-between text-[10px] text-slate-500">
              <span>docker logs -f {container.name}</span>
              <span className="text-emerald-400">● streaming</span>
            </div>
            {container.logs.map((line) => (
              <div
                key={line}
                className={line.includes("WARN") ? "text-amber-300" : "text-slate-300"}
              >
                {line}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "security" && (
        <div className="grid gap-5 p-5 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-6">
            {(
              [
                { key: "disableRoot", label: "PermitRootLogin = no" },
                { key: "keyOnly", label: "PasswordAuthentication = no" },
                { key: "ufw", label: "UFW Firewall (22, 80, 443)" },
                { key: "fail2ban", label: "Fail2ban sshd jail" },
              ] as const
            ).map((rule) => {
              const on = secFlags[rule.key];
              return (
                <button
                  key={rule.key}
                  type="button"
                  onClick={() => {
                    setSecFlags((s) => ({ ...s, [rule.key]: !s[rule.key] }));
                    setVerifiedStep(0);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 px-4 py-3 text-left transition hover:border-emerald-500/40"
                >
                  <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {rule.label}
                  </span>
                  <span
                    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition ${
                      on ? "bg-emerald-500" : "bg-slate-400/60 dark:bg-slate-700"
                    }`}
                  >
                    <span
                      className={`mt-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        on ? "translate-x-4.5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col justify-between gap-4 lg:col-span-6">
            <div className="overflow-hidden rounded-xl border border-[#232f46] bg-[#0b0e14] font-mono text-xs leading-6">
              <div className="border-b border-[#232f46] bg-[#080a0f] px-3.5 py-1.5 text-[10px] text-slate-400">
                old → new preview (/etc/ssh/sshd_config)
              </div>
              <div className="space-y-0.5 px-3.5 py-2">
                <div className={secFlags.disableRoot ? "text-emerald-300" : "text-amber-300"}>
                  PermitRootLogin {secFlags.disableRoot ? "yes → no" : "yes (risk)"}
                </div>
                <div className={secFlags.keyOnly ? "text-emerald-300" : "text-amber-300"}>
                  PasswordAuthentication {secFlags.keyOnly ? "yes → no" : "yes (risk)"}
                </div>
                <div className={secFlags.ufw ? "text-cyan-300" : "text-slate-500"}>
                  ufw: {secFlags.ufw ? "allow 22,80,443/tcp" : "inactive"}
                </div>
                <div className={secFlags.fail2ban ? "text-cyan-300" : "text-slate-500"}>
                  fail2ban: {secFlags.fail2ban ? "active (5 retries / 1h ban)" : "disabled"}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                {verifiedStep === 0 &&
                  (isVi ? "Sẵn sàng kiểm tra chống khoá" : "Anti-lockout ready")}
                {verifiedStep === 1 && "1/3 sshd -t syntax OK..."}
                {verifiedStep === 2 && "2/3 Reloading sshd safely..."}
                {verifiedStep === 3 &&
                  (isVi ? "✓ Kết nối OK · Đã bảo vệ" : "✓ Live probe OK · Verified")}
              </span>
              <button
                type="button"
                onClick={runVerify}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{isVi ? "Kiểm tra & Áp dụng" : "Verify & Apply"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "packages" && (
        <div className="p-5">
          <div className="mb-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <FolderOpen className="h-3.5 w-3.5 text-emerald-500" />
              <span>{isVi ? "Trình cài đặt công cụ theo máy" : "Host Tool Installer"}</span>
            </span>
            <span className="font-mono text-[11px]">prod-api-01</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {PACKAGE_ITEMS.map((pkg) => {
              const isInstalled =
                pkg.status === "installed" || Boolean(installedIds[pkg.id]);
              return (
                <div
                  key={pkg.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 px-3 py-2.5"
                >
                  <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {pkg.name}
                  </span>
                  {isInstalled ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <Check className="h-2.5 w-2.5" />
                      OK
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setInstalledIds((prev) => ({ ...prev, [pkg.id]: true }))
                      }
                      className="cursor-pointer rounded-md bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-emerald-500"
                    >
                      {isVi ? "Cài" : "Install"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. LIVE THEMES PLAYGROUND (EXACT HEX PALETTES FROM src/themes.ts)
   ============================================================================ */

const APP_THEME_SWATCHES = [
  { id: "obsidian", name: "Obsidian", bg: "#0b0e14", header: "#080a0f", card: "#101520", border: "#334155", fg: "#f1f5f9", muted: "#94a3b8" },
  { id: "zinc", name: "Zinc", bg: "#09090b", header: "#070709", card: "#121216", border: "#3f3f46", fg: "#fafafa", muted: "#a1a1aa" },
  { id: "carbon", name: "Carbon", bg: "#111010", header: "#0c0a09", card: "#181615", border: "#44403c", fg: "#fafaf9", muted: "#a8a29e" },
  { id: "midnight", name: "Midnight", bg: "#0b0a12", header: "#07060d", card: "#12101e", border: "#3b3260", fg: "#f5f3ff", muted: "#a59ec4" },
  { id: "daylight", name: "Daylight", bg: "#f8fafc", header: "#f1f5f9", card: "#ffffff", border: "#cbd5e1", fg: "#0f172a", muted: "#64748b" },
  { id: "paper", name: "Paper", bg: "#faf8f5", header: "#f3efe9", card: "#ffffff", border: "#dcd5ca", fg: "#1c1917", muted: "#57534e" },
] as const;

const ACCENT_SWATCHES = [
  { id: "emerald", name: "Emerald", hex: "#10b981" },
  { id: "cyan", name: "Cyan", hex: "#06b6d4" },
  { id: "violet", name: "Violet", hex: "#8b5cf6" },
  { id: "amber", name: "Amber", hex: "#f59e0b" },
  { id: "rose", name: "Rose", hex: "#f43f5e" },
  { id: "lime", name: "Lime", hex: "#a9dc76" },
] as const;

const TERM_PRESETS = [
  { id: "tokyo-night", name: "Tokyo Night", bg: "#16161e", fg: "#c0caf5", green: "#9ece6a", blue: "#7aa2f7", yellow: "#e0af68", red: "#f7768e" },
  { id: "monokai", name: "Monokai Pro", bg: "#19181a", fg: "#fcfcfa", green: "#a9dc76", blue: "#78dce8", yellow: "#ffd866", red: "#ff6188" },
  { id: "catppuccin", name: "Catppuccin", bg: "#1e1e2e", fg: "#cdd6f4", green: "#a6e3a1", blue: "#89b4fa", yellow: "#f9e2af", red: "#f38ba8" },
  { id: "dracula", name: "Dracula", bg: "#1e1f29", fg: "#f8f8f2", green: "#50fa7b", blue: "#8be9fd", yellow: "#f1fa8c", red: "#ff5555" },
  { id: "one-dark", name: "One Dark", bg: "#1e222a", fg: "#abb2bf", green: "#98c379", blue: "#61afef", yellow: "#e5c07b", red: "#e06c75" },
  { id: "nord", name: "Nord Frost", bg: "#2e3440", fg: "#d8dee9", green: "#a3be8c", blue: "#88c0d0", yellow: "#ebcb8b", red: "#bf616a" },
  { id: "obsidian", name: "Obsidian Cyber", bg: "#0b0e14", fg: "#e2e8f0", green: "#4ade80", blue: "#38bdf8", yellow: "#facc15", red: "#f87171" },
  { id: "solarized", name: "Solarized Light", bg: "#fdf6e3", fg: "#586e75", green: "#859900", blue: "#268bd2", yellow: "#b58900", red: "#dc322f" },
] as const;

export function ThemesPlaygroundDemo({ lang }: { lang: Lang }) {
  const isVi = lang === "vi";
  const [appThemeIdx, setAppThemeIdx] = useState(0);
  const [accentIdx, setAccentIdx] = useState(0);
  const [termIdx, setTermIdx] = useState(0);

  const appT = APP_THEME_SWATCHES[appThemeIdx];
  const accent = ACCENT_SWATCHES[accentIdx];
  const term = TERM_PRESETS[termIdx];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Controls */}
      <div className="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-5">
        <div>
          <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            {isVi ? "6 Giao diện ứng dụng" : "6 App Themes"}
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {APP_THEME_SWATCHES.map((sw, i) => (
              <button
                key={sw.id}
                type="button"
                onClick={() => setAppThemeIdx(i)}
                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                  appThemeIdx === i
                    ? "border-blue-500 bg-blue-500/10 text-slate-900 dark:text-white"
                    : "border-[var(--border)] bg-[var(--surface-muted)]/50 text-slate-600 dark:text-slate-300"
                }`}
              >
                <span
                  className="h-4 w-4 shrink-0 rounded-full border border-slate-400/40"
                  style={{ backgroundColor: sw.bg }}
                />
                <span className="truncate">{sw.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            {isVi ? "6 Màu nhấn" : "6 Accent Colors"}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {ACCENT_SWATCHES.map((ac, i) => (
              <button
                key={ac.id}
                type="button"
                onClick={() => setAccentIdx(i)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  accentIdx === i
                    ? "border-slate-900 bg-[var(--surface-muted)] font-semibold text-slate-900 dark:border-white dark:text-white"
                    : "border-[var(--border)] text-slate-600 dark:text-slate-300"
                }`}
              >
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: ac.hex }}
                />
                <span>{ac.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            {isVi ? "8 Bảng màu Terminal" : "8 Terminal Presets"}
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {TERM_PRESETS.map((tp, i) => (
              <button
                key={tp.id}
                type="button"
                onClick={() => setTermIdx(i)}
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                  termIdx === i
                    ? "border-blue-500 bg-blue-500/10 text-slate-900 dark:text-white"
                    : "border-[var(--border)] bg-[var(--surface-muted)]/50 text-slate-600 dark:text-slate-300"
                }`}
              >
                <span className="truncate">{tp.name}</span>
                <span className="ml-2 flex shrink-0 gap-0.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tp.red }} />
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tp.yellow }} />
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tp.green }} />
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tp.blue }} />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Preview Window */}
      <div className="lg:col-span-7">
        <div
          className="h-full overflow-hidden rounded-2xl border shadow-2xl transition-colors duration-300"
          style={{
            backgroundColor: appT.bg,
            borderColor: appT.border,
            color: appT.fg,
          }}
        >
          {/* Mini titlebar */}
          <div
            className="flex items-center justify-between border-b px-3.5 py-2 transition-colors duration-300"
            style={{ backgroundColor: appT.header, borderColor: appT.border }}
          >
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
              <span
                className="relative ml-1.5 rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-semibold"
                style={{
                  backgroundColor: appT.card,
                  borderColor: appT.border,
                  color: appT.fg,
                }}
              >
                Home
                <span
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
                  style={{ backgroundColor: accent.hex }}
                />
              </span>
              <span
                className="hidden rounded-md border px-2 py-0.5 font-mono text-[10px] sm:inline"
                style={{ borderColor: appT.border, color: appT.muted }}
              >
                Personal · Local
              </span>
            </div>
            <span
              className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold text-white transition-colors duration-300"
              style={{ backgroundColor: accent.hex }}
            >
              {accent.name}
            </span>
          </div>

          <div className="grid gap-4 p-4 sm:grid-cols-12">
            {/* Mini sidebar cards */}
            <div className="space-y-2 sm:col-span-4">
              {["Dashboard", "Machines", "Topology", "SFTP"].map((item, i) => (
                <div
                  key={item}
                  className="relative overflow-hidden rounded-lg border px-3 py-1.5 font-mono text-[11px] transition-colors duration-300"
                  style={{
                    backgroundColor: i === 0 ? appT.card : "transparent",
                    borderColor: i === 0 ? accent.hex : appT.border,
                    color: i === 0 ? appT.fg : appT.muted,
                  }}
                >
                  {i === 0 && (
                    <span
                      className="absolute top-1 bottom-1 left-0 w-[3px] rounded-full"
                      style={{ backgroundColor: accent.hex }}
                    />
                  )}
                  <span className="pl-1">{item}</span>
                </div>
              ))}
              <div
                className="rounded-lg border p-2.5 transition-colors duration-300"
                style={{ backgroundColor: appT.card, borderColor: appT.border }}
              >
                <div
                  className="text-[10px] font-semibold"
                  style={{ color: appT.muted }}
                >
                  CPU Load
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-500/20">
                  <div
                    className="h-full w-2/3 rounded-full transition-colors duration-300"
                    style={{ backgroundColor: accent.hex }}
                  />
                </div>
              </div>
            </div>

            {/* Live terminal */}
            <div
              className="rounded-xl border p-4 font-mono text-xs leading-6 transition-colors duration-300 sm:col-span-8"
              style={{
                backgroundColor: term.bg,
                borderColor: appT.border,
                color: term.fg,
              }}
            >
              <div>
                <span style={{ color: term.green }}>neos@prod-api-01</span>
                <span style={{ color: appT.muted }}>:</span>
                <span style={{ color: term.blue }}>~/app</span>
                <span> $ sshbox status --json</span>
              </div>
              <div className="mt-1">
                <span>{"{"}</span>
              </div>
              <div className="pl-4">
                <span style={{ color: term.blue }}>&quot;theme&quot;</span>:{" "}
                <span style={{ color: term.yellow }}>&quot;{appT.name}&quot;</span>,
              </div>
              <div className="pl-4">
                <span style={{ color: term.blue }}>&quot;terminal&quot;</span>:{" "}
                <span style={{ color: term.yellow }}>&quot;{term.name}&quot;</span>,
              </div>
              <div className="pl-4">
                <span style={{ color: term.blue }}>&quot;hosts&quot;</span>:{" "}
                <span style={{ color: term.green }}>12</span>,{" "}
                <span style={{ color: term.blue }}>&quot;alerts&quot;</span>:{" "}
                <span style={{ color: term.red }}>0</span>
              </div>
              <div>
                <span>{"}"}</span>
              </div>
              <div className="mt-2 flex items-center">
                <span style={{ color: term.green }}>neos@prod-api-01</span>
                <span>:~$ </span>
                <span
                  className="caret-blink ml-1 inline-block h-3.5 w-2"
                  style={{ backgroundColor: accent.hex }}
                />
              </div>
            </div>
          </div>

          {/* Mini 28px statusbar */}
          <div
            className="flex items-center justify-between border-t px-3.5 py-1.5 font-mono text-[10px] transition-colors duration-300"
            style={{ backgroundColor: appT.header, borderColor: appT.border, color: appT.muted }}
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: accent.hex }}
              />
              <span>SSH Box · 12 hosts</span>
            </span>
            <span className="inline-flex items-center gap-1" style={{ color: accent.hex }}>
              <Lock className="h-2.5 w-2.5" />
              <span>OS Keychain Protected</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
