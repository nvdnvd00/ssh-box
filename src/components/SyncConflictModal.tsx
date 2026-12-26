import React, { useEffect, useState } from "react";
import { GitMerge, X } from "lucide-react";
import type { AppI18nStrings } from "../i18n";
import type {
  SyncConflict,
  SyncConflictResolution,
  SyncConflictResolutionChoice,
} from "../types";

interface SyncConflictModalProps {
  conflicts: SyncConflict[];
  t: AppI18nStrings;
  onCancel: () => void;
  onResolve: (resolutions: SyncConflictResolution[]) => Promise<void>;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({
  conflicts,
  t,
  onCancel,
  onResolve,
}) => {
  const [choices, setChoices] = useState<
    Record<string, SyncConflictResolutionChoice>
  >({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setChoices({});
  }, [conflicts]);

  if (conflicts.length === 0) return null;

  const allChosen = conflicts.every((c) => Boolean(choices[c.id]));

  const setAll = (choice: SyncConflictResolutionChoice) => {
    const next: Record<string, SyncConflictResolutionChoice> = {};
    for (const c of conflicts) next[c.id] = choice;
    setChoices(next);
  };

  const handleApply = async () => {
    if (!allChosen || submitting) return;
    setSubmitting(true);
    try {
      const resolutions: SyncConflictResolution[] = conflicts.map((c) => ({
        conflictId: c.id,
        choice: choices[c.id],
      }));
      await onResolve(resolutions);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-card border border-border shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-border/80 flex items-center justify-between bg-header/70 shrink-0">
          <div className="flex items-center gap-2">
            <GitMerge className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-foreground">
              {t.wsConflictTitle} ({conflicts.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <p className="text-xs text-muted-foreground">{t.wsConflictDesc}</p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAll("keepLocal")}
              className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border text-[11px] font-medium text-foreground cursor-pointer"
            >
              {t.wsConflictAllLocal}
            </button>
            <button
              type="button"
              onClick={() => setAll("takeRemote")}
              className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border text-[11px] font-medium text-foreground cursor-pointer"
            >
              {t.wsConflictAllRemote}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {conflicts.map((conflict) => {
            const selected = choices[conflict.id];
            return (
              <div
                key={conflict.id}
                className="p-3.5 rounded-xl bg-secondary/45 border border-border/70 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-mono">
                      {conflict.kind}
                    </span>
                    <span className="text-xs font-semibold text-foreground truncate">
                      {conflict.entityName}
                    </span>
                    {conflict.field && (
                      <span className="text-[11px] font-mono text-muted-foreground">
                        .{conflict.field}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-lg bg-background/80 border border-border/60 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                      {t.wsConflictLocalLabel}
                    </div>
                    <div className="text-[11px] font-mono text-foreground break-words">
                      {conflict.localPreview}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-background/80 border border-border/60 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                      {t.wsConflictRemoteLabel}
                    </div>
                    <div className="text-[11px] font-mono text-foreground break-words">
                      {conflict.remotePreview}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() =>
                      setChoices((prev) => ({
                        ...prev,
                        [conflict.id]: "keepLocal",
                      }))
                    }
                    className={`h-7 px-3 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      selected === "keepLocal"
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-secondary hover:bg-accent text-foreground border-border"
                    }`}
                  >
                    {t.wsConflictKeepLocal}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setChoices((prev) => ({
                        ...prev,
                        [conflict.id]: "takeRemote",
                      }))
                    }
                    className={`h-7 px-3 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      selected === "takeRemote"
                        ? "bg-emerald-500 text-white border-emerald-500"
                        : "bg-secondary hover:bg-accent text-foreground border-border"
                    }`}
                  >
                    {t.wsConflictTakeRemote}
                  </button>
                  {conflict.allowKeepBothCopy && (
                    <button
                      type="button"
                      onClick={() =>
                        setChoices((prev) => ({
                          ...prev,
                          [conflict.id]: "keepBothCopy",
                        }))
                      }
                      className={`h-7 px-3 rounded-lg text-[11px] font-medium border cursor-pointer ${
                        selected === "keepBothCopy"
                          ? "bg-sky-500 text-white border-sky-500"
                          : "bg-secondary hover:bg-accent text-foreground border-border"
                      }`}
                    >
                      {t.wsConflictKeepBoth}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 border-t border-border/80 flex items-center justify-end gap-2 bg-header/50 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-3.5 rounded-xl bg-secondary text-xs font-medium text-foreground hover:bg-accent cursor-pointer"
          >
            {t.termCancelBtn}
          </button>
          <button
            type="button"
            disabled={!allChosen || submitting}
            onClick={handleApply}
            className="h-9 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {t.wsConflictApplyBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
