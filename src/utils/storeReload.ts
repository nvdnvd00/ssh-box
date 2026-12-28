import {
  type AppSettingsConfig,
  parseAppSettings,
  parseThemeConfig,
  type ThemeConfig,
} from "../themes.ts";
import { normalizeVersion } from "./changelog.ts";

export const STORE_CHANGED_EVENT = "sshbox:store-changed";

export interface StoreChangedEvent {
  hosts?: boolean;
  resources?: boolean;
  workspaces?: boolean;
  settings?: boolean;
  knownHosts?: boolean;
}

export interface DiskUiSettingsPayload {
  theme?: Partial<ThemeConfig>;
  settings?: Partial<AppSettingsConfig>;
  lastSeenVersion?: string;
}

export interface ResolvedExternalUiSettings {
  nextTheme: ThemeConfig;
  nextSettings: AppSettingsConfig;
  nextLastSeen: string;
  themeChanged: boolean;
  settingsChanged: boolean;
  serialized: string;
}

export function keepReferenceIfEqual<T>(prev: T, next: T): T {
  return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
}

export function serializeUiSettingsPayload(
  theme: ThemeConfig,
  settings: AppSettingsConfig,
  lastSeenVersion?: string,
): string {
  return JSON.stringify({
    theme,
    settings,
    lastSeenVersion: lastSeenVersion || undefined,
  });
}

export function resolveExternalUiSettings(
  disk: DiskUiSettingsPayload | null,
  currentTheme: ThemeConfig,
  currentSettings: AppSettingsConfig,
  currentLastSeen: string,
): ResolvedExternalUiSettings | null {
  if (!disk || (!disk.theme && !disk.settings && !disk.lastSeenVersion)) {
    return null;
  }

  const nextTheme = disk.theme
    ? parseThemeConfig(disk.theme, disk.theme)
    : currentTheme;
  const nextSettings = disk.settings
    ? parseAppSettings(disk.settings)
    : currentSettings;
  const nextLastSeen =
    typeof disk.lastSeenVersion === "string"
      ? normalizeVersion(disk.lastSeenVersion)
      : currentLastSeen;

  const themeChanged =
    JSON.stringify(currentTheme) !== JSON.stringify(nextTheme);
  const settingsChanged =
    JSON.stringify(currentSettings) !== JSON.stringify(nextSettings);

  return {
    nextTheme,
    nextSettings,
    nextLastSeen,
    themeChanged,
    settingsChanged,
    serialized: serializeUiSettingsPayload(
      nextTheme,
      nextSettings,
      nextLastSeen || undefined,
    ),
  };
}
