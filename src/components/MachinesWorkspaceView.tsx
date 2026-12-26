import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Container,
  Copy,
  Download,
  Edit3,
  FileCode2,
  Folder,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  Globe,
  Grip,
  HardDrive,
  KeyRound,
  LayoutGrid,
  List,
  Lock,
  Package,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
  SlidersHorizontal,
  Star,
  StickyNote,
  Tag,
  Terminal as TerminalIcon,
  Trash2,
  Upload,
  UserCheck,
  Waypoints,
  X,
} from "lucide-react";
import type {
  HostEntry,
  ResourcesStoreData,
  ServerMetrics,
} from "../types";
import type { AppSettingsConfig } from "../themes";
import { getI18n } from "../i18n";
import {
  FolderTreeNode,
  splitFolderSegments,
  SSH_CONFIG_GROUP,
} from "../utils/hostFolders";
import {
  buildMachineInventoryRows,
  computeMachinesSummary,
  filterAndSortMachineRows,
  formatMachineSshCommand,
  groupMachineRows,
  MachineAuthKind,
  MachineInventoryRow,
  MachinesGroupBy,
  MachinesQuickFilter,
  MachinesSortBy,
} from "../utils/machinesInventory";
import { SelectField } from "./SelectField";

type MachinesDisplayStyle = "list" | "compact" | "grid";

const STORAGE_KEYS = {
  displayStyle: "ssh-box:machines-display-style",
  sortBy: "ssh-box:machines-sort-by",
  groupBy: "ssh-box:machines-group-by",
  pinnedHosts: "ssh-box:machines-pinned-hosts",
  railOpen: "ssh-box:machines-rail-open",
  collapsedGroups: "ssh-box:machines-collapsed-groups",
} as const;

const TAG_FALLBACK_COLOR = "#38bdf8";

function readJsonArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

function handleSpotlightMove(e: React.MouseEvent<HTMLDivElement>): void {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  el.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
  el.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
}

function getCopy(lang: "vi" | "en") {
  if (lang === "vi") {
    return {
      all: "Tất cả",
      custom: "Tuỳ chỉnh",
      sshConfig: "SSH Config",
      routed: "Qua Route",
      notes: "Ghi chú",
      pinned: "Đã ghim",
      searchPlaceholder: "Tìm tên, IP, user, key, tag, note...",
      newMachine: "Thêm máy",
      manage: "Quản lý",
      manageGroups: "Quản lý nhóm",
      manageTags: "Quản lý tag",
      importJson: "Nhập JSON",
      exportJson: "Xuất JSON",
      refresh: "Tải lại danh sách",
      groupFolder: "Thư mục",
      groupAuth: "Xác thực",
      groupSource: "Nguồn",
      groupNone: "Phẳng",
      sortSmart: "Thông minh",
      sortName: "Tên A–Z",
      sortDate: "Mới nhất",
      sortHost: "Host/IP",
      viewList: "Bảng mật độ cao",
      viewCompact: "Lưới gọn thông minh",
      viewGrid: "Lưới chi tiết",
      toggleRail: "Ẩn/hiện điều hướng",
      totalLabel: "Tổng",
      foldersLabel: "Thư mục",
      liveLabel: "Live",
      expandAll: "Mở hết",
      collapseAll: "Thu gọn",
      resetFilters: "Xóa bộ lọc",
      quickViews: "Xem nhanh",
      allMachines: "Tất cả máy",
      withNotes: "Có ghi chú",
      tags: "Tags",
      noTags: "Chưa gắn tag",
      pinnedStrip: "Ghim truy cập nhanh",
      folderNamePlaceholder: "Tên thư mục...",
      machine: "Máy chủ",
      hostIpCol: "Host / IP",
      meta: "Thư mục / Route",
      authCol: "Xác thực",
      tagsCol: "Tags",
      actions: "Thao tác",
      openTerminal: "Mở Terminal",
      openSsh: "Mở SSH Terminal",
      editMachine: "Sửa máy chủ",
      deleteMachine: "Xoá máy chủ",
      fullMonitor: "Giám sát",
      copySsh: "Sao chép lệnh SSH",
      copyIp: "Sao chép IP",
      copied: "Đã chép!",
      copiedIp: "Đã chép IP!",
      pin: "Ghim máy",
      unpin: "Bỏ ghim",
      openNote: "Mở ghi chú",
      editNote: "Xem / sửa ghi chú",
      connectionSection: "Kết nối & Xác thực",
      organizationSection: "Phân loại & Ghi chú",
      authMethodLabel: "Xác thực",
      routeLabel: "Tuyến kết nối",
      directRoute: "Trực tiếp",
      sftpPathLabel: "SFTP mặc định",
      agentForwardLabel: "Agent Forwarding",
      startupCmdLabel: "Lệnh khởi động",
      monitorLabel: "Tự cập nhật monitor",
      enabled: "Đang bật",
      disabled: "Đang tắt",
      folderLabel: "Thư mục",
      sourceLabel: "Nguồn",
      remarkLabel: "Mô tả",
      noteLabel: "Ghi chú Markdown",
      noGroup: "Chưa phân nhóm",
      sourceLabels: {
        custom: "Tuỳ chỉnh",
        sshconfig: "~/.ssh/config",
      },
      authLabels: {
        identity: "Identity",
        key: "SSH Key",
        password: "Mật khẩu / Mặc định",
        keyboardInteractive: "Keyboard Interactive",
      },
      showing: (shown: number, total: number) =>
        `Hiển thị ${shown} / ${total} máy`,
      doubleClickHint: "Nhấn đúp mở SSH Terminal",
      hintSearch: "Tìm",
      hintNav: "Di chuyển",
      hintPeek: "Chi tiết",
      hintEdit: "Sửa",
      hintPin: "Ghim",
      hintSelect: "Chọn",
      hintView: "Chế độ",
      hintRail: "Rail",
    };
  }
  return {
    all: "All",
    custom: "Custom",
    sshConfig: "SSH Config",
    routed: "Routed",
    notes: "Notes",
    pinned: "Pinned",
    searchPlaceholder: "Search alias, IP, user, key, tag, note...",
    newMachine: "New Machine",
    manage: "Manage",
    manageGroups: "Manage Groups",
    manageTags: "Manage Tags",
    importJson: "Import JSON",
    exportJson: "Export JSON",
    refresh: "Reload machines",
    groupFolder: "Folder",
    groupAuth: "Auth",
    groupSource: "Source",
    groupNone: "Flat",
    sortSmart: "Smart",
    sortName: "Name A–Z",
    sortDate: "Newest",
    sortHost: "Host/IP",
    viewList: "Command Table",
    viewCompact: "Smart Compact Grid",
    viewGrid: "Detailed Inventory Grid",
    toggleRail: "Toggle navigator rail",
    totalLabel: "Total",
    foldersLabel: "Folders",
    liveLabel: "Live",
    expandAll: "Expand all",
    collapseAll: "Collapse all",
    resetFilters: "Reset filters",
    quickViews: "Quick Views",
    allMachines: "All Machines",
    withNotes: "With Notes",
    tags: "Tags",
    noTags: "No Tags",
    pinnedStrip: "Pinned Quick-Launch",
    folderNamePlaceholder: "Folder name...",
    machine: "Machine",
    hostIpCol: "Host / IP",
    meta: "Folder / Route",
    authCol: "Auth",
    tagsCol: "Tags",
    actions: "Actions",
    openTerminal: "Terminal",
    openSsh: "Open SSH Terminal",
    editMachine: "Edit Machine",
    deleteMachine: "Delete Machine",
    fullMonitor: "Monitor",
    copySsh: "Copy SSH command",
    copyIp: "Copy IP",
    copied: "Copied!",
    copiedIp: "IP copied!",
    pin: "Pin host",
    unpin: "Unpin host",
    openNote: "Open note",
    editNote: "View / edit note",
    connectionSection: "Connection & Auth",
    organizationSection: "Organization & Notes",
    authMethodLabel: "Auth",
    routeLabel: "Route",
    directRoute: "Direct",
    sftpPathLabel: "Default SFTP",
    agentForwardLabel: "Agent Forwarding",
    startupCmdLabel: "Startup Cmd",
    monitorLabel: "Auto-update monitor",
    enabled: "Enabled",
    disabled: "Disabled",
    folderLabel: "Folder",
    sourceLabel: "Source",
    remarkLabel: "Remark",
    noteLabel: "Markdown Note",
    noGroup: "Ungrouped",
    sourceLabels: {
      custom: "Custom",
      sshconfig: "~/.ssh/config",
    },
    authLabels: {
      identity: "Identity",
      key: "SSH Key",
      password: "Password / Default",
      keyboardInteractive: "Keyboard Interactive",
    },
    showing: (shown: number, total: number) =>
      `Showing ${shown} of ${total} machines`,
    doubleClickHint: "Double-click to open SSH Terminal",
    hintSearch: "Search",
    hintNav: "Move",
    hintPeek: "Inspect",
    hintEdit: "Edit",
    hintPin: "Pin",
    hintSelect: "Select",
    hintView: "View",
    hintRail: "Rail",
  };
}

const MachineIcon: React.FC<{
  source: HostEntry["source"];
  isLive: boolean;
  size?: "sm" | "md" | "lg";
  selected?: boolean;
  selectable?: boolean;
  onSelectClick?: (e: React.MouseEvent) => void;
  title?: string;
}> = ({
  source,
  isLive,
  size = "md",
  selected = false,
  selectable = false,
  onSelectClick,
  title,
}) => {
  const boxClass =
    size === "sm"
      ? "w-7 h-7 rounded-lg"
      : size === "lg"
        ? "w-9 h-9 rounded-xl"
        : "w-8 h-8 rounded-xl";
  const iconClass =
    size === "sm"
      ? "w-3.5 h-3.5"
      : size === "lg"
        ? "w-4.5 h-4.5"
        : "w-4 h-4";
  const dotSizeClass = size === "sm" ? "w-2 h-2" : "w-2.5 h-2.5";

  const surfaceClass = isLive
    ? "bg-emerald-500/14 border-emerald-500/35 text-emerald-400"
    : source === "sshconfig"
      ? "bg-secondary/85 border-border/80 text-muted-foreground"
      : "bg-primary/12 border-primary/28 text-primary";

  return (
    <div
      title={title}
      onClick={onSelectClick}
      className={`relative shrink-0 inline-flex items-center justify-center border transition-colors ${boxClass} ${surfaceClass} ${
        selectable ? "cursor-pointer" : ""
      }`}
    >
      {source === "sshconfig" ? (
        <FileCode2 className={iconClass} />
      ) : (
        <Server className={iconClass} />
      )}
      {isLive && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 rounded-full bg-emerald-400 ring-2 ring-card fleet-beacon-live ${dotSizeClass}`}
        />
      )}
      {selectable && !selected && (
        <span className="absolute -top-1 -left-1 w-3.5 h-3.5 rounded-sm bg-popover border border-primary/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center" />
      )}
    </div>
  );
};

const AuthBadge: React.FC<{
  row: MachineInventoryRow;
  authLabels: Record<MachineAuthKind, string>;
  compact?: boolean;
}> = ({ row, authLabels, compact = false }) => {
  if (row.authKind === "identity") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md bg-violet-500/14 text-violet-300 border border-violet-500/28 font-medium truncate max-w-[140px] ${
          compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
        }`}
      >
        <UserCheck className={compact ? "w-2.5 h-2.5 shrink-0" : "w-3 h-3 shrink-0"} />
        <span className="truncate">
          {row.identityName || authLabels.identity}
        </span>
      </span>
    );
  }
  if (row.authKind === "key") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md bg-emerald-500/12 text-emerald-400 border border-emerald-500/25 font-medium truncate max-w-[140px] ${
          compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
        }`}
      >
        <KeyRound className={compact ? "w-2.5 h-2.5 shrink-0" : "w-3 h-3 shrink-0"} />
        <span className="truncate">{row.sshKeyName || authLabels.key}</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md bg-sky-500/12 text-sky-400 border border-sky-500/25 font-medium truncate max-w-[140px] ${
        compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
      }`}
    >
      <Lock className={compact ? "w-2.5 h-2.5 shrink-0" : "w-3 h-3 shrink-0"} />
      <span className="truncate">{authLabels[row.authKind]}</span>
    </span>
  );
};

