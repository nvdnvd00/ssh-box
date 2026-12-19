export type SyntaxLanguage =
  | "plain"
  | "shell"
  | "json"
  | "yaml"
  | "toml"
  | "ini"
  | "nginx"
  | "dockerfile"
  | "javascript"
  | "typescript"
  | "python"
  | "rust"
  | "go"
  | "sql"
  | "html"
  | "css"
  | "markdown";

export type HighlightTokenKind =
  | "plain"
  | "comment"
  | "string"
  | "keyword"
  | "number"
  | "key"
  | "variable"
  | "operator";

export interface HighlightToken {
  text: string;
  kind: HighlightTokenKind;
}

export const SYNTAX_LANGUAGES: { id: SyntaxLanguage; label: string }[] = [
  { id: "plain", label: "Plain Text" },
  { id: "shell", label: "Shell / Bash" },
  { id: "json", label: "JSON" },
  { id: "yaml", label: "YAML" },
  { id: "toml", label: "TOML" },
  { id: "ini", label: "INI / Config" },
  { id: "nginx", label: "Nginx" },
  { id: "dockerfile", label: "Dockerfile" },
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "python", label: "Python" },
  { id: "rust", label: "Rust" },
  { id: "go", label: "Go" },
  { id: "sql", label: "SQL" },
  { id: "html", label: "HTML / XML" },
  { id: "css", label: "CSS" },
  { id: "markdown", label: "Markdown" },
];

export function detectLanguageFromFilename(fileName: string): SyntaxLanguage {
  const base = fileName.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  if (!base) return "plain";

  if (base === "dockerfile" || base.startsWith("dockerfile.")) {
    return "dockerfile";
  }
  if (
    base === ".env" ||
    base.startsWith(".env.") ||
    base === "sshd_config" ||
    base === "hosts" ||
    base === "fstab" ||
    base === "crontab"
  ) {
    return "ini";
  }
  if (
    base === "makefile" ||
    base === ".bashrc" ||
    base === ".zshrc" ||
    base === ".profile" ||
    base === ".bash_profile"
  ) {
    return "shell";
  }
  if (base === "nginx.conf") return "nginx";

  const dotIdx = base.lastIndexOf(".");
  if (dotIdx === -1) return "plain";
  const ext = base.slice(dotIdx);

  switch (ext) {
    case ".sh":
    case ".bash":
    case ".zsh":
      return "shell";
    case ".json":
    case ".jsonc":
      return "json";
    case ".yml":
    case ".yaml":
      return "yaml";
    case ".toml":
      return "toml";
    case ".ini":
    case ".cfg":
    case ".conf":
    case ".service":
    case ".timer":
    case ".socket":
      return "ini";
    case ".js":
    case ".mjs":
    case ".cjs":
    case ".jsx":
      return "javascript";
    case ".ts":
    case ".tsx":
    case ".mts":
      return "typescript";
    case ".py":
      return "python";
    case ".rs":
      return "rust";
    case ".go":
      return "go";
    case ".sql":
      return "sql";
    case ".html":
    case ".htm":
    case ".xml":
    case ".svg":
      return "html";
    case ".css":
    case ".scss":
      return "css";
    case ".md":
    case ".markdown":
      return "markdown";
    default:
      return "plain";
  }
}

function pushToken(
  out: HighlightToken[],
  kind: HighlightTokenKind,
  text: string,
): void {
  if (!text) return;
  const prev = out[out.length - 1];
  if (prev && prev.kind === kind) {
    prev.text += text;
  } else {
    out.push({ kind, text });
  }
}

