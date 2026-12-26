import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RotateCw,
  ScrollText,
  Search,
  Square,
  Terminal,
  X,
} from "lucide-react";
import type { AppI18nStrings } from "../../i18n";
import type { DockerContainerDetail, DockerContainerItem } from "../../types";
import { isSensitiveEnvKey } from "../../utils/dockerView";

type InspectTab = "overview" | "envMounts" | "networks";

interface ContainerInspectDrawerProps {
  hostId: string;
  container: DockerContainerItem;
  t: AppI18nStrings;
  busyKeys: Set<string>;
  onClose: () => void;
  onContainerAction: (
    action: "start" | "stop" | "restart",
    container: DockerContainerItem,
  ) => void;
  onOpenLogs: (container: DockerContainerItem) => void;
  onOpenShell?: (container: DockerContainerItem) => void;
}

export const ContainerInspectDrawer: React.FC<ContainerInspectDrawerProps> = ({
  hostId,
  container,
  t,
  busyKeys,
  onClose,
  onContainerAction,
  onOpenLogs,
  onOpenShell,
}) => {
  const [tab, setTab] = useState<InspectTab>("overview");
  const [detail, setDetail] = useState<DockerContainerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [envFilter, setEnvFilter] = useState("");
  const [revealedEnvKeys, setRevealedEnvKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke<DockerContainerDetail>(
        "inspect_docker_container",
        {
          hostId,
          containerId: container.id,
        },
      );
      setDetail(res);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [hostId, container.id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    setRevealedEnvKeys(new Set());
    setEnvFilter("");
  }, [container.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 1500);
    } catch {
      // ignore
    }
  };

  const toggleRevealEnv = (envKey: string) => {
    setRevealedEnvKeys((prev) => {
      const next = new Set(prev);
      if (next.has(envKey)) next.delete(envKey);
      else next.add(envKey);
      return next;
    });
  };

  const filteredEnv = useMemo(() => {
    if (!detail) return [];
    const q = envFilter.trim().toLowerCase();
    if (!q) return detail.env;
    return detail.env.filter(
      (item) =>
        item.key.toLowerCase().includes(q) ||
        (!isSensitiveEnvKey(item.key) &&
          item.value.toLowerCase().includes(q)),
    );
  }, [detail, envFilter]);

  const running = container.state === "running";
  const rowBusy =
    busyKeys.has(`container:start:${container.id}`) ||
    busyKeys.has(`container:stop:${container.id}`) ||
    busyKeys.has(`container:restart:${container.id}`);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-[1px]"
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl h-full bg-popover border-l border-border shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-border bg-header/80 space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    running
                      ? "bg-emerald-400"
                      : container.state === "paused"
                        ? "bg-amber-400"
                        : "bg-zinc-500"
                  }`}
                />
                <h3 className="text-sm font-bold text-foreground font-mono truncate">
                  {container.name}
                </h3>
                {detail?.healthStatus && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      detail.healthStatus === "healthy"
                        ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                        : detail.healthStatus === "unhealthy"
                          ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                          : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                    }`}
                  >
                    {detail.healthStatus}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground font-mono truncate mt-0.5 pl-4">
                {container.image}
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={loadDetail}
                disabled={loading}
                title={t.dockerRefresh}
                className="p-1.5 rounded-lg bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground border border-border/60 cursor-pointer disabled:opacity-45"
              >
                <RotateCw
                  className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {running ? (
              <button
                type="button"
                disabled={rowBusy}
                onClick={() => onContainerAction("stop", container)}
                className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/25 text-xs font-medium cursor-pointer disabled:opacity-45"
              >
                <Square className="w-3 h-3" />
                {t.dockerActionStop}
              </button>
            ) : (
              <button
                type="button"
                disabled={rowBusy}
                onClick={() => onContainerAction("start", container)}
                className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/25 text-xs font-medium cursor-pointer disabled:opacity-45"
              >
                <Play className="w-3 h-3" />
                {t.dockerActionStart}
              </button>
            )}
            <button
              type="button"
              disabled={rowBusy}
              onClick={() => onContainerAction("restart", container)}
              className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-secondary hover:bg-accent text-foreground border border-border/70 text-xs font-medium cursor-pointer disabled:opacity-45"
            >
              <RotateCw className="w-3 h-3" />
              {t.dockerActionRestart}
            </button>
            <button
              type="button"
              onClick={() => onOpenLogs(container)}
              className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-secondary hover:bg-accent text-foreground border border-border/70 text-xs font-medium cursor-pointer"
            >
              <ScrollText className="w-3 h-3" />
              {t.dockerActionLogs}
            </button>
            {running && onOpenShell && (
              <button
                type="button"
                onClick={() => onOpenShell(container)}
                className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-secondary hover:bg-accent text-foreground border border-border/70 text-xs font-medium cursor-pointer"
              >
                <Terminal className="w-3 h-3" />
                {t.dockerActionShell}
              </button>
            )}
          </div>
        </div>

        {/* Inner Tabs */}
        <div className="px-5 border-b border-border/70 bg-card/50 flex items-center gap-1 shrink-0">
          {(
            [
              ["overview", t.dockerInspectTabOverview],
              ["envMounts", t.dockerInspectTabEnvMounts],
              ["networks", t.dockerInspectTabNetworks],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-2.5 text-xs border-b-2 transition-colors cursor-pointer ${
                tab === id
                  ? "border-primary text-foreground font-semibold"
                  : "border-transparent text-muted-foreground hover:text-foreground font-medium"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs select-text">
          {loading && !detail ? (
            <div className="py-12 flex items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <span>{t.dockerInspectLoading}</span>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-danger/15 border border-danger/30 text-danger space-y-2">
              <div className="font-semibold">{t.dockerInspectError}</div>
              <div className="font-mono text-[11px] break-all">{error}</div>
            </div>
          ) : detail ? (
            <>
              {tab === "overview" && (
                <div className="space-y-5">
                  <div className="surface-recessed rounded-xl p-4 space-y-2.5">
                    {(
                      [
                        [t.dockerInspectFullId, detail.id, "id"],
                        [t.dockerInspectImage, detail.image, "img"],
                        [t.dockerInspectCreated, detail.created, "created"],
                        [
                          t.dockerInspectRestartPolicy,
                          detail.restartPolicy,
                          "restart",
                        ],
                        [
                          t.dockerInspectHealth,
                          detail.healthStatus || "—",
                          "health",
                        ],
                        [
                          t.dockerInspectWorkingDir,
                          detail.workingDir || "—",
                          "cwd",
                        ],
                        [
                          t.dockerInspectEntrypoint,
                          detail.entrypoint.join(" ") || "—",
                          "entry",
                        ],
                        [
                          t.dockerInspectCmd,
                          detail.cmd.join(" ") || "—",
                          "cmd",
                        ],
                      ] as const
                    ).map(([label, val, copyId]) => (
                      <div
                        key={copyId}
                        className="grid grid-cols-[120px_1fr_auto] items-start gap-2"
                      >
                        <span className="text-muted-foreground">{label}</span>
                        <span className="font-mono text-[11px] text-foreground break-all">
                          {val}
                        </span>
                        {val && val !== "—" ? (
                          <button
                            type="button"
                            onClick={() => handleCopy(val, copyId)}
                            className="p-1 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                            title={
                              copiedKey === copyId ? t.dockerCopySuccess : label
                            }
                          >
                            {copiedKey === copyId ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        ) : (
                          <span className="w-5" />
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.dockerInspectPorts}
                    </h4>
                    {detail.ports.length === 0 ? (
                      <div className="surface-recessed rounded-xl p-4 text-muted-foreground">
                        {t.dockerInspectNoPorts}
                      </div>
                    ) : (
                      <div className="surface-recessed rounded-xl overflow-hidden divide-y divide-border/50">
                        {detail.ports.map((p, idx) => {
                          const published = p.hostPort
                            ? `${p.hostIp || "0.0.0.0"}:${p.hostPort}`
                            : "";
                          const pKey = `port:${idx}`;
                          return (
                            <div
                              key={pKey}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-2 font-mono text-[11px]"
                            >
                              <span className="text-foreground">
                                {published ? (
                                  <>
                                    <span className="text-primary">
                                      {published}
                                    </span>
                                    <span className="text-muted-foreground mx-1.5">
                                      →
                                    </span>
                                    {p.containerPort}
                                  </>
                                ) : (
                                  <>
                                    {p.containerPort}{" "}
                                    <span className="text-muted-foreground font-sans text-[10.5px]">
                                      ({t.dockerInspectUnpublished})
                                    </span>
                                  </>
                                )}
                              </span>
                              {published && (
                                <button
                                  type="button"
                                  onClick={() => handleCopy(published, pKey)}
                                  className="p-1 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  {copiedKey === pKey ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === "envMounts" && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {t.dockerInspectEnv} ({detail.env.length})
                      </h4>
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={envFilter}
                        onChange={(e) => setEnvFilter(e.target.value)}
                        placeholder={t.dockerInspectEnvFilter}
                        className="ui-input h-8 pl-8! text-xs"
                      />
                    </div>
                    {filteredEnv.length === 0 ? (
                      <div className="surface-recessed rounded-xl p-4 text-muted-foreground">
                        {t.dockerInspectNoEnv}
                      </div>
                    ) : (
                      <div className="surface-recessed rounded-xl overflow-hidden divide-y divide-border/50">
                        {filteredEnv.map((item) => {
                          const sensitive = isSensitiveEnvKey(item.key);
                          const revealed =
                            !sensitive || revealedEnvKeys.has(item.key);
                          const copyId = `env:${item.key}`;
                          return (
                            <div
                              key={item.key}
                              className="px-3 py-2 flex items-start justify-between gap-2 font-mono text-[11px]"
                            >
                              <div className="min-w-0 flex-1 break-all">
                                <span className="text-sky-400 font-semibold">
                                  {item.key}
                                </span>
                                <span className="text-muted-foreground mx-1">
                                  =
                                </span>
                                <span className="text-foreground">
                                  {revealed ? item.value : "••••••••"}
                                </span>
                              </div>
                              <div className="flex items-center gap-0.5 shrink-0">
                                {sensitive && (
                                  <button
                                    type="button"
                                    onClick={() => toggleRevealEnv(item.key)}
                                    title={
                                      revealed
                                        ? t.dockerInspectHide
                                        : t.dockerInspectReveal
                                    }
                                    className="p-1 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                                  >
                                    {revealed ? (
                                      <EyeOff className="w-3 h-3" />
                                    ) : (
                                      <Eye className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopy(
                                      `${item.key}=${item.value}`,
                                      copyId,
                                    )
                                  }
                                  title={
                                    copiedKey === copyId
                                      ? t.dockerCopySuccess
                                      : item.key
                                  }
                                  className="p-1 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  {copiedKey === copyId ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.dockerInspectMounts} ({detail.mounts.length})
                    </h4>
                    {detail.mounts.length === 0 ? (
                      <div className="surface-recessed rounded-xl p-4 text-muted-foreground">
                        {t.dockerInspectNoMounts}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {detail.mounts.map((m, idx) => (
                          <div
                            key={`${m.destination}-${idx}`}
                            className="surface-recessed rounded-xl p-3 space-y-1 font-mono text-[11px]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-1.5 py-0.5 rounded-md bg-secondary text-[10px] text-muted-foreground uppercase">
                                {m.mountType || "mount"}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
                                  m.rw
                                    ? "bg-emerald-500/12 text-emerald-400 border-emerald-500/25"
                                    : "bg-amber-500/12 text-amber-400 border-amber-500/25"
                                }`}
                              >
                                {m.rw ? "RW" : "RO"}
                              </span>
                            </div>
                            <div className="text-muted-foreground break-all">
                              {m.source || m.name || "—"}
                            </div>
                            <div className="text-foreground break-all">
                              → {m.destination}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === "networks" && (
                <div className="space-y-2.5">
                  {detail.networks.length === 0 ? (
                    <div className="surface-recessed rounded-xl p-4 text-muted-foreground">
                      {t.dockerInspectNoNetworks}
                    </div>
                  ) : (
                    detail.networks.map((n) => (
                      <div
                        key={n.name}
                        className="surface-recessed rounded-xl p-4 space-y-2"
                      >
                        <div className="font-mono font-semibold text-foreground text-[12.5px]">
                          {n.name}
                        </div>
                        <div className="grid grid-cols-[90px_1fr] gap-y-1 gap-x-2 text-[11px]">
                          <span className="text-muted-foreground">
                            {t.dockerInspectIp}
                          </span>
                          <span className="font-mono text-foreground">
                            {n.ipAddress || "—"}
                          </span>
                          <span className="text-muted-foreground">
                            {t.dockerInspectGateway}
                          </span>
                          <span className="font-mono text-foreground">
                            {n.gateway || "—"}
                          </span>
                          <span className="text-muted-foreground">
                            {t.dockerInspectMac}
                          </span>
                          <span className="font-mono text-foreground">
                            {n.macAddress || "—"}
                          </span>
                          <span className="text-muted-foreground">
                            {t.dockerInspectAliases}
                          </span>
                          <span className="font-mono text-foreground">
                            {n.aliases.length > 0 ? n.aliases.join(", ") : "—"}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
};
