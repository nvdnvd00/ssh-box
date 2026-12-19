// Self-check for changelog parsing and upgrade resolution. Run: node src/changelog.check.ts
import {
  compareVersions,
  normalizeVersion,
  parseChangelogMarkdown,
  resolveUpgradeChangelog,
} from "./utils/changelog.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

function checkEqual<T>(actual: T, expected: T, why: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`FAIL: ${why} (got ${a}, expected ${b})`);
}

// 1. normalizeVersion
checkEqual(normalizeVersion("v0.2.6+build.12"), "0.2.6", "strip v and build metadata");
checkEqual(normalizeVersion("  V1.0.0-beta.1  "), "1.0.0-beta.1", "trim and strip V");
checkEqual(normalizeVersion("0.2.5"), "0.2.5", "plain semver unchanged");
checkEqual(normalizeVersion(""), "", "empty string unchanged");

// 2. compareVersions
checkEqual(compareVersions("0.2.6", "0.2.5"), 1, "patch greater");
checkEqual(compareVersions("0.2.5", "0.2.6"), -1, "patch less");
checkEqual(compareVersions("0.2.6", "v0.2.6+abc"), 0, "equal with prefix and build meta");
checkEqual(compareVersions("0.10.0", "0.2.9"), 1, "numeric segment comparison");
checkEqual(compareVersions("0.2.6-beta.1", "0.2.6"), -1, "prerelease < stable");
checkEqual(compareVersions("0.2.6-beta.2", "0.2.6-beta.10"), -1, "numeric prerelease");
checkEqual(compareVersions("1.0", "1.0.0"), 0, "trailing zero equality");

// 3. Parse real-style CHANGELOG.md with nested bullets and 'and earlier' section
const sampleChangelog = `# Changelog

All notable changes to **SSH Box** are documented in this file.

## [0.2.6] - 2026-12-19

### Added
- **SSH Jump Host (\`ProxyJump\`)**:
  - Real multi-hop bastion chaining.
  - Parses \`ProxyJump\` directives from \`~/.ssh/config\`.

### Changed
- Full Obsidian Dark and Zinc Light semantic CSS token coverage.

## [0.2.5] and earlier
- Automated GitHub Actions releases.
`;
const parsedSample = parseChangelogMarkdown(sampleChangelog);
check(parsedSample.length === 2, "expected 2 releases in sample changelog");
checkEqual(parsedSample[0].version, "0.2.6", "first release version");
checkEqual(parsedSample[0].date, "2026-12-19", "first release date");
checkEqual(parsedSample[0].source, "bundled", "first release source");
check(
  parsedSample[0].sections.some((s) => s.heading === "Added"),
  "expected Added section in 0.2.6",
);
check(
  parsedSample[0].sections[0].items.some((item) => item.children.length === 2),
  "expected nested bullet items in 0.2.6",
);
checkEqual(parsedSample[1].title, "0.2.5 and earlier", "and earlier title preserved");

// 4. Synthetic releases for upgrade resolution scenarios
const syntheticBundled = parseChangelogMarkdown(`# Changelog

## [0.3.0] - 2026-12-25
### Added
- Feature C

## [0.2.7] - 2026-12-21
### Fixed
- Bug B

## [0.2.6] - 2026-12-19
### Added
- Feature A
`);

// Scenario 1: Brand-new install -> do not show
const s1 = resolveUpgradeChangelog({
  currentVersion: "0.2.7",
  lastSeenVersion: "",
  isExistingInstall: false,
  bundledReleases: syntheticBundled,
  pendingUpdateMeta: null,
});
checkEqual(s1.shouldShow, false, "brand-new install should not show popup");

// Scenario 2: Pre-changelog existing install -> show popup for current version
const s2 = resolveUpgradeChangelog({
  currentVersion: "0.2.7",
  lastSeenVersion: "",
  isExistingInstall: true,
  bundledReleases: syntheticBundled,
  pendingUpdateMeta: null,
});
checkEqual(s2.shouldShow, true, "existing install should show popup");
checkEqual(s2.releases.length, 1, "existing install shows 1 release");
checkEqual(s2.releases[0].version, "0.2.7", "existing install matches current");

// Scenario 3: Normal single-version upgrade (0.2.6 -> 0.2.7)
const s3 = resolveUpgradeChangelog({
  currentVersion: "0.2.7",
  lastSeenVersion: "0.2.6",
  isExistingInstall: true,
  bundledReleases: syntheticBundled,
  pendingUpdateMeta: null,
});
checkEqual(s3.shouldShow, true, "normal upgrade shows popup");
checkEqual(s3.previousVersion, "0.2.6", "normal upgrade tracks previous version");
checkEqual(
  s3.releases.map((r) => r.version),
  ["0.2.7"],
  "normal upgrade shows only new version",
);

// Scenario 4: Multi-version jump (0.2.5 -> 0.3.0)
const s4 = resolveUpgradeChangelog({
  currentVersion: "0.3.0",
  lastSeenVersion: "0.2.5",
  isExistingInstall: true,
  bundledReleases: syntheticBundled,
  pendingUpdateMeta: null,
});
checkEqual(s4.shouldShow, true, "multi-version jump shows popup");
checkEqual(
  s4.releases.map((r) => r.version),
  ["0.3.0", "0.2.7", "0.2.6"],
  "multi-version jump includes intermediate versions",
);

// Scenario 5: Remote latest.json fallback when bundled CHANGELOG.md lacks current version
const s5 = resolveUpgradeChangelog({
  currentVersion: "0.3.1",
  lastSeenVersion: "0.3.0",
  isExistingInstall: true,
  bundledReleases: syntheticBundled,
  pendingUpdateMeta: {
    version: "0.3.1",
    previousVersion: "0.3.0",
    date: "2026-12-30T10:00:00Z",
    body: "### Fixed\n- Hotfix crash on Linux",
  },
});
checkEqual(s5.shouldShow, true, "remote fallback shows popup");
checkEqual(s5.releases.length, 1, "remote fallback yields 1 release");
checkEqual(s5.releases[0].source, "remote", "remote fallback marks source remote");
checkEqual(s5.releases[0].version, "0.3.1", "remote fallback version");
checkEqual(s5.releases[0].date, "2026-12-30", "remote fallback date");
checkEqual(s5.releases[0].sections[0].heading, "Fixed", "remote fallback section");

// Scenario 6: Same version & downgrade (dev build) -> do not show
const s6Same = resolveUpgradeChangelog({
  currentVersion: "0.2.7",
  lastSeenVersion: "0.2.7",
  isExistingInstall: true,
  bundledReleases: syntheticBundled,
  pendingUpdateMeta: null,
});
checkEqual(s6Same.shouldShow, false, "same version should not show popup");

const s6Down = resolveUpgradeChangelog({
  currentVersion: "0.2.1",
  lastSeenVersion: "0.2.7",
  isExistingInstall: true,
  bundledReleases: syntheticBundled,
  pendingUpdateMeta: null,
});
checkEqual(s6Down.shouldShow, false, "downgrade should not show popup");

console.log("changelog.check: all checks passed");
