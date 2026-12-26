import React, { useEffect, useState } from "react";
import { ShieldAlert, X } from "lucide-react";
import type { AppI18nStrings } from "../i18n";
import type { SecretGuardFinding } from "../types";

interface SecretGuardModalProps {
  findings: SecretGuardFinding[];
  t: AppI18nStrings;
  onCancel: () => void;
  onOverridePush: (overrideIds: string[]) => Promise<void>;
}

export const SecretGuardModal: React.FC<SecretGuardModalProps> = ({
  findings,
  t,
  onCancel,
  onOverridePush,
}) => {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setChecked({});
  }, [findings]);

  if (findings.length === 0) return null;

  const allConfirmed = findings.every((f) => Boolean(checked[f.id]));

  const handleOverride = async () => {
    if (!allConfirmed || submitting) return;
    setSubmitting(true);
    try {
      await onOverridePush(findings.map((f) => f.id));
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
        className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-2xl bg-card border border-danger/40 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-border/80 flex items-center justify-between bg-danger/10 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-danger" />
            <h2 className="text-sm font-semibold text-foreground">
              {t.wsSecretGuardTitle} ({findings.length})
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

        <div className="px-5 pt-3 shrink-0">
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.wsSecretGuardDesc}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {findings.map((f) => (
            <div
              key={f.id}
              className="p-3 rounded-xl bg-secondary/50 border border-border/70 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono font-semibold text-foreground truncate">
                  {f.file}:{f.line}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/30 font-mono text-[10px] shrink-0">
                  {f.ruleId}
                </span>
              </div>
              <pre className="px-2.5 py-1.5 rounded-lg bg-background/80 border border-border/60 text-[11px] font-mono text-amber-300 overflow-x-auto">
                {f.maskedPreview}
              </pre>
              <label className="inline-flex items-center gap-2 text-[11px] text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(checked[f.id])}
                  onChange={(e) =>
                    setChecked((prev) => ({
                      ...prev,
                      [f.id]: e.target.checked,
                    }))
                  }
                  className="rounded border-border"
                />
                <span>{t.wsSecretGuardOverrideCheck}</span>
              </label>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-border/80 flex items-center justify-between gap-2 bg-header/50 shrink-0">
          <button
            type="button"
            disabled={!allConfirmed || submitting}
            onClick={handleOverride}
            className="h-9 px-3.5 rounded-xl bg-danger/15 text-danger border border-danger/35 text-xs font-semibold hover:bg-danger/25 disabled:opacity-40 cursor-pointer"
          >
            {t.wsSecretGuardPushAnyway}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            {t.wsSecretGuardGoBack}
          </button>
        </div>
      </div>
    </div>
  );
};