export interface MachinesViewSnapshot {
  quickFilter: MachinesQuickFilter;
  selectedGroupFilter: string;
  tagFilter: string;
  searchQuery: string;
  peekHostId: string | null;
  focusedRowId: string | null;
  scrollTop: number;
}

export interface MachinesWorkspaceViewProps {
  hosts: HostEntry[];
  resources: ResourcesStoreData;
  metricsMap?: Record<string, ServerMetrics>;
  appSettings?: AppSettingsConfig;
  folderTree: FolderTreeNode[];
  selectedGroupFilter: string;
  onSelectGroupFilter: (folder: string) => void;
  selectedHostIds: string[];
  onChangeSelectedHostIds: React.Dispatch<React.SetStateAction<string[]>>;
  errorBanner: string | null;
  onDismissError: () => void;
  hasOpenModal: boolean;
  initialSnapshot?: MachinesViewSnapshot | null;
  onSnapshotChange?: (snapshot: MachinesViewSnapshot) => void;
  onRefresh: () => void;
  onConnectHost: (host: HostEntry) => void;
  onCreateMachine: (defaultGroup?: string) => void;
  onEditMachine: (host: HostEntry) => void;
  onDeleteMachine: (hostId: string) => void;
  onInspectMachine?: (hostId: string) => void;
  onOpenSftp: (hostId: string) => void;
  onOpenDocker: (hostId: string) => void;
  onOpenSecurity?: (hostId: string) => void;
  onOpenPackages?: (hostId: string) => void;
  onOpenNote: (hostId: string) => void;
  onToggleHostMonitor?: (hostId: string, enabled: boolean) => void;
  onCreateFolder: (parentPath: string, name: string) => Promise<void>;
  onRenameFolder: (oldPath: string) => void;
  onDeleteFolder: (groupId: string, folderPath: string) => void;
  onOpenGroupModal: () => void;
  onOpenTagModal: () => void;
  onImportJson: () => void;
  onExportJson: () => void;
  onOpenBulkEdit: () => void;
  onBulkConnect: () => void;
  onBulkDelete: () => void;
}

