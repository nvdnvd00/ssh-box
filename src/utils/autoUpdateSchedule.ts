import { compareVersions, normalizeVersion } from "./changelog.ts";

export const UPDATE_POLL_INTERVAL_MS = 30 * 60 * 1000;
export const UPDATE_FOCUS_COOLDOWN_MS = 5 * 60 * 1000;

export type UpdateCheckReason =
  | "startup"
  | "periodic"
  | "focus"
  | "online"
  | "manual";

export type UpdateCheckResult = "upToDate" | "ready" | "skipped" | "error";

export type AutoUpdateUiState =
  | { status: "idle" }
  | { status: "downloading"; version: string; progressPercent: number | null }
  | { status: "installing"; version: string }
  | { status: "readyToRestart"; version: string; installedOnDisk: boolean };

export function shouldRunUpdateCheck(params: {
  reason: UpdateCheckReason;
  now: number;
  lastCheckedAt: number;
  inFlight: boolean;
  isInstalling: boolean;
}): boolean {
  if (params.inFlight || params.isInstalling) {
    return false;
  }
  if (params.reason === "manual" || params.reason === "startup") {
    return true;
  }
  if (params.lastCheckedAt === 0) {
    return true;
  }
  const elapsed = params.now - params.lastCheckedAt;
  if (params.reason === "focus" || params.reason === "online") {
    return elapsed >= UPDATE_FOCUS_COOLDOWN_MS;
  }
  return elapsed >= UPDATE_POLL_INTERVAL_MS - 1000;
}

export function shouldDownloadUpdate(params: {
  incomingVersion: string;
  readyVersion: string;
}): boolean {
  const incoming = normalizeVersion(params.incomingVersion);
  const ready = normalizeVersion(params.readyVersion);
  if (!incoming) return false;
  if (!ready) return true;
  return compareVersions(incoming, ready) > 0;
}

export function shouldAutoRelaunchImmediately(params: {
  reason: UpdateCheckReason;
  openTabsCount: number;
}): boolean {
  return params.reason === "startup" && params.openTabsCount === 0;
}
