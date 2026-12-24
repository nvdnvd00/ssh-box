import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Download,
  Edit3,
  FolderPlus,
  LayoutGrid,
  MoreHorizontal,
  Network,
  PanelLeft,
  Plus,
  Redo2,
  Search,
  Server,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Waypoints,
  X,
} from "lucide-react";
import type {
  AgentTopologyContext,
  HostEntry,
  ResourcesStoreData,
  TopologyAiProposal,
  TopologyDiagram,
  TopologyGroup,
  TopologyNode,
  TopologyServiceIcon,
} from "../types";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import {
  autoArrangeTopology,
  buildTopologyExportBundle,
  computeAutoRouteOverlays,
  computeGroupBoundsForNodes,
  computeMinGroupSizeForMembers,
  findContainingGroupId,
  fitGroupsToMembers,
  GROUP_MIN_HEIGHT,
  GROUP_MIN_WIDTH,
  importTopologyFromBundle,
  NODE_HEIGHT,
  NODE_WIDTH,
  snapToGrid,
  TOPOLOGY_COLORS,
  TOPOLOGY_SERVICE_PRESETS,
  upsertConnectionBetweenNodes,
} from "../utils/topology";
import { buildTopologyPreview } from "../utils/topologyAi";
import { SelectField } from "./SelectField";
import {
  renderTopologyServiceIcon,
  TopologyCanvas,
  TopologySelection,
  TopologyViewport,
} from "./TopologyCanvas";
import { TopologyInspector } from "./TopologyInspector";

interface TopologyWorkspaceProps {
  hosts: HostEntry[];
  resources: ResourcesStoreData;
  language: AppLanguage;
  onUpdateResources: (next: ResourcesStoreData) => void;
  onSaveHostNote: (hostId: string, note: string) => Promise<void>;
  onConnectHost: (host: HostEntry) => void;
  activeAiProposal?: TopologyAiProposal | null;
  aiDrawerOpen?: boolean;
  onToggleAiDrawer?: () => void;
  onApplyAiProposal?: (proposalId: string) => void;
  onRejectAiProposal?: (proposalId: string) => void;
  onSyncTopologyContext?: (ctx: AgentTopologyContext) => void;
  registerApplyProposalHandler?: (fn: ((proposalId: string) => Promise<void>) | null) => void;
}

const DEFAULT_VIEWPORT: TopologyViewport = { x: 40, y: 40, zoom: 1 };
const AUTOSAVE_MS = 500;
const MAX_UNDO_STEPS = 40;
const UNDO_COALESCE_MS = 600;

