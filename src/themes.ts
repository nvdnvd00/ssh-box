import type { ITheme } from "@xterm/xterm";
import { parseShortcutOverrides } from "./shortcuts.ts";
import {
  DEFAULT_HIGHLIGHT_RULES,
  sanitizeHighlightRules,
  type KeywordHighlightRule,
} from "./utils/highlightRules.ts";

export type AppThemeMode = "dark" | "light" | "system";

export type AppThemeId =
  | "zinc-dark"
  | "obsidian-dark"
  | "stone-dark"
  | "midnight-dark"
  | "zinc-light"
  | "paper-light";

export type AccentColorId =
  | "emerald"
  | "cyan"
  | "violet"
  | "amber"
  | "rose"
  | "monokai";

export type TerminalPresetId =
  | "monokai"
  | "tokyo-night"
  | "catppuccin-mocha"
  | "dracula"
  | "one-dark"
  | "nord"
  | "obsidian"
  | "solarized-light";

export type TerminalCursorStyle = "block" | "bar" | "underline";

export type TerminalFontFamilyId =
  | "jetbrains"
  | "sf-mono"
  | "menlo"
  | "fira-code"
  | "system-mono";

export interface AppThemeConfig {
  appTheme: AppThemeId;
  themeMode: AppThemeMode;
  darkTheme: AppThemeId;
  lightTheme: AppThemeId;
  accentColor: AccentColorId;
}

export interface TerminalThemeConfig {
  terminalPreset: TerminalPresetId;
  fontFamily: TerminalFontFamilyId;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  cursorStyle: TerminalCursorStyle;
}

export type AppLanguage = "vi" | "en";

export interface AppSettingsConfig {
  language: AppLanguage;
  fastSyncEnabled: boolean;
  connectionTimeoutSecs: number;
  snippetTimeoutSecs: number;
  keepAliveEnabled: boolean;
  keepAliveIntervalSecs: number;
  dashboardRefreshSecs: number;
  temperatureUnit: "C" | "F";
  autoOpenMonitorOnSsh: boolean;
  copyOnSelect: boolean;
  /** Shell id from `list_local_shells`; "" = platform default */
  localShell: string;
  tmuxSshEnabled: boolean;
  tmuxLocalEnabled: boolean;
  autoReconnectEnabled: boolean;
  highlightRulesEnabled: boolean;
  highlightRules: KeywordHighlightRule[];
  /** Shortcut id → combo the user picked; "" = unbound. Absent ids use the platform default. */
  shortcuts: Record<string, string>;
  aiAgentEnabled: boolean;
  aiDefaultRuntime: "claude" | "codex" | "opencode";
  aiExecutionPolicy: "suggestOnly" | "askAll" | "autoReadOnly";
  aiProtectProdHosts: boolean;
  cliPolicy: CliPolicyMode;
  aiClaudePath: string;
  aiCodexPath: string;
  aiOpencodePath: string;
  aiPreferredMode: "sidebar" | "tui";
  aiSidebarBackend: "llm" | "acp";
  aiLlmProvider: "ollama" | "openaiCompatible" | "anthropic" | "minimax";
  aiLlmBaseUrl: string;
  aiLlmModel: string;
  aiAcpRuntime: "opencode" | "gemini" | "claudeAcp" | "codexAcp";
}

export interface ThemeConfig extends AppThemeConfig, TerminalThemeConfig {}

export interface AppThemeMeta {
  id: AppThemeId;
  name: string;
  subtitle: string;
  mode: "dark" | "light";
  bgHex: string;
  sidebarHex: string;
  cardHex: string;
  secondaryHex: string;
  accentHex: string;
  borderHex: string;
  fgHex: string;
  mutedFgHex: string;
  tintHex: string;
  swatches: [string, string, string, string];
}

export interface AccentColorMeta {
  id: AccentColorId;
  name: string;
  swatchHex: string;
  chartStroke: string;
  chartFill: string;
}

export interface TerminalPresetMeta {
  id: TerminalPresetId;
  name: string;
  badge?: string;
  mode: "dark" | "light";
  swatches: [string, string, string, string, string];
  theme: ITheme;
}

