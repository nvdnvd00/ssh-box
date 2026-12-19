import type { SftpTransferProgress } from "../types.ts";

export type TransferQueueStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export interface TransferQueueItem {
  id: string;
  direction: "upload" | "download";
  fileName: string;
  sourceHostId: string;
  sourcePath: string;
  targetHostId: string;
  targetDir: string;
  preferFastSync: boolean;
  status: TransferQueueStatus;
  bytesTransferred: number;
  totalBytes: number;
  speedBytesPerSec: number;
  percent: number;
  mode?: SftpTransferProgress["mode"];
  modeDetail?: string;
  errorMessage?: string;
  createdAt: number;
}

export interface TransferQueueSummary {
  total: number;
  queued: number;
  running: number;
  completed: number;
  failed: number;
  cancelled: number;
  activeSpeedBytesPerSec: number;
  overallPercent: number;
}

export interface CreateTransferInput {
  id?: string;
  direction: "upload" | "download";
  fileName: string;
  sourceHostId: string;
  sourcePath: string;
  targetHostId: string;
  targetDir: string;
  preferFastSync: boolean;
  createdAt?: number;
}

let seq = 0;

export function createTransferQueueItem(
  input: CreateTransferInput,
): TransferQueueItem {
  seq += 1;
  return {
    id: input.id ?? `tx-${Date.now()}-${seq}`,
    direction: input.direction,
    fileName: input.fileName,
    sourceHostId: input.sourceHostId,
    sourcePath: input.sourcePath,
    targetHostId: input.targetHostId,
    targetDir: input.targetDir,
    preferFastSync: input.preferFastSync,
    status: "queued",
    bytesTransferred: 0,
    totalBytes: 0,
    speedBytesPerSec: 0,
    percent: 0,
    createdAt: input.createdAt ?? Date.now(),
  };
}

export function enqueueTransfers(
  queue: TransferQueueItem[],
  items: TransferQueueItem[],
): TransferQueueItem[] {
  if (items.length === 0) return queue;
  return [...queue, ...items];
}

export function updateTransferProgress(
  queue: TransferQueueItem[],
  id: string,
  progress: SftpTransferProgress,
): TransferQueueItem[] {
  return queue.map((item) => {
    if (item.id !== id) return item;
    if (item.status === "cancelled") return item;
    return {
      ...item,
      status:
        progress.status === "cancelled"
          ? "cancelled"
          : progress.status === "failed"
            ? "failed"
            : progress.status === "completed"
              ? "completed"
              : "running",
      bytesTransferred: progress.bytesTransferred,
      totalBytes: progress.totalBytes,
      speedBytesPerSec: progress.speedBytesPerSec,
      percent: progress.percent,
      mode: progress.mode,
      modeDetail: progress.modeDetail,
      errorMessage: progress.errorMessage ?? item.errorMessage,
    };
  });
}

export function markTransferRunning(
  queue: TransferQueueItem[],
  id: string,
): TransferQueueItem[] {
  return queue.map((item) =>
    item.id === id ? { ...item, status: "running", errorMessage: undefined } : item,
  );
}

export function markTransferCompleted(
  queue: TransferQueueItem[],
  id: string,
  bytesTransferred: number,
  speedBytesPerSec: number,
  mode?: SftpTransferProgress["mode"],
  modeDetail?: string,
): TransferQueueItem[] {
  return queue.map((item) =>
    item.id === id
      ? {
          ...item,
          status: "completed",
          bytesTransferred,
          totalBytes: Math.max(item.totalBytes, bytesTransferred),
          speedBytesPerSec,
          percent: 100,
          mode: mode ?? item.mode,
          modeDetail: modeDetail ?? item.modeDetail,
          errorMessage: undefined,
        }
      : item,
  );
}

export function markTransferFailed(
  queue: TransferQueueItem[],
  id: string,
  errorMessage: string,
): TransferQueueItem[] {
  return queue.map((item) =>
    item.id === id && item.status !== "cancelled"
      ? {
          ...item,
          status: "failed",
          speedBytesPerSec: 0,
          errorMessage,
        }
      : item,
  );
}

export function markTransferCancelled(
  queue: TransferQueueItem[],
  id: string,
): TransferQueueItem[] {
  return queue.map((item) =>
    item.id === id && (item.status === "queued" || item.status === "running")
      ? {
          ...item,
          status: "cancelled",
          speedBytesPerSec: 0,
        }
      : item,
  );
}

export function retryTransferItem(
  queue: TransferQueueItem[],
  id: string,
): TransferQueueItem[] {
  return queue.map((item) =>
    item.id === id && (item.status === "failed" || item.status === "cancelled")
      ? {
          ...item,
          status: "queued",
          bytesTransferred: 0,
          speedBytesPerSec: 0,
          percent: 0,
          errorMessage: undefined,
        }
      : item,
  );
}

export function retryAllFailed(
  queue: TransferQueueItem[],
): TransferQueueItem[] {
  return queue.map((item) =>
    item.status === "failed" || item.status === "cancelled"
      ? {
          ...item,
          status: "queued",
          bytesTransferred: 0,
          speedBytesPerSec: 0,
          percent: 0,
          errorMessage: undefined,
        }
      : item,
  );
}

export function removeTransferItem(
  queue: TransferQueueItem[],
  id: string,
): TransferQueueItem[] {
  return queue.filter((item) => item.id !== id);
}

export function clearFinishedTransfers(
  queue: TransferQueueItem[],
): TransferQueueItem[] {
  return queue.filter(
    (item) => item.status === "queued" || item.status === "running",
  );
}

export function summarizeTransferQueue(
  queue: TransferQueueItem[],
): TransferQueueSummary {
  let queued = 0;
  let running = 0;
  let completed = 0;
  let failed = 0;
  let cancelled = 0;
  let activeSpeedBytesPerSec = 0;
  let pctSum = 0;

  for (const item of queue) {
    switch (item.status) {
      case "queued":
        queued += 1;
        break;
      case "running":
        running += 1;
        activeSpeedBytesPerSec += item.speedBytesPerSec;
        pctSum += item.percent;
        break;
      case "completed":
        completed += 1;
        pctSum += 100;
        break;
      case "failed":
        failed += 1;
        break;
      case "cancelled":
        cancelled += 1;
        break;
    }
  }

  const total = queue.length;
  const overallPercent = total === 0 ? 0 : Math.round(pctSum / total);

  return {
    total,
    queued,
    running,
    completed,
    failed,
    cancelled,
    activeSpeedBytesPerSec,
    overallPercent,
  };
}
