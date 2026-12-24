// Self-check for Machine Note Markdown utility. Run: node src/machineNote.check.ts
import {
  hasNoteContent,
  parseInlineTokens,
  parseMarkdownBlocks,
  toggleMarkdownTaskAtLine,
} from "./utils/markdownNote.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

// 1. hasNoteContent
check(!hasNoteContent(""), "empty string has no note content");
check(!hasNoteContent("   \n\t  "), "whitespace has no note content");
check(!hasNoteContent(undefined), "undefined has no note content");
check(hasNoteContent("hello"), "non-empty string has note content");

// 2. Inline tokens & link sanitization
const inline = parseInlineTokens(
  "Run **deploy** *now* with `systemctl` ~~old~~ [docs](https://example.com) and [bad](javascript:alert(1))",
);
check(
  inline.some((t) => t.type === "bold" && t.value === "deploy"),
  "parses bold token",
);
check(
  inline.some((t) => t.type === "italic" && t.value === "now"),
  "parses italic token",
);
check(
  inline.some((t) => t.type === "code" && t.value === "systemctl"),
  "parses inline code token",
);
check(
  inline.some((t) => t.type === "strike" && t.value === "old"),
  "parses strikethrough token",
);
check(
  inline.some(
    (t) =>
      t.type === "link" &&
      t.label === "docs" &&
      t.href === "https://example.com",
  ),
  "allows https links",
);
check(
  !inline.some((t) => t.type === "link" && t.href.includes("javascript:")),
  "rejects javascript: links",
);
check(
  inline.some((t) => t.type === "text" && t.value.includes("[bad](javascript:alert(1))")),
  "renders unsafe link as plain text",
);

// 3. Block parsing: headings, blockquote, hr, table, code fence, task list
const sample = [
  "# Server Runbook",
  "## Services",
  "### Notes",
  "Line one",
  "Line two",
  "> Warning: prod node",
  "---",
  "| Service | Port |",
  "| --- | --- |",
  "| nginx | 443 |",
  "| api | 8080 |",
  "```bash",
  "- [ ] inside code fence",
  "systemctl status nginx",
  "```",
  "- [ ] Check disk",
  "- [x] Rotate logs",
  "- Plain bullet",
].join("\n");

const blocks = parseMarkdownBlocks(sample);
check(
  blocks[0]?.type === "heading" && blocks[0].level === 1 && blocks[0].text === "Server Runbook",
  "parses h1",
);
check(
  blocks[1]?.type === "heading" && blocks[1].level === 2,
  "parses h2",
);
check(
  blocks[2]?.type === "heading" && blocks[2].level === 3,
  "parses h3",
);
check(
  blocks[3]?.type === "paragraph" && blocks[3].text === "Line one\nLine two",
  "joins paragraph lines",
);
check(
  blocks[4]?.type === "blockquote" && blocks[4].lines[0] === "Warning: prod node",
  "parses blockquote",
);
check(blocks[5]?.type === "hr", "parses hr");
check(
  blocks[6]?.type === "table" &&
    blocks[6].headers.join(",") === "Service,Port" &&
    blocks[6].rows.length === 2 &&
    blocks[6].rows[1][1] === "8080",
  "parses pipe table",
);
check(
  blocks[7]?.type === "code" &&
    blocks[7].lang === "bash" &&
    blocks[7].code.includes("systemctl status nginx"),
  "parses fenced code block with lang",
);
check(
  blocks[8]?.type === "list" &&
    !blocks[8].ordered &&
    blocks[8].items.length === 3 &&
    blocks[8].items[0].checked === false &&
    blocks[8].items[0].lineIndex === 15 &&
    blocks[8].items[1].checked === true &&
    blocks[8].items[1].lineIndex === 16 &&
    blocks[8].items[2].checked === undefined,
  "parses task list items with exact 0-based line indices",
);

// 4. toggleMarkdownTaskAtLine
const checkedOnce = toggleMarkdownTaskAtLine(sample, 15);
check(
  checkedOnce.split("\n")[15] === "- [x] Check disk",
  "toggles unchecked task to checked",
);
const uncheckedAgain = toggleMarkdownTaskAtLine(checkedOnce, 15);
check(
  uncheckedAgain.split("\n")[15] === "- [ ] Check disk",
  "toggles checked task back to unchecked",
);
const toggledInsideFence = toggleMarkdownTaskAtLine(sample, 12);
check(
  toggledInsideFence === sample,
  "does not toggle task-like line inside fenced code block",
);
const toggledHeading = toggleMarkdownTaskAtLine(sample, 0);
check(
  toggledHeading === sample,
  "does not modify non-task lines",
);

// CRLF support
const crlfDoc = "```sh\r\n- [ ] fake\r\n```\r\n- [ ] real";
const crlfToggled = toggleMarkdownTaskAtLine(crlfDoc, 3);
check(
  crlfToggled.split("\n")[3] === "- [x] real",
  "toggles task correctly on CRLF input",
);

console.log("machineNote.check.ts passed");
