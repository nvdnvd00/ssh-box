import React, { useEffect, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import {
  Activity,
  AlertTriangle,
  Check,
  Container,
  Copy,
  CornerDownLeft,
  HelpCircle,
  LayoutGrid,
  Loader2,
  Lock,
  Network,
  Play,
  Send,
  Sparkles,
  Square,
  StickyNote,
  Terminal as TerminalIcon,
  Trash2,
  Wrench,
} from "lucide-react";
import type {
  AgentActiveContext,
  AiChatMessage,
  AiSidebarEvent,
  AiToolCallTrace,
} from "../types";
import { AppLanguage, AppSettingsConfig } from "../themes";
import { getI18n } from "../i18n";
import type { PendingAiPrompt } from "./AiDrawer";

interface AiSidebarViewProps {
  scopeKey: string;
  openPaneIds: string[];
  paneBadge?: string | null;
  appSettings: AppSettingsConfig;
  language: AppLanguage;
  activeContext: AgentActiveContext;
  pendingPrompt: PendingAiPrompt | null;
  onConsumePendingPrompt: () => void;
  onStreamingChange?: (streaming: boolean) => void;
}

interface PaneChatThread {
  sessionId: string;
  messages: AiChatMessage[];
  input: string;
  streaming: boolean;
}

const EMPTY_THREAD: PaneChatThread = {
  sessionId: "",
  messages: [],
  input: "",
  streaming: false,
};

interface ParsedBlock {
  kind: "prose" | "code";
  lang: string;
  content: string;
  isShell: boolean;
}

const SHELL_LANGS = new Set([
  "sh",
  "bash",
  "zsh",
  "shell",
  "console",
  "fish",
  "powershell",
  "pwsh",
  "cmd",
]);

function parseMarkdownBlocks(raw: string): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const prose = raw.slice(lastIndex, match.index).trim();
      if (prose) {
        blocks.push({ kind: "prose", lang: "", content: prose, isShell: false });
      }
    }
    const lang = (match[1] ?? "").trim().toLowerCase();
    const content = (match[2] ?? "").replace(/\r?\n$/, "");
    const isShell =
      SHELL_LANGS.has(lang) ||
      (!lang && !content.includes("\n") && content.trim().length > 0);
    blocks.push({ kind: "code", lang, content, isShell });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < raw.length) {
    const tail = raw.slice(lastIndex).trim();
    if (tail) {
      blocks.push({ kind: "prose", lang: "", content: tail, isShell: false });
    }
  }
  return blocks;
}

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeCommandOutput(raw: string): string {
  return raw
    .replace(/^<untrusted_command_output>\s*/i, "")
    .replace(/\s*<\/untrusted_command_output>\s*$/i, "")
    .trim();
}

function toSingleLineRunnable(command: string): string | null {
  const lines = command
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
  if (lines.length === 0) return null;
  return lines.join(" && ");
}

function buildSanitizedHistory(
  msgs: AiChatMessage[],
): { role: "user" | "assistant"; content: string }[] {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of msgs) {
    if (m.error) continue;
    const text = m.content.trim();
    if (!text) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) {
      last.content = `${last.content}\n\n${text}`;
    } else {
      out.push({ role: m.role, content: text });
    }
  }
  return out;
}

