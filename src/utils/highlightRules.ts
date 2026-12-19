export type HighlightColorToken =
  | "danger"
  | "warning"
  | "success"
  | "info"
  | "accent"
  | "purple";

export interface KeywordHighlightRule {
  id: string;
  pattern: string;
  color: HighlightColorToken;
  isRegex: boolean;
  caseSensitive: boolean;
  enabled: boolean;
}

export interface CompiledHighlightRule {
  rule: KeywordHighlightRule;
  regex: RegExp | null;
  error: string | null;
}

export interface HighlightSpan {
  start: number;
  end: number;
  color: HighlightColorToken;
  ruleId: string;
}

export interface RenderHighlightSegment {
  text: string;
  kind: "plain" | "rule" | "search";
  color?: HighlightColorToken;
}

const VALID_COLORS = new Set<HighlightColorToken>([
  "danger",
  "warning",
  "success",
  "info",
  "accent",
  "purple",
]);

export const DEFAULT_HIGHLIGHT_RULES: KeywordHighlightRule[] = [
  {
    id: "hl-error",
    pattern: "ERROR",
    color: "danger",
    isRegex: false,
    caseSensitive: false,
    enabled: true,
  },
  {
    id: "hl-fatal",
    pattern: "FATAL",
    color: "danger",
    isRegex: false,
    caseSensitive: false,
    enabled: true,
  },
  {
    id: "hl-warn",
    pattern: "WARN",
    color: "warning",
    isRegex: false,
    caseSensitive: false,
    enabled: true,
  },
  {
    id: "hl-prod",
    pattern: "PROD",
    color: "purple",
    isRegex: false,
    caseSensitive: true,
    enabled: true,
  },
];

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function sanitizeHighlightRules(raw: unknown): KeywordHighlightRule[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_HIGHLIGHT_RULES.map((r) => ({ ...r }));
  }
  const out: KeywordHighlightRule[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<KeywordHighlightRule>;
    if (typeof obj.pattern !== "string") continue;
    const idRaw = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `hl-${i}`;
    const id = seenIds.has(idRaw) ? `${idRaw}-${i}` : idRaw;
    seenIds.add(id);
    const color: HighlightColorToken =
      typeof obj.color === "string" && VALID_COLORS.has(obj.color as HighlightColorToken)
        ? (obj.color as HighlightColorToken)
        : "warning";
    out.push({
      id,
      pattern: obj.pattern,
      color,
      isRegex: Boolean(obj.isRegex),
      caseSensitive: Boolean(obj.caseSensitive),
      enabled: typeof obj.enabled === "boolean" ? obj.enabled : true,
    });
  }
  return out;
}

