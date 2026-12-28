// Self-check for in-app auto-update scheduler helpers. Run: node src/autoUpdateSchedule.check.ts
import {
  shouldAutoRelaunchImmediately,
  shouldDownloadUpdate,
  shouldRunUpdateCheck,
  UPDATE_FOCUS_COOLDOWN_MS,
  UPDATE_POLL_INTERVAL_MS,
} from "./utils/autoUpdateSchedule.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

const t0 = 1_000_000;

// 1. In-flight or installing blocks all checks including manual
check(
  !shouldRunUpdateCheck({
    reason: "manual",
    now: t0,
    lastCheckedAt: 0,
    inFlight: true,
    isInstalling: false,
  }),
  "inFlight blocks manual check",
);
check(
  !shouldRunUpdateCheck({
    reason: "manual",
    now: t0,
    lastCheckedAt: 0,
    inFlight: false,
    isInstalling: true,
  }),
  "isInstalling blocks manual check",
);

// 2. Manual bypasses cooldown; focus/online enforce 5-minute cooldown
check(
  shouldRunUpdateCheck({
    reason: "manual",
    now: t0 + 1000,
    lastCheckedAt: t0,
    inFlight: false,
    isInstalling: false,
  }),
  "manual bypasses cooldown",
);
check(
  !shouldRunUpdateCheck({
    reason: "focus",
    now: t0 + UPDATE_FOCUS_COOLDOWN_MS - 1,
    lastCheckedAt: t0,
    inFlight: false,
    isInstalling: false,
  }),
  "focus blocked inside cooldown",
);
check(
  shouldRunUpdateCheck({
    reason: "online",
    now: t0 + UPDATE_FOCUS_COOLDOWN_MS,
    lastCheckedAt: t0,
    inFlight: false,
    isInstalling: false,
  }),
  "online allowed after cooldown",
);

// 3. Periodic enforces ~30-minute interval
check(
  !shouldRunUpdateCheck({
    reason: "periodic",
    now: t0 + UPDATE_POLL_INTERVAL_MS - 5000,
    lastCheckedAt: t0,
    inFlight: false,
    isInstalling: false,
  }),
  "periodic blocked before interval",
);
check(
  shouldRunUpdateCheck({
    reason: "periodic",
    now: t0 + UPDATE_POLL_INTERVAL_MS,
    lastCheckedAt: t0,
    inFlight: false,
    isInstalling: false,
  }),
  "periodic allowed at interval",
);

// 4. shouldDownloadUpdate skips same/older staged version and upgrades on newer
check(
  shouldDownloadUpdate({ incomingVersion: "0.6.1", readyVersion: "" }),
  "download when nothing staged",
);
check(
  !shouldDownloadUpdate({ incomingVersion: "0.6.1", readyVersion: "0.6.1" }),
  "skip same staged version",
);
check(
  !shouldDownloadUpdate({ incomingVersion: "0.6.0", readyVersion: "0.6.1" }),
  "skip older version than staged",
);
check(
  shouldDownloadUpdate({ incomingVersion: "v0.6.2", readyVersion: "0.6.1" }),
  "download newer version than staged",
);

// 5. Auto-relaunch only on startup with zero open tabs
check(
  shouldAutoRelaunchImmediately({ reason: "startup", openTabsCount: 0 }),
  "startup with 0 tabs relaunches immediately",
);
check(
  !shouldAutoRelaunchImmediately({ reason: "startup", openTabsCount: 1 }),
  "startup with open tab defers relaunch",
);
check(
  !shouldAutoRelaunchImmediately({ reason: "periodic", openTabsCount: 0 }),
  "periodic never force-relaunches",
);
check(
  !shouldAutoRelaunchImmediately({ reason: "focus", openTabsCount: 0 }),
  "focus never force-relaunches",
);
check(
  !shouldAutoRelaunchImmediately({ reason: "manual", openTabsCount: 0 }),
  "manual never force-relaunches",
);

console.log("autoUpdateSchedule.check.ts passed");