const KEYWORDS: Record<string, Set<string>> = {
  shell: new Set([
    "if", "then", "else", "elif", "fi", "for", "in", "while", "until", "do",
    "done", "case", "esac", "function", "return", "export", "local", "readonly",
    "unset", "source", "exit", "echo", "sudo", "apt", "systemctl", "set", "cd",
    "true", "false",
  ]),
  dockerfile: new Set([
    "FROM", "AS", "RUN", "CMD", "LABEL", "EXPOSE", "ENV", "ADD", "COPY",
    "ENTRYPOINT", "VOLUME", "USER", "WORKDIR", "ARG", "ONBUILD", "STOPSIGNAL",
    "HEALTHCHECK", "SHELL",
  ]),
  nginx: new Set([
    "server", "location", "http", "events", "upstream", "stream", "listen",
    "server_name", "root", "index", "proxy_pass", "proxy_set_header",
    "ssl_certificate", "ssl_certificate_key", "return", "rewrite", "include",
    "error_page", "access_log", "error_log", "gzip", "add_header", "try_files",
    "client_max_body_size", "worker_processes", "worker_connections",
  ]),
  js: new Set([
    "import", "export", "from", "default", "const", "let", "var", "function",
    "return", "if", "else", "for", "while", "do", "switch", "case", "break",
    "continue", "try", "catch", "finally", "throw", "new", "class", "extends",
    "async", "await", "typeof", "instanceof", "true", "false", "null",
    "undefined", "type", "interface", "enum", "as", "public", "private",
    "protected", "readonly", "this",
  ]),
  python: new Set([
    "def", "class", "import", "from", "as", "return", "if", "elif", "else",
    "for", "while", "in", "not", "and", "or", "is", "try", "except", "finally",
    "raise", "with", "yield", "lambda", "pass", "break", "continue", "True",
    "False", "None", "async", "await",
  ]),
  rust: new Set([
    "fn", "let", "mut", "const", "pub", "use", "mod", "struct", "enum", "impl",
    "trait", "for", "while", "loop", "if", "else", "match", "return", "async",
    "await", "move", "ref", "self", "Self", "super", "crate", "where", "type",
    "true", "false", "Some", "None", "Ok", "Err",
  ]),
  go: new Set([
    "package", "import", "func", "var", "const", "type", "struct", "interface",
    "map", "chan", "go", "defer", "return", "if", "else", "for", "range",
    "switch", "case", "default", "break", "continue", "select", "true", "false",
    "nil",
  ]),
  sql: new Set([
    "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET",
    "DELETE", "CREATE", "TABLE", "ALTER", "DROP", "INDEX", "JOIN", "INNER",
    "LEFT", "RIGHT", "ON", "AND", "OR", "NOT", "NULL", "AS", "ORDER", "BY",
    "GROUP", "HAVING", "LIMIT", "OFFSET", "DISTINCT", "UNION", "PRIMARY", "KEY",
  ]),
};

function scanQuotedString(line: string, start: number, quote: string): number {
  let i = start + 1;
  while (i < line.length) {
    const ch = line[i];
    if (ch === "\\" && quote !== "'") {
      i += 2;
      continue;
    }
    if (ch === quote) return i + 1;
    i += 1;
  }
  return line.length;
}

