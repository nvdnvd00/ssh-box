import React, { useCallback, useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  AlertTriangle,
  Check,
  CornerDownLeft,
  FileCode2,
  Lock,
  Network,
  Radar,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Terminal as TerminalIcon,
  Undo2,
  X,
} from "lucide-react";
import type {
  AgentActiveContext,
  AgentApprovalRequest,
  AgentCommandStagedEvent,
  AgentExecutionPolicy,
  AgentFileBackupRecord,
  AgentFileEditRequest,
  AgentRuntimeKind,
  AgentRuntimeOverrides,
  AgentWorkspaceScope,
  AiDrawerMode,
  ApprovalDecision,
  CommandRisk,
  DetectedAgentRuntime,
  FileEditDecision,
  HostEntry,
  StartAgentSessionResponse,
  TopologyAiProposal,
  TopologyDiscoveryDecision,
  TopologyDiscoveryRequest,
} from "../types";
import { buildTopologyPreview, describeTopologyAiOp } from "../utils/topologyAi";
import { AiSidebarView } from "./AiSidebarView";
import { computeImeDiff, normalizeTerminalInput } from "./TerminalPane";
import { isApplePlatform } from "../shortcuts";
import {
  AppLanguage,
  AppSettingsConfig,
  resolveTerminalFontCss,
  resolveXtermTheme,
  TERMINAL_PRESETS,
  ThemeConfig,
} from "../themes";
import { getI18n } from "../i18n";

export interface PendingAiPrompt {
  id: number;
  text: string;
}

export interface AiSwitchTargetInfo {
  paneBadge: string | null;
  hostLabel: string;
  isOtherTab: boolean;
  tabTitle?: string;
}

interface AiDrawerProps {
  isOpen: boolean;
  scopeKey: string;
  openPaneIds: string[];
  paneBadge?: string | null;
  focusedSwitchTarget?: AiSwitchTargetInfo | null;
  onSwitchToFocusedTarget?: () => void;
  themeConfig: ThemeConfig;
  appSettings: AppSettingsConfig;
  language: AppLanguage;
  activeContext: AgentActiveContext;
  contextSharingEnabled: boolean;
  pendingPrompt: PendingAiPrompt | null;
  onToggleContextSharing: () => void;
  onConsumePendingPrompt: () => void;
  onClose: () => void;
  onOpenAiSettings: () => void;
  onChangePolicy: (policy: AgentExecutionPolicy) => void;
  onClearContainer?: () => void;
  hosts?: HostEntry[];
  topologyShareNotes?: boolean;
  onToggleTopologyShareNotes?: () => void;
  pendingTopologyProposals?: TopologyAiProposal[];
  onApplyTopologyProposal?: (proposalId: string) => void;
  onRejectTopologyProposal?: (proposalId: string) => void;
  activeTopologyDiagramId?: string | null;
  activeTopologyDiagramName?: string | null;
}

const textEncoder = new TextEncoder();
const MIN_DRAWER_WIDTH = 360;
const MAX_DRAWER_WIDTH = 760;

function isProdLabel(tags: string[], label?: string | null): boolean {
  if (
    tags.some((raw) => {
      const t = raw.trim().toLowerCase();
      return t === "prod" || t === "production" || t.startsWith("prod-");
    })
  ) {
    return true;
  }
  if (!label) return false;
  return label
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((seg) => seg === "prod" || seg === "production");
}

function buildOverrides(settings: AppSettingsConfig): AgentRuntimeOverrides {
  return {
    claudePath: settings.aiClaudePath ?? "",
    codexPath: settings.aiCodexPath ?? "",
    opencodePath: settings.aiOpencodePath ?? "",
  };
}

const ACP_LABELS: Record<string, string> = {
  opencode: "OpenCode",
  gemini: "Gemini CLI",
  claudeAcp: "Claude Agent",
  codexAcp: "Codex",
};

interface AiTuiViewProps {
  runtimeKind: AgentRuntimeKind;
  overrides: AgentRuntimeOverrides;
  themeConfig: ThemeConfig;
  restartNonce: number;
  pendingPrompt: PendingAiPrompt | null;
  onConsumePendingPrompt: () => void;
  onSessionChange: (info: StartAgentSessionResponse | null) => void;
  onError: (msg: string | null) => void;
}

/**
 * Phase 1 body view: embeds the official interactive CLI inside an xterm PTY.
 * Kept isolated inside AiDrawer so Phase 2 can add <AiSidebarView> alongside it.
 */
