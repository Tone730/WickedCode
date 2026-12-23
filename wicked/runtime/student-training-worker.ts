import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { resolve, isAbsolute } from "node:path";
import { terminateManagedProcess } from "./managed-process";
import type {
  StudentAdapter,
  StudentTrainingBackend,
  StudentTrainingBackendReadiness,
  StudentTrainingExample,
} from "./student-training-pipeline";

export interface StudentTrainingWorkerOptions {
  /** Absolute path to a pinned worker executable (for example, a managed Python runtime). */
  executable: string;
  /** Fixed arguments only; never constructed from prompts or dataset content. */
  args?: readonly string[];
  /** Absolute working directory containing the worker entry point and its environment. */
  cwd: string;
  /** Absolute adapter-store root. The worker must only create a new candidate below this root. */
  artifactRoot: string;
  env?: NodeJS.ProcessEnv;
  readinessTimeoutMs?: number;
  trainingTimeoutMs?: number;
  /** Receives bounded, non-sensitive progress events emitted on worker stderr. */
  onProgress?: (progress: StudentTrainingProgress) => void;
  maximumDatasetBytes?: number;
  maximumOutputBytes?: number;
  /** Injectable for deterministic process-protocol tests. */
  launch?: typeof spawn;
}

export interface StudentTrainingProgress {
  phase: "loading" | "training" | "evaluating" | "saving";
  completedSteps: number;
  totalSteps: number;
  message: string;
}

interface WorkerEnvelope {
  protocolVersion: 1;
  action: "probe" | "train";
  artifactRoot: string;
  examples?: readonly StudentTrainingExample[];
}

interface ReadinessResponse {
  type: "readiness";
  readiness: StudentTrainingBackendReadiness;
}

interface TrainingResponse {
  type: "trained";
  adapter: StudentAdapter;
}

const DEFAULT_DATASET_BYTES = 8 * 1024 * 1024;
const DEFAULT_OUTPUT_BYTES = 1024 * 1024;

function requireAbsolutePath(value: string, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.includes("\0") || !isAbsolute(value)) {
    throw new TypeError(`${label} must be a valid absolute path.`);
  }
  return resolve(value);
}

function finiteLimit(value: number | undefined, fallback: number, label: string): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result <= 0 || result > 24 * 60 * 60 * 1000) {
    throw new RangeError(`${label} must be a positive safe integer no greater than 24 hours.`);
  }
  return result;
}

function workerEnvironment(overrides: NodeJS.ProcessEnv | undefined): NodeJS.ProcessEnv {
  const allowedInherited = /^(path|systemroot|windir|temp|tmp|home|userprofile|appdata|localappdata|programdata|lang|lc_all)$/i;
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (allowedInherited.test(key) && value !== undefined) result[key] = value;
  }
  for (const [key, value] of Object.entries(overrides ?? {})) {
    if (/(token|secret|password|credential|authorization|api[_-]?key)/i.test(key)) {
      throw new TypeError(`Sensitive environment variable ${key} cannot be forwarded to the training worker.`);
    }
    if (value !== undefined) result[key] = value;
  }
  return result;
}

const PROGRESS_PREFIX = "WICKED_TRAINING_PROGRESS:";
const MAX_PROGRESS_LINE_BYTES = 4096;

function parseProgressLine(line: string): StudentTrainingProgress | undefined {
  if (!line.startsWith(PROGRESS_PREFIX) || Buffer.byteLength(line, "utf8") > MAX_PROGRESS_LINE_BYTES) return undefined;
  let value: unknown;
  try { value = JSON.parse(line.slice(PROGRESS_PREFIX.length)); } catch { return undefined; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const phase = record.phase;
  const completedSteps = record.completedSteps;
  const totalSteps = record.totalSteps;
  const message = record.message;
  if (!["loading", "training", "evaluating", "saving"].includes(String(phase)) ||
      !Number.isSafeInteger(completedSteps) || Number(completedSteps) < 0 ||
      !Number.isSafeInteger(totalSteps) || Number(totalSteps) < 0 ||
      Number(completedSteps) > 10_000_000 || Number(totalSteps) > 10_000_000 ||
      (Number(totalSteps) > 0 && Number(completedSteps) > Number(totalSteps)) ||
      typeof message !== "string" || !message.trim() || message.length > 160 ||
      /[\u0000-\u001f\u007f]/.test(message) ||
      /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(message) ||
      /\b(?:api[_-]?key|password|token|secret)\s*[:=]/i.test(message) ||
      /(?:[A-Z]:\\Users\\|\/Users\/)[^\\/\s]+/i.test(message)) return undefined;
  return {
    phase: phase as StudentTrainingProgress["phase"],
    completedSteps: Number(completedSteps),
    totalSteps: Number(totalSteps),
    message: message.trim(),
  };
}

function byteLimit(value: number | undefined, fallback: number, label: string): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result <= 0 || result > 64 * 1024 * 1024) {
    throw new RangeError(`${label} must be a positive safe integer no greater than 64 MiB.`);
  }
  return result;
}

