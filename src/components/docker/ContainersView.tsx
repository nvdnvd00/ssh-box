import React, { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Play,
  RotateCw,
  ScrollText,
  Search,
  Square,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import type { AppI18nStrings } from "../../i18n";
import type { DockerContainerItem } from "../../types";
import {
  DockerContainerStateFilter,
  filterDockerContainers,
  groupContainersByCompose,
  parseDockerPercent,
  parseDockerPortsList,
} from "../../utils/dockerView";

type DockerViewMode = "table" | "cards";

const STORAGE_VIEW_MODE = "ssh-box:docker-view-mode";
const STORAGE_GROUP_COMPOSE = "ssh-box:docker-group-compose";

interface ContainersViewProps {
  t: AppI18nStrings;
  containers: DockerContainerItem[];
  runningCount: number;
  stoppedCount: number;
  pausedCount: number;
  busyKeys: Set<string>;
  composeFilter: string | null;
  onClearComposeFilter: () => void;
  onContainerAction: (
    action: "start" | "stop" | "restart",
    container: DockerContainerItem,
  ) => void;
  onRequestRemoveContainer: (container: DockerContainerItem) => void;
  onComposeAction: (
    action: "start" | "stop" | "restart",
    projectName: string,
  ) => void;
  onOpenLogs: (container: DockerContainerItem) => void;
  onOpenShell?: (container: DockerContainerItem) => void;
  onInspect: (container: DockerContainerItem) => void;
}

const MiniRing: React.FC<{ percent: number; color: string; label: string }> = ({
  percent,
  color,
  label,
}) => {
  const r = 20;
  const circ = 2 * Math.PI * r;
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative w-12 h-12 flex items-center justify-center">
        <svg width={48} height={48} className="-rotate-90">
          <circle
            cx={24}
            cy={24}
            r={r}
            fill="transparent"
            stroke="currentColor"
            strokeWidth={4.5}
            className="text-secondary"
          />
          <circle
            cx={24}
            cy={24}
            r={r}
            fill="transparent"
            stroke={color}
            strokeWidth={4.5}
            strokeDasharray={circ}
            strokeDashoffset={circ - (percent / 100) * circ}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute text-[10px] font-bold font-mono tabular-nums">
          {Math.round(percent)}%
        </span>
      </div>
      <span className="text-[10px] text-muted-foreground">{label}</span>
    </div>
  );
};

