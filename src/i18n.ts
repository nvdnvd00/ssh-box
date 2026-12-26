import type { AppLanguage } from "./themes";

export interface AppI18nStrings {
  // Navigation & Sidebar
  navDashboard: string;
  navHome: string;
  navBack: string;
  navForward: string;
  navBackTo: string;
  navForwardTo: string;
  navKeychain: string;
  navMachines: string;
  navIdentities: string;
  navSshKeys: string;
  navKnownHosts: string;
  navProxyProfiles: string;
  navPortForwarding: string;
  navSnippets: string;
  navDocker: string;
  navSftp: string;
  navTerminal: string;
  machineTabMonitor: string;
  machineTabDocker: string;
  machineTabSecurity: string;
  machineTabPackages: string;
  dockerTabContainers: string;
  dockerTabCompose: string;
  dockerTabImages: string;
  dockerTabVolumes: string;
  dockerTabNetworks: string;
  dockerEngineLabel: string;
  dockerStatusRunning: string;
  dockerStatusStopped: string;
  dockerStatusPaused: string;
  dockerRefresh: string;
  dockerAutoRefreshOff: string;
  dockerAutoRefreshLabel: string;
  dockerLoading: string;
  dockerNotInstalledTitle: string;
  dockerNotInstalledDesc: string;
  dockerInstallInPackages: string;
  dockerDaemonDownTitle: string;
  dockerDaemonDownDesc: string;
  dockerRetry: string;
  dockerManageLink: string;
  dockerSearchContainers: string;
  dockerSearchCompose: string;
  dockerSearchImages: string;
  dockerSearchVolumes: string;
  dockerSearchNetworks: string;
  dockerFilterAll: string;
  dockerGroupCompose: string;
  dockerStandaloneGroup: string;
  dockerViewTable: string;
  dockerViewCards: string;
  dockerClearFilter: string;
  dockerNoContainers: string;
  dockerNoCompose: string;
  dockerNoImages: string;
  dockerNoVolumes: string;
  dockerNoNetworks: string;
  dockerColName: string;
  dockerColImage: string;
  dockerColPorts: string;
  dockerColResources: string;
  dockerColActions: string;
  dockerColStatus: string;
  dockerColContainers: string;
  dockerColConfigFiles: string;
  dockerColId: string;
  dockerColSize: string;
  dockerColCreated: string;
  dockerColUsage: string;
  dockerColDriver: string;
  dockerColMountpoint: string;
  dockerColScope: string;
  dockerActionStart: string;
  dockerActionStop: string;
  dockerActionRestart: string;
  dockerActionLogs: string;
  dockerActionShell: string;
  dockerActionInspect: string;
  dockerActionRemove: string;
  dockerActionViewContainers: string;
  dockerImageInUse: string;
  dockerImageUnused: string;
  dockerPruneImages: string;
  dockerPruneVolumes: string;
  dockerNetworkSystem: string;
  dockerCopySuccess: string;
  dockerConfirmCancel: string;
  dockerConfirmAction: string;
  dockerConfirmRemoveContainerTitle: string;
  dockerConfirmRemoveContainerBody: string;
  dockerConfirmRemoveImageTitle: string;
  dockerConfirmRemoveImageBody: string;
  dockerConfirmRemoveVolumeTitle: string;
  dockerConfirmRemoveVolumeBody: string;
  dockerConfirmRemoveNetworkTitle: string;
  dockerConfirmRemoveNetworkBody: string;
  dockerConfirmPruneImagesTitle: string;
  dockerConfirmPruneImagesBody: string;
  dockerConfirmPruneVolumesTitle: string;
  dockerConfirmPruneVolumesBody: string;
  dockerInspectTabOverview: string;
  dockerInspectTabEnvMounts: string;
  dockerInspectTabNetworks: string;
  dockerInspectLoading: string;
  dockerInspectError: string;
  dockerInspectFullId: string;
  dockerInspectImage: string;
  dockerInspectCreated: string;
  dockerInspectRestartPolicy: string;
  dockerInspectHealth: string;
  dockerInspectWorkingDir: string;
  dockerInspectEntrypoint: string;
  dockerInspectCmd: string;
  dockerInspectPorts: string;
  dockerInspectNoPorts: string;
  dockerInspectEnv: string;
  dockerInspectEnvFilter: string;
  dockerInspectNoEnv: string;
  dockerInspectReveal: string;
  dockerInspectHide: string;
  dockerInspectMounts: string;
  dockerInspectNoMounts: string;
  dockerInspectNoNetworks: string;
  dockerInspectIp: string;
  dockerInspectGateway: string;
  dockerInspectMac: string;
  dockerInspectAliases: string;
  dockerInspectUnpublished: string;
  secSudoCardTitle: string;
  secSudoCardBody: string;
  secCardSshTitle: string;
  secCardFirewallTitle: string;
  secCardAccessTitle: string;
  secStatusSafe: string;
  secStatusNeedsReview: string;
  secStatusPasswordOn: string;
  secStatusFwOn: string;
  secStatusFwOff: string;
  secStatusFwNone: string;
  secStatusReadOnly: string;
  secCardSshSummary: (port: number, rootLabel: string) => string;
  secCardFwSummary: (exposed: number, rules: number) => string;
  secCardUsersSummary: (users: number, keys: number) => string;
  secLoadingSummary: string;
  vpsSshPasswordHint: string;
  vpsSshAdvancedTitle: string;
  vpsSshAdvancedHint: string;
  vpsSshSimpleSteps: string[];
  vpsFwQuickOnlyMyIp: string;
  vpsFwQuickBlock: string;
  vpsFwQuickAllow: string;
  vpsFwCurrentSshPort: string;
  vpsFwPresetLabel: string;
  vpsFwPresetCustom: string;
  vpsFwSourceAnywhere: string;
  vpsFwAddRuleBtn: string;
  vpsUsersCurrentSession: string;
  vpsUsersKeysCount: (n: number) => string;
  vpsUsersPermissionsTitle: string;
  vpsUsersCreateBtn: string;
  instFilterAll: string;
  instFilterRecommended: string;
  instFilterInstalled: string;
  instFilterAttention: string;
  instManagersLabel: string;
  instInstallMgrShort: (m: string) => string;
  instInstallWithMgr: (m: string) => string;
  instStarterPack: (n: number) => string;
  instShowLog: string;
  instHideLog: string;
  instSearchAllPlaceholder: string;
  instEmptyMatch: string;
  instSearchRemoteTitle: (m: string) => string;
  navSettings: string;
  sidebarCollapse: string;
  sidebarExpand: string;
  quickConnectBtn: string;
  newLocalShell: string;

  // Command Palette (Cmd+K)
  cmdPalettePlaceholder: string;
  cmdPaletteNoResults: string;
  cmdPaletteSectionQuickConnect: string;
  cmdPaletteSectionHosts: string;
  cmdPaletteSectionSnippets: string;
  cmdPaletteSectionPortForward: string;
  cmdPaletteSectionQuickActions: string;
  cmdActionOpenSsh: string;
  cmdActionOpenSftp: string;
  cmdActionRunSnippet: string;
  cmdActionToggleTunnel: string;
  cmdActionQuickConnect: string;
  cmdActionSaveAndConnect: string;
  cmdPaletteNavHint: string;
  cmdPaletteRecent: string;
  cmdTunnelStart: string;
  cmdTunnelStop: string;

  // Terminal & Productivity
  termSearchPlaceholder: string;
  termSearchCaseSensitive: string;
  termSearchWholeWord: string;
  termSearchRegex: string;
  termSearchInvalidRegex: string;
  termSaveQuickHost: string;
  termQuickHostSaved: string;
  termBroadcastLabel: string;
  termBroadcastActive: string;
  termSnippetsDrawer: string;
  termRunSnippetHere: string;
  termFillVariablesTitle: string;
  termFillVariablesDesc: string;
  termFillVariablesPlaceholder: string;
  snippetVarHint: string;
  termRunBtn: string;
  termCancelBtn: string;
  termSessionLogStart: string;
  termSessionLogStop: string;
  termSessionLogExport: string;
  termSessionLogSaved: string;
  termSplitVertical: string;
  termSplitHorizontal: string;
  termReconnect: string;
  termClosePane: string;

  // SSH, Keychain & Security
  exportKeyToHostBtn: string;
  exportKeyModalTitle: string;
  exportKeyModalSubtitle: string;
  exportKeySuccess: string;
  knownHostsTitle: string;
  knownHostsSubtitle: string;
  knownHostsEmpty: string;
  knownHostsDelete: string;
  knownHostsClearAll: string;
  hostAgentForwarding: string;
  hostAgentForwardingDesc: string;
  hostStartupCommand: string;
  hostStartupCommandPlaceholder: string;
  hostEnvVars: string;
  hostEnvVarsPlaceholder: string;

  // SFTP & Fast Sync / Chunk Stream
  sftpLocalSystem: string;
  sftpSelectRemoteHost: string;
  sftpUpload: string;
  sftpDownload: string;
  sftpFastSyncTag: string;
  sftpChunkStreamTag: string;
  sftpFastSyncActiveDesc: string;
  sftpChunkStreamActiveDesc: string;
  sftpTransferProgress: string;
  sftpTransferCompleted: string;
  sftpNewFolder: string;
  sftpNewFile: string;
  sftpRefresh: string;
  sftpToggleHidden: string;
  sftpSelectedCount: (n: number) => string;
  sftpDropToUpload: string;
  sftpDropToDownload: string;
  sftpEditorFind: string;
  sftpEditorReplace: string;
  sftpEditorReplaceAll: string;
  sftpEditorUnsavedTitle: string;
  sftpEditorDiscard: string;
  sftpEditorKeepEditing: string;
  sftpEditorSaveAndClose: string;
  sftpEditorSave: string;
  sftpClearSelection: string;
  sftpEditorLines: string;
  sftpEditorChars: string;
  sftpEditorSaving: string;
  sftpEditorNewFileTitle: string;
  sftpEditorFileNameLabel: string;
  batchSelectMachines: string;
  batchOrGroups: string;
  batchRunNow: string;

  // Settings & Language
  settingsLanguageLabel: string;
  settingsLanguageDesc: string;
  themeToggleToLight: string;
  themeToggleToDark: string;
  settingsAppearanceModeTitle: string;
  settingsAppearanceModeDesc: string;
  settingsThemeModeDark: string;
  settingsThemeModeLight: string;
  settingsThemeModeSystem: string;
  settingsSurfaceThemeTitle: string;
  settingsSurfaceThemeDesc: string;
  settingsAccentColorTitle: string;
  settingsAccentColorLabel: string;
  settingsAccentColorDesc: string;
  headerToolsBtn: string;
  headerToolsPanelsGroup: string;
  headerToolsHostGroup: string;
  headerToolsMonitor: string;
  headerToolsSftp: string;
  headerToolsBroadcast: string;
  headerToolsBroadcastOff: string;
  headerToolsBroadcastTab: string;
  headerToolsBroadcastAll: string;
  paneMoreActions: string;
  paneExtraKeys: string;
  settingsFastSyncLabel: string;
  settingsFastSyncDesc: string;
  settingsClipboardTitle: string;
  settingsCopyOnSelectLabel: string;
  settingsCopyOnSelectDesc: string;
  settingsLocalShellLabel: string;
  settingsLocalShellDesc: string;
  settingsLocalShellAuto: string;
  settingsTmuxTitle: string;
  settingsTmuxSshLabel: string;
  settingsTmuxSshDesc: string;
  settingsTmuxLocalLabel: string;
  settingsTmuxLocalDesc: string;

  // App Update & Changelog
  updateInstalling: string;
  updateDownloading: string;
  updateDownloadingPct: string;
  updateReadyRestart: string;
  updateReadyTooltip: string;
  updateRestartConfirm: string;
  changelogWhatsNewTitle: string;
  changelogHistoryTitle: string;
  changelogAutoUpdatedBadge: string;
  changelogCurrentBadge: string;
  changelogRemoteNotesHint: string;
  changelogShowAll: string;
  changelogShowLatest: string;
  changelogGotIt: string;
  changelogClose: string;
  changelogViewBtn: string;
  changelogEmpty: string;

