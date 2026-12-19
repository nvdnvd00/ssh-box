import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import {
  ArrowDown,
  Check,
  Copy,
  Download,
  Pause,
  Play,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  WrapText,
  X,
} from "lucide-react";
import type { DockerLogEvent } from "../types";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import {
  appendDockerLogChunk,
  classifyDockerLogLine,
  filterDockerLogLines,
  stripAnsiCodes,
} from "../utils/dockerLogs";

interface DockerLogsModalProps {
  hostId: string;
  containerId: string;
  containerName: string;
  initialFollow: boolean;
  language?: AppLanguage;
  onClose: () => void;
  onDiagnoseWithAi?: (payload: {
    hostId: string;
    containerId: string;
    containerName: string;
    recentLines: string;
  }) => void;
}

const TAIL_OPTIONS = [100, 250, 500, 1000];
const MAX_LINES = 5000;

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerQ, cursor);
  let key = 0;
  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      parts.push(text.slice(cursor, matchIdx));
    }
    parts.push(
      <mark
        key={key++}
        className="bg-warning/35 text-foreground rounded-xs px-0.5"
      >
        {text.slice(matchIdx, matchIdx + q.length)}
      </mark>,
    );
    cursor = matchIdx + q.length;
    matchIdx = lowerText.indexOf(lowerQ, cursor);
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