export const TERMINAL_FONT_FAMILIES: {
  id: TerminalFontFamilyId;
  label: string;
  cssValue: string;
}[] = [
  {
    id: "sf-mono",
    label: "SF Mono",
    cssValue:
      '"SF Mono", "JetBrainsMono Nerd Font", "JetBrainsMono Nerd Font Mono", "Hack Nerd Font", Menlo, Monaco, "Courier New", monospace',
  },
  {
    id: "jetbrains",
    label: "JetBrains Mono",
    cssValue:
      '"JetBrainsMono Nerd Font", "JetBrainsMono Nerd Font Mono", "JetBrains Mono", "SF Mono", "Hack Nerd Font", Menlo, Monaco, "Courier New", monospace',
  },
  {
    id: "menlo",
    label: "Menlo Regular",
    cssValue:
      'Menlo, "JetBrainsMono Nerd Font", "Hack Nerd Font", Monaco, "SF Mono", "Courier New", monospace',
  },
  {
    id: "fira-code",
    label: "Fira Code",
    cssValue:
      '"FiraCode Nerd Font", "Fira Code", "Hack Nerd Font", "JetBrainsMono Nerd Font", "JetBrains Mono", Menlo, monospace',
  },
  {
    id: "system-mono",
    label: "System Monospace",
    cssValue:
      'ui-monospace, SFMono-Regular, "SF Mono", "JetBrainsMono Nerd Font", "Hack Nerd Font", Menlo, Monaco, Consolas, monospace',
  },
];

export function resolveTerminalFontCss(id?: TerminalFontFamilyId): string {
  return (
    TERMINAL_FONT_FAMILIES.find((f) => f.id === id)?.cssValue ??
    TERMINAL_FONT_FAMILIES[0].cssValue
  );
}

export const APP_THEMES: AppThemeMeta[] = [
  {
    id: "zinc-dark",
    name: "Zinc",
    subtitle: "Modern Neutral Dark",
    mode: "dark",
    bgHex: "#09090b",
    sidebarHex: "#070709",
    cardHex: "#121216",
    secondaryHex: "#1b1b21",
    accentHex: "#272730",
    borderHex: "#3f3f46",
    fgHex: "#fafafa",
    mutedFgHex: "#a1a1aa",
    tintHex: "#a1a1aa",
    swatches: ["#09090b", "#1b1b21", "#3f3f46", "#a1a1aa"],
  },
  {
    id: "obsidian-dark",
    name: "Obsidian",
    subtitle: "Deep Slate Dark",
    mode: "dark",
    bgHex: "#0b0e14",
    sidebarHex: "#080a0f",
    cardHex: "#101520",
    secondaryHex: "#171f30",
    accentHex: "#222d42",
    borderHex: "#334155",
    fgHex: "#f1f5f9",
    mutedFgHex: "#94a3b8",
    tintHex: "#38bdf8",
    swatches: ["#0b0e14", "#171f30", "#334155", "#38bdf8"],
  },
  {
    id: "stone-dark",
    name: "Carbon",
    subtitle: "Warm Graphite Dark",
    mode: "dark",
    bgHex: "#111010",
    sidebarHex: "#0c0a09",
    cardHex: "#181615",
    secondaryHex: "#24201e",
    accentHex: "#312c29",
    borderHex: "#44403c",
    fgHex: "#fafaf9",
    mutedFgHex: "#a8a29e",
    tintHex: "#f59e0b",
    swatches: ["#111010", "#24201e", "#44403c", "#d6d3d1"],
  },
  {
    id: "midnight-dark",
    name: "Midnight",
    subtitle: "Deep Indigo Dark",
    mode: "dark",
    bgHex: "#0b0a12",
    sidebarHex: "#07060d",
    cardHex: "#12101e",
    secondaryHex: "#1d1930",
    accentHex: "#2b2546",
    borderHex: "#3b3260",
    fgHex: "#f5f3ff",
    mutedFgHex: "#a59ec4",
    tintHex: "#8b5cf6",
    swatches: ["#0b0a12", "#1d1930", "#3b3260", "#a78bfa"],
  },
  {
    id: "zinc-light",
    name: "Daylight",
    subtitle: "Clean Light Surface",
    mode: "light",
    bgHex: "#f8fafc",
    sidebarHex: "#f1f5f9",
    cardHex: "#ffffff",
    secondaryHex: "#e2e8f0",
    accentHex: "#cbd5e1",
    borderHex: "#cbd5e1",
    fgHex: "#0f172a",
    mutedFgHex: "#64748b",
    tintHex: "#0284c7",
    swatches: ["#ffffff", "#e2e8f0", "#94a3b8", "#0f172a"],
  },
  {
    id: "paper-light",
    name: "Paper",
    subtitle: "Warm Light Surface",
    mode: "light",
    bgHex: "#faf8f5",
    sidebarHex: "#f3efe9",
    cardHex: "#ffffff",
    secondaryHex: "#ece7df",
    accentHex: "#e2dcd2",
    borderHex: "#dcd5ca",
    fgHex: "#1c1917",
    mutedFgHex: "#57534e",
    tintHex: "#b45309",
    swatches: ["#ffffff", "#ece7df", "#a8a29e", "#1c1917"],
  },
];

