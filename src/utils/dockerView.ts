import type { DockerContainerItem, DockerImageItem } from "../types.ts";

export type DockerContainerStateFilter = "all" | "running" | "stopped" | "paused";

export interface DockerContainerFilterOptions {
  query?: string;
  stateFilter?: DockerContainerStateFilter;
  composeProjectFilter?: string | null;
}

export interface DockerComposeGroup {
  key: string;
  label: string;
  isCompose: boolean;
  containers: DockerContainerItem[];
}

export function parseDockerPercent(raw: string): number {
  const cleaned = (raw || "").replace(/[^0-9.]/g, "");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
}

export function parseDockerPortsList(portsRaw: string): string[] {
  if (!portsRaw) return [];
  return portsRaw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
}

export function filterDockerContainers(
  containers: DockerContainerItem[],
  options: DockerContainerFilterOptions,
): DockerContainerItem[] {
  const stateFilter = options.stateFilter ?? "all";
  const composeProjectFilter = options.composeProjectFilter?.trim() || null;
  const q = (options.query ?? "").trim().toLowerCase();

  return containers.filter((c) => {
    if (stateFilter === "running" && c.state !== "running") return false;
    if (stateFilter === "paused" && c.state !== "paused") return false;
    if (
      stateFilter === "stopped" &&
      (c.state === "running" || c.state === "paused")
    ) {
      return false;
    }
    if (
      composeProjectFilter &&
      (c.composeProject || "").trim() !== composeProjectFilter
    ) {
      return false;
    }
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.image.toLowerCase().includes(q) ||
      (c.ports || "").toLowerCase().includes(q) ||
      (c.composeProject || "").toLowerCase().includes(q) ||
      (c.composeService || "").toLowerCase().includes(q) ||
      c.id.toLowerCase().includes(q)
    );
  });
}

export function groupContainersByCompose(
  containers: DockerContainerItem[],
): DockerComposeGroup[] {
  const composeMap = new Map<string, DockerContainerItem[]>();
  const standalone: DockerContainerItem[] = [];

  for (const c of containers) {
    const project = (c.composeProject || "").trim();
    if (project) {
      const bucket = composeMap.get(project);
      if (bucket) bucket.push(c);
      else composeMap.set(project, [c]);
    } else {
      standalone.push(c);
    }
  }

  const groups: DockerComposeGroup[] = Array.from(composeMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([project, items]) => ({
      key: `compose:${project}`,
      label: project,
      isCompose: true,
      containers: items,
    }));

  if (standalone.length > 0) {
    groups.push({
      key: "standalone",
      label: "Standalone",
      isCompose: false,
      containers: standalone,
    });
  }

  return groups;
}

export function computeUsedImageRefs(
  containers: DockerContainerItem[],
): Set<string> {
  const refs = new Set<string>();
  for (const c of containers) {
    const raw = (c.image || "").trim();
    if (!raw) continue;
    refs.add(raw);
    if (!raw.startsWith("sha256:") && !raw.includes(":")) {
      refs.add(`${raw}:latest`);
    }
  }
  return refs;
}

export function isDockerImageInUse(
  image: DockerImageItem,
  usedRefs: Set<string>,
): boolean {
  const repo = (image.repository || "").trim();
  const tag = (image.tag || "").trim();
  if (repo && repo !== "<none>") {
    if (tag && tag !== "<none>" && usedRefs.has(`${repo}:${tag}`)) return true;
    if ((!tag || tag === "latest") && usedRefs.has(repo)) return true;
  }

  const imgId = (image.id || "").trim();
  if (!imgId) return false;
  const imgHex = imgId.replace(/^sha256:/i, "");
  for (const ref of usedRefs) {
    if (ref === imgId) return true;
    const refHex = ref.replace(/^sha256:/i, "");
    if (
      refHex.length >= 12 &&
      imgHex.length >= 12 &&
      (imgHex.startsWith(refHex) || refHex.startsWith(imgHex))
    ) {
      return true;
    }
  }
  return false;
}

const SENSITIVE_ENV_PATTERNS = [
  "PASS",
  "SECRET",
  "TOKEN",
  "KEY",
  "AUTH",
  "CREDENTIAL",
  "PRIVATE",
  "DATABASE_URL",
  "DSN",
  "COOKIE",
  "SESSION",
  "CERT",
  "JWT",
  "APIKEY",
];

export function isSensitiveEnvKey(key: string): boolean {
  const upper = (key || "").toUpperCase();
  if (!upper) return false;
  return SENSITIVE_ENV_PATTERNS.some((pat) => upper.includes(pat));
}
