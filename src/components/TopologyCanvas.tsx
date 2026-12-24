import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Box,
  Database,
  Globe,
  Hand,
  HardDrive,
  Layers,
  Maximize2,
  Minus,
  MousePointer2,
  Network,
  Plus,
  Router,
  Server,
  Shield,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  Unlink,
  Waypoints,
  Zap,
} from "lucide-react";
import type {
  ConnectionProxyProfile,
  HostEntry,
  TopologyAiPreview,
  TopologyDiagram,
  TopologyEdge,
  TopologyServiceIcon,
} from "../types";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import { hasNoteContent } from "../utils/markdownNote";
import {
  formatRouteBadge,
  resolveConnectionRoute,
} from "../utils/connectionRoute";
import {
  AutoRoutableEdgeInput,
  AutoRouteEdge,
  computeAllEdgeGeometries,
  computeGroupBoundsForNodes,
  computeMinGroupSizeForMembers,
  findContainingGroupId,
  getNodesIntersectingRect,
  NODE_HEIGHT,
  NODE_WIDTH,
  projectPointToNodePerimeter,
  TOPOLOGY_COLORS,
} from "../utils/topology";

export interface TopologyViewport {
  x: number;
  y: number;
  zoom: number;
}

export type TopologySelection =
  | { kind: "nodes"; ids: string[] }
  | { kind: "edge"; id: string }
  | { kind: "group"; id: string }
  | null;

interface TopologyCanvasProps {
  diagram: TopologyDiagram;
  hosts: HostEntry[];
  proxyProfiles: ConnectionProxyProfile[];
  autoRoutes: AutoRouteEdge[];
  viewport: TopologyViewport;
  smoothViewport: boolean;
  interactionMode: "select" | "pan";
  selection: TopologySelection;
  language: AppLanguage;
  onChangeViewport: (next: TopologyViewport) => void;
  onChangeInteractionMode: (mode: "select" | "pan") => void;
  onSelect: (sel: TopologySelection) => void;
  onMoveNodes: (
    updates: { id: string; x: number; y: number; groupId: string | null }[],
  ) => void;
  onMoveGroup: (
    groupId: string,
    x: number,
    y: number,
    dx: number,
    dy: number,
  ) => void;
  onResizeGroup: (groupId: string, width: number, height: number) => void;
  onFitGroupToMembers: (groupId: string) => void;
  onDeleteGroup: (groupId: string) => void;
  onOpenNodeDetails: (nodeId: string) => void;
  onOpenGroupDetails: (groupId: string) => void;
  onCreateEdge: (sourceNodeId: string, targetNodeId: string) => void;
  onDropMachine: (hostId: string, worldX: number, worldY: number) => void;
  onDropService: (
    icon: TopologyServiceIcon,
    worldX: number,
    worldY: number,
  ) => void;
  onConnectHost: (host: HostEntry) => void;
  onGroupSelection: () => void;
  onDetachNodesFromGroup: (nodeIds: string[]) => void;
  onDeleteSelection: () => void;
  onAddGroup: () => void;
  onAddService: () => void;
  onFitView: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  aiPreview?: TopologyAiPreview | null;
}

interface HoverConnectAnchor {
  nodeId: string;
  x: number;
  y: number;
}

type DragSession =
  | {
      kind: "pan";
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      curX: number;
      curY: number;
    }
  | {
      kind: "marquee";
      startWorldX: number;
      startWorldY: number;
      curWorldX: number;
      curWorldY: number;
      additive: boolean;
      baseIds: string[];
    }
  | {
      kind: "nodes";
      startClientX: number;
      startClientY: number;
      origins: { id: string; x: number; y: number; groupId: string | null }[];
      altDetach: boolean;
      curDx: number;
      curDy: number;
    }
  | {
      kind: "group";
      groupId: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      memberOrigins: { id: string; x: number; y: number }[];
      curDx: number;
      curDy: number;
    }
  | {
      kind: "resizeGroup";
      groupId: string;
      startClientX: number;
      startClientY: number;
      origW: number;
      origH: number;
      minW: number;
      minH: number;
      curW: number;
      curH: number;
    }
  | {
      kind: "connect";
      sourceNodeId: string;
      startX: number;
      startY: number;
      curX: number;
      curY: number;
      hoverTargetId: string | null;
    };

export function renderTopologyServiceIcon(
  icon: TopologyServiceIcon | null | undefined,
  className = "w-4 h-4",
): React.ReactNode {
  switch (icon) {
    case "internet":
      return <Globe className={className} />;
    case "loadBalancer":
      return <Network className={className} />;
    case "database":
      return <Database className={className} />;
    case "cache":
      return <Zap className={className} />;
    case "gateway":
      return <Router className={className} />;
    case "firewall":
      return <Shield className={className} />;
    case "storage":
      return <HardDrive className={className} />;
    case "service":
    default:
      return <Box className={className} />;
  }
}

function colorToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return `rgba(56, 189, 248, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function markerIdForColor(color: string, prefix: string): string {
  return `${prefix}-${color.replace(/[^a-zA-Z0-9]/g, "") || "default"}`;
}

export const TopologyCanvas: React.FC<TopologyCanvasProps> = ({
  diagram,
  hosts,
  proxyProfiles,
  autoRoutes,
  viewport,
  smoothViewport,
  interactionMode,
  selection,
  language,
  onChangeViewport,
  onChangeInteractionMode,
  onSelect,
  onMoveNodes,
  onMoveGroup,
  onResizeGroup,
  onFitGroupToMembers,
  onDeleteGroup,
  onOpenNodeDetails,
  onOpenGroupDetails,
  onCreateEdge,
  onDropMachine,
  onDropService,
  onConnectHost,
  onGroupSelection,
  onDetachNodesFromGroup,
  onDeleteSelection,
  onAddGroup,
  onAddService,
  onFitView,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  aiPreview = null,
}) => {
  const isReadOnlyPreview = Boolean(aiPreview);
  const t = getI18n(language);
  const containerRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const nodeElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const groupElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const edgePathElsRef = useRef<Map<string, SVGPathElement>>(new Map());
  const edgeHitElsRef = useRef<Map<string, SVGPathElement>>(new Map());
  const edgeLabelElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const lastEdgeDRef = useRef<Map<string, string>>(new Map());
  const hoverDotRef = useRef<HTMLButtonElement>(null);
  const connectPreviewRef = useRef<SVGPathElement>(null);
  const connectSnapDotRef = useRef<HTMLDivElement>(null);
  const marqueeElRef = useRef<HTMLDivElement>(null);

  const [spacePressed, setSpacePressed] = useState(false);

  const dragRef = useRef<DragSession | null>(null);
  const hoverAnchorRef = useRef<HoverConnectAnchor | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number; altKey: boolean } | null>(null);
  const wheelTimerRef = useRef<number | null>(null);
  const liveViewportRef = useRef<TopologyViewport>(viewport);
  const diagramRef = useRef(diagram);
  const selectionRef = useRef(selection);
  const spaceRef = useRef(false);
  const hoveredTargetElRef = useRef<HTMLDivElement | null>(null);

  const callbacksRef = useRef({
    onChangeViewport,
    onSelect,
    onMoveNodes,
    onMoveGroup,
    onResizeGroup,
    onCreateEdge,
  });

  liveViewportRef.current = viewport;
  diagramRef.current = diagram;
  selectionRef.current = selection;
  callbacksRef.current = {
    onChangeViewport,
    onSelect,
    onMoveNodes,
    onMoveGroup,
    onResizeGroup,
    onCreateEdge,
  };

  // Precompute host metadata & routes once per hosts/proxyProfiles change (never on drag frames).
  const hostMetaById = useMemo(() => {
    const map = new Map<
      string,
      { host: HostEntry; hasNote: boolean; routeBadge: string }
    >();
    for (const host of hosts) {
      const route = resolveConnectionRoute(host, hosts, proxyProfiles);
      map.set(host.id, {
        host,
        hasNote: hasNoteContent(host.note),
        routeBadge: !route.isDirect ? formatRouteBadge(route, language) : "",
      });
    }
    return map;
  }, [hosts, proxyProfiles, language]);

  // Unified list of custom + auto-route (+ removed preview) edges routed together by Smart Auto-Routing Engine
  const renderedEdges = useMemo(() => {
    type DiffKind = "normal" | "added" | "updated" | "removed";
    type MetaEdge =
      | {
          isAuto: false;
          id: string;
          raw: TopologyEdge;
          sourceNodeId: string;
          targetNodeId: string;
          routing: "curved" | "straight" | "orthogonal";
          label: string;
          direction: "forward" | "both" | "none";
          style: "solid" | "dashed";
          color: string;
          active: boolean;
          diffKind: DiffKind;
        }
      | {
          isAuto: true;
          id: string;
          sourceNodeId: string;
          targetNodeId: string;
          routing: "curved";
          label: string;
          direction: "forward";
          style: "dashed";
          color: string;
          active: boolean;
          diffKind: DiffKind;
        };

    const metaList: MetaEdge[] = [];
    for (const e of diagram.edges) {
      let diffKind: DiffKind = "normal";
      let color = e.color || TOPOLOGY_COLORS[0];
      let style = e.style;
      if (aiPreview?.addedEdgeIds.has(e.id)) {
        diffKind = "added";
        color = "#34d399";
        style = "dashed";
      } else if (aiPreview?.updatedEdgeIds.has(e.id)) {
        diffKind = "updated";
        color = "#fbbf24";
      }
      metaList.push({
        isAuto: false,
        id: e.id,
        raw: e,
        sourceNodeId: e.sourceNodeId,
        targetNodeId: e.targetNodeId,
        routing: e.routing ?? "curved",
        label: e.label,
        direction: e.direction,
        style,
        color,
        active: true,
        diffKind,
      });
    }

    if (aiPreview) {
      for (const e of aiPreview.removedEdges) {
        metaList.push({
          isAuto: false,
          id: `removed:${e.id}`,
          raw: e,
          sourceNodeId: e.sourceNodeId,
          targetNodeId: e.targetNodeId,
          routing: e.routing ?? "curved",
          label: e.label,
          direction: e.direction,
          style: "dashed",
          color: "#f87171",
          active: false,
          diffKind: "removed",
        });
      }
    }

    if (diagram.showAutoRoutes) {
      for (const r of autoRoutes) {
        metaList.push({
          isAuto: true,
          id: r.id,
          sourceNodeId: r.sourceNodeId,
          targetNodeId: r.targetNodeId,
          routing: "curved",
          label: r.label,
          direction: "forward",
          style: "dashed",
          color:
            r.kind === "proxyJump"
              ? "#2dd4bf"
              : r.active
                ? "#34d399"
                : "#94a3b8",
          active: r.active,
          diffKind: "normal",
        });
      }
    }

    const inputs: AutoRoutableEdgeInput[] = metaList.map((m) => ({
      id: m.id,
      sourceNodeId: m.sourceNodeId,
      targetNodeId: m.targetNodeId,
      routing: m.routing,
    }));
    const routingNodes = aiPreview
      ? [...diagram.nodes, ...aiPreview.removedNodes]
      : diagram.nodes;
    const geomMap = computeAllEdgeGeometries(inputs, routingNodes);

    return metaList
      .map((m) => {
        const geom = geomMap.get(m.id);
        return geom ? { ...m, geom } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [diagram.nodes, diagram.edges, diagram.showAutoRoutes, autoRoutes, aiPreview]);

  const edgeInputsRef = useRef<AutoRoutableEdgeInput[]>([]);
  edgeInputsRef.current = renderedEdges.map((e) => ({
    id: e.id,
    sourceNodeId: e.sourceNodeId,
    targetNodeId: e.targetNodeId,
    routing: e.routing,
  }));

  useEffect(() => {
    const cache = lastEdgeDRef.current;
    cache.clear();
    for (const e of renderedEdges) {
      cache.set(e.id, e.geom.d);
    }
  }, [renderedEdges]);

  const markerColors = useMemo(() => {
    const set = new Set<string>([
      "#2dd4bf",
      "#34d399",
      "#94a3b8",
      "#fbbf24",
      "#f87171",
      ...TOPOLOGY_COLORS,
    ]);
    for (const e of diagram.edges) {
      if (e.color) set.add(e.color);
    }
    return Array.from(set);
  }, [diagram.edges]);

  const selectedNodeIds = useMemo(() => {
    if (selection?.kind !== "nodes") return new Set<string>();
    return new Set(selection.ids);
  }, [selection]);

  const applyViewportDom = useCallback((vp: TopologyViewport) => {
    liveViewportRef.current = vp;
    if (worldRef.current) {
      worldRef.current.style.transform = `translate3d(${vp.x}px, ${vp.y}px, 0) scale(${vp.zoom})`;
    }
    if (containerRef.current) {
      const gridSizePx = Math.max(12, 24 * vp.zoom);
      containerRef.current.style.backgroundSize = `${gridSizePx}px ${gridSizePx}px`;
      containerRef.current.style.backgroundPosition = `${vp.x}px ${vp.y}px`;
    }
  }, []);

  const hideHoverDot = useCallback(() => {
    hoverAnchorRef.current = null;
    if (hoverDotRef.current) {
      hoverDotRef.current.style.opacity = "0";
      hoverDotRef.current.style.pointerEvents = "none";
    }
  }, []);

  const setHoveredNodeHighlight = useCallback((nodeId: string | null) => {
    if (hoveredTargetElRef.current) {
      hoveredTargetElRef.current.style.boxShadow = "";
      hoveredTargetElRef.current = null;
    }
    if (nodeId) {
      const el = nodeElsRef.current.get(nodeId);
      if (el) {
        el.style.boxShadow = "0 0 0 3px rgba(56, 189, 248, 0.5)";
        hoveredTargetElRef.current = el;
      }
    }
  }, []);

  const clientToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const vp = liveViewportRef.current;
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - vp.x) / vp.zoom,
      y: (clientY - rect.top - vp.y) / vp.zoom,
    };
  }, []);

  // Re-run Smart Auto-Routing across all edges inside rAF with DOM diff caching (0 React re-renders!)
  const updateAllEdgesDom = useCallback(
    (movedPosMap: Map<string, { x: number; y: number }>) => {
      const liveNodes = diagramRef.current.nodes.map((n) => {
        const m = movedPosMap.get(n.id);
        return m ? { id: n.id, x: m.x, y: m.y } : { id: n.id, x: n.x, y: n.y };
      });
      const geomMap = computeAllEdgeGeometries(edgeInputsRef.current, liveNodes);
      for (const [id, geom] of geomMap.entries()) {
        if (lastEdgeDRef.current.get(id) === geom.d) continue;
        lastEdgeDRef.current.set(id, geom.d);
        const pathEl = edgePathElsRef.current.get(id);
        if (pathEl) pathEl.setAttribute("d", geom.d);
        const hitEl = edgeHitElsRef.current.get(id);
        if (hitEl) hitEl.setAttribute("d", geom.d);
        const lblEl = edgeLabelElsRef.current.get(id);
        if (lblEl) {
          lblEl.style.transform = `translate3d(${geom.midX}px, ${geom.midY}px, 0) translate(-50%, -50%)`;
        }
      }
    },
    [],
  );

  // Spacebar for temporary Pan mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const el = document.activeElement;
      if (
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          (el as HTMLElement).isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      if (!spaceRef.current) {
        spaceRef.current = true;
        setSpacePressed(true);
        hideHoverDot();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      spaceRef.current = false;
      setSpacePressed(false);
    };
    const onBlur = () => {
      spaceRef.current = false;
      setSpacePressed(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [hideHoverDot]);

  const effectivePanMode = interactionMode === "pan" || spacePressed;
  const effectivePanModeRef = useRef(effectivePanMode);
  effectivePanModeRef.current = effectivePanMode;

  const processDragFrame = useCallback(() => {
    rafRef.current = null;
    const ptr = lastPointerRef.current;
    const cur = dragRef.current;
    if (!cur || !ptr) return;
    const vp = liveViewportRef.current;

    if (cur.kind === "pan") {
      cur.curX = cur.origX + (ptr.x - cur.startClientX);
      cur.curY = cur.origY + (ptr.y - cur.startClientY);
      applyViewportDom({ ...vp, x: cur.curX, y: cur.curY });
      return;
    }

    if (cur.kind === "marquee") {
      const world = clientToWorld(ptr.x, ptr.y);
      cur.curWorldX = world.x;
      cur.curWorldY = world.y;
      if (marqueeElRef.current) {
        const x = Math.min(cur.startWorldX, cur.curWorldX);
        const y = Math.min(cur.startWorldY, cur.curWorldY);
        const w = Math.abs(cur.curWorldX - cur.startWorldX);
        const h = Math.abs(cur.curWorldY - cur.startWorldY);
        marqueeElRef.current.style.display = "block";
        marqueeElRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        marqueeElRef.current.style.width = `${w}px`;
        marqueeElRef.current.style.height = `${h}px`;
      }
      return;
    }

    if (cur.kind === "nodes") {
      cur.curDx = (ptr.x - cur.startClientX) / vp.zoom;
      cur.curDy = (ptr.y - cur.startClientY) / vp.zoom;
      cur.altDetach = ptr.altKey;
      const movedMap = new Map<string, { x: number; y: number }>();
      const affectedGroupIds = new Set<string>();
      for (const orig of cur.origins) {
        const nx = orig.x + cur.curDx;
        const ny = orig.y + cur.curDy;
        movedMap.set(orig.id, { x: nx, y: ny });
        if (orig.groupId) affectedGroupIds.add(orig.groupId);
        const el = nodeElsRef.current.get(orig.id);
        if (el) {
          el.style.transform = `translate3d(${nx}px, ${ny}px, 0)`;
        }
      }
      // Live real-time Cluster auto-sizing (expand/shrink in rAF, 0 React re-renders!)
      for (const gid of affectedGroupIds) {
        const gEl = groupElsRef.current.get(gid);
        if (!gEl) continue;
        const liveMembers: { x: number; y: number }[] = [];
        for (const n of diagramRef.current.nodes) {
          if (n.groupId !== gid) continue;
          const moved = movedMap.get(n.id);
          if (moved && cur.altDetach) continue;
          liveMembers.push(moved ?? { x: n.x, y: n.y });
        }
        if (liveMembers.length === 0) continue;
        const bounds = computeGroupBoundsForNodes(liveMembers);
        gEl.style.transform = `translate3d(${bounds.x}px, ${bounds.y}px, 0)`;
        gEl.style.width = `${bounds.width}px`;
        gEl.style.height = `${bounds.height}px`;
      }
      updateAllEdgesDom(movedMap);
      return;
    }

    if (cur.kind === "group") {
      cur.curDx = (ptr.x - cur.startClientX) / vp.zoom;
      cur.curDy = (ptr.y - cur.startClientY) / vp.zoom;
      const gEl = groupElsRef.current.get(cur.groupId);
      if (gEl) {
        gEl.style.transform = `translate3d(${cur.origX + cur.curDx}px, ${cur.origY + cur.curDy}px, 0)`;
      }
      const movedMap = new Map<string, { x: number; y: number }>();
      for (const orig of cur.memberOrigins) {
        const nx = orig.x + cur.curDx;
        const ny = orig.y + cur.curDy;
        movedMap.set(orig.id, { x: nx, y: ny });
        const el = nodeElsRef.current.get(orig.id);
        if (el) {
          el.style.transform = `translate3d(${nx}px, ${ny}px, 0)`;
        }
      }
      updateAllEdgesDom(movedMap);
      return;
    }

    if (cur.kind === "resizeGroup") {
      cur.curW = Math.max(
        cur.minW,
        cur.origW + (ptr.x - cur.startClientX) / vp.zoom,
      );
      cur.curH = Math.max(
        cur.minH,
        cur.origH + (ptr.y - cur.startClientY) / vp.zoom,
      );
      const gEl = groupElsRef.current.get(cur.groupId);
      if (gEl) {
        gEl.style.width = `${cur.curW}px`;
        gEl.style.height = `${cur.curH}px`;
      }
      return;
    }

    if (cur.kind === "connect") {
      const world = clientToWorld(ptr.x, ptr.y);
      let bestNodeId: string | null = null;
      let bestX = world.x;
      let bestY = world.y;
      let bestDist = Infinity;

      for (const n of diagramRef.current.nodes) {
        if (n.id === cur.sourceNodeId) continue;
        const inside =
          world.x >= n.x - 18 &&
          world.x <= n.x + NODE_WIDTH + 18 &&
          world.y >= n.y - 18 &&
          world.y <= n.y + NODE_HEIGHT + 18;
        if (!inside) continue;
        const proj = projectPointToNodePerimeter(n, world);
        if (proj.dist < bestDist) {
          bestDist = proj.dist;
          bestNodeId = n.id;
          bestX = proj.x;
          bestY = proj.y;
        }
      }

      cur.curX = bestX;
      cur.curY = bestY;
      cur.hoverTargetId = bestNodeId;

      setHoveredNodeHighlight(bestNodeId);
      if (connectPreviewRef.current) {
        connectPreviewRef.current.style.display = "block";
        connectPreviewRef.current.setAttribute(
          "d",
          `M ${cur.startX.toFixed(1)} ${cur.startY.toFixed(1)} L ${bestX.toFixed(1)} ${bestY.toFixed(1)}`,
        );
      }
      if (connectSnapDotRef.current) {
        if (bestNodeId) {
          connectSnapDotRef.current.style.display = "block";
          connectSnapDotRef.current.style.transform = `translate3d(${bestX}px, ${bestY}px, 0) translate(-50%, -50%)`;
        } else {
          connectSnapDotRef.current.style.display = "none";
        }
      }
    }
  }, [applyViewportDom, clientToWorld, setHoveredNodeHighlight, updateAllEdgesDom]);

  const finishDrag = useCallback(() => {
    const cur = dragRef.current;
    dragRef.current = null;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHoveredNodeHighlight(null);
    if (connectPreviewRef.current) connectPreviewRef.current.style.display = "none";
    if (connectSnapDotRef.current) connectSnapDotRef.current.style.display = "none";
    if (marqueeElRef.current) marqueeElRef.current.style.display = "none";

    window.requestAnimationFrame(() => {
      if (!dragRef.current && worldRef.current) {
        worldRef.current.removeAttribute("data-dragging");
      }
    });

    if (!cur) return;

    if (cur.kind === "pan") {
      if (cur.curX !== cur.origX || cur.curY !== cur.origY) {
        callbacksRef.current.onChangeViewport({
          ...liveViewportRef.current,
          x: cur.curX,
          y: cur.curY,
        });
      }
      return;
    }

    if (cur.kind === "marquee") {
      const rect = {
        x: Math.min(cur.startWorldX, cur.curWorldX),
        y: Math.min(cur.startWorldY, cur.curWorldY),
        width: Math.abs(cur.curWorldX - cur.startWorldX),
        height: Math.abs(cur.curWorldY - cur.startWorldY),
      };
      if (rect.width < 6 && rect.height < 6) {
        if (!cur.additive) callbacksRef.current.onSelect(null);
        return;
      }
      const hit = getNodesIntersectingRect(diagramRef.current.nodes, rect);
      const merged = cur.additive
        ? Array.from(new Set([...cur.baseIds, ...hit]))
        : hit;
      callbacksRef.current.onSelect(
        merged.length > 0 ? { kind: "nodes", ids: merged } : null,
      );
      return;
    }

    if (cur.kind === "nodes") {
      const dx = Math.round(cur.curDx);
      const dy = Math.round(cur.curDy);
      if (dx === 0 && dy === 0 && !cur.altDetach) return;
      const updates = cur.origins.map((orig) => {
        const nx = orig.x + dx;
        const ny = orig.y + dy;
        let nextGroupId: string | null;
        if (orig.groupId && !cur.altDetach) {
          // Sticky cluster membership: group auto-expands/shrinks to follow members!
          nextGroupId = orig.groupId;
        } else if (orig.groupId && cur.altDetach) {
          // Alt/Option-drag explicitly detaches (or transfers if dropped inside another cluster).
          nextGroupId = findContainingGroupId(
            { x: nx, y: ny },
            diagramRef.current.groups.filter((g) => g.id !== orig.groupId),
          );
        } else {
          // Free node dropped inside a cluster joins it and auto-fits the frame.
          nextGroupId = findContainingGroupId(
            { x: nx, y: ny },
            diagramRef.current.groups,
          );
        }
        return {
          id: orig.id,
          x: nx,
          y: ny,
          groupId: nextGroupId,
        };
      });
      callbacksRef.current.onMoveNodes(updates);
      return;
    }

    if (cur.kind === "group") {
      const dx = Math.round(cur.curDx);
      const dy = Math.round(cur.curDy);
      if (dx !== 0 || dy !== 0) {
        callbacksRef.current.onMoveGroup(
          cur.groupId,
          cur.origX + dx,
          cur.origY + dy,
          dx,
          dy,
        );
      }
      return;
    }

    if (cur.kind === "resizeGroup") {
      const w = Math.round(cur.curW);
      const h = Math.round(cur.curH);
      if (w !== cur.origW || h !== cur.origH) {
        callbacksRef.current.onResizeGroup(cur.groupId, w, h);
      }
      return;
    }

    if (cur.kind === "connect" && cur.hoverTargetId) {
      callbacksRef.current.onCreateEdge(cur.sourceNodeId, cur.hoverTargetId);
    }
  }, [setHoveredNodeHighlight]);

  const startDrag = useCallback(
    (session: DragSession) => {
      hideHoverDot();
      dragRef.current = session;
      if (worldRef.current) {
        worldRef.current.setAttribute("data-dragging", "true");
      }

      const onMove = (e: PointerEvent) => {
        lastPointerRef.current = { x: e.clientX, y: e.clientY, altKey: e.altKey };
        if (rafRef.current === null) {
          rafRef.current = window.requestAnimationFrame(processDragFrame);
        }
      };

      const onUp = (e: PointerEvent) => {
        lastPointerRef.current = { x: e.clientX, y: e.clientY, altKey: e.altKey };
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (rafRef.current !== null && lastPointerRef.current) {
          window.cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
          processDragFrame();
        }
        finishDrag();
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [hideHoverDot, processDragFrame, finishDrag],
  );

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (wheelTimerRef.current !== null) window.clearTimeout(wheelTimerRef.current);
    };
  }, []);

  // Imperative border hover dot to quickly drag out a new auto-routed connection (0 React re-renders!)
  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isReadOnlyPreview || dragRef.current || effectivePanModeRef.current) {
        if (hoverAnchorRef.current) hideHoverDot();
        return;
      }

      const world = clientToWorld(e.clientX, e.clientY);
      const vp = liveViewportRef.current;
      const borderThreshold = Math.min(20, Math.max(12, 16 / vp.zoom));
      let best: HoverConnectAnchor | null = null;
      let bestDist = Infinity;

      for (const n of diagramRef.current.nodes) {
        const nearBox =
          world.x >= n.x - borderThreshold &&
          world.x <= n.x + NODE_WIDTH + borderThreshold &&
          world.y >= n.y - borderThreshold &&
          world.y <= n.y + NODE_HEIGHT + borderThreshold;
        if (!nearBox) continue;
        const proj = projectPointToNodePerimeter(n, world);
        if (proj.dist <= borderThreshold && proj.dist < bestDist) {
          bestDist = proj.dist;
          best = { nodeId: n.id, x: proj.x, y: proj.y };
        }
      }

      hoverAnchorRef.current = best;
      const dot = hoverDotRef.current;
      if (!dot) return;
      if (best) {
        dot.style.transform = `translate3d(${best.x}px, ${best.y}px, 0) translate(-50%, -50%)`;
        dot.style.opacity = "1";
        dot.style.pointerEvents = "auto";
      } else {
        dot.style.opacity = "0";
        dot.style.pointerEvents = "none";
      }
    },
    [clientToWorld, hideHoverDot, isReadOnlyPreview],
  );

  // Smooth imperative wheel zoom (debounced React sync after scrolling stops)
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vp = liveViewportRef.current;
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      const nextZoom = Math.min(1.8, Math.max(0.35, vp.zoom * factor));
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const worldX = (mouseX - vp.x) / vp.zoom;
      const worldY = (mouseY - vp.y) / vp.zoom;
      const nextVp: TopologyViewport = {
        zoom: nextZoom,
        x: mouseX - worldX * nextZoom,
        y: mouseY - worldY * nextZoom,
      };
      if (worldRef.current) worldRef.current.classList.remove("topo-world-smooth");
      applyViewportDom(nextVp);
      if (wheelTimerRef.current !== null) window.clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = window.setTimeout(() => {
        wheelTimerRef.current = null;
        callbacksRef.current.onChangeViewport(liveViewportRef.current);
      }, 120);
    },
    [applyViewportDom],
  );

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (isReadOnlyPreview) return;
    if (
      e.dataTransfer.types.includes("application/x-sshbox-machine") ||
      e.dataTransfer.types.includes("application/x-sshbox-service")
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (isReadOnlyPreview) return;
    e.preventDefault();
    const world = clientToWorld(e.clientX, e.clientY);
    const x = Math.round(world.x - NODE_WIDTH / 2);
    const y = Math.round(world.y - NODE_HEIGHT / 2);

    const hostId = e.dataTransfer.getData("application/x-sshbox-machine");
    if (hostId) {
      onDropMachine(hostId, x, y);
      return;
    }
    const serviceIcon = e.dataTransfer.getData(
      "application/x-sshbox-service",
    ) as TopologyServiceIcon;
    if (serviceIcon) {
      onDropService(serviceIcon, x, y);
    }
  };

  const gridSizePx = Math.max(12, 24 * viewport.zoom);
  const activeSelectionCount =
    selection?.kind === "nodes" ? selection.ids.length : 0;
  const selectedGroupedIds = useMemo(() => {
    if (selection?.kind !== "nodes") return [];
    const idSet = new Set(selection.ids);
    return diagram.nodes
      .filter((n) => idSet.has(n.id) && Boolean(n.groupId))
      .map((n) => n.id);
  }, [diagram.nodes, selection]);

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onPointerMove={handleCanvasPointerMove}
      onPointerLeave={() => {
        if (!dragRef.current) hideHoverDot();
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.button !== 1) return;
        hideHoverDot();
        if (e.button === 1 || effectivePanMode || isReadOnlyPreview) {
          startDrag({
            kind: "pan",
            startClientX: e.clientX,
            startClientY: e.clientY,
            origX: liveViewportRef.current.x,
            origY: liveViewportRef.current.y,
            curX: liveViewportRef.current.x,
            curY: liveViewportRef.current.y,
          });
          return;
        }
        const world = clientToWorld(e.clientX, e.clientY);
        const additive = e.shiftKey || e.metaKey || e.ctrlKey;
        const baseIds =
          additive && selectionRef.current?.kind === "nodes"
            ? selectionRef.current.ids
            : [];
        if (!additive) {
          onSelect(null);
        }
        startDrag({
          kind: "marquee",
          startWorldX: world.x,
          startWorldY: world.y,
          curWorldX: world.x,
          curWorldY: world.y,
          additive,
          baseIds,
        });
      }}
      className={`relative flex-1 min-w-0 min-h-0 overflow-hidden bg-background ${
        effectivePanMode ? "cursor-grab active:cursor-grabbing" : "cursor-default"
      }`}
      style={{
        backgroundImage:
          "radial-gradient(color-mix(in srgb, var(--color-muted-foreground) 22%, transparent) 1px, transparent 1px)",
        backgroundSize: `${gridSizePx}px ${gridSizePx}px`,
        backgroundPosition: `${viewport.x}px ${viewport.y}px`,
      }}
    >
      {/* Transformed world space */}
      <div
        ref={worldRef}
        className={`absolute top-0 left-0 ${smoothViewport ? "topo-world-smooth" : ""}`}
        style={{
          transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
          transformOrigin: "0 0",
        }}
      >
        {/* Layer 1: Cluster Groups (interior is pointer-events-none so marquee/deselect works inside!) */}
        {[
          ...diagram.groups.map((group) => ({
            group,
            diffKind: aiPreview?.addedGroupIds.has(group.id)
              ? ("added" as const)
              : aiPreview?.updatedGroupIds.has(group.id)
                ? ("updated" as const)
                : ("normal" as const),
          })),
          ...(aiPreview?.removedGroups ?? []).map((group) => ({
            group,
            diffKind: "removed" as const,
          })),
        ].map(({ group, diffKind }) => {
          const isRemoved = diffKind === "removed";
          const isAdded = diffKind === "added";
          const isUpdated = diffKind === "updated";
          const isSelected =
            !isRemoved &&
            selection?.kind === "group" &&
            selection.id === group.id;
          const accent = isRemoved
            ? "#f87171"
            : isAdded
              ? "#34d399"
              : isUpdated
                ? "#fbbf24"
                : group.color || TOPOLOGY_COLORS[0];
          const memberCount = diagram.nodes.filter(
            (n) => n.groupId === group.id,
          ).length;

          return (
            <div
              key={isRemoved ? `removed:${group.id}` : group.id}
              ref={(el) => {
                if (isRemoved) return;
                if (el) groupElsRef.current.set(group.id, el);
                else groupElsRef.current.delete(group.id);
              }}
              style={{
                left: 0,
                top: 0,
                transform: `translate3d(${group.x}px, ${group.y}px, 0)`,
                width: group.width,
                height: group.height,
                backgroundColor: colorToRgba(accent, isAdded ? 0.1 : 0.06),
                borderColor:
                  isSelected || isAdded || isUpdated || isRemoved
                    ? accent
                    : colorToRgba(accent, 0.42),
              }}
              className={`topo-anim pointer-events-none absolute rounded-2xl border-2 border-dashed ${
                isSelected ? "shadow-lg" : ""
              } ${isRemoved ? "opacity-45" : ""} ${
                isUpdated ? "ring-2 ring-amber-400/50" : ""
              }`}
            >
              <div
                onPointerDown={(e) => {
                  if (isReadOnlyPreview || isRemoved || e.button !== 0 || effectivePanMode) return;
                  e.stopPropagation();
                  onSelect({ kind: "group", id: group.id });
                  const memberOrigins = diagramRef.current.nodes
                    .filter((n) => n.groupId === group.id)
                    .map((n) => ({ id: n.id, x: n.x, y: n.y }));
                  startDrag({
                    kind: "group",
                    groupId: group.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: group.x,
                    origY: group.y,
                    memberOrigins,
                    curDx: 0,
                    curDy: 0,
                  });
                }}
                className={`group/hdr flex items-center justify-between gap-2 px-3.5 py-2 rounded-t-xl ${
                  isReadOnlyPreview ? "pointer-events-none" : "pointer-events-auto cursor-move"
                }`}
                style={{ backgroundColor: colorToRgba(accent, 0.14) }}
              >
                <span
                  className={`text-xs font-semibold text-foreground truncate ${
                    isRemoved ? "line-through" : ""
                  }`}
                >
                  {group.title}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {isAdded && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-bold">
                      + {t.topoAiNewBadge}
                    </span>
                  )}
                  {isRemoved && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[9px] font-bold">
                      {t.topoAiRemovedBadge}
                    </span>
                  )}
                  {!isReadOnlyPreview && (
                    <>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenGroupDetails(group.id);
                        }}
                        title={t.topoGroupDetails}
                        className="opacity-65 hover:opacity-100 p-1 rounded-md hover:bg-background/60 text-foreground/85 cursor-pointer transition-opacity"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                      </button>
                      {memberCount > 0 && (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onFitGroupToMembers(group.id);
                          }}
                          title={t.topoFitGroupToMembers}
                          className="opacity-0 group-hover/hdr:opacity-100 p-1 rounded-md hover:bg-background/60 text-foreground/80 cursor-pointer transition-opacity"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteGroup(group.id);
                        }}
                        title={t.topoGroupDelete}
                        className="opacity-0 group-hover/hdr:opacity-100 p-1 rounded-md hover:bg-rose-500/20 text-foreground/80 hover:text-rose-400 cursor-pointer transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  <span className="text-[10px] font-mono tabular-nums text-muted-foreground px-1.5 py-0.5 rounded-md bg-background/60">
                    {memberCount}
                  </span>
                </div>
              </div>

              {!isReadOnlyPreview && (
                <div
                  onPointerDown={(e) => {
                    if (e.button !== 0 || effectivePanMode) return;
                    e.stopPropagation();
                    onSelect({ kind: "group", id: group.id });
                    const members = diagramRef.current.nodes.filter(
                      (n) => n.groupId === group.id,
                    );
                    const { minWidth, minHeight } = computeMinGroupSizeForMembers(
                      group,
                      members,
                    );
                    startDrag({
                      kind: "resizeGroup",
                      groupId: group.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origW: group.width,
                      origH: group.height,
                      minW: minWidth,
                      minH: minHeight,
                      curW: group.width,
                      curH: group.height,
                    });
                  }}
                  className="pointer-events-auto absolute right-0 bottom-0 w-5 h-5 cursor-nwse-resize rounded-br-xl flex items-end justify-end p-1"
                  title="Resize cluster"
                >
                  <span
                    className="w-2.5 h-2.5 border-r-2 border-b-2 rounded-br-xs opacity-75"
                    style={{ borderColor: accent }}
                  />
                </div>
              )}
            </div>
          );
        })}

        {/* Layer 2: Auto-Routed SVG Edges */}
        <svg className="absolute top-0 left-0 w-px h-px overflow-visible pointer-events-none">
          <defs>
            {markerColors.map((col) => (
              <React.Fragment key={col}>
                <marker
                  id={markerIdForColor(col, "topo-end")}
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill={col} />
                </marker>
                <marker
                  id={markerIdForColor(col, "topo-start")}
                  viewBox="0 0 10 10"
                  refX="1"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto"
                >
                  <path d="M 10 1 L 0 5 L 10 9 z" fill={col} />
                </marker>
              </React.Fragment>
            ))}
          </defs>

          {renderedEdges.map((edge) => {
            const isSelected =
              !edge.isAuto &&
              selection?.kind === "edge" &&
              selection.id === edge.id;
            const dash =
              edge.style === "dashed"
                ? edge.isAuto
                  ? "6 5"
                  : "8 5"
                : undefined;
            const markerEnd =
              edge.direction === "forward" || edge.direction === "both"
                ? `url(#${markerIdForColor(edge.color, "topo-end")})`
                : undefined;
            const markerStart =
              edge.direction === "both"
                ? `url(#${markerIdForColor(edge.color, "topo-start")})`
                : undefined;
            const isAnimatedFlow =
              (edge.isAuto && edge.active) || edge.diffKind === "added";

            return (
              <g key={edge.id}>
                {!edge.isAuto && !isReadOnlyPreview && (
                  <path
                    ref={(el) => {
                      if (el) edgeHitElsRef.current.set(edge.id, el);
                      else edgeHitElsRef.current.delete(edge.id);
                    }}
                    d={edge.geom.d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={18}
                    style={{ pointerEvents: "stroke", cursor: "pointer" }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      hideHoverDot();
                      onSelect({ kind: "edge", id: edge.id });
                    }}
                  />
                )}
                <path
                  ref={(el) => {
                    if (el) edgePathElsRef.current.set(edge.id, el);
                    else edgePathElsRef.current.delete(edge.id);
                  }}
                  d={edge.geom.d}
                  fill="none"
                  stroke={edge.color}
                  className={isAnimatedFlow ? "topo-edge-flow" : undefined}
                  strokeWidth={
                    isSelected
                      ? 3.2
                      : edge.diffKind === "added"
                        ? 2.8
                        : edge.isAuto
                          ? 1.8
                          : 2.2
                  }
                  strokeOpacity={
                    edge.diffKind === "removed"
                      ? 0.55
                      : edge.isAuto
                        ? edge.active
                          ? 0.85
                          : 0.45
                        : 0.94
                  }
                  strokeDasharray={dash}
                  markerEnd={markerEnd}
                  markerStart={markerStart}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

          <path
            ref={connectPreviewRef}
            d="M 0 0 L 0 0"
            fill="none"
            stroke="#38bdf8"
            strokeWidth={2.2}
            strokeDasharray="6 4"
            style={{ display: "none" }}
            markerEnd={`url(#${markerIdForColor("#38bdf8", "topo-end")})`}
          />
        </svg>

        {/* Layer 2b: Crisp HTML Edge Labels */}
        {renderedEdges.map((edge) => {
          if (!edge.label.trim()) return null;
          const isSelected =
            !edge.isAuto &&
            selection?.kind === "edge" &&
            selection.id === edge.id;
          return (
            <button
              key={`lbl-${edge.id}`}
              ref={(el) => {
                if (el) edgeLabelElsRef.current.set(edge.id, el);
                else edgeLabelElsRef.current.delete(edge.id);
              }}
              type="button"
              onPointerDown={(e) => {
                if (edge.isAuto || isReadOnlyPreview) return;
                e.stopPropagation();
                hideHoverDot();
                onSelect({ kind: "edge", id: edge.id });
              }}
              style={{
                left: 0,
                top: 0,
                transform: `translate3d(${edge.geom.midX}px, ${edge.geom.midY}px, 0) translate(-50%, -50%)`,
                borderColor:
                  isSelected || edge.diffKind !== "normal"
                    ? edge.color
                    : edge.isAuto
                      ? colorToRgba(edge.color, 0.45)
                      : undefined,
                color:
                  edge.isAuto || edge.diffKind !== "normal"
                    ? edge.color
                    : undefined,
              }}
              className={`absolute px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap border shadow-2xs z-15 ${
                edge.diffKind === "removed" ? "line-through opacity-65" : ""
              } ${
                edge.isAuto || isReadOnlyPreview
                  ? "bg-card/90 pointer-events-none font-mono"
                  : isSelected
                    ? "bg-popover text-foreground cursor-pointer z-25"
                    : "bg-card/95 text-foreground border-border hover:border-primary/60 cursor-pointer"
              }`}
            >
              {edge.label}
            </button>
          );
        })}

        {/* Layer 3: Nodes */}
        {[
          ...diagram.nodes.map((node) => ({
            node,
            diffKind: aiPreview?.addedNodeIds.has(node.id)
              ? ("added" as const)
              : aiPreview?.updatedNodeIds.has(node.id)
                ? ("updated" as const)
                : ("normal" as const),
          })),
          ...(aiPreview?.removedNodes ?? []).map((node) => ({
            node,
            diffKind: "removed" as const,
          })),
        ].map(({ node, diffKind }) => {
          const isRemoved = diffKind === "removed";
          const isAdded = diffKind === "added";
          const isUpdated = diffKind === "updated";
          const isSelected = !isRemoved && selectedNodeIds.has(node.id);
          const meta =
            node.kind === "machine" && node.hostId
              ? hostMetaById.get(node.hostId) ?? null
              : null;
          const host = meta?.host ?? null;
          const isUnlinked = node.kind === "machine" && !host;
          const hasNote = meta?.hasNote ?? false;
          const routeBadge = meta?.routeBadge ?? "";
          const accent = isRemoved
            ? "#f87171"
            : isAdded
              ? "#34d399"
              : isUpdated
                ? "#fbbf24"
                : node.color ||
                  (node.kind === "machine" ? "#34d399" : TOPOLOGY_COLORS[0]);

          return (
            <div
              key={isRemoved ? `removed:${node.id}` : node.id}
              ref={(el) => {
                if (isRemoved) return;
                if (el) nodeElsRef.current.set(node.id, el);
                else nodeElsRef.current.delete(node.id);
              }}
              data-topology-node-id={node.id}
              onPointerDown={(e) => {
                if (isReadOnlyPreview || isRemoved || e.button !== 0 || effectivePanMode) return;
                e.stopPropagation();
                const additive = e.shiftKey || e.metaKey || e.ctrlKey;
                if (additive) {
                  const nextIds = new Set(selectedNodeIds);
                  if (nextIds.has(node.id)) nextIds.delete(node.id);
                  else nextIds.add(node.id);
                  onSelect(
                    nextIds.size > 0
                      ? { kind: "nodes", ids: Array.from(nextIds) }
                      : null,
                  );
                  return;
                }

                const movingIds = selectedNodeIds.has(node.id)
                  ? Array.from(selectedNodeIds)
                  : [node.id];
                if (!selectedNodeIds.has(node.id)) {
                  onSelect({ kind: "nodes", ids: movingIds });
                }
                const origins = diagramRef.current.nodes
                  .filter((n) => movingIds.includes(n.id))
                  .map((n) => ({
                    id: n.id,
                    x: n.x,
                    y: n.y,
                    groupId: n.groupId ?? null,
                  }));

                startDrag({
                  kind: "nodes",
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origins,
                  altDetach: e.altKey,
                  curDx: 0,
                  curDy: 0,
                });
              }}
              onDoubleClick={(e) => {
                if (isReadOnlyPreview || isRemoved) return;
                e.stopPropagation();
                if (host) onConnectHost(host);
              }}
              style={{
                left: 0,
                top: 0,
                transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
                width: NODE_WIDTH,
                height: NODE_HEIGHT,
                borderColor:
                  isSelected || isAdded || isUpdated || isRemoved
                    ? accent
                    : undefined,
              }}
              className={`topo-anim surface-card absolute rounded-2xl border-[1.5px] px-3 py-2.5 flex flex-col justify-between select-none z-10 ${
                isReadOnlyPreview
                  ? "cursor-default"
                  : "cursor-grab active:cursor-grabbing"
              } ${
                isAdded
                  ? "border-dashed shadow-md"
                  : isRemoved
                    ? "border-dashed opacity-45"
                    : isUpdated
                      ? "ring-2 ring-amber-400/70"
                      : isSelected
                        ? "ring-2 ring-primary/25 shadow-md z-20"
                        : "hover:border-primary/45"
              }`}
            >
              <div
                className="pointer-events-none absolute inset-0 rounded-[14.5px]"
                style={{ boxShadow: `inset 0 3px 0 0 ${accent}` }}
              />
              {isAdded && (
                <span className="absolute -top-2 -right-1.5 px-1.5 py-0.5 rounded-full bg-emerald-500 text-emerald-950 text-[9px] font-bold shadow-sm">
                  + {t.topoAiNewBadge}
                </span>
              )}
              {isRemoved && (
                <span className="absolute -top-2 -right-1.5 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold shadow-sm">
                  {t.topoAiRemovedBadge}
                </span>
              )}
              {isUpdated && (
                <span className="absolute -top-2 -right-1.5 px-1.5 py-0.5 rounded-full bg-amber-400 text-amber-950 text-[9px] font-bold shadow-sm">
                  {t.topoAiUpdatedBadge}
                </span>
              )}
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className="p-2 rounded-xl shrink-0"
                  style={{
                    backgroundColor: colorToRgba(accent, 0.14),
                    color: accent,
                  }}
                >
                  {node.kind === "machine" ? (
                    <Server className="w-4 h-4" />
                  ) : (
                    renderTopologyServiceIcon(node.serviceIcon, "w-4 h-4")
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 min-w-0">
                    <span
                      className={`text-xs font-mono font-bold text-foreground truncate flex-1 ${
                        isRemoved ? "line-through" : ""
                      }`}
                    >
                      {host?.alias || node.label}
                    </span>
                    {hasNote && (
                      <StickyNote
                        className="w-3 h-3 text-amber-400 shrink-0"
                        aria-label={t.machineNoteBadge}
                      />
                    )}
                    {!isReadOnlyPreview && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenNodeDetails(node.id);
                        }}
                        title={t.topoNodeDetails}
                        className={`shrink-0 w-5 h-5 rounded-md inline-flex items-center justify-center border cursor-pointer transition-colors ${
                          hasNote
                            ? "bg-amber-500/12 border-amber-500/35 text-amber-400 hover:bg-amber-500/20"
                            : "bg-secondary/60 border-border/70 text-muted-foreground hover:text-foreground hover:border-primary/50"
                        }`}
                      >
                        <SlidersHorizontal className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-muted-foreground truncate mt-0.5">
                    {host
                      ? `${host.user}@${host.hostname}:${host.port}`
                      : node.subtitle}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 min-w-0 h-4">
                {isUnlinked && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-amber-400 font-medium truncate">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span className="truncate">{t.topoUnlinkedHost}</span>
                  </span>
                )}
                {!isUnlinked && routeBadge && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-primary font-medium truncate">
                    <Waypoints className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{routeBadge}</span>
                  </span>
                )}
                {!isUnlinked && !routeBadge && node.kind === "machine" && host && (
                  <span className="text-[10px] text-muted-foreground truncate">
                    {host.group}
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {/* Layer 4: Imperative border hover dot to drag out a new auto-routed connection */}
        <button
          ref={hoverDotRef}
          type="button"
          onPointerDown={(e) => {
            const info = hoverAnchorRef.current;
            if (!info) return;
            e.stopPropagation();
            e.preventDefault();
            startDrag({
              kind: "connect",
              sourceNodeId: info.nodeId,
              startX: info.x,
              startY: info.y,
              curX: info.x,
              curY: info.y,
              hoverTargetId: null,
            });
          }}
          title={t.topoBorderConnectHint}
          style={{
            left: 0,
            top: 0,
            opacity: 0,
            pointerEvents: "none",
          }}
          className="absolute w-3.5 h-3.5 rounded-full bg-primary border-2 border-card shadow-md ring-4 ring-primary/25 cursor-crosshair z-30"
        />

        {/* Imperative target snap preview dot while connecting */}
        <div
          ref={connectSnapDotRef}
          style={{ left: 0, top: 0, display: "none" }}
          className="pointer-events-none absolute w-3.5 h-3.5 rounded-full bg-sky-400 border-2 border-card shadow-md ring-4 ring-sky-400/30 z-30"
        />

        {/* Layer 5: Imperative marquee selection box */}
        <div
          ref={marqueeElRef}
          style={{ left: 0, top: 0, display: "none" }}
          className="pointer-events-none absolute rounded-lg border border-primary/80 bg-primary/12 z-40"
        />
      </div>

      {/* Floating top-center Selection Action Bar */}
      {!isReadOnlyPreview && activeSelectionCount >= 1 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-popover/95 border border-border shadow-lg text-xs z-30"
        >
          <span className="font-medium text-muted-foreground tabular-nums">
            {t.topoSelectedCount.replace("{n}", String(activeSelectionCount))}
          </span>
          <span className="w-px h-4 bg-border" />
          <button
            type="button"
            onClick={onGroupSelection}
            className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:opacity-95 cursor-pointer transition-all"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{t.topoGroupSelection}</span>
            <kbd className="text-[10px] opacity-80 font-mono">⌘G</kbd>
          </button>
          {selectedGroupedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onDetachNodesFromGroup(selectedGroupedIds)}
              className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/70 font-medium cursor-pointer transition-colors"
              title={t.topoDetachFromGroup}
            >
              <Unlink className="w-3.5 h-3.5" />
              <span>{t.topoDetachFromGroup}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDeleteSelection}
            className="h-7 w-7 inline-flex items-center justify-center rounded-xl bg-secondary hover:bg-rose-500/15 text-muted-foreground hover:text-rose-400 border border-border/70 cursor-pointer transition-colors"
            title={t.topoRemoveFromMap}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Compact Bottom-Left Legend Bar */}
      <div className="absolute bottom-3 left-3 z-25 pointer-events-none hidden xl:inline-flex items-center gap-3 px-3 py-1.5 rounded-xl surface-elevated backdrop-blur-md text-[10px] font-mono text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-[2px] rounded-full bg-emerald-400" />
          <span>Confirmed</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-amber-400" />
          <span>Inferred</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-cyan-400" />
          <span>ProxyJump</span>
        </span>
        {aiPreview && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-violet-400" />
            <span>AI Diff</span>
          </span>
        )}
      </div>

      {/* Unified Floating Bottom-Center Canvas Dock */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-24px)] inline-flex items-center gap-1 p-1 rounded-2xl bg-popover/95 border border-border shadow-md z-30"
      >
        <button
          type="button"
          onClick={() => onChangeInteractionMode("select")}
          title={t.topoModeSelect}
          className={`h-7 inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-xl text-[11px] font-medium cursor-pointer transition-colors shrink-0 ${
            interactionMode === "select" && !spacePressed
              ? "bg-primary/15 text-primary"
              : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
          }`}
        >
          <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline whitespace-nowrap">{t.topoModeSelect}</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeInteractionMode("pan")}
          title={t.topoModePan}
          className={`h-7 inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-xl text-[11px] font-medium cursor-pointer transition-colors shrink-0 ${
            interactionMode === "pan" || spacePressed
              ? "bg-primary/15 text-primary"
              : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
          }`}
        >
          <Hand className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline whitespace-nowrap">{t.topoModePan}</span>
        </button>

        {!isReadOnlyPreview && (
          <>
            <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
            <button
              type="button"
              onClick={onAddGroup}
              title={t.topoAddGroup}
              className="h-7 inline-flex items-center gap-1 px-2 rounded-xl text-[11px] font-medium text-foreground hover:bg-secondary/70 cursor-pointer transition-colors shrink-0"
            >
              <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="hidden lg:inline whitespace-nowrap">{t.topoAddGroup}</span>
            </button>
            <button
              type="button"
              onClick={onAddService}
              title={t.topoAddService}
              className="h-7 inline-flex items-center gap-1 px-2 rounded-xl text-[11px] font-medium text-foreground hover:bg-secondary/70 cursor-pointer transition-colors shrink-0"
            >
              <Box className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span className="hidden lg:inline whitespace-nowrap">{t.topoAddService}</span>
            </button>
          </>
        )}

        <span className="w-px h-4 bg-border mx-0.5 shrink-0" />

        <button
          type="button"
          onClick={onFitView}
          title={t.topoFitView}
          className="h-7 w-7 inline-flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary/70 cursor-pointer transition-colors shrink-0"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <div className="inline-flex items-center h-7 rounded-xl bg-secondary/50 overflow-hidden text-[11px] font-mono shrink-0">
          <button
            type="button"
            onClick={onZoomOut}
            className="px-1.5 h-full hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onResetZoom}
            className="px-1.5 h-full hover:bg-secondary text-foreground cursor-pointer tabular-nums"
          >
            {Math.round(viewport.zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={onZoomIn}
            className="px-1.5 h-full hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