function tokenizeGeneric(
  line: string,
  opts: {
    commentPrefix: string[];
    keywords?: Set<string>;
    caseInsensitiveKeywords?: boolean;
    vars?: boolean;
    sectionHeaders?: boolean;
    keyBefore?: string[];
  },
): HighlightToken[] {
  const out: HighlightToken[] = [];
  let i = 0;
  let atLineStart = true;

  while (i < line.length) {
    const ch = line[i];

    // Leading whitespace
    if (ch === " " || ch === "\t") {
      pushToken(out, "plain", ch);
      i += 1;
      continue;
    }

    // Comments
    for (const prefix of opts.commentPrefix) {
      if (line.startsWith(prefix, i)) {
        pushToken(out, "comment", line.slice(i));
        return out;
      }
    }

    // Section headers like [section] in INI/TOML
    if (opts.sectionHeaders && atLineStart && ch === "[") {
      const end = line.indexOf("]", i);
      if (end !== -1) {
        pushToken(out, "keyword", line.slice(i, end + 1));
        i = end + 1;
        atLineStart = false;
        continue;
      }
    }

    // Strings
    if (ch === '"' || ch === "'" || ch === "`") {
      const end = scanQuotedString(line, i, ch);
      pushToken(out, "string", line.slice(i, end));
      i = end;
      atLineStart = false;
      continue;
    }

    // Variables ($VAR or ${VAR})
    if (opts.vars && ch === "$") {
      const varMatch = /^\$(?:\{[a-zA-Z0-9_.:-]+\}|[a-zA-Z_][a-zA-Z0-9_]*|[0-9@*#?$!-])/.exec(
        line.slice(i),
      );
      if (varMatch) {
        pushToken(out, "variable", varMatch[0]);
        i += varMatch[0].length;
        atLineStart = false;
        continue;
      }
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z0-9_]/.test(line[i - 1]))) {
      const numMatch = /^\d+(?:\.\d+)?/.exec(line.slice(i));
      if (numMatch) {
        pushToken(out, "number", numMatch[0]);
        i += numMatch[0].length;
        atLineStart = false;
        continue;
      }
    }

    // Identifiers / keys / keywords
    if (/[a-zA-Z_]/.test(ch)) {
      const wordMatch = /^[a-zA-Z_][a-zA-Z0-9_.-]*/.exec(line.slice(i));
      if (wordMatch) {
        const word = wordMatch[0];
        const after = line.slice(i + word.length);
        const isKey =
          atLineStart &&
          opts.keyBefore?.some((sep) =>
            sep === ":" ? /^\s*:/.test(after) : /^\s*=/.test(after),
          );

        if (isKey) {
          pushToken(out, "key", word);
        } else if (
          opts.keywords &&
          (opts.keywords.has(word) ||
            (opts.caseInsensitiveKeywords &&
              opts.keywords.has(word.toUpperCase())))
        ) {
          pushToken(out, "keyword", word);
        } else {
          pushToken(out, "plain", word);
        }
        i += word.length;
        atLineStart = false;
        continue;
      }
    }

    // Operators
    if (/[=:|>&<;]/.test(ch)) {
      pushToken(out, "operator", ch);
    } else {
      pushToken(out, "plain", ch);
    }
    i += 1;
    atLineStart = false;
  }

  return out;
}

function tokenizeJson(line: string): HighlightToken[] {
  const out: HighlightToken[] = [];
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '"') {
      const end = scanQuotedString(line, i, '"');
      const tokenText = line.slice(i, end);
      const isKey = /^\s*:/.test(line.slice(end));
      pushToken(out, isKey ? "key" : "string", tokenText);
      i = end;
    } else if (ch === "-" && /[0-9]/.test(line[i + 1] ?? "")) {
      const m = /^-\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(line.slice(i));
      const t = m ? m[0] : ch;
      pushToken(out, m ? "number" : "plain", t);
      i += t.length;
    } else if (/[0-9]/.test(ch)) {
      const m = /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(line.slice(i));
      const t = m ? m[0] : ch;
      pushToken(out, m ? "number" : "plain", t);
      i += t.length;
    } else if (/[a-zA-Z]/.test(ch)) {
      const m = /^[a-zA-Z]+/.exec(line.slice(i));
      const t = m ? m[0] : ch;
      const isKw = t === "true" || t === "false" || t === "null";
      pushToken(out, isKw ? "keyword" : "plain", t);
      i += t.length;
    } else if (ch === ":" || ch === ",") {
      pushToken(out, "operator", ch);
      i += 1;
    } else {
      pushToken(out, "plain", ch);
      i += 1;
    }
  }
  return out;
}

