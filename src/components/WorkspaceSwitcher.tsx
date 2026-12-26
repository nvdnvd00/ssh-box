import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  FolderSync,
  GitBranch,
  HardDrive,
  Lock,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import type { AppI18nStrings } from "../i18n";
import type {
  WorkspaceMeta,
  WorkspacesStoreData,
  WorkspaceSyncStatus,
} from "../types";
import { PERSONAL_WORKSPACE_ID } from "../utils/workspaceSync";
import { SyncReviewPopover } from "./SyncReviewPopover";

interface WorkspaceSwitcherProps {
  workspacesStore: WorkspacesStoreData;
  activeWorkspace: WorkspaceMeta;
  isMobileApp: boolean;
  syncing?: boolean;
  pendingChanges?: number;
  syncStatus?: WorkspaceSyncStatus;
  lastSyncedAt?: number | null;
  t: AppI18nStrings;
  onSelectWorkspace: (workspaceId: string) => void | Promise<void>;
  onCreateWorkspace: (name: string, remark: string) => Promise<void>;
  onDeleteWorkspace: (workspaceId: string) => Promise<void>;
  onOpenCreateConfig?: () => void;
  onOpenEditConfig?: (ws: WorkspaceMeta) => void;
  onSyncNow?: () => void | Promise<void>;
  onPullOnly?: () => void | Promise<void>;
  onSyncSelected?: (
    selectedIds: string[],
    commitMessage?: string,
  ) => void | Promise<void>;
  onRevertChange?: (changeId: string) => void | Promise<void>;
}

function getWorkspaceSyncBadge(
  ws: WorkspaceMeta,
  t: AppI18nStrings,
): { label: string; icon: React.ReactNode; readOnly: boolean; tone: string } {
  if (ws.sync.kind === "git") {
    return {
      label: t.wsBadgeGit,
      icon: <GitBranch className="w-3 h-3" />,
      readOnly: ws.sync.readOnly,
      tone: "text-sky-400 bg-sky-500/12 border-sky-500/30",
    };
  }
  if (ws.sync.kind === "sharedFolder") {
    return {
      label: t.wsBadgeFolder,
      icon: <FolderSync className="w-3 h-3" />,
      readOnly: ws.sync.readOnly,
      tone: "text-emerald-400 bg-emerald-500/12 border-emerald-500/30",
    };
  }
  return {
    label: t.wsBadgeLocal,
    icon: <HardDrive className="w-3 h-3" />,
    readOnly: false,
    tone: "text-muted-foreground bg-secondary/80 border-border/70",
  };
}

