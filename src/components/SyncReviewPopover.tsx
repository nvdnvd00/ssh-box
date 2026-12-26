import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  CheckCircle2,
  FolderSync,
  GitBranch,
  Lock,
  RefreshCw,
  RotateCcw,
  Settings,
  X,
} from "lucide-react";
import type { AppI18nStrings } from "../i18n";
import type {
  PendingSyncChange,
  SyncScopeConfig,
  WorkspaceMeta,
  WorkspaceSyncStatus,
} from "../types";
import {
  filterDependentSelection,
  normalizeSyncScopes,
} from "../utils/workspaceSync";

interface SyncReviewPopoverProps {
  activeWorkspace: WorkspaceMeta;
  syncStatus: WorkspaceSyncStatus;
  syncing: boolean;
  lastSyncedAt: number | null;
  t: AppI18nStrings;
  onPullOnly: () => void | Promise<void>;
  onSyncSelected: (
    selectedIds: string[],
    commitMessage?: string,
  ) => void | Promise<void>;
  onRevertChange: (changeId: string) => void | Promise<void>;
  onOpenConfig: () => void;
  onClose: () => void;
}

const SCOPE_ORDER: (keyof SyncScopeConfig)[] = [
  "machines",
  "notes",
  "topologies",
  "snippets",
  "portForwards",
  "layouts",
];

function getScopeLabel(scope: keyof SyncScopeConfig, t: AppI18nStrings): string {
  switch (scope) {
    case "machines":
      return t.wsScopeMachines;
    case "notes":
      return t.wsScopeNotes;
    case "topologies":
      return t.wsScopeTopologies;
    case "snippets":
      return t.wsScopeSnippets;
    case "portForwards":
      return t.wsScopePortForwards;
    case "layouts":
      return t.wsScopeLayouts;
  }
}

