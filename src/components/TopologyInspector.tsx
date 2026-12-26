import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  Globe,
  Layers,
  Link2,
  Maximize2,
  Minus,
  MoveRight,
  Network,
  Plus,
  Search,
  Server,
  StickyNote,
  Terminal,
  Trash2,
  Unlink,
  Waypoints,
  X,
} from "lucide-react";
import type {
  ConnectionProxyProfile,
  HostEntry,
  TopologyDiagram,
  TopologyEdge,
  TopologyEdgeDirection,
  TopologyEdgeRouting,
  TopologyEdgeStyle,
  TopologyGroup,
  TopologyGroupBorderStyle,
  TopologyGroupKind,
  TopologyMetadataValue,
  TopologyNode,
  TopologyNodeEnv,
  TopologyNodeKind,
  TopologyNodeRole,
  TopologyServiceIcon,
} from "../types";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import { hasNoteContent } from "../utils/markdownNote";
import {
  countExternalNodes,
  diagramHasNote,
  diagramHasStagingOrTest,
  getNodeAccentColor,
  isExternalNode,
  resolveGroupBorderStyle,
  resolveNodeEffectiveHostId,
  TOPOLOGY_COLORS,
  TOPOLOGY_ENV_OPTIONS,
  TOPOLOGY_GROUP_KINDS,
  TOPOLOGY_PROTOCOL_PRESETS,
  TOPOLOGY_ROLE_OPTIONS,
  TOPOLOGY_RUNTIME_PRESETS,
  TOPOLOGY_SERVICE_PRESETS,
} from "../utils/topology";
import {
  formatRouteBadge,
  formatRouteTooltip,
  resolveConnectionRoute,
} from "../utils/connectionRoute";
import { SelectField } from "./SelectField";
import { MachineNotePanel } from "./MachineNotePanel";
import { TopologyNoteEditor } from "./TopologyNoteEditor";
import {
  renderTopologyServiceIcon,
  TopologySelection,
} from "./TopologyCanvas";

