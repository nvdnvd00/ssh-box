export const MAX_AUTO_RECONNECT_ATTEMPTS = 8;

export function computeReconnectDelaySecs(attempt: number): number {
  if (attempt <= 1) return 2;
  if (attempt === 2) return 4;
  if (attempt === 3) return 8;
  if (attempt === 4) return 16;
  return 30;
}

export function shouldAutoReconnect(
  reason?: string | null,
  exitStatus?: number | null,
): boolean {
  if (exitStatus === 0) return false;
  const text = (reason ?? "").toLowerCase();
  if (!text) return true;
  if (text.includes("authentication failed")) return false;
  if (text.includes("identification has changed")) return false;
  if (text.includes("jump host cycle detected")) return false;
  if (text.includes("not found")) return false;
  return true;
}
