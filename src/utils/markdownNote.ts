export function hasNoteContent(note?: string | null): boolean {
  return Boolean(note && note.trim().length > 0);
}

export type InlineToken =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "italic"; value: string }
  | { type: "code"; value: string }
  | { type: "strike"; value: string }
  | { type: "link"; label: string; href: string };

export type MarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "code"; lang: string; code: string }
  | { type: "blockquote"; lines: string[] }
  | { type: "hr" }
  | { type: "table"; headers: string[]; rows: string[][] }
  | {
      type: "list";
      ordered: boolean;
      items: { text: string; checked?: boolean; lineIndex: number }[];
    }
  | { type: "paragraph"; text: string };

const SAFE_URL_RE = /^https?:\/\/\S+$/i;
const FENCE_RE = /^```(.*)$/;
const HEADING_RE = /^(#{1,3})\s+(.*)$/;
const HR_RE = /^\s*(?:---+|\*\*\*+|___+)\s*$/;
const TASK_LINE_RE = /^(\s*(?:[-*+]|\d+\.)\s+\[)([ xX])(\]\s*.*)$/;
const UNORDERED_LIST_RE = /^\s*[-*+]\s+(.*)$/;
const ORDERED_LIST_RE = /^\s*\d+\.\s+(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;

function isSafeHttpUrl(raw: string): boolean {
  return SAFE_URL_RE.test(raw.trim());
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

/**
 * Parse inline Markdown tokens without building HTML strings.
 * Supported: `code`, **bold**, *italic*, ~~strike~~, [label](http(s)://...).
 */
export function parseInlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === "text") {
      prev.value += value;
    } else {
      tokens.push({ type: "text", value });
    }
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // Inline code: `...`
    if (ch === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        tokens.push({ type: "code", value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // Link: [label](url)
    if (ch === "[") {
      const closeBracket = text.indexOf("]", i + 1);
      if (closeBracket > i + 1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = text.slice(i + 1, closeBracket);
          const href = text.slice(closeBracket + 2, closeParen).trim();
          if (isSafeHttpUrl(href)) {
            tokens.push({ type: "link", label, href });
          } else {
            pushText(text.slice(i, closeParen + 1));
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Bold: **...** or __...__
    if (
      (ch === "*" && text[i + 1] === "*") ||
      (ch === "_" && text[i + 1] === "_")
    ) {
      const delim = text.slice(i, i + 2);
      const end = text.indexOf(delim, i + 2);
      if (end > i + 2) {
        tokens.push({ type: "bold", value: text.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }

    // Strikethrough: ~~...~~
    if (ch === "~" && text[i + 1] === "~") {
      const end = text.indexOf("~~", i + 2);
      if (end > i + 2) {
        tokens.push({ type: "strike", value: text.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }

    // Italic: *...* or _..._
    if (ch === "*" || ch === "_") {
      const prev = i > 0 ? text[i - 1] : " ";
      const next = text[i + 1] ?? " ";
      const canOpen =
        next !== " " && (ch !== "_" || /\s|[([{'"-]/.test(prev));
      if (canOpen) {
        const end = text.indexOf(ch, i + 1);
        if (end > i + 1 && text[end - 1] !== " ") {
          tokens.push({ type: "italic", value: text.slice(i + 1, end) });
          i = end + 1;
          continue;
        }
      }
    }

    pushText(ch);
    i += 1;
  }

  return tokens;
}

/**
 * Parse a Markdown string into block AST nodes while preserving exact 0-based line indices
 * for list/task items so Preview checkboxes toggle the exact line in source text.
 */
export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  const normalized = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const lang = fenceMatch[1].trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE_RE.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        i += 1; // consume closing fence
      }
      blocks.push({ type: "code", lang, code: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(line)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // Heading (# .. ###)
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3;
      blocks.push({ type: "heading", level, text: headingMatch[2].trim() });
      i += 1;
      continue;
    }

    // Table (header row + separator row)
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      TABLE_SEP_RE.test(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "blockquote", lines: quoteLines });
      continue;
    }

    // List (unordered, ordered, or task checklist)
    const isUnordered = UNORDERED_LIST_RE.test(line);
    const isOrdered = ORDERED_LIST_RE.test(line);
    if (isUnordered || isOrdered) {
      const ordered = isOrdered;
      const items: { text: string; checked?: boolean; lineIndex: number }[] = [];
      while (i < lines.length) {
        const cur = lines[i];
        const taskMatch = cur.match(TASK_LINE_RE);
        if (ordered) {
          const ordMatch = cur.match(ORDERED_LIST_RE);
          if (!ordMatch) break;
          if (taskMatch) {
            const inner = cur.replace(/^\s*\d+\.\s+\[[ xX]\]\s*/, "");
            items.push({
              text: inner,
              checked: taskMatch[2].toLowerCase() === "x",
              lineIndex: i,
            });
          } else {
            items.push({ text: ordMatch[1], lineIndex: i });
          }
        } else {
          const unordMatch = cur.match(UNORDERED_LIST_RE);
          if (!unordMatch) break;
          if (taskMatch) {
            const inner = cur.replace(/^\s*[-*+]\s+\[[ xX]\]\s*/, "");
            items.push({
              text: inner,
              checked: taskMatch[2].toLowerCase() === "x",
              lineIndex: i,
            });
          } else {
            items.push({ text: unordMatch[1], lineIndex: i });
          }
        }
        i += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    // Paragraph (join consecutive plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (
        !cur.trim() ||
        FENCE_RE.test(cur) ||
        HR_RE.test(cur) ||
        HEADING_RE.test(cur) ||
        cur.trim().startsWith(">") ||
        UNORDERED_LIST_RE.test(cur) ||
        ORDERED_LIST_RE.test(cur) ||
        (cur.includes("|") &&
          i + 1 < lines.length &&
          TABLE_SEP_RE.test(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", text: paraLines.join("\n") });
    } else {
      i += 1;
    }
  }

  return blocks;
}

/**
 * Toggle a Markdown task checkbox at the given 0-based line index.
 * Ignores lines inside fenced code blocks or lines that are not task items.
 */
export function toggleMarkdownTaskAtLine(
  source: string,
  lineIndex: number,
): string {
  const normalized = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return source;
  }

  let inFence = false;
  for (let i = 0; i <= lineIndex; i += 1) {
    if (FENCE_RE.test(lines[i])) {
      if (i === lineIndex) return source;
      inFence = !inFence;
    }
  }
  if (inFence) {
    return source;
  }

  const match = lines[lineIndex].match(TASK_LINE_RE);
  if (!match) {
    return source;
  }

  const nextMark = match[2].toLowerCase() === "x" ? " " : "x";
  lines[lineIndex] = `${match[1]}${nextMark}${match[3]}`;
  return lines.join("\n");
}
