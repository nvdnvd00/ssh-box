import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Copy,
  Download,
  Highlighter,
  RefreshCw,
  ScrollText,
  Search,
  Trash2,
  WrapText,
  X,
} from "lucide-react";
import type { SessionLogMeta, SessionLogPage } from "../types";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import {
  compileHighlightRules,
  KeywordHighlightRule,
  splitLineWithHighlights,
} from "../utils/highlightRules";
import {
  filterSessionLogLines,
  LogLevelFilter,
} from "../utils/sessionLogs";

interface SessionLogsWorkspaceProps {
  language?: AppLanguage;
  highlightRulesEnabled: boolean;
  highlightRules: KeywordHighlightRule[];
  onToggleHighlights?: () => void;
  /** When provided, renders as an Esc-closable modal overlay */
  onClose?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestamp(ts: number): string {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function renderSegments(
  text: string,
  compiled: ReturnType<typeof compileHighlightRules>,
  searchQuery: string,
  highlightsOn: boolean,
): React.ReactNode {
  const activeRules = highlightsOn ? compiled : [];
  const segments = splitLineWithHighlights(text, activeRules, searchQuery);
  return segments.map((seg, idx) => {
    if (seg.kind === "search") {
      return (
        <mark
          key={idx}
          className="bg-warning/40 text-foreground rounded-xs px-0.5"
        >
          {seg.text}
        </mark>
      );
    }
    if (seg.kind === "rule" && seg.color) {
      return (
        <span
          key={idx}
          className={`hl-token-${seg.color} rounded-xs px-0.5 font-semibold`}
        >
          {seg.text}
        </span>
      );
    }
    return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
  });
}

export const SessionLogsWorkspace: React.FC<SessionLogsWorkspaceProps> = ({
  language = "vi",
  highlightRulesEnabled,
  highlightRules,
  onToggleHighlights,
  onClose,
}) => {
  const t = getI18n(language);
  const [logs, setLogs] = useState<SessionLogMeta[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listQuery, setListQuery] = useState("");
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [logContent, setLogContent] = useState("");
  const [pageInfo, setPageInfo] = useState<SessionLogPage | null>(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inFileQuery, setInFileQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<LogLevelFilter>("all");
  const [wrap, setWrap] = useState(true);
  const [copied, setCopied] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [localHighlightsOn, setLocalHighlightsOn] = useState(highlightRulesEnabled);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const cleanupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalHighlightsOn(highlightRulesEnabled);
  }, [highlightRulesEnabled]);

  const effectiveHighlightsOn = onToggleHighlights
    ? highlightRulesEnabled
    : localHighlightsOn;

  const compiledRules = useMemo(
    () => compileHighlightRules(highlightRules),
    [highlightRules],
  );

  const fetchLogs = useCallback(async (query: string) => {
    setLoadingList(true);
    setErrorMsg(null);
    try {
      const result = await invoke<SessionLogMeta[]>("list_session_logs", {
        query: query.trim() || null,
      });
      setLogs(result);
      setSelectedFile((prev) => {
        if (prev && result.some((l) => l.fileName === prev)) return prev;
        return result[0]?.fileName ?? null;
      });
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchLogs(listQuery);
    }, listQuery ? 200 : 0);
    return () => clearTimeout(timer);
  }, [listQuery, fetchLogs]);