const CommandCard: React.FC<{
  command: string;
  lang: string;
  isShell: boolean;
  isTopology?: boolean;
  language: AppLanguage;
  explainDisabled: boolean;
  onExplain: (cmd: string) => void;
}> = ({
  command,
  lang,
  isShell,
  isTopology = false,
  language,
  explainDisabled,
  onExplain,
}) => {
  const t = getI18n(language);
  const [copied, setCopied] = useState(false);
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);
  const [cmdOutput, setCmdOutput] = useState<string | null>(null);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleInsert = async () => {
    setStatusMsg(null);
    const single = toSingleLineRunnable(command);
    if (!single) {
      setStatusMsg({
        text:
          language === "vi"
            ? "Không có lệnh thực thi nào (chỉ chứa dòng trống hoặc comment #)."
            : "No runnable command found (only comments or blank lines).",
        isError: true,
      });
      return;
    }
    try {
      await invoke("stage_command_from_ui", {
        paneId: null,
        command: single,
        explanation: "Inserted from AI Sidebar",
      });
      setStatusMsg({ text: t.aiCommandStagedToast });
      setTimeout(() => setStatusMsg(null), 2500);
    } catch (err) {
      setStatusMsg({ text: String(err), isError: true });
    }
  };

  const handleRun = async () => {
    if (running) return;
    setStatusMsg(null);
    setCmdOutput(null);
    setRunning(true);
    try {
      const res = await invoke<string>("run_command_from_ui", {
        hostId: null,
        command: command.trim(),
        reason: "User clicked Run on AI Sidebar command card",
      });
      const clean = sanitizeCommandOutput(res);
      if (
        clean.startsWith("Execution denied") ||
        clean.startsWith("User chose to stage")
      ) {
        setStatusMsg({ text: clean });
      } else {
        setCmdOutput(clean || "(no output)");
      }
    } catch (err) {
      setStatusMsg({ text: String(err), isError: true });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="relative my-1.5 rounded-xl border border-border hover:border-primary/40 transition-colors bg-background/90 overflow-hidden">
      {running && (
        <div className="absolute top-0 left-0 right-0 h-[2px] ai-stream-beam pointer-events-none" />
      )}
      <div className="px-2.5 py-1 border-b border-border/70 bg-secondary/50 flex items-center justify-between gap-2 text-[10px]">
        <span className="font-mono text-muted-foreground uppercase">
          {lang || (isShell ? "shell" : "code")}
        </span>
        <div className="flex items-center gap-1 flex-wrap justify-end">
          <button
            type="button"
            onClick={handleCopy}
            className="px-1.5 py-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span>{t.aiCopiedBtn}</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>{t.aiCopyBtn}</span>
              </>
            )}
          </button>
          {isShell && !isTopology && (
            <>
              <button
                type="button"
                onClick={handleInsert}
                className="px-1.5 py-0.5 rounded hover:bg-accent text-foreground inline-flex items-center gap-1 cursor-pointer"
              >
                <CornerDownLeft className="w-3 h-3" />
                <span>{t.aiInsertBtn}</span>
              </button>
              <button
                type="button"
                disabled={running}
                onClick={handleRun}
                className="px-1.5 py-0.5 rounded bg-primary/15 text-primary border border-primary/30 hover:bg-primary/25 inline-flex items-center gap-1 font-semibold cursor-pointer disabled:opacity-50"
              >
                {running ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>{t.aiRunningLabel}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" />
                    <span>{t.aiApproveRun}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={explainDisabled}
                onClick={() => onExplain(command)}
                className="px-1.5 py-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <HelpCircle className="w-3 h-3" />
                <span>{t.aiExplainBtn}</span>
              </button>
            </>
          )}
        </div>
      </div>
      <pre className="p-2.5 text-[11px] font-mono text-foreground overflow-x-auto whitespace-pre-wrap break-all select-text">
        {command}
      </pre>
      {statusMsg && (
        <div
          className={`px-2.5 py-1 border-t border-border/60 text-[10px] ${
            statusMsg.isError
              ? "text-rose-300 bg-rose-500/10"
              : "text-amber-300 bg-amber-500/10"
          }`}
        >
          {statusMsg.text}
        </div>
      )}
      {cmdOutput !== null && (
        <div className="border-t border-border/70 bg-secondary/75 ai-msg-enter">
          <div className="px-2.5 py-1 text-[10px] text-muted-foreground border-b border-border/40 flex items-center justify-between">
            <span>{t.aiCommandOutputLabel}</span>
            <button
              type="button"
              onClick={() => setCmdOutput(null)}
              className="hover:text-foreground cursor-pointer"
            >
              ×
            </button>
          </div>
          <pre className="p-2.5 text-[10px] font-mono text-foreground max-h-48 overflow-auto whitespace-pre-wrap break-all select-text">
            {cmdOutput}
          </pre>
        </div>
      )}
    </div>
  );
};

