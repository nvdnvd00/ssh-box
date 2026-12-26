import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileImage,
  FileCode2,
  FolderPlus,
  Info,
  LayoutGrid,
  MoreHorizontal,
  Network,
  PanelLeft,
  Plus,
  Redo2,
  Search,
  Server,
  Sparkles,
  StickyNote,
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
  countExternalNodes,
  diagramHasNote,
  diagramHasStagingOrTest,
  diagramIsCrossVps,
  EDGE_LABEL_AUTO_HIDE_THRESHOLD,
  findContainingGroupId,
  fitGroupsToMembers,
  GROUP_MIN_HEIGHT,
  GROUP_MIN_WIDTH,
  importTopologiesFromJson,
  NODE_HEIGHT,
  NODE_WIDTH,
  ROLE_COLORS,
  searchTopologyDiagram,
  snapToGrid,
  TOPOLOGY_COLORS,
  TOPOLOGY_SERVICE_PRESETS,
  upsertConnectionBetweenNodes,
} from "../utils/topology";
import {
  buildTopologySvg,
  svgToPngBase64,
  TopologySvgTheme,
} from "../utils/topologyExport";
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

type QuickFilterId = "all" | "external" | "crossVps" | "stagingTest" | "hasNote";

const DEFAULT_VIEWPORT: TopologyViewport = { x: 40, y: 40, zoom: 1 };
const AUTOSAVE_MS = 500;
const MAX_UNDO_STEPS = 40;
const UNDO_COALESCE_MS = 600;

