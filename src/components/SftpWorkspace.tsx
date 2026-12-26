import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Edit3,
  Eye,
  EyeOff,
  File,
  FileArchive,
  FileCode,
  FileImage,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Home,
  Laptop,
  Link2,
  Lock,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Trash2,
  Type,
  X,
  Zap,
} from "lucide-react";
import {
  HostEntry,
  SftpEntry,
  SftpListResponse,
  SftpTransferProgress,
  SftpTransferResult,
} from "../types";
import {
  clearFinishedTransfers,
  createTransferQueueItem,
  enqueueTransfers,
  markTransferCancelled,
  markTransferCompleted,
  markTransferFailed,
  markTransferRunning,
  removeTransferItem,
  retryAllFailed,
  retryTransferItem,
  summarizeTransferQueue,
  TransferQueueItem,
  updateTransferProgress,
} from "../utils/transferQueue";
import { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import { SelectField } from "./SelectField";
import { NavReturnPill } from "./NavReturnPill";
import { SftpCodeEditorModal } from "./SftpCodeEditorModal";

interface SftpWorkspaceProps {
  hosts: HostEntry[];
  initialRemoteHostId?: string;
  language?: AppLanguage;
  defaultFastSync?: boolean;
  returnLabel?: string | null;
  returnTooltip?: string;
  onBack?: () => void;
  onSelectRemoteHost?: (hostId: string) => void;
}

type Side = "local" | "remote";
type SortField = "name" | "size" | "modified";
interface PaneSort {
  field: SortField;
  dir: "asc" | "desc";
}

function buildPathBreadcrumbs(cwd: string): { label: string; path: string }[] {
  const clean = (cwd || "/").replace(/\\/g, "/");
  if (clean === "/" || clean === "~") {
    return [{ label: clean, path: clean }];
  }
  const parts = clean.split("/").filter(Boolean);
  const crumbs: { label: string; path: string }[] = [
    { label: "/", path: "/" },
  ];
  let acc = "";
  for (const part of parts) {
    acc += `/${part}`;
    crumbs.push({ label: part, path: acc });
  }
  return crumbs;
}

function sortSftpEntries(entries: SftpEntry[], sort: PaneSort): SftpEntry[] {
  const mult = sort.dir === "asc" ? 1 : -1;
  return [...entries].sort((a, b) => {
    // Directories always come before files
    const aIsDir = a.kind === "dir" ? 0 : 1;
    const bIsDir = b.kind === "dir" ? 0 : 1;
    if (aIsDir !== bIsDir) return aIsDir - bIsDir;
    if (sort.field === "size") return (a.size - b.size) * mult;
    if (sort.field === "modified") return (a.modified - b.modified) * mult;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) * mult;
  });
}

function renderEntryIcon(entry: SftpEntry): React.ReactNode {
  if (entry.kind === "dir") {
    return <Folder className="w-4 h-4 text-amber-500 shrink-0" />;
  }
  if (entry.kind === "symlink") {
    return <Link2 className="w-4 h-4 text-sky-500 shrink-0" />;
  }
  const lower = entry.name.toLowerCase();
  if (
    lower.endsWith(".zip") ||
    lower.endsWith(".gz") ||
    lower.endsWith(".tgz") ||
    lower.endsWith(".tar") ||
    lower.endsWith(".7z")
  ) {
    return <FileArchive className="w-4 h-4 text-rose-400 shrink-0" />;
  }
  if (
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".svg") ||
    lower.endsWith(".webp")
  ) {
    return <FileImage className="w-4 h-4 text-pink-400 shrink-0" />;
  }
  if (lower.endsWith(".sh") || lower.endsWith(".bash") || lower.endsWith(".zsh")) {
    return <FileCode className="w-4 h-4 text-emerald-500 shrink-0" />;
  }
  if (
    lower.endsWith(".yml") ||
    lower.endsWith(".yaml") ||
    lower.endsWith(".json") ||
    lower.endsWith(".toml")
  ) {
    return <FileCode className="w-4 h-4 text-amber-500 shrink-0" />;
  }
  if (
    lower.endsWith(".conf") ||
    lower.endsWith(".ini") ||
    lower.endsWith(".env") ||
    lower.startsWith(".env.")
  ) {
    return <FileCode className="w-4 h-4 text-violet-400 shrink-0" />;
  }
  if (
    lower.endsWith(".ts") ||
    lower.endsWith(".tsx") ||
    lower.endsWith(".js") ||
    lower.endsWith(".py") ||
    lower.endsWith(".rs") ||
    lower.endsWith(".go")
  ) {
    return <FileCode className="w-4 h-4 text-sky-500 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-muted-foreground shrink-0" />;
}

