import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RefreshCw } from "lucide-react";
import { HostEntry, HostOs, PrivilegeLevel, ResourcesStoreData, VpsProbe, VpsStudioTab } from "../types";
import { AppSettingsConfig } from "../themes";
import { getI18n } from "../i18n";
import { SelectField } from "./SelectField";
import { NavReturnPill } from "./NavReturnPill";
import { StatusBadge, StatusTone } from "./vps/shared/StatusBadge";
import { vpsErrorText } from "./vps/shared/errors";
import { VpsCtx } from "./vps/shared/useVpsResource";
import { Notice } from "./vps/shared/Notice";
import { SshHardeningStudio } from "./vps/SshHardeningStudio";
import { FirewallStudio } from "./vps/FirewallStudio";
import { AccessKeysStudio } from "./vps/AccessKeysStudio";
import { InstallerStudio } from "./vps/InstallerStudio";

interface VpsConfigWorkspaceProps {
  hosts: HostEntry[];
  resources: ResourcesStoreData;
  activeHostId: string;
  appSettings?: AppSettingsConfig;
  returnLabel?: string | null;
  returnTooltip?: string;
  onBack?: () => void;
  initialStudio?: VpsStudioTab;
  onChangeStudio?: (hostId: string, studio: VpsStudioTab) => void;
  onSelectHost?: (hostId: string) => void;
  onSaveHost: (host: HostEntry, secret?: string) => Promise<void>;
  onConnectHostTerminal?: (host: HostEntry) => void;
}

const PRIVILEGE_TONE: Record<PrivilegeLevel, StatusTone> = {
  root: "ok",
  sudoNoPassword: "ok",
  sudoPassword: "ok",
  admin: "ok",
  none: "warn",
};

