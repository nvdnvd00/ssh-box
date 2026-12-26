import React, { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Plus, X } from "lucide-react";
import { FirewallRuleItem, FirewallSnapshot } from "../../types";
import { SelectField } from "../SelectField";
import { Switch } from "./shared/Switch";
import { SettingGroup, SettingRow } from "./shared/SettingRow";
import { StatusBadge, StatusTone } from "./shared/StatusBadge";
import { ConfirmButton } from "./shared/ConfirmButton";
import { ChangePreviewDialog, PendingChange } from "./shared/ChangePreviewDialog";
import { Notice } from "./shared/Notice";
import { parseVpsError, vpsErrorText } from "./shared/errors";
import { VpsResourceState, VpsStudioProps } from "./shared/useVpsResource";

const EXPOSURE_TONE: Record<string, StatusTone> = {
  exposed: "warn",
  restricted: "ok",
  blocked: "neutral",
  loopback: "neutral",
  unknown: "neutral",
};

const QUICK_PRESETS = [
  { id: "http", label: "HTTP 80", port: "80", proto: "tcp" },
  { id: "https", label: "HTTPS 443", port: "443", proto: "tcp" },
  { id: "mysql", label: "MySQL 3306", port: "3306", proto: "tcp" },
  { id: "postgres", label: "PostgreSQL 5432", port: "5432", proto: "tcp" },
] as const;

const QUICK_BTN =
  "shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-border/70 bg-secondary/70 hover:bg-accent text-foreground transition-colors cursor-pointer";

interface Pending {
  change: PendingChange;
  run: (sudoPassword: string | null) => Promise<FirewallSnapshot>;
}

export const FirewallStudio: React.FC<
  VpsStudioProps & { resource: VpsResourceState<FirewallSnapshot | null> }
