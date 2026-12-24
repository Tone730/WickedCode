import {
  createConvertedStudentTrainingBackend,
  type ConvertedStudentTrainingBackendOptions,
} from "./student-training-conversion-backend";
import { runStudentTrainingWithInference } from "./student-training-inference";
import type { StudentLlamaServerManager } from "./student-llama-server-manager";
import type { StudentTrainingProgress } from "./student-training-worker";
import type {
  StudentTrainingExample,
  StudentTrainingResult,
  StudentTrainingBackendReadiness,
  StudentBenchmark,
} from "./student-training-pipeline";

export type StudentTrainingDesktopPhase = "idle" | "checking" | "ready" | "training" | "cancelling" | "completed" | "failed" | "closed";
export interface StudentTrainingDesktopStatus {
  phase: StudentTrainingDesktopPhase;
  updatedAt: number;
  readiness?: StudentTrainingBackendReadiness;
  progress?: StudentTrainingProgress;
  result?: StudentTrainingResult;
  error?: string;
}
export interface StudentTrainingDesktopServiceOptions extends Omit<ConvertedStudentTrainingBackendOptions, "trainer"> {
  trainer: ConvertedStudentTrainingBackendOptions["trainer"];
  inference: Pick<StudentLlamaServerManager, "activateAdapter">;
  benchmark: StudentBenchmark;
  minimumExamples?: number;
  maximumExamples?: number;
  minimumQualityScore?: number;
  minimumImprovement?: number;
  maximumMetricRegression?: number;
  now?: () => number;
}
export interface StudentTrainingDesktopService {
  getStatus(): StudentTrainingDesktopStatus;
  /** Accepts only bounded progress events while a training run is active. */
  reportProgress(progress: StudentTrainingProgress): boolean;
  subscribe(listener: (status: StudentTrainingDesktopStatus) => void): () => void;
  checkReadiness(): Promise<StudentTrainingBackendReadiness>;
  start(examples: readonly StudentTrainingExample[], confirmedOptIn: boolean): Promise<StudentTrainingResult>;
  cancel(): Promise<boolean>;
  close(): Promise<void>;
}

/** Coordinates the local PEFT worker, offline GGUF converter, immutable store,
 * held-out promotion gate and managed inference activation. No provisioning,
 * downloads, background training, or raw user-content collection is performed.
 * The caller must obtain affirmative consent before calling start(). */
