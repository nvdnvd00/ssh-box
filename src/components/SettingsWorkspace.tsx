import React, { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Copy,
  Globe,
  Highlighter,
  Info,
  Keyboard,
  KeyRound,
  LayoutGrid,
  Minus,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Tag,
  Terminal as TerminalIcon,
  Trash2,
  Wifi,
  Wrench,
  Zap,
} from "lucide-react";
import {
  ACCENT_COLORS,
  AccentColorId,
  APP_THEMES,
  AppLanguage,
  AppSettingsConfig,
  AppThemeId,
  AppThemeMode,
  CliPolicyMode,
  DEFAULT_APP_SETTINGS,
  DEFAULT_THEME_CONFIG,
  getSystemPrefersDark,
  resolveEffectiveAppTheme,
  resolveTerminalFontCss,
  selectAppSurfaceTheme,
  setAppThemeMode,
  TERMINAL_FONT_FAMILIES,
  TERMINAL_PRESETS,
  TerminalCursorStyle,
  TerminalFontFamilyId,
  TerminalPresetId,
  ThemeConfig,
} from "../themes";
import { getI18n } from "../i18n";
import {
  AcpRuntimeKind,
  AgentAuditEntry,
  DetectedAcpRuntime,
  DetectedAgentRuntime,
  LlmProviderKind,
  MachineTag,
  ResourcesStoreData,
} from "../types";
import {
  type AutoUpdateUiState,
  type UpdateCheckResult,
} from "../utils/autoUpdateSchedule";
import { SelectField } from "./SelectField";
import { ShortcutSettings } from "./ShortcutSettings";
import {
  compileHighlightRules,
  DEFAULT_HIGHLIGHT_RULES,
  HighlightColorToken,
  KeywordHighlightRule,
} from "../utils/highlightRules";

export type SettingsTabId =
  | "general"
  | "security"
  | "connections"
  | "dashboard"
  | "terminal"
  | "aiAgent"
  | "tags"
  | "diagnostics"
  | "shortcuts"
  | "about";

interface SettingsWorkspaceProps {
  themeConfig: ThemeConfig;
  appSettings: AppSettingsConfig;
  resources: ResourcesStoreData;
  activeTab: SettingsTabId;
  onChangeTheme: (updater: (prev: ThemeConfig) => ThemeConfig) => void;
  onChangeAppSettings: (
    updater: (prev: AppSettingsConfig) => AppSettingsConfig,
  ) => void;
  onUpdateResources: (next: ResourcesStoreData) => void;
  onOpenChangelog?: () => void;
  autoUpdate?: AutoUpdateUiState;
  onCheckForUpdates?: () => Promise<UpdateCheckResult>;
  onRestartForUpdate?: () => void;
}

const TAG_COLORS = [
  "#38bdf8",
  "#34d399",
  "#a78bfa",
  "#fbbf24",
  "#f87171",
  "#fb923c",
  "#ec4899",
  "#2dd4bf",
];

export function getSettingsNavGroups(lang: AppLanguage): {
  title: string;
  items: { id: SettingsTabId; label: string; icon: React.ReactNode }[];
}[] {
  const i18n = getI18n(lang);
  return [
    {
      title: lang === "vi" ? "Ứng dụng" : "App",
      items: [
        {
          id: "general",
          label: lang === "vi" ? "Tổng quan" : "General",
          icon: <Sliders className="w-4 h-4 text-sky-400" />,
        },
        {
          id: "security",
          label: lang === "vi" ? "Bảo mật & Sao lưu" : "Security & Privacy",
          icon: <ShieldCheck className="w-4 h-4 text-emerald-400" />,
        },
      ],
    },
    {
      title: lang === "vi" ? "Tính năng" : "Features",
      items: [
        {
          id: "connections",
          label: lang === "vi" ? "Kết nối" : "Connections",
          icon: <Wifi className="w-4 h-4 text-cyan-400" />,
        },
        {
          id: "dashboard",
          label: i18n.navDashboard,
          icon: <LayoutGrid className="w-4 h-4 text-indigo-400" />,
        },
        {
          id: "terminal",
          label: i18n.navTerminal,
          icon: <TerminalIcon className="w-4 h-4 text-amber-400" />,
        },
        {
          id: "aiAgent",
          label: i18n.aiTitle,
          icon: <Sparkles className="w-4 h-4 text-emerald-400" />,
        },
        {
          id: "tags",
          label: lang === "vi" ? "Nhãn máy chủ (Tags)" : "Machine Tags",
          icon: <Tag className="w-4 h-4 text-pink-400" />,
        },
      ],
    },
    {
      title: lang === "vi" ? "Trợ giúp" : "Help",
      items: [
        {
          id: "diagnostics",
          label: lang === "vi" ? "Chẩn đoán" : "Diagnostics",
          icon: <Wrench className="w-4 h-4 text-orange-400" />,
        },
        {
          id: "shortcuts",
          label: lang === "vi" ? "Phím tắt" : "Keyboard Shortcuts",
          icon: <Keyboard className="w-4 h-4 text-teal-400" />,
        },
        {
          id: "about",
          label: lang === "vi" ? "Giới thiệu" : "About",
          icon: <Info className="w-4 h-4 text-violet-400" />,
        },
      ],
    },
  ];
}

