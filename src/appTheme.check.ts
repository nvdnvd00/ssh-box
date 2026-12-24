// Self-check for App Dark/Light/System theme logic. Run: node src/appTheme.check.ts
import {
  DEFAULT_THEME_CONFIG,
  parseThemeConfig,
  resolveEffectiveAppTheme,
  resolveEffectiveThemeMode,
  selectAppSurfaceTheme,
  setAppThemeMode,
  toggleAppThemeMode,
} from "./themes.ts";

function checkEqual<T>(actual: T, expected: T, why: string): void {
  if (actual !== expected) {
    throw new Error(`FAIL: ${why} (expected ${String(expected)}, got ${String(actual)})`);
  }
}

// 1. Toggling Dark -> Light -> Dark preserves terminal config completely
const base = {
  ...DEFAULT_THEME_CONFIG,
  appTheme: "obsidian-dark" as const,
  themeMode: "dark" as const,
  darkTheme: "obsidian-dark" as const,
  lightTheme: "zinc-light" as const,
  terminalPreset: "dracula" as const,
  fontFamily: "fira-code" as const,
  fontSize: 15,
  lineHeight: 1.4,
  letterSpacing: 1,
  cursorStyle: "underline" as const,
};

const toggledLight = toggleAppThemeMode(base, true);
checkEqual(toggledLight.themeMode, "light", "toggle from dark enters light");
checkEqual(toggledLight.appTheme, "zinc-light", "toggle uses default light theme");
checkEqual(toggledLight.terminalPreset, "dracula", "terminalPreset preserved");
checkEqual(toggledLight.fontFamily, "fira-code", "fontFamily preserved");
checkEqual(toggledLight.fontSize, 15, "fontSize preserved");
checkEqual(toggledLight.lineHeight, 1.4, "lineHeight preserved");
checkEqual(toggledLight.letterSpacing, 1, "letterSpacing preserved");
checkEqual(toggledLight.cursorStyle, "underline", "cursorStyle preserved");

const toggledBackDark = toggleAppThemeMode(toggledLight, false);
checkEqual(toggledBackDark.themeMode, "dark", "toggle from light enters dark");
checkEqual(toggledBackDark.appTheme, "obsidian-dark", "toggle restores dark theme");
checkEqual(toggledBackDark.terminalPreset, "dracula", "terminalPreset still preserved");

// 2. Remembers custom dark surface when toggling Dark -> Light -> Dark
const customDark = selectAppSurfaceTheme(base, "midnight-dark");
checkEqual(customDark.darkTheme, "midnight-dark", "darkTheme remembered");
checkEqual(customDark.themeMode, "dark", "themeMode set to dark");
const customDarkToLight = toggleAppThemeMode(customDark, true);
checkEqual(customDarkToLight.appTheme, "zinc-light", "switches to light surface");
checkEqual(customDarkToLight.darkTheme, "midnight-dark", "darkTheme kept intact");
const customDarkRestored = toggleAppThemeMode(customDarkToLight, true);
checkEqual(customDarkRestored.appTheme, "midnight-dark", "restores custom dark surface");

// 3. Remembers custom light surface when toggling Light -> Dark -> Light
const customLight = selectAppSurfaceTheme(customDark, "paper-light");
checkEqual(customLight.lightTheme, "paper-light", "lightTheme remembered");
checkEqual(customLight.themeMode, "light", "themeMode set to light");
checkEqual(customLight.darkTheme, "midnight-dark", "darkTheme kept intact");
const customLightToDark = toggleAppThemeMode(customLight, false);
checkEqual(customLightToDark.appTheme, "midnight-dark", "switches to remembered dark surface");
checkEqual(customLightToDark.lightTheme, "paper-light", "lightTheme kept intact");
const customLightRestored = toggleAppThemeMode(customLightToDark, false);
checkEqual(customLightRestored.appTheme, "paper-light", "restores custom light surface");
checkEqual(customLightRestored.terminalPreset, "dracula", "terminalPreset unchanged across roundtrip");

// 4. System mode resolves based on OS preference
const systemCfg = setAppThemeMode(customLight, "system", false);
checkEqual(systemCfg.themeMode, "system", "themeMode set to system");
checkEqual(systemCfg.appTheme, "paper-light", "system resolves light when OS prefers light");
checkEqual(resolveEffectiveThemeMode(systemCfg, true), "dark", "system mode resolves dark when OS dark");
checkEqual(resolveEffectiveAppTheme(systemCfg, true), "midnight-dark", "system resolves darkTheme");
checkEqual(resolveEffectiveThemeMode(systemCfg, false), "light", "system mode resolves light when OS light");
checkEqual(resolveEffectiveAppTheme(systemCfg, false), "paper-light", "system resolves lightTheme");

// 5. Legacy persisted configs parse cleanly without themeMode/darkTheme/lightTheme
const legacyLight = parseThemeConfig({
  appTheme: "zinc-light",
  accentColor: "cyan",
});
checkEqual(legacyLight.themeMode, "light", "legacy light infers themeMode=light");
checkEqual(legacyLight.lightTheme, "zinc-light", "legacy light infers lightTheme");
checkEqual(legacyLight.darkTheme, "obsidian-dark", "legacy light defaults darkTheme");
checkEqual(legacyLight.accentColor, "cyan", "legacy light keeps accentColor");

const legacyDark = parseThemeConfig({ appTheme: "stone-dark" });
checkEqual(legacyDark.themeMode, "dark", "legacy dark infers themeMode=dark");
checkEqual(legacyDark.darkTheme, "stone-dark", "legacy dark infers darkTheme");
checkEqual(legacyDark.lightTheme, "zinc-light", "legacy dark defaults lightTheme");

console.log("appTheme: all checks passed");