export const ACCENT_COLORS: AccentColorMeta[] = [
  {
    id: "emerald",
    name: "Emerald",
    swatchHex: "#10b981",
    chartStroke: "#34d399",
    chartFill: "rgba(52, 211, 153, 0.15)",
  },
  {
    id: "cyan",
    name: "Ocean Cyan",
    swatchHex: "#06b6d4",
    chartStroke: "#22d3ee",
    chartFill: "rgba(34, 211, 238, 0.15)",
  },
  {
    id: "violet",
    name: "Royal Violet",
    swatchHex: "#8b5cf6",
    chartStroke: "#a78bfa",
    chartFill: "rgba(167, 139, 250, 0.15)",
  },
  {
    id: "amber",
    name: "Solar Amber",
    swatchHex: "#f59e0b",
    chartStroke: "#fbbf24",
    chartFill: "rgba(251, 191, 36, 0.15)",
  },
  {
    id: "rose",
    name: "Crimson Rose",
    swatchHex: "#f43f5e",
    chartStroke: "#fb7185",
    chartFill: "rgba(251, 113, 133, 0.15)",
  },
  {
    id: "monokai",
    name: "Lime Green",
    swatchHex: "#a9dc76",
    chartStroke: "#a9dc76",
    chartFill: "rgba(169, 220, 118, 0.16)",
  },
];

