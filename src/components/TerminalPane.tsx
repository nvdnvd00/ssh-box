import React, { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Columns,
  Download,
  Highlighter,
  Keyboard,
  KeyRound,
  MoreHorizontal,
  Radio,
  RefreshCw,
  Rows,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal as TerminalIcon,
  Waypoints,
  X,
} from "lucide-react";
import {
  ConnectionProxyProfile,
  HostEntry,
  LeafPaneNode,
  PaneDisconnectedEvent,
  PaneStatus,
} from "../types";
import {
  AppLanguage,
  loadAppSettings,
  resolveTerminalFontCss,
  resolveXtermTheme,
  TERMINAL_PRESETS,
  ThemeConfig,
} from "../themes";
import { getI18n } from "../i18n";
import {
  isApplePlatform,
  matchShortcut,
  shortcutHint,
  withShortcutHint,
} from "../shortcuts";
import {
  findTerminalMatches,
  pickNextMatchIndex,
  TerminalSearchOptions,
} from "../utils/terminalSearch";
import {
  formatRouteBadge,
  formatRouteTooltip,
  resolveConnectionRoute,
} from "../utils/connectionRoute";
import {
  compileHighlightRules,
  findHighlightSpans,
  getXtermHighlightColors,
  KeywordHighlightRule,
} from "../utils/highlightRules";
import {
  computeReconnectDelaySecs,
  MAX_AUTO_RECONNECT_ATTEMPTS,
  shouldAutoReconnect,
} from "../utils/terminalReconnect";

interface TerminalPaneProps {
  leaf: LeafPaneNode;
  isActive: boolean;
  showFocusBorder: boolean;
  paneNumber?: number;
  isAiTarget?: boolean;
  themeConfig: ThemeConfig;
  isVisible?: boolean;
  language?: AppLanguage;
  copyOnSelect?: boolean;
  allHosts?: HostEntry[];
  proxyProfiles?: ConnectionProxyProfile[];
  autoReconnectEnabled?: boolean;
  highlightRulesEnabled?: boolean;
  highlightRules?: KeywordHighlightRule[];
  onToggleHighlights?: () => void;
  onOpenSessionLogs?: () => void;
  onAskAi?: (snippet: string) => void;
  broadcastTargetPaneIds?: string[];
  onFocus: () => void;
  onUpdateStatus: (
    status: PaneStatus,
    extra?: {
      errorMessage?: string;
      fingerprint?: string;
      passwordOverride?: string;
    },
  ) => void;
  onTriggerReconnect: (passwordOverride?: string) => void;
  onSplitVertical: () => void;
  onSplitHorizontal: () => void;
  onClosePane: () => void;
  onSaveQuickHost?: (host: HostEntry) => Promise<void> | void;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function stripAnsiCodes(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(\x07|\x1b\\)/g, "");
}

export function normalizeTerminalInput(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[\u200B\u2060\uFEFF]/g, "");
}

export function computeImeDiff(
  prevRaw: string,
  nextRaw: string,
): { backspaces: number; insertText: string } {
  const prev = Array.from(normalizeTerminalInput(prevRaw).normalize("NFC"));
  const next = Array.from(normalizeTerminalInput(nextRaw).normalize("NFC"));

  let common = 0;
  const minLen = Math.min(prev.length, next.length);
  while (common < minLen && prev[common] === next[common]) {
    common++;
  }

  return {
    backspaces: prev.length - common,
    insertText: next.slice(common).join(""),
  };
}