  // Server Config (VPS) — shared
  vpsCommonApply: string;
  vpsCommonDiscard: string;
  vpsCommonPreviewApply: string;
  vpsCommonPreviewTitle: string;
  vpsCommonPendingChanges: string;
  vpsCommonRollbackNow: string;
  vpsCommonConfirm: string;
  vpsCommonCancel: string;
  vpsCommonReload: string;
  vpsCommonFix: string;
  vpsCommonPass: string;
  vpsCommonFail: string;
  vpsCommonLoading: string;
  vpsCommonReadOnly: string;
  vpsErrSudoRequired: string;
  vpsErrSudoDenied: string;
  vpsErrLockoutBlocked: string;
  vpsErrCommandFailed: string;
  vpsErrVerifyFailed: string;
  vpsErrUnsupported: string;
  vpsLockoutReasons: Record<string, string>;
  vpsUnsupportedReasons: Record<string, string>;
  vpsCommandReasons: Record<string, string>;
  vpsSshStatusTitle: string;
  vpsSshCheckPassword: string;
  vpsSshCheckRoot: string;
  vpsSshCheckMaxAuth: string;
  vpsSshGroupLogin: string;
  vpsSshGroupWho: string;
  vpsSshGroupLimits: string;
  vpsSshPort: string;
  vpsSshPortHint: string;
  vpsSshPassword: string;
  vpsSshPubkey: string;
  vpsSshRoot: string;
  vpsSshRootYes: string;
  vpsSshRootKeyOnly: string;
  vpsSshRootForced: string;
  vpsSshRootNo: string;
  vpsSshAllowUsers: string;
  vpsSshDenyUsers: string;
  vpsSshUsersHint: string;
  vpsSshMaxAuthTries: string;
  vpsSshMaxSessions: string;
  vpsSshLoginGrace: string;
  vpsSshAliveInterval: string;
  vpsSshAliveCount: string;
  vpsSshWriteDropIn: string;
  vpsSshWriteMain: string;
  vpsSshWriteWindows: string;
  vpsSshPending: string;
  vpsSshProgressTitle: string;
  vpsSshRollbackIn: string;
  vpsSshDone: string;
  vpsSshPortSaved: string;
  vpsSshRolledBack: string;
  vpsSshClose: string;
  vpsSshInvalid: string;
  vpsSshSteps: string[];
  vpsFwStatusTitle: string;
  vpsFwEnabled: string;
  vpsFwEngine: string;
  vpsFwIpv6Off: string;
  vpsFwNoEngine: string;
  vpsFwPortsTitle: string;
  vpsFwNoPorts: string;
  vpsFwRulesTitle: string;
  vpsFwNoRules: string;
  vpsFwUnnamedRule: string;
  vpsFwFrom: string;
  vpsFwAnywhere: string;
  vpsFwAllPorts: string;
  vpsFwDelete: string;
  vpsFwDeleteConfirm: string;
  vpsFwAddTitle: string;
  vpsFwAction: string;
  vpsFwSource: string;
  vpsFwMyIp: string;
  vpsFwPort: string;
  vpsFwPortOnly: string;
  vpsFwProto: string;
  vpsFwAny: string;
  vpsFwAdd: string;
  vpsFwOn: string;
  vpsFwOff: string;
  vpsFwExposure: Record<string, string>;
  vpsFwActions: Record<string, string>;
  vpsUsersCreateTitle: string;
  vpsUsersName: string;
  vpsUsersInvalidName: string;
  vpsUsersSudo: string;
  vpsUsersPassword: string;
  vpsUsersCreate: string;
  vpsUsersLocked: string;
  vpsUsersLock: string;
  vpsUsersLockHint: string;
  vpsUsersLockConfirm: string;
  vpsUsersUnlock: string;
  vpsUsersKeysTitle: string;
  vpsUsersNoKeys: string;
  vpsUsersKeysFileUnknown: string;
  vpsUsersRevoke: string;
  vpsUsersRevokeConfirm: string;
  vpsUsersKeyInUse: string;
  vpsUsersGrant: string;
  vpsUsersGrantBtn: string;
  vpsUsersNoLocalKeys: string;
  vpsUsersRootReadOnly: string;
  vpsUsersSudoModes: Record<string, string>;
  vpsShellSelectHost: string;
  vpsShellNoHosts: string;
  vpsShellProbing: string;
  vpsTabSsh: string;
  vpsTabFirewall: string;
  vpsTabAccess: string;
  vpsTabInstaller: string;
  vpsErrTimeout: string;
  instTabMissing: string;
  instTabInstalled: string;
  instTabAttention: string;
  instCat: Record<string, string>;
  instMgrDesc: Record<string, string>;
  instRecommended: string;
  instInstall: string;
  instBrewAdminNote: string;
  instUninstall: string;
  instEnable: string;
  instInstallSelected: (n: number) => string;
  instNeedsManager: (m: string) => string;
  instUninstallConfirm: (name: string, m: string) => string;
  instExternal: string;
  instNotRunning: string;
  instSearchPlaceholder: string;
  instSearchSkipped: (list: string) => string;
  instStatus: Record<"waiting" | "running" | "done" | "failed", string>;
  instWindowsPopupNote: string;
  instWingetManual: string;
  instRefresh: string;
  vpsPrivRoot: string;
  vpsPrivSudoNoPassword: string;
  vpsPrivSudoPassword: string;
  vpsPrivAdmin: string;
  vpsPrivNone: string;
  vpsPrivStandard: string;
  vpsSudoTitle: string;
  vpsSudoHint: string;
  vpsSudoLocalLabel: string;
  vpsSudoOpen: string;
  vpsSudoUnlock: string;
  // Wave 2 — Saved Workspaces
  workspacesBtn: string;
  workspacesTitle: string;
  workspaceSaveCurrent: string;
  workspaceNamePlaceholder: string;
  workspaceSaveBtn: string;
  workspaceEmpty: string;
  workspaceLaunch: string;
  workspaceTabsPanes: string;
  workspaceSkippedNotice: string;
  cmdPaletteSectionWorkspaces: string;
  // Wave 2 — Tunnel Health & Auto-Reconnect
  pfAutoReconnect: string;
  pfAutoReconnectLabel: string;
  pfCheckHealth: string;
  pfCheckAll: string;
  pfHealthy: string;
  pfReconnecting: string;
  pfDown: string;
  pfDegraded: string;
  pfUnknown: string;
  pfLatencyMs: string;
  // Wave 2 — Docker Live Logs
  dockerLogsLive: string;
  dockerLogsPaused: string;
  dockerLogsStopped: string;
  dockerLogsFollow: string;
  dockerLogsTimestamps: string;
  dockerLogsPause: string;
  dockerLogsResume: string;
  dockerLogsAutoScroll: string;
  dockerLogsJumpBottom: string;
  dockerLogsWrap: string;
  aiTitle: string;
  aiAskBtn: string;
  aiDiagnoseDockerBtn: string;
  aiOptInTitle: string;
  aiOptInDesc: string;
  aiOpenSettings: string;
  aiRescan: string;
  aiRestart: string;
  aiRuntimeUnavailable: string;
  aiContextSharing: string;
  aiContextPaused: string;
  aiPolicySuggestOnly: string;
  aiPolicyAskAll: string;
  aiPolicyAutoReadOnly: string;
  aiRiskSafe: string;
  aiRiskMutate: string;
  aiRiskHigh: string;
  aiApprovalTitle: string;
  aiApproveRun: string;
  aiApproveInsert: string;
  aiApproveDeny: string;
  aiCommandStagedToast: string;
  aiTosNote: string;
  aiAuditEmpty: string;
  aiModeSidebar: string;
  aiModeTui: string;
  aiBackendLlm: string;
  aiBackendAcp: string;
  aiPlaceholder: string;
  aiSend: string;
  aiStop: string;
  aiClearChat: string;
  aiCopyBtn: string;
  aiCopiedBtn: string;
  aiInsertBtn: string;
  aiExplainBtn: string;
  aiKeychainSaved: string;
  aiSaveKeyBtn: string;
  aiRemoveKeyBtn: string;
  aiQuickTail: string;
  aiQuickDiag: string;
  aiQuickDocker: string;
  aiQuickVpsAudit: string;
  aiFileEditTitle: string;
  aiFileEditNew: string;
  aiFileEditApply: string;
  aiFileEditDeny: string;
  aiFileEditTruncated: string;
  aiBackupApplied: string;
  aiRollback: string;
  aiRollbackDone: string;
  aiRollbackFailed: string;
  aiThoughtLabel: string;
  aiCommandOutputLabel: string;
  aiRunningLabel: string;
  dockerLogsSearchPlaceholder: string;
  dockerLogsClear: string;
  dockerLogsCopy: string;
  dockerLogsCopied: string;
  dockerLogsDownload: string;
  dockerLogsNewLines: string;
  // Wave 2 — Nested Host Folders & Bulk Edit
  foldersAllMachines: string;
  foldersTitle: string;
  foldersNew: string;
  foldersNewSubfolder: string;
  foldersRename: string;
  foldersDelete: string;
  foldersDeleteConfirm: string;
  foldersParent: string;
  foldersRoot: string;
  bulkSelect: string;
  bulkDone: string;
  bulkSelectedCount: string;
  bulkSelectAll: string;
  bulkClear: string;
  bulkMoveFolder: string;
  bulkEdit: string;
  bulkConnect: string;
  bulkDelete: string;
  bulkDeleteConfirm: string;
  bulkKeepUnchanged: string;
  bulkAddTags: string;
  bulkRemoveTags: string;
  bulkApply: string;
  bulkSkipSshConfigNote: string;
  bulkEnable: string;
  bulkDisable: string;
  bulkNoneClear: string;
  bulkTagsHint: string;
  bulkTitle: string;
  // UI/UX Polish strings
  workspaceEmptyHint: string;
  workspaceUpdateCurrent: string;
  workspaceSavedToast: string;
  // Unified Workspace & Team Sync
  wsSwitcherTitle: string;
  wsPersonalName: string;
  wsBadgeLocal: string;
  wsBadgeGit: string;
  wsBadgeFolder: string;
  wsBadgeReadOnly: string;
  wsComingSoon: string;
  wsMobileSyncTitle: string;
  wsMobileSyncHint: string;
  wsNewWorkspaceBtn: string;
  wsNewWorkspaceNamePlaceholder: string;
  wsNewWorkspaceRemarkPlaceholder: string;
  wsCreateBtn: string;
  wsDeleteBtn: string;
  wsDeleteConfirm: string;
  wsLocalDefaultAuthTitle: string;
  wsDefaultSshUserLabel: string;
  wsDefaultSshUserPlaceholder: string;
  wsDefaultIdentityLabel: string;
  wsDefaultSshKeyLabel: string;
  wsDefaultAuthNone: string;
  wsDefaultAuthSaveBtn: string;
  wsDefaultAuthSavedToast: string;
  wsSyncNowBtn: string;
  wsSyncReadOnlyLabel: string;
  wsAllWorkspacesSearchBadge: string;
  wsConflictTitle: string;
  wsSecretGuardTitle: string;
  // Phase 2 — Config, Conflicts & Secret Guard
  wsConfigCreateTitle: string;
  wsConfigEditTitle: string;
  wsNameLabel: string;
  wsRemarkLabel: string;
  wsSyncChannelLabel: string;
  wsFolderPathLabel: string;
  wsFolderBrowseBtn: string;
  wsAutoSyncLaunchLabel: string;
  wsTestConnectionBtn: string;
  wsTestingConnection: string;
  wsGitPhase3Hint: string;
  wsSaveConfigBtn: string;
  wsEditConfigBtn: string;
  wsSyncingLabel: string;
  wsSyncedToast: string;
  wsConflictDesc: string;
  wsConflictLocalLabel: string;
  wsConflictRemoteLabel: string;
  wsConflictKeepLocal: string;
  wsConflictTakeRemote: string;
  wsConflictKeepBoth: string;
  wsConflictAllLocal: string;
  wsConflictAllRemote: string;
  wsConflictApplyBtn: string;
  wsSecretGuardDesc: string;
  wsSecretGuardGoBack: string;
  wsSecretGuardOverrideCheck: string;
  wsSecretGuardPushAnyway: string;
  // Phase 3 — Git Repo, Invite Config & Local Overrides
  wsGitRepoUrlLabel: string;
  wsGitRepoUrlPlaceholder: string;
  wsGitEmbeddedCredsError: string;
  wsGitBranchLabel: string;
  wsGitSubdirLabel: string;
  wsGitSubdirPlaceholder: string;
  wsGitAuthModeLabel: string;
  wsGitAuthSystem: string;
  wsGitAuthSshKey: string;
  wsGitAuthHttpsPat: string;
  wsGitSshKeySelectLabel: string;
  wsGitPatUsernameLabel: string;
  wsGitPatUsernamePlaceholder: string;
  wsGitPatTokenLabel: string;
  wsGitPatTokenPlaceholder: string;
  wsGitPatSavedBadge: string;
  wsGitPatClearBtn: string;
  wsGitAutoPullLabel: string;
  wsGitAutoSyncIntervalLabel: string;
  wsCopyInviteBtn: string;
  wsPasteInviteBtn: string;
  wsInviteCopiedToast: string;
  wsInviteAppliedToast: string;
  wsInvitePastePlaceholder: string;
  wsInviteApplyBtn: string;
  wsLastSyncedLabel: string;
  wsLocalOverrideBtn: string;
  wsLocalOverrideFolderTitle: string;
  wsLocalOverrideHostTitle: string;
  wsLocalOverrideClearBtn: string;
  wsAuthSourceHost: string;
  wsAuthSourceFolder: string;
  wsAuthSourceWorkspace: string;
  wsAuthSourceSuggested: string;
  wsAuthSourceDefault: string;
  wsAutoSyncOnChangeFolderLabel: string;
  wsAutoSyncOnChangeGitLabel: string;
  wsPendingChangesTooltip: string;
  wsSyncScopesLabel: string;
  wsScopeMachines: string;
  wsScopeNotes: string;
  wsScopeTopologies: string;
  wsScopeSnippets: string;
  wsScopePortForwards: string;
  wsScopeLayouts: string;
  wsScopePfNoMachinesWarn: string;
  wsAutoSyncIdleDelayLabel: string;
  wsReviewTitle: string;
  wsReviewUpToDate: string;
  wsReviewPullOnlyBtn: string;
  wsReviewSyncSelectedBtn: string;
  wsReviewSelectAll: string;
  wsReviewClearAll: string;
  wsReviewRevertBtn: string;
  wsReviewRevertConfirm: string;
  wsReviewCommitPlaceholder: string;
  wsReviewConfigureScopes: string;
  wsReviewReadOnlyHint: string;
  wsReviewActionAdded: string;
  wsReviewActionModified: string;
  wsReviewActionDeleted: string;
  pfStartAll: string;
  pfStopAll: string;
  pfNewRule: string;
  pfStartTunnel: string;
  pfStopTunnel: string;
  pfAutoStartLabel: string;
  pfCopyEndpoint: string;
  pfCopied: string;
  dockerLogsWaiting: string;
  dockerLogsEmpty: string;
  dockerLogsLinesCount: string;
  dockerLogsShortcutHint: string;
  dockerLogsReconnect: string;
  foldersEmptyFolderTitle: string;
  foldersEmptyFolderDesc: string;
  foldersNewMachineInFolder: string;
  foldersResetFilters: string;
  bulkChangesCount: string;
  bulkNoChanges: string;
  bulkQuickFolders: string;
  // Wave 3: Route, Session Logs, SFTP Queue, Auto-Reconnect, Keyword Highlights
  navSessionLogs: string;
  hostRoutePreviewLabel: string;
  hostRouteDirectLabel: string;
  hostRouteCycleWarning: string;
  termSessionLogsBtn: string;
  termHighlightToggle: string;
  termAutoReconnectBanner: string;
  termReconnectNow: string;
  termCancelAutoReconnect: string;
  termConnectionInterrupted: string;
  termPasswordPlaceholder: string;
  termReconnectManual: string;
  termAutoReconnectStopped: string;
  logsTitle: string;
  logsSubtitle: string;
  logsSearchPlaceholder: string;
  logsFilterPlaceholder: string;
  logsEmpty: string;
  logsSelectPrompt: string;
  logsLoadMore: string;
  logsCopy: string;
  logsCopied: string;
  logsDownload: string;
  logsDelete: string;
  logsDeleteConfirm: string;
  logsCleanupBtn: string;
  logsClearOlder7: string;
  logsClearOlder30: string;
  logsClearAll: string;
  logsClearAllConfirm: string;
  logsLevelAll: string;
  logsLevelError: string;
  logsLevelWarn: string;
  logsLevelInfo: string;
  logsWrap: string;
  logsLinesCount: string;
  logsShortcutHint: string;
  logsRefresh: string;
  sftpQueueTitle: string;
  sftpQueueRunning: string;
  sftpQueueQueued: string;
  sftpQueueCompleted: string;
  sftpQueueFailed: string;
  sftpQueueCancelled: string;
  sftpQueueRetry: string;
  sftpQueueRetryFailed: string;
  sftpQueueCancel: string;
  sftpQueueClearDone: string;
  sftpQueueRemove: string;
  sftpQueueCollapse: string;
  sftpQueueExpand: string;
  sftpDropIntoFolder: string;
  sftpBulkChmodTitle: string;
  sftpLocalTitle: string;
  sftpFilterPlaceholder: string;
  sftpNewFolderTitle: string;
  sftpFolderNameLabel: string;
  sftpParentDirLabel: string;
  sftpRenameTitle: string;
  sftpNewNameLabel: string;
  sftpDeleteTitleSingle: string;
  sftpDeleteTitleMulti: string;
  sftpDeleteConfirmSingle: string;
  sftpDeleteConfirmMulti: string;
  sftpChmodOwner: string;
  sftpChmodGroup: string;
  sftpChmodOthers: string;
  sftpChmodRead: string;
  sftpChmodWrite: string;
  sftpChmodExec: string;
  sftpChmodOctal: string;
  sftpCancel: string;
  sftpCreate: string;
  sftpRename: string;
  sftpApply: string;
  sftpDelete: string;
  sftpDirEmpty: string;
  sftpNoHostSelected: string;
  sftpNoHostSelectedDesc: string;
  sftpColName: string;
  sftpColSize: string;
  sftpColPerms: string;
  sftpColModified: string;
  sftpParentLabel: string;
  settingsAutoReconnectLabel: string;
  settingsAutoReconnectDesc: string;
  settingsHighlightsTitle: string;
  settingsHighlightsDesc: string;
  settingsHighlightsMasterLabel: string;
  settingsHighlightsAddRule: string;
  settingsHighlightsReset: string;
  settingsHighlightsPatternPlaceholder: string;
  settingsHighlightsRegex: string;
  settingsHighlightsCaseSensitive: string;
  settingsHighlightsEmpty: string;
  settingsHighlightsColorDanger: string;
  settingsHighlightsColorWarning: string;
  settingsHighlightsColorSuccess: string;
  settingsHighlightsColorInfo: string;
  settingsHighlightsColorAccent: string;
  settingsHighlightsColorPurple: string;
  settingsHighlightsPreviewLabel: string;
  machineNoteTitle: string;
  machineNoteOpenBtn: string;
  machineNoteEdit: string;
  machineNotePreview: string;
  machineNotePlaceholder: string;
  machineNoteEmptyTitle: string;
  machineNoteEmptyDesc: string;
  machineNoteUnsavedHostTitle: string;
  machineNoteUnsavedHostDesc: string;
  machineNoteSaving: string;
  machineNoteSaved: string;
  machineNoteUnsaved: string;
  machineNoteSaveFailed: string;
  machineNoteUpdatedAt: string;
  machineNoteExportPlainHint: string;
  machineNoteCopyCode: string;
  machineNoteCopied: string;
  machineNotePasteTerminal: string;
  machineNoteBadge: string;
  machineNoteExportSummary: string;
  machineNoteImportSummary: string;
  machineNoteToolbarHeading: string;
  machineNoteToolbarBold: string;
  machineNoteToolbarCode: string;
  machineNoteToolbarCodeBlock: string;
  machineNoteToolbarChecklist: string;
  navTopology: string;
  topoTitle: string;
  topoNewDiagram: string;
  topoDefaultName: string;
  topoRename: string;
  topoDeleteDiagram: string;
  topoDeleteConfirm: string;
  topoAddGroup: string;
  topoAddService: string;
  topoAutoRoutes: string;
  topoAutoArrange: string;
  topoFitView: string;
  topoImportJson: string;
  topoExportJson: string;
  topoImportSuccess: string;
  topoExportSuccess: string;
  topoPaletteMachines: string;
  topoPaletteServices: string;
  topoPaletteSearch: string;
  topoAddFolderCluster: string;
  topoAlreadyOnMap: string;
  topoEmptyTitle: string;
  topoEmptyDesc: string;
  topoCreateFirst: string;
  topoCanvasHint: string;
  topoConnectDragHint: string;
  topoUnlinkedHost: string;
  topoRelinkHost: string;
  topoSelectHostPlaceholder: string;
  topoRemoveFromMap: string;
  topoNodeLabel: string;
  topoNodeSubtitle: string;
  topoNodeIcon: string;
  topoColor: string;
  topoEdgeTitle: string;
  topoEdgeLabel: string;
  topoEdgeLabelPlaceholder: string;
  topoEdgeDirection: string;
  topoEdgeForward: string;
  topoEdgeBoth: string;
  topoEdgeNone: string;
  topoEdgeStyle: string;
  topoEdgeSolid: string;
  topoEdgeDashed: string;
  topoEdgeSwap: string;
  topoEdgeDelete: string;
  topoGroupTitle: string;
  topoGroupName: string;
  topoGroupMembers: string;
  topoGroupDelete: string;
  topoGroupDeleteHint: string;
  topoNodeDetails: string;
  topoGroupDetails: string;
  topoConnectSsh: string;
  topoSaving: string;
  topoSaved: string;
  topoModeSelect: string;
  topoModePan: string;
  topoSelectedCount: string;
  topoGroupSelection: string;
  topoUngroupSelection: string;
  topoDetachFromGroup: string;
  topoFitGroupToMembers: string;
  topoEdgeRouting: string;
  topoEdgeCurved: string;
  topoEdgeStraight: string;
  topoEdgeOrthogonal: string;
  topoEdgeResetShape: string;
  topoEdgeDragHandleHint: string;
  topoBorderConnectHint: string;
  topoUndo: string;
  topoRedo: string;
  topoAiButton: string;
  topoAiShareNotes: string;
  topoAiShareNotesHint: string;
  topoAiNoDiagram: string;
  topoAiProposalCreate: string;
  topoAiProposalUpdate: string;
  topoAiProposalApply: string;
  topoAiProposalReject: string;
  topoAiProposalOps: string;
  topoAiPreviewBanner: string;
  topoAiStaleDiagram: string;
  topoAiNewBadge: string;
  topoAiRemovedBadge: string;
  topoAiUpdatedBadge: string;
  topoAiWarnings: string;
  topoAiTuiRestartHint: string;
  topoAiScopeNotice: string;
  topoAiStarterBuildTitle: string;
  topoAiStarterBuildDesc: string;
  topoAiStarterNotesTitle: string;
  topoAiStarterNotesDesc: string;
  topoAiStarterFrontTitle: string;
  topoAiStarterFrontDesc: string;
  topoAiStarterLayoutTitle: string;
  topoAiStarterLayoutDesc: string;
  topoAiQuickBuild: string;
  topoAiQuickNotes: string;
  topoAiQuickFront: string;
  topoAiQuickLayout: string;
  topoAiDiscoverTitle: string;
  topoAiDiscoverDesc: string;
  topoAiDiscoverProdWarn: string;
  topoAiDiscoverScan: string;
  topoAiDiscoverDeny: string;
  topoFocusOnlyEdges: string;
  topoTabDiagrams: string;
  topoTabPalette: string;
  topoTabDetails: string;
  topoTabNote: string;
  topoGlobalSearch: string;
  topoFilterAll: string;
  topoFilterExternal: string;
  topoFilterCrossVps: string;
  topoFilterStagingTest: string;
  topoFilterHasNote: string;
  topoUncategorized: string;
  topoNoMatchingDiagrams: string;
  topoSearchMatchPill: string;
  topoExportSvg: string;
  topoExportPng: string;
  topoImportBatchSuccess: string;
  topoAddProcess: string;
  topoAddExternal: string;
  topoExternalShortWarning: string;
  topoExternalDefaultWarning: string;
  topoExternalCalloutTitle: string;
  topoNodeKind: string;
  topoNodeRuntime: string;
  topoNodeRole: string;
  topoNodeEnv: string;
  topoHostLink: string;
  topoInheritedFromCluster: string;
  topoPorts: string;
  topoDomains: string;
  topoSearchDomains: string;
  topoInbound: string;
  topoOutbound: string;
  topoNoConnections: string;
  topoMetadataNoSecret: string;
  topoProtocol: string;
  topoEvidence: string;
  topoGroupSubtitle: string;
  topoGroupKind: string;
  topoGroupBorder: string;
  topoDiagramName: string;
  topoCategory: string;
  topoDescription: string;
  topoNotePlaceholder: string;
  topoDiagramNotePlaceholder: string;
  topoNoteEmpty: string;
  topoNoteGitSyncHint: string;
  topoNodeNoteLabel: string;
  topoHostNoteLabel: string;
  topoDiagramInspector: string;
}

