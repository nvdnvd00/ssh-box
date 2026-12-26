import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Layers,
  Loader2,
  Play,
  RotateCw,
  Search,
  Square,
  X,
} from "lucide-react";
import type { AppI18nStrings } from "../../i18n";
import type { DockerComposeItem, DockerContainerItem } from "../../types";

interface ComposeViewProps {
  t: AppI18nStrings;
  projects: DockerComposeItem[];
  containers: DockerContainerItem[];
  busyKeys: Set<string>;
  onComposeAction: (
    action: "start" | "stop" | "restart",
    projectName: string,
  ) => void;
  onViewStackContainers: (projectName: string) => void;
}

export const ComposeView: React.FC<ComposeViewProps> = ({
  t,
  projects,
  containers,
  busyKeys,
  onComposeAction,
  onViewStackContainers,
}) => {
  const [query, setQuery] = useState("");
  const [copiedProject, setCopiedProject] = useState<string | null>(null);

  const countMap = useMemo(() => {
    const map = new Map<string, { total: number; running: number }>();
    for (const c of containers) {
      const p = (c.composeProject || "").trim();
      if (!p) continue;
      const cur = map.get(p) ?? { total: 0, running: 0 };
      cur.total += 1;
      if (c.state === "running") cur.running += 1;
      map.set(p, cur);
    }
    return map;
  }, [containers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (proj) =>
        proj.name.toLowerCase().includes(q) ||
        proj.configFiles.toLowerCase().includes(q) ||
        proj.status.toLowerCase().includes(q),
    );
  }, [projects, query]);

  const handleCopyConfig = async (name: string, path: string) => {
    try {
      await navigator.clipboard.writeText(path);
      setCopiedProject(name);
      window.setTimeout(() => {
        setCopiedProject((cur) => (cur === name ? null : cur));
      }, 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="relative max-w-sm">
        <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.dockerSearchCompose}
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

      {filtered.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center text-xs text-muted-foreground border border-border/80">
          {t.dockerNoCompose}
        </div>
      ) : (
        <div className="surface-card rounded-2xl overflow-hidden border border-border/80">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-header/70 text-[11px] text-muted-foreground border-b border-border/70">
                <tr>
                  <th className="py-2.5 px-3.5 font-semibold">Stack</th>
                  <th className="py-2.5 px-3 font-semibold">{t.dockerColStatus}</th>
                  <th className="py-2.5 px-3 font-semibold">
                    {t.dockerColContainers}
                  </th>
                  <th className="py-2.5 px-3 font-semibold">
                    {t.dockerColConfigFiles}
                  </th>
                  <th className="py-2.5 px-3.5 font-semibold text-right">
                    {t.dockerColActions}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/45">
                {filtered.map((proj) => {
                  const counts = countMap.get(proj.name);
                  const busy =
                    busyKeys.has(`compose:start:${proj.name}`) ||
                    busyKeys.has(`compose:stop:${proj.name}`) ||
                    busyKeys.has(`compose:restart:${proj.name}`);
                  const runningStatus = proj.status
                    .toLowerCase()
                    .includes("running");
                  return (
                    <tr
                      key={proj.name}
                      className="hover:bg-accent/40 transition-colors"
                    >
                      <td className="py-2.5 px-3.5">
                        <div className="flex items-center gap-2 font-mono font-semibold text-foreground">
                          <Layers className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                          <span>{proj.name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono border ${
                            runningStatus
                              ? "bg-emerald-500/12 text-emerald-400 border-emerald-500/25"
                              : "bg-secondary text-muted-foreground border-border/70"
                          }`}
                        >
                          {proj.status || "—"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => onViewStackContainers(proj.name)}
                          className="text-xs font-mono text-primary hover:underline cursor-pointer"
                        >
                          {counts
                            ? `${counts.running}/${counts.total}`
                            : t.dockerActionViewContainers}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 max-w-[320px]">
                        {proj.configFiles ? (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              title={proj.configFiles}
                              className="font-mono text-[11px] text-muted-foreground truncate"
                            >
                              {proj.configFiles}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyConfig(proj.name, proj.configFiles)
                              }
                              title={
                                copiedProject === proj.name
                                  ? t.dockerCopySuccess
                                  : proj.configFiles
                              }
                              className="p-1 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                            >
                              {copiedProject === proj.name ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-muted-foreground/60">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onComposeAction("start", proj.name)}
                            className="h-7 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/25 text-[11.5px] font-medium cursor-pointer disabled:opacity-45 inline-flex items-center gap-1"
                          >
                            {busyKeys.has(`compose:start:${proj.name}`) ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                            {t.dockerActionStart}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onComposeAction("restart", proj.name)}
                            className="h-7 px-2.5 rounded-lg bg-secondary hover:bg-accent text-foreground border border-border/70 text-[11.5px] font-medium cursor-pointer disabled:opacity-45 inline-flex items-center gap-1"
                          >
                            {busyKeys.has(`compose:restart:${proj.name}`) ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RotateCw className="w-3 h-3" />
                            )}
                            {t.dockerActionRestart}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onComposeAction("stop", proj.name)}
                            className="h-7 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/25 text-[11.5px] font-medium cursor-pointer disabled:opacity-45 inline-flex items-center gap-1"
                          >
                            {busyKeys.has(`compose:stop:${proj.name}`) ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Square className="w-3 h-3" />
                            )}
                            {t.dockerActionStop}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