export const TerminalPane: React.FC<TerminalPaneProps> = ({
  leaf,
  isActive,
  showFocusBorder,
  paneNumber,
  isAiTarget = false,
  themeConfig,
  isVisible = true,
  language = "vi",
  copyOnSelect = false,
  allHosts = [],
  proxyProfiles = [],
  autoReconnectEnabled = true,
  highlightRulesEnabled = false,
  highlightRules = [],
  onToggleHighlights,
  onOpenSessionLogs,
  onAskAi,
  broadcastTargetPaneIds,
  onFocus,
  onUpdateStatus,
  onTriggerReconnect,
  onSplitVertical,
  onSplitHorizontal,
  onClosePane,
  onSaveQuickHost,
}) => {
  const t = getI18n(language);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const statusRef = useRef<PaneStatus>(leaf.status);
  const trackedInputRef = useRef<string>("");
  const broadcastTargetsRef = useRef<string[] | undefined>(
    broadcastTargetPaneIds,
  );
  broadcastTargetsRef.current = broadcastTargetPaneIds;
  const copyOnSelectRef = useRef(copyOnSelect);
  copyOnSelectRef.current = copyOnSelect;

  const [retryPassword, setRetryPassword] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchCaseSensitive, setSearchCaseSensitive] = useState(false);
  const [searchWholeWord, setSearchWholeWord] = useState(false);
  const [searchRegex, setSearchRegex] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchMatchInfo, setSearchMatchInfo] = useState<string>("");
  const searchCursorRef = useRef<{ row: number; col: number }>({
    row: -1,
    col: -1,
  });
  const searchDecorationsRef = useRef<{ dispose: () => void }[]>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const clearSearchDecorations = () => {
    for (const d of searchDecorationsRef.current) {
      try {
        d.dispose();
      } catch {
        // ignore disposed decoration
      }
    }
    searchDecorationsRef.current = [];
  };

  useEffect(() => {
    return () => clearSearchDecorations();
  }, []);

  const [isRecordingLog, setIsRecordingLog] = useState(false);
  const isRecordingLogRef = useRef(false);
  isRecordingLogRef.current = isRecordingLog;
  const recordingFileNameRef = useRef<string>("");
  const [savedLogNotice, setSavedLogNotice] = useState<string | null>(null);
  const [savedHostNotice, setSavedHostNotice] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const morePopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (moreBtnRef.current && moreBtnRef.current.contains(target)) ||
        (morePopoverRef.current && morePopoverRef.current.contains(target))
      ) {
        return;
      }
      setMoreMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [moreMenuOpen]);
  const [showExtraKeys, setShowExtraKeys] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return (
      (navigator.maxTouchPoints ?? 0) > 0 ||
      window.matchMedia?.("(pointer: coarse)").matches ||
      window.innerWidth < 900
    );
  });
  const [ctrlArmed, setCtrlArmed] = useState(false);
  const [altArmed, setAltArmed] = useState(false);
  const ctrlArmedRef = useRef(false);
  const altArmedRef = useRef(false);
  const resolvedXtermTheme = resolveXtermTheme(themeConfig);

  // Route info for Jump Host / Proxy badge
  const connectionRoute =
    leaf.kind === "ssh" && leaf.host
      ? resolveConnectionRoute(leaf.host, allHosts, proxyProfiles)
      : null;
  const routeBadgeLabel = connectionRoute
    ? formatRouteBadge(connectionRoute, language)
    : "";
  const routeTooltip = connectionRoute
    ? formatRouteTooltip(connectionRoute, language)
    : "";

  // Auto-reconnect state (exponential backoff, preserves xterm scrollback)
  const [autoReconnectAttempt, setAutoReconnectAttempt] = useState(0);
  const [autoReconnectCountdown, setAutoReconnectCountdown] = useState<number | null>(null);
  const [autoReconnectCancelled, setAutoReconnectCancelled] = useState(false);
  const autoReconnectAttemptRef = useRef(0);
  const autoReconnectCancelledRef = useRef(false);
  const autoReconnectEnabledRef = useRef(autoReconnectEnabled);
  autoReconnectEnabledRef.current = autoReconnectEnabled;
  const isUnmountedRef = useRef(false);

  // Custom keyword highlight decorations (throttled on recent buffer lines)
  const highlightDecorationsRef = useRef<{ dispose: () => void }[]>([]);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightRulesEnabledRef = useRef(highlightRulesEnabled);
  highlightRulesEnabledRef.current = highlightRulesEnabled;
  const highlightRulesRef = useRef(highlightRules);
  highlightRulesRef.current = highlightRules;
  const activePresetModeRef = useRef<"dark" | "light">("dark");
  activePresetModeRef.current =
    TERMINAL_PRESETS.find((p) => p.id === themeConfig.terminalPreset)?.mode ?? "dark";

  const clearHighlightDecorations = () => {
    for (const d of highlightDecorationsRef.current) {
      try {
        d.dispose();
      } catch {
        // ignore disposed decoration
      }
    }
    highlightDecorationsRef.current = [];
  };

  const applyKeywordHighlights = () => {
    clearHighlightDecorations();
    const term = termRef.current;
    if (!term || !highlightRulesEnabledRef.current) return;
    const compiled = compileHighlightRules(highlightRulesRef.current);
    if (!compiled.some((c) => c.rule.enabled && c.regex)) return;

    const buf = term.buffer.active;
    const totalLines = buf.length;
    const scanStart = Math.max(0, totalLines - 200);
    const cursorAbsLine = buf.baseY + buf.cursorY;
    const mode = activePresetModeRef.current;
    let added = 0;
    const MAX_DECOS = 150;

    for (let r = totalLines - 1; r >= scanStart && added < MAX_DECOS; r--) {
      const lineText = buf.getLine(r)?.translateToString(true) ?? "";
      if (!lineText) continue;
      const spans = findHighlightSpans(lineText, compiled);
      for (const s of spans) {
        if (added >= MAX_DECOS) break;
        const colors = getXtermHighlightColors(s.color, mode);
        try {
          const marker = term.registerMarker(r - cursorAbsLine);
          if (!marker) continue;
          const deco = term.registerDecoration({
            marker,
            x: s.start,
            width: s.end - s.start,
            backgroundColor: colors.bg,
            foregroundColor: colors.fg,
          });
          if (deco) {
            highlightDecorationsRef.current.push(deco);
          }
          highlightDecorationsRef.current.push(marker);
          added += 1;
        } catch {
          // ignore out-of-range marker
        }
      }
    }
  };

  const scheduleKeywordHighlights = () => {
    if (highlightTimerRef.current) return;
    highlightTimerRef.current = setTimeout(() => {
      highlightTimerRef.current = null;
      applyKeywordHighlights();
    }, 180);
  };

  useEffect(() => {
    applyKeywordHighlights();
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
      clearHighlightDecorations();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightRulesEnabled, highlightRules, themeConfig.terminalPreset]);

  const scheduleAutoReconnect = (reason?: string | null, exitStatus?: number | null) => {
    if (leaf.kind !== "ssh" || isUnmountedRef.current) return;
    if (!autoReconnectEnabledRef.current || autoReconnectCancelledRef.current) return;
    if (!shouldAutoReconnect(reason, exitStatus)) return;
    const nextAttempt = autoReconnectAttemptRef.current + 1;
    if (nextAttempt > MAX_AUTO_RECONNECT_ATTEMPTS) return;
    autoReconnectAttemptRef.current = nextAttempt;
    setAutoReconnectAttempt(nextAttempt);
    setAutoReconnectCountdown(computeReconnectDelaySecs(nextAttempt));
  };

  // Drive countdown tick
  useEffect(() => {
    if (autoReconnectCountdown === null) return;
    if (autoReconnectCountdown <= 0) {
      setAutoReconnectCountdown(null);
      onTriggerReconnect();
      return;
    }
    const timer = setTimeout(() => {
      setAutoReconnectCountdown((c) => (c === null ? null : c - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [autoReconnectCountdown, onTriggerReconnect]);

  // Listen for unexpected SSH disconnects from backend
  useEffect(() => {
    if (leaf.kind !== "ssh") return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    listen<PaneDisconnectedEvent>("ssh-pane-disconnected", (event) => {
      if (cancelled || event.payload.paneId !== leaf.paneId) return;
      const { reason, exitStatus } = event.payload;
      onUpdateStatus("disconnected", { errorMessage: reason });
      if (autoReconnectEnabledRef.current && !autoReconnectCancelledRef.current && shouldAutoReconnect(reason, exitStatus)) {
        termRef.current?.writeln(`\r\n\x1b[33m[${reason}]\x1b[0m`);
        scheduleAutoReconnect(reason, exitStatus);
      } else {
        termRef.current?.writeln(`\r\n\x1b[33m[${reason}]\x1b[0m`);
      }
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaf.paneId, leaf.kind]);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
    };
  }, []);

  ctrlArmedRef.current = ctrlArmed;
  altArmedRef.current = altArmed;
  statusRef.current = leaf.status;

  const sendVirtualKey = (seq: string) => {
    const term = termRef.current;
    if (term?.hasSelection()) {
      term.clearSelection();
    }
    let out = seq;
    if (ctrlArmedRef.current && seq.length === 1) {
      const code = seq.toUpperCase().charCodeAt(0);
      if (code >= 64 && code <= 95) {
        out = String.fromCharCode(code - 64);
      }
      setCtrlArmed(false);
    }
    if (altArmedRef.current) {
      out = "\x1b" + out;
      setAltArmed(false);
    }
    const bytes = Array.from(textEncoder.encode(out));
    const targets =
      broadcastTargetsRef.current && broadcastTargetsRef.current.length > 0
        ? broadcastTargetsRef.current
        : [leaf.paneId];
    for (const targetPaneId of targets) {
      invoke("write_pane_input", {
        paneId: targetPaneId,
        data: bytes,
      }).catch(() => undefined);
    }
    term?.focus();
  };

  const runBufferSearch = (
    query: string,
    direction: "next" | "prev",
    optsOverride?: Partial<TerminalSearchOptions>,
  ) => {
    const term = termRef.current;
    if (!term || query.length === 0) {
      clearSearchDecorations();
      setSearchError(null);
      setSearchMatchInfo("");
      return;
    }

    const opts: TerminalSearchOptions = {
      caseSensitive: optsOverride?.caseSensitive ?? searchCaseSensitive,
      wholeWord: optsOverride?.wholeWord ?? searchWholeWord,
      regex: optsOverride?.regex ?? searchRegex,
    };

    const buf = term.buffer.active;
    const totalLines = buf.length;
    const lines: string[] = [];
    for (let r = 0; r < totalLines; r++) {
      lines.push(buf.getLine(r)?.translateToString(true) ?? "");
    }

    const { matches, error } = findTerminalMatches(lines, query, opts);
    if (error) {
      clearSearchDecorations();
      setSearchError(error);
      setSearchMatchInfo("!");
      term.clearSelection();
      return;
    }
    setSearchError(null);

    if (matches.length === 0) {
      clearSearchDecorations();
      setSearchMatchInfo("0/0");
      term.clearSelection();
      return;
    }

    const pickIdx = pickNextMatchIndex(
      matches,
      searchCursorRef.current,
      direction,
    );
    const chosen = matches[pickIdx];
    searchCursorRef.current = { row: chosen.row, col: chosen.col };
    setSearchMatchInfo(`${pickIdx + 1}/${matches.length}`);
    term.select(chosen.col, chosen.row, chosen.length);
    term.scrollToLine(Math.max(0, chosen.row - 4));

    // Highlight up to 200 matches centered around the current match
    clearSearchDecorations();
    const maxDecorations = 200;
    const half = Math.floor(maxDecorations / 2);
    const startIdx = Math.max(
      0,
      Math.min(pickIdx - half, matches.length - maxDecorations),
    );
    const endIdx = Math.min(matches.length, startIdx + maxDecorations);
    const cursorAbsLine = buf.baseY + buf.cursorY;

    for (let i = startIdx; i < endIdx; i++) {
      const m = matches[i];
      const isCurrent = i === pickIdx;
      try {
        const marker = term.registerMarker(m.row - cursorAbsLine);
        if (!marker) continue;
        const deco = term.registerDecoration({
          marker,
          x: m.col,
          width: m.length,
          backgroundColor: isCurrent ? "#f59e0b" : "#eab30855",
          foregroundColor: isCurrent ? "#09090b" : undefined,
        });
        if (deco) {
          searchDecorationsRef.current.push(deco);
        }
        searchDecorationsRef.current.push(marker);
      } catch {
        // Skip decoration if renderer rejects out-of-range marker
      }
    }
  };

  const handleToggleLiveLog = () => {
    if (isRecordingLog) {
      setIsRecordingLog(false);
    } else {
      const safeTitle = leaf.title.replace(/[^a-zA-Z0-9._-]/g, "_");
      recordingFileNameRef.current = `${safeTitle}-${Date.now()}.log`;
      setIsRecordingLog(true);
    }
  };

  const handleExportSessionLog = async () => {
    const term = termRef.current;
    if (!term) return;
    const buf = term.buffer.active;
    const lines: string[] = [];
    for (let r = 0; r < buf.length; r++) {
      const line = buf.getLine(r)?.translateToString(true) ?? "";
      lines.push(line);
    }
    const content = lines.join("\n").trimEnd() + "\n";
    try {
      const savedPath = await invoke<string>("save_session_log", {
        hostLabel: leaf.title,
        content,
        append: false,
      });
      setSavedLogNotice(savedPath);
      setTimeout(() => setSavedLogNotice(null), 4000);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const term = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      cursorStyle: themeConfig.cursorStyle,
      fontSize: themeConfig.fontSize,
      lineHeight: themeConfig.lineHeight || 1.2,
      letterSpacing: themeConfig.letterSpacing ?? 0,
      fontFamily: resolveTerminalFontCss(themeConfig.fontFamily),
      scrollback: 10000,
      macOptionIsMeta: true,
      theme: resolveXtermTheme(themeConfig),
    });

    const fitAddon = new FitAddon();
    const unicode11Addon = new Unicode11Addon();
    term.loadAddon(fitAddon);
    term.loadAddon(unicode11Addon);
    term.unicode.activeVersion = "11";

    term.open(el);
    fitAddon.fit();
    termRef.current = term;
    fitRef.current = fitAddon;

    // Guard xterm.js SelectionService against macOS WKWebView swallowed mouseup events:
    // xterm's _handleMouseMove does not check `e.buttons`, so if WKWebView or NSTextInputContext
    // consumes `mouseup`, moving the cursor with no button pressed would keep highlighting.
    const selectionService = (
      term as unknown as {
        _core?: {
          _selectionService?: {
            _handleMouseMove?: (e: MouseEvent) => void;
            _addMouseDownListeners?: () => void;
            _removeMouseDownListeners?: () => void;
            refresh?: (isLinuxMouseSelection?: boolean) => void;
            _model?: {
              selectionStart?: [number, number];
              selectionEnd?: [number, number];
            };
          };
        };
      }
    )._core?._selectionService;

    if (selectionService) {
      if (typeof selectionService._addMouseDownListeners === "function") {
        const origAddListeners =
          selectionService._addMouseDownListeners.bind(selectionService);
        selectionService._addMouseDownListeners = () => {
          selectionService._removeMouseDownListeners?.();
          origAddListeners();
        };
      }

      if (typeof selectionService._handleMouseMove === "function") {
        const origMouseMove =
          selectionService._handleMouseMove.bind(selectionService);
        selectionService._handleMouseMove = (e: MouseEvent) => {
          if ((e.buttons & 1) === 0) {
            selectionService._removeMouseDownListeners?.();
            if (
              selectionService._model &&
              !selectionService._model.selectionEnd
            ) {
              selectionService._model.selectionStart = undefined;
              selectionService.refresh?.(false);
            }
            return;
          }
          origMouseMove(e);
        };
      }
    }

    const onWindowBlur = () => {
      selectionService?._removeMouseDownListeners?.();
      resetTextareaBuffer(true);
    };
    window.addEventListener("blur", onWindowBlur);

    // Copy on mouseup rather than onSelectionChange: the latter fires on every drag tick
    // and on search highlights (term.select), which would clobber the clipboard.
    // hasSelection() can be true over blank cells, so check the text to avoid wiping the clipboard.
    const onMouseUpCopy = () => {
      const text = copyOnSelectRef.current ? term.getSelection() : "";
      if (text) {
        navigator.clipboard.writeText(text).catch(() => undefined);
      }
    };
    el.addEventListener("mouseup", onMouseUpCopy);

    const sendRawStringToPty = (str: string) => {
      const normalized = normalizeTerminalInput(str);
      if (!normalized) return;
      if (term.hasSelection()) {
        term.clearSelection();
      }
      let finalStr = normalized;
      if (ctrlArmedRef.current && normalized.length === 1) {
        const code = normalized.toUpperCase().charCodeAt(0);
        if (code >= 64 && code <= 95) {
          finalStr = String.fromCharCode(code - 64);
        }
        ctrlArmedRef.current = false;
        setCtrlArmed(false);
      }
      if (altArmedRef.current) {
        finalStr = "\x1b" + finalStr;
        altArmedRef.current = false;
        setAltArmed(false);
      }
      const bytes = Array.from(textEncoder.encode(finalStr));
      const targets =
        broadcastTargetsRef.current && broadcastTargetsRef.current.length > 0
          ? broadcastTargetsRef.current
          : [leaf.paneId];
      for (const targetPaneId of targets) {
        invoke("write_pane_input", {
          paneId: targetPaneId,
          data: bytes,
        }).catch(() => undefined);
      }
    };

    const resetTextareaBuffer = (resetImeContext = false) => {
      const hadText =
        trackedInputRef.current.length > 0 ||
        Boolean(term.textarea && term.textarea.value.length > 0);
      trackedInputRef.current = "";
      if (term.textarea) {
        term.textarea.value = "";
        if (resetImeContext && hadText) {
          term.textarea.blur();
          term.textarea.focus({ preventScroll: true });
        }
      }
    };

    // Intercept composition & input events in capture phase before xterm's CompositionHelper drops/locks them on macOS WKWebView
    const onCompositionEvent = (e: Event) => {
      if (e.target === term.textarea) {
        e.stopPropagation();
      }
    };

    const onTextareaInput = (e: Event) => {
      if (!term.textarea || e.target !== term.textarea) return;
      e.stopPropagation();

      // xterm's paste handler already sent the clipboard text; Chromium (WebView2) then also
      // inserts it into the textarea, which would send it a second time.
      const inputType = (e as InputEvent).inputType;
      if (inputType === "insertFromPaste" || inputType === "insertFromDrop") {
        resetTextareaBuffer(false);
        return;
      }

      const rawValue = normalizeTerminalInput(term.textarea.value);
      if (rawValue.includes("\n") || rawValue.includes("\r")) {
        const cleanValue = rawValue.replace(/[\r\n]+/g, "");
        const { backspaces, insertText } = computeImeDiff(
          trackedInputRef.current,
          cleanValue,
        );
        const delta = "\x7f".repeat(backspaces) + insertText;
        if (delta) {
          sendRawStringToPty(delta);
        }
        resetTextareaBuffer(true);
        if (
          statusRef.current === "disconnected" ||
          statusRef.current === "error"
        ) {
          onTriggerReconnect();
        } else {
          sendRawStringToPty("\r");
        }
        return;
      }

      const { backspaces, insertText } = computeImeDiff(
        trackedInputRef.current,
        rawValue,
      );
      trackedInputRef.current = rawValue;

      const payload = "\x7f".repeat(backspaces) + insertText;
      if (payload) {
        sendRawStringToPty(payload);
      }

      if (rawValue.endsWith(" ") || rawValue.endsWith("\t")) {
        trackedInputRef.current = "";
        term.textarea.value = "";
      }
    };

    const onPasteReset = () => {
      resetTextareaBuffer(false);
    };

    const onContextMenuReset = () => {
      trackedInputRef.current = "";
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

      // A matched shortcut never reaches xterm. Terminal actions run here; returning false
      // doesn't stop propagation, so App-level actions still reach App's window listener.
      const action = matchShortcut(ev);
      if (action) {
        if (ev.type === "keydown") {
          switch (action) {
            case "copy":
              ev.preventDefault();
              if (term.hasSelection()) {
                navigator.clipboard
                  .writeText(term.getSelection())
                  .catch(() => undefined);
                term.clearSelection();
              }
              break;
            case "selectAll":
              ev.preventDefault();
              term.selectAll();
              break;
            case "find":
              ev.preventDefault();
              setSearchOpen(true);
              setTimeout(() => {
                searchInputRef.current?.focus();
                searchInputRef.current?.select();
              }, 20);
              break;
            case "clear":
              ev.preventDefault();
              resetTextareaBuffer(true);
              term.clear();
              break;
            case "lineStart":
            case "lineEnd":
            case "deleteLine":
              ev.preventDefault();
              resetTextareaBuffer(true);
              // readline: ^A start of line, ^E end of line, ^U kill to start
              sendRawStringToPty(
                { lineStart: "\x01", lineEnd: "\x05", deleteLine: "\x15" }[action],
              );
              break;
            case "paste":
              resetTextareaBuffer(false);
              break;
            // "paste" keeps the browser default: the OS pastes into xterm's textarea.
          }
        }
        return false;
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

      // Windows/Linux have no Cmd key: like Windows Terminal, Ctrl(+Shift)+C copies when text is
      // selected (otherwise ^C reaches the shell) and Ctrl(+Shift)+V pastes. Returning false skips
      // xterm, which would send ^V and preventDefault the browser's native paste.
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
            if (
              statusRef.current === "disconnected" ||
              statusRef.current === "error"
            ) {
              onTriggerReconnect();
            } else {
              sendRawStringToPty("\r");
            }
            return false;
          }
        }
        return true;
      }

      const isBackspace =
        ev.code === "Backspace" || ev.key === "Backspace" || ev.keyCode === 8;
      if (isBackspace) {
        if (trackedInputRef.current.length > 0) {
          // Let WKWebView + Vietnamese Telex natively delete inside textarea and trigger `input` diff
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
        // Do NOT call preventDefault() in xterm.js; let macOS WKWebView & Telex update term.textarea natively
        return false;
      }

      return true;
    });

    const inputDisposable = term.onData((data: string) => {
      if (
        (statusRef.current === "disconnected" ||
          statusRef.current === "error") &&
        (data === "\r" || data === "\n")
      ) {
        onTriggerReconnect();
        return;
      }
      sendRawStringToPty(data);
    });

    const binaryDisposable = term.onBinary((bin: string) => {
      const bytes = Array.from(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
      invoke("write_pane_input", {
        paneId: leaf.paneId,
        data: bytes,
      }).catch(() => undefined);
    });

    let rafId = 0;
    const resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!fitRef.current || !termRef.current) return;
        try {
          fitRef.current.fit();
          const cols = Math.max(20, termRef.current.cols);
          const rows = Math.max(5, termRef.current.rows);
          invoke("resize_pane", {
            paneId: leaf.paneId,
            cols,
            rows,
          }).catch(() => undefined);
        } catch {
          // ignore transient layout errors
        }
      });
    });
    resizeObserver.observe(el);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener("blur", onWindowBlur);
      el.removeEventListener("mouseup", onMouseUpCopy);
      el.removeEventListener("compositionstart", onCompositionEvent, true);
      el.removeEventListener("compositionupdate", onCompositionEvent, true);
      el.removeEventListener("compositionend", onCompositionEvent, true);
      el.removeEventListener("input", onTextareaInput, true);
      el.removeEventListener("paste", onPasteReset, true);
      el.removeEventListener("contextmenu", onContextMenuReset, true);
      inputDisposable.dispose();
      binaryDisposable.dispose();
      invoke("close_pane", { paneId: leaf.paneId }).catch(() => undefined);
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaf.paneId]);

  useEffect(() => {
    const term = termRef.current;
    const fitAddon = fitRef.current;
    if (!term || !fitAddon) return;

    let cancelled = false;
    fitAddon.fit();
    const cols = Math.max(20, term.cols || 80);
    const rows = Math.max(5, term.rows || 24);

    const channel = new Channel<number[] | Uint8Array>();
    channel.onmessage = (payload) => {
      if (cancelled || !termRef.current) return;
      const bytes =
        payload instanceof Uint8Array ? payload : new Uint8Array(payload);
      termRef.current.write(bytes);
      if (highlightRulesEnabledRef.current) {
        scheduleKeywordHighlights();
      }
      if (isRecordingLogRef.current && recordingFileNameRef.current) {
        const cleanText = stripAnsiCodes(
          textDecoder.decode(bytes, { stream: true }),
        );
        if (cleanText) {
          invoke("save_session_log", {
            hostLabel: leaf.title,
            content: cleanText,
            append: true,
            fileName: recordingFileNameRef.current,
          }).catch(() => undefined);
        }
      }
    };

    onUpdateStatus("connecting", { errorMessage: undefined });

    // "\r" is what Enter sends, so this also works in PowerShell/cmd via ConPTY
    const sendStartupCommand = () => {
      if (!leaf.startupCommand) return;
      invoke("write_pane_input", {
        paneId: leaf.paneId,
        data: Array.from(textEncoder.encode(`${leaf.startupCommand}\r`)),
      }).catch(() => undefined);
    };

    const currentSettings = loadAppSettings();

    if (leaf.kind === "local") {
      invoke("spawn_local_pty", {
        paneId: leaf.paneId,
        cols,
        rows,
        // Read at spawn time so changing the setting never restarts open panes
        shell: currentSettings.localShell || null,
        useTmux: !leaf.startupCommand && currentSettings.tmuxLocalEnabled,
        onData: channel,
      })
        .then(() => {
          if (!cancelled) {
            onUpdateStatus("connected");
            sendStartupCommand();
            term.focus();
          }
        })
        .catch((err) => {
          if (!cancelled) {
            const msg = String(err);
            term.writeln(`\r\n\x1b[31m[Local PTY Error] ${msg}\x1b[0m`);
            onUpdateStatus("error", { errorMessage: msg });
          }
        });
    } else if (leaf.host) {
      const routeSuffix = routeBadgeLabel ? ` (${routeBadgeLabel})` : "";
      if (leaf.reconnectNonce > 0) {
        term.writeln(
          `\r\n\x1b[36m[Reconnecting to ${leaf.host.user}@${leaf.host.hostname}:${leaf.host.port}${routeSuffix}...]\x1b[0m`,
        );
      } else {
        term.writeln(
          `\x1b[90mConnecting to ${leaf.host.user}@${leaf.host.hostname}:${leaf.host.port}${routeSuffix}...\x1b[0m`,
        );
      }
      invoke<{ fingerprint: string }>("connect_ssh_pane", {
        paneId: leaf.paneId,
        host: leaf.host,
        cols,
        rows,
        password: leaf.passwordOverride ?? null,
        useTmux: !leaf.startupCommand && currentSettings.tmuxSshEnabled,
        onData: channel,
      })
        .then((res) => {
          if (!cancelled) {
            autoReconnectAttemptRef.current = 0;
            autoReconnectCancelledRef.current = false;
            setAutoReconnectAttempt(0);
            setAutoReconnectCountdown(null);
            setAutoReconnectCancelled(false);
            onUpdateStatus("connected", {
              fingerprint: res.fingerprint,
              errorMessage: undefined,
            });
            sendStartupCommand();
            term.focus();
          }
        })
        .catch((err) => {
          if (!cancelled) {
            const msg = String(err);
            term.writeln(`\r\n\x1b[31m[SSH Error] ${msg}\x1b[0m`);
            onUpdateStatus("error", { errorMessage: msg });
            // Continue exponential backoff if this pane was already auto-reconnecting
            if (autoReconnectAttemptRef.current > 0) {
              scheduleAutoReconnect(msg, null);
            }
          }
        });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaf.paneId, leaf.reconnectNonce]);

  // Dynamically apply theme, font family, font size, line height, letter spacing, and cursor style changes without re-creating the PTY/SSH session
  useEffect(() => {
    const term = termRef.current;
    const fitAddon = fitRef.current;
    if (!term) return;

    const nextTheme = resolveXtermTheme(themeConfig);
    term.options.theme = { ...nextTheme };
    term.options.cursorStyle = themeConfig.cursorStyle;

    if (!isVisible) {
      return;
    }

    const nextFontCss = resolveTerminalFontCss(themeConfig.fontFamily);
    const nextLineHeight = themeConfig.lineHeight || 1.2;
    const nextLetterSpacing = themeConfig.letterSpacing ?? 0;

    const layoutChanged =
      term.options.fontSize !== themeConfig.fontSize ||
      term.options.fontFamily !== nextFontCss ||
      term.options.lineHeight !== nextLineHeight ||
      term.options.letterSpacing !== nextLetterSpacing;

    if (layoutChanged) {
      term.options.fontSize = themeConfig.fontSize;
      term.options.fontFamily = nextFontCss;
      term.options.lineHeight = nextLineHeight;
      term.options.letterSpacing = nextLetterSpacing;
    }

    try {
      term.refresh(0, Math.max(0, term.rows - 1));
    } catch {
      // ignore refresh error before open
    }

    requestAnimationFrame(() => {
      if (!fitAddon || !termRef.current) return;
      try {
        fitAddon.fit();
        termRef.current.refresh(0, Math.max(0, termRef.current.rows - 1));
        const cols = Math.max(20, termRef.current.cols);
        const rows = Math.max(5, termRef.current.rows);
        invoke("resize_pane", {
          paneId: leaf.paneId,
          cols,
          rows,
        }).catch(() => undefined);
      } catch {
        // ignore transient fit error
      }
    });
  }, [
    isVisible,
    themeConfig.terminalPreset,
    themeConfig.cursorStyle,
    themeConfig.fontFamily,
    themeConfig.fontSize,
    themeConfig.lineHeight,
    themeConfig.letterSpacing,
    leaf.paneId,
  ]);

  useEffect(() => {
    if (isActive && termRef.current && leaf.status === "connected") {
      termRef.current.focus();
    }
  }, [isActive, leaf.status]);

  const handlePasswordReconnect = (e: React.FormEvent) => {
    e.preventDefault();
    autoReconnectAttemptRef.current = 0;
    autoReconnectCancelledRef.current = false;
    setAutoReconnectAttempt(0);
    setAutoReconnectCountdown(null);
    setAutoReconnectCancelled(false);
    onTriggerReconnect(retryPassword || undefined);
    setRetryPassword("");
  };

  const terminalMode = activePresetModeRef.current;

  return (
    <div
      onMouseDown={onFocus}
      data-terminal-mode={terminalMode}
      style={
        {
          backgroundColor: resolvedXtermTheme.background,
          "--term-bg": resolvedXtermTheme.background,
          "--term-fg": resolvedXtermTheme.foreground,
        } as React.CSSProperties
      }
      className={`terminal-chrome-surface relative flex flex-col h-full w-full rounded-xl overflow-hidden border transition-all duration-200 ${
        showFocusBorder
          ? isActive
            ? "border-primary/80 shadow-[0_0_0_1px_color-mix(in_srgb,var(--primary)_40%,transparent),0_8px_24px_-12px_rgba(0,0,0,0.45)]"
            : "border-border/80 opacity-90"
          : "border-border/90 shadow-xs"
      }`}
    >
      {/* Pane Micro-Header */}
      <div className="relative z-30 flex items-center justify-between h-8 px-3 bg-card/95 backdrop-blur-xs border-b border-border/80 text-[11px] text-muted-foreground shrink-0 transition-colors">
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative flex h-2 w-2 shrink-0">
            {leaf.status === "connecting" && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
            )}
            <span
              className={`relative inline-flex rounded-full h-2 w-2 transition-colors ${
                leaf.status === "connected"
                  ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]"
                  : leaf.status === "connecting"
                    ? "bg-amber-400"
                    : "bg-rose-500"
              }`}
            />
          </span>
          <TerminalIcon className="w-3 h-3 text-muted-foreground shrink-0" />
          {paneNumber !== undefined && (
            <span
              className={`px-1.5 py-0.2 rounded font-mono tabular-nums text-[10px] font-semibold shrink-0 border ${
                isActive
                  ? "bg-primary/15 text-primary border-primary/35"
                  : "bg-secondary text-muted-foreground border-border"
              }`}
            >
              #{paneNumber}
            </span>
          )}
          <span className="font-mono text-[11px] font-semibold text-foreground truncate">
            {leaf.title}
          </span>
          {isAiTarget && (
            <span
              title={
                language === "vi"
                  ? "AI đang kết nối với pane này"
                  : "AI is currently bound to this pane"
              }
              className="hl-token-purple inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md font-mono font-bold text-[9.5px] shrink-0"
            >
              <Sparkles className="w-2.5 h-2.5 shrink-0" />
              AI
            </span>
          )}
          {connectionRoute && !connectionRoute.isDirect && routeBadgeLabel && (
            <span
              title={routeTooltip}
              className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border font-medium text-[10px] truncate max-w-[180px] shrink-0 ${
                connectionRoute.hasCycle
                  ? "bg-danger/15 text-danger border-danger/35"
                  : "bg-primary/12 text-primary border-primary/25"
              }`}
            >
              {connectionRoute.hasCycle ? (
                <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
              ) : (
                <Waypoints className="w-2.5 h-2.5 shrink-0" />
              )}
              <span className="truncate">{routeBadgeLabel}</span>
            </span>
          )}
          {leaf.fingerprint && (
            <span
              title={`Host Key: ${leaf.fingerprint}`}
              className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-success/12 text-success border border-success/25 font-mono text-[10px] truncate max-w-[160px]"
            >
              <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
              {leaf.fingerprint}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {broadcastTargetPaneIds && broadcastTargetPaneIds.length > 1 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 mr-1 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30 font-semibold text-[10px]">
              <Radio className="w-2.5 h-2.5 animate-pulse" />
              {t.termBroadcastLabel}
            </span>
          )}
          {leaf.kind === "ssh" &&
            leaf.host?.id.startsWith("quick:") &&
            onSaveQuickHost && (
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (!leaf.host) return;
                  await onSaveQuickHost(leaf.host);
                  setSavedHostNotice(true);
                  setTimeout(() => setSavedHostNotice(false), 2500);
                }}
                title={t.termSaveQuickHost}
                className="px-1.5 py-0.5 mr-1 rounded-md bg-primary/15 text-primary border border-primary/30 hover:bg-primary/25 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <BookmarkPlus className="w-2.5 h-2.5 shrink-0" />
                <span className="hidden sm:inline">{t.termSaveQuickHost}</span>
              </button>
            )}
          {savedHostNotice && (
            <span className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 mr-1 rounded-md bg-success/15 text-success border border-success/30 text-[10px] font-medium">
              {t.termQuickHostSaved}
            </span>
          )}
          {savedLogNotice && (
            <span
              title={savedLogNotice}
              className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 mr-1 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] max-w-[200px] truncate"
            >
              {t.termSessionLogSaved}
            </span>
          )}
          {isRecordingLog && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleLiveLog();
              }}
              title={t.termSessionLogStop}
              className="titlebar-btn px-1.5 py-0.5 mr-0.5 rounded-md text-[10px] font-semibold inline-flex items-center gap-1 bg-rose-500/20 text-rose-400 border border-rose-500/40 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping" />
              <span>REC</span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMoreMenuOpen(false);
              setSearchOpen((p) => {
                const next = !p;
                if (next) {
                  setTimeout(() => searchInputRef.current?.focus(), 20);
                } else {
                  clearSearchDecorations();
                  termRef.current?.clearSelection();
                  termRef.current?.focus();
                }
                return next;
              });
            }}
            title={withShortcutHint(t.termSearchPlaceholder, "find")}
            className={`titlebar-btn p-1 rounded-md cursor-pointer ${
              searchOpen
                ? "bg-primary/20 text-primary"
                : "hover:bg-accent hover:text-foreground"
            }`}
          >
            <Search className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMoreMenuOpen(false);
              onSplitVertical();
            }}
            title={withShortcutHint(t.termSplitVertical, "splitVertical")}
            className="titlebar-btn p-1 hover:bg-accent hover:text-foreground rounded-md cursor-pointer"
          >
            <Columns className="w-3 h-3" />
          </button>
          <button
            ref={moreBtnRef}
            type="button"
            data-open={moreMenuOpen ? "true" : "false"}
            aria-label={t.paneMoreActions}
            aria-expanded={moreMenuOpen}
            onClick={(e) => {
              e.stopPropagation();
              setMoreMenuOpen((p) => !p);
            }}
            onMouseDown={(e) => e.stopPropagation()}
            title={t.paneMoreActions}
            className={`titlebar-btn relative p-1 rounded-md cursor-pointer ${
              moreMenuOpen
                ? "bg-primary/20 text-primary"
                : "hover:bg-accent hover:text-foreground"
            }`}
          >
            <MoreHorizontal className="pane-more-icon w-3.5 h-3.5" />
            {!moreMenuOpen && (showExtraKeys || highlightRulesEnabled) && (
              <span className="absolute top-0.5 right-0.5 w-1 h-1 rounded-full bg-primary/80" />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClosePane();
            }}
            title={withShortcutHint(t.termClosePane, "closePane")}
            className="titlebar-btn p-1 hover:bg-rose-500/20 hover:text-rose-400 rounded-md cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Inline Search Bar Overlay (Cmd+F) */}
      {searchOpen && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-8 right-3 z-20 flex flex-col items-end gap-1 max-w-[calc(100%-1.5rem)]"
        >
          <div
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-card/95 border shadow-xl backdrop-blur-md w-full ${
              searchError ? "border-danger/70" : "border-border"
            }`}
          >
            <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                searchCursorRef.current = { row: -1, col: -1 };
                runBufferSearch(val, "next");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  runBufferSearch(searchQuery, e.shiftKey ? "prev" : "next");
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setSearchOpen(false);
                  clearSearchDecorations();
                  termRef.current?.clearSelection();
                  termRef.current?.focus();
                }
              }}
              placeholder={t.termSearchPlaceholder}
              className="flex-1 min-w-[96px] w-40 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const next = !searchCaseSensitive;
                setSearchCaseSensitive(next);
                searchCursorRef.current = { row: -1, col: -1 };
                runBufferSearch(searchQuery, "next", { caseSensitive: next });
              }}
              title={t.termSearchCaseSensitive}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer shrink-0 ${
                searchCaseSensitive
                  ? "bg-primary/20 text-primary border border-primary/40"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground border border-transparent"
              }`}
            >
              Aa
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !searchWholeWord;
                setSearchWholeWord(next);
                searchCursorRef.current = { row: -1, col: -1 };
                runBufferSearch(searchQuery, "next", { wholeWord: next });
              }}
              title={t.termSearchWholeWord}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer shrink-0 ${
                searchWholeWord
                  ? "bg-primary/20 text-primary border border-primary/40"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground border border-transparent"
              }`}
            >
              \b
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !searchRegex;
                setSearchRegex(next);
                searchCursorRef.current = { row: -1, col: -1 };
                runBufferSearch(searchQuery, "next", { regex: next });
              }}
              title={t.termSearchRegex}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer shrink-0 ${
                searchRegex
                  ? "bg-primary/20 text-primary border border-primary/40"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground border border-transparent"
              }`}
            >
              .*
            </button>
            <div className="h-3.5 w-px bg-border mx-0.5 shrink-0" />
            {searchMatchInfo && (
              <span
                title={searchError ? `${t.termSearchInvalidRegex}: ${searchError}` : undefined}
                className={`text-[10px] font-mono px-1 shrink-0 ${
                  searchError || searchMatchInfo === "0/0"
                    ? "text-danger font-semibold"
                    : "text-muted-foreground"
                }`}
              >
                {searchMatchInfo}
              </span>
            )}
            <button
              type="button"
              onClick={() => runBufferSearch(searchQuery, "prev")}
              className="p-1 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => runBufferSearch(searchQuery, "next")}
              className="p-1 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                clearSearchDecorations();
                termRef.current?.clearSelection();
                termRef.current?.focus();
              }}
              className="p-1 rounded-md hover:bg-rose-500/20 text-muted-foreground hover:text-rose-400 cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          {searchError && (
            <div className="px-2.5 py-1 rounded-lg bg-danger/15 border border-danger/40 text-danger text-[10px] font-mono shadow-lg backdrop-blur-md max-w-full truncate">
              {t.termSearchInvalidRegex}: {searchError}
            </div>
          )}
        </div>
      )}

      {/* Auto-Reconnect Countdown Banner (preserves scrollback) */}
      {(leaf.status === "disconnected" || leaf.status === "error") &&
        autoReconnectCountdown !== null && (
          <div className="ui-banner-slide z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-warning/15 border-b border-warning/40 text-xs text-foreground backdrop-blur-md">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <RefreshCw className="w-3.5 h-3.5 text-warning animate-spin shrink-0" />
              <span className="font-medium truncate">
                {t.termAutoReconnectBanner
                  .replace("{s}", String(autoReconnectCountdown))
                  .replace("{attempt}", String(autoReconnectAttempt))
                  .replace("{max}", String(MAX_AUTO_RECONNECT_ATTEMPTS))}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAutoReconnectCountdown(null);
                  onTriggerReconnect();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary hover:opacity-90 text-primary-foreground font-semibold text-[11px] transition-opacity cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                {t.termReconnectNow}
              </button>
              <button
                type="button"
                onClick={() => {
                  autoReconnectCancelledRef.current = true;
                  setAutoReconnectCancelled(true);
                  setAutoReconnectCountdown(null);
                }}
                className="px-2.5 py-1 rounded-md bg-secondary hover:bg-accent text-foreground border border-border text-[11px] font-medium cursor-pointer transition-colors"
              >
                {t.termCancelAutoReconnect}
              </button>
            </div>
          </div>
        )}

      {/* Manual Reconnect / Auth Banner Overlay when Disconnected or Error */}
      {(leaf.status === "disconnected" || leaf.status === "error") &&
        autoReconnectCountdown === null && (
          <div className="ui-banner-slide z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-danger/12 border-b border-danger/35 text-xs text-foreground backdrop-blur-md">
            <div className="flex-1 min-w-[200px] truncate">
              <span className="font-semibold text-danger mr-1.5">
                {t.termConnectionInterrupted}
              </span>
              <span className="text-foreground/90">
                {leaf.errorMessage ||
                  (autoReconnectCancelled ? t.termAutoReconnectStopped : "")}
              </span>
            </div>
            <form
              onSubmit={handlePasswordReconnect}
              className="flex items-center gap-1.5"
            >
              {leaf.kind === "ssh" && (
                <div className="relative flex items-center">
                  <KeyRound className="w-3 h-3 text-muted-foreground absolute left-2 pointer-events-none" />
                  <input
                    type="password"
                    value={retryPassword}
                    onChange={(e) => setRetryPassword(e.target.value)}
                    placeholder={t.termPasswordPlaceholder}
                    className="pl-6 pr-2 py-1 rounded-md bg-input border border-border text-[11px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary w-52"
                  />
                </div>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary hover:opacity-90 text-primary-foreground font-semibold text-[11px] transition-opacity cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                {t.termReconnectManual}
              </button>
            </form>
          </div>
        )}

      {/* Xterm.js WebGL2 Surface */}
      <div
        ref={containerRef}
        style={{
          backgroundColor: resolvedXtermTheme.background,
          color: resolvedXtermTheme.foreground,
        }}
        className="flex-1 w-full h-full px-1.5 py-1 overflow-hidden select-none transition-colors duration-150"
      />

      {/* More Actions Popover (rendered above WebGL2 canvas, banners, and search overlay) */}
      {moreMenuOpen && (
        <div
          ref={morePopoverRef}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="titlebar-sheet absolute right-2 top-9 z-40 w-56 max-h-[calc(100%-3rem)] overflow-y-auto rounded-xl bg-popover/95 backdrop-blur-xl border border-border shadow-2xl p-1.5 space-y-0.5 text-[11.5px]"
        >
          <button
            type="button"
            style={{ "--item-i": 0 } as React.CSSProperties}
            onClick={() => {
              onSplitHorizontal();
              setMoreMenuOpen(false);
            }}
            className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-foreground hover:bg-accent cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Rows className="titlebar-sheet-icon w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="truncate">{t.termSplitHorizontal}</span>
            </span>
            {shortcutHint("splitHorizontal") && (
              <kbd className="px-1 py-0.2 rounded bg-muted/80 border border-border/70 text-[9.5px] font-mono text-muted-foreground shrink-0">
                {shortcutHint("splitHorizontal")}
              </kbd>
            )}
          </button>

          <button
            type="button"
            style={{ "--item-i": 1 } as React.CSSProperties}
            onClick={() => {
              handleToggleLiveLog();
              setMoreMenuOpen(false);
            }}
            className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-foreground hover:bg-accent cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full mx-[3px] shrink-0 ${
                  isRecordingLog
                    ? "bg-rose-400 animate-pulse"
                    : "bg-muted-foreground/70"
                }`}
              />
              <span className="truncate">
                {isRecordingLog ? t.termSessionLogStop : t.termSessionLogStart}
              </span>
            </span>
            <span
              className={`px-1.5 py-0.2 rounded text-[9.5px] font-mono font-semibold ${
                isRecordingLog
                  ? "bg-rose-500/20 text-rose-400"
                  : "text-muted-foreground"
              }`}
            >
              {isRecordingLog ? "REC" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            style={{ "--item-i": 2 } as React.CSSProperties}
            onClick={() => {
              handleExportSessionLog();
              setMoreMenuOpen(false);
            }}
            className="titlebar-sheet-item w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-foreground hover:bg-accent cursor-pointer"
          >
            <Download className="titlebar-sheet-icon w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="truncate">{t.termSessionLogExport}</span>
          </button>

          {onOpenSessionLogs && (
            <button
              type="button"
              style={{ "--item-i": 3 } as React.CSSProperties}
              onClick={() => {
                onOpenSessionLogs();
                setMoreMenuOpen(false);
              }}
              className="titlebar-sheet-item w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-foreground hover:bg-accent cursor-pointer"
            >
              <ScrollText className="titlebar-sheet-icon w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">{t.termSessionLogsBtn}</span>
            </button>
          )}

          <div className="my-1 border-t border-border/60" />

          {onToggleHighlights && (
            <button
              type="button"
              style={{ "--item-i": 4 } as React.CSSProperties}
              onClick={() => onToggleHighlights()}
              className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-foreground hover:bg-accent cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Highlighter
                  className={`titlebar-sheet-icon w-3.5 h-3.5 shrink-0 ${
                    highlightRulesEnabled
                      ? "text-primary"
                      : "text-muted-foreground"
                  }`}
                />
                <span className="truncate">{t.termHighlightToggle}</span>
              </span>
              <span
                className={`px-1.5 py-0.2 rounded text-[9.5px] font-mono font-semibold ${
                  highlightRulesEnabled
                    ? "bg-primary/20 text-primary"
                    : "text-muted-foreground"
                }`}
              >
                {highlightRulesEnabled ? "ON" : "OFF"}
              </span>
            </button>
          )}

          {onAskAi && (
            <button
              type="button"
              style={{ "--item-i": 5 } as React.CSSProperties}
              onClick={() => {
                const sel = termRef.current?.getSelection()?.trim() ?? "";
                onAskAi(sel);
                setMoreMenuOpen(false);
              }}
              className="titlebar-sheet-item w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-foreground hover:bg-primary/15 hover:text-primary cursor-pointer"
            >
              <Sparkles className="titlebar-sheet-icon w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span className="truncate">{t.aiAskBtn}</span>
            </button>
          )}

          <button
            type="button"
            style={{ "--item-i": 6 } as React.CSSProperties}
            onClick={() => setShowExtraKeys((p) => !p)}
            className="titlebar-sheet-item w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-foreground hover:bg-accent cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Keyboard
                className={`titlebar-sheet-icon w-3.5 h-3.5 shrink-0 ${
                  showExtraKeys ? "text-primary" : "text-muted-foreground"
                }`}
              />
              <span className="truncate">{t.paneExtraKeys}</span>
            </span>
            <span
              className={`px-1.5 py-0.2 rounded text-[9.5px] font-mono font-semibold ${
                showExtraKeys
                  ? "bg-primary/20 text-primary"
                  : "text-muted-foreground"
              }`}
            >
              {showExtraKeys ? "ON" : "OFF"}
            </span>
          </button>
        </div>
      )}

      {/* Mobile / Touch Extra Keys Bar (iOS, iPadOS, Android & Touch Screens) */}
      {showExtraKeys && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="flex items-center gap-1 px-2 py-1.5 bg-card/95 border-t border-border/80 overflow-x-auto no-scrollbar shrink-0 select-none"
        >
          <button
            type="button"
            onClick={() => sendVirtualKey("\x1b")}
            className="px-2 py-1 rounded-md bg-secondary hover:bg-accent text-[11px] font-mono font-semibold text-foreground shrink-0 cursor-pointer"
          >
            ESC
          </button>
          <button
            type="button"
            onClick={() => sendVirtualKey("\t")}
            className="px-2 py-1 rounded-md bg-secondary hover:bg-accent text-[11px] font-mono font-semibold text-foreground shrink-0 cursor-pointer"
          >
            TAB
          </button>
          <button
            type="button"
            onClick={() => setCtrlArmed((p) => !p)}
            className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold shrink-0 cursor-pointer border ${
              ctrlArmed
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-secondary hover:bg-accent text-foreground border-transparent"
            }`}
          >
            CTRL
          </button>
          <button
            type="button"
            onClick={() => setAltArmed((p) => !p)}
            className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold shrink-0 cursor-pointer border ${
              altArmed
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-secondary hover:bg-accent text-foreground border-transparent"
            }`}
          >
            ALT
          </button>
          <button
            type="button"
            onClick={() => sendVirtualKey("\x1b[D")}
            className="px-2.5 py-1 rounded-md bg-secondary hover:bg-accent text-[11px] font-mono font-semibold text-foreground shrink-0 cursor-pointer"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => sendVirtualKey("\x1b[B")}
            className="px-2.5 py-1 rounded-md bg-secondary hover:bg-accent text-[11px] font-mono font-semibold text-foreground shrink-0 cursor-pointer"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={() => sendVirtualKey("\x1b[A")}
            className="px-2.5 py-1 rounded-md bg-secondary hover:bg-accent text-[11px] font-mono font-semibold text-foreground shrink-0 cursor-pointer"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => sendVirtualKey("\x1b[C")}
            className="px-2.5 py-1 rounded-md bg-secondary hover:bg-accent text-[11px] font-mono font-semibold text-foreground shrink-0 cursor-pointer"
          >
            →
          </button>
          <button
            type="button"
            onClick={() => sendVirtualKey("\x03")}
            className="px-2 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-mono font-semibold text-rose-300 shrink-0 cursor-pointer"
          >
            ^C
          </button>
          <button
            type="button"
            onClick={() => sendVirtualKey("\x04")}
            className="px-2 py-1 rounded-md bg-secondary hover:bg-accent text-[11px] font-mono text-foreground shrink-0 cursor-pointer"
          >
            ^D
          </button>
          <button
            type="button"
            onClick={() => sendVirtualKey("\x0c")}
            className="px-2 py-1 rounded-md bg-secondary hover:bg-accent text-[11px] font-mono text-foreground shrink-0 cursor-pointer"
          >
            ^L
          </button>
          {["/", "-", "|", "~", "_"].map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => sendVirtualKey(sym)}
              className="px-2.5 py-1 rounded-md bg-secondary hover:bg-accent text-[11px] font-mono text-foreground shrink-0 cursor-pointer"
            >
              {sym}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