export const TERMINAL_PRESETS: TerminalPresetMeta[] = [
  {
    id: "tokyo-night",
    name: "Tokyo Night",
    badge: "Default",
    mode: "dark",
    swatches: ["#f7768e", "#9ece6a", "#e0af68", "#bb9af7", "#7aa2f7"],
    theme: {
      background: "#16161e",
      foreground: "#c0caf5",
      cursor: "#c0caf5",
      cursorAccent: "#16161e",
      selectionBackground: "rgba(122, 162, 247, 0.28)",
      black: "#15161e",
      red: "#f7768e",
      green: "#9ece6a",
      yellow: "#e0af68",
      blue: "#7aa2f7",
      magenta: "#bb9af7",
      cyan: "#7dcfff",
      white: "#a9b1d6",
      brightBlack: "#414868",
      brightRed: "#f7768e",
      brightGreen: "#9ece6a",
      brightYellow: "#e0af68",
      brightBlue: "#7aa2f7",
      brightMagenta: "#bb9af7",
      brightCyan: "#7dcfff",
      brightWhite: "#c0caf5",
    },
  },
  {
    id: "monokai",
    name: "Monokai Pro",
    mode: "dark",
    swatches: ["#ff6188", "#a9dc76", "#ffd866", "#ab9df2", "#78dce8"],
    theme: {
      background: "#19181a",
      foreground: "#fcfcfa",
      cursor: "#ffd866",
      cursorAccent: "#19181a",
      selectionBackground: "rgba(255, 216, 102, 0.24)",
      black: "#221f22",
      red: "#ff6188",
      green: "#a9dc76",
      yellow: "#ffd866",
      blue: "#fc9867",
      magenta: "#ab9df2",
      cyan: "#78dce8",
      white: "#fcfcfa",
      brightBlack: "#727072",
      brightRed: "#ff6188",
      brightGreen: "#a9dc76",
      brightYellow: "#ffd866",
      brightBlue: "#fc9867",
      brightMagenta: "#ab9df2",
      brightCyan: "#78dce8",
      brightWhite: "#ffffff",
    },
  },
  {
    id: "catppuccin-mocha",
    name: "Catppuccin Mocha",
    mode: "dark",
    swatches: ["#f38ba8", "#a6e3a1", "#f9e2af", "#cba6f7", "#89b4fa"],
    theme: {
      background: "#1e1e2e",
      foreground: "#cdd6f4",
      cursor: "#f5e0dc",
      cursorAccent: "#1e1e2e",
      selectionBackground: "rgba(203, 166, 247, 0.25)",
      black: "#45475a",
      red: "#f38ba8",
      green: "#a6e3a1",
      yellow: "#f9e2af",
      blue: "#89b4fa",
      magenta: "#f5c2e7",
      cyan: "#94e2d5",
      white: "#bac2de",
      brightBlack: "#585b70",
      brightRed: "#f38ba8",
      brightGreen: "#a6e3a1",
      brightYellow: "#f9e2af",
      brightBlue: "#89b4fa",
      brightMagenta: "#cba6f7",
      brightCyan: "#89dceb",
      brightWhite: "#ffffff",
    },
  },
  {
    id: "dracula",
    name: "Dracula",
    mode: "dark",
    swatches: ["#ff5555", "#50fa7b", "#f1fa8c", "#ff79c6", "#8be9fd"],
    theme: {
      background: "#1e1f29",
      foreground: "#f8f8f2",
      cursor: "#ff79c6",
      cursorAccent: "#1e1f29",
      selectionBackground: "rgba(189, 147, 249, 0.28)",
      black: "#21222c",
      red: "#ff5555",
      green: "#50fa7b",
      yellow: "#f1fa8c",
      blue: "#bd93f9",
      magenta: "#ff79c6",
      cyan: "#8be9fd",
      white: "#f8f8f2",
      brightBlack: "#6272a4",
      brightRed: "#ff6e6e",
      brightGreen: "#69ff94",
      brightYellow: "#ffffa5",
      brightBlue: "#d6acff",
      brightMagenta: "#ff92df",
      brightCyan: "#a4ffff",
      brightWhite: "#ffffff",
    },
  },
  {
    id: "one-dark",
    name: "One Dark Pro",
    mode: "dark",
    swatches: ["#e06c75", "#98c379", "#e5c07b", "#c678dd", "#61afef"],
    theme: {
      background: "#1e222a",
      foreground: "#abb2bf",
      cursor: "#528bff",
      cursorAccent: "#1e222a",
      selectionBackground: "rgba(97, 175, 239, 0.25)",
      black: "#282c34",
      red: "#e06c75",
      green: "#98c379",
      yellow: "#e5c07b",
      blue: "#61afef",
      magenta: "#c678dd",
      cyan: "#56b6c2",
      white: "#abb2bf",
      brightBlack: "#5c6370",
      brightRed: "#e06c75",
      brightGreen: "#98c379",
      brightYellow: "#d19a66",
      brightBlue: "#61afef",
      brightMagenta: "#c678dd",
      brightCyan: "#56b6c2",
      brightWhite: "#ffffff",
    },
  },
  {
    id: "nord",
    name: "Nord Frost",
    mode: "dark",
    swatches: ["#bf616a", "#a3be8c", "#ebcb8b", "#b48ead", "#88c0d0"],
    theme: {
      background: "#2e3440",
      foreground: "#d8dee9",
      cursor: "#88c0d0",
      cursorAccent: "#2e3440",
      selectionBackground: "rgba(136, 192, 208, 0.25)",
      black: "#3b4252",
      red: "#bf616a",
      green: "#a3be8c",
      yellow: "#ebcb8b",
      blue: "#81a1c1",
      magenta: "#b48ead",
      cyan: "#88c0d0",
      white: "#e5e9f0",
      brightBlack: "#4c566a",
      brightRed: "#bf616a",
      brightGreen: "#a3be8c",
      brightYellow: "#ebcb8b",
      brightBlue: "#81a1c1",
      brightMagenta: "#b48ead",
      brightCyan: "#8fbcbb",
      brightWhite: "#eceff4",
    },
  },
  {
    id: "obsidian",
    name: "Obsidian Cyber",
    mode: "dark",
    swatches: ["#f87171", "#4ade80", "#facc15", "#c084fc", "#38bdf8"],
    theme: {
      background: "#0b0e14",
      foreground: "#e2e8f0",
      cursor: "#38bdf8",
      cursorAccent: "#0b0e14",
      selectionBackground: "rgba(56, 189, 248, 0.28)",
      black: "#1e293b",
      red: "#f87171",
      green: "#4ade80",
      yellow: "#facc15",
      blue: "#60a5fa",
      magenta: "#c084fc",
      cyan: "#22d3ee",
      white: "#f1f5f9",
      brightBlack: "#475569",
      brightRed: "#fca5a5",
      brightGreen: "#86efac",
      brightYellow: "#fde047",
      brightBlue: "#93c5fd",
      brightMagenta: "#d8b4fe",
      brightCyan: "#67e8f9",
      brightWhite: "#ffffff",
    },
  },
  {
    id: "solarized-light",
    name: "Solarized Light",
    mode: "light",
    swatches: ["#dc322f", "#859900", "#b58900", "#d33682", "#268bd2"],
    theme: {
      background: "#fdf6e3",
      foreground: "#586e75",
      cursor: "#268bd2",
      cursorAccent: "#fdf6e3",
      selectionBackground: "rgba(38, 139, 210, 0.2)",
      black: "#073642",
      red: "#dc322f",
      green: "#859900",
      yellow: "#b58900",
      blue: "#268bd2",
      magenta: "#d33682",
      cyan: "#2aa198",
      white: "#eee8d5",
      brightBlack: "#657b83",
      brightRed: "#cb4b16",
      brightGreen: "#859900",
      brightYellow: "#b58900",
      brightBlue: "#268bd2",
      brightMagenta: "#6c71c4",
      brightCyan: "#2aa198",
      brightWhite: "#002b36",
    },
  },
];

