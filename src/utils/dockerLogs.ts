const ANSI_ESCAPE_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const ERROR_LEVEL_RE = /\b(ERROR|ERR|FATAL|PANIC|CRITICAL|EXCEPTION)\b/i;
const WARN_LEVEL_RE = /\b(WARN|WARNING)\b/i;
const INFO_LEVEL_RE = /\b(INFO)\b/i;

export type DockerLogLevel = "error" | "warn" | "info" | "default";

export function stripAnsiCodes(input: string): string {
  return input.replace(ANSI_ESCAPE_RE, "");
}

export function classifyDockerLogLine(line: string): DockerLogLevel {
  const clean = stripAnsiCodes(line);
  if (ERROR_LEVEL_RE.test(clean)) return "error";
  if (WARN_LEVEL_RE.test(clean)) return "warn";
  if (INFO_LEVEL_RE.test(clean)) return "info";
  return "default";
}

export function appendDockerLogChunk(
  lines: string[],
  remainder: string,
  chunk: string,
  maxLines = 5000,
): { lines: string[]; remainder: string; addedCount: number } {
  if (!chunk) {
    return { lines, remainder, addedCount: 0 };
  }
  const combined = (remainder + chunk).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const parts = combined.split("\n");
  const nextRemainder = parts.pop() ?? "";
  if (parts.length === 0) {
    return { lines, remainder: nextRemainder, addedCount: 0 };
  }
  const cap = Math.max(1, maxLines);
  const merged = lines.concat(parts);
  const nextLines = merged.length > cap ? merged.slice(merged.length - cap) : merged;
  return {
    lines: nextLines,
    remainder: nextRemainder,
    addedCount: parts.length,
  };
}

export function filterDockerLogLines(lines: string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return lines;
  return lines.filter((line) => stripAnsiCodes(line).toLowerCase().includes(q));
}
