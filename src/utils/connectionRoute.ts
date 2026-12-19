import type { ConnectionProxyProfile, HostEntry } from "../types.ts";
import type { AppLanguage } from "../themes.ts";

export interface ConnectionRoute {
  hops: string[];
  proxyType: "socks5" | "httpConnect" | null;
  proxyName: string | null;
  hasCycle: boolean;
  cyclePath: string[];
  isDirect: boolean;
}

const MAX_DEPTH = 8;

function findHostByToken(token: string, allHosts: HostEntry[]): HostEntry | undefined {
  return allHosts.find((h) => h.id === token || h.alias === token);
}

export function resolveConnectionRoute(
  host: HostEntry,
  allHosts: HostEntry[],
  proxyProfiles: ConnectionProxyProfile[],
): ConnectionRoute {
  const hops: string[] = [];
  const cyclePath: string[] = [];
  let hasCycle = false;

  const visiting = new Set<string>();
  const pathStack: string[] = [];
  if (host.id) visiting.add(host.id);
  if (host.alias) visiting.add(host.alias);
  pathStack.push(host.alias || host.hostname || host.id);

  let effectiveProxyId = host.proxyProfileId?.trim() || "";

  const walk = (current: HostEntry, depth: number) => {
    if (hasCycle || depth >= MAX_DEPTH) return;
    const rawJump = current.jumpHostId?.trim();
    if (!rawJump || rawJump.toLowerCase() === "none") return;

    const tokens = rawJump
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.toLowerCase() !== "none");

    for (const token of tokens) {
      if (hasCycle) return;
      const matched = findHostByToken(token, allHosts);
      const label = matched ? matched.alias || matched.hostname : token;
      const idKey = matched?.id ?? `jump:${token}`;
      const aliasKey = matched?.alias ?? "";

      const hitsCycle =
        visiting.has(idKey) ||
        (aliasKey.length > 0 &&
          idKey.startsWith("sshcfg:") &&
          visiting.has(aliasKey));

      if (hitsCycle) {
        hasCycle = true;
        cyclePath.push(...pathStack, label);
        return;
      }

      if (matched) {
        visiting.add(idKey);
        const addedAlias = aliasKey.length > 0 && !visiting.has(aliasKey);
        if (addedAlias) visiting.add(aliasKey);
        pathStack.push(label);
        walk(matched, depth + 1);
        if (!effectiveProxyId && matched.proxyProfileId?.trim()) {
          effectiveProxyId = matched.proxyProfileId.trim();
        }
        pathStack.pop();
        visiting.delete(idKey);
        if (addedAlias) visiting.delete(aliasKey);
      }

      hops.push(label);
    }
  };

  walk(host, 0);

  const proxy = effectiveProxyId
    ? proxyProfiles.find((p) => p.id === effectiveProxyId)
    : undefined;
  const proxyType = proxy ? proxy.proxyType : null;
  const proxyName = proxy ? proxy.name : null;

  return {
    hops,
    proxyType,
    proxyName,
    hasCycle,
    cyclePath,
    isDirect: !hasCycle && hops.length === 0 && !proxyType,
  };
}

export function formatRouteBadge(
  route: ConnectionRoute,
  lang: AppLanguage = "vi",
): string {
  if (route.hasCycle) {
    return lang === "vi" ? "Lỗi vòng lặp jump" : "Jump cycle";
  }
  const parts: string[] = [];
  if (route.proxyType) {
    parts.push(route.proxyType === "socks5" ? "SOCKS5" : "HTTP");
  }
  if (route.hops.length > 0) {
    if (route.hops.length <= 2) {
      parts.push(...route.hops);
    } else {
      parts.push(route.hops[0], `+${route.hops.length - 1}`);
    }
  }
  if (parts.length === 0) return "";
  return `via ${parts.join(" → ")}`;
}

export function formatRouteTooltip(
  route: ConnectionRoute,
  lang: AppLanguage = "vi",
): string {
  if (route.hasCycle) {
    const chain = route.cyclePath.join(" → ");
    return lang === "vi"
      ? `Phát hiện vòng lặp Jump Host: ${chain}`
      : `Jump host cycle detected: ${chain}`;
  }
  const parts: string[] = [];
  if (route.proxyType) {
    const typeLabel = route.proxyType === "socks5" ? "SOCKS5" : "HTTP CONNECT";
    parts.push(route.proxyName ? `${route.proxyName} (${typeLabel})` : typeLabel);
  }
  if (route.hops.length > 0) {
    parts.push(...route.hops);
  }
  if (parts.length === 0) {
    return lang === "vi" ? "Kết nối trực tiếp" : "Direct connection";
  }
  return lang === "vi"
    ? `Lộ trình: ${parts.join(" → ")}`
    : `Route: ${parts.join(" → ")}`;
}
