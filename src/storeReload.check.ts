// Self-check for external store reload helpers. Run: node src/storeReload.check.ts
import { DEFAULT_APP_SETTINGS, DEFAULT_THEME_CONFIG } from "./themes.ts";
import {
  keepReferenceIfEqual,
  resolveExternalUiSettings,
  serializeUiSettingsPayload,
} from "./utils/storeReload.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

function checkEqual<T>(actual: T, expected: T, why: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`FAIL: ${why} (got ${a}, expected ${b})`);
  }
}

// 1. keepReferenceIfEqual preserves object identity on deep equality
const prevHosts = [{ id: "custom:1", alias: "api", port: 22 }];
const sameHosts = [{ id: "custom:1", alias: "api", port: 22 }];
const diffHosts = [{ id: "custom:1", alias: "api-v2", port: 22 }];

check(
  keepReferenceIfEqual(prevHosts, sameHosts) === prevHosts,
  "deep-equal array should return exact prev reference",
);
check(
  keepReferenceIfEqual(prevHosts, diffHosts) === diffHosts,
  "changed array should return next reference",
);

// 2. Empty or null disk payload returns null
check(
  resolveExternalUiSettings(null, DEFAULT_THEME_CONFIG, DEFAULT_APP_SETTINGS, "0.5.1") === null,
  "null disk payload returns null",
);
check(
  resolveExternalUiSettings({}, DEFAULT_THEME_CONFIG, DEFAULT_APP_SETTINGS, "0.5.1") === null,
  "empty disk payload returns null",
);

// 3. Partial settings.json preserves current theme and detects settings change
const partial = resolveExternalUiSettings(
  { settings: { language: "en" } },
  DEFAULT_THEME_CONFIG,
  DEFAULT_APP_SETTINGS,
  "0.5.1",
);
check(partial !== null, "partial payload resolves");
check(partial!.themeChanged === false, "omitted theme stays unchanged");
check(partial!.settingsChanged === true, "updated language marks settingsChanged");
checkEqual(partial!.nextTheme, DEFAULT_THEME_CONFIG, "current theme preserved");
checkEqual(partial!.nextSettings.language, "en", "language updated from disk");
checkEqual(partial!.nextLastSeen, "0.5.1", "lastSeenVersion preserved when omitted");
checkEqual(
  partial!.serialized,
  serializeUiSettingsPayload(partial!.nextTheme, partial!.nextSettings, "0.5.1"),
  "serialized payload matches canonical helper for write-back suppression",
);

// 4. External theme + lastSeenVersion change
const full = resolveExternalUiSettings(
  {
    theme: { fontSize: 16 },
    settings: { language: DEFAULT_APP_SETTINGS.language },
    lastSeenVersion: "v0.5.2+build.3",
  },
  DEFAULT_THEME_CONFIG,
  DEFAULT_APP_SETTINGS,
  "0.5.1",
);
check(full !== null, "full payload resolves");
check(full!.themeChanged === true, "fontSize change marks themeChanged");
check(full!.settingsChanged === false, "identical settings stays false");
checkEqual(full!.nextTheme.fontSize, 16, "theme fontSize updated");
checkEqual(full!.nextLastSeen, "0.5.2", "lastSeenVersion normalized");

console.log("storeReload.check.ts passed");