function makeId(prefix: string): string {
  return `${prefix}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function readSvgThemeFromDom(): TopologySvgTheme {
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  const scheme = cs.colorScheme || "";
  const themeId = root.getAttribute("data-app-theme") || "";
  const isLight =
    scheme.includes("light") || themeId.includes("light");
  return {
    themeMode: isLight ? "light" : "dark",
    bgHex: cs.getPropertyValue("--background").trim() || (isLight ? "#f8fafc" : "#0b0e14"),
    cardHex: cs.getPropertyValue("--card").trim() || (isLight ? "#ffffff" : "#101520"),
    borderHex: cs.getPropertyValue("--border").trim() || (isLight ? "#cbd5e1" : "#232f46"),
    fgHex: cs.getPropertyValue("--foreground").trim() || (isLight ? "#0f172a" : "#f1f5f9"),
    mutedFgHex: cs.getPropertyValue("--muted-foreground").trim() || (isLight ? "#64748b" : "#94a3b8"),
  };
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
  const [focusOnlyEdges, setFocusOnlyEdges] = useState<boolean>(
    () => (topologies[0]?.edges.length ?? 0) > EDGE_LABEL_AUTO_HIDE_THRESHOLD,
  );
  const [selection, setSelection] = useState<TopologySelection>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [diagramMenuOpen, setDiagramMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<"diagrams" | "palette">("diagrams");
  const [globalSearch, setGlobalSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilterId>("all");
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [searchCursor, setSearchCursor] = useState(0);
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
  const lastAutoFittedDiagramIdRef = useRef<string | null>(null);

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
      setFocusOnlyEdges(first.edges.length > EDGE_LABEL_AUTO_HIDE_THRESHOLD);
      setSelection(null);
      lastAutoFittedDiagramIdRef.current = null;
    } else if (!dirtyRef.current && latestDraftRef.current?.id !== found.id) {
      setDraft(found);
      latestDraftRef.current = found;
      setFocusOnlyEdges(found.edges.length > EDGE_LABEL_AUTO_HIDE_THRESHOLD);
      lastAutoFittedDiagramIdRef.current = null;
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

  const computeFitViewport = useCallback(
    (target: TopologyDiagram, reserveInspector = false): TopologyViewport => {
      const rect = canvasWrapRef.current?.getBoundingClientRect();
      const cw = Math.max(320, rect?.width ?? 900);
      const ch = Math.max(240, rect?.height ?? 600);
      if (target.nodes.length === 0 && target.groups.length === 0) {
        return DEFAULT_VIEWPORT;
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const g of target.groups) {
        minX = Math.min(minX, g.x);
        minY = Math.min(minY, g.y);
        maxX = Math.max(maxX, g.x + g.width);
        maxY = Math.max(maxY, g.y + g.height);
      }
      for (const n of target.nodes) {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + NODE_WIDTH);
        maxY = Math.max(maxY, n.y + NODE_HEIGHT);
      }
      // Reserve padding to avoid overlapping floating toolbar, bottom dock/legend, or right Inspector
      const leftPad = 48;
      const rightPad = reserveInspector ? 404 : 48;
      const topPad = 68;
      const bottomPad = 76;
      const availW = Math.max(180, cw - leftPad - rightPad);
      const availH = Math.max(140, ch - topPad - bottomPad);
      const bw = Math.max(200, maxX - minX);
      const bh = Math.max(150, maxY - minY);
      const zoom = Math.min(1.25, Math.max(0.12, Math.min(availW / bw, availH / bh)));
      const x = leftPad + (availW - bw * zoom) / 2 - minX * zoom;
      const y = topPad + (availH - bh * zoom) / 2 - minY * zoom;
      return { x, y, zoom };
    },
    [],
  );

  const handleFitView = useCallback(() => {
    if (!draft) return;
    animateViewportTo(computeFitViewport(draft, inspectorOpen));
  }, [draft, inspectorOpen, computeFitViewport, animateViewportTo]);

  // Auto-fit reliably when opening or switching diagrams
  useEffect(() => {
    if (!draft || activeAiProposal) return;
    if (lastAutoFittedDiagramIdRef.current === draft.id) return;
    lastAutoFittedDiagramIdRef.current = draft.id;
    const raf = window.requestAnimationFrame(() => {
      setViewport(computeFitViewport(draft, false));
    });
    return () => window.cancelAnimationFrame(raf);
  }, [draft, activeAiProposal, computeFitViewport]);

  const handleJumpToNode = useCallback(
    (nodeId: string) => {
      if (!draft) return;
      const target = draft.nodes.find((n) => n.id === nodeId);
      if (!target) return;
      setSelection({ kind: "nodes", ids: [nodeId] });
      setInspectorOpen(true);
      const rect = canvasWrapRef.current?.getBoundingClientRect();
      const cw = rect?.width ?? 900;
      const ch = rect?.height ?? 600;
      const usableW = Math.max(260, cw - 396);
      const targetZoom = Math.min(1.2, Math.max(0.75, viewport.zoom));
      const x = usableW / 2 - (target.x + NODE_WIDTH / 2) * targetZoom;
      const y = ch / 2 - (target.y + NODE_HEIGHT / 2) * targetZoom;
      animateViewportTo({ x, y, zoom: targetZoom });
    },
    [draft, viewport.zoom, animateViewportTo],
  );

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
      setFocusOnlyEdges((target?.edges.length ?? 0) > EDGE_LABEL_AUTO_HIDE_THRESHOLD);
      setSelection(null);
      setInspectorOpen(false);
      setRenamingName(null);
      setSearchCursor(0);
      lastAutoFittedDiagramIdRef.current = null;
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
        setFocusOnlyEdges(false);
        setSelection(null);
        setInspectorOpen(false);
        lastAutoFittedDiagramIdRef.current = null;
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
      setFocusOnlyEdges((next?.edges.length ?? 0) > EDGE_LABEL_AUTO_HIDE_THRESHOLD);
      setSelection(null);
      setInspectorOpen(false);
      lastAutoFittedDiagramIdRef.current = null;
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

  const handleAddGroup = () => {
    if (!draft) return;
    const center = getViewportCenterWorld();
    const newGroup: TopologyGroup = {
      id: makeId("grp"),
      title: `VPS-${draft.groups.length + 1}`,
      color: TOPOLOGY_COLORS[draft.groups.length % TOPOLOGY_COLORS.length],
      kind: "vps",
      borderStyle: "solid",
      x: snapToGrid(center.x - 60),
      y: snapToGrid(center.y - 60),
      width: 384,
      height: 256,
    };
    mutateDraft((prev) => ({ ...prev, groups: [...prev.groups, newGroup] }));
    setSelection({ kind: "group", id: newGroup.id });
    setInspectorOpen(true);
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
      title: `Cluster ${draft.groups.length + 1}`,
      color: TOPOLOGY_COLORS[draft.groups.length % TOPOLOGY_COLORS.length],
      kind: "vps",
      borderStyle: "solid",
      ...bounds,
    };

    mutateDraft((prev) => ({
      ...prev,
      groups: [...prev.groups, newGroup],
      nodes: prev.nodes.map((n) => (idSet.has(n.id) ? { ...n, groupId } : n)),
    }));
    setSelection({ kind: "group", id: groupId });
    setInspectorOpen(true);
  }, [draft, selection, mutateDraft]);

  const handleFitGroupToMembers = useCallback(
    (groupId: string) => {
      if (!draft) return;
      const members = draft.nodes.filter((n) => n.groupId === groupId);
      if (members.length === 0) return;
      const targetGroup = draft.groups.find((g) => g.id === groupId);
      const bounds = computeGroupBoundsForNodes(members, {
        hasSubtitle: Boolean(targetGroup?.subtitle?.trim()),
      });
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
        handleJumpToNode(existing.id);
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
    [draft, hosts, getViewportCenterWorld, mutateDraft, handleJumpToNode],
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

  const handlePlaceTypedNode = useCallback(
    (kind: "process" | "external") => {
      if (!draft) return;
      const pos = getViewportCenterWorld();
      const groupId = findContainingGroupId(pos, draft.groups);
      const newNode: TopologyNode =
        kind === "process"
          ? {
              id: makeId("proc"),
              kind: "process",
              hostId: null,
              label: "app-service",
              subtitle: "",
              runtime: "pm2",
              role: "be",
              env: "prod",
              ports: [3000],
              x: pos.x,
              y: pos.y,
              groupId,
              color: ROLE_COLORS.be,
            }
          : {
              id: makeId("ext"),
              kind: "external",
              hostId: null,
              label: "external-target",
              subtitle: "",
              runtime: "external",
              role: "external",
              env: "external",
              note: t.topoExternalDefaultWarning,
              x: pos.x,
              y: pos.y,
              groupId,
              color: ROLE_COLORS.external,
            };
      mutateDraft((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
      setSelection({ kind: "nodes", ids: [newNode.id] });
      setInspectorOpen(true);
    },
    [draft, getViewportCenterWorld, mutateDraft, t.topoExternalDefaultWarning],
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
      kind: "vps",
      borderStyle: "solid",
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

  const safeDiagramSlug = (name: string) =>
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "topology";

  const handleExportJson = async () => {
    if (!draft) return;
    setStatusBanner(null);
    try {
      const bundle = buildTopologyExportBundle(draft, hosts);
      const saved = await invoke<boolean>("export_topology_file", {
        payload: bundle,
        fileName: `ssh-box-topology-${safeDiagramSlug(draft.name)}.json`,
      });
      if (saved) {
        setStatusBanner({ kind: "info", text: t.topoExportSuccess });
      }
    } catch (err) {
      setStatusBanner({ kind: "error", text: String(err) });
    }
  };

  const handleExportSvg = async () => {
    if (!draft) return;
    setStatusBanner(null);
    try {
      const auto = computeAutoRouteOverlays(
        draft.nodes,
        hosts,
        resources.portForwardingRules,
      );
      const { svg } = buildTopologySvg(draft, hosts, auto, readSvgThemeFromDom());
      const saved = await invoke<boolean>("export_topology_asset", {
        content: svg,
        encoding: "utf8",
        fileName: `ssh-box-topology-${safeDiagramSlug(draft.name)}.svg`,
        filterName: "SVG",
        extension: "svg",
      });
      if (saved) {
        setStatusBanner({ kind: "info", text: t.topoExportSuccess });
      }
    } catch (err) {
      setStatusBanner({ kind: "error", text: String(err) });
    }
  };

  const handleExportPng = async () => {
    if (!draft) return;
    setStatusBanner(null);
    try {
      const auto = computeAutoRouteOverlays(
        draft.nodes,
        hosts,
        resources.portForwardingRules,
      );
      const { svg, width, height } = buildTopologySvg(
        draft,
        hosts,
        auto,
        readSvgThemeFromDom(),
      );
      const pngBase64 = await svgToPngBase64(svg, width, height);
      const saved = await invoke<boolean>("export_topology_asset", {
        content: pngBase64,
        encoding: "base64",
        fileName: `ssh-box-topology-${safeDiagramSlug(draft.name)}.png`,
        filterName: "PNG",
        extension: "png",
      });
      if (saved) {
        setStatusBanner({ kind: "info", text: t.topoExportSuccess });
      }
    } catch (err) {
      setStatusBanner({ kind: "error", text: String(err) });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setStatusBanner(null);
    try {
      const importedDiagrams: TopologyDiagram[] = [];
      for (const file of files) {
        const parsed = JSON.parse(await file.text());
        const list = importTopologiesFromJson(parsed, hosts);
        importedDiagrams.push(...list);
      }
      if (importedDiagrams.length === 0) {
        throw new Error("No valid topology diagrams found");
      }
      const nextStore = await invoke<ResourcesStoreData>("save_topologies_batch", {
        diagrams: importedDiagrams,
      });
      onUpdateResources(nextStore);
      const first = importedDiagrams[0];
      resetHistory();
      setActiveDiagramId(first.id);
      setDraft(first);
      latestDraftRef.current = first;
      setFocusOnlyEdges(first.edges.length > EDGE_LABEL_AUTO_HIDE_THRESHOLD);
      setSelection(null);
      setInspectorOpen(false);
      lastAutoFittedDiagramIdRef.current = null;
      setStatusBanner({
        kind: "info",
        text:
          importedDiagrams.length === 1
            ? t.topoImportSuccess.replace("{name}", first.name)
            : t.topoImportBatchSuccess.replace(
                "{n}",
                String(importedDiagrams.length),
              ),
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
            lastAutoFittedDiagramIdRef.current = null;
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

  useEffect(() => {
    if (!prevAiDrawerOpenRef.current && aiDrawerOpen && window.innerWidth < 1280) {
      setPaletteOpen(false);
    }
    prevAiDrawerOpenRef.current = aiDrawerOpen;
  }, [aiDrawerOpen]);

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
      Math.max(0.15, Math.min((cw - pad * 2) / bw, (ch - pad * 2) / bh)),
    );
    const x = (cw - bw * zoom) / 2 - minX * zoom;
    const y = (ch - bh * zoom) / 2 - minY * zoom;
    window.requestAnimationFrame(() => animateViewportTo({ x, y, zoom }));
  }, [activePreview, animateViewportTo]);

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

  // Precompute metadata, global search matches, and filter counts across ALL diagrams
  const diagramIndex = useMemo(() => {
    const counts = {
      all: topologies.length,
      external: 0,
      crossVps: 0,
      stagingTest: 0,
      hasNote: 0,
    };
    const items = topologies.map((orig) => {
      const d = draft && orig.id === draft.id ? draft : orig;
      const extCount = countExternalNodes(d);
      const isCross = diagramIsCrossVps(d);
      const hasStg = diagramHasStagingOrTest(d);
      const hasNote = diagramHasNote(d);
      if (extCount > 0) counts.external += 1;
      if (isCross) counts.crossVps += 1;
      if (hasStg) counts.stagingTest += 1;
      if (hasNote) counts.hasNote += 1;
      const search = searchTopologyDiagram(d, globalSearch);
      return { diagram: d, extCount, isCross, hasStg, hasNote, search };
    });
    return { counts, items };
  }, [topologies, draft, globalSearch]);

  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    for (const item of diagramIndex.items) {
      const cat = item.diagram.category?.trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [diagramIndex.items]);

  const categorizedDiagrams = useMemo(() => {
    const groups = new Map<string, typeof diagramIndex.items>();
    for (const item of diagramIndex.items) {
      if (quickFilter === "external" && item.extCount === 0) continue;
      if (quickFilter === "crossVps" && !item.isCross) continue;
      if (quickFilter === "stagingTest" && !item.hasStg) continue;
      if (quickFilter === "hasNote" && !item.hasNote) continue;
      if (globalSearch.trim() && !item.search.matched) continue;
      const cat = item.diagram.category?.trim() || t.topoUncategorized;
      const list = groups.get(cat) ?? [];
      list.push(item);
      groups.set(cat, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => {
      if (a === t.topoUncategorized) return 1;
      if (b === t.topoUncategorized) return -1;
      return a.localeCompare(b);
    });
  }, [diagramIndex.items, quickFilter, globalSearch, t.topoUncategorized]);

  const activeSearchResult = useMemo(() => {
    if (!draft || !globalSearch.trim()) return null;
    return searchTopologyDiagram(draft, globalSearch);
  }, [draft, globalSearch]);

  const matchedNodeIdList = useMemo(
    () =>
      activeSearchResult ? Array.from(activeSearchResult.matchedNodeIds) : [],
    [activeSearchResult],
  );

  const diagramOptions = useMemo(
    () =>
      topologies.map((d) => ({
        value: d.id,
        label: d.category ? `${d.category} · ${d.name}` : d.name,
      })),
    [topologies],
  );

  const filterChips: { id: QuickFilterId; label: string; count: number }[] = [
    { id: "all", label: t.topoFilterAll, count: diagramIndex.counts.all },
    { id: "external", label: t.topoFilterExternal, count: diagramIndex.counts.external },
    { id: "crossVps", label: t.topoFilterCrossVps, count: diagramIndex.counts.crossVps },
    { id: "stagingTest", label: t.topoFilterStagingTest, count: diagramIndex.counts.stagingTest },
    { id: "hasNote", label: t.topoFilterHasNote, count: diagramIndex.counts.hasNote },
  ];

  return (
    <div className="flex flex-col h-full min-h-0 bg-background text-foreground">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="application/json,.json"
        className="hidden"
        onChange={handleImportFile}
      />

      {/* Top Toolbar */}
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
            title={t.topoTabDiagrams}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          {topologies.length > 0 && renamingName === null && (
            <div className="w-40 sm:w-56 min-w-0">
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
              className="h-8 w-40 sm:w-56 px-2.5 rounded-xl bg-input border border-primary/60 text-xs text-foreground focus:outline-none"
            />
          )}

          <button
            type="button"
            onClick={() => void handleCreateDiagram()}
            title={t.topoNewDiagram}
            className="h-8 shrink-0 inline-flex items-center gap-1.5 px-2 lg:px-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer transition-all"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline whitespace-nowrap">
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
              <span className="hidden 2xl:inline">{t.topoSaved}</span>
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
                onClick={() => setFocusOnlyEdges((v) => !v)}
                title={t.topoFocusOnlyEdges}
                className={`h-8 inline-flex items-center gap-1.5 px-2 xl:px-2.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                  focusOnlyEdges
                    ? "bg-primary/15 text-primary border-primary/40"
                    : "bg-secondary/70 text-muted-foreground border-border/80 hover:text-foreground"
                }`}
              >
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden 2xl:inline whitespace-nowrap">
                  {t.topoFocusOnlyEdges}
                </span>
              </button>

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
                    ? "bg-teal-500/15 text-teal-400 border-teal-500/40"
                    : "bg-secondary/70 text-muted-foreground border-border/80 hover:text-foreground"
                }`}
              >
                <Waypoints className="w-3.5 h-3.5 shrink-0" />
                {autoRoutes.length > 0 && (
                  <span className="px-1 py-0.2 rounded-full bg-background/70 text-[10px] font-mono">
                    {autoRoutes.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const arranged = autoArrangeTopology(draft, hosts);
                  mutateDraft(() => arranged);
                  window.requestAnimationFrame(() =>
                    animateViewportTo(computeFitViewport(arranged, inspectorOpen)),
                  );
                }}
                title={t.topoAutoArrange}
                className="h-8 inline-flex items-center gap-1.5 px-2 xl:px-2.5 rounded-xl bg-secondary/80 hover:bg-accent text-foreground border border-border/80 text-xs font-medium cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline whitespace-nowrap">
                  {t.topoAutoArrange}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (inspectorOpen && !selection) {
                    setInspectorOpen(false);
                  } else {
                    setSelection(null);
                    setInspectorOpen(true);
                  }
                }}
                title={t.topoDiagramInspector}
                className={`h-8 w-8 inline-flex items-center justify-center rounded-xl border cursor-pointer transition-colors ${
                  inspectorOpen && !selection
                    ? "bg-primary/15 text-primary border-primary/40"
                    : diagramHasNote(draft)
                      ? "bg-warning/10 text-warning border-warning/35 hover:bg-warning/15"
                      : "bg-secondary/80 hover:bg-accent text-foreground border-border/80"
                }`}
              >
                <Info className="w-3.5 h-3.5" />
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
                  <div className="absolute right-0 top-10 w-48 rounded-xl bg-popover border border-border shadow-xl py-1 z-50 text-xs">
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
                    <button
                      type="button"
                      onClick={() => {
                        setDiagramMenuOpen(false);
                        void handleExportSvg();
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-secondary text-foreground cursor-pointer text-left"
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{t.topoExportSvg}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDiagramMenuOpen(false);
                        void handleExportPng();
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-secondary text-foreground cursor-pointer text-left"
                    >
                      <FileImage className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{t.topoExportPng}</span>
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
          {/* Left Sidebar (Diagrams Browser + Palette) */}
          {paletteOpen && (
            <aside className="w-[272px] shrink-0 border-r border-border bg-card flex flex-col min-h-0">
              <div className="p-2 border-b border-border/70 flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSidebarTab("diagrams")}
                  className={`flex-1 h-7 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                    sidebarTab === "diagrams"
                      ? "bg-primary/15 text-primary border border-primary/35"
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                  }`}
                >
                  {t.topoTabDiagrams} ({topologies.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab("palette")}
                  className={`flex-1 h-7 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                    sidebarTab === "palette"
                      ? "bg-primary/15 text-primary border border-primary/35"
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                  }`}
                >
                  {t.topoTabPalette}
                </button>
              </div>

              {sidebarTab === "diagrams" ? (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-2.5 space-y-2 border-b border-border/70 shrink-0">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={globalSearch}
                        onChange={(e) => {
                          setGlobalSearch(e.target.value);
                          setSearchCursor(0);
                        }}
                        placeholder={t.topoGlobalSearch}
                        className="w-full h-8 pl-8 pr-7 rounded-xl bg-input border border-border text-[11.5px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-primary/60"
                      />
                      {globalSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setGlobalSearch("");
                            setSearchCursor(0);
                          }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1 flex-wrap">
                      {filterChips.map((chip) => {
                        const active = quickFilter === chip.id;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => setQuickFilter(chip.id)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border cursor-pointer transition-colors ${
                              active
                                ? "bg-primary/15 text-primary border-primary/40"
                                : "bg-secondary/60 text-muted-foreground border-border/70 hover:text-foreground"
                            }`}
                          >
                            <span>{chip.label}</span>
                            <span className="font-mono text-[9px] opacity-80">
                              {chip.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-2 space-y-2">
                    {categorizedDiagrams.length === 0 ? (
                      <div className="p-4 text-center text-[11px] text-muted-foreground">
                        {t.topoNoMatchingDiagrams}
                      </div>
                    ) : (
                      categorizedDiagrams.map(([category, items]) => {
                        const collapsed = Boolean(collapsedCategories[category]);
                        return (
                          <div key={category} className="space-y-1">
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedCategories((prev) => ({
                                  ...prev,
                                  [category]: !prev[category],
                                }))
                              }
                              className="w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg hover:bg-secondary/60 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground cursor-pointer"
                            >
                              <span className="flex items-center gap-1 min-w-0">
                                {collapsed ? (
                                  <ChevronRight className="w-3 h-3 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-3 h-3 shrink-0" />
                                )}
                                <span className="truncate">{category}</span>
                              </span>
                              <span className="font-mono text-[10px] shrink-0">
                                {items.length}
                              </span>
                            </button>

                            {!collapsed && (
                              <div className="space-y-1 pl-1">
                                {items.map(
                                  ({
                                    diagram: item,
                                    extCount,
                                    hasNote,
                                    search,
                                  }) => {
                                    const active = item.id === draft?.id;
                                    return (
                                      <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => void switchDiagram(item.id)}
                                        className={`w-full text-left px-2.5 py-2 rounded-xl border cursor-pointer transition-colors space-y-1 ${
                                          active
                                            ? "bg-primary/12 border-primary/40 text-foreground"
                                            : "bg-background/50 border-border/70 text-foreground hover:border-primary/40"
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                                          <span className="text-xs font-semibold truncate flex-1">
                                            {item.name}
                                          </span>
                                          {hasNote && (
                                            <StickyNote className="w-3 h-3 text-warning shrink-0" />
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap text-[9.5px] font-mono">
                                          <span className="px-1.5 py-0.2 rounded bg-secondary text-muted-foreground tabular-nums">
                                            {item.nodes.length}n · {item.edges.length}e
                                          </span>
                                          {extCount > 0 && (
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-danger/12 text-danger border border-danger/30 font-semibold">
                                              <AlertTriangle className="w-2.5 h-2.5" />
                                              {extCount}
                                            </span>
                                          )}
                                          {globalSearch.trim() && search.matchCount > 0 && (
                                            <span className="px-1.5 py-0.2 rounded bg-warning/15 text-warning border border-warning/35 font-semibold">
                                              {t.topoSearchMatchPill.replace(
                                                "{n}",
                                                String(search.matchCount),
                                              )}
                                            </span>
                                          )}
                                        </div>
                                      </button>
                                    );
                                  },
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-2.5 border-b border-border/70 shrink-0 space-y-2">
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
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handlePlaceTypedNode("process")}
                        className="h-8 inline-flex items-center justify-center gap-1.5 px-2 rounded-lg bg-primary/12 hover:bg-primary/20 text-primary border border-primary/30 text-[11px] font-semibold cursor-pointer"
                      >
                        <Cpu className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t.topoAddProcess}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlaceTypedNode("external")}
                        className="h-8 inline-flex items-center justify-center gap-1.5 px-2 rounded-lg bg-danger/10 hover:bg-danger/20 text-danger border border-danger/35 text-[11px] font-semibold cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t.topoAddExternal}</span>
                      </button>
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
                </div>
              )}
            </aside>
          )}

          {/* Canvas + Floating Inspector Overlay */}
          <div ref={canvasWrapRef} className="relative flex-1 flex min-w-0 min-h-0 overflow-hidden">
            {/* Search match pill on canvas */}
            {!activePreview && matchedNodeIdList.length > 0 && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute top-3 left-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-card/95 border border-warning/45 shadow-md text-[11px] z-30"
              >
                <Search className="w-3 h-3 text-warning shrink-0" />
                <span className="font-semibold text-warning tabular-nums">
                  {t.topoSearchMatchPill.replace(
                    "{n}",
                    String(matchedNodeIdList.length),
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const idx = searchCursor % matchedNodeIdList.length;
                    handleJumpToNode(matchedNodeIdList[idx]);
                    setSearchCursor((idx + 1) % matchedNodeIdList.length);
                  }}
                  className="px-2 py-0.5 rounded-md bg-warning/15 hover:bg-warning/25 text-warning font-medium cursor-pointer"
                >
                  Next →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGlobalSearch("");
                    setSearchCursor(0);
                  }}
                  className="p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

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
              focusOnlyEdges={focusOnlyEdges}
              matchedNodeIds={activeSearchResult?.matchedNodeIds}
              language={language}
              onChangeViewport={(next) => {
                setSmoothViewport(false);
                setViewport(next);
              }}
              onChangeInteractionMode={setInteractionMode}
              onSelect={(sel) => {
                setSelection(sel);
                if (sel?.kind === "edge") {
                  setInspectorOpen(true);
                }
              }}
              onClickBlankCanvas={() => {
                setSelection(null);
                setInspectorOpen(false);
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
                  setInspectorOpen(true);
                }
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
                  zoom: Math.max(0.12, viewport.zoom / 1.15),
                })
              }
              onResetZoom={() => animateViewportTo({ ...viewport, zoom: 1 })}
            />

            {/* Right Floating Inspector Overlay (Node / Edge / Group / Topology) */}
            {!activePreview && inspectorOpen && draft && (
              <TopologyInspector
                diagram={draft}
                selection={selection}
                hosts={hosts}
                proxyProfiles={resources.proxyProfiles}
                existingCategories={existingCategories}
                language={language}
                onClose={() => setInspectorOpen(false)}
                onUpdateDiagram={(patch) =>
                  mutateDraft((prev) => ({ ...prev, ...patch }), {
                    history: "coalesce",
                  })
                }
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
                onJumpToNode={handleJumpToNode}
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
