import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  LayoutDashboard,
  Settings,
  Waypoints,
} from "lucide-react";
import type { AppI18nStrings } from "../i18n";
import { shortcutHint, withShortcutHint } from "../shortcuts";
import type { AppLanguage } from "../themes";
import type { HostEntry, PortForwardingRule, TabResources } from "../types";
import { getSettingsNavGroups, type SettingsTabId } from "./SettingsWorkspace";

export interface AppSidebarNavItem {
  id: TabResources;
  tabs?: TabResources[];
  label: string;
  count?: number;
  icon: React.ReactNode;
}

interface AppSidebarProps {
  workspaceView: "dashboard" | "resources" | "settings";
  resourceSubTab: TabResources;
  settingsSection: SettingsTabId;
  inspectedHostId: string | null;
  language: AppLanguage;
  t: AppI18nStrings;
  navItems: AppSidebarNavItem[];
  activeTunnels: PortForwardingRule[];
  totalTunnelsCount: number;
  hosts: HostEntry[];
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onSelectDashboard: () => void;
  onSelectResourceTab: (tab: TabResources) => void;
  onSelectSettings: () => void;
  onSelectSettingsSection: (section: SettingsTabId) => void;
  onBackFromSettings: () => void;
}

interface TooltipState {
  visible: boolean;
  glide: boolean;
  x: number;
  y: number;
  label: string;
  count?: number;
  shortcut?: string;
  subtitle?: string;
  statusTone?: "live" | "idle";
}

const navDelayStyle = (index: number): React.CSSProperties =>
  ({ "--nav-i": index }) as React.CSSProperties;

/** Animated header glyph whose inner sidebar panel smoothly expands/collapses. */
export const SidebarToggleGlyph: React.FC<{ collapsed: boolean }> = ({
  collapsed,
}) => (
  <svg
    viewBox="0 0 18 18"
    fill="none"
    className="sidebar-toggle-glyph w-4 h-4"
    aria-hidden="true"
  >
    <rect
      x="1.75"
      y="2.75"
      width="14.5"
      height="12.5"
      rx="3"
      stroke="currentColor"
      strokeWidth="1.4"
    />
    <rect
      x="3.2"
      y="4.2"
      width={collapsed ? 1.8 : 4.2}
      height="9.6"
      rx="1.2"
      fill="currentColor"
      opacity={collapsed ? 0.35 : 0.72}
    />
    <line
      x1={collapsed ? 6.1 : 8.5}
      y1="3.4"
      x2={collapsed ? 6.1 : 8.5}
      y2="14.6"
      stroke="currentColor"
      strokeWidth="1.2"
      opacity={0.75}
    />
    <line
      x1={collapsed ? 8.8 : 10.6}
      y1="7"
      x2={collapsed ? 13.4 : 13.8}
      y2="7"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      opacity={collapsed ? 0.9 : 0.45}
    />
    <line
      x1={collapsed ? 8.8 : 10.6}
      y1="10.2"
      x2={collapsed ? 12.2 : 13.0}
      y2="10.2"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      opacity={collapsed ? 0.65 : 0.3}
    />
  </svg>
);