const AiTuiView: React.FC<AiTuiViewProps> = ({
  runtimeKind,
  overrides,
  themeConfig,
  restartNonce,
  pendingPrompt,
  onConsumePendingPrompt,
  onSessionChange,
  onError,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const sessionRef = useRef<StartAgentSessionResponse | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const onSessionChangeRef = useRef(onSessionChange);
  const onErrorRef = useRef(onError);
  const onConsumePromptRef = useRef(onConsumePendingPrompt);
  const overridesRef = useRef(overrides);

  onSessionChangeRef.current = onSessionChange;
  onErrorRef.current = onError;
  onConsumePromptRef.current = onConsumePendingPrompt;
  overridesRef.current = overrides;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    let activeSession: StartAgentSessionResponse | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let trackedInput = "";

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: themeConfig.cursorStyle,
      fontFamily: resolveTerminalFontCss(themeConfig.fontFamily),
      fontSize: Math.max(11, themeConfig.fontSize - 1),
      lineHeight: themeConfig.lineHeight,
      letterSpacing: themeConfig.letterSpacing,
      theme: resolveXtermTheme(themeConfig),
      allowProposedApi: true,
      scrollback: 5000,
    });
    const fitAddon = new FitAddon();
    const unicode11 = new Unicode11Addon();
    term.loadAddon(fitAddon);
    term.loadAddon(unicode11);
    term.unicode.activeVersion = "11";
    term.open(el);
    termRef.current = term;
    fitRef.current = fitAddon;

    const sendRawStringToPty = (str: string) => {
      if (!activeSession) return;
      const normalized = normalizeTerminalInput(str);
      if (!normalized) return;
      if (term.hasSelection()) {
        term.clearSelection();
      }
      invoke("write_pane_input", {
        paneId: activeSession.paneId,
        data: Array.from(textEncoder.encode(normalized)),
      }).catch(() => undefined);
    };

    const resetTextareaBuffer = (resetImeContext = false) => {
      const hadText =
        trackedInput.length > 0 ||
        Boolean(term.textarea && term.textarea.value.length > 0);
      trackedInput = "";
      if (term.textarea) {
        term.textarea.value = "";
        if (resetImeContext && hadText) {
          term.textarea.blur();
          term.textarea.focus({ preventScroll: true });
        }
      }
    };

    const onWindowBlur = () => {
      resetTextareaBuffer(true);
    };
    window.addEventListener("blur", onWindowBlur);

    // Intercept composition & input events in capture phase before xterm's CompositionHelper drops/locks them on macOS WKWebView
    const onCompositionEvent = (e: Event) => {
      if (e.target === term.textarea) {
        e.stopPropagation();
      }
    };

    const onTextareaInput = (e: Event) => {
      if (!term.textarea || e.target !== term.textarea) return;
      e.stopPropagation();

      const inputType = (e as InputEvent).inputType;
      if (inputType === "insertFromPaste" || inputType === "insertFromDrop") {
        resetTextareaBuffer(false);
        return;
      }

      const rawValue = normalizeTerminalInput(term.textarea.value);
      if (rawValue.includes("\n") || rawValue.includes("\r")) {
        const cleanValue = rawValue.replace(/[\r\n]+/g, "");
        const { backspaces, insertText } = computeImeDiff(
          trackedInput,
          cleanValue,
        );
        const delta = "\x7f".repeat(backspaces) + insertText;
        if (delta) {
          sendRawStringToPty(delta);
        }
        resetTextareaBuffer(true);
        sendRawStringToPty("\r");
        return;
      }

      const { backspaces, insertText } = computeImeDiff(trackedInput, rawValue);
      trackedInput = rawValue;

      const payload = "\x7f".repeat(backspaces) + insertText;
      if (payload) {
        sendRawStringToPty(payload);
      }

      if (rawValue.endsWith(" ") || rawValue.endsWith("\t")) {
        trackedInput = "";
        term.textarea.value = "";
      }
    };

    const onPasteReset = () => {
      resetTextareaBuffer(false);
    };

    const onContextMenuReset = () => {
      trackedInput = "";
    };

    el.addEventListener("compositionstart", onCompositionEvent, true);
    el.addEventListener("compositionupdate", onCompositionEvent, true);
    el.addEventListener("compositionend", onCompositionEvent, true);
    el.addEventListener("input", onTextareaInput, true);
    el.addEventListener("paste", onPasteReset, true);
    el.addEventListener("contextmenu", onContextMenuReset, true);

    term.attachCustomKeyEventHandler((ev: KeyboardEvent) => {
      const isModifierOnly =
        ev.key === "Shift" ||
        ev.key === "Control" ||
        ev.key === "Alt" ||
        ev.key === "Meta";

      if (isApplePlatform && ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        const key = ev.key.toLowerCase();
        if (key === "c" && term.hasSelection()) {
          if (ev.type === "keydown") {
            ev.preventDefault();
            navigator.clipboard
              .writeText(term.getSelection())
              .catch(() => undefined);
            term.clearSelection();
          }
          return false;
        }
        if (key === "v") {
          if (ev.type === "keydown") {
            resetTextareaBuffer(false);
          }
          return false;
        }
        if (key === "a") {
          if (ev.type === "keydown") {
            ev.preventDefault();
            term.selectAll();
          }
          return false;
        }
      }
      if (ev.metaKey) {
        if (ev.type === "keydown" && !isModifierOnly) {
          resetTextareaBuffer(true);
        }
        return true;
      }

      // Treat Option+Space (Alt+Space) on macOS as a standard ASCII space so it never inserts NBSP (\u00A0)
      if (
        ev.altKey &&
        !ev.ctrlKey &&
        !ev.metaKey &&
        (ev.code === "Space" || ev.key === "\u00a0" || ev.key === " ")
      ) {
        if (ev.type === "keydown") {
          ev.preventDefault();
          resetTextareaBuffer(true);
          sendRawStringToPty(" ");
        }
        return false;
      }

      if (!isApplePlatform && ev.ctrlKey && !ev.altKey && ev.type === "keydown") {
        const key = ev.key.toLowerCase();
        if (key === "c" && term.hasSelection()) {
          navigator.clipboard
            .writeText(term.getSelection())
            .catch(() => undefined);
          term.clearSelection();
          return false;
        }
        if (key === "v") {
          resetTextareaBuffer(false);
          return false;
        }
      }

      const isControlOrNavCode =
        ev.code === "Enter" ||
        ev.code === "NumpadEnter" ||
        ev.code === "Tab" ||
        ev.code === "Escape" ||
        ev.code === "ArrowUp" ||
        ev.code === "ArrowDown" ||
        ev.code === "ArrowLeft" ||
        ev.code === "ArrowRight" ||
        ev.code === "Home" ||
        ev.code === "End" ||
        ev.code === "PageUp" ||
        ev.code === "PageDown" ||
        ev.code === "Delete" ||
        /^F([1-9]|1[0-2])$/.test(ev.code);

      if (ev.ctrlKey || ev.altKey || isControlOrNavCode) {
        if (ev.type === "keydown" && !isModifierOnly) {
          resetTextareaBuffer(true);
          if (
            (ev.code === "Enter" || ev.code === "NumpadEnter") &&
            (ev.keyCode === 229 || ev.isComposing)
          ) {
            ev.preventDefault();
            sendRawStringToPty("\r");
            return false;
          }
        }
        return true;
      }

      const isBackspace =
        ev.code === "Backspace" || ev.key === "Backspace" || ev.keyCode === 8;
      if (isBackspace) {
        if (trackedInput.length > 0) {
          return false;
        }
        if (ev.type === "keydown" && (ev.keyCode === 229 || ev.isComposing)) {
          ev.preventDefault();
          sendRawStringToPty("\x7f");
          return false;
        }
        return true;
      }

      const isImeOrPrintable =
        ev.isComposing ||
        ev.keyCode === 229 ||
        ev.key === "Dead" ||
        ev.key.length === 1;

      if (isImeOrPrintable) {
        return false;
      }

      return true;
    });

    const inputDisposable = term.onData((data) => {
      sendRawStringToPty(data);
    });

    const binaryDisposable = term.onBinary((bin) => {
      if (!activeSession) return;
      const bytes = Array.from(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
      invoke("write_pane_input", {
        paneId: activeSession.paneId,
        data: bytes,
      }).catch(() => undefined);
    });

    const safeFit = () => {
      try {
        fitAddon.fit();
      } catch {
        // Ignore transient zero-size layout errors
      }
      if (activeSession) {
        invoke("resize_pane", {
          paneId: activeSession.paneId,
          cols: Math.max(20, term.cols),
          rows: Math.max(6, term.rows),
        }).catch(() => undefined);
      }
    };

    safeFit();
    onErrorRef.current(null);

    const onData = new Channel<number[]>();
    onData.onmessage = (bytes) => {
      if (cancelled) return;
      if (bytes && bytes.length > 0) {
        term.write(new Uint8Array(bytes));
      }
    };

    invoke<StartAgentSessionResponse>("start_agent_session", {
      runtimeKind,
      overrides: overridesRef.current,
      cols: Math.max(20, term.cols),
      rows: Math.max(6, term.rows),
      onData,
    })
      .then((res) => {
        if (cancelled) {
          invoke("stop_agent_session", { sessionId: res.sessionId }).catch(
            () => undefined,
          );
          return;
        }
        activeSession = res;
        sessionRef.current = res;
        setSessionReady(true);
        onSessionChangeRef.current(res);
        safeFit();
        term.focus();
      })
      .catch((err) => {
        if (!cancelled) {
          onSessionChangeRef.current(null);
          onErrorRef.current(String(err));
        }
      });

    resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(safeFit);
    });
    resizeObserver.observe(el);

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      window.removeEventListener("blur", onWindowBlur);
      el.removeEventListener("compositionstart", onCompositionEvent, true);
      el.removeEventListener("compositionupdate", onCompositionEvent, true);
      el.removeEventListener("compositionend", onCompositionEvent, true);
      el.removeEventListener("input", onTextareaInput, true);
      el.removeEventListener("paste", onPasteReset, true);
      el.removeEventListener("contextmenu", onContextMenuReset, true);
      inputDisposable.dispose();
      binaryDisposable.dispose();
      if (activeSession) {
        invoke("stop_agent_session", {
          sessionId: activeSession.sessionId,
        }).catch(() => undefined);
      }
      sessionRef.current = null;
      setSessionReady(false);
      onSessionChangeRef.current(null);
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [runtimeKind, restartNonce]);

  // Apply live theme/font updates without restarting the agent CLI session
  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.theme = resolveXtermTheme(themeConfig);
    term.options.fontFamily = resolveTerminalFontCss(themeConfig.fontFamily);
    term.options.fontSize = Math.max(11, themeConfig.fontSize - 1);
    term.options.lineHeight = themeConfig.lineHeight;
    term.options.letterSpacing = themeConfig.letterSpacing;
    term.options.cursorStyle = themeConfig.cursorStyle;
    try {
      fitRef.current?.fit();
    } catch {
      // ignore
    }
  }, [
    themeConfig.terminalPreset,
    themeConfig.fontFamily,
    themeConfig.fontSize,
    themeConfig.lineHeight,
    themeConfig.letterSpacing,
    themeConfig.cursorStyle,
  ]);

  // Deliver handoff prompts from Terminal selection or Docker Logs once PTY session is ready
  useEffect(() => {
    if (!pendingPrompt || !sessionReady || !sessionRef.current) return;
    const cleaned = pendingPrompt.text.replace(/\r?\n/g, " ").trim();
    if (cleaned) {
      invoke("write_pane_input", {
        paneId: sessionRef.current.paneId,
        data: Array.from(textEncoder.encode(cleaned)),
      }).catch(() => undefined);
      termRef.current?.focus();
    }
    onConsumePromptRef.current();
  }, [pendingPrompt, sessionReady]);

  const resolvedXtermTheme = resolveXtermTheme(themeConfig);

  return (
    <div
      ref={containerRef}
      style={{
        backgroundColor: resolvedXtermTheme.background,
        color: resolvedXtermTheme.foreground,
      }}
      onKeyDown={(e) => {
        // Keep Escape, Ctrl+C, and TUI shortcuts scoped inside the embedded agent PTY
        e.stopPropagation();
      }}
      className="flex-1 min-h-0 w-full p-2 overflow-hidden"
    />
  );
};