const VI_STRINGS: AppI18nStrings = {
  navDashboard: "Bảng điều khiển",
  navHome: "Trang chủ",
  navBack: "Quay lại",
  navForward: "Đi tới",
  navBackTo: "Quay lại {target}",
  navForwardTo: "Đi tới {target}",
  navKeychain: "Kho khóa (Keychain)",
  navMachines: "Máy chủ (Hosts)",
  navIdentities: "Định danh (Identities)",
  navSshKeys: "Khóa SSH (Keys)",
  navKnownHosts: "Known Hosts",
  navProxyProfiles: "Hồ sơ Proxy",
  navPortForwarding: "Chuyển tiếp cổng",
  navSnippets: "Đoạn lệnh (Snippets)",
  navDocker: "Quản lý Docker",
  navSftp: "Truyền tệp SFTP",
  navTerminal: "Terminal",
  machineTabMonitor: "Giám sát",
  machineTabDocker: "Docker",
  machineTabSecurity: "Bảo mật",
  machineTabPackages: "Gói phần mềm",
  dockerTabContainers: "Containers",
  dockerTabCompose: "Compose",
  dockerTabImages: "Images",
  dockerTabVolumes: "Volumes",
  dockerTabNetworks: "Networks",
  dockerEngineLabel: "Docker Engine",
  dockerStatusRunning: "Đang chạy",
  dockerStatusStopped: "Đã dừng",
  dockerStatusPaused: "Tạm dừng",
  dockerRefresh: "Làm mới",
  dockerAutoRefreshOff: "Tắt tự động",
  dockerAutoRefreshLabel: "Tự làm mới",
  dockerLoading: "Đang truy vấn Docker trên máy chủ...",
  dockerNotInstalledTitle: "Máy chủ chưa cài đặt Docker",
  dockerNotInstalledDesc:
    "Cài đặt Docker ở tab Gói phần mềm để bắt đầu quản lý container, compose stack, image và volume ngay tại đây.",
  dockerInstallInPackages: "Cài Docker ở tab Gói phần mềm →",
  dockerDaemonDownTitle: "Không thể kết nối Docker daemon",
  dockerDaemonDownDesc:
    "Docker đã được cài nhưng daemon chưa chạy hoặc tài khoản hiện tại thiếu quyền truy cập docker.sock.",
  dockerRetry: "Thử lại",
  dockerManageLink: "Quản lý Docker →",
  dockerSearchContainers: "Tìm tên, image, port, compose stack...",
  dockerSearchCompose: "Tìm compose stack hoặc đường dẫn...",
  dockerSearchImages: "Tìm repository, tag hoặc ID...",
  dockerSearchVolumes: "Tìm tên volume, driver, mountpoint...",
  dockerSearchNetworks: "Tìm tên network, driver...",
  dockerFilterAll: "Tất cả",
  dockerGroupCompose: "Nhóm Compose",
  dockerStandaloneGroup: "Container lẻ (Standalone)",
  dockerViewTable: "Bảng gọn",
  dockerViewCards: "Thẻ",
  dockerClearFilter: "Bỏ lọc stack",
  dockerNoContainers: "Không có container nào phù hợp.",
  dockerNoCompose: "Chưa phát hiện Compose stack nào.",
  dockerNoImages: "Không có image nào phù hợp.",
  dockerNoVolumes: "Không có volume nào phù hợp.",
  dockerNoNetworks: "Không có network nào phù hợp.",
  dockerColName: "Container",
  dockerColImage: "Image",
  dockerColPorts: "Ports",
  dockerColResources: "CPU / RAM",
  dockerColActions: "Thao tác",
  dockerColStatus: "Trạng thái",
  dockerColContainers: "Containers",
  dockerColConfigFiles: "Tệp cấu hình",
  dockerColId: "ID",
  dockerColSize: "Dung lượng",
  dockerColCreated: "Tạo lúc",
  dockerColUsage: "Sử dụng",
  dockerColDriver: "Driver",
  dockerColMountpoint: "Mountpoint",
  dockerColScope: "Phạm vi",
  dockerActionStart: "Chạy",
  dockerActionStop: "Dừng",
  dockerActionRestart: "Khởi động lại",
  dockerActionLogs: "Logs",
  dockerActionShell: "Shell",
  dockerActionInspect: "Inspect",
  dockerActionRemove: "Xóa",
  dockerActionViewContainers: "Xem container",
  dockerImageInUse: "Đang dùng",
  dockerImageUnused: "Chưa dùng",
  dockerPruneImages: "Dọn image thừa",
  dockerPruneVolumes: "Dọn volume thừa",
  dockerNetworkSystem: "Hệ thống",
  dockerCopySuccess: "Đã sao chép",
  dockerConfirmCancel: "Hủy",
  dockerConfirmAction: "Xác nhận",
  dockerConfirmRemoveContainerTitle: "Xóa container?",
  dockerConfirmRemoveContainerBody:
    "Container \"{name}\" sẽ bị dừng (nếu đang chạy) và xóa vĩnh viễn (docker rm -f).",
  dockerConfirmRemoveImageTitle: "Xóa image?",
  dockerConfirmRemoveImageBody:
    "Image \"{name}\" sẽ bị xóa bắt buộc (docker image rm -f).",
  dockerConfirmRemoveVolumeTitle: "Xóa volume?",
  dockerConfirmRemoveVolumeBody:
    "Dữ liệu lưu trong volume \"{name}\" có thể bị mất vĩnh viễn.",
  dockerConfirmRemoveNetworkTitle: "Xóa network?",
  dockerConfirmRemoveNetworkBody:
    "Network \"{name}\" sẽ bị xóa khỏi Docker Engine.",
  dockerConfirmPruneImagesTitle: "Dọn dẹp image thừa?",
  dockerConfirmPruneImagesBody:
    "Lệnh docker image prune -f sẽ xóa toàn bộ các dangling image không còn gắn tag hoặc container.",
  dockerConfirmPruneVolumesTitle: "Dọn dẹp volume thừa?",
  dockerConfirmPruneVolumesBody:
    "Lệnh docker volume prune -f sẽ xóa vĩnh viễn mọi volume không được container nào sử dụng.",
  dockerInspectTabOverview: "Tổng quan & Ports",
  dockerInspectTabEnvMounts: "Env & Mounts",
  dockerInspectTabNetworks: "Networks",
  dockerInspectLoading: "Đang tải thông tin chi tiết container...",
  dockerInspectError: "Không thể inspect container",
  dockerInspectFullId: "Container ID",
  dockerInspectImage: "Image",
  dockerInspectCreated: "Thời điểm tạo",
  dockerInspectRestartPolicy: "Restart Policy",
  dockerInspectHealth: "Health",
  dockerInspectWorkingDir: "Working Dir",
  dockerInspectEntrypoint: "Entrypoint",
  dockerInspectCmd: "Command",
  dockerInspectPorts: "Ánh xạ cổng (Ports)",
  dockerInspectNoPorts: "Không có cổng nào được khai báo.",
  dockerInspectEnv: "Biến môi trường (Env)",
  dockerInspectEnvFilter: "Lọc biến môi trường...",
  dockerInspectNoEnv: "Không có biến môi trường nào phù hợp.",
  dockerInspectReveal: "Hiện giá trị",
  dockerInspectHide: "Ẩn giá trị",
  dockerInspectMounts: "Mounts & Volumes",
  dockerInspectNoMounts: "Container chưa gắn mount hoặc volume nào.",
  dockerInspectNoNetworks: "Container chưa nối vào network nào.",
  dockerInspectIp: "IPv4",
  dockerInspectGateway: "Gateway",
  dockerInspectMac: "MAC",
  dockerInspectAliases: "Aliases",
  dockerInspectUnpublished: "Nội bộ (chưa publish)",
  secSudoCardTitle: "Cần quyền quản trị (sudo)",
  secSudoCardBody:
    "Nhập mật khẩu đăng nhập của {user} trên máy chủ này để xem và cấu hình bảo mật. Mật khẩu chỉ giữ tạm trong phiên này và không lưu lại.",
  secCardSshTitle: "Đăng nhập SSH",
  secCardFirewallTitle: "Tường lửa",
  secCardAccessTitle: "Tài khoản & Khoá",
  secStatusSafe: "An toàn",
  secStatusNeedsReview: "Nên rà soát",
  secStatusPasswordOn: "Đang bật mật khẩu",
  secStatusFwOn: "Đang bật",
  secStatusFwOff: "Đang tắt",
  secStatusFwNone: "Chưa cài",
  secStatusReadOnly: "Chỉ xem",
  secCardSshSummary: (port, rootLabel) => `Cổng ${port} · Root: ${rootLabel}`,
  secCardFwSummary: (exposed, rules) => `${exposed} cổng mở · ${rules} quy tắc`,
  secCardUsersSummary: (users, keys) => `${users} tài khoản · ${keys} SSH key`,
  secLoadingSummary: "Đang tải…",
  vpsSshPasswordHint: "Khuyên tắt sau khi đã đăng nhập ổn định bằng SSH key.",
  vpsSshAdvancedTitle: "Tuỳ chọn nâng cao",
  vpsSshAdvancedHint: "Giới hạn tài khoản, số lần thử đăng nhập và giữ kết nối",
  vpsSshSimpleSteps: ["Sao lưu & áp dụng cấu hình", "Kiểm tra kết nối mới", "Hoàn tất"],
  vpsFwQuickOnlyMyIp: "Chỉ IP tôi",
  vpsFwQuickBlock: "Chặn",
  vpsFwQuickAllow: "Mở cổng",
  vpsFwCurrentSshPort: "Cổng SSH đang dùng",
  vpsFwPresetLabel: "Mẫu nhanh",
  vpsFwPresetCustom: "Tuỳ chỉnh",
  vpsFwSourceAnywhere: "Mọi nơi",
  vpsFwAddRuleBtn: "Thêm quy tắc",
  vpsUsersCurrentSession: "Đang đăng nhập",
  vpsUsersKeysCount: (n) => `${n} khoá`,
  vpsUsersPermissionsTitle: "Quyền & trạng thái",
  vpsUsersCreateBtn: "Tạo tài khoản",
  instFilterAll: "Tất cả",
  instFilterRecommended: "Nên cài",
  instFilterInstalled: "Đã cài",
  instFilterAttention: "Cần bật dịch vụ",
  instManagersLabel: "Trình quản lý:",
  instInstallMgrShort: (m) => `+ Cài ${m}`,
  instInstallWithMgr: (m) => `Cài (+ ${m})`,
  instStarterPack: (n) => `Chọn bộ cơ bản (${n})`,
  instShowLog: "Xem log",
  instHideLog: "Ẩn log",
  instSearchAllPlaceholder: "Tìm phần mềm hoặc gói…",
  instEmptyMatch: "Không tìm thấy phần mềm phù hợp.",
  instSearchRemoteTitle: (m) => `Kho ${m}`,
  navSettings: "Cài đặt",
  sidebarCollapse: "Thu gọn thanh bên",
  sidebarExpand: "Mở rộng thanh bên",
  quickConnectBtn: "Tìm & Kết nối nhanh",
  newLocalShell: "Mở Terminal nội bộ",

  cmdPalettePlaceholder:
    "Tìm host, gõ user@host:port để nối nhanh, chạy Snippet hoặc bật Tunnel...",
  cmdPaletteNoResults: "Không tìm thấy kết quả phù hợp.",
  cmdPaletteSectionQuickConnect: "Kết nối nhanh (Quick Connect)",
  cmdPaletteSectionHosts: "Máy chủ SSH & SFTP",
  cmdPaletteSectionSnippets: "Đoạn lệnh nhanh (Snippets)",
  cmdPaletteSectionPortForward: "Chuyển tiếp cổng (Port Forwarding)",
  cmdPaletteSectionQuickActions: "Thao tác hệ thống",
  cmdActionOpenSsh: "Kết nối SSH",
  cmdActionOpenSftp: "Mở SFTP",
  cmdActionRunSnippet: "Chèn vào Terminal",
  cmdActionToggleTunnel: "Bật/Tắt Tunnel",
  cmdActionQuickConnect: "Nối nhanh",
  cmdActionSaveAndConnect: "Lưu & Nối",
  cmdPaletteNavHint: "↑/↓ Di chuyển · Enter Thực thi · ⇧Enter Mở SFTP · Esc Đóng",
  cmdPaletteRecent: "Gần đây",
  cmdTunnelStart: "Bật Tunnel",
  cmdTunnelStop: "Đang chạy (Dừng)",

  termSearchPlaceholder: "Tìm trong Terminal (Enter / Shift+Enter)...",
  termSearchCaseSensitive: "Phân biệt hoa/thường (Aa)",
  termSearchWholeWord: "Khớp nguyên từ (\\b)",
  termSearchRegex: "Biểu thức chính quy (Regex .*)",
  termSearchInvalidRegex: "Regex không hợp lệ",
  termSaveQuickHost: "Lưu Host",
  termQuickHostSaved: "Đã lưu vào danh sách Hosts",
  termBroadcastLabel: "Multi-Exec",
  termBroadcastActive: "Đang gõ đồng thời tất cả Pane",
  termSnippetsDrawer: "Snippets nhanh",
  termRunSnippetHere: "Chạy trong Pane này",
  termFillVariablesTitle: "Điền tham số cho Snippet",
  termFillVariablesDesc: "Điền giá trị cho các biến động trước khi thực thi",
  termFillVariablesPlaceholder: "Nhập giá trị cho",
  snippetVarHint: "Hỗ trợ biến động: {{name}} hoặc giá trị mặc định {{port:8080}}",
  termRunBtn: "Thực thi",
  termCancelBtn: "Hủy",
  termSessionLogStart: "Ghi Log phiên",
  termSessionLogStop: "Đang ghi Log (REC)",
  termSessionLogExport: "Xuất file .log",
  termSessionLogSaved: "Đã lưu file log phiên làm việc",
  termSplitVertical: "Chia dọc",
  termSplitHorizontal: "Chia ngang",
  termReconnect: "Kết nối lại",
  termClosePane: "Đóng khung",

  exportKeyToHostBtn: "Đẩy Key lên Host (1-Click)",
  exportKeyModalTitle: "Đẩy khóa công khai lên máy chủ (ssh-copy-id)",
  exportKeyModalSubtitle:
    "Tự động thêm Public Key vào ~/.ssh/authorized_keys, phân quyền chuẩn 600 và gắn khóa vào cấu hình máy chủ.",
  exportKeySuccess: "Đã đẩy khóa SSH lên máy chủ và liên kết thành công!",
  knownHostsTitle: "Quản lý Known Hosts (Host Key Fingerprints)",
  knownHostsSubtitle:
    "Kiểm soát dấu vân tay bảo mật SHA-256 của các máy chủ đã kết nối để chống tấn công giả mạo (MITM).",
  knownHostsEmpty: "Chưa có khóa máy chủ nào được lưu trong ~/.ssh/known_hosts.",
  knownHostsDelete: "Xóa khóa",
  knownHostsClearAll: "Xóa toàn bộ",
  hostAgentForwarding: "Chuyển tiếp SSH Agent (-A)",
  hostAgentForwardingDesc:
    "Cho phép sử dụng khóa SSH ở máy local khi đứng bên trong máy chủ từ xa (ví dụ git pull/push).",
  hostStartupCommand: "Lệnh khởi chạy tự động (Startup Snippet)",
  hostStartupCommandPlaceholder: "Ví dụ: tmux attach -t main || tmux new -s main",
  hostEnvVars: "Biến môi trường tùy chỉnh (ENV)",
  hostEnvVarsPlaceholder: "Ví dụ: APP_ENV=production\nTZ=Asia/Ho_Chi_Minh",

  sftpLocalSystem: "Máy cục bộ (Local)",
  sftpSelectRemoteHost: "Chọn máy chủ từ xa...",
  sftpUpload: "Tải lên",
  sftpDownload: "Tải xuống",
  sftpFastSyncTag: "FAST SYNC",
  sftpChunkStreamTag: "CHUNK STREAM",
  sftpFastSyncActiveDesc: "Tự động kích hoạt đồng bộ nén/delta tốc độ cao",
  sftpChunkStreamActiveDesc: "Truyền theo luồng 64KB không ngốn RAM",
  sftpTransferProgress: "Đang truyền dữ liệu...",
  sftpTransferCompleted: "Hoàn tất truyền tệp",
  sftpNewFolder: "Tạo thư mục",
  sftpNewFile: "Tạo tệp mới",
  sftpRefresh: "Làm mới",
  sftpToggleHidden: "Ẩn/Hiện tệp ẩn",
  sftpSelectedCount: (n) => `Đã chọn ${n}`,
  sftpDropToUpload: "Thả tệp vào đây để tải lên Remote",
  sftpDropToDownload: "Thả tệp vào đây để tải về Local",
  sftpEditorFind: "Tìm...",
  sftpEditorReplace: "Thay thế...",
  sftpEditorReplaceAll: "Tất cả",
  sftpEditorUnsavedTitle: "Bạn có thay đổi chưa lưu. Đóng trình chỉnh sửa?",
  sftpEditorDiscard: "Bỏ thay đổi",
  sftpEditorKeepEditing: "Tiếp tục sửa",
  sftpEditorSaveAndClose: "Lưu & Đóng",
  sftpEditorSave: "Lưu",
  sftpClearSelection: "Bỏ chọn",
  sftpEditorLines: "dòng",
  sftpEditorChars: "ký tự",
  sftpEditorSaving: "Đang lưu...",
  sftpEditorNewFileTitle: "Tệp mới",
  sftpEditorFileNameLabel: "Tên tệp *",
  batchSelectMachines: "Chọn máy chủ đích",
  batchOrGroups: "Hoặc chọn cả nhóm máy",
  batchRunNow: "Chạy ngay",

  settingsLanguageLabel: "Ngôn ngữ giao diện (Language)",
  settingsLanguageDesc: "Chuyển đổi ngôn ngữ hiển thị giữa Tiếng Việt và Tiếng Anh",
  themeToggleToLight: "Chuyển sang giao diện Sáng",
  themeToggleToDark: "Chuyển sang giao diện Tối",
  settingsAppearanceModeTitle: "Chế độ giao diện ứng dụng",
  settingsAppearanceModeDesc:
    "Chọn chế độ Sáng, Tối hoặc theo hệ thống cho giao diện ứng dụng (không thay đổi màu Terminal)",
  settingsThemeModeDark: "Tối",
  settingsThemeModeLight: "Sáng",
  settingsThemeModeSystem: "Hệ thống",
  settingsSurfaceThemeTitle: "Bảng màu giao diện ứng dụng",
  settingsSurfaceThemeDesc:
    "Điều khiển màu cửa sổ, thanh bên, thẻ và hộp thoại độc lập hoàn toàn với khung Terminal SSH/Local.",
  settingsAccentColorTitle: "Màu nhấn giao diện",
  settingsAccentColorLabel: "Màu nhấn chính & biểu đồ giám sát",
  settingsAccentColorDesc:
    "Áp dụng cho thanh điều hướng đang chọn, nút gạt và các nút hành động chính",
  headerToolsBtn: "Công cụ",
  headerToolsPanelsGroup: "Bảng công cụ",
  headerToolsHostGroup: "Thao tác phiên",
  headerToolsMonitor: "Giám sát hệ thống",
  headerToolsSftp: "Quản lý tệp SFTP",
  headerToolsBroadcast: "Gõ đồng thời (Broadcast)",
  headerToolsBroadcastOff: "Tắt",
  headerToolsBroadcastTab: "Tab",
  headerToolsBroadcastAll: "Tất cả",
  paneMoreActions: "Tác vụ khác",
  paneExtraKeys: "Thanh phím cảm ứng",
  settingsFastSyncLabel: "Tự động bật Fast Sync khi truyền tệp",
  settingsFastSyncDesc:
    "Sử dụng rsync delta hoặc luồng nén tốc độ cao kèm gắn nhãn FAST SYNC trên SFTP",
  settingsClipboardTitle: "Clipboard",
  settingsCopyOnSelectLabel: "Tự động copy khi bôi đen",
  settingsCopyOnSelectDesc: "Đoạn văn bản được bôi đen trong terminal sẽ tự động được copy vào clipboard",
  settingsLocalShellLabel: "Shell cho terminal local",
  settingsLocalShellDesc: "Áp dụng cho tab local mở sau khi đổi",
  settingsLocalShellAuto: "Mặc định hệ thống",
  settingsTmuxTitle: "Tmux",
  settingsTmuxSshLabel: "Tự động dùng tmux cho SSH",
  settingsTmuxSshDesc:
    "Tự gắn vào session 'ssh-box' trên máy chủ từ xa (bỏ qua nếu chưa cài tmux)",
  settingsTmuxLocalLabel: "Tự động dùng tmux cho Local Terminal",
  settingsTmuxLocalDesc:
    "Tự gắn vào session 'ssh-box' trên máy cục bộ (bỏ qua nếu chưa cài tmux)",

  updateInstalling: "Đang cập nhật...",
  updateDownloading: "Đang tải v{v}...",
  updateDownloadingPct: "Đang tải v{v} ({p}%)",
  updateReadyRestart: "v{v} sẵn sàng · Khởi động lại",
  updateReadyTooltip:
    "Bản mới sẽ tự áp dụng khi đóng app, hoặc bấm để khởi động lại ngay.",
  updateRestartConfirm:
    "Khởi động lại SSH Box để áp dụng bản mới? Các phiên SSH đang mở sẽ bị ngắt.",
  changelogWhatsNewTitle: "Có gì mới",
  changelogHistoryTitle: "Lịch sử cập nhật",
  changelogAutoUpdatedBadge: "Đã tự động cập nhật",
  changelogCurrentBadge: "Hiện tại",
  changelogRemoteNotesHint: "Ghi chú phát hành",
  changelogShowAll: "Xem tất cả phiên bản",
  changelogShowLatest: "Chỉ xem bản mới cập nhật",
  changelogGotIt: "Đã hiểu",
  changelogClose: "Đóng",
  changelogViewBtn: "Xem Changelog",
  changelogEmpty: "Chưa có ghi chú thay đổi cho phiên bản này.",
  vpsCommonApply: "Áp dụng",
  vpsCommonDiscard: "Bỏ",
  vpsCommonPreviewApply: "Xem trước & áp dụng",
  vpsCommonPreviewTitle: "Xem trước thay đổi",
  vpsCommonPendingChanges: "{n} thay đổi chưa áp dụng",
  vpsCommonRollbackNow: "Hoàn tác ngay",
  vpsCommonConfirm: "Xác nhận",
  vpsCommonCancel: "Huỷ",
  vpsCommonReload: "Tải lại",
  vpsCommonFix: "Sửa",
  vpsCommonPass: "Đạt",
  vpsCommonFail: "Chưa đạt",
  vpsCommonLoading: "Đang tải…",
  vpsCommonReadOnly: "Chỉ xem",
  vpsErrSudoRequired: "Cần mật khẩu sudo để làm việc này.",
  vpsErrSudoDenied: "Mật khẩu sudo không đúng.",
  vpsErrLockoutBlocked: "Thao tác bị chặn để bạn không tự khoá mình khỏi máy:",
  vpsErrCommandFailed: "Lệnh trên máy chủ bị lỗi:",
  vpsErrVerifyFailed: "Không mở được kết nối mới nên thay đổi đã được hoàn tác:",
  vpsErrUnsupported: "Máy chủ không hỗ trợ:",
  vpsCommandReasons: {
    no_answer: "Máy chủ không trả lời trong 120 giây. Nếu lúc đó đang áp dụng thay đổi cài đặt SSH, thay đổi ấy sẽ tự hoàn tác trong vòng 60 giây.",
  },
  vpsLockoutReasons: {
    both_auth_off: "Không thể tắt cả đăng nhập bằng mật khẩu lẫn bằng SSH key.",
    no_sessions: "MaxSessions 0 từ chối mọi phiên làm việc, kể cả của ứng dụng.",
    password_in_use:
      "Ứng dụng đang đăng nhập bằng mật khẩu. Hãy chuyển máy này sang đăng nhập bằng SSH key trước khi tắt mật khẩu.",
    pubkey_in_use: "Ứng dụng đang đăng nhập bằng SSH key, nên không thể tắt đăng nhập bằng key.",
    root_in_use: "Ứng dụng đang đăng nhập bằng root. Hãy dùng một user khác có sudo trước khi chặn root.",
    root_password_in_use: "Ứng dụng đang đăng nhập root bằng mật khẩu. Hãy chuyển sang SSH key trước.",
    allow_users_excludes_me: "Danh sách AllowUsers mới không có user mà ứng dụng đang dùng.",
    deny_users_matches_me: "Danh sách DenyUsers mới chặn chính user mà ứng dụng đang dùng.",
    only_ssh_rule: "Đây là rule duy nhất cho phép ứng dụng vào cổng SSH.",
    closes_ssh_for_everyone: "Rule này đóng cổng SSH với mọi nơi, kể cả ứng dụng.",
    source_includes_me: "Nguồn của rule này có IP mà ứng dụng đang kết nối từ đó.",
    login_user: "Đây là user mà ứng dụng đang đăng nhập.",
    last_sudo_user: "Đây là user cuối cùng có quyền sudo.",
    key_in_use: "Đây là SSH key mà ứng dụng đang dùng để đăng nhập.",
    windows_block_covers_me:
      "Đang có rule chặn chính kết nối SSH của bạn. Bật firewall lúc này sẽ cắt kết nối, nên ứng dụng không bật.",
    windows_inbound_allows_off:
      "Firewall đang đặt chế độ chặn mọi kết nối vào, kể cả ứng dụng được phép. Bật firewall lúc này sẽ cắt SSH, nên ứng dụng không bật.",
    windows_local_rules_off:
      "Group Policy đang bỏ qua mọi rule tường lửa đặt trên máy (AllowLocalFirewallRules), kể cả rule SSH mà ứng dụng sẽ thêm. Bật firewall lúc này sẽ cắt SSH, nên ứng dụng không bật.",
  },
  vpsUnsupportedReasons: {
    linux_only: "Cấu hình VPS không dùng cho máy local",
    unsupported_os: "Hệ điều hành của máy này chưa được hỗ trợ",
    windows_not_admin: "Tài khoản này không có quyền quản trị nên chỉ xem được.",
    windows_no_sshd: "Dịch vụ OpenSSH Server (sshd) không chạy nên chỉ xem được.",
    windows_ssh_read_only: "Trên Windows, cấu hình SSH hiện chỉ xem được.",
    windows_no_scheduled_tasks: "Máy này thiếu module ScheduledTasks nên cấu hình SSH chỉ xem được.",
    windows_openssh_old: "Bản OpenSSH trên máy này cũ hơn 8.7 nên cấu hình SSH chỉ xem được.",
    macos_no_dropin: "Bản macOS này không có thư mục sshd_config.d nên chỉ xem được.",
    read_only_os: "Trên hệ điều hành này, mục này chỉ xem được.",
    hidden_setting: "Cài đặt này không sửa được trên hệ điều hành này.",
    windows_rule_not_managed: "Chỉ xoá được rule do SSH Box tạo.",
    no_ssh_connection: "Không đọc được thông tin kết nối SSH ($SSH_CONNECTION) trên máy chủ.",
    no_systemd: "Máy chủ không dùng systemd nên chỉ xem được, không sửa được.",
    firewall_read_only: "Firewall này chỉ xem được. Cài ufw để sửa rule.",
    windows_port_required: "Trên Windows cần nhập cổng cụ thể cho rule.",
    windows_action_unsupported: "Windows Firewall không hỗ trợ hành động này.",
    set_in_main_file:
      "Port, AllowUsers hoặc DenyUsers đang được đặt trong /etc/ssh/sshd_config. Hãy xoá dòng đó trong file chính rồi thử lại, nếu không giá trị cũ vẫn còn hiệu lực.",
    multiple_ports: "SSH đang nghe trên nhiều cổng. Hãy để lại một cổng trước khi đổi cổng từ đây.",
  },
  vpsShellSelectHost: "Chọn máy",
  vpsShellNoHosts: "Chưa có máy chủ nào. Hãy thêm máy trong mục Máy chủ.",
  vpsShellProbing: "Đang kiểm tra máy chủ…",
  vpsTabSsh: "SSH",
  vpsTabFirewall: "Tường lửa",
  vpsTabAccess: "Người dùng & khoá SSH",
  vpsTabInstaller: "Cài công cụ",
  vpsErrTimeout: "Máy chủ phản hồi quá lâu nên đã dừng:",
  instTabMissing: "Chưa cài",
  instTabInstalled: "Đã cài",
  instTabAttention: "Cần chú ý",
  instCat: { managers: "Trình quản lý gói", security: "Bảo mật", apps: "Chạy ứng dụng", ai: "AI", network: "Mạng", utils: "Tiện ích" },
  instMgrDesc: {
    apt: "Trình cài phần mềm có sẵn trên Ubuntu và Debian.",
    dnf: "Trình cài phần mềm có sẵn trên Fedora, RHEL, Rocky.",
    snap: "Kho ứng dụng của Canonical, một gói chạy được trên nhiều bản Linux.",
    npm: "Cài thư viện và công cụ JavaScript; đi kèm Node.js.",
    brew: "Homebrew: trình cài công cụ dòng lệnh phổ biến nhất trên macOS.",
    winget: "Trình cài ứng dụng chính thức của Windows.",
  },
  instRecommended: "nên cài",
  instInstall: "Cài",
  instBrewAdminNote: "Cài Homebrew cần quyền quản trị; nếu lỗi, hãy chạy lệnh cài chính thức trong Terminal",
  instUninstall: "Gỡ",
  instEnable: "Bật",
  instInstallSelected: (n) => `Cài ${n} mục đã chọn`,
  instNeedsManager: (m) => `Cần cài ${m} trước`,
  instUninstallConfirm: (name, m) => `Gỡ ${name} bằng ${m}?`,
  instExternal: "Đã cài (ngoài trình quản lý gói)",
  instNotRunning: "Đã cài · chưa bật",
  instSearchPlaceholder: "Tìm gói trong …",
  instSearchSkipped: (list) => `Bỏ qua (chưa có trình quản lý): ${list}`,
  instStatus: { waiting: "Đang chờ", running: "Đang chạy", done: "Xong", failed: "Lỗi" },
  instWindowsPopupNote: "Windows có thể hiện hộp thoại xin quyền quản trị; hãy bấm đồng ý trên máy chủ.",
  instRefresh: "Cập nhật danh sách gói",
  instWingetManual: "winget không cài được từ xa. Hãy cài \"App Installer\" từ Microsoft Store trên máy chủ rồi quét lại.",
  vpsPrivRoot: "Root",
  vpsPrivSudoNoPassword: "Sudo không cần mật khẩu",
  vpsPrivSudoPassword: "Sudo đã mở khoá",
  vpsPrivAdmin: "Quản trị viên",
  vpsPrivNone: "Chưa có quyền sudo",
  vpsPrivStandard: "Tài khoản thường",
  vpsSudoTitle: "Mật khẩu sudo",
  vpsSudoLocalLabel: "Máy này",
  vpsSudoHint: "Chỉ giữ trong bộ nhớ cho phiên làm việc này, không lưu lại.",
  vpsSudoOpen: "Nhập mật khẩu sudo",
  vpsSudoUnlock: "Mở khoá",
  vpsSshStatusTitle: "Tình trạng",
  vpsSshCheckPassword: "Tắt đăng nhập bằng mật khẩu",
  vpsSshCheckRoot: "Không cho root đăng nhập bằng mật khẩu",
  vpsSshCheckMaxAuth: "Giới hạn số lần thử đăng nhập (tối đa 4)",
  vpsSshGroupLogin: "Đăng nhập",
  vpsSshGroupWho: "Ai được vào",
  vpsSshGroupLimits: "Giới hạn phiên",
  vpsSshPort: "Cổng SSH",
  vpsSshPortHint: "Cổng mới được thử bằng một kết nối mới trước khi lưu vào ứng dụng.",
  vpsSshPassword: "Đăng nhập bằng mật khẩu",
  vpsSshPubkey: "Đăng nhập bằng SSH key",
  vpsSshRoot: "Đăng nhập bằng root",
  vpsSshRootYes: "Cho phép",
  vpsSshRootKeyOnly: "Chỉ bằng SSH key",
  vpsSshRootForced: "Chỉ chạy lệnh cố định",
  vpsSshRootNo: "Không cho phép",
  vpsSshAllowUsers: "Chỉ cho các user này",
  vpsSshDenyUsers: "Chặn các user này",
  vpsSshUsersHint: "Cách nhau bằng dấu cách. Để trống là không giới hạn.",
  vpsSshMaxAuthTries: "Số lần thử đăng nhập tối đa",
  vpsSshMaxSessions: "Số phiên tối đa mỗi kết nối",
  vpsSshLoginGrace: "Thời gian chờ đăng nhập (giây)",
  vpsSshAliveInterval: "Kiểm tra kết nối mỗi (giây, 0 là tắt)",
  vpsSshAliveCount: "Số lần kiểm tra không phản hồi trước khi ngắt",
  vpsSshWriteDropIn: "Thay đổi được ghi vào /etc/ssh/sshd_config.d/00-sshbox.conf",
  vpsSshWriteMain: "Thay đổi được ghi vào /etc/ssh/sshd_config",
  vpsSshWriteWindows: "Thay đổi được ghi vào C:\\ProgramData\\ssh\\sshd_config",
  vpsSshPending: "Một thay đổi trước đó đang chờ xác minh hoặc hoàn tác.",
  vpsSshProgressTitle: "Đang áp dụng thay đổi SSH",
  vpsSshRollbackIn: "Tự hoàn tác sau {s} giây nếu không xác minh được",
  vpsSshDone: "Đã áp dụng và xác minh bằng một kết nối mới.",
  vpsSshPortSaved: "Ứng dụng đã lưu cổng mới {p} cho máy này.",
  vpsSshRolledBack: "Đã hoàn tác về cấu hình trước.",
  vpsSshClose: "Đóng",
  vpsSshInvalid: "Có giá trị không hợp lệ.",
  vpsSshSteps: ["Kiểm tra bộ chặn tự khoá", "Sao lưu", "Ghi cấu hình", "Kiểm tra cú pháp (sshd -t)", "Hẹn giờ hoàn tác 60 giây", "Nạp lại SSH", "Kiểm tra cổng", "Kết nối thử từ ứng dụng", "Giữ thay đổi"],
  vpsFwStatusTitle: "Tình trạng",
  vpsFwEnabled: "Bật tường lửa",
  vpsFwEngine: "Công cụ tường lửa",
  vpsFwIpv6Off: "IPv6 không được lọc. Đặt IPV6=yes trong /etc/default/ufw để lọc cả IPv6.",
  vpsFwNoEngine: "Máy này chưa cài tường lửa. Cài ufw để dùng mục này.",
  vpsFwPortsTitle: "Cổng đang mở",
  vpsFwNoPorts: "Không có cổng nào đang lắng nghe.",
  vpsFwRulesTitle: "Quy tắc",
  vpsFwNoRules: "Chưa có quy tắc nào.",
  vpsFwUnnamedRule: "Quy tắc Windows (không rõ tên)",
  vpsFwFrom: "từ {s}",
  vpsFwAnywhere: "mọi nơi",
  vpsFwAllPorts: "mọi cổng",
  vpsFwDelete: "Xoá",
  vpsFwDeleteConfirm: "Xoá quy tắc",
  vpsFwAddTitle: "Thêm quy tắc",
  vpsFwAction: "Hành động",
  vpsFwSource: "Nguồn (IP hoặc dải IP, để trống là mọi nơi)",
  vpsFwMyIp: "IP của tôi",
  vpsFwPort: "Cổng (để trống là mọi cổng)",
  vpsFwPortOnly: "Cổng",
  vpsFwProto: "Giao thức",
  vpsFwAny: "Tất cả",
  vpsFwAdd: "Thêm",
  vpsFwOn: "bật",
  vpsFwOff: "tắt",
  vpsFwExposure: { exposed: "Mở công khai", restricted: "Giới hạn IP", blocked: "Bị chặn", loopback: "Chỉ nội bộ", unknown: "Không xác định" },
  vpsFwActions: { allow: "Cho phép", limit: "Cho phép, giới hạn tần suất", deny: "Chặn", reject: "Từ chối" },
  vpsUsersCreateTitle: "Tạo user mới",
  vpsUsersName: "Tên user",
  vpsUsersInvalidName: "Tên user chỉ gồm chữ thường, số, _ và -, bắt đầu bằng chữ.",
  vpsUsersSudo: "Quyền sudo",
  vpsUsersPassword: "Mật khẩu của user (dùng khi gõ sudo)",
  vpsUsersCreate: "Tạo",
  vpsUsersLocked: "Đã khoá",
  vpsUsersLock: "Khoá đăng nhập",
  vpsUsersLockHint: "Khoá cả đăng nhập bằng mật khẩu lẫn bằng SSH key.",
  vpsUsersLockConfirm: "Khoá user này",
  vpsUsersUnlock: "Mở khoá",
  vpsUsersKeysTitle: "SSH key được phép",
  vpsUsersNoKeys: "Chưa có key nào.",
  vpsUsersKeysFileUnknown: "Không xác định được file khoá của tài khoản này: sshd_config có khối Match mà ứng dụng không xét được, hoặc không đọc được file.",
  vpsUsersRevoke: "Thu hồi",
  vpsUsersRevokeConfirm: "Thu hồi key",
  vpsUsersKeyInUse: "Ứng dụng đang dùng",
  vpsUsersGrant: "Cấp key từ kho của ssh-box",
  vpsUsersGrantBtn: "Cấp",
  vpsUsersNoLocalKeys: "Kho key của ssh-box đang trống.",
  vpsUsersRootReadOnly: "Tài khoản root chỉ xem được ở đây.",
  vpsUsersSudoModes: { none: "Không có sudo", noPassword: "Sudo không cần mật khẩu", withPassword: "Sudo có mật khẩu" },
  workspacesBtn: "Bố cục Terminal",
  workspacesTitle: "Bố cục Terminal",
  workspaceSaveCurrent: "Lưu các tab đang mở",
  workspaceNamePlaceholder: "VD: Prod Ops, Debug API...",
  workspaceSaveBtn: "Lưu",
  workspaceEmpty: "Chưa có bố cục terminal nào được lưu.",
  workspaceLaunch: "Mở",
  workspaceTabsPanes: "{tabs} tab · {panes} pane",
  workspaceSkippedNotice: "Đã bỏ qua {n} pane do host không còn tồn tại hoặc không hỗ trợ.",
  cmdPaletteSectionWorkspaces: "Bố cục Terminal đã lưu",
  pfAutoReconnect: "Tự kết nối lại",
  pfAutoReconnectLabel: "Tự động kết nối lại khi SSH bị ngắt",
  pfCheckHealth: "Kiểm tra sức khỏe",
  pfCheckAll: "Kiểm tra tất cả",
  pfHealthy: "Ổn định",
  pfReconnecting: "Đang kết nối lại",
  pfDown: "Mất kết nối",
  pfDegraded: "Chập chờn",
  pfUnknown: "Chưa kiểm tra",
  pfLatencyMs: "{ms}ms",
  dockerLogsLive: "LIVE",
  dockerLogsPaused: "TẠM DỪNG",
  dockerLogsStopped: "ĐÃ DỪNG",
  dockerLogsFollow: "Follow (-f)",
  dockerLogsTimestamps: "Thời gian (-t)",
  dockerLogsPause: "Tạm dừng",
  dockerLogsResume: "Tiếp tục",
  dockerLogsAutoScroll: "Tự cuộn",
  dockerLogsJumpBottom: "Xuống cuối",
  dockerLogsWrap: "Xuống dòng",
  aiTitle: "Trợ lý AI",
  aiAskBtn: "Hỏi AI",
  aiDiagnoseDockerBtn: "Chẩn đoán bằng AI",
  aiOptInTitle: "Trợ lý AI",
  aiOptInDesc:
    "Bật Trợ lý AI trong Cài đặt để giải thích lỗi, xem log Docker và gợi ý lệnh cho máy chủ của bạn.",
  aiOpenSettings: "Mở cài đặt AI",
  aiRescan: "Quét lại",
  aiRestart: "Khởi động lại phiên",
  aiRuntimeUnavailable: "Chưa tìm thấy công cụ này trên máy.",
  aiContextSharing: "Chia sẻ ngữ cảnh",
  aiContextPaused: "Đã tạm dừng chia sẻ ngữ cảnh",
  aiPolicySuggestOnly: "Chỉ gợi ý",
  aiPolicyAskAll: "Hỏi trước khi chạy",
  aiPolicyAutoReadOnly: "Tự chạy lệnh đọc",
  aiRiskSafe: "An toàn",
  aiRiskMutate: "Thay đổi",
  aiRiskHigh: "Rủi ro cao",
  aiApprovalTitle: "Yêu cầu duyệt lệnh SSH",
  aiApproveRun: "Chạy",
  aiApproveInsert: "Chèn vào Terminal",
  aiApproveDeny: "Từ chối",
  aiCommandStagedToast: "Đã chèn lệnh vào Terminal (chưa bấm Enter)",
  aiTosNote:
    "Dùng mô hình AI hoặc công cụ AI đã cài sẵn trên máy của bạn.",
  aiAuditEmpty: "Chưa có lệnh nào được chạy.",
  aiModeSidebar: "Khung chat",
  aiModeTui: "Terminal",
  aiBackendLlm: "API Key / Ollama",
  aiBackendAcp: "Công cụ AI",
  aiPlaceholder: "Hỏi về lỗi terminal, log Docker hoặc lệnh SSH… (Enter để gửi)",
  aiSend: "Gửi",
  aiStop: "Dừng",
  aiClearChat: "Xóa hội thoại",
  aiCopyBtn: "Sao chép",
  aiCopiedBtn: "Đã chép",
  aiInsertBtn: "Chèn",
  aiExplainBtn: "Giải thích",
  aiKeychainSaved: "Đã lưu",
  aiSaveKeyBtn: "Lưu",
  aiRemoveKeyBtn: "Xóa",
  aiQuickTail: "Đọc lỗi terminal",
  aiQuickDiag: "Kiểm tra máy chủ",
  aiQuickDocker: "Xem log Docker",
  aiQuickVpsAudit: "Kiểm tra bảo mật VPS",
  aiFileEditTitle: "Đề xuất sửa file",
  aiFileEditNew: "FILE MỚI",
  aiFileEditApply: "Áp dụng (kèm backup)",
  aiFileEditDeny: "Từ chối",
  aiFileEditTruncated: "Đã rút gọn diff dài để hiển thị nhanh.",
  aiBackupApplied: "Đã lưu kèm bản sao lưu",
  aiRollback: "Hoàn tác",
  aiRollbackDone: "Đã khôi phục file từ bản sao lưu.",
  aiRollbackFailed: "Hoàn tác thất bại",
  aiThoughtLabel: "Quá trình suy nghĩ",
  aiCommandOutputLabel: "Kết quả lệnh",
  aiRunningLabel: "Đang chạy…",
  dockerLogsSearchPlaceholder: "Lọc log...",
  dockerLogsClear: "Xoá",
  dockerLogsCopy: "Sao chép",
  dockerLogsCopied: "Đã chép",
  dockerLogsDownload: "Tải .log",
  dockerLogsNewLines: "+{n} dòng mới",
  foldersAllMachines: "Tất cả máy",
  foldersTitle: "Thư mục",
  foldersNew: "Thư mục mới",
  foldersNewSubfolder: "Thêm thư mục con",
  foldersRename: "Đổi tên",
  foldersDelete: "Xoá",
  foldersDeleteConfirm: "Xoá thư mục '{name}'? Các máy bên trong sẽ được chuyển về thư mục cha.",
  foldersParent: "Thư mục cha",
  foldersRoot: "Gốc (Root)",
  bulkSelect: "Chọn nhiều",
  bulkDone: "Xong",
  bulkSelectedCount: "Đã chọn {n}",
  bulkSelectAll: "Chọn hết ({n})",
  bulkClear: "Bỏ chọn",
  bulkMoveFolder: "Chuyển thư mục",
  bulkEdit: "Sửa hàng loạt",
  bulkConnect: "Kết nối",
  bulkDelete: "Xoá",
  bulkDeleteConfirm: "Xoá {n} máy custom đã chọn?",
  bulkKeepUnchanged: "— Giữ nguyên —",
  bulkAddTags: "Thêm nhãn",
  bulkRemoveTags: "Gỡ nhãn",
  bulkApply: "Áp dụng thay đổi",
  bulkSkipSshConfigNote: "Các máy từ ~/.ssh/config sẽ không bị xoá.",
  bulkEnable: "Bật",
  bulkDisable: "Tắt",
  bulkNoneClear: "(Bỏ gắn)",
  bulkTagsHint: "Chọn tag để thêm hoặc gỡ khỏi các máy đã chọn.",
  bulkTitle: "Chỉnh sửa hàng loạt ({n} máy)",
  workspaceEmptyHint: "Mở các tab SSH hoặc chia pane, sau đó quay lại đây để lưu bố cục.",
  workspaceUpdateCurrent: "Cập nhật bằng bố cục hiện tại",
  workspaceSavedToast: "Đã lưu bố cục \"{name}\"",
  wsSwitcherTitle: "Không gian làm việc",
  wsPersonalName: "Personal",
  wsBadgeLocal: "Local",
  wsBadgeGit: "Git",
  wsBadgeFolder: "Folder",
  wsBadgeReadOnly: "RO",
  wsComingSoon: "Coming soon",
  wsMobileSyncTitle: "Mobile Sync",
  wsMobileSyncHint: "Đồng bộ Git API trên iOS/Android sẽ ra mắt ở Milestone 2.",
  wsNewWorkspaceBtn: "Tạo Workspace",
  wsNewWorkspaceNamePlaceholder: "VD: Team Prod, Hạ tầng EU...",
  wsNewWorkspaceRemarkPlaceholder: "Ghi chú ngắn (tuỳ chọn)",
  wsCreateBtn: "Tạo",
  wsDeleteBtn: "Xoá workspace",
  wsDeleteConfirm: "Xoá workspace \"{name}\" và cấu hình Local Binding của nó?",
  wsLocalDefaultAuthTitle: "Local Default Auth (chỉ lưu máy này)",
  wsDefaultSshUserLabel: "SSH User mặc định",
  wsDefaultSshUserPlaceholder: "VD: ubuntu, deploy...",
  wsDefaultIdentityLabel: "Identity mặc định",
  wsDefaultSshKeyLabel: "SSH Key mặc định",
  wsDefaultAuthNone: "Không đặt (kế thừa / hỏi khi kết nối)",
  wsDefaultAuthSaveBtn: "Lưu Local Auth",
  wsDefaultAuthSavedToast: "Đã lưu Local Default Auth cho \"{name}\"",
  wsSyncNowBtn: "Sync Now",
  wsSyncReadOnlyLabel: "Read-Only",
  wsAllWorkspacesSearchBadge: "Workspace",
  wsConflictTitle: "Xung đột đồng bộ",
  wsSecretGuardTitle: "Phát hiện dữ liệu nhạy cảm",
  wsConfigCreateTitle: "Tạo / Tham gia Workspace",
  wsConfigEditTitle: "Cấu hình Workspace",
  wsNameLabel: "Tên Workspace",
  wsRemarkLabel: "Ghi chú",
  wsSyncChannelLabel: "Kênh đồng bộ",
  wsFolderPathLabel: "Thư mục chia sẻ (Dropbox / iCloud / Drive / OneDrive / SMB)",
  wsFolderBrowseBtn: "Chọn thư mục",
  wsAutoSyncLaunchLabel: "Tự đồng bộ khi mở ứng dụng",
  wsTestConnectionBtn: "Test Connection",
  wsTestingConnection: "Đang kiểm tra...",
  wsGitPhase3Hint: "Git Repo Transport (SSH / SSH Key / HTTPS+PAT) sẽ được bật ở Phase 3.",
  wsSaveConfigBtn: "Lưu cấu hình",
  wsEditConfigBtn: "Cấu hình",
  wsSyncingLabel: "Đang đồng bộ...",
  wsSyncedToast: "Đồng bộ thành công (+{p} / ↓{l} / ~{m})",
  wsConflictDesc: "Một số mục đã thay đổi trên cả máy này và bản Team. Chọn cách giải quyết trước khi tiếp tục.",
  wsConflictLocalLabel: "Bản máy mình",
  wsConflictRemoteLabel: "Bản Team",
  wsConflictKeepLocal: "Giữ máy mình",
  wsConflictTakeRemote: "Lấy bản Team",
  wsConflictKeepBoth: "Lưu cả hai",
  wsConflictAllLocal: "Tất cả: Máy mình",
  wsConflictAllRemote: "Tất cả: Team",
  wsConflictApplyBtn: "Áp dụng & Tiếp tục",
  wsSecretGuardDesc: "Secret Guard đã chặn thao tác đẩy vì phát hiện nội dung có thể là khoá bí mật hoặc token.",
  wsSecretGuardGoBack: "Quay lại sửa",
  wsSecretGuardOverrideCheck: "Tôi xác nhận mục này là false positive",
  wsSecretGuardPushAnyway: "Xác nhận & Đẩy tiếp",
  wsGitRepoUrlLabel: "Repository URL (SSH hoặc HTTPS)",
  wsGitRepoUrlPlaceholder: "git@github.com:org/infra.git hoặc https://github.com/org/infra.git",
  wsGitEmbeddedCredsError: "Không dán token hoặc mật khẩu trực tiếp vào URL. Hãy chọn chế độ HTTPS + PAT bên dưới.",
  wsGitBranchLabel: "Branch",
  wsGitSubdirLabel: "Subfolder (tuỳ chọn, cho monorepo)",
  wsGitSubdirPlaceholder: "VD: workspaces/prod",
  wsGitAuthModeLabel: "Phương thức xác thực Git",
  wsGitAuthSystem: "System Git / SSH (Mặc định)",
  wsGitAuthSshKey: "SSH Key từ ssh-box",
  wsGitAuthHttpsPat: "HTTPS + PAT",
  wsGitSshKeySelectLabel: "Chọn SSH Key cá nhân",
  wsGitPatUsernameLabel: "Username (tuỳ chọn cho GitLab / Bitbucket / Gitea)",
  wsGitPatUsernamePlaceholder: "VD: oauth2 hoặc để trống",
  wsGitPatTokenLabel: "Personal Access Token (chỉ lưu trong Keychain)",
  wsGitPatTokenPlaceholder: "Nhập PAT mới để lưu / thay thế...",
  wsGitPatSavedBadge: "Đã lưu PAT trong Keychain",
  wsGitPatClearBtn: "Xoá PAT",
  wsGitAutoPullLabel: "Tự pull khi mở ứng dụng",
  wsGitAutoSyncIntervalLabel: "Tự động đồng bộ định kỳ (phút, 0 = tắt)",
  wsCopyInviteBtn: "Copy Invite Config",
  wsPasteInviteBtn: "Paste Invite Config",
  wsInviteCopiedToast: "Đã sao chép Invite Config (không kèm PAT)",
  wsInviteAppliedToast: "Đã điền cấu hình từ Invite Config — nhập SSH User cục bộ và bấm Lưu.",
  wsInvitePastePlaceholder: "Dán chuỗi JSON Invite Config...",
  wsInviteApplyBtn: "Áp dụng",
  wsLastSyncedLabel: "Synced",
  wsLocalOverrideBtn: "Local Auth",
  wsLocalOverrideFolderTitle: "Local Auth Override cho thư mục",
  wsLocalOverrideHostTitle: "Local Auth Override cho máy",
  wsLocalOverrideClearBtn: "Xoá override",
  wsAuthSourceHost: "Host",
  wsAuthSourceFolder: "Folder",
  wsAuthSourceWorkspace: "Workspace",
  wsAuthSourceSuggested: "Gợi ý",
  wsAuthSourceDefault: "Mặc định",
  wsAutoSyncOnChangeFolderLabel: "Tự đồng bộ thông minh khi rảnh",
  wsAutoSyncOnChangeGitLabel: "Tự commit & push thông minh khi rảnh",
  wsPendingChangesTooltip: "{n} thay đổi chưa đồng bộ — bấm để xem & chọn lọc",
  wsSyncScopesLabel: "Phạm vi tài nguyên đồng bộ",
  wsScopeMachines: "Máy (Nhóm & Thẻ)",
  wsScopeNotes: "Ghi chú máy (.md)",
  wsScopeTopologies: "Sơ đồ Topology",
  wsScopeSnippets: "Snippets",
  wsScopePortForwards: "Port Forwards",
  wsScopeLayouts: "Terminal Layouts",
  wsScopePfNoMachinesWarn: "Port Forwards đang bật nhưng Máy bị tắt — tunnel mới có thể tham chiếu host chưa tồn tại trên máy đồng đội.",
  wsAutoSyncIdleDelayLabel: "Chờ rảnh",
  wsReviewTitle: "Kiểm tra & Đồng bộ",
  wsReviewUpToDate: "Tất cả thay đổi đã đồng bộ.",
  wsReviewPullOnlyBtn: "Kéo từ Team",
  wsReviewSyncSelectedBtn: "Đồng bộ đã chọn ({n})",
  wsReviewSelectAll: "Chọn tất cả",
  wsReviewClearAll: "Bỏ chọn",
  wsReviewRevertBtn: "Hoàn tác",
  wsReviewRevertConfirm: "Hoàn tác thay đổi của \"{name}\" về bản đã đồng bộ gần nhất?",
  wsReviewCommitPlaceholder: "Commit message (tuỳ chọn)...",
  wsReviewConfigureScopes: "Cấu hình phạm vi",
  wsReviewReadOnlyHint: "Chế độ chỉ đọc — chỉ kéo thay đổi từ Team",
  wsReviewActionAdded: "Thêm",
  wsReviewActionModified: "Sửa",
  wsReviewActionDeleted: "Xoá",
  pfStartAll: "Bật tất cả",
  pfStopAll: "Dừng tất cả",
  pfNewRule: "Thêm Tunnel",
  pfStartTunnel: "Bật Tunnel",
  pfStopTunnel: "Dừng Tunnel",
  pfAutoStartLabel: "Tự động bật khi mở ứng dụng",
  pfCopyEndpoint: "Sao chép địa chỉ",
  pfCopied: "Đã chép",
  dockerLogsWaiting: "Đang chờ log từ container...",
  dockerLogsEmpty: "Không có dữ liệu log.",
  dockerLogsLinesCount: "{shown} / {total} dòng",
  dockerLogsShortcutHint: "⌘F tìm · Esc đóng",
  dockerLogsReconnect: "Kết nối lại stream",
  foldersEmptyFolderTitle: "Chưa có máy chủ nào phù hợp",
  foldersEmptyFolderDesc: "Thêm máy mới vào thư mục này hoặc đặt lại bộ lọc tìm kiếm.",
  foldersNewMachineInFolder: "Thêm máy mới",
  foldersResetFilters: "Đặt lại bộ lọc",
  bulkChangesCount: "Áp dụng ({n} thay đổi)",
  bulkNoChanges: "Chưa có thay đổi nào",
  bulkQuickFolders: "Chọn nhanh:",
  navSessionLogs: "Nhật ký phiên",
  hostRoutePreviewLabel: "Lộ trình kết nối",
  hostRouteDirectLabel: "Trực tiếp",
  hostRouteCycleWarning: "Cảnh báo: cấu hình Jump Host đang tạo vòng lặp!",
  termSessionLogsBtn: "Xem nhật ký phiên",
  termHighlightToggle: "Bật/tắt tô sáng từ khóa",
  termAutoReconnectBanner: "Mất kết nối — tự động kết nối lại sau {s}s (lần {attempt}/{max})",
  termReconnectNow: "Kết nối ngay",
  termCancelAutoReconnect: "Huỷ",
  termConnectionInterrupted: "Kết nối bị gián đoạn:",
  termPasswordPlaceholder: "Mật khẩu / cụm mật khẩu (tuỳ chọn)",
  termReconnectManual: "Kết nối lại (Enter)",
  termAutoReconnectStopped: "Đã dừng tự động kết nối lại.",
  logsTitle: "Nhật ký phiên SSH",
  logsSubtitle: "Xem lại, tìm kiếm toàn văn và quản lý tệp .log đã ghi",
  logsSearchPlaceholder: "Tìm theo tên máy hoặc nội dung log...",
  logsFilterPlaceholder: "Lọc trong tệp hiện tại...",
  logsEmpty: "Chưa có nhật ký phiên nào.",
  logsSelectPrompt: "Chọn một tệp nhật ký ở bên trái để xem chi tiết.",
  logsLoadMore: "Tải thêm",
  logsCopy: "Sao chép",
  logsCopied: "Đã chép",
  logsDownload: "Tải .log",
  logsDelete: "Xoá",
  logsDeleteConfirm: "Xoá tệp nhật ký '{name}'?",
  logsCleanupBtn: "Dọn dẹp",
  logsClearOlder7: "Xoá cũ hơn 7 ngày",
  logsClearOlder30: "Xoá cũ hơn 30 ngày",
  logsClearAll: "Xoá tất cả",
  logsClearAllConfirm: "Xoá toàn bộ tệp nhật ký phiên?",
  logsLevelAll: "Tất cả",
  logsLevelError: "Lỗi",
  logsLevelWarn: "Cảnh báo",
  logsLevelInfo: "Thông tin",
  logsWrap: "Xuống dòng",
  logsLinesCount: "{shown} / {total} dòng",
  logsShortcutHint: "⌘F tìm · Esc đóng",
  logsRefresh: "Làm mới",
  sftpQueueTitle: "Hàng đợi truyền tệp",
  sftpQueueRunning: "Đang chạy",
  sftpQueueQueued: "Đang chờ",
  sftpQueueCompleted: "Hoàn tất",
  sftpQueueFailed: "Lỗi",
  sftpQueueCancelled: "Đã huỷ",
  sftpQueueRetry: "Thử lại",
  sftpQueueRetryFailed: "Thử lại lỗi",
  sftpQueueCancel: "Huỷ",
  sftpQueueClearDone: "Dọn xong",
  sftpQueueRemove: "Gỡ",
  sftpQueueCollapse: "Thu gọn",
  sftpQueueExpand: "Mở rộng",
  sftpDropIntoFolder: "Thả vào {folder}",
  sftpBulkChmodTitle: "Phân quyền ({n} mục)",
  sftpLocalTitle: "Máy cục bộ",
  sftpFilterPlaceholder: "Lọc tệp...",
  sftpNewFolderTitle: "Tạo thư mục mới",
  sftpFolderNameLabel: "Tên thư mục *",
  sftpParentDirLabel: "Thư mục cha",
  sftpRenameTitle: "Đổi tên mục",
  sftpNewNameLabel: "Tên mới *",
  sftpDeleteTitleSingle: "Xoá mục",
  sftpDeleteTitleMulti: "Xoá {n} mục",
  sftpDeleteConfirmSingle: "Bạn có chắc chắn muốn xoá vĩnh viễn",
  sftpDeleteConfirmMulti: "Bạn có chắc chắn muốn xoá vĩnh viễn {n} mục đã chọn?",
  sftpChmodOwner: "Chủ sở hữu",
  sftpChmodGroup: "Nhóm",
  sftpChmodOthers: "Người khác",
  sftpChmodRead: "Đọc",
  sftpChmodWrite: "Ghi",
  sftpChmodExec: "Thực thi",
  sftpChmodOctal: "Mã bát phân (Octal)",
  sftpCancel: "Huỷ",
  sftpCreate: "Tạo",
  sftpRename: "Đổi tên",
  sftpApply: "Áp dụng",
  sftpDelete: "Xoá",
  sftpDirEmpty: "Thư mục trống",
  sftpNoHostSelected: "Chưa chọn máy chủ SSH.",
  sftpNoHostSelectedDesc: "Thêm máy chủ ở mục Máy chủ hoặc chọn từ danh sách phía trên.",
  sftpColName: "Tên",
  sftpColSize: "Kích thước",
  sftpColPerms: "Quyền",
  sftpColModified: "Sửa đổi",
  sftpParentLabel: "Thư mục cha",
  settingsAutoReconnectLabel: "Tự động kết nối lại khi mất mạng",
  settingsAutoReconnectDesc: "Hiển thị thanh đếm ngược (exponential backoff) và giữ nguyên scrollback cũ khi phiên SSH bị ngắt bất ngờ",
  settingsHighlightsTitle: "Quy tắc tô sáng từ khoá",
  settingsHighlightsDesc: "Định nghĩa các mẫu từ khoá hoặc Regex để tô nổi bật log trong Terminal và trình xem Nhật ký phiên",
  settingsHighlightsMasterLabel: "Bật tô sáng từ khoá tuỳ chỉnh",
  settingsHighlightsAddRule: "Thêm quy tắc",
  settingsHighlightsReset: "Khôi phục mặc định",
  settingsHighlightsPatternPlaceholder: "Từ khoá hoặc Regex...",
  settingsHighlightsRegex: "Regex",
  settingsHighlightsCaseSensitive: "Phân biệt hoa/thường",
  settingsHighlightsEmpty: "Chưa có quy tắc tô sáng nào.",
  settingsHighlightsColorDanger: "Đỏ (Nguy hiểm)",
  settingsHighlightsColorWarning: "Vàng (Cảnh báo)",
  settingsHighlightsColorSuccess: "Xanh lá (Thành công)",
  settingsHighlightsColorInfo: "Xanh dương (Thông tin)",
  settingsHighlightsColorAccent: "Xanh ngọc (Nhấn)",
  settingsHighlightsColorPurple: "Tím (Môi trường)",
  settingsHighlightsPreviewLabel: "Xem trước",
  machineNoteTitle: "Ghi chú máy",
  machineNoteOpenBtn: "Ghi chú",
  machineNoteEdit: "Chỉnh sửa",
  machineNotePreview: "Xem trước",
  machineNotePlaceholder: "# Dịch vụ & Port\n- Nginx: 443\n- API: 8080\n\n## Checklist vận hành\n- [ ] Kiểm tra dung lượng đĩa\n\n```bash\nsystemctl status nginx\n```",
  machineNoteEmptyTitle: "Chưa có ghi chú",
  machineNoteEmptyDesc: "Lưu runbook, port dịch vụ, checklist xử lý sự cố hoặc lệnh thường dùng cho máy này.",
  machineNoteUnsavedHostTitle: "Chưa hỗ trợ ghi chú",
  machineNoteUnsavedHostDesc: "Ghi chú chỉ được lưu cho các machine đã lưu trong danh sách (không áp dụng cho Local Terminal hoặc Quick Connect).",
  machineNoteSaving: "Đang lưu...",
  machineNoteSaved: "Đã lưu",
  machineNoteUnsaved: "Chưa lưu",
  machineNoteSaveFailed: "Lưu thất bại",
  machineNoteUpdatedAt: "Cập nhật {t}",
  machineNoteExportPlainHint: "Đi kèm file Export dạng plain text (không mã hoá) — không nên lưu mật khẩu tại đây.",
  machineNoteCopyCode: "Sao chép",
  machineNoteCopied: "Đã chép",
  machineNotePasteTerminal: "Dán vào Terminal",
  machineNoteBadge: "Note",
  machineNoteExportSummary: "Bao gồm ghi chú của {n}/{total} máy đã chọn (plain text trong JSON).",
  machineNoteImportSummary: "Có ghi chú cho {n}/{total} máy đã chọn (bản backup không có note sẽ giữ nguyên note hiện có).",
  machineNoteToolbarHeading: "Tiêu đề",
  machineNoteToolbarBold: "In đậm",
  machineNoteToolbarCode: "Mã nội dòng",
  machineNoteToolbarCodeBlock: "Khối mã",
  machineNoteToolbarChecklist: "Checklist",
  navTopology: "Topology",
  topoTitle: "Sơ đồ cụm (Topology)",
  topoNewDiagram: "Sơ đồ mới",
  topoDefaultName: "Cụm mới",
  topoRename: "Đổi tên",
  topoDeleteDiagram: "Xoá sơ đồ",
  topoDeleteConfirm: "Xoá sơ đồ \"{name}\"?",
  topoAddGroup: "Thêm cụm",
  topoAddService: "Thêm dịch vụ",
  topoAutoRoutes: "Đường đi thật",
  topoAutoArrange: "Sắp xếp",
  topoFitView: "Vừa khung",
  topoImportJson: "Import",
  topoExportJson: "Export",
  topoImportSuccess: "Đã nhập sơ đồ \"{name}\".",
  topoExportSuccess: "Đã xuất sơ đồ thành công.",
  topoPaletteMachines: "Máy chủ",
  topoPaletteServices: "Thành phần ảo / ngoài",
  topoPaletteSearch: "Tìm máy chủ...",
  topoAddFolderCluster: "Thả cả thư mục thành cụm",
  topoAlreadyOnMap: "Đã có trên sơ đồ",
  topoEmptyTitle: "Chưa có sơ đồ Topology",
  topoEmptyDesc: "Tạo sơ đồ để gom nhóm các máy chủ thành cụm, vẽ mũi tên kết nối và theo dõi đường đi SSH / Tunnel.",
  topoCreateFirst: "Tạo sơ đồ đầu tiên",
  topoCanvasHint: "Kéo nền để di chuyển · Cuộn để zoom · Kéo từ chấm neo trên node để vẽ mũi tên · Double-click máy để SSH",
  topoConnectDragHint: "Thả vào một node khác để nối mũi tên",
  topoUnlinkedHost: "Chưa liên kết host trên máy này",
  topoRelinkHost: "Liên kết lại machine",
  topoSelectHostPlaceholder: "Chọn machine...",
  topoRemoveFromMap: "Gỡ khỏi sơ đồ",
  topoNodeLabel: "Nhãn",
  topoNodeSubtitle: "Mô tả phụ",
  topoNodeIcon: "Biểu tượng",
  topoColor: "Màu sắc",
  topoEdgeTitle: "Liên kết",
  topoEdgeLabel: "Nhãn đường nối",
  topoEdgeLabelPlaceholder: "VD: HTTPS :443, Replication...",
  topoEdgeDirection: "Hướng mũi tên",
  topoEdgeForward: "1 chiều",
  topoEdgeBoth: "2 chiều",
  topoEdgeNone: "Không",
  topoEdgeStyle: "Kiểu nét",
  topoEdgeSolid: "Liền",
  topoEdgeDashed: "Đứt",
  topoEdgeSwap: "Đảo chiều",
  topoEdgeDelete: "Xoá liên kết",
  topoGroupTitle: "Cụm (Cluster Group)",
  topoGroupName: "Tên cụm",
  topoGroupMembers: "{n} node trong cụm",
  topoGroupDelete: "Xoá khung cụm",
  topoGroupDeleteHint: "Chỉ xoá khung bao — các node bên trong vẫn giữ nguyên trên sơ đồ.",
  topoNodeDetails: "Chi tiết & Ghi chú",
  topoGroupDetails: "Chi tiết cụm",
  topoConnectSsh: "Kết nối SSH",
  topoSaving: "Đang lưu...",
  topoSaved: "Đã lưu",
  topoModeSelect: "Chọn (V)",
  topoModePan: "Di chuyển (H)",
  topoSelectedCount: "Đã chọn {n} node",
  topoGroupSelection: "Gom thành cụm",
  topoUngroupSelection: "Tách cụm",
  topoDetachFromGroup: "Tách khỏi cụm",
  topoFitGroupToMembers: "Vừa khít các node",
  topoEdgeRouting: "Kiểu đường",
  topoEdgeCurved: "Cong",
  topoEdgeStraight: "Thẳng",
  topoEdgeOrthogonal: "Góc vuông",
  topoEdgeResetShape: "Reset neo & độ cong",
  topoUndo: "Hoàn tác",
  topoRedo: "Làm lại",
  topoAiButton: "AI",
  topoAiShareNotes: "Đọc Note",
  topoAiShareNotesHint: "Cho phép AI đọc ghi chú của máy (tự động che bí mật trước khi gửi).",
  topoAiNoDiagram: "Chưa có sơ đồ",
  topoAiProposalCreate: "Tạo sơ đồ mới",
  topoAiProposalUpdate: "Cập nhật sơ đồ",
  topoAiProposalApply: "Áp dụng",
  topoAiProposalReject: "Từ chối",
  topoAiProposalOps: "Chi tiết thao tác ({n})",
  topoAiPreviewBanner: "Đang xem trước đề xuất AI",
  topoAiStaleDiagram: "Sơ đồ đã chuyển — quay lại sơ đồ gốc hoặc từ chối đề xuất này.",
  topoAiNewBadge: "Mới",
  topoAiRemovedBadge: "Xoá",
  topoAiUpdatedBadge: "Sửa",
  topoAiWarnings: "Cảnh báo",
  topoAiTuiRestartHint: "Bạn vừa đổi phạm vi (Terminal ↔ Topology). Hãy bấm Restart để CLI tải lại bộ tool MCP mới.",
  topoAiScopeNotice: "Đọc kho máy local & ghi chú (đã che bí mật). Mọi thay đổi chỉ xem trước trên sơ đồ cho tới khi bạn bấm Áp dụng.",
  topoAiStarterBuildTitle: "Dựng sơ đồ từ kho máy",
  topoAiStarterBuildDesc: "Gom theo folder/tag + nối SSH Jump & Port Forward",
  topoAiStarterNotesTitle: "Đọc Note gợi ý kết nối",
  topoAiStarterNotesDesc: "Suy luận luồng dịch vụ từ ghi chú các máy",
  topoAiStarterFrontTitle: "Thêm LB / Firewall phía trước",
  topoAiStarterFrontDesc: "Chèn Internet, WAF hoặc Load Balancer",
  topoAiStarterLayoutTitle: "Sắp xếp lại cho gọn",
  topoAiStarterLayoutDesc: "Căn luồng trái → phải theo tầng",
  topoAiQuickBuild: "Dựng từ kho máy",
  topoAiQuickNotes: "Đọc Note",
  topoAiQuickFront: "Thêm LB",
  topoAiQuickLayout: "Sắp xếp lại",
  topoAiDiscoverTitle: "Quét kết nối thực tế",
  topoAiDiscoverDesc: "Chạy probe chỉ-đọc cố định (TCP listening, ESTABLISHED, IP interface, Docker) trên các máy đã chọn:",
  topoAiDiscoverProdWarn: "Danh sách chọn có máy PROD — chỉ chạy lệnh chỉ-đọc, bạn có thể bỏ tick trước khi quét.",
  topoAiDiscoverScan: "Quét {n} máy",
  topoAiDiscoverDeny: "Từ chối",
  topoFocusOnlyEdges: "Chỉ hiện cạnh focus",
  topoTabDiagrams: "Sơ đồ",
  topoTabPalette: "Thành phần",
  topoTabDetails: "Chi tiết",
  topoTabNote: "Ghi chú",
  topoGlobalSearch: "Tìm diagram, IP, tiến trình, port, domain, note, external...",
  topoFilterAll: "Tất cả",
  topoFilterExternal: "Có External",
  topoFilterCrossVps: "Xuyên VPS",
  topoFilterStagingTest: "Staging/Test",
  topoFilterHasNote: "Có Note",
  topoUncategorized: "Chưa phân loại",
  topoNoMatchingDiagrams: "Không có sơ đồ nào khớp bộ lọc.",
  topoSearchMatchPill: "{n} khớp",
  topoExportSvg: "Xuất SVG",
  topoExportPng: "Xuất PNG",
  topoImportBatchSuccess: "Đã nhập {n} sơ đồ",
  topoAddProcess: "Tiến trình",
  topoAddExternal: "External",
  topoExternalShortWarning: "External — chưa có thông tin",
  topoExternalDefaultWarning: "External — chưa có thông tin hạ tầng",
  topoExternalCalloutTitle: "Cảnh báo External",
  topoNodeKind: "Loại node",
  topoNodeRuntime: "Runtime",
  topoNodeRole: "Vai trò (role)",
  topoNodeEnv: "Môi trường (env)",
  topoHostLink: "Gắn máy chủ (hostId)",
  topoInheritedFromCluster: "từ cluster",
  topoPorts: "Ports",
  topoDomains: "Domains",
  topoSearchDomains: "Lọc domain...",
  topoInbound: "Inbound",
  topoOutbound: "Outbound",
  topoNoConnections: "Chưa có kết nối",
  topoMetadataNoSecret: "Không lưu secret",
  topoProtocol: "Giao thức",
  topoEvidence: "Bằng chứng (evidence)",
  topoGroupSubtitle: "Phụ đề cluster (CPU/RAM/OS/IP)",
  topoGroupKind: "Loại cluster",
  topoGroupBorder: "Kiểu viền",
  topoDiagramName: "Tên sơ đồ",
  topoCategory: "Nhóm (Category)",
  topoDescription: "Mô tả",
  topoNotePlaceholder: "Viết ghi chú Markdown cho đối tượng này...",
  topoDiagramNotePlaceholder: "Ghi chú tổng quan kiến trúc toàn sơ đồ (Markdown)...",
  topoNoteEmpty: "Chưa có ghi chú",
  topoNoteGitSyncHint: "Tự động lưu & đồng bộ qua Git sync",
  topoNodeNoteLabel: "Note trên node",
  topoHostNoteLabel: "Note của máy chủ",
  topoDiagramInspector: "Thông tin & Ghi chú sơ đồ",
  topoEdgeDragHandleHint: "Kéo chấm đầu/cuối quanh viền node để đổi neo hoặc node đích; kéo chấm giữa để uốn cong (double-click để reset).",
  topoBorderConnectHint: "Kéo từ viền node để nối mũi tên tự do",
};