export const DockerLogsModal: React.FC<DockerLogsModalProps> = ({
  hostId,
  containerId,
  containerName,
  initialFollow,
  language,
  onClose,
  onDiagnoseWithAi,
}) => {
  const t = getI18n(language);
  const [follow, setFollow] = useState(initialFollow);
  const [timestamps, setTimestamps] = useState(false);
  const [tail, setTail] = useState(250);
  const [paused, setPaused] = useState(false);
  const [wrap, setWrap] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [streamStatus, setStreamStatus] = useState<"live" | "stopped" | "error">("live");
  const [streamError, setStreamError] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [restartNonce, setRestartNonce] = useState(0);

  const linesRef = useRef<string[]>([]);
  const remainderRef = useRef("");
  const pausedRef = useRef(paused);
  const pausedBufferRef = useRef<string[]>([]);
  const pausedRemainderRef = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const activeStreamIdRef = useRef<string | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  // Keyboard shortcuts: Cmd/Ctrl+F focuses search; Esc clears search first, then closes modal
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
        e.stopPropagation();
        if (searchQuery) {
          setSearchQuery("");
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [searchQuery, onClose]);

  const stopActiveStream = useCallback(() => {
    const sid = activeStreamIdRef.current;
    if (!sid) return;
    activeStreamIdRef.current = null;
    invoke("stop_docker_logs_stream", { streamId: sid }).catch(() => undefined);
  }, []);

  useEffect(() => {
    stopActiveStream();
    const streamId = `dlog-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    activeStreamIdRef.current = streamId;
    let cancelled = false;

    linesRef.current = [];
    remainderRef.current = "";
    pausedBufferRef.current = [];
    pausedRemainderRef.current = "";
    setLines([]);
    setPendingCount(0);
    setStreamError(null);
    setStreamStatus("live");

    const channel = new Channel<DockerLogEvent>();
    channel.onmessage = (ev) => {
      if (cancelled || activeStreamIdRef.current !== streamId) return;
      if (ev.error) {
        setStreamError(ev.error);
        setStreamStatus("error");
      }
      if (ev.chunk) {
        if (pausedRef.current) {
          const next = appendDockerLogChunk(
            pausedBufferRef.current,
            pausedRemainderRef.current,
            ev.chunk,
            MAX_LINES,
          );
          pausedBufferRef.current = next.lines;
          pausedRemainderRef.current = next.remainder;
          if (next.addedCount > 0) {
            setPendingCount((c) => c + next.addedCount);
          }
        } else {
          const next = appendDockerLogChunk(
            linesRef.current,
            remainderRef.current,
            ev.chunk,
            MAX_LINES,
          );
          linesRef.current = next.lines;
          remainderRef.current = next.remainder;
          setLines(next.lines);
        }
      }
      if (ev.closed) {
        if (!pausedRef.current && remainderRef.current) {
          const flushed = [...linesRef.current, remainderRef.current].slice(-MAX_LINES);
          linesRef.current = flushed;
          remainderRef.current = "";
          setLines(flushed);
        }
        setStreamStatus("stopped");
      }
    };

    invoke("start_docker_logs_stream", {
      streamId,
      hostId,
      containerId,
      tail,
      follow,
      timestamps,
      onLog: channel,
    }).catch((err) => {
      if (cancelled || activeStreamIdRef.current !== streamId) return;
      setStreamError(String(err));
      setStreamStatus("error");
    });

    return () => {
      cancelled = true;
      if (activeStreamIdRef.current === streamId) {
        activeStreamIdRef.current = null;
      }
      invoke("stop_docker_logs_stream", { streamId }).catch(() => undefined);
    };
  }, [hostId, containerId, tail, follow, timestamps, restartNonce, stopActiveStream]);

  const handleTogglePause = () => {
    if (paused) {
      let merged = linesRef.current;
      let rem = remainderRef.current;
      if (pausedBufferRef.current.length > 0 || pausedRemainderRef.current) {
        const chunk = [...pausedBufferRef.current, pausedRemainderRef.current].join("\n");
        const next = appendDockerLogChunk(merged, rem, chunk, MAX_LINES);
        merged = next.lines;
        rem = next.remainder;
      }
      pausedBufferRef.current = [];
      pausedRemainderRef.current = "";
      linesRef.current = merged;
      remainderRef.current = rem;
      setLines(merged);
      setPendingCount(0);
      setPaused(false);
    } else {
      setPaused(true);
    }
  };

  const filteredLines = useMemo(
    () => filterDockerLogLines(lines, searchQuery),
    [lines, searchQuery],
  );

  useEffect(() => {
    if (!autoScroll || paused) return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [filteredLines, autoScroll, paused]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distanceFromBottom < 36;
    if (atBottom !== autoScroll) {
      setAutoScroll(atBottom);
    }
  };

  const jumpToBottom = () => {
    setAutoScroll(true);
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  };

  const handleClear = () => {
    linesRef.current = [];
    remainderRef.current = "";
    pausedBufferRef.current = [];
    pausedRemainderRef.current = "";
    setLines([]);
    setPendingCount(0);
  };

  const handleCopy = async () => {
    const text = filteredLines.map(stripAnsiCodes).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard failures
    }
  };

  const handleDownload = () => {
    const text = filteredLines.map(stripAnsiCodes).join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${containerName || containerId}.log`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const statusBadge = paused ? (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-warning/15 text-warning border border-warning/30 text-[10px] font-semibold">
      <span className="w-1.5 h-1.5 rounded-full bg-warning" />
      {t.dockerLogsPaused}
    </span>
  ) : streamStatus === "live" ? (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-success/15 text-success border border-success/30 text-[10px] font-semibold">
      <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
      {follow ? t.dockerLogsLive : "TAIL"}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border text-[10px] font-semibold">
      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground" />
      {t.dockerLogsStopped}
    </span>
  );

  return (
    <div
      onClick={onClose}
      className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ui-modal-content w-full max-w-5xl h-[84vh] flex flex-col rounded-2xl bg-popover border border-border shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-3 shrink-0 bg-header/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <h3 className="text-sm font-semibold text-foreground truncate font-mono">
              {containerName}
            </h3>
            {statusBadge}
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={handleTogglePause}
                className="px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30 text-[10px] font-semibold font-mono cursor-pointer hover:bg-primary/25 transition-colors"
              >
                {t.dockerLogsNewLines.replace("{n}", String(pendingCount))}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setRestartNonce((n) => n + 1)}
              title={t.dockerLogsReconnect}
              className="p-1.5 rounded-lg bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground border border-border/70 cursor-pointer transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="px-4 py-2 border-b border-border/80 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-card/70 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFollow((v) => !v)}
              className={`h-7 px-2.5 rounded-lg border font-medium cursor-pointer transition-colors ${
                follow
                  ? "bg-success/15 text-success border-success/35"
                  : "bg-secondary text-muted-foreground border-border hover:text-foreground"
              }`}
            >
              {t.dockerLogsFollow}
            </button>

            <button
              type="button"
              onClick={handleTogglePause}
              className={`h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border font-medium cursor-pointer transition-colors ${
                paused
                  ? "bg-warning/15 text-warning border-warning/35"
                  : "bg-secondary text-foreground border-border hover:bg-accent"
              }`}
            >
              {paused ? (
                <>
                  <Play className="w-3 h-3" />
                  <span>{t.dockerLogsResume}</span>
                </>
              ) : (
                <>
                  <Pause className="w-3 h-3" />
                  <span>{t.dockerLogsPause}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTimestamps((v) => !v)}
              className={`h-7 px-2.5 rounded-lg border font-medium cursor-pointer transition-colors ${
                timestamps
                  ? "bg-primary/15 text-primary border-primary/35"
                  : "bg-secondary text-muted-foreground border-border hover:text-foreground"
              }`}
            >
              {t.dockerLogsTimestamps}
            </button>

            {/* Segmented Tail Selector (replaces native select) */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-secondary border border-border">
              {TAIL_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setTail(opt)}
                  className={`h-6 px-2 rounded-md text-[11px] font-mono font-medium cursor-pointer transition-colors ${
                    tail === opt
                      ? "bg-background text-foreground shadow-2xs border border-border/80"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setWrap((v) => !v)}
              title={t.dockerLogsWrap}
              className={`h-7 w-7 inline-flex items-center justify-center rounded-lg border cursor-pointer transition-colors ${
                wrap
                  ? "bg-primary/15 text-primary border-primary/35"
                  : "bg-secondary text-muted-foreground border-border hover:text-foreground"
              }`}
            >
              <WrapText className="w-3.5 h-3.5" />
            </button>
            {onDiagnoseWithAi && (
              <button
                type="button"
                onClick={() => {
                  const recent = linesRef.current.slice(-80).join("\n");
                  onDiagnoseWithAi({
                    hostId,
                    containerId,
                    containerName,
                    recentLines: recent,
                  });
                }}
                className="h-7 px-2.5 rounded-lg bg-primary/15 text-primary border border-primary/35 hover:bg-primary/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Sparkles className="w-3 h-3" />
                <span>{t.aiDiagnoseDockerBtn}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.dockerLogsSearchPlaceholder}
                className="h-7 w-44 pl-7 pr-6 rounded-lg bg-background border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleClear}
              title={t.dockerLogsClear}
              className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-secondary border border-border text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleCopy}
              title={t.dockerLogsCopy}
              className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-secondary border border-border text-foreground hover:bg-accent cursor-pointer transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-success" />
                  <span className="text-success">{t.dockerLogsCopied}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t.dockerLogsCopy}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              title={t.dockerLogsDownload}
              className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-secondary border border-border text-foreground hover:bg-accent cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.log</span>
            </button>
          </div>
        </div>

        {streamError && (
          <div className="px-4 py-2 bg-danger/15 border-b border-danger/30 text-xs text-danger shrink-0">
            {streamError}
          </div>
        )}

        {/* Log Output Viewport */}
        <div className="relative flex-1 min-h-0 bg-background">
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="h-full w-full overflow-auto py-2 font-mono text-[11.5px] leading-relaxed text-foreground select-text"
          >
            {filteredLines.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
                {streamStatus === "live" ? (
                  <>
                    <RotateCw className="w-4 h-4 animate-spin text-primary" />
                    <span>{t.dockerLogsWaiting}</span>
                  </>
                ) : (
                  <span>{t.dockerLogsEmpty}</span>
                )}
              </div>
            ) : (
              <div className={wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre min-w-max"}>
                {filteredLines.map((line, idx) => {
                  const clean = stripAnsiCodes(line);
                  const level = classifyDockerLogLine(clean);
                  const rowStyle =
                    level === "error"
                      ? "bg-danger/8 text-danger"
                      : level === "warn"
                        ? "bg-warning/8 text-warning"
                        : "text-foreground hover:bg-accent/40";
                  return (
                    <div
                      key={idx}
                      className={`flex items-start px-3 py-0.2 ${rowStyle}`}
                    >
                      <span className="w-10 pr-3 text-right shrink-0 select-none text-muted-foreground/45 tabular-nums text-[10.5px]">
                        {idx + 1}
                      </span>
                      <span className="flex-1 min-w-0">
                        {renderHighlightedText(clean, searchQuery)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {!autoScroll && (
            <button
              type="button"
              onClick={jumpToBottom}
              className="absolute bottom-4 right-5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold shadow-lg hover:opacity-95 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              <span>{t.dockerLogsJumpBottom}</span>
            </button>
          )}
        </div>

        {/* Status Footer */}
        <div className="px-4 py-1.5 border-t border-border bg-header/75 flex items-center justify-between gap-3 text-[11px] text-muted-foreground shrink-0">
          <div className="flex items-center gap-3 font-mono tabular-nums min-w-0">
            <span>
              {t.dockerLogsLinesCount
                .replace("{shown}", String(filteredLines.length))
                .replace("{total}", String(lines.length))}
            </span>
            <span className="text-border">•</span>
            <span className="truncate">
              {hostId === "local" ? "Local" : hostId}
            </span>
          </div>
          <span className="font-mono text-[10.5px] shrink-0">
            {t.dockerLogsShortcutHint}
          </span>
        </div>
      </div>
    </div>
  );
};