function formatFileSize(bytes: number, kind: SftpEntry["kind"]): string {
  if (kind === "dir") return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatModifiedDate(ts: number): string {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function parentPosixPath(cwd: string): string {
  const trimmed = cwd.replace(/\/+$/, "");
  if (!trimmed || trimmed === "/") return "/";
  const idx = trimmed.lastIndexOf("/");
  if (idx <= 0) return "/";
  return trimmed.slice(0, idx);
}

function joinPath(base: string, name: string): string {
  const cleanName = name.replace(/^\/+/, "");
  if (!base || base === "/") return `/${cleanName}`;
  return `${base.replace(/\/+$/, "")}/${cleanName}`;
}

function octalToBits(octalStr: string): boolean[] {
  const clean = octalStr.trim().replace(/^0+/, "") || "0";
  const padded = clean.padStart(3, "0").slice(-3);
  const digits = padded.split("").map((ch) => Number.parseInt(ch, 8) || 0);
  return [
    Boolean(digits[0] & 4),
    Boolean(digits[0] & 2),
    Boolean(digits[0] & 1),
    Boolean(digits[1] & 4),
    Boolean(digits[1] & 2),
    Boolean(digits[1] & 1),
    Boolean(digits[2] & 4),
    Boolean(digits[2] & 2),
    Boolean(digits[2] & 1),
  ];
}

function bitsToOctal(bits: boolean[]): string {
  const d0 = (bits[0] ? 4 : 0) + (bits[1] ? 2 : 0) + (bits[2] ? 1 : 0);
  const d1 = (bits[3] ? 4 : 0) + (bits[4] ? 2 : 0) + (bits[5] ? 1 : 0);
  const d2 = (bits[6] ? 4 : 0) + (bits[7] ? 2 : 0) + (bits[8] ? 1 : 0);
  return `${d0}${d1}${d2}`;
}

export const SftpWorkspace: React.FC<SftpWorkspaceProps> = ({
  hosts,
  initialRemoteHostId,
  language = "vi",
  defaultFastSync = true,
  returnLabel,
  returnTooltip,
  onBack,
  onSelectRemoteHost,
}) => {
  const t = getI18n(language);
  const [fastSyncEnabled, setFastSyncEnabled] =
    useState<boolean>(defaultFastSync);
  const [transferQueue, setTransferQueue] = useState<TransferQueueItem[]>([]);
  const [queueExpanded, setQueueExpanded] = useState<boolean>(true);
  const activeTransferIdRef = useRef<string | null>(null);
  const queueRunningRef = useRef<boolean>(false);
  const [lastTransferResult, setLastTransferResult] =
    useState<SftpTransferResult | null>(null);
  const queueSummary = useMemo(
    () => summarizeTransferQueue(transferQueue),
    [transferQueue],
  );
  // Local pane state
  const [localCwd, setLocalCwd] = useState<string>("~");
  const [localPathInput, setLocalPathInput] = useState<string>("~");
  const [localEntries, setLocalEntries] = useState<SftpEntry[]>([]);
  const [localLoading, setLocalLoading] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSearch, setLocalSearch] = useState<string>("");
  const [localShowHidden, setLocalShowHidden] = useState<boolean>(false);
  const [localSelectedPaths, setLocalSelectedPaths] = useState<string[]>([]);
  const localAnchorRef = useRef<string | null>(null);

  // Remote pane state
  const [remoteHostId, setRemoteHostId] = useState<string>(() => {
    if (
      initialRemoteHostId &&
      initialRemoteHostId !== "local" &&
      hosts.some((h) => h.id === initialRemoteHostId)
    ) {
      return initialRemoteHostId;
    }
    return hosts[0]?.id ?? "";
  });
  const [remoteCwd, setRemoteCwd] = useState<string>("");
  const [remotePathInput, setRemotePathInput] = useState<string>("");
  const [remoteEntries, setRemoteEntries] = useState<SftpEntry[]>([]);
  const [remoteLoading, setRemoteLoading] = useState<boolean>(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [remoteSearch, setRemoteSearch] = useState<string>("");
  const [remoteShowHidden, setRemoteShowHidden] = useState<boolean>(false);
  const [remoteSelectedPaths, setRemoteSelectedPaths] = useState<string[]>([]);
  const remoteAnchorRef = useRef<string | null>(null);
  const localPaneRef = useRef<HTMLDivElement | null>(null);
  const remotePaneRef = useRef<HTMLDivElement | null>(null);
  const dragPayloadRef = useRef<{ side: Side; entries: SftpEntry[] } | null>(
    null,
  );
  const [dropTargetSide, setDropTargetSide] = useState<Side | null>(null);
  const [dropTargetFolderPath, setDropTargetFolderPath] = useState<string | null>(null);
  const [osDragOverSide, setOsDragOverSide] = useState<Side | null>(null);
  const [editingPathSide, setEditingPathSide] = useState<Side | null>(null);
  const [localSort, setLocalSort] = useState<PaneSort>({
    field: "name",
    dir: "asc",
  });
  const [remoteSort, setRemoteSort] = useState<PaneSort>({
    field: "name",
    dir: "asc",
  });

  // Status banner for actions
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Modals state
  const [mkdirModal, setMkdirModal] = useState<{
    side: Side;
    baseDir: string;
    name: string;
  } | null>(null);

  const [renameModal, setRenameModal] = useState<{
    side: Side;
    entry: SftpEntry;
    newName: string;
  } | null>(null);

  const [chmodModal, setChmodModal] = useState<{
    side: Side;
    entries: SftpEntry[];
    octal: string;
    bits: boolean[];
  } | null>(null);

  const [deleteModal, setDeleteModal] = useState<{
    side: Side;
    entries: SftpEntry[];
  } | null>(null);

  const [editorModal, setEditorModal] = useState<{
    side: Side;
    path: string;
    fileName: string;
    isNew: boolean;
    content: string;
    saving: boolean;
  } | null>(null);

  const remoteReqIdRef = useRef(0);
  const hostsRef = useRef(hosts);
  hostsRef.current = hosts;

  // Sync initialRemoteHostId only when the prop itself changes
  useEffect(() => {
    if (
      initialRemoteHostId &&
      initialRemoteHostId !== "local" &&
      hostsRef.current.some((h) => h.id === initialRemoteHostId)
    ) {
      setRemoteHostId(initialRemoteHostId);
    }
  }, [initialRemoteHostId]);

  // Fallback when no valid remoteHostId is selected (e.g. initial load or deleted host)
  useEffect(() => {
    if (hosts.length === 0) return;
    if (!remoteHostId || !hosts.some((h) => h.id === remoteHostId)) {
      const preferred =
        initialRemoteHostId &&
        initialRemoteHostId !== "local" &&
        hosts.some((h) => h.id === initialRemoteHostId)
          ? initialRemoteHostId
          : hosts[0].id;
      setRemoteHostId(preferred);
    }
  }, [hosts, remoteHostId, initialRemoteHostId]);

  const loadLocalDir = useCallback(async (targetPath: string) => {
    setLocalLoading(true);
    setLocalError(null);
    try {
      const res = await invoke<SftpListResponse>("sftp_list_dir", {
        hostId: "local",
        path: targetPath,
      });
      setLocalCwd(res.cwd);
      setLocalPathInput(res.cwd);
      setLocalEntries(res.entries);
      setLocalSelectedPaths([]);
      localAnchorRef.current = null;
    } catch (err) {
      setLocalError(String(err));
    } finally {
      setLocalLoading(false);
    }
  }, []);

  const loadRemoteDir = useCallback(
    async (hostId: string, targetPath: string) => {
      if (!hostId) return;
      const reqId = ++remoteReqIdRef.current;
      setRemoteLoading(true);
      setRemoteError(null);
      try {
        const res = await invoke<SftpListResponse>("sftp_list_dir", {
          hostId,
          path: targetPath,
        });
        if (reqId !== remoteReqIdRef.current) return;
        setRemoteCwd(res.cwd);
        setRemotePathInput(res.cwd);
        setRemoteEntries(res.entries);
        setRemoteSelectedPaths([]);
        remoteAnchorRef.current = null;
      } catch (err) {
        if (reqId !== remoteReqIdRef.current) return;
        setRemoteError(String(err));
      } finally {
        if (reqId === remoteReqIdRef.current) {
          setRemoteLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    loadLocalDir("~");
  }, [loadLocalDir]);

  useEffect(() => {
    if (!remoteHostId) {
      setRemoteEntries([]);
      setRemoteCwd("");
      setRemotePathInput("");
      setRemoteSelectedPaths([]);
      remoteAnchorRef.current = null;
      return;
    }
    const hostObj = hostsRef.current.find((h) => h.id === remoteHostId);
    const startPath = hostObj?.defaultSftpPath?.trim() || "~";
    setRemoteEntries([]);
    setRemoteCwd("");
    setRemotePathInput(startPath);
    setRemoteSelectedPaths([]);
    remoteAnchorRef.current = null;
    loadRemoteDir(remoteHostId, startPath);
  }, [remoteHostId, loadRemoteDir]);

  const selectedLocalEntries = useMemo(
    () => localEntries.filter((e) => localSelectedPaths.includes(e.path)),
    [localEntries, localSelectedPaths],
  );

  const selectedRemoteEntries = useMemo(
    () => remoteEntries.filter((e) => remoteSelectedPaths.includes(e.path)),
    [remoteEntries, remoteSelectedPaths],
  );

  const selectedLocalEntry =
    selectedLocalEntries.length === 1 ? selectedLocalEntries[0] : null;
  const selectedRemoteEntry =
    selectedRemoteEntries.length === 1 ? selectedRemoteEntries[0] : null;

  const filteredLocalEntries = useMemo(() => {
    const q = localSearch.trim().toLowerCase();
    const filtered = localEntries.filter((e) => {
      if (!localShowHidden && e.name.startsWith(".")) return false;
      if (!q) return true;
      return e.name.toLowerCase().includes(q);
    });
    return sortSftpEntries(filtered, localSort);
  }, [localEntries, localSearch, localShowHidden, localSort]);

  const filteredRemoteEntries = useMemo(() => {
    const q = remoteSearch.trim().toLowerCase();
    const filtered = remoteEntries.filter((e) => {
      if (!remoteShowHidden && e.name.startsWith(".")) return false;
      if (!q) return true;
      return e.name.toLowerCase().includes(q);
    });
    return sortSftpEntries(filtered, remoteSort);
  }, [remoteEntries, remoteSearch, remoteShowHidden, remoteSort]);

  const refreshSide = useCallback(
    async (side: Side) => {
      if (side === "local") {
        await loadLocalDir(localCwd || "~");
      } else if (remoteHostId) {
        await loadRemoteDir(remoteHostId, remoteCwd || "~");
      }
    },
    [localCwd, remoteCwd, remoteHostId, loadLocalDir, loadRemoteDir],
  );

  const handleEnqueueTransferPaths = useCallback(
    (
      direction: "upload" | "download",
      items: { path: string; name: string }[],
      targetDirOverride?: string,
    ) => {
      if (!remoteHostId) {
        setStatusMessage({
          type: "error",
          text: t.sftpNoHostSelected,
        });
        return;
      }
      if (items.length === 0) return;

      const sourceHostId = direction === "upload" ? "local" : remoteHostId;
      const targetHostId = direction === "upload" ? remoteHostId : "local";
      const targetDir =
        targetDirOverride || (direction === "upload" ? remoteCwd || "/" : localCwd || "~");

      const newItems = items.map((item) =>
        createTransferQueueItem({
          direction,
          fileName: item.name,
          sourceHostId,
          sourcePath: item.path,
          targetHostId,
          targetDir,
          preferFastSync: fastSyncEnabled,
        }),
      );
      setTransferQueue((prev) => enqueueTransfers(prev, newItems));
      setQueueExpanded(true);
      setStatusMessage(null);
    },
    [remoteHostId, remoteCwd, localCwd, fastSyncEnabled, t.sftpNoHostSelected],
  );

  // Sequential Transfer Queue Runner
  useEffect(() => {
    if (queueRunningRef.current) return;
    const nextItem = transferQueue.find((item) => item.status === "queued");
    if (!nextItem) return;

    queueRunningRef.current = true;
    activeTransferIdRef.current = nextItem.id;
    setTransferQueue((prev) => markTransferRunning(prev, nextItem.id));

    const progressChannel = new Channel<SftpTransferProgress>();
    progressChannel.onmessage = (ev) => {
      setTransferQueue((prev) => updateTransferProgress(prev, nextItem.id, ev));
    };

    invoke<SftpTransferResult>("sftp_transfer", {
      sourceHostId: nextItem.sourceHostId,
      sourcePath: nextItem.sourcePath,
      targetHostId: nextItem.targetHostId,
      targetDir: nextItem.targetDir,
      preferFastSync: nextItem.preferFastSync,
      transferId: nextItem.id,
      onProgress: progressChannel,
    })
      .then((res) => {
        if (activeTransferIdRef.current === nextItem.id) {
          activeTransferIdRef.current = null;
        }
        queueRunningRef.current = false;
        setLastTransferResult(res);
        setTransferQueue((prev) =>
          markTransferCompleted(
            prev,
            nextItem.id,
            res.bytesTransferred,
            res.speedBytesPerSec,
            res.mode,
            res.modeDetail,
          ),
        );
        if (nextItem.direction === "upload") {
          void loadRemoteDir(nextItem.targetHostId, remoteCwd || nextItem.targetDir || "~");
        } else {
          void loadLocalDir(localCwd || nextItem.targetDir || "~");
        }
      })
      .catch((err) => {
        if (activeTransferIdRef.current === nextItem.id) {
          activeTransferIdRef.current = null;
        }
        queueRunningRef.current = false;
        const msg = String(err);
        if (msg.toLowerCase().includes("cancelled")) {
          setTransferQueue((prev) => markTransferCancelled(prev, nextItem.id));
        } else {
          setTransferQueue((prev) => markTransferFailed(prev, nextItem.id, msg));
        }
      });
  }, [transferQueue, loadLocalDir, loadRemoteDir, remoteCwd, localCwd]);

  const handleCancelQueueItem = useCallback((id: string) => {
    setTransferQueue((prev) => markTransferCancelled(prev, id));
    if (activeTransferIdRef.current === id) {
      invoke("sftp_cancel_transfer", { transferId: id }).catch(() => undefined);
    }
  }, []);

  const handleTransfer = useCallback(
    (
      direction: "upload" | "download",
      entriesOverride?: SftpEntry | SftpEntry[],
      targetDirOverride?: string,
    ) => {
      const list = entriesOverride
        ? Array.isArray(entriesOverride)
          ? entriesOverride
          : [entriesOverride]
        : direction === "upload"
          ? selectedLocalEntries
          : selectedRemoteEntries;
      handleEnqueueTransferPaths(
        direction,
        list.map((e) => ({ path: e.path, name: e.name })),
        targetDirOverride,
      );
    },
    [handleEnqueueTransferPaths, selectedLocalEntries, selectedRemoteEntries],
  );

  // Close SFTP modals with Escape key
  useEffect(() => {
    const hasModal = Boolean(mkdirModal || renameModal || chmodModal || deleteModal);
    if (!hasModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (deleteModal) setDeleteModal(null);
      else if (chmodModal) setChmodModal(null);
      else if (renameModal) setRenameModal(null);
      else if (mkdirModal) setMkdirModal(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [mkdirModal, renameModal, chmodModal, deleteModal]);

  // Native OS Drag-and-Drop (Finder / Explorer -> Remote or Local pane / folder row)
  const remoteHostIdRef = useRef(remoteHostId);
  remoteHostIdRef.current = remoteHostId;
  const remoteCwdRef = useRef(remoteCwd);
  remoteCwdRef.current = remoteCwd;
  const localCwdRef = useRef(localCwd);
  localCwdRef.current = localCwd;
  const handleEnqueueRef = useRef(handleEnqueueTransferPaths);
  handleEnqueueRef.current = handleEnqueueTransferPaths;

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    const toCssPos = (pos: { x: number; y: number }) => {
      const dpr = window.devicePixelRatio || 1;
      return { x: pos.x / dpr, y: pos.y / dpr };
    };
    const isInside = (el: HTMLElement | null, x: number, y: number): boolean => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    };
    const getHoveredDropFolder = (x: number, y: number): { side: Side; path: string } | null => {
      const hit = document.elementFromPoint(x, y) as HTMLElement | null;
      const row = hit?.closest?.("[data-sftp-drop-dir]") as HTMLElement | null;
      if (!row) return null;
      const p = row.getAttribute("data-sftp-drop-dir");
      const s = row.getAttribute("data-sftp-drop-side") as Side | null;
      if (p && (s === "local" || s === "remote")) {
        return { side: s, path: p };
      }
      return null;
    };
    try {
      getCurrentWebview()
        .onDragDropEvent((event) => {
          const payload = event.payload;
          if (payload.type === "enter" || payload.type === "over") {
            const { x, y } = toCssPos(payload.position);
            const folderHit = getHoveredDropFolder(x, y);
            if (folderHit?.side === "remote" && remoteHostIdRef.current) {
              setOsDragOverSide("remote");
              setDropTargetFolderPath(folderHit.path);
            } else if (remoteHostIdRef.current && isInside(remotePaneRef.current, x, y)) {
              setOsDragOverSide("remote");
              setDropTargetFolderPath(null);
            } else if (isInside(localPaneRef.current, x, y)) {
              setOsDragOverSide("local");
              setDropTargetFolderPath(folderHit?.side === "local" ? folderHit.path : null);
            } else {
              setOsDragOverSide(null);
              setDropTargetFolderPath(null);
            }
          } else if (payload.type === "leave") {
            setOsDragOverSide(null);
            setDropTargetFolderPath(null);
          } else if (payload.type === "drop") {
            const { x, y } = toCssPos(payload.position);
            const folderHit = getHoveredDropFolder(x, y);
            setOsDragOverSide(null);
            setDropTargetFolderPath(null);
            const paths = payload.paths ?? [];
            if (paths.length === 0) return;
            const items = paths.map((p) => ({
              path: p,
              name: p.split(/[\\/]/).pop() || p,
            }));
            if (remoteHostIdRef.current && isInside(remotePaneRef.current, x, y)) {
              const targetDir =
                folderHit?.side === "remote" ? folderHit.path : remoteCwdRef.current || "/";
              handleEnqueueRef.current("upload", items, targetDir);
            } else if (isInside(localPaneRef.current, x, y)) {
              // Copy dropped OS files into local directory using local-to-local transfer command
              const dstDir =
                folderHit?.side === "local" ? folderHit.path : localCwdRef.current || "~";
              for (const item of items) {
                const qItem = createTransferQueueItem({
                  direction: "download",
                  fileName: item.name,
                  sourceHostId: "local",
                  sourcePath: item.path,
                  targetHostId: "local",
                  targetDir: dstDir,
                  preferFastSync: false,
                });
                setTransferQueue((prev) => enqueueTransfers(prev, [qItem]));
              }
              setQueueExpanded(true);
            }
          }
        })
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        })
        .catch(() => undefined);
    } catch {
      // ignore outside Tauri webview
    }
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const handleOpenTextEditor = useCallback(
    async (side: Side, entry: SftpEntry) => {
      const hostId = side === "local" ? "local" : remoteHostId;
      if (!hostId) return;
      setStatusMessage(null);
      try {
        const content = await invoke<string>("sftp_read_text", {
          hostId,
          path: entry.path,
        });
        setEditorModal({
          side,
          path: entry.path,
          fileName: entry.name,
          isNew: false,
          content,
          saving: false,
        });
      } catch (err) {
        setStatusMessage({
          type: "error",
          text: String(err),
        });
      }
    },
    [remoteHostId],
  );

  const handleCreateNewFile = useCallback(
    (side: Side) => {
      const baseDir = side === "local" ? localCwd : remoteCwd;
      if (!baseDir) return;
      setEditorModal({
        side,
        path: joinPath(baseDir, "untitled.txt"),
        fileName: "untitled.txt",
        isNew: true,
        content: "",
        saving: false,
      });
    },
    [localCwd, remoteCwd],
  );

  const handleSaveEditor = async ({
    fileName,
    content,
    closeAfter,
  }: {
    fileName: string;
    content: string;
    closeAfter: boolean;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!editorModal) return { ok: false };
    const hostId = editorModal.side === "local" ? "local" : remoteHostId;
    if (!hostId) return { ok: false, error: "No host selected" };

    const baseDir = editorModal.side === "local" ? localCwd : remoteCwd;
    const trimmedName = fileName.trim() || "untitled.txt";
    const finalPath = editorModal.isNew
      ? joinPath(baseDir, trimmedName)
      : editorModal.path;

    setEditorModal((prev) => (prev ? { ...prev, saving: true } : null));
    try {
      await invoke("sftp_write_text", {
        hostId,
        path: finalPath,
        content,
      });
      const side = editorModal.side;
      if (closeAfter) {
        setEditorModal(null);
      } else {
        setEditorModal((prev) =>
          prev
            ? {
                ...prev,
                path: finalPath,
                fileName: trimmedName,
                isNew: false,
                content,
                saving: false,
              }
            : null,
        );
      }
      setStatusMessage({
        type: "success",
        text: `Saved ${finalPath}`,
      });
      await refreshSide(side);
      return { ok: true };
    } catch (err) {
      const msg = String(err);
      setEditorModal((prev) => (prev ? { ...prev, saving: false } : null));
      setStatusMessage({
        type: "error",
        text: msg,
      });
      return { ok: false, error: msg };
    }
  };

  const handleConfirmMkdir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mkdirModal || !mkdirModal.name.trim()) return;
    const hostId = mkdirModal.side === "local" ? "local" : remoteHostId;
    const fullPath = joinPath(mkdirModal.baseDir, mkdirModal.name.trim());
    try {
      await invoke("sftp_mkdir", { hostId, path: fullPath });
      const side = mkdirModal.side;
      setMkdirModal(null);
      await refreshSide(side);
    } catch (err) {
      setStatusMessage({ type: "error", text: String(err) });
    }
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameModal || !renameModal.newName.trim()) return;
    const hostId = renameModal.side === "local" ? "local" : remoteHostId;
    const parent = parentPosixPath(renameModal.entry.path);
    const newPath = joinPath(parent, renameModal.newName.trim());
    try {
      await invoke("sftp_rename", {
        hostId,
        oldPath: renameModal.entry.path,
        newPath,
      });
      const side = renameModal.side;
      setRenameModal(null);
      await refreshSide(side);
    } catch (err) {
      setStatusMessage({ type: "error", text: String(err) });
    }
  };

  const handleConfirmChmod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chmodModal) return;
    const hostId = chmodModal.side === "local" ? "local" : remoteHostId;
    const side = chmodModal.side;
    const mode = chmodModal.octal.trim();
    const failed: string[] = [];
    for (const entry of chmodModal.entries) {
      try {
        await invoke("sftp_chmod", {
          hostId,
          path: entry.path,
          mode,
        });
      } catch (err) {
        failed.push(`${entry.name}: ${String(err)}`);
      }
    }
    setChmodModal(null);
    if (failed.length > 0) {
      setStatusMessage({ type: "error", text: failed.join("; ") });
    }
    await refreshSide(side);
  };

  const handleConfirmDelete = async () => {
    if (!deleteModal) return;
    const hostId = deleteModal.side === "local" ? "local" : remoteHostId;
    const side = deleteModal.side;
    const items = deleteModal.entries;
    const failed: string[] = [];
    for (const entry of items) {
      try {
        await invoke("sftp_delete", {
          hostId,
          path: entry.path,
        });
      } catch (err) {
        failed.push(`${entry.name}: ${String(err)}`);
      }
    }
    setDeleteModal(null);
    if (failed.length > 0) {
      setStatusMessage({ type: "error", text: failed.join("; ") });
    }
    await refreshSide(side);
  };

  const renderPane = (side: Side) => {
    const isLocal = side === "local";
    const cwd = isLocal ? localCwd : remoteCwd;
    const pathInput = isLocal ? localPathInput : remotePathInput;
    const setPathInput = isLocal ? setLocalPathInput : setRemotePathInput;
    const entries = isLocal ? filteredLocalEntries : filteredRemoteEntries;
    const loading = isLocal ? localLoading : remoteLoading;
    const error = isLocal ? localError : remoteError;
    const search = isLocal ? localSearch : remoteSearch;
    const setSearch = isLocal ? setLocalSearch : setRemoteSearch;
    const showHidden = isLocal ? localShowHidden : remoteShowHidden;
    const setShowHidden = isLocal ? setLocalShowHidden : setRemoteShowHidden;
    const selectedPaths = isLocal ? localSelectedPaths : remoteSelectedPaths;
    const setSelectedPaths = isLocal
      ? setLocalSelectedPaths
      : setRemoteSelectedPaths;
    const anchorRef = isLocal ? localAnchorRef : remoteAnchorRef;
    const selectedEntries = isLocal
      ? selectedLocalEntries
      : selectedRemoteEntries;
    const selectedEntry = isLocal ? selectedLocalEntry : selectedRemoteEntry;
    const allVisibleSelected =
      entries.length > 0 &&
      entries.every((e) => selectedPaths.includes(e.path));
    const someVisibleSelected =
      entries.some((e) => selectedPaths.includes(e.path)) &&
      !allVisibleSelected;
    const sort = isLocal ? localSort : remoteSort;
    const setSort = isLocal ? setLocalSort : setRemoteSort;
    const toggleSort = (field: SortField) => {
      setSort((prev) =>
        prev.field === field
          ? { field, dir: prev.dir === "asc" ? "desc" : "asc" }
          : { field, dir: "asc" },
      );
    };
    const renderSortIcon = (field: SortField) => {
      if (sort.field !== field) return null;
      return sort.dir === "asc" ? (
        <ChevronUp className="w-3 h-3 inline ml-0.5 text-primary" />
      ) : (
        <ChevronDown className="w-3 h-3 inline ml-0.5 text-primary" />
      );
    };
    const isEditingPath = editingPathSide === side;
    const breadcrumbs = buildPathBreadcrumbs(cwd || "/");
    const isDropHighlighted =
      dropTargetSide === side || osDragOverSide === side;

    const handleRowSelect = (
      entry: SftpEntry,
      e: React.MouseEvent,
      forceToggle = false,
    ) => {
      const modToggle = forceToggle || e.metaKey || e.ctrlKey;
      if (e.shiftKey && anchorRef.current) {
        const anchorIdx = entries.findIndex(
          (x) => x.path === anchorRef.current,
        );
        const curIdx = entries.findIndex((x) => x.path === entry.path);
        if (anchorIdx !== -1 && curIdx !== -1) {
          const [lo, hi] =
            anchorIdx <= curIdx ? [anchorIdx, curIdx] : [curIdx, anchorIdx];
          const rangePaths = entries.slice(lo, hi + 1).map((x) => x.path);
          setSelectedPaths(rangePaths);
          return;
        }
      }
      if (modToggle) {
        setSelectedPaths((prev) =>
          prev.includes(entry.path)
            ? prev.filter((p) => p !== entry.path)
            : [...prev, entry.path],
        );
        anchorRef.current = entry.path;
        return;
      }
      setSelectedPaths([entry.path]);
      anchorRef.current = entry.path;
    };

    const navigateTo = (target: string) => {
      if (isLocal) {
        loadLocalDir(target);
      } else if (remoteHostId) {
        loadRemoteDir(remoteHostId, target);
      }
    };

    const disabledPane = !isLocal && !remoteHostId;

    return (
      <div
        ref={isLocal ? localPaneRef : remotePaneRef}
        onDragOver={(e) => {
          const payload = dragPayloadRef.current;
          if (!payload || payload.side === side || disabledPane) {
            return;
          }
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          if (dropTargetSide !== side) setDropTargetSide(side);
        }}
        onDragLeave={(e) => {
          if (
            dropTargetSide === side &&
            !e.currentTarget.contains(e.relatedTarget as Node | null)
          ) {
            setDropTargetSide(null);
            setDropTargetFolderPath(null);
          }
        }}
        onDrop={(e) => {
          const payload = dragPayloadRef.current;
          setDropTargetSide(null);
          setDropTargetFolderPath(null);
          if (!payload || payload.side === side || disabledPane) {
            return;
          }
          e.preventDefault();
          dragPayloadRef.current = null;
          handleTransfer(
            isLocal ? "download" : "upload",
            payload.entries,
          );
        }}
        className={`relative surface-card card-accent-top ${
          isLocal ? "card-accent-emerald" : "card-accent-indigo"
        } flex flex-col min-w-0 min-h-0 flex-1 rounded-2xl transition-colors ${
          isDropHighlighted
            ? "border-primary ring-2 ring-primary/40"
            : ""
        }`}
      >
        {isDropHighlighted && !dropTargetFolderPath && (
          <div className="pointer-events-none absolute inset-0 z-30 bg-primary/10 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="px-5 py-3 rounded-2xl border-2 border-dashed border-primary bg-card/95 shadow-xl text-sm font-semibold text-primary flex items-center gap-2">
              {isLocal ? (
                <ArrowLeft className="w-4 h-4" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
              <span>
                {isLocal ? t.sftpDropToDownload : t.sftpDropToUpload}
              </span>
            </div>
          </div>
        )}
        {/* Pane Header */}
        <div className="h-12 px-3.5 border-b border-border/70 bg-header/55 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 rounded-xl bg-secondary border border-border/70 shrink-0">
              {isLocal ? (
                <Laptop className="w-4 h-4 text-emerald-400" />
              ) : (
                <Server className="w-4 h-4 text-primary" />
              )}
            </span>
            {isLocal ? (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="hl-token-success px-1.5 py-0.2 rounded font-mono text-[9px] font-bold uppercase tracking-wider shrink-0">
                    Local
                  </span>
                  <span className="text-xs font-semibold text-foreground truncate">
                    {t.sftpLocalTitle}
                  </span>
                </div>
                <div className="text-[10px] text-muted-foreground font-mono truncate">
                  {cwd || "~"}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="hl-token-purple px-1.5 py-0.2 rounded font-mono text-[9px] font-bold uppercase tracking-wider shrink-0">
                  Remote
                </span>
                <div className="w-56 min-w-0">
                  <SelectField
                    value={remoteHostId}
                    onChange={(val) => {
                      setRemoteHostId(val);
                      onSelectRemoteHost?.(val);
                    }}
                    placeholder={t.sftpSelectRemoteHost}
                    options={hosts.map((h) => ({
                      value: h.id,
                      label: `${h.alias || h.hostname} (${h.user}@${h.hostname})`,
                    }))}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Primary Transfer Action */}
          <div className="flex items-center gap-1.5">
            {isLocal ? (
              <button
                type="button"
                disabled={selectedEntries.length === 0 || !remoteHostId}
                onClick={() => handleTransfer("upload")}
                title={t.sftpUpload}
                className="h-8 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 hover:opacity-95 cursor-pointer transition-all"
              >
                <span>
                  {t.sftpUpload}
                  {selectedEntries.length > 1
                    ? ` (${selectedEntries.length})`
                    : ""}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={selectedEntries.length === 0 || !remoteHostId}
                onClick={() => handleTransfer("download")}
                title={t.sftpDownload}
                className="h-8 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 hover:opacity-95 cursor-pointer transition-all"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>
                  {t.sftpDownload}
                  {selectedEntries.length > 1
                    ? ` (${selectedEntries.length})`
                    : ""}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation & Interactive Breadcrumb Path Bar */}
        <div className="px-3 py-2 border-b border-border/60 bg-background/40 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={disabledPane || loading}
            onClick={() => navigateTo(parentPosixPath(cwd || "/"))}
            title="Parent Directory (..)"
            className="p-1.5 rounded-lg bg-secondary/70 hover:bg-accent text-muted-foreground hover:text-foreground border border-border/60 disabled:opacity-40 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={disabledPane || loading}
            onClick={() => navigateTo("~")}
            title="Home Directory (~)"
            className="p-1.5 rounded-lg bg-secondary/70 hover:bg-accent text-muted-foreground hover:text-foreground border border-border/60 disabled:opacity-40 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
          </button>

          {isEditingPath || disabledPane ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setEditingPathSide(null);
                navigateTo(pathInput.trim() || "/");
              }}
              className="flex-1 min-w-0"
            >
              <input
                type="text"
                autoFocus={isEditingPath}
                disabled={disabledPane}
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                onBlur={() => setEditingPathSide(null)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setPathInput(cwd);
                    setEditingPathSide(null);
                  }
                }}
                placeholder="/path/to/directory"
                className="w-full h-7 px-2.5 rounded-lg bg-secondary/70 border border-primary text-xs font-mono text-foreground focus:outline-none"
              />
            </form>
          ) : (
            <div
              onClick={() => {
                setPathInput(cwd || "/");
                setEditingPathSide(side);
              }}
              className="flex-1 min-w-0 h-7 px-1.5 rounded-lg bg-secondary/70 border border-border/70 hover:border-muted-foreground/45 flex items-center gap-0.5 overflow-x-auto cursor-text transition-colors"
            >
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={crumb.path}>
                    {idx > 0 && (
                      <ChevronRight className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigateTo(crumb.path);
                      }}
                      className={`px-1.5 py-0.5 rounded text-xs font-mono truncate max-w-[140px] cursor-pointer transition-colors ${
                        isLast
                          ? "text-foreground font-semibold hover:bg-accent"
                          : "text-muted-foreground hover:text-foreground hover:bg-accent"
                      }`}
                    >
                      {crumb.label}
                    </button>
                  </React.Fragment>
                );
              })}
              <span className="ml-auto pl-1 pr-0.5 text-muted-foreground/50 hover:text-foreground shrink-0">
                <Pencil className="w-2.5 h-2.5" />
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={disabledPane || loading}
            onClick={() => refreshSide(side)}
            title="Refresh Directory"
            className="p-1.5 rounded-lg bg-secondary/70 hover:bg-accent text-muted-foreground hover:text-foreground border border-border/60 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? "animate-spin text-primary" : ""}`}
            />
          </button>
        </div>

        {/* Search & Action Toolbar */}
        <div className="px-3 py-2 border-b border-border/60 bg-card/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 flex-1 min-w-[140px]">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                disabled={disabledPane}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.sftpFilterPlaceholder}
                className="w-full h-7 pl-8 pr-2.5 rounded-lg bg-secondary/60 border border-border/60 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
              />
            </div>
            <button
              type="button"
              disabled={disabledPane}
              onClick={() => setShowHidden((v) => !v)}
              title={showHidden ? "Hide dotfiles" : "Show dotfiles (.*)"}
              className={`h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                showHidden
                  ? "bg-primary/15 text-primary border-primary/40"
                  : "bg-secondary/60 text-muted-foreground border-border/60 hover:text-foreground"
              }`}
            >
              {showHidden ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              <span>.*</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={disabledPane || !cwd}
              onClick={() =>
                setMkdirModal({
                  side,
                  baseDir: cwd,
                  name: "",
                })
              }
              title="New Folder"
              className="h-7 px-2 rounded-lg bg-secondary/70 hover:bg-accent text-xs text-foreground border border-border/60 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden 2xl:inline">Folder</span>
            </button>

            <button
              type="button"
              disabled={disabledPane || !cwd}
              onClick={() => handleCreateNewFile(side)}
              title="New Text File"
              className="h-7 px-2 rounded-lg bg-secondary/70 hover:bg-accent text-xs text-foreground border border-border/60 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <FilePlus className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden 2xl:inline">File</span>
            </button>

            <button
              type="button"
              disabled={!selectedEntry || selectedEntry.kind === "dir"}
              onClick={() =>
                selectedEntry && handleOpenTextEditor(side, selectedEntry)
              }
              title="Edit Text File"
              className="h-7 px-2 rounded-lg bg-secondary/70 hover:bg-accent text-xs text-foreground border border-border/60 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-sky-400" />
            </button>

            <button
              type="button"
              disabled={!selectedEntry}
              onClick={() =>
                selectedEntry &&
                setRenameModal({
                  side,
                  entry: selectedEntry,
                  newName: selectedEntry.name,
                })
              }
              title="Rename"
              className="h-7 px-2 rounded-lg bg-secondary/70 hover:bg-accent text-xs text-foreground border border-border/60 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <Type className="w-3.5 h-3.5 text-violet-400" />
            </button>

            <button
              type="button"
              disabled={selectedEntries.length === 0}
              onClick={() => {
                if (selectedEntries.length === 0) return;
                const first = selectedEntries[0];
                setChmodModal({
                  side,
                  entries: selectedEntries,
                  octal: first.modeOctal,
                  bits: octalToBits(first.modeOctal),
                });
              }}
              title="chmod"
              className="h-7 px-2 rounded-lg bg-secondary/70 hover:bg-accent text-xs text-foreground border border-border/60 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-warning" />
            </button>

            <button
              type="button"
              disabled={selectedEntries.length === 0}
              onClick={() =>
                selectedEntries.length > 0 &&
                setDeleteModal({
                  side,
                  entries: selectedEntries,
                })
              }
              title="Delete"
              className="h-7 px-2 rounded-lg bg-secondary/70 hover:bg-rose-500/20 text-muted-foreground hover:text-rose-400 border border-border/60 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Error Alert inside Pane */}
        {error && (
          <div className="mx-3 mt-2 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs flex items-center justify-between gap-2">
            <span className="truncate">{error}</span>
            <button
              type="button"
              onClick={() =>
                isLocal ? setLocalError(null) : setRemoteError(null)
              }
              className="p-0.5 rounded hover:bg-rose-500/20 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* File Table Region (Follows modern-web-guidance responsive-table) */}
        <div
          tabIndex={0}
          role="region"
          aria-label={
            isLocal ? "Local directory files" : "Remote directory files"
          }
          onKeyDown={(e) => {
            if (disabledPane) return;
            const target = e.target as HTMLElement;
            if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") {
              return;
            }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
              e.preventDefault();
              setSelectedPaths(entries.map((x) => x.path));
            } else if (e.key === "Escape") {
              setSelectedPaths([]);
            } else if (e.key === "Backspace" && cwd && cwd !== "/") {
              e.preventDefault();
              navigateTo(parentPosixPath(cwd));
            }
          }}
          className="flex-1 overflow-auto min-h-0 @container focus:outline-none"
        >
          {disabledPane ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center text-muted-foreground text-xs gap-2">
              <Server className="w-8 h-8 text-muted-foreground/50" />
              <div>{t.sftpNoHostSelected}</div>
              <div className="text-[11px] text-muted-foreground/75">
                {t.sftpNoHostSelectedDesc}
              </div>
            </div>
          ) : (
            <table className="w-full text-left border-separate border-spacing-0 text-xs">
              <thead className="sticky top-0 z-10 bg-header/95 backdrop-blur-xs text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th
                    scope="col"
                    className="py-2 pl-3 pr-1 border-b border-border/70 w-8"
                  >
                    <input
                      type="checkbox"
                      ref={(el) => {
                        if (el) el.indeterminate = someVisibleSelected;
                      }}
                      aria-label="Select all visible items"
                      checked={allVisibleSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedPaths(entries.map((x) => x.path));
                        } else {
                          setSelectedPaths([]);
                        }
                      }}
                      className="rounded border-border cursor-pointer align-middle"
                    />
                  </th>
                  <th
                    scope="col"
                    onClick={() => toggleSort("name")}
                    className="py-2 pl-2 pr-2 font-semibold border-b border-border/70 cursor-pointer select-none hover:text-foreground transition-colors"
                  >
                    {t.sftpColName}{renderSortIcon("name")}
                  </th>
                  <th
                    scope="col"
                    onClick={() => toggleSort("size")}
                    className="py-2 px-2 font-semibold border-b border-border/70 text-right w-24 cursor-pointer select-none hover:text-foreground transition-colors"
                  >
                    {t.sftpColSize}{renderSortIcon("size")}
                  </th>
                  <th
                    scope="col"
                    className="py-2 px-2 font-semibold border-b border-border/70 w-28 hidden @md:table-cell"
                  >
                    {t.sftpColPerms}
                  </th>
                  <th
                    scope="col"
                    onClick={() => toggleSort("modified")}
                    className="py-2 pl-2 pr-3.5 font-semibold border-b border-border/70 text-right w-32 hidden @lg:table-cell cursor-pointer select-none hover:text-foreground transition-colors"
                  >
                    {t.sftpColModified}{renderSortIcon("modified")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {cwd && cwd !== "/" && (
                  <tr
                    onDoubleClick={() => navigateTo(parentPosixPath(cwd))}
                    className="hover:bg-accent/50 cursor-pointer text-muted-foreground transition-colors"
                  >
                    <td className="py-2 pl-3 pr-1" />
                    <th
                      scope="row"
                      className="py-2 pl-2 pr-2 font-medium"
                    >
                      <div className="flex items-center gap-2">
                        <FolderOpen className="w-4 h-4 text-amber-500/85 shrink-0" />
                        <span className="font-mono">..</span>
                      </div>
                    </th>
                    <td className="py-2 px-2 text-right font-mono">—</td>
                    <td className="py-2 px-2 font-mono hidden @md:table-cell">
                      —
                    </td>
                    <td className="py-2 pl-2 pr-3.5 text-right hidden @lg:table-cell">
                      {t.sftpParentLabel}
                    </td>
                  </tr>
                )}

                {entries.length === 0 && !loading ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-muted-foreground text-xs italic"
                    >
                      {t.sftpDirEmpty}
                    </td>
                  </tr>
                ) : (
                  entries.map((entry) => {
                    const isSelected = selectedPaths.includes(entry.path);
                    const isFolderDropTarget =
                      entry.kind === "dir" && dropTargetFolderPath === entry.path;
                    return (
                      <tr
                        key={entry.path}
                        draggable
                        data-sftp-drop-dir={entry.kind === "dir" ? entry.path : undefined}
                        data-sftp-drop-side={entry.kind === "dir" ? side : undefined}
                        onDragStart={(e) => {
                          const dragEntries =
                            isSelected && selectedEntries.length > 0
                              ? selectedEntries
                              : [entry];
                          dragPayloadRef.current = {
                            side,
                            entries: dragEntries,
                          };
                          e.dataTransfer.effectAllowed = "copy";
                          e.dataTransfer.setData(
                            "text/plain",
                            dragEntries.map((x) => x.name).join(", "),
                          );
                        }}
                        onDragOver={(e) => {
                          const payload = dragPayloadRef.current;
                          if (
                            entry.kind !== "dir" ||
                            !payload ||
                            payload.side === side ||
                            disabledPane
                          ) {
                            return;
                          }
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = "copy";
                          setDropTargetSide(side);
                          setDropTargetFolderPath(entry.path);
                        }}
                        onDragLeave={(e) => {
                          if (
                            isFolderDropTarget &&
                            !e.currentTarget.contains(e.relatedTarget as Node | null)
                          ) {
                            setDropTargetFolderPath(null);
                          }
                        }}
                        onDrop={(e) => {
                          const payload = dragPayloadRef.current;
                          if (
                            entry.kind !== "dir" ||
                            !payload ||
                            payload.side === side ||
                            disabledPane
                          ) {
                            return;
                          }
                          e.preventDefault();
                          e.stopPropagation();
                          dragPayloadRef.current = null;
                          setDropTargetSide(null);
                          setDropTargetFolderPath(null);
                          handleTransfer(
                            isLocal ? "download" : "upload",
                            payload.entries,
                            entry.path,
                          );
                        }}
                        onDragEnd={() => {
                          dragPayloadRef.current = null;
                          setDropTargetSide(null);
                          setDropTargetFolderPath(null);
                        }}
                        onClick={(e) => handleRowSelect(entry, e)}
                        onDoubleClick={() => {
                          if (entry.kind === "dir") {
                            navigateTo(entry.path);
                          } else {
                            handleOpenTextEditor(side, entry);
                          }
                        }}
                        className={`group cursor-pointer transition-colors ${
                          isFolderDropTarget
                            ? "bg-primary/20 ring-1 ring-inset ring-primary text-foreground"
                            : isSelected
                              ? "bg-primary/12 text-foreground shadow-[inset_2px_0_0_var(--primary)]"
                              : "hover:bg-accent/55 text-foreground/90"
                        }`}
                      >
                        <td
                          className="py-2 pl-3 pr-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select ${entry.name}`}
                            checked={isSelected}
                            onChange={() => {
                              setSelectedPaths((prev) =>
                                prev.includes(entry.path)
                                  ? prev.filter((p) => p !== entry.path)
                                  : [...prev, entry.path],
                              );
                              anchorRef.current = entry.path;
                            }}
                            className="rounded border-border cursor-pointer align-middle"
                          />
                        </td>
                        <th
                          scope="row"
                          className="py-2 pl-2 pr-2 font-medium max-w-[260px] truncate"
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              {renderEntryIcon(entry)}
                              <span className="truncate" title={entry.name}>
                                {entry.name}
                              </span>
                            </div>

                            {/* Quick Hover Row Action */}
                            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={!remoteHostId}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTransfer(
                                    isLocal ? "upload" : "download",
                                    entry,
                                  );
                                }}
                                title={isLocal ? t.sftpUpload : t.sftpDownload}
                                className="p-1 rounded bg-primary/20 text-primary hover:bg-primary hover:text-primary-foreground cursor-pointer transition-colors"
                              >
                                {isLocal ? (
                                  <ArrowRight className="w-3 h-3" />
                                ) : (
                                  <ArrowLeft className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        </th>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-[11px] text-muted-foreground">
                          {formatFileSize(entry.size, entry.kind)}
                        </td>
                        <td className="py-2 px-2 font-mono tabular-nums text-[11px] text-muted-foreground hidden @md:table-cell">
                          <span title={entry.permissions}>
                            {entry.modeOctal}
                          </span>{" "}
                          <span className="text-[10px] opacity-70">
                            {entry.permissions}
                          </span>
                        </td>
                        <td className="py-2 pl-2 pr-3.5 text-right font-mono tabular-nums text-[11px] text-muted-foreground hidden @lg:table-cell">
                          {formatModifiedDate(entry.modified)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Pane Footer Status */}
        <div className="h-8 px-3.5 border-t border-border/60 bg-header/40 flex items-center justify-between gap-2 text-[11px] text-muted-foreground shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono tabular-nums">
              {entries.length} item{entries.length === 1 ? "" : "s"}
            </span>
            {selectedEntries.length > 0 && (
              <>
                <span className="text-primary font-medium">
                  · {t.sftpSelectedCount(selectedEntries.length)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPaths([])}
                  className="px-1.5 py-0.5 rounded bg-secondary hover:bg-accent text-[10px] font-medium text-foreground cursor-pointer transition-colors"
                >
                  {t.sftpClearSelection}
                </button>
              </>
            )}
          </div>
          {selectedEntry && (
            <span className="font-mono truncate max-w-[55%]">
              {selectedEntry.name} ({selectedEntry.permissions})
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden gap-3">
      {/* Fast Sync & Chunk Streaming Control Bar */}
      <div className="surface-card px-3.5 py-2 rounded-2xl flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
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
          <button
            type="button"
            onClick={() => setFastSyncEnabled((v) => !v)}
            className={`px-2.5 py-1 rounded-xl text-xs font-mono font-semibold inline-flex items-center gap-1.5 border transition-all cursor-pointer ${
              fastSyncEnabled
                ? "hl-token-success shadow-2xs"
                : "hl-token-info"
            }`}
          >
            <Zap
              className={`w-3.5 h-3.5 ${
                fastSyncEnabled ? "text-emerald-400" : "text-sky-400"
              }`}
            />
            <span>
              {fastSyncEnabled ? t.sftpFastSyncTag : t.sftpChunkStreamTag}
            </span>
          </button>
          <span className="text-xs text-muted-foreground truncate">
            {fastSyncEnabled
              ? t.sftpFastSyncActiveDesc
              : t.sftpChunkStreamActiveDesc}
          </span>
        </div>

        {lastTransferResult && (
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`px-2 py-0.5 rounded-lg font-mono text-[10px] font-semibold inline-flex items-center gap-1 border ${
                lastTransferResult.mode === "fast_sync"
                  ? "bg-success/15 text-success border-success/35"
                  : "bg-primary/15 text-primary border-primary/35"
              }`}
            >
              {lastTransferResult.mode === "fast_sync"
                ? t.sftpFastSyncTag
                : t.sftpChunkStreamTag}
              {lastTransferResult.modeDetail
                ? ` • ${lastTransferResult.modeDetail}`
                : ""}
            </span>
          </div>
        )}
      </div>

      {/* Action Status Banner */}
      {statusMessage && (
        <div
          className={`px-4 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 shrink-0 ${
            statusMessage.type === "error"
              ? "bg-danger/12 border-danger/35 text-danger"
              : "bg-success/12 border-success/35 text-success"
          }`}
        >
          <div className="flex items-center gap-2 truncate">
            {statusMessage.type === "success" ? (
              <Check className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <File className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate font-medium">{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="p-0.5 rounded hover:bg-accent cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Dual-Pane Container */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {renderPane("local")}
        {renderPane("remote")}
      </div>

      {/* Collapsible Transfer Queue Drawer */}
      {transferQueue.length > 0 && (
        <div className="surface-card card-accent-top card-accent-cyan rounded-2xl shrink-0">
          <div
            onClick={() => setQueueExpanded((v) => !v)}
            className="h-10 px-4 bg-header/65 border-b border-border/60 flex items-center justify-between gap-3 cursor-pointer select-none"
          >
            <div className="flex items-center gap-2.5 min-w-0 text-xs">
              {queueExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              )}
              <span className="font-mono font-bold uppercase tracking-wider text-[11px] text-foreground truncate">
                {t.sftpQueueTitle}{" "}
                <span className="tabular-nums text-muted-foreground">
                  ({queueSummary.total})
                </span>
              </span>
              {queueSummary.running > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30 text-[10px] font-semibold inline-flex items-center gap-1">
                  <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                  {queueSummary.running} {t.sftpQueueRunning}
                </span>
              )}
              {queueSummary.queued > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-secondary text-muted-foreground text-[10px] font-medium">
                  {queueSummary.queued} {t.sftpQueueQueued}
                </span>
              )}
              {queueSummary.completed > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-success/15 text-success text-[10px] font-medium">
                  {queueSummary.completed} {t.sftpQueueCompleted}
                </span>
              )}
              {(queueSummary.failed > 0 || queueSummary.cancelled > 0) && (
                <span className="px-2 py-0.5 rounded-full bg-danger/15 text-danger text-[10px] font-medium">
                  {queueSummary.failed + queueSummary.cancelled} {t.sftpQueueFailed}
                </span>
              )}
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-2 shrink-0 text-[11px]"
            >
              {queueSummary.running > 0 && (
                <span className="font-mono text-muted-foreground tabular-nums hidden sm:inline">
                  {formatFileSize(queueSummary.activeSpeedBytesPerSec, "file")}/s ·{" "}
                  {queueSummary.overallPercent}%
                </span>
              )}
              {(queueSummary.failed > 0 || queueSummary.cancelled > 0) && (
                <button
                  type="button"
                  onClick={() => setTransferQueue((prev) => retryAllFailed(prev))}
                  className="px-2 py-1 rounded-lg bg-warning/15 text-warning border border-warning/35 hover:bg-warning/25 font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t.sftpQueueRetryFailed}</span>
                </button>
              )}
              {(queueSummary.completed > 0 ||
                queueSummary.failed > 0 ||
                queueSummary.cancelled > 0) && (
                <button
                  type="button"
                  onClick={() =>
                    setTransferQueue((prev) => clearFinishedTransfers(prev))
                  }
                  className="px-2 py-1 rounded-lg bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground border border-border/70 font-medium cursor-pointer transition-colors"
                >
                  {t.sftpQueueClearDone}
                </button>
              )}
            </div>
          </div>

          {queueExpanded && (
            <div className="max-h-44 overflow-y-auto divide-y divide-border/50">
              {transferQueue.map((item) => {
                const isActive = item.status === "running";
                const isDone = item.status === "completed";
                const isFail = item.status === "failed" || item.status === "cancelled";
                return (
                  <div
                    key={item.id}
                    className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`p-1 rounded-lg shrink-0 ${
                          isDone
                            ? "bg-success/15 text-success"
                            : isFail
                              ? "bg-danger/15 text-danger"
                              : "bg-primary/15 text-primary"
                        }`}
                      >
                        {item.direction === "upload" ? (
                          <ArrowRight className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowLeft className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium text-foreground truncate">
                            {item.fileName}
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground truncate hidden sm:inline">
                            → {item.targetDir}
                          </span>
                        </div>
                        {isActive && (
                          <div className="mt-1 h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                            <div
                              style={{ width: `${item.percent}%` }}
                              className="h-full bg-primary transition-all duration-150"
                            />
                          </div>
                        )}
                        {item.errorMessage && (
                          <div className="text-[10px] text-danger truncate mt-0.5">
                            {item.errorMessage}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums">
                      {isActive && (
                        <span className="text-muted-foreground">
                          {formatFileSize(item.speedBytesPerSec, "file")}/s · {item.percent}%
                        </span>
                      )}
                      {isDone && (
                        <span className="text-success font-medium">
                          {t.sftpQueueCompleted} · {formatFileSize(item.bytesTransferred, "file")}
                        </span>
                      )}
                      {item.status === "queued" && (
                        <span className="text-muted-foreground">{t.sftpQueueQueued}</span>
                      )}
                      {item.status === "failed" && (
                        <span className="text-danger">{t.sftpQueueFailed}</span>
                      )}
                      {item.status === "cancelled" && (
                        <span className="text-warning">{t.sftpQueueCancelled}</span>
                      )}

                      {(item.status === "queued" || item.status === "running") && (
                        <button
                          type="button"
                          onClick={() => handleCancelQueueItem(item.id)}
                          title={t.sftpQueueCancel}
                          className="p-1 rounded-lg hover:bg-danger/15 text-muted-foreground hover:text-danger cursor-pointer transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isFail && (
                        <button
                          type="button"
                          onClick={() =>
                            setTransferQueue((prev) => retryTransferItem(prev, item.id))
                          }
                          title={t.sftpQueueRetry}
                          className="p-1 rounded-lg hover:bg-primary/15 text-muted-foreground hover:text-primary cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!isActive && item.status !== "queued" && (
                        <button
                          type="button"
                          onClick={() =>
                            setTransferQueue((prev) => removeTransferItem(prev, item.id))
                          }
                          title={t.sftpQueueRemove}
                          className="p-1 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 1. New Folder Modal */}
      {mkdirModal && (
        <div
          onClick={() => setMkdirModal(null)}
          className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ui-modal-content w-full max-w-md rounded-2xl bg-popover border border-border shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t.sftpNewFolderTitle}</h3>
              <button
                type="button"
                onClick={() => setMkdirModal(null)}
                className="p-1 rounded-lg hover:bg-secondary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmMkdir} className="p-5 space-y-4 text-xs">
              <div>
                <label className="ui-label">{t.sftpParentDirLabel}</label>
                <div className="px-3 py-2 rounded-xl bg-secondary/50 border border-border/60 font-mono text-muted-foreground truncate">
                  {mkdirModal.baseDir}
                </div>
              </div>
              <div>
                <label className="ui-label">{t.sftpFolderNameLabel}</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={mkdirModal.name}
                  onChange={(e) =>
                    setMkdirModal({ ...mkdirModal, name: e.target.value })
                  }
                  placeholder="new-folder"
                  className="ui-input"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMkdirModal(null)}
                  className="h-9 px-4 rounded-xl bg-secondary hover:bg-accent cursor-pointer"
                >
                  {t.sftpCancel}
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl bg-primary text-primary-foreground font-semibold cursor-pointer"
                >
                  {t.sftpCreate}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Rename Modal */}
      {renameModal && (
        <div
          onClick={() => setRenameModal(null)}
          className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ui-modal-content w-full max-w-md rounded-2xl bg-popover border border-border shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t.sftpRenameTitle}</h3>
              <button
                type="button"
                onClick={() => setRenameModal(null)}
                className="p-1 rounded-lg hover:bg-secondary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleConfirmRename}
              className="p-5 space-y-4 text-xs"
            >
              <div>
                <label className="ui-label">{t.sftpNewNameLabel}</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={renameModal.newName}
                  onChange={(e) =>
                    setRenameModal({ ...renameModal, newName: e.target.value })
                  }
                  className="ui-input font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRenameModal(null)}
                  className="h-9 px-4 rounded-xl bg-secondary hover:bg-accent cursor-pointer"
                >
                  {t.sftpCancel}
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl bg-primary text-primary-foreground font-semibold cursor-pointer"
                >
                  {t.sftpRename}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Chmod Modal (Single & Bulk) */}
      {chmodModal && (
        <div
          onClick={() => setChmodModal(null)}
          className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ui-modal-content w-full max-w-md rounded-2xl bg-popover border border-border shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-semibold truncate">
                {chmodModal.entries.length === 1
                  ? `${t.sftpChmodOctal} — ${chmodModal.entries[0].name}`
                  : t.sftpBulkChmodTitle.replace("{n}", String(chmodModal.entries.length))}
              </h3>
              <button
                type="button"
                onClick={() => setChmodModal(null)}
                className="p-1 rounded-lg hover:bg-secondary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleConfirmChmod}
              className="p-5 space-y-4 text-xs"
            >
              <div className="grid grid-cols-3 gap-3">
                {(
                  [
                    t.sftpChmodOwner,
                    t.sftpChmodGroup,
                    t.sftpChmodOthers,
                  ] as const
                ).map((groupLabel, gi) => (
                  <div
                    key={gi}
                    className="p-3 rounded-xl bg-secondary/50 border border-border/60 space-y-2"
                  >
                    <div className="font-semibold text-foreground">
                      {groupLabel}
                    </div>
                    {(
                      [
                        t.sftpChmodRead,
                        t.sftpChmodWrite,
                        t.sftpChmodExec,
                      ] as const
                    ).map((permLabel, pi) => {
                      const bitIdx = gi * 3 + pi;
                      return (
                        <label
                          key={pi}
                          className="flex items-center gap-2 text-muted-foreground cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={chmodModal.bits[bitIdx]}
                            onChange={(e) => {
                              const nextBits = [...chmodModal.bits];
                              nextBits[bitIdx] = e.target.checked;
                              setChmodModal({
                                ...chmodModal,
                                bits: nextBits,
                                octal: bitsToOctal(nextBits),
                              });
                            }}
                            className="rounded border-border"
                          />
                          <span>{permLabel}</span>
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div>
                <label className="ui-label">{t.sftpChmodOctal}</label>
                <input
                  type="text"
                  required
                  value={chmodModal.octal}
                  onChange={(e) => {
                    const val = e.target.value;
                    setChmodModal({
                      ...chmodModal,
                      octal: val,
                      bits: octalToBits(val),
                    });
                  }}
                  placeholder="755"
                  className="ui-input font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setChmodModal(null)}
                  className="h-9 px-4 rounded-xl bg-secondary hover:bg-accent cursor-pointer"
                >
                  {t.sftpCancel}
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl bg-primary text-primary-foreground font-semibold cursor-pointer"
                >
                  {t.sftpApply}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Delete Confirmation Modal */}
      {deleteModal && (
        <div
          onClick={() => setDeleteModal(null)}
          className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ui-modal-content w-full max-w-md rounded-2xl bg-popover border border-border shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-semibold text-danger">
                {deleteModal.entries.length === 1
                  ? t.sftpDeleteTitleSingle
                  : t.sftpDeleteTitleMulti.replace(
                      "{n}",
                      String(deleteModal.entries.length),
                    )}
              </h3>
              <button
                type="button"
                onClick={() => setDeleteModal(null)}
                className="p-1 rounded-lg hover:bg-secondary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              {deleteModal.entries.length === 1 ? (
                <p className="text-muted-foreground leading-relaxed">
                  {t.sftpDeleteConfirmSingle}{" "}
                  <strong className="text-foreground font-mono">
                    {deleteModal.entries[0].path}
                  </strong>
                  ?
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="text-muted-foreground">
                    {t.sftpDeleteConfirmMulti.replace(
                      "{n}",
                      String(deleteModal.entries.length),
                    )}
                  </p>
                  <div className="max-h-36 overflow-y-auto p-2.5 rounded-xl bg-secondary/50 border border-border/60 font-mono text-[11px] space-y-0.5">
                    {deleteModal.entries.map((entry) => (
                      <div key={entry.path} className="truncate">
                        {entry.path}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteModal(null)}
                  className="h-9 px-4 rounded-xl bg-secondary hover:bg-accent cursor-pointer"
                >
                  {t.sftpCancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="h-9 px-4 rounded-xl bg-rose-500 text-white font-semibold hover:bg-rose-600 cursor-pointer"
                >
                  {t.sftpDelete}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Syntax-Highlighted Code Editor Modal */}
      {editorModal && (
        <SftpCodeEditorModal
          side={editorModal.side}
          path={editorModal.path}
          fileName={editorModal.fileName}
          isNew={editorModal.isNew}
          initialContent={editorModal.content}
          saving={editorModal.saving}
          language={language}
          onSave={handleSaveEditor}
          onClose={() => setEditorModal(null)}
        />
      )}
    </div>
  );
};
