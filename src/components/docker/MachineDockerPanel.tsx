import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  Box,
  Container,
  HardDrive,
  Layers,
  Loader2,
  Network,
  Package,
  RefreshCw,
  X,
} from "lucide-react";
import { getI18n } from "../../i18n";
import type { AppLanguage } from "../../themes";
import type {
  DockerContainerItem,
  DockerFullSnapshot,
  DockerPanelTab,
  HostEntry,
} from "../../types";
import { DockerLogsModal } from "../DockerLogsModal";
import { SelectField } from "../SelectField";
import { ComposeView } from "./ComposeView";
import { ContainerInspectDrawer } from "./ContainerInspectDrawer";
import { ContainersView } from "./ContainersView";
import { DockerResourcesView } from "./DockerResourcesView";

interface ConfirmDialogState {
  title: string;
  body: string;
  scope: "container" | "image" | "volume" | "network";
  action: "rm" | "prune";
  target: string;
}

interface MachineDockerPanelProps {
  host: HostEntry;
  language?: AppLanguage;
  initialInspectContainerId?: string | null;
  onConsumeInitialInspect?: () => void;
  onOpenPackagesTab: () => void;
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
  onActiveContainerChange?: (
    container: { id: string; name: string } | null,
  ) => void;
  onSnapshotChange?: (snap: DockerFullSnapshot | null) => void;
}

