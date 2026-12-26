import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  Container,
  Cpu,
  HardDrive,
  MemoryStick,
  Network,
  Package,
  RefreshCw,
  Search,
  Server,
  Shield,
  Skull,
  Terminal as TerminalIcon,
} from "lucide-react";
import {
  DockerFullSnapshot,
  HostEntry,
  MachineDetailTab,
  ResourcesStoreData,
  ServerMetrics,
  TelemetryStatusEvent,
} from "../types";
import { AppSettingsConfig } from "../themes";
import { getI18n } from "../i18n";
import { SelectField } from "./SelectField";
import { Notice } from "./vps/shared/Notice";
import { useVpsHostSession } from "./vps/shared/useVpsHostSession";
import { MachineSecurityPanel } from "./vps/MachineSecurityPanel";
import { InstallerStudio } from "./vps/InstallerStudio";
import { MachineDockerPanel } from "./docker/MachineDockerPanel";
import {
  CircularRingGauge,
  DashboardFleetOverview,
  formatBytesPerSec,
  formatRawBytesPerSec,
  formatRssKb,
  formatUptime,
} from "./DashboardFleetOverview";

interface DashboardWorkspaceProps {
  hosts: HostEntry[];
  resources: ResourcesStoreData;
  metricsMap: Record<string, ServerMetrics>;
  cpuHistoryMap?: Record<string, number[]>;
  memHistoryMap?: Record<string, number[]>;
  telemetryStatusMap?: Record<string, TelemetryStatusEvent>;
  selectedHostId: string | null;
  activeTab: MachineDetailTab;
  onChangeTab: (tab: MachineDetailTab) => void;
  onSwitchHost: (hostId: string) => void;
  onSaveHost: (host: HostEntry, secret?: string) => Promise<void>;
  appSettings: AppSettingsConfig;
  onToggleHostMonitor?: (hostId: string, enabled: boolean) => void;
  onRetryHostMonitor?: (hostId: string) => void;
  onSelectHost: (hostId: string | null) => void;
  onConnectHostTerminal: (host: HostEntry) => void;
  onOpenAddMachine: () => void;
  onOpenDockerManager: (hostId: string) => void;
  onOpenSftpManager?: (hostId: string) => void;
  onOpenSecurity?: (hostId: string) => void;
  onOpenPackages?: (hostId: string) => void;
  onOpenCommandTab?: (
    hostId: string,
    title: string,
    startupCommand: string,
  ) => void;
  onDiagnoseDockerWithAi?: (payload: {
    hostId: string;
    containerId: string;
    containerName: string;
    recentLines: string;
  }) => void;
  onActiveDockerContainerChange?: (
    container: { id: string; name: string; hostId: string } | null,
  ) => void;
  returnLabel?: string | null;
  returnTooltip?: string;
  onBack?: () => void;
}

interface LoadHistoryPoint {
  one: number;
  five: number;
  fifteen: number;
}

function formatTotalBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "K", "M", "G", "T"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

function formatMbToGb(mb: number): string {
  if (!mb || mb <= 0) return "0 B";
  if (mb < 1024) return `${Math.round(mb)} M`;
  return `${(mb / 1024).toFixed(2)} G`;
}

function parsePercentString(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
}

const SegmentedCoreBar: React.FC<{ percent: number; segments?: number }> = ({
  percent,
  segments = 28,
}) => {
  const clamped = Math.min(100, Math.max(0, percent));
  const activeCount = Math.round((clamped / 100) * segments);
  return (
    <div className="flex items-center gap-[3px] w-full h-3.5">
      {Array.from({ length: segments }).map((_, idx) => {
        const isLit = idx < activeCount;
        const barColor = !isLit
          ? "bg-secondary/80"
          : idx / segments > 0.85
            ? "bg-rose-500"
            : idx / segments > 0.65
              ? "bg-amber-400"
              : "bg-emerald-500";
        return (
          <span
            key={idx}
            className={`flex-1 h-full rounded-[2px] transition-colors duration-300 ${barColor}`}
          />
        );
      })}
    </div>
  );
};