const EN_STRINGS: AppI18nStrings = {
  navDashboard: "Dashboard",
  navHome: "Home",
  navBack: "Back",
  navForward: "Forward",
  navBackTo: "Back to {target}",
  navForwardTo: "Forward to {target}",
  navKeychain: "Keychain",
  navMachines: "Machines",
  navIdentities: "Identities",
  navSshKeys: "SSH Keys",
  navKnownHosts: "Known Hosts",
  navProxyProfiles: "Proxy Profiles",
  navPortForwarding: "Port Forwarding",
  navSnippets: "Snippets",
  navDocker: "Docker",
  navSftp: "SFTP Browser",
  navTerminal: "Terminal",
  machineTabMonitor: "Monitor",
  machineTabDocker: "Docker",
  machineTabSecurity: "Security",
  machineTabPackages: "Packages",
  dockerTabContainers: "Containers",
  dockerTabCompose: "Compose",
  dockerTabImages: "Images",
  dockerTabVolumes: "Volumes",
  dockerTabNetworks: "Networks",
  dockerEngineLabel: "Docker Engine",
  dockerStatusRunning: "Running",
  dockerStatusStopped: "Stopped",
  dockerStatusPaused: "Paused",
  dockerRefresh: "Refresh",
  dockerAutoRefreshOff: "Auto: Off",
  dockerAutoRefreshLabel: "Auto-refresh",
  dockerLoading: "Querying Docker engine on host...",
  dockerNotInstalledTitle: "Docker is not installed on this host",
  dockerNotInstalledDesc:
    "Install Docker from the Packages tab to manage containers, compose stacks, images, and volumes here.",
  dockerInstallInPackages: "Install Docker in Packages →",
  dockerDaemonDownTitle: "Docker daemon is unavailable",
  dockerDaemonDownDesc:
    "Docker CLI was found, but the daemon is not running or this user lacks permission to access docker.sock.",
  dockerRetry: "Retry",
  dockerManageLink: "Manage Docker →",
  dockerSearchContainers: "Search name, image, port, compose stack...",
  dockerSearchCompose: "Search compose stacks or config path...",
  dockerSearchImages: "Search repository, tag, or ID...",
  dockerSearchVolumes: "Search volume name, driver, mountpoint...",
  dockerSearchNetworks: "Search network name or driver...",
  dockerFilterAll: "All",
  dockerGroupCompose: "Group by Compose",
  dockerStandaloneGroup: "Standalone",
  dockerViewTable: "Table",
  dockerViewCards: "Cards",
  dockerClearFilter: "Clear stack filter",
  dockerNoContainers: "No matching containers.",
  dockerNoCompose: "No Compose stacks detected.",
  dockerNoImages: "No matching images.",
  dockerNoVolumes: "No matching volumes.",
  dockerNoNetworks: "No matching networks.",
  dockerColName: "Container",
  dockerColImage: "Image",
  dockerColPorts: "Ports",
  dockerColResources: "CPU / RAM",
  dockerColActions: "Actions",
  dockerColStatus: "Status",
  dockerColContainers: "Containers",
  dockerColConfigFiles: "Config Files",
  dockerColId: "ID",
  dockerColSize: "Size",
  dockerColCreated: "Created",
  dockerColUsage: "Usage",
  dockerColDriver: "Driver",
  dockerColMountpoint: "Mountpoint",
  dockerColScope: "Scope",
  dockerActionStart: "Start",
  dockerActionStop: "Stop",
  dockerActionRestart: "Restart",
  dockerActionLogs: "Logs",
  dockerActionShell: "Shell",
  dockerActionInspect: "Inspect",
  dockerActionRemove: "Remove",
  dockerActionViewContainers: "View containers",
  dockerImageInUse: "In use",
  dockerImageUnused: "Unused",
  dockerPruneImages: "Prune unused images",
  dockerPruneVolumes: "Prune unused volumes",
  dockerNetworkSystem: "System",
  dockerCopySuccess: "Copied",
  dockerConfirmCancel: "Cancel",
  dockerConfirmAction: "Confirm",
  dockerConfirmRemoveContainerTitle: "Remove container?",
  dockerConfirmRemoveContainerBody:
    "Container \"{name}\" will be force-stopped (if running) and permanently removed (docker rm -f).",
  dockerConfirmRemoveImageTitle: "Remove image?",
  dockerConfirmRemoveImageBody:
    "Image \"{name}\" will be force-removed (docker image rm -f).",
  dockerConfirmRemoveVolumeTitle: "Remove volume?",
  dockerConfirmRemoveVolumeBody:
    "Data stored inside volume \"{name}\" may be permanently lost.",
  dockerConfirmRemoveNetworkTitle: "Remove network?",
  dockerConfirmRemoveNetworkBody:
    "Network \"{name}\" will be removed from the Docker Engine.",
  dockerConfirmPruneImagesTitle: "Prune unused images?",
  dockerConfirmPruneImagesBody:
    "Running docker image prune -f will remove all dangling images not referenced by any tag or container.",
  dockerConfirmPruneVolumesTitle: "Prune unused volumes?",
  dockerConfirmPruneVolumesBody:
    "Running docker volume prune -f will permanently delete all volumes not attached to any container.",
  dockerInspectTabOverview: "Overview & Ports",
  dockerInspectTabEnvMounts: "Env & Mounts",
  dockerInspectTabNetworks: "Networks",
  dockerInspectLoading: "Loading container inspection details...",
  dockerInspectError: "Failed to inspect container",
  dockerInspectFullId: "Container ID",
  dockerInspectImage: "Image",
  dockerInspectCreated: "Created",
  dockerInspectRestartPolicy: "Restart Policy",
  dockerInspectHealth: "Health",
  dockerInspectWorkingDir: "Working Dir",
  dockerInspectEntrypoint: "Entrypoint",
  dockerInspectCmd: "Command",
  dockerInspectPorts: "Port Mappings",
  dockerInspectNoPorts: "No ports exposed or published.",
  dockerInspectEnv: "Environment Variables",
  dockerInspectEnvFilter: "Filter environment variables...",
  dockerInspectNoEnv: "No matching environment variables.",
  dockerInspectReveal: "Reveal value",
  dockerInspectHide: "Hide value",
  dockerInspectMounts: "Mounts & Volumes",
  dockerInspectNoMounts: "No mounts or volumes attached.",
  dockerInspectNoNetworks: "No networks attached.",
  dockerInspectIp: "IPv4",
  dockerInspectGateway: "Gateway",
  dockerInspectMac: "MAC",
  dockerInspectAliases: "Aliases",
  dockerInspectUnpublished: "Exposed only (unpublished)",
  secSudoCardTitle: "Administrator access (sudo) needed",
  secSudoCardBody:
    "Enter the login password for {user} on this server to view and edit security settings. Kept in memory for this session only and never saved.",
  secCardSshTitle: "SSH Login",
  secCardFirewallTitle: "Firewall",
  secCardAccessTitle: "Users & Keys",
  secStatusSafe: "Protected",
  secStatusNeedsReview: "Needs review",
  secStatusPasswordOn: "Password login on",
  secStatusFwOn: "Active",
  secStatusFwOff: "Inactive",
  secStatusFwNone: "Not installed",
  secStatusReadOnly: "Read only",
  secCardSshSummary: (port, rootLabel) => `Port ${port} · Root: ${rootLabel}`,
  secCardFwSummary: (exposed, rules) => `${exposed} exposed · ${rules} rules`,
  secCardUsersSummary: (users, keys) => `${users} users · ${keys} SSH keys`,
  secLoadingSummary: "Loading…",
  vpsSshPasswordHint: "Recommended off once SSH key login works.",
  vpsSshAdvancedTitle: "Advanced options",
  vpsSshAdvancedHint: "User allow/deny lists, retry limits, and keep-alive",
  vpsSshSimpleSteps: ["Back up & apply config", "Verify with a new connection", "Complete"],
  vpsFwQuickOnlyMyIp: "Only my IP",
  vpsFwQuickBlock: "Block",
  vpsFwQuickAllow: "Allow",
  vpsFwCurrentSshPort: "Active SSH port",
  vpsFwPresetLabel: "Quick presets",
  vpsFwPresetCustom: "Custom",
  vpsFwSourceAnywhere: "Anywhere",
  vpsFwAddRuleBtn: "Add rule",
  vpsUsersCurrentSession: "Current user",
  vpsUsersKeysCount: (n) => `${n} ${n === 1 ? "key" : "keys"}`,
  vpsUsersPermissionsTitle: "Permissions & status",
  vpsUsersCreateBtn: "New user",
  instFilterAll: "All",
  instFilterRecommended: "Recommended",
  instFilterInstalled: "Installed",
  instFilterAttention: "Needs attention",
  instManagersLabel: "Managers:",
  instInstallMgrShort: (m) => `+ Install ${m}`,
  instInstallWithMgr: (m) => `Install (+ ${m})`,
  instStarterPack: (n) => `Starter pack (${n})`,
  instShowLog: "Show log",
  instHideLog: "Hide log",
  instSearchAllPlaceholder: "Search apps or packages…",
  instEmptyMatch: "No matching packages found.",
  instSearchRemoteTitle: (m) => `From ${m}`,
  navSettings: "Settings",
  sidebarCollapse: "Collapse sidebar",
  sidebarExpand: "Expand sidebar",
  quickConnectBtn: "Quick Connect & Actions",
  newLocalShell: "New Local Shell",

  cmdPalettePlaceholder:
    "Search hosts, type user@host:port to quick connect, run snippets, or toggle tunnels...",
  cmdPaletteNoResults: "No matching results found.",
  cmdPaletteSectionQuickConnect: "Quick Connect",
  cmdPaletteSectionHosts: "SSH Machines & SFTP",
  cmdPaletteSectionSnippets: "Quick Snippets",
  cmdPaletteSectionPortForward: "Port Forwarding Rules",
  cmdPaletteSectionQuickActions: "System Actions",
  cmdActionOpenSsh: "Connect SSH",
  cmdActionOpenSftp: "Open SFTP",
  cmdActionRunSnippet: "Insert into Terminal",
  cmdActionToggleTunnel: "Toggle Tunnel",
  cmdActionQuickConnect: "Quick Connect",
  cmdActionSaveAndConnect: "Save & Connect",
  cmdPaletteNavHint: "↑/↓ Navigate · Enter Run · ⇧Enter Open SFTP · Esc Close",
  cmdPaletteRecent: "Recent",
  cmdTunnelStart: "Start Tunnel",
  cmdTunnelStop: "Running (Stop)",

  termSearchPlaceholder: "Find in terminal (Enter / Shift+Enter)...",
  termSearchCaseSensitive: "Case Sensitive (Aa)",
  termSearchWholeWord: "Whole Word (\\b)",
  termSearchRegex: "Regular Expression (.*)",
  termSearchInvalidRegex: "Invalid regex",
  termSaveQuickHost: "Save Host",
  termQuickHostSaved: "Saved to Hosts",
  termBroadcastLabel: "Multi-Exec",
  termBroadcastActive: "Broadcasting input to all panes",
  termSnippetsDrawer: "Quick Snippets",
  termRunSnippetHere: "Run in Active Pane",
  termFillVariablesTitle: "Fill Snippet Variables",
  termFillVariablesDesc: "Enter values for dynamic variables before running",
  termFillVariablesPlaceholder: "Enter value for",
  snippetVarHint: "Supports variables: {{name}} or default values {{port:8080}}",
  termRunBtn: "Execute",
  termCancelBtn: "Cancel",
  termSessionLogStart: "Record Session",
  termSessionLogStop: "Recording (REC)",
  termSessionLogExport: "Export .log",
  termSessionLogSaved: "Session log saved to disk",
  termSplitVertical: "Split Vertical",
  termSplitHorizontal: "Split Horizontal",
  termReconnect: "Reconnect",
  termClosePane: "Close Pane",

  exportKeyToHostBtn: "Export to Host (1-Click)",
  exportKeyModalTitle: "Export Public Key to Host (ssh-copy-id)",
  exportKeyModalSubtitle:
    "Automatically append public key to ~/.ssh/authorized_keys with 600 permissions and link this key to the host.",
  exportKeySuccess: "Public key exported and linked to host!",
  knownHostsTitle: "Known Hosts Manager (Host Key Fingerprints)",
  knownHostsSubtitle:
    "Inspect and manage trusted SHA-256 host key fingerprints to prevent MITM attacks.",
  knownHostsEmpty: "No trusted host keys recorded in ~/.ssh/known_hosts yet.",
  knownHostsDelete: "Remove Key",
  knownHostsClearAll: "Clear All",
  hostAgentForwarding: "SSH Agent Forwarding (-A)",
  hostAgentForwardingDesc:
    "Allow remote server commands to use your local SSH keys (e.g. git pull/push).",
  hostStartupCommand: "Startup Command / Snippet",
  hostStartupCommandPlaceholder: "e.g. tmux attach -t main || tmux new -s main",
  hostEnvVars: "Custom Environment Variables (ENV)",
  hostEnvVarsPlaceholder: "e.g. APP_ENV=production\nTZ=Asia/Ho_Chi_Minh",

  sftpLocalSystem: "Local System",
  sftpSelectRemoteHost: "Select SSH Machine...",
  sftpUpload: "Upload",
  sftpDownload: "Download",
  sftpFastSyncTag: "FAST SYNC",
  sftpChunkStreamTag: "CHUNK STREAM",
  sftpFastSyncActiveDesc: "High-speed delta / compressed stream enabled",
  sftpChunkStreamActiveDesc: "Zero-RAM-bloat 64KB chunked streaming",
  sftpTransferProgress: "Transferring data...",
  sftpTransferCompleted: "Transfer complete",
  sftpNewFolder: "New Folder",
  sftpNewFile: "New File",
  sftpRefresh: "Refresh",
  sftpToggleHidden: "Toggle Hidden Files",
  sftpSelectedCount: (n) => `${n} selected`,
  sftpDropToUpload: "Drop files here to upload to Remote",
  sftpDropToDownload: "Drop files here to download to Local",
  sftpEditorFind: "Find...",
  sftpEditorReplace: "Replace...",
  sftpEditorReplaceAll: "All",
  sftpEditorUnsavedTitle: "You have unsaved changes. Close editor?",
  sftpEditorDiscard: "Discard",
  sftpEditorKeepEditing: "Keep Editing",
  sftpEditorSaveAndClose: "Save & Close",
  sftpEditorSave: "Save",
  sftpClearSelection: "Clear",
  sftpEditorLines: "lines",
  sftpEditorChars: "chars",
  sftpEditorSaving: "Saving...",
  sftpEditorNewFileTitle: "New File",
  sftpEditorFileNameLabel: "File Name *",
  batchSelectMachines: "Select Target Machines",
  batchOrGroups: "Or Entire Machine Groups",
  batchRunNow: "Run Now",

  settingsLanguageLabel: "Interface Language (Ngôn ngữ)",
  settingsLanguageDesc: "Switch UI display language between Tiếng Việt and English",
  themeToggleToLight: "Switch to Light Mode",
  themeToggleToDark: "Switch to Dark Mode",
  settingsAppearanceModeTitle: "App Appearance Mode",
  settingsAppearanceModeDesc:
    "Choose Dark, Light, or System mode for the app interface (does not change Terminal colors)",
  settingsThemeModeDark: "Dark",
  settingsThemeModeLight: "Light",
  settingsThemeModeSystem: "System",
  settingsSurfaceThemeTitle: "Application Surface Theme",
  settingsSurfaceThemeDesc:
    "Controls the application window, sidebar, cards, and modals independently of the SSH/Local terminal canvas.",
  settingsAccentColorTitle: "Interface Accent Color",
  settingsAccentColorLabel: "Primary Highlight & Telemetry Accent",
  settingsAccentColorDesc:
    "Applied to active navigation pills, switches, and primary action buttons",
  headerToolsBtn: "Tools",
  headerToolsPanelsGroup: "Panels & Drawers",
  headerToolsHostGroup: "Session Actions",
  headerToolsMonitor: "System Monitor",
  headerToolsSftp: "SFTP File Manager",
  headerToolsBroadcast: "Broadcast Input",
  headerToolsBroadcastOff: "Off",
  headerToolsBroadcastTab: "Tab",
  headerToolsBroadcastAll: "All",
  paneMoreActions: "More Actions",
  paneExtraKeys: "Touch Extra Keys",
  settingsFastSyncLabel: "Auto-enable Fast Sync on File Transfers",
  settingsFastSyncDesc:
    "Automatically use rsync delta or compressed streaming with FAST SYNC badge",
  settingsClipboardTitle: "Clipboard",
  settingsCopyOnSelectLabel: "Copy on Select",
  settingsCopyOnSelectDesc: "Automatically copy highlighted terminal text to the clipboard",
  settingsLocalShellLabel: "Local Terminal Shell",
  settingsLocalShellDesc: "Applies to local tabs opened after the change",
  settingsLocalShellAuto: "System default",
  settingsTmuxTitle: "Tmux",
  settingsTmuxSshLabel: "Auto-attach tmux on SSH",
  settingsTmuxSshDesc:
    "Attach or create 'ssh-box' session on remote hosts (falls back if tmux is missing)",
  settingsTmuxLocalLabel: "Auto-attach tmux on Local Terminal",
  settingsTmuxLocalDesc:
    "Attach or create 'ssh-box' session in local shells (falls back if tmux is missing)",

  updateInstalling: "Updating...",
  updateDownloading: "Downloading v{v}...",
  updateDownloadingPct: "Downloading v{v} ({p}%)",
  updateReadyRestart: "v{v} ready · Restart",
  updateReadyTooltip:
    "Will apply automatically on next launch, or click to restart now.",
  updateRestartConfirm:
    "Restart SSH Box to apply the update? Open SSH sessions will be closed.",
  changelogWhatsNewTitle: "What's New",
  changelogHistoryTitle: "Changelog",
  changelogAutoUpdatedBadge: "Updated automatically",
  changelogCurrentBadge: "Current",
  changelogRemoteNotesHint: "Release notes",
  changelogShowAll: "View all versions",
  changelogShowLatest: "Show latest update only",
  changelogGotIt: "Got it",
  changelogClose: "Close",
  changelogViewBtn: "View Changelog",
  changelogEmpty: "No release notes available for this version.",
  vpsCommonApply: "Apply",
  vpsCommonDiscard: "Discard",
  vpsCommonPreviewApply: "Preview & apply",
  vpsCommonPreviewTitle: "Review changes",
  vpsCommonPendingChanges: "{n} unapplied changes",
  vpsCommonRollbackNow: "Roll back now",
  vpsCommonConfirm: "Confirm",
  vpsCommonCancel: "Cancel",
  vpsCommonReload: "Reload",
  vpsCommonFix: "Fix",
  vpsCommonPass: "OK",
  vpsCommonFail: "Needs attention",
  vpsCommonLoading: "Loading…",
  vpsCommonReadOnly: "Read only",
  vpsErrSudoRequired: "A sudo password is needed for this.",
  vpsErrSudoDenied: "The sudo password is incorrect.",
  vpsErrLockoutBlocked: "Blocked so you don't lock yourself out:",
  vpsErrCommandFailed: "The command failed on the server:",
  vpsErrVerifyFailed: "A new connection could not be opened, so the change was rolled back:",
  vpsErrUnsupported: "Not supported on this server:",
  vpsCommandReasons: {
    no_answer: "The server did not answer within 120 seconds. If an SSH settings change was being applied, it rolls back by itself within 60 seconds.",
  },
  vpsLockoutReasons: {
    both_auth_off: "Password and SSH key login cannot both be turned off.",
    no_sessions: "MaxSessions 0 refuses every session, including the app's.",
    password_in_use:
      "The app signs in with a password. Switch this host to SSH key login before turning passwords off.",
    pubkey_in_use: "The app signs in with an SSH key, so key login cannot be turned off.",
    root_in_use: "The app signs in as root. Use another user with sudo before blocking root.",
    root_password_in_use: "The app signs in as root with a password. Switch to an SSH key first.",
    allow_users_excludes_me: "The new AllowUsers list leaves out the user the app signs in as.",
    deny_users_matches_me: "The new DenyUsers list blocks the user the app signs in as.",
    only_ssh_rule: "This is the only rule that lets the app reach the SSH port.",
    closes_ssh_for_everyone: "This rule closes the SSH port for everyone, including the app.",
    source_includes_me: "This rule's source includes the IP the app connects from.",
    login_user: "This is the user the app signs in as.",
    last_sudo_user: "This is the last user with sudo.",
    key_in_use: "This is the SSH key the app signs in with.",
    windows_block_covers_me:
      "A rule blocks your own SSH connection. Turning the firewall on now would cut you off, so the app will not do it.",
    windows_inbound_allows_off:
      "The firewall is set to block all incoming connections, even allowed apps. Turning it on now would cut SSH, so the app will not do it.",
    windows_local_rules_off:
      "Group Policy ignores every firewall rule set on this machine (AllowLocalFirewallRules), including the SSH rule the app would add. Turning the firewall on now would cut SSH, so the app will not do it.",
  },
  vpsUnsupportedReasons: {
    linux_only: "Server Config is not available for the local machine",
    unsupported_os: "This machine's operating system is not supported",
    windows_not_admin: "This account is not an administrator, so settings are read only.",
    windows_no_sshd: "The OpenSSH Server service (sshd) is not running, so settings are read only.",
    windows_ssh_read_only: "On Windows, SSH settings are read only for now.",
    windows_no_scheduled_tasks: "This machine lacks the ScheduledTasks module, so SSH settings are read only.",
    windows_openssh_old: "OpenSSH on this machine is older than 8.7, so SSH settings are read only.",
    macos_no_dropin: "This macOS version has no sshd_config.d folder, so settings are read only.",
    read_only_os: "On this operating system, this section is read only.",
    hidden_setting: "This setting cannot be changed on this operating system.",
    windows_rule_not_managed: "Only rules created by SSH Box can be deleted.",
    no_ssh_connection: "Could not read the SSH connection details ($SSH_CONNECTION) on the server.",
    no_systemd: "This server does not use systemd, so settings are read only.",
    firewall_read_only: "This firewall is read only. Install ufw to edit rules.",
    windows_port_required: "On Windows, a rule needs a specific port.",
    windows_action_unsupported: "Windows Firewall does not support this action.",
    set_in_main_file:
      "Port, AllowUsers or DenyUsers is set in /etc/ssh/sshd_config. Remove that line from the main file and try again, or the old value stays in effect.",
    multiple_ports: "SSH listens on more than one port. Keep a single port before changing it here.",
  },
  vpsShellSelectHost: "Select host",
  vpsShellNoHosts: "No hosts yet. Add one under Machines.",
  vpsShellProbing: "Checking the server…",
  vpsTabSsh: "SSH",
  vpsTabFirewall: "Firewall",
  vpsTabAccess: "Users & Keys",
  vpsTabInstaller: "Tools",
  vpsErrTimeout: "The server took too long and the task was stopped:",
  instTabMissing: "Not installed",
  instTabInstalled: "Installed",
  instTabAttention: "Needs attention",
  instCat: { managers: "Package managers", security: "Security", apps: "Run apps", ai: "AI", network: "Network", utils: "Utilities" },
  instMgrDesc: {
    apt: "Built-in package installer on Ubuntu and Debian.",
    dnf: "Built-in package installer on Fedora, RHEL and Rocky.",
    snap: "Canonical's app store; one package runs on many Linux distros.",
    npm: "Installs JavaScript libraries and tools; ships with Node.js.",
    brew: "Homebrew: the most popular command-line package installer on macOS.",
    winget: "The official Windows app installer.",
  },
  instRecommended: "recommended",
  instInstall: "Install",
  instBrewAdminNote: "Installing Homebrew needs admin rights; if it fails, run the official install command in Terminal",
  instUninstall: "Remove",
  instEnable: "Enable",
  instInstallSelected: (n) => `Install ${n} selected`,
  instNeedsManager: (m) => `Install ${m} first`,
  instUninstallConfirm: (name, m) => `Remove ${name} using ${m}?`,
  instExternal: "Installed (outside a package manager)",
  instNotRunning: "Installed · not enabled",
  instSearchPlaceholder: "Search packages in …",
  instSearchSkipped: (list) => `Skipped (no package manager): ${list}`,
  instStatus: { waiting: "Waiting", running: "Running", done: "Done", failed: "Failed" },
  instWindowsPopupNote: "Windows may show an administrator prompt; approve it on the server.",
  instRefresh: "Refresh package lists",
  instWingetManual: "winget cannot be installed remotely. Install \"App Installer\" from the Microsoft Store on the server, then rescan.",
  vpsPrivRoot: "Root",
  vpsPrivSudoNoPassword: "Sudo, no password",
  vpsPrivSudoPassword: "Sudo unlocked",
  vpsPrivAdmin: "Administrator",
  vpsPrivNone: "No sudo yet",
  vpsPrivStandard: "Standard account",
  vpsSudoTitle: "Sudo password",
  vpsSudoLocalLabel: "This machine",
  vpsSudoHint: "Kept in memory for this session only, never saved.",
  vpsSudoOpen: "Enter sudo password",
  vpsSudoUnlock: "Unlock",
  vpsSshStatusTitle: "Status",
  vpsSshCheckPassword: "Password login is off",
  vpsSshCheckRoot: "Root cannot sign in with a password",
  vpsSshCheckMaxAuth: "Login attempts are limited (4 or fewer)",
  vpsSshGroupLogin: "Login",
  vpsSshGroupWho: "Who can sign in",
  vpsSshGroupLimits: "Session limits",
  vpsSshPort: "SSH port",
  vpsSshPortHint: "The new port is tested with a new connection before the app saves it.",
  vpsSshPassword: "Password login",
  vpsSshPubkey: "SSH key login",
  vpsSshRoot: "Root login",
  vpsSshRootYes: "Allowed",
  vpsSshRootKeyOnly: "SSH key only",
  vpsSshRootForced: "Forced commands only",
  vpsSshRootNo: "Not allowed",
  vpsSshAllowUsers: "Only these users",
  vpsSshDenyUsers: "Block these users",
  vpsSshUsersHint: "Separate with spaces. Leave empty for no limit.",
  vpsSshMaxAuthTries: "Max login attempts",
  vpsSshMaxSessions: "Max sessions per connection",
  vpsSshLoginGrace: "Login grace time (seconds)",
  vpsSshAliveInterval: "Keep-alive every (seconds, 0 = off)",
  vpsSshAliveCount: "Missed keep-alives before disconnect",
  vpsSshWriteDropIn: "Changes are written to /etc/ssh/sshd_config.d/00-sshbox.conf",
  vpsSshWriteMain: "Changes are written to /etc/ssh/sshd_config",
  vpsSshWriteWindows: "Changes are written to C:\\ProgramData\\ssh\\sshd_config",
  vpsSshPending: "A previous change is still waiting to be verified or rolled back.",
  vpsSshProgressTitle: "Applying SSH changes",
  vpsSshRollbackIn: "Rolls back in {s}s unless verified",
  vpsSshDone: "Applied and verified with a new connection.",
  vpsSshPortSaved: "The app saved the new port {p} for this host.",
  vpsSshRolledBack: "Rolled back to the previous configuration.",
  vpsSshClose: "Close",
  vpsSshInvalid: "Some values are invalid.",
  vpsSshSteps: ["Check lockout guard", "Back up", "Write config", "Check syntax (sshd -t)", "Arm 60-second rollback", "Reload SSH", "Check port", "Test a new connection", "Keep the change"],
  vpsFwStatusTitle: "Status",
  vpsFwEnabled: "Firewall on",
  vpsFwEngine: "Firewall tool",
  vpsFwIpv6Off: "IPv6 traffic is not filtered. Set IPV6=yes in /etc/default/ufw to filter it.",
  vpsFwNoEngine: "No firewall is installed on this server. Install ufw to use this section.",
  vpsFwPortsTitle: "Open ports",
  vpsFwNoPorts: "No ports are listening.",
  vpsFwRulesTitle: "Rules",
  vpsFwNoRules: "No rules yet.",
  vpsFwUnnamedRule: "Windows rule (name not readable)",
  vpsFwFrom: "from {s}",
  vpsFwAnywhere: "anywhere",
  vpsFwAllPorts: "all ports",
  vpsFwDelete: "Delete",
  vpsFwDeleteConfirm: "Delete rule",
  vpsFwAddTitle: "Add a rule",
  vpsFwAction: "Action",
  vpsFwSource: "Source (IP or range, empty = anywhere)",
  vpsFwMyIp: "My IP",
  vpsFwPort: "Port (empty = all ports)",
  vpsFwPortOnly: "Port",
  vpsFwProto: "Protocol",
  vpsFwAny: "Any",
  vpsFwAdd: "Add",
  vpsFwOn: "on",
  vpsFwOff: "off",
  vpsFwExposure: { exposed: "Public", restricted: "Limited to some IPs", blocked: "Blocked", loopback: "Local only", unknown: "Unknown" },
  vpsFwActions: { allow: "Allow", limit: "Allow, rate-limited", deny: "Deny", reject: "Reject" },
  vpsUsersCreateTitle: "Create a user",
  vpsUsersName: "Username",
  vpsUsersInvalidName: "Use lowercase letters, digits, _ and -, starting with a letter.",
  vpsUsersSudo: "Sudo access",
  vpsUsersPassword: "The user's password (asked by sudo)",
  vpsUsersCreate: "Create",
  vpsUsersLocked: "Locked",
  vpsUsersLock: "Lock login",
  vpsUsersLockHint: "Blocks both password and SSH key login.",
  vpsUsersLockConfirm: "Lock this user",
  vpsUsersUnlock: "Unlock",
  vpsUsersKeysTitle: "Authorized SSH keys",
  vpsUsersNoKeys: "No keys yet.",
  vpsUsersKeysFileUnknown: "The keys file of this account cannot be determined: sshd_config has a Match block the app cannot evaluate, or the file could not be read.",
  vpsUsersRevoke: "Revoke",
  vpsUsersRevokeConfirm: "Revoke key",
  vpsUsersKeyInUse: "Used by this app",
  vpsUsersGrant: "Grant a key from ssh-box",
  vpsUsersGrantBtn: "Grant",
  vpsUsersNoLocalKeys: "ssh-box has no saved keys.",
  vpsUsersRootReadOnly: "The root account is read only here.",
  vpsUsersSudoModes: { none: "No sudo", noPassword: "Sudo without password", withPassword: "Sudo with password" },
  workspacesBtn: "Terminal Layouts",
  workspacesTitle: "Terminal Layouts",
  workspaceSaveCurrent: "Save current tabs & splits",
  workspaceNamePlaceholder: "e.g. Prod Ops, Debug API...",
  workspaceSaveBtn: "Save",
  workspaceEmpty: "No terminal layouts saved yet.",
  workspaceLaunch: "Open",
  workspaceTabsPanes: "{tabs} tabs · {panes} panes",
  workspaceSkippedNotice: "Skipped {n} pane(s) because their host no longer exists or is unsupported.",
  cmdPaletteSectionWorkspaces: "Saved Terminal Layouts",
  pfAutoReconnect: "Auto-reconnect",
  pfAutoReconnectLabel: "Auto-reconnect if SSH connection drops",
  pfCheckHealth: "Check health",
  pfCheckAll: "Check Health",
  pfHealthy: "Healthy",
  pfReconnecting: "Reconnecting",
  pfDown: "Down",
  pfDegraded: "Degraded",
  pfUnknown: "Unknown",
  pfLatencyMs: "{ms}ms",
  dockerLogsLive: "LIVE",
  dockerLogsPaused: "PAUSED",
  dockerLogsStopped: "STOPPED",
  dockerLogsFollow: "Follow (-f)",
  dockerLogsTimestamps: "Timestamps (-t)",
  dockerLogsPause: "Pause",
  dockerLogsResume: "Resume",
  dockerLogsAutoScroll: "Auto-scroll",
  dockerLogsJumpBottom: "Jump to bottom",
  dockerLogsWrap: "Wrap",
  aiTitle: "AI Assistant",
  aiAskBtn: "Ask AI",
  aiDiagnoseDockerBtn: "Diagnose with AI",
  aiOptInTitle: "AI Assistant",
  aiOptInDesc:
    "Enable AI Assistant in Settings to explain errors, inspect Docker logs, and suggest commands for your server.",
  aiOpenSettings: "Open AI Settings",
  aiRescan: "Rescan",
  aiRestart: "Restart session",
  aiRuntimeUnavailable: "Tool not found on this computer.",
  aiContextSharing: "Sharing context",
  aiContextPaused: "Context sharing paused",
  aiPolicySuggestOnly: "Suggest only",
  aiPolicyAskAll: "Ask before running",
  aiPolicyAutoReadOnly: "Auto-run read-only",
  aiRiskSafe: "Safe read",
  aiRiskMutate: "Mutate",
  aiRiskHigh: "High risk",
  aiApprovalTitle: "SSH Command Approval Required",
  aiApproveRun: "Run",
  aiApproveInsert: "Insert into Terminal",
  aiApproveDeny: "Deny",
  aiCommandStagedToast: "Staged command in terminal (Enter not pressed)",
  aiTosNote:
    "Use an AI API, local Ollama, or an AI tool installed on your computer.",
  aiAuditEmpty: "No commands executed yet.",
  aiModeSidebar: "Chat",
  aiModeTui: "Terminal",
  aiBackendLlm: "API Key / Ollama",
  aiBackendAcp: "AI Tool",
  aiPlaceholder: "Ask about terminal errors, Docker logs, or SSH commands… (Enter to send)",
  aiSend: "Send",
  aiStop: "Stop",
  aiClearChat: "Clear chat",
  aiCopyBtn: "Copy",
  aiCopiedBtn: "Copied",
  aiInsertBtn: "Insert",
  aiExplainBtn: "Explain",
  aiKeychainSaved: "Saved",
  aiSaveKeyBtn: "Save",
  aiRemoveKeyBtn: "Remove",
  aiQuickTail: "Read terminal",
  aiQuickDiag: "Check server",
  aiQuickDocker: "Docker logs",
  aiQuickVpsAudit: "VPS Security Audit",
  aiFileEditTitle: "Proposed file edit",
  aiFileEditNew: "NEW FILE",
  aiFileEditApply: "Apply (with backup)",
  aiFileEditDeny: "Deny",
  aiFileEditTruncated: "Diff truncated for preview.",
  aiBackupApplied: "Saved with backup",
  aiRollback: "Rollback",
  aiRollbackDone: "File restored from backup.",
  aiRollbackFailed: "Rollback failed",
  aiThoughtLabel: "Thinking",
  aiCommandOutputLabel: "Command output",
  aiRunningLabel: "Running…",
  dockerLogsSearchPlaceholder: "Filter logs...",
  dockerLogsClear: "Clear",
  dockerLogsCopy: "Copy",
  dockerLogsCopied: "Copied",
  dockerLogsDownload: "Download .log",
  dockerLogsNewLines: "+{n} new lines",
  foldersAllMachines: "All Machines",
  foldersTitle: "Folders",
  foldersNew: "New Folder",
  foldersNewSubfolder: "New Subfolder",
  foldersRename: "Rename",
  foldersDelete: "Delete",
  foldersDeleteConfirm: "Delete folder '{name}'? Machines inside will move to the parent folder.",
  foldersParent: "Parent Folder",
  foldersRoot: "Root",
  bulkSelect: "Select",
  bulkDone: "Done",
  bulkSelectedCount: "{n} selected",
  bulkSelectAll: "Select All ({n})",
  bulkClear: "Clear",
  bulkMoveFolder: "Move Folder",
  bulkEdit: "Bulk Edit",
  bulkConnect: "Connect",
  bulkDelete: "Delete",
  bulkDeleteConfirm: "Delete {n} selected custom machine(s)?",
  bulkKeepUnchanged: "— Keep unchanged —",
  bulkAddTags: "Add tags",
  bulkRemoveTags: "Remove tags",
  bulkApply: "Apply Changes",
  bulkSkipSshConfigNote: "Hosts from ~/.ssh/config will be skipped on delete.",
  bulkEnable: "Enable",
  bulkDisable: "Disable",
  bulkNoneClear: "(Clear)",
  bulkTagsHint: "Select tags to add or remove across selected machines.",
  bulkTitle: "Bulk Edit ({n} machines)",
  workspaceEmptyHint: "Open SSH tabs or split panes, then return here to save your layout.",
  workspaceUpdateCurrent: "Update with current layout",
  workspaceSavedToast: "Saved terminal layout \"{name}\"",
  wsSwitcherTitle: "Workspaces",
  wsPersonalName: "Personal",
  wsBadgeLocal: "Local",
  wsBadgeGit: "Git",
  wsBadgeFolder: "Folder",
  wsBadgeReadOnly: "RO",
  wsComingSoon: "Coming soon",
  wsMobileSyncTitle: "Mobile Sync",
  wsMobileSyncHint: "Git API sync for iOS/Android is coming in Milestone 2.",
  wsNewWorkspaceBtn: "New Workspace",
  wsNewWorkspaceNamePlaceholder: "e.g. Team Prod, EU Infra...",
  wsNewWorkspaceRemarkPlaceholder: "Short remark (optional)",
  wsCreateBtn: "Create",
  wsDeleteBtn: "Delete workspace",
  wsDeleteConfirm: "Delete workspace \"{name}\" and its local bindings?",
  wsLocalDefaultAuthTitle: "Local Default Auth (this device only)",
  wsDefaultSshUserLabel: "Default SSH User",
  wsDefaultSshUserPlaceholder: "e.g. ubuntu, deploy...",
  wsDefaultIdentityLabel: "Default Identity",
  wsDefaultSshKeyLabel: "Default SSH Key",
  wsDefaultAuthNone: "Unset (fallback / prompt on connect)",
  wsDefaultAuthSaveBtn: "Save Local Auth",
  wsDefaultAuthSavedToast: "Saved Local Default Auth for \"{name}\"",
  wsSyncNowBtn: "Sync Now",
  wsSyncReadOnlyLabel: "Read-Only",
  wsAllWorkspacesSearchBadge: "Workspace",
  wsConflictTitle: "Sync Conflicts",
  wsSecretGuardTitle: "Sensitive Data Detected",
  wsConfigCreateTitle: "Create / Join Workspace",
  wsConfigEditTitle: "Configure Workspace",
  wsNameLabel: "Workspace Name",
  wsRemarkLabel: "Remark",
  wsSyncChannelLabel: "Sync Channel",
  wsFolderPathLabel: "Shared Folder (Dropbox / iCloud / Drive / OneDrive / SMB)",
  wsFolderBrowseBtn: "Browse",
  wsAutoSyncLaunchLabel: "Auto-sync on launch",
  wsTestConnectionBtn: "Test Connection",
  wsTestingConnection: "Testing...",
  wsGitPhase3Hint: "Git Repo Transport (SSH / SSH Key / HTTPS+PAT) will be enabled in Phase 3.",
  wsSaveConfigBtn: "Save Configuration",
  wsEditConfigBtn: "Configure",
  wsSyncingLabel: "Syncing...",
  wsSyncedToast: "Synced (+{p} / ↓{l} / ~{m})",
  wsConflictDesc: "Some items changed both locally and on the team copy. Choose how to resolve each conflict.",
  wsConflictLocalLabel: "Local",
  wsConflictRemoteLabel: "Team",
  wsConflictKeepLocal: "Keep Local",
  wsConflictTakeRemote: "Take Team",
  wsConflictKeepBoth: "Keep Both",
  wsConflictAllLocal: "All Local",
  wsConflictAllRemote: "All Team",
  wsConflictApplyBtn: "Apply & Continue",
  wsSecretGuardDesc: "Secret Guard blocked this push because outgoing files appear to contain a private key or token.",
  wsSecretGuardGoBack: "Go Back & Fix",
  wsSecretGuardOverrideCheck: "I confirm this finding is a false positive",
  wsSecretGuardPushAnyway: "Override & Push",
  wsGitRepoUrlLabel: "Repository URL (SSH or HTTPS)",
  wsGitRepoUrlPlaceholder: "git@github.com:org/infra.git or https://github.com/org/infra.git",
  wsGitEmbeddedCredsError: "Do not embed tokens or passwords in the URL. Use the HTTPS + PAT auth mode below.",
  wsGitBranchLabel: "Branch",
  wsGitSubdirLabel: "Subfolder (optional, for monorepos)",
  wsGitSubdirPlaceholder: "e.g. workspaces/prod",
  wsGitAuthModeLabel: "Git Authentication Mode",
  wsGitAuthSystem: "System Git / SSH (Default)",
  wsGitAuthSshKey: "SSH Key from ssh-box",
  wsGitAuthHttpsPat: "HTTPS + PAT",
  wsGitSshKeySelectLabel: "Select Personal SSH Key",
  wsGitPatUsernameLabel: "Username (optional for GitLab / Bitbucket / Gitea)",
  wsGitPatUsernamePlaceholder: "e.g. oauth2 or leave blank",
  wsGitPatTokenLabel: "Personal Access Token (stored in Keychain only)",
  wsGitPatTokenPlaceholder: "Enter new PAT to save / replace...",
  wsGitPatSavedBadge: "PAT saved in Keychain",
  wsGitPatClearBtn: "Remove PAT",
  wsGitAutoPullLabel: "Auto-pull on launch",
  wsGitAutoSyncIntervalLabel: "Auto-sync interval (mins, 0 = off)",
  wsCopyInviteBtn: "Copy Invite Config",
  wsPasteInviteBtn: "Paste Invite Config",
  wsInviteCopiedToast: "Copied Invite Config (no PAT included)",
  wsInviteAppliedToast: "Applied Invite Config — set your local SSH user and Save.",
  wsInvitePastePlaceholder: "Paste JSON Invite Config...",
  wsInviteApplyBtn: "Apply",
  wsLastSyncedLabel: "Synced",
  wsLocalOverrideBtn: "Local Auth",
  wsLocalOverrideFolderTitle: "Local Auth Override for folder",
  wsLocalOverrideHostTitle: "Local Auth Override for machine",
  wsLocalOverrideClearBtn: "Clear override",
  wsAuthSourceHost: "Host",
  wsAuthSourceFolder: "Folder",
  wsAuthSourceWorkspace: "Workspace",
  wsAuthSourceSuggested: "Suggested",
  wsAuthSourceDefault: "Default",
  wsAutoSyncOnChangeFolderLabel: "Smart auto-sync when idle",
  wsAutoSyncOnChangeGitLabel: "Smart auto-commit & push when idle",
  wsPendingChangesTooltip: "{n} unsynced change(s) — click to review & sync",
  wsSyncScopesLabel: "Synced Data Scopes",
  wsScopeMachines: "Machines (Groups & Tags)",
  wsScopeNotes: "Machine Notes (.md)",
  wsScopeTopologies: "Topologies",
  wsScopeSnippets: "Snippets",
  wsScopePortForwards: "Port Forwards",
  wsScopeLayouts: "Terminal Layouts",
  wsScopePfNoMachinesWarn: "Port Forwards is enabled without Machines — new tunnels may reference hosts missing on teammates' machines.",
  wsAutoSyncIdleDelayLabel: "Idle delay",
  wsReviewTitle: "Sync Review",
  wsReviewUpToDate: "All changes are synced.",
  wsReviewPullOnlyBtn: "Pull from Team",
  wsReviewSyncSelectedBtn: "Sync Selected ({n})",
  wsReviewSelectAll: "Select all",
  wsReviewClearAll: "Clear",
  wsReviewRevertBtn: "Revert",
  wsReviewRevertConfirm: "Revert \"{name}\" back to the last synced version?",
  wsReviewCommitPlaceholder: "Commit message (optional)...",
  wsReviewConfigureScopes: "Configure scopes",
  wsReviewReadOnlyHint: "Read-only — pull updates from Team only",
  wsReviewActionAdded: "Added",
  wsReviewActionModified: "Modified",
  wsReviewActionDeleted: "Deleted",
  pfStartAll: "Start All",
  pfStopAll: "Stop All",
  pfNewRule: "New Rule",
  pfStartTunnel: "Start Tunnel",
  pfStopTunnel: "Stop Tunnel",
  pfAutoStartLabel: "Start automatically when the app opens",
  pfCopyEndpoint: "Copy endpoint",
  pfCopied: "Copied",
  dockerLogsWaiting: "Waiting for container logs...",
  dockerLogsEmpty: "No log output.",
  dockerLogsLinesCount: "{shown} / {total} lines",
  dockerLogsShortcutHint: "⌘F find · Esc close",
  dockerLogsReconnect: "Reconnect log stream",
  foldersEmptyFolderTitle: "No matching machines",
  foldersEmptyFolderDesc: "Add a new machine in this folder or reset your active filters.",
  foldersNewMachineInFolder: "New Machine",
  foldersResetFilters: "Reset filters",
  bulkChangesCount: "Apply ({n} changes)",
  bulkNoChanges: "No changes selected",
  bulkQuickFolders: "Quick pick:",
  navSessionLogs: "Session Logs",
  hostRoutePreviewLabel: "Connection Route",
  hostRouteDirectLabel: "Direct",
  hostRouteCycleWarning: "Warning: Jump Host configuration creates a cycle!",
  termSessionLogsBtn: "View session logs",
  termHighlightToggle: "Toggle keyword highlights",
  termAutoReconnectBanner: "Disconnected — reconnecting in {s}s (attempt {attempt}/{max})",
  termReconnectNow: "Reconnect now",
  termCancelAutoReconnect: "Cancel",
  termConnectionInterrupted: "Connection Interrupted:",
  termPasswordPlaceholder: "Password / Passphrase (optional)",
  termReconnectManual: "Reconnect (Enter)",
  termAutoReconnectStopped: "Auto-reconnect stopped.",
  logsTitle: "SSH Session Logs",
  logsSubtitle: "Browse, full-text search, and manage recorded .log files",
  logsSearchPlaceholder: "Search by host or log content...",
  logsFilterPlaceholder: "Filter inside current log...",
  logsEmpty: "No session logs found.",
  logsSelectPrompt: "Select a log file on the left to inspect its content.",
  logsLoadMore: "Load more",
  logsCopy: "Copy",
  logsCopied: "Copied",
  logsDownload: "Download .log",
  logsDelete: "Delete",
  logsDeleteConfirm: "Delete log file '{name}'?",
  logsCleanupBtn: "Cleanup",
  logsClearOlder7: "Delete older than 7 days",
  logsClearOlder30: "Delete older than 30 days",
  logsClearAll: "Clear all",
  logsClearAllConfirm: "Delete all session log files?",
  logsLevelAll: "All",
  logsLevelError: "Error",
  logsLevelWarn: "Warn",
  logsLevelInfo: "Info",
  logsWrap: "Wrap",
  logsLinesCount: "{shown} / {total} lines",
  logsShortcutHint: "⌘F find · Esc close",
  logsRefresh: "Refresh",
  sftpQueueTitle: "Transfer Queue",
  sftpQueueRunning: "Running",
  sftpQueueQueued: "Queued",
  sftpQueueCompleted: "Completed",
  sftpQueueFailed: "Failed",
  sftpQueueCancelled: "Cancelled",
  sftpQueueRetry: "Retry",
  sftpQueueRetryFailed: "Retry failed",
  sftpQueueCancel: "Cancel",
  sftpQueueClearDone: "Clear done",
  sftpQueueRemove: "Remove",
  sftpQueueCollapse: "Collapse",
  sftpQueueExpand: "Expand",
  sftpDropIntoFolder: "Drop into {folder}",
  sftpBulkChmodTitle: "Permissions ({n} items)",
  sftpLocalTitle: "Local System",
  sftpFilterPlaceholder: "Filter files...",
  sftpNewFolderTitle: "Create New Folder",
  sftpFolderNameLabel: "Folder Name *",
  sftpParentDirLabel: "Parent Directory",
  sftpRenameTitle: "Rename Item",
  sftpNewNameLabel: "New Name *",
  sftpDeleteTitleSingle: "Delete Item",
  sftpDeleteTitleMulti: "Delete {n} Items",
  sftpDeleteConfirmSingle: "Are you sure you want to permanently delete",
  sftpDeleteConfirmMulti: "Are you sure you want to permanently delete {n} selected items?",
  sftpChmodOwner: "Owner",
  sftpChmodGroup: "Group",
  sftpChmodOthers: "Others",
  sftpChmodRead: "Read",
  sftpChmodWrite: "Write",
  sftpChmodExec: "Execute",
  sftpChmodOctal: "Octal Mode",
  sftpCancel: "Cancel",
  sftpCreate: "Create",
  sftpRename: "Rename",
  sftpApply: "Apply",
  sftpDelete: "Delete",
  sftpDirEmpty: "Directory is empty",
  sftpNoHostSelected: "No SSH machine selected.",
  sftpNoHostSelectedDesc: "Add a machine in the Machines tab or choose one from the selector above.",
  sftpColName: "Name",
  sftpColSize: "Size",
  sftpColPerms: "Perms",
  sftpColModified: "Modified",
  sftpParentLabel: "Parent",
  settingsAutoReconnectLabel: "Auto-reconnect dropped SSH sessions",
  settingsAutoReconnectDesc: "Show an exponential-backoff countdown banner and preserve scrollback when an SSH session drops unexpectedly",
  settingsHighlightsTitle: "Keyword Highlight Rules",
  settingsHighlightsDesc: "Define literal or regex patterns with semantic colors to highlight output in Terminals and Session Logs",
  settingsHighlightsMasterLabel: "Enable custom keyword highlighting",
  settingsHighlightsAddRule: "Add rule",
  settingsHighlightsReset: "Reset defaults",
  settingsHighlightsPatternPlaceholder: "Keyword or regex...",
  settingsHighlightsRegex: "Regex",
  settingsHighlightsCaseSensitive: "Case sensitive",
  settingsHighlightsEmpty: "No highlight rules configured.",
  settingsHighlightsColorDanger: "Red (Danger)",
  settingsHighlightsColorWarning: "Amber (Warning)",
  settingsHighlightsColorSuccess: "Green (Success)",
  settingsHighlightsColorInfo: "Sky (Info)",
  settingsHighlightsColorAccent: "Teal (Accent)",
  settingsHighlightsColorPurple: "Violet (Env)",
  settingsHighlightsPreviewLabel: "Preview",
  machineNoteTitle: "Machine Note",
  machineNoteOpenBtn: "Note",
  machineNoteEdit: "Edit",
  machineNotePreview: "Preview",
  machineNotePlaceholder: "# Services & Ports\n- Nginx: 443\n- API: 8080\n\n## Ops Checklist\n- [ ] Check disk usage\n\n```bash\nsystemctl status nginx\n```",
  machineNoteEmptyTitle: "No note yet",
  machineNoteEmptyDesc: "Keep runbooks, service ports, troubleshooting checklists, or common commands for this machine.",
  machineNoteUnsavedHostTitle: "Notes unavailable",
  machineNoteUnsavedHostDesc: "Notes are stored on saved machines only (not available for Local Terminal or Quick Connect panes).",
  machineNoteSaving: "Saving...",
  machineNoteSaved: "Saved",
  machineNoteUnsaved: "Unsaved",
  machineNoteSaveFailed: "Save failed",
  machineNoteUpdatedAt: "Updated {t}",
  machineNoteExportPlainHint: "Included in machine exports as plain text — avoid storing passwords or secrets here.",
  machineNoteCopyCode: "Copy",
  machineNoteCopied: "Copied",
  machineNotePasteTerminal: "Paste to terminal",
  machineNoteBadge: "Note",
  machineNoteExportSummary: "Includes notes for {n}/{total} selected machines (plain text in JSON).",
  machineNoteImportSummary: "Contains notes for {n}/{total} selected machines (empty notes in backup preserve existing local notes).",
  machineNoteToolbarHeading: "Heading",
  machineNoteToolbarBold: "Bold",
  machineNoteToolbarCode: "Inline code",
  machineNoteToolbarCodeBlock: "Code block",
  machineNoteToolbarChecklist: "Checklist",
  navTopology: "Topology",
  topoTitle: "Cluster Topology",
  topoNewDiagram: "New diagram",
  topoDefaultName: "New Cluster",
  topoRename: "Rename",
  topoDeleteDiagram: "Delete diagram",
  topoDeleteConfirm: "Delete diagram \"{name}\"?",
  topoAddGroup: "Add cluster",
  topoAddService: "Add service",
  topoAutoRoutes: "Auto routes",
  topoAutoArrange: "Auto arrange",
  topoFitView: "Fit view",
  topoImportJson: "Import",
  topoExportJson: "Export",
  topoImportSuccess: "Imported diagram \"{name}\".",
  topoExportSuccess: "Topology exported.",
  topoPaletteMachines: "Machines",
  topoPaletteServices: "Virtual / External",
  topoPaletteSearch: "Filter machines...",
  topoAddFolderCluster: "Add folder as cluster",
  topoAlreadyOnMap: "On map",
  topoEmptyTitle: "No topology diagrams yet",
  topoEmptyDesc: "Group machines into logical clusters, draw custom connections, and toggle live SSH Jump & Port Forward routes.",
  topoCreateFirst: "Create first diagram",
  topoCanvasHint: "Drag background to pan · Scroll to zoom · Drag a node handle to connect · Double-click machine to SSH",
  topoConnectDragHint: "Drop on another node to connect",
  topoUnlinkedHost: "Unlinked host on this device",
  topoRelinkHost: "Re-link machine",
  topoSelectHostPlaceholder: "Select machine...",
  topoRemoveFromMap: "Remove from map",
  topoNodeLabel: "Label",
  topoNodeSubtitle: "Subtitle",
  topoNodeIcon: "Icon",
  topoColor: "Color",
  topoEdgeTitle: "Connection",
  topoEdgeLabel: "Label",
  topoEdgeLabelPlaceholder: "e.g. HTTPS :443, Replication...",
  topoEdgeDirection: "Direction",
  topoEdgeForward: "One-way",
  topoEdgeBoth: "Two-way",
  topoEdgeNone: "None",
  topoEdgeStyle: "Line style",
  topoEdgeSolid: "Solid",
  topoEdgeDashed: "Dashed",
  topoEdgeSwap: "Swap",
  topoEdgeDelete: "Delete connection",
  topoGroupTitle: "Cluster Group",
  topoGroupName: "Cluster name",
  topoGroupMembers: "{n} nodes in cluster",
  topoGroupDelete: "Delete cluster frame",
  topoGroupDeleteHint: "Only removes the frame — member nodes stay on the map.",
  topoNodeDetails: "Details & Note",
  topoGroupDetails: "Cluster details",
  topoConnectSsh: "Connect SSH",
  topoSaving: "Saving...",
  topoSaved: "Saved",
  topoModeSelect: "Select (V)",
  topoModePan: "Pan (H)",
  topoSelectedCount: "{n} nodes selected",
  topoGroupSelection: "Group into cluster",
  topoUngroupSelection: "Ungroup",
  topoDetachFromGroup: "Detach from cluster",
  topoFitGroupToMembers: "Fit area to members",
  topoEdgeRouting: "Routing",
  topoEdgeCurved: "Curved",
  topoEdgeStraight: "Straight",
  topoEdgeOrthogonal: "Orthogonal",
  topoEdgeResetShape: "Reset anchor & bend",
  topoUndo: "Undo",
  topoRedo: "Redo",
  topoAiButton: "AI",
  topoAiShareNotes: "Read Notes",
  topoAiShareNotesHint: "Allow AI to read host notes (secrets are automatically redacted).",
  topoAiNoDiagram: "No diagram",
  topoAiProposalCreate: "New diagram",
  topoAiProposalUpdate: "Update diagram",
  topoAiProposalApply: "Apply",
  topoAiProposalReject: "Reject",
  topoAiProposalOps: "Operations ({n})",
  topoAiPreviewBanner: "Previewing AI proposal",
  topoAiStaleDiagram: "Active diagram changed — switch back or reject this proposal.",
  topoAiNewBadge: "New",
  topoAiRemovedBadge: "Remove",
  topoAiUpdatedBadge: "Edit",
  topoAiWarnings: "Warnings",
  topoAiTuiRestartHint: "Scope switched (Terminal ↔ Topology). Restart the CLI session to reload MCP tools.",
  topoAiScopeNotice: "Reads local inventory & redacted notes. Changes stay in preview until you click Apply.",
  topoAiStarterBuildTitle: "Build from host inventory",
  topoAiStarterBuildDesc: "Group by folder/tag + wire SSH Jump & Port Forwards",
  topoAiStarterNotesTitle: "Infer links from Notes",
  topoAiStarterNotesDesc: "Suggest service connections from host notes",
  topoAiStarterFrontTitle: "Add LB / Firewall in front",
  topoAiStarterFrontDesc: "Place Internet, WAF, or Load Balancer",
  topoAiStarterLayoutTitle: "Tidy layered layout",
  topoAiStarterLayoutDesc: "Arrange cleanly left → right by tier",
  topoAiQuickBuild: "Build map",
  topoAiQuickNotes: "Read Notes",
  topoAiQuickFront: "Add LB",
  topoAiQuickLayout: "Auto layout",
  topoAiDiscoverTitle: "Live Topology Discovery",
  topoAiDiscoverDesc: "Run fixed read-only probes (TCP listening, ESTABLISHED, interface IPs, Docker) on selected hosts:",
  topoAiDiscoverProdWarn: "Selection includes PROD host(s) — probes are read-only, and you can uncheck hosts before scanning.",
  topoAiDiscoverScan: "Scan {n} host(s)",
  topoAiDiscoverDeny: "Deny",
  topoFocusOnlyEdges: "Focus-only edges",
  topoTabDiagrams: "Diagrams",
  topoTabPalette: "Palette",
  topoTabDetails: "Details",
  topoTabNote: "Notes",
  topoGlobalSearch: "Search diagrams, IP, process, port, domain, note, external...",
  topoFilterAll: "All",
  topoFilterExternal: "External",
  topoFilterCrossVps: "Cross-VPS",
  topoFilterStagingTest: "Staging/Test",
  topoFilterHasNote: "Has Note",
  topoUncategorized: "Uncategorized",
  topoNoMatchingDiagrams: "No diagrams match the current filter.",
  topoSearchMatchPill: "{n} match(es)",
  topoExportSvg: "Export SVG",
  topoExportPng: "Export PNG",
  topoImportBatchSuccess: "Imported {n} diagrams",
  topoAddProcess: "Process",
  topoAddExternal: "External",
  topoExternalShortWarning: "External — missing info",
  topoExternalDefaultWarning: "External — no infrastructure details available",
  topoExternalCalloutTitle: "External Warning",
  topoNodeKind: "Node kind",
  topoNodeRuntime: "Runtime",
  topoNodeRole: "Role",
  topoNodeEnv: "Environment",
  topoHostLink: "Linked host (hostId)",
  topoInheritedFromCluster: "from cluster",
  topoPorts: "Ports",
  topoDomains: "Domains",
  topoSearchDomains: "Filter domains...",
  topoInbound: "Inbound",
  topoOutbound: "Outbound",
  topoNoConnections: "No connections",
  topoMetadataNoSecret: "Never store secrets",
  topoProtocol: "Protocol",
  topoEvidence: "Evidence",
  topoGroupSubtitle: "Cluster subtitle (CPU/RAM/OS/IP)",
  topoGroupKind: "Cluster kind",
  topoGroupBorder: "Border style",
  topoDiagramName: "Diagram name",
  topoCategory: "Category",
  topoDescription: "Description",
  topoNotePlaceholder: "Write Markdown notes for this item...",
  topoDiagramNotePlaceholder: "Overview architecture notes for this diagram (Markdown)...",
  topoNoteEmpty: "No notes yet",
  topoNoteGitSyncHint: "Auto-saved & synced via Git sync",
  topoNodeNoteLabel: "Node note",
  topoHostNoteLabel: "Host note",
  topoDiagramInspector: "Diagram info & notes",
  topoEdgeDragHandleHint: "Drag start/end dots around node borders to adjust or reconnect; drag center dot to bend (double-click to reset).",
  topoBorderConnectHint: "Drag from node border to draw a freeform arrow",
};