export const SyncReviewPopover: React.FC<SyncReviewPopoverProps> = ({
  activeWorkspace,
  syncStatus,
  syncing,
  lastSyncedAt,
  t,
  onPullOnly,
  onSyncSelected,
  onRevertChange,
  onOpenConfig,
  onClose,
}) => {
  const isGit = activeWorkspace.sync.kind === "git";
  const readOnly =
    syncStatus.readOnly ||
    (activeWorkspace.sync.kind !== "localOnly" &&
      activeWorkspace.sync.readOnly);
  const scopes = useMemo(
    () =>
      normalizeSyncScopes(
        activeWorkspace.sync.kind !== "localOnly"
          ? activeWorkspace.sync.syncScopes
          : undefined,
      ),
    [activeWorkspace.sync],
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(syncStatus.changes.map((c) => c.id)),
  );
  const [knownIds, setKnownIds] = useState<Set<string>>(
    () => new Set(syncStatus.changes.map((c) => c.id)),
  );
  const [commitMessage, setCommitMessage] = useState("");
  const [revertingId, setRevertingId] = useState<string | null>(null);

  // Add newly discovered pending changes as selected while keeping user's unchecked items unchecked
  useEffect(() => {
    const currentIds = new Set(syncStatus.changes.map((c) => c.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const id of currentIds) {
        if (!knownIds.has(id) || prev.has(id)) {
          next.add(id);
        }
      }
      return next;
    });
    setKnownIds(currentIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncStatus.changes]);

  const grouped = useMemo(() => {
    const map = new Map<keyof SyncScopeConfig, PendingSyncChange[]>();
    for (const scope of SCOPE_ORDER) {
      const items = syncStatus.changes.filter((c) => c.scope === scope);
      if (items.length > 0) map.set(scope, items);
    }
    return map;
  }, [syncStatus.changes]);

  const selectedCount = selectedIds.size;

  const handleToggle = (id: string, checked: boolean) => {
    setSelectedIds((prev) =>
      filterDependentSelection(syncStatus.changes, prev, id, checked),
    );
  };

  const handleRevert = async (change: PendingSyncChange) => {
    if (
      !window.confirm(
        t.wsReviewRevertConfirm.replace("{name}", change.entityName),
      )
    ) {
      return;
    }
    setRevertingId(change.id);
    try {
      await onRevertChange(change.id);
    } finally {
      setRevertingId(null);
    }
  };

  const actionMeta = (action: PendingSyncChange["action"]) => {
    switch (action) {
      case "added":
        return {
          symbol: "+",
          label: t.wsReviewActionAdded,
          cls: "text-emerald-400 bg-emerald-500/12 border-emerald-500/30",
        };
      case "deleted":
        return {
          symbol: "−",
          label: t.wsReviewActionDeleted,
          cls: "text-danger bg-danger/12 border-danger/30",
        };
      case "modified":
      default:
        return {
          symbol: "~",
          label: t.wsReviewActionModified,
          cls: "text-amber-400 bg-amber-500/12 border-amber-500/30",
        };
    }
  };

  return (
    <div className="titlebar-sheet absolute left-0 top-full mt-2 z-50 w-[380px] max-w-[92vw] rounded-2xl bg-popover/95 backdrop-blur-xl border border-border shadow-2xl p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            {isGit ? (
              <GitBranch className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            ) : (
              <FolderSync className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{t.wsReviewTitle}</span>
          </div>
          <div className="text-[10.5px] text-muted-foreground truncate mt-0.5">
            {activeWorkspace.name}
            {lastSyncedAt
              ? ` · ${t.wsLastSyncedLabel} ${new Date(lastSyncedAt).toLocaleTimeString()}`
              : ""}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Active scopes bar */}
      <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-secondary/45 border border-border/60">
        <div className="flex items-center flex-wrap gap-1 min-w-0">
          {SCOPE_ORDER.map((scope) => (
            <span
              key={scope}
              className={`px-1.5 py-0.2 rounded text-[9.5px] font-mono border ${
                scopes[scope]
                  ? "bg-primary/10 text-primary border-primary/25"
                  : "bg-background/50 text-muted-foreground/60 border-border/50 line-through"
              }`}
            >
              {scope}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenConfig();
          }}
          title={t.wsReviewConfigureScopes}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer shrink-0"
        >
          <Settings className="w-3 h-3" />
        </button>
      </div>

      {readOnly && (
        <div className="px-2.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-400 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.wsReviewReadOnlyHint}</span>
        </div>
      )}

      {/* Pending changes list */}
      {syncStatus.changes.length === 0 ? (
        <div className="py-5 px-3 rounded-xl bg-secondary/30 border border-border/50 text-center space-y-1">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto" />
          <div className="text-xs font-medium text-foreground">
            {t.wsReviewUpToDate}
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          {!readOnly && (
            <div className="flex items-center justify-between px-1 text-[10.5px] text-muted-foreground">
              <span className="font-mono tabular-nums">
                {selectedCount}/{syncStatus.changes.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(new Set(syncStatus.changes.map((c) => c.id)))
                  }
                  className="hover:text-foreground cursor-pointer"
                >
                  {t.wsReviewSelectAll}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="hover:text-foreground cursor-pointer"
                >
                  {t.wsReviewClearAll}
                </button>
              </div>
            </div>
          )}

          <div className="max-h-64 overflow-y-auto space-y-2 pr-0.5">
            {Array.from(grouped.entries()).map(([scope, items]) => (
              <div key={scope} className="space-y-1">
                <div className="px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {getScopeLabel(scope, t)} ({items.length})
                </div>
                {items.map((item) => {
                  const checked = selectedIds.has(item.id);
                  const badge = actionMeta(item.action);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-card/70 border border-border/55 hover:bg-accent/50"
                    >
                      {!readOnly && (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            handleToggle(item.id, e.target.checked)
                          }
                          className="rounded border-border shrink-0 cursor-pointer"
                        />
                      )}
                      <span
                        title={badge.label}
                        className={`w-4 h-4 rounded border inline-flex items-center justify-center text-[10px] font-mono font-bold shrink-0 ${badge.cls}`}
                      >
                        {badge.symbol}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[11.5px] font-medium text-foreground truncate">
                          {item.entityName}
                        </div>
                        {item.detail && (
                          <div className="text-[10px] text-muted-foreground font-mono truncate">
                            {item.detail}
                          </div>
                        )}
                      </div>
                      {syncStatus.hasBase && !readOnly && (
                        <button
                          type="button"
                          disabled={revertingId === item.id || syncing}
                          onClick={() => void handleRevert(item)}
                          title={t.wsReviewRevertBtn}
                          className="p-1 rounded-md text-muted-foreground hover:text-amber-400 hover:bg-amber-500/12 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {isGit && !readOnly && selectedCount > 0 && (
        <input
          type="text"
          value={commitMessage}
          onChange={(e) => setCommitMessage(e.target.value)}
          placeholder={t.wsReviewCommitPlaceholder}
          className="w-full h-8 px-2.5 rounded-lg bg-background border border-border text-[11px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
        />
      )}

      <div className="pt-1 border-t border-border/60 flex items-center gap-2">
        <button
          type="button"
          disabled={syncing}
          onClick={() => {
            onClose();
            void onPullOnly();
          }}
          className="flex-1 h-8 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border text-[11px] font-medium text-foreground inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <ArrowDownToLine className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="truncate">{t.wsReviewPullOnlyBtn}</span>
        </button>

        {!readOnly && selectedCount > 0 && (
          <button
            type="button"
            disabled={syncing}
            onClick={() => {
              const ids = Array.from(selectedIds);
              const msg = commitMessage.trim() || undefined;
              setCommitMessage("");
              onClose();
              void onSyncSelected(ids, msg);
            }}
            className="flex-1 h-8 px-2.5 rounded-lg bg-primary hover:opacity-90 text-primary-foreground text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncing ? "animate-spin" : ""}`} />
            <span className="truncate">
              {t.wsReviewSyncSelectedBtn.replace("{n}", String(selectedCount))}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
