import fs from "node:fs";
import path from "node:path";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      throw new Error(`Unexpected positional argument: ${token}`);
    }
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Missing value for flag --${key}`);
    }
    args[key] = value;
    i++;
  }
  return args;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractChangelogSection(rawChangelog, version) {
  const lines = rawChangelog.replace(/\r\n/g, "\n").split("\n");
  const cleanVer = version.trim().replace(/^[vV]/, "");
  const headerRe = new RegExp(`^##\\s+(?:\\[v?${escapeRegExp(cleanVer)}\\]|v?${escapeRegExp(cleanVer)}\\b)`);

  let capturing = false;
  const section = [];
  for (const line of lines) {
    if (headerRe.test(line)) {
      capturing = true;
      continue;
    }
    if (capturing && /^##\s+/.test(line)) {
      break;
    }
    if (capturing) {
      section.push(line);
    }
  }
  return section.join("\n").trim();
}

const HEADING_MAP = new Map([
  ["Added", "✨ Added"],
  ["Changed", "🔄 Changed"],
  ["Fixed", "🐛 Fixed"],
  ["Removed", "🗑️ Removed"],
  ["Security", "🔒 Security"],
]);

function enhanceSectionHeadings(markdown) {
  return markdown
    .split("\n")
    .map((line) => {
      const match = line.match(/^###\s+(.+?)\s*$/);
      if (!match) return line;
      const mapped = HEADING_MAP.get(match[1]);
      return mapped ? `### ${mapped}` : line;
    })
    .join("\n");
}

function buildDownloadsBlock(repo, tag) {
  const baseUrl = `https://github.com/${repo}/releases/download/${tag}`;
  return [
    "### ⬇️ Downloads",
    "",
    "| Platform | Installer / Package | Architecture | Notes |",
    "| :--- | :--- | :---: | :--- |",
    `| **macOS** | [ssh-box.dmg](${baseUrl}/ssh-box.dmg) | Universal (Apple Silicon & Intel) | If Gatekeeper blocks first launch: \`xattr -cr \"/Applications/SSH Box.app\"\` |`,
    `| **Windows** | [ssh-box-setup.exe](${baseUrl}/ssh-box-setup.exe) | \`x86_64\` | NSIS installer |`,
    `| **Linux (AppImage)** | [ssh-box.AppImage](${baseUrl}/ssh-box.AppImage) | \`x86_64\` | \`chmod +x ssh-box.AppImage && ./ssh-box.AppImage\` |`,
    `| **Linux (Debian / Ubuntu)** | [ssh-box.deb](${baseUrl}/ssh-box.deb) | \`x86_64\` | \`sudo apt install ./ssh-box.deb\` |`,
    "",
    `> **Auto-updater:** SSH Box automatically downloads updates in the background without interrupting active SSH sessions. Updater assets: [ssh-box.app.tar.gz](${baseUrl}/ssh-box.app.tar.gz) · [latest.json](${baseUrl}/latest.json)`,
    ">",
    "> **macOS Keychain note:** Because the macOS build is ad-hoc signed, updating asks for Keychain access at most once for `vault:master-key` — click **Always Allow**.",
  ].join("\n");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const version = (args.version || "").trim().replace(/^[vV]/, "");
  const repo = (args.repo || "").trim();
  const prevTag = (args["prev-tag"] || "").trim();
  const changelogPath = args.changelog || "CHANGELOG.md";
  const fallbackNotesPath = args["fallback-notes"];
  const outNotesPath = args["out-notes"];
  const outUpdaterNotesPath = args["out-updater-notes"];

  if (!version) throw new Error("--version is required");
  if (!repo) throw new Error("--repo is required");
  if (!outNotesPath) throw new Error("--out-notes is required");

  const tag = `v${version}`;
  const rawChangelog = fs.existsSync(changelogPath)
    ? fs.readFileSync(changelogPath, "utf8")
    : "";
  let rawNotes = extractChangelogSection(rawChangelog, version);

  if (!rawNotes && fallbackNotesPath && fs.existsSync(fallbackNotesPath)) {
    rawNotes = fs.readFileSync(fallbackNotesPath, "utf8").replace(/\r\n/g, "\n").trim();
  }

  if (outUpdaterNotesPath) {
    fs.mkdirSync(path.dirname(outUpdaterNotesPath), { recursive: true });
    fs.writeFileSync(outUpdaterNotesPath, rawNotes ? `${rawNotes}\n` : "", "utf8");
  }

  const parts = [];
  if (rawNotes) {
    parts.push(enhanceSectionHeadings(rawNotes));
    parts.push("---");
  }
  parts.push(buildDownloadsBlock(repo, tag));

  if (prevTag && prevTag !== tag) {
    parts.push(`**Full Changelog**: https://github.com/${repo}/compare/${prevTag}...${tag}`);
  }

  fs.mkdirSync(path.dirname(outNotesPath), { recursive: true });
  fs.writeFileSync(outNotesPath, `${parts.join("\n\n")}\n`, "utf8");
}

main();
