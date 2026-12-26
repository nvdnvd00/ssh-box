import type { MachineDetailTab, TabResources } from "../types.ts";

export type NavSettingsSection =
  | "general"
  | "security"
  | "connections"
  | "dashboard"
  | "terminal"
  | "aiAgent"
  | "tags"
  | "diagnostics"
  | "shortcuts"
  | "about";

export type NavSource = "sidebar" | "jump" | "tab" | "palette" | "system";

export type NavLocation =
  | { view: "dashboard"; hostId: string | null; tab?: MachineDetailTab }
  | { view: "resources"; subTab: TabResources; hostId?: string | null }
  | { view: "settings"; section: NavSettingsSection }
  | { view: "terminal"; tabId: string };

export interface NavEntry {
  location: NavLocation;
  via: NavSource;
}

export interface NavHistoryState {
  past: NavEntry[];
  current: NavEntry;
  future: NavEntry[];
}

export const DEFAULT_MAX_NAV_PAST = 30;

export function isSameNavLocation(a: NavLocation, b: NavLocation): boolean {
  if (a.view !== b.view) return false;
  switch (a.view) {
    case "dashboard":
      return (
        b.view === "dashboard" &&
        a.hostId === b.hostId &&
        (a.hostId === null || (a.tab ?? "monitor") === (b.tab ?? "monitor"))
      );
    case "resources":
      return (
        b.view === "resources" &&
        a.subTab === b.subTab &&
        (a.hostId ?? null) === (b.hostId ?? null)
      );
    case "settings":
      return b.view === "settings" && a.section === b.section;
    case "terminal":
      return b.view === "terminal" && a.tabId === b.tabId;
  }
}

export function createNavHistory(initial: NavLocation): NavHistoryState {
  return {
    past: [],
    current: { location: initial, via: "system" },
    future: [],
  };
}

export function pushNav(
  state: NavHistoryState,
  location: NavLocation,
  via: NavSource,
  maxPast = DEFAULT_MAX_NAV_PAST,
): NavHistoryState {
  if (isSameNavLocation(state.current.location, location)) {
    return state;
  }
  const nextPast =
    state.past.length >= maxPast
      ? [...state.past.slice(state.past.length - maxPast + 1), state.current]
      : [...state.past, state.current];
  return {
    past: nextPast,
    current: { location, via },
    future: [],
  };
}

export function replaceCurrentNav(
  state: NavHistoryState,
  location: NavLocation,
  via?: NavSource,
): NavHistoryState {
  const nextVia = via ?? state.current.via;
  if (
    isSameNavLocation(state.current.location, location) &&
    nextVia === state.current.via
  ) {
    return state;
  }
  return {
    ...state,
    current: { location, via: nextVia },
  };
}

function isEntryValid(
  entry: NavEntry,
  isValid?: (loc: NavLocation) => boolean,
): boolean {
  return !isValid || isValid(entry.location);
}

export function peekBackNav(
  state: NavHistoryState,
  isValid?: (loc: NavLocation) => boolean,
): NavEntry | null {
  for (let i = state.past.length - 1; i >= 0; i--) {
    const candidate = state.past[i];
    if (
      isEntryValid(candidate, isValid) &&
      !isSameNavLocation(candidate.location, state.current.location)
    ) {
      return candidate;
    }
  }
  return null;
}

export function peekForwardNav(
  state: NavHistoryState,
  isValid?: (loc: NavLocation) => boolean,
): NavEntry | null {
  for (let i = 0; i < state.future.length; i++) {
    const candidate = state.future[i];
    if (
      isEntryValid(candidate, isValid) &&
      !isSameNavLocation(candidate.location, state.current.location)
    ) {
      return candidate;
    }
  }
  return null;
}

export function goBackNav(
  state: NavHistoryState,
  isValid?: (loc: NavLocation) => boolean,
): NavHistoryState {
  let targetIdx = -1;
  for (let i = state.past.length - 1; i >= 0; i--) {
    const candidate = state.past[i];
    if (
      isEntryValid(candidate, isValid) &&
      !isSameNavLocation(candidate.location, state.current.location)
    ) {
      targetIdx = i;
      break;
    }
  }
  if (targetIdx === -1) return state;

  const target = state.past[targetIdx];
  const nextPast = state.past.slice(0, targetIdx);
  const nextFuture = isEntryValid(state.current, isValid)
    ? [state.current, ...state.future]
    : [...state.future];

  return {
    past: nextPast,
    current: target,
    future: nextFuture,
  };
}

export function goForwardNav(
  state: NavHistoryState,
  isValid?: (loc: NavLocation) => boolean,
): NavHistoryState {
  let targetIdx = -1;
  for (let i = 0; i < state.future.length; i++) {
    const candidate = state.future[i];
    if (
      isEntryValid(candidate, isValid) &&
      !isSameNavLocation(candidate.location, state.current.location)
    ) {
      targetIdx = i;
      break;
    }
  }
  if (targetIdx === -1) return state;

  const target = state.future[targetIdx];
  const nextFuture = state.future.slice(targetIdx + 1);
  const nextPast = isEntryValid(state.current, isValid)
    ? [...state.past, state.current]
    : [...state.past];

  return {
    past: nextPast,
    current: target,
    future: nextFuture,
  };
}

/**
 * Returns the origin entry to display in a target screen's contextual "← Origin" pill.
 * Only shown when entered via a cross-screen jump or command palette (not sidebar/tab clicks),
 * and suppressed if the origin is already the same resource sub-tab.
 */
export function getContextualReturnTarget(
  state: NavHistoryState,
  isValid?: (loc: NavLocation) => boolean,
): NavEntry | null {
  if (state.current.via !== "jump" && state.current.via !== "palette") {
    return null;
  }
  const backTarget = peekBackNav(state, isValid);
  if (!backTarget) return null;
  if (
    state.current.location.view === "resources" &&
    backTarget.location.view === "resources" &&
    state.current.location.subTab === backTarget.location.subTab
  ) {
    return null;
  }
  return backTarget;
}