export const MachineDockerPanel: React.FC<MachineDockerPanelProps> = ({
  host,
  language,
  initialInspectContainerId,
  onConsumeInitialInspect,
  onOpenPackagesTab,
  onOpenCommandTab,
  onDiagnoseDockerWithAi,
  onActiveContainerChange,
  onSnapshotChange,
}) => {
  const t = getI18n(language);
  const [snap, setSnap] = useState<DockerFullSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [busyKeys, setBusyKeys] = useState<Set<string>>(() => new Set());
  const [activeTab, setActiveTab] = useState<DockerPanelTab>("containers");
  const [autoRefreshSec, setAutoRefreshSec] = useState<0 | 10 | 30>(0);
  const [composeFilter, setComposeFilter] = useState<string | null>(null);
  const [logsTarget, setLogsTarget] = useState<{
    containerId: string;
    containerName: string;
    running: boolean;
  } | null>(null);
  const [inspectContainerId, setInspectContainerId] = useState<string | null>(
    null,
  );
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(
    null,
  );

  const onSnapshotChangeRef = useRef(onSnapshotChange);
  onSnapshotChangeRef.current = onSnapshotChange;

  const loadSnapshot = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const next = await invoke<DockerFullSnapshot>("fetch_docker_snapshot", {
          hostId: host.id,
        });
        setSnap(next);
        onSnapshotChangeRef.current?.(next);
        if (!silent) setErrorBanner(null);
      } catch (err) {
        setErrorBanner(String(err));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [host.id],
  );

  useEffect(() => {
    setSnap(null);
    setErrorBanner(null);
    setComposeFilter(null);
    setLogsTarget(null);
    setInspectContainerId(null);
    setConfirmDialog(null);
    setActiveTab("containers");
    loadSnapshot(false);
  }, [host.id, loadSnapshot]);

  // Honor deep-link to inspect a specific container when jumping from Monitor tab
  useEffect(() => {
    if (!initialInspectContainerId) return;
    setActiveTab("containers");
    setInspectContainerId(initialInspectContainerId);
    onConsumeInitialInspect?.();
  }, [initialInspectContainerId, onConsumeInitialInspect]);

  // Optional auto-refresh (paused when modals/drawers open or tab hidden)
  const hasOverlayOpen = Boolean(logsTarget || confirmDialog);
  useEffect(() => {
    if (autoRefreshSec === 0 || hasOverlayOpen) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      loadSnapshot(true);
    }, autoRefreshSec * 1000);
    return () => window.clearInterval(timer);
  }, [autoRefreshSec, hasOverlayOpen, loadSnapshot]);

  // Keep active container synced with AI Drawer context
  const inspectContainer = useMemo(
    () =>
      inspectContainerId && snap
        ? snap.containers.find((c) => c.id === inspectContainerId) ?? null
        : null,
    [inspectContainerId, snap],
  );

  useEffect(() => {
    if (!onActiveContainerChange) return;
    if (logsTarget) {
      onActiveContainerChange({
        id: logsTarget.containerId,
        name: logsTarget.containerName,
      });
    } else if (inspectContainer) {
      onActiveContainerChange({
        id: inspectContainer.id,
        name: inspectContainer.name,
      });
    } else {
      onActiveContainerChange(null);
    }
  }, [logsTarget, inspectContainer, onActiveContainerChange]);

  useEffect(() => {
    return () => {
      onActiveContainerChange?.(null);
    };
  }, [onActiveContainerChange]);

  // Esc closes confirmation modal
  useEffect(() => {
    if (!confirmDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setConfirmDialog(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [confirmDialog]);

  const runAction = useCallback(
    async (
      scope: "container" | "compose" | "image" | "volume" | "network",
      action: "start" | "stop" | "restart" | "rm" | "prune",
      target: string,
    ) => {
      const key = `${scope}:${action}:${target}`;
      setBusyKeys((prev) => new Set(prev).add(key));
      setErrorBanner(null);
      try {
        const next = await invoke<DockerFullSnapshot>("docker_action", {
          hostId: host.id,
          scope,
          action,
          target,
        });
        setSnap(next);
        onSnapshotChangeRef.current?.(next);
        if (
          scope === "container" &&
          action === "rm" &&
          inspectContainerId === target
        ) {
          setInspectContainerId(null);
        }
      } catch (err) {
        setErrorBanner(String(err));
      } finally {
        setBusyKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [host.id, inspectContainerId],
  );

  const handleOpenLogs = useCallback((c: DockerContainerItem) => {
    setLogsTarget({
      containerId: c.id,
      containerName: c.name,
      running: c.state === "running",
    });
  }, []);

  const handleOpenShell = useMemo(() => {
    if (!onOpenCommandTab) return undefined;
    return (c: DockerContainerItem) => {
      onOpenCommandTab(
        host.id,
        c.name,
        `docker exec -it ${c.id} sh -c "command -v bash >/dev/null && exec bash || exec sh"`,
      );
    };
  }, [host.id, onOpenCommandTab]);

  const handleConfirm = async () => {
    if (!confirmDialog) return;
    const { scope, action, target } = confirmDialog;
    setConfirmDialog(null);
    await runAction(scope, action, target);
  };

  // Loading initial snapshot
  if (loading && !snap) {
    return (
      <div className="surface-card rounded-2xl p-14 border border-border/80 flex items-center justify-center gap-2.5 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
        <span>{t.dockerLoading}</span>
      </div>
    );
  }

  // Error fetching before any snapshot loaded
  if (!snap && errorBanner) {
    return (
      <div className="surface-card rounded-2xl p-10 border border-danger/35 text-center space-y-3 max-w-lg mx-auto">
        <AlertTriangle className="w-7 h-7 text-danger mx-auto" />
        <p className="text-xs font-mono text-danger break-all">{errorBanner}</p>
        <button
          type="button"
          onClick={() => loadSnapshot(false)}
          className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 cursor-pointer"
        >
          {t.dockerRetry}
        </button>
      </div>
    );
  }

  // Smart empty state: Docker CLI not installed
  if (!snap || !snap.installed) {
    return (
      <div className="surface-card rounded-2xl p-10 border border-border/80 max-w-lg mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-sky-500/12 border border-sky-500/25 text-sky-400 flex items-center justify-center mx-auto">
          <Container className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-foreground">
            {t.dockerNotInstalledTitle}
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.dockerNotInstalledDesc}
          </p>
        </div>
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={onOpenPackagesTab}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            <span>{t.dockerInstallInPackages}</span>
          </button>
          <button
            type="button"
            onClick={() => loadSnapshot(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/70 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.dockerRetry}</span>
          </button>
        </div>
      </div>
    );
  }

  // Smart empty state: CLI installed but daemon stopped / permission denied
  if (snap.daemonRunning === false) {
    return (
      <div className="surface-card rounded-2xl p-10 border border-amber-500/35 max-w-xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-foreground">
            {t.dockerDaemonDownTitle}
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.dockerDaemonDownDesc}
          </p>
        </div>
        {snap.daemonError && (
          <pre className="text-left p-3 rounded-xl bg-secondary/70 border border-border/70 text-[11px] font-mono text-amber-300 overflow-x-auto whitespace-pre-wrap break-all">
            {snap.daemonError}
          </pre>
        )}
        <button
          type="button"
          onClick={() => loadSnapshot(false)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{t.dockerRetry}</span>
        </button>
      </div>
    );
  }

  const subTabs: {
    id: DockerPanelTab;
    label: string;
    count: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: "containers",
      label: t.dockerTabContainers,
      count: `${snap.runningContainers}/${snap.containers.length}`,
      icon: <Box className="w-3.5 h-3.5" />,
    },
    {
      id: "compose",
      label: t.dockerTabCompose,
      count: String(snap.composeProjects.length),
      icon: <Layers className="w-3.5 h-3.5" />,
    },
    {
      id: "images",
      label: t.dockerTabImages,
      count: String(snap.images.length),
      icon: <HardDrive className="w-3.5 h-3.5" />,
    },
    {
      id: "volumes",
      label: t.dockerTabVolumes,
      count: String(snap.volumes.length),
      icon: <HardDrive className="w-3.5 h-3.5" />,
    },
    {
      id: "networks",
      label: t.dockerTabNetworks,
      count: String(snap.networks.length),
      icon: <Network className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Engine Status Bar (replaces Overview tab) */}
      <div className="surface-card rounded-2xl px-4 py-3 border border-border/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
            <Container className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-foreground">
                {t.dockerEngineLabel}
              </span>
              {snap.serverVersion && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-400 border border-emerald-500/25 text-[10.5px] font-mono">
                  v{snap.serverVersion}
                </span>
              )}
              <span className="text-[11px] text-muted-foreground font-mono truncate">
                {[snap.os, snap.arch].filter(Boolean).join(" · ")}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-muted-foreground font-mono">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                {t.dockerStatusRunning}:{" "}
                <strong className="text-foreground">
                  {snap.runningContainers}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-zinc-500" />
                {t.dockerStatusStopped}:{" "}
                <strong className="text-foreground">
                  {snap.stoppedContainers}
                </strong>
              </span>
              {snap.pausedContainers > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  {t.dockerStatusPaused}:{" "}
                  <strong className="text-foreground">
                    {snap.pausedContainers}
                  </strong>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="w-32">
            <SelectField
              size="sm"
              value={String(autoRefreshSec)}
              onChange={(val) => {
                const n = Number(val);
                if (n === 10 || n === 30) setAutoRefreshSec(n);
                else setAutoRefreshSec(0);
              }}
              options={[
                { value: "0", label: t.dockerAutoRefreshOff },
                { value: "10", label: `${t.dockerAutoRefreshLabel}: 10s` },
                { value: "30", label: `${t.dockerAutoRefreshLabel}: 30s` },
              ]}
            />
          </div>
          <button
            type="button"
            onClick={() => loadSnapshot(false)}
            disabled={loading}
            title={t.dockerRefresh}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/80 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? "animate-spin text-primary" : ""}`}
            />
            <span className="hidden sm:inline">{t.dockerRefresh}</span>
          </button>
        </div>
      </div>

      {/* Sub-tab Strip */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        {subTabs.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
                active
                  ? "bg-primary/15 text-primary border-primary/35"
                  : "bg-transparent border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${
                  active
                    ? "bg-primary/20 text-primary"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {errorBanner && (
        <div className="px-3.5 py-2.5 rounded-xl bg-danger/15 border border-danger/35 text-danger text-xs flex items-center justify-between gap-2">
          <span className="font-mono break-all">{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="p-1 hover:bg-danger/20 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Sub-tab Content */}
      {activeTab === "containers" && (
        <ContainersView
          t={t}
          containers={snap.containers}
          runningCount={snap.runningContainers}
          stoppedCount={snap.stoppedContainers}
          pausedCount={snap.pausedContainers}
          busyKeys={busyKeys}
          composeFilter={composeFilter}
          onClearComposeFilter={() => setComposeFilter(null)}
          onContainerAction={(action, c) =>
            runAction("container", action, c.id)
          }
          onRequestRemoveContainer={(c) =>
            setConfirmDialog({
              title: t.dockerConfirmRemoveContainerTitle,
              body: t.dockerConfirmRemoveContainerBody.replace(
                "{name}",
                c.name,
              ),
              scope: "container",
              action: "rm",
              target: c.id,
            })
          }
          onComposeAction={(action, project) =>
            runAction("compose", action, project)
          }
          onOpenLogs={handleOpenLogs}
          onOpenShell={handleOpenShell}
          onInspect={(c) => setInspectContainerId(c.id)}
        />
      )}

      {activeTab === "compose" && (
        <ComposeView
          t={t}
          projects={snap.composeProjects}
          containers={snap.containers}
          busyKeys={busyKeys}
          onComposeAction={(action, project) =>
            runAction("compose", action, project)
          }
          onViewStackContainers={(project) => {
            setComposeFilter(project);
            setActiveTab("containers");
          }}
        />
      )}

      {(activeTab === "images" ||
        activeTab === "volumes" ||
        activeTab === "networks") && (
        <DockerResourcesView
          mode={activeTab}
          t={t}
          containers={snap.containers}
          images={snap.images}
          volumes={snap.volumes}
          networks={snap.networks}
          busyKeys={busyKeys}
          onRequestRemoveImage={(img) =>
            setConfirmDialog({
              title: t.dockerConfirmRemoveImageTitle,
              body: t.dockerConfirmRemoveImageBody.replace(
                "{name}",
                `${img.repository}:${img.tag}`,
              ),
              scope: "image",
              action: "rm",
              target: img.id,
            })
          }
          onRequestPruneImages={() =>
            setConfirmDialog({
              title: t.dockerConfirmPruneImagesTitle,
              body: t.dockerConfirmPruneImagesBody,
              scope: "image",
              action: "prune",
              target: "",
            })
          }
          onRequestRemoveVolume={(vol) =>
            setConfirmDialog({
              title: t.dockerConfirmRemoveVolumeTitle,
              body: t.dockerConfirmRemoveVolumeBody.replace("{name}", vol.name),
              scope: "volume",
              action: "rm",
              target: vol.name,
            })
          }
          onRequestPruneVolumes={() =>
            setConfirmDialog({
              title: t.dockerConfirmPruneVolumesTitle,
              body: t.dockerConfirmPruneVolumesBody,
              scope: "volume",
              action: "prune",
              target: "",
            })
          }
          onRequestRemoveNetwork={(net) =>
            setConfirmDialog({
              title: t.dockerConfirmRemoveNetworkTitle,
              body: t.dockerConfirmRemoveNetworkBody.replace(
                "{name}",
                net.name,
              ),
              scope: "network",
              action: "rm",
              target: net.id,
            })
          }
        />
      )}

      {/* Inspect Drawer */}
      {inspectContainer && (
        <ContainerInspectDrawer
          hostId={host.id}
          container={inspectContainer}
          t={t}
          busyKeys={busyKeys}
          onClose={() => setInspectContainerId(null)}
          onContainerAction={(action, c) =>
            runAction("container", action, c.id)
          }
          onOpenLogs={handleOpenLogs}
          onOpenShell={handleOpenShell}
        />
      )}

      {/* Live Logs Modal */}
      {logsTarget && (
        <DockerLogsModal
          hostId={host.id}
          containerId={logsTarget.containerId}
          containerName={logsTarget.containerName}
          initialFollow={logsTarget.running}
          language={language}
          onClose={() => setLogsTarget(null)}
          onDiagnoseWithAi={
            onDiagnoseDockerWithAi
              ? (payload) => {
                  setLogsTarget(null);
                  onDiagnoseDockerWithAi(payload);
                }
              : undefined
          }
        />
      )}

      {/* Destructive Action Confirmation Modal */}
      {confirmDialog && (
        <div
          onClick={() => setConfirmDialog(null)}
          className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ui-modal-content surface-elevated w-full max-w-md rounded-2xl border border-border overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-border flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <h3 className="text-sm font-semibold text-foreground">
                {confirmDialog.title}
              </h3>
            </div>
            <div className="px-5 py-4 text-xs text-muted-foreground leading-relaxed">
              {confirmDialog.body}
            </div>
            <div className="px-5 py-3 border-t border-border flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent/70 border border-border/60 cursor-pointer"
              >
                {t.dockerConfirmCancel}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-500 text-white hover:bg-rose-600 cursor-pointer"
              >
                {t.dockerConfirmAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