interface TopologyInspectorProps {
  diagram: TopologyDiagram;
  selection: TopologySelection;
  hosts: HostEntry[];
  proxyProfiles: ConnectionProxyProfile[];
  existingCategories: string[];
  language: AppLanguage;
  onClose: () => void;
  onUpdateDiagram: (patch: Partial<TopologyDiagram>) => void;
  onUpdateNode: (nodeId: string, patch: Partial<TopologyNode>) => void;
  onDeleteNodes: (nodeIds: string[]) => void;
  onGroupSelection: () => void;
  onDetachNodesFromGroup: (nodeIds: string[]) => void;
  onUpdateEdge: (edgeId: string, patch: Partial<TopologyEdge>) => void;
  onSwapEdge: (edgeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onUpdateGroup: (groupId: string, patch: Partial<TopologyGroup>) => void;
  onFitGroupToMembers: (groupId: string) => void;
  onDeleteGroup: (groupId: string) => void;
  onJumpToNode: (nodeId: string) => void;
  onSaveHostNote: (hostId: string, note: string) => Promise<void>;
  onConnectHost: (host: HostEntry) => void;
}

const SECRET_KEY_RE =
  /^(?:password|passwd|pwd|secret|token|access_token|auth_token|api_key|apikey|private_key|ssh_key|credential|credentials)$/i;

const ColorSwatches: React.FC<{
  value: string;
  onChange: (hex: string) => void;
}> = ({ value, onChange }) => (
  <div className="flex items-center gap-1.5 flex-wrap">
    {TOPOLOGY_COLORS.map((hex) => {
      const active = value.toLowerCase() === hex.toLowerCase();
      return (
        <button
          key={hex}
          type="button"
          onClick={() => onChange(hex)}
          style={{ backgroundColor: hex }}
          className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
            active
              ? "border-foreground scale-110"
              : "border-transparent hover:scale-105"
          }`}
          title={hex}
        />
      );
    })}
  </div>
);

const InspectorTabs: React.FC<{
  active: "details" | "note";
  hasNote: boolean;
  detailsLabel: string;
  noteLabel: string;
  onChange: (tab: "details" | "note") => void;
}> = ({ active, hasNote, detailsLabel, noteLabel, onChange }) => (
  <div className="px-3 py-1.5 border-b border-border bg-secondary/20 flex items-center gap-1 shrink-0">
    <button
      type="button"
      onClick={() => onChange("details")}
      className={`flex-1 h-7 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
        active === "details"
          ? "bg-card text-foreground border border-border shadow-2xs"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {detailsLabel}
    </button>
    <button
      type="button"
      onClick={() => onChange("note")}
      className={`flex-1 h-7 inline-flex items-center justify-center gap-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
        active === "note"
          ? "bg-card text-foreground border border-border shadow-2xs"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <StickyNote className={`w-3 h-3 ${hasNote ? "text-warning" : ""}`} />
      <span>{noteLabel}</span>
      {hasNote && (
        <span className="w-1.5 h-1.5 rounded-full bg-warning shrink-0" />
      )}
    </button>
  </div>
);

const CopyButton: React.FC<{ value: string; title: string }> = ({
  value,
  title,
}) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1200);
        } catch {
          // ignore
        }
      }}
      title={title}
      className="p-1 rounded hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
    >
      {copied ? (
        <Check className="w-3 h-3 text-emerald-400" />
      ) : (
        <Copy className="w-3 h-3" />
      )}
    </button>
  );
};

export const TopologyInspector: React.FC<TopologyInspectorProps> = ({
  diagram,
  selection,
  hosts,
  proxyProfiles,
  existingCategories,
  language,
  onClose,
  onUpdateDiagram,
  onUpdateNode,
  onDeleteNodes,
  onGroupSelection,
  onDetachNodesFromGroup,
  onUpdateEdge,
  onSwapEdge,
  onDeleteEdge,
  onUpdateGroup,
  onFitGroupToMembers,
  onDeleteGroup,
  onJumpToNode,
  onSaveHostNote,
  onConnectHost,
}) => {
  const t = getI18n(language);
  const [tab, setTab] = useState<"details" | "note">("details");
  const [nodeNoteSource, setNodeNoteSource] = useState<"node" | "host">("node");
  const [domainSearch, setDomainSearch] = useState("");
  const [newPort, setNewPort] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const [newTag, setNewTag] = useState("");
  const [newEvidence, setNewEvidence] = useState("");
  const [newMetaKey, setNewMetaKey] = useState("");
  const [newMetaVal, setNewMetaVal] = useState("");

  const selectionKey =
    !selection
      ? `topo:${diagram.id}`
      : selection.kind === "nodes"
        ? `nodes:${selection.ids.join(",")}`
        : `${selection.kind}:${selection.id}`;

  useEffect(() => {
    setDomainSearch("");
    setNewPort("");
    setNewDomain("");
    setNewTag("");
    setNewEvidence("");
    setNewMetaKey("");
    setNewMetaVal("");
    setNodeNoteSource("node");
  }, [selectionKey]);

  const selectedNodes = useMemo(() => {
    if (selection?.kind !== "nodes") return [];
    const idSet = new Set(selection.ids);
    return diagram.nodes.filter((n) => idSet.has(n.id));
  }, [diagram.nodes, selection]);

  const selectedNode = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const selectedEdge =
    selection?.kind === "edge"
      ? diagram.edges.find((e) => e.id === selection.id) ?? null
      : null;
  const selectedGroup =
    selection?.kind === "group"
      ? diagram.groups.find((g) => g.id === selection.id) ?? null
      : null;

  const hostOptions = useMemo(
    () => [
      { value: "", label: t.topoSelectHostPlaceholder },
      ...hosts.map((h) => ({
        value: h.id,
        label: `${h.alias} (${h.user}@${h.hostname}:${h.port})`,
      })),
    ],
    [hosts, t.topoSelectHostPlaceholder],
  );

  const overlayClass =
    "absolute top-3 right-3 bottom-3 w-[356px] lg:w-[388px] max-w-[calc(100%-24px)] rounded-2xl border border-border bg-card shadow-2xl flex flex-col overflow-hidden z-30";

  // ── Multi-node Selection Inspector ──
  if (selectedNodes.length > 1) {
    return (
      <aside
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className={overlayClass}
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-primary shrink-0" />
            <h3 className="text-sm font-semibold truncate">
              {t.topoSelectedCount.replace("{n}", String(selectedNodes.length))}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <button
            type="button"
            onClick={onGroupSelection}
            className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:opacity-95 cursor-pointer transition-all"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{t.topoGroupSelection} (⌘G)</span>
          </button>

          {selectedNodes.some((n) => Boolean(n.groupId)) && (
            <button
              type="button"
              onClick={() =>
                onDetachNodesFromGroup(
                  selectedNodes.filter((n) => Boolean(n.groupId)).map((n) => n.id),
                )
              }
              className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/80 font-medium cursor-pointer transition-colors"
            >
              <Unlink className="w-3.5 h-3.5" />
              <span>{t.topoDetachFromGroup}</span>
            </button>
          )}

          <div className="space-y-1.5">
            {selectedNodes.map((n) => {
              const accent = getNodeAccentColor(n);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onJumpToNode(n.id)}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary/50 border border-border/70 hover:border-primary/45 text-left cursor-pointer"
                >
                  <span style={{ color: accent }} className="shrink-0">
                    {n.kind === "machine" ? (
                      <Server className="w-3.5 h-3.5" />
                    ) : n.kind === "external" ? (
                      <ExternalLink className="w-3.5 h-3.5" />
                    ) : n.kind === "process" ? (
                      <Cpu className="w-3.5 h-3.5" />
                    ) : (
                      renderTopologyServiceIcon(n.serviceIcon, "w-3.5 h-3.5")
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-mono font-semibold truncate">{n.label}</div>
                    <div className="text-[10px] font-mono text-muted-foreground truncate">
                      {n.runtime || n.kind}
                      {n.ports?.length ? ` · :${n.ports.join(", :")}` : ""}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-border/70">
            <button
              type="button"
              onClick={() => onDeleteNodes(selectedNodes.map((n) => n.id))}
              className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/25 font-medium cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.topoRemoveFromMap}</span>
            </button>
          </div>
        </div>
      </aside>
    );
  }

  // ── Single Node Inspector (machine | service | process | external) ──
  if (selectedNode) {
    const effectiveHostId = resolveNodeEffectiveHostId(
      selectedNode,
      diagram.groups,
    );
    const effectiveHost = effectiveHostId
      ? hosts.find((h) => h.id === effectiveHostId) ?? null
      : null;
    const isInheritedHost = !selectedNode.hostId && Boolean(effectiveHost);
    const route = effectiveHost
      ? resolveConnectionRoute(effectiveHost, hosts, proxyProfiles)
      : null;
    const routeBadge =
      route && !route.isDirect ? formatRouteBadge(route, language) : "";
    const routeTip = route ? formatRouteTooltip(route, language) : "";
    const isExt = isExternalNode(selectedNode);
    const accent = getNodeAccentColor(selectedNode);
    const nodeHasNote =
      hasNoteContent(selectedNode.note) ||
      Boolean(effectiveHost && hasNoteContent(effectiveHost.note));

    const inboundEdges = diagram.edges.filter(
      (e) => e.targetNodeId === selectedNode.id,
    );
    const outboundEdges = diagram.edges.filter(
      (e) => e.sourceNodeId === selectedNode.id,
    );
    const nodeById = new Map(diagram.nodes.map((n) => [n.id, n]));
    const filteredDomains = (selectedNode.domains ?? []).filter((d) =>
      !domainSearch.trim()
        ? true
        : d.toLowerCase().includes(domainSearch.trim().toLowerCase()),
    );
    const metadataEntries = Object.entries(selectedNode.metadata ?? {});

    const addPort = () => {
      const p = Number(newPort.trim().replace(/^:/, ""));
      if (!Number.isInteger(p) || p <= 0 || p > 65535) return;
      const next = Array.from(new Set([...(selectedNode.ports ?? []), p]));
      onUpdateNode(selectedNode.id, { ports: next });
      setNewPort("");
    };

    const addDomain = () => {
      const d = newDomain.trim();
      if (!d) return;
      const next = Array.from(new Set([...(selectedNode.domains ?? []), d]));
      onUpdateNode(selectedNode.id, { domains: next });
      setNewDomain("");
    };

    const addMetadata = () => {
      const k = newMetaKey.trim();
      const v = newMetaVal.trim();
      if (!k || !v || SECRET_KEY_RE.test(k)) return;
      const parsed: TopologyMetadataValue = v.includes(",")
        ? v
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : v;
      onUpdateNode(selectedNode.id, {
        metadata: { ...(selectedNode.metadata ?? {}), [k]: parsed },
      });
      setNewMetaKey("");
      setNewMetaVal("");
    };

    return (
      <aside
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className={overlayClass}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border space-y-2.5 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="p-2 rounded-xl shrink-0"
                style={{ backgroundColor: `${accent}22`, color: accent }}
              >
                {selectedNode.kind === "machine" ? (
                  <Server className="w-4 h-4" />
                ) : selectedNode.kind === "external" ? (
                  <ExternalLink className="w-4 h-4" />
                ) : selectedNode.kind === "process" ? (
                  <Cpu className="w-4 h-4" />
                ) : (
                  renderTopologyServiceIcon(selectedNode.serviceIcon, "w-4 h-4")
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-mono font-bold text-foreground truncate">
                  {selectedNode.label}
                </div>
                <div className="text-[10.5px] font-mono text-muted-foreground truncate">
                  {effectiveHost
                    ? `${effectiveHost.user}@${effectiveHost.hostname}:${effectiveHost.port}${isInheritedHost ? ` (${t.topoInheritedFromCluster})` : ""}`
                    : selectedNode.subtitle || selectedNode.kind}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {effectiveHost && (
              <button
                type="button"
                onClick={() => onConnectHost(effectiveHost)}
                className="flex-1 h-8 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>{t.topoConnectSsh}</span>
              </button>
            )}
            {selectedNode.groupId && (
              <button
                type="button"
                onClick={() => onDetachNodesFromGroup([selectedNode.id])}
                className="h-8 w-8 inline-flex items-center justify-center rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/80 cursor-pointer shrink-0"
                title={t.topoDetachFromGroup}
              >
                <Unlink className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onDeleteNodes([selectedNode.id])}
              className="h-8 w-8 inline-flex items-center justify-center rounded-xl bg-secondary hover:bg-rose-500/15 text-muted-foreground hover:text-rose-400 border border-border/80 cursor-pointer shrink-0"
              title={t.topoRemoveFromMap}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <InspectorTabs
          active={tab}
          hasNote={nodeHasNote}
          detailsLabel={t.topoTabDetails}
          noteLabel={t.topoTabNote}
          onChange={setTab}
        />

        {tab === "note" ? (
          <div className="flex-1 min-h-0 flex flex-col">
            {selectedNode.kind === "machine" && effectiveHost && (
              <div className="px-3 py-1.5 border-b border-border/70 bg-secondary/15 flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setNodeNoteSource("node")}
                  className={`px-2 py-1 rounded-md text-[10.5px] font-medium cursor-pointer ${
                    nodeNoteSource === "node"
                      ? "bg-primary/15 text-primary"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.topoNodeNoteLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setNodeNoteSource("host")}
                  className={`px-2 py-1 rounded-md text-[10.5px] font-medium cursor-pointer ${
                    nodeNoteSource === "host"
                      ? "bg-primary/15 text-primary"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.topoHostNoteLabel}
                </button>
              </div>
            )}
            {selectedNode.kind === "machine" &&
            effectiveHost &&
            nodeNoteSource === "host" ? (
              <MachineNotePanel
                host={effectiveHost}
                language={language}
                onSaveNote={onSaveHostNote}
                emptyReason="unsavedHost"
              />
            ) : (
              <TopologyNoteEditor
                entityKey={`node:${selectedNode.id}`}
                value={selectedNode.note ?? ""}
                language={language}
                placeholder={
                  isExt
                    ? t.topoExternalDefaultWarning
                    : t.topoNotePlaceholder
                }
                onChangeNote={(next) =>
                  onUpdateNode(selectedNode.id, {
                    note: next.trim() ? next : undefined,
                  })
                }
              />
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {/* External warning callout */}
            {isExt && (
              <div className="p-3 rounded-xl bg-danger/10 border border-danger/35 space-y-1">
                <div className="flex items-center gap-1.5 text-danger font-semibold text-[11.5px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.topoExternalCalloutTitle}</span>
                </div>
                <p className="text-[11px] text-foreground/90 whitespace-pre-wrap leading-relaxed">
                  {selectedNode.note?.trim() || t.topoExternalDefaultWarning}
                </p>
              </div>
            )}

            {routeBadge && (
              <div
                title={routeTip}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/12 text-primary border border-primary/25 text-[11px] font-medium"
              >
                <Waypoints className="w-3 h-3 shrink-0" />
                <span>{routeBadge}</span>
              </div>
            )}

            {/* Label & Subtitle */}
            <div className="space-y-2.5">
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoNodeLabel}
                </label>
                <input
                  type="text"
                  value={selectedNode.label}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, { label: e.target.value })
                  }
                  className="w-full h-8 px-2.5 rounded-lg bg-input border border-border text-foreground font-mono text-xs focus:outline-none focus:border-primary/60"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoNodeSubtitle}
                </label>
                <input
                  type="text"
                  value={selectedNode.subtitle}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, { subtitle: e.target.value })
                  }
                  className="w-full h-8 px-2.5 rounded-lg bg-input border border-border text-foreground font-mono text-[11px] focus:outline-none focus:border-primary/60"
                />
              </div>
            </div>

            {/* Kind / Runtime / Role / Env */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoNodeKind}
                </label>
                <select
                  value={selectedNode.kind}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      kind: e.target.value as TopologyNodeKind,
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-input border border-border text-foreground text-[11px] focus:outline-none focus:border-primary/60"
                >
                  <option value="machine">machine</option>
                  <option value="process">process</option>
                  <option value="service">service</option>
                  <option value="external">external</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoNodeRuntime}
                </label>
                <input
                  type="text"
                  list="topo-runtime-presets"
                  value={selectedNode.runtime ?? ""}
                  placeholder="pm2 / docker"
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      runtime: e.target.value.trim() || undefined,
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg bg-input border border-border text-foreground font-mono text-[11px] focus:outline-none focus:border-primary/60"
                />
                <datalist id="topo-runtime-presets">
                  {TOPOLOGY_RUNTIME_PRESETS.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoNodeRole}
                </label>
                <select
                  value={selectedNode.role ?? ""}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      role: (e.target.value || undefined) as
                        | TopologyNodeRole
                        | undefined,
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-input border border-border text-foreground text-[11px] focus:outline-none focus:border-primary/60"
                >
                  <option value="">—</option>
                  {TOPOLOGY_ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoNodeEnv}
                </label>
                <select
                  value={selectedNode.env ?? ""}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      env: (e.target.value || undefined) as
                        | TopologyNodeEnv
                        | undefined,
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-input border border-border text-foreground text-[11px] focus:outline-none focus:border-primary/60"
                >
                  <option value="">—</option>
                  {TOPOLOGY_ENV_OPTIONS.map((env) => (
                    <option key={env} value={env}>
                      {env}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Linked Host */}
            <div className="space-y-1">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoHostLink}
              </label>
              <SelectField
                value={selectedNode.hostId ?? ""}
                options={hostOptions}
                onChange={(nextHostId) => {
                  if (!nextHostId) {
                    onUpdateNode(selectedNode.id, { hostId: null });
                    return;
                  }
                  const target = hosts.find((h) => h.id === nextHostId);
                  if (!target) return;
                  if (selectedNode.kind === "machine") {
                    onUpdateNode(selectedNode.id, {
                      hostId: target.id,
                      label: target.alias,
                      subtitle: `${target.user}@${target.hostname}:${target.port}`,
                    });
                  } else {
                    onUpdateNode(selectedNode.id, { hostId: target.id });
                  }
                }}
              />
            </div>

            {/* Ports */}
            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoPorts}
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(selectedNode.ports ?? []).map((p) => (
                  <span
                    key={p}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/12 text-primary font-mono text-[10.5px]"
                  >
                    :{p}
                    <button
                      type="button"
                      onClick={() => {
                        const next = (selectedNode.ports ?? []).filter(
                          (x) => x !== p,
                        );
                        onUpdateNode(selectedNode.id, {
                          ports: next.length > 0 ? next : undefined,
                        });
                      }}
                      className="hover:text-danger cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={newPort}
                  onChange={(e) => setNewPort(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addPort();
                    }
                  }}
                  placeholder="3000"
                  className="flex-1 h-7 px-2 rounded-lg bg-input border border-border font-mono text-[11px] focus:outline-none focus:border-primary/60"
                />
                <button
                  type="button"
                  onClick={addPort}
                  className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border text-[11px] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Domains (searchable + copyable) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoDomains} ({(selectedNode.domains ?? []).length})
                </label>
              </div>
              {(selectedNode.domains?.length ?? 0) > 3 && (
                <div className="relative">
                  <Search className="w-3 h-3 text-muted-foreground absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={domainSearch}
                    onChange={(e) => setDomainSearch(e.target.value)}
                    placeholder={t.topoSearchDomains}
                    className="w-full h-7 pl-7 pr-2 rounded-lg bg-input border border-border text-[11px] focus:outline-none focus:border-primary/60"
                  />
                </div>
              )}
              {filteredDomains.length > 0 && (
                <div className="max-h-36 overflow-y-auto space-y-1 rounded-xl border border-border/70 bg-secondary/20 p-1.5">
                  {filteredDomains.map((dom) => (
                    <div
                      key={dom}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-card border border-border/60"
                    >
                      <Globe className="w-3 h-3 text-primary shrink-0" />
                      <span
                        title={dom}
                        className="font-mono text-[10.5px] truncate flex-1"
                      >
                        {dom}
                      </span>
                      <CopyButton value={dom} title={t.machineNoteCopyCode} />
                      <button
                        type="button"
                        onClick={() => {
                          const next = (selectedNode.domains ?? []).filter(
                            (x) => x !== dom,
                          );
                          onUpdateNode(selectedNode.id, {
                            domains: next.length > 0 ? next : undefined,
                          });
                        }}
                        className="p-0.5 text-muted-foreground hover:text-danger cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addDomain();
                    }
                  }}
                  placeholder="api.example.com"
                  className="flex-1 h-7 px-2 rounded-lg bg-input border border-border font-mono text-[11px] focus:outline-none focus:border-primary/60"
                />
                <button
                  type="button"
                  onClick={addDomain}
                  className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border text-[11px] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Service icon picker when service */}
            {selectedNode.kind === "service" && (
              <div className="space-y-1.5">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoNodeIcon}
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {TOPOLOGY_SERVICE_PRESETS.map((preset) => {
                    const active =
                      (selectedNode.serviceIcon ?? "service") === preset.icon;
                    return (
                      <button
                        key={preset.icon}
                        type="button"
                        onClick={() =>
                          onUpdateNode(selectedNode.id, {
                            serviceIcon: preset.icon as TopologyServiceIcon,
                          })
                        }
                        title={language === "vi" ? preset.labelVi : preset.label}
                        className={`h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                          active
                            ? "bg-primary/15 border-primary/50 text-primary"
                            : "bg-secondary/60 border-border/80 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {renderTopologyServiceIcon(preset.icon, "w-3.5 h-3.5")}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Color */}
            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoColor}
              </label>
              <ColorSwatches
                value={selectedNode.color || accent}
                onChange={(hex) =>
                  onUpdateNode(selectedNode.id, { color: hex })
                }
              />
            </div>

            {/* Inbound Connections */}
            <div className="space-y-1.5 pt-2 border-t border-border/70">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-muted-foreground uppercase tracking-wide">
                <ArrowDownLeft className="w-3 h-3 text-emerald-400" />
                <span>
                  {t.topoInbound} ({inboundEdges.length})
                </span>
              </div>
              {inboundEdges.length === 0 ? (
                <p className="text-[10.5px] text-muted-foreground/70 italic">
                  {t.topoNoConnections}
                </p>
              ) : (
                <div className="space-y-1">
                  {inboundEdges.map((edge) => {
                    const src = nodeById.get(edge.sourceNodeId);
                    return (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => onJumpToNode(edge.sourceNodeId)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg bg-secondary/45 border border-border/70 hover:border-primary/50 cursor-pointer space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="font-mono font-semibold text-[11px] truncate">
                            {src?.label ?? edge.sourceNodeId}
                          </span>
                          <span className="text-[9.5px] font-mono text-primary shrink-0">
                            {edge.protocol ?? ""}
                            {edge.port ? `:${edge.port}` : ""}
                            {!edge.protocol && !edge.port ? edge.label : ""}
                          </span>
                        </div>
                        {edge.evidence && edge.evidence.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap">
                            {edge.evidence.map((ev) => (
                              <span
                                key={ev}
                                className="px-1 py-0.2 rounded bg-background/70 text-[9px] font-mono text-muted-foreground"
                              >
                                {ev}
                              </span>
                            ))}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Outbound Connections */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-muted-foreground uppercase tracking-wide">
                <ArrowUpRight className="w-3 h-3 text-sky-400" />
                <span>
                  {t.topoOutbound} ({outboundEdges.length})
                </span>
              </div>
              {outboundEdges.length === 0 ? (
                <p className="text-[10.5px] text-muted-foreground/70 italic">
                  {t.topoNoConnections}
                </p>
              ) : (
                <div className="space-y-1">
                  {outboundEdges.map((edge) => {
                    const dst = nodeById.get(edge.targetNodeId);
                    return (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => onJumpToNode(edge.targetNodeId)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg bg-secondary/45 border border-border/70 hover:border-primary/50 cursor-pointer space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="font-mono font-semibold text-[11px] truncate">
                            {dst?.label ?? edge.targetNodeId}
                          </span>
                          <span className="text-[9.5px] font-mono text-primary shrink-0">
                            {edge.protocol ?? ""}
                            {edge.port ? `:${edge.port}` : ""}
                            {!edge.protocol && !edge.port ? edge.label : ""}
                          </span>
                        </div>
                        {edge.evidence && edge.evidence.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap">
                            {edge.evidence.map((ev) => (
                              <span
                                key={ev}
                                className="px-1 py-0.2 rounded bg-background/70 text-[9px] font-mono text-muted-foreground"
                              >
                                {ev}
                              </span>
                            ))}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Structured Metadata */}
            <div className="space-y-1.5 pt-2 border-t border-border/70">
              <div className="flex items-center justify-between">
                <label className="text-[10.5px] font-semibold text-muted-foreground uppercase tracking-wide">
                  Metadata
                </label>
                <span className="text-[9.5px] text-muted-foreground/75">
                  {t.topoMetadataNoSecret}
                </span>
              </div>
              {metadataEntries.length > 0 && (
                <div className="space-y-1">
                  {metadataEntries.map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-start justify-between gap-2 px-2 py-1.5 rounded-lg bg-secondary/35 border border-border/60 text-[10.5px]"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="font-mono font-semibold text-muted-foreground">
                          {k}
                        </div>
                        {Array.isArray(v) ? (
                          <div className="flex flex-wrap gap-1">
                            {v.map((item) => (
                              <span
                                key={item}
                                className="px-1.5 py-0.2 rounded bg-background/70 font-mono text-[10px] break-all"
                              >
                                {item}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="font-mono text-foreground break-all">
                            {v}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...(selectedNode.metadata ?? {}) };
                          delete next[k];
                          onUpdateNode(selectedNode.id, {
                            metadata:
                              Object.keys(next).length > 0 ? next : undefined,
                          });
                        }}
                        className="p-0.5 text-muted-foreground hover:text-danger cursor-pointer shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={newMetaKey}
                  onChange={(e) => setNewMetaKey(e.target.value)}
                  placeholder="cwd"
                  className="w-24 h-7 px-2 rounded-lg bg-input border border-border font-mono text-[10.5px] focus:outline-none focus:border-primary/60"
                />
                <input
                  type="text"
                  value={newMetaVal}
                  onChange={(e) => setNewMetaVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addMetadata();
                    }
                  }}
                  placeholder="/opt/app"
                  className="flex-1 h-7 px-2 rounded-lg bg-input border border-border font-mono text-[10.5px] focus:outline-none focus:border-primary/60"
                />
                <button
                  type="button"
                  onClick={addMetadata}
                  className="h-7 px-2 rounded-lg bg-secondary hover:bg-accent border border-border cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
    );
  }

  // ── Edge Inspector ──
  if (selectedEdge) {
    const srcNode = diagram.nodes.find(
      (n) => n.id === selectedEdge.sourceNodeId,
    );
    const dstNode = diagram.nodes.find(
      (n) => n.id === selectedEdge.targetNodeId,
    );
    const directions: {
      id: TopologyEdgeDirection;
      label: string;
      icon: React.ReactNode;
    }[] = [
      { id: "forward", label: t.topoEdgeForward, icon: <MoveRight className="w-3.5 h-3.5" /> },
      { id: "both", label: t.topoEdgeBoth, icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
      { id: "none", label: t.topoEdgeNone, icon: <Minus className="w-3.5 h-3.5" /> },
    ];
    const routings: { id: TopologyEdgeRouting; label: string }[] = [
      { id: "curved", label: t.topoEdgeCurved },
      { id: "straight", label: t.topoEdgeStraight },
      { id: "orthogonal", label: t.topoEdgeOrthogonal },
    ];
    const styles: { id: TopologyEdgeStyle; label: string }[] = [
      { id: "solid", label: t.topoEdgeSolid },
      { id: "dashed", label: t.topoEdgeDashed },
    ];

    const addEvidence = () => {
      const val = newEvidence.trim();
      if (!val) return;
      const next = Array.from(new Set([...(selectedEdge.evidence ?? []), val]));
      onUpdateEdge(selectedEdge.id, { evidence: next });
      setNewEvidence("");
    };

    return (
      <aside
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className={overlayClass}
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Link2 className="w-4 h-4 text-primary shrink-0" />
            <h3 className="text-sm font-semibold truncate">{t.topoEdgeTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <InspectorTabs
          active={tab}
          hasNote={hasNoteContent(selectedEdge.note)}
          detailsLabel={t.topoTabDetails}
          noteLabel={t.topoTabNote}
          onChange={setTab}
        />

        {tab === "note" ? (
          <TopologyNoteEditor
            entityKey={`edge:${selectedEdge.id}`}
            value={selectedEdge.note ?? ""}
            language={language}
            onChangeNote={(next) =>
              onUpdateEdge(selectedEdge.id, {
                note: next.trim() ? next : undefined,
              })
            }
          />
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-secondary/50 border border-border/80">
              <div className="flex items-center gap-1 min-w-0 flex-1 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => onJumpToNode(selectedEdge.sourceNodeId)}
                  className="truncate hover:text-primary cursor-pointer font-semibold"
                >
                  {srcNode?.label ?? "?"}
                </button>
                <span className="text-muted-foreground shrink-0">→</span>
                <button
                  type="button"
                  onClick={() => onJumpToNode(selectedEdge.targetNodeId)}
                  className="truncate hover:text-primary cursor-pointer font-semibold"
                >
                  {dstNode?.label ?? "?"}
                </button>
              </div>
              <button
                type="button"
                onClick={() => onSwapEdge(selectedEdge.id)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-card border border-border hover:border-primary/50 text-[10.5px] shrink-0 cursor-pointer"
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>{t.topoEdgeSwap}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoEdgeLabel}
              </label>
              <input
                type="text"
                value={selectedEdge.label}
                placeholder={t.topoEdgeLabelPlaceholder}
                onChange={(e) =>
                  onUpdateEdge(selectedEdge.id, { label: e.target.value })
                }
                className="w-full h-8 px-2.5 rounded-lg bg-input border border-border text-foreground focus:outline-none focus:border-primary/60"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoProtocol}
                </label>
                <input
                  type="text"
                  list="topo-protocol-presets"
                  value={selectedEdge.protocol ?? ""}
                  placeholder="https / mongo"
                  onChange={(e) =>
                    onUpdateEdge(selectedEdge.id, {
                      protocol: e.target.value.trim() || undefined,
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg bg-input border border-border font-mono text-[11px] focus:outline-none focus:border-primary/60"
                />
                <datalist id="topo-protocol-presets">
                  {TOPOLOGY_PROTOCOL_PRESETS.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  Port
                </label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={selectedEdge.port ?? ""}
                  placeholder="443"
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    onUpdateEdge(selectedEdge.id, {
                      port:
                        e.target.value &&
                        Number.isInteger(num) &&
                        num > 0 &&
                        num <= 65535
                          ? num
                          : undefined,
                    });
                  }}
                  className="w-full h-8 px-2.5 rounded-lg bg-input border border-border font-mono text-[11px] focus:outline-none focus:border-primary/60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoEdgeRouting}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {routings.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() =>
                      onUpdateEdge(selectedEdge.id, {
                        routing: r.id,
                        controlOffset: null,
                      })
                    }
                    className={`h-8 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      (selectedEdge.routing ?? "curved") === r.id
                        ? "bg-primary/15 border-primary/50 text-primary"
                        : "bg-secondary/60 border-border/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoEdgeDirection}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {directions.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      onUpdateEdge(selectedEdge.id, { direction: d.id })
                    }
                    className={`h-8 rounded-lg border inline-flex items-center justify-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
                      selectedEdge.direction === d.id
                        ? "bg-primary/15 border-primary/50 text-primary"
                        : "bg-secondary/60 border-border/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {d.icon}
                    <span>{d.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoEdgeStyle}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {styles.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      onUpdateEdge(selectedEdge.id, { style: s.id })
                    }
                    className={`h-8 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      selectedEdge.style === s.id
                        ? "bg-primary/15 border-primary/50 text-primary"
                        : "bg-secondary/60 border-border/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoEvidence}
              </label>
              <div className="flex flex-wrap gap-1">
                {(selectedEdge.evidence ?? []).map((ev) => (
                  <span
                    key={ev}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-secondary border border-border/70 font-mono text-[10px]"
                  >
                    {ev}
                    <button
                      type="button"
                      onClick={() => {
                        const next = (selectedEdge.evidence ?? []).filter(
                          (x) => x !== ev,
                        );
                        onUpdateEdge(selectedEdge.id, {
                          evidence: next.length > 0 ? next : undefined,
                        });
                      }}
                      className="hover:text-danger cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newEvidence}
                  onChange={(e) => setNewEvidence(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addEvidence();
                    }
                  }}
                  placeholder="env:MONGO_URI"
                  className="flex-1 h-7 px-2 rounded-lg bg-input border border-border font-mono text-[11px] focus:outline-none focus:border-primary/60"
                />
                <button
                  type="button"
                  onClick={addEvidence}
                  className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoColor}
              </label>
              <ColorSwatches
                value={selectedEdge.color || TOPOLOGY_COLORS[0]}
                onChange={(hex) =>
                  onUpdateEdge(selectedEdge.id, { color: hex })
                }
              />
            </div>

            <div className="pt-2 border-t border-border/70">
              <button
                type="button"
                onClick={() => onDeleteEdge(selectedEdge.id)}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/25 font-medium cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.topoEdgeDelete}</span>
              </button>
            </div>
          </div>
        )}
      </aside>
    );
  }

  // ── Group / Cluster Inspector ──
  if (selectedGroup) {
    const members = diagram.nodes.filter((n) => n.groupId === selectedGroup.id);
    const linkedHost = selectedGroup.hostId
      ? hosts.find((h) => h.id === selectedGroup.hostId) ?? null
      : null;

    return (
      <aside
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className={overlayClass}
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-primary shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold truncate">
                {selectedGroup.title}
              </h3>
              {selectedGroup.subtitle && (
                <div className="text-[10px] font-mono text-muted-foreground truncate">
                  {selectedGroup.subtitle}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <InspectorTabs
          active={tab}
          hasNote={hasNoteContent(selectedGroup.note)}
          detailsLabel={t.topoTabDetails}
          noteLabel={t.topoTabNote}
          onChange={setTab}
        />

        {tab === "note" ? (
          <TopologyNoteEditor
            entityKey={`group:${selectedGroup.id}`}
            value={selectedGroup.note ?? ""}
            language={language}
            onChangeNote={(next) =>
              onUpdateGroup(selectedGroup.id, {
                note: next.trim() ? next : undefined,
              })
            }
          />
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {linkedHost && (
              <button
                type="button"
                onClick={() => onConnectHost(linkedHost)}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:opacity-95 cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>
                  {t.topoConnectSsh}: {linkedHost.alias}
                </span>
              </button>
            )}

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoGroupName}
              </label>
              <input
                type="text"
                value={selectedGroup.title}
                onChange={(e) =>
                  onUpdateGroup(selectedGroup.id, { title: e.target.value })
                }
                className="w-full h-8 px-2.5 rounded-lg bg-input border border-border text-foreground focus:outline-none focus:border-primary/60"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoGroupSubtitle}
              </label>
              <input
                type="text"
                value={selectedGroup.subtitle ?? ""}
                placeholder="16vCPU · 31GB · Ubuntu 22.04 · WG 10.x.x.x"
                onChange={(e) =>
                  onUpdateGroup(selectedGroup.id, {
                    subtitle: e.target.value || undefined,
                  })
                }
                className="w-full h-8 px-2.5 rounded-lg bg-input border border-border font-mono text-[11px] text-foreground focus:outline-none focus:border-primary/60"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoGroupKind}
                </label>
                <select
                  value={selectedGroup.kind ?? "vps"}
                  onChange={(e) =>
                    onUpdateGroup(selectedGroup.id, {
                      kind: e.target.value as TopologyGroupKind,
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-input border border-border text-[11px] focus:outline-none focus:border-primary/60"
                >
                  {TOPOLOGY_GROUP_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoGroupBorder}
                </label>
                <select
                  value={resolveGroupBorderStyle(selectedGroup)}
                  onChange={(e) =>
                    onUpdateGroup(selectedGroup.id, {
                      borderStyle: e.target.value as TopologyGroupBorderStyle,
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-input border border-border text-[11px] focus:outline-none focus:border-primary/60"
                >
                  <option value="solid">{t.topoEdgeSolid}</option>
                  <option value="dashed">{t.topoEdgeDashed}</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoHostLink}
              </label>
              <SelectField
                value={selectedGroup.hostId ?? ""}
                options={hostOptions}
                onChange={(nextHostId) =>
                  onUpdateGroup(selectedGroup.id, {
                    hostId: nextHostId || null,
                  })
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10.5px] font-medium text-muted-foreground">
                {t.topoColor}
              </label>
              <ColorSwatches
                value={selectedGroup.color || TOPOLOGY_COLORS[0]}
                onChange={(hex) =>
                  onUpdateGroup(selectedGroup.id, { color: hex })
                }
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-medium text-muted-foreground">
                  {t.topoGroupMembers.replace("{n}", String(members.length))}
                </span>
                {members.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onFitGroupToMembers(selectedGroup.id)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-secondary border border-border hover:border-primary/50 text-[10px] cursor-pointer"
                  >
                    <Maximize2 className="w-2.5 h-2.5" />
                    <span>{t.topoFitGroupToMembers}</span>
                  </button>
                )}
              </div>
              {members.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onJumpToNode(m.id)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-secondary/40 border border-border/60 hover:border-primary/50 text-left cursor-pointer"
                    >
                      <span className="font-mono text-[11px] truncate">
                        {m.label}
                      </span>
                      <span className="text-[9.5px] font-mono text-muted-foreground shrink-0">
                        {m.role || m.kind}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-border/70 space-y-2">
              <button
                type="button"
                onClick={() => onDeleteGroup(selectedGroup.id)}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/25 font-medium cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.topoGroupDelete}</span>
              </button>
              <p className="text-[10px] text-muted-foreground leading-relaxed">
                {t.topoGroupDeleteHint}
              </p>
            </div>
          </div>
        )}
      </aside>
    );
  }

  // ── Topology / Diagram Inspector (blank canvas selected) ──
  const extCount = countExternalNodes(diagram);
  const hasStaging = diagramHasStagingOrTest(diagram);
  const notesCount =
    (hasNoteContent(diagram.note) ? 1 : 0) +
    diagram.groups.filter((g) => hasNoteContent(g.note)).length +
    diagram.nodes.filter((n) => hasNoteContent(n.note)).length +
    diagram.edges.filter((e) => hasNoteContent(e.note)).length;

  const addTag = () => {
    const clean = newTag.trim();
    if (!clean) return;
    const next = Array.from(new Set([...(diagram.tags ?? []), clean]));
    onUpdateDiagram({ tags: next });
    setNewTag("");
  };

  return (
    <aside
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={overlayClass}
    >
      <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Network className="w-4 h-4 text-primary shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold truncate">{diagram.name}</h3>
            <div className="text-[10px] font-mono text-muted-foreground truncate">
              {diagram.category || t.topoUncategorized}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <InspectorTabs
        active={tab}
        hasNote={diagramHasNote(diagram)}
        detailsLabel={t.topoTabDetails}
        noteLabel={t.topoTabNote}
        onChange={setTab}
      />

      {tab === "note" ? (
        <TopologyNoteEditor
          entityKey={`topo:${diagram.id}`}
          value={diagram.note ?? ""}
          language={language}
          placeholder={t.topoDiagramNotePlaceholder}
          onChangeNote={(next) =>
            onUpdateDiagram({ note: next.trim() ? next : undefined })
          }
        />
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Summary metrics */}
          <div className="grid grid-cols-3 gap-1.5">
            <div className="p-2 rounded-xl bg-secondary/45 border border-border/70 text-center">
              <div className="text-sm font-mono font-bold text-foreground">
                {diagram.groups.length}
              </div>
              <div className="text-[9.5px] text-muted-foreground">Clusters</div>
            </div>
            <div className="p-2 rounded-xl bg-secondary/45 border border-border/70 text-center">
              <div className="text-sm font-mono font-bold text-foreground">
                {diagram.nodes.length}
              </div>
              <div className="text-[9.5px] text-muted-foreground">Nodes</div>
            </div>
            <div className="p-2 rounded-xl bg-secondary/45 border border-border/70 text-center">
              <div className="text-sm font-mono font-bold text-foreground">
                {diagram.edges.length}
              </div>
              <div className="text-[9.5px] text-muted-foreground">Edges</div>
            </div>
            <div className="p-2 rounded-xl bg-danger/10 border border-danger/25 text-center">
              <div className="text-sm font-mono font-bold text-danger">
                {extCount}
              </div>
              <div className="text-[9.5px] text-danger/90">External</div>
            </div>
            <div className="p-2 rounded-xl bg-warning/10 border border-warning/25 text-center">
              <div className="text-sm font-mono font-bold text-warning">
                {notesCount}
              </div>
              <div className="text-[9.5px] text-warning/90">Notes</div>
            </div>
            <div className="p-2 rounded-xl bg-secondary/45 border border-border/70 text-center">
              <div className="text-sm font-mono font-bold text-foreground">
                {hasStaging ? "Yes" : "Prod"}
              </div>
              <div className="text-[9.5px] text-muted-foreground">Stg/Test</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10.5px] font-medium text-muted-foreground">
              {t.topoDiagramName}
            </label>
            <input
              type="text"
              value={diagram.name}
              onChange={(e) => onUpdateDiagram({ name: e.target.value })}
              className="w-full h-8 px-2.5 rounded-lg bg-input border border-border text-foreground focus:outline-none focus:border-primary/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[10.5px] font-medium text-muted-foreground">
              {t.topoCategory}
            </label>
            <input
              type="text"
              list="topo-category-list"
              value={diagram.category ?? ""}
              placeholder="RR88 / KJC & Nội bộ"
              onChange={(e) =>
                onUpdateDiagram({
                  category: e.target.value || undefined,
                })
              }
              className="w-full h-8 px-2.5 rounded-lg bg-input border border-border text-foreground focus:outline-none focus:border-primary/60"
            />
            <datalist id="topo-category-list">
              {existingCategories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10.5px] font-medium text-muted-foreground">
              {t.topoDescription}
            </label>
            <textarea
              rows={3}
              value={diagram.description}
              onChange={(e) => onUpdateDiagram({ description: e.target.value })}
              className="w-full p-2.5 rounded-lg bg-input border border-border text-foreground resize-none focus:outline-none focus:border-primary/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[10.5px] font-medium text-muted-foreground">
              Tags
            </label>
            <div className="flex flex-wrap gap-1">
              {(diagram.tags ?? []).map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-secondary border border-border/70 font-mono text-[10px]"
                >
                  #{tag}
                  <button
                    type="button"
                    onClick={() => {
                      const next = (diagram.tags ?? []).filter(
                        (x) => x !== tag,
                      );
                      onUpdateDiagram({
                        tags: next.length > 0 ? next : undefined,
                      });
                    }}
                    className="hover:text-danger cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder="prod, pm2, cross-vps"
                className="flex-1 h-7 px-2 rounded-lg bg-input border border-border font-mono text-[11px] focus:outline-none focus:border-primary/60"
              />
              <button
                type="button"
                onClick={addTag}
                className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
