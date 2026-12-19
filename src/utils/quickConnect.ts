import type { HostEntry } from "../types.ts";

export interface QuickConnectTarget {
  user: string;
  hostname: string;
  port: number;
  display: string;
}

const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const DOMAIN_RE =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const SIMPLE_HOST_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?$/;
const USER_RE = /^[^\s@:]+$/;

function parseValidPort(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const num = Number.parseInt(raw, 10);
  if (!Number.isInteger(num) || num < 1 || num > 65535) return null;
  return num;
}

function isValidIpv4(host: string): boolean {
  if (!IPV4_RE.test(host)) return false;
  return host.split(".").every((part) => {
    const n = Number.parseInt(part, 10);
    return n >= 0 && n <= 255;
  });
}

function isValidHostOrIp(host: string, allowSingleLabel: boolean): boolean {
  if (!host || /\s/.test(host)) return false;
  if (host.includes(":")) {
    // IPv6 literal (already stripped of brackets)
    return /^[0-9a-fA-F:]+$/.test(host) && host.includes(":");
  }
  if (isValidIpv4(host)) return true;
  if (DOMAIN_RE.test(host)) return true;
  return allowSingleLabel && SIMPLE_HOST_RE.test(host);
}

function splitEndpoint(
  endpoint: string,
  allowSingleLabel: boolean,
): { user?: string; hostname: string; port?: number } | null {
  let rest = endpoint.trim();
  if (!rest || /\s/.test(rest)) return null;

  let user: string | undefined;
  const atIdx = rest.lastIndexOf("@");
  if (atIdx !== -1) {
    user = rest.slice(0, atIdx);
    rest = rest.slice(atIdx + 1);
    if (!USER_RE.test(user) || !rest) return null;
  }

  let hostname = rest;
  let port: number | undefined;

  if (rest.startsWith("[")) {
    const closeIdx = rest.indexOf("]");
    if (closeIdx === -1) return null;
    hostname = rest.slice(1, closeIdx);
    const tail = rest.slice(closeIdx + 1);
    if (tail) {
      if (!tail.startsWith(":")) return null;
      const parsed = parseValidPort(tail.slice(1));
      if (parsed === null) return null;
      port = parsed;
    }
  } else {
    const colonIdx = rest.lastIndexOf(":");
    if (colonIdx !== -1) {
      // Distinguish host:port from unbracketed IPv6
      const maybePort = rest.slice(colonIdx + 1);
      const before = rest.slice(0, colonIdx);
      if (!before.includes(":")) {
        const parsed = parseValidPort(maybePort);
        if (parsed === null) return null;
        hostname = before;
        port = parsed;
      }
    }
  }

  const effectiveAllowSingle =
    allowSingleLabel || user !== undefined || port !== undefined;
  if (!isValidHostOrIp(hostname, effectiveAllowSingle)) {
    return null;
  }

  return { user, hostname, port };
}

function formatTarget(
  user: string,
  hostname: string,
  port: number,
): QuickConnectTarget {
  const hostDisplay = hostname.includes(":") ? `[${hostname}]` : hostname;
  return {
    user,
    hostname,
    port,
    display: `${user}@${hostDisplay}${port !== 22 ? `:${port}` : ""}`,
  };
}

export function parseQuickConnectInput(raw: string): QuickConnectTarget | null {
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\t\0]/.test(trimmed)) return null;

  // 1. Handle full `ssh ...` command syntax
  if (/^ssh\s+/i.test(trimmed)) {
    const tokens = trimmed.split(/\s+/).slice(1);
    let userFlag: string | undefined;
    let portFlag: number | undefined;
    let targetToken: string | undefined;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok === "-p") {
        const next = tokens[++i];
        const parsed = next ? parseValidPort(next) : null;
        if (parsed === null) return null;
        portFlag = parsed;
      } else if (tok.startsWith("-p") && tok.length > 2) {
        const parsed = parseValidPort(tok.slice(2));
        if (parsed === null) return null;
        portFlag = parsed;
      } else if (tok === "-l") {
        const next = tokens[++i];
        if (!next || !USER_RE.test(next)) return null;
        userFlag = next;
      } else if (tok.startsWith("-l") && tok.length > 2) {
        const val = tok.slice(2);
        if (!USER_RE.test(val)) return null;
        userFlag = val;
      } else if (tok === "-i" || tok === "-J" || tok === "-o" || tok === "-F") {
        // Skip option value for common ssh flags
        i++;
      } else if (tok.startsWith("-")) {
        // Ignore boolean flags like -A, -X, -v, -N
        continue;
      } else if (!targetToken) {
        targetToken = tok;
      }
    }

    if (!targetToken) return null;
    const parsed = splitEndpoint(targetToken, true);
    if (!parsed) return null;

    const user = parsed.user ?? userFlag ?? "root";
    const port = portFlag ?? parsed.port ?? 22;
    return formatTarget(user, parsed.hostname, port);
  }

  // 2. Direct `user@host[:port]`, `host:port`, `[ipv6]:port`, IPv4, or dotted domain
  if (/\s/.test(trimmed)) return null;
  const parsed = splitEndpoint(trimmed, false);
  if (!parsed) return null;

  return formatTarget(parsed.user ?? "root", parsed.hostname, parsed.port ?? 22);
}

export function buildQuickConnectHost(target: QuickConnectTarget): HostEntry {
  const uid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id: `quick:${uid}`,
    alias: target.hostname,
    hostname: target.hostname,
    user: target.user,
    port: target.port,
    group: "Quick Connect",
    source: "custom",
    authMethod: "passwordOrKey",
    showStatus: false,
    defaultSftpPath: "/",
  };
}