export const VpsConfigWorkspace: React.FC<VpsConfigWorkspaceProps> = ({
  hosts,
  resources,
  activeHostId,
  appSettings,
  returnLabel,
  returnTooltip,
  onBack,
  initialStudio,
  onChangeStudio,
  onSelectHost,
  onSaveHost,
}) => {
  const t = getI18n(appSettings?.language);
  const pickInitial = () =>
    activeHostId === "local" || hosts.some((h) => h.id === activeHostId) ? activeHostId : (hosts[0]?.id ?? "local");
  const [selectedHostId, setSelectedHostId] = useState<string>(pickInitial);
  useEffect(() => {
    if (activeHostId === "local" || hosts.some((h) => h.id === activeHostId)) setSelectedHostId(activeHostId);
  }, [activeHostId, hosts]);

  const [activeStudio, setActiveStudio] = useState<VpsStudioTab>(
    initialStudio ?? "ssh",
  );
  const [probes, setProbes] = useState<Record<string, VpsProbe>>({});
  // Sudo passwords live only in this component's memory (spec §5).
  const [sudoPasswords, setSudoPasswords] = useState<Record<string, string>>({});
  const [probing, setProbing] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [sudoOpen, setSudoOpen] = useState(false);
  const [sudoInput, setSudoInput] = useState("");
  const [sudoError, setSudoError] = useState<string | null>(null);

  const host = hosts.find((h) => h.id === selectedHostId) ?? null;
  const isLocal = !host || host.id === "local";
  const probe = host ? probes[host.id] : undefined;
  const hostKey = isLocal ? "local" : host.id;
  useEffect(() => {
    if (initialStudio) setActiveStudio(initialStudio);
  }, [initialStudio, hostKey]);
  const sudoPassword = sudoPasswords[hostKey];
  const [localOs, setLocalOs] = useState<HostOs | null>(null);
  const [localOsError, setLocalOsError] = useState<string | null>(null);
  useEffect(() => {
    if (isLocal && !localOs) invoke<HostOs>("installer_local_os").then(setLocalOs).catch((e) => setLocalOsError(vpsErrorText(t, e)));
  }, [isLocal, localOs]);
  // A slow probe of a host the user has already left must not touch the current host's state.
  const selectedRef = useRef(selectedHostId);
  selectedRef.current = selectedHostId;

  const runProbe = useCallback(
    async (hostId: string, password?: string) => {
      setProbing(true);
      setProbeError(null);
      try {
        const result = await invoke<VpsProbe>("vps_probe", { hostId, sudoPassword: password ?? null });
        setProbes((prev) => ({ ...prev, [hostId]: result }));
        return result;
      } finally {
        if (selectedRef.current === hostId) setProbing(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!host || isLocal) return;
    runProbe(host.id, sudoPasswords[host.id]).catch((e) => {
      if (selectedRef.current === host.id) setProbeError(vpsErrorText(t, e));
    });
    // Re-probe only when the host changes; unlocking sudo probes explicitly.
  }, [host?.id, isLocal]);

  const unlockSudo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!host && !isLocal) return;
    if (!sudoInput) return;
    setSudoError(null);
    if (isLocal) {
      // Validated by the next installer action (SUDO_DENIED surfaces there).
      setSudoPasswords((prev) => ({ ...prev, local: sudoInput }));
      setSudoOpen(false);
      setSudoInput("");
      return;
    }
    if (!host) return;
    try {
      const result = await runProbe(host.id, sudoInput);
      if (result.privilege === "none") {
        setSudoError(t.vpsErrSudoDenied);
        return;
      }
      setSudoPasswords((prev) => ({ ...prev, [host.id]: sudoInput }));
      setSudoOpen(false);
      setSudoInput("");
    } catch (err) {
      setSudoError(vpsErrorText(t, err));
    }
  };

  const vps: VpsCtx = useMemo(
    () => ({ hostId: hostKey, sudoPassword, requestSudo: () => {
        if (hostKey === "local") setSudoPasswords(({ local: _drop, ...rest }) => rest);
        setSudoOpen(true);
      }, t }),
    [hostKey, sudoPassword, t],
  );

  const privilegeLabel: Record<PrivilegeLevel, string> = {
    root: t.vpsPrivRoot,
    sudoNoPassword: t.vpsPrivSudoNoPassword,
    sudoPassword: t.vpsPrivSudoPassword,
    admin: t.vpsPrivAdmin,
    none: t.vpsPrivNone,
  };
  const allTabs: { id: VpsStudioTab; label: string }[] = [
    { id: "ssh", label: t.vpsTabSsh },
    { id: "firewall", label: t.vpsTabFirewall },
    { id: "access", label: t.vpsTabAccess },
    { id: "installer", label: t.vpsTabInstaller },
  ];
  const tabs = probe ? allTabs.filter((tab) => tab.id === "installer" || probe.support[tab.id].level !== "hidden") : [];
  const studio = tabs.some((tab) => tab.id === activeStudio) ? activeStudio : tabs[0]?.id;

  return (
    <div className="flex flex-col h-full min-w-0">
      <div className="border-b border-border/70 bg-header/70 backdrop-blur-md px-4 sm:px-6 py-3">
        <div className="max-w-5xl mx-auto w-full flex flex-wrap items-center gap-x-3 gap-y-2">
        {returnLabel && onBack && (
          <>
            <NavReturnPill
              label={returnLabel}
              tooltip={returnTooltip}
              onBack={onBack}
            />
            <span
              aria-hidden="true"
              className="hidden sm:block w-px h-5 bg-border/70 shrink-0"
            />
          </>
        )}
        <SelectField
          size="sm"
          className="w-full sm:w-64"
          value={selectedHostId}
          placeholder={t.vpsShellSelectHost}
          options={[{ value: "local", label: t.vpsSudoLocalLabel }, ...hosts.map((h) => ({ value: h.id, label: h.alias || h.hostname }))]}
          onChange={(id) => {
            setSelectedHostId(id);
            onSelectHost?.(id);
          }}
        />
        {host && !isLocal && (
          <span className="font-mono tabular-nums text-xs text-muted-foreground break-all">
            {host.user}@{host.hostname}:{host.port}
            {probe ? ` · ${probe.osId} ${probe.osVersion}` : ""}
          </span>
        )}
        {probe && (
          <StatusBadge tone={PRIVILEGE_TONE[probe.privilege]}>
            {/* Windows has no sudo: a non-admin login is simply a standard account. */}
            {probe.osFamily === "windows" && probe.privilege === "none" ? t.vpsPrivStandard : privilegeLabel[probe.privilege]}
          </StatusBadge>
        )}
        {probe?.privilege === "none" && probe.osFamily !== "windows" && (
          <button
            type="button"
            onClick={() => setSudoOpen(true)}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-border/60 hover:bg-accent/70 cursor-pointer"
          >
            {t.vpsSudoOpen}
          </button>
        )}
        {host && !isLocal && (
          <button
            type="button"
            aria-label={t.vpsCommonReload}
            disabled={probing}
            onClick={() => runProbe(host.id, sudoPassword).catch((e) => setProbeError(vpsErrorText(t, e)))}
            className="ml-auto p-2 rounded-xl border border-border/60 hover:bg-accent/70 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${probing ? "animate-spin" : ""}`} />
          </button>
        )}
        </div>
      </div>

      {probe && !isLocal && (
      <div className="border-b border-border/70 bg-header/40 px-4 sm:px-6 overflow-x-auto">
        <div className="max-w-5xl mx-auto w-full flex gap-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveStudio(tab.id);
              onChangeStudio?.(hostKey, tab.id);
            }}
            className={`shrink-0 px-3.5 py-2.5 text-sm border-b-2 transition-colors cursor-pointer ${
              studio === tab.id
                ? "border-primary text-foreground font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground font-medium"
            }`}
          >
            {tab.label}
          </button>
        ))}
        </div>
      </div>
      )}

      <div className="flex-1 overflow-y-auto select-text">
        <div className="max-w-5xl mx-auto w-full p-4 sm:p-6 space-y-4">
          {isLocal && localOsError && <Notice tone="danger">{localOsError}</Notice>}
          {isLocal && localOs && <InstallerStudio key="local" vps={vps} os={localOs} />}
          {!isLocal && probeError && <Notice tone="danger">{probeError}</Notice>}
          {!isLocal && probing && !probe && <p className="text-sm text-muted-foreground">{t.vpsShellProbing}</p>}
          {!isLocal && probe && host && !probeError && studio === "ssh" && (
            <SshHardeningStudio key={host.id} vps={vps} probe={probe} host={host} onSaveHost={onSaveHost} />
          )}
          {!isLocal && probe && host && !probeError && studio === "firewall" && (
            <FirewallStudio key={host.id} vps={vps} probe={probe} host={host} onSaveHost={onSaveHost} />
          )}
          {!isLocal && probe && host && !probeError && studio === "installer" && (
            <InstallerStudio key={host.id} vps={vps} os={probe.osFamily} />
          )}
          {!isLocal && probe && host && !probeError && studio === "access" && (
            <AccessKeysStudio
              key={host.id}
              vps={vps}
              probe={probe}
              host={host}
              onSaveHost={onSaveHost}
              sshKeys={resources.sshKeys ?? []}
            />
          )}
        </div>
      </div>

      {sudoOpen && (
        <div className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <form
            onSubmit={unlockSudo}
            className="ui-modal-content surface-elevated card-accent-top card-accent-amber w-full max-w-sm rounded-2xl"
          >
            <div className="px-5 py-3.5 border-b border-border">
              <h3 className="text-sm font-semibold text-foreground">{t.vpsSudoTitle}</h3>
            </div>
            <div className="px-5 py-4 space-y-2">
              <label className="ui-label" htmlFor="vps-sudo-password">
                {isLocal ? t.vpsSudoLocalLabel : `${host?.user}@${host?.hostname}`}
              </label>
              <input
                id="vps-sudo-password"
                type="password"
                autoFocus
                autoComplete="current-password"
                className="ui-input"
                value={sudoInput}
                onChange={(e) => setSudoInput(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t.vpsSudoHint}</p>
              {sudoError && <p className="text-xs text-danger">{sudoError}</p>}
            </div>
            <div className="px-5 py-3 border-t border-border flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSudoOpen(false);
                  setSudoError(null);
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent/70 border border-border/60 cursor-pointer"
              >
                {t.vpsCommonCancel}
              </button>
              <button
                type="submit"
                disabled={!sudoInput || probing}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {t.vpsSudoUnlock}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

