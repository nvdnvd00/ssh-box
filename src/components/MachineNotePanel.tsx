import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  Check,
  CheckSquare,
  Code,
  Copy,
  Edit3,
  Eye,
  FileCode2,
  Heading2,
  StickyNote,
  Terminal,
  X,
} from "lucide-react";
import type { HostEntry } from "../types";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import {
  hasNoteContent,
  parseInlineTokens,
  parseMarkdownBlocks,
  toggleMarkdownTaskAtLine,
} from "../utils/markdownNote";

export interface MachineNotePanelProps {
  host: HostEntry | null;
  language: AppLanguage;
  onSaveNote: (hostId: string, note: string) => Promise<void>;
  onPasteToTerminal?: (code: string) => void;
  onClose?: () => void;
  emptyReason?: "noHost" | "unsavedHost";
}

type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

const AUTOSAVE_DELAY_MS = 600;

function formatUpdatedAt(unixSec: number | undefined, lang: AppLanguage): string {
  if (!unixSec || unixSec <= 0) return "";
  try {
    const d = new Date(unixSec * 1000);
    return new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return "";
  }
}

const InlineMarkdown: React.FC<{ text: string }> = ({ text }) => {
  const tokens = useMemo(() => parseInlineTokens(text), [text]);
  return (
    <>
      {tokens.map((tok, idx) => {
        switch (tok.type) {
          case "bold":
            return (
              <strong key={idx} className="font-semibold text-foreground">
                {tok.value}
              </strong>
            );
          case "italic":
            return (
              <em key={idx} className="italic">
                {tok.value}
              </em>
            );
          case "strike":
            return (
              <del key={idx} className="line-through text-muted-foreground">
                {tok.value}
              </del>
            );
          case "code":
            return (
              <code
                key={idx}
                className="px-1.5 py-0.5 rounded-md bg-secondary text-foreground font-mono text-[11px] border border-border/70"
              >
                {tok.value}
              </code>
            );
          case "link":
            return (
              <a
                key={idx}
                href={tok.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2 hover:opacity-85 break-all"
              >
                {tok.label}
              </a>
            );
          case "text":
          default:
            return <React.Fragment key={idx}>{tok.value}</React.Fragment>;
        }
      })}
    </>
  );
};

const CodeBlockView: React.FC<{
  lang: string;
  code: string;
  copyLabel: string;
  copiedLabel: string;
  pasteLabel: string;
  onPasteToTerminal?: (code: string) => void;
}> = ({ lang, code, copyLabel, copiedLabel, pasteLabel, onPasteToTerminal }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in restricted webviews.
    }
  };

  return (
    <div className="rounded-xl border border-border bg-input/90 overflow-hidden my-2">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border/70 bg-secondary/50">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground truncate">
          {lang || "text"}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {onPasteToTerminal && (
            <button
              type="button"
              onClick={() => onPasteToTerminal(code)}
              title={pasteLabel}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-primary/12 text-primary border border-primary/25 hover:bg-primary/20 cursor-pointer transition-colors"
            >
              <Terminal className="w-3 h-3" />
              <span>{pasteLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            title={copied ? copiedLabel : copyLabel}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-secondary text-muted-foreground hover:text-foreground border border-border/70 cursor-pointer transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span className="text-emerald-400">{copiedLabel}</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>{copyLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="p-3 overflow-x-auto text-[11px] font-mono leading-relaxed text-foreground whitespace-pre">
        {code}
      </pre>
    </div>
  );
};

export const MachineNotePanel: React.FC<MachineNotePanelProps> = ({
  host,
  language,
  onSaveNote,
  onPasteToTerminal,
  onClose,
  emptyReason = "noHost",
}) => {
  const t = getI18n(language);
  const hostId = host?.id ?? null;
  const hostNote = host?.note ?? "";

  const [draft, setDraft] = useState<string>(hostNote);
  const [mode, setMode] = useState<"edit" | "preview">(
    hasNoteContent(hostNote) ? "preview" : "edit",
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onSaveNoteRef = useRef(onSaveNote);
  const latestHostIdRef = useRef<string | null>(hostId);
  const latestDraftRef = useRef<string>(draft);
  const dirtyRef = useRef(false);
  const prevHostIdRef = useRef<string | null>(hostId);

  onSaveNoteRef.current = onSaveNote;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const flushSave = useCallback(
    async (targetHostId: string | null, targetDraft: string) => {
      clearTimer();
      if (!targetHostId) return;
      dirtyRef.current = false;
      const isCurrentHost =
        mountedRef.current && latestHostIdRef.current === targetHostId;
      if (isCurrentHost) {
        setSaveStatus("saving");
        setSaveError(null);
      }
      try {
        await onSaveNoteRef.current(targetHostId, targetDraft);
        if (
          mountedRef.current &&
          latestHostIdRef.current === targetHostId &&
          !dirtyRef.current
        ) {
          setSaveStatus("saved");
        }
      } catch (err) {
        if (mountedRef.current && latestHostIdRef.current === targetHostId) {
          dirtyRef.current = true;
          setSaveStatus("error");
          setSaveError(String(err));
        }
      }
    },
    [clearTimer],
  );

  // Track unmount and flush any pending edit for the current host.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
      if (dirtyRef.current && latestHostIdRef.current) {
        const idToSave = latestHostIdRef.current;
        const draftToSave = latestDraftRef.current;
        dirtyRef.current = false;
        void onSaveNoteRef.current(idToSave, draftToSave);
      }
    };
  }, [clearTimer]);

  // Handle switching between hosts: flush previous host's edits before resetting draft.
  useEffect(() => {
    const prevId = prevHostIdRef.current;
    if (prevId !== hostId) {
      if (dirtyRef.current && prevId) {
        const draftToFlush = latestDraftRef.current;
        dirtyRef.current = false;
        clearTimer();
        void onSaveNoteRef.current(prevId, draftToFlush);
      } else {
        clearTimer();
        dirtyRef.current = false;
      }
      prevHostIdRef.current = hostId;
      latestHostIdRef.current = hostId;
      latestDraftRef.current = hostNote;
      setDraft(hostNote);
      setMode(hasNoteContent(hostNote) ? "preview" : "edit");
      setSaveStatus("idle");
      setSaveError(null);
    } else if (!dirtyRef.current && hostNote !== latestDraftRef.current) {
      // External refresh when user is not actively editing.
      latestDraftRef.current = hostNote;
      setDraft(hostNote);
    }
  }, [hostId, hostNote, clearTimer]);

  const scheduleSave = useCallback(
    (nextDraft: string) => {
      if (!hostId) return;
      latestDraftRef.current = nextDraft;
      dirtyRef.current = true;
      setSaveStatus("dirty");
      setSaveError(null);
      clearTimer();
      const targetId = hostId;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (dirtyRef.current && latestHostIdRef.current === targetId) {
          void flushSave(targetId, latestDraftRef.current);
        }
      }, AUTOSAVE_DELAY_MS);
    },
    [hostId, clearTimer, flushSave],
  );

  const handleDraftChange = (next: string) => {
    setDraft(next);
    scheduleSave(next);
  };

  const handleToggleCheckbox = (lineIndex: number) => {
    if (!hostId) return;
    const next = toggleMarkdownTaskAtLine(draft, lineIndex);
    if (next === draft) return;
    setDraft(next);
    latestDraftRef.current = next;
    void flushSave(hostId, next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (hostId && dirtyRef.current) {
        void flushSave(hostId, latestDraftRef.current);
      }
    }
  };

  const handleClose = () => {
    if (dirtyRef.current && hostId) {
      void flushSave(hostId, latestDraftRef.current);
    }
    onClose?.();
  };

  const applyWrap = (
    prefix: string,
    suffix: string,
    placeholder: string,
  ) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = draft.slice(start, end);
    const inner = selected || placeholder;
    const next = `${draft.slice(0, start)}${prefix}${inner}${suffix}${draft.slice(end)}`;
    handleDraftChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      const cursorEnd = cursorStart + inner.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const applyLinePrefix = (linePrefix: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const lineStart = draft.lastIndexOf("\n", start - 1) + 1;
    const next = `${draft.slice(0, lineStart)}${linePrefix}${draft.slice(lineStart)}`;
    handleDraftChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + linePrefix.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const blocks = useMemo(() => parseMarkdownBlocks(draft), [draft]);
  const formattedUpdatedAt = formatUpdatedAt(host?.noteUpdatedAt, language);

  if (!host) {
    return (
      <div className="flex flex-col h-full bg-card text-foreground">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <StickyNote className="w-4 h-4 text-primary shrink-0" />
            <h3 className="text-sm font-semibold truncate">{t.machineNoteTitle}</h3>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2">
          <div className="w-10 h-10 rounded-xl bg-secondary border border-border flex items-center justify-center text-muted-foreground">
            <StickyNote className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-foreground">
            {emptyReason === "unsavedHost"
              ? t.machineNoteUnsavedHostTitle
              : t.machineNoteEmptyTitle}
          </p>
          <p className="text-xs text-muted-foreground max-w-xs leading-relaxed">
            {emptyReason === "unsavedHost"
              ? t.machineNoteUnsavedHostDesc
              : t.machineNoteEmptyDesc}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      onKeyDown={handleKeyDown}
      className="flex flex-col h-full bg-card text-foreground min-h-0"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-primary/12 text-primary shrink-0">
            <StickyNote className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground truncate">
              {host.alias || host.hostname}
            </div>
            <div className="text-[11px] text-muted-foreground font-mono truncate">
              {host.user}@{host.hostname}:{host.port}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-secondary border border-border/80">
            <button
              type="button"
              onClick={() => setMode("edit")}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                mode === "edit"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Edit3 className="w-3 h-3" />
              <span>{t.machineNoteEdit}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (dirtyRef.current && hostId) {
                  void flushSave(hostId, latestDraftRef.current);
                }
                setMode("preview");
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                mode === "preview"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>{t.machineNotePreview}</span>
            </button>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Edit toolbar */}
      {mode === "edit" && (
        <div className="px-3 py-1.5 border-b border-border/70 bg-secondary/30 flex items-center gap-1 shrink-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => applyLinePrefix("## ")}
            title={t.machineNoteToolbarHeading}
            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
          >
            <Heading2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyWrap("**", "**", "bold")}
            title={t.machineNoteToolbarBold}
            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyWrap("`", "`", "cmd")}
            title={t.machineNoteToolbarCode}
            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
          >
            <Code className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyWrap("```bash\n", "\n```", "systemctl status nginx")}
            title={t.machineNoteToolbarCodeBlock}
            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
          >
            <FileCode2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyLinePrefix("- [ ] ")}
            title={t.machineNoteToolbarChecklist}
            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
          >
            <CheckSquare className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 flex flex-col">
        {mode === "edit" ? (
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            placeholder={t.machineNotePlaceholder}
            spellCheck={false}
            className="flex-1 w-full resize-none bg-input/60 p-4 text-xs font-mono leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus:outline-none overflow-y-auto"
          />
        ) : (
          <div className="flex-1 overflow-y-auto p-4 text-xs leading-relaxed space-y-2.5">
            {!hasNoteContent(draft) ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-2 py-10">
                <div className="w-10 h-10 rounded-xl bg-secondary border border-border flex items-center justify-center text-muted-foreground">
                  <StickyNote className="w-5 h-5" />
                </div>
                <p className="text-sm font-medium text-foreground">
                  {t.machineNoteEmptyTitle}
                </p>
                <p className="text-xs text-muted-foreground max-w-xs">
                  {t.machineNoteEmptyDesc}
                </p>
                <button
                  type="button"
                  onClick={() => setMode("edit")}
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer transition-all"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{t.machineNoteEdit}</span>
                </button>
              </div>
            ) : (
              blocks.map((block, bIdx) => {
                switch (block.type) {
                  case "heading":
                    if (block.level === 1) {
                      return (
                        <h1
                          key={bIdx}
                          className="text-base font-bold text-foreground pb-1 border-b border-border/70 mt-2 first:mt-0"
                        >
                          <InlineMarkdown text={block.text} />
                        </h1>
                      );
                    }
                    if (block.level === 2) {
                      return (
                        <h2
                          key={bIdx}
                          className="text-sm font-semibold text-foreground mt-3 first:mt-0"
                        >
                          <InlineMarkdown text={block.text} />
                        </h2>
                      );
                    }
                    return (
                      <h3
                        key={bIdx}
                        className="text-xs font-semibold text-foreground/90 uppercase tracking-wide mt-2.5 first:mt-0"
                      >
                        <InlineMarkdown text={block.text} />
                      </h3>
                    );
                  case "code":
                    return (
                      <CodeBlockView
                        key={bIdx}
                        lang={block.lang}
                        code={block.code}
                        copyLabel={t.machineNoteCopyCode}
                        copiedLabel={t.machineNoteCopied}
                        pasteLabel={t.machineNotePasteTerminal}
                        onPasteToTerminal={onPasteToTerminal}
                      />
                    );
                  case "blockquote":
                    return (
                      <blockquote
                        key={bIdx}
                        className="border-l-2 border-primary/60 pl-3 py-1 bg-secondary/40 rounded-r-lg text-muted-foreground space-y-1"
                      >
                        {block.lines.map((line, lIdx) => (
                          <p key={lIdx}>
                            <InlineMarkdown text={line} />
                          </p>
                        ))}
                      </blockquote>
                    );
                  case "hr":
                    return <hr key={bIdx} className="border-border my-3" />;
                  case "table":
                    return (
                      <div
                        key={bIdx}
                        className="overflow-x-auto rounded-xl border border-border my-2"
                      >
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-secondary/70 border-b border-border">
                            <tr>
                              {block.headers.map((h, hIdx) => (
                                <th
                                  key={hIdx}
                                  className="px-2.5 py-1.5 font-semibold text-foreground whitespace-nowrap"
                                >
                                  <InlineMarkdown text={h} />
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {block.rows.map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className="border-b last:border-b-0 border-border/60"
                              >
                                {block.headers.map((_, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="px-2.5 py-1.5 text-muted-foreground"
                                  >
                                    <InlineMarkdown text={row[cIdx] ?? ""} />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  case "list": {
                    const ListTag = block.ordered ? "ol" : "ul";
                    const hasTasks = block.items.some(
                      (it) => typeof it.checked === "boolean",
                    );
                    return (
                      <ListTag
                        key={bIdx}
                        className={`space-y-1 ${
                          hasTasks
                            ? "list-none pl-0"
                            : block.ordered
                              ? "list-decimal pl-5"
                              : "list-disc pl-5"
                        }`}
                      >
                        {block.items.map((item, iIdx) =>
                          typeof item.checked === "boolean" ? (
                            <li key={iIdx} className="flex items-start gap-2">
                              <input
                                type="checkbox"
                                checked={item.checked}
                                onChange={() =>
                                  handleToggleCheckbox(item.lineIndex)
                                }
                                className="mt-0.5 cursor-pointer accent-primary shrink-0"
                              />
                              <span
                                className={
                                  item.checked
                                    ? "line-through text-muted-foreground"
                                    : "text-foreground"
                                }
                              >
                                <InlineMarkdown text={item.text} />
                              </span>
                            </li>
                          ) : (
                            <li key={iIdx} className="text-foreground">
                              <InlineMarkdown text={item.text} />
                            </li>
                          ),
                        )}
                      </ListTag>
                    );
                  }
                  case "paragraph":
                  default:
                    return (
                      <p
                        key={bIdx}
                        className="text-foreground whitespace-pre-wrap break-words"
                      >
                        <InlineMarkdown text={block.text} />
                      </p>
                    );
                }
              })
            )}
          </div>
        )}
      </div>

      {/* Footer status */}
      <div className="px-4 py-2 border-t border-border/80 bg-secondary/25 flex flex-col gap-1 shrink-0 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {saveStatus === "saving" && (
              <span className="text-primary font-medium">
                {t.machineNoteSaving}
              </span>
            )}
            {saveStatus === "dirty" && (
              <span className="text-amber-400 font-medium">
                {t.machineNoteUnsaved}
              </span>
            )}
            {saveStatus === "saved" && (
              <span className="text-emerald-400 font-medium">
                {t.machineNoteSaved}
              </span>
            )}
            {saveStatus === "error" && (
              <span
                className="text-rose-400 font-medium truncate"
                title={saveError ?? undefined}
              >
                {t.machineNoteSaveFailed}
                {saveError ? `: ${saveError}` : ""}
              </span>
            )}
          </div>
          {formattedUpdatedAt && (
            <span className="text-muted-foreground shrink-0">
              {t.machineNoteUpdatedAt.replace("{t}", formattedUpdatedAt)}
            </span>
          )}
        </div>
        <p className="text-[10px] text-muted-foreground/80 leading-snug">
          {t.machineNoteExportPlainHint}
        </p>
      </div>
    </div>
  );
};
