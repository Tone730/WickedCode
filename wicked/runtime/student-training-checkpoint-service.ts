import {
  downloadTrainingCheckpoint,
  type InstalledTrainingCheckpoint,
  type TrainingCheckpointDownloadOptions,
  type TrainingCheckpointProgress,
} from "./training-checkpoint-downloader";

export type StudentCheckpointDownloadPhase =
  | "idle" | "downloading" | "cancelling" | "completed" | "cancelled" | "failed" | "closed";

export interface StudentCheckpointDownloadStatus {
  phase: StudentCheckpointDownloadPhase;
  updatedAt: number;
  progress?: TrainingCheckpointProgress;
  result?: InstalledTrainingCheckpoint;
  error?: string;
}

export interface StudentCheckpointDownloadServiceOptions {
  storageDirectory: string;
  download?: typeof downloadTrainingCheckpoint;
  now?: () => number;
}

export interface StudentCheckpointDownloadService {
  getStatus(): StudentCheckpointDownloadStatus;
  subscribe(listener: (status: StudentCheckpointDownloadStatus) => void): () => void;
  start(checkpointId: string): Promise<InstalledTrainingCheckpoint>;
  cancel(): Promise<boolean>;
  close(): Promise<void>;
}

function validProgress(value: TrainingCheckpointProgress, checkpointId: string): boolean {
  return value.checkpointId === checkpointId &&
    typeof value.file === "string" && value.file.length <= 512 &&
    !Array.from(value.file).some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    }) &&
    Number.isSafeInteger(value.filesCompleted) && value.filesCompleted >= 0 &&
    Number.isSafeInteger(value.filesTotal) && value.filesTotal > 0 &&
    value.filesCompleted <= value.filesTotal &&
    Number.isSafeInteger(value.bytesReceived) && value.bytesReceived >= 0 &&
    Number.isSafeInteger(value.totalBytes) && value.totalBytes > 0 &&
    value.bytesReceived <= value.totalBytes &&
    Number.isFinite(value.progress) && value.progress >= 0 && value.progress <= 100;
}

/** Serializes one explicit, cancellable checkpoint download for the desktop host. */
export function createStudentCheckpointDownloadService(
  options: StudentCheckpointDownloadServiceOptions,
): StudentCheckpointDownloadService {
  const download = options.download ?? downloadTrainingCheckpoint;
  const now = options.now ?? Date.now;
  const listeners = new Set<(status: StudentCheckpointDownloadStatus) => void>();
  let status: StudentCheckpointDownloadStatus = { phase: "idle", updatedAt: now() };
  let controller: AbortController | undefined;
  let activeRun: Promise<InstalledTrainingCheckpoint> | undefined;
  let closed = false;

  const snapshot = (): StudentCheckpointDownloadStatus => ({
    ...status,
    ...(status.progress ? { progress: { ...status.progress } } : {}),
    ...(status.result ? { result: { ...status.result, manifest: status.result.manifest.map((item) => ({ ...item })) } } : {}),
  });
  const publish = (next: Omit<StudentCheckpointDownloadStatus, "updatedAt">) => {
    status = { ...next, updatedAt: now() };
    for (const listener of listeners) {
      try { listener(snapshot()); } catch { /* observers cannot interrupt download lifecycle */ }
    }
  };

  const start = async (checkpointId: string): Promise<InstalledTrainingCheckpoint> => {
    if (closed) throw new Error("Student checkpoint download service is closed.");
    if (activeRun) throw new Error("A student checkpoint download is already active.");
    if (typeof checkpointId !== "string" || !/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(checkpointId)) {
      throw new Error("Invalid student checkpoint ID.");
    }
    const abort = new AbortController();
    controller = abort;
    publish({ phase: "downloading" });
    const run = download({
      checkpointId,
      storageDirectory: options.storageDirectory,
      signal: abort.signal,
      onProgress: (progress) => {
        if (closed || abort.signal.aborted || !validProgress(progress, checkpointId)) return;
        publish({ phase: "downloading", progress: { ...progress } });
      },
    } satisfies TrainingCheckpointDownloadOptions).then((result) => {
      if (abort.signal.aborted || closed) throw new DOMException("Student checkpoint download cancelled.", "AbortError");
      publish({ phase: "completed", result, ...(status.progress ? { progress: status.progress } : {}) });
      return result;
    }).catch((error: unknown) => {
      if (abort.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
        publish({ phase: closed ? "closed" : "cancelled" });
      } else {
        publish({ phase: "failed", error: (error instanceof Error ? error.message : String(error)).slice(0, 500) });
      }
      throw error;
    }).finally(() => {
      if (activeRun === run) activeRun = undefined;
      if (controller === abort) controller = undefined;
    });
    activeRun = run;
    return run;
  };

  const cancel = async (): Promise<boolean> => {
    if (!activeRun || !controller || controller.signal.aborted) return false;
    publish({ phase: "cancelling", ...(status.progress ? { progress: status.progress } : {}) });
    controller.abort();
    await activeRun.catch(() => undefined);
    return true;
  };

  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    if (controller && activeRun) {
      controller.abort();
      await activeRun.catch(() => undefined);
    }
    publish({ phase: "closed" });
    listeners.clear();
  };

  return {
    getStatus: snapshot,
    subscribe(listener) {
      if (closed) throw new Error("Student checkpoint download service is closed.");
      listeners.add(listener);
      try { listener(snapshot()); } catch { /* observer errors are isolated */ }
      return () => listeners.delete(listener);
    },
    start,
    cancel,
    close,
  };
}