export const SettingsWorkspace: React.FC<SettingsWorkspaceProps> = ({
  themeConfig,
  appSettings,
  resources,
  activeTab,
  onChangeTheme,
  onChangeAppSettings,
  onUpdateResources,
  onOpenChangelog,
  autoUpdate,
  onCheckForUpdates,
  onRestartForUpdate,
}) => {
  const lang: AppLanguage = appSettings.language ?? "vi";
  const i18n = getI18n(lang);
  const [confirmReset, setConfirmReset] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState(TAG_COLORS[0]);
  const [shellOptions, setShellOptions] = useState<
    { id: string; label: string }[]
  >([]);
  const [appVersion, setAppVersion] = useState("");
  const [agentRuntimes, setAgentRuntimes] = useState<DetectedAgentRuntime[]>(
    [],
  );
  const [scanningAgents, setScanningAgents] = useState(false);
  const [agentAuditLog, setAgentAuditLog] = useState<AgentAuditEntry[]>([]);
  const [acpRuntimes, setAcpRuntimes] = useState<DetectedAcpRuntime[]>([]);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [hasSavedApiKey, setHasSavedApiKey] = useState(false);
  const [apiKeyNotice, setApiKeyNotice] = useState<string | null>(null);
  const [cliStatus, setCliStatus] = useState<{
    installed: boolean;
    installedPath?: string | null;
    targetBinary?: string | null;
    inPath: boolean;
    pathHint?: string | null;
    platform: string;
  } | null>(null);
  const [cliBusy, setCliBusy] = useState(false);
  const [cliFeedback, setCliFeedback] = useState<string | null>(null);
  const [mcpCopied, setMcpCopied] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckNotice, setUpdateCheckNotice] = useState<string | null>(null);

  const rescanAgentRuntimes = () => {
    setScanningAgents(true);
    Promise.all([
      invoke<DetectedAgentRuntime[]>("detect_agent_runtimes", {
        overrides: {
          claudePath: appSettings.aiClaudePath ?? "",
          codexPath: appSettings.aiCodexPath ?? "",
          opencodePath: appSettings.aiOpencodePath ?? "",
        },
      }).catch(() => []),
      invoke<DetectedAcpRuntime[]>("detect_acp_runtimes").catch(() => []),
    ])
      .then(([tuiList, acpList]) => {
        setAgentRuntimes(tuiList);
        setAcpRuntimes(acpList);
      })
      .finally(() => setScanningAgents(false));
  };

  useEffect(() => {
    if (activeTab !== "about") {
      setUpdateCheckNotice(null);
    }
  }, [activeTab]);

  const handleManualCheckUpdate = async () => {
    if (!onCheckForUpdates || checkingUpdate) return;
    setCheckingUpdate(true);
    setUpdateCheckNotice(null);
    try {
      const result = await onCheckForUpdates();
      if (result === "upToDate") {
        setUpdateCheckNotice(
          lang === "vi"
            ? "Bạn đang dùng phiên bản mới nhất."
            : "You're up to date.",
        );
      } else if (result === "error") {
        setUpdateCheckNotice(
          lang === "vi"
            ? "Không thể kiểm tra cập nhật lúc này."
            : "Unable to check for updates right now.",
        );
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    if (activeTab !== "aiAgent") return;
    rescanAgentRuntimes();
    invoke<AgentAuditEntry[]>("get_agent_audit_log")
      .then(setAgentAuditLog)
      .catch(() => setAgentAuditLog([]));
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      invoke<{
        installed: boolean;
        installedPath?: string | null;
        targetBinary?: string | null;
        inPath: boolean;
        pathHint?: string | null;
        platform: string;
      }>("get_cli_install_status")
        .then(setCliStatus)
        .catch(() => setCliStatus(null));
    }
  }, [activeTab]);

  const handleInstallCli = async () => {
    setCliBusy(true);
    setCliFeedback(null);
    try {
      const next = await invoke<{
        installed: boolean;
        installedPath?: string | null;
        targetBinary?: string | null;
        inPath: boolean;
        pathHint?: string | null;
        platform: string;
      }>("install_cli_command");
      setCliStatus(next);
      setCliFeedback(
        lang === "vi"
          ? "Đã cài đặt sshbox CLI."
          : "Installed sshbox CLI.",
      );
    } catch (err) {
      setCliFeedback(String(err));
    } finally {
      setCliBusy(false);
    }
  };

  const handleUninstallCli = async () => {
    setCliBusy(true);
    setCliFeedback(null);
    try {
      const next = await invoke<{
        installed: boolean;
        installedPath?: string | null;
        targetBinary?: string | null;
        inPath: boolean;
        pathHint?: string | null;
        platform: string;
      }>("uninstall_cli_command");
      setCliStatus(next);
      setCliFeedback(
        lang === "vi" ? "Đã gỡ sshbox CLI." : "Uninstalled sshbox CLI.",
      );
    } catch (err) {
      setCliFeedback(String(err));
    } finally {
      setCliBusy(false);
    }
  };

  useEffect(() => {
    if (activeTab !== "about") {
      setUpdateCheckNotice(null);
    }
  }, [activeTab]);

  const handleManualCheckUpdate = async () => {
    if (!onCheckForUpdates || checkingUpdate) return;
    setCheckingUpdate(true);
    setUpdateCheckNotice(null);
    try {
      const result = await onCheckForUpdates();
      if (result === "upToDate") {
        setUpdateCheckNotice(
          lang === "vi"
            ? "Bạn đang dùng phiên bản mới nhất."
            : "You're up to date.",
        );
      } else if (result === "error") {
        setUpdateCheckNotice(
          lang === "vi"
            ? "Không thể kiểm tra cập nhật lúc này."
            : "Unable to check for updates right now.",
        );
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    if (activeTab !== "aiAgent") return;
    invoke<boolean>("has_ai_provider_api_key", {
      providerId: appSettings.aiLlmProvider,
    })
      .then(setHasSavedApiKey)
      .catch(() => setHasSavedApiKey(false));
  }, [activeTab, appSettings.aiLlmProvider]);

  const handleSaveApiKey = async () => {
    if (!apiKeyInput.trim()) return;
    setApiKeyNotice(null);
    try {
      await invoke("set_ai_provider_api_key", {
        providerId: appSettings.aiLlmProvider,
        apiKey: apiKeyInput.trim(),
      });
      setApiKeyInput("");
      setHasSavedApiKey(true);
      setApiKeyNotice(i18n.aiKeychainSaved);
    } catch (err) {
      setApiKeyNotice(String(err));
    }
  };

  const handleRemoveApiKey = async () => {
    setApiKeyNotice(null);
    try {
      await invoke("delete_ai_provider_api_key", {
        providerId: appSettings.aiLlmProvider,
      });
      setHasSavedApiKey(false);
    } catch (err) {
      setApiKeyNotice(String(err));
    }
  };

  useEffect(() => {
    getVersion()
      .then(setAppVersion)
      .catch(() => undefined);
    invoke<{ id: string; label: string }[]>("list_local_shells")
      .then(setShellOptions)
      .catch(() => undefined);
  }, []);

  const activePreset =
    TERMINAL_PRESETS.find((p) => p.id === themeConfig.terminalPreset) ??
    TERMINAL_PRESETS[0];

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    try {
      const updated = await invoke<ResourcesStoreData>("save_machine_tag", {
        tag: {
          id: "",
          name: newTagName.trim(),
          color: newTagColor,
          createdDate: 0,
        } satisfies MachineTag,
      });
      onUpdateResources(updated);
      setNewTagName("");
    } catch {
      // ignore
    }
  };

  const handleDeleteTag = async (tagId: string) => {
    try {
      const updated = await invoke<ResourcesStoreData>("delete_machine_tag", {
        tagId,
      });
      onUpdateResources(updated);
    } catch {
      // ignore
    }
  };

  const currentTabTitle =
    getSettingsNavGroups(lang)
      .flatMap((g) => g.items)
      .find((i) => i.id === activeTab)?.label ?? "Settings";

  return (
    <div className="flex h-full w-full bg-background text-foreground overflow-hidden select-none">
      {/* Settings Content Surface */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        <div className="h-14 shrink-0 px-8 border-b border-border/70 flex items-center bg-header/40 backdrop-blur-md">
          <div className="max-w-4xl mx-auto w-full flex items-center justify-between">
            <h1 className="text-base font-semibold tracking-tight text-foreground">
              {currentTabTitle}
            </h1>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div className="max-w-4xl mx-auto w-full space-y-7 pb-10 ui-fade-slide">
            {/* GENERAL TAB: Language, Fast Sync, App Theme & Accent Color */}
            {activeTab === "general" && (
              <>
                <section className="space-y-2.5">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    {i18n.settingsLanguageLabel}
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <div className="flex items-start gap-3">
                        <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400 border border-sky-500/20">
                          <Globe className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-[13px] font-medium text-foreground">
                            {i18n.settingsLanguageLabel}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {i18n.settingsLanguageDesc}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 bg-secondary/70 p-1 rounded-xl border border-border/70">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeAppSettings((prev) => ({
                              ...prev,
                              language: "vi",
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            lang === "vi"
                              ? "bg-primary text-primary-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Tiếng Việt
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeAppSettings((prev) => ({
                              ...prev,
                              language: "en",
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            lang === "en"
                              ? "bg-primary text-primary-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          English
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3.5">
                      <div className="flex items-start gap-3">
                        <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                          <Zap className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-[13px] font-medium text-foreground flex items-center gap-2">
                            <span>{i18n.settingsFastSyncLabel}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/35">
                              {i18n.sftpFastSyncTag}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {i18n.settingsFastSyncDesc}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={appSettings.fastSyncEnabled ?? true}
                        onClick={() =>
                          onChangeAppSettings((prev) => ({
                            ...prev,
                            fastSyncEnabled: !(prev.fastSyncEnabled ?? true),
                          }))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          (appSettings.fastSyncEnabled ?? true)
                            ? "bg-primary"
                            : "bg-secondary"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                            (appSettings.fastSyncEnabled ?? true)
                              ? "translate-x-5"
                              : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </section>

                <section className="space-y-2.5">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    {i18n.settingsAppearanceModeTitle}
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div className="flex items-start gap-3">
                        <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                          {themeConfig.themeMode === "light" ? (
                            <Sun className="w-4 h-4" />
                          ) : themeConfig.themeMode === "dark" ? (
                            <Moon className="w-4 h-4" />
                          ) : (
                            <Monitor className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <div className="text-[13px] font-medium text-foreground">
                            {i18n.settingsAppearanceModeTitle}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {i18n.settingsAppearanceModeDesc}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 bg-secondary/70 p-1 rounded-xl border border-border/70">
                        {(
                          [
                            {
                              id: "dark" as AppThemeMode,
                              label: i18n.settingsThemeModeDark,
                              icon: <Moon className="w-3.5 h-3.5" />,
                            },
                            {
                              id: "light" as AppThemeMode,
                              label: i18n.settingsThemeModeLight,
                              icon: <Sun className="w-3.5 h-3.5" />,
                            },
                            {
                              id: "system" as AppThemeMode,
                              label: i18n.settingsThemeModeSystem,
                              icon: <Monitor className="w-3.5 h-3.5" />,
                            },
                          ] as const
                        ).map((modeOpt) => {
                          const active = themeConfig.themeMode === modeOpt.id;
                          return (
                            <button
                              key={modeOpt.id}
                              type="button"
                              onClick={() =>
                                onChangeTheme((prev) =>
                                  setAppThemeMode(
                                    prev,
                                    modeOpt.id,
                                    getSystemPrefersDark(),
                                  ),
                                )
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                active
                                  ? "bg-primary text-primary-foreground shadow-xs"
                                  : "text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {modeOpt.icon}
                              <span>{modeOpt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="space-y-2.5">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    {i18n.settingsSurfaceThemeTitle}
                  </h2>
                  <p className="text-xs text-muted-foreground px-1">
                    {i18n.settingsSurfaceThemeDesc}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                    {APP_THEMES.map((t) => {
                      const active =
                        resolveEffectiveAppTheme(
                          themeConfig,
                          getSystemPrefersDark(),
                        ) === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            onChangeTheme((prev) =>
                              selectAppSurfaceTheme(prev, t.id as AppThemeId),
                            )
                          }
                          className={`group flex flex-col gap-2.5 p-3 rounded-2xl border text-left transition-all duration-200 cursor-pointer ${
                            active
                              ? "border-primary ring-2 ring-primary/35 shadow-md scale-[1.01]"
                              : "hover:scale-[1.01] hover:shadow-sm"
                          }`}
                          style={{
                            backgroundColor: t.cardHex,
                            borderColor: active ? undefined : t.borderHex,
                          }}
                        >
                          {/* Mini Application Window Preview */}
                          <div
                            className="w-full h-16 rounded-xl border overflow-hidden flex flex-col shadow-inner"
                            style={{
                              backgroundColor: t.bgHex,
                              borderColor: t.borderHex,
                            }}
                          >
                            {/* Mini Window Titlebar + Swatch Ramp */}
                            <div
                              className="h-4 px-2 flex items-center justify-between border-b shrink-0"
                              style={{
                                backgroundColor: t.sidebarHex,
                                borderColor: t.borderHex,
                              }}
                            >
                              <div className="flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-400/80" />
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80" />
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80" />
                              </div>
                              <div className="flex items-center gap-1">
                                {t.swatches.map((hex, i) => (
                                  <span
                                    key={i}
                                    className={`w-2 h-2 rounded-full border ${
                                      t.mode === "light"
                                        ? "border-black/15"
                                        : "border-white/15"
                                    }`}
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </div>
                            </div>

                            {/* Mini Sidebar + Workspace Canvas */}
                            <div className="flex-1 flex min-h-0">
                              <div
                                className="w-10 p-1.5 flex flex-col gap-1 border-r shrink-0"
                                style={{
                                  backgroundColor: t.sidebarHex,
                                  borderColor: t.borderHex,
                                }}
                              >
                                <div
                                  className="h-1.5 w-full rounded-full"
                                  style={{ backgroundColor: t.tintHex }}
                                />
                                <div
                                  className="h-1.5 w-4/5 rounded-full"
                                  style={{ backgroundColor: t.accentHex }}
                                />
                                <div
                                  className="h-1.5 w-3/5 rounded-full"
                                  style={{ backgroundColor: t.secondaryHex }}
                                />
                              </div>

                              <div
                                className="flex-1 p-1.5 flex flex-col justify-between"
                                style={{ backgroundColor: t.bgHex }}
                              >
                                <div
                                  className="p-1.5 rounded-md border flex flex-col gap-1"
                                  style={{
                                    backgroundColor: t.secondaryHex,
                                    borderColor: t.borderHex,
                                  }}
                                >
                                  <div className="flex items-center gap-1">
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: t.tintHex }}
                                    />
                                    <div
                                      className="h-1.5 w-12 rounded-full opacity-85"
                                      style={{ backgroundColor: t.fgHex }}
                                    />
                                  </div>
                                  <div
                                    className="h-1 w-16 rounded-full opacity-75"
                                    style={{ backgroundColor: t.mutedFgHex }}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Theme Title + Active Checkmark */}
                          <div className="flex items-center justify-between gap-2 w-full px-0.5">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="text-[13px] font-semibold truncate"
                                  style={{ color: t.fgHex }}
                                >
                                  {t.name}
                                </span>
                                <span
                                  className="px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide shrink-0"
                                  style={{
                                    backgroundColor: t.secondaryHex,
                                    color: t.mutedFgHex,
                                  }}
                                >
                                  {t.mode === "light"
                                    ? i18n.settingsThemeModeLight
                                    : i18n.settingsThemeModeDark}
                                </span>
                              </div>
                              <div
                                className="text-[11px] truncate"
                                style={{ color: t.mutedFgHex }}
                              >
                                {t.subtitle}
                              </div>
                            </div>
                            {active ? (
                              <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 shadow-xs">
                                <Check className="w-3 h-3 stroke-[2.5]" />
                              </span>
                            ) : (
                              <span
                                className="w-4 h-4 rounded-full border shrink-0 opacity-60 group-hover:opacity-100 transition-opacity"
                                style={{ borderColor: t.borderHex }}
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-2.5">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    {i18n.settingsAccentColorTitle}
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <div>
                        <div className="text-[13px] font-medium text-foreground">
                          {i18n.settingsAccentColorLabel}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {i18n.settingsAccentColorDesc}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {ACCENT_COLORS.map((acc) => {
                          const active = themeConfig.accentColor === acc.id;
                          return (
                            <button
                              key={acc.id}
                              type="button"
                              title={acc.name}
                              onClick={() =>
                                onChangeTheme((prev) => ({
                                  ...prev,
                                  accentColor: acc.id as AccentColorId,
                                }))
                              }
                              className={`w-7 h-7 rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer ${
                                active
                                  ? "ring-2 ring-offset-2 ring-offset-background ring-primary scale-110"
                                  : "opacity-80 hover:opacity-100 hover:scale-105"
                              }`}
                              style={{ backgroundColor: acc.swatchHex }}
                            >
                              {active && (
                                <Check
                                  className={`w-3.5 h-3.5 stroke-[2.5] ${
                                    acc.id === "amber" || acc.id === "monokai"
                                      ? "text-black"
                                      : "text-white"
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </section>
                <section className="space-y-2.5">
                  <div className="rounded-2xl border border-border/80 bg-card/65 flex items-center justify-between gap-3 px-4 py-3.5">
                    <div className="text-xs text-muted-foreground">
                      {lang === "vi"
                        ? "Đưa theme và mọi cài đặt về mặc định"
                        : "Restore theme and all settings to defaults"}
                    </div>
                    {confirmReset ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="px-3 py-1.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent/70 border border-border/60 transition-all cursor-pointer"
                        >
                          {lang === "vi" ? "Huỷ" : "Cancel"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeTheme(() => DEFAULT_THEME_CONFIG);
                            onChangeAppSettings(() => DEFAULT_APP_SETTINGS);
                            setConfirmReset(false);
                          }}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/40 hover:bg-rose-500/25 transition-all cursor-pointer"
                        >
                          {lang === "vi" ? "Xác nhận đặt lại" : "Confirm reset"}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent/70 border border-border/60 transition-all cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {lang === "vi" ? "Đặt lại tất cả" : "Reset all settings"}
                      </button>
                    )}
                  </div>
                </section>
              </>
            )}

            {/* SECURITY & PRIVACY TAB */}
            {activeTab === "security" && (
              <section className="space-y-4">
                <h2 className="text-[13px] font-semibold text-foreground px-1">
                  Credential & Host Key Security
                </h2>
                <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-4">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-[13px] font-medium text-foreground">
                          macOS Native Keychain Storage
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          SSH passwords, Identity secrets, Key passphrases, and
                          Proxy credentials are encrypted inside macOS Keychain
                          (never stored in plaintext JSON).
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                      Active
                    </span>
                  </div>

                  <div className="flex items-center justify-between px-4 py-4">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400 border border-sky-500/20">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-[13px] font-medium text-foreground">
                          Host Key Verification (TOFU)
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          Verifies remote server SHA-256 fingerprints against{" "}
                          <code className="font-mono text-foreground">
                            ~/.ssh/known_hosts
                          </code>{" "}
                          and blocks connections if a host key changes
                          unexpectedly.
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-sky-500/15 text-sky-400 border border-sky-500/30 shrink-0">
                      Enforced
                    </span>
                  </div>
                </div>
              </section>
            )}

            {/* CONNECTIONS TAB (Matches Reference Screenshot 10) */}
            {activeTab === "connections" && (
              <>
                <section className="space-y-2">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    Timeouts
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Connection Timeout
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={3}
                          max={120}
                          value={appSettings.connectionTimeoutSecs}
                          onChange={(e) =>
                            onChangeAppSettings((prev) => ({
                              ...prev,
                              connectionTimeoutSecs: Math.max(
                                3,
                                Math.min(120, Number(e.target.value) || 15),
                              ),
                            }))
                          }
                          className="w-16 px-2.5 py-1.5 rounded-lg bg-secondary/80 border border-border text-right text-[13px] font-mono text-foreground focus:outline-none focus:border-primary"
                        />
                        <span className="text-xs text-muted-foreground w-14">
                          seconds
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Snippet Execution Timeout
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={10}
                          max={3600}
                          value={appSettings.snippetTimeoutSecs}
                          onChange={(e) =>
                            onChangeAppSettings((prev) => ({
                              ...prev,
                              snippetTimeoutSecs: Math.max(
                                10,
                                Math.min(3600, Number(e.target.value) || 300),
                              ),
                            }))
                          }
                          className="w-16 px-2.5 py-1.5 rounded-lg bg-secondary/80 border border-border text-right text-[13px] font-mono text-foreground focus:outline-none focus:border-primary"
                        />
                        <span className="text-xs text-muted-foreground w-14">
                          seconds
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="space-y-2">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    Terminal Sessions
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Keep Alive
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={appSettings.keepAliveEnabled}
                        onClick={() =>
                          onChangeAppSettings((prev) => ({
                            ...prev,
                            keepAliveEnabled: !prev.keepAliveEnabled,
                          }))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          appSettings.keepAliveEnabled
                            ? "bg-primary"
                            : "bg-secondary"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                            appSettings.keepAliveEnabled
                              ? "translate-x-5"
                              : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3.5 gap-4">
                      <div>
                        <div className="text-[13px] font-medium text-foreground">
                          {i18n.settingsAutoReconnectLabel}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          {i18n.settingsAutoReconnectDesc}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={appSettings.autoReconnectEnabled}
                        onClick={() =>
                          onChangeAppSettings((prev) => ({
                            ...prev,
                            autoReconnectEnabled: !prev.autoReconnectEnabled,
                          }))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          appSettings.autoReconnectEnabled
                            ? "bg-primary"
                            : "bg-secondary"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                            appSettings.autoReconnectEnabled
                              ? "translate-x-5"
                              : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Alive Interval
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={5}
                          max={600}
                          disabled={!appSettings.keepAliveEnabled}
                          value={appSettings.keepAliveIntervalSecs}
                          onChange={(e) =>
                            onChangeAppSettings((prev) => ({
                              ...prev,
                              keepAliveIntervalSecs: Math.max(
                                5,
                                Math.min(600, Number(e.target.value) || 60),
                              ),
                            }))
                          }
                          className="w-16 px-2.5 py-1.5 rounded-lg bg-secondary/80 border border-border text-right text-[13px] font-mono text-foreground focus:outline-none focus:border-primary disabled:opacity-40"
                        />
                        <span className="text-xs text-muted-foreground w-14">
                          seconds
                        </span>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground px-1 pt-0.5">
                    Sends periodic signals to prevent idle SSH sessions from
                    disconnecting.
                  </p>
                </section>
              </>
            )}

            {/* DASHBOARD TAB */}
            {activeTab === "dashboard" && (
              <section className="space-y-2">
                <h2 className="text-[13px] font-semibold text-foreground px-1">
                  Telemetry & Real-Time Metrics
                </h2>
                <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3.5">
                    <div>
                      <div className="text-[13px] font-medium text-foreground">
                        Telemetry Refresh Interval
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Frequency of live CPU, Memory, Disk, and Network polling
                      </div>
                    </div>
                    <div className="w-40">
                      <SelectField
                        value={String(appSettings.dashboardRefreshSecs)}
                        onChange={(v) =>
                          onChangeAppSettings((prev) => ({
                            ...prev,
                            dashboardRefreshSecs: Number(v) || 2,
                          }))
                        }
                        options={[
                          { value: "1", label: "1 second" },
                          { value: "2", label: "2 seconds" },
                          { value: "5", label: "5 seconds" },
                          { value: "10", label: "10 seconds" },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-4 py-3.5">
                    <div>
                      <div className="text-[13px] font-medium text-foreground">
                        Temperature Unit
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Used for CPU and GPU thermal sensors
                      </div>
                    </div>
                    <div className="w-40">
                      <SelectField
                        value={appSettings.temperatureUnit}
                        onChange={(v) =>
                          onChangeAppSettings((prev) => ({
                            ...prev,
                            temperatureUnit: v === "F" ? "F" : "C",
                          }))
                        }
                        options={[
                          { value: "C", label: "Celsius (°C)" },
                          { value: "F", label: "Fahrenheit (°F)" },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-4 py-3.5">
                    <div>
                      <div className="text-[13px] font-medium text-foreground">
                        Show Side Monitor Drawer in Terminal View
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Automatically open the side monitor drawer when
                        connecting to a machine via SSH
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={appSettings.autoOpenMonitorOnSsh}
                      onClick={() =>
                        onChangeAppSettings((prev) => ({
                          ...prev,
                          autoOpenMonitorOnSsh: !prev.autoOpenMonitorOnSsh,
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        appSettings.autoOpenMonitorOnSsh
                          ? "bg-primary"
                          : "bg-secondary"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                          appSettings.autoOpenMonitorOnSsh
                            ? "translate-x-5"
                            : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* TERMINAL TAB (Matches Reference Screenshot 11 & 12) */}
            {activeTab === "terminal" && (
              <>
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-[13px] font-semibold text-foreground">
                      Preview
                    </h2>
                    <div className="inline-flex items-center p-0.5 rounded-xl bg-secondary/90 border border-border/80">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeTheme((prev) => ({
                            ...prev,
                            terminalPreset: "solarized-light",
                          }))
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                          activePreset.mode === "light"
                            ? "bg-card text-foreground shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5" />
                        Light
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activePreset.mode === "light") {
                            onChangeTheme((prev) => ({
                              ...prev,
                              terminalPreset: "tokyo-night",
                            }));
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                          activePreset.mode === "dark"
                            ? "bg-card text-foreground shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5" />
                        Dark
                      </button>
                    </div>
                  </div>

                  {/* Live ANSI Terminal Preview Box */}
                  <div
                    className="rounded-2xl border border-border/90 p-5 shadow-inner transition-colors duration-200 overflow-x-auto"
                    style={{
                      backgroundColor: activePreset.theme.background,
                      color: activePreset.theme.foreground,
                      fontFamily: resolveTerminalFontCss(
                        themeConfig.fontFamily,
                      ),
                      fontSize: `${themeConfig.fontSize}px`,
                      lineHeight: themeConfig.lineHeight,
                      letterSpacing: `${themeConfig.letterSpacing}px`,
                    }}
                  >
                    <div>
                      <span
                        style={{
                          color: activePreset.theme.green,
                          fontWeight: 600,
                        }}
                      >
                        user@host
                      </span>
                      <span>:</span>
                      <span
                        style={{
                          color: activePreset.theme.blue,
                          fontWeight: 600,
                        }}
                      >
                        ~
                      </span>
                      <span>$ ls -la</span>
                    </div>
                    <div>
                      <span>drwxr-xr-x  5 user staff  160B Mar 19 </span>
                      <span style={{ color: activePreset.theme.cyan }}>
                        .config
                      </span>
                    </div>
                    <div>
                      <span>-rwxr-xr-x  1 user staff  2.4K Mar 19 </span>
                      <span style={{ color: activePreset.theme.red }}>
                        deploy.sh
                      </span>
                    </div>
                    <div>
                      <span>-rw-r--r--  1 user staff  512B Mar 19 </span>
                      <span style={{ color: activePreset.theme.yellow }}>
                        config.yml
                      </span>
                    </div>
                    <div>
                      <span
                        style={{
                          color: activePreset.theme.green,
                          fontWeight: 600,
                        }}
                      >
                        user@host
                      </span>
                      <span>:</span>
                      <span
                        style={{
                          color: activePreset.theme.blue,
                          fontWeight: 600,
                        }}
                      >
                        ~
                      </span>
                      <span>$ echo </span>
                      <span style={{ color: activePreset.theme.magenta }}>
                        &quot;Ready to connect!&quot;
                      </span>
                    </div>
                    <div>Ready to connect!</div>
                    <div className="flex items-center">
                      <span
                        style={{
                          color: activePreset.theme.green,
                          fontWeight: 600,
                        }}
                      >
                        user@host
                      </span>
                      <span>:</span>
                      <span
                        style={{
                          color: activePreset.theme.blue,
                          fontWeight: 600,
                        }}
                      >
                        ~
                      </span>
                      <span>$&nbsp;</span>
                      <span
                        className="inline-block"
                        style={{
                          backgroundColor:
                            themeConfig.cursorStyle === "block"
                              ? activePreset.theme.cursor
                              : "transparent",
                          borderLeft:
                            themeConfig.cursorStyle === "bar"
                              ? `2px solid ${activePreset.theme.cursor}`
                              : undefined,
                          borderBottom:
                            themeConfig.cursorStyle === "underline"
                              ? `2px solid ${activePreset.theme.cursor}`
                              : undefined,
                          width:
                            themeConfig.cursorStyle === "bar" ? "2px" : "8px",
                          height: `${Math.round(themeConfig.fontSize * 1.15)}px`,
                        }}
                      />
                    </div>
                  </div>
                </section>

                {/* Color & Cursor Configuration Group */}
                <section className="space-y-2">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    Color
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Color Palette
                      </span>
                      <div className="w-56">
                        <SelectField
                          value={themeConfig.terminalPreset}
                          onChange={(val) =>
                            onChangeTheme((prev) => ({
                              ...prev,
                              terminalPreset: val as TerminalPresetId,
                            }))
                          }
                          options={TERMINAL_PRESETS.map((p) => ({
                            value: p.id,
                            label: p.name,
                          }))}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Cursor Style
                      </span>
                      <div className="inline-flex p-0.5 rounded-xl bg-secondary/90 border border-border/80">
                        {(
                          [
                            { id: "block", label: "Block" },
                            { id: "bar", label: "Bar" },
                            { id: "underline", label: "Underline" },
                          ] as { id: TerminalCursorStyle; label: string }[]
                        ).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              onChangeTheme((prev) => ({
                                ...prev,
                                cursorStyle: c.id,
                              }))
                            }
                            className={`px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                              themeConfig.cursorStyle === c.id
                                ? "bg-card text-foreground shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Visual Color Palette Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                    {TERMINAL_PRESETS.map((preset) => {
                      const active = themeConfig.terminalPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            onChangeTheme((prev) => ({
                              ...prev,
                              terminalPreset: preset.id,
                            }))
                          }
                          className={`flex flex-col gap-2 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            active
                              ? "border-primary bg-primary/10 shadow-xs"
                              : "border-border/70 bg-card/50 hover:bg-accent/40"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-foreground truncate">
                              {preset.name}
                            </span>
                            {active && (
                              <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                            )}
                          </div>
                          <div
                            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-white/10"
                            style={{
                              backgroundColor: preset.theme.background,
                            }}
                          >
                            {preset.swatches.map((hex, i) => (
                              <span
                                key={i}
                                className="w-3 h-3 rounded-full"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Font Configuration Group */}
                <section className="space-y-2">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    Font
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Font
                      </span>
                      <div className="w-52">
                        <SelectField
                          value={themeConfig.fontFamily}
                          onChange={(val) =>
                            onChangeTheme((prev) => ({
                              ...prev,
                              fontFamily: val as TerminalFontFamilyId,
                            }))
                          }
                          options={TERMINAL_FONT_FAMILIES.map((f) => ({
                            value: f.id,
                            label: f.label,
                          }))}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Font Size
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={10}
                          max={22}
                          value={themeConfig.fontSize}
                          onChange={(e) =>
                            onChangeTheme((prev) => ({
                              ...prev,
                              fontSize: Math.max(
                                10,
                                Math.min(22, Number(e.target.value) || 13),
                              ),
                            }))
                          }
                          className="w-16 px-2.5 py-1.5 rounded-lg bg-secondary/80 border border-border text-right text-[13px] font-mono text-foreground focus:outline-none focus:border-primary"
                        />
                        <div className="inline-flex rounded-lg border border-border bg-secondary/70 overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeTheme((prev) => ({
                                ...prev,
                                fontSize: Math.max(10, prev.fontSize - 1),
                              }))
                            }
                            className="p-1.5 hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeTheme((prev) => ({
                                ...prev,
                                fontSize: Math.min(22, prev.fontSize + 1),
                              }))
                            }
                            className="p-1.5 hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer border-l border-border"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Line Height
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step={0.1}
                          min={1.0}
                          max={2.0}
                          value={themeConfig.lineHeight}
                          onChange={(e) =>
                            onChangeTheme((prev) => ({
                              ...prev,
                              lineHeight: Number(
                                Math.max(
                                  1.0,
                                  Math.min(2.0, Number(e.target.value) || 1.2),
                                ).toFixed(1),
                              ),
                            }))
                          }
                          className="w-16 px-2.5 py-1.5 rounded-lg bg-secondary/80 border border-border text-right text-[13px] font-mono text-foreground focus:outline-none focus:border-primary"
                        />
                        <div className="inline-flex rounded-lg border border-border bg-secondary/70 overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeTheme((prev) => ({
                                ...prev,
                                lineHeight: Number(
                                  Math.max(1.0, prev.lineHeight - 0.1).toFixed(
                                    1,
                                  ),
                                ),
                              }))
                            }
                            className="p-1.5 hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeTheme((prev) => ({
                                ...prev,
                                lineHeight: Number(
                                  Math.min(2.0, prev.lineHeight + 0.1).toFixed(
                                    1,
                                  ),
                                ),
                              }))
                            }
                            className="p-1.5 hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer border-l border-border"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] font-medium text-foreground">
                        Letter Spacing
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step={0.5}
                          min={-2}
                          max={6}
                          value={themeConfig.letterSpacing}
                          onChange={(e) =>
                            onChangeTheme((prev) => ({
                              ...prev,
                              letterSpacing: Math.max(
                                -2,
                                Math.min(6, Number(e.target.value) || 0),
                              ),
                            }))
                          }
                          className="w-16 px-2.5 py-1.5 rounded-lg bg-secondary/80 border border-border text-right text-[13px] font-mono text-foreground focus:outline-none focus:border-primary"
                        />
                        <div className="inline-flex rounded-lg border border-border bg-secondary/70 overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeTheme((prev) => ({
                                ...prev,
                                letterSpacing: Math.max(
                                  -2,
                                  prev.letterSpacing - 0.5,
                                ),
                              }))
                            }
                            className="p-1.5 hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeTheme((prev) => ({
                                ...prev,
                                letterSpacing: Math.min(
                                  6,
                                  prev.letterSpacing + 0.5,
                                ),
                              }))
                            }
                            className="p-1.5 hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer border-l border-border"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="space-y-2">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    {i18n.settingsClipboardTitle}
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <div>
                        <div className="text-[13px] font-medium text-foreground">
                          {i18n.settingsCopyOnSelectLabel}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {i18n.settingsCopyOnSelectDesc}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={appSettings.copyOnSelect}
                        onClick={() =>
                          onChangeAppSettings((prev) => ({
                            ...prev,
                            copyOnSelect: !prev.copyOnSelect,
                          }))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          appSettings.copyOnSelect ? "bg-primary" : "bg-secondary"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                            appSettings.copyOnSelect
                              ? "translate-x-5"
                              : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </section>
                {/* Keyword Highlight Rules */}
                {(() => {
                  const rules = appSettings.highlightRules ?? DEFAULT_HIGHLIGHT_RULES;
                  const compiled = compileHighlightRules(rules);
                  const colorOptions: { value: HighlightColorToken; label: string }[] = [
                    { value: "danger", label: i18n.settingsHighlightsColorDanger },
                    { value: "warning", label: i18n.settingsHighlightsColorWarning },
                    { value: "success", label: i18n.settingsHighlightsColorSuccess },
                    { value: "info", label: i18n.settingsHighlightsColorInfo },
                    { value: "accent", label: i18n.settingsHighlightsColorAccent },
                    { value: "purple", label: i18n.settingsHighlightsColorPurple },
                  ];
                  const updateRule = (id: string, patch: Partial<KeywordHighlightRule>) => {
                    onChangeAppSettings((prev) => ({
                      ...prev,
                      highlightRules: (prev.highlightRules ?? DEFAULT_HIGHLIGHT_RULES).map(
                        (r) => (r.id === id ? { ...r, ...patch } : r),
                      ),
                    }));
                  };
                  const removeRule = (id: string) => {
                    onChangeAppSettings((prev) => ({
                      ...prev,
                      highlightRules: (prev.highlightRules ?? DEFAULT_HIGHLIGHT_RULES).filter(
                        (r) => r.id !== id,
                      ),
                    }));
                  };
                  const addRule = () => {
                    const newRule: KeywordHighlightRule = {
                      id: `hl-${Date.now()}`,
                      pattern: "",
                      color: "warning",
                      isRegex: false,
                      caseSensitive: false,
                      enabled: true,
                    };
                    onChangeAppSettings((prev) => ({
                      ...prev,
                      highlightRules: [
                        ...(prev.highlightRules ?? DEFAULT_HIGHLIGHT_RULES),
                        newRule,
                      ],
                    }));
                  };
                  return (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="text-[13px] font-semibold text-foreground flex items-center gap-2">
                          <Highlighter className="w-3.5 h-3.5 text-primary" />
                          <span>{i18n.settingsHighlightsTitle}</span>
                        </h2>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeAppSettings((prev) => ({
                                ...prev,
                                highlightRules: DEFAULT_HIGHLIGHT_RULES.map((r) => ({ ...r })),
                              }))
                            }
                            className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                          >
                            {i18n.settingsHighlightsReset}
                          </button>
                          <button
                            type="button"
                            onClick={addRule}
                            className="px-2.5 py-1 rounded-lg bg-primary/15 text-primary border border-primary/30 hover:bg-primary/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            {i18n.settingsHighlightsAddRule}
                          </button>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60">
                        <div className="flex items-center justify-between px-4 py-3.5 gap-4">
                          <div>
                            <div className="text-[13px] font-medium text-foreground">
                              {i18n.settingsHighlightsMasterLabel}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {i18n.settingsHighlightsDesc}
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={appSettings.highlightRulesEnabled}
                            onClick={() =>
                              onChangeAppSettings((prev) => ({
                                ...prev,
                                highlightRulesEnabled: !prev.highlightRulesEnabled,
                              }))
                            }
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                              appSettings.highlightRulesEnabled
                                ? "bg-primary"
                                : "bg-secondary"
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                                appSettings.highlightRulesEnabled
                                  ? "translate-x-5"
                                  : "translate-x-0"
                              }`}
                            />
                          </button>
                        </div>

                        {rules.length === 0 ? (
                          <div className="px-4 py-6 text-center text-xs text-muted-foreground">
                            {i18n.settingsHighlightsEmpty}
                          </div>
                        ) : (
                          rules.map((rule, idx) => {
                            const compileErr = compiled[idx]?.error;
                            return (
                              <div key={rule.id} className="px-4 py-2.5 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={rule.enabled}
                                    onChange={(e) =>
                                      updateRule(rule.id, { enabled: e.target.checked })
                                    }
                                    className="rounded border-border cursor-pointer shrink-0"
                                  />
                                  <input
                                    type="text"
                                    value={rule.pattern}
                                    onChange={(e) =>
                                      updateRule(rule.id, { pattern: e.target.value })
                                    }
                                    placeholder={i18n.settingsHighlightsPatternPlaceholder}
                                    className={`flex-1 min-w-[120px] h-8 px-2.5 rounded-lg bg-input border text-xs font-mono text-foreground focus:outline-none ${
                                      compileErr
                                        ? "border-danger"
                                        : "border-border focus:border-primary"
                                    }`}
                                  />
                                  <div className="w-40 shrink-0">
                                    <SelectField
                                      value={rule.color}
                                      size="sm"
                                      menuPlacement="top"
                                      onChange={(val) =>
                                        updateRule(rule.id, {
                                          color: val as HighlightColorToken,
                                        })
                                      }
                                      options={colorOptions}
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateRule(rule.id, {
                                        caseSensitive: !rule.caseSensitive,
                                      })
                                    }
                                    title={i18n.settingsHighlightsCaseSensitive}
                                    className={`h-7 px-1.5 rounded-md text-[10px] font-mono font-semibold border cursor-pointer transition-colors ${
                                      rule.caseSensitive
                                        ? "bg-primary/20 text-primary border-primary/40"
                                        : "bg-secondary/70 text-muted-foreground border-border/60 hover:text-foreground"
                                    }`}
                                  >
                                    Aa
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateRule(rule.id, { isRegex: !rule.isRegex })
                                    }
                                    title={i18n.settingsHighlightsRegex}
                                    className={`h-7 px-1.5 rounded-md text-[10px] font-mono font-semibold border cursor-pointer transition-colors ${
                                      rule.isRegex
                                        ? "bg-primary/20 text-primary border-primary/40"
                                        : "bg-secondary/70 text-muted-foreground border-border/60 hover:text-foreground"
                                    }`}
                                  >
                                    .*
                                  </button>
                                  <span
                                    className={`hl-token-${rule.color} hidden sm:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 max-w-[90px] truncate`}
                                  >
                                    {rule.pattern.trim() || i18n.settingsHighlightsPreviewLabel}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => removeRule(rule.id)}
                                    className="p-1.5 rounded-lg hover:bg-danger/15 text-muted-foreground hover:text-danger cursor-pointer transition-colors shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                {compileErr && (
                                  <div className="text-[10px] font-mono text-danger pl-6">
                                    {compileErr}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </section>
                  );
                })()}

                {/* Local Shell (empty list on mobile, where only the embedded shell exists) */}
                {shellOptions.length > 0 && (
                  <section className="space-y-2">
                    <h2 className="text-[13px] font-semibold text-foreground px-1">
                      Shell
                    </h2>
                    <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60">
                      <div className="flex items-center justify-between px-4 py-3.5">
                        <div>
                          <div className="text-[13px] font-medium text-foreground">
                            {i18n.settingsLocalShellLabel}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {i18n.settingsLocalShellDesc}
                          </div>
                        </div>
                        <div className="w-56">
                          <SelectField
                            value={appSettings.localShell}
                            onChange={(v) =>
                              onChangeAppSettings((prev) => ({
                                ...prev,
                                localShell: v,
                              }))
                            }
                            options={[
                              { value: "", label: i18n.settingsLocalShellAuto },
                              ...shellOptions.map((s) => ({
                                value: s.id,
                                label: s.label,
                              })),
                            ]}
                          />
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                <section className="space-y-2">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    {i18n.settingsTmuxTitle}
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <div>
                        <div className="text-[13px] font-medium text-foreground">
                          {i18n.settingsTmuxSshLabel}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {i18n.settingsTmuxSshDesc}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={appSettings.tmuxSshEnabled}
                        onClick={() =>
                          onChangeAppSettings((prev) => ({
                            ...prev,
                            tmuxSshEnabled: !prev.tmuxSshEnabled,
                          }))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          appSettings.tmuxSshEnabled
                            ? "bg-primary"
                            : "bg-secondary"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                            appSettings.tmuxSshEnabled
                              ? "translate-x-5"
                              : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between px-4 py-3.5">
                      <div>
                        <div className="text-[13px] font-medium text-foreground">
                          {i18n.settingsTmuxLocalLabel}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {i18n.settingsTmuxLocalDesc}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={appSettings.tmuxLocalEnabled}
                        onClick={() =>
                          onChangeAppSettings((prev) => ({
                            ...prev,
                            tmuxLocalEnabled: !prev.tmuxLocalEnabled,
                          }))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          appSettings.tmuxLocalEnabled
                            ? "bg-primary"
                            : "bg-secondary"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                            appSettings.tmuxLocalEnabled
                              ? "translate-x-5"
                              : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </section>
              </>
            )}

            {/* MACHINE TAGS TAB */}
            {activeTab === "tags" && (
              <section className="space-y-4">
                <h2 className="text-[13px] font-semibold text-foreground px-1">
                  Manage Machine Tags
                </h2>
                <form
                  onSubmit={handleAddTag}
                  className="rounded-2xl border border-border/80 bg-card/65 p-4 flex flex-wrap items-center gap-3"
                >
                  <input
                    type="text"
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder="New tag name (e.g. Production, Kubernetes, DB)..."
                    className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl bg-secondary/80 border border-border text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                  />
                  <div className="flex items-center gap-1.5">
                    {TAG_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setNewTagColor(hex)}
                        className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                          newTagColor === hex
                            ? "scale-115 ring-2 ring-white"
                            : "opacity-75 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Tag
                  </button>
                </form>

                <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                  {resources.tags.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">
                      No custom tags created yet.
                    </div>
                  ) : (
                    resources.tags.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className="w-3.5 h-3.5 rounded-full"
                            style={{ backgroundColor: t.color }}
                          />
                          <span className="text-[13px] font-medium text-foreground">
                            {t.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteTag(t.id)}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* DIAGNOSTICS TAB */}
            {activeTab === "diagnostics" && (
              <section className="space-y-3">
                <h2 className="text-[13px] font-semibold text-foreground px-1">
                  Runtime & Transport Diagnostics
                </h2>
                <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3.5">
                    <span className="text-[13px] text-muted-foreground">
                      SSH Transport Engine
                    </span>
                    <span className="text-[13px] font-mono text-foreground">
                      Async Tokio + Russh (Truecolor PTY)
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3.5">
                    <span className="text-[13px] text-muted-foreground">
                      Terminal Renderer
                    </span>
                    <span className="text-[13px] font-mono text-foreground">
                      Xterm.js Unified Canvas (Local &amp; Remote Parity)
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3.5">
                    <span className="text-[13px] text-muted-foreground">
                      Configured Identities / Keys / Proxies
                    </span>
                    <span className="text-[13px] font-mono text-foreground">
                      {resources.identities.length} Identities ·{" "}
                      {resources.sshKeys.length} Keys ·{" "}
                      {resources.proxyProfiles.length} Proxies
                    </span>
                  </div>
                </div>
              </section>
            )}

            {/* SHORTCUTS TAB */}
            {activeTab === "shortcuts" && (
              <ShortcutSettings
                lang={lang}
                overrides={appSettings.shortcuts}
                onChangeAppSettings={onChangeAppSettings}
              />
            )}

            {/* AI AGENT TAB (Mode-scoped progressive disclosure) */}
            {activeTab === "aiAgent" && (() => {
              const activeUiMode: "byok" | "acp" | "tui" =
                appSettings.aiPreferredMode === "tui"
                  ? "tui"
                  : appSettings.aiSidebarBackend === "acp"
                    ? "acp"
                    : "byok";
              const selectedTuiMeta = agentRuntimes.find(
                (r) => r.kind === appSettings.aiDefaultRuntime,
              );
              const selectedAcpMeta = acpRuntimes.find(
                (r) => r.kind === appSettings.aiAcpRuntime,
              );
              const selectMode = (mode: "byok" | "acp" | "tui") => {
                if (mode === "tui") {
                  onChangeAppSettings((prev) => ({
                    ...prev,
                    aiPreferredMode: "tui",
                  }));
                } else {
                  onChangeAppSettings((prev) => ({
                    ...prev,
                    aiPreferredMode: "sidebar",
                    aiSidebarBackend: mode === "acp" ? "acp" : "llm",
                  }));
                }
              };

              return (
                <>
                  {/* 0. Standalone CLI & External MCP (available regardless of built-in AI toggle) */}
                  <section className="space-y-2">
                    <h2 className="text-[13px] font-semibold text-foreground px-1">
                      {lang === "vi"
                        ? "SSH Box CLI & MCP bên ngoài"
                        : "SSH Box CLI & External MCP"}
                    </h2>
                    <div className="rounded-2xl border border-border/80 bg-card/65 p-4 space-y-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-medium text-foreground font-mono">
                              sshbox
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                cliStatus?.installed
                                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                  : "bg-secondary text-muted-foreground border-border"
                              }`}
                            >
                              {cliStatus?.installed
                                ? lang === "vi"
                                  ? "Đã cài"
                                  : "Installed"
                                : lang === "vi"
                                  ? "Chưa cài"
                                  : "Not installed"}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {lang === "vi"
                              ? "Chạy độc lập kể cả khi tắt SSH Box, truy cập toàn bộ workspace và hỗ trợ sshbox mcp cho AI agent."
                              : "Works standalone even when SSH Box is closed, spans all workspaces, and exposes sshbox mcp for external AI agents."}
                          </div>
                          {cliStatus?.installedPath && (
                            <div className="text-[11px] font-mono text-muted-foreground/90 break-all">
                              {cliStatus.installedPath}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={cliBusy}
                            onClick={handleInstallCli}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                          >
                            {cliStatus?.installed
                              ? lang === "vi"
                                ? "Cài lại"
                                : "Reinstall"
                              : lang === "vi"
                                ? "Cài đặt CLI"
                                : "Install CLI"}
                          </button>
                          {cliStatus?.installed && (
                            <button
                              type="button"
                              disabled={cliBusy}
                              onClick={handleUninstallCli}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-secondary/70 text-foreground hover:bg-secondary disabled:opacity-50 cursor-pointer"
                            >
                              {lang === "vi" ? "Gỡ bỏ" : "Uninstall"}
                            </button>
                          )}
                        </div>
                      </div>

                      {cliStatus?.pathHint && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 space-y-1">
                          <div>
                            {lang === "vi"
                              ? "Thư mục CLI chưa nằm trong PATH:"
                              : "CLI directory is not in PATH yet:"}
                          </div>
                          <code className="block font-mono text-[11px] break-all">
                            {cliStatus.pathHint}
                          </code>
                        </div>
                      )}

                      {cliFeedback && (
                        <div className="text-[11px] text-muted-foreground">
                          {cliFeedback}
                        </div>
                      )}

                      <div className="pt-2 border-t border-border/60 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="text-xs font-medium text-foreground">
                            {lang === "vi"
                              ? "Chính sách CLI & MCP"
                              : "CLI & MCP Policy"}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {lang === "vi"
                              ? "Standard từ chối ngay lệnh nguy hiểm (cần --yes) và thay đổi trên host prod (cần --allow-prod)."
                              : "Standard fails fast on high-risk commands (--yes) and production mutations (--allow-prod)."}
                          </div>
                        </div>
                        <div className="inline-flex rounded-lg border border-border/80 bg-background/70 p-0.5">
                          {(
                            [
                              { id: "readOnly", label: "Read-only" },
                              { id: "standard", label: "Standard" },
                              { id: "full", label: "Full" },
                            ] as { id: CliPolicyMode; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                onChangeAppSettings((prev) => ({
                                  ...prev,
                                  cliPolicy: opt.id,
                                }))
                              }
                              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                                (appSettings.cliPolicy ?? "standard") === opt.id
                                  ? "bg-primary text-primary-foreground"
                                  : "text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border/60 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-foreground">
                            {lang === "vi"
                              ? "Cấu hình MCP (Claude / Codex / Cursor)"
                              : "MCP Config (Claude / Codex / Cursor)"}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const snippet = JSON.stringify(
                                {
                                  mcpServers: {
                                    sshbox: {
                                      command: "sshbox",
                                      args: ["mcp"],
                                    },
                                  },
                                },
                                null,
                                2,
                              );
                              void navigator.clipboard
                                ?.writeText(snippet)
                                .then(() => {
                                  setMcpCopied(true);
                                  window.setTimeout(
                                    () => setMcpCopied(false),
                                    1800,
                                  );
                                });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border border-border bg-secondary/70 text-foreground hover:bg-secondary cursor-pointer"
                          >
                            {mcpCopied ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {mcpCopied
                              ? lang === "vi"
                                ? "Đã chép"
                                : "Copied"
                              : lang === "vi"
                                ? "Sao chép"
                                : "Copy"}
                          </button>
                        </div>
                        <pre className="rounded-xl bg-background/80 border border-border/70 p-2.5 text-[11px] font-mono text-muted-foreground overflow-x-auto">{`{
  "mcpServers": {
    "sshbox": {
      "command": "sshbox",
      "args": ["mcp"]
    }
  }
}`}</pre>
                      </div>
                    </div>
                  </section>

                  {/* 1. Simple On/Off Toggle */}
                  <section>
                    <div className="rounded-2xl border border-border/80 bg-card/65 px-4 py-3.5 flex items-center justify-between gap-4">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-[13px] font-medium text-foreground">
                          {lang === "vi"
                            ? "Bật Trợ lý AI"
                            : "Enable AI Assistant"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {i18n.aiTosNote}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeAppSettings((prev) => ({
                            ...prev,
                            aiAgentEnabled: !prev.aiAgentEnabled,
                          }))
                        }
                        className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                          appSettings.aiAgentEnabled
                            ? "bg-primary"
                            : "bg-secondary border border-border"
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                            appSettings.aiAgentEnabled
                              ? "translate-x-6"
                              : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                  </section>

                  {appSettings.aiAgentEnabled && (
                    <>
                      {/* 2. Mode Picker (pick ONE active mode) */}
                      <section className="space-y-2">
                        <h2 className="text-[13px] font-semibold text-foreground px-1">
                          {lang === "vi" ? "Cách kết nối" : "Connection Mode"}
                        </h2>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {(
                            [
                              {
                                id: "byok",
                                icon: <KeyRound className="w-3.5 h-3.5 text-emerald-400" />,
                                title: "API Key / Ollama",
                                desc:
                                  lang === "vi"
                                    ? "Khung chat · Ollama, OpenAI, Anthropic, MiniMax"
                                    : "Chat panel · Ollama, OpenAI, Anthropic, MiniMax",
                              },
                              {
                                id: "acp",
                                icon: <Sparkles className="w-3.5 h-3.5 text-sky-400" />,
                                title:
                                  lang === "vi"
                                    ? "Công cụ AI (Khung chat)"
                                    : "AI Tool (Chat)",
                                desc:
                                  lang === "vi"
                                    ? "Khung chat · OpenCode, Gemini CLI..."
                                    : "Chat panel · OpenCode, Gemini CLI...",
                              },
                              {
                                id: "tui",
                                icon: <TerminalIcon className="w-3.5 h-3.5 text-amber-400" />,
                                title:
                                  lang === "vi"
                                    ? "Công cụ AI (Terminal)"
                                    : "AI Tool (Terminal)",
                                desc:
                                  lang === "vi"
                                    ? "Mở trực tiếp Claude Code, Codex, OpenCode"
                                    : "Run Claude Code, Codex, OpenCode directly",
                              },
                            ] as const
                          ).map((item) => {
                            const selected = activeUiMode === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => selectMode(item.id)}
                                className={`text-left rounded-2xl border p-3.5 transition-all hover:-translate-y-0.5 active:scale-[0.985] cursor-pointer space-y-1.5 ${
                                  selected
                                    ? "border-primary bg-primary/10 shadow-xs"
                                    : "border-border/80 bg-card/65 hover:bg-accent/50"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                    {item.icon}
                                    <span>{item.title}</span>
                                  </span>
                                  {selected && (
                                    <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                                  )}
                                </div>
                                <div className="text-[11px] text-muted-foreground leading-snug">
                                  {item.desc}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </section>

                      {/* 3. Single Active Mode Configuration Card */}
                      {activeUiMode === "byok" && (
                        <section key="cfg-byok" className="space-y-2 ai-msg-enter">
                          <h2 className="text-[13px] font-semibold text-foreground px-1">
                            {lang === "vi"
                              ? "Cài đặt API / Ollama"
                              : "API / Ollama Setup"}
                          </h2>
                          <div className="rounded-2xl border border-border/80 bg-card/65 p-4 space-y-3">
                            <label className="block space-y-1">
                              <span className="text-xs text-muted-foreground">
                                Provider
                              </span>
                              <select
                                value={appSettings.aiLlmProvider}
                                onChange={(e) => {
                                  const p = e.target.value as LlmProviderKind;
                                  const presets: Record<
                                    LlmProviderKind,
                                    { baseUrl: string; model: string }
                                  > = {
                                    ollama: {
                                      baseUrl: "http://127.0.0.1:11434/v1",
                                      model: "qwen2.5-coder:7b",
                                    },
                                    openaiCompatible: {
                                      baseUrl: "https://api.openai.com/v1",
                                      model: "gpt-4o-mini",
                                    },
                                    anthropic: {
                                      baseUrl: "https://api.anthropic.com/v1",
                                      model: "claude-sonnet-4-20250514",
                                    },
                                    minimax: {
                                      baseUrl: "https://api.minimax.io/v1",
                                      model: "MiniMax-M4",
                                    },
                                  };
                                  onChangeAppSettings((prev) => ({
                                    ...prev,
                                    aiLlmProvider: p,
                                    aiLlmBaseUrl: presets[p].baseUrl,
                                    aiLlmModel: presets[p].model,
                                  }));
                                }}
                                className="w-full h-8 px-2.5 rounded-lg bg-background border border-border text-xs text-foreground"
                              >
                                <option value="ollama">
                                  {lang === "vi"
                                    ? "Ollama (Trên máy)"
                                    : "Ollama (Local)"}
                                </option>
                                <option value="minimax">MiniMax</option>
                                <option value="openaiCompatible">
                                  {lang === "vi"
                                    ? "OpenAI (hoặc tương thích)"
                                    : "OpenAI-compatible"}
                                </option>
                                <option value="anthropic">
                                  Anthropic (Claude)
                                </option>
                              </select>
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <label className="block space-y-1">
                                <span className="text-xs text-muted-foreground">
                                  Base URL
                                </span>
                                <input
                                  type="text"
                                  value={appSettings.aiLlmBaseUrl}
                                  onChange={(e) =>
                                    onChangeAppSettings((prev) => ({
                                      ...prev,
                                      aiLlmBaseUrl: e.target.value,
                                    }))
                                  }
                                  className="w-full h-8 px-3 rounded-lg bg-background border border-border text-xs font-mono text-foreground"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-xs text-muted-foreground">
                                  Model
                                </span>
                                <input
                                  type="text"
                                  value={appSettings.aiLlmModel}
                                  onChange={(e) =>
                                    onChangeAppSettings((prev) => ({
                                      ...prev,
                                      aiLlmModel: e.target.value,
                                    }))
                                  }
                                  className="w-full h-8 px-3 rounded-lg bg-background border border-border text-xs font-mono text-foreground"
                                />
                              </label>
                            </div>
                            <div className="space-y-1.5 pt-2 border-t border-border/50">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-muted-foreground">
                                  API Key
                                  {appSettings.aiLlmProvider === "ollama"
                                    ? lang === "vi"
                                      ? " (tùy chọn)"
                                      : " (optional)"
                                    : ""}
                                </span>
                                {hasSavedApiKey && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold">
                                    {i18n.aiKeychainSaved}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  type="password"
                                  value={apiKeyInput}
                                  onChange={(e) =>
                                    setApiKeyInput(e.target.value)
                                  }
                                  placeholder={
                                    appSettings.aiLlmProvider === "ollama"
                                      ? lang === "vi"
                                        ? "Không bắt buộc với Ollama"
                                        : "Optional for Ollama"
                                      : lang === "vi"
                                        ? "Dán API key…"
                                        : "Paste API key…"
                                  }
                                  className="flex-1 h-8 px-3 rounded-lg bg-background border border-border text-xs font-mono text-foreground"
                                />
                                <button
                                  type="button"
                                  onClick={handleSaveApiKey}
                                  disabled={!apiKeyInput.trim()}
                                  className="h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-semibold cursor-pointer disabled:opacity-40"
                                >
                                  {i18n.aiSaveKeyBtn}
                                </button>
                                {hasSavedApiKey && (
                                  <button
                                    type="button"
                                    onClick={handleRemoveApiKey}
                                    className="h-8 px-2.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-400 text-xs font-medium cursor-pointer"
                                  >
                                    {i18n.aiRemoveKeyBtn}
                                  </button>
                                )}
                              </div>
                              {apiKeyNotice && (
                                <div className="text-[11px] text-emerald-400">
                                  {apiKeyNotice}
                                </div>
                              )}
                            </div>
                          </div>
                        </section>
                      )}

                      {activeUiMode === "acp" && (
                        <section key="cfg-acp" className="space-y-2 ai-msg-enter">
                          <div className="flex items-center justify-between px-1">
                            <h2 className="text-[13px] font-semibold text-foreground">
                              {lang === "vi"
                                ? "Chọn công cụ AI"
                                : "Select AI Tool"}
                            </h2>
                            <button
                              type="button"
                              onClick={rescanAgentRuntimes}
                              className="h-7 px-2.5 rounded-lg bg-secondary border border-border text-[11px] font-medium text-foreground inline-flex items-center gap-1.5 hover:bg-accent cursor-pointer"
                            >
                              <Zap
                                className={`w-3 h-3 ${scanningAgents ? "animate-pulse text-primary" : ""}`}
                              />
                              {i18n.aiRescan}
                            </button>
                          </div>
                          <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60">
                            <div className="flex items-center justify-between gap-4 px-4 py-3">
                              <span className="text-[13px] text-foreground">
                                {lang === "vi" ? "Công cụ" : "Tool"}
                              </span>
                              <select
                                value={appSettings.aiAcpRuntime}
                                onChange={(e) =>
                                  onChangeAppSettings((prev) => ({
                                    ...prev,
                                    aiAcpRuntime: e.target
                                      .value as AcpRuntimeKind,
                                  }))
                                }
                                className="h-8 px-2.5 rounded-lg bg-background border border-border text-xs text-foreground"
                              >
                                <option value="opencode">OpenCode</option>
                                <option value="gemini">Gemini CLI</option>
                                <option value="claudeAcp">Claude Agent</option>
                                <option value="codexAcp">Codex</option>
                              </select>
                            </div>
                            {selectedAcpMeta && (
                              <div className="flex items-center justify-between gap-3 px-4 py-3">
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-foreground">
                                    {selectedAcpMeta.label}
                                  </div>
                                  <div className="text-[11px] font-mono text-muted-foreground truncate">
                                    {selectedAcpMeta.available
                                      ? `${selectedAcpMeta.executablePath} ${selectedAcpMeta.args.join(" ")}`
                                      : selectedAcpMeta.note}
                                  </div>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                    selectedAcpMeta.available
                                      ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                      : "bg-secondary text-muted-foreground border border-border"
                                  }`}
                                >
                                  {selectedAcpMeta.available
                                    ? lang === "vi"
                                      ? "Sẵn sàng"
                                      : "Ready"
                                    : lang === "vi"
                                      ? "Chưa có"
                                      : "Missing"}
                                </span>
                              </div>
                            )}
                          </div>
                        </section>
                      )}

                      {activeUiMode === "tui" && (
                        <section key="cfg-tui" className="space-y-2 ai-msg-enter">
                          <div className="flex items-center justify-between px-1">
                            <h2 className="text-[13px] font-semibold text-foreground">
                              {lang === "vi"
                                ? "Chọn công cụ Terminal"
                                : "Select Terminal Tool"}
                            </h2>
                            <button
                              type="button"
                              onClick={rescanAgentRuntimes}
                              className="h-7 px-2.5 rounded-lg bg-secondary border border-border text-[11px] font-medium text-foreground inline-flex items-center gap-1.5 hover:bg-accent cursor-pointer"
                            >
                              <Zap
                                className={`w-3 h-3 ${scanningAgents ? "animate-pulse text-primary" : ""}`}
                              />
                              {i18n.aiRescan}
                            </button>
                          </div>
                          <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60">
                            <div className="flex items-center justify-between gap-4 px-4 py-3">
                              <span className="text-[13px] text-foreground">
                                {lang === "vi" ? "Công cụ" : "Tool"}
                              </span>
                              <select
                                value={appSettings.aiDefaultRuntime}
                                onChange={(e) =>
                                  onChangeAppSettings((prev) => ({
                                    ...prev,
                                    aiDefaultRuntime: e.target.value as
                                      | "claude"
                                      | "codex"
                                      | "opencode",
                                  }))
                                }
                                className="h-8 px-2.5 rounded-lg bg-background border border-border text-xs text-foreground"
                              >
                                <option value="claude">Claude Code</option>
                                <option value="codex">Codex</option>
                                <option value="opencode">OpenCode</option>
                              </select>
                            </div>
                            {selectedTuiMeta && (
                              <div className="flex items-center justify-between gap-3 px-4 py-3">
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-foreground flex items-center gap-2">
                                    <span>{selectedTuiMeta.label}</span>
                                    {selectedTuiMeta.executionEnv.kind ===
                                      "wsl" && (
                                      <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 text-[10px] font-mono">
                                        WSL:{" "}
                                        {selectedTuiMeta.executionEnv.distro}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-mono text-muted-foreground truncate">
                                    {selectedTuiMeta.available
                                      ? `${selectedTuiMeta.executablePath}${selectedTuiMeta.version ? ` · ${selectedTuiMeta.version}` : ""}`
                                      : selectedTuiMeta.note ||
                                        i18n.aiRuntimeUnavailable}
                                  </div>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                    selectedTuiMeta.available
                                      ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                      : "bg-secondary text-muted-foreground border border-border"
                                  }`}
                                >
                                  {selectedTuiMeta.available
                                    ? lang === "vi"
                                      ? "Sẵn sàng"
                                      : "Ready"
                                    : lang === "vi"
                                      ? "Chưa có"
                                      : "Missing"}
                                </span>
                              </div>
                            )}
                            <div className="p-4">
                              <label className="block space-y-1">
                                <span className="text-xs text-muted-foreground">
                                  {lang === "vi"
                                    ? "Đường dẫn tùy chọn"
                                    : "Custom path (optional)"}
                                </span>
                                <input
                                  type="text"
                                  value={
                                    appSettings.aiDefaultRuntime === "claude"
                                      ? appSettings.aiClaudePath
                                      : appSettings.aiDefaultRuntime === "codex"
                                        ? appSettings.aiCodexPath
                                        : appSettings.aiOpencodePath
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    onChangeAppSettings((prev) => ({
                                      ...prev,
                                      ...(prev.aiDefaultRuntime === "claude"
                                        ? { aiClaudePath: val }
                                        : prev.aiDefaultRuntime === "codex"
                                          ? { aiCodexPath: val }
                                          : { aiOpencodePath: val }),
                                    }));
                                  }}
                                  placeholder={
                                    appSettings.aiDefaultRuntime === "claude"
                                      ? "Auto-detect (e.g. /opt/homebrew/bin/claude)"
                                      : appSettings.aiDefaultRuntime === "codex"
                                        ? "Auto-detect (e.g. /usr/local/bin/codex)"
                                        : "Auto-detect (e.g. /opt/homebrew/bin/opencode)"
                                  }
                                  className="w-full h-8 px-3 rounded-lg bg-background border border-border text-xs font-mono text-foreground"
                                />
                              </label>
                            </div>
                          </div>
                        </section>
                      )}

                      {/* 4. Compact Shared Safety Policy */}
                      <section className="space-y-2">
                        <h2 className="text-[13px] font-semibold text-foreground px-1">
                          {lang === "vi" ? "An toàn" : "Safety"}
                        </h2>
                        <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60">
                          <div className="flex items-center justify-between gap-4 px-4 py-3">
                            <span className="text-[13px] text-foreground">
                              {lang === "vi"
                                ? "Quyền chạy lệnh"
                                : "Command Permission"}
                            </span>
                            <select
                              value={appSettings.aiExecutionPolicy}
                              onChange={(e) =>
                                onChangeAppSettings((prev) => ({
                                  ...prev,
                                  aiExecutionPolicy: e.target.value as
                                    | "suggestOnly"
                                    | "askAll"
                                    | "autoReadOnly",
                                }))
                              }
                              className="h-8 px-2.5 rounded-lg bg-background border border-border text-xs text-foreground"
                            >
                              <option value="suggestOnly">
                                {i18n.aiPolicySuggestOnly}
                              </option>
                              <option value="askAll">
                                {i18n.aiPolicyAskAll}
                              </option>
                              <option value="autoReadOnly">
                                {i18n.aiPolicyAutoReadOnly}
                              </option>
                            </select>
                          </div>
                          <div className="flex items-center justify-between gap-4 px-4 py-3">
                            <div className="space-y-0.5">
                              <div className="text-[13px] text-foreground">
                                {lang === "vi"
                                  ? "Bảo vệ máy chủ Production"
                                  : "Protect Production Servers"}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {lang === "vi"
                                  ? "Luôn hỏi duyệt trước khi chạy lệnh trên máy chủ Production."
                                  : "Always ask before running commands on production servers."}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeAppSettings((prev) => ({
                                  ...prev,
                                  aiProtectProdHosts: !prev.aiProtectProdHosts,
                                }))
                              }
                              className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                                appSettings.aiProtectProdHosts
                                  ? "bg-primary"
                                  : "bg-secondary border border-border"
                              }`}
                            >
                              <span
                                className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                                  appSettings.aiProtectProdHosts
                                    ? "translate-x-6"
                                    : "translate-x-1"
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      </section>

                      {/* 5. Collapsible Command History */}
                      <details className="rounded-2xl border border-border/80 bg-card/65 p-3">
                        <summary className="text-xs font-semibold text-foreground cursor-pointer px-1 select-none">
                          {lang === "vi"
                            ? `Lịch sử lệnh AI (${agentAuditLog.length})`
                            : `Command History (${agentAuditLog.length})`}
                        </summary>
                        <div className="mt-2.5 space-y-2 max-h-56 overflow-y-auto">
                          {agentAuditLog.length === 0 ? (
                            <div className="text-xs text-muted-foreground text-center py-3">
                              {i18n.aiAuditEmpty}
                            </div>
                          ) : (
                            [...agentAuditLog].reverse().map((entry) => (
                              <div
                                key={entry.id}
                                className="rounded-xl bg-background/70 border border-border/60 p-2.5 space-y-1 text-[11px]"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono font-semibold text-foreground truncate">
                                    {entry.hostLabel}
                                  </span>
                                  <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                                    {entry.decision} · {entry.risk}
                                  </span>
                                </div>
                                <div className="font-mono text-muted-foreground truncate">
                                  {entry.command}
                                </div>
                                <div className="text-[10px] text-muted-foreground/80">
                                  {new Date(
                                    entry.timestamp * 1000,
                                  ).toLocaleString()}{" "}
                                  · {entry.outcome}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </details>
                    </>
                  )}
                </>
              );
            })()}

            {/* ABOUT TAB */}
            {activeTab === "about" && (
              <>
                <section className="rounded-2xl border border-border/80 bg-card/65 p-6 flex items-center gap-4">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 128 128"
                    className="w-14 h-14 rounded-2xl shadow-md shrink-0"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="sshbox-about-bg" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#2563eb" />
                        <stop offset="1" stopColor="#4f46e5" />
                      </linearGradient>
                    </defs>
                    <rect width="128" height="128" rx="28" fill="url(#sshbox-about-bg)" />
                    <path
                      d="M56 64C70 64 70 36 82 36M56 64h26M56 64C70 64 70 92 82 92"
                      fill="none"
                      stroke="#93c5fd"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M26 40l24 24-24 24"
                      fill="none"
                      stroke="#fff"
                      strokeWidth="11"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="82"
                      y="27"
                      width="22"
                      height="18"
                      rx="4"
                      fill="#1e3a8a"
                      stroke="#fff"
                      strokeWidth="3"
                    />
                    <rect x="82" y="55" width="22" height="18" rx="4" fill="#fff" />
                    <rect
                      x="82"
                      y="83"
                      width="22"
                      height="18"
                      rx="4"
                      fill="#1e3a8a"
                      stroke="#fff"
                      strokeWidth="3"
                    />
                  </svg>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-lg font-bold tracking-tight text-foreground">
                        SSH Box
                      </h2>
                      {appVersion && (
                        <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30 text-[11px] font-mono font-semibold">
                          v{appVersion}
                        </span>
                      )}
                      {onOpenChangelog && (
                        <button
                          type="button"
                          onClick={onOpenChangelog}
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-secondary hover:bg-accent text-foreground border border-border/80 text-[11px] font-medium transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 text-primary" />
                          <span>{i18n.changelogViewBtn}</span>
                        </button>
                      )}
                      {autoUpdate?.status === "readyToRestart" && onRestartForUpdate ? (
                        <button
                          type="button"
                          onClick={onRestartForUpdate}
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary text-primary-foreground hover:opacity-90 text-[11px] font-medium transition-opacity cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>
                            {lang === "vi"
                              ? `Khởi động lại để cập nhật v${autoUpdate.version}`
                              : `Restart to update v${autoUpdate.version}`}
                          </span>
                        </button>
                      ) : autoUpdate?.status === "downloading" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/30 text-[11px] font-medium">
                          <RefreshCw className="w-3 h-3 animate-spin" />
                          <span>
                            {autoUpdate.progressPercent !== null
                              ? `${lang === "vi" ? "Đang tải" : "Downloading"} v${autoUpdate.version} (${autoUpdate.progressPercent}%)`
                              : `${lang === "vi" ? "Đang tải" : "Downloading"} v${autoUpdate.version}...`}
                          </span>
                        </span>
                      ) : (
                        onCheckForUpdates && (
                          <button
                            type="button"
                            disabled={checkingUpdate || autoUpdate?.status === "installing"}
                            onClick={handleManualCheckUpdate}
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-secondary hover:bg-accent text-foreground border border-border/80 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${checkingUpdate ? "animate-spin text-primary" : ""}`}
                            />
                            <span>
                              {checkingUpdate
                                ? lang === "vi"
                                  ? "Đang kiểm tra..."
                                  : "Checking..."
                                : lang === "vi"
                                  ? "Kiểm tra cập nhật"
                                  : "Check for updates"}
                            </span>
                          </button>
                        )
                      )}
                    </div>
                    {updateCheckNotice && (
                      <div className="text-[11px] text-muted-foreground mt-1">
                        {updateCheckNotice}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      {lang === "vi"
                        ? "Ứng dụng quản lý SSH, Terminal, SFTP và điều khiển máy chủ toàn diện."
                        : "All-in-one SSH client, terminal, SFTP manager, and server control center."}
                    </p>
                  </div>
                </section>

                <section className="space-y-2">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    {lang === "vi" ? "Thông tin sản phẩm" : "Product Information"}
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 divide-y divide-border/60 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] text-muted-foreground">
                        {lang === "vi" ? "Phiên bản" : "Version"}
                      </span>
                      <span className="text-[13px] font-mono font-medium text-foreground">
                        {appVersion || "0.2.1"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] text-muted-foreground">
                        {lang === "vi" ? "Tác giả" : "Author"}
                      </span>
                      <span className="text-[13px] font-medium text-foreground">
                        Neos Nguyen (@nvdnvd00)
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] text-muted-foreground">
                        {lang === "vi" ? "Giấy phép" : "License"}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30">
                        Apache License 2.0
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] text-muted-foreground">
                        {lang === "vi" ? "Bản quyền" : "Copyright"}
                      </span>
                      <span className="text-[13px] text-foreground">
                        © 2026 Neos Nguyen
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span className="text-[13px] text-muted-foreground">
                        GitHub
                      </span>
                      <span className="text-[13px] font-mono text-foreground select-text">
                        github.com/nvdnvd00/ssh-box
                      </span>
                    </div>
                  </div>
                </section>

                <section className="space-y-2">
                  <h2 className="text-[13px] font-semibold text-foreground px-1">
                    {lang === "vi" ? "Giấy phép nguồn mở" : "Open Source License"}
                  </h2>
                  <div className="rounded-2xl border border-border/80 bg-card/65 p-4 space-y-1.5">
                    <div className="text-xs font-semibold text-foreground">
                      Apache License, Version 2.0
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted-foreground select-text">
                      {lang === "vi"
                        ? "Copyright 2026 Neos Nguyen (nvdnvd00). Phần mềm được cấp phép theo Apache License 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Bạn được phép tự do sử dụng, sửa đổi và phân phối lại theo các điều kiện của giấy phép. Phần mềm được cung cấp trên cơ sở \"NGUYÊN TRẠNG\" (AS IS), không kèm theo bất kỳ bảo đảm nào."
                        : "Copyright 2026 Neos Nguyen (nvdnvd00). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). You may freely use, modify, and redistribute this software under the terms of the license. Distributed on an \"AS IS\" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND."}
                    </p>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