const MemoryDonutChart: React.FC<{
  usedMb: number;
  cachedMb: number;
  freeMb: number;
  totalMb: number;
}> = ({ usedMb, cachedMb, freeMb, totalMb }) => {
  const size = 132;
  const strokeWidth = 15;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const safeTotal = Math.max(1, totalMb || usedMb + cachedMb + freeMb);
  const usedRatio = Math.min(1, Math.max(0, usedMb / safeTotal));
  const cachedRatio = Math.min(
    1 - usedRatio,
    Math.max(0, cachedMb / safeTotal),
  );

  const usedLen = usedRatio * circumference;
  const cachedLen = cachedRatio * circumference;

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-secondary"
        />
        {/* Cached arc */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="#f59e0b"
          strokeWidth={strokeWidth}
          strokeDasharray={`${cachedLen} ${circumference}`}
          strokeDashoffset={-usedLen}
          className="transition-all duration-500"
        />
        {/* Used arc */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="#22c55e"
          strokeWidth={strokeWidth}
          strokeDasharray={`${usedLen} ${circumference}`}
          strokeDashoffset={0}
          strokeLinecap="round"
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute flex flex-col items-center justify-center text-center">
        <span className="text-[11px] text-muted-foreground">Total</span>
        <span className="text-sm font-bold font-mono text-foreground">
          {formatMbToGb(totalMb)}
        </span>
      </div>
    </div>
  );
};

const MultiLineLoadChart: React.FC<{ points: LoadHistoryPoint[] }> = ({
  points,
}) => {
  const width = 460;
  const height = 115;
  const padX = 28;
  const padY = 14;

  const safePoints =
    points.length >= 2
      ? points
      : [
          { one: 0.1, five: 0.15, fifteen: 0.2 },
          { one: 0.1, five: 0.15, fifteen: 0.2 },
        ];

  const maxVal = Math.max(
    1.0,
    ...safePoints.flatMap((p) => [p.one, p.five, p.fifteen]),
  );

  const buildPolyline = (getter: (p: LoadHistoryPoint) => number) => {
    return safePoints
      .map((pt, i) => {
        const x =
          padX +
          (i / Math.max(1, safePoints.length - 1)) * (width - padX * 1.5);
        const y =
          height -
          padY -
          (Math.min(maxVal, Math.max(0, getter(pt))) / maxVal) *
            (height - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-28 overflow-visible"
    >
      {[0, 0.5, 1].map((ratio, idx) => {
        const y = height - padY - ratio * (height - padY * 2);
        const label = (ratio * maxVal).toFixed(1);
        return (
          <g key={idx}>
            <line
              x1={padX}
              y1={y}
              x2={width - 8}
              y2={y}
              stroke="currentColor"
              strokeDasharray="3 3"
              className="text-border/70"
            />
            <text
              x={0}
              y={y + 3}
              className="fill-muted-foreground text-[9px] font-mono"
            >
              {label}
            </text>
          </g>
        );
      })}
      <polyline
        fill="none"
        stroke="#f59e0b"
        strokeWidth="1.8"
        points={buildPolyline((p) => p.fifteen)}
      />
      <polyline
        fill="none"
        stroke="#38bdf8"
        strokeWidth="1.8"
        points={buildPolyline((p) => p.five)}
      />
      <polyline
        fill="none"
        stroke="#22c55e"
        strokeWidth="2.2"
        points={buildPolyline((p) => p.one)}
      />
    </svg>
  );
};

export const DashboardWorkspace: React.FC<DashboardWorkspaceProps> = ({
  hosts,
  resources,
  metricsMap,
  cpuHistoryMap,
  memHistoryMap,
  telemetryStatusMap,
  selectedHostId,
  activeTab,
  onChangeTab,
  onSwitchHost,
  onSaveHost,
  appSettings,
  onToggleHostMonitor,
  onRetryHostMonitor,
  onSelectHost,
  onConnectHostTerminal,
  onOpenAddMachine,
  onOpenDockerManager,
  onOpenSftpManager,
  onOpenSecurity,
  onOpenPackages,
  onOpenCommandTab,
  onDiagnoseDockerWithAi,
  onActiveDockerContainerChange,
  returnLabel,
  returnTooltip,
  onBack,
}) => {
  const t = getI18n(appSettings.language);
  const vpsSession = useVpsHostSession(
    selectedHostId,
    activeTab === "security" || activeTab === "packages",
    t,
  );
  const [sudoInput, setSudoInput] = useState("");
  const renderMonitorSwitch = (hostId: string, enabled: boolean, small = false) => (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={enabled ? "Disable auto-update monitor" : "Enable auto-update monitor"}
      title={
        enabled
          ? "Auto-update monitor: On (Click to turn off)"
          : "Auto-update monitor: Off (Click to turn on)"
      }
      onClick={(e) => {
        e.stopPropagation();
        onToggleHostMonitor?.(hostId, !enabled);
      }}
      className={`shrink-0 transition-colors cursor-pointer ${
        small ? "p-1.5 rounded-lg" : "p-2 rounded-xl"
      } ${
        enabled
          ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40 hover:bg-primary/25"
          : "bg-secondary/90 text-muted-foreground/60 hover:bg-accent hover:text-foreground"
      }`}
    >
      <Activity className={small ? "w-3.5 h-3.5" : "w-4 h-4"} />
    </button>
  );
  const [procSearch, setProcSearch] = useState("");
  const [loadHistoryMap, setLoadHistoryMap] = useState<
    Record<string, LoadHistoryPoint[]>
  >({});
  const [detailDockerSnap, setDetailDockerSnap] =
    useState<DockerFullSnapshot | null>(null);
  const [pendingInspectContainerId, setPendingInspectContainerId] = useState<
    string | null
  >(null);
  const [killingPid, setKillingPid] = useState<number | null>(null);

  const selectedHostObj = selectedHostId
    ? hosts.find((h) => h.id === selectedHostId) ?? null
    : null;
  const isSelectedAutoUpdate = selectedHostObj
    ? selectedHostObj.showStatus !== false
    : false;
  const selectedMetrics =
    selectedHostId && selectedHostObj && isSelectedAutoUpdate
      ? metricsMap[selectedHostId]
      : null;

  // Record load history when metrics update
  useEffect(() => {
    if (!selectedHostId || !selectedMetrics) return;
    setLoadHistoryMap((prev) => {
      const existing = prev[selectedHostId] ?? [];
      const nextPoint: LoadHistoryPoint = {
        one: selectedMetrics.loadOne,
        five: selectedMetrics.loadFive,
        fifteen: selectedMetrics.loadFifteen,
      };
      return {
        ...prev,
        [selectedHostId]: [...existing.slice(-29), nextPoint],
      };
    });
  }, [
    selectedHostId,
    selectedMetrics?.loadOne,
    selectedMetrics?.loadFive,
    selectedMetrics?.loadFifteen,
  ]);

  useEffect(() => {
    setPendingInspectContainerId(null);
  }, [selectedHostId]);

  // Fetch Docker containers for detail view (only poll while on Monitor tab)
  const refreshDetailDocker = useCallback((hostId: string) => {
    invoke<DockerFullSnapshot>("fetch_docker_snapshot", { hostId })
      .then((snap) => setDetailDockerSnap(snap))
      .catch(() => setDetailDockerSnap(null));
  }, []);

  useEffect(() => {
    if (!selectedHostId || !isSelectedAutoUpdate) {
      setDetailDockerSnap(null);
      return;
    }
    if (activeTab !== "monitor") {
      return;
    }
    refreshDetailDocker(selectedHostId);
    const timer = setInterval(() => {
      refreshDetailDocker(selectedHostId);
    }, 6000);
    return () => clearInterval(timer);
  }, [selectedHostId, isSelectedAutoUpdate, activeTab, refreshDetailDocker]);

  const handleActiveDockerContainer = useCallback(
    (container: { id: string; name: string } | null) => {
      if (!onActiveDockerContainerChange) return;
      if (!container || !selectedHostId) {
        onActiveDockerContainerChange(null);
        return;
      }
      onActiveDockerContainerChange({
        id: container.id,
        name: container.name,
        hostId: selectedHostId,
      });
    },
    [onActiveDockerContainerChange, selectedHostId],
  );

  const handleConsumeInitialInspect = useCallback(() => {
    setPendingInspectContainerId(null);
  }, []);

  const handleKillProcess = async (pid: number) => {
    if (!selectedHostId) return;
    setKillingPid(pid);
    try {
      await invoke("kill_process", {
        hostId: selectedHostId,
        pid,
        force: false,
      });
    } catch {
      // ignore
    } finally {
      setKillingPid(null);
    }
  };

  // ============================================================================
  // DETAIL MONITOR VIEW (Matches Reference Screenshots 1 & 2: HRM-PROD-ELS)
  // ============================================================================
  if (selectedHostId && selectedHostObj) {
    const hostObj = selectedHostObj;
    const displayName = hostObj.alias || hostObj.hostname || selectedHostId;

    const m = selectedMetrics;
    // Windows has no load average; its telemetry leaves the load fields at 0.
    const noLoadAvg = m?.osName.startsWith("Windows") ?? false;
    const memPercent =
      m && m.memTotalMb > 0 ? (m.memUsedMb / m.memTotalMb) * 100 : 0;
    const primaryNic = m?.interfaces?.[0] ?? null;
    const primaryVol = m?.volumes?.[0] ?? null;
    const runningContainers =
      detailDockerSnap?.containers.filter((c) => c.state === "running") ?? [];

    const filteredProcs = (m?.topProcesses ?? []).filter((p) => {
      const q = procSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        p.command.toLowerCase().includes(q) ||
        p.args.toLowerCase().includes(q) ||
        p.user.toLowerCase().includes(q) ||
        String(p.pid).includes(q)
      );
    });

    return (
      <div className="flex flex-col h-full w-full bg-background text-foreground overflow-hidden select-none ui-fade-slide">
        {/* Machine Detail Hub Top Header Bar */}
        <div className="shrink-0 px-4 sm:px-6 py-2.5 border-b border-border/80 bg-header/60 backdrop-blur-md flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
            <button
              type="button"
              onClick={() => (onBack ? onBack() : onSelectHost(null))}
              title={returnTooltip || returnLabel || displayName}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-secondary/80 hover:bg-accent text-foreground text-[13px] font-semibold border border-border/70 transition-all cursor-pointer active:scale-97 shrink-0"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-[160px]">
                {returnLabel || t.navDashboard}
              </span>
            </button>
            <span
              aria-hidden="true"
              className="hidden sm:block w-px h-5 bg-border/70 shrink-0"
            />
            <SelectField
              size="sm"
              className="w-48 sm:w-56"
              value={selectedHostId}
              options={hosts.map((h) => ({
                value: h.id,
                label: h.alias || h.hostname,
              }))}
              onChange={(nextId) => {
                if (nextId && nextId !== selectedHostId) onSwitchHost(nextId);
              }}
            />
            <span className="hidden lg:inline font-mono tabular-nums text-xs text-muted-foreground truncate">
              {hostObj.user}@{hostObj.hostname}:{hostObj.port}
              {vpsSession.probe
                ? ` · ${vpsSession.probe.osId} ${vpsSession.probe.osVersion}`
                : ""}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {activeTab === "monitor" &&
              renderMonitorSwitch(selectedHostId, isSelectedAutoUpdate)}
            {(activeTab === "security" || activeTab === "packages") && (
              <button
                type="button"
                aria-label={t.vpsCommonReload}
                disabled={vpsSession.probing}
                onClick={() => {
                  vpsSession
                    .runProbe(selectedHostId, vpsSession.sudoPassword)
                    .catch(() => {});
                }}
                className="p-2 rounded-xl bg-secondary/80 hover:bg-accent text-foreground border border-border/70 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-4 h-4 ${vpsSession.probing ? "animate-spin" : ""}`}
                />
              </button>
            )}

            <button
              type="button"
              onClick={() => onConnectHostTerminal(hostObj)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-xs hover:opacity-95 transition-all cursor-pointer active:scale-97"
            >
              <TerminalIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open SSH Terminal</span>
              <span className="sm:hidden">SSH</span>
            </button>

            {onOpenSftpManager && (
              <button
                type="button"
                onClick={() => onOpenSftpManager(selectedHostId)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary/80 hover:bg-accent text-foreground text-xs font-medium border border-border/70 transition-all cursor-pointer"
              >
                <HardDrive className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">SFTP</span>
              </button>
            )}
          </div>
        </div>

        {/* 4-Tab Machine Detail Bar */}
        <div className="shrink-0 px-4 sm:px-6 border-b border-border/70 bg-header/35 overflow-x-auto">
          <div className="flex items-center gap-1">
            {(
              [
                {
                  id: "monitor" as const,
                  label: t.machineTabMonitor,
                  icon: <Activity className="w-3.5 h-3.5 text-cyan-400" />,
                },
                {
                  id: "docker" as const,
                  label: t.machineTabDocker,
                  icon: <Container className="w-3.5 h-3.5 text-sky-400" />,
                  badge:
                    detailDockerSnap?.runningContainers ??
                    metricsMap[selectedHostId]?.docker?.runningContainers ??
                    0,
                },
                {
                  id: "security" as const,
                  label: t.machineTabSecurity,
                  icon: <Shield className="w-3.5 h-3.5 text-emerald-400" />,
                },
                {
                  id: "packages" as const,
                  label: t.machineTabPackages,
                  icon: <Package className="w-3.5 h-3.5 text-violet-400" />,
                },
              ]
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeTab(tab.id)}
                  className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2.5 text-sm border-b-2 transition-colors cursor-pointer ${
                    active
                      ? "border-primary text-foreground font-semibold"
                      : "border-transparent text-muted-foreground hover:text-foreground font-medium"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {"badge" in tab &&
                    typeof tab.badge === "number" &&
                    tab.badge > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/25 text-[10px] font-mono tabular-nums leading-none">
                        {tab.badge}
                      </span>
                    )}
                </button>
              );
            })}
          </div>
        </div>

        {activeTab === "docker" ? (
          <div className="flex-1 overflow-y-auto select-text">
            <div className="max-w-[1600px] mx-auto w-full p-4 sm:p-6">
              <MachineDockerPanel
                key={hostObj.id}
                host={hostObj}
                language={appSettings.language}
                initialInspectContainerId={pendingInspectContainerId}
                onConsumeInitialInspect={handleConsumeInitialInspect}
                onOpenPackagesTab={() => onChangeTab("packages")}
                onOpenCommandTab={onOpenCommandTab}
                onDiagnoseDockerWithAi={onDiagnoseDockerWithAi}
                onActiveContainerChange={handleActiveDockerContainer}
                onSnapshotChange={(nextSnap) => {
                  setDetailDockerSnap(nextSnap);
                }}
              />
            </div>
          </div>
        ) : activeTab === "security" || activeTab === "packages" ? (
          <div className="flex-1 overflow-y-auto select-text">
            <div className="max-w-5xl mx-auto w-full p-4 sm:p-6 space-y-4">
              {vpsSession.probeError && (
                <Notice tone="danger">{vpsSession.probeError}</Notice>
              )}
              {vpsSession.probing && !vpsSession.probe && (
                <p className="text-sm text-muted-foreground">
                  {t.vpsShellProbing}
                </p>
              )}
              {vpsSession.probe && activeTab === "security" && (
                <MachineSecurityPanel
                  key={hostObj.id}
                  host={hostObj}
                  probe={vpsSession.probe}
                  vps={vpsSession.vps}
                  sshKeys={resources.sshKeys ?? []}
                  probing={vpsSession.probing}
                  onSaveHost={onSaveHost}
                  onUnlockSudo={(pw) => vpsSession.unlockSudo(hostObj.id, pw)}
                />
              )}
              {vpsSession.probe && activeTab === "packages" && (
                <InstallerStudio
                  key={hostObj.id}
                  vps={vpsSession.vps}
                  os={vpsSession.probe.osFamily}
                />
              )}
            </div>
          </div>
        ) : (
        /* Scrollable Telemetry Canvas */
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-[1600px] mx-auto w-full space-y-5">
          {/* Top Machine Banner with 3 Circular Ring Gauges */}
          <div className="surface-card card-accent-top card-accent-cyan rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400 shadow-inner">
                <Server className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-lg font-bold tracking-tight text-foreground">
                    {displayName}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                      !isSelectedAutoUpdate
                        ? "bg-secondary/80 text-muted-foreground border-border"
                        : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        !isSelectedAutoUpdate
                          ? "bg-muted-foreground/50"
                          : "bg-emerald-400 animate-pulse"
                      }`}
                    />
                    {!isSelectedAutoUpdate
                      ? "Auto-update Off"
                      : m
                        ? "Live Telemetry"
                        : "Connecting Probe..."}
                  </span>
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                  <span className="px-2 py-0.5 rounded-md bg-secondary/90 border border-border/60 font-mono text-[11px] text-foreground">
                    {m?.osName ||
                      (hostObj
                        ? `${hostObj.user}@${hostObj.hostname}:${hostObj.port}`
                        : "Local System")}
                  </span>
                  {m && (
                    <span>
                      Uptime:{" "}
                      <strong className="text-foreground font-mono">
                        {formatUptime(m.uptimeSeconds)}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-5">
              <CircularRingGauge
                percent={m?.cpuPercent ?? 0}
                label="CPU"
                size={60}
              />
              <CircularRingGauge
                percent={memPercent}
                label="RAM"
                size={60}
              />
              <CircularRingGauge
                percent={m?.diskPercent ?? 0}
                label="Disk"
                size={60}
              />
            </div>
          </div>

          {/* 2-Column Main Layout: Left = CPU/Load/Memory/Network/Storage, Right = Processes */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN (7 cols on XL) */}
            <div className="xl:col-span-6 space-y-5">
              {/* 1. CPU Usage Card */}
              <div className="surface-card card-accent-top card-accent-cyan rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    <Cpu className="w-4 h-4 text-cyan-400" />
                    <span>CPU Usage</span>
                  </div>
                  <span className="text-xs font-mono text-muted-foreground truncate max-w-[260px]">
                    {m?.cpuModel || "Processor"}
                  </span>
                </div>

                <div className="text-3xl font-bold font-mono tabular-nums text-foreground">
                  {m ? `${Math.round(m.cpuPercent)}%` : "—"}
                </div>

                {/* Per-Core Segmented Tick Bars */}
                <div className="space-y-2">
                  {(m?.cores && m.cores.length > 0
                    ? m.cores.slice(0, 8)
                    : [
                        {
                          id: "cpu0",
                          usage: m?.cpuPercent ?? 0,
                          user: 0,
                          system: 0,
                          idle: 0,
                        },
                      ]
                  ).map((core) => (
                    <div key={core.id} className="space-y-1">
                      <SegmentedCoreBar percent={core.usage} />
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-4 gap-2 pt-3 border-t border-border/60 text-center">
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      Cores
                    </div>
                    <div className="text-sm font-bold font-mono text-foreground mt-0.5">
                      {m?.cpuCores ?? 1}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      User
                    </div>
                    <div className="text-sm font-bold font-mono text-foreground mt-0.5">
                      {m ? `${m.cpuUserPercent.toFixed(1)}%` : "0%"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      System
                    </div>
                    <div className="text-sm font-bold font-mono text-foreground mt-0.5">
                      {m ? `${m.cpuSystemPercent.toFixed(1)}%` : "0%"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      IOWait
                    </div>
                    <div className="text-sm font-bold font-mono text-foreground mt-0.5">
                      {m ? `${m.cpuIowaitPercent.toFixed(1)}%` : "0%"}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. CPU Load Card */}
              <div className="surface-card card-accent-top card-accent-indigo rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    <Activity className="w-4 h-4 text-indigo-400" />
                    <span>CPU Load</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-mono">
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      1m
                    </span>
                    <span className="inline-flex items-center gap-1 text-sky-400">
                      <span className="w-2 h-2 rounded-full bg-sky-400" />
                      5m
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-400">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      15m
                    </span>
                  </div>
                </div>

                {noLoadAvg ? (
                  <div className="h-[115px] flex items-center justify-center text-xs text-muted-foreground">
                    Windows has no load average
                  </div>
                ) : (
                  <MultiLineLoadChart
                    points={loadHistoryMap[selectedHostId] ?? []}
                  />
                )}

                <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs">
                  <span className="text-muted-foreground">Current Load</span>
                  <span className="font-mono font-semibold text-foreground">
                    {noLoadAvg
                      ? "—"
                      : m
                        ? `${m.loadOne.toFixed(2)} / ${m.loadFive.toFixed(2)} / ${m.loadFifteen.toFixed(2)}`
                        : "0.00 / 0.00 / 0.00"}
                  </span>
                </div>
              </div>

              {/* 3. Memory Usage Card */}
              <div className="surface-card card-accent-top card-accent-violet rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    <MemoryStick className="w-4 h-4 text-violet-400" />
                    <span>Memory Usage</span>
                  </div>
                </div>

                <div className="flex items-center justify-around gap-6 py-1">
                  <MemoryDonutChart
                    usedMb={m?.memUsedMb ?? 0}
                    cachedMb={m?.memCachedMb ?? 0}
                    freeMb={m?.memFreeMb ?? 0}
                    totalMb={m?.memTotalMb ?? 0}
                  />

                  <div className="flex-1 max-w-[210px] space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-muted-foreground">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                        Used
                      </span>
                      <span className="font-mono font-semibold text-foreground">
                        {formatMbToGb(m?.memUsedMb ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-muted-foreground">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                        Cached
                      </span>
                      <span className="font-mono font-semibold text-foreground">
                        {formatMbToGb(m?.memCachedMb ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-muted-foreground">
                        <span className="w-2.5 h-2.5 rounded-full bg-secondary border border-border" />
                        Free
                      </span>
                      <span className="font-mono font-semibold text-foreground">
                        {formatMbToGb(m?.memAvailableMb ?? m?.memFreeMb ?? 0)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Swap Bar */}
                <div className="pt-3 border-t border-border/60 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Swap</span>
                    <span className="font-mono text-muted-foreground">
                      {formatMbToGb(m?.swapUsedMb ?? 0)} /{" "}
                      {formatMbToGb(m?.swapTotalMb ?? 0)}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full bg-violet-500 rounded-full transition-all duration-300"
                      style={{
                        width: `${
                          m && m.swapTotalMb > 0
                            ? Math.min(100, (m.swapUsedMb / m.swapTotalMb) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* 4. Network Usage Card */}
              <div className="surface-card card-accent-top card-accent-cyan rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    <Network className="w-4 h-4 text-cyan-400" />
                    <span>Network Usage</span>
                    {primaryNic && (
                      <span className="px-2 py-0.5 rounded-md bg-secondary text-foreground font-mono text-[11px]">
                        {primaryNic.name}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-mono text-muted-foreground">
                    {primaryNic?.ip || hostObj?.hostname || "127.0.0.1"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-1">
                  <div className="space-y-3 border-r border-border/60 pr-4">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
                        <ArrowUp className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">
                          Upload
                        </div>
                        <div className="text-sm font-bold font-mono text-foreground">
                          {formatBytesPerSec(m?.netTxKbps ?? 0)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-sky-500/15 text-sky-400">
                        <ArrowDown className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">
                          Download
                        </div>
                        <div className="text-sm font-bold font-mono text-foreground">
                          {formatBytesPerSec(m?.netRxKbps ?? 0)}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col justify-center space-y-2.5 pl-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        Total Upload
                      </div>
                      <div className="text-sm font-bold font-mono text-foreground pl-3.5">
                        {formatTotalBytes(primaryNic?.txTotalBytes ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="w-2 h-2 rounded-full bg-sky-400" />
                        Total Download
                      </div>
                      <div className="text-sm font-bold font-mono text-foreground pl-3.5">
                        {formatTotalBytes(primaryNic?.rxTotalBytes ?? 0)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 5. Storage Card */}
              <div className="surface-card card-accent-top card-accent-emerald rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    <HardDrive className="w-4 h-4 text-emerald-400" />
                    <span>Storage</span>
                    <span className="px-2 py-0.5 rounded-md bg-secondary text-foreground font-mono text-[11px]">
                      {primaryVol?.device || "/dev/root"}
                    </span>
                  </div>
                  <span className="text-xs font-mono font-semibold text-foreground">
                    {m
                      ? `${m.diskUsedGb.toFixed(1)}G / ${m.diskTotalGb.toFixed(1)}G`
                      : "—"}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="w-full h-3 rounded-lg bg-secondary overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-lg transition-all duration-500"
                      style={{
                        width: `${Math.min(100, Math.max(0, m?.diskPercent ?? 0))}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                    <span>Mount: {primaryVol?.mount || "/"}</span>
                    <span>{m ? `${m.diskPercent.toFixed(1)}% used` : "0%"}</span>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 pt-3 border-t border-border/60 text-center">
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      Read
                    </div>
                    <div className="text-xs font-bold font-mono text-foreground mt-0.5">
                      {formatRawBytesPerSec(primaryVol?.readBytesPerSec ?? 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      Write
                    </div>
                    <div className="text-xs font-bold font-mono text-foreground mt-0.5">
                      {formatRawBytesPerSec(primaryVol?.writeBytesPerSec ?? 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      IOPS
                    </div>
                    <div className="text-xs font-bold font-mono text-foreground mt-0.5">
                      {Math.round(
                        (primaryVol?.iopsRead ?? 0) +
                          (primaryVol?.iopsWrite ?? 0),
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      Available
                    </div>
                    <div className="text-xs font-bold font-mono text-foreground mt-0.5">
                      {primaryVol
                        ? `${primaryVol.availableGb.toFixed(1)}G`
                        : m
                          ? `${Math.max(0, m.diskTotalGb - m.diskUsedGb).toFixed(1)}G`
                          : "—"}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Processes Table Card (Matches Reference Screenshot 1) */}
            <div className="xl:col-span-6 surface-card card-accent-top card-accent-indigo rounded-2xl p-5 flex flex-col h-[1060px]">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-border/60">
                <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  <Activity className="w-4 h-4 text-indigo-400" />
                  <span>Processes</span>
                  <span className="px-2 py-0.5 rounded-full bg-secondary text-foreground font-mono tabular-nums text-[11px]">
                    {filteredProcs.length}
                  </span>
                </div>
                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={procSearch}
                    onChange={(e) => setProcSearch(e.target.value)}
                    placeholder="Filter processes..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-secondary/80 border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-auto mt-2">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-card/95 backdrop-blur-xs text-[11px] text-muted-foreground border-b border-border/60">
                    <tr>
                      <th className="py-2 px-2 font-medium">Pid</th>
                      <th className="py-2 px-2 font-medium">Process</th>
                      <th className="py-2 px-2 font-medium">Args</th>
                      <th className="py-2 px-2 font-medium text-right">
                        Threads
                      </th>
                      <th className="py-2 px-2 font-medium">User</th>
                      <th className="py-2 px-2 font-medium text-right">
                        CPU%
                      </th>
                      <th className="py-2 px-2 font-medium text-right">Mem</th>
                      <th className="py-2 px-1 font-medium text-right" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40 font-mono tabular-nums text-[11.5px]">
                    {filteredProcs.map((proc) => (
                      <tr
                        key={proc.pid}
                        className="group hover:bg-accent/50 transition-colors"
                      >
                        <td className="py-2 px-2 text-muted-foreground">
                          {proc.pid}
                        </td>
                        <td className="py-2 px-2 font-semibold text-foreground truncate max-w-[120px]">
                          {proc.command}
                        </td>
                        <td
                          title={proc.args}
                          className="py-2 px-2 text-muted-foreground truncate max-w-[150px]"
                        >
                          {proc.args}
                        </td>
                        <td className="py-2 px-2 text-right text-muted-foreground">
                          {proc.threads}
                        </td>
                        <td className="py-2 px-2 text-muted-foreground truncate max-w-[70px]">
                          {proc.user}
                        </td>
                        <td className="py-2 px-2 text-right font-semibold text-emerald-400">
                          {proc.cpuPct.toFixed(1)}%
                        </td>
                        <td className="py-2 px-2 text-right text-foreground">
                          {formatRssKb(proc.rssKb)}
                        </td>
                        <td className="py-2 px-1 text-right">
                          <button
                            type="button"
                            disabled={killingPid === proc.pid}
                            onClick={() => handleKillProcess(proc.pid)}
                            title={`Terminate PID ${proc.pid}`}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-muted-foreground hover:text-rose-400 hover:bg-rose-500/15 transition-all cursor-pointer"
                          >
                            <Skull className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* BOTTOM FULL-WIDTH SECTION: Running Docker Containers (Matches Screenshot 2) */}
          {detailDockerSnap?.installed && (
            <div className="surface-card card-accent-top card-accent-cyan rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-border/60 gap-3">
                <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  <Container className="w-4 h-4 text-cyan-400" />
                  <span>Docker</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono tabular-nums text-muted-foreground">
                    Running:{" "}
                    <strong className="text-foreground">
                      {runningContainers.length}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeTab("docker")}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    {t.dockerManageLink}
                  </button>
                </div>
              </div>

              {runningContainers.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No running containers on this machine.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
                  {runningContainers.map((c) => {
                    const cpuPct = parsePercentString(c.cpuPerc);
                    const memPct = parsePercentString(c.memPerc);
                    const netParts = (c.netIo || "0B / 0B").split("/");
                    const blockParts = (c.blockIo || "0B / 0B").split("/");

                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => {
                          setPendingInspectContainerId(c.id);
                          onChangeTab("docker");
                        }}
                        className="surface-recessed rounded-xl p-4 flex flex-col justify-between gap-3.5 hover:border-primary/40 transition-all text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-bold text-foreground truncate">
                            {c.name}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            {c.status.replace(/^Up\s+/i, "")}
                          </span>
                        </div>

                        <div className="flex items-center justify-around py-1">
                          <CircularRingGauge
                            percent={cpuPct}
                            label="CPU"
                            size={56}
                          />
                          <CircularRingGauge
                            percent={memPct}
                            label="RAM"
                            size={56}
                          />
                        </div>

                        <div className="pt-2.5 border-t border-border/50 space-y-1.5 text-[11px]">
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">
                              Network
                            </span>
                            <div className="text-right font-mono text-[10.5px]">
                              <div className="text-emerald-400">
                                ↑ {(netParts[0] || "0 B").trim()}
                              </div>
                              <div className="text-sky-400">
                                ↓ {(netParts[1] || "0 B").trim()}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">
                              Block IO
                            </span>
                            <div className="text-right font-mono text-[10.5px] text-foreground">
                              <div>R {(blockParts[0] || "0 B").trim()}</div>
                              <div>W {(blockParts[1] || "0 B").trim()}</div>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          </div>
        </div>
        )}

        {vpsSession.sudoModalOpen && (
          <div className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!sudoInput) return;
                const res = await vpsSession.unlockSudo(hostObj.id, sudoInput);
                if (res.ok) setSudoInput("");
              }}
              className="ui-modal-content surface-elevated card-accent-top card-accent-amber w-full max-w-sm rounded-2xl"
            >
              <div className="px-5 py-3.5 border-b border-border">
                <h3 className="text-sm font-semibold text-foreground">
                  {t.vpsSudoTitle}
                </h3>
              </div>
              <div className="px-5 py-4 space-y-2">
                <label className="ui-label" htmlFor="hub-sudo-password">
                  {hostObj.user}@{hostObj.hostname}
                </label>
                <input
                  id="hub-sudo-password"
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  className="ui-input"
                  value={sudoInput}
                  onChange={(e) => setSudoInput(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">{t.vpsSudoHint}</p>
                {vpsSession.sudoError && (
                  <p className="text-xs text-danger">{vpsSession.sudoError}</p>
                )}
              </div>
              <div className="px-5 py-3 border-t border-border flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    vpsSession.setSudoModalOpen(false);
                    vpsSession.setSudoError(null);
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent/70 border border-border/60 cursor-pointer"
                >
                  {t.vpsCommonCancel}
                </button>
                <button
                  type="submit"
                  disabled={!sudoInput || vpsSession.probing}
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
  }

  // ============================================================================
  // FLEET COMMAND CENTER OVERVIEW MODE (Optimized for 100+ machines)
  // ============================================================================
  return (
    <DashboardFleetOverview
      hosts={hosts}
      resources={resources}
      metricsMap={metricsMap}
      cpuHistoryMap={cpuHistoryMap}
      memHistoryMap={memHistoryMap}
      telemetryStatusMap={telemetryStatusMap}
      appSettings={appSettings}
      onToggleHostMonitor={onToggleHostMonitor}
      onRetryHostMonitor={onRetryHostMonitor}
      onSelectHost={onSelectHost}
      onConnectHostTerminal={onConnectHostTerminal}
      onOpenAddMachine={onOpenAddMachine}
      onOpenDockerManager={onOpenDockerManager}
      onOpenSftpManager={onOpenSftpManager}
      onOpenSecurity={onOpenSecurity}
      onOpenPackages={onOpenPackages}
    />
  );
};