> = ({ vps, probe, resource: res }) => {
  const { t, hostId } = vps;
  const skipRead = probe.support.firewall.reason === "windows_not_admin";
  const [pending, setPending] = useState<Pending | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    action: "allow",
    source: "",
    port: "",
    proto: "tcp",
  });

  const engine = probe.firewallEngine;
  const { reason } = probe.support.firewall;
  const writable = probe.support.firewall.level === "full";
  const snap = res.data;
  const anywhere = (src: string) =>
    /^(any|anywhere|0\.0\.0\.0\/0|::\/0)?$/i.test(src.trim())
      ? t.vpsFwAnywhere
      : src;

  const ask = (change: PendingChange, run: Pending["run"]) => {
    setBlocked(null);
    setPending({ change, run });
  };
  const apply = async () => {
    if (!pending) return;
    setApplying(true);
    try {
      const next = await pending.run(vps.sudoPassword ?? null);
      await res.mutate(async () => next);
      setPending(null);
      setAddOpen(false);
      setForm({ action: "allow", source: "", port: "", proto: "tcp" });
    } catch (e) {
      if (parseVpsError(e).code === "LOCKOUT_BLOCKED")
        setBlocked(vpsErrorText(t, e));
      else {
        setPending(null);
        res.failWrite(e);
      }
    } finally {
      setApplying(false);
    }
  };
  const remove = async (rule: FirewallRuleItem) => {
    await res.mutate((pw) =>
      invoke<FirewallSnapshot>("vps_delete_firewall_rule", {
        hostId,
        rule,
        sudoPassword: pw ?? null,
      }),
    );
  };

  if (res.loading && !snap)
    return <p className="text-sm text-muted-foreground">{t.vpsCommonLoading}</p>;
  if (skipRead)
    return <Notice tone="warn">{t.vpsUnsupportedReasons[reason!] ?? reason}</Notice>;
  if (!snap)
    return res.error ? <Notice tone="danger">{res.error}</Notice> : null;

  const rowKey = (r: FirewallRuleItem) =>
    [r.rawSpec, r.action, r.toPort, r.protocol, r.fromSource].join("|");
  const rules = snap.rules.filter(
    (r, i, all) => all.findIndex((o) => rowKey(o) === rowKey(r)) === i,
  );
  const isWindows = engine === "windows";
  const ruleName = (r: FirewallRuleItem) =>
    isWindows && /^(@|ms-resource:)/.test(r.rawSpec)
      ? t.vpsFwUnnamedRule
      : r.rawSpec;
  const portMissing = isWindows && !form.port.trim();
  const actionOptions = (
    isWindows ? ["allow", "deny"] : ["allow", "limit", "deny", "reject"]
  ).map((a) => ({ value: a, label: t.vpsFwActions[a] }));
  const protoOptions = [
    { value: "tcp", label: "TCP" },
    { value: "udp", label: "UDP" },
    { value: "any", label: t.vpsFwAny },
  ];
  const describe = (action: string, port: string, proto: string, source: string) =>
    `${t.vpsFwActions[action.toLowerCase()] ?? action} ${port || t.vpsFwAllPorts}${port && proto !== "any" ? `/${proto}` : ""} · ${t.vpsFwFrom.replace("{s}", anywhere(source))}`;

  const quickRule = (action: string, port: number, proto: string, source: string) =>
    ask(
      {
        label: describe(action, String(port), proto, source),
        from: "",
        to: describe(action, String(port), proto, source),
      },
      (pw) =>
        invoke<FirewallSnapshot>("vps_add_firewall_rule", {
          hostId,
          action,
          source: source || "any",
          port: String(port),
          proto: proto || "tcp",
          sudoPassword: pw,
        }),
    );

  const clientIp = probe.context.clientIp;
  const activePreset = QUICK_PRESETS.find(
    (p) => form.port === p.port && form.proto === p.proto && form.action === "allow",
  )?.id;

  return (
    <div className="space-y-4">
      {res.error && <Notice tone="danger">{res.error}</Notice>}
      {engine === "none" && <Notice tone="warn">{t.vpsFwNoEngine}</Notice>}
      {reason && (
        <Notice tone="warn">{t.vpsUnsupportedReasons[reason] ?? reason}</Notice>
      )}
      {snap.enabled && !snap.ipv6Filtered && (
        <Notice tone="warn">{t.vpsFwIpv6Off}</Notice>
      )}

      <section className="surface-card card-accent-top card-accent-emerald rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Switch
            label={t.vpsFwEnabled}
            checked={snap.enabled}
            disabled={!writable}
            onChange={(enable) =>
              ask(
                {
                  label: t.vpsFwEnabled,
                  from: snap.enabled ? t.vpsFwOn : t.vpsFwOff,
                  to: enable ? t.vpsFwOn : t.vpsFwOff,
                },
                (pw) =>
                  invoke<FirewallSnapshot>("vps_set_firewall_state", {
                    hostId,
                    enable,
                    sudoPassword: pw,
                  }),
              )
            }
          />
          <div>
            <div className="text-sm font-semibold text-foreground">
              {t.vpsFwEnabled}
            </div>
            <div className="text-xs text-muted-foreground">
              {snap.enabled ? t.secStatusFwOn : t.secStatusFwOff}
            </div>
          </div>
        </div>
        <StatusBadge tone={writable ? "ok" : "neutral"}>{engine}</StatusBadge>
      </section>

      <SettingGroup title={t.vpsFwPortsTitle} accent="cyan">
        {snap.listeningSockets.length === 0 && (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            {t.vpsFwNoPorts}
          </p>
        )}
        {snap.listeningSockets.map((s) => {
          const isSshPort = s.port === probe.context.serverPort;
          const canQuickAct = writable && s.exposure !== "loopback";
          return (
            <SettingRow
              key={`${s.protocol}-${s.bindAddr}-${s.port}`}
              label={`${s.port}/${s.protocol}${s.processName ? ` · ${s.processName}` : ""}`}
              directive={s.bindAddr}
            >
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {canQuickAct && isSshPort && (
                  <StatusBadge tone="ok">{t.vpsFwCurrentSshPort}</StatusBadge>
                )}
                <StatusBadge tone={EXPOSURE_TONE[s.exposure] ?? "neutral"}>
                  {t.vpsFwExposure[s.exposure] ?? s.exposure}
                </StatusBadge>
                {canQuickAct && !isSshPort && s.exposure === "exposed" && (
                  <>
                    {clientIp && (
                      <button
                        type="button"
                        onClick={() =>
                          quickRule("allow", s.port, s.protocol, clientIp)
                        }
                        className={QUICK_BTN}
                      >
                        {t.vpsFwQuickOnlyMyIp}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => quickRule("deny", s.port, s.protocol, "any")}
                      className="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-danger/35 bg-danger/10 hover:bg-danger/20 text-danger transition-colors cursor-pointer"
                    >
                      {t.vpsFwQuickBlock}
                    </button>
                  </>
                )}
                {canQuickAct && !isSshPort && s.exposure === "blocked" && (
                  <button
                    type="button"
                    onClick={() => quickRule("allow", s.port, s.protocol, "any")}
                    className={QUICK_BTN}
                  >
                    {t.vpsFwQuickAllow}
                  </button>
                )}
              </div>
            </SettingRow>
          );
        })}
      </SettingGroup>

      <SettingGroup
        title={t.vpsFwRulesTitle}
        action={
          writable ? (
            <button
              type="button"
              onClick={() => {
                setForm({ action: "allow", source: "", port: "", proto: "tcp" });
                setAddOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary text-primary-foreground hover:opacity-90 cursor-pointer transition-opacity"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.vpsFwAddRuleBtn}</span>
            </button>
          ) : undefined
        }
      >
        {rules.length === 0 && (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            {t.vpsFwNoRules}
          </p>
        )}
        {rules.map((r) => (
          <SettingRow
            key={rowKey(r)}
            label={describe(
              r.action,
              r.toPort === "Anywhere" ? "" : r.toPort.replace(/\/(tcp|udp)$/, ""),
              r.protocol,
              r.fromSource,
            )}
            directive={ruleName(r)}
          >
            {writable && (engine !== "windows" || r.comment === "ssh-box") && (
              <ConfirmButton
                label={t.vpsFwDelete}
                confirmLabel={t.vpsFwDeleteConfirm}
                cancelLabel={t.vpsCommonCancel}
                onConfirm={() => remove(r)}
              />
            )}
          </SettingRow>
        ))}
      </SettingGroup>

      {addOpen && writable && (
        <div className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="ui-modal-content w-full max-w-lg rounded-2xl bg-popover border border-border shadow-2xl">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                {t.vpsFwAddTitle}
              </h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="space-y-1.5">
                <span className="ui-label">{t.vpsFwPresetLabel}</span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          action: "allow",
                          port: p.port,
                          proto: p.proto,
                        }))
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                        activePreset === p.id
                          ? "bg-primary text-primary-foreground border-primary"
                          : "border-border/70 text-muted-foreground hover:text-foreground hover:bg-accent/60"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({ ...f, port: "", proto: "tcp" }))
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                      !activePreset
                        ? "bg-secondary text-foreground border-border"
                        : "border-border/70 text-muted-foreground hover:text-foreground hover:bg-accent/60"
                    }`}
                  >
                    {t.vpsFwPresetCustom}
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="ui-label">{t.vpsFwAction}</span>
                  <SelectField
                    size="sm"
                    value={form.action}
                    options={actionOptions}
                    onChange={(action) => setForm({ ...form, action })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="ui-label">{t.vpsFwProto}</span>
                  <SelectField
                    size="sm"
                    value={form.proto}
                    options={protoOptions}
                    onChange={(proto) => setForm({ ...form, proto })}
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="ui-label">
                    {isWindows ? t.vpsFwPortOnly : t.vpsFwPort}
                  </span>
                  <input
                    className="ui-input font-mono"
                    inputMode="numeric"
                    value={form.port}
                    onChange={(e) => setForm({ ...form, port: e.target.value })}
                  />
                  {portMissing && (
                    <span className="text-xs text-muted-foreground">
                      {t.vpsUnsupportedReasons.windows_port_required}
                    </span>
                  )}
                </label>
                <div className="space-y-1.5 sm:col-span-2">
                  <span className="ui-label">{t.vpsFwSource}</span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, source: "" })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                        !form.source.trim()
                          ? "bg-primary/15 text-foreground border-primary/40"
                          : "border-border/70 text-muted-foreground hover:text-foreground hover:bg-accent/60"
                      }`}
                    >
                      {t.vpsFwSourceAnywhere}
                    </button>
                    {clientIp && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, source: clientIp })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                          form.source === clientIp
                            ? "bg-primary/15 text-foreground border-primary/40"
                            : "border-border/70 text-muted-foreground hover:text-foreground hover:bg-accent/60"
                        }`}
                      >
                        {t.vpsFwMyIp} ({clientIp})
                      </button>
                    )}
                  </div>
                  <input
                    className="ui-input font-mono"
                    value={form.source}
                    placeholder={t.vpsFwAnywhere}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-border flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium border border-border/60 text-muted-foreground hover:text-foreground hover:bg-accent/70 cursor-pointer"
              >
                {t.vpsCommonCancel}
              </button>
              <button
                type="button"
                disabled={portMissing}
                onClick={() =>
                  ask(
                    {
                      label: t.vpsFwAddTitle,
                      from: "",
                      to: describe(form.action, form.port, form.proto, form.source),
                    },
                    (pw) =>
                      invoke<FirewallSnapshot>("vps_add_firewall_rule", {
                        hostId,
                        action: form.action,
                        source: form.source || "any",
                        port: form.port || "any",
                        proto: form.proto,
                        sudoPassword: pw,
                      }),
                  )
                }
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t.vpsFwAdd}
              </button>
            </div>
          </div>
        </div>
      )}

      <ChangePreviewDialog
        t={t}
        open={!!pending}
        changes={pending ? [pending.change] : []}
        blockedReason={blocked}
        applying={applying}
        onCancel={() => setPending(null)}
        onApply={apply}
      />
    </div>
  );
};