export const WorkspaceSwitcher: React.FC<WorkspaceSwitcherProps> = ({
  workspacesStore,
  activeWorkspace,
  isMobileApp,
  syncing = false,
  pendingChanges = 0,
  syncStatus,
  lastSyncedAt = null,
  t,
  onSelectWorkspace,
  onCreateWorkspace,
  onDeleteWorkspace,
  onOpenCreateConfig,
  onOpenEditConfig,
  onSyncNow,
  onPullOnly,
  onSyncSelected,
  onRevertChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRemark, setNewRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open && !reviewOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setReviewOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setReviewOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, reviewOpen]);

  const activeBadge = getWorkspaceSyncBadge(activeWorkspace, t);
  const displayName =
    activeWorkspace.id === PERSONAL_WORKSPACE_ID
      ? t.wsPersonalName
      : activeWorkspace.name;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onCreateWorkspace(clean, newRemark.trim());
      setNewName("");
      setNewRemark("");
      setShowCreate(false);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => {
          setReviewOpen(false);
          setOpen((prev) => !prev);
        }}
        title={t.wsSwitcherTitle}
        className={`titlebar-btn h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium border cursor-pointer max-w-[210px] ${
          open
            ? "bg-primary/15 text-foreground border-primary/40"
            : "bg-secondary/65 text-foreground hover:bg-accent border-border/75"
        }`}
      >
        <span className="truncate max-w-[110px]">{displayName}</span>
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md border text-[10px] font-mono font-semibold shrink-0 ${activeBadge.tone}`}
        >
          {activeBadge.icon}
          <span className="hidden sm:inline">{activeBadge.label}</span>
        </span>
        {activeBadge.readOnly && (
          <span
            title={t.wsSyncReadOnlyLabel}
            className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-amber-500/15 text-amber-400 border border-amber-500/35 text-[9.5px] font-mono font-bold shrink-0"
          >
            <Lock className="w-2.5 h-2.5" />
            {t.wsBadgeReadOnly}
          </span>
        )}
        <ChevronDown className="w-3 h-3 opacity-65 shrink-0" />
      </button>

      {activeWorkspace.sync.kind !== "localOnly" &&
        !isMobileApp &&
        (onPullOnly || onSyncSelected || onSyncNow) && (
          <button
            type="button"
            disabled={syncing}
            onClick={() => {
              if (syncStatus && onPullOnly && onSyncSelected && onRevertChange) {
                setOpen(false);
                setReviewOpen((prev) => !prev);
              } else if (onSyncNow) {
                void onSyncNow();
              }
            }}
            title={
              syncing
                ? t.wsSyncingLabel
                : pendingChanges > 0 && !activeBadge.readOnly
                  ? t.wsPendingChangesTooltip.replace("{n}", String(pendingChanges))
                  : lastSyncedAt
                    ? `${t.wsLastSyncedLabel} · ${new Date(lastSyncedAt).toLocaleTimeString()} — ${t.wsSyncNowBtn}`
                    : t.wsSyncNowBtn
            }
            className={`titlebar-btn h-8 px-2 inline-flex items-center justify-center gap-1 rounded-lg border text-[10.5px] font-mono disabled:opacity-60 cursor-pointer shrink-0 ${
              reviewOpen
                ? "bg-primary/15 border-primary/40 text-primary"
                : !syncing && pendingChanges > 0 && !activeBadge.readOnly
                  ? "bg-amber-500/12 hover:bg-amber-500/20 border-amber-500/40 text-amber-400"
                  : lastSyncedAt && !syncing
                    ? "bg-secondary/65 hover:bg-accent border-border/75 text-emerald-400"
                    : "bg-secondary/65 hover:bg-accent border-border/75 text-primary"
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            {!syncing && pendingChanges > 0 && !activeBadge.readOnly ? (
              <span className="font-semibold tabular-nums">↑{pendingChanges}</span>
            ) : (
              lastSyncedAt &&
              !syncing && (
                <span className="hidden xl:inline">{t.wsLastSyncedLabel}</span>
              )
            )}
          </button>
        )}

      {reviewOpen &&
        activeWorkspace.sync.kind !== "localOnly" &&
        !isMobileApp &&
        syncStatus &&
        onPullOnly &&
        onSyncSelected &&
        onRevertChange && (
          <SyncReviewPopover
            activeWorkspace={activeWorkspace}
            syncStatus={syncStatus}
            syncing={syncing}
            lastSyncedAt={lastSyncedAt}
            t={t}
            onPullOnly={onPullOnly}
            onSyncSelected={onSyncSelected}
            onRevertChange={onRevertChange}
            onOpenConfig={() => onOpenEditConfig?.(activeWorkspace)}
            onClose={() => setReviewOpen(false)}
          />
        )}

      {open && (
        <div className="titlebar-sheet absolute left-0 top-full mt-2 z-50 w-80 rounded-2xl bg-popover/95 backdrop-blur-xl border border-border shadow-2xl p-3 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-foreground">
              {t.wsSwitcherTitle}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1 max-h-56 overflow-y-auto">
            {workspacesStore.workspaces.map((ws) => {
              const isSelected = ws.id === activeWorkspace.id;
              const badge = getWorkspaceSyncBadge(ws, t);
              const label =
                ws.id === PERSONAL_WORKSPACE_ID ? t.wsPersonalName : ws.name;
              const isPersonal = ws.id === PERSONAL_WORKSPACE_ID;

              return (
                <div
                  key={ws.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-colors ${
                    isSelected
                      ? "bg-primary/12 border-primary/35 text-foreground"
                      : "bg-card/60 border-border/50 hover:bg-accent/70 text-foreground"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      void onSelectWorkspace(ws.id);
                      setOpen(false);
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                  >
                    <span className="w-4 h-4 flex items-center justify-center shrink-0">
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-primary" />
                      )}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-xs font-semibold truncate">
                        {label}
                      </span>
                      {ws.remark && (
                        <span className="block text-[10px] text-muted-foreground truncate">
                          {ws.remark}
                        </span>
                      )}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md border text-[9.5px] font-mono font-semibold shrink-0 ${badge.tone}`}
                    >
                      {badge.icon}
                      {badge.label}
                    </span>
                    {badge.readOnly && (
                      <span className="px-1 py-0.2 rounded bg-amber-500/15 text-amber-400 border border-amber-500/35 text-[9px] font-mono font-bold shrink-0">
                        {t.wsBadgeReadOnly}
                      </span>
                    )}
                  </button>
                  {onOpenEditConfig && (
                    <button
                      type="button"
                      title={t.wsEditConfigBtn}
                      onClick={() => {
                        setOpen(false);
                        onOpenEditConfig(ws);
                      }}
                      className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer shrink-0"
                    >
                      <Settings className="w-3 h-3" />
                    </button>
                  )}
                  {!isPersonal && (
                    <button
                      type="button"
                      title={t.wsDeleteBtn}
                      onClick={() => {
                        if (
                          window.confirm(
                            t.wsDeleteConfirm.replace("{name}", ws.name),
                          )
                        ) {
                          setBusy(true);
                          setErrorMsg(null);
                          void onDeleteWorkspace(ws.id)
                            .catch((err) => setErrorMsg(String(err)))
                            .finally(() => setBusy(false));
                        }
                      }}
                      className="p-1 rounded-lg text-muted-foreground hover:text-danger hover:bg-danger/15 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {isMobileApp && (
            <div className="px-2.5 py-2 rounded-xl bg-secondary/50 border border-border/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-foreground">
                  {t.wsMobileSyncTitle}
                </div>
                <div className="text-[10px] text-muted-foreground leading-snug">
                  {t.wsMobileSyncHint}
                </div>
              </div>
              <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-mono font-semibold shrink-0">
                {t.wsComingSoon}
              </span>
            </div>
          )}

          <div className="pt-1 border-t border-border/60 space-y-1.5">
            <button
              type="button"
              onClick={() => {
                if (onOpenCreateConfig) {
                  setOpen(false);
                  onOpenCreateConfig();
                } else {
                  setShowCreate((p) => !p);
                }
              }}
              className="w-full h-8 px-2.5 rounded-lg bg-secondary/80 hover:bg-accent border border-border/70 text-[11px] font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-primary" />
              <span>{t.wsNewWorkspaceBtn}</span>
            </button>

            {showCreate && (
              <form
                onSubmit={handleCreateSubmit}
                className="p-2.5 rounded-xl bg-secondary/60 border border-border/70 space-y-2"
              >
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={t.wsNewWorkspaceNamePlaceholder}
                  className="w-full h-8 px-2.5 rounded-lg bg-background border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                />
                <input
                  type="text"
                  value={newRemark}
                  onChange={(e) => setNewRemark(e.target.value)}
                  placeholder={t.wsNewWorkspaceRemarkPlaceholder}
                  className="w-full h-8 px-2.5 rounded-lg bg-background border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="h-7 px-2.5 rounded-lg text-[11px] text-muted-foreground hover:bg-accent cursor-pointer"
                  >
                    {t.termCancelBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={busy || !newName.trim()}
                    className="h-7 px-3 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {t.wsCreateBtn}
                  </button>
                </div>
              </form>
            )}

            {errorMsg && (
              <div className="px-2 py-1 rounded-lg bg-danger/12 border border-danger/30 text-[11px] text-danger break-words">
                {errorMsg}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