function makeId(prefix: string): string {
  return `${prefix}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const TopologyWorkspace: React.FC<TopologyWorkspaceProps> = ({
  hosts,
  resources,
  language,
  onUpdateResources,
  onSaveHostNote,
  onConnectHost,
  activeAiProposal = null,
  aiDrawerOpen = false,
  onToggleAiDrawer,
  onApplyAiProposal,
  onRejectAiProposal,
  onSyncTopologyContext,
  registerApplyProposalHandler,
}) => {
  const t = getI18n(language);
  const topologies = resources.topologies ?? [];

  const [activeDiagramId, setActiveDiagramId] = useState<string>(
    () => topologies[0]?.id ?? "",
  );
  const [draft, setDraft] = useState<TopologyDiagram | null>(
    () => topologies[0] ?? null,
  );
  const [viewport, setViewport] = useState<TopologyViewport>(DEFAULT_VIEWPORT);
  const [smoothViewport, setSmoothViewport] = useState(false);
  const [interactionMode, setInteractionMode] = useState<"select" | "pan">(
    "select",
  );
  const [selection, setSelection] = useState<TopologySelection>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [diagramMenuOpen, setDiagramMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [paletteSearch, setPaletteSearch] = useState("");
  const [renamingName, setRenamingName] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [statusBanner, setStatusBanner] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);
  const [historyState, setHistoryState] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const diagramMenuRef = useRef<HTMLDivElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const smoothTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const dirtyRef = useRef(false);
  const latestDraftRef = useRef<TopologyDiagram | null>(draft);
  const onUpdateResourcesRef = useRef(onUpdateResources);
  onUpdateResourcesRef.current = onUpdateResources;
  const historyRef = useRef<{
    past: TopologyDiagram[];
    future: TopologyDiagram[];
    lastCoalesceAt: number;
  }>({ past: [], future: [], lastCoalesceAt: 0 });
  const prevAiDrawerOpenRef = useRef(aiDrawerOpen);
  const lastFittedProposalIdRef = useRef<string | null>(null);

  const resetHistory = useCallback(() => {
    historyRef.current = { past: [], future: [], lastCoalesceAt: 0 };
    setHistoryState({ canUndo: false, canRedo: false });
  }, []);

  const animateViewportTo = useCallback((next: TopologyViewport) => {
    if (smoothTimerRef.current !== null) {
      window.clearTimeout(smoothTimerRef.current);
    }
    setSmoothViewport(true);
    setViewport(next);
    smoothTimerRef.current = window.setTimeout(() => {
      smoothTimerRef.current = null;
      setSmoothViewport(false);
    }, 240);
  }, []);

  const clearSaveTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const persistDiagram = useCallback(
    async (diagram: TopologyDiagram) => {
      clearSaveTimer();
      dirtyRef.current = false;
      if (mountedRef.current) setSaveState("saving");
      try {
        const nextStore = await invoke<ResourcesStoreData>("save_topology", {
          diagram,
        });
        onUpdateResourcesRef.current(nextStore);
        if (mountedRef.current && !dirtyRef.current) {
          setSaveState("saved");
        }
      } catch (err) {
        if (mountedRef.current) {
          dirtyRef.current = true;
          setSaveState("error");
          setStatusBanner({ kind: "error", text: String(err) });
        }
      }
    },
    [clearSaveTimer],
  );

  useEffect(() => {
    if (!diagramMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        diagramMenuRef.current &&
        !diagramMenuRef.current.contains(e.target as Node)
      ) {
        setDiagramMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDiagramMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [diagramMenuOpen]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearSaveTimer();
      if (smoothTimerRef.current !== null) {
        window.clearTimeout(smoothTimerRef.current);
      }
      if (dirtyRef.current && latestDraftRef.current) {
        const toSave = latestDraftRef.current;
        dirtyRef.current = false;
        void invoke<ResourcesStoreData>("save_topology", { diagram: toSave })
          .then((res) => onUpdateResourcesRef.current(res))
          .catch(() => undefined);
      }
    };
  }, [clearSaveTimer]);

  // Keep draft synced when diagram list changes externally (e.g. initial load / delete).
  useEffect(() => {
    if (topologies.length === 0) {
      if (!dirtyRef.current) {
        setActiveDiagramId("");
        setDraft(null);
        latestDraftRef.current = null;
      }
      return;
    }
    const found = topologies.find((d) => d.id === activeDiagramId);
    if (!found) {
      const first = topologies[0];
      setActiveDiagramId(first.id);
      setDraft(first);
      latestDraftRef.current = first;
      setSelection(null);
      setViewport(DEFAULT_VIEWPORT);
    } else if (!dirtyRef.current && latestDraftRef.current?.id !== found.id) {
      setDraft(found);
      latestDraftRef.current = found;
    }
  }, [topologies, activeDiagramId]);

  const mutateDraft = useCallback(
    (
      updater: (prev: TopologyDiagram) => TopologyDiagram,
      opts?: { history?: "push" | "coalesce" | "skip" },
    ) => {
      const historyMode = opts?.history ?? "push";
      setDraft((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        if (next === prev) return prev;

        if (historyMode === "push") {
          const hist = historyRef.current;
          hist.past.push(prev);
          if (hist.past.length > MAX_UNDO_STEPS) hist.past.shift();
          hist.future = [];
          hist.lastCoalesceAt = 0;
          setHistoryState({ canUndo: hist.past.length > 0, canRedo: false });
        } else if (historyMode === "coalesce") {
          const now = Date.now();
          const hist = historyRef.current;
          if (now - hist.lastCoalesceAt > UNDO_COALESCE_MS) {
            hist.past.push(prev);
            if (hist.past.length > MAX_UNDO_STEPS) hist.past.shift();
            hist.future = [];
            setHistoryState({ canUndo: hist.past.length > 0, canRedo: false });
          }
          hist.lastCoalesceAt = now;
        }

        latestDraftRef.current = next;
        dirtyRef.current = true;
        setSaveState("saving");
        clearSaveTimer();
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          if (dirtyRef.current && latestDraftRef.current?.id === next.id) {
            void persistDiagram(latestDraftRef.current);
          }
        }, AUTOSAVE_MS);
        return next;
      });
    },
    [clearSaveTimer, persistDiagram],
  );

  const handleUndo = useCallback(() => {
    const hist = historyRef.current;
    if (hist.past.length === 0 || !latestDraftRef.current) return;
    const current = latestDraftRef.current;
    const previous = hist.past.pop()!;
    hist.future.push(current);
    hist.lastCoalesceAt = 0;
    setHistoryState({
      canUndo: hist.past.length > 0,
      canRedo: hist.future.length > 0,
    });
    mutateDraft(() => previous, { history: "skip" });
  }, [mutateDraft]);

  const handleRedo = useCallback(() => {
    const hist = historyRef.current;
    if (hist.future.length === 0 || !latestDraftRef.current) return;
    const current = latestDraftRef.current;
    const next = hist.future.pop()!;
    hist.past.push(current);
    hist.lastCoalesceAt = 0;
    setHistoryState({
      canUndo: hist.past.length > 0,
      canRedo: hist.future.length > 0,
    });
    mutateDraft(() => next, { history: "skip" });
  }, [mutateDraft]);

  const switchDiagram = useCallback(
    async (nextId: string) => {
      if (nextId === activeDiagramId) return;
      if (dirtyRef.current && latestDraftRef.current) {
        await persistDiagram(latestDraftRef.current);
      }
      const target = topologies.find((d) => d.id === nextId) ?? null;
      resetHistory();
      setActiveDiagramId(target?.id ?? "");
      setDraft(target);
      latestDraftRef.current = target;
      setSelection(null);
      setInspectorOpen(false);
      setRenamingName(null);
      setViewport(DEFAULT_VIEWPORT);
      setSaveState("idle");
    },
    [activeDiagramId, persistDiagram, topologies, resetHistory],
  );

  const handleCreateDiagram = async () => {
    if (dirtyRef.current && latestDraftRef.current) {
      await persistDiagram(latestDraftRef.current);
    }
    const baseName = `${t.topoDefaultName} ${topologies.length + 1}`;
    const created: TopologyDiagram = {
      id: "",
      name: baseName,
      description: "",
      nodes: [],
      groups: [],
      edges: [],
      showAutoRoutes: true,
      createdDate: 0,
      updatedDate: 0,
    };
    try {
      const nextStore = await invoke<ResourcesStoreData>("save_topology", {
        diagram: created,
      });
      onUpdateResources(nextStore);
      const saved = nextStore.topologies?.[nextStore.topologies.length - 1];
      if (saved) {
        resetHistory();
        setActiveDiagramId(saved.id);
        setDraft(saved);
        latestDraftRef.current = saved;
        setSelection(null);
        setInspectorOpen(false);
        setViewport(DEFAULT_VIEWPORT);
      }
    } catch (err) {
      setStatusBanner({ kind: "error", text: String(err) });
    }
  };

  const handleDeleteDiagram = async () => {
    if (!draft) return;
    if (!window.confirm(t.topoDeleteConfirm.replace("{name}", draft.name))) {
      return;
    }
    clearSaveTimer();
    dirtyRef.current = false;
    try {
      const nextStore = await invoke<ResourcesStoreData>("delete_topology", {
        topologyId: draft.id,
      });
      onUpdateResources(nextStore);
      const remaining = nextStore.topologies ?? [];
      const next = remaining[0] ?? null;
      resetHistory();
      setActiveDiagramId(next?.id ?? "");
      setDraft(next);
      latestDraftRef.current = next;
      setSelection(null);
      setInspectorOpen(false);
      setViewport(DEFAULT_VIEWPORT);
    } catch (err) {
      setStatusBanner({ kind: "error", text: String(err) });
    }
  };

  const handleCommitRename = () => {
    if (!draft || renamingName === null) return;
    const clean = renamingName.trim();
    setRenamingName(null);
    if (!clean || clean === draft.name) return;
    mutateDraft((prev) => ({ ...prev, name: clean }));
  };

  const getViewportCenterWorld = useCallback(() => {
    const rect = canvasWrapRef.current?.getBoundingClientRect();
    const w = rect?.width ?? 800;
    const h = rect?.height ?? 560;
    return {
      x: snapToGrid((w / 2 - viewport.x) / viewport.zoom - NODE_WIDTH / 2),
      y: snapToGrid((h / 2 - viewport.y) / viewport.zoom - NODE_HEIGHT / 2),
    };
  }, [viewport]);

  const handleFitView = useCallback(() => {
    if (!draft) return;
    const rect = canvasWrapRef.current?.getBoundingClientRect();
    const cw = rect?.width ?? 900;
    const ch = rect?.height ?? 600;
    if (draft.nodes.length === 0 && draft.groups.length === 0) {
      animateViewportTo(DEFAULT_VIEWPORT);
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const g of draft.groups) {
      minX = Math.min(minX, g.x);
      minY = Math.min(minY, g.y);
      maxX = Math.max(maxX, g.x + g.width);
      maxY = Math.max(maxY, g.y + g.height);
    }
    for (const n of draft.nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + NODE_WIDTH);
      maxY = Math.max(maxY, n.y + NODE_HEIGHT);
    }
    const pad = 64;
    const bw = Math.max(200, maxX - minX);
    const bh = Math.max(150, maxY - minY);
    const zoom = Math.min(
      1.25,
      Math.max(0.35, Math.min((cw - pad * 2) / bw, (ch - pad * 2) / bh)),
    );
    const x = (cw - bw * zoom) / 2 - minX * zoom;
    const y = (ch - bh * zoom) / 2 - minY * zoom;
    animateViewportTo({ x, y, zoom });
  }, [draft, animateViewportTo]);

  const handleAddGroup = () => {
    if (!draft) return;
    const center = getViewportCenterWorld();
    const newGroup: TopologyGroup = {
      id: makeId("grp"),
      title: `${t.topoDefaultName} ${draft.groups.length + 1}`,
      color: TOPOLOGY_COLORS[draft.groups.length % TOPOLOGY_COLORS.length],
      x: snapToGrid(center.x - 60),
      y: snapToGrid(center.y - 60),
      width: 384,
      height: 256,
    };
    mutateDraft((prev) => ({ ...prev, groups: [...prev.groups, newGroup] }));
    setSelection({ kind: "group", id: newGroup.id });
  };

  const handleGroupSelectedNodes = useCallback(() => {
    if (!draft || selection?.kind !== "nodes" || selection.ids.length === 0) {
      return;
    }
    const idSet = new Set(selection.ids);
    const members = draft.nodes.filter((n) => idSet.has(n.id));
    if (members.length === 0) return;

    const bounds = computeGroupBoundsForNodes(members);
    const groupId = makeId("grp");
    const newGroup: TopologyGroup = {
      id: groupId,
      title: `${t.topoDefaultName} ${draft.groups.length + 1}`,
      color: TOPOLOGY_COLORS[draft.groups.length % TOPOLOGY_COLORS.length],
      ...bounds,
    };

    mutateDraft((prev) => ({
      ...prev,
      groups: [...prev.groups, newGroup],
      nodes: prev.nodes.map((n) => (idSet.has(n.id) ? { ...n, groupId } : n)),
    }));
    setSelection({ kind: "group", id: groupId });
    setInspectorOpen(false);
  }, [draft, selection, t.topoDefaultName, mutateDraft]);

  const handleFitGroupToMembers = useCallback(
    (groupId: string) => {
      if (!draft) return;
      const members = draft.nodes.filter((n) => n.groupId === groupId);
      if (members.length === 0) return;
      const bounds = computeGroupBoundsForNodes(members);
      mutateDraft((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === groupId ? { ...g, ...bounds } : g,
        ),
      }));
    },
    [draft, mutateDraft],
  );

  const handlePlaceMachine = useCallback(
    (hostId: string, worldX?: number, worldY?: number) => {
      if (!draft) return;
      const host = hosts.find((h) => h.id === hostId);
      if (!host) return;
      const existing = draft.nodes.find(
        (n) => n.kind === "machine" && n.hostId === hostId,
      );
      if (existing) {
        setSelection({ kind: "nodes", ids: [existing.id] });
        return;
      }
      const pos =
        worldX !== undefined && worldY !== undefined
          ? { x: Math.round(worldX), y: Math.round(worldY) }
          : getViewportCenterWorld();
      const groupId = findContainingGroupId(pos, draft.groups);
      const newNode: TopologyNode = {
        id: makeId("node"),
        kind: "machine",
        hostId: host.id,
        label: host.alias,
        subtitle: `${host.user}@${host.hostname}:${host.port}`,
        serviceIcon: null,
        x: pos.x,
        y: pos.y,
        groupId,
        color: null,
      };
      mutateDraft((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
      setSelection({ kind: "nodes", ids: [newNode.id] });
    },
    [draft, hosts, getViewportCenterWorld, mutateDraft],
  );

  const handlePlaceService = useCallback(
    (icon: TopologyServiceIcon, worldX?: number, worldY?: number) => {
      if (!draft) return;
      const preset =
        TOPOLOGY_SERVICE_PRESETS.find((p) => p.icon === icon) ??
        TOPOLOGY_SERVICE_PRESETS[TOPOLOGY_SERVICE_PRESETS.length - 1];
      const pos =
        worldX !== undefined && worldY !== undefined
          ? { x: Math.round(worldX), y: Math.round(worldY) }
          : getViewportCenterWorld();
      const groupId = findContainingGroupId(pos, draft.groups);
      const newNode: TopologyNode = {
        id: makeId("svc"),
        kind: "service",
        hostId: null,
        label: language === "vi" ? preset.labelVi : preset.label,
        subtitle: preset.subtitle,
        serviceIcon: preset.icon,
        x: pos.x,
        y: pos.y,
        groupId,
        color: preset.color,
      };
      mutateDraft((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
      setSelection({ kind: "nodes", ids: [newNode.id] });
    },
    [draft, language, getViewportCenterWorld, mutateDraft],
  );

  const handleAddFolderAsCluster = (folderName: string, folderHosts: HostEntry[]) => {
    if (!draft || folderHosts.length === 0) return;
    const existingHostIds = new Set(
      draft.nodes
        .filter((n) => n.kind === "machine" && n.hostId)
        .map((n) => n.hostId!),
    );
    const toAdd = folderHosts.filter((h) => !existingHostIds.has(h.id));
    if (toAdd.length === 0) return;

    const cols = toAdd.length <= 1 ? 1 : 2;
    const rows = Math.ceil(toAdd.length / cols);
    const gapX = 32;
    const gapY = 24;
    const padX = 24;
    const headerPad = 56;
    const width = Math.max(
      GROUP_MIN_WIDTH,
      snapToGrid(padX * 2 + cols * NODE_WIDTH + Math.max(0, cols - 1) * gapX),
    );
    const height = Math.max(
      GROUP_MIN_HEIGHT,
      snapToGrid(headerPad + 24 + rows * NODE_HEIGHT + Math.max(0, rows - 1) * gapY),
    );

    const baseX = snapToGrid(48 + draft.groups.length * 48);
    const baseY = snapToGrid(48 + draft.groups.length * 32);
    const groupId = makeId("grp");

    const newGroup: TopologyGroup = {
      id: groupId,
      title: folderName,
      color: TOPOLOGY_COLORS[draft.groups.length % TOPOLOGY_COLORS.length],
      x: baseX,
      y: baseY,
      width,
      height,
    };

    const newNodes: TopologyNode[] = toAdd.map((host, idx) => ({
      id: makeId("node"),
      kind: "machine",
      hostId: host.id,
      label: host.alias,
      subtitle: `${host.user}@${host.hostname}:${host.port}`,
      serviceIcon: null,
      x: snapToGrid(baseX + padX + (idx % cols) * (NODE_WIDTH + gapX)),
      y: snapToGrid(baseY + headerPad + Math.floor(idx / cols) * (NODE_HEIGHT + gapY)),
      groupId,
      color: null,
    }));

    mutateDraft((prev) => ({
      ...prev,
      groups: [...prev.groups, newGroup],
      nodes: [...prev.nodes, ...newNodes],
    }));
    setSelection({ kind: "group", id: groupId });
  };

  const handleDeleteNodes = useCallback(
    (nodeIds: string[]) => {
      if (nodeIds.length === 0) return;
      const idSet = new Set(nodeIds);
      mutateDraft((prev) => {
        const affectedGroups = new Set<string>();
        for (const n of prev.nodes) {
          if (idSet.has(n.id) && n.groupId) affectedGroups.add(n.groupId);
        }
        const nextNodes = prev.nodes.filter((n) => !idSet.has(n.id));
        const nextGroups =
          affectedGroups.size > 0
            ? fitGroupsToMembers(prev.groups, nextNodes, affectedGroups)
            : prev.groups;
        return {
          ...prev,
          groups: nextGroups,
          nodes: nextNodes,
          edges: prev.edges.filter(
            (e) => !idSet.has(e.sourceNodeId) && !idSet.has(e.targetNodeId),
          ),
        };
      });
      setSelection((prev) => {
        if (prev?.kind !== "nodes") return prev;
        const remaining = prev.ids.filter((id) => !idSet.has(id));
        return remaining.length > 0 ? { kind: "nodes", ids: remaining } : null;
      });
    },
    [mutateDraft],
  );

  const handleDetachNodesFromGroup = useCallback(
    (nodeIds: string[]) => {
      if (nodeIds.length === 0) return;
      const idSet = new Set(nodeIds);
      mutateDraft((prev) => {
        const affectedGroups = new Set<string>();
        for (const n of prev.nodes) {
          if (idSet.has(n.id) && n.groupId) affectedGroups.add(n.groupId);
        }
        if (affectedGroups.size === 0) return prev;
        const nextNodes = prev.nodes.map((n) =>
          idSet.has(n.id) ? { ...n, groupId: null } : n,
        );
        return {
          ...prev,
          nodes: nextNodes,
          groups: fitGroupsToMembers(prev.groups, nextNodes, affectedGroups),
        };
      });
    },
    [mutateDraft],
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      mutateDraft((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== edgeId),
      }));
      setSelection((prev) =>
        prev?.kind === "edge" && prev.id === edgeId ? null : prev,
      );
    },
    [mutateDraft],
  );

  const handleDeleteGroup = useCallback(
    (groupId: string) => {
      mutateDraft((prev) => ({
        ...prev,
        groups: prev.groups.filter((g) => g.id !== groupId),
        nodes: prev.nodes.map((n) =>
          n.groupId === groupId ? { ...n, groupId: null } : n,
        ),
      }));
      setSelection((prev) =>
        prev?.kind === "group" && prev.id === groupId ? null : prev,
      );
    },
    [mutateDraft],
  );

  const handleDeleteSelection = useCallback(() => {
    if (!selection) return;
    if (selection.kind === "nodes") handleDeleteNodes(selection.ids);
    else if (selection.kind === "edge") handleDeleteEdge(selection.id);
    else if (selection.kind === "group") handleDeleteGroup(selection.id);
  }, [selection, handleDeleteNodes, handleDeleteEdge, handleDeleteGroup]);

  // Canvas keyboard shortcuts (ignore when typing inside inputs/textareas/selects).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const inEditable = Boolean(
        el &&
          (el.tagName === "INPUT" ||
            el.tagName === "TEXTAREA" ||
            el.tagName === "SELECT" ||
            (el as HTMLElement).isContentEditable),
      );

      if (e.key === "Escape") {
        if (renamingName !== null) {
          setRenamingName(null);
        } else if (inspectorOpen) {
          setInspectorOpen(false);
        } else if (selection) {
          setSelection(null);
        }
        return;
      }

      if (inEditable) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (!activeAiProposal) {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        }
        return;
      }
      if (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "y") {
        if (!activeAiProposal) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }

      if (activeAiProposal) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "g") {
        if (e.shiftKey) {
          if (selection?.kind === "group") {
            e.preventDefault();
            handleDeleteGroup(selection.id);
          }
        } else if (selection?.kind === "nodes" && selection.ids.length > 0) {
          e.preventDefault();
          handleGroupSelectedNodes();
        }
        return;
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === "v") {
          setInteractionMode("select");
          return;
        }
        if (lower === "h") {
          setInteractionMode("pan");
          return;
        }
      }

      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (!selection) return;
      e.preventDefault();
      handleDeleteSelection();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selection,
    inspectorOpen,
    renamingName,
    activeAiProposal,
    handleUndo,
    handleRedo,
    handleGroupSelectedNodes,
    handleDeleteGroup,
    handleDeleteSelection,
  ]);

  const handleExportJson = async () => {
    if (!draft) return;
    setStatusBanner(null);
    try {
      const bundle = buildTopologyExportBundle(draft, hosts);
      const safeName =
        draft.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "topology";
      const saved = await invoke<boolean>("export_topology_file", {
        payload: bundle,
        fileName: `ssh-box-topology-${safeName}.json`,
      });
      if (saved) {
        setStatusBanner({ kind: "info", text: t.topoExportSuccess });
      }
    } catch (err) {
      setStatusBanner({ kind: "error", text: String(err) });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setStatusBanner(null);
    try {
      const parsed = JSON.parse(await file.text());
      const imported = importTopologyFromBundle(parsed, hosts);
      const nextStore = await invoke<ResourcesStoreData>("save_topology", {
        diagram: imported,
      });
      onUpdateResources(nextStore);
      setActiveDiagramId(imported.id);
      setDraft(imported);
      latestDraftRef.current = imported;
      setSelection(null);
      setInspectorOpen(false);
      setStatusBanner({
        kind: "info",
        text: t.topoImportSuccess.replace("{name}", imported.name),
      });
    } catch (err) {
      setStatusBanner({ kind: "error", text: String(err) });
    }
  };

  // Compute live AI preview when a matching proposal is active.
  const activePreview = useMemo(() => {
    if (!activeAiProposal) return null;
    if (
      activeAiProposal.mode === "update_active" &&
      (!draft || activeAiProposal.baseDiagramId !== draft.id)
    ) {
      return null;
    }
    return buildTopologyPreview(
      activeAiProposal.mode === "create_diagram" ? null : draft,
      activeAiProposal,
      hosts,
    );
  }, [activeAiProposal, draft, hosts]);

  const displayedDiagram = activePreview?.previewDiagram ?? draft;

  const handleApplyPreview = useCallback(
    async (proposalId: string) => {
      if (!activePreview || activePreview.proposalId !== proposalId) return;
      if (activePreview.mode === "create_diagram") {
        if (dirtyRef.current && latestDraftRef.current) {
          await persistDiagram(latestDraftRef.current);
        }
        const toCreate: TopologyDiagram = {
          ...activePreview.previewDiagram,
          id: "",
          createdDate: 0,
          updatedDate: 0,
        };
        try {
          const nextStore = await invoke<ResourcesStoreData>("save_topology", {
            diagram: toCreate,
          });
          onUpdateResources(nextStore);
          const saved = nextStore.topologies?.[nextStore.topologies.length - 1];
          if (saved) {
            resetHistory();
            setActiveDiagramId(saved.id);
            setDraft(saved);
            latestDraftRef.current = saved;
            setSelection(null);
            setInspectorOpen(false);
          }
          onApplyAiProposal?.(proposalId);
        } catch (err) {
          setStatusBanner({ kind: "error", text: String(err) });
        }
        return;
      }

      if (!draft) return;
      mutateDraft(() => activePreview.previewDiagram, { history: "push" });
      setSelection(null);
      setInspectorOpen(false);
      onApplyAiProposal?.(proposalId);
    },
    [
      activePreview,
      draft,
      mutateDraft,
      onApplyAiProposal,
      onUpdateResources,
      persistDiagram,
      resetHistory,
    ],
  );

  useEffect(() => {
    if (!registerApplyProposalHandler) return;
    registerApplyProposalHandler(handleApplyPreview);
    return () => registerApplyProposalHandler(null);
  }, [registerApplyProposalHandler, handleApplyPreview]);

  // Auto-collapse Left Palette once when AI drawer opens on narrow screens (< 1280px).
  useEffect(() => {
    if (!prevAiDrawerOpenRef.current && aiDrawerOpen && window.innerWidth < 1280) {
      setPaletteOpen(false);
    }
    prevAiDrawerOpenRef.current = aiDrawerOpen;
  }, [aiDrawerOpen]);

  // Close floating Inspector and fit viewport smoothly to changed elements on new AI preview.
  useEffect(() => {
    if (!activePreview) {
      lastFittedProposalIdRef.current = null;
      return;
    }
    if (lastFittedProposalIdRef.current === activePreview.proposalId) return;
    lastFittedProposalIdRef.current = activePreview.proposalId;
    setSelection(null);
    setInspectorOpen(false);

    const rect = canvasWrapRef.current?.getBoundingClientRect();
    const cw = rect?.width ?? 900;
    const ch = rect?.height ?? 600;
    const d = activePreview.previewDiagram;
    const focusNodes =
      activePreview.mode === "create_diagram"
        ? d.nodes
        : [
            ...d.nodes.filter(
              (n) =>
                activePreview.addedNodeIds.has(n.id) ||
                activePreview.updatedNodeIds.has(n.id),
            ),
            ...activePreview.removedNodes,
          ];
    const focusGroups =
      activePreview.mode === "create_diagram"
        ? d.groups
        : [
            ...d.groups.filter(
              (g) =>
                activePreview.addedGroupIds.has(g.id) ||
                activePreview.updatedGroupIds.has(g.id),
            ),
            ...activePreview.removedGroups,
          ];
    const nodesToFit = focusNodes.length > 0 || focusGroups.length > 0 ? focusNodes : d.nodes;
    const groupsToFit = focusNodes.length > 0 || focusGroups.length > 0 ? focusGroups : d.groups;
    if (nodesToFit.length === 0 && groupsToFit.length === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const g of groupsToFit) {
      minX = Math.min(minX, g.x);
      minY = Math.min(minY, g.y);
      maxX = Math.max(maxX, g.x + g.width);
      maxY = Math.max(maxY, g.y + g.height);
    }
    for (const n of nodesToFit) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + NODE_WIDTH);
      maxY = Math.max(maxY, n.y + NODE_HEIGHT);
    }
    const pad = 72;
    const bw = Math.max(200, maxX - minX);
    const bh = Math.max(150, maxY - minY);
    const zoom = Math.min(
      1.15,
      Math.max(0.35, Math.min((cw - pad * 2) / bw, (ch - pad * 2) / bh)),
    );
    const x = (cw - bw * zoom) / 2 - minX * zoom;
    const y = (ch - bh * zoom) / 2 - minY * zoom;
    window.requestAnimationFrame(() => animateViewportTo({ x, y, zoom }));
  }, [activePreview, animateViewportTo]);

  // Debounced sync of active Topology context to AgentBridge when AI drawer is open.
  useEffect(() => {
    if (!onSyncTopologyContext || !aiDrawerOpen) return;
    const handle = window.setTimeout(() => {
      onSyncTopologyContext({
        activeDiagram: draft,
        existingDiagrams: topologies.map((d) => ({
          id: d.id,
          name: d.name,
          nodeCount: d.nodes.length,
          groupCount: d.groups.length,
          edgeCount: d.edges.length,
        })),
        selectedNodeIds: selection?.kind === "nodes" ? selection.ids : [],
        selectedGroupId: selection?.kind === "group" ? selection.id : null,
        selectedEdgeId: selection?.kind === "edge" ? selection.id : null,
      });
    }, 200);
    return () => window.clearTimeout(handle);
  }, [onSyncTopologyContext, aiDrawerOpen, draft, topologies, selection]);

  const autoRoutes = useMemo(() => {
    if (!displayedDiagram) return [];
    return computeAutoRouteOverlays(
      displayedDiagram.nodes,
      hosts,
      resources.portForwardingRules,
    );
  }, [displayedDiagram, hosts, resources.portForwardingRules]);

  const placedHostIds = useMemo(() => {
    if (!draft) return new Set<string>();
    return new Set(
      draft.nodes
        .filter((n) => n.kind === "machine" && n.hostId)
        .map((n) => n.hostId!),
    );
  }, [draft]);

  const groupedPaletteHosts = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    const map = new Map<string, HostEntry[]>();
    for (const h of hosts) {
      if (
        q &&
        !h.alias.toLowerCase().includes(q) &&
        !h.hostname.toLowerCase().includes(q) &&
        !h.group.toLowerCase().includes(q)
      ) {
        continue;
      }
      const key = h.group || "Default";
      const list = map.get(key) ?? [];
      list.push(h);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [hosts, paletteSearch]);

  const diagramOptions = useMemo(
    () => topologies.map((d) => ({ value: d.id, label: d.name })),
    [topologies],
  );

  return (
    <div className="flex flex-col h-full min-h-0 bg-background text-foreground">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleImportFile}
      />

      {/* Slim Top Toolbar (no horizontal scroll; infrequent actions live in ⋯ menu, draw/zoom live in bottom dock) */}
      <div className="px-3 py-2 border-b border-border bg-card/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setPaletteOpen((p) => !p)}
            className={`h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-xl border cursor-pointer transition-colors ${
              paletteOpen
                ? "bg-primary/15 text-primary border-primary/40"
                : "bg-secondary/70 text-muted-foreground border-border/80 hover:text-foreground"
            }`}
            title={t.topoPaletteMachines}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          {topologies.length > 0 && renamingName === null && (
            <div className="w-36 sm:w-48 min-w-0">
              <SelectField
                value={draft?.id ?? ""}
                options={diagramOptions}
                onChange={(id) => void switchDiagram(id)}
              />
            </div>
          )}

          {draft && renamingName !== null && (
            <input
              type="text"
              autoFocus
              value={renamingName}
              onChange={(e) => setRenamingName(e.target.value)}
              onBlur={handleCommitRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCommitRename();
                if (e.key === "Escape") setRenamingName(null);
              }}
              className="h-8 w-36 sm:w-48 px-2.5 rounded-xl bg-input border border-primary/60 text-xs text-foreground focus:outline-none"
            />
          )}

          <button
            type="button"
            onClick={() => void handleCreateDiagram()}
            title={t.topoNewDiagram}
            className="h-8 shrink-0 inline-flex items-center gap-1.5 px-2 lg:px-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer transition-all"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline whitespace-nowrap">
              {t.topoNewDiagram}
            </span>
          </button>

          {saveState === "saving" && (
            <span className="hidden sm:inline text-[11px] text-primary font-medium ml-0.5 whitespace-nowrap">
              {t.topoSaving}
            </span>
          )}
          {saveState === "saved" && (
            <span
              className="hidden sm:inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium ml-0.5 whitespace-nowrap"
              title={t.topoSaved}
            >
              <Check className="w-3 h-3" />
              <span className="hidden xl:inline">{t.topoSaved}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {draft ? (
            <>
              <div className="inline-flex items-center rounded-xl bg-secondary/80 border border-border/80 h-8 overflow-hidden">
                <button
                  type="button"
                  disabled={!historyState.canUndo || Boolean(activePreview)}
                  onClick={handleUndo}
                  title={`${t.topoUndo} (⌘Z)`}
                  className="w-8 h-full inline-flex items-center justify-center hover:bg-accent text-foreground cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <span className="w-px h-4 bg-border/80" />
                <button
                  type="button"
                  disabled={!historyState.canRedo || Boolean(activePreview)}
                  onClick={handleRedo}
                  title={`${t.topoRedo} (⌘⇧Z)`}
                  className="w-8 h-full inline-flex items-center justify-center hover:bg-accent text-foreground cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  mutateDraft((prev) => ({
                    ...prev,
                    showAutoRoutes: !prev.showAutoRoutes,
                  }))
                }
                title={t.topoAutoRoutes}
                className={`h-8 inline-flex items-center gap-1.5 px-2 xl:px-2.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                  draft.showAutoRoutes
                    ? "bg-teal-500/15 text-teal-300 border-teal-500/40"
                    : "bg-secondary/70 text-muted-foreground border-border/80 hover:text-foreground"
                }`}
              >
                <Waypoints className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline whitespace-nowrap">
                  {t.topoAutoRoutes}
                </span>
                {autoRoutes.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-background/70 text-[10px] font-mono">
                    {autoRoutes.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  mutateDraft((prev) => autoArrangeTopology(prev, hosts))
                }
                title={t.topoAutoArrange}
                className="h-8 inline-flex items-center gap-1.5 px-2 xl:px-2.5 rounded-xl bg-secondary/80 hover:bg-accent text-foreground border border-border/80 text-xs font-medium cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline whitespace-nowrap">
                  {t.topoAutoArrange}
                </span>
              </button>

              {onToggleAiDrawer && (
                <button
                  type="button"
                  onClick={onToggleAiDrawer}
                  title={t.topoAiButton}
                  className={`h-8 inline-flex items-center gap-1.5 px-2 lg:px-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    aiDrawerOpen
                      ? "bg-primary/20 text-primary border-primary/45"
                      : "bg-secondary/80 hover:bg-accent text-foreground border-border/80"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden lg:inline whitespace-nowrap">
                    {t.topoAiButton}
                  </span>
                </button>
              )}

              <div ref={diagramMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setDiagramMenuOpen((o) => !o)}
                  title={t.topoTitle}
                  className={`h-8 w-8 inline-flex items-center justify-center rounded-xl border cursor-pointer transition-colors ${
                    diagramMenuOpen
                      ? "bg-primary/15 text-primary border-primary/40"
                      : "bg-secondary/80 hover:bg-accent text-foreground border-border/80"
                  }`}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                {diagramMenuOpen && (
                  <div className="absolute right-0 top-10 w-44 rounded-xl bg-popover border border-border shadow-xl py-1 z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setDiagramMenuOpen(false);
                        setRenamingName(draft.name);
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-secondary text-foreground cursor-pointer text-left"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{t.topoRename}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDiagramMenuOpen(false);
                        fileInputRef.current?.click();
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-secondary text-foreground cursor-pointer text-left"
                    >
                      <Upload className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{t.topoImportJson}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDiagramMenuOpen(false);
                        void handleExportJson();
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-secondary text-foreground cursor-pointer text-left"
                    >
                      <Download className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{t.topoExportJson}</span>
                    </button>
                    <div className="my-1 border-t border-border/70" />
                    <button
                      type="button"
                      onClick={() => {
                        setDiagramMenuOpen(false);
                        void handleDeleteDiagram();
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-rose-500/12 text-rose-400 cursor-pointer text-left"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.topoDeleteDiagram}</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-xl bg-secondary/80 hover:bg-accent text-foreground border border-border/80 text-xs font-medium cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>{t.topoImportJson}</span>
              </button>
              {onToggleAiDrawer && (
                <button
                  type="button"
                  onClick={onToggleAiDrawer}
                  className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    aiDrawerOpen
                      ? "bg-primary/20 text-primary border-primary/45"
                      : "bg-secondary/80 hover:bg-accent text-foreground border-border/80"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.topoAiButton}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {statusBanner && (
        <div
          className={`px-4 py-2 text-xs border-b flex items-center justify-between gap-2 shrink-0 ${
            statusBanner.kind === "error"
              ? "bg-rose-500/10 text-rose-400 border-rose-500/25"
              : "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
          }`}
        >
          <span className="truncate">{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="p-0.5 hover:opacity-80 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      {!displayedDiagram ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-violet-500/12 border border-violet-500/25 text-violet-400 flex items-center justify-center">
            <Network className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-foreground">
            {t.topoEmptyTitle}
          </h2>
          <p className="text-xs text-muted-foreground max-w-md leading-relaxed">
            {t.topoEmptyDesc}
          </p>
          <div className="flex items-center gap-2 mt-1">
            <button
              type="button"
              onClick={() => void handleCreateDiagram()}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.topoCreateFirst}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-secondary hover:bg-accent text-foreground border border-border text-xs font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t.topoImportJson}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Palette */}
          {paletteOpen && (
            <aside className="w-[252px] shrink-0 border-r border-border bg-card flex flex-col min-h-0">
              <div className="p-3 border-b border-border/70 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={paletteSearch}
                    onChange={(e) => setPaletteSearch(e.target.value)}
                    placeholder={t.topoPaletteSearch}
                    className="w-full h-8 pl-8 pr-2.5 rounded-xl bg-input border border-border text-xs text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-primary/60"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                <div className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1">
                    {t.topoPaletteMachines}
                  </div>
                  {groupedPaletteHosts.map(([folder, folderHosts]) => (
                    <div key={folder} className="space-y-1">
                      <div className="flex items-center justify-between gap-1 px-1">
                        <span className="text-[11px] font-medium text-muted-foreground truncate">
                          {folder}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleAddFolderAsCluster(folder, folderHosts)
                          }
                          title={t.topoAddFolderCluster}
                          className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-primary cursor-pointer shrink-0"
                        >
                          <FolderPlus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="space-y-1">
                        {folderHosts.map((h) => {
                          const onMap = placedHostIds.has(h.id);
                          return (
                            <div
                              key={h.id}
                              draggable={!onMap}
                              onDragStart={(e) => {
                                e.dataTransfer.setData(
                                  "application/x-sshbox-machine",
                                  h.id,
                                );
                                e.dataTransfer.effectAllowed = "copy";
                              }}
                              onClick={() => handlePlaceMachine(h.id)}
                              className={`flex items-center gap-2 px-2 py-1.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                                onMap
                                  ? "bg-secondary/40 border-border/50 text-muted-foreground hover:border-primary/40"
                                  : "bg-background/60 border-border/80 text-foreground hover:border-primary/50"
                              }`}
                            >
                              <Server className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="font-medium truncate">
                                  {h.alias}
                                </div>
                                <div className="text-[10px] font-mono text-muted-foreground truncate">
                                  {h.hostname}
                                </div>
                              </div>
                              {onMap ? (
                                <Check
                                  className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                                  aria-label={t.topoAlreadyOnMap}
                                />
                              ) : (
                                <Plus className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 pt-2 border-t border-border/70">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1">
                    {t.topoPaletteServices}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TOPOLOGY_SERVICE_PRESETS.map((preset) => (
                      <div
                        key={preset.icon}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            "application/x-sshbox-service",
                            preset.icon,
                          );
                          e.dataTransfer.effectAllowed = "copy";
                        }}
                        onClick={() => handlePlaceService(preset.icon)}
                        className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-background/60 border border-border/80 hover:border-primary/50 text-[11px] text-foreground cursor-pointer transition-colors"
                      >
                        <span style={{ color: preset.color }} className="shrink-0">
                          {renderTopologyServiceIcon(preset.icon, "w-3.5 h-3.5")}
                        </span>
                        <span className="truncate">
                          {language === "vi" ? preset.labelVi : preset.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </aside>
          )}

          {/* Canvas + Floating Inspector Overlay (zero reflow when selecting nodes!) */}
          <div ref={canvasWrapRef} className="relative flex-1 flex min-w-0 min-h-0 overflow-hidden">
            {activePreview && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute top-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-24px)] inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-card/95 backdrop-blur-md border border-primary/45 shadow-xl text-xs z-40"
              >
                <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="font-semibold text-primary shrink-0">
                  {t.topoAiPreviewBanner}
                </span>
                <span className="text-foreground/90 truncate max-w-[260px]">
                  {activePreview.summary}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleApplyPreview(activePreview.proposalId)}
                    className="h-7 px-2.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>{t.topoAiProposalApply}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectAiProposal?.(activePreview.proposalId)}
                    className="h-7 px-2.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-400 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-rose-500/25 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>{t.topoAiProposalReject}</span>
                  </button>
                </div>
              </div>
            )}

            <TopologyCanvas
              diagram={displayedDiagram}
              aiPreview={activePreview}
              hosts={hosts}
              proxyProfiles={resources.proxyProfiles}
              autoRoutes={autoRoutes}
              viewport={viewport}
              smoothViewport={smoothViewport}
              interactionMode={interactionMode}
              selection={selection}
              language={language}
              onChangeViewport={(next) => {
                setSmoothViewport(false);
                setViewport(next);
              }}
              onChangeInteractionMode={setInteractionMode}
              onSelect={(sel) => {
                setSelection(sel);
                // Clicking an existing edge opens Edge Details; dragging/clicking nodes or groups never auto-opens Details.
                if (!sel) {
                  setInspectorOpen(false);
                } else if (sel.kind === "edge") {
                  setInspectorOpen(true);
                } else {
                  setInspectorOpen(false);
                }
              }}
              onOpenNodeDetails={(nodeId) => {
                setSelection({ kind: "nodes", ids: [nodeId] });
                setInspectorOpen(true);
              }}
              onOpenGroupDetails={(groupId) => {
                setSelection({ kind: "group", id: groupId });
                setInspectorOpen(true);
              }}
              onMoveNodes={(updates) => {
                const map = new Map(updates.map((u) => [u.id, u]));
                mutateDraft((prev) => {
                  const affectedGroups = new Set<string>();
                  const nextNodes = prev.nodes.map((n) => {
                    const u = map.get(n.id);
                    if (!u) return n;
                    if (n.groupId) affectedGroups.add(n.groupId);
                    if (u.groupId) affectedGroups.add(u.groupId);
                    return { ...n, x: u.x, y: u.y, groupId: u.groupId };
                  });
                  return {
                    ...prev,
                    nodes: nextNodes,
                    groups:
                      affectedGroups.size > 0
                        ? fitGroupsToMembers(prev.groups, nextNodes, affectedGroups)
                        : prev.groups,
                  };
                });
              }}
              onMoveGroup={(groupId, x, y, dx, dy) =>
                mutateDraft((prev) => ({
                  ...prev,
                  groups: prev.groups.map((g) =>
                    g.id === groupId ? { ...g, x, y } : g,
                  ),
                  nodes: prev.nodes.map((n) =>
                    n.groupId === groupId ? { ...n, x: n.x + dx, y: n.y + dy } : n,
                  ),
                }))
              }
              onResizeGroup={(groupId, width, height) =>
                mutateDraft((prev) => {
                  const members = prev.nodes.filter((n) => n.groupId === groupId);
                  return {
                    ...prev,
                    groups: prev.groups.map((g) => {
                      if (g.id !== groupId) return g;
                      const { minWidth, minHeight } =
                        computeMinGroupSizeForMembers(g, members);
                      return {
                        ...g,
                        width: Math.max(minWidth, width),
                        height: Math.max(minHeight, height),
                      };
                    }),
                  };
                })
              }
              onFitGroupToMembers={handleFitGroupToMembers}
              onDeleteGroup={handleDeleteGroup}
              onCreateEdge={(sourceNodeId, targetNodeId) => {
                if (sourceNodeId === targetNodeId || !draft) return;
                const result = upsertConnectionBetweenNodes(
                  draft.edges,
                  sourceNodeId,
                  targetNodeId,
                  () => ({
                    id: makeId("edge"),
                    sourceNodeId,
                    targetNodeId,
                    label: "",
                    direction: "forward",
                    style: "solid",
                    color: TOPOLOGY_COLORS[0],
                    sourceAnchor: null,
                    targetAnchor: null,
                    controlOffset: null,
                    routing: "curved",
                  }),
                );
                if (result.action === "ignored") return;
                if (result.action !== "exists") {
                  mutateDraft((prev) => ({
                    ...prev,
                    edges: upsertConnectionBetweenNodes(
                      prev.edges,
                      sourceNodeId,
                      targetNodeId,
                      () => result.edges[result.edges.length - 1],
                    ).edges,
                  }));
                }
                if (result.edgeId) {
                  setSelection({ kind: "edge", id: result.edgeId });
                }
                setInspectorOpen(false);
              }}
              onDropMachine={(hostId, x, y) => handlePlaceMachine(hostId, x, y)}
              onDropService={(icon, x, y) => handlePlaceService(icon, x, y)}
              onConnectHost={onConnectHost}
              onGroupSelection={handleGroupSelectedNodes}
              onDetachNodesFromGroup={handleDetachNodesFromGroup}
              onDeleteSelection={handleDeleteSelection}
              onAddGroup={handleAddGroup}
              onAddService={() => handlePlaceService("service")}
              onFitView={handleFitView}
              onZoomIn={() =>
                animateViewportTo({
                  ...viewport,
                  zoom: Math.min(1.8, viewport.zoom * 1.15),
                })
              }
              onZoomOut={() =>
                animateViewportTo({
                  ...viewport,
                  zoom: Math.max(0.35, viewport.zoom / 1.15),
                })
              }
              onResetZoom={() => animateViewportTo({ ...viewport, zoom: 1 })}
            />

            {/* Right Floating Inspector Overlay (opened explicitly via button or clicking an existing edge) */}
            {!activePreview && inspectorOpen && selection && draft && (
              <TopologyInspector
                diagram={draft}
                selection={selection}
                hosts={hosts}
                proxyProfiles={resources.proxyProfiles}
                language={language}
                onClose={() => setInspectorOpen(false)}
                onUpdateNode={(nodeId, patch) =>
                  mutateDraft(
                    (prev) => ({
                      ...prev,
                      nodes: prev.nodes.map((n) =>
                        n.id === nodeId ? { ...n, ...patch } : n,
                      ),
                    }),
                    { history: "coalesce" },
                  )
                }
                onDeleteNodes={handleDeleteNodes}
                onGroupSelection={handleGroupSelectedNodes}
                onDetachNodesFromGroup={handleDetachNodesFromGroup}
                onUpdateEdge={(edgeId, patch) =>
                  mutateDraft(
                    (prev) => ({
                      ...prev,
                      edges: prev.edges.map((e) =>
                        e.id === edgeId ? { ...e, ...patch } : e,
                      ),
                    }),
                    { history: "coalesce" },
                  )
                }
                onSwapEdge={(edgeId) =>
                  mutateDraft((prev) => ({
                    ...prev,
                    edges: prev.edges.map((e) =>
                      e.id === edgeId
                        ? {
                            ...e,
                            sourceNodeId: e.targetNodeId,
                            targetNodeId: e.sourceNodeId,
                            sourceAnchor: null,
                            targetAnchor: null,
                            controlOffset: null,
                          }
                        : e,
                    ),
                  }))
                }
                onDeleteEdge={handleDeleteEdge}
                onUpdateGroup={(groupId, patch) =>
                  mutateDraft(
                    (prev) => ({
                      ...prev,
                      groups: prev.groups.map((g) =>
                        g.id === groupId ? { ...g, ...patch } : g,
                      ),
                    }),
                    { history: "coalesce" },
                  )
                }
                onFitGroupToMembers={handleFitGroupToMembers}
                onDeleteGroup={handleDeleteGroup}
                onSaveHostNote={onSaveHostNote}
                onConnectHost={onConnectHost}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
