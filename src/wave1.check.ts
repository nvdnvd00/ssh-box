// Self-check for Wave 1 utilities. Run: node src/wave1.check.ts
import {
  buildQuickConnectHost,
  parseQuickConnectInput,
} from "./utils/quickConnect.ts";
import {
  findTerminalMatches,
  pickNextMatchIndex,
} from "./utils/terminalSearch.ts";
import {
  detectLanguageFromFilename,
  tokenizeLine,
  type SyntaxLanguage,
} from "./utils/syntaxHighlight.ts";
import {
  extractSnippetVariableDefs,
  extractSnippetVariables,
  interpolateSnippetVariables,
} from "./i18n.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

// 1. Quick Connect parser
const qc1 = parseQuickConnectInput("root@10.0.0.5");
check(
  qc1 !== null && qc1.user === "root" && qc1.hostname === "10.0.0.5" && qc1.port === 22,
  "user@ip should parse with default port 22",
);

const qc2 = parseQuickConnectInput("dev@api.example.com:2222");
check(
  qc2 !== null && qc2.user === "dev" && qc2.hostname === "api.example.com" && qc2.port === 2222 && qc2.display === "dev@api.example.com:2222",
  "user@host:port should preserve user, host, port and display",
);

const qc3 = parseQuickConnectInput("ssh -p 2200 -l ubuntu srv.io");
check(
  qc3 !== null && qc3.user === "ubuntu" && qc3.hostname === "srv.io" && qc3.port === 2200,
  "ssh -p -l host should parse flags",
);

const qc4 = parseQuickConnectInput("ssh ubuntu@srv.io -p2201");
check(
  qc4 !== null && qc4.user === "ubuntu" && qc4.hostname === "srv.io" && qc4.port === 2201,
  "ssh user@host -pPORT should parse compact -p flag",
);

const qc5 = parseQuickConnectInput("[::1]:2222");
check(
  qc5 !== null && qc5.user === "root" && qc5.hostname === "::1" && qc5.port === 2222,
  "bracketed IPv6 with port should parse",
);

const qc6 = parseQuickConnectInput("192.168.1.50");
check(
  qc6 !== null && qc6.user === "root" && qc6.hostname === "192.168.1.50" && qc6.port === 22,
  "bare IPv4 should parse with default root user",
);

check(parseQuickConnectInput("prod") === null, "plain single word must not trigger quick connect");
check(parseQuickConnectInput("nginx") === null, "single word search must not trigger quick connect");
check(parseQuickConnectInput("root@host:99999") === null, "out-of-range port must return null");
check(parseQuickConnectInput("root@host:0") === null, "port 0 must return null");

const transient = buildQuickConnectHost(qc2!);
check(transient.id.startsWith("quick:"), "transient host id must start with quick:");
check(transient.port === 2222 && transient.user === "dev", "transient host must copy target fields");

// 2. Parameterized Snippets with default values
const snippet = "curl http://{{host}}:{{port:8080}}/health?env={{env:prod}}&x={{host}}";
const defs = extractSnippetVariableDefs(snippet);
check(defs.length === 3, "should deduplicate repeated variables");
check(defs[0].name === "host" && defs[0].defaultValue === "", "host has no default");
check(defs[1].name === "port" && defs[1].defaultValue === "8080", "port default should be 8080");
check(defs[2].name === "env" && defs[2].defaultValue === "prod", "env default should be prod");
check(
  JSON.stringify(extractSnippetVariables(snippet)) === JSON.stringify(["host", "port", "env"]),
  "extractSnippetVariables stays backward-compatible",
);
check(
  interpolateSnippetVariables(snippet, { host: "localhost", port: "", env: "staging" }) ===
    "curl http://localhost:8080/health?env=staging&x=localhost",
  "empty override should fall back to default while explicit override wins",
);