const APP_THEME_STORAGE_KEY = "ssh-box:app-theme-v2";
const TERM_THEME_STORAGE_KEY = "ssh-box:terminal-theme-v2";
const APP_SETTINGS_STORAGE_KEY = "ssh-box:app-settings-v1";

export type CliPolicyMode = "readOnly" | "standard" | "full";

export const DEFAULT_APP_THEME: AppThemeConfig = {
  appTheme: "obsidian-dark",
  themeMode: "dark",
  darkTheme: "obsidian-dark",
  lightTheme: "zinc-light",
  accentColor: "emerald",
};

export const DEFAULT_TERMINAL_THEME: TerminalThemeConfig = {
  terminalPreset: "tokyo-night",
  fontFamily: "sf-mono",
  fontSize: 13,
  lineHeight: 1.2,
  letterSpacing: 0,
  cursorStyle: "block",
};

export const DEFAULT_APP_SETTINGS: AppSettingsConfig = {
  language: "vi",
  fastSyncEnabled: true,
  connectionTimeoutSecs: 15,
  snippetTimeoutSecs: 300,
  keepAliveEnabled: true,
  keepAliveIntervalSecs: 60,
  dashboardRefreshSecs: 2,
  temperatureUnit: "C",
  autoOpenMonitorOnSsh: false,
  copyOnSelect: false,
  localShell: "",
  tmuxSshEnabled: false,
  tmuxLocalEnabled: false,
  autoReconnectEnabled: true,
  highlightRulesEnabled: true,
  highlightRules: DEFAULT_HIGHLIGHT_RULES,
  shortcuts: {},
  aiAgentEnabled: false,
  aiDefaultRuntime: "claude",
  aiExecutionPolicy: "askAll",
  aiProtectProdHosts: true,
  cliPolicy: "standard",
  aiClaudePath: "",
  aiCodexPath: "",
  aiOpencodePath: "",
  aiPreferredMode: "sidebar",
  aiSidebarBackend: "llm",
  aiLlmProvider: "ollama",
  aiLlmBaseUrl: "http://127.0.0.1:11434/v1",
  aiLlmModel: "qwen2.5-coder:7b",
  aiAcpRuntime: "opencode",
};

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  ...DEFAULT_APP_THEME,
  ...DEFAULT_TERMINAL_THEME,
};

export function getAppThemeMeta(id: AppThemeId): AppThemeMeta {
  return APP_THEMES.find((t) => t.id === id) ?? APP_THEMES[0];
}

export function isLightAppTheme(id: AppThemeId): boolean {
  return getAppThemeMeta(id).mode === "light";
}