export const ContainersView: React.FC<ContainersViewProps> = ({
  t,
  containers,
  runningCount,
  stoppedCount,
  pausedCount,
  busyKeys,
  composeFilter,
  onClearComposeFilter,
  onContainerAction,
  onRequestRemoveContainer,
  onComposeAction,
  onOpenLogs,
  onOpenShell,
  onInspect,
}) => {
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] =
    useState<DockerContainerStateFilter>("all");
  const [viewMode, setViewMode] = useState<DockerViewMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_VIEW_MODE);
      if (saved === "table" || saved === "cards") return saved;
    } catch {
      // ignore
    }
    return "table";
  });
  const [groupByCompose, setGroupByCompose] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_GROUP_COMPOSE);
      if (saved === "true") return true;
      if (saved === "false") return false;
    } catch {
      // ignore
    }
    return false;
  });
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () => new Set(),
  );
  const [copiedPortKey, setCopiedPortKey] = useState<string | null>(null);

  const handleSetViewMode = (mode: DockerViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(STORAGE_VIEW_MODE, mode);
    } catch {
      // ignore
    }
  };

  const handleToggleGroup = () => {
    setGroupByCompose((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_GROUP_COMPOSE, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleGroupCollapsed = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleCopyPort = async (port: string, key: string) => {
    try {
      await navigator.clipboard.writeText(port);
      setCopiedPortKey(key);
      window.setTimeout(() => {
        setCopiedPortKey((cur) => (cur === key ? null : cur));
      }, 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const hasComposeLabels = useMemo(
    () => containers.some((c) => Boolean((c.composeProject || "").trim())),
    [containers],
  );

  const filtered = useMemo(
    () =>
      filterDockerContainers(containers, {
        query,
        stateFilter,
        composeProjectFilter: composeFilter,
      }),
    [containers, query, stateFilter, composeFilter],
  );

  const groups = useMemo(() => {
    if (!groupByCompose) {
      return [
        {
          key: "all",
          label: "",
          isCompose: false,
          containers: filtered,
        },
      ];
    }
    return groupContainersByCompose(filtered).map((g) => ({
      ...g,
      label: g.isCompose ? g.label : t.dockerStandaloneGroup,
    }));
  }, [filtered, groupByCompose, t.dockerStandaloneGroup]);

  const isBusy = (c: DockerContainerItem) =>
    busyKeys.has(`container:start:${c.id}`) ||
    busyKeys.has(`container:stop:${c.id}`) ||
    busyKeys.has(`container:restart:${c.id}`) ||
    busyKeys.has(`container:rm:${c.id}`);

  const isComposeBusy = (project: string) =>
    busyKeys.has(`compose:start:${project}`) ||
    busyKeys.has(`compose:stop:${project}`) ||
    busyKeys.has(`compose:restart:${project}`);

  const renderStateDot = (state: string) => {
    if (state === "running") {
      return (
        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.65)] shrink-0" />
      );
    }
    if (state === "paused") {
      return <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />;
    }
    return <span className="w-2 h-2 rounded-full bg-zinc-500 shrink-0" />;
  };

  const renderActionButtons = (c: DockerContainerItem, compact: boolean) => {
    const running = c.state === "running";
    const rowBusy = isBusy(c);
    const btnSize = compact
      ? "h-7 px-2 rounded-lg text-[11px]"
      : "h-7 px-2.5 rounded-lg text-xs";
    const iconBtn =
      "h-7 w-7 inline-flex items-center justify-center rounded-lg bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-foreground border border-border/60 transition-colors cursor-pointer disabled:opacity-45";

    return (
      <div
        className="flex items-center gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        {running ? (
          <button
            type="button"
            disabled={rowBusy}
            onClick={() => onContainerAction("stop", c)}
            title={t.dockerActionStop}
            className={`${btnSize} inline-flex items-center gap-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/25 font-medium cursor-pointer transition-colors disabled:opacity-45`}
          >
            {busyKeys.has(`container:stop:${c.id}`) ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Square className="w-3 h-3" />
            )}
            <span className="hidden 2xl:inline">{t.dockerActionStop}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={rowBusy}
            onClick={() => onContainerAction("start", c)}
            title={t.dockerActionStart}
            className={`${btnSize} inline-flex items-center gap-1 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/25 font-medium cursor-pointer transition-colors disabled:opacity-45`}
          >
            {busyKeys.has(`container:start:${c.id}`) ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Play className="w-3 h-3" />
            )}
            <span className="hidden 2xl:inline">{t.dockerActionStart}</span>
          </button>
        )}

        <button
          type="button"
          disabled={rowBusy}
          onClick={() => onContainerAction("restart", c)}
          title={t.dockerActionRestart}
          className={iconBtn}
        >
          {busyKeys.has(`container:restart:${c.id}`) ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
          ) : (
            <RotateCw className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onOpenLogs(c)}
          title={t.dockerActionLogs}
          className={iconBtn}
        >
          <ScrollText className="w-3.5 h-3.5" />
        </button>

        {running && onOpenShell && (
          <button
            type="button"
            onClick={() => onOpenShell(c)}
            title={t.dockerActionShell}
            className={iconBtn}
          >
            <Terminal className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onInspect(c)}
          title={t.dockerActionInspect}
          className={iconBtn}
        >
          <Eye className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={rowBusy}
          onClick={() => onRequestRemoveContainer(c)}
          title={t.dockerActionRemove}
          className="h-7 w-7 inline-flex items-center justify-center rounded-lg hover:bg-rose-500/20 text-muted-foreground hover:text-rose-400 border border-transparent hover:border-rose-500/25 transition-colors cursor-pointer disabled:opacity-45"
        >
          {busyKeys.has(`container:rm:${c.id}`) ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    );
  };

  const renderTable = (items: DockerContainerItem[]) => (
    <div className="surface-card rounded-2xl overflow-hidden border border-border/80">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-header/70 text-[11px] text-muted-foreground border-b border-border/70">
            <tr>
              <th className="py-2.5 px-3.5 font-semibold">{t.dockerColName}</th>
              <th className="py-2.5 px-3 font-semibold">{t.dockerColImage}</th>
              <th className="py-2.5 px-3 font-semibold">{t.dockerColPorts}</th>
              <th className="py-2.5 px-3 font-semibold text-right">
                {t.dockerColResources}
              </th>
              <th className="py-2.5 px-3.5 font-semibold text-right">
                {t.dockerColActions}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/45">
            {items.map((c) => {
              const running = c.state === "running";
              const ports = parseDockerPortsList(c.ports);
              const project = (c.composeProject || "").trim();
              return (
                <tr
                  key={c.id}
                  onClick={() => onInspect(c)}
                  className="hover:bg-accent/40 transition-colors cursor-pointer"
                >
                  <td className="py-2.5 px-3.5 min-w-[200px]">
                    <div className="flex items-center gap-2 min-w-0">
                      {renderStateDot(c.state)}
                      <span className="font-semibold text-foreground truncate">
                        {c.name}
                      </span>
                      {!groupByCompose && project && (
                        <span className="px-1.5 py-0.5 rounded-md bg-violet-500/12 text-violet-300 border border-violet-500/25 text-[10px] font-mono shrink-0">
                          {project}
                        </span>
                      )}
                    </div>
                    <div className="pl-4 text-[11px] text-muted-foreground truncate mt-0.5">
                      {c.status}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 max-w-[220px]">
                    <span
                      title={c.image}
                      className="font-mono text-[11.5px] text-muted-foreground truncate block"
                    >
                      {c.image}
                    </span>
                  </td>
                  <td
                    className="py-2.5 px-3 max-w-[260px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {ports.length === 0 ? (
                      <span className="text-muted-foreground/60">—</span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1">
                        {ports.slice(0, 2).map((p, idx) => {
                          const pKey = `${c.id}:${idx}`;
                          const copied = copiedPortKey === pKey;
                          return (
                            <button
                              key={pKey}
                              type="button"
                              onClick={() => handleCopyPort(p, pKey)}
                              title={copied ? t.dockerCopySuccess : p}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-primary/10 hover:bg-primary/20 border border-primary/25 text-primary font-mono text-[10.5px] cursor-pointer transition-colors max-w-[200px]"
                            >
                              <span className="truncate">{p}</span>
                              {copied && <Check className="w-2.5 h-2.5 shrink-0" />}
                            </button>
                          );
                        })}
                        {ports.length > 2 && (
                          <button
                            type="button"
                            onClick={() => onInspect(c)}
                            className="px-1.5 py-0.5 rounded-md bg-secondary text-muted-foreground hover:text-foreground text-[10px] font-mono cursor-pointer"
                          >
                            +{ports.length - 2}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {running ? (
                      <div className="inline-flex flex-col items-end leading-tight">
                        <span className="text-emerald-400 font-semibold text-[11px]">
                          CPU {c.cpuPerc || "0%"}
                        </span>
                        <span className="text-sky-400 text-[10.5px]">
                          RAM {c.memPerc || "0%"}
                          {c.memUsage ? ` · ${c.memUsage.split("/")[0]?.trim()}` : ""}
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground/60">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex justify-end">
                      {renderActionButtons(c, true)}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderCards = (items: DockerContainerItem[]) => (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5">
      {items.map((c) => {
        const running = c.state === "running";
        const cpuNum = parseDockerPercent(c.cpuPerc);
        const memNum = parseDockerPercent(c.memPerc);
        const ports = parseDockerPortsList(c.ports);
        const netParts = (c.netIo || "0B / 0B").split("/");
        const blockParts = (c.blockIo || "0B / 0B").split("/");
        const project = (c.composeProject || "").trim();

        return (
          <div
            key={c.id}
            onClick={() => onInspect(c)}
            className="surface-card rounded-2xl p-4 border border-border hover:border-primary/45 flex flex-col justify-between gap-3.5 transition-all cursor-pointer"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {renderStateDot(c.state)}
                    <span className="text-sm font-bold text-foreground truncate">
                      {c.name}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground font-mono truncate mt-0.5 pl-4">
                    {c.image}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-secondary text-[10px] font-mono text-muted-foreground shrink-0 max-w-[110px] truncate">
                  {c.status}
                </span>
              </div>

              {(project || ports.length > 0) && (
                <div
                  className="flex flex-wrap gap-1 pl-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  {!groupByCompose && project && (
                    <span className="px-1.5 py-0.5 rounded-md bg-violet-500/12 border border-violet-500/25 text-violet-300 font-mono text-[10px]">
                      {project}
                    </span>
                  )}
                  {ports.slice(0, 2).map((p, idx) => {
                    const pKey = `card:${c.id}:${idx}`;
                    const copied = copiedPortKey === pKey;
                    return (
                      <button
                        key={pKey}
                        type="button"
                        onClick={() => handleCopyPort(p, pKey)}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-primary/10 hover:bg-primary/20 border border-primary/25 text-primary font-mono text-[10px] cursor-pointer"
                      >
                        <span>{p}</span>
                        {copied && <Check className="w-2.5 h-2.5" />}
                      </button>
                    );
                  })}
                  {ports.length > 2 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-secondary text-muted-foreground font-mono text-[10px]">
                      +{ports.length - 2}
                    </span>
                  )}
                </div>
              )}
            </div>

            {running && (
              <>
                <div className="flex items-center justify-around py-2 border-y border-border/60">
                  <MiniRing percent={cpuNum} color="#22c55e" label="CPU" />
                  <MiniRing percent={memNum} color="#38bdf8" label="RAM" />
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div>
                    <div className="text-muted-foreground font-sans text-[10px]">
                      Network
                    </div>
                    <div className="text-emerald-400">
                      ↑ {(netParts[0] || "0B").trim()}
                    </div>
                    <div className="text-sky-400">
                      ↓ {(netParts[1] || "0B").trim()}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-muted-foreground font-sans text-[10px]">
                      Block IO
                    </div>
                    <div className="text-foreground">
                      R {(blockParts[0] || "0B").trim()}
                    </div>
                    <div className="text-foreground">
                      W {(blockParts[1] || "0B").trim()}
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-1">
              {renderActionButtons(c, false)}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-3.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.dockerSearchContainers}
              className="ui-input h-9 pl-8! pr-8! text-xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                ["all", `${t.dockerFilterAll} (${containers.length})`],
                ["running", `${t.dockerStatusRunning} (${runningCount})`],
                ["stopped", `${t.dockerStatusStopped} (${stoppedCount})`],
                ["paused", `${t.dockerStatusPaused} (${pausedCount})`],
              ] as const
            ).map(([st, label]) => (
              <button
                key={st}
                type="button"
                onClick={() => setStateFilter(st)}
                className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold transition-all cursor-pointer ${
                  stateFilter === st
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "bg-secondary/80 text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {composeFilter && (
            <button
              type="button"
              onClick={onClearComposeFilter}
              title={t.dockerClearFilter}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-500/15 text-violet-300 border border-violet-500/35 text-[11.5px] font-medium cursor-pointer hover:bg-violet-500/25"
            >
              <Layers className="w-3 h-3" />
              <span className="font-mono">{composeFilter}</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasComposeLabels && (
            <button
              type="button"
              onClick={handleToggleGroup}
              className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                groupByCompose
                  ? "bg-violet-500/15 text-violet-300 border-violet-500/35"
                  : "bg-secondary/80 text-muted-foreground border-border/80 hover:text-foreground"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.dockerGroupCompose}</span>
            </button>
          )}

          <div className="inline-flex items-center p-0.5 rounded-xl bg-secondary/80 border border-border/80">
            <button
              type="button"
              onClick={() => handleSetViewMode("table")}
              title={t.dockerViewTable}
              className={`h-7 px-2 rounded-lg inline-flex items-center gap-1 text-xs cursor-pointer transition-colors ${
                viewMode === "table"
                  ? "bg-card text-foreground shadow-2xs font-medium"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleSetViewMode("cards")}
              title={t.dockerViewCards}
              className={`h-7 px-2 rounded-lg inline-flex items-center gap-1 text-xs cursor-pointer transition-colors ${
                viewMode === "cards"
                  ? "bg-card text-foreground shadow-2xs font-medium"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {filtered.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center text-xs text-muted-foreground border border-border/80">
          {t.dockerNoContainers}
        </div>
      ) : groupByCompose ? (
        <div className="space-y-3">
          {groups.map((g) => {
            const collapsed = collapsedGroups.has(g.key);
            const gRunning = g.containers.filter(
              (c) => c.state === "running",
            ).length;
            const gBusy = g.isCompose && isComposeBusy(g.label);
            return (
              <div key={g.key} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-secondary/55 border border-border/70">
                  <button
                    type="button"
                    onClick={() => toggleGroupCollapsed(g.key)}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer"
                  >
                    {collapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                    <Layers
                      className={`w-3.5 h-3.5 ${
                        g.isCompose ? "text-violet-400" : "text-muted-foreground"
                      }`}
                    />
                    <span className={g.isCompose ? "font-mono" : ""}>
                      {g.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-card border border-border/60 text-[10.5px] font-mono text-muted-foreground">
                      {gRunning}/{g.containers.length}
                    </span>
                  </button>

                  {g.isCompose && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={gBusy}
                        onClick={() => onComposeAction("start", g.label)}
                        className="h-6 px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[11px] font-medium cursor-pointer disabled:opacity-45 inline-flex items-center gap-1"
                      >
                        {busyKeys.has(`compose:start:${g.label}`) && (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        )}
                        {t.dockerActionStart}
                      </button>
                      <button
                        type="button"
                        disabled={gBusy}
                        onClick={() => onComposeAction("restart", g.label)}
                        className="h-6 px-2 rounded-lg bg-card hover:bg-accent text-foreground border border-border/60 text-[11px] font-medium cursor-pointer disabled:opacity-45 inline-flex items-center gap-1"
                      >
                        {busyKeys.has(`compose:restart:${g.label}`) && (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        )}
                        {t.dockerActionRestart}
                      </button>
                      <button
                        type="button"
                        disabled={gBusy}
                        onClick={() => onComposeAction("stop", g.label)}
                        className="h-6 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[11px] font-medium cursor-pointer disabled:opacity-45 inline-flex items-center gap-1"
                      >
                        {busyKeys.has(`compose:stop:${g.label}`) && (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        )}
                        {t.dockerActionStop}
                      </button>
                    </div>
                  )}
                </div>
                {!collapsed &&
                  (viewMode === "table"
                    ? renderTable(g.containers)
                    : renderCards(g.containers))}
              </div>
            );
          })}
        </div>
      ) : viewMode === "table" ? (
        renderTable(filtered)
      ) : (
        renderCards(filtered)
      )}
    </div>
  );
};