export function createStudentTrainingDesktopService(options: StudentTrainingDesktopServiceOptions): StudentTrainingDesktopService {
  const now = options.now ?? Date.now;
  const backend = createConvertedStudentTrainingBackend({
    trainer: options.trainer,
    store: options.store,
    expectedBaseModel: options.expectedBaseModel,
    conversionRequestFor: options.conversionRequestFor,
    ...(options.convertAndImport ? { convertAndImport: options.convertAndImport } : {}),
  });
  let status: StudentTrainingDesktopStatus = { phase: "idle", updatedAt: now() };
  let controller: AbortController | undefined;
  let activeRun: Promise<StudentTrainingResult> | undefined;
  let closed = false;
  const listeners = new Set<(status: StudentTrainingDesktopStatus) => void>();
  const snapshot = (): StudentTrainingDesktopStatus => ({ ...status, ...(status.progress ? { progress: { ...status.progress } } : {}) });
  let lastProgress: StudentTrainingProgress | undefined;
  const publish = (next: Omit<StudentTrainingDesktopStatus, "updatedAt">) => {
    if (next.phase === "checking" || next.phase === "ready" || next.phase === "idle") lastProgress = undefined;
    status = { ...next, ...(lastProgress ? { progress: { ...lastProgress } } : {}), updatedAt: now() };
    for (const listener of listeners) {
      try { listener(snapshot()); } catch { /* UI observers cannot interrupt training. */ }
    }
  };
  const assertOpen = () => { if (closed) throw new Error("Student training desktop service is closed."); };

  return {
    getStatus() { return snapshot(); },
    reportProgress(progress) {
      assertOpen();
      if (status.phase !== "training" || !progress ||
          !["loading", "training", "evaluating", "saving"].includes(progress.phase) ||
          !Number.isSafeInteger(progress.completedSteps) || progress.completedSteps < 0 || progress.completedSteps > 10_000_000 ||
          !Number.isSafeInteger(progress.totalSteps) || progress.totalSteps < 0 || progress.totalSteps > 10_000_000 ||
          (progress.totalSteps > 0 && progress.completedSteps > progress.totalSteps) ||
          typeof progress.message !== "string" || !progress.message.trim() || progress.message.length > 160 ||
          /[\u0000-\u001f\u007f]/.test(progress.message) ||
          /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(progress.message) ||
          /\b(?:api[_-]?key|password|token|secret)\s*[:=]/i.test(progress.message) ||
          /(?:[A-Z]:\\Users\\|\/Users\/)[^\\/\s]+/i.test(progress.message)) return false;
      lastProgress = { ...progress, message: progress.message.trim() };
      status = { ...status, progress: { ...lastProgress }, updatedAt: now() };
      for (const listener of listeners) {
        try { listener(snapshot()); } catch { /* UI observers cannot interrupt training. */ }
      }
      return true;
    },
    subscribe(listener) {
      listeners.add(listener);
      try { listener(snapshot()); } catch { /* A subscriber cannot interrupt service registration. */ }
      return () => listeners.delete(listener);
    },
    async checkReadiness() {
      assertOpen();
      if (activeRun) throw new Error("Cannot check readiness while student training is active.");
      const probe = new AbortController();
      publish({ phase: "checking" });
      try {
        const readiness = await backend.checkReadiness(probe.signal);
        publish({ phase: readiness.ready ? "ready" : "idle", readiness });
        return readiness;
      } catch (error) {
        publish({ phase: "failed", error: String(error).slice(0, 500) });
        throw error;
      }
    },
    async start(examples, confirmedOptIn) {
      assertOpen();
      if (confirmedOptIn !== true) throw new Error("Student training requires explicit user confirmation.");
      if (activeRun) throw new Error("Student training is already running.");
      if (!Array.isArray(examples)) throw new TypeError("Student training examples must be an array.");
      const runController = new AbortController();
      controller = runController;
      lastProgress = undefined;
      publish({ phase: "training" });
      const run = runStudentTrainingWithInference({
        enabled: true,
        examples,
        backend,
        benchmark: options.benchmark,
        adapters: options.store,
        expectedBaseModel: options.expectedBaseModel,
        minimumExamples: options.minimumExamples,
        maximumExamples: options.maximumExamples,
        minimumQualityScore: options.minimumQualityScore,
        minimumImprovement: options.minimumImprovement,
        maximumMetricRegression: options.maximumMetricRegression,
        now,
      }, options.inference, runController.signal)
        .then((result) => { publish({ phase: "completed", result }); return result; })
        .catch((error) => {
          publish(runController.signal.aborted
            ? { phase: "completed", error: "Training cancelled by user." }
            : { phase: "failed", error: String(error).slice(0, 500) });
          throw error;
        })
        .finally(() => { if (controller === runController) controller = undefined; activeRun = undefined; });
      activeRun = run;
      return run;
    },
    async cancel() {
      if (!controller || !activeRun) return false;
      publish({ phase: "cancelling" });
      controller.abort();
      try { await activeRun; } catch { /* Worker shutdown is awaited before returning. */ }
      return true;
    },
    async close() {
      if (closed) return;
      if (controller && activeRun) {
        controller.abort();
        try { await activeRun; } catch { /* Wait for worker cleanup before closing. */ }
      }
      closed = true;
      publish({ phase: "closed" });
      listeners.clear();
    },
  };
}
