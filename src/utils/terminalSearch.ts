export interface TerminalSearchOptions {
  caseSensitive: boolean;
  regex: boolean;
  wholeWord: boolean;
}

export interface TerminalSearchMatch {
  row: number;
  col: number;
  length: number;
}

export interface TerminalSearchResult {
  matches: TerminalSearchMatch[];
  error: string | null;
}

export function findTerminalMatches(
  lines: string[],
  query: string,
  options: TerminalSearchOptions,
): TerminalSearchResult {
  if (query.length === 0) {
    return { matches: [], error: null };
  }

  const body = options.regex
    ? query
    : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = options.wholeWord ? `\\b(?:${body})\\b` : body;
  const flags = options.caseSensitive ? "g" : "gi";

  let re: RegExp;
  try {
    re = new RegExp(pattern, flags);
  } catch (err) {
    return {
      matches: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const matches: TerminalSearchMatch[] = [];
  for (let row = 0; row < lines.length; row++) {
    const line = lines[row];
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      if (m[0].length === 0) {
        re.lastIndex += 1;
        if (re.lastIndex > line.length) break;
        continue;
      }
      matches.push({ row, col: m.index, length: m[0].length });
    }
  }

  return { matches, error: null };
}

export function pickNextMatchIndex(
  matches: TerminalSearchMatch[],
  cursor: { row: number; col: number },
  direction: "next" | "prev",
): number {
  if (matches.length === 0) return -1;

  if (direction === "next") {
    const found = matches.findIndex(
      (m) => m.row > cursor.row || (m.row === cursor.row && m.col > cursor.col),
    );
    return found !== -1 ? found : 0;
  }

  for (let i = matches.length - 1; i >= 0; i--) {
    if (
      matches[i].row < cursor.row ||
      (matches[i].row === cursor.row && matches[i].col < cursor.col)
    ) {
      return i;
    }
  }
  return matches.length - 1;
}