export function compileHighlightRules(
  rules: KeywordHighlightRule[],
): CompiledHighlightRule[] {
  return rules.map((rule) => {
    const trimmed = rule.pattern.trim();
    if (!trimmed) {
      return { rule, regex: null, error: null };
    }
    const source = rule.isRegex ? trimmed : escapeRegex(trimmed);
    const flags = rule.caseSensitive ? "g" : "gi";
    try {
      const regex = new RegExp(source, flags);
      return { rule, regex, error: null };
    } catch (err) {
      return {
        rule,
        regex: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });
}

export function findHighlightSpans(
  line: string,
  compiled: CompiledHighlightRule[],
): HighlightSpan[] {
  if (!line || compiled.length === 0) return [];
  const rawSpans: HighlightSpan[] = [];

  for (const entry of compiled) {
    if (!entry.rule.enabled || !entry.regex) continue;
    const re = new RegExp(entry.regex.source, entry.regex.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      const matchLen = m[0].length;
      if (matchLen === 0) {
        re.lastIndex += 1;
        if (re.lastIndex > line.length) break;
        continue;
      }
      rawSpans.push({
        start: m.index,
        end: m.index + matchLen,
        color: entry.rule.color,
        ruleId: entry.rule.id,
      });
    }
  }

  if (rawSpans.length === 0) return [];
  rawSpans.sort((a, b) => a.start - b.start || b.end - a.end);

  const nonOverlapping: HighlightSpan[] = [];
  let lastEnd = 0;
  for (const span of rawSpans) {
    if (span.start < lastEnd) continue;
    nonOverlapping.push(span);
    lastEnd = span.end;
  }
  return nonOverlapping;
}

export function splitLineWithHighlights(
  line: string,
  compiled: CompiledHighlightRule[],
  searchQuery = "",
): RenderHighlightSegment[] {
  if (!line) return [{ text: "", kind: "plain" }];

  type TaggedSpan = {
    start: number;
    end: number;
    kind: "rule" | "search";
    color?: HighlightColorToken;
    priority: number;
  };

  const candidates: TaggedSpan[] = [];
  const ruleSpans = findHighlightSpans(line, compiled);
  for (const s of ruleSpans) {
    candidates.push({
      start: s.start,
      end: s.end,
      kind: "rule",
      color: s.color,
      priority: 1,
    });
  }

  const q = searchQuery.trim();
  if (q.length > 0) {
    const lowerLine = line.toLowerCase();
    const lowerQ = q.toLowerCase();
    let idx = lowerLine.indexOf(lowerQ, 0);
    while (idx !== -1) {
      candidates.push({
        start: idx,
        end: idx + q.length,
        kind: "search",
        priority: 2, // search match wins visually over passive rule
      });
      idx = lowerLine.indexOf(lowerQ, idx + q.length);
    }
  }

  if (candidates.length === 0) {
    return [{ text: line, kind: "plain" }];
  }

  // Build resolved non-overlapping spans (higher priority wins overlaps)
  candidates.sort(
    (a, b) => b.priority - a.priority || a.start - b.start || b.end - a.end,
  );
  const chosen: TaggedSpan[] = [];
  for (const cand of candidates) {
    const overlaps = chosen.some(
      (c) => cand.start < c.end && cand.end > c.start,
    );
    if (!overlaps) {
      chosen.push(cand);
    }
  }
  chosen.sort((a, b) => a.start - b.start);

  const segments: RenderHighlightSegment[] = [];
  let cursor = 0;
  for (const s of chosen) {
    if (s.start > cursor) {
      segments.push({ text: line.slice(cursor, s.start), kind: "plain" });
    }
    segments.push({
      text: line.slice(s.start, s.end),
      kind: s.kind,
      color: s.color,
    });
    cursor = s.end;
  }
  if (cursor < line.length) {
    segments.push({ text: line.slice(cursor), kind: "plain" });
  }
  return segments;
}

export function getXtermHighlightColors(
  color: HighlightColorToken,
  mode: "dark" | "light",
): { bg: string; fg: string } {
  if (mode === "light") {
    switch (color) {
      case "danger":
        return { bg: "#fecaca", fg: "#7f1d1d" };
      case "warning":
        return { bg: "#fde68a", fg: "#78350f" };
      case "success":
        return { bg: "#a7f3d0", fg: "#064e3b" };
      case "info":
        return { bg: "#bae6fd", fg: "#0c4a6e" };
      case "purple":
        return { bg: "#ddd6fe", fg: "#4c1d95" };
      case "accent":
        return { bg: "#bbf7d0", fg: "#14532d" };
    }
  }
  switch (color) {
    case "danger":
      return { bg: "#7f1d1d", fg: "#fecaca" };
    case "warning":
      return { bg: "#78350f", fg: "#fef08a" };
    case "success":
      return { bg: "#064e3b", fg: "#a7f3d0" };
    case "info":
      return { bg: "#0c4a6e", fg: "#bae6fd" };
    case "purple":
      return { bg: "#4c1d95", fg: "#ede9fe" };
    case "accent":
      return { bg: "#134e4a", fg: "#99f6e4" };
  }
}
