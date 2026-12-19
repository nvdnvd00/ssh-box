export interface ChangelogBullet {
  text: string;
  children: string[];
}

export interface ChangelogSection {
  heading: string;
  items: ChangelogBullet[];
}

export interface ChangelogRelease {
  version: string;
  title: string;
  date?: string;
  sections: ChangelogSection[];
  source: "bundled" | "remote";
}

export interface PendingUpdateMeta {
  version: string;
  previousVersion?: string;
  date?: string;
  body?: string;
}

export interface UpgradeChangelogResolution {
  shouldShow: boolean;
  releases: ChangelogRelease[];
  previousVersion?: string;
  currentVersion: string;
}

export const LAST_SEEN_VERSION_STORAGE_KEY = "ssh-box:last-seen-version";
export const PENDING_UPDATE_META_STORAGE_KEY = "ssh-box:pending-update-meta";

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, "").split("+")[0].trim();
}

function parseVersionParts(raw: string): {
  core: number[];
  prerelease: string | null;
} {
  const normalized = normalizeVersion(raw);
  const hyphenIdx = normalized.indexOf("-");
  const coreStr = hyphenIdx >= 0 ? normalized.slice(0, hyphenIdx) : normalized;
  const prerelease = hyphenIdx >= 0 ? normalized.slice(hyphenIdx + 1) : null;
  const core = coreStr
    .split(".")
    .map((seg) => {
      const m = seg.match(/^\d+/);
      return m ? Number.parseInt(m[0], 10) : 0;
    });
  return { core: core.length > 0 ? core : [0], prerelease };
}

function comparePrerelease(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const partsA = a.split(".");
  const partsB = b.split(".");
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const segA = partsA[i];
    const segB = partsB[i];
    if (segA === undefined) return -1;
    if (segB === undefined) return 1;
    const isNumA = /^\d+$/.test(segA);
    const isNumB = /^\d+$/.test(segB);
    if (isNumA && isNumB) {
      const numA = Number.parseInt(segA, 10);
      const numB = Number.parseInt(segB, 10);
      if (numA !== numB) return numA < numB ? -1 : 1;
    } else if (isNumA !== isNumB) {
      return isNumA ? -1 : 1;
    } else if (segA !== segB) {
      return segA < segB ? -1 : 1;
    }
  }
  return 0;
}

export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  const len = Math.max(pa.core.length, pb.core.length);
  for (let i = 0; i < len; i++) {
    const va = pa.core[i] ?? 0;
    const vb = pb.core[i] ?? 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  const preCmp = comparePrerelease(pa.prerelease, pb.prerelease);
  if (preCmp === 0) return 0;
  return preCmp < 0 ? -1 : 1;
}

export function parseMarkdownSections(markdownBody: string): ChangelogSection[] {
  const sections: ChangelogSection[] = [];
  let current: ChangelogSection | null = null;

  const ensureSection = (heading = ""): ChangelogSection => {
    if (!current || (heading && current.heading !== heading)) {
      current = { heading, items: [] };
      sections.push(current);
    }
    return current;
  };

  for (const rawLine of markdownBody.replace(/\r\n/g, "\n").split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed === "---") continue;

    const headingMatch = trimmed.match(/^#{2,4}\s+(.+)$/);
    if (headingMatch) {
      const nextHeading = headingMatch[1].trim();
      current = { heading: nextHeading, items: [] };
      sections.push(current);
      continue;
    }

    const bulletMatch = rawLine.match(/^(\s*)[-*]\s+(.+)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1].length;
      const text = bulletMatch[2].trim();
      const target = ensureSection(current?.heading ?? "");
      if (indent >= 2 && target.items.length > 0) {
        target.items[target.items.length - 1].children.push(text);
      } else {
        target.items.push({ text, children: [] });
      }
      continue;
    }

    const target = ensureSection(current?.heading ?? "");
    target.items.push({ text: trimmed, children: [] });
  }

  return sections.filter((s) => s.items.length > 0);
}

export function parseChangelogMarkdown(raw: string): ChangelogRelease[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const releases: ChangelogRelease[] = [];

  let activeHeader: {
    version: string;
    title: string;
    date?: string;
  } | null = null;
  let bodyLines: string[] = [];

  const flush = () => {
    if (!activeHeader) return;
    const sections = parseMarkdownSections(bodyLines.join("\n"));
    releases.push({
      version: activeHeader.version,
      title: activeHeader.title,
      date: activeHeader.date,
      sections,
      source: "bundled",
    });
    activeHeader = null;
    bodyLines = [];
  };

  for (const line of lines) {
    const headerMatch = line.match(/^##\s+(.+)$/);
    if (headerMatch) {
      flush();
      const headerText = headerMatch[1].trim();
      const bracketMatch = headerText.match(/^\[([^\]]+)\](?:\s*[-–—]\s*(.+))?(.*)$/);
      if (bracketMatch) {
        const version = normalizeVersion(bracketMatch[1]);
        const rest = (bracketMatch[2] ?? "").trim();
        const extra = (bracketMatch[3] ?? "").trim();
        const isDate = /^\d{4}-\d{2}-\d{2}$/.test(rest);
        activeHeader = {
          version,
          title: extra ? `${version} ${extra}` : headerText.replace(/^\[([^\]]+)\]\s*[-–—]\s*\d{4}-\d{2}-\d{2}$/, "$1").trim(),
          date: isDate ? rest : undefined,
        };
      } else {
        const plainMatch = headerText.match(/^v?(\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?)(?:\s*[-–—]\s*(\d{4}-\d{2}-\d{2}))?(.*)$/);
        if (plainMatch) {
          activeHeader = {
            version: normalizeVersion(plainMatch[1]),
            title: plainMatch[3]?.trim() ? `${plainMatch[1]} ${plainMatch[3].trim()}` : plainMatch[1],
            date: plainMatch[2],
          };
        } else {
          activeHeader = {
            version: headerText,
            title: headerText,
          };
        }
      }
      continue;
    }

    if (activeHeader) {
      bodyLines.push(line);
    }
  }
  flush();

  return releases;
}

