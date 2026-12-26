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
} from "lucide-react";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import {
  hasNoteContent,
  parseInlineTokens,
  parseMarkdownBlocks,
  toggleMarkdownTaskAtLine,
} from "../utils/markdownNote";

interface TopologyNoteEditorProps {
  entityKey: string;
  value: string;
  language: AppLanguage;
  placeholder?: string;
  onChangeNote: (nextNote: string) => void;
}

type SaveStatus = "idle" | "dirty" | "saved";
const AUTOSAVE_DELAY_MS = 450;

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
}> = ({ lang, code, copyLabel, copiedLabel }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be restricted.
    }
  };

  return (
    <div className="rounded-xl border border-border bg-input/90 overflow-hidden my-2">
      <div className="flex items-center justify-between gap-2 px-3 py-1 border-b border-border/70 bg-secondary/50">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground truncate">
          {lang || "text"}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-secondary text-muted-foreground hover:text-foreground border border-border/70 cursor-pointer"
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
      <pre className="p-2.5 overflow-x-auto text-[11px] font-mono leading-relaxed text-foreground whitespace-pre">
        {code}
      </pre>
    </div>
  );
};

export const TopologyNoteEditor: React.FC<TopologyNoteEditorProps> = ({
  entityKey,
  value,
  language,
  placeholder,
  onChangeNote,
}) => {
  const t = getI18n(language);
  const [draft, setDraft] = useState(value);
  const [mode, setMode] = useState<"edit" | "preview">(
    hasNoteContent(value) ? "preview" : "edit",
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const timerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const latestKeyRef = useRef(entityKey);
  const latestDraftRef = useRef(draft);
  const onChangeRef = useRef(onChangeNote);
  onChangeRef.current = onChangeNote;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const flush = useCallback(() => {
    clearTimer();
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    onChangeRef.current(latestDraftRef.current);
    setSaveStatus("saved");
  }, [clearTimer]);

  // Flush pending note on entity switch and reset local draft
  useEffect(() => {
    if (latestKeyRef.current !== entityKey) {
      if (dirtyRef.current) {
        clearTimer();
        dirtyRef.current = false;
        onChangeRef.current(latestDraftRef.current);
      }
      latestKeyRef.current = entityKey;
      latestDraftRef.current = value;
      setDraft(value);
      setMode(hasNoteContent(value) ? "preview" : "edit");
      setSaveStatus("idle");
    } else if (!dirtyRef.current && value !== latestDraftRef.current) {
      latestDraftRef.current = value;
      setDraft(value);
    }
  }, [entityKey, value, clearTimer]);

  // Flush pending note on unmount
  useEffect(() => {
    return () => {
      clearTimer();
      if (dirtyRef.current) {
        dirtyRef.current = false;
        onChangeRef.current(latestDraftRef.current);
      }
    };
  }, [clearTimer]);

  const scheduleCommit = useCallback(
    (next: string) => {
      latestDraftRef.current = next;
      dirtyRef.current = true;
      setSaveStatus("dirty");
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (dirtyRef.current) {
          dirtyRef.current = false;
          onChangeRef.current(latestDraftRef.current);
          setSaveStatus("saved");
        }
      }, AUTOSAVE_DELAY_MS);
    },
    [clearTimer],
  );

  const handleChange = (next: string) => {
    setDraft(next);
    scheduleCommit(next);
  };

  const handleToggleCheckbox = (lineIndex: number) => {
    const next = toggleMarkdownTaskAtLine(draft, lineIndex);
    if (next === draft) return;
    setDraft(next);
    latestDraftRef.current = next;
    dirtyRef.current = false;
    clearTimer();
    onChangeRef.current(next);
    setSaveStatus("saved");
  };

  const applyWrap = (prefix: string, suffix: string, fallback: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = draft.slice(start, end) || fallback;
    const next = `${draft.slice(0, start)}${prefix}${selected}${suffix}${draft.slice(end)}`;
    handleChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  const applyLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const lineStart = draft.lastIndexOf("\n", start - 1) + 1;
    const next = `${draft.slice(0, lineStart)}${prefix}${draft.slice(lineStart)}`;
    handleChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length);
    });
  };

  const blocks = useMemo(() => parseMarkdownBlocks(draft), [draft]);

  return (
    <div
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          flush();
        }
      }}
      className="flex flex-col flex-1 min-h-0 bg-card text-foreground"
    >
      <div className="px-3 py-2 border-b border-border/70 bg-secondary/25 flex items-center justify-between gap-2 shrink-0">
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
              flush();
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

        {mode === "edit" && (
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => applyLinePrefix("## ")}
              title={t.machineNoteToolbarHeading}
              className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyWrap("**", "**", "bold")}
              title={t.machineNoteToolbarBold}
              className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyWrap("`", "`", "code")}
              title={t.machineNoteToolbarCode}
              className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Code className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyWrap("```bash\n", "\n```", "curl -I https://example.com")}
              title={t.machineNoteToolbarCodeBlock}
              className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyLinePrefix("- [ ] ")}
              title={t.machineNoteToolbarChecklist}
              className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 flex flex-col">
        {mode === "edit" ? (
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={flush}
            placeholder={placeholder ?? t.topoNotePlaceholder}
            spellCheck={false}
            className="flex-1 w-full resize-none bg-input/60 p-3.5 text-xs font-mono leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus:outline-none overflow-y-auto"
          />
        ) : (
          <div className="flex-1 overflow-y-auto p-3.5 text-xs leading-relaxed space-y-2">
            {!hasNoteContent(draft) ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-2 py-8">
                <div className="w-9 h-9 rounded-xl bg-secondary border border-border flex items-center justify-center text-muted-foreground">
                  <StickyNote className="w-4 h-4" />
                </div>
                <p className="text-xs font-medium text-foreground">
                  {t.topoNoteEmpty}
                </p>
                <button
                  type="button"
                  onClick={() => setMode("edit")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-95 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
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
                          className="text-sm font-bold text-foreground pb-1 border-b border-border/70 mt-2 first:mt-0"
                        >
                          <InlineMarkdown text={block.text} />
                        </h1>
                      );
                    }
                    if (block.level === 2) {
                      return (
                        <h2
                          key={bIdx}
                          className="text-[13px] font-semibold text-foreground mt-2.5 first:mt-0"
                        >
                          <InlineMarkdown text={block.text} />
                        </h2>
                      );
                    }
                    return (
                      <h3
                        key={bIdx}
                        className="text-[11px] font-semibold uppercase tracking-wide text-foreground/90 mt-2 first:mt-0"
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
                    return <hr key={bIdx} className="border-border my-2.5" />;
                  case "table":
                    return (
                      <div
                        key={bIdx}
                        className="overflow-x-auto rounded-lg border border-border my-2"
                      >
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-secondary/70 border-b border-border">
                            <tr>
                              {block.headers.map((h, hIdx) => (
                                <th
                                  key={hIdx}
                                  className="px-2 py-1 font-semibold text-foreground whitespace-nowrap"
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
                                    className="px-2 py-1 text-muted-foreground"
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

      <div className="px-3.5 py-2 border-t border-border/70 bg-secondary/25 flex items-center justify-between gap-2 shrink-0 text-[10.5px]">
        <span className="text-muted-foreground/80 truncate">
          {t.topoNoteGitSyncHint}
        </span>
        {saveStatus === "dirty" && (
          <span className="text-warning font-medium shrink-0">
            {t.topoSaving}
          </span>
        )}
        {saveStatus === "saved" && (
          <span className="text-emerald-400 font-medium shrink-0">
            {t.topoSaved}
          </span>
        )}
      </div>
    </div>
  );
};
