import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Flame, KeyRound, Lock, Users } from "lucide-react";
import {
  AccessKeysSnapshot,
  FirewallSnapshot,
  HostEntry,
  SecuritySectionTab,
  SshdView,
  SshKeyItem,
  VpsProbe,
} from "../../types";
import { StatusBadge, StatusTone } from "./shared/StatusBadge";
import { useVpsResource, VpsCtx } from "./shared/useVpsResource";
import { SshHardeningStudio } from "./SshHardeningStudio";
import { FirewallStudio } from "./FirewallStudio";
import { AccessKeysStudio } from "./AccessKeysStudio";

interface MachineSecurityPanelProps {
  host: HostEntry;
  probe: VpsProbe;
  vps: VpsCtx;
  sshKeys: SshKeyItem[];
  probing: boolean;
  onSaveHost: (host: HostEntry, secret?: string) => Promise<void>;
  onUnlockSudo: (pw: string) => Promise<{ ok: boolean; error?: string }>;
}

export const MachineSecurityPanel: React.FC<MachineSecurityPanelProps> = ({
  host,
  probe,
  vps,
  sshKeys,
  probing,
  onSaveHost,
  onUnlockSudo,
}) => {
  const { t, hostId } = vps;
  const needsSudo = probe.privilege === "none" && probe.osFamily !== "windows";
  const [sudoInput, setSudoInput] = useState("");
  const [sudoError, setSudoError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<SecuritySectionTab>("ssh");

  useEffect(() => {
    setSudoInput("");
    setSudoError(null);
  }, [host.id]);

  const showSsh = probe.support.ssh.level !== "hidden";
  const showFirewall = probe.support.firewall.level !== "hidden";
  const showAccess = probe.support.access.level !== "hidden";

  const sshSkip = probe.support.ssh.reason === "windows_not_admin";
  const fwSkip = probe.support.firewall.reason === "windows_not_admin";

  const sshRes = useVpsResource<SshdView | null>(
    vps,
    (pw) =>
      sshSkip
        ? Promise.resolve(null)
        : invoke<SshdView>("vps_get_sshd_settings", {
            hostId,
            sudoPassword: pw ?? null,
          }),
    !needsSudo && showSsh && !sshSkip,
  );
  const fwRes = useVpsResource<FirewallSnapshot | null>(
    vps,
    (pw) =>
      fwSkip
        ? Promise.resolve(null)
        : invoke<FirewallSnapshot>("vps_get_firewall_snapshot", {
            hostId,
            sudoPassword: pw ?? null,
          }),
    !needsSudo && showFirewall && !fwSkip,
  );
  const accessRes = useVpsResource<AccessKeysSnapshot>(
    vps,
    (pw) =>
      invoke<AccessKeysSnapshot>("vps_get_access_keys_snapshot", {
        hostId,
        sudoPassword: pw ?? null,
      }),
    !needsSudo && showAccess,
  );

  const visibleSections: SecuritySectionTab[] = [
    ...(showSsh ? (["ssh"] as const) : []),
    ...(showFirewall ? (["firewall"] as const) : []),
    ...(showAccess ? (["access"] as const) : []),
  ];
  const currentSection = visibleSections.includes(activeSection)
    ? activeSection
    : visibleSections[0];

  if (needsSudo) {
    const handleUnlock = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!sudoInput) return;
      setSudoError(null);
      const result = await onUnlockSudo(sudoInput);
      if (result.ok) setSudoInput("");
      else if (result.error) setSudoError(result.error);
    };
    return (
      <div className="max-w-md mx-auto py-8">
        <form
          onSubmit={handleUnlock}
          className="surface-card card-accent-top card-accent-amber rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-foreground">
                {t.secSudoCardTitle}
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t.secSudoCardBody.replace("{user}", `${host.user}@${host.hostname}`)}
              </p>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="ui-label" htmlFor="security-sudo-password">
              {t.vpsSudoTitle}
            </label>
            <input
              id="security-sudo-password"
              type="password"
              autoFocus
              autoComplete="current-password"
              className="ui-input"
              value={sudoInput}
              onChange={(e) => setSudoInput(e.target.value)}
            />
            {sudoError && <p className="text-xs text-danger">{sudoError}</p>}
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!sudoInput || probing}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {t.vpsSudoUnlock}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const rootLabels: Record<string, string> = {
    yes: t.vpsSshRootYes,
    "prohibit-password": t.vpsSshRootKeyOnly,
    "forced-commands-only": t.vpsSshRootForced,
    no: t.vpsSshRootNo,
  };

  const sshSettings = sshRes.data?.settings;
  const sshPwOn =
    !!sshSettings &&
    (sshSettings.passwordAuthentication ||
      (probe.support.passwordCoupled && sshSettings.kbdInteractiveAuthentication));
  const sshRootBad =
    !!sshSettings &&
    probe.support.sshRows.permitRootLogin &&
    sshSettings.permitRootLogin === "yes";

  const sshBadge: { tone: StatusTone; text: string } = sshSkip
    ? { tone: "neutral", text: t.secStatusReadOnly }
    : !sshSettings
      ? { tone: "neutral", text: sshRes.loading ? t.secLoadingSummary : "—" }
      : sshPwOn
        ? { tone: "warn", text: t.secStatusPasswordOn }
        : sshRootBad
          ? { tone: "warn", text: t.secStatusNeedsReview }
          : { tone: "ok", text: t.secStatusSafe };

  const sshSummary = sshSkip
    ? t.vpsUnsupportedReasons[probe.support.ssh.reason ?? ""] ?? ""
    : sshSettings
      ? t.secCardSshSummary(
          sshSettings.port,
          rootLabels[sshSettings.permitRootLogin] ?? sshSettings.permitRootLogin,
        )
      : sshRes.loading
        ? t.secLoadingSummary
        : "—";

  const fwSnap = fwRes.data;
  const exposedCount =
    fwSnap?.listeningSockets.filter((s) => s.exposure === "exposed").length ?? 0;
  const uniqueRuleCount = fwSnap
    ? new Set(
        fwSnap.rules.map((r) =>
          [r.rawSpec, r.action, r.toPort, r.protocol, r.fromSource].join("|"),
        ),
      ).size
    : 0;

  const fwBadge: { tone: StatusTone; text: string } = fwSkip
    ? { tone: "neutral", text: t.secStatusReadOnly }
    : probe.firewallEngine === "none"
      ? { tone: "warn", text: t.secStatusFwNone }
      : !fwSnap
        ? { tone: "neutral", text: fwRes.loading ? t.secLoadingSummary : "—" }
        : fwSnap.enabled
          ? { tone: "ok", text: `${t.secStatusFwOn} · ${probe.firewallEngine}` }
          : { tone: "warn", text: t.secStatusFwOff };

  const fwSummary = fwSkip
    ? t.vpsUnsupportedReasons[probe.support.firewall.reason ?? ""] ?? ""
    : fwSnap
      ? t.secCardFwSummary(exposedCount, uniqueRuleCount)
      : fwRes.loading
        ? t.secLoadingSummary
        : "—";

  const accounts = accessRes.data?.accounts ?? [];
  const totalKeys = accounts.reduce(
    (sum, a) => sum + a.authorizedKeys.length,
    0,
  );
  const accessBadge: { tone: StatusTone; text: string } =
    probe.support.access.level === "readOnly"
      ? { tone: "neutral", text: t.secStatusReadOnly }
      : accessRes.data
        ? { tone: "ok", text: `${accounts.length}` }
        : { tone: "neutral", text: accessRes.loading ? t.secLoadingSummary : "—" };

  const accessSummary = accessRes.data
    ? t.secCardUsersSummary(accounts.length, totalKeys)
    : accessRes.loading
      ? t.secLoadingSummary
      : "—";

  const cards: {
    id: SecuritySectionTab;
    title: string;
    icon: React.ReactNode;
    badge: { tone: StatusTone; text: string };
    summary: string;
  }[] = [
    ...(showSsh
      ? [
          {
            id: "ssh" as const,
            title: t.secCardSshTitle,
            icon: <KeyRound className="w-4 h-4 text-emerald-400" />,
            badge: sshBadge,
            summary: sshSummary,
          },
        ]
      : []),
    ...(showFirewall
      ? [
          {
            id: "firewall" as const,
            title: t.secCardFirewallTitle,
            icon: <Flame className="w-4 h-4 text-amber-400" />,
            badge: fwBadge,
            summary: fwSummary,
          },
        ]
      : []),
    ...(showAccess
      ? [
          {
            id: "access" as const,
            title: t.secCardAccessTitle,
            icon: <Users className="w-4 h-4 text-sky-400" />,
            badge: accessBadge,
            summary: accessSummary,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {cards.map((card) => {
          const active = currentSection === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveSection(card.id)}
              className={`surface-card rounded-2xl p-4 text-left space-y-2.5 transition-all cursor-pointer border ${
                active
                  ? "border-primary/70 bg-primary/8 ring-1 ring-primary/25 shadow-sm"
                  : "border-border/80 hover:border-primary/35 hover:bg-accent/35"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold text-foreground min-w-0">
                  {card.icon}
                  <span className="truncate">{card.title}</span>
                </span>
                <StatusBadge tone={card.badge.tone}>{card.badge.text}</StatusBadge>
              </div>
              <p className="text-xs text-muted-foreground truncate">
                {card.summary}
              </p>
            </button>
          );
        })}
      </div>

      {currentSection === "ssh" && (
        <SshHardeningStudio
          key={host.id}
          vps={vps}
          probe={probe}
          host={host}
          onSaveHost={onSaveHost}
          resource={sshRes}
        />
      )}
      {currentSection === "firewall" && (
        <FirewallStudio
          key={host.id}
          vps={vps}
          probe={probe}
          host={host}
          onSaveHost={onSaveHost}
          resource={fwRes}
        />
      )}
      {currentSection === "access" && (
        <AccessKeysStudio
          key={host.id}
          vps={vps}
          probe={probe}
          host={host}
          onSaveHost={onSaveHost}
          sshKeys={sshKeys}
          resource={accessRes}
        />
      )}
    </div>
  );
};