const ToolCallPill: React.FC<{ tool: AiToolCallTrace }> = ({ tool }) => {
  const isRunning =
    tool.status === "running" ||
    tool.status === "pending" ||
    tool.status === "in_progress";
  const isErr = tool.status === "error" || tool.status === "failed";
  return (
    <div
      className={`px-2 py-1 rounded-lg border text-[10px] font-mono flex items-center gap-1.5 transition-all ai-msg-enter ${
        isErr
          ? "bg-rose-500/10 border-rose-500/35 text-rose-300"
          : isRunning
            ? "bg-primary/10 border-primary/35 text-primary ai-shimmer"
            : "bg-secondary/70 border-border/70 text-muted-foreground"
      }`}
    >
      {isRunning ? (
        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
      ) : isErr ? (
        <AlertTriangle className="w-3 h-3 shrink-0" />
      ) : (
        <Wrench className="w-3 h-3 shrink-0" />
      )}
      <span className="font-semibold truncate">{tool.title || tool.name}</span>
      {tool.summary && (
        <span className="truncate opacity-80">· {tool.summary}</span>
      )}
    </div>
  );
};

export const AiSidebarView: React.FC<AiSidebarViewProps> = ({
  scopeKey,
  openPaneIds,
  paneBadge,
  appSettings,
  language,
  activeContext,
  pendingPrompt,
  onConsumePendingPrompt,
  onStreamingChange,
}) => {
  const t = getI18n(language);
  const isTopology = activeContext.workspaceScope === "topology";
  const [threadsByScope, setThreadsByScope] = useState<
    Record<string, PaneChatThread>
  >({});
  const threadsRef = useRef<Record<string, PaneChatThread>>({});
  threadsRef.current = threadsByScope;

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const updateThread = (
    key: string,
    updater: (prev: PaneChatThread) => PaneChatThread,
  ) => {
    setThreadsByScope((prev) => {
      const existing = prev[key] ?? {
        sessionId: createId("sidebar"),
        messages: [],
        input: "",
        streaming: false,
      };
      const updated = updater(existing);
      const next = { ...prev, [key]: updated };
      threadsRef.current = next;
      return next;
    });
  };

  const currentThread = threadsByScope[scopeKey] ?? EMPTY_THREAD;
  const messages = currentThread.messages;
  const input = currentThread.input;
  const streaming = currentThread.streaming;

  useEffect(() => {
    onStreamingChange?.(streaming);
    return () => {
      onStreamingChange?.(false);
    };
  }, [streaming, onStreamingChange]);

  // Prune threads for closed panes/tabs and clean up their backend sessions
  useEffect(() => {
    const openSet = new Set(openPaneIds);
    const closedKeys: string[] = [];
    for (const [k, th] of Object.entries(threadsRef.current)) {
      if (
        k !== "docker" &&
        !k.startsWith("docker:") &&
        !k.startsWith("topology:") &&
        k !== "default" &&
        !openSet.has(k)
      ) {
        closedKeys.push(k);
        if (th.sessionId) {
          invoke("ai_sidebar_reset_session", {
            sessionId: th.sessionId,
          }).catch(() => undefined);
        }
      }
    }
    if (closedKeys.length === 0) return;
    setThreadsByScope((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const k of closedKeys) {
        if (k in next) {
          delete next[k];
          changed = true;
        }
      }
      if (!changed) return prev;
      threadsRef.current = next;
      return next;
    });
  }, [openPaneIds]);

  // Clean up all active ACP child processes / MCP handles when Sidebar view truly unmounts
  useEffect(() => {
    return () => {
      for (const th of Object.values(threadsRef.current)) {
        if (th.sessionId) {
          invoke("ai_sidebar_reset_session", {
            sessionId: th.sessionId,
          }).catch(() => undefined);
        }
      }
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [scopeKey, messages, streaming]);

  useEffect(() => {
    if (!pendingPrompt) return;
    const targetScope = scopeKey;
    updateThread(targetScope, (prev) => ({
      ...prev,
      input: prev.input.trim()
        ? `${prev.input.trimEnd()}\n${pendingPrompt.text}`
        : pendingPrompt.text,
    }));
    onConsumePendingPrompt();
    setTimeout(() => textareaRef.current?.focus(), 20);
  }, [pendingPrompt, scopeKey, onConsumePendingPrompt]);

  const sendMessage = async (textOverride?: string) => {
    const targetScope = scopeKey;
    const existing = threadsRef.current[targetScope];
    const promptText = (textOverride ?? existing?.input ?? "").trim();
    if (!promptText || existing?.streaming) return;

    const targetSessionId = existing?.sessionId || createId("sidebar");
    const userMsg: AiChatMessage = {
      id: createId("u"),
      role: "user",
      content: promptText,
    };
    const assistantId = createId("a");
    const assistantMsg: AiChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      toolCalls: [],
    };

    const nextHistory = buildSanitizedHistory([
      ...(existing?.messages ?? []),
      userMsg,
    ]);

    updateThread(targetScope, (prev) => ({
      ...prev,
      sessionId: targetSessionId,
      messages: [...prev.messages, userMsg, assistantMsg],
      input: textOverride ? prev.input : "",
      streaming: true,
    }));

    const onEvent = new Channel<AiSidebarEvent>();
    onEvent.onmessage = (ev) => {
      if (ev.kind === "textDelta") {
        updateThread(targetScope, (prev) => ({
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === assistantId ? { ...m, content: m.content + ev.text } : m,
          ),
        }));
      } else if (ev.kind === "thoughtDelta") {
        updateThread(targetScope, (prev) => ({
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === assistantId
              ? { ...m, thought: (m.thought ?? "") + ev.text }
              : m,
          ),
        }));
      } else if (ev.kind === "toolCall") {
        updateThread(targetScope, (prev) => ({
          ...prev,
          messages: prev.messages.map((m) => {
            if (m.id !== assistantId) return m;
            const list = [...(m.toolCalls ?? [])];
            const idx = list.findIndex((x) => x.id === ev.id);
            const trace: AiToolCallTrace = {
              id: ev.id,
              name: ev.name,
              title: ev.title,
              status: ev.status,
              summary: ev.summary,
            };
            if (idx >= 0) {
              list[idx] = trace;
            } else {
              list.push(trace);
            }
            return { ...m, toolCalls: list };
          }),
        }));
      } else if (ev.kind === "error") {
        updateThread(targetScope, (prev) => ({
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  error: true,
                  content: m.content
                    ? `${m.content}\n\n${ev.message}`
                    : ev.message,
                }
              : m,
          ),
        }));
      }
    };

    try {
      await invoke("ai_sidebar_send_message", {
        sessionId: targetSessionId,
        backend: appSettings.aiSidebarBackend,
        llmConfig:
          appSettings.aiSidebarBackend === "llm"
            ? {
                provider: appSettings.aiLlmProvider,
                baseUrl: appSettings.aiLlmBaseUrl,
                model: appSettings.aiLlmModel,
                apiKeyProviderId: appSettings.aiLlmProvider,
              }
            : null,
        acpRuntime:
          appSettings.aiSidebarBackend === "acp"
            ? appSettings.aiAcpRuntime
            : null,
        history: nextHistory,
        prompt: promptText,
        onEvent,
      });
    } catch (err) {
      updateThread(targetScope, (prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === assistantId
            ? { ...m, error: true, content: String(err) }
            : m,
        ),
      }));
    } finally {
      updateThread(targetScope, (prev) => ({
        ...prev,
        streaming: false,
      }));
    }
  };

  const handleStop = () => {
    if (!currentThread.sessionId) return;
    invoke("ai_sidebar_cancel", { sessionId: currentThread.sessionId }).catch(
      () => undefined,
    );
  };

  const handleClear = () => {
    const prevSessionId = currentThread.sessionId;
    if (prevSessionId) {
      invoke("ai_sidebar_reset_session", { sessionId: prevSessionId }).catch(
        () => undefined,
      );
    }
    updateThread(scopeKey, (prev) => ({
      ...prev,
      sessionId: createId("sidebar"),
      messages: [],
      streaming: false,
    }));
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Message List */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3 select-text"
      >
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center gap-4 px-3 py-6 ai-msg-enter">
            {/* Ambient glowing AI orb */}
            <div className="relative flex items-center justify-center">
              <div className="absolute w-16 h-16 rounded-full border border-primary/35 ai-orb-ring pointer-events-none" />
              <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/40 flex items-center justify-center ai-orb-breathe">
                <Sparkles className="w-6 h-6 text-primary" />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-secondary/80 border border-border/80 text-[10px] font-mono text-foreground">
                {isTopology ? (
                  <>
                    <Network className="w-2.5 h-2.5 text-violet-400" />
                    <span>
                      {activeContext.topologyContext?.activeDiagram?.name ||
                        t.topoAiNoDiagram}
                    </span>
                  </>
                ) : (
                  <>
                    <Lock className="w-2.5 h-2.5 text-primary" />
                    <span>
                      {paneBadge ? `${paneBadge} · ` : ""}
                      {activeContext.hostLabel || "Local"}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed max-w-[260px] mx-auto">
                {isTopology
                  ? t.topoAiScopeNotice
                  : language === "vi"
                    ? "Cô lập theo đúng pane đang mở. Mọi lệnh chạy trên server đều qua cổng duyệt của SSH Box."
                    : "Scoped to the active pane only. Every remote command goes through SSH Box's Approval Gate."}
              </p>
            </div>

            {/* Interactive starter cards */}
            <div className="w-full max-w-[300px] space-y-2 text-left">
              {(isTopology
                ? [
                    {
                      icon: <Network className="w-3.5 h-3.5 text-violet-400" />,
                      title: t.topoAiStarterBuildTitle,
                      desc: t.topoAiStarterBuildDesc,
                      prompt:
                        "Please call list_topology_inventory and get_topology_auto_routes, then call propose_topology_patch to build a clean clustered topology grouped by folder/tags with configured jump/port-forward links.",
                    },
                    {
                      icon: <StickyNote className="w-3.5 h-3.5 text-amber-400" />,
                      title: t.topoAiStarterNotesTitle,
                      desc: t.topoAiStarterNotesDesc,
                      prompt:
                        "Please call get_topology_context and list_topology_inventory (with notes), analyze the redacted host notes carefully, and propose connections via propose_topology_patch. Explain any assumptions.",
                    },
                    {
                      icon: <Sparkles className="w-3.5 h-3.5 text-emerald-400" />,
                      title: t.topoAiStarterFrontTitle,
                      desc: t.topoAiStarterFrontDesc,
                      prompt:
                        "Please call get_topology_context and propose adding an Internet and Load Balancer node in front of the main web/app nodes connected with HTTPS arrows.",
                    },
                    {
                      icon: <LayoutGrid className="w-3.5 h-3.5 text-sky-400" />,
                      title: t.topoAiStarterLayoutTitle,
                      desc: t.topoAiStarterLayoutDesc,
                      prompt:
                        "Please call get_topology_context and propose auto_arrange with layered left-to-right layout so the diagram looks tidy.",
                    },
                  ]
                : [
                    {
                      icon: <TerminalIcon className="w-3.5 h-3.5 text-primary" />,
                      title:
                        language === "vi"
                          ? "Phân tích lỗi terminal"
                          : "Explain terminal error",
                      desc:
                        language === "vi"
                          ? "Đọc log gần nhất của pane này"
                          : "Inspect recent output from this pane",
                      prompt:
                        "Please call read_terminal_tail on the active pane and explain any recent errors or warnings.",
                    },
                    {
                      icon: <Activity className="w-3.5 h-3.5 text-emerald-400" />,
                      title:
                        language === "vi"
                          ? "Kiểm tra sức khỏe server"
                          : "Check server health",
                      desc:
                        language === "vi"
                          ? "CPU, RAM, ổ đĩa & container"
                          : "CPU, RAM, disk & Docker summary",
                      prompt:
                        "Please call get_host_diagnostics (include_docker: true) and summarize the server health.",
                    },
                    {
                      icon: <Container className="w-3.5 h-3.5 text-sky-400" />,
                      title:
                        language === "vi"
                          ? "Chẩn đoán Docker logs"
                          : "Diagnose Docker logs",
                      desc: activeContext.activeContainerName
                        ? activeContext.activeContainerName
                        : language === "vi"
                          ? "Liệt kê container & tìm lỗi"
                          : "Inspect containers and errors",
                      prompt: activeContext.activeContainerName
                        ? `Please call read_docker_logs for container "${activeContext.activeContainerName}" (${activeContext.activeContainerId}) and diagnose any issues.`
                        : "Please call get_host_diagnostics with include_docker: true to list running containers so we can inspect logs.",
                    },
                  ]
              ).map((card) => (
                <button
                  key={card.title}
                  type="button"
                  onClick={() => sendMessage(card.prompt)}
                  className="w-full rounded-xl border border-border/80 bg-card/70 hover:bg-accent/50 hover:border-primary/40 hover:-translate-y-0.5 active:scale-[0.985] transition-all px-3 py-2.5 flex items-center gap-2.5 cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-background border border-border/70 flex items-center justify-center shrink-0 group-hover:border-primary/35 transition-colors">
                    {card.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-foreground truncate">
                      {card.title}
                    </div>
                    <div className="text-[10px] text-muted-foreground truncate">
                      {card.desc}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, msgIdx) => {
          const isLastStreamingAssistant =
            streaming &&
            msg.role === "assistant" &&
            msgIdx === messages.length - 1;
          return (
          <div
            key={msg.id}
            className={`flex flex-col gap-1.5 ai-msg-enter ${
              msg.role === "user" ? "items-end" : "items-start"
            }`}
          >
            {msg.role === "user" ? (
              <div className="max-w-[90%] rounded-2xl rounded-br-sm bg-primary/15 border border-primary/30 px-3 py-2 text-xs text-foreground whitespace-pre-wrap break-words shadow-xs">
                {msg.content}
              </div>
            ) : (
              <div className="w-full space-y-1.5">
                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <div className="flex flex-col gap-1">
                    {msg.toolCalls.map((tc) => (
                      <ToolCallPill key={tc.id} tool={tc} />
                    ))}
                  </div>
                )}
                {msg.thought && (
                  <details className="rounded-xl border border-border/60 bg-secondary/35 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                    <summary className="cursor-pointer select-none font-medium">
                      {t.aiThoughtLabel}
                    </summary>
                    <div className="mt-1 whitespace-pre-wrap break-words text-[10px] opacity-85">
                      {msg.thought}
                    </div>
                  </details>
                )}
                {msg.content ? (
                  <div
                    className={`rounded-2xl border px-3 py-2 text-xs leading-relaxed break-words ${
                      msg.error
                        ? "bg-rose-500/10 border-rose-500/35 text-rose-200"
                        : "bg-card border-border/80 text-foreground"
                    }`}
                  >
                    {(() => {
                      const blocks = parseMarkdownBlocks(msg.content);
                      return blocks.map((blk, i) =>
                        blk.kind === "code" ? (
                          <CommandCard
                            key={i}
                            command={blk.content}
                            lang={blk.lang}
                            isShell={blk.isShell}
                            isTopology={isTopology}
                            language={language}
                            explainDisabled={streaming}
                            onExplain={(cmd) =>
                              sendMessage(
                                `Explain this command concisely (flags, purpose, risks): \`${cmd}\``,
                              )
                            }
                          />
                        ) : (
                          <div
                            key={i}
                            className="whitespace-pre-wrap py-0.5 select-text"
                          >
                            {blk.content}
                            {isLastStreamingAssistant &&
                              i === blocks.length - 1 && (
                                <span
                                  aria-hidden="true"
                                  className="ai-cursor-blink"
                                />
                              )}
                          </div>
                        ),
                      );
                    })()}
                  </div>
                ) : (
                  streaming && (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-border/60 bg-card/70 px-3 py-2 text-[11px] text-muted-foreground ai-shimmer">
                      <span className="ai-dot-wave inline-flex items-center gap-1">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span>{t.aiThoughtLabel}…</span>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
          );
        })}
      </div>

      {/* Quick Context Actions */}
      <div className="px-3 pt-2 pb-1 border-t border-border/60 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {isTopology ? (
          <>
            <button
              type="button"
              disabled={streaming}
              onClick={() =>
                sendMessage(
                  "Please call list_topology_inventory and get_topology_auto_routes, then call propose_topology_patch to build a clean clustered topology grouped by folder/tags with configured jump/port-forward links.",
                )
              }
              className="px-2 py-1 rounded-lg bg-secondary/70 border border-border text-[10px] font-medium text-foreground hover:bg-accent cursor-pointer shrink-0 disabled:opacity-50"
            >
              {t.topoAiQuickBuild}
            </button>
            <button
              type="button"
              disabled={streaming}
              onClick={() =>
                sendMessage(
                  "Please call get_topology_context and list_topology_inventory (with notes), analyze redacted host notes, and propose inferred connections via propose_topology_patch.",
                )
              }
              className="px-2 py-1 rounded-lg bg-secondary/70 border border-border text-[10px] font-medium text-foreground hover:bg-accent cursor-pointer shrink-0 disabled:opacity-50"
            >
              {t.topoAiQuickNotes}
            </button>
            <button
              type="button"
              disabled={streaming}
              onClick={() =>
                sendMessage(
                  "Please call get_topology_context and propose adding an Internet and Load Balancer node in front of the main web/app nodes connected with HTTPS arrows.",
                )
              }
              className="px-2 py-1 rounded-lg bg-secondary/70 border border-border text-[10px] font-medium text-foreground hover:bg-accent cursor-pointer shrink-0 disabled:opacity-50"
            >
              {t.topoAiQuickFront}
            </button>
            <button
              type="button"
              disabled={streaming}
              onClick={() =>
                sendMessage(
                  "Please call get_topology_context and propose auto_arrange with layered left-to-right layout so the diagram is clean and readable.",
                )
              }
              className="px-2 py-1 rounded-lg bg-secondary/70 border border-border text-[10px] font-medium text-foreground hover:bg-accent cursor-pointer shrink-0 disabled:opacity-50"
            >
              {t.topoAiQuickLayout}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={streaming}
              onClick={() =>
                sendMessage(
                  "Please call read_terminal_tail on the active pane and explain any recent errors or warnings.",
                )
              }
              className="px-2 py-1 rounded-lg bg-secondary/70 border border-border text-[10px] font-medium text-foreground hover:bg-accent cursor-pointer shrink-0 disabled:opacity-50"
            >
              {t.aiQuickTail}
            </button>
            <button
              type="button"
              disabled={streaming}
              onClick={() =>
                sendMessage(
                  "Please call get_host_diagnostics (include_docker: true) and summarize the server health.",
                )
              }
              className="px-2 py-1 rounded-lg bg-secondary/70 border border-border text-[10px] font-medium text-foreground hover:bg-accent cursor-pointer shrink-0 disabled:opacity-50"
            >
              {t.aiQuickDiag}
            </button>
            <button
              type="button"
              disabled={streaming}
              onClick={() =>
                sendMessage(
                  activeContext.activeContainerName
                    ? `Please call read_docker_logs for container "${activeContext.activeContainerName}" (${activeContext.activeContainerId}) and diagnose any issues.`
                    : "Please call get_host_diagnostics with include_docker: true to list running containers so we can inspect logs.",
                )
              }
              className="px-2 py-1 rounded-lg bg-secondary/70 border border-border text-[10px] font-medium text-foreground hover:bg-accent cursor-pointer shrink-0 disabled:opacity-50"
            >
              {t.aiQuickDocker}
            </button>
            <button
              type="button"
              disabled={streaming}
              onClick={() =>
                sendMessage(
                  "Please call inspect_vps_security on the active SSH host and highlight any risky SSH or firewall settings. Do not modify anything without calling check_vps_change_safety first.",
                )
              }
              className="px-2 py-1 rounded-lg bg-secondary/70 border border-border text-[10px] font-medium text-foreground hover:bg-accent cursor-pointer shrink-0 disabled:opacity-50"
            >
              {t.aiQuickVpsAudit}
            </button>
          </>
        )}
      </div>

      {/* Composer */}
      <div className="p-2.5 pt-1 shrink-0">
        <div
          className={`rounded-xl border border-border bg-background p-2 flex flex-col gap-1.5 ai-composer-glow ${
            streaming ? "ai-composer-glow-active" : ""
          }`}
        >
          <textarea
            ref={textareaRef}
            rows={2}
            value={input}
            onChange={(e) => {
              const val = e.target.value;
              updateThread(scopeKey, (prev) => ({ ...prev, input: val }));
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder={t.aiPlaceholder}
            className="w-full resize-none bg-transparent px-1 py-0.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleClear}
              title={t.aiClearChat}
              className="h-6 px-2 rounded-lg text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
            >
              <Trash2 className="w-3 h-3" />
              <span>{t.aiClearChat}</span>
            </button>
            {streaming ? (
              <button
                type="button"
                onClick={handleStop}
                className="h-7 px-3 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-rose-500/30 active:scale-95 transition-transform"
              >
                <Square className="w-3 h-3" />
                <span>{t.aiStop}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!input.trim()}
                onClick={() => sendMessage()}
                className="h-7 px-3 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:opacity-90 active:scale-95 transition-all disabled:opacity-40"
              >
                <Send className="w-3 h-3" />
                <span>{t.aiSend}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
