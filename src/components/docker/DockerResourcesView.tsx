import React, { useMemo, useState } from "react";
import { Check, Copy, Loader2, Search, Trash2, X } from "lucide-react";
import type { AppI18nStrings } from "../../i18n";
import type {
  DockerContainerItem,
  DockerImageItem,
  DockerNetworkItem,
  DockerVolumeItem,
} from "../../types";
import {
  computeUsedImageRefs,
  isDockerImageInUse,
} from "../../utils/dockerView";

const SYSTEM_NETWORKS = new Set(["bridge", "host", "none"]);

interface DockerResourcesViewProps {
  mode: "images" | "volumes" | "networks";
  t: AppI18nStrings;
  containers: DockerContainerItem[];
  images: DockerImageItem[];
  volumes: DockerVolumeItem[];
  networks: DockerNetworkItem[];
  busyKeys: Set<string>;
  onRequestRemoveImage: (image: DockerImageItem) => void;
  onRequestPruneImages: () => void;
  onRequestRemoveVolume: (volume: DockerVolumeItem) => void;
  onRequestPruneVolumes: () => void;
  onRequestRemoveNetwork: (network: DockerNetworkItem) => void;
}

export const DockerResourcesView: React.FC<DockerResourcesViewProps> = ({
  mode,
  t,
  containers,
  images,
  volumes,
  networks,
  busyKeys,
  onRequestRemoveImage,
  onRequestPruneImages,
  onRequestRemoveVolume,
  onRequestPruneVolumes,
  onRequestRemoveNetwork,
}) => {
  const [query, setQuery] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const usedRefs = useMemo(
    () => computeUsedImageRefs(containers),
    [containers],
  );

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

  const q = query.trim().toLowerCase();

  const searchPlaceholder =
    mode === "images"
      ? t.dockerSearchImages
      : mode === "volumes"
        ? t.dockerSearchVolumes
        : t.dockerSearchNetworks;

  const filteredImages = useMemo(() => {
    if (mode !== "images") return [];
    if (!q) return images;
    return images.filter(
      (img) =>
        img.repository.toLowerCase().includes(q) ||
        img.tag.toLowerCase().includes(q) ||
        img.id.toLowerCase().includes(q),
    );
  }, [images, mode, q]);

  const filteredVolumes = useMemo(() => {
    if (mode !== "volumes") return [];
    if (!q) return volumes;
    return volumes.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.driver.toLowerCase().includes(q) ||
        v.mountpoint.toLowerCase().includes(q),
    );
  }, [volumes, mode, q]);

  const filteredNetworks = useMemo(() => {
    if (mode !== "networks") return [];
    if (!q) return networks;
    return networks.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.driver.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q),
    );
  }, [networks, mode, q]);

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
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

        {mode === "images" && (
          <button
            type="button"
            disabled={busyKeys.has("image:prune:")}
            onClick={onRequestPruneImages}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-medium cursor-pointer disabled:opacity-45"
          >
            {busyKeys.has("image:prune:") ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            <span>{t.dockerPruneImages}</span>
          </button>
        )}

        {mode === "volumes" && (
          <button
            type="button"
            disabled={busyKeys.has("volume:prune:")}
            onClick={onRequestPruneVolumes}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-medium cursor-pointer disabled:opacity-45"
          >
            {busyKeys.has("volume:prune:") ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            <span>{t.dockerPruneVolumes}</span>
          </button>
        )}
      </div>

      {mode === "images" &&
        (filteredImages.length === 0 ? (
          <div className="surface-card rounded-2xl p-10 text-center text-xs text-muted-foreground border border-border/80">
            {t.dockerNoImages}
          </div>
        ) : (
          <div className="surface-card rounded-2xl overflow-hidden border border-border/80">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-header/70 text-[11px] text-muted-foreground border-b border-border/70">
                  <tr>
                    <th className="py-2.5 px-3.5 font-semibold">
                      {t.dockerColImage}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">{t.dockerColId}</th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t.dockerColUsage}
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      {t.dockerColSize}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t.dockerColCreated}
                    </th>
                    <th className="py-2.5 px-3.5 font-semibold text-right">
                      {t.dockerColActions}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/45">
                  {filteredImages.map((img) => {
                    const inUse = isDockerImageInUse(img, usedRefs);
                    const busy = busyKeys.has(`image:rm:${img.id}`);
                    return (
                      <tr
                        key={`${img.id}-${img.repository}-${img.tag}`}
                        className="hover:bg-accent/40 transition-colors"
                      >
                        <td className="py-2.5 px-3.5 font-mono font-medium text-foreground">
                          {img.repository}:{img.tag}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-muted-foreground">
                          {img.id.replace(/^sha256:/i, "").slice(0, 12)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-medium border ${
                              inUse
                                ? "bg-emerald-500/12 text-emerald-400 border-emerald-500/25"
                                : "bg-secondary text-muted-foreground border-border/70"
                            }`}
                          >
                            {inUse ? t.dockerImageInUse : t.dockerImageUnused}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-foreground">
                          {img.size}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap">
                          {img.createdSince}
                        </td>
                        <td className="py-2.5 px-3.5 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onRequestRemoveImage(img)}
                            title={t.dockerActionRemove}
                            className="h-7 w-7 inline-flex items-center justify-center rounded-lg hover:bg-rose-500/20 text-muted-foreground hover:text-rose-400 cursor-pointer disabled:opacity-45"
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}

      {mode === "volumes" &&
        (filteredVolumes.length === 0 ? (
          <div className="surface-card rounded-2xl p-10 text-center text-xs text-muted-foreground border border-border/80">
            {t.dockerNoVolumes}
          </div>
        ) : (
          <div className="surface-card rounded-2xl overflow-hidden border border-border/80">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-header/70 text-[11px] text-muted-foreground border-b border-border/70">
                  <tr>
                    <th className="py-2.5 px-3.5 font-semibold">Volume</th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t.dockerColDriver}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t.dockerColMountpoint}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t.dockerColScope}
                    </th>
                    <th className="py-2.5 px-3.5 font-semibold text-right">
                      {t.dockerColActions}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/45">
                  {filteredVolumes.map((v) => {
                    const busy = busyKeys.has(`volume:rm:${v.name}`);
                    const cKey = `vol:${v.name}`;
                    return (
                      <tr
                        key={v.name}
                        className="hover:bg-accent/40 transition-colors"
                      >
                        <td className="py-2.5 px-3.5 font-mono font-medium text-foreground">
                          {v.name}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground font-mono">
                          {v.driver}
                        </td>
                        <td className="py-2.5 px-3 max-w-[360px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              title={v.mountpoint}
                              className="font-mono text-[11px] text-muted-foreground truncate"
                            >
                              {v.mountpoint}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(v.mountpoint, cKey)}
                              title={
                                copiedKey === cKey
                                  ? t.dockerCopySuccess
                                  : v.mountpoint
                              }
                              className="p-1 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                            >
                              {copiedKey === cKey ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          {v.scope}
                        </td>
                        <td className="py-2.5 px-3.5 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onRequestRemoveVolume(v)}
                            title={t.dockerActionRemove}
                            className="h-7 w-7 inline-flex items-center justify-center rounded-lg hover:bg-rose-500/20 text-muted-foreground hover:text-rose-400 cursor-pointer disabled:opacity-45"
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}

      {mode === "networks" &&
        (filteredNetworks.length === 0 ? (
          <div className="surface-card rounded-2xl p-10 text-center text-xs text-muted-foreground border border-border/80">
            {t.dockerNoNetworks}
          </div>
        ) : (
          <div className="surface-card rounded-2xl overflow-hidden border border-border/80">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-header/70 text-[11px] text-muted-foreground border-b border-border/70">
                  <tr>
                    <th className="py-2.5 px-3.5 font-semibold">Network</th>
                    <th className="py-2.5 px-3 font-semibold">{t.dockerColId}</th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t.dockerColDriver}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t.dockerColScope}
                    </th>
                    <th className="py-2.5 px-3.5 font-semibold text-right">
                      {t.dockerColActions}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/45">
                  {filteredNetworks.map((n) => {
                    const isSystem = SYSTEM_NETWORKS.has(n.name);
                    const busy = busyKeys.has(`network:rm:${n.id}`);
                    return (
                      <tr
                        key={n.id}
                        className="hover:bg-accent/40 transition-colors"
                      >
                        <td className="py-2.5 px-3.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-medium text-foreground">
                              {n.name}
                            </span>
                            {isSystem && (
                              <span className="px-1.5 py-0.5 rounded-md bg-secondary text-[10px] text-muted-foreground border border-border/70">
                                {t.dockerNetworkSystem}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-muted-foreground">
                          {n.id.slice(0, 12)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-muted-foreground">
                          {n.driver}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          {n.scope}
                        </td>
                        <td className="py-2.5 px-3.5 text-right">
                          {!isSystem ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onRequestRemoveNetwork(n)}
                              title={t.dockerActionRemove}
                              className="h-7 w-7 inline-flex items-center justify-center rounded-lg hover:bg-rose-500/20 text-muted-foreground hover:text-rose-400 cursor-pointer disabled:opacity-45"
                            >
                              {busy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          ) : (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
    </div>
  );
};