/**
 * JSON-lines-style single-request worker transport. The executable is launched
 * directly (never through a shell); stdin carries one bounded JSON envelope and
 * stdout must contain exactly one JSON response. Progress belongs on stderr.
 *
 * This is a transport adapter, not a trainer: a separately packaged worker must
 * implement protocol version 1 and provide its own pinned ML dependencies.
 */
export class ProcessStudentTrainingBackend implements StudentTrainingBackend {
  private readonly executable: string;
  private readonly cwd: string;
  private readonly artifactRoot: string;
  private readonly args: string[];
  private readonly env: NodeJS.ProcessEnv;
  private readonly readinessTimeoutMs: number;
  private readonly trainingTimeoutMs: number;
  private readonly maximumDatasetBytes: number;
  private readonly maximumOutputBytes: number;
  private readonly launch: typeof spawn;
  private readonly onProgress?: (progress: StudentTrainingProgress) => void;

  constructor(options: StudentTrainingWorkerOptions) {
    this.executable = requireAbsolutePath(options.executable, "Worker executable");
    this.cwd = requireAbsolutePath(options.cwd, "Worker working directory");
    this.artifactRoot = requireAbsolutePath(options.artifactRoot, "Adapter artifact root");
    this.args = [...(options.args ?? [])];
    if (this.args.some((arg) => typeof arg !== "string" || arg.includes("\0"))) {
      throw new TypeError("Worker arguments must be strings without NUL bytes.");
    }
    this.env = workerEnvironment(options.env);
    this.readinessTimeoutMs = finiteLimit(options.readinessTimeoutMs, 30_000, "Readiness timeout");
    this.trainingTimeoutMs = finiteLimit(options.trainingTimeoutMs, 6 * 60 * 60 * 1000, "Training timeout");
    this.maximumDatasetBytes = byteLimit(options.maximumDatasetBytes, DEFAULT_DATASET_BYTES, "Maximum dataset size");
    this.maximumOutputBytes = byteLimit(options.maximumOutputBytes, DEFAULT_OUTPUT_BYTES, "Maximum worker output size");
    this.launch = options.launch ?? spawn;
    this.onProgress = options.onProgress;
  }

  async checkReadiness(signal: AbortSignal): Promise<StudentTrainingBackendReadiness> {
    const response = await this.request<ReadinessResponse>({
      protocolVersion: 1,
      action: "probe",
      artifactRoot: this.artifactRoot,
    }, this.readinessTimeoutMs, signal);
    const value = response?.readiness;
    if (response?.type !== "readiness" || !value ||
        typeof value.backend !== "string" || !value.backend.trim() ||
        !["cpu", "amd", "nvidia"].includes(value.device) ||
        typeof value.ready !== "boolean" ||
        ![value.availableRamMiB, value.requiredRamMiB, value.availableVramMiB, value.requiredVramMiB]
          .every((item) => Number.isFinite(item) && item >= 0) ||
        (value.reason !== undefined && typeof value.reason !== "string")) {
      throw new Error("Training worker returned an invalid readiness response.");
    }
    return value;
  }

