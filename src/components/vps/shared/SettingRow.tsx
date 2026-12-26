import React, { ReactNode } from "react";

// One setting per row; stacks label above control below 640px.
export const SettingRow: React.FC<{
  id?: string;
  label: string;
  description?: string;
  directive?: string;
  effective?: string;
  children: ReactNode;
}> = ({ id, label, description, directive, effective, children }) => (
  <div id={id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0 space-y-0.5">
      <div className="text-sm font-medium text-foreground">{label}</div>
      {description && <div className="text-xs text-muted-foreground">{description}</div>}
      {(directive || effective) && (
        <div className="font-mono text-xs text-muted-foreground break-all">
          {directive}
          {directive && effective ? " " : ""}
          {effective}
        </div>
      )}
    </div>
    <div className="shrink-0 sm:max-w-[60%]">{children}</div>
  </div>
);

export const SettingGroup: React.FC<{
  title: string;
  accent?: "emerald" | "cyan" | "indigo" | "violet" | "amber" | "rose";
  action?: ReactNode;
  children: ReactNode;
}> = ({ title, accent = "emerald", action, children }) => (
  <section
    className={`surface-card card-accent-top card-accent-${accent} rounded-2xl`}
  >
    <div className="px-4 py-2.5 border-b border-border/70 bg-header/45 flex items-center justify-between gap-2">
      <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-foreground/90">
        {title}
      </h2>
      {action && <div className="shrink-0">{action}</div>}
    </div>
    <div className="divide-y divide-border/60">{children}</div>
  </section>
);