export const MachinesWorkspaceView: React.FC<MachinesWorkspaceViewProps> = ({
  hosts,
  resources,
  metricsMap,
  appSettings,
  folderTree,
  selectedGroupFilter,
  onSelectGroupFilter,
  selectedHostIds,
  onChangeSelectedHostIds,
  errorBanner,
  onDismissError,
  hasOpenModal,
  initialSnapshot,
  onSnapshotChange,
  onRefresh,
  onConnectHost,
  onCreateMachine,
  onEditMachine,
  onDeleteMachine,
  onInspectMachine,
  onOpenSftp,
  onOpenDocker,
  onOpenSecurity,
  onOpenPackages,
  onOpenNote,
  onToggleHostMonitor,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onOpenGroupModal,
  onOpenTagModal,
  onImportJson,
  onExportJson,
  onOpenBulkEdit,
  onBulkConnect,
  onBulkDelete,
}) => {
  const lang: "vi" | "en" = appSettings?.language === "en" ? "en" : "vi";
  const c = useMemo(() => getCopy(lang), [lang]);
  const t = getI18n(appSettings?.language);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const manageMenuRef = useRef<HTMLDivElement | null>(null);

  const [displayStyle, setDisplayStyle] = useState<MachinesDisplayStyle>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.displayStyle);
      if (saved === "grid" || saved === "compact" || saved === "list") {
        return saved;
      }
    } catch {
      // ignore
    }
    return hosts.length >= 16 ? "list" : "compact";
  });

  const [sortBy, setSortBy] = useState<MachinesSortBy>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.sortBy);
      if (
        saved === "smart" ||
        saved === "name" ||
        saved === "date" ||
        saved === "host"
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return "smart";
  });

  const [groupBy, setGroupBy] = useState<MachinesGroupBy>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.groupBy);
      if (
        saved === "folder" ||
        saved === "auth" ||
        saved === "source" ||
        saved === "none"
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    const distinctGroups = new Set(hosts.map((h) => (h.group || "").trim()));
    return distinctGroups.size > 1 ? "folder" : "none";
  });

  const [pinnedList, setPinnedList] = useState<string[]>(() =>
    readJsonArray(STORAGE_KEYS.pinnedHosts),
  );
  const pinnedIds = useMemo(() => new Set(pinnedList), [pinnedList]);

  const [railOpen, setRailOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.railOpen);
      if (saved === "true") return true;
      if (saved === "false") return false;
    } catch {
      // ignore
    }
    return typeof window !== "undefined" ? window.innerWidth >= 1100 : true;
  });
  const [railDockReserved, setRailDockReserved] = useState(railOpen);

  useEffect(() => {
    if (railOpen) {
      setRailDockReserved(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setRailDockReserved(false);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [railOpen]);

  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () => new Set(readJsonArray(STORAGE_KEYS.collapsedGroups)),
  );
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(),
  );

  const [quickFilter, setQuickFilter] = useState<MachinesQuickFilter>(
    initialSnapshot?.quickFilter ?? "all",
  );
  const [tagFilter, setTagFilter] = useState<string>(
    initialSnapshot?.tagFilter ?? "ALL",
  );
  const [searchQuery, setSearchQuery] = useState(
    initialSnapshot?.searchQuery ?? "",
  );
  const [peekHostId, setPeekHostId] = useState<string | null>(
    initialSnapshot?.peekHostId ?? null,
  );
  const [focusedRowId, setFocusedRowId] = useState<string | null>(
    initialSnapshot?.focusedRowId ?? null,
  );
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollTopRef = useRef<number>(initialSnapshot?.scrollTop ?? 0);
  const snapshotCallbackRef = useRef(onSnapshotChange);
  snapshotCallbackRef.current = onSnapshotChange;
  const latestSnapshotRef = useRef<MachinesViewSnapshot>({
    quickFilter,
    selectedGroupFilter,
    tagFilter,
    searchQuery,
    peekHostId,
    focusedRowId,
    scrollTop: scrollTopRef.current,
  });

  useEffect(() => {
    const next: MachinesViewSnapshot = {
      quickFilter,
      selectedGroupFilter,
      tagFilter,
      searchQuery,
      peekHostId,
      focusedRowId,
      scrollTop: scrollTopRef.current,
    };
    latestSnapshotRef.current = next;
    snapshotCallbackRef.current?.(next);
  }, [
    quickFilter,
    selectedGroupFilter,
    tagFilter,
    searchQuery,
    peekHostId,
    focusedRowId,
  ]);

  useEffect(() => {
    const targetTop = initialSnapshot?.scrollTop ?? 0;
    if (targetTop > 0) {
      const raf = window.requestAnimationFrame(() => {
        if (listScrollRef.current) {
          listScrollRef.current.scrollTop = targetTop;
          scrollTopRef.current = targetTop;
        }
      });
      return () => window.cancelAnimationFrame(raf);
    }
    return undefined;
    // Restore scroll offset once when mounting the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      snapshotCallbackRef.current?.({
        ...latestSnapshotRef.current,
        scrollTop: scrollTopRef.current,
      });
    };
  }, []);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedIpId, setCopiedIpId] = useState<string | null>(null);
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [showManageMenu, setShowManageMenu] = useState(false);
  const [inlineNewFolder, setInlineNewFolder] = useState<{
    parentPath: string;
    name: string;
  } | null>(null);

  const handleSetDisplayStyle = useCallback((next: MachinesDisplayStyle) => {
    setDisplayStyle(next);
    writeStorage(STORAGE_KEYS.displayStyle, next);
  }, []);

  const handleSetSortBy = useCallback((next: MachinesSortBy) => {
    setSortBy(next);
    writeStorage(STORAGE_KEYS.sortBy, next);
  }, []);

  const handleSetGroupBy = useCallback((next: MachinesGroupBy) => {
    setGroupBy(next);
    writeStorage(STORAGE_KEYS.groupBy, next);
  }, []);

  const handleToggleRail = useCallback(() => {
    setRailOpen((prev) => {
      const next = !prev;
      writeStorage(STORAGE_KEYS.railOpen, String(next));
      return next;
    });
  }, []);

  const handleTogglePin = useCallback((hostId: string) => {
    setPinnedList((prev) => {
      const next = prev.includes(hostId)
        ? prev.filter((id) => id !== hostId)
        : [hostId, ...prev];
      writeStorage(STORAGE_KEYS.pinnedHosts, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleToggleGroupCollapsed = useCallback((key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      writeStorage(
        STORAGE_KEYS.collapsedGroups,
        JSON.stringify(Array.from(next)),
      );
      return next;
    });
  }, []);

  const toggleHostSelected = useCallback(
    (hostId: string) => {
      onChangeSelectedHostIds((prev) =>
        prev.includes(hostId)
          ? prev.filter((id) => id !== hostId)
          : [...prev, hostId],
      );
    },
    [onChangeSelectedHostIds],
  );

  // Close Manage dropdown on outside click or Escape
  useEffect(() => {
    if (!showManageMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (
        manageMenuRef.current &&
        !manageMenuRef.current.contains(e.target as Node)
      ) {
        setShowManageMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowManageMenu(false);
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showManageMenu]);

  // Auto-expand root folders containing children once
  const autoExpandedRef = useRef(false);
  useEffect(() => {
    if (autoExpandedRef.current || folderTree.length === 0) return;
    const parents = folderTree
      .filter((n) => n.children.length > 0)
      .map((n) => n.fullPath);
    if (parents.length > 0) {
      autoExpandedRef.current = true;
      setExpandedFolders((prev) => new Set([...prev, ...parents]));
    }
  }, [folderTree]);

  // Esc closes inline folder form
  useEffect(() => {
    if (!inlineNewFolder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInlineNewFolder(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inlineNewFolder]);

  const allRows = useMemo(
    () =>
      buildMachineInventoryRows({
        hosts,
        resources,
        metricsMap,
        pinnedIds,
        language: lang,
      }),
    [hosts, resources, metricsMap, pinnedIds, lang],
  );

  const summary = useMemo(() => computeMachinesSummary(allRows), [allRows]);

  const filteredRows = useMemo(
    () =>
      filterAndSortMachineRows(allRows, {
        quickFilter,
        folderFilter: selectedGroupFilter,
        tagFilter,
        tags: resources.tags,
        searchQuery,
        sortBy,
      }),
    [
      allRows,
      quickFilter,
      selectedGroupFilter,
      tagFilter,
      resources.tags,
      searchQuery,
      sortBy,
    ],
  );

  const sections = useMemo(
    () => groupMachineRows(filteredRows, groupBy),
    [filteredRows, groupBy],
  );

  const pinnedRows = useMemo(
    () => allRows.filter((r) => r.pinned),
    [allRows],
  );

  const visibleRowOrder = useMemo(() => {
    const out: MachineInventoryRow[] = [];
    for (const sec of sections) {
      if (groupBy !== "none" && collapsedGroups.has(sec.key)) continue;
      out.push(...sec.rows);
    }
    return out;
  }, [sections, groupBy, collapsedGroups]);

  const peekRow = useMemo(
    () => (peekHostId ? (allRows.find((r) => r.id === peekHostId) ?? null) : null),
    [allRows, peekHostId],
  );
  const lastPeekRowRef = useRef<typeof peekRow>(null);
  if (peekRow) {
    lastPeekRowRef.current = peekRow;
  }
  const activePeekRow = peekRow ?? lastPeekRowRef.current;
  const isPeekOpen = Boolean(peekRow);
  const [peekDockReserved, setPeekDockReserved] = useState(false);

  useEffect(() => {
    if (isPeekOpen) {
      setPeekDockReserved(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setPeekDockReserved(false);
    }, 210);
    return () => window.clearTimeout(timer);
  }, [isPeekOpen]);

  const selectedIdSet = useMemo(
    () => new Set(selectedHostIds),
    [selectedHostIds],
  );

  const showCheckboxInline = bulkSelectMode || selectedHostIds.length > 0;

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let untagged = 0;
    for (const row of allRows) {
      if (row.tags.length === 0) {
        untagged += 1;
        continue;
      }
      for (const tName of row.tags) {
        counts.set(tName, (counts.get(tName) ?? 0) + 1);
      }
    }
    return { counts, untagged };
  }, [allRows]);

  const tagColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const tag of resources.tags) {
      map.set(tag.name, tag.color);
      map.set(tag.id, tag.color);
    }
    return map;
  }, [resources.tags]);

  const hasActiveFilters =
    quickFilter !== "all" ||
    selectedGroupFilter !== "ALL" ||
    tagFilter !== "ALL" ||
    searchQuery.trim().length > 0;

  const handleResetFilters = useCallback(() => {
    setQuickFilter("all");
    onSelectGroupFilter("ALL");
    setTagFilter("ALL");
    setSearchQuery("");
  }, [onSelectGroupFilter]);

  const handleCopySsh = useCallback((row: MachineInventoryRow) => {
    const cmd = formatMachineSshCommand(row.host, row.effectiveUser);
    navigator.clipboard?.writeText(cmd).catch(() => undefined);
    setCopiedId(row.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === row.id ? null : prev));
    }, 1500);
  }, []);

  const handleCopyIp = useCallback((row: MachineInventoryRow) => {
    const host = row.host.hostname.trim();
    if (!host) return;
    navigator.clipboard?.writeText(host).catch(() => undefined);
    setCopiedIpId(row.id);
    window.setTimeout(() => {
      setCopiedIpId((prev) => (prev === row.id ? null : prev));
    }, 1500);
  }, []);

  const renderTicketAddressBar = (
    row: MachineInventoryRow,
    showSshCopy: boolean,
  ) => {
    const host = row.host.hostname.trim();
    const user = row.effectiveUser.trim();
    const ipCopied = copiedIpId === row.id;
    const sshCopied = copiedId === row.id;
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className="surface-recessed rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0"
      >
        <div className="flex items-baseline gap-1 font-mono min-w-0 overflow-hidden">
          <span className="text-[11.5px] font-medium text-foreground truncate">
            {host || "—"}
          </span>
          {row.host.port !== 22 && (
            <span className="text-[10px] text-muted-foreground/80 shrink-0">
              :{row.host.port}
            </span>
          )}
          {user && (
            <span className="text-[10px] text-muted-foreground/70 truncate shrink-0 max-w-[92px]">
              · {user}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {host && (
            <button
              type="button"
              onClick={() => handleCopyIp(row)}
              title={ipCopied ? c.copiedIp : `${c.copyIp}: ${host}`}
              aria-label={`${c.copyIp}: ${host}`}
              className={`h-6 px-1.5 rounded-md text-[10px] font-mono font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                ipCopied
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-foreground"
              }`}
            >
              {ipCopied ? (
                <Check className="w-3 h-3" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>IP</span>
            </button>
          )}
          {showSshCopy && (
            <button
              type="button"
              onClick={() => handleCopySsh(row)}
              title={
                sshCopied
                  ? c.copied
                  : `${c.copySsh}: ${formatMachineSshCommand(row.host, row.effectiveUser)}`
              }
              aria-label={c.copySsh}
              className={`h-6 px-1.5 rounded-md text-[10px] font-mono font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                sshCopied
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-foreground"
              }`}
            >
              {sshCopied ? (
                <Check className="w-3 h-3" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>SSH</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const allExpanded = useMemo(
    () =>
      groupBy === "none" ||
      sections.every((sec) => !collapsedGroups.has(sec.key)),
    [groupBy, sections, collapsedGroups],
  );

  const handleToggleAllGroups = useCallback(() => {
    if (allExpanded) {
      const next = new Set(sections.map((s) => s.key));
      setCollapsedGroups(next);
      writeStorage(
        STORAGE_KEYS.collapsedGroups,
        JSON.stringify(Array.from(next)),
      );
    } else {
      setCollapsedGroups(new Set());
      writeStorage(STORAGE_KEYS.collapsedGroups, "[]");
    }
  }, [allExpanded, sections]);

  const handleCreateInlineFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineNewFolder || !inlineNewFolder.name.trim()) return;
    await onCreateFolder(inlineNewFolder.parentPath, inlineNewFolder.name);
    if (inlineNewFolder.parentPath) {
      setExpandedFolders(
        (prev) => new Set([...prev, inlineNewFolder.parentPath]),
      );
    }
    setInlineNewFolder(null);
  };

  const defaultCreateGroup =
    selectedGroupFilter !== "ALL" && selectedGroupFilter !== SSH_CONFIG_GROUP
      ? selectedGroupFilter
      : undefined;

  // Keyboard Command Navigation (disabled while any modal or inline folder form is open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (hasOpenModal || inlineNewFolder) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "Escape") {
        if (isEditable && target === searchInputRef.current) {
          setSearchQuery("");
          target.blur();
          return;
        }
        if (showManageMenu) {
          setShowManageMenu(false);
          return;
        }
        if (peekHostId) {
          setPeekHostId(null);
          return;
        }
        if (bulkSelectMode) {
          setBulkSelectMode(false);
          onChangeSelectedHostIds([]);
          return;
        }
        if (hasActiveFilters) {
          handleResetFilters();
          return;
        }
        setFocusedRowId(null);
        return;
      }

      if (isEditable) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === "1") {
        handleSetDisplayStyle("list");
        return;
      }
      if (e.key === "2") {
        handleSetDisplayStyle("compact");
        return;
      }
      if (e.key === "3") {
        handleSetDisplayStyle("grid");
        return;
      }
      if (e.key === "[") {
        handleToggleRail();
        return;
      }
      if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        setBulkSelectMode((prev) => {
          if (prev) onChangeSelectedHostIds([]);
          return !prev;
        });
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (visibleRowOrder.length === 0) return;
        e.preventDefault();
        const currIdx = focusedRowId
          ? visibleRowOrder.findIndex((r) => r.id === focusedRowId)
          : -1;
        const nextIdx =
          e.key === "ArrowDown"
            ? Math.min(visibleRowOrder.length - 1, currIdx + 1)
            : currIdx <= 0
              ? 0
              : currIdx - 1;
        const nextId = visibleRowOrder[nextIdx].id;
        setFocusedRowId(nextId);
        const el = document.querySelector<HTMLElement>(
          `[data-machines-row-id="${CSS.escape(nextId)}"]`,
        );
        el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        return;
      }

      if (e.key === " ") {
        const targetId = focusedRowId ?? peekHostId;
        if (!targetId) return;
        e.preventDefault();
        setPeekHostId((prev) => (prev === targetId ? null : targetId));
        return;
      }

      if (e.key === "p" || e.key === "P") {
        const targetId = focusedRowId ?? peekHostId;
        if (!targetId) return;
        e.preventDefault();
        handleTogglePin(targetId);
        return;
      }

      if (e.key === "e" || e.key === "E") {
        const targetId = focusedRowId ?? peekHostId;
        if (!targetId) return;
        const row = allRows.find((r) => r.id === targetId);
        if (row) {
          e.preventDefault();
          onEditMachine(row.host);
        }
        return;
      }

      if (e.key === "Enter") {
        const targetId = focusedRowId ?? peekHostId;
        if (!targetId) return;
        const row = allRows.find((r) => r.id === targetId);
        if (row) {
          e.preventDefault();
          onConnectHost(row.host);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    hasOpenModal,
    inlineNewFolder,
    showManageMenu,
    peekHostId,
    bulkSelectMode,
    hasActiveFilters,
    visibleRowOrder,
    focusedRowId,
    allRows,
    handleResetFilters,
    handleSetDisplayStyle,
    handleToggleRail,
    handleTogglePin,
    onChangeSelectedHostIds,
    onEditMachine,
    onConnectHost,
  ]);

  const renderPinBtn = (row: MachineInventoryRow, compact = true) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        handleTogglePin(row.id);
      }}
      title={row.pinned ? c.unpin : c.pin}
      aria-label={row.pinned ? c.unpin : c.pin}
      className={`shrink-0 transition-colors cursor-pointer ${
        compact ? "p-1.5 rounded-lg" : "p-2 rounded-xl"
      } ${
        row.pinned
          ? "bg-amber-500/15 text-amber-400 hover:bg-amber-500/25"
          : "bg-secondary/80 text-muted-foreground/60 hover:bg-accent hover:text-amber-400"
      }`}
    >
      <Star
        className={compact ? "w-3.5 h-3.5" : "w-4 h-4"}
        fill={row.pinned ? "currentColor" : "none"}
      />
    </button>
  );

  const renderCheckbox = (row: MachineInventoryRow) => {
    const isSelected = selectedIdSet.has(row.id);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggleHostSelected(row.id);
        }}
        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
          isSelected
            ? "bg-primary border-primary text-primary-foreground"
            : "bg-background border-border hover:border-primary/60"
        }`}
        aria-label={t.bulkSelect}
      >
        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
      </button>
    );
  };

  const renderFolderTreeNodes = (nodes: FolderTreeNode[]): React.ReactNode =>
    nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = expandedFolders.has(node.fullPath);
      const isActive = selectedGroupFilter === node.fullPath;
      return (
        <div key={node.fullPath}>
          <div
            data-active={isActive ? "true" : "false"}
            style={{ paddingLeft: `${8 + node.depth * 12}px` }}
            onClick={() =>
              onSelectGroupFilter(
                selectedGroupFilter === node.fullPath ? "ALL" : node.fullPath,
              )
            }
            className={`fleet-rail-item group flex items-center justify-between gap-1 pr-2 py-1.5 rounded-xl text-xs cursor-pointer ${
              isActive
                ? "bg-primary/15 text-foreground font-semibold border border-primary/30"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0 flex-1 pr-2">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedFolders((prev) => {
                      const next = new Set(prev);
                      if (next.has(node.fullPath)) next.delete(node.fullPath);
                      else next.add(node.fullPath);
                      return next;
                    });
                  }}
                  className="p-0.5 rounded hover:bg-secondary shrink-0 cursor-pointer"
                >
                  <ChevronRight
                    className={`w-3 h-3 transition-transform duration-200 ${
                      isExpanded ? "rotate-90 text-primary" : ""
                    }`}
                  />
                </button>
              ) : (
                <span className="w-4 shrink-0" />
              )}
              {isActive || (hasChildren && isExpanded) ? (
                <FolderOpen className="w-3.5 h-3.5 text-primary shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{node.name}</span>
            </div>
            <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.2 rounded-full bg-secondary/80 text-muted-foreground shrink-0 group-hover:opacity-0 transition-opacity">
              {node.totalCount}
            </span>
            {!node.isSpecial && (
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto transition-opacity flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-popover/95 border border-border/80 shadow-xs">
                <button
                  type="button"
                  title={t.foldersNewSubfolder}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedFolders(
                      (prev) => new Set([...prev, node.fullPath]),
                    );
                    setInlineNewFolder({ parentPath: node.fullPath, name: "" });
                  }}
                  className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title={t.foldersRename}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRenameFolder(node.fullPath);
                  }}
                  className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title={t.foldersDelete}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteFolder(node.groupId ?? "", node.fullPath);
                  }}
                  className="p-0.5 rounded hover:bg-danger/20 text-muted-foreground hover:text-danger cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
          {hasChildren && (
            <div
              className="fleet-tree-children"
              data-open={isExpanded ? "true" : "false"}
            >
              <div>
                <div className="mt-0.5 space-y-0.5">
                  {renderFolderTreeNodes(node.children)}
                </div>
              </div>
            </div>
          )}
        </div>
      );
    });

  const handleRowClick = (row: MachineInventoryRow) => {
    if (bulkSelectMode) {
      toggleHostSelected(row.id);
      return;
    }
    setFocusedRowId(row.id);
    setPeekHostId(row.id);
  };

  const identityPct =
    summary.total > 0 ? (summary.identityCount / summary.total) * 100 : 0;
  const keyPct =
    summary.total > 0 ? (summary.keyCount / summary.total) * 100 : 0;
  const passwordPct =
    summary.total > 0 ? (summary.passwordCount / summary.total) * 100 : 0;

  return (
    <div className="flex flex-col h-full w-full bg-background text-foreground overflow-hidden select-none ui-fade-slide">
      {/* 1. COMMAND HEADER BAR (No overflow-x-auto on outer container so Manage popover isn't clipped) */}
      <div className="h-13 shrink-0 px-4 border-b border-border/80 bg-header/60 backdrop-blur-md flex items-center justify-between gap-2 relative z-20">
        <div className="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={handleToggleRail}
            title={`${c.toggleRail} ([)`}
            className={`h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer ${
              railOpen
                ? "bg-primary/15 text-primary border-primary/35"
                : "bg-secondary/80 text-muted-foreground hover:text-foreground border-border"
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>

          {/* Segmented Quick Filter Tabs */}
          <div
            role="tablist"
            aria-label="Machines quick filter"
            className="h-8 shrink-0 inline-flex items-center rounded-xl bg-secondary/80 p-0.5 border border-border gap-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={quickFilter === "all"}
              onClick={() => setQuickFilter("all")}
              className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                quickFilter === "all"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{c.all}</span>
              <span className="font-mono tabular-nums text-[10px] opacity-75">
                {summary.total}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={quickFilter === "custom"}
              onClick={() => setQuickFilter("custom")}
              className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                quickFilter === "custom"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{c.custom}</span>
              <span className="font-mono tabular-nums text-[10px] opacity-75">
                {summary.customCount}
              </span>
            </button>

            {summary.sshConfigCount > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={quickFilter === "sshconfig"}
                onClick={() => setQuickFilter("sshconfig")}
                className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  quickFilter === "sshconfig"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileCode2 className="w-3 h-3 opacity-75" />
                <span>{c.sshConfig}</span>
                <span className="font-mono tabular-nums text-[10px] opacity-75">
                  {summary.sshConfigCount}
                </span>
              </button>
            )}

            {summary.routedCount > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={quickFilter === "routed"}
                onClick={() => setQuickFilter("routed")}
                className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  quickFilter === "routed"
                    ? "bg-card text-sky-400 shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Waypoints className="w-3 h-3 opacity-80" />
                <span>{c.routed}</span>
                <span className="font-mono tabular-nums text-[10px] opacity-75">
                  {summary.routedCount}
                </span>
              </button>
            )}

            {summary.notedCount > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={quickFilter === "notes"}
                onClick={() => setQuickFilter("notes")}
                className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  quickFilter === "notes"
                    ? "bg-card text-amber-400 shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <StickyNote className="w-3 h-3 opacity-80" />
                <span>{c.notes}</span>
                <span className="font-mono tabular-nums text-[10px] opacity-75">
                  {summary.notedCount}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Search Input with / hint */}
          <div className="relative w-48 lg:w-56">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={c.searchPlaceholder}
              className="w-full h-8 pl-8 pr-10 rounded-xl bg-secondary/80 border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            ) : (
              <span className="fleet-keycap absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
                /
              </span>
            )}
          </div>

          {/* Group By */}
          <div className="w-28 hidden xl:block">
            <SelectField
              size="sm"
              value={groupBy}
              onChange={(v) => handleSetGroupBy(v as MachinesGroupBy)}
              options={[
                { value: "folder", label: c.groupFolder },
                { value: "auth", label: c.groupAuth },
                { value: "source", label: c.groupSource },
                { value: "none", label: c.groupNone },
              ]}
            />
          </div>

          {/* Sort By */}
          <div className="w-28 hidden lg:block">
            <SelectField
              size="sm"
              value={sortBy}
              onChange={(v) => handleSetSortBy(v as MachinesSortBy)}
              options={[
                { value: "smart", label: c.sortSmart },
                { value: "name", label: c.sortName },
                { value: "date", label: c.sortDate },
                { value: "host", label: c.sortHost },
              ]}
            />
          </div>

          {/* View Mode Switcher */}
          <div
            role="group"
            aria-label="Machines display mode"
            className="h-8 inline-flex items-center rounded-xl bg-secondary/80 p-0.5 border border-border"
          >
            <button
              type="button"
              onClick={() => handleSetDisplayStyle("list")}
              title={`${c.viewList} (1)`}
              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                displayStyle === "list"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleSetDisplayStyle("compact")}
              title={`${c.viewCompact} (2)`}
              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                displayStyle === "compact"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Grip className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleSetDisplayStyle("grid")}
              title={`${c.viewGrid} (3)`}
              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                displayStyle === "grid"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Refresh */}
          <button
            type="button"
            onClick={onRefresh}
            title={c.refresh}
            className="h-8 w-8 inline-flex items-center justify-center rounded-xl bg-secondary/80 hover:bg-accent border border-border text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          {/* Manage Dropdown */}
          <div ref={manageMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowManageMenu((p) => !p)}
              className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-xl bg-secondary/80 hover:bg-accent border text-xs font-medium text-foreground cursor-pointer transition-colors ${
                showManageMenu
                  ? "border-primary text-primary"
                  : "border-border"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
              <span className="hidden sm:inline">{c.manage}</span>
              <ChevronDown
                className={`w-3 h-3 text-muted-foreground transition-transform duration-150 ${
                  showManageMenu ? "rotate-180 text-primary" : ""
                }`}
              />
            </button>

            {showManageMenu && (
              <div className="ui-popover-panel absolute right-0 top-full mt-1.5 z-50 w-48 rounded-xl bg-popover border border-border shadow-2xl p-1 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowManageMenu(false);
                    onOpenGroupModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-foreground hover:bg-accent cursor-pointer transition-colors"
                >
                  <FolderGit2 className="w-3.5 h-3.5 text-primary" />
                  <span>{c.manageGroups}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowManageMenu(false);
                    onOpenTagModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-foreground hover:bg-accent cursor-pointer transition-colors"
                >
                  <Tag className="w-3.5 h-3.5 text-primary" />
                  <span>{c.manageTags}</span>
                </button>
                <div className="my-1 border-t border-border/60" />
                <button
                  type="button"
                  onClick={() => {
                    setShowManageMenu(false);
                    onImportJson();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-foreground hover:bg-accent cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-primary" />
                  <span>{c.importJson}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowManageMenu(false);
                    onExportJson();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-foreground hover:bg-accent cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-primary" />
                  <span>{c.exportJson}</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onCreateMachine(defaultCreateGroup)}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-xs hover:opacity-95 transition-all cursor-pointer active:scale-97"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{c.newMachine}</span>
          </button>
        </div>
      </div>

      {/* 2. SLIM INVENTORY RIBBON (~42px) */}
      <div className="shrink-0 min-h-[42px] px-4 py-1.5 border-b border-border/70 bg-card/45 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {/* Auth Readiness Spectrum Bar */}
          <div
            className="w-28 sm:w-36 h-2 rounded-full bg-secondary overflow-hidden flex shrink-0 ring-1 ring-inset ring-border/70"
            title={`${c.authLabels.identity}: ${summary.identityCount} • ${c.authLabels.key}: ${summary.keyCount} • ${c.authLabels.password}: ${summary.passwordCount}`}
          >
            <div
              className="fleet-spectrum-segment h-full bg-violet-400"
              style={{ width: `${identityPct}%` }}
            />
            <div
              className="fleet-spectrum-segment h-full bg-emerald-400"
              style={{ width: `${keyPct}%` }}
            />
            <div
              className="fleet-spectrum-segment h-full bg-sky-400/75"
              style={{ width: `${passwordPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono tabular-nums text-[11.5px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="text-muted-foreground font-sans text-[11px]">
                {c.totalLabel}
              </span>
              <strong className="text-foreground">{summary.total}</strong>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <span className="text-muted-foreground font-sans text-[11px]">
                {c.foldersLabel}
              </span>
              <strong className="text-foreground">{summary.folderCount}</strong>
            </span>

            {summary.routedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setQuickFilter((p) => (p === "routed" ? "all" : "routed"))
                }
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border transition-colors cursor-pointer ${
                  quickFilter === "routed"
                    ? "bg-sky-500/20 text-sky-400 border-sky-500/35 font-semibold"
                    : "bg-secondary/75 text-muted-foreground hover:text-foreground border-border/70"
                }`}
              >
                <Waypoints className="w-3 h-3 text-sky-400" />
                <span className="font-sans">{c.routed}</span>
                <strong>{summary.routedCount}</strong>
              </button>
            )}

            {summary.notedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setQuickFilter((p) => (p === "notes" ? "all" : "notes"))
                }
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border transition-colors cursor-pointer ${
                  quickFilter === "notes"
                    ? "bg-amber-500/20 text-amber-400 border-amber-500/35 font-semibold"
                    : "bg-secondary/75 text-muted-foreground hover:text-foreground border-border/70"
                }`}
              >
                <StickyNote className="w-3 h-3 text-amber-400" />
                <span className="font-sans">{c.notes}</span>
                <strong>{summary.notedCount}</strong>
              </button>
            )}

            {summary.liveCount > 0 && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-[11px]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span className="text-muted-foreground font-sans">
                  {c.liveLabel}
                </span>
                <strong className="text-emerald-400">{summary.liveCount}</strong>
              </span>
            )}
          </div>

          {/* Active Folder Breadcrumb */}
          {selectedGroupFilter !== "ALL" && (
            <div className="flex flex-wrap items-center gap-1 text-[11px] pl-2 border-l border-border/70">
              <button
                type="button"
                onClick={() => onSelectGroupFilter("ALL")}
                className="px-1.5 py-0.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent/60 cursor-pointer transition-colors"
              >
                {c.all}
              </button>
              {splitFolderSegments(selectedGroupFilter).map(
                (seg, idx, arr) => {
                  const fullPath =
                    arr[0] === SSH_CONFIG_GROUP
                      ? SSH_CONFIG_GROUP
                      : arr.slice(0, idx + 1).join("/");
                  const isLast = idx === arr.length - 1;
                  return (
                    <React.Fragment key={fullPath}>
                      <ChevronRight className="w-3 h-3 text-muted-foreground" />
                      <button
                        type="button"
                        onClick={() => onSelectGroupFilter(fullPath)}
                        className={`px-1.5 py-0.5 rounded-md cursor-pointer transition-colors ${
                          isLast
                            ? "bg-primary/15 text-foreground font-semibold"
                            : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                        }`}
                      >
                        {seg}
                      </button>
                    </React.Fragment>
                  );
                },
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-6 px-2 rounded-lg bg-secondary hover:bg-accent border border-border text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <X className="w-3 h-3" />
              <span>{c.resetFilters}</span>
            </button>
          )}
          {groupBy !== "none" && sections.length > 1 && (
            <button
              type="button"
              onClick={handleToggleAllGroups}
              className="h-6 px-2 rounded-lg bg-secondary/80 hover:bg-accent border border-border text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              {allExpanded ? (
                <>
                  <ChevronsDownUp className="w-3 h-3" />
                  <span>{c.collapseAll}</span>
                </>
              ) : (
                <>
                  <ChevronsUpDown className="w-3 h-3" />
                  <span>{c.expandAll}</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (bulkSelectMode) {
                setBulkSelectMode(false);
                onChangeSelectedHostIds([]);
              } else {
                setBulkSelectMode(true);
              }
            }}
            className={`h-6 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
              bulkSelectMode || selectedHostIds.length > 0
                ? "bg-primary/15 text-primary border-primary/40"
                : "bg-secondary/80 text-muted-foreground hover:text-foreground border-border"
            }`}
          >
            <CheckSquare className="w-3 h-3" />
            <span>{bulkSelectMode ? t.bulkDone : t.bulkSelect}</span>
          </button>
        </div>
      </div>

      {/* 3. MAIN 3-PANE WORKSPACE SPLIT */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* LEFT INVENTORY NAVIGATOR RAIL */}
        <div
          data-open={railOpen ? "true" : "false"}
          data-reserved={railDockReserved ? "true" : "false"}
          aria-hidden={!railOpen}
          className="fleet-rail-dock"
        >
          <aside className="fleet-rail-panel border-r border-border/80 bg-card/45 flex flex-col overflow-y-auto p-3 space-y-4">
            {/* Quick Views */}
            <div className="space-y-1">
              <div className="px-2 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                {c.quickViews}
              </div>
              <button
                type="button"
                data-active={
                  quickFilter === "all" &&
                  selectedGroupFilter === "ALL" &&
                  tagFilter === "ALL"
                    ? "true"
                    : "false"
                }
                onClick={() => {
                  setQuickFilter("all");
                  onSelectGroupFilter("ALL");
                  setTagFilter("ALL");
                }}
                className={`fleet-rail-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer ${
                  quickFilter === "all" &&
                  selectedGroupFilter === "ALL" &&
                  tagFilter === "ALL"
                    ? "bg-primary/15 text-foreground font-semibold border border-primary/30"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Server className="w-3.5 h-3.5 text-primary" />
                  <span>{c.allMachines}</span>
                </span>
                <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                  {summary.total}
                </span>
              </button>

              <button
                type="button"
                data-active={quickFilter === "pinned" ? "true" : "false"}
                onClick={() =>
                  setQuickFilter((p) => (p === "pinned" ? "all" : "pinned"))
                }
                className={`fleet-rail-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer ${
                  quickFilter === "pinned"
                    ? "bg-amber-500/15 text-amber-400 font-semibold border border-amber-500/35"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Star className="w-3.5 h-3.5 text-amber-400" />
                  <span>{c.pinned}</span>
                </span>
                <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                  {summary.pinnedCount}
                </span>
              </button>

              {summary.routedCount > 0 && (
                <button
                  type="button"
                  data-active={quickFilter === "routed" ? "true" : "false"}
                  onClick={() =>
                    setQuickFilter((p) => (p === "routed" ? "all" : "routed"))
                  }
                  className={`fleet-rail-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer ${
                    quickFilter === "routed"
                      ? "bg-sky-500/15 text-sky-400 font-semibold border border-sky-500/35"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Waypoints className="w-3.5 h-3.5 text-sky-400" />
                    <span>{c.routed}</span>
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                    {summary.routedCount}
                  </span>
                </button>
              )}

              {summary.notedCount > 0 && (
                <button
                  type="button"
                  data-active={quickFilter === "notes" ? "true" : "false"}
                  onClick={() =>
                    setQuickFilter((p) => (p === "notes" ? "all" : "notes"))
                  }
                  className={`fleet-rail-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer ${
                    quickFilter === "notes"
                      ? "bg-amber-500/15 text-amber-400 font-semibold border border-amber-500/35"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                    <span>{c.withNotes}</span>
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                    {summary.notedCount}
                  </span>
                </button>
              )}

              {summary.sshConfigCount > 0 && (
                <button
                  type="button"
                  data-active={quickFilter === "sshconfig" ? "true" : "false"}
                  onClick={() =>
                    setQuickFilter((p) =>
                      p === "sshconfig" ? "all" : "sshconfig",
                    )
                  }
                  className={`fleet-rail-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer ${
                    quickFilter === "sshconfig"
                      ? "bg-primary/15 text-foreground font-semibold border border-primary/30"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <FileCode2 className="w-3.5 h-3.5 opacity-80" />
                    <span className="truncate font-mono text-[11px]">
                      {SSH_CONFIG_GROUP}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                    {summary.sshConfigCount}
                  </span>
                </button>
              )}
            </div>

            {/* Folders Tree (with inline create & hover CRUD) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between px-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  {t.foldersTitle}
                </span>
                <button
                  type="button"
                  title={t.foldersNew}
                  onClick={() =>
                    setInlineNewFolder({ parentPath: "", name: "" })
                  }
                  className="p-1 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-primary" />
                </button>
              </div>

              {inlineNewFolder && (
                <form
                  onSubmit={handleCreateInlineFolderSubmit}
                  className="p-2 rounded-xl bg-secondary/70 border border-border space-y-1.5"
                >
                  {inlineNewFolder.parentPath && (
                    <div className="text-[10px] font-mono text-muted-foreground truncate">
                      {inlineNewFolder.parentPath}/
                    </div>
                  )}
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      autoFocus
                      required
                      value={inlineNewFolder.name}
                      onChange={(e) =>
                        setInlineNewFolder({
                          ...inlineNewFolder,
                          name: e.target.value,
                        })
                      }
                      placeholder={c.folderNamePlaceholder}
                      className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:border-primary"
                    />
                    <button
                      type="submit"
                      className="h-7 px-2 rounded-lg bg-primary text-primary-foreground text-[10px] font-semibold cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setInlineNewFolder(null)}
                      className="h-7 px-1.5 rounded-lg bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-0.5">{renderFolderTreeNodes(folderTree)}</div>
            </div>

            {/* Tags */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  {c.tags}
                </span>
                <button
                  type="button"
                  title={c.manageTags}
                  onClick={onOpenTagModal}
                  className="p-1 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 px-1">
                {resources.tags.map((tag) => {
                  const count = tagCounts.counts.get(tag.name) ?? 0;
                  const active = tagFilter === tag.name;
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() =>
                        setTagFilter((p) => (p === tag.name ? "ALL" : tag.name))
                      }
                      className={`fleet-tag-chip inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] border cursor-pointer ${
                        active
                          ? "bg-primary/15 text-foreground border-primary/40 font-semibold"
                          : "bg-secondary/70 text-muted-foreground hover:text-foreground border-border/70"
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: tag.color }}
                      />
                      <span className="truncate max-w-[110px]">{tag.name}</span>
                      <span className="font-mono text-[10px] opacity-70">
                        {count}
                      </span>
                    </button>
                  );
                })}
                {tagCounts.untagged > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setTagFilter((p) => (p === "NO_TAGS" ? "ALL" : "NO_TAGS"))
                    }
                    className={`fleet-tag-chip inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] border cursor-pointer ${
                      tagFilter === "NO_TAGS"
                        ? "bg-primary/15 text-foreground border-primary/40 font-semibold"
                        : "bg-secondary/70 text-muted-foreground hover:text-foreground border-border/70"
                    }`}
                  >
                    <Tag className="w-2.5 h-2.5 opacity-60" />
                    <span>{c.noTags}</span>
                    <span className="font-mono text-[10px] opacity-70">
                      {tagCounts.untagged}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>

        {/* CENTER SCROLLABLE INVENTORY CANVAS */}
        <div
          ref={listScrollRef}
          onScroll={(e) => {
            scrollTopRef.current = e.currentTarget.scrollTop;
          }}
          className="flex-1 overflow-y-auto min-w-0 p-4 space-y-4"
        >
          {/* Error Banner */}
          {errorBanner && (
            <div className="px-3.5 py-2.5 rounded-xl bg-danger/15 border border-danger/35 text-danger text-xs flex items-center justify-between gap-2">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="p-1 hover:bg-danger/20 rounded-lg cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Sticky Bulk Action Bar */}
          {showCheckboxInline && (
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-popover/95 backdrop-blur-md border border-primary/35 shadow-md text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-foreground">
                  {t.bulkSelectedCount.replace(
                    "{n}",
                    String(selectedHostIds.length),
                  )}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSelectedHostIds(filteredRows.map((m) => m.id))
                  }
                  className="px-2 py-1 rounded-lg bg-secondary hover:bg-accent text-foreground cursor-pointer"
                >
                  {t.bulkSelectAll.replace("{n}", String(filteredRows.length))}
                </button>
                {selectedHostIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeSelectedHostIds([])}
                    className="px-2 py-1 rounded-lg bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {t.bulkClear}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={selectedHostIds.length === 0}
                  onClick={onOpenBulkEdit}
                  className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90 cursor-pointer disabled:opacity-45"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>{t.bulkEdit}</span>
                </button>
                <button
                  type="button"
                  disabled={selectedHostIds.length === 0}
                  onClick={onBulkConnect}
                  className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-secondary hover:bg-accent border border-border text-foreground font-medium cursor-pointer disabled:opacity-45"
                >
                  <TerminalIcon className="w-3 h-3" />
                  <span>{t.bulkConnect}</span>
                </button>
                <button
                  type="button"
                  disabled={selectedHostIds.length === 0}
                  onClick={onBulkDelete}
                  className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-danger/15 hover:bg-danger/25 border border-danger/30 text-danger font-medium cursor-pointer disabled:opacity-45"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{t.bulkDelete}</span>
                </button>
              </div>
            </div>
          )}

          {/* Pinned Quick-Launch Strip */}
          {pinnedRows.length > 0 && quickFilter !== "pinned" && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400/90 px-0.5">
                <Star className="w-3 h-3" fill="currentColor" />
                <span>{c.pinnedStrip}</span>
                <span className="text-muted-foreground">
                  ({pinnedRows.length})
                </span>
              </div>
              <div className="flex items-stretch gap-2.5 overflow-x-auto pt-1 pb-2.5 px-1 -mt-1 -mx-1 no-scrollbar">
                {pinnedRows.map((row) => (
                  <div
                    key={`pin-${row.id}`}
                    onClick={() => handleRowClick(row)}
                    onDoubleClick={() => onConnectHost(row.host)}
                    onMouseMove={handleSpotlightMove}
                    className={`fleet-spotlight-card surface-card rounded-xl px-3 py-2.5 min-w-[248px] max-w-[290px] shrink-0 flex items-center justify-between gap-2.5 cursor-pointer ${
                      peekHostId === row.id
                        ? "fleet-selected-card"
                        : "hover:border-amber-400/50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MachineIcon
                        source={row.source}
                        isLive={row.isLive}
                        size="sm"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-bold text-foreground truncate">
                          {row.name}
                        </div>
                        <div className="text-[10.5px] font-mono text-muted-foreground truncate">
                          {row.subtitle}
                        </div>
                        <div className="text-[10px] text-muted-foreground truncate">
                          {row.identityName ||
                            row.sshKeyName ||
                            c.authLabels[row.authKind]}
                          {row.isRouted && row.routeBadge
                            ? ` • ${row.routeBadge}`
                            : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTogglePin(row.id);
                        }}
                        title={c.unpin}
                        className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-500/15 cursor-pointer transition-colors"
                      >
                        <Star className="w-3.5 h-3.5" fill="currentColor" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onConnectHost(row.host);
                        }}
                        title={c.openTerminal}
                        className="p-1.5 rounded-lg bg-primary/15 text-primary hover:bg-primary hover:text-primary-foreground cursor-pointer transition-colors"
                      >
                        <TerminalIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty State */}
          {filteredRows.length === 0 ? (
            <div className="surface-card rounded-2xl border-dashed p-12 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-secondary flex items-center justify-center text-muted-foreground">
                <FolderOpen className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-foreground">
                  {t.foldersEmptyFolderTitle}
                </div>
                <p className="text-xs text-muted-foreground max-w-sm">
                  {t.foldersEmptyFolderDesc}
                </p>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onCreateMachine(defaultCreateGroup)}
                  className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.foldersNewMachineInFolder}</span>
                </button>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="h-8 px-3 rounded-xl bg-secondary hover:bg-accent border border-border text-xs text-foreground cursor-pointer"
                  >
                    {t.foldersResetFilters}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {sections.map((section) => {
                const isOpen =
                  groupBy === "none" || !collapsedGroups.has(section.key);

                let secIdentity = 0;
                let secKey = 0;
                let secPwd = 0;
                for (const r of section.rows) {
                  if (r.authKind === "identity") secIdentity += 1;
                  else if (r.authKind === "key") secKey += 1;
                  else secPwd += 1;
                }
                const secTotal = Math.max(1, section.rows.length);

                const sectionLabel =
                  section.kind === "auth"
                    ? c.authLabels[
                        section.key.replace("auth:", "") as MachineAuthKind
                      ] ?? section.label
                    : section.kind === "source"
                      ? c.sourceLabels[
                          section.key.replace(
                            "source:",
                            "",
                          ) as keyof typeof c.sourceLabels
                        ] ?? section.label
                      : section.label === "Ungrouped"
                        ? c.noGroup
                        : section.label;

                return (
                  <section key={section.key} className="space-y-2">
                    {groupBy !== "none" && (
                      <button
                        type="button"
                        onClick={() => handleToggleGroupCollapsed(section.key)}
                        className="w-full flex items-center justify-between gap-3 px-3 py-1.5 rounded-xl bg-card/75 hover:bg-accent/55 border border-border/75 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ChevronRight
                            className={`w-3.5 h-3.5 text-muted-foreground transition-transform duration-200 ${
                              isOpen ? "rotate-90 text-primary" : ""
                            }`}
                          />
                          {section.kind === "auth" ? (
                            section.key === "auth:identity" ? (
                              <UserCheck className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                            ) : section.key === "auth:key" ? (
                              <KeyRound className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            )
                          ) : section.kind === "source" ? (
                            section.key === "source:sshconfig" ? (
                              <FileCode2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            ) : (
                              <Server className="w-3.5 h-3.5 text-primary shrink-0" />
                            )
                          ) : section.label === SSH_CONFIG_GROUP ? (
                            <FileCode2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          ) : (
                            <Folder className="w-3.5 h-3.5 text-primary shrink-0" />
                          )}
                          <span className="text-xs font-bold text-foreground truncate">
                            {sectionLabel}
                          </span>
                          <span className="text-[10.5px] font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-secondary text-muted-foreground">
                            {section.rows.length}
                          </span>
                          {section.routedCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-500/12 text-sky-400 text-[10px] font-mono font-semibold">
                              <Waypoints className="w-2.5 h-2.5" />
                              {section.routedCount}
                            </span>
                          )}
                        </div>

                        <div className="w-20 h-1.5 rounded-full bg-secondary overflow-hidden flex shrink-0">
                          <div
                            className="fleet-spectrum-segment h-full bg-violet-400"
                            style={{
                              width: `${(secIdentity / secTotal) * 100}%`,
                            }}
                          />
                          <div
                            className="fleet-spectrum-segment h-full bg-emerald-400"
                            style={{
                              width: `${(secKey / secTotal) * 100}%`,
                            }}
                          />
                          <div
                            className="fleet-spectrum-segment h-full bg-sky-400/75"
                            style={{
                              width: `${(secPwd / secTotal) * 100}%`,
                            }}
                          />
                        </div>
                      </button>
                    )}

                    <div
                      className="fleet-accordion-body"
                      data-open={isOpen ? "true" : "false"}
                    >
                      <div>
                        {/* VIEW 1: COMMAND TABLE */}
                        {displayStyle === "list" && (
                          <div className="surface-card rounded-2xl overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur-xs text-[10.5px] font-mono uppercase tracking-wider text-muted-foreground border-b border-border/70">
                                <tr>
                                  <th className="py-2.5 px-3 font-semibold">
                                    {c.machine}
                                  </th>
                                  <th className="py-2.5 px-2.5 font-semibold hidden sm:table-cell">
                                    {c.hostIpCol}
                                  </th>
                                  <th className="py-2.5 px-2.5 font-semibold hidden lg:table-cell">
                                    {c.meta}
                                  </th>
                                  <th className="py-2.5 px-2.5 font-semibold hidden md:table-cell">
                                    {c.authCol}
                                  </th>
                                  <th className="py-2.5 px-2.5 font-semibold hidden xl:table-cell">
                                    {c.tagsCol}
                                  </th>
                                  <th className="py-2.5 px-3 font-semibold text-right">
                                    {c.actions}
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/45">
                                {section.rows.map((row, idx) => {
                                  const isSelected = selectedIdSet.has(row.id);
                                  const isPeeked = peekHostId === row.id;
                                  const isFocused =
                                    focusedRowId === row.id && !isPeeked;

                                  return (
                                    <tr
                                      key={row.id}
                                      data-machines-row-id={row.id}
                                      style={
                                        {
                                          "--stagger-i": Math.min(idx, 18),
                                        } as React.CSSProperties
                                      }
                                      onClick={() => handleRowClick(row)}
                                      onDoubleClick={() =>
                                        onConnectHost(row.host)
                                      }
                                      className={`fleet-stagger-item group h-[48px] transition-colors cursor-pointer ${
                                        isPeeked || isSelected
                                          ? "fleet-row-active"
                                          : isFocused
                                            ? "bg-accent/55"
                                            : "hover:bg-accent/45"
                                      }`}
                                    >
                                      <td className="py-1.5 px-3 min-w-[240px]">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          {showCheckboxInline &&
                                            renderCheckbox(row)}
                                          <MachineIcon
                                            source={row.source}
                                            isLive={row.isLive}
                                            size="sm"
                                            selected={isSelected}
                                            selectable={!showCheckboxInline}
                                            onSelectClick={
                                              !showCheckboxInline
                                                ? (e) => {
                                                    e.stopPropagation();
                                                    toggleHostSelected(row.id);
                                                  }
                                                : undefined
                                            }
                                          />
                                          <div className="min-w-0">
                                            <div className="text-[12.5px] font-semibold text-foreground flex items-center gap-1.5">
                                              <span className="truncate max-w-[300px]">
                                                {row.name}
                                              </span>
                                              {row.pinned && (
                                                <Star
                                                  className="w-3 h-3 text-amber-400 shrink-0"
                                                  fill="currentColor"
                                                />
                                              )}
                                            </div>
                                            <div className="text-[10.5px] font-mono text-muted-foreground truncate max-w-[260px]">
                                              <span className="hidden sm:inline">
                                                {row.effectiveUser || "—"}
                                              </span>
                                              <span className="sm:hidden">
                                                {row.subtitle}
                                              </span>
                                            </div>
                                          </div>
                                        </div>
                                      </td>

                                      <td
                                        className="py-1.5 px-2.5 hidden sm:table-cell whitespace-nowrap"
                                        onClick={(e) => e.stopPropagation()}
                                        onDoubleClick={(e) =>
                                          e.stopPropagation()
                                        }
                                      >
                                        {row.host.hostname.trim() ? (
                                          <button
                                            type="button"
                                            onClick={() => handleCopyIp(row)}
                                            title={
                                              copiedIpId === row.id
                                                ? c.copiedIp
                                                : `${c.copyIp}: ${row.host.hostname}`
                                            }
                                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg font-mono text-[11px] border transition-colors cursor-pointer ${
                                              copiedIpId === row.id
                                                ? "bg-emerald-500/12 border-emerald-500/35 text-emerald-400"
                                                : "bg-secondary/55 border-border/60 text-foreground hover:bg-accent hover:border-primary/40"
                                            }`}
                                          >
                                            <span>
                                              {row.host.hostname}
                                              {row.host.port !== 22 && (
                                                <span className="text-muted-foreground/80">
                                                  :{row.host.port}
                                                </span>
                                              )}
                                            </span>
                                            {copiedIpId === row.id ? (
                                              <Check className="w-3 h-3 shrink-0" />
                                            ) : (
                                              <Copy className="w-3 h-3 text-muted-foreground/75 shrink-0" />
                                            )}
                                          </button>
                                        ) : (
                                          <span className="font-mono text-[11px] text-muted-foreground">
                                            —
                                          </span>
                                        )}
                                      </td>

                                      <td className="py-1.5 px-2.5 hidden lg:table-cell max-w-[220px]">
                                        <div className="flex flex-wrap items-center gap-1">
                                          {groupBy !== "folder" && (
                                            <span className="px-1.5 py-0.5 rounded-md bg-secondary/90 text-[10px] text-muted-foreground truncate max-w-[110px]">
                                              {row.group === "Ungrouped"
                                                ? c.noGroup
                                                : row.group}
                                            </span>
                                          )}
                                          {row.proxyName && (
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-secondary text-[10px] text-foreground border border-border/70">
                                              <Globe className="w-2.5 h-2.5 text-primary" />
                                              {row.proxyName}
                                            </span>
                                          )}
                                          {row.isRouted && row.routeBadge && (
                                            <span
                                              title={row.routeTooltip}
                                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] border ${
                                                row.routeHasCycle
                                                  ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                                                  : "bg-primary/10 text-primary border-primary/25"
                                              }`}
                                            >
                                              {row.routeHasCycle ? (
                                                <AlertTriangle className="w-2.5 h-2.5" />
                                              ) : (
                                                <Waypoints className="w-2.5 h-2.5" />
                                              )}
                                              {row.routeBadge}
                                            </span>
                                          )}
                                          {!row.isRouted &&
                                            groupBy === "folder" && (
                                              <span className="text-[10.5px] text-muted-foreground/65">
                                                {c.directRoute}
                                              </span>
                                            )}
                                        </div>
                                      </td>

                                      <td className="py-1.5 px-2.5 hidden md:table-cell">
                                        <AuthBadge
                                          row={row}
                                          authLabels={c.authLabels}
                                          compact
                                        />
                                      </td>

                                      <td className="py-1.5 px-2.5 hidden xl:table-cell max-w-[200px]">
                                        <div className="flex flex-wrap items-center gap-1">
                                          {row.tags.slice(0, 2).map((tName) => (
                                            <span
                                              key={tName}
                                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-secondary text-[10px] text-muted-foreground"
                                            >
                                              <span
                                                className="w-1.5 h-1.5 rounded-full"
                                                style={{
                                                  backgroundColor:
                                                    tagColorMap.get(tName) ??
                                                    TAG_FALLBACK_COLOR,
                                                }}
                                              />
                                              {tName}
                                            </span>
                                          ))}
                                          {row.tags.length > 2 && (
                                            <span className="text-[10px] font-mono text-muted-foreground">
                                              +{row.tags.length - 2}
                                            </span>
                                          )}
                                        </div>
                                      </td>

                                      <td
                                        className="py-1.5 px-3 text-right whitespace-nowrap"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <div className="inline-flex items-center justify-end gap-1">
                                          <span className="hidden sm:inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                                            {renderPinBtn(row, true)}
                                            {onInspectMachine && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onInspectMachine(row.id)
                                                }
                                                title={c.fullMonitor}
                                                className="p-1.5 rounded-lg bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-emerald-400 transition-colors cursor-pointer"
                                              >
                                                <Activity className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => onOpenSftp(row.id)}
                                              title="SFTP"
                                              className="p-1.5 rounded-lg bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-amber-400 transition-colors cursor-pointer"
                                            >
                                              <HardDrive className="w-3.5 h-3.5" />
                                            </button>
                                            {onOpenSecurity && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onOpenSecurity(row.id)
                                                }
                                                title={t.machineTabSecurity}
                                                className="p-1.5 rounded-lg bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-emerald-400 transition-colors cursor-pointer"
                                              >
                                                <Shield className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                            {onOpenPackages && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onOpenPackages(row.id)
                                                }
                                                title={t.machineTabPackages}
                                                className="p-1.5 rounded-lg bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-violet-400 transition-colors cursor-pointer"
                                              >
                                                <Package className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => onOpenNote(row.id)}
                                              title={c.openNote}
                                              className={`relative p-1.5 rounded-lg transition-colors cursor-pointer ${
                                                row.hasNote
                                                  ? "bg-amber-500/15 text-amber-400 hover:bg-amber-500/25"
                                                  : "bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-foreground"
                                              }`}
                                            >
                                              <StickyNote className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onEditMachine(row.host)
                                              }
                                              title={c.editMachine}
                                              className="p-1.5 rounded-lg bg-secondary/90 hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                            >
                                              <Edit3 className="w-3.5 h-3.5" />
                                            </button>
                                            {row.source === "custom" && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onDeleteMachine(row.id)
                                                }
                                                title={c.deleteMachine}
                                                className="p-1.5 rounded-lg bg-secondary/90 hover:bg-rose-500/20 text-muted-foreground hover:text-rose-400 transition-colors cursor-pointer"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onConnectHost(row.host)
                                            }
                                            title={c.openTerminal}
                                            className="p-1.5 rounded-lg bg-secondary/90 hover:bg-primary hover:text-primary-foreground text-muted-foreground transition-colors cursor-pointer"
                                          >
                                            <TerminalIcon className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* VIEW 2: SMART COMPACT GRID */}
                        {displayStyle === "compact" && (
                          <div className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-3">
                            {section.rows.map((row, idx) => {
                              const isSelected = selectedIdSet.has(row.id);
                              const isPeeked = peekHostId === row.id;
                              const isFocused =
                                focusedRowId === row.id && !isPeeked;

                              return (
                                <div
                                  key={row.id}
                                  data-machines-row-id={row.id}
                                  style={
                                    {
                                      "--stagger-i": Math.min(idx, 18),
                                    } as React.CSSProperties
                                  }
                                  onMouseMove={handleSpotlightMove}
                                  onClick={() => handleRowClick(row)}
                                  onDoubleClick={() => onConnectHost(row.host)}
                                  className={`fleet-stagger-item fleet-spotlight-card group surface-card rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 cursor-pointer ${
                                    isPeeked || isSelected
                                      ? "fleet-selected-card"
                                      : isFocused
                                        ? "border-primary/45 ring-1 ring-primary/25"
                                        : "hover:border-primary/45"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      {showCheckboxInline && renderCheckbox(row)}
                                      <MachineIcon
                                        source={row.source}
                                        isLive={row.isLive}
                                        size="sm"
                                        selected={isSelected}
                                        selectable={!showCheckboxInline}
                                        onSelectClick={
                                          !showCheckboxInline
                                            ? (e) => {
                                                e.stopPropagation();
                                                toggleHostSelected(row.id);
                                              }
                                            : undefined
                                        }
                                      />
                                      <div className="min-w-0 flex items-center gap-1.5">
                                        <span className="text-[13px] font-semibold text-foreground truncate">
                                          {row.name}
                                        </span>
                                      </div>
                                    </div>
                                    <div
                                      className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100 transition-opacity"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {renderPinBtn(row, true)}
                                      <button
                                        type="button"
                                        onClick={() => onEditMachine(row.host)}
                                        title={c.editMachine}
                                        className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {renderTicketAddressBar(row, false)}

                                  <div className="flex items-center justify-between gap-2 pt-1">
                                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                                      <AuthBadge
                                        row={row}
                                        authLabels={c.authLabels}
                                        compact
                                      />
                                      {row.isRouted && row.routeBadge && (
                                        <span
                                          title={row.routeTooltip}
                                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] border ${
                                            row.routeHasCycle
                                              ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                                              : "bg-primary/10 text-primary border-primary/25"
                                          }`}
                                        >
                                          {row.routeHasCycle ? (
                                            <AlertTriangle className="w-2.5 h-2.5" />
                                          ) : (
                                            <Waypoints className="w-2.5 h-2.5" />
                                          )}
                                          {row.routeBadge}
                                        </span>
                                      )}
                                      {row.tags.slice(0, 2).map((tName) => (
                                        <span
                                          key={tName}
                                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-secondary text-[10px] text-muted-foreground"
                                        >
                                          <span
                                            className="w-1.5 h-1.5 rounded-full"
                                            style={{
                                              backgroundColor:
                                                tagColorMap.get(tName) ??
                                                TAG_FALLBACK_COLOR,
                                            }}
                                          />
                                          {tName}
                                        </span>
                                      ))}
                                      {row.tags.length > 2 && (
                                        <span className="text-[10px] font-mono text-muted-foreground">
                                          +{row.tags.length - 2}
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onConnectHost(row.host);
                                      }}
                                      title={c.openTerminal}
                                      className="h-7 px-2.5 rounded-lg bg-primary/12 hover:bg-primary text-primary hover:text-primary-foreground text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                                    >
                                      <TerminalIcon className="w-3 h-3" />
                                      <span>SSH</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* VIEW 3: DETAILED INVENTORY GRID */}
                        {displayStyle === "grid" && (
                          <div className="grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-3.5">
                            {section.rows.map((row, idx) => {
                              const isSelected = selectedIdSet.has(row.id);
                              const isPeeked = peekHostId === row.id;
                              const isFocused =
                                focusedRowId === row.id && !isPeeked;

                              return (
                                <div
                                  key={row.id}
                                  data-machines-row-id={row.id}
                                  style={
                                    {
                                      "--stagger-i": Math.min(idx, 18),
                                    } as React.CSSProperties
                                  }
                                  onMouseMove={handleSpotlightMove}
                                  onClick={() => handleRowClick(row)}
                                  onDoubleClick={() => onConnectHost(row.host)}
                                  className={`fleet-stagger-item fleet-spotlight-card group surface-card rounded-2xl p-4 flex flex-col justify-between gap-3 cursor-pointer ${
                                    isPeeked || isSelected
                                      ? "fleet-selected-card"
                                      : isFocused
                                        ? "border-primary/45 ring-1 ring-primary/25"
                                        : "hover:border-primary/45"
                                  }`}
                                >
                                  <div className="space-y-3">
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        {showCheckboxInline &&
                                          renderCheckbox(row)}
                                        <MachineIcon
                                          source={row.source}
                                          isLive={row.isLive}
                                          size="md"
                                          selected={isSelected}
                                          selectable={!showCheckboxInline}
                                          onSelectClick={
                                            !showCheckboxInline
                                              ? (e) => {
                                                  e.stopPropagation();
                                                  toggleHostSelected(row.id);
                                                }
                                              : undefined
                                          }
                                        />
                                        <div className="min-w-0">
                                          <div className="text-[13.5px] font-bold text-foreground truncate leading-snug">
                                            {row.name}
                                          </div>
                                          <div className="text-[10.5px] text-muted-foreground truncate">
                                            {row.group === "Ungrouped"
                                              ? c.noGroup
                                              : row.group}
                                          </div>
                                        </div>
                                      </div>
                                      <div
                                        className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        {renderPinBtn(row, true)}
                                        <button
                                          type="button"
                                          onClick={() => onEditMachine(row.host)}
                                          className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                                          title={c.editMachine}
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                        {row.source === "custom" && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onDeleteMachine(row.id)
                                            }
                                            className="p-1.5 rounded-lg hover:bg-rose-500/20 text-muted-foreground hover:text-rose-400 cursor-pointer transition-colors"
                                            title={c.deleteMachine}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {renderTicketAddressBar(row, true)}

                                    {row.remark && (
                                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                                        {row.remark}
                                      </p>
                                    )}

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <AuthBadge
                                        row={row}
                                        authLabels={c.authLabels}
                                        compact
                                      />
                                      {row.proxyName && (
                                        <span className="px-1.5 py-0.5 rounded-md bg-secondary text-foreground border border-border/80 text-[10.5px] font-medium inline-flex items-center gap-1">
                                          <Globe className="w-3 h-3 text-primary" />
                                          {row.proxyName}
                                        </span>
                                      )}
                                      {row.isRouted && row.routeBadge && (
                                        <span
                                          title={row.routeTooltip}
                                          className={`px-1.5 py-0.5 rounded-md border text-[10.5px] font-medium inline-flex items-center gap-1 ${
                                            row.routeHasCycle
                                              ? "bg-danger/15 text-danger border-danger/35"
                                              : "bg-primary/12 text-primary border-primary/25"
                                          }`}
                                        >
                                          {row.routeHasCycle ? (
                                            <AlertTriangle className="w-3 h-3 shrink-0" />
                                          ) : (
                                            <Waypoints className="w-3 h-3 shrink-0" />
                                          )}
                                          <span>{row.routeBadge}</span>
                                        </span>
                                      )}
                                      {row.tags.slice(0, 3).map((tName) => (
                                        <span
                                          key={tName}
                                          className="px-1.5 py-0.5 rounded-full bg-secondary text-[10.5px] text-muted-foreground inline-flex items-center gap-1"
                                        >
                                          <span
                                            className="w-1.5 h-1.5 rounded-full"
                                            style={{
                                              backgroundColor:
                                                tagColorMap.get(tName) ??
                                                TAG_FALLBACK_COLOR,
                                            }}
                                          />
                                          {tName}
                                        </span>
                                      ))}
                                      {row.tags.length > 3 && (
                                        <span className="text-[10.5px] font-mono text-muted-foreground">
                                          +{row.tags.length - 3}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div
                                    className="flex items-center justify-between gap-2 pt-2.5 border-t border-border/55"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => onConnectHost(row.host)}
                                      className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-95 cursor-pointer transition-all shadow-2xs active:scale-97"
                                    >
                                      <TerminalIcon className="w-3.5 h-3.5 shrink-0" />
                                      <span>{c.openTerminal}</span>
                                    </button>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {onInspectMachine && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onInspectMachine(row.id)
                                          }
                                          className="h-8 w-8 inline-flex items-center justify-center rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/80 cursor-pointer transition-all"
                                          title={c.fullMonitor}
                                        >
                                          <Activity className="w-3.5 h-3.5 text-emerald-400" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => onOpenSftp(row.id)}
                                        className="h-8 w-8 inline-flex items-center justify-center rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/80 cursor-pointer transition-all"
                                        title="SFTP"
                                      >
                                        <HardDrive className="w-3.5 h-3.5 text-amber-400" />
                                      </button>
                                      {onOpenSecurity && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onOpenSecurity(row.id)
                                          }
                                          className="h-8 w-8 inline-flex items-center justify-center rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/80 cursor-pointer transition-all"
                                          title={t.machineTabSecurity}
                                        >
                                          <Shield className="w-3.5 h-3.5 text-emerald-400" />
                                        </button>
                                      )}
                                      {onOpenPackages && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onOpenPackages(row.id)
                                          }
                                          className="h-8 w-8 inline-flex items-center justify-center rounded-xl bg-secondary hover:bg-accent text-foreground border border-border/80 cursor-pointer transition-all"
                                          title={t.machineTabPackages}
                                        >
                                          <Package className="w-3.5 h-3.5 text-violet-400" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => onOpenNote(row.id)}
                                        className={`relative h-8 w-8 inline-flex items-center justify-center rounded-xl border cursor-pointer transition-all ${
                                          row.hasNote
                                            ? "bg-amber-500/12 border-amber-500/35 text-amber-400 hover:bg-amber-500/20"
                                            : "bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground border-border/80"
                                        }`}
                                        title={c.openNote}
                                      >
                                        <StickyNote className="w-3.5 h-3.5" />
                                        {row.hasNote && (
                                          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-400" />
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT QUICK-PEEK INSPECTOR RESPONSIVE DOCK */}
        <div
          data-open={isPeekOpen ? "true" : "false"}
          aria-hidden="true"
          onClick={() => setPeekHostId(null)}
          className="fleet-peek-scrim lg:hidden"
        />
        <div
          data-open={isPeekOpen ? "true" : "false"}
          data-reserved={peekDockReserved ? "true" : "false"}
          aria-hidden={!isPeekOpen}
          className="fleet-peek-dock"
        >
          <aside className="fleet-peek-panel bg-card/95 backdrop-blur-xl flex flex-col overflow-y-auto">
          {activePeekRow && (
            <div
              key={activePeekRow.id}
              className="fleet-peek-swap p-4 space-y-4 flex flex-col flex-1"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <MachineIcon
                    source={activePeekRow.source}
                    isLive={activePeekRow.isLive}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-foreground break-words leading-snug">
                      {activePeekRow.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {activePeekRow.group === "Ungrouped"
                        ? c.noGroup
                        : activePeekRow.group}{" "}
                      • {c.sourceLabels[activePeekRow.source]}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {renderPinBtn(activePeekRow, true)}
                  <button
                    type="button"
                    onClick={() => setPeekHostId(null)}
                    className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                    aria-label="Close inspector"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Address + Copy IP / Copy SSH Command (WYSIWYG rows) */}
              <div className="surface-recessed rounded-xl divide-y divide-border/50 overflow-hidden">
                {activePeekRow.host.hostname.trim() && (
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[9.5px] font-mono font-bold uppercase tracking-wider text-muted-foreground/75 w-7 shrink-0">
                        IP
                      </span>
                      <span className="text-[11px] font-mono text-foreground truncate">
                        {activePeekRow.host.hostname}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyIp(activePeekRow)}
                      title={
                        copiedIpId === activePeekRow.id
                          ? c.copiedIp
                          : `${c.copyIp}: ${activePeekRow.host.hostname}`
                      }
                      className={`shrink-0 p-1.5 rounded-lg transition-colors cursor-pointer ${
                        copiedIpId === activePeekRow.id
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {copiedIpId === activePeekRow.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[9.5px] font-mono font-bold uppercase tracking-wider text-muted-foreground/75 w-7 shrink-0">
                      SSH
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground truncate">
                      {formatMachineSshCommand(
                        activePeekRow.host,
                        activePeekRow.effectiveUser,
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopySsh(activePeekRow)}
                    title={copiedId === activePeekRow.id ? c.copied : c.copySsh}
                    className={`shrink-0 p-1.5 rounded-lg transition-colors cursor-pointer ${
                      copiedId === activePeekRow.id
                        ? "bg-emerald-500/15 text-emerald-400"
                        : "bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {copiedId === activePeekRow.id ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Primary CTA + 2-col Action Grid */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onConnectHost(activePeekRow.host)}
                  className="w-full h-9 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 transition-all cursor-pointer active:scale-98"
                >
                  <TerminalIcon className="w-3.5 h-3.5" />
                  <span>{c.openSsh}</span>
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onEditMachine(activePeekRow.host)}
                    className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-primary" />
                    <span>{c.editMachine}</span>
                  </button>
                  {onInspectMachine && (
                    <button
                      type="button"
                      onClick={() => onInspectMachine(activePeekRow.id)}
                      className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Activity className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{c.fullMonitor}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenSftp(activePeekRow.id)}
                    className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <HardDrive className="w-3.5 h-3.5 text-amber-400" />
                    <span>SFTP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDocker(activePeekRow.id)}
                    className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Container className="w-3.5 h-3.5 text-sky-400" />
                    <span>Docker</span>
                  </button>
                  {onOpenSecurity && (
                    <button
                      type="button"
                      onClick={() => onOpenSecurity(activePeekRow.id)}
                      className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Shield className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="truncate">{t.machineTabSecurity}</span>
                    </button>
                  )}
                  {onOpenPackages && (
                    <button
                      type="button"
                      onClick={() => onOpenPackages(activePeekRow.id)}
                      className="h-8 rounded-xl bg-secondary/90 hover:bg-accent border border-border text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Package className="w-3.5 h-3.5 text-violet-400" />
                      <span className="truncate">{t.machineTabPackages}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenNote(activePeekRow.id)}
                    className={`h-8 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      activePeekRow.hasNote
                        ? "bg-amber-500/12 border-amber-500/35 text-amber-400 hover:bg-amber-500/20"
                        : "bg-secondary/90 hover:bg-accent border-border text-foreground"
                    }`}
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span>{c.notes}</span>
                  </button>
                </div>
              </div>

              {/* Connection & Auth Block */}
              <div className="pt-2 border-t border-border/60 space-y-2 text-[11px]">
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  {c.connectionSection}
                </div>
                <div className="surface-recessed rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {c.authMethodLabel}
                    </span>
                    <AuthBadge
                      row={activePeekRow}
                      authLabels={c.authLabels}
                      compact
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{c.routeLabel}</span>
                    {activePeekRow.isRouted && activePeekRow.routeBadge ? (
                      <span
                        title={activePeekRow.routeTooltip}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] border ${
                          activePeekRow.routeHasCycle
                            ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                            : "bg-primary/12 text-primary border-primary/25"
                        }`}
                      >
                        {activePeekRow.routeHasCycle ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <Waypoints className="w-3 h-3" />
                        )}
                        {activePeekRow.routeBadge}
                      </span>
                    ) : (
                      <span className="text-foreground font-medium">
                        {c.directRoute}
                      </span>
                    )}
                  </div>

                  {activePeekRow.host.defaultSftpPath && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">
                        {c.sftpPathLabel}
                      </span>
                      <span className="font-mono text-foreground truncate max-w-[170px]">
                        {activePeekRow.host.defaultSftpPath}
                      </span>
                    </div>
                  )}

                  {activePeekRow.host.agentForwarding && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">
                        {c.agentForwardLabel}
                      </span>
                      <span className="text-emerald-400 font-semibold">
                        {c.enabled}
                      </span>
                    </div>
                  )}

                  {activePeekRow.host.startupCommand && (
                    <div className="space-y-1 pt-1 border-t border-border/50">
                      <div className="text-muted-foreground">
                        {c.startupCmdLabel}
                      </div>
                      <div className="font-mono text-[10.5px] text-foreground bg-background/60 rounded-lg px-2 py-1 break-all">
                        {activePeekRow.host.startupCommand}
                      </div>
                    </div>
                  )}

                  {onToggleHostMonitor && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/50">
                      <span className="text-muted-foreground">
                        {c.monitorLabel}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activePeekRow.autoUpdate}
                        onClick={() =>
                          onToggleHostMonitor(
                            activePeekRow.id,
                            !activePeekRow.autoUpdate,
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                          activePeekRow.autoUpdate
                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/35 hover:bg-emerald-500/25"
                            : "bg-secondary text-muted-foreground border-border hover:text-foreground"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            activePeekRow.autoUpdate
                              ? "bg-emerald-400"
                              : "bg-muted-foreground/50"
                          }`}
                        />
                        <span>
                          {activePeekRow.autoUpdate ? c.enabled : c.disabled}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Organization & Notes Block */}
              <div className="pt-2 border-t border-border/60 space-y-2 text-[11px]">
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  {c.organizationSection}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{c.folderLabel}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onSelectGroupFilter(
                        activePeekRow.group === "Ungrouped"
                          ? "ALL"
                          : activePeekRow.group,
                      )
                    }
                    className="px-2 py-0.5 rounded-md bg-secondary hover:bg-accent text-foreground font-medium truncate max-w-[200px] cursor-pointer transition-colors"
                  >
                    {activePeekRow.group === "Ungrouped"
                      ? c.noGroup
                      : activePeekRow.group}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{c.sourceLabel}</span>
                  <span className="font-mono text-foreground text-[10.5px]">
                    {c.sourceLabels[activePeekRow.source]}
                  </span>
                </div>

                {activePeekRow.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {activePeekRow.tags.map((tName) => (
                      <button
                        key={tName}
                        type="button"
                        onClick={() =>
                          setTagFilter((p) => (p === tName ? "ALL" : tName))
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary hover:bg-accent text-[10.5px] text-foreground cursor-pointer transition-colors"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{
                            backgroundColor:
                              tagColorMap.get(tName) ?? TAG_FALLBACK_COLOR,
                          }}
                        />
                        {tName}
                      </button>
                    ))}
                  </div>
                )}

                {activePeekRow.remark && (
                  <div className="text-muted-foreground pt-1 leading-relaxed">
                    <span className="font-semibold text-foreground/80">
                      {c.remarkLabel}:{" "}
                    </span>
                    {activePeekRow.remark}
                  </div>
                )}

                <div className="pt-1 space-y-1.5">
                  {activePeekRow.hasNote && activePeekRow.host.note && (
                    <div className="surface-recessed rounded-lg p-2 text-[10.5px] font-mono text-muted-foreground line-clamp-4 whitespace-pre-wrap">
                      {activePeekRow.host.note}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenNote(activePeekRow.id)}
                    className="w-full h-7.5 rounded-xl bg-secondary/80 hover:bg-accent border border-border text-[11px] font-medium text-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                    <span>{c.editNote}</span>
                  </button>
                </div>
              </div>

              {/* Footer Delete CTA (Custom hosts only) */}
              {activePeekRow.source === "custom" && (
                <div className="pt-3 mt-auto border-t border-border/60">
                  <button
                    type="button"
                    onClick={() => onDeleteMachine(activePeekRow.id)}
                    className="w-full h-8 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{c.deleteMachine}</span>
                  </button>
                </div>
              )}
            </div>
          )}
          </aside>
        </div>
      </div>

      {/* 4. BOTTOM KEYBOARD SHORTCUT & STATUS BAR */}
      <div className="h-7 shrink-0 px-4 border-t border-border/75 bg-header/70 flex items-center justify-between gap-3 text-[10.5px] text-muted-foreground">
        <div className="flex items-center gap-2 font-mono tabular-nums truncate">
          <span>{c.showing(filteredRows.length, summary.total)}</span>
          <span className="hidden sm:inline opacity-60">•</span>
          <span className="hidden sm:inline opacity-80">
            {c.doubleClickHint}
          </span>
        </div>

        <div className="hidden md:flex items-center gap-3 shrink-0">
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">/</span>
            <span>{c.hintSearch}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">↑↓</span>
            <span>{c.hintNav}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">↵</span>
            <span>SSH</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">Space</span>
            <span>{c.hintPeek}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">E</span>
            <span>{c.hintEdit}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">P</span>
            <span>{c.hintPin}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">S</span>
            <span>{c.hintSelect}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">1–3</span>
            <span>{c.hintView}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="fleet-keycap">[</span>
            <span>{c.hintRail}</span>
          </span>
        </div>
      </div>
    </div>
  );
};