export function resolveUpgradeChangelog(params: {
  currentVersion: string;
  lastSeenVersion: string;
  isExistingInstall: boolean;
  bundledReleases: ChangelogRelease[];
  pendingUpdateMeta: PendingUpdateMeta | null;
}): UpgradeChangelogResolution {
  const curr = normalizeVersion(params.currentVersion);
  const prev = normalizeVersion(params.lastSeenVersion);
  const pendingMeta = params.pendingUpdateMeta;
  const pendingVersion = pendingMeta ? normalizeVersion(pendingMeta.version) : "";
  const matchedPendingMeta =
    pendingMeta && pendingVersion === curr ? pendingMeta : null;

  if (!curr) {
    return { shouldShow: false, releases: [], currentVersion: "" };
  }

  // Brand-new install: never show upgrade popup.
  if (!prev && !params.isExistingInstall && !matchedPendingMeta) {
    return { shouldShow: false, releases: [], currentVersion: curr };
  }

  // Same version or downgrade (e.g., dev build): do not show.
  if (prev && compareVersions(curr, prev) <= 0) {
    return {
      shouldShow: false,
      releases: [],
      previousVersion: prev,
      currentVersion: curr,
    };
  }

  const fromVersion =
    prev ||
    normalizeVersion(matchedPendingMeta?.previousVersion ?? "") ||
    undefined;

  const isSemver = (v: string) => /^\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?$/.test(v);

  let releases: ChangelogRelease[];
  if (fromVersion && isSemver(fromVersion) && isSemver(curr)) {
    releases = params.bundledReleases.filter(
      (entry) =>
        isSemver(entry.version) &&
        compareVersions(entry.version, fromVersion) > 0 &&
        compareVersions(entry.version, curr) <= 0,
    );
  } else {
    releases = params.bundledReleases.filter(
      (entry) => normalizeVersion(entry.version) === curr,
    );
    if (releases.length === 0) {
      releases = params.bundledReleases.slice(0, 1);
    }
  }

  const hasExactCurrent = releases.some(
    (entry) => normalizeVersion(entry.version) === curr,
  );
  if (!hasExactCurrent && matchedPendingMeta?.body?.trim()) {
    const remoteSections = parseMarkdownSections(matchedPendingMeta.body);
    if (remoteSections.length > 0) {
      releases = [
        {
          version: curr,
          title: curr,
          date: matchedPendingMeta.date
            ? matchedPendingMeta.date.slice(0, 10)
            : undefined,
          sections: remoteSections,
          source: "remote",
        },
        ...releases,
      ];
    }
  }

  if (releases.length === 0) {
    releases = params.bundledReleases.slice(0, 1);
  }

  return {
    shouldShow: releases.length > 0,
    releases,
    previousVersion: fromVersion,
    currentVersion: curr,
  };
}

export function loadLastSeenVersion(): string {
  try {
    if (typeof localStorage === "undefined") return "";
    return normalizeVersion(localStorage.getItem(LAST_SEEN_VERSION_STORAGE_KEY) ?? "");
  } catch {
    return "";
  }
}

export function saveLastSeenVersion(version: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    const normalized = normalizeVersion(version);
    if (!normalized) return;
    localStorage.setItem(LAST_SEEN_VERSION_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage errors
  }
}

export function loadPendingUpdateMeta(): PendingUpdateMeta | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(PENDING_UPDATE_META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingUpdateMeta>;
    if (!parsed || typeof parsed.version !== "string" || !parsed.version.trim()) {
      return null;
    }
    return {
      version: normalizeVersion(parsed.version),
      previousVersion:
        typeof parsed.previousVersion === "string"
          ? normalizeVersion(parsed.previousVersion)
          : undefined,
      date: typeof parsed.date === "string" ? parsed.date : undefined,
      body: typeof parsed.body === "string" ? parsed.body : undefined,
    };
  } catch {
    return null;
  }
}

export function savePendingUpdateMeta(meta: PendingUpdateMeta): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(
      PENDING_UPDATE_META_STORAGE_KEY,
      JSON.stringify({
        version: normalizeVersion(meta.version),
        previousVersion: meta.previousVersion
          ? normalizeVersion(meta.previousVersion)
          : undefined,
        date: meta.date,
        body: meta.body,
      }),
    );
  } catch {
    // Ignore storage errors
  }
}

export function clearPendingUpdateMeta(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(PENDING_UPDATE_META_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