function tokenizeHtml(line: string): HighlightToken[] {
  const out: HighlightToken[] = [];
  let i = 0;
  while (i < line.length) {
    if (line.startsWith("<!--", i)) {
      const end = line.indexOf("-->", i + 4);
      const sliceEnd = end === -1 ? line.length : end + 3;
      pushToken(out, "comment", line.slice(i, sliceEnd));
      i = sliceEnd;
    } else if (line[i] === "<") {
      const end = line.indexOf(">", i + 1);
      const sliceEnd = end === -1 ? line.length : end + 1;
      const tag = line.slice(i, sliceEnd);
      const parts = tag.split(/("[^"]*"|'[^']*')/);
      parts.forEach((p, idx) => {
        pushToken(out, idx % 2 === 1 ? "string" : "keyword", p);
      });
      i = sliceEnd;
    } else {
      pushToken(out, "plain", line[i]);
      i += 1;
    }
  }
  return out;
}

function tokenizeMarkdown(line: string): HighlightToken[] {
  if (/^\s*#{1,6}\s/.test(line)) {
    return [{ kind: "keyword", text: line }];
  }
  if (/^\s*```/.test(line)) {
    return [{ kind: "comment", text: line }];
  }
  const out: HighlightToken[] = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === "`") {
      const end = line.indexOf("`", i + 1);
      const sliceEnd = end === -1 ? line.length : end + 1;
      pushToken(out, "variable", line.slice(i, sliceEnd));
      i = sliceEnd;
    } else if (line.startsWith("**", i)) {
      const end = line.indexOf("**", i + 2);
      const sliceEnd = end === -1 ? line.length : end + 2;
      pushToken(out, "key", line.slice(i, sliceEnd));
      i = sliceEnd;
    } else {
      pushToken(out, "plain", line[i]);
      i += 1;
    }
  }
  return out;
}

export function tokenizeLine(
  line: string,
  lang: SyntaxLanguage,
): HighlightToken[] {
  if (!line || lang === "plain") {
    return [{ text: line, kind: "plain" }];
  }

  switch (lang) {
    case "json":
      return tokenizeJson(line);
    case "yaml":
      return tokenizeGeneric(line, {
        commentPrefix: ["#"],
        keywords: new Set(["true", "false", "null", "yes", "no"]),
        keyBefore: [":"],
      });
    case "toml":
      return tokenizeGeneric(line, {
        commentPrefix: ["#"],
        keywords: new Set(["true", "false"]),
        sectionHeaders: true,
        keyBefore: ["="],
      });
    case "ini":
      return tokenizeGeneric(line, {
        commentPrefix: ["#", ";"],
        keywords: new Set(["true", "false", "yes", "no", "on", "off"]),
        sectionHeaders: true,
        keyBefore: ["="],
      });
    case "shell":
      return tokenizeGeneric(line, {
        commentPrefix: ["#"],
        keywords: KEYWORDS.shell,
        vars: true,
      });
    case "dockerfile":
      return tokenizeGeneric(line, {
        commentPrefix: ["#"],
        keywords: KEYWORDS.dockerfile,
        vars: true,
      });
    case "nginx":
      return tokenizeGeneric(line, {
        commentPrefix: ["#"],
        keywords: KEYWORDS.nginx,
        vars: true,
      });
    case "javascript":
    case "typescript":
      return tokenizeGeneric(line, {
        commentPrefix: ["//"],
        keywords: KEYWORDS.js,
      });
    case "python":
      return tokenizeGeneric(line, {
        commentPrefix: ["#"],
        keywords: KEYWORDS.python,
      });
    case "rust":
      return tokenizeGeneric(line, {
        commentPrefix: ["//"],
        keywords: KEYWORDS.rust,
      });
    case "go":
      return tokenizeGeneric(line, {
        commentPrefix: ["//"],
        keywords: KEYWORDS.go,
      });
    case "sql":
      return tokenizeGeneric(line, {
        commentPrefix: ["--"],
        keywords: KEYWORDS.sql,
        caseInsensitiveKeywords: true,
      });
    case "html":
      return tokenizeHtml(line);
    case "css":
      return tokenizeGeneric(line, {
        commentPrefix: ["//"],
        keyBefore: [":"],
      });
    case "markdown":
      return tokenizeMarkdown(line);
    default:
      return [{ text: line, kind: "plain" }];
  }
}