export function getI18n(lang?: AppLanguage): AppI18nStrings {
  return lang === "en" ? EN_STRINGS : VI_STRINGS;
}

export interface SnippetVariableDef {
  name: string;
  defaultValue: string;
}

const SNIPPET_VAR_RE = /\{\{\s*([a-zA-Z0-9_.-]+)(?:\s*:\s*([^}]*))?\s*\}\}/g;

export function extractSnippetVariableDefs(code: string): SnippetVariableDef[] {
  const regex = new RegExp(SNIPPET_VAR_RE.source, "g");
  const defs: SnippetVariableDef[] = [];
  const byName = new Map<string, SnippetVariableDef>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(code)) !== null) {
    const name = match[1].trim();
    const defaultValue = (match[2] ?? "").trim();
    if (!name) continue;
    const existing = byName.get(name);
    if (existing) {
      if (!existing.defaultValue && defaultValue) {
        existing.defaultValue = defaultValue;
      }
    } else {
      const def = { name, defaultValue };
      byName.set(name, def);
      defs.push(def);
    }
  }
  return defs;
}

export function extractSnippetVariables(code: string): string[] {
  return extractSnippetVariableDefs(code).map((v) => v.name);
}

export function interpolateSnippetVariables(
  code: string,
  values: Record<string, string>,
): string {
  const regex = new RegExp(SNIPPET_VAR_RE.source, "g");
  return code.replace(regex, (_, key: string, defaultVal?: string) => {
    const trimmed = key.trim();
    const provided = values[trimmed];
    if (provided !== undefined && provided !== "") {
      return provided;
    }
    return (defaultVal ?? "").trim();
  });
}