export const AppSidebar: React.FC<AppSidebarProps> = ({
  workspaceView,
  resourceSubTab,
  settingsSection,
  inspectedHostId,
  language,
  t,
  navItems,
  activeTunnels,
  totalTunnelsCount,
  hosts,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onSelectDashboard,
  onSelectResourceTab,
  onSelectSettings,
  onSelectSettingsSection,
  onBackFromSettings,
}) => {
  const asideRef = useRef<HTMLElement>(null);
  const navListRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const prevModeRef = useRef<"settings" | "workspace">(
    workspaceView === "settings" ? "settings" : "workspace",
  );
  const pillReadyRef = useRef(false);
  const transitionTimerRef = useRef<number | null>(null);
  const prevCollapsedRef = useRef(collapsed);

  const [isTransitioning, setIsTransitioning] = useState(false);
  const [pill, setPill] = useState<{
    top: number;
    height: number;
    visible: boolean;
    ready: boolean;
  }>({ top: 0, height: 40, visible: false, ready: false });

  const tipWasVisibleRef = useRef(false);
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    glide: false,
    x: 70,
    y: 0,
    label: "",
  });

  const isSettingsMode = workspaceView === "settings";
  const settingsGroups = isSettingsMode ? getSettingsNavGroups(language) : [];

  // Track active transition pulse on the right border shadow while width animates.
  useEffect(() => {
    if (prevCollapsedRef.current === collapsed) return;
    prevCollapsedRef.current = collapsed;
    setIsTransitioning(true);
    setTooltip((prev) => (prev.visible ? { ...prev, visible: false } : prev));
    tipWasVisibleRef.current = false;
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      setIsTransitioning(false);
      transitionTimerRef.current = null;
    }, 340);
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
    };
  }, [collapsed]);

  const activeKey = (() => {
    if (isSettingsMode) return `settings:${settingsSection}`;
    if (workspaceView === "dashboard" && !inspectedHostId) return "dashboard";
    if (workspaceView === "resources") {
      const matched = navItems.find((item) =>
        (item.tabs ?? [item.id]).includes(resourceSubTab),
      );
      if (matched) return `nav:${matched.id}`;
    }
    return null;
  })();

  const setItemRef = useCallback(
    (key: string) => (el: HTMLButtonElement | null) => {
      if (el) itemRefs.current.set(key, el);
      else itemRefs.current.delete(key);
    },
    [],
  );

  // Measure the active nav button so the indicator pill glides between items cleanly.
  useLayoutEffect(() => {
    const mode: "settings" | "workspace" = isSettingsMode
      ? "settings"
      : "workspace";
    if (prevModeRef.current !== mode) {
      prevModeRef.current = mode;
      pillReadyRef.current = false;
    }

    const measure = () => {
      const list = navListRef.current;
      const el = activeKey ? itemRefs.current.get(activeKey) : null;
      if (!list || !el) {
        setPill((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const listRect = list.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const top = Math.round((elRect.top - listRect.top) * 10) / 10;
      const height = Math.round(elRect.height * 10) / 10;
      const ready = pillReadyRef.current;
      setPill({ top, height, visible: true, ready });
      if (!pillReadyRef.current) {
        window.requestAnimationFrame(() => {
          pillReadyRef.current = true;
        });
      }
    };

    measure();
    const list = navListRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [activeKey, isSettingsMode, collapsed, mobileOpen]);

  const hideTooltip = useCallback(() => {
    tipWasVisibleRef.current = false;
    setTooltip((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  const showTooltip = useCallback(
    (
      el: HTMLElement,
      meta: {
        label: string;
        count?: number;
        shortcut?: string;
        subtitle?: string;
        statusTone?: "live" | "idle";
      },
    ) => {
      if (!collapsed || typeof window === "undefined" || window.innerWidth < 768) {
        return;
      }
      const rect = el.getBoundingClientRect();
      const asideRight = asideRef.current?.getBoundingClientRect().right ?? 61;
      const shouldGlide = tipWasVisibleRef.current;
      tipWasVisibleRef.current = true;
      setTooltip({
        visible: true,
        glide: shouldGlide,
        x: Math.round(asideRight + 10),
        y: Math.round(rect.top + rect.height / 2),
        label: meta.label,
        count: meta.count,
        shortcut: meta.shortcut,
        subtitle: meta.subtitle,
        statusTone: meta.statusTone,
      });
    },
    [collapsed],
  );

  // Dismiss tooltip when switching views or resizing below desktop breakpoint.
  useEffect(() => {
    hideTooltip();
  }, [workspaceView, hideTooltip]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 768) hideTooltip();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [hideTooltip]);

  const toggleTitle = withShortcutHint(
    collapsed ? t.sidebarExpand : t.sidebarCollapse,
    "toggleSidebar",
  );
  const openSettingsHint = shortcutHint("openSettings");
  const hasSshConfig = hosts.some((h) => h.source === "sshconfig");
  const syncLabel = hasSshConfig
    ? "~/.ssh/config synced"
    : `${hosts.length} hosts ready`;

  const tunnelTooltipSummary =
    activeTunnels.length > 0
      ? `${activeTunnels.length} active · ${syncLabel}`
      : `${totalTunnelsCount} saved · ${syncLabel}`;

  const itemBaseClass =
    "app-sidebar-item relative z-10 w-full h-10 flex items-center gap-3 pl-[11px] pr-2.5 rounded-xl text-[13px] font-medium border border-transparent transition-colors duration-150 cursor-pointer overflow-hidden whitespace-nowrap";

  const handleSelectItem = (fn: () => void) => {
    hideTooltip();
    onCloseMobile();
    fn();
  };

  let settingsNavIndex = 1;

  return (
    <>
      {/* Mobile slide-over backdrop */}
      <div
        onClick={onCloseMobile}
        data-open={mobileOpen ? "true" : "false"}
        aria-hidden={!mobileOpen}
        className="app-sidebar-backdrop md:hidden fixed inset-0 z-20 bg-black/50 backdrop-blur-xs"
      />

      <aside
        ref={asideRef}
        data-collapsed={collapsed ? "true" : "false"}
        data-mobile-open={mobileOpen ? "true" : "false"}
        data-transitioning={isTransitioning ? "true" : "false"}
        onMouseLeave={hideTooltip}
        className="app-sidebar shrink-0 bg-header/95 md:bg-header/85 border-r border-border/80 flex flex-col select-none"
      >
        <div
          onScroll={hideTooltip}
          className="h-full w-full flex flex-col justify-between px-2.5 py-3 overflow-y-auto overflow-x-hidden no-scrollbar"
        >
          {isSettingsMode ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => handleSelectItem(onBackFromSettings)}
                onMouseEnter={(e) =>
                  showTooltip(e.currentTarget, { label: t.navBack })
                }
                onFocus={(e) =>
                  showTooltip(e.currentTarget, { label: t.navBack })
                }
                aria-label={t.navBack}
                className={`${itemBaseClass} text-muted-foreground hover:bg-accent/60 hover:text-foreground`}
              >
                <span className="app-sidebar-icon">
                  <ArrowLeft className="w-4 h-4" />
                </span>
                <span
                  className="app-sidebar-label flex-1 min-w-0 text-left truncate"
                  style={navDelayStyle(0)}
                >
                  {t.navBack}
                </span>
              </button>

              <div ref={navListRef} className="relative space-y-2">
                <div
                  className="app-sidebar-active-pill"
                  data-ready={pill.ready ? "true" : "false"}
                  style={{
                    opacity: pill.visible ? 1 : 0,
                    height: `${pill.height}px`,
                    transform: `translate3d(0, ${pill.top}px, 0)`,
                  }}
                />

                {settingsGroups.map((group) => (
                  <div key={group.title} className="space-y-1">
                    <div className="app-sidebar-group-head">
                      <span className="app-sidebar-group-title text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground/75">
                        {group.title}
                      </span>
                      <span className="app-sidebar-group-rule" aria-hidden="true" />
                    </div>

                    {group.items.map((item) => {
                      const active = settingsSection === item.id;
                      const delayIdx = settingsNavIndex++;
                      return (
                        <button
                          key={item.id}
                          ref={setItemRef(`settings:${item.id}`)}
                          type="button"
                          data-active={active ? "true" : "false"}
                          aria-label={item.label}
                          aria-current={active ? "page" : undefined}
                          onClick={() =>
                            handleSelectItem(() =>
                              onSelectSettingsSection(item.id),
                            )
                          }
                          onMouseEnter={(e) =>
                            showTooltip(e.currentTarget, { label: item.label })
                          }
                          onFocus={(e) =>
                            showTooltip(e.currentTarget, { label: item.label })
                          }
                          className={`${itemBaseClass} ${
                            active
                              ? "text-foreground"
                              : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                          }`}
                        >
                          <span className="app-sidebar-icon">{item.icon}</span>
                          <span
                            className="app-sidebar-label flex-1 min-w-0 text-left truncate"
                            style={navDelayStyle(delayIdx)}
                          >
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div ref={navListRef} className="relative space-y-1">
                <div className="app-sidebar-group-head">
                  <span className="app-sidebar-group-title text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground/75">
                    Workspace
                  </span>
                  <span className="app-sidebar-group-rule" aria-hidden="true" />
                </div>

                <div
                  className="app-sidebar-active-pill"
                  data-ready={pill.ready ? "true" : "false"}
                  style={{
                    opacity: pill.visible ? 1 : 0,
                    height: `${pill.height}px`,
                    transform: `translate3d(0, ${pill.top}px, 0)`,
                  }}
                />

                <button
                  ref={setItemRef("dashboard")}
                  type="button"
                  data-active={
                    workspaceView === "dashboard" && !inspectedHostId
                      ? "true"
                      : "false"
                  }
                  aria-label={t.navDashboard}
                  aria-current={
                    workspaceView === "dashboard" && !inspectedHostId
                      ? "page"
                      : undefined
                  }
                  onClick={() => handleSelectItem(onSelectDashboard)}
                  onMouseEnter={(e) =>
                    showTooltip(e.currentTarget, { label: t.navDashboard })
                  }
                  onFocus={(e) =>
                    showTooltip(e.currentTarget, { label: t.navDashboard })
                  }
                  className={`${itemBaseClass} ${
                    workspaceView === "dashboard" && !inspectedHostId
                      ? "text-foreground"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  }`}
                >
                  <span className="app-sidebar-icon">
                    <LayoutDashboard className="w-4 h-4 text-emerald-400" />
                  </span>
                  <span
                    className="app-sidebar-label flex-1 min-w-0 text-left truncate"
                    style={navDelayStyle(0)}
                  >
                    {t.navDashboard}
                  </span>
                </button>

                {navItems.map((item, idx) => {
                  const active =
                    workspaceView === "resources" &&
                    (item.tabs ?? [item.id]).includes(resourceSubTab);
                  return (
                    <button
                      key={item.id}
                      ref={setItemRef(`nav:${item.id}`)}
                      type="button"
                      data-active={active ? "true" : "false"}
                      aria-label={item.label}
                      aria-current={active ? "page" : undefined}
                      onClick={() =>
                        handleSelectItem(() => onSelectResourceTab(item.id))
                      }
                      onMouseEnter={(e) =>
                        showTooltip(e.currentTarget, {
                          label: item.label,
                          count: item.count,
                        })
                      }
                      onFocus={(e) =>
                        showTooltip(e.currentTarget, {
                          label: item.label,
                          count: item.count,
                        })
                      }
                      className={`${itemBaseClass} ${
                        active
                          ? "text-foreground"
                          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                      }`}
                    >
                      <span className="app-sidebar-icon">{item.icon}</span>
                      <span
                        className="app-sidebar-label flex-1 min-w-0 flex items-center justify-between gap-2"
                        style={navDelayStyle(idx + 1)}
                      >
                        <span className="truncate">{item.label}</span>
                        {typeof item.count === "number" && item.count > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-background/70 border border-border/60 text-[10px] font-mono tabular-nums text-muted-foreground shrink-0">
                            {item.count}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2 pt-3 border-t border-border/70 shrink-0">
                {/* Expanded Active Tunnels Card */}
                <div className="app-sidebar-card-collapse">
                  <div className="pb-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectItem(() =>
                          onSelectResourceTab("portForwarding"),
                        )
                      }
                      className="surface-card rounded-xl p-2.5 space-y-2 text-left w-full hover:border-primary/45 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[9.5px] font-mono font-bold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
                          Active Tunnels
                        </span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            activeTunnels.length > 0
                              ? "bg-success animate-pulse shadow-[0_0_6px_rgba(52,211,153,0.75)]"
                              : "bg-muted-foreground/40"
                          }`}
                        />
                      </div>
                      {activeTunnels.length > 0 ? (
                        <div className="space-y-1.5">
                          {activeTunnels.slice(0, 2).map((rule) => {
                            const modePrefix =
                              rule.mode === "local"
                                ? "L"
                                : rule.mode === "remote"
                                  ? "R"
                                  : "D";
                            const targetHost = hosts.find(
                              (h) => h.id === rule.machineId,
                            );
                            const targetLabel =
                              targetHost?.alias ||
                              targetHost?.hostname ||
                              rule.targetHost ||
                              "host";
                            return (
                              <div key={rule.id} className="min-w-0">
                                <div className="font-mono text-[10.5px] font-semibold text-foreground truncate tabular-nums">
                                  {modePrefix} :{rule.localPort} → {targetLabel}
                                </div>
                                <div className="font-mono text-[9.5px] text-muted-foreground truncate tabular-nums">
                                  {rule.status === "reconnecting"
                                    ? "reconnecting"
                                    : "healthy"}
                                  {typeof rule.latencyMs === "number"
                                    ? ` · ${rule.latencyMs}ms`
                                    : ""}
                                </div>
                              </div>
                            );
                          })}
                          {activeTunnels.length > 2 && (
                            <div className="font-mono text-[9.5px] text-primary tabular-nums">
                              +{activeTunnels.length - 2} more
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-muted-foreground tabular-nums whitespace-nowrap">
                          <span>No active tunnels</span>
                          <span>{totalTunnelsCount} saved</span>
                        </div>
                      )}
                      <div className="border-t border-border/60 pt-1.5 flex items-center justify-between text-[10px] font-mono">
                        <span className="text-[var(--hl-info-fg)] truncate">
                          {syncLabel}
                        </span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Collapsed Active Tunnels Beacon */}
                <div className="app-sidebar-beacon-slot">
                  <div className="flex justify-center pb-0.5">
                    <button
                      type="button"
                      aria-label="Active Tunnels"
                      onClick={() =>
                        handleSelectItem(() =>
                          onSelectResourceTab("portForwarding"),
                        )
                      }
                      onMouseEnter={(e) =>
                        showTooltip(e.currentTarget, {
                          label: "Active Tunnels",
                          count:
                            activeTunnels.length > 0
                              ? activeTunnels.length
                              : undefined,
                          subtitle: tunnelTooltipSummary,
                          statusTone:
                            activeTunnels.length > 0 ? "live" : "idle",
                        })
                      }
                      onFocus={(e) =>
                        showTooltip(e.currentTarget, {
                          label: "Active Tunnels",
                          count:
                            activeTunnels.length > 0
                              ? activeTunnels.length
                              : undefined,
                          subtitle: tunnelTooltipSummary,
                          statusTone:
                            activeTunnels.length > 0 ? "live" : "idle",
                        })
                      }
                      className="app-sidebar-item relative h-10 w-10 rounded-xl bg-secondary/75 hover:bg-accent border border-border/80 hover:border-primary/45 inline-flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <span className="app-sidebar-icon">
                        <Waypoints className="w-4 h-4 text-indigo-400" />
                      </span>
                      <span
                        className={`absolute top-1.5 right-1.5 fleet-beacon-wrap ${
                          activeTunnels.length > 0 ? "fleet-beacon-live" : ""
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            activeTunnels.length > 0
                              ? "bg-success"
                              : "bg-muted-foreground/45"
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label={t.navSettings}
                  onClick={() => handleSelectItem(onSelectSettings)}
                  onMouseEnter={(e) =>
                    showTooltip(e.currentTarget, {
                      label: t.navSettings,
                      shortcut: openSettingsHint || undefined,
                    })
                  }
                  onFocus={(e) =>
                    showTooltip(e.currentTarget, {
                      label: t.navSettings,
                      shortcut: openSettingsHint || undefined,
                    })
                  }
                  className={`${itemBaseClass} text-muted-foreground hover:bg-accent/60 hover:text-foreground`}
                >
                  <span className="app-sidebar-icon">
                    <Settings className="w-4 h-4 text-primary" />
                  </span>
                  <span
                    className="app-sidebar-label flex-1 min-w-0 flex items-center justify-between gap-2"
                    style={navDelayStyle(navItems.length + 2)}
                  >
                    <span className="truncate">{t.navSettings}</span>
                    {openSettingsHint && (
                      <kbd className="text-[10px] font-mono tabular-nums text-muted-foreground shrink-0">
                        {openSettingsHint}
                      </kbd>
                    )}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Interactive right border rail (double-click to toggle) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={toggleTitle}
          title={toggleTitle}
          onDoubleClick={onToggleCollapse}
          className="app-sidebar-rail hidden md:block"
        />

        {/* Floating circular collapse/expand handle */}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={toggleTitle}
          aria-expanded={!collapsed}
          title={toggleTitle}
          className="app-sidebar-handle hidden md:inline-flex"
        >
          <ChevronLeft className="app-sidebar-handle-chevron w-3.5 h-3.5" />
        </button>
      </aside>

      {/* Gliding floating tooltip (desktop collapsed rail only) */}
      <div
        role="tooltip"
        aria-hidden={!tooltip.visible}
        data-visible={tooltip.visible ? "true" : "false"}
        data-glide={tooltip.glide ? "true" : "false"}
        className="app-sidebar-tooltip hidden md:block"
        style={
          {
            "--tip-x": `${tooltip.x}px`,
            "--tip-y": `${tooltip.y}px`,
          } as React.CSSProperties
        }
      >
        <div className="relative rounded-xl bg-popover/95 backdrop-blur-md border border-border shadow-xl px-2.5 py-1.5 min-w-[90px] max-w-[260px]">
          <span className="app-sidebar-tooltip-caret" aria-hidden="true" />
          <div className="relative flex items-center gap-2 whitespace-nowrap">
            {tooltip.statusTone && (
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  tooltip.statusTone === "live"
                    ? "bg-success shadow-[0_0_6px_rgba(52,211,153,0.8)]"
                    : "bg-muted-foreground/50"
                }`}
              />
            )}
            <span className="text-xs font-semibold text-foreground">
              {tooltip.label}
            </span>
            {typeof tooltip.count === "number" && tooltip.count > 0 && (
              <span className="px-1.5 py-0.2 rounded-md bg-secondary border border-border/70 text-[10px] font-mono tabular-nums text-muted-foreground">
                {tooltip.count}
              </span>
            )}
            {tooltip.shortcut && (
              <kbd className="px-1.5 py-0.2 rounded bg-muted/80 border border-border/70 text-[10px] font-mono font-semibold text-muted-foreground tabular-nums">
                {tooltip.shortcut}
              </kbd>
            )}
          </div>
          {tooltip.subtitle && (
            <div className="relative mt-0.5 text-[10.5px] font-mono text-muted-foreground whitespace-nowrap">
              {tooltip.subtitle}
            </div>
          )}
        </div>
      </div>
    </>
  );
};