export const AiDrawer: React.FC<AiDrawerProps> = ({
  isOpen,
  scopeKey,
  openPaneIds,
  paneBadge,
  focusedSwitchTarget,
  onSwitchToFocusedTarget,
  themeConfig,
  appSettings,
  language,
  activeContext,
  contextSharingEnabled,
  pendingPrompt,
  onToggleContextSharing,
  onConsumePendingPrompt,
  onClose,
  onOpenAiSettings,
  onChangePolicy,
  onClearContainer,
  hosts = [],
  topologyShareNotes = true,
  onToggleTopologyShareNotes,
  pendingTopologyProposals = [],
  onApplyTopologyProposal,
  onRejectTopologyProposal,
  activeTopologyDiagramId = null,
  activeTopologyDiagramName = null,
}) => {
  const t = getI18n(language);
  const drawerMode: AiDrawerMode = appSettings.aiPreferredMode ?? "sidebar";
  const isTopology = activeContext.workspaceScope === "topology";
  const [drawerWidth, setDrawerWidth] = useState(480);
  const [tuiSessionScope, setTuiSessionScope] =
    useState<AgentWorkspaceScope | null>(null);
  const [selectedRuntime, setSelectedRuntime] = useState<AgentRuntimeKind>(
    appSettings.aiDefaultRuntime,
  );
  const [detected, setDetected] = useState<DetectedAgentRuntime[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [sidebarStreaming, setSidebarStreaming] = useState(false);
  const [sessionInfo, setSessionInfo] =
    useState<StartAgentSessionResponse | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [restartNonce, setRestartNonce] = useState(0);
  const [approvals, setApprovals] = useState<AgentApprovalRequest[]>([]);
  const [pendingDiscoveries, setPendingDiscoveries] = useState<
    TopologyDiscoveryRequest[]
  >([]);
  const [discoverySelection, setDiscoverySelection] = useState<
    Record<string, string[]>
  >({});
  const [pendingFileEdits, setPendingFileEdits] = useState<
    AgentFileEditRequest[]
  >([]);
  const [recentBackup, setRecentBackup] =
    useState<AgentFileBackupRecord | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [rollbackNotice, setRollbackNotice] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);
  const [stagedToast, setStagedToast] = useState<AgentCommandStagedEvent | null>(
    null,
  );

  const overrides = buildOverrides(appSettings);

  useEffect(() => {
    setSelectedRuntime(appSettings.aiDefaultRuntime);
  }, [appSettings.aiDefaultRuntime]);

  const rescanRuntimes = useCallback(async () => {
    setDetecting(true);
    try {
      const list = await invoke<DetectedAgentRuntime[]>(
        "detect_agent_runtimes",
        { overrides: buildOverrides(appSettings) },
      );
      setDetected(list);
    } catch {
      setDetected([]);
    } finally {
      setDetecting(false);
      setHasScanned(true);
    }
  }, [
    appSettings.aiClaudePath,
    appSettings.aiCodexPath,
    appSettings.aiOpencodePath,
  ]);

  useEffect(() => {
    if (isOpen && appSettings.aiAgentEnabled && drawerMode === "tui") {
      rescanRuntimes();
    }
  }, [isOpen, appSettings.aiAgentEnabled, drawerMode, rescanRuntimes]);

  // Listen for SSH Box Approval Gate, file-edit diff previews, backups, and command-staged notifications
  useEffect(() => {
    let unlistenApproval: (() => void) | null = null;
    let unlistenDiscovery: (() => void) | null = null;
    let unlistenStaged: (() => void) | null = null;
    let unlistenFileEdit: (() => void) | null = null;
    let unlistenFileApplied: (() => void) | null = null;
    let toastTimer: ReturnType<typeof setTimeout> | null = null;

    listen<AgentApprovalRequest>("agent:approval-requested", (event) => {
      setApprovals((prev) =>
        prev.some((a) => a.requestId === event.payload.requestId)
          ? prev
          : [...prev, event.payload],
      );
    }).then((fn) => {
      unlistenApproval = fn;
    });

    listen<TopologyDiscoveryRequest>(
      "agent:topology-discovery-requested",
      (event) => {
        const req = event.payload;
        setPendingDiscoveries((prev) =>
          prev.some((d) => d.requestId === req.requestId)
            ? prev
            : [...prev, req],
        );
        setDiscoverySelection((prev) =>
          prev[req.requestId] !== undefined
            ? prev
            : {
                ...prev,
                [req.requestId]: req.hosts.map((h) => h.hostId),
              },
        );
      },
    ).then((fn) => {
      unlistenDiscovery = fn;
    });

    listen<AgentFileEditRequest>("agent:file-edit-requested", (event) => {
      setPendingFileEdits((prev) =>
        prev.some((a) => a.requestId === event.payload.requestId)
          ? prev
          : [...prev, event.payload],
      );
    }).then((fn) => {
      unlistenFileEdit = fn;
    });

    listen<AgentFileBackupRecord>("agent:file-edit-applied", (event) => {
      setRecentBackup(event.payload);
      setRollbackNotice(null);
    }).then((fn) => {
      unlistenFileApplied = fn;
    });

    listen<AgentCommandStagedEvent>("agent:command-staged", (event) => {
      setStagedToast(event.payload);
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setStagedToast(null), 4500);
    }).then((fn) => {
      unlistenStaged = fn;
    });

    return () => {
      unlistenApproval?.();
      unlistenDiscovery?.();
      unlistenStaged?.();
      unlistenFileEdit?.();
      unlistenFileApplied?.();
      if (toastTimer) clearTimeout(toastTimer);
    };
  }, []);

  const handleResolveApproval = async (
    requestId: string,
    decision: ApprovalDecision,
  ) => {
    setApprovals((prev) => prev.filter((a) => a.requestId !== requestId));
    try {
      await invoke("resolve_agent_approval", { requestId, decision });
    } catch {
      // Request may already have expired or resolved
    }
  };

  const handleToggleDiscoveryHost = (requestId: string, hostId: string) => {
    setDiscoverySelection((prev) => {
      const current = prev[requestId] ?? [];
      const exists = current.includes(hostId);
      return {
        ...prev,
        [requestId]: exists
          ? current.filter((id) => id !== hostId)
          : [...current, hostId],
      };
    });
  };

  const handleResolveDiscovery = async (
    requestId: string,
    decision: TopologyDiscoveryDecision,
  ) => {
    setPendingDiscoveries((prev) =>
      prev.filter((d) => d.requestId !== requestId),
    );
    setDiscoverySelection((prev) => {
      const next = { ...prev };
      delete next[requestId];
      return next;
    });
    try {
      await invoke("resolve_topology_discovery", { requestId, decision });
    } catch {
      // Request may already have expired or resolved
    }
  };

  const handleResolveFileEdit = async (
    requestId: string,
    decision: FileEditDecision,
  ) => {
    setPendingFileEdits((prev) => prev.filter((a) => a.requestId !== requestId));
    try {
      await invoke("resolve_agent_file_edit", { requestId, decision });
    } catch {
      // Request may already have expired or resolved
    }
  };

  const handleRollbackBackup = async () => {
    if (!recentBackup || rollingBack) return;
    setRollingBack(true);
    setRollbackNotice(null);
    try {
      await invoke<string>("rollback_agent_file_edit", {
        backupId: recentBackup.backupId,
      });
      setRecentBackup(null);
      setRollbackNotice({ text: t.aiRollbackDone });
    } catch (err) {
      setRollbackNotice({
        text: `${t.aiRollbackFailed}: ${String(err)}`,
        isError: true,
      });
    } finally {
      setRollingBack(false);
    }
  };

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = drawerWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(
        MAX_DRAWER_WIDTH,
        Math.max(MIN_DRAWER_WIDTH, startWidth + (startX - ev.clientX)),
      );
      setDrawerWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Keep Sidebar mounted while hidden so chat history persists across collapse/reopen
  const keepMountedInSidebar =
    appSettings.aiAgentEnabled && drawerMode === "sidebar";
  if (!isOpen && !keepMountedInSidebar) return null;

  const currentMeta = detected.find((d) => d.kind === selectedRuntime);
  const prodHost = isProdLabel(
    activeContext.hostTags ?? [],
    activeContext.hostLabel,
  );
  const activeRuntimeAvailable = currentMeta?.available ?? false;

  const activeModeBadge =
    appSettings.aiSidebarBackend === "acp"
      ? ACP_LABELS[appSettings.aiAcpRuntime] ?? appSettings.aiAcpRuntime
      : appSettings.aiLlmModel || appSettings.aiLlmProvider;

  const riskBadge = (risk: CommandRisk) => {
    if (risk === "highRisk") {
      return (
        <span className="px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-400 border border-rose-500/40 text-[10px] font-semibold uppercase tracking-wide inline-flex items-center gap-1">
          <ShieldAlert className="w-3 h-3" />
          {t.aiRiskHigh}
        </span>
      );
    }
    if (risk === "safeRead") {
      return (
        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 text-[10px] font-semibold uppercase tracking-wide inline-flex items-center gap-1">
          <ShieldCheck className="w-3 h-3" />
          {t.aiRiskSafe}
        </span>
      );
    }
    return (
      <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/35 text-[10px] font-semibold uppercase tracking-wide inline-flex items-center gap-1">
        <AlertTriangle className="w-3 h-3" />
        {t.aiRiskMutate}
      </span>
    );
  };

  const activeScope: AgentWorkspaceScope = isTopology ? "topology" : "host";
  const tuiScopeMismatch =
    drawerMode === "tui" &&
    sessionInfo !== null &&
    tuiSessionScope !== null &&
    tuiSessionScope !== activeScope;

  const isAiBusy = sidebarStreaming || (drawerMode === "tui" && detecting);
  const isTuiMode = drawerMode === "tui";
  const activeTerminalPreset =
    TERMINAL_PRESETS.find((p) => p.id === themeConfig.terminalPreset) ??
    TERMINAL_PRESETS[0];
  const terminalMode = activeTerminalPreset.mode;
  const resolvedXtermTheme = resolveXtermTheme(themeConfig);

  return (
    <aside
      style={{ width: drawerWidth }}
      className={`relative h-full shrink-0 flex-col z-20 select-none overflow-hidden ${
        isTuiMode
          ? `bg-background py-2 pr-2 ${isTopology ? "pl-2" : "pl-0"}`
          : "border-l border-border bg-card/95 backdrop-blur-md"
      } ${isOpen ? "flex ai-drawer-enter" : "hidden"}`}
    >
      {/* Left-edge drag resizer */}
      <div
        onMouseDown={handleResizeStart}
        className={`absolute top-0 bottom-0 left-0 cursor-col-resize hover:bg-primary/50 transition-colors z-30 ${
          isTuiMode ? "w-1.5" : "w-1"
        }`}
      />

      <div
        data-terminal-mode={isTuiMode ? terminalMode : undefined}
        style={
          isTuiMode
            ? ({
                backgroundColor: resolvedXtermTheme.background,
                "--term-bg": resolvedXtermTheme.background,
                "--term-fg": resolvedXtermTheme.foreground,
              } as React.CSSProperties)
            : undefined
        }
        className={
          isTuiMode
            ? "terminal-chrome-surface relative flex-1 min-h-0 flex flex-col rounded-xl overflow-hidden border border-border/90 shadow-xs"
            : "relative flex-1 min-h-0 flex flex-col overflow-hidden"
        }
      >
      {/* Ambient glow at the top of the drawer */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-36 ambient-glow-top ambient-glow-violet z-0" />

      {/* Traveling light beam along the top edge while AI is thinking/streaming */}
      {isAiBusy && (
        <div className="absolute top-0 left-0 right-0 h-[2px] ai-stream-beam z-40 pointer-events-none" />
      )}

      {/* 1. Minimal Single-Mode Header */}
      <div
        className={`relative z-10 border-b border-border/80 flex items-center justify-between shrink-0 ${
          isTuiMode
            ? "h-8 px-2.5 bg-card/95 gap-1.5"
            : "px-3 py-2.5 gap-2"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <div
            className={`rounded-md bg-primary/15 border border-primary/35 flex items-center justify-center shrink-0 transition-all ${
              isTuiMode ? "w-5 h-5" : "w-6 h-6 rounded-lg"
            } ${isAiBusy ? "ai-orb-breathe-fast" : "ai-orb-breathe"}`}
          >
            <Sparkles className={isTuiMode ? "w-3 h-3 text-primary" : "w-3.5 h-3.5 text-primary"} />
          </div>
          {drawerMode === "tui" ? (
            <>
              <select
                value={selectedRuntime}
                onChange={(e) => {
                  setSelectedRuntime(e.target.value as AgentRuntimeKind);
                  setSessionError(null);
                }}
                className="h-6 px-1.5 rounded-md bg-secondary border border-border text-[11px] font-semibold text-foreground focus:outline-none focus:border-primary cursor-pointer min-w-0"
              >
                <option value="claude">Claude Code</option>
                <option value="codex">Codex</option>
                <option value="opencode">OpenCode</option>
              </select>
              {sessionInfo ? (
                <span
                  title={`MCP 127.0.0.1:${sessionInfo.mcpPort}`}
                  className="hl-token-success rounded-full px-1.5 py-0.5 text-[9.5px] font-mono font-semibold tabular-nums inline-flex items-center gap-1 shrink-0"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                  <span className="hidden sm:inline">MCP 127.0.0.1</span>
                </span>
              ) : sessionError ? (
                <span className="hl-token-danger rounded-full px-1.5 py-0.5 text-[9.5px] font-mono font-semibold inline-flex items-center gap-1 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-danger" />
                  <span className="hidden sm:inline">MCP offline</span>
                </span>
              ) : null}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenAiSettings}
                title={t.aiOpenSettings}
                className="text-xs font-semibold text-foreground hover:text-primary truncate cursor-pointer text-left"
              >
                {activeModeBadge}
              </button>
              {appSettings.aiAgentEnabled && (
                <span className="hl-token-success rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold inline-flex items-center gap-1.5 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                  <span className="hidden sm:inline">MCP 127.0.0.1</span>
                </span>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {!isTopology && (
            <select
              value={appSettings.aiExecutionPolicy}
              onChange={(e) =>
                onChangePolicy(e.target.value as AgentExecutionPolicy)
              }
              title="Execution Policy"
              className={`rounded-md bg-background border border-border text-[10px] font-medium text-muted-foreground focus:outline-none focus:border-primary cursor-pointer ${
                isTuiMode ? "h-6 px-1.5" : "h-7 px-1.5 rounded-lg"
              }`}
            >
              <option value="suggestOnly">{t.aiPolicySuggestOnly}</option>
              <option value="askAll">{t.aiPolicyAskAll}</option>
              <option value="autoReadOnly">{t.aiPolicyAutoReadOnly}</option>
            </select>
          )}
          {drawerMode === "tui" && (
            <button
              type="button"
              onClick={() => setRestartNonce((n) => n + 1)}
              title={t.aiRestart}
              className="h-6 w-6 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAiSettings}
            title={t.aiOpenSettings}
            className={`${isTuiMode ? "h-6 w-6 rounded-md" : "h-7 w-7 rounded-lg"} hover:bg-accent text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer`}
          >
            <Settings className={isTuiMode ? "w-3 h-3" : "w-3.5 h-3.5"} />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            className={`${isTuiMode ? "h-6 w-6 rounded-md" : "h-7 w-7 rounded-lg"} hover:bg-accent text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer`}
          >
            <X className={isTuiMode ? "w-3 h-3" : "w-3.5 h-3.5"} />
          </button>
        </div>
      </div>

      {/* 2. Context Strip */}
      <div
        className={`relative z-10 flex items-center justify-between gap-2 shrink-0 ${
          isTuiMode
            ? "h-7 px-2.5 border-b border-border/60 bg-card/45 text-[10.5px]"
            : "px-3 py-1.5 border-b border-border/70 bg-background/50 text-[11px]"
        }`}
      >
        {isTopology ? (
          <>
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <Network className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span className="truncate font-medium text-foreground/90">
                {activeTopologyDiagramName || t.topoAiNoDiagram}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleTopologyShareNotes && (
                <button
                  type="button"
                  onClick={onToggleTopologyShareNotes}
                  title={t.topoAiShareNotesHint}
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-medium cursor-pointer shrink-0 transition-all inline-flex items-center gap-1 active:scale-95 ${
                    topologyShareNotes
                      ? "bg-amber-500/12 text-amber-300 border-amber-500/35"
                      : "bg-secondary text-muted-foreground border-border"
                  }`}
                >
                  <StickyNote className="w-2.5 h-2.5" />
                  <span>{t.topoAiShareNotes}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onToggleContextSharing}
                className={`px-2 py-0.5 rounded-md border text-[10px] font-medium cursor-pointer shrink-0 transition-all inline-flex items-center gap-1.5 active:scale-95 ${
                  contextSharingEnabled
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                    : "bg-secondary text-muted-foreground border-border"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    contextSharingEnabled
                      ? "bg-emerald-400 animate-pulse"
                      : "bg-muted-foreground/60"
                  }`}
                />
                <span>{contextSharingEnabled ? t.aiContextSharing : t.aiContextPaused}</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span
                title={
                  language === "vi"
                    ? "Phạm vi cô lập: chỉ đọc và thao tác đúng pane/host đang chọn"
                    : "Isolated scope: locked to the currently focused pane/host only"
                }
                className="inline-flex items-center gap-1 text-primary/90 shrink-0"
              >
                <Lock className="w-3 h-3" />
              </span>
              <TerminalIcon className="w-3 h-3 text-muted-foreground shrink-0" />
              {paneBadge && (
                <span className="px-1.5 py-0.2 rounded bg-primary/15 text-primary border border-primary/35 font-mono text-[10px] font-semibold shrink-0">
                  {paneBadge}
                </span>
              )}
              <span className="truncate font-mono text-foreground/90">
                {activeContext.hostLabel || "Local"}
              </span>
              {prodHost && (
                <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-400 border border-rose-500/40 text-[9px] font-bold shrink-0">
                  PROD
                </span>
              )}
              {activeContext.activeContainerName && (
                <span className="px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-400 border border-sky-500/35 text-[9px] font-mono inline-flex items-center gap-1 max-w-[130px] shrink-0">
                  <span className="truncate">{activeContext.activeContainerName}</span>
                  {onClearContainer && (
                    <button
                      type="button"
                      onClick={onClearContainer}
                      className="hover:text-foreground cursor-pointer"
                      aria-label="Detach container"
                    >
                      ×
                    </button>
                  )}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onToggleContextSharing}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-medium cursor-pointer shrink-0 transition-all inline-flex items-center gap-1.5 active:scale-95 ${
                contextSharingEnabled
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : "bg-secondary text-muted-foreground border-border"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  contextSharingEnabled
                    ? "bg-emerald-400 animate-pulse"
                    : "bg-muted-foreground/60"
                }`}
              />
              <span>{contextSharingEnabled ? t.aiContextSharing : t.aiContextPaused}</span>
            </button>
          </>
        )}
      </div>

      {/* 2a. TUI Scope Switch Notice */}
      {tuiScopeMismatch && (
        <div className="relative z-10 px-3 py-1.5 border-b border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-2 text-[11px] shrink-0">
          <span className="text-amber-200/95 leading-snug">
            {t.topoAiTuiRestartHint}
          </span>
          <button
            type="button"
            onClick={() => setRestartNonce((n) => n + 1)}
            className="px-2 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold text-[10px] shrink-0 cursor-pointer"
          >
            {t.aiRestart}
          </button>
        </div>
      )}

      {/* 2b. Explicit pin notice when Terminal AI is locked to another pane */}
      {drawerMode === "tui" && focusedSwitchTarget && onSwitchToFocusedTarget && (
        <div className="relative z-10 px-3 py-1.5 border-b border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 truncate text-amber-200/95">
            <Lock className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="truncate">
              {language === "vi"
                ? `Đang khóa vào ${paneBadge ? `${paneBadge} · ` : ""}${activeContext.hostLabel || "Local"}`
                : `Locked to ${paneBadge ? `${paneBadge} · ` : ""}${activeContext.hostLabel || "Local"}`}
            </span>
          </div>
          <button
            type="button"
            onClick={onSwitchToFocusedTarget}
            title={
              focusedSwitchTarget.isOtherTab && focusedSwitchTarget.tabTitle
                ? `${focusedSwitchTarget.tabTitle} · ${focusedSwitchTarget.hostLabel}`
                : focusedSwitchTarget.hostLabel
            }
            className="px-2 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold text-[10px] shrink-0 cursor-pointer transition-colors"
          >
            {language === "vi"
              ? `Chuyển sang ${focusedSwitchTarget.paneBadge ? `${focusedSwitchTarget.paneBadge} · ` : ""}${focusedSwitchTarget.hostLabel}`
              : `Switch to ${focusedSwitchTarget.paneBadge ? `${focusedSwitchTarget.paneBadge} · ` : ""}${focusedSwitchTarget.hostLabel}`}
          </button>
        </div>
      )}

      {/* 3. Staged Command Toast */}
      {stagedToast && (
        <div className="relative z-10 mx-2.5 mt-2 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[11px] text-emerald-300 flex items-start gap-2 shrink-0 ai-toast-enter">
          <CornerDownLeft className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold">{t.aiCommandStagedToast}</div>
            <div className="font-mono text-[10px] opacity-90 truncate">
              {stagedToast.command}
            </div>
          </div>
        </div>
      )}

      {/* 3b. 1-Click Rollback Banner for latest applied file edit */}
      {(recentBackup || rollbackNotice) && (
        <div
          className={`relative z-10 mx-2.5 mt-2 px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 shrink-0 ai-toast-enter ${
            rollbackNotice?.isError
              ? "bg-rose-500/15 border-rose-500/35 text-rose-300"
              : "bg-sky-500/12 border-sky-500/35 text-sky-200"
          }`}
        >
          <div className="min-w-0 flex-1">
            {rollbackNotice ? (
              <div className="truncate">{rollbackNotice.text}</div>
            ) : recentBackup ? (
              <>
                <div className="font-semibold truncate">
                  {t.aiBackupApplied}:{" "}
                  <span className="font-mono">{recentBackup.originalPath}</span>
                </div>
                <div className="font-mono text-[10px] opacity-80 truncate">
                  {recentBackup.backupPath}
                </div>
              </>
            ) : null}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {recentBackup && (
              <button
                type="button"
                disabled={rollingBack}
                onClick={handleRollbackBackup}
                className="h-6 px-2 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Undo2 className="w-3 h-3" />
                <span>{t.aiRollback}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setRecentBackup(null);
                setRollbackNotice(null);
              }}
              className="h-6 w-6 rounded-md hover:bg-accent inline-flex items-center justify-center cursor-pointer"
              aria-label="Dismiss"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* 3e. Topology Live Discovery Approval Queue */}
      {pendingDiscoveries.length > 0 && (
        <div className="relative z-10 p-2.5 border-b border-cyan-500/40 bg-cyan-500/10 space-y-2 max-h-[50%] overflow-y-auto shrink-0">
          {pendingDiscoveries.map((req, idx) => {
            const selectedIds =
              discoverySelection[req.requestId] ??
              req.hosts.map((h) => h.hostId);
            const selectedSet = new Set(selectedIds);
            const hasSelectedProd = req.hosts.some(
              (h) => h.isProd && selectedSet.has(h.hostId),
            );
            return (
              <div
                key={req.requestId}
                className="surface-card card-accent-top card-accent-cyan rounded-xl p-3 space-y-2 ai-approval-card"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground min-w-0">
                    <Radar className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span>{t.topoAiDiscoverTitle}</span>
                    {pendingDiscoveries.length > 1 && (
                      <span className="px-1.5 py-0.5 rounded bg-secondary text-muted-foreground border border-border font-mono text-[9px] shrink-0">
                        {idx + 1}/{pendingDiscoveries.length}
                      </span>
                    )}
                  </div>
                  {riskBadge("safeRead")}
                </div>
                {req.reason && (
                  <p className="text-[11px] text-muted-foreground leading-snug select-text">
                    {req.reason}
                  </p>
                )}
                <p className="text-[10px] text-muted-foreground leading-snug">
                  {t.topoAiDiscoverDesc}
                </p>
                <div className="flex items-center gap-1 flex-wrap">
                  {req.probes.map((probe) => (
                    <span
                      key={probe}
                      className="px-1.5 py-0.5 rounded-md bg-cyan-500/10 text-cyan-300 border border-cyan-500/25 text-[9px] font-medium"
                    >
                      {probe}
                    </span>
                  ))}
                </div>
                <div className="space-y-1 rounded-lg border border-border/70 bg-background/60 p-1.5">
                  {req.hosts.map((h) => {
                    const checked = selectedSet.has(h.hostId);
                    return (
                      <label
                        key={h.hostId}
                        className="flex items-center gap-2 px-1.5 py-1 rounded-md hover:bg-accent/50 cursor-pointer text-[11px]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            handleToggleDiscoveryHost(req.requestId, h.hostId)
                          }
                          className="accent-cyan-500 rounded cursor-pointer shrink-0"
                        />
                        <span className="font-semibold text-foreground truncate">
                          {h.alias}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground truncate">
                          {h.hostname}
                        </span>
                        {h.isProd && (
                          <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-400 border border-rose-500/40 text-[9px] font-bold shrink-0 ml-auto">
                            PROD
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
                {hasSelectedProd && (
                  <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300 leading-snug">
                    {t.topoAiDiscoverProdWarn}
                  </div>
                )}
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() =>
                      handleResolveDiscovery(req.requestId, {
                        kind: "scan",
                        hostIds: selectedIds,
                      })
                    }
                    className="h-7 px-2.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Check className="w-3 h-3" />
                    <span>
                      {t.topoAiDiscoverScan.replace(
                        "{n}",
                        String(selectedIds.length),
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleResolveDiscovery(req.requestId, { kind: "deny" })
                    }
                    className="h-7 px-2.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-400 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-rose-500/25 cursor-pointer ml-auto"
                  >
                    <X className="w-3 h-3" />
                    <span>{t.topoAiDiscoverDeny}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3d. Topology AI Proposal Approval Queue */}
      {isTopology && pendingTopologyProposals.length > 0 && (
        <div className="relative z-10 p-2.5 border-b border-violet-500/40 bg-violet-500/10 space-y-2 max-h-[50%] overflow-y-auto shrink-0">
          {pendingTopologyProposals.map((prop, idx) => {
            const isStale =
              prop.mode === "update_active" &&
              prop.baseDiagramId !== activeTopologyDiagramId;
            const preview = !isStale
              ? buildTopologyPreview(
                  prop.mode === "create_diagram"
                    ? null
                    : (activeContext.topologyContext?.activeDiagram ?? null),
                  prop,
                  hosts,
                )
              : null;
            const stats = preview?.stats;
            const opLines = prop.operations.map((op) =>
              describeTopologyAiOp(op, hosts, language),
            );
            return (
              <div
                key={prop.proposalId}
                className="surface-card card-accent-top card-accent-violet rounded-xl p-3 space-y-2 ai-approval-card"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground min-w-0">
                    <Network className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                    <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/35 text-[9px] font-bold uppercase tracking-wide shrink-0">
                      {prop.mode === "create_diagram"
                        ? t.topoAiProposalCreate
                        : t.topoAiProposalUpdate}
                    </span>
                    {pendingTopologyProposals.length > 1 && (
                      <span className="px-1.5 py-0.5 rounded bg-secondary text-muted-foreground border border-border font-mono text-[9px] shrink-0">
                        {idx + 1}/{pendingTopologyProposals.length}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-xs font-medium text-foreground leading-snug select-text">
                  {prop.summary}
                </p>
                {stats && (
                  <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono">
                    {stats.groupsAdded > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        +{stats.groupsAdded} cluster
                      </span>
                    )}
                    {stats.nodesAdded > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        +{stats.nodesAdded} node
                      </span>
                    )}
                    {stats.edgesAdded > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        +{stats.edgesAdded} edge
                      </span>
                    )}
                    {stats.groupsUpdated + stats.nodesUpdated + stats.edgesUpdated > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        ~{stats.groupsUpdated + stats.nodesUpdated + stats.edgesUpdated} {t.topoAiUpdatedBadge.toLowerCase()}
                      </span>
                    )}
                    {stats.groupsRemoved + stats.nodesRemoved + stats.edgesRemoved > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
                        -{stats.groupsRemoved + stats.nodesRemoved + stats.edgesRemoved} {t.topoAiRemovedBadge.toLowerCase()}
                      </span>
                    )}
                  </div>
                )}
                {opLines.length <= 6 ? (
                  <ul className="space-y-0.5 text-[10px] font-mono text-muted-foreground select-text bg-background/60 rounded-lg border border-border/60 p-2">
                    {opLines.map((line, i) => (
                      <li key={i} className="truncate">
                        {line}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <details className="rounded-lg border border-border/60 bg-background/60 px-2 py-1.5 text-[10px] text-muted-foreground">
                    <summary className="cursor-pointer font-medium select-none">
                      {t.topoAiProposalOps.replace("{n}", String(opLines.length))}
                    </summary>
                    <ul className="mt-1.5 space-y-0.5 font-mono max-h-32 overflow-y-auto select-text">
                      {opLines.map((line, i) => (
                        <li key={i} className="truncate">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {preview && preview.warnings.length > 0 && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-200 space-y-0.5">
                    <div className="font-semibold">{t.topoAiWarnings}</div>
                    {preview.warnings.slice(0, 4).map((w, i) => (
                      <div key={i} className="truncate">
                        • {w}
                      </div>
                    ))}
                  </div>
                )}
                {isStale && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-200">
                    {t.topoAiStaleDiagram}
                  </div>
                )}
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={isStale}
                    onClick={() => onApplyTopologyProposal?.(prop.proposalId)}
                    className="h-7 px-2.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Check className="w-3 h-3" />
                    <span>{t.topoAiProposalApply}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectTopologyProposal?.(prop.proposalId)}
                    className="h-7 px-2.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-400 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-rose-500/25 cursor-pointer ml-auto"
                  >
                    <X className="w-3 h-3" />
                    <span>{t.topoAiProposalReject}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3c. SFTP File Edit Diff-Preview Approval Queue */}
      {pendingFileEdits.length > 0 && (
        <div className="relative z-10 p-2.5 border-b border-sky-500/40 bg-sky-500/10 space-y-2 max-h-[50%] overflow-y-auto shrink-0">
          {pendingFileEdits.map((req) => (
            <div
              key={req.requestId}
              className={`surface-card card-accent-top rounded-xl p-3 space-y-2.5 ai-approval-card ${
                req.isProd
                  ? "card-accent-rose border-rose-500/45 bg-rose-500/[0.06]"
                  : "card-accent-cyan"
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground min-w-0">
                  {req.isProd ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-danger shrink-0" />
                  ) : (
                    <FileCode2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  )}
                  <span>{t.aiFileEditTitle}</span>
                  <span className="font-mono text-primary truncate">
                    {req.hostLabel}
                  </span>
                  {req.isProd && (
                    <span className="hl-token-danger px-1.5 py-0.5 rounded font-mono text-[9px] font-bold tracking-wide shrink-0">
                      PROD
                    </span>
                  )}
                </div>
                {req.isNewFile && (
                  <span className="hl-token-success px-1.5 py-0.5 rounded font-mono text-[9.5px] font-semibold shrink-0">
                    {t.aiFileEditNew}
                  </span>
                )}
              </div>
              {req.reason && (
                <p className="text-[11px] text-muted-foreground leading-snug select-text">
                  {req.reason}
                </p>
              )}
              <div className="surface-recessed rounded-xl overflow-hidden">
                <div className="px-2.5 py-1.5 border-b border-border/70 bg-card/75 flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
                  <span className="text-foreground/90 truncate select-text">
                    {req.path}
                  </span>
                  {!req.isNewFile && (
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <span className="text-success font-semibold">
                        +{req.addedLines}
                      </span>
                      <span className="text-danger font-semibold">
                        -{req.removedLines}
                      </span>
                    </span>
                  )}
                </div>
                <div className="overflow-auto max-h-40 font-mono text-[10px] leading-4 select-text">
                  {req.diffLines.map((line, idx) => {
                    const rowCls =
                      line.kind === "add"
                        ? "bg-[var(--hl-success-bg)] text-[var(--hl-success-fg)] font-medium"
                        : line.kind === "remove"
                          ? "bg-[var(--hl-danger-bg)] text-[var(--hl-danger-fg)] font-medium"
                          : line.kind === "skip"
                            ? "text-muted-foreground/70 italic bg-secondary/40"
                            : "text-muted-foreground";
                    const prefix =
                      line.kind === "add"
                        ? "+"
                        : line.kind === "remove"
                          ? "-"
                          : " ";
                    return (
                      <div
                        key={idx}
                        className={`px-2.5 py-0.5 whitespace-pre ${rowCls}`}
                      >
                        <span className="inline-block w-3 select-none opacity-80">
                          {prefix}
                        </span>
                        {line.text}
                      </div>
                    );
                  })}
                  {req.truncated && (
                    <div className="px-2.5 py-1 text-[10px] text-[var(--hl-warning-fg)] bg-[var(--hl-warning-bg)] border-t border-border/60">
                      {t.aiFileEditTruncated}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleResolveFileEdit(req.requestId, "apply")}
                  className={`h-7 px-2.5 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    req.isProd
                      ? "bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold"
                      : "bg-primary text-primary-foreground font-semibold hover:opacity-90"
                  }`}
                >
                  <Check className="w-3 h-3" />
                  {t.aiFileEditApply}
                </button>
                <button
                  type="button"
                  onClick={() => handleResolveFileEdit(req.requestId, "deny")}
                  className="h-7 px-2.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-400 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-rose-500/25 cursor-pointer ml-auto"
                >
                  <X className="w-3 h-3" />
                  {t.aiFileEditDeny}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 4. Approval Queue Bar */}
      {approvals.length > 0 && (
        <div className="relative z-10 p-2.5 border-b border-amber-500/40 bg-amber-500/10 space-y-2 max-h-[48%] overflow-y-auto shrink-0">
          {approvals.map((req, idx) => (
            <div
              key={req.requestId}
              className={`surface-card card-accent-top rounded-xl p-3 space-y-2 ai-approval-card ${
                req.isProd || req.risk === "highRisk"
                  ? "card-accent-rose border-rose-500/45 bg-rose-500/[0.06]"
                  : req.risk === "safeRead"
                    ? "card-accent-emerald"
                    : "card-accent-amber"
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground min-w-0">
                  {(req.isProd || req.risk === "highRisk") && (
                    <ShieldAlert className="w-3.5 h-3.5 text-danger shrink-0" />
                  )}
                  <span>{t.aiApprovalTitle}</span>
                  <span className="font-mono text-primary truncate">
                    {req.hostLabel}
                  </span>
                  {req.isProd && (
                    <span className="hl-token-danger px-1.5 py-0.5 rounded font-mono text-[9px] font-bold tracking-wide shrink-0">
                      PROD
                    </span>
                  )}
                  {approvals.length > 1 && (
                    <span className="px-1.5 py-0.5 rounded bg-secondary text-muted-foreground border border-border font-mono tabular-nums text-[9px] shrink-0">
                      {idx + 1}/{approvals.length}
                    </span>
                  )}
                </div>
                {riskBadge(req.risk)}
              </div>
              {req.reason && (
                <p className="text-[11px] text-muted-foreground leading-snug select-text">
                  {req.reason}
                </p>
              )}
              <pre className="surface-recessed text-[11px] font-mono rounded-lg px-2.5 py-2 max-h-28 overflow-auto text-foreground select-text whitespace-pre-wrap break-all">
                {req.command}
              </pre>
              {req.riskReasons.length > 0 && (
                <div className="text-[10px] text-muted-foreground">
                  {req.riskReasons.join(" · ")}
                </div>
              )}
              <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleResolveApproval(req.requestId, "run")}
                  className="h-7 px-2.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90 cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                  {t.aiApproveRun}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleResolveApproval(req.requestId, "insertInstead")
                  }
                  className="h-7 px-2.5 rounded-lg bg-secondary border border-border text-foreground text-[11px] font-medium inline-flex items-center gap-1 hover:bg-accent cursor-pointer"
                >
                  <CornerDownLeft className="w-3 h-3" />
                  {t.aiApproveInsert}
                </button>
                <button
                  type="button"
                  onClick={() => handleResolveApproval(req.requestId, "deny")}
                  className="h-7 px-2.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-400 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-rose-500/25 cursor-pointer ml-auto"
                >
                  <X className="w-3 h-3" />
                  {t.aiApproveDeny}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 5. Body (Phase 2: Sidebar mode OR Phase 1: Embedded TUI mode) */}
      <div
        className={`relative z-10 flex-1 min-h-0 flex flex-col ${
          isTuiMode ? "" : "bg-background/40"
        }`}
      >
        {!appSettings.aiAgentEnabled ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-primary" />
            </div>
            <div className="text-sm font-semibold text-foreground">
              {t.aiOptInTitle}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-xs">
              {t.aiOptInDesc}
            </p>
            <button
              type="button"
              onClick={onOpenAiSettings}
              className="mt-1 h-8 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              {t.aiOpenSettings}
            </button>
          </div>
        ) : drawerMode === "sidebar" ? (
          <AiSidebarView
            scopeKey={scopeKey}
            openPaneIds={openPaneIds}
            paneBadge={paneBadge}
            appSettings={appSettings}
            language={language}
            activeContext={activeContext}
            pendingPrompt={pendingPrompt}
            onConsumePendingPrompt={onConsumePendingPrompt}
            onStreamingChange={setSidebarStreaming}
          />
        ) : !hasScanned || (detecting && detected.length === 0) ? (
          <div className="flex-1 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <RefreshCw className="w-4 h-4 animate-spin text-primary" />
            <span>Detecting local CLI runtimes…</span>
          </div>
        ) : !activeRuntimeAvailable ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <TerminalIcon className="w-8 h-8 text-muted-foreground/70" />
            <div className="text-sm font-semibold text-foreground">
              {currentMeta?.label || selectedRuntime}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-xs">
              {currentMeta?.note || t.aiRuntimeUnavailable}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <button
                type="button"
                onClick={rescanRuntimes}
                className="h-8 px-3 rounded-xl bg-secondary border border-border text-xs font-medium text-foreground inline-flex items-center gap-1.5 hover:bg-accent cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${detecting ? "animate-spin" : ""}`}
                />
                {t.aiRescan}
              </button>
              <button
                type="button"
                onClick={onOpenAiSettings}
                className="h-8 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                {t.aiOpenSettings}
              </button>
            </div>
          </div>
        ) : sessionError ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <AlertTriangle className="w-7 h-7 text-rose-400" />
            <p className="text-xs text-rose-300 leading-relaxed max-w-xs select-text break-words">
              {sessionError}
            </p>
            <button
              type="button"
              onClick={() => {
                setSessionError(null);
                setRestartNonce((n) => n + 1);
              }}
              className="h-8 px-3 rounded-xl bg-secondary border border-border text-xs font-medium text-foreground inline-flex items-center gap-1.5 hover:bg-accent cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.aiRestart}
            </button>
          </div>
        ) : (
          <AiTuiView
            runtimeKind={selectedRuntime}
            overrides={overrides}
            themeConfig={themeConfig}
            restartNonce={restartNonce}
            pendingPrompt={pendingPrompt}
            onConsumePendingPrompt={onConsumePendingPrompt}
            onSessionChange={(info) => {
              setSessionInfo(info);
              setTuiSessionScope(info ? activeScope : null);
            }}
            onError={setSessionError}
          />
        )}
      </div>
      </div>
    </aside>
  );
};