export function getSystemPrefersDark(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return true;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveEffectiveThemeMode(
  config: Pick<AppThemeConfig, "appTheme" | "themeMode">,
  systemPrefersDark = getSystemPrefersDark(),
): "dark" | "light" {
  if (config.themeMode === "system") {
    return systemPrefersDark ? "dark" : "light";
  }
  if (config.themeMode === "dark" || config.themeMode === "light") {
    return config.themeMode;
  }
  return getAppThemeMeta(config.appTheme).mode;
}

export function resolveEffectiveAppTheme(
  config: Pick<
    AppThemeConfig,
    "appTheme" | "themeMode" | "darkTheme" | "lightTheme"
  >,
  systemPrefersDark = getSystemPrefersDark(),
): AppThemeId {
  const effectiveMode = resolveEffectiveThemeMode(config, systemPrefersDark);
  if (effectiveMode === "light") {
    if (isLightAppTheme(config.lightTheme)) return config.lightTheme;
    if (isLightAppTheme(config.appTheme)) return config.appTheme;
    return DEFAULT_APP_THEME.lightTheme;
  }
  if (!isLightAppTheme(config.darkTheme)) return config.darkTheme;
  if (!isLightAppTheme(config.appTheme)) return config.appTheme;
  return DEFAULT_APP_THEME.darkTheme;
}

export function setAppThemeMode<T extends AppThemeConfig>(
  config: T,
  mode: AppThemeMode,
  systemPrefersDark = getSystemPrefersDark(),
): T {
  const next = { ...config, themeMode: mode };
  return {
    ...next,
    appTheme: resolveEffectiveAppTheme(next, systemPrefersDark),
  };
}

export function toggleAppThemeMode<T extends AppThemeConfig>(
  config: T,
  systemPrefersDark = getSystemPrefersDark(),
): T {
  const currentMode = resolveEffectiveThemeMode(config, systemPrefersDark);
  return setAppThemeMode(
    config,
    currentMode === "dark" ? "light" : "dark",
    systemPrefersDark,
  );
}

export function selectAppSurfaceTheme<T extends AppThemeConfig>(
  config: T,
  themeId: AppThemeId,
): T {
  const meta = getAppThemeMeta(themeId);
  return {
    ...config,
    appTheme: themeId,
    themeMode: meta.mode,
    darkTheme: meta.mode === "dark" ? themeId : config.darkTheme,
    lightTheme: meta.mode === "light" ? themeId : config.lightTheme,
  };
}

export function parseThemeConfig(
  parsedApp: Partial<AppThemeConfig> = {},
  parsedTerm: Partial<TerminalThemeConfig> = {},
): ThemeConfig {
  const appTheme = APP_THEMES.some((t) => t.id === parsedApp.appTheme)
    ? (parsedApp.appTheme as AppThemeId)
    : DEFAULT_APP_THEME.appTheme;
  const appThemeMode = getAppThemeMeta(appTheme).mode;

  const darkTheme =
    parsedApp.darkTheme &&
    APP_THEMES.some((t) => t.id === parsedApp.darkTheme && t.mode === "dark")
      ? (parsedApp.darkTheme as AppThemeId)
      : appThemeMode === "dark"
        ? appTheme
        : DEFAULT_APP_THEME.darkTheme;

  const lightTheme =
    parsedApp.lightTheme &&
    APP_THEMES.some((t) => t.id === parsedApp.lightTheme && t.mode === "light")
      ? (parsedApp.lightTheme as AppThemeId)
      : appThemeMode === "light"
        ? appTheme
        : DEFAULT_APP_THEME.lightTheme;

  const themeMode: AppThemeMode =
    parsedApp.themeMode === "dark" ||
    parsedApp.themeMode === "light" ||
    parsedApp.themeMode === "system"
      ? parsedApp.themeMode
      : appThemeMode;

  return {
    appTheme,
    themeMode,
    darkTheme,
    lightTheme,
    accentColor: ACCENT_COLORS.some((a) => a.id === parsedApp.accentColor)
      ? (parsedApp.accentColor as AccentColorId)
      : DEFAULT_APP_THEME.accentColor,
    terminalPreset: TERMINAL_PRESETS.some(
      (p) => p.id === parsedTerm.terminalPreset,
    )
      ? (parsedTerm.terminalPreset as TerminalPresetId)
      : DEFAULT_TERMINAL_THEME.terminalPreset,
    fontFamily: TERMINAL_FONT_FAMILIES.some(
      (f) => f.id === parsedTerm.fontFamily,
    )
      ? (parsedTerm.fontFamily as TerminalFontFamilyId)
      : DEFAULT_TERMINAL_THEME.fontFamily,
    fontSize:
      typeof parsedTerm.fontSize === "number" &&
      parsedTerm.fontSize >= 10 &&
      parsedTerm.fontSize <= 22
        ? parsedTerm.fontSize
        : DEFAULT_TERMINAL_THEME.fontSize,
    lineHeight:
      typeof parsedTerm.lineHeight === "number" &&
      parsedTerm.lineHeight >= 1.0 &&
      parsedTerm.lineHeight <= 2.0
        ? parsedTerm.lineHeight
        : DEFAULT_TERMINAL_THEME.lineHeight,
    letterSpacing:
      typeof parsedTerm.letterSpacing === "number" &&
      parsedTerm.letterSpacing >= -2 &&
      parsedTerm.letterSpacing <= 6
        ? parsedTerm.letterSpacing
        : DEFAULT_TERMINAL_THEME.letterSpacing,
    cursorStyle:
      parsedTerm.cursorStyle === "block" ||
      parsedTerm.cursorStyle === "bar" ||
      parsedTerm.cursorStyle === "underline"
        ? parsedTerm.cursorStyle
        : DEFAULT_TERMINAL_THEME.cursorStyle,
  };
}

export function loadThemeConfig(): ThemeConfig {
  try {
    const rawApp = localStorage.getItem(APP_THEME_STORAGE_KEY);
    const rawTerm = localStorage.getItem(TERM_THEME_STORAGE_KEY);
    const parsedApp = rawApp
      ? (JSON.parse(rawApp) as Partial<AppThemeConfig>)
      : {};
    const parsedTerm = rawTerm
      ? (JSON.parse(rawTerm) as Partial<TerminalThemeConfig>)
      : {};

    return parseThemeConfig(parsedApp, parsedTerm);
  } catch {
    return DEFAULT_THEME_CONFIG;
  }
}

export function saveThemeConfig(config: ThemeConfig): void {
  try {
    const appCfg: AppThemeConfig = {
      appTheme: config.appTheme,
      themeMode: config.themeMode,
      darkTheme: config.darkTheme,
      lightTheme: config.lightTheme,
      accentColor: config.accentColor,
    };
    const termCfg: TerminalThemeConfig = {
      terminalPreset: config.terminalPreset,
      fontFamily: config.fontFamily,
      fontSize: config.fontSize,
      lineHeight: config.lineHeight,
      letterSpacing: config.letterSpacing,
      cursorStyle: config.cursorStyle,
    };
    localStorage.setItem(APP_THEME_STORAGE_KEY, JSON.stringify(appCfg));
    localStorage.setItem(TERM_THEME_STORAGE_KEY, JSON.stringify(termCfg));
  } catch {
    // Ignore storage quota errors
  }
}

export function parseAppSettings(
  parsed: Partial<AppSettingsConfig> = {},
): AppSettingsConfig {
  return {
    language:
      parsed.language === "en" || parsed.language === "vi"
        ? parsed.language
        : DEFAULT_APP_SETTINGS.language,
    fastSyncEnabled:
      typeof parsed.fastSyncEnabled === "boolean"
        ? parsed.fastSyncEnabled
        : DEFAULT_APP_SETTINGS.fastSyncEnabled,
    connectionTimeoutSecs:
      typeof parsed.connectionTimeoutSecs === "number" &&
      parsed.connectionTimeoutSecs >= 3 &&
      parsed.connectionTimeoutSecs <= 120
        ? parsed.connectionTimeoutSecs
        : DEFAULT_APP_SETTINGS.connectionTimeoutSecs,
    snippetTimeoutSecs:
      typeof parsed.snippetTimeoutSecs === "number" &&
      parsed.snippetTimeoutSecs >= 10 &&
      parsed.snippetTimeoutSecs <= 3600
        ? parsed.snippetTimeoutSecs
        : DEFAULT_APP_SETTINGS.snippetTimeoutSecs,
    keepAliveEnabled:
      typeof parsed.keepAliveEnabled === "boolean"
        ? parsed.keepAliveEnabled
        : DEFAULT_APP_SETTINGS.keepAliveEnabled,
    keepAliveIntervalSecs:
      typeof parsed.keepAliveIntervalSecs === "number" &&
      parsed.keepAliveIntervalSecs >= 5 &&
      parsed.keepAliveIntervalSecs <= 600
        ? parsed.keepAliveIntervalSecs
        : DEFAULT_APP_SETTINGS.keepAliveIntervalSecs,
    dashboardRefreshSecs:
      typeof parsed.dashboardRefreshSecs === "number" &&
      parsed.dashboardRefreshSecs >= 1 &&
      parsed.dashboardRefreshSecs <= 30
        ? parsed.dashboardRefreshSecs
        : DEFAULT_APP_SETTINGS.dashboardRefreshSecs,
    temperatureUnit:
      parsed.temperatureUnit === "F" || parsed.temperatureUnit === "C"
        ? parsed.temperatureUnit
        : DEFAULT_APP_SETTINGS.temperatureUnit,
    autoOpenMonitorOnSsh:
      typeof parsed.autoOpenMonitorOnSsh === "boolean"
        ? parsed.autoOpenMonitorOnSsh
        : DEFAULT_APP_SETTINGS.autoOpenMonitorOnSsh,
    copyOnSelect:
      typeof parsed.copyOnSelect === "boolean"
        ? parsed.copyOnSelect
        : DEFAULT_APP_SETTINGS.copyOnSelect,
    localShell:
      typeof parsed.localShell === "string"
        ? parsed.localShell
        : DEFAULT_APP_SETTINGS.localShell,
    tmuxSshEnabled:
      typeof parsed.tmuxSshEnabled === "boolean"
        ? parsed.tmuxSshEnabled
        : DEFAULT_APP_SETTINGS.tmuxSshEnabled,
    tmuxLocalEnabled:
      typeof parsed.tmuxLocalEnabled === "boolean"
        ? parsed.tmuxLocalEnabled
        : DEFAULT_APP_SETTINGS.tmuxLocalEnabled,
    autoReconnectEnabled:
      typeof parsed.autoReconnectEnabled === "boolean"
        ? parsed.autoReconnectEnabled
        : DEFAULT_APP_SETTINGS.autoReconnectEnabled,
    highlightRulesEnabled:
      typeof parsed.highlightRulesEnabled === "boolean"
        ? parsed.highlightRulesEnabled
        : DEFAULT_APP_SETTINGS.highlightRulesEnabled,
    highlightRules: sanitizeHighlightRules(parsed.highlightRules),
    shortcuts: parseShortcutOverrides(parsed.shortcuts),
    aiAgentEnabled:
      typeof parsed.aiAgentEnabled === "boolean"
        ? parsed.aiAgentEnabled
        : DEFAULT_APP_SETTINGS.aiAgentEnabled,
    aiDefaultRuntime:
      parsed.aiDefaultRuntime === "claude" ||
      parsed.aiDefaultRuntime === "codex" ||
      parsed.aiDefaultRuntime === "opencode"
        ? parsed.aiDefaultRuntime
        : DEFAULT_APP_SETTINGS.aiDefaultRuntime,
    aiExecutionPolicy:
      parsed.aiExecutionPolicy === "suggestOnly" ||
      parsed.aiExecutionPolicy === "askAll" ||
      parsed.aiExecutionPolicy === "autoReadOnly"
        ? parsed.aiExecutionPolicy
        : DEFAULT_APP_SETTINGS.aiExecutionPolicy,
    aiProtectProdHosts:
      typeof parsed.aiProtectProdHosts === "boolean"
        ? parsed.aiProtectProdHosts
        : DEFAULT_APP_SETTINGS.aiProtectProdHosts,
    cliPolicy:
      parsed.cliPolicy === "readOnly" ||
      parsed.cliPolicy === "standard" ||
      parsed.cliPolicy === "full"
        ? parsed.cliPolicy
        : DEFAULT_APP_SETTINGS.cliPolicy,
    aiClaudePath:
      typeof parsed.aiClaudePath === "string"
        ? parsed.aiClaudePath
        : DEFAULT_APP_SETTINGS.aiClaudePath,
    aiCodexPath:
      typeof parsed.aiCodexPath === "string"
        ? parsed.aiCodexPath
        : DEFAULT_APP_SETTINGS.aiCodexPath,
    aiOpencodePath:
      typeof parsed.aiOpencodePath === "string"
        ? parsed.aiOpencodePath
        : DEFAULT_APP_SETTINGS.aiOpencodePath,
    aiPreferredMode:
      parsed.aiPreferredMode === "sidebar" || parsed.aiPreferredMode === "tui"
        ? parsed.aiPreferredMode
        : DEFAULT_APP_SETTINGS.aiPreferredMode,
    aiSidebarBackend:
      parsed.aiSidebarBackend === "llm" || parsed.aiSidebarBackend === "acp"
        ? parsed.aiSidebarBackend
        : DEFAULT_APP_SETTINGS.aiSidebarBackend,
    aiLlmProvider:
      parsed.aiLlmProvider === "ollama" ||
      parsed.aiLlmProvider === "openaiCompatible" ||
      parsed.aiLlmProvider === "anthropic" ||
      parsed.aiLlmProvider === "minimax"
        ? parsed.aiLlmProvider
        : DEFAULT_APP_SETTINGS.aiLlmProvider,
    aiLlmBaseUrl:
      typeof parsed.aiLlmBaseUrl === "string"
        ? parsed.aiLlmBaseUrl
        : DEFAULT_APP_SETTINGS.aiLlmBaseUrl,
    aiLlmModel:
      typeof parsed.aiLlmModel === "string"
        ? parsed.aiLlmModel
        : DEFAULT_APP_SETTINGS.aiLlmModel,
    aiAcpRuntime:
      parsed.aiAcpRuntime === "opencode" ||
      parsed.aiAcpRuntime === "gemini" ||
      parsed.aiAcpRuntime === "claudeAcp" ||
      parsed.aiAcpRuntime === "codexAcp"
        ? parsed.aiAcpRuntime
        : DEFAULT_APP_SETTINGS.aiAcpRuntime,
  };
}

export function hasStoredAppSettings(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(APP_SETTINGS_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function loadAppSettings(): AppSettingsConfig {
  try {
    const raw = localStorage.getItem(APP_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    return parseAppSettings(JSON.parse(raw) as Partial<AppSettingsConfig>);
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function saveAppSettings(settings: AppSettingsConfig): void {
  try {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function applyAppThemeToRoot(
  config: AppThemeConfig,
  systemPrefersDark = getSystemPrefersDark(),
): "dark" | "light" {
  const effectiveMode = resolveEffectiveThemeMode(config, systemPrefersDark);
  const effectiveTheme = resolveEffectiveAppTheme(config, systemPrefersDark);
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.setAttribute("data-app-theme", effectiveTheme);
    root.setAttribute("data-theme-mode", effectiveMode);
    root.setAttribute("data-accent", config.accentColor);
    root.classList.toggle("dark", effectiveMode === "dark");
    root.style.colorScheme = effectiveMode;
  }
  return effectiveMode;
}

export function resolveXtermTheme(config: TerminalThemeConfig): ITheme {
  const preset =
    TERMINAL_PRESETS.find((p) => p.id === config.terminalPreset) ??
    TERMINAL_PRESETS[0];
  return { ...preset.theme };
}
