import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  FolderOpen,
  FolderSync,
  GitBranch,
  HardDrive,
  Lock,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { AppI18nStrings } from "../i18n";
import type {
  GitAuthMode,
  SshKeyItem,
  SyncScopeConfig,
  TransportTestResult,
  WorkspaceInviteConfig,
  WorkspaceMeta,
  WorkspaceSyncConfig,
} from "../types";
import {
  DEFAULT_SYNC_SCOPES,
  hasEmbeddedUrlCredentials,
  normalizeSyncScopes,
  parseInviteConfigJson,
  PERSONAL_WORKSPACE_ID,
} from "../utils/workspaceSync";

type SyncChannelTab = "localOnly" | "sharedFolder" | "git";

interface WorkspaceConfigModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialWorkspace: WorkspaceMeta | null;
  sshKeys: SshKeyItem[];
  isMobileApp: boolean;
  t: AppI18nStrings;
  onClose: () => void;
  onSave: (meta: WorkspaceMeta, patToSave?: string | null) => Promise<void>;
}

export const WorkspaceConfigModal: React.FC<WorkspaceConfigModalProps> = ({
  isOpen,
  mode,
  initialWorkspace,
  sshKeys,
  isMobileApp,
  t,
  onClose,
  onSave,
}) => {
  const isPersonal =
    mode === "edit" && initialWorkspace?.id === PERSONAL_WORKSPACE_ID;

  const [name, setName] = useState("");
  const [remark, setRemark] = useState("");
  const [channel, setChannel] = useState<SyncChannelTab>("localOnly");

  // Shared Folder state
  const [folderPath, setFolderPath] = useState("");
  const [readOnly, setReadOnly] = useState(false);
  const [autoSyncOnLaunch, setAutoSyncOnLaunch] = useState(true);
  const [autoSyncOnChange, setAutoSyncOnChange] = useState(false);
  const [autoSyncDelaySecs, setAutoSyncDelaySecs] = useState(60);
  const [syncScopes, setSyncScopes] = useState<SyncScopeConfig>(DEFAULT_SYNC_SCOPES);

  // Git Repo state
  const [repoUrl, setRepoUrl] = useState("");
  const [branch, setBranch] = useState("main");
  const [subdir, setSubdir] = useState("");
  const [gitAuthType, setGitAuthType] = useState<GitAuthMode["type"]>("system");
  const [gitSshKeyId, setGitSshKeyId] = useState("");
  const [gitPatUsername, setGitPatUsername] = useState("");
  const [gitPatInput, setGitPatInput] = useState("");
  const [hasSavedPat, setHasSavedPat] = useState(false);
  const [autoSyncIntervalMins, setAutoSyncIntervalMins] = useState(0);

  // Invite Config state
  const [showInvitePaste, setShowInvitePaste] = useState(false);
  const [inviteRaw, setInviteRaw] = useState("");
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TransportTestResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTestResult(null);
    setErrorMsg(null);
    setInviteNotice(null);
    setShowInvitePaste(false);
    setInviteRaw("");
    setGitPatInput("");
    setHasSavedPat(false);

    if (mode === "edit" && initialWorkspace) {
      setName(initialWorkspace.name);
      setRemark(initialWorkspace.remark ?? "");
      if (initialWorkspace.sync.kind === "sharedFolder") {
        setChannel("sharedFolder");
        setFolderPath(initialWorkspace.sync.folderPath);
        setReadOnly(initialWorkspace.sync.readOnly);
        setAutoSyncOnLaunch(initialWorkspace.sync.autoSyncOnLaunch);
        setAutoSyncOnChange(initialWorkspace.sync.autoSyncOnChange ?? false);
        setAutoSyncDelaySecs(initialWorkspace.sync.autoSyncDelaySecs ?? 30);
        setSyncScopes(normalizeSyncScopes(initialWorkspace.sync.syncScopes));
      } else if (initialWorkspace.sync.kind === "git") {
        setChannel("git");
        setRepoUrl(initialWorkspace.sync.repoUrl);
        setBranch(initialWorkspace.sync.branch || "main");
        setSubdir(initialWorkspace.sync.subdir || "");
        setReadOnly(initialWorkspace.sync.readOnly);
        setAutoSyncOnLaunch(initialWorkspace.sync.autoPullOnLaunch);
        setAutoSyncOnChange(initialWorkspace.sync.autoSyncOnChange ?? false);
        setAutoSyncDelaySecs(initialWorkspace.sync.autoSyncDelaySecs ?? 60);
        setSyncScopes(normalizeSyncScopes(initialWorkspace.sync.syncScopes));
        setAutoSyncIntervalMins(initialWorkspace.sync.autoSyncIntervalMins ?? 0);
        const am = initialWorkspace.sync.authMode;
        setGitAuthType(am.type);
        setGitSshKeyId(am.type === "sshKey" ? am.sshKeyId : "");
        setGitPatUsername(am.type === "httpsPat" ? (am.username ?? "") : "");
        void invoke<boolean>("has_workspace_git_pat", {
          workspaceId: initialWorkspace.id,
        })
          .then((saved) => setHasSavedPat(Boolean(saved)))
          .catch(() => setHasSavedPat(false));
      } else {
        setChannel("localOnly");
        setFolderPath("");
        setReadOnly(false);
        setAutoSyncOnLaunch(true);
        setAutoSyncOnChange(false);
        setAutoSyncDelaySecs(60);
        setSyncScopes(DEFAULT_SYNC_SCOPES);
        setRepoUrl("");
        setBranch("main");
        setSubdir("");
        setGitAuthType("system");
        setGitSshKeyId("");
        setGitPatUsername("");
        setAutoSyncIntervalMins(0);
      }
    } else {
      setName("");
      setRemark("");
      setChannel(isMobileApp ? "localOnly" : "git");
      setFolderPath("");
      setReadOnly(false);
      setAutoSyncOnLaunch(true);
      setAutoSyncOnChange(false);
      setAutoSyncDelaySecs(60);
      setSyncScopes(DEFAULT_SYNC_SCOPES);
      setRepoUrl("");
      setBranch("main");
      setSubdir("");
      setGitAuthType("system");
      setGitSshKeyId(sshKeys[0]?.id ?? "");
      setGitPatUsername("");
      setAutoSyncIntervalMins(0);
    }
  }, [isOpen, mode, initialWorkspace, isMobileApp, sshKeys]);

  if (!isOpen) return null;

  const urlHasCreds = hasEmbeddedUrlCredentials(repoUrl);

  const buildGitSyncConfig = (): WorkspaceSyncConfig => {
    let authMode: GitAuthMode = { type: "system" };
    if (gitAuthType === "sshKey") {
      authMode = { type: "sshKey", sshKeyId: gitSshKeyId };
    } else if (gitAuthType === "httpsPat") {
      authMode = {
        type: "httpsPat",
        username: gitPatUsername.trim() || null,
      };
    }
    return {
      kind: "git",
      repoUrl: repoUrl.trim(),
      branch: branch.trim() || "main",
      subdir: subdir.trim(),
      authMode,
      readOnly,
      autoPullOnLaunch: autoSyncOnLaunch,
      autoSyncIntervalMins: Math.max(0, Math.floor(autoSyncIntervalMins || 0)),
      autoSyncOnChange,
      autoSyncDelaySecs,
      syncScopes: normalizeSyncScopes(syncScopes),
    };
  };

  const renderScopesSection = () => {
    const scopeItems: { key: keyof SyncScopeConfig; label: string; disabled?: boolean }[] = [
      { key: "machines", label: t.wsScopeMachines },
      { key: "notes", label: t.wsScopeNotes, disabled: !syncScopes.machines },
      { key: "topologies", label: t.wsScopeTopologies },
      { key: "snippets", label: t.wsScopeSnippets },
      { key: "portForwards", label: t.wsScopePortForwards },
      { key: "layouts", label: t.wsScopeLayouts },
    ];
    return (
      <div className="pt-2 border-t border-border/60 space-y-1.5">
        <div className="text-[11px] font-medium text-muted-foreground">
          {t.wsSyncScopesLabel}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {scopeItems.map((item) => (
            <label
              key={item.key}
              className={`inline-flex items-center gap-2 px-2 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                item.disabled
                  ? "opacity-45 cursor-not-allowed bg-background/40 border-border/50 text-muted-foreground"
                  : syncScopes[item.key]
                    ? "bg-primary/10 border-primary/30 text-foreground"
                    : "bg-background/60 border-border/60 text-muted-foreground"
              }`}
            >
              <input
                type="checkbox"
                disabled={item.disabled}
                checked={item.key === "notes" ? syncScopes.machines && syncScopes.notes : syncScopes[item.key]}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setSyncScopes((prev) =>
                    normalizeSyncScopes({ ...prev, [item.key]: checked }),
                  );
                }}
                className="rounded border-border"
              />
              <span className="truncate">{item.label}</span>
            </label>
          ))}
        </div>
        {syncScopes.portForwards && !syncScopes.machines && (
          <div className="text-[10.5px] text-amber-400">
            {t.wsScopePfNoMachinesWarn}
          </div>
        )}
      </div>
    );
  };

  const handleBrowseFolder = async () => {
    setErrorMsg(null);
    try {
      const picked = await invoke<string | null>("pick_workspace_sync_folder");
      if (picked) {
        setFolderPath(picked);
        setTestResult(null);
      }
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleTestConnection = async (target: "sharedFolder" | "git") => {
    setTesting(true);
    setTestResult(null);
    setErrorMsg(null);
    try {
      const sync: WorkspaceSyncConfig =
        target === "sharedFolder"
          ? {
              kind: "sharedFolder",
              folderPath: folderPath.trim(),
              readOnly,
              autoSyncOnLaunch,
              autoSyncOnChange,
              autoSyncDelaySecs,
              syncScopes: normalizeSyncScopes(syncScopes),
            }
          : buildGitSyncConfig();
      const res = await invoke<TransportTestResult>(
        "test_workspace_sync_connection",
        {
          sync,
          patOverride:
            target === "git" && gitAuthType === "httpsPat" && gitPatInput.trim()
              ? gitPatInput.trim()
              : null,
          workspaceId: initialWorkspace?.id ?? null,
        },
      );
      setTestResult(res);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setTesting(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!initialWorkspace) return;
    setErrorMsg(null);
    try {
      const raw = await invoke<string>("export_workspace_invite", {
        workspaceId: initialWorkspace.id,
      });
      await navigator.clipboard.writeText(raw);
      setInviteNotice(t.wsInviteCopiedToast);
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleApplyInvite = async () => {
    setErrorMsg(null);
    const localParsed = parseInviteConfigJson(inviteRaw);
    if (!localParsed.ok) {
      setErrorMsg(localParsed.error);
      return;
    }
    try {
      const invite = await invoke<WorkspaceInviteConfig>(
        "parse_workspace_invite",
        { rawJson: inviteRaw },
      );
      setChannel("git");
      if (!name.trim()) setName(invite.name);
      setRepoUrl(invite.repoUrl);
      setBranch(invite.branch || "main");
      setSubdir(invite.subdir || "");
      setShowInvitePaste(false);
      setInviteRaw("");
      setInviteNotice(t.wsInviteAppliedToast);
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleClearSavedPat = async () => {
    if (!initialWorkspace) return;
    setErrorMsg(null);
    try {
      await invoke("delete_workspace_git_pat", {
        workspaceId: initialWorkspace.id,
      });
      setHasSavedPat(false);
      setGitPatInput("");
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName || saving) return;

    let sync: WorkspaceSyncConfig = { kind: "localOnly" };
    let patToSave: string | null = null;

    if (!isPersonal) {
      if (channel === "sharedFolder") {
        if (!folderPath.trim()) {
          setErrorMsg(t.wsFolderPathLabel);
          return;
        }
        sync = {
          kind: "sharedFolder",
          folderPath: folderPath.trim(),
          readOnly,
          autoSyncOnLaunch,
          autoSyncOnChange,
          autoSyncDelaySecs,
          syncScopes: normalizeSyncScopes(syncScopes),
        };
      } else if (channel === "git") {
        if (!repoUrl.trim()) {
          setErrorMsg(t.wsGitRepoUrlLabel);
          return;
        }
        if (urlHasCreds) {
          setErrorMsg(t.wsGitEmbeddedCredsError);
          return;
        }
        if (gitAuthType === "sshKey" && !gitSshKeyId) {
          setErrorMsg(t.wsGitSshKeySelectLabel);
          return;
        }
        sync = buildGitSyncConfig();
        if (gitAuthType === "httpsPat" && gitPatInput.trim()) {
          patToSave = gitPatInput.trim();
        }
      }
    }

    const meta: WorkspaceMeta = {
      id: mode === "edit" && initialWorkspace ? initialWorkspace.id : "",
      name: cleanName,
      remark: remark.trim(),
      icon: initialWorkspace?.icon ?? null,
      color: initialWorkspace?.color ?? null,
      sync,
      createdDate: initialWorkspace?.createdDate ?? 0,
      updatedDate: initialWorkspace?.updatedDate ?? 0,
    };

    setSaving(true);
    setErrorMsg(null);
    try {
      await onSave(meta, patToSave);
      onClose();
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setSaving(false);
    }
  };

  const tabs: {
    id: SyncChannelTab;
    label: string;
    icon: React.ReactNode;
    disabled?: boolean;
    badge?: string;
  }[] = [
    {
      id: "localOnly",
      label: t.wsBadgeLocal,
      icon: <HardDrive className="w-3.5 h-3.5" />,
    },
    {
      id: "git",
      label: t.wsBadgeGit,
      icon: <GitBranch className="w-3.5 h-3.5" />,
      disabled: isPersonal || isMobileApp,
      badge: isMobileApp ? t.wsComingSoon : undefined,
    },
    {
      id: "sharedFolder",
      label: t.wsBadgeFolder,
      icon: <FolderSync className="w-3.5 h-3.5" />,
      disabled: isPersonal || isMobileApp,
      badge: isMobileApp ? t.wsComingSoon : undefined,
    },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-card border border-border shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-border/80 flex items-center justify-between bg-header/70 shrink-0">
          <h2 className="text-sm font-semibold text-foreground">
            {mode === "create" ? t.wsConfigCreateTitle : t.wsConfigEditTitle}
          </h2>
          <div className="flex items-center gap-1.5">
            {!isPersonal && !isMobileApp && (
              <button
                type="button"
                onClick={() => setShowInvitePaste((p) => !p)}
                className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border text-[11px] font-medium text-foreground inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-primary" />
                <span>{t.wsPasteInviteBtn}</span>
              </button>
            )}
            {mode === "edit" &&
              initialWorkspace?.sync.kind === "git" &&
              !isMobileApp && (
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border text-[11px] font-medium text-foreground inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-primary" />
                  <span>{t.wsCopyInviteBtn}</span>
                </button>
              )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {showInvitePaste && (
            <div className="p-3 rounded-xl bg-primary/8 border border-primary/30 space-y-2">
              <textarea
                rows={3}
                value={inviteRaw}
                onChange={(e) => setInviteRaw(e.target.value)}
                placeholder={t.wsInvitePastePlaceholder}
                className="w-full px-3 py-2 rounded-lg bg-background border border-border text-[11px] font-mono text-foreground focus:outline-none focus:border-primary"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowInvitePaste(false)}
                  className="h-7 px-2.5 rounded-lg text-[11px] text-muted-foreground hover:bg-accent cursor-pointer"
                >
                  {t.termCancelBtn}
                </button>
                <button
                  type="button"
                  disabled={!inviteRaw.trim()}
                  onClick={() => void handleApplyInvite()}
                  className="h-7 px-3 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {t.wsInviteApplyBtn}
                </button>
              </div>
            </div>
          )}

          {inviteNotice && (
            <div className="p-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-400">
              {inviteNotice}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                {t.wsNameLabel}
              </label>
              <input
                type="text"
                required
                disabled={isPersonal}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.wsNewWorkspaceNamePlaceholder}
                className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary disabled:opacity-60"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                {t.wsRemarkLabel}
              </label>
              <input
                type="text"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder={t.wsNewWorkspaceRemarkPlaceholder}
                className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          {!isPersonal && (
            <div className="space-y-2.5">
              <div className="text-xs font-medium text-muted-foreground">
                {t.wsSyncChannelLabel}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {tabs.map((tab) => {
                  const active = channel === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      disabled={tab.disabled}
                      onClick={() => {
                        setChannel(tab.id);
                        setTestResult(null);
                        setErrorMsg(null);
                        if (mode === "create") {
                          setAutoSyncOnChange(false);
                          setAutoSyncDelaySecs(tab.id === "sharedFolder" ? 30 : 60);
                        }
                      }}
                      className={`px-2.5 py-2 rounded-xl border text-[11px] font-medium flex flex-col items-center gap-1 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        active
                          ? "bg-primary/15 border-primary/45 text-primary"
                          : "bg-secondary/50 border-border/70 text-muted-foreground hover:text-foreground hover:bg-accent/70"
                      }`}
                    >
                      {tab.icon}
                      <span className="truncate">{tab.label}</span>
                      {tab.badge && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[9px] font-mono">
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {isMobileApp && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                  {t.wsMobileSyncHint}
                </div>
              )}

              {channel === "git" && !isMobileApp && (
                <div className="p-3.5 rounded-xl bg-secondary/45 border border-border/70 space-y-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      {t.wsGitRepoUrlLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={repoUrl}
                      onChange={(e) => {
                        setRepoUrl(e.target.value);
                        setTestResult(null);
                      }}
                      placeholder={t.wsGitRepoUrlPlaceholder}
                      className={`w-full h-9 px-3 rounded-xl bg-background border text-xs font-mono text-foreground placeholder:text-muted-foreground focus:outline-none ${
                        urlHasCreds
                          ? "border-danger focus:border-danger"
                          : "border-border focus:border-primary"
                      }`}
                    />
                    {urlHasCreds && (
                      <div className="text-[11px] text-danger">
                        {t.wsGitEmbeddedCredsError}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        {t.wsGitBranchLabel}
                      </label>
                      <input
                        type="text"
                        value={branch}
                        onChange={(e) => {
                          setBranch(e.target.value);
                          setTestResult(null);
                        }}
                        placeholder="main"
                        className="w-full h-8 px-2.5 rounded-lg bg-background border border-border text-xs font-mono text-foreground focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        {t.wsGitSubdirLabel}
                      </label>
                      <input
                        type="text"
                        value={subdir}
                        onChange={(e) => setSubdir(e.target.value)}
                        placeholder={t.wsGitSubdirPlaceholder}
                        className="w-full h-8 px-2.5 rounded-lg bg-background border border-border text-xs font-mono text-foreground focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-muted-foreground">
                      {t.wsGitAuthModeLabel}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "system", label: t.wsGitAuthSystem },
                          { id: "sshKey", label: t.wsGitAuthSshKey },
                          { id: "httpsPat", label: t.wsGitAuthHttpsPat },
                        ] as const
                      ).map((opt) => (
                        <label
                          key={opt.id}
                          className={`px-2.5 py-2 rounded-lg border text-[11px] flex items-center gap-2 cursor-pointer ${
                            gitAuthType === opt.id
                              ? "bg-primary/12 border-primary/40 text-foreground font-medium"
                              : "bg-background/60 border-border/70 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <input
                            type="radio"
                            name="gitAuthType"
                            checked={gitAuthType === opt.id}
                            onChange={() => {
                              setGitAuthType(opt.id);
                              setTestResult(null);
                            }}
                          />
                          <span className="truncate">{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {gitAuthType === "sshKey" && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        {t.wsGitSshKeySelectLabel}
                      </label>
                      <select
                        value={gitSshKeyId}
                        onChange={(e) => setGitSshKeyId(e.target.value)}
                        className="w-full h-8 px-2 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:border-primary"
                      >
                        <option value="">--</option>
                        {sshKeys.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.name} ({k.keyType})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {gitAuthType === "httpsPat" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-muted-foreground">
                          {t.wsGitPatUsernameLabel}
                        </label>
                        <input
                          type="text"
                          value={gitPatUsername}
                          onChange={(e) => setGitPatUsername(e.target.value)}
                          placeholder={t.wsGitPatUsernamePlaceholder}
                          className="w-full h-8 px-2.5 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:border-primary"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-muted-foreground flex items-center justify-between gap-2">
                          <span className="truncate">{t.wsGitPatTokenLabel}</span>
                          {hasSavedPat && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[9.5px] font-mono shrink-0">
                              {t.wsGitPatSavedBadge}
                            </span>
                          )}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="password"
                            value={gitPatInput}
                            onChange={(e) => setGitPatInput(e.target.value)}
                            placeholder={t.wsGitPatTokenPlaceholder}
                            className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:border-primary"
                          />
                          {hasSavedPat && initialWorkspace && (
                            <button
                              type="button"
                              onClick={() => void handleClearSavedPat()}
                              title={t.wsGitPatClearBtn}
                              className="h-8 px-2 rounded-lg bg-danger/12 text-danger border border-danger/30 hover:bg-danger/20 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={readOnly}
                        onChange={(e) => setReadOnly(e.target.checked)}
                        className="rounded border-border"
                      />
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      <span>{t.wsSyncReadOnlyLabel}</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoSyncOnLaunch}
                        onChange={(e) => setAutoSyncOnLaunch(e.target.checked)}
                        className="rounded border-border"
                      />
                      <span>{t.wsGitAutoPullLabel}</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={readOnly}
                        checked={autoSyncOnChange && !readOnly}
                        onChange={(e) => setAutoSyncOnChange(e.target.checked)}
                        className="rounded border-border"
                      />
                      <span>{t.wsAutoSyncOnChangeGitLabel}</span>
                    </label>
                    {autoSyncOnChange && !readOnly && (
                      <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{t.wsAutoSyncIdleDelayLabel}</span>
                        <select
                          value={autoSyncDelaySecs}
                          onChange={(e) => setAutoSyncDelaySecs(Number(e.target.value) || 60)}
                          className="h-7 px-2 rounded-lg bg-background border border-border text-xs font-mono text-foreground"
                        >
                          <option value={15}>15s</option>
                          <option value={30}>30s</option>
                          <option value={60}>60s</option>
                          <option value={120}>2m</option>
                          <option value={300}>5m</option>
                        </select>
                      </label>
                    )}
                    <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                      <span>{t.wsGitAutoSyncIntervalLabel}</span>
                      <input
                        type="number"
                        min={0}
                        max={1440}
                        value={autoSyncIntervalMins}
                        onChange={(e) =>
                          setAutoSyncIntervalMins(Number(e.target.value) || 0)
                        }
                        className="w-16 h-7 px-2 rounded-lg bg-background border border-border text-xs font-mono text-foreground"
                      />
                    </label>
                  </div>

                  {renderScopesSection()}

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={testing || !repoUrl.trim() || urlHasCreds}
                      onClick={() => void handleTestConnection("git")}
                      className="h-8 px-3 rounded-lg bg-secondary hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${testing ? "animate-spin" : ""}`}
                      />
                      <span>
                        {testing ? t.wsTestingConnection : t.wsTestConnectionBtn}
                      </span>
                    </button>
                    {testResult && (
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                          testResult.ok ? "text-emerald-400" : "text-danger"
                        }`}
                      >
                        {testResult.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {testResult.message} ({testResult.latencyMs}ms)
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {channel === "sharedFolder" && !isMobileApp && (
                <div className="p-3.5 rounded-xl bg-secondary/45 border border-border/70 space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      {t.wsFolderPathLabel}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        required
                        value={folderPath}
                        onChange={(e) => {
                          setFolderPath(e.target.value);
                          setTestResult(null);
                        }}
                        placeholder="/Users/.../Dropbox/ssh-box-team"
                        className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-background border border-border text-xs font-mono text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                      />
                      <button
                        type="button"
                        onClick={() => void handleBrowseFolder()}
                        className="h-9 px-3 rounded-xl bg-secondary hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-primary" />
                        <span>{t.wsFolderBrowseBtn}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={readOnly}
                        onChange={(e) => setReadOnly(e.target.checked)}
                        className="rounded border-border"
                      />
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      <span>{t.wsSyncReadOnlyLabel}</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoSyncOnLaunch}
                        onChange={(e) => setAutoSyncOnLaunch(e.target.checked)}
                        className="rounded border-border"
                      />
                      <span>{t.wsAutoSyncLaunchLabel}</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={readOnly}
                        checked={autoSyncOnChange && !readOnly}
                        onChange={(e) => setAutoSyncOnChange(e.target.checked)}
                        className="rounded border-border"
                      />
                      <span>{t.wsAutoSyncOnChangeFolderLabel}</span>
                    </label>
                    {autoSyncOnChange && !readOnly && (
                      <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{t.wsAutoSyncIdleDelayLabel}</span>
                        <select
                          value={autoSyncDelaySecs}
                          onChange={(e) => setAutoSyncDelaySecs(Number(e.target.value) || 30)}
                          className="h-7 px-2 rounded-lg bg-background border border-border text-xs font-mono text-foreground"
                        >
                          <option value={15}>15s</option>
                          <option value={30}>30s</option>
                          <option value={60}>60s</option>
                          <option value={120}>2m</option>
                          <option value={300}>5m</option>
                        </select>
                      </label>
                    )}
                  </div>

                  {renderScopesSection()}

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={testing || !folderPath.trim()}
                      onClick={() => void handleTestConnection("sharedFolder")}
                      className="h-8 px-3 rounded-lg bg-secondary hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${testing ? "animate-spin" : ""}`}
                      />
                      <span>
                        {testing ? t.wsTestingConnection : t.wsTestConnectionBtn}
                      </span>
                    </button>
                    {testResult && (
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                          testResult.ok ? "text-emerald-400" : "text-danger"
                        }`}
                      >
                        {testResult.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {testResult.message} ({testResult.latencyMs}ms)
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-danger/12 border border-danger/30 text-xs text-danger break-words">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-border/80 flex items-center justify-end gap-2 bg-header/50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl bg-secondary text-xs font-medium text-foreground hover:bg-accent cursor-pointer"
          >
            {t.termCancelBtn}
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim() || (channel === "git" && urlHasCreds)}
            className="h-9 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {t.wsSaveConfigBtn}
          </button>
        </div>
      </form>
    </div>
  );
};
