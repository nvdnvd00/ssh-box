import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { check, Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import changelogRaw from "../CHANGELOG.md?raw";
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  HardDrive,
  Home,
  KeyRound,
  Layers,
  Lock,
  Network,
  Package,
  Play,
  Plus,
  Radio,
  RefreshCw,
  ScrollText,
  Search,
  Server,
  Shield,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Terminal as TerminalIcon,
  Trash2,
  Waypoints,
  X,
} from "lucide-react";
import {
  ActiveWorkspacePayload,
  AgentActiveContext,
  AgentTopologyContext,
  collectLeaves,
  createLocalLeaf,
  createSshLeaf,
  findLeafById,
  HostEntry,
  LeafPaneNode,
  MachineDetailTab,
  PaneStatus,
  removePaneFromTree,
  ResourcesStoreData,
  SavedWorkspace,
  SecretGuardFinding,
  ServerMetrics,
  SnippetItem,
  splitPaneInTree,
  SyncConflict,
  SyncConflictResolution,
  SyncWorkspaceResult,
  TabResources,
  TelemetryStatusEvent,
  TopologyAiProposal,
  updateLeafInTree,
  updateSplitRatioInTree,
  WorkspaceMeta,
  WorkspacesStoreData,
  WorkspaceSyncMode,
  WorkspaceSyncStatus,
  WorkspaceTab,
} from "./types";
import {
  filterByWorkspace,
  filterResourcesByWorkspace,
  PERSONAL_WORKSPACE_ID,
} from "./utils/workspaceSync";
import { WorkspaceSwitcher } from "./components/WorkspaceSwitcher";
import { WorkspaceConfigModal } from "./components/WorkspaceConfigModal";
import { SyncConflictModal } from "./components/SyncConflictModal";
import { SecretGuardModal } from "./components/SecretGuardModal";
import {
  applyAppThemeToRoot,
  AppSettingsConfig,
  DEFAULT_TERMINAL_THEME,
  getSystemPrefersDark,
  hasStoredAppSettings,
  loadAppSettings,
  loadThemeConfig,
  parseAppSettings,
  parseThemeConfig,
  resolveEffectiveThemeMode,
  saveAppSettings,
  saveThemeConfig,
  ThemeConfig,
  toggleAppThemeMode,
} from "./themes";
import {
  extractSnippetVariableDefs,
  extractSnippetVariables,
  getI18n,
  interpolateSnippetVariables,
} from "./i18n";
import {
  buildQuickConnectHost,
  parseQuickConnectInput,
  QuickConnectTarget,
} from "./utils/quickConnect";
import {
  countSavedWorkspacePanes,
  materializeWorkspaceTabs,
  serializeTabsToWorkspace,
} from "./utils/workspaces";
import {
  matchShortcut,
  setShortcutOverrides,
  shortcutHint,
  withShortcutHint,
} from "./shortcuts";
import { SplitWorkspace } from "./components/SplitWorkspace";
import { normalizeTerminalInput } from "./components/TerminalPane";
import { TelemetryDrawer } from "./components/TelemetryDrawer";
import { MachineNoteDrawer } from "./components/MachineNoteDrawer";
import { hasNoteContent } from "./utils/markdownNote";
import {
  AiDrawer,
  AiSwitchTargetInfo,
  PendingAiPrompt,
} from "./components/AiDrawer";
import { ResourcesWorkspace } from "./components/ResourcesWorkspace";
import type { MachinesViewSnapshot } from "./components/MachinesWorkspaceView";
import { TopologyWorkspace } from "./components/TopologyWorkspace";
import { DashboardWorkspace } from "./components/DashboardWorkspace";
import {
  createNavHistory,
  getContextualReturnTarget,
  goBackNav,
  goForwardNav,
  peekBackNav,
  peekForwardNav,
  pushNav,
  replaceCurrentNav,
  type NavHistoryState,
  type NavLocation,
  type NavSource,
} from "./utils/navigationHistory";
import {
  clearPendingUpdateMeta,
  compareVersions,
  loadLastSeenVersion,
  loadPendingUpdateMeta,
  normalizeVersion,
  parseChangelogMarkdown,
  resolveUpgradeChangelog,
  saveLastSeenVersion,
  savePendingUpdateMeta,
  type ChangelogRelease,
} from "./utils/changelog";
import {
  type DiskUiSettingsPayload,
  keepReferenceIfEqual,
  resolveExternalUiSettings,
  serializeUiSettingsPayload,
  STORE_CHANGED_EVENT,
  type StoreChangedEvent,
} from "./utils/storeReload";
import {
  shouldAutoRelaunchImmediately,
  shouldDownloadUpdate,
  shouldRunUpdateCheck,
  UPDATE_POLL_INTERVAL_MS,
  type AutoUpdateUiState,
  type UpdateCheckReason,
  type UpdateCheckResult,
} from "./utils/autoUpdateSchedule";
import { ChangelogModal } from "./components/ChangelogModal";
import { SessionLogsWorkspace } from "./components/SessionLogsWorkspace";
import {
  SettingsTabId,
  SettingsWorkspace,
} from "./components/SettingsWorkspace";
import { AppSidebar, SidebarToggleGlyph } from "./components/AppSidebar";
type WorkspaceViewMode = "dashboard" | "resources" | "terminal" | "settings";

const KEYCHAIN_TABS: TabResources[] = [
  "identities",
  "keys",
  "knownHosts",
  "connectionProxyProfiles",
];

const BUNDLED_CHANGELOG = parseChangelogMarkdown(changelogRaw);

type AutoUpdateState = AutoUpdateUiState;

const EMPTY_RESOURCES: ResourcesStoreData = {
  groups: [],
  tags: [],
  identities: [],
  sshKeys: [],
  proxyProfiles: [],
  portForwardingRules: [],
  snippetPackages: [],
  snippets: [],
  snippetHistory: [],
  savedWorkspaces: [],
  topologies: [],
};

const DEFAULT_PERSONAL_WORKSPACE: WorkspaceMeta = {
  id: PERSONAL_WORKSPACE_ID,
  name: "Personal",
  remark: "",
  icon: null,
  color: null,
  sync: { kind: "localOnly" },
  createdDate: 0,
  updatedDate: 0,
};

const EMPTY_WORKSPACES_STORE: WorkspacesStoreData = {
  activeWorkspaceId: PERSONAL_WORKSPACE_ID,
  workspaces: [DEFAULT_PERSONAL_WORKSPACE],
};

function isProdHost(host?: HostEntry | null): boolean {
  if (!host) return false;
  if (
    (host.tags ?? []).some((raw) => {
      const tag = raw.trim().toLowerCase();
      return tag === "prod" || tag === "production" || tag.startsWith("prod-");
    })
  ) {
    return true;
  }
  const label = `${host.alias || ""} ${host.hostname || ""}`.toLowerCase();
  return label
    .split(/[^a-z0-9]+/)
    .some((seg) => seg === "prod" || seg === "production");
}

const ThemeToggleGlyph: React.FC<{ mode: "dark" | "light" }> = ({ mode }) => {
  const maskId = useId();
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      data-mode={mode}
      className={`theme-morph-svg w-4 h-4 ${
        mode === "dark" ? "text-amber-400" : "text-indigo-400"
      }`}
      aria-hidden="true"
    >
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="24" height="24" fill="white" />
          <circle
            className="theme-morph-mask-cut"
            cx="17.5"
            cy="7.5"
            r="6.2"
            fill="black"
          />
        </mask>
      </defs>
      <circle
        className="theme-morph-core"
        cx="12"
        cy="12"
        r="7.2"
        fill="currentColor"
        mask={`url(#${maskId})`}
      />
      <g
        className="theme-morph-rays"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <line x1="12" y1="2.2" x2="12" y2="4.4" />
        <line x1="12" y1="19.6" x2="12" y2="21.8" />
        <line x1="2.2" y1="12" x2="4.4" y2="12" />
        <line x1="19.6" y1="12" x2="21.8" y2="12" />
        <line x1="5.07" y1="5.07" x2="6.63" y2="6.63" />
        <line x1="17.37" y1="17.37" x2="18.93" y2="18.93" />
        <line x1="5.07" y1="18.93" x2="6.63" y2="17.37" />
        <line x1="17.37" y1="6.63" x2="18.93" y2="5.07" />
      </g>
    </svg>
  );
};

function formatStatusRate(kbps: number): string {
  const bytes = Math.max(0, kbps * 1024);
  if (bytes < 1024) return `${Math.round(bytes)} B/s`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB/s`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB/s`;
}