  const loadLogPage = useCallback(async (fileName: string, offset: number, append: boolean) => {
    setLoadingContent(true);
    setErrorMsg(null);
    try {
      const page = await invoke<SessionLogPage>("read_session_log", {
        fileName,
        offset,
        maxBytes: 262_144,
      });
      setPageInfo(page);
      setLogContent((prev) => (append ? prev + page.content : page.content));
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setLoadingContent(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedFile) {
      setLogContent("");
      setPageInfo(null);
      return;
    }
    void loadLogPage(selectedFile, 0, false);
  }, [selectedFile, loadLogPage]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        e.stopPropagation();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.key === "Escape") {
        if (cleanupOpen) {
          e.stopPropagation();
          setCleanupOpen(false);
          return;
        }
        if (onClose) {
          e.stopPropagation();
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [cleanupOpen, onClose]);

  useEffect(() => {
    if (!cleanupOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (cleanupRef.current && !cleanupRef.current.contains(e.target as Node)) {
        setCleanupOpen(false);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, [cleanupOpen]);

  const selectedMeta = useMemo(
    () => logs.find((l) => l.fileName === selectedFile) ?? null,
    [logs, selectedFile],
  );

  const rawLines = useMemo(
    () => (logContent ? logContent.split(/\r?\n/) : []),
    [logContent],
  );

  const effectiveSearchQuery = inFileQuery.trim() || listQuery.trim();

  const filteredLines = useMemo(
    () => filterSessionLogLines(rawLines, inFileQuery, levelFilter),
    [rawLines, inFileQuery, levelFilter],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        filteredLines.map((l) => l.text).join("\n"),
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard failures
    }
  };

  const handleDownload = () => {
    if (!selectedFile) return;
    const blob = new Blob([filteredLines.map((l) => l.text).join("\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = selectedFile;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDeleteSingle = async (fileName: string) => {
    const confirmed = await window.confirm(
      t.logsDeleteConfirm.replace("{name}", fileName),
    );
    if (!confirmed) return;
    try {
      const next = await invoke<SessionLogMeta[]>("delete_session_log", {
        fileName,
      });
      setLogs(next);
      if (selectedFile === fileName) {
        setSelectedFile(next[0]?.fileName ?? null);
      }
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleCleanup = async (olderThanDays: number | null) => {
    setCleanupOpen(false);
    if (olderThanDays === null) {
      const confirmed = await window.confirm(t.logsClearAllConfirm);
      if (!confirmed) return;
    }
    try {
      const next = await invoke<SessionLogMeta[]>("clear_session_logs", {
        olderThanDays,
      });
      setLogs(next);
      setSelectedFile((prev) =>
        prev && next.some((l) => l.fileName === prev)
          ? prev
          : (next[0]?.fileName ?? null),
      );
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const content = (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`flex flex-col bg-background text-foreground overflow-hidden ${
        onClose
          ? "ui-modal-content w-full max-w-6xl h-[84vh] rounded-2xl border border-border shadow-2xl"
          : "h-full w-full"
      }`}
    >
      {/* Header */}
      <div className="h-14 px-5 border-b border-border/80 bg-header/80 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="p-2 rounded-xl bg-primary/15 text-primary border border-primary/25 shrink-0">
            <ScrollText className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground truncate">
              {t.logsTitle}
            </h2>
            <p className="text-[11px] text-muted-foreground truncate">
              {t.logsSubtitle}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onClose && (
            <span className="hidden sm:inline text-[11px] text-muted-foreground font-mono">
              {t.logsShortcutHint}
            </span>
          )}
          <button
            type="button"
            onClick={() => void fetchLogs(listQuery)}
            title={t.logsRefresh}
            className="h-8 w-8 inline-flex items-center justify-center rounded-xl bg-secondary hover:bg-accent border border-border/70 text-foreground cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? "animate-spin text-primary" : ""}`} />
          </button>
          <div ref={cleanupRef} className="relative">
            <button
              type="button"
              onClick={() => setCleanupOpen((v) => !v)}
              className="h-8 px-3 rounded-xl bg-secondary hover:bg-accent border border-border/70 text-xs font-medium text-foreground inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 text-danger" />
              <span>{t.logsCleanupBtn}</span>
            </button>
            {cleanupOpen && (
              <div className="ui-popover-panel absolute right-0 top-full mt-1.5 z-50 w-52 rounded-xl bg-popover border border-border shadow-2xl p-1 space-y-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => void handleCleanup(7)}
                  className="w-full text-left px-3 py-2 rounded-lg text-foreground hover:bg-accent cursor-pointer transition-colors"
                >
                  {t.logsClearOlder7}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCleanup(30)}
                  className="w-full text-left px-3 py-2 rounded-lg text-foreground hover:bg-accent cursor-pointer transition-colors"
                >
                  {t.logsClearOlder30}
                </button>
                <div className="my-1 h-px bg-border/60" />
                <button
                  type="button"
                  onClick={() => void handleCleanup(null)}
                  className="w-full text-left px-3 py-2 rounded-lg text-danger hover:bg-danger/12 font-medium cursor-pointer transition-colors"
                >
                  {t.logsClearAll}
                </button>
              </div>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 inline-flex items-center justify-center rounded-xl hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-danger/12 border border-danger/35 text-danger text-xs flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="p-0.5 rounded hover:bg-danger/20 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Split body: File list | Viewer */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Left pane: Full-text search + file list */}
        <div className="w-full md:w-72 lg:w-80 shrink-0 border-b md:border-b-0 md:border-r border-border/70 bg-card/45 flex flex-col min-h-[160px] max-h-[38vh] md:max-h-none">
          <div className="p-3 border-b border-border/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={listQuery}
                onChange={(e) => setListQuery(e.target.value)}
                placeholder={t.logsSearchPlaceholder}
                className="w-full h-8 pl-8 pr-7 rounded-xl bg-input border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
              />
              {listQuery && (
                <button
                  type="button"
                  onClick={() => setListQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {logs.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-muted-foreground">
                {t.logsEmpty}
              </div>
            ) : (
              logs.map((item) => {
                const active = item.fileName === selectedFile;
                return (
                  <div
                    key={item.fileName}
                    onClick={() => setSelectedFile(item.fileName)}
                    className={`group flex items-start justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition-all ${
                      active
                        ? "bg-primary/12 border-primary/40 text-foreground"
                        : "bg-transparent border-transparent hover:bg-accent/60 text-foreground/90"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">
                        {item.hostLabel}
                      </div>
                      <div className="text-[10px] font-mono text-muted-foreground truncate mt-0.5">
                        {item.fileName}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-1 font-mono tabular-nums">
                        <span>{formatBytes(item.sizeBytes)}</span>
                        <span>·</span>
                        <span>{formatTimestamp(item.modifiedAt)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteSingle(item.fileName);
                      }}
                      title={t.logsDelete}
                      className="p-1 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-danger/15 text-muted-foreground hover:text-danger transition-all cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right pane: Log content & toolbar */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-card/25">
          {!selectedMeta ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground text-xs gap-2">
              <ScrollText className="w-8 h-8 opacity-40" />
              <span>{t.logsSelectPrompt}</span>
            </div>
          ) : (
            <>
              {/* Toolbar */}
              <div className="px-4 py-2.5 border-b border-border/70 bg-card/65 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="relative flex-1 max-w-xs min-w-[140px]">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={inFileQuery}
                      onChange={(e) => setInFileQuery(e.target.value)}
                      placeholder={t.logsFilterPlaceholder}
                      className="w-full h-7 pl-8 pr-6 rounded-lg bg-input border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                    />
                    {inFileQuery && (
                      <button
                        type="button"
                        onClick={() => setInFileQuery("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-secondary/80 border border-border/70">
                    {(
                      [
                        { id: "all", label: t.logsLevelAll },
                        { id: "error", label: t.logsLevelError },
                        { id: "warn", label: t.logsLevelWarn },
                        { id: "info", label: t.logsLevelInfo },
                      ] as { id: LogLevelFilter; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLevelFilter(opt.id)}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          levelFilter === opt.id
                            ? opt.id === "error"
                              ? "bg-danger/20 text-danger"
                              : opt.id === "warn"
                                ? "bg-warning/20 text-warning"
                                : "bg-card text-foreground shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onToggleHighlights
                        ? onToggleHighlights()
                        : setLocalHighlightsOn((v) => !v)
                    }
                    title={t.termHighlightToggle}
                    className={`h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      effectiveHighlightsOn
                        ? "bg-primary/15 text-primary border-primary/35"
                        : "bg-secondary/70 text-muted-foreground border-border/70 hover:text-foreground"
                    }`}
                  >
                    <Highlighter className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setWrap((w) => !w)}
                    title={t.logsWrap}
                    className={`h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      wrap
                        ? "bg-primary/15 text-primary border-primary/35"
                        : "bg-secondary/70 text-muted-foreground border-border/70 hover:text-foreground"
                    }`}
                  >
                    <WrapText className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="h-7 px-2.5 rounded-lg bg-secondary/70 hover:bg-accent border border-border/70 text-[11px] font-medium text-foreground inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-success" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied ? t.logsCopied : t.logsCopy}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="h-7 px-2.5 rounded-lg bg-secondary/70 hover:bg-accent border border-border/70 text-[11px] font-medium text-foreground inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.logsDownload}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSingle(selectedMeta.fileName)}
                    title={t.logsDelete}
                    className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-secondary/70 hover:bg-danger/15 border border-border/70 text-muted-foreground hover:text-danger cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Log Lines Canvas */}
              <div className="flex-1 overflow-auto font-mono text-[12px] leading-5 p-3 select-text bg-background">
                {loadingContent && !logContent ? (
                  <div className="flex items-center justify-center py-12 text-muted-foreground">
                    <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                  </div>
                ) : filteredLines.length === 0 ? (
                  <div className="py-10 text-center text-muted-foreground text-xs">
                    {t.logsEmpty}
                  </div>
                ) : (
                  <div className="space-y-px">
                    {filteredLines.map((line) => (
                      <div
                        key={line.lineNumber}
                        className={`flex gap-3 px-2 py-0.5 rounded-sm ${
                          line.level === "error"
                            ? "bg-danger/8 text-foreground"
                            : line.level === "warn"
                              ? "bg-warning/8 text-foreground"
                              : "text-foreground/90"
                        } ${wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre"}`}
                      >
                        <span className="w-10 shrink-0 text-right text-muted-foreground/60 select-none tabular-nums">
                          {line.lineNumber}
                        </span>
                        <span className="flex-1 min-w-0">
                          {renderSegments(
                            line.text,
                            compiledRules,
                            effectiveSearchQuery,
                            effectiveHighlightsOn,
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {pageInfo?.hasMore && (
                  <div className="pt-4 pb-2 flex justify-center">
                    <button
                      type="button"
                      disabled={loadingContent}
                      onClick={() =>
                        void loadLogPage(
                          selectedMeta.fileName,
                          pageInfo.nextOffset,
                          true,
                        )
                      }
                      className="h-8 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer transition-opacity inline-flex items-center gap-1.5"
                    >
                      {loadingContent && (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>{t.logsLoadMore}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="h-8 px-4 border-t border-border/70 bg-header/50 flex items-center justify-between text-[11px] text-muted-foreground shrink-0 font-mono">
                <span className="truncate">{selectedMeta.fileName}</span>
                <span className="tabular-nums shrink-0">
                  {t.logsLinesCount
                    .replace("{shown}", String(filteredLines.length))
                    .replace("{total}", String(rawLines.length))}{" "}
                  · {formatBytes(selectedMeta.sizeBytes)}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (onClose) {
    return (
      <div
        onClick={onClose}
        className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      >
        {content}
      </div>
    );
  }

  return content;
};
