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
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal as TerminalIcon,
  X,
} from "lucide-react";
import type {
  AgentActiveContext,
  AgentApprovalRequest,
  AgentCommandStagedEvent,
  AgentExecutionPolicy,
  AgentRuntimeKind,
  AgentRuntimeOverrides,
  ApprovalDecision,
  CommandRisk,
  DetectedAgentRuntime,
  StartAgentSessionResponse,
} from "../types";
import {
  AppLanguage,
  AppSettingsConfig,
  resolveTerminalFontCss,
  resolveXtermTheme,
  ThemeConfig,
} from "../themes";
import { getI18n } from "../i18n";

export interface PendingAiPrompt {
  id: number;
  text: string;
}

interface AiDrawerProps {
  isOpen: boolean;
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
    customCommand: settings.aiCustomCommand ?? "",
    customArgs: settings.aiCustomArgs ?? "",
  };
}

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
    let inputDisposable: { dispose: () => void } | null = null;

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
        onSessionChangeRef.current(res);
        safeFit();
        term.focus();

        inputDisposable = term.onData((data) => {
          if (!activeSession) return;
          invoke("write_pane_input", {
            paneId: activeSession.paneId,
            data: Array.from(textEncoder.encode(data)),
          }).catch(() => undefined);
        });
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
      inputDisposable?.dispose();
      if (activeSession) {
        invoke("stop_agent_session", {
          sessionId: activeSession.sessionId,
        }).catch(() => undefined);
      }
      sessionRef.current = null;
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

  // Deliver handoff prompts from Terminal selection or Docker Logs without auto-submitting
  useEffect(() => {
    if (!pendingPrompt || !sessionRef.current) return;
    const cleaned = pendingPrompt.text.replace(/\r?\n/g, " ").trim();
    if (cleaned) {
      invoke("write_pane_input", {
        paneId: sessionRef.current.paneId,
        data: Array.from(textEncoder.encode(cleaned)),
      }).catch(() => undefined);
      termRef.current?.focus();
    }
    onConsumePromptRef.current();
  }, [pendingPrompt]);

  return (
    <div
      ref={containerRef}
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
}) => {
  const t = getI18n(language);
  const [drawerWidth, setDrawerWidth] = useState(480);
  const [selectedRuntime, setSelectedRuntime] = useState<AgentRuntimeKind>(
    appSettings.aiDefaultRuntime,
  );
  const [detected, setDetected] = useState<DetectedAgentRuntime[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [sessionInfo, setSessionInfo] =
    useState<StartAgentSessionResponse | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [restartNonce, setRestartNonce] = useState(0);
  const [approvals, setApprovals] = useState<AgentApprovalRequest[]>([]);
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
    }
  }, [
    appSettings.aiClaudePath,
    appSettings.aiCodexPath,
    appSettings.aiCustomCommand,
    appSettings.aiCustomArgs,
  ]);

  useEffect(() => {
    if (isOpen && appSettings.aiAgentEnabled) {
      rescanRuntimes();
    }
  }, [isOpen, appSettings.aiAgentEnabled, rescanRuntimes]);

  // Listen for SSH Box Approval Gate requests and command-staged notifications
  useEffect(() => {
    let unlistenApproval: (() => void) | null = null;
    let unlistenStaged: (() => void) | null = null;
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

    listen<AgentCommandStagedEvent>("agent:command-staged", (event) => {
      setStagedToast(event.payload);
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setStagedToast(null), 4500);
    }).then((fn) => {
      unlistenStaged = fn;
    });

    return () => {
      unlistenApproval?.();
      unlistenStaged?.();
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

  if (!isOpen) return null;

  const currentMeta = detected.find((d) => d.kind === selectedRuntime);
  const prodHost = isProdLabel(
    activeContext.hostTags ?? [],
    activeContext.hostLabel,
  );
  const activeRuntimeAvailable = currentMeta?.available ?? false;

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

  return (
    <aside
      style={{ width: drawerWidth }}
      className="relative h-full shrink-0 border-l border-border bg-card/95 backdrop-blur-md flex flex-col z-20 select-none"
    >
      {/* Left-edge drag resizer */}
      <div
        onMouseDown={handleResizeStart}
        className="absolute top-0 bottom-0 left-0 w-1 cursor-col-resize hover:bg-primary/50 transition-colors z-30"
      />

      {/* 1. Header */}
      <div className="px-3 py-2.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-primary/15 border border-primary/30 flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
          </div>
          <select
            value={selectedRuntime}
            onChange={(e) => {
              setSelectedRuntime(e.target.value as AgentRuntimeKind);
              setSessionError(null);
            }}
            className="h-7 px-2 rounded-lg bg-secondary border border-border text-xs font-semibold text-foreground focus:outline-none focus:border-primary cursor-pointer"
          >
            <option value="claude">Claude Code</option>
            <option value="codex">Codex CLI</option>
            <option value="custom">Custom CLI</option>
          </select>
          <span
            title={
              sessionInfo
                ? `MCP 127.0.0.1:${sessionInfo.mcpPort}`
                : "Disconnected"
            }
            className={`w-2 h-2 rounded-full shrink-0 ${
              sessionInfo
                ? "bg-emerald-400"
                : sessionError
                  ? "bg-rose-400"
                  : "bg-muted-foreground/50"
            }`}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <select
            value={appSettings.aiExecutionPolicy}
            onChange={(e) =>
              onChangePolicy(e.target.value as AgentExecutionPolicy)
            }
            title="Execution Policy"
            className="h-7 px-1.5 rounded-lg bg-background border border-border text-[10px] font-medium text-muted-foreground focus:outline-none focus:border-primary cursor-pointer"
          >
            <option value="suggestOnly">{t.aiPolicySuggestOnly}</option>
            <option value="askAll">{t.aiPolicyAskAll}</option>
            <option value="autoReadOnly">{t.aiPolicyAutoReadOnly}</option>
          </select>
          <button
            type="button"
            onClick={() => setRestartNonce((n) => n + 1)}
            title={t.aiRestart}
            className="h-7 w-7 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenAiSettings}
            title={t.aiOpenSettings}
            className="h-7 w-7 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="h-7 w-7 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 2. Context Strip */}
      <div className="px-3 py-1.5 border-b border-border/70 bg-background/50 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          <TerminalIcon className="w-3 h-3 text-muted-foreground shrink-0" />
          <span className="truncate font-mono text-foreground/90">
            {activeContext.hostLabel || "Local"}
          </span>
          {prodHost && (
            <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-400 border border-rose-500/40 text-[9px] font-bold shrink-0">
              PROD
            </span>
          )}
          {activeContext.activeContainerName && (
            <span className="px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-400 border border-sky-500/35 text-[9px] font-mono truncate max-w-[110px]">
              {activeContext.activeContainerName}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleContextSharing}
          className={`px-1.5 py-0.5 rounded-md border text-[10px] font-medium cursor-pointer shrink-0 transition-colors ${
            contextSharingEnabled
              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
              : "bg-secondary text-muted-foreground border-border"
          }`}
        >
          {contextSharingEnabled ? t.aiContextSharing : t.aiContextPaused}
        </button>
      </div>

      {/* 3. Staged Command Toast */}
      {stagedToast && (
        <div className="mx-2.5 mt-2 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[11px] text-emerald-300 flex items-start gap-2 shrink-0">
          <CornerDownLeft className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold">{t.aiCommandStagedToast}</div>
            <div className="font-mono text-[10px] opacity-90 truncate">
              {stagedToast.command}
            </div>
          </div>
        </div>
      )}

      {/* 4. Approval Queue Bar */}
      {approvals.length > 0 && (
        <div className="p-2.5 border-b border-amber-500/40 bg-amber-500/10 space-y-2 max-h-60 overflow-y-auto shrink-0">
          {approvals.map((req) => (
            <div
              key={req.requestId}
              className="rounded-xl border border-border bg-card p-2.5 space-y-2 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground min-w-0">
                  <span>{t.aiApprovalTitle}</span>
                  <span className="font-mono text-primary truncate">
                    {req.hostLabel}
                  </span>
                  {req.isProd && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 border border-rose-500/40 text-[9px] font-bold">
                      PROD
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
              <pre className="text-[11px] font-mono bg-background border border-border rounded-lg px-2 py-1.5 overflow-x-auto text-foreground select-text whitespace-pre-wrap break-all">
                {req.command}
              </pre>
              {req.riskReasons.length > 0 && (
                <div className="text-[10px] text-muted-foreground">
                  {req.riskReasons.join(" · ")}
                </div>
              )}
              <div className="flex items-center gap-1.5 pt-0.5">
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

      {/* 5. Body (Phase 1: AiTuiView; Phase 2 adds AiSidebarView here) */}
      <div className="flex-1 min-h-0 flex flex-col bg-background/40">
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
        ) : detecting && detected.length === 0 ? (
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
            onSessionChange={setSessionInfo}
            onError={setSessionError}
          />
        )}
      </div>
    </aside>
  );
};
