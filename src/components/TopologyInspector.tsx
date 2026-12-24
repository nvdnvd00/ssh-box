import React, { useMemo } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Layers,
  Link2,
  Maximize2,
  Minus,
  MoveRight,
  Server,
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
  TopologyNode,
  TopologyServiceIcon,
} from "../types";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import {
  TOPOLOGY_COLORS,
  TOPOLOGY_SERVICE_PRESETS,
} from "../utils/topology";
import {
  formatRouteBadge,
  formatRouteTooltip,
  resolveConnectionRoute,
} from "../utils/connectionRoute";
import { SelectField } from "./SelectField";
import { MachineNotePanel } from "./MachineNotePanel";
import {
  renderTopologyServiceIcon,
  TopologySelection,
} from "./TopologyCanvas";

interface TopologyInspectorProps {
  diagram: TopologyDiagram;
  selection: TopologySelection;
  hosts: HostEntry[];
  proxyProfiles: ConnectionProxyProfile[];
  language: AppLanguage;
  onClose: () => void;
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
  onSaveHostNote: (hostId: string, note: string) => Promise<void>;
  onConnectHost: (host: HostEntry) => void;
}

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
          className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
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

export const TopologyInspector: React.FC<TopologyInspectorProps> = ({
  diagram,
  selection,
  hosts,
  proxyProfiles,
  language,
  onClose,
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
  onSaveHostNote,
  onConnectHost,
}) => {
  const t = getI18n(language);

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

  if (
    !selection ||
    (selectedNodes.length === 0 && !selectedEdge && !selectedGroup)
  ) {
    return null;
  }

  const overlayClass =
    "absolute top-3 right-3 bottom-3 w-[348px] lg:w-[376px] max-w-[calc(100%-24px)] rounded-2xl border border-border bg-card shadow-2xl flex flex-col overflow-hidden z-30";

  // Multi-node Selection Inspector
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
            {selectedNodes.map((n) => (
              <div
                key={n.id}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary/50 border border-border/70"
              >
                {n.kind === "machine" ? (
                  <Server className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  renderTopologyServiceIcon(
                    n.serviceIcon,
                    "w-3.5 h-3.5 text-primary shrink-0",
                  )
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{n.label}</div>
                  <div className="text-[10px] font-mono text-muted-foreground truncate">
                    {n.subtitle}
                  </div>
                </div>
              </div>
            ))}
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

  // Machine Node Inspector + Embedded MachineNotePanel
  if (selectedNode && selectedNode.kind === "machine") {
    const host = selectedNode.hostId
      ? hosts.find((h) => h.id === selectedNode.hostId) ?? null
      : null;
    const route = host
      ? resolveConnectionRoute(host, hosts, proxyProfiles)
      : null;
    const routeBadge =
      route && !route.isDirect ? formatRouteBadge(route, language) : "";
    const routeTip = route ? formatRouteTooltip(route, language) : "";

    return (
      <aside
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className={overlayClass}
      >
        <div className="p-4 space-y-3 border-b border-border shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-emerald-500/12 text-emerald-400 shrink-0">
                <Server className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground truncate">
                  {host?.alias || selectedNode.label}
                </div>
                <div className="text-[11px] font-mono text-muted-foreground truncate">
                  {host
                    ? `${host.user}@${host.hostname}:${host.port}`
                    : selectedNode.subtitle}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {routeBadge && (
            <div
              title={routeTip}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/12 text-primary border border-primary/25 text-[11px] font-medium"
            >
              <Waypoints className="w-3 h-3 shrink-0" />
              <span>{routeBadge}</span>
            </div>
          )}

          {!host && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 text-amber-400 font-medium">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{t.topoUnlinkedHost}</span>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground">
                  {t.topoRelinkHost}
                </label>
                <SelectField
                  value=""
                  options={hostOptions}
                  onChange={(nextHostId) => {
                    if (!nextHostId) return;
                    const target = hosts.find((h) => h.id === nextHostId);
                    if (!target) return;
                    onUpdateNode(selectedNode.id, {
                      hostId: target.id,
                      label: target.alias,
                      subtitle: `${target.user}@${target.hostname}:${target.port}`,
                    });
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            {host && (
              <button
                type="button"
                onClick={() => onConnectHost(host)}
                className="flex-1 h-8 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer transition-all"
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>{t.topoConnectSsh}</span>
              </button>
            )}
            {selectedNode.groupId && (
              <button
                type="button"
                onClick={() => onDetachNodesFromGroup([selectedNode.id])}
                className="h-8 w-8 inline-flex items-center justify-center rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/80 cursor-pointer transition-colors shrink-0"
                title={t.topoDetachFromGroup}
              >
                <Unlink className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onDeleteNodes([selectedNode.id])}
              className="h-8 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-secondary hover:bg-rose-500/15 text-muted-foreground hover:text-rose-400 border border-border/80 text-xs font-medium cursor-pointer transition-colors"
              title={t.topoRemoveFromMap}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.topoRemoveFromMap}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-muted-foreground">
              {t.topoColor}
            </div>
            <ColorSwatches
              value={selectedNode.color || "#34d399"}
              onChange={(hex) => onUpdateNode(selectedNode.id, { color: hex })}
            />
          </div>
        </div>

        {/* Embedded MachineNotePanel */}
        <div className="flex-1 min-h-0 flex flex-col">
          <MachineNotePanel
            host={host}
            language={language}
            onSaveNote={onSaveHostNote}
            emptyReason="unsavedHost"
          />
        </div>
      </aside>
    );
  }

  // Service Node Inspector
  if (selectedNode && selectedNode.kind === "service") {
    return (
      <aside
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className={overlayClass}
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {renderTopologyServiceIcon(
              selectedNode.serviceIcon,
              "w-4 h-4 text-primary shrink-0",
            )}
            <h3 className="text-sm font-semibold truncate">
              {selectedNode.label}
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
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground">
              {t.topoNodeLabel}
            </label>
            <input
              type="text"
              value={selectedNode.label}
              onChange={(e) =>
                onUpdateNode(selectedNode.id, { label: e.target.value })
              }
              className="w-full h-9 px-3 rounded-xl bg-input border border-border text-foreground focus:outline-none focus:border-primary/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground">
              {t.topoNodeSubtitle}
            </label>
            <input
              type="text"
              value={selectedNode.subtitle}
              onChange={(e) =>
                onUpdateNode(selectedNode.id, { subtitle: e.target.value })
              }
              className="w-full h-9 px-3 rounded-xl bg-input border border-border text-foreground font-mono text-[11px] focus:outline-none focus:border-primary/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground">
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
                    className={`h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                      active
                        ? "bg-primary/15 border-primary/50 text-primary"
                        : "bg-secondary/60 border-border/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {renderTopologyServiceIcon(preset.icon, "w-4 h-4")}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground">
              {t.topoColor}
            </label>
            <ColorSwatches
              value={selectedNode.color || TOPOLOGY_COLORS[0]}
              onChange={(hex) => onUpdateNode(selectedNode.id, { color: hex })}
            />
          </div>

          <div className="pt-2 border-t border-border/70 space-y-2">
            {selectedNode.groupId && (
              <button
                type="button"
                onClick={() => onDetachNodesFromGroup([selectedNode.id])}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/80 font-medium cursor-pointer transition-colors"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>{t.topoDetachFromGroup}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDeleteNodes([selectedNode.id])}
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

  // Edge Inspector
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
      {
        id: "forward",
        label: t.topoEdgeForward,
        icon: <MoveRight className="w-3.5 h-3.5" />,
      },
      {
        id: "both",
        label: t.topoEdgeBoth,
        icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
      },
      {
        id: "none",
        label: t.topoEdgeNone,
        icon: <Minus className="w-3.5 h-3.5" />,
      },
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

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-secondary/50 border border-border/80">
            <span className="truncate font-medium">
              {srcNode?.label ?? "?"} → {dstNode?.label ?? "?"}
            </span>
            <button
              type="button"
              onClick={() => onSwapEdge(selectedEdge.id)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-card border border-border hover:border-primary/50 text-[11px] shrink-0 cursor-pointer"
              title={t.topoEdgeSwap}
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>{t.topoEdgeSwap}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground">
              {t.topoEdgeLabel}
            </label>
            <input
              type="text"
              value={selectedEdge.label}
              placeholder={t.topoEdgeLabelPlaceholder}
              onChange={(e) =>
                onUpdateEdge(selectedEdge.id, { label: e.target.value })
              }
              className="w-full h-9 px-3 rounded-xl bg-input border border-border text-foreground focus:outline-none focus:border-primary/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground">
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
                  className={`h-9 rounded-xl border text-[11px] font-medium cursor-pointer transition-colors ${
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
            <label className="text-[11px] font-medium text-muted-foreground">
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
                  className={`h-9 rounded-xl border inline-flex items-center justify-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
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
            <label className="text-[11px] font-medium text-muted-foreground">
              {t.topoEdgeStyle}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {styles.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onUpdateEdge(selectedEdge.id, { style: s.id })}
                  className={`h-9 rounded-xl border text-[11px] font-medium cursor-pointer transition-colors ${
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
            <label className="text-[11px] font-medium text-muted-foreground">
              {t.topoColor}
            </label>
            <ColorSwatches
              value={selectedEdge.color || TOPOLOGY_COLORS[0]}
              onChange={(hex) => onUpdateEdge(selectedEdge.id, { color: hex })}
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
      </aside>
    );
  }

  // Group Inspector
  if (selectedGroup) {
    const memberCount = diagram.nodes.filter(
      (n) => n.groupId === selectedGroup.id,
    ).length;

    return (
      <aside
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className={overlayClass}
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-primary shrink-0" />
            <h3 className="text-sm font-semibold truncate">{t.topoGroupTitle}</h3>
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
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground">
              {t.topoGroupName}
            </label>
            <input
              type="text"
              value={selectedGroup.title}
              onChange={(e) =>
                onUpdateGroup(selectedGroup.id, { title: e.target.value })
              }
              className="w-full h-9 px-3 rounded-xl bg-input border border-border text-foreground focus:outline-none focus:border-primary/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground">
              {t.topoColor}
            </label>
            <ColorSwatches
              value={selectedGroup.color || TOPOLOGY_COLORS[0]}
              onChange={(hex) =>
                onUpdateGroup(selectedGroup.id, { color: hex })
              }
            />
          </div>

          <div className="px-3 py-2 rounded-xl bg-secondary/50 border border-border/70 text-muted-foreground flex items-center justify-between gap-2">
            <span>{t.topoGroupMembers.replace("{n}", String(memberCount))}</span>
            {memberCount > 0 && (
              <button
                type="button"
                onClick={() => onFitGroupToMembers(selectedGroup.id)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-card border border-border hover:border-primary/50 text-[10px] text-foreground cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                <span>{t.topoFitGroupToMembers}</span>
              </button>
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
      </aside>
    );
  }

  return null;
};
