import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  FileText,
  Replace,
  Save,
  Search,
  X,
} from "lucide-react";
import { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import { isApplePlatform } from "../shortcuts";
import {
  detectLanguageFromFilename,
  HighlightTokenKind,
  SYNTAX_LANGUAGES,
  SyntaxLanguage,
  tokenizeLine,
} from "../utils/syntaxHighlight";
import { SelectField } from "./SelectField";

interface SftpCodeEditorModalProps {
  side: "local" | "remote";
  path: string;
  fileName: string;
  isNew: boolean;
  initialContent: string;
  saving: boolean;
  language?: AppLanguage;
  onSave: (args: {
    fileName: string;
    content: string;
    closeAfter: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

const TOKEN_STYLE: Record<HighlightTokenKind, React.CSSProperties> = {
  plain: { color: "var(--foreground)" },
  comment: { color: "var(--syn-comment)", fontStyle: "italic" },
  string: { color: "var(--syn-string)" },
  keyword: { color: "var(--syn-keyword)", fontWeight: 500 },
  number: { color: "var(--syn-number)" },
  key: { color: "var(--syn-key)" },
  variable: { color: "var(--syn-variable)" },
  operator: { color: "var(--syn-operator)" },
};

const LINE_HEIGHT_PX = 24;

function computeCursorPos(
  text: string,
  selectionStart: number,
): { line: number; col: number } {
  const before = text.slice(0, selectionStart);
  const parts = before.split("\n");
  return { line: parts.length, col: parts[parts.length - 1].length + 1 };
}

interface LineMatchRange {
  startCol: number;
  endCol: number;
  isActive: boolean;
}

function renderTokenizedLineWithMatches(
  tokens: { text: string; kind: HighlightTokenKind }[],
  lineMatches: LineMatchRange[] | undefined,
): React.ReactNode {
  if (!lineMatches || lineMatches.length === 0) {
    return tokens.map((tok, ti) => (
      <span key={ti} style={TOKEN_STYLE[tok.kind]}>
        {tok.text}
      </span>
    ));
  }

  // Split tokens cleanly at every match boundary so syntax color stays intact inside <mark>
  const pieces: React.ReactNode[] = [];
  let charOffset = 0;
  let matchPtr = 0;

  for (let ti = 0; ti < tokens.length; ti++) {
    const tok = tokens[ti];
    const tokStart = charOffset;
    const tokEnd = charOffset + tok.text.length;
    let cursor = tokStart;

    while (matchPtr < lineMatches.length && lineMatches[matchPtr].endCol <= cursor) {
      matchPtr += 1;
    }

    let localPtr = matchPtr;
    while (localPtr < lineMatches.length && lineMatches[localPtr].startCol < tokEnd) {
      const m = lineMatches[localPtr];
      if (m.startCol > cursor) {
        pieces.push(
          <span key={`${ti}-p-${cursor}`} style={TOKEN_STYLE[tok.kind]}>
            {tok.text.slice(cursor - tokStart, m.startCol - tokStart)}
          </span>,
        );
      }
      const hiStart = Math.max(cursor, m.startCol);
      const hiEnd = Math.min(tokEnd, m.endCol);
      if (hiEnd > hiStart) {
        pieces.push(
          <mark
            key={`${ti}-m-${hiStart}`}
            style={{
              ...TOKEN_STYLE[tok.kind],
              backgroundColor: m.isActive
                ? "var(--syn-match-active-bg)"
                : "var(--syn-match-bg)",
              outline: m.isActive ? "1px solid var(--warning)" : undefined,
              borderRadius: "2px",
            }}
          >
            {tok.text.slice(hiStart - tokStart, hiEnd - tokStart)}
          </mark>,
        );
      }
      cursor = hiEnd;
      if (m.endCol <= tokEnd) {
        localPtr += 1;
      } else {
        break;
      }
    }

    if (cursor < tokEnd) {
      pieces.push(
        <span key={`${ti}-r-${cursor}`} style={TOKEN_STYLE[tok.kind]}>
          {tok.text.slice(cursor - tokStart)}
        </span>,
      );
    }

    charOffset = tokEnd;
  }

  return pieces;
}

export const SftpCodeEditorModal: React.FC<SftpCodeEditorModalProps> = ({
  side,
  path,
  fileName: initialFileName,
  isNew,
  initialContent,
  saving,
  language = "vi",
  onSave,
  onClose,
}) => {
  const t = getI18n(language);
  const saveKeyHint = isApplePlatform ? "⌘S" : "Ctrl+S";
  const findKeyHint = isApplePlatform ? "⌘F" : "Ctrl+F";

  const [content, setContent] = useState(initialContent);
  const [savedBaseline, setSavedBaseline] = useState(initialContent);
  const [fileName, setFileName] = useState(initialFileName);
  const [syntaxLang, setSyntaxLang] = useState<SyntaxLanguage>(() =>
    detectLanguageFromFilename(initialFileName),
  );
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Inline Find & Replace
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");
  const [findIdx, setFindIdx] = useState(-1);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSavedBaseline(initialContent);
  }, [initialContent]);

  useEffect(() => {
    setFileName(initialFileName);
    setSyntaxLang(detectLanguageFromFilename(initialFileName));
  }, [initialFileName]);

  const isDirty = content !== savedBaseline || (isNew && content.length > 0);
  const lines = useMemo(() => content.split("\n"), [content]);

  const highlightedLines = useMemo(
    () => lines.map((line) => tokenizeLine(line, syntaxLang)),
    [lines, syntaxLang],
  );

  // Precompute line start offsets for mapping flat match indices -> (lineIdx, col)
  const lineStarts = useMemo(() => {
    const starts: number[] = [0];
    for (let i = 0; i < lines.length - 1; i++) {
      starts.push(starts[i] + lines[i].length + 1);
    }
    return starts;
  }, [lines]);

  const matches = useMemo(() => {
    if (!findQuery) return [];
    const hay = content.toLowerCase();
    const needle = findQuery.toLowerCase();
    const out: number[] = [];
    let pos = 0;
    while (pos <= hay.length - needle.length) {
      const idx = hay.indexOf(needle, pos);
      if (idx === -1) break;
      out.push(idx);
      pos = idx + Math.max(1, needle.length);
    }
    return out;
  }, [content, findQuery]);

  const matchRangesByLine = useMemo(() => {
    const map = new Map<number, LineMatchRange[]>();
    if (!findQuery || matches.length === 0) return map;

    const len = findQuery.length;
    let lineIdx = 0;
    for (let mi = 0; mi < matches.length; mi++) {
      const start = matches[mi];
      const end = start + len;
      while (lineIdx + 1 < lineStarts.length && lineStarts[lineIdx + 1] <= start) {
        lineIdx += 1;
      }
      let spanLine = lineIdx;
      while (spanLine < lines.length && lineStarts[spanLine] < end) {
        const lineStart = lineStarts[spanLine];
        const lineEnd = lineStart + lines[spanLine].length;
        const startCol = Math.max(0, start - lineStart);
        const endCol = Math.min(lines[spanLine].length, end - lineStart);
        if (endCol > startCol && lineStart <= lineEnd) {
          const list = map.get(spanLine) ?? [];
          list.push({ startCol, endCol, isActive: mi === findIdx });
          map.set(spanLine, list);
        }
        spanLine += 1;
      }
    }
    return map;
  }, [findIdx, findQuery, lineStarts, lines, matches]);

  const syncScroll = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  }, []);

  const scrollToMatch = useCallback(
    (index: number) => {
      const ta = textareaRef.current;
      if (!ta || matches.length === 0 || !findQuery) return;
      const wrapped = ((index % matches.length) + matches.length) % matches.length;
      const start = matches[wrapped];
      const pos = computeCursorPos(content, start);
      const viewportH = ta.clientHeight || 360;
      const targetTop = Math.max(
        0,
        (pos.line - 1) * LINE_HEIGHT_PX - viewportH * 0.35,
      );
      ta.scrollTop = targetTop;
      syncScroll();
      setFindIdx(wrapped);
    },
    [content, findQuery, matches, syncScroll],
  );

  // Auto-select first match and scroll smoothly without stealing focus from Find input
  useEffect(() => {
    if (!findOpen || !findQuery) {
      setFindIdx(-1);
      return;
    }
    if (matches.length === 0) {
      setFindIdx(-1);
      return;
    }
    scrollToMatch(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [findQuery, findOpen]);

  const requestClose = useCallback(() => {
    if (isDirty) {
      setConfirmDiscard(true);
    } else {
      onClose();
    }
  }, [isDirty, onClose]);

  const handleReplaceCurrent = useCallback(() => {
    if (!findQuery || matches.length === 0) return;
    const idx = findIdx >= 0 && findIdx < matches.length ? findIdx : 0;
    const start = matches[idx];
    const nextContent =
      content.slice(0, start) +
      replaceQuery +
      content.slice(start + findQuery.length);
    setContent(nextContent);
  }, [content, findIdx, findQuery, matches, replaceQuery]);

  const handleReplaceAll = useCallback(() => {
    if (!findQuery || matches.length === 0) return;
    const re = new RegExp(
      findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "gi",
    );
    setContent((prev) => prev.replace(re, () => replaceQuery));
    setFindIdx(-1);
  }, [findQuery, matches.length, replaceQuery]);

  const triggerSave = useCallback(
    async (closeAfter: boolean) => {
      if (saving) return;
      setSaveError(null);
      const res = await onSave({ fileName, content, closeAfter });
      if (res.ok) {
        if (!closeAfter) {
          setSavedBaseline(content);
          setConfirmDiscard(false);
        }
      } else if (res.error) {
        setSaveError(res.error);
      }
    },
    [content, fileName, onSave, saving],
  );

  // Keyboard shortcuts inside editor modal: Cmd/Ctrl+S, Cmd/Ctrl+F, Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        e.stopPropagation();
        void triggerSave(false);
      } else if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        e.stopPropagation();
        setFindOpen(true);
        setTimeout(() => {
          findInputRef.current?.focus();
          findInputRef.current?.select();
        }, 20);
      } else if (e.key === "Escape") {
        e.stopPropagation();
        if (confirmDiscard) {
          setConfirmDiscard(false);
        } else if (findOpen) {
          setFindOpen(false);
          textareaRef.current?.focus();
        } else {
          requestClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [confirmDiscard, findOpen, requestClose, triggerSave]);

  const handleTextareaKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const nextContent =
        content.slice(0, start) + "  " + content.slice(end);
      setContent(nextContent);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 2;
        setCursorPos(computeCursorPos(nextContent, start + 2));
      });
    }
  };

  return (
    <div
      onClick={requestClose}
      className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ui-modal-content w-full max-w-5xl h-[86vh] rounded-2xl bg-popover border border-border shadow-2xl flex flex-col"
      >
        {/* Header (no overflow-hidden so SelectField popover floats freely above code viewport) */}
        <div className="relative z-40 px-4 py-3 border-b border-border bg-header/80 rounded-t-2xl flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-primary shrink-0" />
            <h3 className="text-sm font-semibold truncate font-mono text-foreground">
              {isNew
                ? `${t.sftpEditorNewFileTitle} (${side === "local" ? "Local" : "Remote"})`
                : path}
            </h3>
            {isDirty && (
              <span
                title="Unsaved changes"
                className="w-2 h-2 rounded-full bg-warning shrink-0"
              />
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SelectField
              size="sm"
              className="w-36"
              value={syntaxLang}
              onChange={(val) => setSyntaxLang(val as SyntaxLanguage)}
              options={SYNTAX_LANGUAGES.map((l) => ({
                value: l.id,
                label: l.label,
              }))}
            />
            <button
              type="button"
              onClick={() => {
                setFindOpen((p) => {
                  const next = !p;
                  if (next) {
                    setTimeout(() => {
                      findInputRef.current?.focus();
                      findInputRef.current?.select();
                    }, 20);
                  }
                  return next;
                });
              }}
              title={`Find & Replace (${findKeyHint})`}
              className={`h-7 w-7 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors ${
                findOpen
                  ? "bg-primary/15 text-primary border-primary/40"
                  : "bg-secondary/70 border-border/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Search className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={requestClose}
              className="h-7 w-7 rounded-lg inline-flex items-center justify-center hover:bg-secondary cursor-pointer text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* New file name input */}
        {isNew && (
          <div className="px-4 py-2.5 border-b border-border/70 bg-card/50 flex items-center gap-2.5 shrink-0 text-xs">
            <label className="text-muted-foreground font-medium shrink-0">
              {t.sftpEditorFileNameLabel}
            </label>
            <input
              type="text"
              required
              value={fileName}
              onChange={(e) => {
                const val = e.target.value;
                setFileName(val);
                setSyntaxLang(detectLanguageFromFilename(val));
              }}
              className="ui-input font-mono flex-1 h-8"
            />
          </div>
        )}

        {/* Inline Find & Replace bar */}
        {findOpen && (
          <div className="relative z-20 px-4 py-2 border-b border-border/70 bg-card/90 flex flex-wrap items-center gap-2 shrink-0 text-xs">
            <div className="flex items-center gap-1.5 bg-background border border-border rounded-lg px-2 h-7">
              <Search className="w-3 h-3 text-muted-foreground shrink-0" />
              <input
                ref={findInputRef}
                type="text"
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    scrollToMatch(e.shiftKey ? findIdx - 1 : findIdx + 1);
                  }
                }}
                placeholder={t.sftpEditorFind}
                className="w-44 bg-transparent text-xs font-mono text-foreground focus:outline-none"
              />
              <span
                className={`text-[10px] font-mono min-w-[36px] text-right ${
                  findQuery && matches.length === 0
                    ? "text-danger font-semibold"
                    : "text-muted-foreground"
                }`}
              >
                {findQuery
                  ? `${matches.length > 0 && findIdx >= 0 ? findIdx + 1 : 0}/${matches.length}`
                  : ""}
              </span>
            </div>
            <button
              type="button"
              disabled={matches.length === 0}
              onClick={() => scrollToMatch(findIdx - 1)}
              className="h-7 w-7 rounded-md bg-secondary hover:bg-accent inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={matches.length === 0}
              onClick={() => scrollToMatch(findIdx + 1)}
              className="h-7 w-7 rounded-md bg-secondary hover:bg-accent inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>

            <div className="h-4 w-px bg-border mx-0.5 hidden sm:block" />

            <div className="flex items-center gap-1.5 bg-background border border-border rounded-lg px-2 h-7">
              <Replace className="w-3 h-3 text-muted-foreground shrink-0" />
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                placeholder={t.sftpEditorReplace}
                className="w-40 bg-transparent text-xs font-mono text-foreground focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={matches.length === 0}
              onClick={handleReplaceCurrent}
              className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent text-[11px] font-medium text-foreground disabled:opacity-40 cursor-pointer"
            >
              {t.sftpEditorReplace.replace(/\.+$/, "")}
            </button>
            <button
              type="button"
              disabled={matches.length === 0}
              onClick={handleReplaceAll}
              className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent text-[11px] font-medium text-foreground disabled:opacity-40 cursor-pointer"
            >
              {t.sftpEditorReplaceAll}
            </button>
          </div>
        )}

        {/* Inline Save Error Banner */}
        {saveError && (
          <div className="px-4 py-2 border-b border-danger/35 bg-danger/12 flex items-center justify-between gap-2 text-xs text-danger shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-medium">{saveError}</span>
            </div>
            <button
              type="button"
              onClick={() => setSaveError(null)}
              className="p-0.5 rounded hover:bg-danger/20 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Unsaved changes confirmation banner (theme-aware contrast for Dark & Light) */}
        {confirmDiscard && (
          <div className="px-4 py-2.5 border-b border-warning/35 bg-warning/12 flex flex-wrap items-center justify-between gap-2 text-xs text-warning shrink-0">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{t.sftpEditorUnsavedTitle}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="h-7 px-3 rounded-lg bg-secondary text-foreground border border-border/70 hover:bg-accent font-medium cursor-pointer"
              >
                {t.sftpEditorKeepEditing}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-7 px-3 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 cursor-pointer"
              >
                {t.sftpEditorDiscard}
              </button>
              <button
                type="button"
                onClick={() => void triggerSave(true)}
                className="h-7 px-3 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90 cursor-pointer"
              >
                {t.sftpEditorSaveAndClose}
              </button>
            </div>
          </div>
        )}

        {/* Code Viewport: Gutter + Highlighted Pre + Transparent Textarea */}
        <div className="flex-1 min-h-0 flex bg-background overflow-hidden relative">
          {/* Line Numbers Gutter */}
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="w-12 py-3 bg-header/50 border-r border-border/60 text-right font-mono text-xs leading-6 text-muted-foreground/70 select-none overflow-hidden shrink-0"
          >
            {lines.map((_, idx) => {
              const isActiveLine = cursorPos.line === idx + 1;
              return (
                <div
                  key={idx}
                  style={
                    isActiveLine
                      ? { backgroundColor: "var(--syn-active-line)" }
                      : undefined
                  }
                  className={`pr-2.5 pl-1 ${
                    isActiveLine ? "text-foreground font-semibold" : ""
                  }`}
                >
                  {idx + 1}
                </div>
              );
            })}
          </div>

          {/* Highlighted layer + editable transparent textarea */}
          <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
            <pre
              ref={preRef}
              aria-hidden="true"
              className="absolute inset-0 m-0 py-3 font-mono text-xs leading-6 whitespace-pre overflow-hidden pointer-events-none"
              style={{ tabSize: 2 }}
            >
              {highlightedLines.map((toks, lineIdx) => {
                const isActiveLine = cursorPos.line === lineIdx + 1;
                const lineMatches = matchRangesByLine.get(lineIdx);
                return (
                  <div
                    key={lineIdx}
                    style={
                      isActiveLine
                        ? { backgroundColor: "var(--syn-active-line)" }
                        : undefined
                    }
                    className="px-4 min-w-full w-fit h-6"
                  >
                    {toks.length === 0 || (toks.length === 1 && !toks[0].text)
                      ? " "
                      : renderTokenizedLineWithMatches(toks, lineMatches)}
                  </div>
                );
              })}
            </pre>

            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setCursorPos(
                  computeCursorPos(e.target.value, e.target.selectionStart),
                );
              }}
              onScroll={syncScroll}
              onKeyDown={handleTextareaKeyDown}
              onKeyUp={(e) =>
                setCursorPos(
                  computeCursorPos(
                    e.currentTarget.value,
                    e.currentTarget.selectionStart,
                  ),
                )
              }
              onClick={(e) =>
                setCursorPos(
                  computeCursorPos(
                    e.currentTarget.value,
                    e.currentTarget.selectionStart,
                  ),
                )
              }
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              style={{ tabSize: 2 }}
              className="absolute inset-0 w-full h-full py-3 px-4 font-mono text-xs leading-6 bg-transparent text-transparent caret-foreground resize-none overflow-auto focus:outline-none selection:bg-primary/28"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-border bg-header/70 rounded-b-2xl flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div className="flex items-center gap-4 text-[11px] font-mono text-muted-foreground">
            <span>
              Ln {cursorPos.line}, Col {cursorPos.col}
            </span>
            <span>
              {lines.length} {t.sftpEditorLines}
            </span>
            <span>
              {content.length} {t.sftpEditorChars}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={requestClose}
              className="h-8 px-3.5 rounded-xl bg-secondary hover:bg-accent text-foreground cursor-pointer"
            >
              {t.termCancelBtn}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void triggerSave(false)}
              className="h-8 px-3.5 rounded-xl bg-secondary hover:bg-accent border border-border text-foreground font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {t.sftpEditorSave} ({saveKeyHint})
              </span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void triggerSave(true)}
              className="h-8 px-4 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-50 cursor-pointer hover:opacity-90"
            >
              {saving ? t.sftpEditorSaving : t.sftpEditorSaveAndClose}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