// 3. Terminal advanced search
const lines = [
  "INFO booting service auth",
  "error: AUTH failed for auth-svc",
  "Error code=503 retries=3",
];
const r1 = findTerminalMatches(lines, "auth", { caseSensitive: false, regex: false, wholeWord: false });
check(r1.error === null && r1.matches.length === 3, "case-insensitive substring should find 3 matches");

const r2 = findTerminalMatches(lines, "auth", { caseSensitive: true, regex: false, wholeWord: false });
check(r2.matches.length === 2, "case-sensitive search should skip AUTH");

const r3 = findTerminalMatches(lines, "error", { caseSensitive: false, regex: false, wholeWord: true });
check(r3.matches.length === 2, "whole-word search should match error and Error");

const r4 = findTerminalMatches(lines, "code=\\d+", { caseSensitive: false, regex: true, wholeWord: false });
check(r4.matches.length === 1 && r4.matches[0].length === 8, "regex match length must match captured span");

const rZero = findTerminalMatches(lines, "^", { caseSensitive: false, regex: true, wholeWord: false });
check(rZero.error === null && rZero.matches.length === 0, "zero-length regex must not infinite-loop");

const rBad = findTerminalMatches(lines, "[unclosed", { caseSensitive: false, regex: true, wholeWord: false });
check(rBad.error !== null && rBad.matches.length === 0, "invalid regex must return error safely");

check(pickNextMatchIndex(r1.matches, { row: -1, col: -1 }, "next") === 0, "next from start picks index 0");
check(pickNextMatchIndex(r1.matches, r1.matches[2], "next") === 0, "next past last wraps to 0");
check(pickNextMatchIndex(r1.matches, { row: -1, col: -1 }, "prev") === 2, "prev from start wraps to last");
check(pickNextMatchIndex([], { row: 0, col: 0 }, "next") === -1, "empty matches returns -1");

// 4. Syntax highlighter detection + exact text concatenation invariant
check(detectLanguageFromFilename("Dockerfile") === "dockerfile", "detects Dockerfile");
check(detectLanguageFromFilename("nginx.conf") === "nginx", "detects nginx.conf");
check(detectLanguageFromFilename("docker-compose.yml") === "yaml", "detects yaml");
check(detectLanguageFromFilename("config.json") === "json", "detects json");
check(detectLanguageFromFilename("deploy.sh") === "shell", "detects shell");
check(detectLanguageFromFilename(".env.local") === "ini", "detects .env.local");
check(detectLanguageFromFilename("main.rs") === "rust", "detects rust");
check(detectLanguageFromFilename("app.tsx") === "typescript", "detects tsx");
check(detectLanguageFromFilename("notes.txt") === "plain", "defaults unknown to plain");

const sampleLines: Record<SyntaxLanguage, string> = {
  plain: "hello world 123",
  shell: 'export APP_NAME="ssh-box" # comment with $HOME',
  json: '  "port": 22, "enabled": true, "note": "ok"',
  yaml: "  image: nginx:latest # web server",
  toml: '[server] # section\nport = 8080',
  ini: "; comment\nPermitRootLogin = no",
  nginx: "    proxy_pass http://127.0.0.1:8080; # backend",
  dockerfile: 'FROM alpine:3.20 # base\nENV FOO="bar"',
  javascript: 'const msg = "hi"; // greeting 42',
  typescript: 'export type Mode = "fast" | "safe"; // comment',
  python: "def greet(name): return f'hi {name}' # py",
  rust: 'pub fn main() { let x = 42; // ok }',
  go: 'package main // go entry',
  sql: "SELECT id, name FROM users WHERE active = 1; -- query",
  html: '<!-- c --><div class="box">hi</div>',
  css: "  color: #fff; font-size: 12px;",
  markdown: "# Heading with `code` and **bold**",
};

for (const [lang, text] of Object.entries(sampleLines) as [SyntaxLanguage, string][]) {
  const tokens = tokenizeLine(text, lang);
  const joined = tokens.map((t) => t.text).join("");
  check(joined === text, `tokenizeLine(${lang}) must preserve exact text`);
}

console.log("wave1: all checks passed");
