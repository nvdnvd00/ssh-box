import type { HostEntry, TopologyDiagram } from "../types.ts";
import type { AutoRouteEdge } from "./topology.ts";
import {
  computeAllEdgeGeometries,
  EDGE_LABEL_AUTO_HIDE_THRESHOLD,
  getNodeAccentColor,
  isExternalNode,
  NODE_HEIGHT,
  NODE_WIDTH,
  resolveGroupBorderStyle,
} from "./topology.ts";

export interface TopologySvgTheme {
  themeMode: "dark" | "light";
  bgHex: string;
  cardHex: string;
  borderHex: string;
  fgHex: string;
  mutedFgHex: string;
}

export interface TopologySvgResult {
  svg: string;
  width: number;
  height: number;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncateText(raw: string, maxChars: number): string {
  if (raw.length <= maxChars) return raw;
  return `${raw.slice(0, Math.max(1, maxChars - 1))}…`;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return `rgba(56,189,248,${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return `rgba(56,189,248,${alpha})`;
  return `rgba(${r},${g},${b},${alpha})`;
}

export function buildTopologySvg(
  diagram: TopologyDiagram,
  hosts: HostEntry[],
  autoRoutes: AutoRouteEdge[],
  theme: TopologySvgTheme,
): TopologySvgResult {
  const hostById = new Map(hosts.map((h) => [h.id, h]));
  const pad = 48;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const g of diagram.groups) {
    minX = Math.min(minX, g.x);
    minY = Math.min(minY, g.y);
    maxX = Math.max(maxX, g.x + g.width);
    maxY = Math.max(maxY, g.y + g.height);
  }
  for (const n of diagram.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + NODE_WIDTH);
    maxY = Math.max(maxY, n.y + NODE_HEIGHT);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 640;
    maxY = 360;
  }

  const width = Math.max(320, Math.ceil(maxX - minX + pad * 2));
  const height = Math.max(200, Math.ceil(maxY - minY + pad * 2));
  const ox = pad - minX;
  const oy = pad - minY;

  const isDark = theme.themeMode === "dark";
  const dangerHex = isDark ? "#f87171" : "#e11d48";
  const warningHex = isDark ? "#fbbf24" : "#d97706";
  const primaryHex = isDark ? "#38bdf8" : "#0284c7";
  const chipBg = isDark ? "#1e293b" : "#f1f5f9";
  const extBg = isDark ? "rgba(244,63,94,0.10)" : "rgba(225,29,72,0.06)";

  type UnifiedEdge = {
    id: string;
    sourceNodeId: string;
    targetNodeId: string;
    routing: "curved" | "straight" | "orthogonal";
    label: string;
    direction: "forward" | "both" | "none";
    style: "solid" | "dashed";
    color: string;
    isAuto: boolean;
  };
  const unifiedEdges: UnifiedEdge[] = [
    ...diagram.edges.map((e) => ({
      id: e.id,
      sourceNodeId: e.sourceNodeId,
      targetNodeId: e.targetNodeId,
      routing: (e.routing ?? "curved") as "curved" | "straight" | "orthogonal",
      label:
        e.label.trim() ||
        (e.protocol || e.port
          ? `${e.protocol ?? ""}${e.port ? `:${e.port}` : ""}`
          : ""),
      direction: e.direction,
      style: e.style,
      color: e.color || primaryHex,
      isAuto: false,
    })),
    ...(diagram.showAutoRoutes
      ? autoRoutes.map((r) => ({
          id: r.id,
          sourceNodeId: r.sourceNodeId,
          targetNodeId: r.targetNodeId,
          routing: "curved" as const,
          label: r.label,
          direction: "forward" as const,
          style: "dashed" as const,
          color: r.kind === "proxyJump" ? "#2dd4bf" : r.active ? "#34d399" : "#94a3b8",
          isAuto: true,
        }))
      : []),
  ];

  const geomMap = computeAllEdgeGeometries(unifiedEdges, diagram.nodes);
  const markerColorSet = new Set<string>(unifiedEdges.map((e) => e.color));
  const hideLabels = unifiedEdges.length > EDGE_LABEL_AUTO_HIDE_THRESHOLD;

  const defs: string[] = [];
  for (const col of markerColorSet) {
    const sid = sanitizeId(col);
    defs.push(
      `<marker id="end-${sid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="${escapeXml(col)}"/></marker>`,
      `<marker id="start-${sid}" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 10 1 L 0 5 L 10 9 z" fill="${escapeXml(col)}"/></marker>`,
    );
  }
  for (const g of diagram.groups) {
    const cid = sanitizeId(g.id);
    defs.push(
      `<clipPath id="gclip-${cid}"><rect x="${g.x + ox}" y="${g.y + oy}" width="${g.width}" height="${g.height}" rx="16"/></clipPath>`,
    );
  }

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace">`,
    `<defs>${defs.join("")}</defs>`,
    `<rect width="${width}" height="${height}" fill="${escapeXml(theme.bgHex)}"/>`,
  );

  // Subtle title watermark top-left
  parts.push(
    `<text x="20" y="26" fill="${escapeXml(theme.mutedFgHex)}" font-size="11" font-weight="600">${escapeXml(diagram.category ? `${diagram.category} · ${diagram.name}` : diagram.name)}</text>`,
  );

  // Layer 1: Groups
  for (const g of diagram.groups) {
    const gx = g.x + ox;
    const gy = g.y + oy;
    const accent = g.color || primaryHex;
    const borderStyle = resolveGroupBorderStyle(g);
    const dashAttr = borderStyle === "dashed" ? ` stroke-dasharray="8 5"` : "";
    const memberCount = diagram.nodes.filter((n) => n.groupId === g.id).length;
    const headerH = g.subtitle?.trim() ? 46 : 32;
    const cid = sanitizeId(g.id);

    parts.push(`<g clip-path="url(#gclip-${cid})">`);
    parts.push(
      `<rect x="${gx}" y="${gy}" width="${g.width}" height="${g.height}" rx="16" fill="${hexToRgba(accent, isDark ? 0.07 : 0.05)}" stroke="${hexToRgba(accent, 0.55)}" stroke-width="2"${dashAttr}/>`,
      `<rect x="${gx}" y="${gy}" width="${g.width}" height="${headerH}" fill="${hexToRgba(accent, isDark ? 0.16 : 0.12)}"/>`,
    );
    const titleChars = Math.max(8, Math.floor((g.width - 64) / 7.2));
    parts.push(
      `<text x="${gx + 12}" y="${gy + 20}" fill="${escapeXml(theme.fgHex)}" font-size="12" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${escapeXml(truncateText(g.title, titleChars))}</text>`,
      `<text x="${gx + g.width - 14}" y="${gy + 20}" text-anchor="end" fill="${escapeXml(theme.mutedFgHex)}" font-size="10">${memberCount}</text>`,
    );
    if (g.subtitle?.trim()) {
      const subChars = Math.max(10, Math.floor((g.width - 28) / 6));
      parts.push(
        `<text x="${gx + 12}" y="${gy + 37}" fill="${escapeXml(theme.mutedFgHex)}" font-size="9.5">${escapeXml(truncateText(g.subtitle.trim(), subChars))}</text>`,
      );
    }
    parts.push(`</g>`);
  }

  // Layer 2: Edges
  parts.push(`<g transform="translate(${ox},${oy})">`);
  for (const e of unifiedEdges) {
    const geom = geomMap.get(e.id);
    if (!geom) continue;
    const sid = sanitizeId(e.color);
    const dashAttr = e.style === "dashed" ? ` stroke-dasharray="${e.isAuto ? "6 5" : "8 5"}"` : "";
    const markerEnd =
      e.direction === "forward" || e.direction === "both"
        ? ` marker-end="url(#end-${sid})"`
        : "";
    const markerStart =
      e.direction === "both" ? ` marker-start="url(#start-${sid})"` : "";
    parts.push(
      `<path d="${geom.d}" fill="none" stroke="${escapeXml(e.color)}" stroke-width="${e.isAuto ? 1.6 : 1.9}" stroke-opacity="${hideLabels ? 0.52 : 0.88}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}${markerEnd}${markerStart}/>`,
    );
    if (!hideLabels && e.label) {
      const lbl = truncateText(e.label, 24);
      const pillW = Math.max(28, lbl.length * 6.2 + 12);
      parts.push(
        `<rect x="${geom.midX - pillW / 2}" y="${geom.midY - 8.5}" width="${pillW}" height="17" rx="8.5" fill="${escapeXml(theme.cardHex)}" stroke="${escapeXml(e.isAuto ? hexToRgba(e.color, 0.5) : theme.borderHex)}" stroke-width="1"/>`,
        `<text x="${geom.midX}" y="${geom.midY + 3.5}" text-anchor="middle" fill="${escapeXml(e.isAuto ? e.color : theme.fgHex)}" font-size="9.5">${escapeXml(lbl)}</text>`,
      );
    }
  }
  parts.push(`</g>`);

  // Layer 3: Nodes
  for (const n of diagram.nodes) {
    const nx = n.x + ox;
    const ny = n.y + oy;
    const accent = getNodeAccentColor(n);
    const isExt = isExternalNode(n);
    const host = n.kind === "machine" && n.hostId ? hostById.get(n.hostId) : null;
    const title = truncateText(host?.alias || n.label, 23);
    const borderCol = isExt
      ? dangerHex
      : n.env === "staging"
        ? warningHex
        : n.env === "test"
          ? "#0ea5e9"
          : theme.borderHex;
    const dashAttr = isExt ? ` stroke-dasharray="5 3"` : "";
    const fillCol = isExt ? extBg : theme.cardHex;

    parts.push(
      `<g>`,
      `<rect x="${nx}" y="${ny}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="12" fill="${escapeXml(fillCol)}" stroke="${escapeXml(borderCol)}" stroke-width="1.5"${dashAttr}/>`,
      `<rect x="${nx + 0.75}" y="${ny + 0.75}" width="4.5" height="${NODE_HEIGHT - 1.5}" rx="2" fill="${escapeXml(accent)}"/>`,
      `<text x="${nx + 13}" y="${ny + 22}" fill="${escapeXml(theme.fgHex)}" font-size="11.5" font-weight="700">${escapeXml(title)}</text>`,
    );

    const row2Parts: string[] = [];
    if (n.runtime) row2Parts.push(n.runtime.toUpperCase());
    if (n.env && n.env !== "prod") row2Parts.push(n.env.toUpperCase());
    if (n.ports?.length) {
      const shown = n.ports.slice(0, 2).map((p) => `:${p}`).join(" ");
      const extra = n.ports.length > 2 ? ` +${n.ports.length - 2}` : "";
      row2Parts.push(`${shown}${extra}`);
    }
    const row2Text =
      row2Parts.length > 0
        ? row2Parts.join(" · ")
        : host
          ? `${host.user}@${host.hostname}:${host.port}`
          : n.subtitle || n.role || "";
    if (row2Text) {
      parts.push(
        `<rect x="${nx + 12}" y="${ny + 30}" width="${Math.min(NODE_WIDTH - 22, Math.max(24, row2Text.length * 5.8 + 10))}" height="16" rx="4" fill="${escapeXml(chipBg)}"/>`,
        `<text x="${nx + 17}" y="${ny + 41}" fill="${escapeXml(n.env === "staging" ? warningHex : isExt ? dangerHex : primaryHex)}" font-size="9">${escapeXml(truncateText(row2Text, 30))}</text>`,
      );
    }

    const row3Text = isExt
      ? `⚠ ${(n.note?.split("\n")[0] || n.subtitle || "External — chưa có thông tin").trim()}`
      : n.domains?.length
        ? `${n.domains[0]}${n.domains.length > 1 ? ` +${n.domains.length - 1}` : ""}`
        : host
          ? host.group
          : n.subtitle || "";
    if (row3Text) {
      parts.push(
        `<text x="${nx + 13}" y="${ny + 62}" fill="${escapeXml(isExt ? dangerHex : theme.mutedFgHex)}" font-size="9.5">${escapeXml(truncateText(row3Text, 30))}</text>`,
      );
    }

    parts.push(`</g>`);
  }

  parts.push(`</svg>`);
  return { svg: parts.join("\n"), width, height };
}

export async function svgToPngBase64(
  svgString: string,
  width: number,
  height: number,
): Promise<string> {
  const maxDim = 6144;
  const baseScale = 2;
  const fitScale = Math.min(
    baseScale,
    maxDim / Math.max(1, width),
    maxDim / Math.max(1, height),
  );
  const scale = Math.max(0.5, fitScale);
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to rasterize SVG image"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL("image/png");
    const commaIdx = dataUrl.indexOf(",");
    if (commaIdx < 0) throw new Error("Invalid PNG data URL");
    return dataUrl.slice(commaIdx + 1);
  } finally {
    URL.revokeObjectURL(url);
  }
}