  async train(examples: readonly StudentTrainingExample[], signal: AbortSignal): Promise<StudentAdapter> {
    const envelope: WorkerEnvelope = {
      protocolVersion: 1,
      action: "train",
      artifactRoot: this.artifactRoot,
      examples,
    };
    const payload = JSON.stringify(envelope);
    if (Buffer.byteLength(payload, "utf8") > this.maximumDatasetBytes) {
      throw new RangeError("Training dataset exceeds the configured worker input limit.");
    }
    const response = await this.request<TrainingResponse>(envelope, this.trainingTimeoutMs, signal);
    if (response.type !== "trained" || !response.adapter) {
      throw new Error("Training worker returned an invalid adapter response.");
    }
    return response.adapter;
  }

  private async request<T>(envelope: WorkerEnvelope, timeoutMs: number, signal: AbortSignal): Promise<T> {
    if (signal.aborted) throw new Error("Student training was cancelled.");
    const child = this.launch(this.executable, this.args, {
      cwd: this.cwd,
      env: this.env,
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    }) as ChildProcessWithoutNullStreams;

    return await new Promise<T>((resolvePromise, rejectPromise) => {
      let settled = false;
      const stdoutChunks: Buffer[] = [];
      let stdoutBytes = 0;
      let stopping = false;
      let timedOut = false;
      const finish = (error?: Error, value?: T) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        if (error) rejectPromise(error);
        else resolvePromise(value as T);
      };
      const stop = async (reason: string) => {
        if (settled || stopping) return;
        stopping = true;
        try {
          // Keep the process handle until exit has actually been observed.
          await terminateManagedProcess(child, { gracefulTimeoutMs: 1500, forceTimeoutMs: 3000 });
        } catch (error) {
          finish(new Error(`${reason} Worker shutdown failed: ${String(error)}`));
          return;
        }
        finish(new Error(reason));
      };
      const onAbort = () => { void stop("Student training was cancelled."); };
      const timer = setTimeout(() => {
        timedOut = true;
        void stop("Student training worker timed out.");
      }, timeoutMs);

      signal.addEventListener("abort", onAbort, { once: true });
      child.stdout.on("data", (chunk: Buffer | string) => {
        if (settled || stopping) return;
        const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        if (stdoutBytes + data.byteLength > this.maximumOutputBytes) {
          void stop("Training worker exceeded the output limit.");
          return;
        }
        stdoutChunks.push(data);
        stdoutBytes += data.byteLength;
      });
      // Retain only one bounded partial stderr line; stdout remains the sole result channel.
      let stderrPending = "";
      const deliverProgressLine = (line: string) => {
        const progress = parseProgressLine(line.replace(/\r$/, ""));
        if (!progress) return;
        try { this.onProgress?.(progress); } catch { /* UI observers cannot fail the worker protocol. */ }
      };
      child.stderr.on("data", (chunk: Buffer | string) => {
        if (settled || stopping) return;
        const incoming = stderrPending + (Buffer.isBuffer(chunk) ? chunk.toString("utf8") : chunk);
        let cursor = 0;
        let newline = incoming.indexOf("\n");
        while (newline >= 0) {
          deliverProgressLine(incoming.slice(cursor, newline));
          cursor = newline + 1;
          newline = incoming.indexOf("\n", cursor);
        }
        stderrPending = incoming.slice(cursor);
        if (Buffer.byteLength(stderrPending, "utf8") > MAX_PROGRESS_LINE_BYTES) stderrPending = "";
      });
      child.once("error", (error) => finish(new Error(`Unable to start training worker: ${error.message}`)));
      child.once("close", (code, childSignal) => {
        // The stop path owns the rejection reason while termination is in flight.
        if (settled || stopping) return;
        if (stderrPending) deliverProgressLine(stderrPending);
        stderrPending = "";
        if (timedOut) return finish(new Error("Student training worker timed out."));
        if (signal.aborted) return finish(new Error("Student training was cancelled."));
        if (code !== 0) return finish(new Error(`Training worker exited with code ${String(code)} (signal ${String(childSignal)}).`));
        try {
          const parsed = JSON.parse(Buffer.concat(stdoutChunks, stdoutBytes).toString("utf8")) as T;
          finish(undefined, parsed);
        } catch {
          finish(new Error("Training worker did not return one valid JSON response on stdout."));
        }
      });

      try {
        child.stdin.end(JSON.stringify(envelope) + "\n");
      } catch (error) {
        void stop(`Unable to send the training request: ${String(error)}`);
      }
      if (signal.aborted) onAbort();
    });
  }
}