export default function App() {
  const [themeConfig, setThemeConfig] = useState<ThemeConfig>(() => {
    const initial = loadThemeConfig();
    applyAppThemeToRoot(initial);
    return initial;
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    getSystemPrefersDark(),
  );
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const effectiveThemeMode = resolveEffectiveThemeMode(
    themeConfig,
    systemPrefersDark,
  );
  const [appSettings, setAppSettings] = useState<AppSettingsConfig>(() =>
    loadAppSettings(),
  );

  const [hosts, setHosts] = useState<HostEntry[]>([]);
  const [resources, setResources] =
    useState<ResourcesStoreData>(EMPTY_RESOURCES);
  const [workspacesStore, setWorkspacesStore] =
    useState<WorkspacesStoreData>(EMPTY_WORKSPACES_STORE);
  const [workspaceConfigModal, setWorkspaceConfigModal] = useState<{
    mode: "create" | "edit";
    workspace: WorkspaceMeta | null;
  } | null>(null);
  const [syncingWorkspace, setSyncingWorkspace] = useState(false);
  const [pendingSyncConflicts, setPendingSyncConflicts] = useState<{
    workspaceId: string;
    conflicts: SyncConflict[];
    mode?: WorkspaceSyncMode;
    selectedChangeIds?: string[] | null;
    commitMessage?: string | null;
  } | null>(null);
  const [pendingSecretFindings, setPendingSecretFindings] = useState<{
    workspaceId: string;
    resolutions: SyncConflictResolution[] | null;
    findings: SecretGuardFinding[];
    mode?: WorkspaceSyncMode;
    selectedChangeIds?: string[] | null;
    commitMessage?: string | null;
  } | null>(null);
  const [lastSyncedAtByWorkspace, setLastSyncedAtByWorkspace] = useState<
    Record<string, number>
  >({});
  const [workspaceSyncStatus, setWorkspaceSyncStatus] =
    useState<WorkspaceSyncStatus>({
      pendingChanges: 0,
      localHash: "",
      readOnly: false,
      changes: [],
      hasBase: false,
    });
  const lastAutoSyncedHashRef = useRef<string>("");
  const lastInteractionAtRef = useRef<number>(0);

  const activeWorkspace = useMemo<WorkspaceMeta>(() => {
    return (
      workspacesStore.workspaces.find(
        (w) => w.id === workspacesStore.activeWorkspaceId,
      ) ??
      workspacesStore.workspaces.find((w) => w.id === PERSONAL_WORKSPACE_ID) ??
      DEFAULT_PERSONAL_WORKSPACE
    );
  }, [workspacesStore]);

  const activeWorkspaceId = activeWorkspace.id;

  const activeWorkspaceHosts = useMemo(
    () => filterByWorkspace(hosts, activeWorkspaceId),
    [hosts, activeWorkspaceId],
  );

  const activeWorkspaceResources = useMemo(
    () => filterResourcesByWorkspace(resources, activeWorkspaceId),
    [resources, activeWorkspaceId],
  );

  const workspaceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const ws of workspacesStore.workspaces) {
      map.set(ws.id, ws.id === PERSONAL_WORKSPACE_ID ? "Personal" : ws.name);
    }
    return map;
  }, [workspacesStore.workspaces]);

  // Resource & Dashboard are the core default experience; Terminal is opened on-demand
  const [workspaceView, setWorkspaceView] =
    useState<WorkspaceViewMode>("dashboard");
  const [resourceSubTab, setResourceSubTab] =
    useState<TabResources>("machines");
  const [settingsSection, setSettingsSection] =
    useState<SettingsTabId>("general");
  const [inspectedHostId, setInspectedHostId] = useState<string | null>(null);
  const [machineDetailTab, setMachineDetailTab] =
    useState<MachineDetailTab>("monitor");
  const [openCreateMachineSignal, setOpenCreateMachineSignal] = useState(0);

  // Unified dual-stack navigation history (includes Terminal tabs)
  const [navHistory, setNavHistory] = useState<NavHistoryState>(() =>
    createNavHistory({ view: "dashboard", hostId: null }),
  );
  const navHistoryRef = useRef<NavHistoryState>(navHistory);
  navHistoryRef.current = navHistory;

  // Remembers last Home / non-Settings location for Home button & fallback exit
  const lastHomeLocationRef = useRef<NavLocation>({
    view: "dashboard",
    hostId: null,
  });
  const beforeSettingsLocationRef = useRef<NavLocation>({
    view: "dashboard",
    hostId: null,
  });

  // View-state snapshots so returning preserves user context
  const machinesSnapshotByWorkspaceRef = useRef<
    Record<string, MachinesViewSnapshot>
  >({});

  // Terminal tabs start empty and are spawned only when SSH-ing into a machine or opening a shell
  const [tabs, setTabs] = useState<WorkspaceTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>("");

  const tabsRef = useRef<WorkspaceTab[]>(tabs);
  tabsRef.current = tabs;
  const activeWorkspaceHostsRef = useRef<HostEntry[]>(activeWorkspaceHosts);
  activeWorkspaceHostsRef.current = activeWorkspaceHosts;

  const isNavLocationValid = useCallback((loc: NavLocation): boolean => {
    if (loc.view === "terminal") {
      return tabsRef.current.some((tab) => tab.id === loc.tabId);
    }
    if (loc.view === "dashboard") {
      return (
        loc.hostId === null ||
        activeWorkspaceHostsRef.current.some((h) => h.id === loc.hostId)
      );
    }
    return true;
  }, []);

  const applyNavLocation = useCallback((loc: NavLocation) => {
    if (loc.view === "dashboard") {
      setInspectedHostId(loc.hostId);
      setMachineDetailTab(loc.tab ?? "monitor");
      setWorkspaceView("dashboard");
      return;
    }
    if (loc.view === "resources") {
      if (loc.hostId !== undefined) {
        setInspectedHostId(loc.hostId);
      }
      setResourceSubTab(loc.subTab);
      setWorkspaceView("resources");
      return;
    }
    if (loc.view === "settings") {
      setSettingsSection(loc.section);
      setWorkspaceView("settings");
      return;
    }
    setActiveTabId(loc.tabId);
    setWorkspaceView("terminal");
  }, []);

  const navigateTo = useCallback(
    (loc: NavLocation, via: NavSource) => {
      const next = pushNav(navHistoryRef.current, loc, via);
      navHistoryRef.current = next;
      setNavHistory(next);
      applyNavLocation(next.current.location);
    },
    [applyNavLocation],
  );

  const replaceCurrentLocation = useCallback(
    (loc: NavLocation, via?: NavSource) => {
      const next = replaceCurrentNav(navHistoryRef.current, loc, via);
      navHistoryRef.current = next;
      setNavHistory(next);
      applyNavLocation(next.current.location);
    },
    [applyNavLocation],
  );

  const handleNavigateBack = useCallback(() => {
    const next = goBackNav(navHistoryRef.current, isNavLocationValid);
    if (next === navHistoryRef.current) return;
    navHistoryRef.current = next;
    setNavHistory(next);
    applyNavLocation(next.current.location);
  }, [applyNavLocation, isNavLocationValid]);

  const handleNavigateForward = useCallback(() => {
    const next = goForwardNav(navHistoryRef.current, isNavLocationValid);
    if (next === navHistoryRef.current) return;
    navHistoryRef.current = next;
    setNavHistory(next);
    applyNavLocation(next.current.location);
  }, [applyNavLocation, isNavLocationValid]);

  useEffect(() => {
    const loc = navHistory.current.location;
    if (loc.view === "terminal") return;
    lastHomeLocationRef.current = loc;
    if (loc.view !== "settings") {
      beforeSettingsLocationRef.current = loc;
    }
  }, [navHistory]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ssh-box:sidebar-collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const handleToggleSidebar = useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileSidebarOpen((prev) => !prev);
      return;
    }
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("ssh-box:sidebar-collapsed", String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const [telemetryDrawerOpen, setTelemetryDrawerOpen] = useState(false);
  const [noteDrawerOpen, setNoteDrawerOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiPinnedPaneId, setAiPinnedPaneId] = useState<string | null>(null);
  const [aiContextSharingEnabled, setAiContextSharingEnabled] = useState(true);
  const [topologyShareNotes, setTopologyShareNotes] = useState(true);
  const [topologyContext, setTopologyContext] =
    useState<AgentTopologyContext | null>(null);
  const [pendingTopologyProposals, setPendingTopologyProposals] = useState<
    TopologyAiProposal[]
  >([]);
  const topologyApplyHandlerRef = useRef<
    ((proposalId: string) => Promise<void>) | null
  >(null);
  const registerTopologyApplyHandler = useCallback(
    (fn: ((proposalId: string) => Promise<void>) | null) => {
      topologyApplyHandlerRef.current = fn;
    },
    [],
  );
  const [aiActiveContainer, setAiActiveContainer] = useState<{
    id: string;
    name: string;
    hostId: string;
  } | null>(null);
  const [aiPendingPrompt, setAiPendingPrompt] =
    useState<PendingAiPrompt | null>(null);
  const aiPromptSeqRef = useRef(0);
  const [snippetsDrawerOpen, setSnippetsDrawerOpen] = useState(false);
  const [sessionLogsModalOpen, setSessionLogsModalOpen] = useState(false);
  const [snippetDrawerSearch, setSnippetDrawerSearch] = useState("");
  const [broadcastMode, setBroadcastMode] = useState<"off" | "tab" | "all">(
    "off",
  );
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [commandPaletteQuery, setCommandPaletteQuery] = useState("");
  const [commandPaletteIndex, setCommandPaletteIndex] = useState(0);
  const [workspacesOpen, setWorkspacesOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [workspaceNameInput, setWorkspaceNameInput] = useState("");
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const workspacesMenuRef = useRef<HTMLDivElement>(null);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const [recentHostIds, setRecentHostIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("ssh-box:recent-hosts");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === "string").slice(0, 10)
        : [];
    } catch {
      return [];
    }
  });
  const [pendingVarSnippet, setPendingVarSnippet] = useState<{
    name: string;
    code: string;
    vars: { name: string; defaultValue: string }[];
    values: Record<string, string>;
  } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [autoUpdate, setAutoUpdate] = useState<AutoUpdateState>({
    status: "idle",
  });
  const [changelogModal, setChangelogModal] = useState<{
    mode: "upgrade" | "history";
    releases: ChangelogRelease[];
    previousVersion?: string;
    currentVersion: string;
  } | null>(null);
  const t = getI18n(appSettings.language);

  const { isMacDesktop, isWindowsDesktop, isMobileApp } = useMemo(() => {
    if (typeof navigator === "undefined") {
      return { isMacDesktop: false, isWindowsDesktop: false, isMobileApp: false };
    }
    const ua = navigator.userAgent || "";
    const isIos =
      /iPhone|iPad|iPod/i.test(ua) ||
      (/Mac/i.test(navigator.platform) && (navigator.maxTouchPoints ?? 0) > 1);
    return {
      isMacDesktop: /Mac/i.test(navigator.platform) && !isIos,
      isWindowsDesktop: /Win/i.test(navigator.platform) || /Windows/i.test(ua),
      // iOS/Android builds have no real PTY (only the embedded shell), so local tabs are disabled there
      isMobileApp: isIos || /Android/i.test(ua),
    };
  }, []);

  const tabsCountRef = useRef(0);
  useEffect(() => {
    tabsCountRef.current = tabs.length;
  }, [tabs.length]);

  const appVersionRef = useRef("");
  useEffect(() => {
    appVersionRef.current = appVersion;
  }, [appVersion]);

  const updateCheckStartedRef = useRef(false);
  const updateCheckInFlightRef = useRef(false);
  const lastUpdateCheckAtRef = useRef(0);
  const readyUpdateVersionRef = useRef("");
  const autoUpdateRef = useRef<AutoUpdateState>(autoUpdate);
  useEffect(() => {
    autoUpdateRef.current = autoUpdate;
  }, [autoUpdate]);
  const downloadedUpdateRef = useRef<Update | null>(null);
  const closingForUpdateRef = useRef(false);

  // Automatic & manual update check & download (fails silently in dev and on mobile).
  // Re-checks periodically (30m), on window focus / visibility, and on network reconnect (5m cooldown).
  const runAutoUpdate = useCallback(
    async (reason: UpdateCheckReason): Promise<UpdateCheckResult> => {
      if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
        return reason === "manual" ? "error" : "skipped";
      }
      if (
        !shouldRunUpdateCheck({
          reason,
          now: Date.now(),
          lastCheckedAt: lastUpdateCheckAtRef.current,
          inFlight: updateCheckInFlightRef.current,
          isInstalling: autoUpdateRef.current.status === "installing",
        })
      ) {
        return "skipped";
      }

      updateCheckInFlightRef.current = true;
      lastUpdateCheckAtRef.current = Date.now();
      const prevState = autoUpdateRef.current;

      try {
        const update = await check();
        if (!update) return "upToDate";

        const cleanVersion = normalizeVersion(update.version);
        if (
          !shouldDownloadUpdate({
            incomingVersion: cleanVersion,
            readyVersion: readyUpdateVersionRef.current,
          })
        ) {
          return "ready";
        }

        setAutoUpdate({
          status: "downloading",
          version: cleanVersion,
          progressPercent: null,
        });

        let totalBytes = 0;
        let downloadedBytes = 0;
        await update.download((event) => {
          if (event.event === "Started") {
            totalBytes = event.data.contentLength ?? 0;
          } else if (event.event === "Progress") {
            downloadedBytes += event.data.chunkLength;
            if (totalBytes > 0) {
              const pct = Math.min(
                99,
                Math.round((downloadedBytes / totalBytes) * 100),
              );
              setAutoUpdate({
                status: "downloading",
                version: cleanVersion,
                progressPercent: pct,
              });
            }
          } else if (event.event === "Finished") {
            setAutoUpdate({
              status: "downloading",
              version: cleanVersion,
              progressPercent: 100,
            });
          }
        });

        savePendingUpdateMeta({
          version: cleanVersion,
          previousVersion: appVersionRef.current || undefined,
          date: update.date,
          body: update.body,
        });

        if (
          shouldAutoRelaunchImmediately({
            reason,
            openTabsCount: tabsCountRef.current,
          })
        ) {
          setAutoUpdate({ status: "installing", version: cleanVersion });
          await update.install({ restartAfterInstall: true });
          await relaunch();
          return "ready";
        }

        if (!isWindowsDesktop) {
          // macOS/Linux: replace bundle on disk without exiting active SSH sessions.
          await update.install();
          readyUpdateVersionRef.current = cleanVersion;
          setAutoUpdate({
            status: "readyToRestart",
            version: cleanVersion,
            installedOnDisk: true,
          });
        } else {
          // Windows: NSIS installer exits the app on install(), so defer until close or user click.
          downloadedUpdateRef.current = update;
          readyUpdateVersionRef.current = cleanVersion;
          setAutoUpdate({
            status: "readyToRestart",
            version: cleanVersion,
            installedOnDisk: false,
          });
        }
        return "ready";
      } catch {
        // Keep an already-staged update banner intact on transient network errors.
        setAutoUpdate(
          prevState.status === "readyToRestart" ? prevState : { status: "idle" },
        );
        return "error";
      } finally {
        updateCheckInFlightRef.current = false;
      }
    },
    [isWindowsDesktop],
  );

  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      return;
    }
    if (!updateCheckStartedRef.current) {
      updateCheckStartedRef.current = true;
      void runAutoUpdate("startup");
    }

    const intervalId = window.setInterval(() => {
      void runAutoUpdate("periodic");
    }, UPDATE_POLL_INTERVAL_MS);

    const handleFocus = () => {
      void runAutoUpdate("focus");
    };
    const handleOnline = () => {
      void runAutoUpdate("online");
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void runAutoUpdate("focus");
      }
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [runAutoUpdate]);

  // Windows deferred install: apply downloaded update silently when the user closes the window.
  useEffect(() => {
    if (
      autoUpdate.status !== "readyToRestart" ||
      autoUpdate.installedOnDisk
    ) {
      return;
    }
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      return;
    }

    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    let active = true;

    win
      .onCloseRequested(async (event) => {
        if (closingForUpdateRef.current) return;
        const pending = downloadedUpdateRef.current;
        if (!pending) return;

        closingForUpdateRef.current = true;
        event.preventDefault();
        try {
          await pending.install({ restartAfterInstall: false });
        } catch {
          // Never trap the user unable to close the app.
        } finally {
          await win.destroy().catch(() => undefined);
        }
      })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => undefined);

    return () => {
      active = false;
      unlisten?.();
    };
  }, [autoUpdate]);

  const handleRestartForUpdate = async () => {
    if (autoUpdate.status !== "readyToRestart") return;
    if (tabsCountRef.current > 0) {
      // tauri-plugin-dialog replaces window.confirm with an async version, so await it.
      if (!(await window.confirm(t.updateRestartConfirm))) return;
    }
    const targetVersion = autoUpdate.version;
    const needsInstall = !autoUpdate.installedOnDisk;
    setAutoUpdate({ status: "installing", version: targetVersion });
    try {
      if (needsInstall && downloadedUpdateRef.current) {
        closingForUpdateRef.current = true;
        await downloadedUpdateRef.current.install({
          restartAfterInstall: true,
        });
      }
      await relaunch();
    } catch (err) {
      closingForUpdateRef.current = false;
      setAutoUpdate({
        status: "readyToRestart",
        version: targetVersion,
        installedOnDisk: !needsInstall,
      });
      window.alert(String(err));
    }
  };

  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      return;
    }
    const win = getCurrentWindow();
    let timer1: ReturnType<typeof setTimeout> | undefined;
    let timer2: ReturnType<typeof setTimeout> | undefined;

    const checkFullscreen = () => {
      win
        .isFullscreen()
        .then((fs) => setIsFullscreen(fs))
        .catch(() => undefined);
    };

    const handleResize = () => {
      checkFullscreen();
      clearTimeout(timer1);
      clearTimeout(timer2);
      timer1 = setTimeout(checkFullscreen, 150);
      timer2 = setTimeout(checkFullscreen, 600);
    };

    checkFullscreen();
    window.addEventListener("resize", handleResize);
    let unlisten: (() => void) | undefined;
    win
      .onResized(handleResize)
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => undefined);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      window.removeEventListener("resize", handleResize);
      unlisten?.();
    };
  }, []);

  const [metricsMap, setMetricsMap] = useState<Record<string, ServerMetrics>>(
    {},
  );
  const [telemetryStatusMap, setTelemetryStatusMap] = useState<
    Record<string, TelemetryStatusEvent>
  >({});
  const [monitorRetryNonce, setMonitorRetryNonce] = useState<
    Record<string, number>
  >({});
  const [cpuHistoryMap, setCpuHistoryMap] = useState<Record<string, number[]>>(
    {},
  );
  const [memHistoryMap, setMemHistoryMap] = useState<Record<string, number[]>>(
    {},
  );
  const [rxHistoryMap, setRxHistoryMap] = useState<Record<string, number[]>>(
    {},
  );
  const [txHistoryMap, setTxHistoryMap] = useState<Record<string, number[]>>(
    {},
  );

  const settingsSyncedRef = useRef(false);
  const hadLocalSettingsOnMountRef = useRef(hasStoredAppSettings());
  const lastSeenVersionRef = useRef(loadLastSeenVersion());
  const lastPersistedSettingsJsonRef = useRef("");
  const themeConfigRef = useRef(themeConfig);
  const appSettingsRef = useRef(appSettings);

  useEffect(() => {
    themeConfigRef.current = themeConfig;
    appSettingsRef.current = appSettings;
  }, [themeConfig, appSettings]);

  useEffect(() => {
    const isTauri =
      typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

    Promise.all([
      invoke<DiskUiSettingsPayload | null>("get_ui_settings").catch(() => null),
      isTauri ? getVersion().catch(() => "") : Promise.resolve(""),
    ])
      .then(([disk, rawVersion]) => {
        if (disk && (disk.theme || disk.settings)) {
          if (disk.theme) {
            const nextTheme = parseThemeConfig(disk.theme, disk.theme);
            applyAppThemeToRoot(nextTheme);
            saveThemeConfig(nextTheme);
            setThemeConfig(nextTheme);
          }
          if (disk.settings) {
            const nextSettings = parseAppSettings(disk.settings);
            saveAppSettings(nextSettings);
            setAppSettings(nextSettings);
          }
        }

        const diskLastSeen =
          typeof disk?.lastSeenVersion === "string"
            ? normalizeVersion(disk.lastSeenVersion)
            : "";
        const localLastSeen = lastSeenVersionRef.current;
        const storedLastSeen =
          diskLastSeen && localLastSeen
            ? compareVersions(diskLastSeen, localLastSeen) >= 0
              ? diskLastSeen
              : localLastSeen
            : diskLastSeen || localLastSeen;
        const isExistingInstall = Boolean(
          disk !== null || hadLocalSettingsOnMountRef.current,
        );

        let nextLastSeen = storedLastSeen;
        if (rawVersion) {
          const curr = normalizeVersion(rawVersion);
          setAppVersion(curr);
          const resolution = resolveUpgradeChangelog({
            currentVersion: curr,
            lastSeenVersion: storedLastSeen,
            isExistingInstall,
            bundledReleases: BUNDLED_CHANGELOG,
            pendingUpdateMeta: loadPendingUpdateMeta(),
          });
          if (!storedLastSeen || compareVersions(curr, storedLastSeen) > 0) {
            nextLastSeen = curr;
          }
          if (nextLastSeen) {
            lastSeenVersionRef.current = nextLastSeen;
            saveLastSeenVersion(nextLastSeen);
          }
          if (resolution.shouldShow) {
            clearPendingUpdateMeta();
            setChangelogModal({
              mode: "upgrade",
              releases: resolution.releases,
              previousVersion: resolution.previousVersion,
              currentVersion: resolution.currentVersion,
            });
          }
        }

        const resolvedTheme = disk?.theme
          ? parseThemeConfig(disk.theme, disk.theme)
          : loadThemeConfig();
        const resolvedSettings = disk?.settings
          ? parseAppSettings(disk.settings)
          : loadAppSettings();
        lastPersistedSettingsJsonRef.current = serializeUiSettingsPayload(
          resolvedTheme,
          resolvedSettings,
          lastSeenVersionRef.current || undefined,
        );
        settingsSyncedRef.current = true;
        if (!disk || (rawVersion && diskLastSeen !== nextLastSeen)) {
          invoke("save_ui_settings", {
            data: {
              theme: resolvedTheme,
              settings: resolvedSettings,
              lastSeenVersion: lastSeenVersionRef.current || undefined,
            },
          }).catch(() => undefined);
        }
      })
      .catch(() => {
        settingsSyncedRef.current = true;
      });
  }, []);

  useEffect(() => {
    const effectiveMode = applyAppThemeToRoot(themeConfig, systemPrefersDark);
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      getCurrentWindow()
        .setTheme(themeConfig.themeMode === "system" ? null : effectiveMode)
        .catch(() => undefined);
    }
  }, [themeConfig, systemPrefersDark]);

  useEffect(() => {
    saveThemeConfig(themeConfig);
    saveAppSettings(appSettings);
    if (!settingsSyncedRef.current) return;
    const serialized = serializeUiSettingsPayload(
      themeConfig,
      appSettings,
      lastSeenVersionRef.current || undefined,
    );
    if (serialized === lastPersistedSettingsJsonRef.current) return;
    lastPersistedSettingsJsonRef.current = serialized;
    invoke("save_ui_settings", {
      data: {
        theme: themeConfig,
        settings: appSettings,
        lastSeenVersion: lastSeenVersionRef.current || undefined,
      },
    }).catch(() => undefined);
  }, [themeConfig, appSettings]);

  const handleUpdateTheme = useCallback(
    (updater: (prev: ThemeConfig) => ThemeConfig) => {
      setThemeConfig((prev) => updater(prev));
    },
    [],
  );

  const handleUpdateAppSettings = useCallback(
    (updater: (prev: AppSettingsConfig) => AppSettingsConfig) => {
      setAppSettings((prev) => updater(prev));
    },
    [],
  );

  const loadHosts = useCallback(() => {
    invoke<HostEntry[]>("list_hosts")
      .then((list) => setHosts((prev) => keepReferenceIfEqual(prev, list)))
      .catch(() => undefined);
  }, []);

  const loadResources = useCallback(() => {
    invoke<ResourcesStoreData>("get_resources")
      .then((data) => setResources((prev) => keepReferenceIfEqual(prev, data)))
      .catch(() => undefined);
  }, []);

  const loadWorkspaces = useCallback(() => {
    invoke<WorkspacesStoreData>("list_workspaces")
      .then((data) => {
        if (data?.workspaces?.length) {
          setWorkspacesStore((prev) => keepReferenceIfEqual(prev, data));
        }
      })
      .catch(() => undefined);
  }, []);

  const reloadUiSettings = useCallback(() => {
    invoke<DiskUiSettingsPayload | null>("get_ui_settings")
      .then((disk) => {
        const resolved = resolveExternalUiSettings(
          disk,
          themeConfigRef.current,
          appSettingsRef.current,
          lastSeenVersionRef.current,
        );
        if (!resolved) return;
        lastPersistedSettingsJsonRef.current = resolved.serialized;
        if (resolved.nextLastSeen) {
          lastSeenVersionRef.current = resolved.nextLastSeen;
          saveLastSeenVersion(resolved.nextLastSeen);
        }
        if (resolved.themeChanged) {
          applyAppThemeToRoot(resolved.nextTheme);
          saveThemeConfig(resolved.nextTheme);
          setThemeConfig(resolved.nextTheme);
        }
        if (resolved.settingsChanged) {
          saveAppSettings(resolved.nextSettings);
          setAppSettings(resolved.nextSettings);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      return;
    }
    let active = true;
    let unlisten: (() => void) | undefined;
    listen<StoreChangedEvent>(STORE_CHANGED_EVENT, (event) => {
      if (!active) return;
      const payload = event.payload;
      if (!payload) return;
      if (payload.workspaces) loadWorkspaces();
      if (payload.hosts) loadHosts();
      if (payload.resources) loadResources();
      if (payload.settings) reloadUiSettings();
    })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      unlisten?.();
    };
  }, [loadWorkspaces, loadHosts, loadResources, reloadUiSettings]);

  // Deleting a tag also strips it from machines, so refresh them alongside.
  const handleUpdateResources = useCallback(
    (data: ResourcesStoreData) => {
      setResources(data);
      loadHosts();
    },
    [loadHosts],
  );

  useEffect(() => {
    loadWorkspaces();
    loadHosts();
    loadResources();
  }, [loadWorkspaces, loadHosts, loadResources]);

  const refreshWorkspaceSyncStatus = useCallback(
    (wsId: string, isLocalOnly: boolean) => {
      if (isMobileApp || isLocalOnly || wsId === PERSONAL_WORKSPACE_ID) {
        setWorkspaceSyncStatus({
          pendingChanges: 0,
          localHash: "",
          readOnly: false,
          changes: [],
          hasBase: false,
        });
        return;
      }
      invoke<WorkspaceSyncStatus>("get_workspace_sync_status", {
        workspaceId: wsId,
      })
        .then((status) => setWorkspaceSyncStatus(status))
        .catch(() => undefined);
    },
    [isMobileApp],
  );

  const handleSelectWorkspace = useCallback(
    async (workspaceId: string) => {
      try {
        lastAutoSyncedHashRef.current = "";
        const payload = await invoke<ActiveWorkspacePayload>(
          "set_active_workspace",
          { workspaceId },
        );
        setWorkspacesStore((prev) => ({
          ...prev,
          activeWorkspaceId: payload.workspace.id,
        }));
        loadHosts();
        loadResources();
        const nextInspected =
          inspectedHostId && payload.hosts.some((h) => h.id === inspectedHostId)
            ? inspectedHostId
            : null;
        setInspectedHostId(nextInspected);
        const curLoc = navHistoryRef.current.current.location;
        const resetLoc: NavLocation =
          curLoc.view === "dashboard"
            ? { view: "dashboard", hostId: nextInspected }
            : curLoc.view === "resources"
              ? { view: "resources", subTab: curLoc.subTab, hostId: nextInspected }
              : curLoc;
        const resetHistory = createNavHistory(resetLoc);
        navHistoryRef.current = resetHistory;
        setNavHistory(resetHistory);
      } catch (err) {
        setWorkspaceNotice(String(err));
      }
    },
    [inspectedHostId, loadHosts, loadResources],
  );

  const handleCreateWorkspace = useCallback(
    async (name: string, remark: string) => {
      const meta: WorkspaceMeta = {
        id: "",
        name,
        remark,
        icon: null,
        color: null,
        sync: { kind: "localOnly" },
        createdDate: 0,
        updatedDate: 0,
      };
      const next = await invoke<WorkspacesStoreData>("save_workspace_config", {
        meta,
      });
      setWorkspacesStore(next);
      const created = next.workspaces[next.workspaces.length - 1];
      if (created) {
        await handleSelectWorkspace(created.id);
      }
    },
    [handleSelectWorkspace],
  );

  const handleDeleteUnifiedWorkspace = useCallback(
    async (workspaceId: string) => {
      const next = await invoke<WorkspacesStoreData>("delete_workspace_config", {
        workspaceId,
      });
      setWorkspacesStore(next);
      loadHosts();
      loadResources();
    },
    [loadHosts, loadResources],
  );

  const handleSaveWorkspaceConfig = useCallback(
    async (meta: WorkspaceMeta, patToSave?: string | null) => {
      const next = await invoke<WorkspacesStoreData>("save_workspace_config", {
        meta,
      });
      setWorkspacesStore(next);
      const savedMeta = meta.id
        ? next.workspaces.find((w) => w.id === meta.id)
        : next.workspaces[next.workspaces.length - 1];
      const targetId = savedMeta?.id ?? meta.id;
      if (targetId) {
        if (patToSave && patToSave.trim()) {
          await invoke("set_workspace_git_pat", {
            workspaceId: targetId,
            pat: patToSave.trim(),
          });
        }
        if (!meta.id) {
          await handleSelectWorkspace(targetId);
        }
      }
    },
    [handleSelectWorkspace],
  );

  const applySyncOutcome = useCallback(
    (
      wsId: string,
      res: SyncWorkspaceResult,
      resolutions: SyncConflictResolution[] | null,
      opts?: {
        mode?: WorkspaceSyncMode;
        selectedChangeIds?: string[] | null;
        commitMessage?: string | null;
        silent?: boolean;
      },
    ) => {
      if (res.status === "conflict") {
        setPendingSyncConflicts({
          workspaceId: wsId,
          conflicts: res.conflicts,
          mode: opts?.mode,
          selectedChangeIds: opts?.selectedChangeIds ?? null,
          commitMessage: opts?.commitMessage ?? null,
        });
        return;
      }
      if (res.status === "secretBlocked") {
        setPendingSecretFindings({
          workspaceId: wsId,
          resolutions,
          findings: res.secretFindings,
          mode: opts?.mode,
          selectedChangeIds: opts?.selectedChangeIds ?? null,
          commitMessage: opts?.commitMessage ?? null,
        });
        return;
      }
      const hasRemoteUpdate =
        res.summary.pulled > 0 ||
        res.summary.autoMerged > 0 ||
        res.summary.deleted > 0;
      if (hasRemoteUpdate || !opts?.silent) {
        loadHosts();
        loadResources();
      }
      setLastSyncedAtByWorkspace((prev) => ({ ...prev, [wsId]: Date.now() }));
      refreshWorkspaceSyncStatus(wsId, false);
      if (opts?.silent && !hasRemoteUpdate && res.warnings.length === 0) {
        return;
      }
      const msg = t.wsSyncedToast
        .replace("{p}", String(res.summary.pushed))
        .replace("{l}", String(res.summary.pulled))
        .replace("{m}", String(res.summary.autoMerged));
      setWorkspaceNotice(
        res.warnings.length > 0 ? `${msg} (${res.warnings.length} warning)` : msg,
      );
    },
    [loadHosts, loadResources, refreshWorkspaceSyncStatus, t.wsSyncedToast],
  );

  const handleSyncWorkspace = useCallback(
    async (opts?: {
      wsId?: string;
      mode?: WorkspaceSyncMode;
      selectedChangeIds?: string[] | null;
      commitMessage?: string | null;
      overrideSecretIds?: string[];
      silent?: boolean;
    }) => {
      const targetId = opts?.wsId ?? activeWorkspaceId;
      const mode: WorkspaceSyncMode = opts?.mode ?? "sync";
      setSyncingWorkspace(true);
      try {
        const res = await invoke<SyncWorkspaceResult>("sync_workspace", {
          workspaceId: targetId,
          mode,
          selectedChangeIds: opts?.selectedChangeIds ?? null,
          commitMessage: opts?.commitMessage ?? null,
          overrideSecretIds: opts?.overrideSecretIds ?? null,
        });
        applySyncOutcome(targetId, res, null, {
          mode,
          selectedChangeIds: opts?.selectedChangeIds ?? null,
          commitMessage: opts?.commitMessage ?? null,
          silent: opts?.silent,
        });
      } catch (err) {
        setWorkspaceNotice(String(err));
      } finally {
        setSyncingWorkspace(false);
      }
    },
    [activeWorkspaceId, applySyncOutcome],
  );

  const handleResolveSyncConflicts = useCallback(
    async (
      resolutions: SyncConflictResolution[],
      opts?: {
        wsId?: string;
        mode?: WorkspaceSyncMode;
        selectedChangeIds?: string[] | null;
        commitMessage?: string | null;
        overrideSecretIds?: string[];
      },
    ) => {
      const current = pendingSyncConflicts;
      const targetId = opts?.wsId ?? current?.workspaceId;
      if (!targetId) return;
      const mode = opts?.mode ?? current?.mode ?? "sync";
      const selectedChangeIds =
        opts?.selectedChangeIds !== undefined
          ? opts.selectedChangeIds
          : (current?.selectedChangeIds ?? null);
      const commitMessage =
        opts?.commitMessage !== undefined
          ? opts.commitMessage
          : (current?.commitMessage ?? null);
      setPendingSyncConflicts(null);
      setSyncingWorkspace(true);
      try {
        const res = await invoke<SyncWorkspaceResult>(
          "resolve_workspace_sync_conflicts",
          {
            workspaceId: targetId,
            resolutions,
            mode,
            selectedChangeIds,
            commitMessage,
            overrideSecretIds: opts?.overrideSecretIds ?? null,
          },
        );
        applySyncOutcome(targetId, res, resolutions, {
          mode,
          selectedChangeIds,
          commitMessage,
        });
      } catch (err) {
        setWorkspaceNotice(String(err));
      } finally {
        setSyncingWorkspace(false);
      }
    },
    [applySyncOutcome, pendingSyncConflicts],
  );

  const handleRevertSyncChanges = useCallback(
    async (changeIds: string[]) => {
      if (changeIds.length === 0) return;
      try {
        const status = await invoke<WorkspaceSyncStatus>(
          "revert_workspace_sync_changes",
          {
            workspaceId: activeWorkspaceId,
            changeIds,
          },
        );
        setWorkspaceSyncStatus(status);
        loadHosts();
        loadResources();
      } catch (err) {
        setWorkspaceNotice(String(err));
      }
    },
    [activeWorkspaceId, loadHosts, loadResources],
  );

  const handleOpenEditWorkspaceConfig = useCallback((ws: WorkspaceMeta) => {
    setWorkspaceConfigModal({ mode: "edit", workspace: ws });
  }, []);

  // Auto-pull active Shared Folder or Git workspace once on Desktop launch (pullOnly + silent)
  const autoSyncedWsRef = useRef(false);
  useEffect(() => {
    if (isMobileApp || autoSyncedWsRef.current) return;
    const shouldAuto =
      (activeWorkspace.sync.kind === "sharedFolder" &&
        activeWorkspace.sync.autoSyncOnLaunch) ||
      (activeWorkspace.sync.kind === "git" &&
        activeWorkspace.sync.autoPullOnLaunch);
    if (shouldAuto) {
      autoSyncedWsRef.current = true;
      void handleSyncWorkspace({
        wsId: activeWorkspace.id,
        mode: "pullOnly",
        silent: true,
      });
    }
  }, [activeWorkspace, handleSyncWorkspace, isMobileApp]);

  // Periodic auto-sync interval for active Git workspace on Desktop (silent pullOnly unless autoSyncOnChange is enabled)
  useEffect(() => {
    if (isMobileApp) return;
    if (activeWorkspace.sync.kind !== "git") return;
    const mins = activeWorkspace.sync.autoSyncIntervalMins ?? 0;
    if (mins <= 0) return;
    const syncCfg = activeWorkspace.sync;
    const timer = window.setInterval(() => {
      if (
        syncingWorkspace ||
        pendingSyncConflicts ||
        pendingSecretFindings
      ) {
        return;
      }
      void handleSyncWorkspace({
        wsId: activeWorkspace.id,
        mode: syncCfg.autoSyncOnChange && !syncCfg.readOnly ? "sync" : "pullOnly",
        silent: true,
      });
    }, mins * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [
    activeWorkspace,
    handleSyncWorkspace,
    isMobileApp,
    pendingSecretFindings,
    pendingSyncConflicts,
    syncingWorkspace,
  ]);

  // Refresh unsynced change count whenever workspace or local data changes
  useEffect(() => {
    refreshWorkspaceSyncStatus(
      activeWorkspace.id,
      activeWorkspace.sync.kind === "localOnly",
    );
  }, [activeWorkspace, hosts, resources, refreshWorkspaceSyncStatus]);

  // Track user interactions for smart idle auto-sync deferral
  useEffect(() => {
    if (isMobileApp) return;
    const syncCfg = activeWorkspace.sync;
    if (syncCfg.kind === "localOnly" || syncCfg.readOnly || !syncCfg.autoSyncOnChange) {
      return;
    }
    let lastRecorded = 0;
    const markActive = () => {
      const now = Date.now();
      if (now - lastRecorded > 500) {
        lastRecorded = now;
        lastInteractionAtRef.current = now;
      }
    };
    window.addEventListener("keydown", markActive, { passive: true });
    window.addEventListener("pointerdown", markActive, { passive: true });
    return () => {
      window.removeEventListener("keydown", markActive);
      window.removeEventListener("pointerdown", markActive);
    };
  }, [activeWorkspace, isMobileApp]);

  // Opt-in Smart Idle Auto-Sync (default OFF for both Shared Folder and Git)
  useEffect(() => {
    if (isMobileApp) return;
    const syncCfg = activeWorkspace.sync;
    if (syncCfg.kind === "localOnly" || syncCfg.readOnly) return;
    if (!syncCfg.autoSyncOnChange) return;
    if (
      syncingWorkspace ||
      pendingSyncConflicts ||
      pendingSecretFindings ||
      workspaceSyncStatus.pendingChanges <= 0 ||
      !workspaceSyncStatus.localHash ||
      workspaceSyncStatus.localHash === lastAutoSyncedHashRef.current
    ) {
      return;
    }
    const delayMs =
      (syncCfg.autoSyncDelaySecs ||
        (syncCfg.kind === "sharedFolder" ? 30 : 60)) * 1000;
    const targetHash = workspaceSyncStatus.localHash;
    const targetWsId = activeWorkspace.id;
    let timer: number | null = null;

    const isActivelyEditing = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el.isContentEditable
      );
    };

    const schedule = (ms: number) => {
      timer = window.setTimeout(() => {
        const idleElapsed = Date.now() - lastInteractionAtRef.current;
        if (isActivelyEditing() || idleElapsed < delayMs / 2) {
          schedule(Math.max(5000, Math.round(delayMs / 2)));
          return;
        }
        lastAutoSyncedHashRef.current = targetHash;
        void handleSyncWorkspace({
          wsId: targetWsId,
          mode: "sync",
          silent: true,
        });
      }, ms);
    };

    schedule(delayMs);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [
    activeWorkspace,
    handleSyncWorkspace,
    isMobileApp,
    pendingSecretFindings,
    pendingSyncConflicts,
    syncingWorkspace,
    workspaceSyncStatus,
  ]);

  // Once per launch (the ref also absorbs StrictMode's double effect); a webview
  // reload skips rules the backend still reports as running
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    invoke<ResourcesStoreData>("get_resources")
      .then(async (data) => {
        for (const rule of data.portForwardingRules) {
          if (!rule.autoStart || rule.status === "running") continue;
          // A failure is saved on the rule and shown on its card
          await invoke("toggle_port_forwarding_rule", {
            ruleId: rule.id,
            active: true,
          }).catch(() => undefined);
        }
        loadResources();
      })
      .catch(() => undefined);
  }, [loadResources]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null,
    [tabs, activeTabId],
  );

  const activeLeaf = useMemo(() => {
    if (!activeTab) return null;
    return (
      findLeafById(activeTab.root, activeTab.activePaneId) ??
      collectLeaves(activeTab.root)[0] ??
      null
    );
  }, [activeTab]);

  const activeTerminalHostId = useMemo(() => {
    if (!activeLeaf) return "local";
    if (activeLeaf.kind === "ssh" && activeLeaf.host) {
      return activeLeaf.host.id;
    }
    return "local";
  }, [activeLeaf]);

  const activeTelemetryLabel = useMemo(() => {
    if (activeLeaf?.kind === "ssh" && activeLeaf.host) {
      return `${activeLeaf.host.user}@${activeLeaf.host.alias || activeLeaf.host.hostname}`;
    }
    return "localhost";
  }, [activeLeaf]);

  const handleToggleHostMonitor = useCallback(
    async (hostId: string, enabled: boolean) => {
      const target = hosts.find((h) => h.id === hostId);
      if (!target) return;
      const updatedHost: HostEntry = { ...target, showStatus: enabled };
      setHosts((prev) =>
        prev.map((h) => (h.id === hostId ? updatedHost : h)),
      );
      try {
        const saved = await invoke<HostEntry[]>("save_host", {
          host: updatedHost,
          secret: null,
        });
        setHosts(saved);
      } catch {
        // keep optimistic state if save fails
      }
    },
    [hosts],
  );

  const handleRetryHostMonitor = useCallback((hostId: string) => {
    setTelemetryStatusMap((prev) => {
      const next = { ...prev };
      next[hostId] = { hostId, state: "connecting" };
      return next;
    });
    setMonitorRetryNonce((prev) => ({
      ...prev,
      [hostId]: (prev[hostId] ?? 0) + 1,
    }));
  }, []);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    listen<TelemetryStatusEvent>("telemetry-status", (event) => {
      if (!active) return;
      const payload = event.payload;
      if (!payload?.hostId) return;
      setTelemetryStatusMap((prev) => ({
        ...prev,
        [payload.hostId]: payload,
      }));
      if (
        payload.state === "offline" ||
        payload.state === "auth_error" ||
        payload.state === "missing_auth" ||
        payload.state === "unsupported"
      ) {
        setMetricsMap((prev) => {
          if (!(payload.hostId in prev)) return prev;
          const next = { ...prev };
          delete next[payload.hostId];
          return next;
        });
      }
    })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  // Determine which remote hosts need live telemetry right now:
  // - If viewing Dashboard: automatically poll all remote machines in the active workspace
  //   whose auto-update switch is enabled (without requiring tap-to-connect)
  // - If inside an SSH Terminal view AND `telemetryDrawerOpen` is true: poll `activeTerminalHostId`
  const monitoredHostIds = useMemo(() => {
    if (workspaceView === "dashboard") {
      const ids: string[] = [];
      for (const h of activeWorkspaceHosts) {
        if (h.showStatus !== false) {
          ids.push(h.id);
        }
      }
      return ids;
    }
    if (
      workspaceView === "terminal" &&
      telemetryDrawerOpen &&
      activeLeaf?.kind === "ssh" &&
      activeLeaf.status === "connected"
    ) {
      return [activeTerminalHostId];
    }
    return [];
  }, [
    workspaceView,
    activeWorkspaceHosts,
    telemetryDrawerOpen,
    activeLeaf,
    activeTerminalHostId,
  ]);

  const activeSubsRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const targetSet = new Set(monitoredHostIds);
    const intervalSecs = appSettings.dashboardRefreshSecs;
    const currentSubs = activeSubsRef.current;

    for (const [hostId, prevSubKey] of Array.from(currentSubs.entries())) {
      const nextSubKey = `${intervalSecs}:${monitorRetryNonce[hostId] ?? 0}`;
      if (!targetSet.has(hostId) || prevSubKey !== nextSubKey) {
        currentSubs.delete(hostId);
        invoke("unsubscribe_telemetry", { hostId }).catch(() => undefined);
      }
    }

    for (const hostId of targetSet) {
      const subKey = `${intervalSecs}:${monitorRetryNonce[hostId] ?? 0}`;
      if (currentSubs.has(hostId)) continue;
      currentSubs.set(hostId, subKey);

      const channel = new Channel<ServerMetrics>();
      channel.onmessage = (m) => {
        if (!activeSubsRef.current.has(m.hostId)) return;
        setTelemetryStatusMap((prev) => {
          const cur = prev[m.hostId];
          if (!cur || cur.state === "live") return prev;
          return { ...prev, [m.hostId]: { hostId: m.hostId, state: "live" } };
        });
        setMetricsMap((prev) => ({ ...prev, [m.hostId]: m }));
        setCpuHistoryMap((prev) => ({
          ...prev,
          [m.hostId]: [...(prev[m.hostId] ?? []).slice(-29), m.cpuPercent],
        }));
        const memPct =
          m.memTotalMb > 0 ? (m.memUsedMb / m.memTotalMb) * 100 : 0;
        setMemHistoryMap((prev) => ({
          ...prev,
          [m.hostId]: [...(prev[m.hostId] ?? []).slice(-29), memPct],
        }));
        setRxHistoryMap((prev) => ({
          ...prev,
          [m.hostId]: [...(prev[m.hostId] ?? []).slice(-29), m.netRxKbps],
        }));
        setTxHistoryMap((prev) => ({
          ...prev,
          [m.hostId]: [...(prev[m.hostId] ?? []).slice(-29), m.netTxKbps],
        }));
      };

      invoke("subscribe_telemetry", {
        hostId,
        intervalSecs,
        onMetrics: channel,
      }).catch(() => undefined);
    }
  }, [monitoredHostIds, appSettings.dashboardRefreshSecs, monitorRetryNonce]);

  useEffect(() => {
    const currentSubs = activeSubsRef.current;
    return () => {
      for (const hostId of Array.from(currentSubs.keys())) {
        invoke("unsubscribe_telemetry", { hostId }).catch(() => undefined);
      }
      currentSubs.clear();
    };
  }, []);

  const handleOpenLocalTab = useCallback(() => {
    const leaf = createLocalLeaf("Local Shell");
    const newTab: WorkspaceTab = {
      id: `tab-${leaf.paneId}`,
      title: leaf.title,
      root: leaf,
      activePaneId: leaf.paneId,
    };
    setTabs((prev) => [...prev, newTab]);
    navigateTo({ view: "terminal", tabId: newTab.id }, "jump");
  }, [navigateTo]);
  const openLocalTab = isMobileApp ? undefined : handleOpenLocalTab;

  const handleConnectHostTab = useCallback(
    (host: HostEntry, passwordOverride?: string) => {
      if (!host.id.startsWith("quick:")) {
        setRecentHostIds((prev) => {
          const next = [host.id, ...prev.filter((id) => id !== host.id)].slice(
            0,
            10,
          );
          try {
            localStorage.setItem("ssh-box:recent-hosts", JSON.stringify(next));
          } catch {
            // ignore storage errors
          }
          return next;
        });
      }
      const leaf = createSshLeaf(host, passwordOverride);
      const newTab: WorkspaceTab = {
        id: `tab-${leaf.paneId}`,
        title: host.alias || `${host.user}@${host.hostname}`,
        root: leaf,
        activePaneId: leaf.paneId,
      };
      setTabs((prev) => [...prev, newTab]);
      if (appSettings.autoOpenMonitorOnSsh) {
        setAiDrawerOpen(false);
        setNoteDrawerOpen(false);
        setTelemetryDrawerOpen(true);
      }
      navigateTo({ view: "terminal", tabId: newTab.id }, "jump");
    },
    [appSettings.autoOpenMonitorOnSsh, navigateTo],
  );

  useEffect(() => {
    if (!workspacesOpen && !toolsMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        workspacesOpen &&
        workspacesMenuRef.current &&
        !workspacesMenuRef.current.contains(target)
      ) {
        setWorkspacesOpen(false);
      }
      if (
        toolsMenuOpen &&
        toolsMenuRef.current &&
        !toolsMenuRef.current.contains(target)
      ) {
        setToolsMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setWorkspacesOpen(false);
        setToolsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [workspacesOpen, toolsMenuOpen]);

  useEffect(() => {
    if (workspaceView !== "terminal") {
      setToolsMenuOpen(false);
    }
  }, [workspaceView]);

  useEffect(() => {
    if (!workspaceNotice) return;
    const timer = setTimeout(() => setWorkspaceNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [workspaceNotice]);

  const handleSaveCurrentWorkspace = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const name = workspaceNameInput.trim();
      if (!name || tabs.length === 0) return;
      const existing = (activeWorkspaceResources.savedWorkspaces ?? []).find(
        (w) => w.name.trim().toLowerCase() === name.toLowerCase(),
      );
      const snapshot = serializeTabsToWorkspace(tabs, activeTabId);
      const payload: SavedWorkspace = {
        id: existing?.id ?? "",
        name: existing?.name ?? name,
        remark: existing?.remark ?? "",
        tabs: snapshot.tabs,
        activeTabIndex: snapshot.activeTabIndex,
        createdDate: existing?.createdDate ?? 0,
        workspaceId: existing?.workspaceId ?? activeWorkspaceId,
      };
      try {
        const next = await invoke<ResourcesStoreData>("save_workspace", {
          workspace: payload,
        });
        setResources(next);
        setWorkspaceNameInput("");
        setWorkspaceNotice(t.workspaceSavedToast.replace("{name}", payload.name));
      } catch (err) {
        setWorkspaceNotice(String(err));
      }
    },
    [
      workspaceNameInput,
      tabs,
      activeTabId,
      activeWorkspaceResources.savedWorkspaces,
      activeWorkspaceId,
      t.workspaceSavedToast,
    ],
  );

  const handleOverwriteWorkspace = useCallback(
    async (ws: SavedWorkspace) => {
      if (tabs.length === 0) return;
      const snapshot = serializeTabsToWorkspace(tabs, activeTabId);
      const payload: SavedWorkspace = {
        ...ws,
        tabs: snapshot.tabs,
        activeTabIndex: snapshot.activeTabIndex,
      };
      try {
        const next = await invoke<ResourcesStoreData>("save_workspace", {
          workspace: payload,
        });
        setResources(next);
        setWorkspaceNotice(t.workspaceSavedToast.replace("{name}", ws.name));
      } catch (err) {
        setWorkspaceNotice(String(err));
      }
    },
    [tabs, activeTabId, t.workspaceSavedToast],
  );

  const handleLaunchWorkspace = useCallback(
    (ws: SavedWorkspace) => {
      const result = materializeWorkspaceTabs(ws, hosts, !isMobileApp);
      if (result.tabs.length > 0) {
        setTabs((prev) => [...prev, ...result.tabs]);
        navigateTo({ view: "terminal", tabId: result.activeTabId }, "jump");
      }
      if (result.skippedPanes > 0) {
        setWorkspaceNotice(
          t.workspaceSkippedNotice.replace("{n}", String(result.skippedPanes)),
        );
      }
      setWorkspacesOpen(false);
    },
    [hosts, isMobileApp, navigateTo, t.workspaceSkippedNotice],
  );

  const handleDeleteWorkspace = useCallback(async (workspaceId: string) => {
    try {
      const next = await invoke<ResourcesStoreData>("delete_workspace", {
        workspaceId,
      });
      setResources(next);
    } catch (err) {
      setWorkspaceNotice(String(err));
    }
  }, []);

  const handleSaveQuickConnectHost = useCallback(
    async (quickHost: HostEntry): Promise<HostEntry | null> => {
      const toSave: HostEntry = {
        ...quickHost,
        id: "",
        source: "custom",
        group: quickHost.group || "Quick Connect",
        showStatus: true,
        workspaceId: activeWorkspaceId,
      };
      const updated = await invoke<HostEntry[]>("save_host", {
        host: toSave,
        secret: null,
      });
      setHosts(updated);
      const saved =
        updated.find(
          (h) =>
            h.source === "custom" &&
            h.hostname === quickHost.hostname &&
            h.user === quickHost.user &&
            h.port === quickHost.port,
        ) ?? null;
      if (saved) {
        setTabs((prev) =>
          prev.map((tab) => ({
            ...tab,
            root: (function replaceQuickHost(node: typeof tab.root): typeof tab.root {
              if (node.type === "leaf") {
                return node.host?.id === quickHost.id
                  ? { ...node, host: saved }
                  : node;
              }
              return {
                ...node,
                first: replaceQuickHost(node.first),
                second: replaceQuickHost(node.second),
              };
            })(tab.root),
          })),
        );
      }
      return saved;
    },
    [],
  );

  const handleOpenCommandTab = useCallback(
    (hostId: string, title: string, startupCommand: string) => {
      const host = hosts.find((h) => h.id === hostId);
      const base =
        hostId === "local"
          ? createLocalLeaf(title)
          : host && createSshLeaf(host);
      if (!base) return;
      const leaf = { ...base, title, startupCommand };
      const newTab: WorkspaceTab = {
        id: `tab-${leaf.paneId}`,
        title,
        root: leaf,
        activePaneId: leaf.paneId,
      };
      setTabs((prev) => [...prev, newTab]);
      navigateTo({ view: "terminal", tabId: newTab.id }, "jump");
    },
    [hosts, navigateTo],
  );

  const handleSplitPane = useCallback(
    (
      paneId: string,
      direction: "horizontal" | "vertical",
      sourceLeaf: LeafPaneNode,
    ) => {
      const newLeaf =
        sourceLeaf.kind === "ssh" && sourceLeaf.host
          ? createSshLeaf(sourceLeaf.host, sourceLeaf.passwordOverride)
          : createLocalLeaf("Local Shell");

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTabId) return tab;
          return {
            ...tab,
            root: splitPaneInTree(tab.root, paneId, direction, newLeaf),
            activePaneId: newLeaf.paneId,
          };
        }),
      );
      setWorkspaceView("terminal");
    },
    [activeTabId],
  );

  const handleClosePane = useCallback(
    (paneId: string) => {
      invoke("close_pane", { paneId }).catch(() => undefined);

      const prevTabs = tabsRef.current;
      const currentTab = prevTabs.find((t) => t.id === activeTabId);
      if (!currentTab) return;

      const nextRoot = removePaneFromTree(currentTab.root, paneId);
      if (!nextRoot) {
        const remainingTabs = prevTabs.filter((t) => t.id !== activeTabId);
        setTabs(remainingTabs);
        if (remainingTabs.length === 0) {
          setActiveTabId("");
          setTelemetryDrawerOpen(false);
          setNoteDrawerOpen(false);
          replaceCurrentLocation(lastHomeLocationRef.current, "system");
          return;
        }
        const fallbackTabId = remainingTabs[remainingTabs.length - 1].id;
        replaceCurrentLocation({ view: "terminal", tabId: fallbackTabId }, "tab");
        return;
      }

      const remainingLeaves = collectLeaves(nextRoot);
      const nextActivePaneId = remainingLeaves.some(
        (l) => l.paneId === currentTab.activePaneId,
      )
        ? currentTab.activePaneId
        : (remainingLeaves[0]?.paneId ?? "");

      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTabId
            ? {
                ...t,
                root: nextRoot,
                activePaneId: nextActivePaneId,
              }
            : t,
        ),
      );
    },
    [activeTabId, replaceCurrentLocation],
  );

  const handleCloseTab = useCallback(
    (tabId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      const prevTabs = tabsRef.current;
      const targetTab = prevTabs.find((t) => t.id === tabId);
      if (targetTab) {
        for (const leaf of collectLeaves(targetTab.root)) {
          invoke("close_pane", { paneId: leaf.paneId }).catch(() => undefined);
        }
      }
      const remaining = prevTabs.filter((t) => t.id !== tabId);
      setTabs(remaining);
      if (remaining.length === 0) {
        setActiveTabId("");
        setTelemetryDrawerOpen(false);
        setNoteDrawerOpen(false);
        if (workspaceView === "terminal") {
          replaceCurrentLocation(lastHomeLocationRef.current, "system");
        }
        return;
      }
      if (tabId === activeTabId) {
        const fallbackTabId = remaining[remaining.length - 1].id;
        if (workspaceView === "terminal") {
          replaceCurrentLocation({ view: "terminal", tabId: fallbackTabId }, "tab");
        } else {
          setActiveTabId(fallbackTabId);
        }
      }
    },
    [activeTabId, replaceCurrentLocation, workspaceView],
  );

  const handleFocusPane = useCallback(
    (paneId: string) => {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTabId ? { ...t, activePaneId: paneId } : t,
        ),
      );
    },
    [activeTabId],
  );

  const handleUpdateLeafStatus = useCallback(
    (
      paneId: string,
      status: PaneStatus,
      extra?: {
        errorMessage?: string;
        fingerprint?: string;
        passwordOverride?: string;
      },
    ) => {
      setTabs((prev) =>
        prev.map((t) => ({
          ...t,
          root: updateLeafInTree(t.root, paneId, (leaf) => ({
            ...leaf,
            status,
            errorMessage:
              extra && "errorMessage" in extra
                ? extra.errorMessage
                : leaf.errorMessage,
            fingerprint: extra?.fingerprint ?? leaf.fingerprint,
            passwordOverride: extra?.passwordOverride ?? leaf.passwordOverride,
          })),
        })),
      );
    },
    [],
  );

  const handleTriggerReconnect = useCallback(
    (paneId: string, passwordOverride?: string) => {
      setTabs((prev) =>
        prev.map((t) => ({
          ...t,
          root: updateLeafInTree(t.root, paneId, (leaf) => ({
            ...leaf,
            status: "connecting",
            errorMessage: undefined,
            passwordOverride: passwordOverride ?? leaf.passwordOverride,
            reconnectNonce: leaf.reconnectNonce + 1,
          })),
        })),
      );
    },
    [],
  );

  const handleResizeSplit = useCallback(
    (splitId: string, ratio: number) => {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTabId
            ? { ...t, root: updateSplitRatioInTree(t.root, splitId, ratio) }
            : t,
        ),
      );
    },
    [activeTabId],
  );

  const handleSaveHost = useCallback(
    async (host: HostEntry, secret?: string) => {
      const payload: HostEntry = {
        ...host,
        workspaceId: host.workspaceId || activeWorkspaceId,
      };
      const updated = await invoke<HostEntry[]>("save_host", {
        host: payload,
        secret: secret ?? null,
      });
      setHosts(updated);
      if (payload.showStatus !== false) {
        handleRetryHostMonitor(payload.id);
      }
    },
    [activeWorkspaceId, handleRetryHostMonitor],
  );

  const handleDeleteHost = useCallback(async (hostId: string) => {
    const updated = await invoke<HostEntry[]>("delete_host", { hostId });
    setHosts(updated);
  }, []);

  const handleSaveHostNote = useCallback(async (hostId: string, note: string) => {
    const updated = await invoke<HostEntry[]>("update_host_note", {
      hostId,
      note,
    });
    setHosts(updated);
  }, []);

  const handlePasteToActiveTerminal = useCallback(
    (rawCode: string) => {
      if (!activeLeaf) return;
      const stripped = rawCode.replace(/[\r\n]+$/, "");
      if (!stripped) return;
      const normalized = normalizeTerminalInput(stripped);
      const bytes = Array.from(new TextEncoder().encode(normalized));
      invoke("write_pane_input", {
        paneId: activeLeaf.paneId,
        data: bytes,
      }).catch(() => undefined);
    },
    [activeLeaf],
  );

  const broadcastTargetPaneIds = useMemo(() => {
    if (broadcastMode === "off") return undefined;
    if (broadcastMode === "tab") {
      if (!activeTab) return undefined;
      return collectLeaves(activeTab.root).map((l) => l.paneId);
    }
    const allIds: string[] = [];
    for (const tab of tabs) {
      for (const l of collectLeaves(tab.root)) {
        allIds.push(l.paneId);
      }
    }
    return allIds;
  }, [broadcastMode, activeTab, tabs]);

  const sendCommandToTargetPanes = useCallback(
    (rawCode: string) => {
      const normalized = normalizeTerminalInput(rawCode);
      const payload = normalized.endsWith("\n") ? normalized : `${normalized}\n`;
      const bytes = Array.from(new TextEncoder().encode(payload));
      const targets =
        broadcastTargetPaneIds && broadcastTargetPaneIds.length > 0
          ? broadcastTargetPaneIds
          : activeLeaf
            ? [activeLeaf.paneId]
            : [];
      for (const paneId of targets) {
        invoke("write_pane_input", { paneId, data: bytes }).catch(
          () => undefined,
        );
      }
      if (activeLeaf) {
        navigateTo({ view: "terminal", tabId: activeTabId }, "jump");
      }
    },
    [activeLeaf, activeTabId, broadcastTargetPaneIds, navigateTo],
  );

  const handleRunSnippetInActivePane = useCallback(
    (code: string, snippetName = "Snippet") => {
      const vars = extractSnippetVariableDefs(code);
      if (vars.length > 0) {
        const initialValues: Record<string, string> = {};
        for (const v of vars) initialValues[v.name] = v.defaultValue;
        setPendingVarSnippet({
          name: snippetName,
          code,
          vars,
          values: initialValues,
        });
        return;
      }
      sendCommandToTargetPanes(code);
    },
    [sendCommandToTargetPanes],
  );

  const quickConnectTarget = useMemo(
    () => parseQuickConnectInput(commandPaletteQuery),
    [commandPaletteQuery],
  );

  const paletteQueryLower = commandPaletteQuery.trim().toLowerCase();

  const paletteShowLocalShell = Boolean(
    openLocalTab &&
      (!paletteQueryLower ||
        t.newLocalShell.toLowerCase().includes(paletteQueryLower)),
  );

  const paletteFilteredHosts = useMemo(() => {
    const filtered = hosts.filter((h) => {
      if (!paletteQueryLower) return true;
      return (
        h.alias.toLowerCase().includes(paletteQueryLower) ||
        h.hostname.toLowerCase().includes(paletteQueryLower) ||
        h.user.toLowerCase().includes(paletteQueryLower) ||
        h.group.toLowerCase().includes(paletteQueryLower) ||
        (h.note ?? "").toLowerCase().includes(paletteQueryLower)
      );
    });
    if (recentHostIds.length === 0) return filtered;
    const rank = new Map(recentHostIds.map((id, i) => [id, i]));
    return [...filtered].sort((a, b) => {
      const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }, [hosts, paletteQueryLower, recentHostIds]);

  const paletteFilteredSnippets = useMemo(
    () =>
      resources.snippets.filter((s) => {
        if (!paletteQueryLower) return true;
        return (
          s.name.toLowerCase().includes(paletteQueryLower) ||
          s.code.toLowerCase().includes(paletteQueryLower)
        );
      }),
    [resources.snippets, paletteQueryLower],
  );

  const paletteFilteredRules = useMemo(
    () =>
      resources.portForwardingRules.filter((r) => {
        if (!paletteQueryLower) return true;
        return (
          r.name.toLowerCase().includes(paletteQueryLower) ||
          r.localHost.toLowerCase().includes(paletteQueryLower) ||
          r.targetHost.toLowerCase().includes(paletteQueryLower)
        );
      }),
    [resources.portForwardingRules, paletteQueryLower],
  );

  const paletteFilteredWorkspaces = useMemo(
    () =>
      (resources.savedWorkspaces ?? []).filter((w) => {
        if (!paletteQueryLower) return true;
        return (
          w.name.toLowerCase().includes(paletteQueryLower) ||
          (w.remark ?? "").toLowerCase().includes(paletteQueryLower)
        );
      }),
    [resources.savedWorkspaces, paletteQueryLower],
  );

  type PaletteItem =
    | { kind: "quickConnect"; id: string; target: QuickConnectTarget }
    | { kind: "localShell"; id: string }
    | { kind: "workspace"; id: string; workspace: SavedWorkspace }
    | { kind: "host"; id: string; host: HostEntry }
    | { kind: "snippet"; id: string; snippet: SnippetItem }
    | {
        kind: "portForward";
        id: string;
        rule: ResourcesStoreData["portForwardingRules"][number];
      };

  const paletteItems = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];
    if (quickConnectTarget) {
      list.push({
        kind: "quickConnect",
        id: "quick-connect",
        target: quickConnectTarget,
      });
    }
    if (paletteShowLocalShell) {
      list.push({ kind: "localShell", id: "local-shell" });
    }
    for (const w of paletteFilteredWorkspaces) {
      list.push({ kind: "workspace", id: `ws:${w.id}`, workspace: w });
    }
    for (const h of paletteFilteredHosts) {
      list.push({ kind: "host", id: `host:${h.id}`, host: h });
    }
    for (const s of paletteFilteredSnippets) {
      list.push({ kind: "snippet", id: `snippet:${s.id}`, snippet: s });
    }
    for (const r of paletteFilteredRules) {
      list.push({ kind: "portForward", id: `pf:${r.id}`, rule: r });
    }
    return list;
  }, [
    quickConnectTarget,
    paletteShowLocalShell,
    paletteFilteredWorkspaces,
    paletteFilteredHosts,
    paletteFilteredSnippets,
    paletteFilteredRules,
  ]);

  useEffect(() => {
    if (commandPaletteOpen) {
      setCommandPaletteIndex(0);
    }
  }, [commandPaletteOpen, commandPaletteQuery]);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    const clamped = Math.min(
      commandPaletteIndex,
      Math.max(0, paletteItems.length - 1),
    );
    if (clamped !== commandPaletteIndex) {
      setCommandPaletteIndex(clamped);
    }
    const el = document.querySelector(`[data-palette-index="${clamped}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [commandPaletteOpen, commandPaletteIndex, paletteItems.length]);

  const executePaletteItem = useCallback(
    async (item: PaletteItem, opts?: { shiftKey?: boolean }) => {
      if (item.kind === "quickConnect") {
        setCommandPaletteOpen(false);
        handleConnectHostTab(buildQuickConnectHost(item.target));
      } else if (item.kind === "localShell") {
        setCommandPaletteOpen(false);
        openLocalTab?.();
      } else if (item.kind === "workspace") {
        setCommandPaletteOpen(false);
        handleLaunchWorkspace(item.workspace);
      } else if (item.kind === "host") {
        setCommandPaletteOpen(false);
        if (opts?.shiftKey) {
          navigateTo(
            { view: "resources", subTab: "sftp", hostId: item.host.id },
            "palette",
          );
        } else {
          handleConnectHostTab(item.host);
        }
      } else if (item.kind === "snippet") {
        setCommandPaletteOpen(false);
        handleRunSnippetInActivePane(item.snippet.code, item.snippet.name);
      } else if (item.kind === "portForward") {
        try {
          const isActive =
            item.rule.status === "running" || item.rule.status === "reconnecting";
          const next = await invoke<ResourcesStoreData>(
            "toggle_port_forwarding_rule",
            {
              ruleId: item.rule.id,
              active: !isActive,
            },
          );
          setResources(next);
        } catch {
          // ignore
        }
      }
    },
    [handleConnectHostTab, handleLaunchWorkspace, handleRunSnippetInActivePane, navigateTo, openLocalTab],
  );

  // Runs during render (idempotent) so hints rendered below already show the new keys.
  useMemo(
    () => setShortcutOverrides(appSettings.shortcuts),
    [appSettings.shortcuts],
  );

  // Global keyboard shortcuts. Terminal-only actions (copy, find, clear...) run in TerminalPane.
  useEffect(() => {
    const zoom = (delta: number | null) =>
      setThemeConfig((prev) => ({
        ...prev,
        fontSize:
          delta === null
            ? DEFAULT_TERMINAL_THEME.fontSize
            : Math.max(10, Math.min(22, prev.fontSize + delta)),
      }));
    const showTab = (index: number) => {
      const tab = tabs[(index + tabs.length) % tabs.length];
      if (!tab) return;
      navigateTo({ view: "terminal", tabId: tab.id }, "tab");
    };
    const focusPane = (step: number) => {
      if (!activeTab || !activeLeaf || workspaceView !== "terminal") return;
      const leaves = collectLeaves(activeTab.root);
      const i = leaves.findIndex((l) => l.paneId === activeLeaf.paneId);
      handleFocusPane(leaves[(i + step + leaves.length) % leaves.length].paneId);
    };
    const tabIndex = tabs.findIndex((t) => t.id === activeTab?.id);

    const onKeyDown = (e: KeyboardEvent) => {
      const action = matchShortcut(e);
      if (!action) return;

      switch (action) {
        case "zoomIn":
          zoom(1);
          break;
        case "zoomOut":
          zoom(-1);
          break;
        case "zoomReset":
          zoom(null);
          break;
        case "commandPalette":
          setCommandPaletteOpen((prev) => !prev);
          setCommandPaletteQuery("");
          break;
        case "splitVertical":
        case "splitHorizontal":
          if (activeLeaf && workspaceView === "terminal") {
            handleSplitPane(
              activeLeaf.paneId,
              action === "splitVertical" ? "vertical" : "horizontal",
              activeLeaf,
            );
          }
          break;
        case "closePane":
          if (activeLeaf && workspaceView === "terminal") {
            handleClosePane(activeLeaf.paneId);
          }
          break;
        case "newLocalTab":
          openLocalTab?.();
          break;
        case "nextTab":
          showTab(tabIndex + 1);
          break;
        case "prevTab":
          showTab(tabIndex - 1);
          break;
        case "nextPane":
          focusPane(1);
          break;
        case "prevPane":
          focusPane(-1);
          break;
        case "toggleMonitor":
          if (workspaceView === "terminal" && activeLeaf?.kind === "ssh") {
            setTelemetryDrawerOpen((prev) => {
              const next = !prev;
              if (next) {
                setAiDrawerOpen(false);
                setNoteDrawerOpen(false);
              }
              return next;
            });
          }
          break;
        case "toggleSidebar":
          if (workspaceView !== "terminal") {
            handleToggleSidebar();
          }
          break;
        case "openSettings":
          if (workspaceView === "settings") {
            const back = peekBackNav(navHistoryRef.current, isNavLocationValid);
            if (back) handleNavigateBack();
            else navigateTo(beforeSettingsLocationRef.current, "sidebar");
          } else {
            navigateTo({ view: "settings", section: settingsSection }, "sidebar");
          }
          break;
        case "navigateBack":
          handleNavigateBack();
          break;
        case "navigateForward":
          handleNavigateForward();
          break;
        default:
          if (!action.startsWith("goToTab")) return;
          if (Number(action.slice(7)) <= tabs.length) {
            showTab(Number(action.slice(7)) - 1);
          }
      }
      e.preventDefault();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    tabs,
    activeTab,
    activeLeaf,
    workspaceView,
    settingsSection,
    handleSplitPane,
    handleClosePane,
    handleFocusPane,
    handleToggleSidebar,
    handleNavigateBack,
    handleNavigateForward,
    isNavLocationValid,
    navigateTo,
    openLocalTab,
  ]);

  const hasBlockingOverlay = Boolean(
    commandPaletteOpen ||
      workspaceConfigModal ||
      pendingSyncConflicts ||
      pendingSecretFindings ||
      changelogModal ||
      sessionLogsModalOpen ||
      pendingVarSnippet,
  );

  // Mouse side buttons (Back = 3, Forward = 4)
  useEffect(() => {
    const onMouseUp = (e: MouseEvent) => {
      if (e.defaultPrevented || hasBlockingOverlay) return;
      if (e.button === 3) {
        e.preventDefault();
        handleNavigateBack();
      } else if (e.button === 4) {
        e.preventDefault();
        handleNavigateForward();
      }
    };
    window.addEventListener("mouseup", onMouseUp);
    return () => window.removeEventListener("mouseup", onMouseUp);
  }, [hasBlockingOverlay, handleNavigateBack, handleNavigateForward]);

  const currentTerminalMetrics = metricsMap[activeTerminalHostId] ?? null;
  const activeTerminalHost = useMemo(
    () => hosts.find((h) => h.id === activeTerminalHostId) ?? null,
    [hosts, activeTerminalHostId],
  );
  const noteDrawerEmptyReason: "noHost" | "unsavedHost" = !activeLeaf
    ? "noHost"
    : "unsavedHost";

  const isTopologyView =
    workspaceView === "resources" && resourceSubTab === "topology";

  const isHubDockerView =
    workspaceView === "dashboard" &&
    inspectedHostId !== null &&
    machineDetailTab === "docker";

  const aiDrawerAllowed =
    (workspaceView === "terminal" && Boolean(activeLeaf)) ||
    isHubDockerView ||
    isTopologyView;

  const isAiTuiMode = appSettings.aiPreferredMode === "tui";

  const allPaneEntries = useMemo(() => {
    const map = new Map<
      string,
      {
        leaf: LeafPaneNode;
        tab: WorkspaceTab;
        paneIndex: number;
        totalPanesInTab: number;
      }
    >();
    for (const tab of tabs) {
      const leaves = collectLeaves(tab.root);
      const totalPanesInTab = leaves.length;
      leaves.forEach((leaf, idx) => {
        map.set(leaf.paneId, {
          leaf,
          tab,
          paneIndex: idx + 1,
          totalPanesInTab,
        });
      });
    }
    return map;
  }, [tabs]);

  const openPaneIds = useMemo(
    () => Array.from(allPaneEntries.keys()),
    [allPaneEntries],
  );

  // Keep Terminal AI pinned to a single valid pane; reset pin when drawer closes so reopening binds freshly.
  useEffect(() => {
    if (!aiDrawerOpen) {
      if (aiPinnedPaneId !== null) setAiPinnedPaneId(null);
      return;
    }
    if (!isAiTuiMode) return;
    if (!aiPinnedPaneId || !allPaneEntries.has(aiPinnedPaneId)) {
      const fallback = activeLeaf?.paneId ?? null;
      if (fallback !== aiPinnedPaneId) setAiPinnedPaneId(fallback);
    }
  }, [aiDrawerOpen, isAiTuiMode, aiPinnedPaneId, allPaneEntries, activeLeaf]);

  const effectiveAiEntry = useMemo(() => {
    if (isAiTuiMode && aiPinnedPaneId && allPaneEntries.has(aiPinnedPaneId)) {
      return allPaneEntries.get(aiPinnedPaneId)!;
    }
    if (activeLeaf && allPaneEntries.has(activeLeaf.paneId)) {
      return allPaneEntries.get(activeLeaf.paneId)!;
    }
    return null;
  }, [isAiTuiMode, aiPinnedPaneId, allPaneEntries, activeLeaf]);

  const effectiveAiLeaf = effectiveAiEntry?.leaf ?? activeLeaf;
  const effectiveAiHostId =
    effectiveAiLeaf?.kind === "ssh" && effectiveAiLeaf.host
      ? effectiveAiLeaf.host.id
      : "local";
  const effectiveAiMetrics = metricsMap[effectiveAiHostId] ?? null;

  const formatLeafHostLabel = (leaf: LeafPaneNode | null): string =>
    leaf?.kind === "ssh" && leaf.host
      ? `${leaf.host.user}@${leaf.host.alias || leaf.host.hostname}`
      : "Local";

  const currentAiContext = useMemo<AgentActiveContext>(() => {
    const hubDockerHost =
      isHubDockerView && inspectedHostId
        ? hosts.find((h) => h.id === inspectedHostId) ?? null
        : null;
    const containerHost =
      aiActiveContainer?.hostId &&
      aiActiveContainer.hostId !== "local" &&
      (workspaceView !== "terminal" || effectiveAiLeaf?.kind !== "ssh")
        ? hosts.find((h) => h.id === aiActiveContainer.hostId) ?? null
        : hubDockerHost;
    const activeTags = containerHost
      ? containerHost.tags ?? []
      : effectiveAiLeaf?.kind === "ssh" && effectiveAiLeaf.host?.tags
        ? effectiveAiLeaf.host.tags
        : [];
    const activeHostId = containerHost
      ? containerHost.id
      : effectiveAiLeaf?.kind === "ssh" && effectiveAiLeaf.host
        ? effectiveAiLeaf.host.id
        : effectiveAiHostId || "local";
    const activeHostLabel = containerHost
      ? `${containerHost.user}@${containerHost.alias || containerHost.hostname}`
      : effectiveAiLeaf?.kind === "ssh" && effectiveAiLeaf.host
        ? `${effectiveAiLeaf.host.user}@${effectiveAiLeaf.host.alias || effectiveAiLeaf.host.hostname}`
        : effectiveAiHostId && effectiveAiHostId !== "local"
          ? effectiveAiHostId
          : "Local";
    const scopedMetrics = containerHost
      ? metricsMap[containerHost.id] ?? null
      : effectiveAiMetrics;
    return {
      activePaneId: effectiveAiLeaf?.paneId ?? null,
      paneKind: effectiveAiLeaf?.kind ?? null,
      hostId: activeHostId,
      hostLabel: activeHostLabel,
      hostTags: activeTags,
      osInfo: scopedMetrics?.osName ?? null,
      activeContainerId: isTopologyView ? null : (aiActiveContainer?.id ?? null),
      activeContainerName: isTopologyView ? null : (aiActiveContainer?.name ?? null),
      contextSharingEnabled: aiContextSharingEnabled,
      workspaceScope: isTopologyView ? "topology" : "host",
      topologyShareNotes,
      topologyContext: isTopologyView ? topologyContext : null,
      openPanes: [],
      latestMetrics:
        !isTopologyView && aiContextSharingEnabled ? scopedMetrics : null,
    };
  }, [
    hosts,
    workspaceView,
    isTopologyView,
    isHubDockerView,
    inspectedHostId,
    effectiveAiLeaf,
    effectiveAiHostId,
    effectiveAiMetrics,
    metricsMap,
    aiActiveContainer,
    aiContextSharingEnabled,
    topologyShareNotes,
    topologyContext,
  ]);

  const aiBoundPaneId =
    aiDrawerOpen && aiDrawerAllowed && workspaceView === "terminal"
      ? (effectiveAiLeaf?.paneId ?? null)
      : null;

  const aiPaneBadge =
    workspaceView === "terminal" &&
    effectiveAiEntry &&
    effectiveAiEntry.totalPanesInTab > 1
      ? `#${effectiveAiEntry.paneIndex}`
      : null;

  const aiFocusedSwitchTarget = useMemo<AiSwitchTargetInfo | null>(() => {
    if (!isAiTuiMode || workspaceView !== "terminal" || !effectiveAiEntry) {
      return null;
    }
    const focusedEntry = activeLeaf
      ? allPaneEntries.get(activeLeaf.paneId) ?? null
      : null;
    if (!focusedEntry || focusedEntry.leaf.paneId === effectiveAiEntry.leaf.paneId) {
      return null;
    }
    return {
      paneBadge:
        focusedEntry.totalPanesInTab > 1
          ? `#${focusedEntry.paneIndex}`
          : null,
      hostLabel: formatLeafHostLabel(focusedEntry.leaf),
      isOtherTab: focusedEntry.tab.id !== effectiveAiEntry.tab.id,
      tabTitle: focusedEntry.tab.title,
    };
  }, [isAiTuiMode, workspaceView, effectiveAiEntry, activeLeaf, allPaneEntries]);

  const aiScopeKey = isTopologyView
    ? `topology:${topologyContext?.activeDiagram?.id || "empty"}`
    : isHubDockerView
      ? aiActiveContainer
        ? `docker:${aiActiveContainer.id}`
        : `docker:${inspectedHostId}`
      : (effectiveAiLeaf?.paneId ?? "default");

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    listen<TopologyAiProposal>("agent:topology-patch-proposed", (event) => {
      setPendingTopologyProposals((prev) =>
        prev.some((p) => p.proposalId === event.payload.proposalId)
          ? prev
          : [...prev, event.payload],
      );
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  const handleDismissTopologyProposal = useCallback((proposalId: string) => {
    setPendingTopologyProposals((prev) =>
      prev.filter((p) => p.proposalId !== proposalId),
    );
  }, []);

  const handleApplyTopologyProposalFromDrawer = useCallback(
    (proposalId: string) => {
      const handler = topologyApplyHandlerRef.current;
      if (handler) {
        void handler(proposalId);
      }
    },
    [],
  );

  useEffect(() => {
    invoke("update_agent_policy", {
      policy: appSettings.aiExecutionPolicy,
      protectProdHosts: appSettings.aiProtectProdHosts,
    }).catch(() => undefined);
  }, [appSettings.aiExecutionPolicy, appSettings.aiProtectProdHosts]);

  useEffect(() => {
    if (!aiDrawerOpen) return;
    invoke("sync_agent_context", { context: currentAiContext }).catch(
      () => undefined,
    );
  }, [aiDrawerOpen, currentAiContext]);

  const navItems: {
    id: TabResources;
    tabs?: TabResources[];
    label: string;
    count?: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: "machines",
      label: t.navMachines,
      count: activeWorkspaceHosts.length,
      icon: <Server className="w-4 h-4 text-emerald-400" />,
    },
    {
      id: "topology",
      label: t.navTopology,
      count: (activeWorkspaceResources.topologies ?? []).length,
      icon: <Network className="w-4 h-4 text-violet-400" />,
    },
    {
      id: "identities",
      tabs: KEYCHAIN_TABS,
      label: t.navKeychain,
      count:
        activeWorkspaceResources.identities.length +
        activeWorkspaceResources.sshKeys.length,
      icon: <KeyRound className="w-4 h-4 text-amber-400" />,
    },
    {
      id: "snippets",
      label: t.navSnippets,
      count: activeWorkspaceResources.snippets.length,
      icon: <Code2 className="w-4 h-4 text-pink-400" />,
    },
    {
      id: "portForwarding",
      label: t.navPortForwarding,
      count: activeWorkspaceResources.portForwardingRules.length,
      icon: <Waypoints className="w-4 h-4 text-indigo-400" />,
    },
    {
      id: "sftp",
      label: t.navSftp,
      icon: <HardDrive className="w-4 h-4 text-amber-400" />,
    },
    {
      id: "sessionLogs",
      label: t.navSessionLogs,
      icon: <ScrollText className="w-4 h-4 text-sky-400" />,
    },
  ];

  const keychainItems: { id: TabResources; label: string }[] = [
    { id: "identities", label: t.navIdentities },
    { id: "keys", label: t.navSshKeys },
    { id: "knownHosts", label: t.navKnownHosts },
    { id: "connectionProxyProfiles", label: t.navProxyProfiles },
  ];

  const activeTunnels = useMemo(
    () =>
      activeWorkspaceResources.portForwardingRules.filter(
        (r) => r.status === "running" || r.status === "reconnecting",
      ),
    [activeWorkspaceResources.portForwardingRules],
  );
  const runningTunnelsCount = activeTunnels.length;
  const keychainItemsCount =
    resources.identities.length + resources.sshKeys.length;

  const activeToolsCount =
    Number(telemetryDrawerOpen && activeLeaf?.kind === "ssh") +
    Number(snippetsDrawerOpen) +
    Number(noteDrawerOpen) +
    Number(broadcastMode !== "off");
  const broadcastIndex =
    broadcastMode === "off" ? 0 : broadcastMode === "tab" ? 1 : 2;
  const hostHasNote = hasNoteContent(activeTerminalHost?.note);

  const formatNavLabel = useCallback(
    (loc: NavLocation): string => {
      if (loc.view === "dashboard") {
        if (loc.hostId) {
          const h = hosts.find((item) => item.id === loc.hostId);
          return h ? `${h.alias || h.hostname}` : t.navDashboard;
        }
        return t.navDashboard;
      }
      if (loc.view === "settings") {
        return t.navSettings;
      }
      if (loc.view === "terminal") {
        const tab = tabs.find((item) => item.id === loc.tabId);
        return tab ? tab.title : t.navTerminal;
      }
      const tabLabels: Record<TabResources, string> = {
        machines: t.navMachines,
        topology: t.navTopology,
        identities: t.navIdentities,
        keys: t.navSshKeys,
        knownHosts: t.navKnownHosts,
        connectionProxyProfiles: t.navProxyProfiles,
        portForwarding: t.navPortForwarding,
        snippets: t.navSnippets,
        sftp: t.navSftp,
        sessionLogs: t.navSessionLogs,
      };
      return tabLabels[loc.subTab] ?? t.navMachines;
    },
    [hosts, tabs, t],
  );

  const backTarget = peekBackNav(navHistory, isNavLocationValid);
  const forwardTarget = peekForwardNav(navHistory, isNavLocationValid);
  const contextualReturnTarget = getContextualReturnTarget(
    navHistory,
    isNavLocationValid,
  );
  const backTargetLabel = backTarget ? formatNavLabel(backTarget.location) : null;
  const forwardTargetLabel = forwardTarget
    ? formatNavLabel(forwardTarget.location)
    : null;
  const backTooltip = backTargetLabel
    ? withShortcutHint(
        t.navBackTo.replace("{target}", backTargetLabel),
        "navigateBack",
      )
    : withShortcutHint(t.navBack, "navigateBack");
  const forwardTooltip = forwardTargetLabel
    ? withShortcutHint(
        t.navForwardTo.replace("{target}", forwardTargetLabel),
        "navigateForward",
      )
    : withShortcutHint(t.navForward, "navigateForward");
  const contextualReturnLabel = contextualReturnTarget
    ? formatNavLabel(contextualReturnTarget.location)
    : null;
  const contextualReturnTooltip = contextualReturnLabel
    ? withShortcutHint(
        t.navBackTo.replace("{target}", contextualReturnLabel),
        "navigateBack",
      )
    : undefined;

  return (
    <div className="flex flex-col h-screen w-screen bg-background text-foreground overflow-hidden select-none transition-colors duration-200">
      {/* Top Tab Bar (Termius-style: pinned Home tab + terminal session tabs) */}
      <header
        data-tauri-drag-region
        className={`h-11 shrink-0 ${
          isMacDesktop ? (isFullscreen ? "pl-[25px]" : "pl-20") : "pl-3"
        } pr-4 bg-header/95 backdrop-blur-md border-b border-border/80 flex items-center justify-between gap-3 z-40 transition-[padding] duration-200`}
      >
        <div
          data-tauri-drag-region
          className="flex items-center gap-1.5 min-w-0 flex-1"
        >
          {workspaceView !== "terminal" && (
            <button
              type="button"
              onClick={handleToggleSidebar}
              aria-expanded={!sidebarCollapsed}
              aria-label={
                sidebarCollapsed ? t.sidebarExpand : t.sidebarCollapse
              }
              title={withShortcutHint(
                sidebarCollapsed ? t.sidebarExpand : t.sidebarCollapse,
                "toggleSidebar",
              )}
              className={`h-8 w-8 inline-flex items-center justify-center rounded-lg border transition-all duration-150 cursor-pointer shrink-0 ${
                sidebarCollapsed
                  ? "bg-primary/12 text-primary border-primary/30 hover:bg-primary/20"
                  : "bg-secondary/55 text-muted-foreground border-transparent hover:bg-accent/70 hover:text-foreground"
              }`}
            >
              <SidebarToggleGlyph collapsed={sidebarCollapsed} />
            </button>
          )}

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={!backTarget}
              onClick={handleNavigateBack}
              aria-label={backTooltip}
              title={backTooltip}
              className="titlebar-btn h-8 w-7 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent/70 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!forwardTarget}
              onClick={handleNavigateForward}
              aria-label={forwardTooltip}
              title={forwardTooltip}
              className="titlebar-btn h-8 w-7 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent/70 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigateTo(lastHomeLocationRef.current, "tab")}
            className={`titlebar-btn relative overflow-hidden h-8 flex items-center gap-2 px-3 rounded-lg text-xs font-medium cursor-pointer shrink-0 ${
              workspaceView !== "terminal"
                ? "bg-card text-foreground border border-border shadow-2xs"
                : "bg-secondary/55 text-muted-foreground hover:bg-accent/70 hover:text-foreground border border-transparent"
            }`}
          >
            {workspaceView !== "terminal" && (
              <span className="titlebar-tab-underline pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-primary" />
            )}
            <Home className="w-3.5 h-3.5 text-primary" />
            <span>{t.navHome}</span>
          </button>

          <WorkspaceSwitcher
            workspacesStore={workspacesStore}
            activeWorkspace={activeWorkspace}
            isMobileApp={isMobileApp}
            syncing={syncingWorkspace}
            pendingChanges={workspaceSyncStatus.pendingChanges}
            syncStatus={workspaceSyncStatus}
            lastSyncedAt={lastSyncedAtByWorkspace[activeWorkspaceId] ?? null}
            t={t}
            onSelectWorkspace={handleSelectWorkspace}
            onCreateWorkspace={handleCreateWorkspace}
            onDeleteWorkspace={handleDeleteUnifiedWorkspace}
            onOpenCreateConfig={() =>
              setWorkspaceConfigModal({
                mode: "create",
                workspace: null,
              })
            }
            onOpenEditConfig={(ws) => handleOpenEditWorkspaceConfig(ws)}
            onPullOnly={() =>
              void handleSyncWorkspace({
                wsId: activeWorkspaceId,
                mode: "pullOnly",
              })
            }
            onSyncSelected={(selectedIds, commitMessage) =>
              void handleSyncWorkspace({
                wsId: activeWorkspaceId,
                mode: "sync",
                selectedChangeIds: selectedIds,
                commitMessage: commitMessage ?? null,
              })
            }
            onRevertChange={(changeId) =>
              handleRevertSyncChanges([changeId])
            }
          />

          {tabs.length > 0 && (
            <div
              data-tauri-drag-region
              className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar"
            >
              {tabs.map((tab) => {
                const isTabActive =
                  workspaceView === "terminal" && tab.id === activeTab?.id;
                const leaves = collectLeaves(tab.root);
                const primaryLeaf =
                  findLeafById(tab.root, tab.activePaneId) ?? leaves[0];
                const status = primaryLeaf?.status ?? "connecting";
                const isProd =
                  primaryLeaf?.kind === "ssh" && isProdHost(primaryLeaf.host);

                return (
                  <div
                    key={tab.id}
                    onClick={() =>
                      navigateTo({ view: "terminal", tabId: tab.id }, "tab")
                    }
                    className={`titlebar-tab-enter titlebar-btn group relative overflow-hidden h-8 flex items-center gap-2 px-3 rounded-lg text-xs font-medium cursor-pointer max-w-[250px] shrink-0 ${
                      isTabActive
                        ? "bg-card text-foreground border border-border shadow-2xs"
                        : "bg-secondary/55 text-muted-foreground hover:bg-accent/70 hover:text-foreground border border-transparent"
                    }`}
                  >
                    {isTabActive && (
                      <span className="titlebar-tab-underline pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-primary" />
                    )}
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 transition-colors duration-200 ${
                        status === "connected"
                          ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]"
                          : status === "connecting"
                            ? "bg-amber-400 animate-pulse"
                            : "bg-rose-500"
                      }`}
                    />
                    <span className="truncate font-medium">
                      {primaryLeaf?.title ?? tab.title}
                    </span>
                    {isProd && (
                      <span className="hl-token-danger px-1.5 py-0.2 rounded font-mono text-[9px] font-bold tracking-wide shrink-0">
                        PROD
                      </span>
                    )}
                    {leaves.length > 1 && (
                      <span className="px-1.5 py-0.2 rounded-md bg-primary/15 text-[10px] font-mono tabular-nums text-primary font-semibold shrink-0">
                        {leaves.length}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => handleCloseTab(tab.id, e)}
                      className="opacity-60 group-hover:opacity-100 hover:bg-rose-500/20 hover:text-rose-400 p-0.5 rounded-md transition-all cursor-pointer shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setCommandPaletteQuery("");
              setCommandPaletteOpen(true);
            }}
            title={withShortcutHint(t.quickConnectBtn, "commandPalette")}
            className="titlebar-btn h-7 w-7 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Right: calm grouped controls (Tools + Workspaces | Cmd+K + Theme + AI) */}
        <div
          data-tauri-drag-region
          className="flex items-center gap-1.5 shrink-0"
        >
          {workspaceView === "terminal" && activeLeaf && (
            <>
              {broadcastMode !== "off" && (
                <button
                  type="button"
                  onClick={() => {
                    setWorkspacesOpen(false);
                    setToolsMenuOpen((p) => !p);
                  }}
                  title={t.termBroadcastActive}
                  className="titlebar-btn h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/35 text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  <span>
                    {broadcastMode === "tab"
                      ? t.headerToolsBroadcastTab
                      : t.headerToolsBroadcastAll}
                  </span>
                </button>
              )}

              <div ref={toolsMenuRef} className="relative">
                <button
                  type="button"
                  data-open={toolsMenuOpen ? "true" : "false"}
                  onClick={() => {
                    setWorkspacesOpen(false);
                    setToolsMenuOpen((p) => !p);
                  }}
                  title={t.headerToolsBtn}
                  className={`titlebar-btn h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium border cursor-pointer shrink-0 ${
                    toolsMenuOpen || activeToolsCount > 0
                      ? "bg-primary/12 text-primary border-primary/35"
                      : "bg-secondary/75 text-muted-foreground hover:bg-accent hover:text-foreground border-border/75"
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{t.headerToolsBtn}</span>
                  {activeToolsCount > 0 ? (
                    <span className="px-1.5 py-0.2 rounded-md bg-primary/18 text-primary text-[10px] font-mono tabular-nums font-semibold">
                      {activeToolsCount}
                    </span>
                  ) : (
                    hostHasNote && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                    )
                  )}
                  <ChevronDown className="titlebar-chevron w-3 h-3 opacity-70 shrink-0" />
                </button>

                {toolsMenuOpen && (
                  <div className="titlebar-sheet absolute right-0 top-full mt-2 z-50 w-72 rounded-2xl bg-popover/95 backdrop-blur-xl border border-border shadow-2xl p-2 space-y-2">
                    <div className="space-y-0.5">
                      <div className="px-2.5 pt-1 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground/75">
                        {t.headerToolsPanelsGroup}
                      </div>

                      {activeLeaf?.kind === "ssh" && (
                        <button
                          type="button"
                          style={{ "--item-i": 0 } as React.CSSProperties}
                          onClick={() => {
                            setTelemetryDrawerOpen((p) => {
                              const next = !p;
                              if (next) {
                                setAiDrawerOpen(false);
                                setNoteDrawerOpen(false);
                              }
                              return next;
                            });
                            setToolsMenuOpen(false);
                          }}
                          className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-accent/80 cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="titlebar-sheet-icon w-6 h-6 rounded-lg bg-emerald-500/12 text-emerald-400 flex items-center justify-center shrink-0">
                              <Activity className="w-3.5 h-3.5" />
                            </span>
                            <span className="truncate">
                              {t.headerToolsMonitor}
                            </span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {shortcutHint("toggleMonitor") && (
                              <kbd className="px-1.5 py-0.5 rounded bg-muted/80 border border-border/70 text-[9.5px] font-mono text-muted-foreground">
                                {shortcutHint("toggleMonitor")}
                              </kbd>
                            )}
                            <span
                              className={`w-1.5 h-1.5 rounded-full transition-colors ${
                                telemetryDrawerOpen
                                  ? "bg-success shadow-[0_0_6px_rgba(52,211,153,0.85)]"
                                  : "bg-border"
                              }`}
                            />
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        style={{ "--item-i": 1 } as React.CSSProperties}
                        onClick={() => {
                          setSnippetsDrawerOpen((p) => !p);
                          setToolsMenuOpen(false);
                        }}
                        className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-accent/80 cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="titlebar-sheet-icon w-6 h-6 rounded-lg bg-pink-500/12 text-pink-400 flex items-center justify-center shrink-0">
                            <Code2 className="w-3.5 h-3.5" />
                          </span>
                          <span className="truncate">{t.termSnippetsDrawer}</span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-mono font-semibold ${
                            snippetsDrawerOpen
                              ? "bg-primary/15 text-primary"
                              : "text-muted-foreground"
                          }`}
                        >
                          {snippetsDrawerOpen ? "ON" : "OFF"}
                        </span>
                      </button>

                      <button
                        type="button"
                        style={{ "--item-i": 2 } as React.CSSProperties}
                        onClick={() => {
                          setNoteDrawerOpen((p) => {
                            const next = !p;
                            if (next) {
                              setTelemetryDrawerOpen(false);
                              setAiDrawerOpen(false);
                            }
                            return next;
                          });
                          setToolsMenuOpen(false);
                        }}
                        className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-accent/80 cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="titlebar-sheet-icon relative w-6 h-6 rounded-lg bg-amber-500/12 text-amber-400 flex items-center justify-center shrink-0">
                            <StickyNote className="w-3.5 h-3.5" />
                            {hostHasNote && (
                              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-popover" />
                            )}
                          </span>
                          <span className="truncate">{t.machineNoteTitle}</span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-mono font-semibold ${
                            noteDrawerOpen
                              ? "bg-primary/15 text-primary"
                              : "text-muted-foreground"
                          }`}
                        >
                          {noteDrawerOpen ? "ON" : "OFF"}
                        </span>
                      </button>
                    </div>

                    <div className="border-t border-border/60 pt-1.5 space-y-0.5">
                      <div className="px-2.5 pt-0.5 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground/75">
                        {t.headerToolsHostGroup}
                      </div>

                      <button
                        type="button"
                        style={{ "--item-i": 3 } as React.CSSProperties}
                        onClick={() => {
                          navigateTo(
                            {
                              view: "resources",
                              subTab: "sftp",
                              hostId:
                                activeLeaf.kind === "ssh" && activeLeaf.host
                                  ? activeLeaf.host.id
                                  : undefined,
                            },
                            "jump",
                          );
                          setToolsMenuOpen(false);
                        }}
                        className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-accent/80 cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="titlebar-sheet-icon w-6 h-6 rounded-lg bg-amber-500/12 text-amber-400 flex items-center justify-center shrink-0">
                            <HardDrive className="w-3.5 h-3.5" />
                          </span>
                          <span className="truncate">{t.headerToolsSftp}</span>
                        </span>
                      </button>

                      {activeLeaf.kind === "ssh" && activeLeaf.host && (
                        <>
                          <button
                            type="button"
                            style={{ "--item-i": 4 } as React.CSSProperties}
                            onClick={() => {
                              navigateTo(
                                {
                                  view: "dashboard",
                                  hostId: activeLeaf.host!.id,
                                  tab: "security",
                                },
                                "jump",
                              );
                              setToolsMenuOpen(false);
                            }}
                            className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-accent/80 cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className="titlebar-sheet-icon w-6 h-6 rounded-lg bg-emerald-500/12 text-emerald-400 flex items-center justify-center shrink-0">
                                <Shield className="w-3.5 h-3.5" />
                              </span>
                              <span className="truncate">
                                {t.machineTabSecurity}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            style={{ "--item-i": 4 } as React.CSSProperties}
                            onClick={() => {
                              navigateTo(
                                {
                                  view: "dashboard",
                                  hostId: activeLeaf.host!.id,
                                  tab: "packages",
                                },
                                "jump",
                              );
                              setToolsMenuOpen(false);
                            }}
                            className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-accent/80 cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className="titlebar-sheet-icon w-6 h-6 rounded-lg bg-violet-500/12 text-violet-400 flex items-center justify-center shrink-0">
                                <Package className="w-3.5 h-3.5" />
                              </span>
                              <span className="truncate">
                                {t.machineTabPackages}
                              </span>
                            </span>
                          </button>
                        </>
                      )}

                      <div
                        style={{ "--item-i": 5 } as React.CSSProperties}
                        className="titlebar-sheet-item px-2.5 pt-2 pb-1 space-y-2"
                      >
                        <div className="flex items-center gap-2 text-[11.5px] font-medium text-foreground">
                          <Radio
                            className={`w-3.5 h-3.5 shrink-0 ${
                              broadcastMode !== "off"
                                ? "text-amber-400 animate-pulse"
                                : "text-muted-foreground"
                            }`}
                          />
                          <span>{t.headerToolsBroadcast}</span>
                        </div>
                        <div className="relative grid grid-cols-3 p-0.5 rounded-xl bg-secondary/80 border border-border/70">
                          <span
                            aria-hidden="true"
                            style={{ "--seg-i": broadcastIndex } as React.CSSProperties}
                            className={`titlebar-seg-thumb pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-[9px] shadow-xs border ${
                              broadcastMode !== "off"
                                ? "bg-amber-500/20 border-amber-500/40"
                                : "bg-card border-border/80"
                            }`}
                          />
                          {(
                            [
                              { id: "off", label: t.headerToolsBroadcastOff },
                              { id: "tab", label: t.headerToolsBroadcastTab },
                              { id: "all", label: t.headerToolsBroadcastAll },
                            ] as const
                          ).map((opt) => {
                            const active = broadcastMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setBroadcastMode(opt.id)}
                                className={`relative z-10 h-6 rounded-[9px] text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? opt.id !== "off"
                                      ? "text-amber-400"
                                      : "text-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {autoUpdate.status === "downloading" && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-secondary/70 text-muted-foreground border border-border/70 text-xs font-medium">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />
              <span className="font-mono tabular-nums">
                {autoUpdate.progressPercent !== null
                  ? t.updateDownloadingPct
                      .replace("{v}", autoUpdate.version)
                      .replace("{p}", String(autoUpdate.progressPercent))
                  : t.updateDownloading.replace("{v}", autoUpdate.version)}
              </span>
            </span>
          )}
          {autoUpdate.status === "installing" && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/15 text-primary border border-primary/40 text-xs font-semibold">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>{t.updateInstalling}</span>
            </span>
          )}
          {autoUpdate.status === "readyToRestart" && (
            <button
              type="button"
              onClick={handleRestartForUpdate}
              title={t.updateReadyTooltip}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/15 text-primary border border-primary/40 text-xs font-semibold transition-all cursor-pointer hover:bg-primary/25"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {t.updateReadyRestart.replace("{v}", autoUpdate.version)}
              </span>
            </button>
          )}

          <div ref={workspacesMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setToolsMenuOpen(false);
                setWorkspacesOpen((p) => !p);
              }}
              title={t.workspacesBtn}
              className={`titlebar-btn h-8 inline-flex items-center gap-1.5 px-2 rounded-lg text-xs font-medium border cursor-pointer shrink-0 ${
                workspacesOpen
                  ? "bg-primary/15 text-primary border-primary/40"
                  : "bg-secondary/75 text-muted-foreground hover:bg-accent hover:text-foreground border-border/75"
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-primary" />
              <span className="hidden 2xl:inline">{t.workspacesBtn}</span>
              {(activeWorkspaceResources.savedWorkspaces?.length ?? 0) > 0 && (
                <span className="px-1.5 py-0.2 rounded-md bg-primary/15 text-primary text-[10px] font-mono tabular-nums font-semibold">
                  {activeWorkspaceResources.savedWorkspaces.length}
                </span>
              )}
            </button>

            {workspacesOpen && (
              <div className="titlebar-sheet absolute right-0 top-full mt-2 z-50 w-80 rounded-2xl bg-popover/95 backdrop-blur-xl border border-border shadow-2xl p-3 space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Layers className="w-3.5 h-3.5 text-primary" />
                    <span>{t.workspacesTitle}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWorkspacesOpen(false)}
                    className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {tabs.length > 0 && (
                  <form
                    onSubmit={handleSaveCurrentWorkspace}
                    className="p-2.5 rounded-xl bg-secondary/60 border border-border/70 space-y-2"
                  >
                    <div className="text-[11px] font-medium text-muted-foreground">
                      {t.workspaceSaveCurrent} ({tabs.length})
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        required
                        value={workspaceNameInput}
                        onChange={(e) => setWorkspaceNameInput(e.target.value)}
                        placeholder={t.workspaceNamePlaceholder}
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-background border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                      />
                      <button
                        type="submit"
                        className="h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 cursor-pointer shrink-0"
                      >
                        {t.workspaceSaveBtn}
                      </button>
                    </div>
                  </form>
                )}

                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {(activeWorkspaceResources.savedWorkspaces?.length ?? 0) === 0 ? (
                    <div className="py-6 px-3 text-center space-y-1.5">
                      <Layers className="w-6 h-6 text-muted-foreground/50 mx-auto" />
                      <div className="text-xs font-medium text-foreground">
                        {t.workspaceEmpty}
                      </div>
                      <div className="text-[11px] text-muted-foreground leading-relaxed">
                        {t.workspaceEmptyHint}
                      </div>
                    </div>
                  ) : (
                    activeWorkspaceResources.savedWorkspaces.map((ws) => {
                      const paneCount = countSavedWorkspacePanes(ws);
                      const previewTabs = ws.tabs.slice(0, 3);
                      const extraTabs = Math.max(0, ws.tabs.length - previewTabs.length);
                      return (
                        <div
                          key={ws.id}
                          className="group flex items-start justify-between gap-2 px-2.5 py-2.5 rounded-xl bg-card/70 hover:bg-accent/70 border border-border/60 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => handleLaunchWorkspace(ws)}
                            className="flex-1 min-w-0 text-left cursor-pointer space-y-1.5"
                          >
                            <div>
                              <div className="text-xs font-semibold text-foreground truncate">
                                {ws.name}
                              </div>
                              <div className="text-[10px] text-muted-foreground font-mono">
                                {t.workspaceTabsPanes
                                  .replace("{tabs}", String(ws.tabs.length))
                                  .replace("{panes}", String(paneCount))}
                              </div>
                            </div>
                            {previewTabs.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {previewTabs.map((tab, idx) => (
                                  <span
                                    key={idx}
                                    className="px-1.5 py-0.2 rounded bg-secondary text-[10px] font-mono text-muted-foreground truncate max-w-[110px]"
                                  >
                                    {tab.title}
                                  </span>
                                ))}
                                {extraTabs > 0 && (
                                  <span className="px-1.5 py-0.2 rounded bg-primary/15 text-[10px] font-mono text-primary">
                                    +{extraTabs}
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                          <div className="flex items-center gap-1 shrink-0 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleLaunchWorkspace(ws)}
                              title={t.workspaceLaunch}
                              className="p-1.5 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 cursor-pointer"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                            {tabs.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOverwriteWorkspace(ws)}
                                title={t.workspaceUpdateCurrent}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteWorkspace(ws.id)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-danger hover:bg-danger/15 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <span aria-hidden="true" className="w-px h-4 bg-border/70 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={() => {
              setCommandPaletteQuery("");
              setCommandPaletteOpen(true);
            }}
            title={withShortcutHint(t.quickConnectBtn, "commandPalette")}
            className="titlebar-btn h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-card/90 hover:bg-accent/70 text-[11.5px] font-medium text-muted-foreground hover:text-foreground border border-border/85 shadow-2xs cursor-pointer shrink-0"
          >
            <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            {shortcutHint("commandPalette") && (
              <kbd className="px-1.5 py-0.5 rounded bg-muted/80 border border-border/70 text-[10px] font-mono font-semibold text-foreground/80 tabular-nums">
                {shortcutHint("commandPalette")}
              </kbd>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              handleUpdateTheme((prev) =>
                toggleAppThemeMode(prev, systemPrefersDark),
              )
            }
            aria-label={
              effectiveThemeMode === "dark"
                ? t.themeToggleToLight
                : t.themeToggleToDark
            }
            title={
              effectiveThemeMode === "dark"
                ? t.themeToggleToLight
                : t.themeToggleToDark
            }
            className="titlebar-btn theme-toggle-btn h-8 w-8 inline-flex items-center justify-center rounded-lg bg-secondary/75 hover:bg-accent border border-border/75 cursor-pointer shrink-0"
          >
            <ThemeToggleGlyph mode={effectiveThemeMode} />
          </button>

          {aiDrawerAllowed && (
            <button
              type="button"
              onClick={() =>
                setAiDrawerOpen((p) => {
                  const next = !p;
                  if (next) {
                    setTelemetryDrawerOpen(false);
                    setNoteDrawerOpen(false);
                  }
                  return next;
                })
              }
              title={t.aiTitle}
              className={`titlebar-btn h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-[11.5px] cursor-pointer shrink-0 ${
                aiDrawerOpen
                  ? "hl-token-purple font-semibold ai-orb-breathe"
                  : "bg-secondary/75 hover:bg-accent text-muted-foreground hover:text-foreground border-border/75 font-medium"
              }`}
            >
              <Sparkles
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                  aiDrawerOpen ? "scale-110" : "text-violet-400"
                }`}
              />
              <span className="hidden sm:inline">
                {aiDrawerOpen ? "AI Active" : "AI"}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace Area with Unified Left Sidebar */}
      <div className="relative flex flex-1 min-h-0 min-w-0 overflow-hidden">
        {/* Sidebar lives only in the Home tab; terminal tabs get the full width */}
        {workspaceView !== "terminal" && (
          <AppSidebar
            workspaceView={workspaceView}
            resourceSubTab={resourceSubTab}
            settingsSection={settingsSection}
            inspectedHostId={inspectedHostId}
            language={appSettings.language}
            t={t}
            navItems={navItems}
            activeTunnels={activeTunnels}
            totalTunnelsCount={activeWorkspaceResources.portForwardingRules.length}
            hosts={activeWorkspaceHosts}
            collapsed={sidebarCollapsed}
            mobileOpen={mobileSidebarOpen}
            onToggleCollapse={handleToggleSidebar}
            onCloseMobile={() => setMobileSidebarOpen(false)}
            onSelectDashboard={() =>
              navigateTo({ view: "dashboard", hostId: null }, "sidebar")
            }
            onSelectResourceTab={(tab) =>
              navigateTo({ view: "resources", subTab: tab }, "sidebar")
            }
            onSelectSettings={() =>
              navigateTo(
                { view: "settings", section: settingsSection },
                "sidebar",
              )
            }
            onSelectSettingsSection={(section) =>
              replaceCurrentLocation({ view: "settings", section })
            }
            onBackFromSettings={() => {
              const back = peekBackNav(navHistoryRef.current, isNavLocationValid);
              if (back) handleNavigateBack();
              else navigateTo(beforeSettingsLocationRef.current, "sidebar");
            }}
          />
        )}

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 min-h-0 bg-background overflow-hidden relative">
          {/* Terminal View: every tab stays mounted (inactive ones hidden) so switching tabs never tears down xterm or the PTY/SSH session */}
          <div
            className={
              workspaceView === "terminal" && activeTab
                ? "h-full w-full"
                : "hidden"
            }
          >
            {tabs.map((tab) => (
              <div
                key={tab.id}
                className={tab.id === activeTab?.id ? "h-full w-full" : "hidden"}
              >
                <SplitWorkspace
                  node={tab.root}
                  activePaneId={tab.activePaneId}
                  totalPanes={collectLeaves(tab.root).length}
                  aiBoundPaneId={aiBoundPaneId}
                  themeConfig={themeConfig}
                  isVisible={
                    workspaceView === "terminal" && tab.id === activeTab?.id
                  }
                  language={appSettings.language}
                  copyOnSelect={appSettings.copyOnSelect}
                  allHosts={hosts}
                  proxyProfiles={resources.proxyProfiles}
                  autoReconnectEnabled={appSettings.autoReconnectEnabled}
                  highlightRulesEnabled={appSettings.highlightRulesEnabled}
                  highlightRules={appSettings.highlightRules}
                  onToggleHighlights={() =>
                    handleUpdateAppSettings((prev) => ({
                      ...prev,
                      highlightRulesEnabled: !prev.highlightRulesEnabled,
                    }))
                  }
                  onOpenSessionLogs={() => setSessionLogsModalOpen(true)}
                  onAskAi={(leaf, snippet) => {
                    handleFocusPane(leaf.paneId);
                    setAiPinnedPaneId(leaf.paneId);
                    setTelemetryDrawerOpen(false);
                    setNoteDrawerOpen(false);
                    setAiDrawerOpen(true);
                    if (snippet) {
                      aiPromptSeqRef.current += 1;
                      const label =
                        leaf.kind === "ssh" && leaf.host
                          ? `${leaf.host.user}@${leaf.host.alias || leaf.host.hostname}`
                          : "Local";
                      setAiPendingPrompt({
                        id: aiPromptSeqRef.current,
                        text: `Help me understand/fix this output from ${label}: ${snippet.slice(0, 1200)}`,
                      });
                    }
                  }}
                  broadcastTargetPaneIds={broadcastTargetPaneIds}
                  onFocusPane={handleFocusPane}
                  onUpdateLeafStatus={handleUpdateLeafStatus}
                  onTriggerReconnect={handleTriggerReconnect}
                  onSplitPane={handleSplitPane}
                  onClosePane={handleClosePane}
                  onResizeSplit={handleResizeSplit}
                  onSaveQuickHost={async (h) => {
                    await handleSaveQuickConnectHost(h);
                  }}
                />
              </div>
            ))}
          </div>

          {/* Dashboard & Full-Screen Machine Detail Hub */}
          {workspaceView === "dashboard" && (
            <DashboardWorkspace
              hosts={activeWorkspaceHosts}
              resources={activeWorkspaceResources}
              metricsMap={metricsMap}
              cpuHistoryMap={cpuHistoryMap}
              memHistoryMap={memHistoryMap}
              telemetryStatusMap={telemetryStatusMap}
              selectedHostId={inspectedHostId}
              activeTab={machineDetailTab}
              onChangeTab={(tab) => {
                if (inspectedHostId) {
                  replaceCurrentLocation({
                    view: "dashboard",
                    hostId: inspectedHostId,
                    tab,
                  });
                }
              }}
              onSwitchHost={(hostId) =>
                replaceCurrentLocation({
                  view: "dashboard",
                  hostId,
                  tab: machineDetailTab,
                })
              }
              onSaveHost={handleSaveHost}
              appSettings={appSettings}
              returnLabel={inspectedHostId ? contextualReturnLabel : null}
              returnTooltip={inspectedHostId ? contextualReturnTooltip : undefined}
              onBack={inspectedHostId && contextualReturnLabel ? handleNavigateBack : undefined}
              onToggleHostMonitor={handleToggleHostMonitor}
              onRetryHostMonitor={handleRetryHostMonitor}
              onSelectHost={(hostId) =>
                navigateTo(
                  { view: "dashboard", hostId },
                  hostId ? "jump" : "sidebar",
                )
              }
              onConnectHostTerminal={handleConnectHostTab}
              onOpenAddMachine={() => {
                navigateTo({ view: "resources", subTab: "machines" }, "jump");
                setOpenCreateMachineSignal((c) => c + 1);
              }}
              onOpenDockerManager={(hostId) =>
                navigateTo(
                  { view: "dashboard", hostId, tab: "docker" },
                  "jump",
                )
              }
              onOpenCommandTab={handleOpenCommandTab}
              onActiveDockerContainerChange={setAiActiveContainer}
              onDiagnoseDockerWithAi={(payload) => {
                setAiActiveContainer({
                  id: payload.containerId,
                  name: payload.containerName,
                  hostId: payload.hostId,
                });
                setTelemetryDrawerOpen(false);
                setNoteDrawerOpen(false);
                setAiDrawerOpen(true);
                aiPromptSeqRef.current += 1;
                setAiPendingPrompt({
                  id: aiPromptSeqRef.current,
                  text: `Diagnose Docker container "${payload.containerName}" (${payload.containerId}) on host "${payload.hostId}". Please call read_docker_logs to inspect recent logs and explain any errors.`,
                });
              }}
              onOpenSftpManager={(hostId) =>
                navigateTo(
                  { view: "resources", subTab: "sftp", hostId },
                  "jump",
                )
              }
              onOpenSecurity={(hostId) =>
                navigateTo(
                  { view: "dashboard", hostId, tab: "security" },
                  "jump",
                )
              }
              onOpenPackages={(hostId) =>
                navigateTo(
                  { view: "dashboard", hostId, tab: "packages" },
                  "jump",
                )
              }
            />
          )}

          {/* Resources & Toolbox View (Keychain groups several sub-tabs behind one sidebar item) */}
          {workspaceView === "resources" && (
            <div className="flex flex-col h-full">
              {resourceSubTab === "topology" ? (
                <TopologyWorkspace
                  hosts={activeWorkspaceHosts}
                  resources={activeWorkspaceResources}
                  language={appSettings.language}
                  onUpdateResources={handleUpdateResources}
                  onSaveHostNote={handleSaveHostNote}
                  onConnectHost={handleConnectHostTab}
                  activeAiProposal={
                    aiDrawerOpen ? (pendingTopologyProposals[0] ?? null) : null
                  }
                  aiDrawerOpen={aiDrawerOpen && aiDrawerAllowed}
                  onToggleAiDrawer={() => setAiDrawerOpen((p) => !p)}
                  onApplyAiProposal={handleDismissTopologyProposal}
                  onRejectAiProposal={handleDismissTopologyProposal}
                  onSyncTopologyContext={setTopologyContext}
                  registerApplyProposalHandler={registerTopologyApplyHandler}
                />
              ) : (
                <>
                  {KEYCHAIN_TABS.includes(resourceSubTab) && (
                    <div className="px-5 pt-3 flex items-center gap-1.5 shrink-0">
                      {keychainItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            navigateTo(
                              { view: "resources", subTab: item.id },
                              "sidebar",
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                            resourceSubTab === item.id
                              ? "bg-primary/15 text-foreground border-primary/35"
                              : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border-transparent"
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex-1 min-h-0">
                    <ResourcesWorkspace
                      hosts={activeWorkspaceHosts}
                      resources={activeWorkspaceResources}
                      metricsMap={metricsMap}
                      appSettings={appSettings}
                      activeHostId={inspectedHostId || activeTerminalHostId}
                      initialTab={resourceSubTab}
                      hideSidebar={true}
                      openCreateMachineSignal={openCreateMachineSignal}
                      returnLabel={
                        resourceSubTab === "sftp" ? contextualReturnLabel : null
                      }
                      returnTooltip={
                        resourceSubTab === "sftp"
                          ? contextualReturnTooltip
                          : undefined
                      }
                      onBack={handleNavigateBack}
                      onOpenSftp={(hostId) =>
                        navigateTo(
                          { view: "resources", subTab: "sftp", hostId },
                          "jump",
                        )
                      }
                      onOpenDocker={(hostId) =>
                        navigateTo(
                          { view: "dashboard", hostId, tab: "docker" },
                          "jump",
                        )
                      }
                      onSelectToolHost={(hostId) =>
                        replaceCurrentLocation({
                          view: "resources",
                          subTab: resourceSubTab,
                          hostId,
                        })
                      }
                      machinesSnapshot={
                        machinesSnapshotByWorkspaceRef.current[
                          activeWorkspaceId
                        ] ?? null
                      }
                      onMachinesSnapshotChange={(snap) => {
                        machinesSnapshotByWorkspaceRef.current[
                          activeWorkspaceId
                        ] = snap;
                      }}
                      onRefreshHosts={() => {
                        loadHosts();
                        loadResources();
                      }}
                      onUpdateResources={handleUpdateResources}
                      onSaveHost={handleSaveHost}
                      onDeleteHost={handleDeleteHost}
                      onSaveHostNote={handleSaveHostNote}
                      onToggleHostMonitor={handleToggleHostMonitor}
                      onConnectHost={handleConnectHostTab}
                      onInspectMachine={(hostId) =>
                        navigateTo({ view: "dashboard", hostId }, "jump")
                      }
                      onOpenSecurity={(hostId) =>
                        navigateTo(
                          { view: "dashboard", hostId, tab: "security" },
                          "jump",
                        )
                      }
                      onOpenPackages={(hostId) =>
                        navigateTo(
                          { view: "dashboard", hostId, tab: "packages" },
                          "jump",
                        )
                      }
                      onOpenLocalTerminal={openLocalTab}
                      onRunSnippetInActivePane={handleRunSnippetInActivePane}
                      onToggleHighlights={() =>
                        handleUpdateAppSettings((prev) => ({
                          ...prev,
                          highlightRulesEnabled: !prev.highlightRulesEnabled,
                        }))
                      }
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {/* Dedicated Settings View */}
          {workspaceView === "settings" && (
            <SettingsWorkspace
              themeConfig={themeConfig}
              appSettings={appSettings}
              resources={activeWorkspaceResources}
              activeTab={settingsSection}
              onChangeTheme={handleUpdateTheme}
              onChangeAppSettings={handleUpdateAppSettings}
              onUpdateResources={handleUpdateResources}
              autoUpdate={autoUpdate}
              onCheckForUpdates={() => runAutoUpdate("manual")}
              onRestartForUpdate={handleRestartForUpdate}
              onOpenChangelog={() =>
                setChangelogModal({
                  mode: "history",
                  releases: BUNDLED_CHANGELOG,
                  currentVersion:
                    appVersion || BUNDLED_CHANGELOG[0]?.version || "",
                })
              }
            />
          )}
        </main>

        {/* Session Logs Quick Modal (accessible from Terminal pane header) */}
        {sessionLogsModalOpen && (
          <SessionLogsWorkspace
            language={appSettings.language}
            highlightRulesEnabled={appSettings.highlightRulesEnabled}
            highlightRules={appSettings.highlightRules}
            onToggleHighlights={() =>
              handleUpdateAppSettings((prev) => ({
                ...prev,
                highlightRulesEnabled: !prev.highlightRulesEnabled,
              }))
            }
            onClose={() => setSessionLogsModalOpen(false)}
          />
        )}

        {/* Quick Snippets Side Drawer inside Terminal View */}
        {workspaceView === "terminal" && snippetsDrawerOpen && (
          <aside className="w-72 shrink-0 bg-header/95 border-l border-border/80 flex flex-col h-full z-20">
            <div className="h-11 px-3.5 border-b border-border/70 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Code2 className="w-4 h-4 text-pink-400" />
                <span>{t.termSnippetsDrawer}</span>
              </div>
              <button
                type="button"
                onClick={() => setSnippetsDrawerOpen(false)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-2.5 border-b border-border/60">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={snippetDrawerSearch}
                  onChange={(e) => setSnippetDrawerSearch(e.target.value)}
                  placeholder="Tìm kiếm snippet..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-background/80 border border-border/70 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {activeWorkspaceResources.snippets
                .filter((s: SnippetItem) => {
                  const q = snippetDrawerSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    s.name.toLowerCase().includes(q) ||
                    s.code.toLowerCase().includes(q)
                  );
                })
                .map((s: SnippetItem) => {
                  const vars = extractSnippetVariables(s.code);
                  return (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-xl bg-card/80 border border-border/70 hover:border-primary/40 transition-all space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground truncate">
                          {s.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleRunSnippetInActivePane(s.code, s.name)
                          }
                          className="px-2 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90 cursor-pointer shrink-0"
                        >
                          <Play className="w-3 h-3" />
                          <span>{t.termRunBtn}</span>
                        </button>
                      </div>
                      <pre className="text-[10px] font-mono text-muted-foreground bg-background/70 px-2 py-1 rounded-lg overflow-x-auto max-h-16">
                        {s.code}
                      </pre>
                      {vars.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {vars.map((v) => (
                            <span
                              key={v}
                              className="px-1.5 py-0.5 rounded-md bg-pink-500/15 text-pink-300 border border-pink-500/30 font-mono text-[10px]"
                            >
                              {`{{${v}}}`}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </aside>
        )}

        {/* On-Demand Side Monitor Drawer (Only for connected SSH sessions in Terminal view) */}
        {workspaceView === "terminal" && activeLeaf?.kind === "ssh" && (
          <>
            <TelemetryDrawer
              isOpen={telemetryDrawerOpen}
              hostId={activeTerminalHostId}
              hostLabel={activeTelemetryLabel}
              accentColor={themeConfig.accentColor}
              metrics={currentTerminalMetrics}
              cpuHistory={cpuHistoryMap[activeTerminalHostId] ?? []}
              memHistory={memHistoryMap[activeTerminalHostId] ?? []}
              rxHistory={rxHistoryMap[activeTerminalHostId] ?? []}
              txHistory={txHistoryMap[activeTerminalHostId] ?? []}
              onClose={() => setTelemetryDrawerOpen(false)}
              onOpenDockerPanel={
                activeTerminalHostId && activeTerminalHostId !== "local"
                  ? () =>
                      navigateTo(
                        {
                          view: "dashboard",
                          hostId: activeTerminalHostId,
                          tab: "docker",
                        },
                        "jump",
                      )
                  : undefined
              }
            />
            <MachineNoteDrawer
              isOpen={noteDrawerOpen}
              host={activeTerminalHost}
              language={appSettings.language}
              onSaveNote={handleSaveHostNote}
              onPasteToTerminal={handlePasteToActiveTerminal}
              onClose={() => setNoteDrawerOpen(false)}
              emptyReason={noteDrawerEmptyReason}
            />
          </>
        )}

        {/* Phase 1+2 AI Agent Drawer (Terminal, Docker, or Topology; keeps Sidebar chat history when hidden) */}
        <AiDrawer
          isOpen={aiDrawerOpen && aiDrawerAllowed}
          scopeKey={aiScopeKey}
          openPaneIds={openPaneIds}
          paneBadge={aiPaneBadge}
          focusedSwitchTarget={aiFocusedSwitchTarget}
          onSwitchToFocusedTarget={() =>
            setAiPinnedPaneId(activeLeaf?.paneId ?? null)
          }
          themeConfig={themeConfig}
          appSettings={appSettings}
          language={appSettings.language}
          activeContext={currentAiContext}
          contextSharingEnabled={aiContextSharingEnabled}
          pendingPrompt={aiPendingPrompt}
          hosts={hosts}
          topologyShareNotes={topologyShareNotes}
          onToggleTopologyShareNotes={() => setTopologyShareNotes((p) => !p)}
          pendingTopologyProposals={
            isTopologyView ? pendingTopologyProposals : []
          }
          onApplyTopologyProposal={handleApplyTopologyProposalFromDrawer}
          onRejectTopologyProposal={handleDismissTopologyProposal}
          activeTopologyDiagramId={topologyContext?.activeDiagram?.id ?? null}
          activeTopologyDiagramName={topologyContext?.activeDiagram?.name ?? null}
          onToggleContextSharing={() => setAiContextSharingEnabled((p) => !p)}
          onConsumePendingPrompt={() => setAiPendingPrompt(null)}
          onClose={() => setAiDrawerOpen(false)}
          onOpenAiSettings={() =>
            navigateTo({ view: "settings", section: "aiAgent" }, "jump")
          }
          onChangePolicy={(policy) =>
            handleUpdateAppSettings((prev) => ({
              ...prev,
              aiExecutionPolicy: policy,
            }))
          }
          onClearContainer={() => setAiActiveContainer(null)}
        />
      </div>

      {/* Dynamic Snippet Variable Prompt Modal */}
      {pendingVarSnippet && (
        <div
          onClick={() => setPendingVarSnippet(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const finalCmd = interpolateSnippetVariables(
                pendingVarSnippet.code,
                pendingVarSnippet.values,
              );
              setPendingVarSnippet(null);
              sendCommandToTargetPanes(finalCmd);
            }}
            className="w-full max-w-md max-h-[85vh] flex flex-col rounded-2xl bg-card border border-border p-5 shadow-2xl gap-4"
          >
            <div className="flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  {t.termFillVariablesTitle}: {pendingVarSnippet.name}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t.termFillVariablesDesc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingVarSnippet(null)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto min-h-0 pr-1">
              {pendingVarSnippet.vars.map((varDef, idx) => (
                <div key={varDef.name} className="space-y-1">
                  <label
                    style={{ color: "var(--syn-variable)" }}
                    className="text-xs font-mono font-medium"
                  >
                    {`{{${varDef.name}${varDef.defaultValue ? `:${varDef.defaultValue}` : ""}}}`}
                  </label>
                  <input
                    type="text"
                    autoFocus={idx === 0}
                    required={!varDef.defaultValue}
                    value={pendingVarSnippet.values[varDef.name] ?? ""}
                    onChange={(e) =>
                      setPendingVarSnippet((prev) =>
                        prev
                          ? {
                              ...prev,
                              values: {
                                ...prev.values,
                                [varDef.name]: e.target.value,
                              },
                            }
                          : null,
                      )
                    }
                    placeholder={
                      varDef.defaultValue
                        ? varDef.defaultValue
                        : `${t.termFillVariablesPlaceholder} ${varDef.name}...`
                    }
                    className="w-full px-3 py-2 rounded-xl bg-background border border-border text-xs text-foreground focus:outline-none focus:border-primary"
                  />
                </div>
              ))}
            </div>

            <div className="p-2.5 rounded-xl bg-background/80 border border-border/70">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
                Preview
              </div>
              <pre className="text-xs font-mono text-emerald-400 whitespace-pre-wrap break-all">
                {interpolateSnippetVariables(
                  pendingVarSnippet.code,
                  pendingVarSnippet.values,
                )}
              </pre>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingVarSnippet(null)}
                className="px-3.5 py-2 rounded-xl bg-secondary text-xs font-medium text-foreground hover:bg-accent cursor-pointer"
              >
                {t.termCancelBtn}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 cursor-pointer"
              >
                {t.termRunBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Global Command Palette (Cmd+K) */}
      {commandPaletteOpen && (() => {
        const indexOfItem = (id: string) =>
          paletteItems.findIndex((item) => item.id === id);
        return (
          <div
            onClick={() => setCommandPaletteOpen(false)}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl rounded-2xl bg-card border border-border shadow-2xl overflow-hidden"
            >
              <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border bg-header/70">
                <Search className="w-4 h-4 text-primary shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={commandPaletteQuery}
                  onChange={(e) => setCommandPaletteQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setCommandPaletteOpen(false);
                    } else if (e.key === "ArrowDown") {
                      e.preventDefault();
                      if (paletteItems.length === 0) return;
                      setCommandPaletteIndex(
                        (prev) => (prev + 1) % paletteItems.length,
                      );
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      if (paletteItems.length === 0) return;
                      setCommandPaletteIndex(
                        (prev) =>
                          (prev - 1 + paletteItems.length) % paletteItems.length,
                      );
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      const chosen = paletteItems[commandPaletteIndex];
                      if (chosen) {
                        void executePaletteItem(chosen, {
                          shiftKey: e.shiftKey,
                        });
                      }
                    }
                  }}
                  placeholder={t.cmdPalettePlaceholder}
                  className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
                {commandPaletteQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setCommandPaletteQuery("")}
                    className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <kbd className="px-2 py-0.5 rounded-md bg-secondary text-[10px] font-mono text-muted-foreground">
                  ESC
                </kbd>
              </div>

              <div className="max-h-96 overflow-y-auto p-3 space-y-4">
                {paletteItems.length === 0 && (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    {t.cmdPaletteNoResults}
                  </div>
                )}

                {/* Quick Connect section */}
                {quickConnectTarget && (() => {
                  const idx = indexOfItem("quick-connect");
                  const active = idx === commandPaletteIndex;
                  return (
                    <div>
                      <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
                        {t.cmdPaletteSectionQuickConnect}
                      </div>
                      <div
                        data-palette-index={idx}
                        onMouseEnter={() => setCommandPaletteIndex(idx)}
                        onClick={() => {
                          setCommandPaletteOpen(false);
                          handleConnectHostTab(
                            buildQuickConnectHost(quickConnectTarget),
                          );
                        }}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? "bg-primary/15 border-primary/40 ring-1 ring-primary/40"
                            : "bg-primary/5 border-primary/20 hover:bg-primary/10"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <TerminalIcon className="w-4 h-4 text-primary shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold font-mono text-foreground truncate">
                              {quickConnectTarget.display}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              <span className="px-1.5 py-0.5 rounded bg-secondary text-[10px] font-mono text-muted-foreground">
                                user: {quickConnectTarget.user}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-secondary text-[10px] font-mono text-muted-foreground">
                                host: {quickConnectTarget.hostname}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-secondary text-[10px] font-mono text-muted-foreground">
                                port: {quickConnectTarget.port}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCommandPaletteOpen(false);
                              handleConnectHostTab(
                                buildQuickConnectHost(quickConnectTarget),
                              );
                            }}
                            className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 cursor-pointer inline-flex items-center gap-1"
                          >
                            <span>{t.cmdActionQuickConnect}</span>
                            <span className="opacity-75 font-mono text-[10px]">↵</span>
                          </button>
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              setCommandPaletteOpen(false);
                              const transient =
                                buildQuickConnectHost(quickConnectTarget);
                              try {
                                const saved =
                                  await handleSaveQuickConnectHost(transient);
                                handleConnectHostTab(saved ?? transient);
                              } catch {
                                handleConnectHostTab(transient);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-secondary hover:bg-accent text-foreground text-[11px] font-medium border border-border/70 cursor-pointer"
                          >
                            {t.cmdActionSaveAndConnect}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Quick actions section */}
                {paletteShowLocalShell && openLocalTab && (() => {
                  const idx = indexOfItem("local-shell");
                  const active = idx === commandPaletteIndex;
                  return (
                    <div>
                      <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {t.cmdPaletteSectionQuickActions}
                      </div>
                      <button
                        type="button"
                        data-palette-index={idx}
                        onMouseEnter={() => setCommandPaletteIndex(idx)}
                        onClick={() => {
                          setCommandPaletteOpen(false);
                          openLocalTab();
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-colors cursor-pointer ${
                          active
                            ? "bg-primary/15 ring-1 ring-primary/40"
                            : "hover:bg-accent/70"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 text-xs font-semibold text-foreground">
                          <TerminalIcon className="w-4 h-4 text-emerald-400" />
                          {t.newLocalShell}
                        </span>
                        {shortcutHint("newLocalTab") && (
                          <kbd className="px-1.5 py-0.5 rounded-md bg-secondary text-[10px] font-mono text-muted-foreground">
                            {shortcutHint("newLocalTab")}
                          </kbd>
                        )}
                      </button>
                    </div>
                  );
                })()}

                {/* Saved Workspaces section */}
                {paletteFilteredWorkspaces.length > 0 && (
                  <div>
                    <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.cmdPaletteSectionWorkspaces}
                    </div>
                    <div className="space-y-1">
                      {paletteFilteredWorkspaces.map((w) => {
                        const idx = indexOfItem(`ws:${w.id}`);
                        const active = idx === commandPaletteIndex;
                        const panes = countSavedWorkspacePanes(w);
                        return (
                          <div
                            key={w.id}
                            data-palette-index={idx}
                            onMouseEnter={() => setCommandPaletteIndex(idx)}
                            onClick={() => {
                              setCommandPaletteOpen(false);
                              handleLaunchWorkspace(w);
                            }}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors cursor-pointer ${
                              active
                                ? "bg-primary/15 ring-1 ring-primary/40"
                                : "hover:bg-accent/70"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Layers className="w-4 h-4 text-primary shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-foreground truncate">
                                  {w.name}
                                </div>
                                <div className="text-[11px] font-mono text-muted-foreground">
                                  {t.workspaceTabsPanes
                                    .replace("{tabs}", String(w.tabs.length))
                                    .replace("{panes}", String(panes))}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCommandPaletteOpen(false);
                                handleLaunchWorkspace(w);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 cursor-pointer shrink-0"
                            >
                              {t.workspaceLaunch}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Hosts section */}
                {paletteFilteredHosts.length > 0 && (
                  <div>
                    <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.cmdPaletteSectionHosts}
                    </div>
                    <div className="space-y-1">
                      {paletteFilteredHosts.map((h) => {
                        const idx = indexOfItem(`host:${h.id}`);
                        const active = idx === commandPaletteIndex;
                        const isRecent = recentHostIds.includes(h.id);
                        return (
                          <div
                            key={h.id}
                            data-palette-index={idx}
                            onMouseEnter={() => setCommandPaletteIndex(idx)}
                            onClick={() => {
                              setCommandPaletteOpen(false);
                              handleConnectHostTab(h);
                            }}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors cursor-pointer ${
                              active
                                ? "bg-primary/15 ring-1 ring-primary/40"
                                : "hover:bg-accent/70"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Server className="w-4 h-4 text-success shrink-0" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-xs font-semibold text-foreground truncate">
                                    {h.alias || h.hostname}
                                  </span>
                                  {isRecent && (
                                    <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[9px] font-semibold uppercase tracking-wide shrink-0">
                                      {t.cmdPaletteRecent}
                                    </span>
                                  )}
                                  {h.group && (
                                    <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-secondary text-muted-foreground text-[10px] shrink-0">
                                      {h.group}
                                    </span>
                                  )}
                                  {workspacesStore.workspaces.length > 1 &&
                                    (h.workspaceId || PERSONAL_WORKSPACE_ID) !==
                                      activeWorkspaceId && (
                                      <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30 text-[9.5px] font-mono shrink-0">
                                        {workspaceNameMap.get(
                                          h.workspaceId || PERSONAL_WORKSPACE_ID,
                                        ) ?? h.workspaceId}
                                      </span>
                                    )}
                                </div>
                                <div className="text-[11px] font-mono text-muted-foreground truncate">
                                  {h.user}@{h.hostname}:{h.port}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCommandPaletteOpen(false);
                                  handleConnectHostTab(h);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                              >
                                {t.cmdActionOpenSsh}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCommandPaletteOpen(false);
                                  navigateTo(
                                    {
                                      view: "resources",
                                      subTab: "sftp",
                                      hostId: h.id,
                                    },
                                    "palette",
                                  );
                                }}
                                className="px-2.5 py-1 rounded-lg bg-secondary hover:bg-accent text-foreground text-[11px] font-medium border border-border/70 cursor-pointer"
                              >
                                {t.cmdActionOpenSftp}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Snippets section */}
                {paletteFilteredSnippets.length > 0 && (
                  <div>
                    <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.cmdPaletteSectionSnippets}
                    </div>
                    <div className="space-y-1">
                      {paletteFilteredSnippets.map((s) => {
                        const idx = indexOfItem(`snippet:${s.id}`);
                        const active = idx === commandPaletteIndex;
                        return (
                          <div
                            key={s.id}
                            data-palette-index={idx}
                            onMouseEnter={() => setCommandPaletteIndex(idx)}
                            onClick={() => {
                              setCommandPaletteOpen(false);
                              handleRunSnippetInActivePane(s.code, s.name);
                            }}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors cursor-pointer ${
                              active
                                ? "bg-primary/15 ring-1 ring-primary/40"
                                : "hover:bg-accent/70"
                            }`}
                          >
                            <div className="min-w-0 pr-3">
                              <div className="text-xs font-semibold text-foreground truncate">
                                {s.name}
                              </div>
                              <div className="text-[11px] font-mono text-muted-foreground truncate">
                                {s.code}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCommandPaletteOpen(false);
                                handleRunSnippetInActivePane(s.code, s.name);
                              }}
                              style={{
                                backgroundColor: "var(--badge-snippet-bg)",
                                color: "var(--badge-snippet-fg)",
                                borderColor: "var(--badge-snippet-border)",
                              }}
                              className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold hover:opacity-85 cursor-pointer shrink-0 transition-opacity"
                            >
                              {t.cmdActionRunSnippet}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Port Forwarding section */}
                {paletteFilteredRules.length > 0 && (
                  <div>
                    <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.cmdPaletteSectionPortForward}
                    </div>
                    <div className="space-y-1">
                      {paletteFilteredRules.map((r) => {
                        const isRunning = r.status === "running";
                        const isReconnecting = r.status === "reconnecting";
                        const isActive = isRunning || isReconnecting;
                        const idx = indexOfItem(`pf:${r.id}`);
                        const active = idx === commandPaletteIndex;
                        return (
                          <div
                            key={r.id}
                            data-palette-index={idx}
                            onMouseEnter={() => setCommandPaletteIndex(idx)}
                            onClick={async () => {
                              try {
                                const next = await invoke<ResourcesStoreData>(
                                  "toggle_port_forwarding_rule",
                                  {
                                    ruleId: r.id,
                                    active: !isActive,
                                  },
                                );
                                setResources(next);
                              } catch {
                                // ignore
                              }
                            }}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors cursor-pointer ${
                              active
                                ? "bg-primary/15 ring-1 ring-primary/40"
                                : "hover:bg-accent/70"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground truncate">
                                <span className="truncate">
                                  {r.name} ({r.mode.toUpperCase()})
                                </span>
                                {isReconnecting && (
                                  <span className="px-1.5 py-0.2 rounded bg-warning/15 text-warning text-[9px] font-semibold uppercase shrink-0">
                                    {t.pfReconnecting}
                                  </span>
                                )}
                                {isRunning && typeof r.latencyMs === "number" && (
                                  <span className="text-[10px] font-mono text-success shrink-0">
                                    {r.latencyMs}ms
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-muted-foreground truncate">
                                {r.localHost}:{r.localPort} → {r.targetHost}:
                                {r.targetPort}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                try {
                                  const next =
                                    await invoke<ResourcesStoreData>(
                                      "toggle_port_forwarding_rule",
                                      {
                                        ruleId: r.id,
                                        active: !isActive,
                                      },
                                    );
                                  setResources(next);
                                } catch {
                                  // ignore
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                                isRunning
                                  ? "bg-success/15 text-success border-success/35"
                                  : isReconnecting
                                    ? "bg-warning/15 text-warning border-warning/35"
                                    : "bg-secondary text-foreground border-border hover:bg-accent"
                              }`}
                            >
                              {isActive ? t.cmdTunnelStop : t.cmdTunnelStart}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-4 py-2 border-t border-border bg-header/50 text-[10px] text-muted-foreground flex items-center justify-between">
                <span>{t.cmdPaletteNavHint}</span>
                {paletteItems.length > 0 && (
                  <span className="font-mono">
                    {commandPaletteIndex + 1}/{paletteItems.length}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {changelogModal && (
        <ChangelogModal
          language={appSettings.language}
          mode={changelogModal.mode}
          currentVersion={changelogModal.currentVersion}
          previousVersion={changelogModal.previousVersion}
          releases={changelogModal.releases}
          allReleases={BUNDLED_CHANGELOG}
          onClose={() => setChangelogModal(null)}
        />
      )}

      {workspaceConfigModal && (
        <WorkspaceConfigModal
          isOpen={true}
          mode={workspaceConfigModal.mode}
          initialWorkspace={workspaceConfigModal.workspace}
          sshKeys={resources.sshKeys}
          isMobileApp={isMobileApp}
          t={t}
          onClose={() => setWorkspaceConfigModal(null)}
          onSave={handleSaveWorkspaceConfig}
        />
      )}

      {pendingSyncConflicts && (
        <SyncConflictModal
          conflicts={pendingSyncConflicts.conflicts}
          t={t}
          onCancel={() => setPendingSyncConflicts(null)}
          onResolve={(resolutions) => handleResolveSyncConflicts(resolutions)}
        />
      )}

      {pendingSecretFindings && (
        <SecretGuardModal
          findings={pendingSecretFindings.findings}
          t={t}
          onCancel={() => setPendingSecretFindings(null)}
          onOverridePush={async (overrideIds) => {
            const current = pendingSecretFindings;
            setPendingSecretFindings(null);
            if (current.resolutions) {
              await handleResolveSyncConflicts(current.resolutions, {
                wsId: current.workspaceId,
                mode: current.mode,
                selectedChangeIds: current.selectedChangeIds,
                commitMessage: current.commitMessage,
                overrideSecretIds: overrideIds,
              });
            } else {
              await handleSyncWorkspace({
                wsId: current.workspaceId,
                mode: current.mode,
                selectedChangeIds: current.selectedChangeIds,
                commitMessage: current.commitMessage,
                overrideSecretIds: overrideIds,
              });
            }
          }}
        />
      )}

      {/* Bottom Status Bar (~28px) */}
      <footer className="h-7 shrink-0 px-3.5 bg-header/95 border-t border-border/80 flex items-center justify-between gap-3 text-[10.5px] font-mono tabular-nums text-muted-foreground z-30 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-foreground/85 shrink-0">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                workspaceView === "terminal" && activeLeaf?.status === "connected"
                  ? "bg-success shadow-[0_0_6px_rgba(52,211,153,0.75)]"
                  : workspaceView === "terminal" && activeLeaf?.status === "connecting"
                    ? "bg-warning animate-pulse"
                    : "bg-success/80"
              }`}
            />
            <span>
              {workspaceView === "terminal"
                ? "WebGL GPU"
                : `SSH Box${appVersion ? ` v${appVersion}` : ""}`}
            </span>
          </span>

          <span className="text-border">·</span>

          {currentTerminalMetrics ? (
            <button
              type="button"
              onClick={() => {
                if (workspaceView === "terminal") {
                  setTelemetryDrawerOpen((p) => {
                    const next = !p;
                    if (next) {
                      setAiDrawerOpen(false);
                      setNoteDrawerOpen(false);
                    }
                    return next;
                  });
                }
              }}
              title={
                workspaceView === "terminal"
                  ? "Toggle Side Monitor Drawer"
                  : undefined
              }
              className={`inline-flex items-center gap-2.5 min-w-0 truncate ${
                workspaceView === "terminal"
                  ? "hover:text-foreground cursor-pointer transition-colors"
                  : "cursor-default"
              }`}
            >
              <span>CPU {Math.round(currentTerminalMetrics.cpuPercent)}%</span>
              <span className="text-border">·</span>
              <span className="hidden sm:inline">
                RAM {(currentTerminalMetrics.memUsedMb / 1024).toFixed(1)} /{" "}
                {(currentTerminalMetrics.memTotalMb / 1024).toFixed(1)} GB
              </span>
              <span className="hidden sm:inline text-border">·</span>
              <span className="hidden md:inline text-[var(--hl-info-fg)]">
                RX {formatStatusRate(currentTerminalMetrics.netRxKbps)}
              </span>
              <span className="hidden md:inline text-success">
                TX {formatStatusRate(currentTerminalMetrics.netTxKbps)}
              </span>
            </button>
          ) : workspaceView === "terminal" && activeLeaf ? (
            <button
              type="button"
              onClick={() =>
                setTelemetryDrawerOpen((p) => {
                  const next = !p;
                  if (next) {
                    setAiDrawerOpen(false);
                    setNoteDrawerOpen(false);
                  }
                  return next;
                })
              }
              className="inline-flex items-center gap-2 hover:text-foreground cursor-pointer transition-colors truncate"
            >
              <span className="truncate">{activeTelemetryLabel}</span>
              <span className="text-border">·</span>
              <span className="opacity-75">Telemetry idle</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-2 truncate">
              <span>{activeWorkspaceHosts.length} hosts</span>
              <span className="text-border">·</span>
              <span>{tabs.length} sessions</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {runningTunnelsCount > 0 && (
            <button
              type="button"
              onClick={() =>
                navigateTo(
                  { view: "resources", subTab: "portForwarding" },
                  "jump",
                )
              }
              className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-success/12 border border-success/30 text-success hover:bg-success/20 transition-colors cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
              <span>Tunnels: {runningTunnelsCount}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              navigateTo({ view: "resources", subTab: "identities" }, "jump")
            }
            className="inline-flex items-center gap-1.5 text-foreground/85 hover:text-foreground cursor-pointer transition-colors"
          >
            <Lock className="w-3 h-3 text-success shrink-0" />
            <span className="hidden sm:inline">OS Keychain Protected</span>
            {keychainItemsCount > 0 && (
              <span className="text-muted-foreground">({keychainItemsCount})</span>
            )}
          </button>
        </div>
      </footer>

      {workspaceNotice && (
        <div className="fixed bottom-10 right-4 z-50 max-w-sm px-3.5 py-2.5 rounded-xl bg-popover border border-warning/40 text-xs text-foreground shadow-2xl flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-warning shrink-0" />
          <span className="flex-1">{workspaceNotice}</span>
          <button
            type="button"
            onClick={() => setWorkspaceNotice(null)}
            className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
