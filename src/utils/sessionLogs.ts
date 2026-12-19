import { classifyDockerLogLine, stripAnsiCodes } from "./dockerLogs.ts";

export type LogLevelFilter = "all" | "error" | "warn" | "info";

export interface SessionLogLine {
  lineNumber: number;
  text: string;
  level: "error" | "warn" | "info" | "default";
}

export function filterSessionLogLines(
  lines: string[],
  query: string,
  levelFilter: LogLevelFilter,
): SessionLogLine[] {
  const q = query.trim().toLowerCase();
  const out: SessionLogLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    const clean = stripAnsiCodes(lines[i]);
    const level = classifyDockerLogLine(clean);
    if (levelFilter !== "all" && level !== levelFilter) {
      continue;
    }
    if (q && !clean.toLowerCase().includes(q)) {
      continue;
    }
    out.push({
      lineNumber: i + 1,
      text: clean,
      level,
    });
  }

  return out;
}
