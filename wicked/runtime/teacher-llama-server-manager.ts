import { spawn } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import {
  buildLlamaServerArgs,
  llamaServerHealthUrl,
  validateLlamaServerOptions,
} from "./llama-server";
import { isManagedProcessAlive, terminateManagedProcess } from "./managed-process";

export interface TeacherServerHandle {
  isAlive(): boolean;
  stop(): Promise<void>;
}

export interface TeacherServerLaunchRequest {
  executable: string;
  args: string[];
  cwd: string;
  signal?: AbortSignal;
}

export interface TeacherLlamaServerOptions {
  executable: string;
  /** Separate CPU-only binary for reliable fallback when Vulkan cannot initialize. */
  cpuExecutable?: string;
  modelDirectory: string;
  port: number;
  contextSize: number;
  gpuLayers: number;
  startupTimeoutMs?: number;
  pollIntervalMs?: number;
  fetchImpl?: typeof fetch;
  launch?: (request: TeacherServerLaunchRequest) => Promise<TeacherServerHandle>;
  onStatus?: (status: TeacherLlamaServerStatus) => void;
}

export interface TeacherLlamaServerStatus {
  running: boolean;
  modelId: string;
  gpuLayers: number;
  lastError?: string;
}

export interface TeacherLlamaServerManager {
  activateModel(modelId: string, signal?: AbortSignal): Promise<void>;
  deactivateModel(): Promise<void>;
  getStatus(): TeacherLlamaServerStatus;
  close(): Promise<void>;
}

function within(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}

function abortError(): Error {
  const error = new Error("Teacher model startup was cancelled.");
  error.name = "AbortError";
  return error;
}

async function launchChild(request: TeacherServerLaunchRequest): Promise<TeacherServerHandle> {
  if (request.signal?.aborted) throw abortError();
  const child = spawn(request.executable, request.args, {
    cwd: request.cwd,
    env: process.env,
    shell: false,
    windowsHide: true,
    stdio: "ignore",
  });
  await new Promise<void>((resolvePromise, reject) => {
    let settled = false;
    let aborting = false;
    const cleanup = () => {
      request.signal?.removeEventListener("abort", onAbort);
      child.removeListener("spawn", onSpawn);
      child.removeListener("error", onError);
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolvePromise();
    };
    const onSpawn = () => finish();
    const onError = (error: Error) => finish(error);
    const onAbort = () => {
      if (aborting || settled) return;
      aborting = true;
      void terminateManagedProcess(child, { gracefulTimeoutMs: 3000, forceTimeoutMs: 3000 })
        .then(() => finish(abortError()))
        .catch((error) => finish(new Error("Cancelled teacher server startup could not confirm process cleanup: " +
          (error instanceof Error ? error.message : String(error)))));
    };
    child.once("spawn", onSpawn);
    child.once("error", onError);
    request.signal?.addEventListener("abort", onAbort, { once: true });
    if (request.signal?.aborted) onAbort();
  });
  return {
    isAlive: () => isManagedProcessAlive(child),
    async stop() {
      if (isManagedProcessAlive(child)) {
        await terminateManagedProcess(child, { gracefulTimeoutMs: 4000, forceTimeoutMs: 4000 });
      }
    },
  };
}

/**
 * Manages one llama-server process and one resident GGUF at a time. Teacher
 * and evaluator models are swapped serially to avoid loading every specialist
 * into memory simultaneously. The caller must serialize activateModel calls.
 */
export function createTeacherLlamaServerManager(
  options: TeacherLlamaServerOptions,
): TeacherLlamaServerManager {
  if (!isAbsolute(options.executable) || options.executable.includes("\0")) {
    throw new Error("A resolved absolute llama-server executable is required.");
  }
  if (options.cpuExecutable && (!isAbsolute(options.cpuExecutable) || options.cpuExecutable.includes("\\0"))) {
    throw new Error("A resolved absolute CPU llama-server executable is required.");
  }
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) {
    throw new Error("Teacher llama-server port must be between 1024 and 65535.");
  }
  if (!Number.isInteger(options.contextSize) || options.contextSize < 512 || options.contextSize > 32768) {
    throw new Error("Teacher context size must be between 512 and 32768.");
  }
  if (!Number.isInteger(options.gpuLayers) || options.gpuLayers < 0 || options.gpuLayers > 999) {
    throw new Error("Teacher GPU layer count must be between 0 and 999.");
  }
  const startupTimeoutMs = Math.max(1000, Math.min(options.startupTimeoutMs ?? 60_000, 180_000));
  const pollIntervalMs = Math.max(100, Math.min(options.pollIntervalMs ?? 500, 5000));
  const fetchImpl = options.fetchImpl ?? fetch;
  const launch = options.launch ?? launchChild;
  const healthUrl = llamaServerHealthUrl(options.port);
  let rootPromise: Promise<string> | undefined;
  let handle: TeacherServerHandle | undefined;
  let status: TeacherLlamaServerStatus = { running: false, modelId: "", gpuLayers: 0 };
  let operation: Promise<void> = Promise.resolve();
  let closed = false;

  const publish = (next: TeacherLlamaServerStatus) => {
    status = next;
    options.onStatus?.({ ...status });
  };

  const modelPathFor = async (modelId: string): Promise<{ path: string; root: string }> => {
    if (typeof modelId !== "string" || basename(modelId) !== modelId || modelId.includes("/") || modelId.includes("\\") ||
        !modelId.toLowerCase().endsWith(".gguf") || modelId.includes("\0") ||
        modelId === "." || modelId === "..") {
      throw new Error("Teacher model must be an installed GGUF filename.");
    }
    rootPromise ??= realpath(options.modelDirectory);
    const root = await rootPromise;
    const path = await realpath(join(root, modelId));
    if (!within(root, path)) throw new Error("Teacher model path escaped the installed model directory.");
    const info = await stat(path);
    if (!info.isFile() || info.size <= 0) throw new Error("Teacher model must be a non-empty regular file.");
    return { path, root };
  };

  const waitForPortRelease = async (signal?: AbortSignal): Promise<void> => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (signal?.aborted) throw abortError();
      const response = await fetchImpl(healthUrl, { signal: AbortSignal.timeout(500) }).catch(() => undefined);
      if (!response?.ok) return;
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 150));
    }
    throw new Error("The previous local inference server did not release its port.");
  };

  const startWithLayers = async (modelPath: string, root: string, gpuLayers: number, signal?: AbortSignal): Promise<TeacherServerHandle> => {
    const args = buildLlamaServerArgs({ modelPath, port: options.port, contextSize: options.contextSize, gpuLayers });
    const executable = gpuLayers > 0 ? options.executable : options.cpuExecutable ?? options.executable;
    const child = await launch({ executable, args, cwd: root, signal });
    const deadline = Date.now() + startupTimeoutMs;
    try {
      while (Date.now() < deadline) {
        if (signal?.aborted) throw abortError();
        if (!child.isAlive()) throw new Error("llama-server exited before becoming healthy.");
        const response = await fetchImpl(healthUrl, { signal: AbortSignal.timeout(1000) }).catch(() => undefined);
        if (response?.ok) return child;
        await new Promise((resolvePromise) => setTimeout(resolvePromise, pollIntervalMs));
      }
      throw new Error("llama-server did not become healthy within the startup timeout.");
    } catch (error) {
      try { await child.stop(); }
      catch (stopError) {
        throw new Error((error instanceof Error ? error.message : String(error)) +
          " Cleanup failed: " + (stopError instanceof Error ? stopError.message : String(stopError)));
      }
      throw error;
    }
  };

  const stopCurrent = async (): Promise<void> => {
    const current = handle;
    if (current) await current.stop();
    handle = undefined;
    publish({ running: false, modelId: "", gpuLayers: 0 });
  };

  const activate = async (modelId: string, signal?: AbortSignal): Promise<void> => {
    if (closed) throw new Error("Teacher llama-server manager is closed.");
    if (signal?.aborted) throw abortError();
    const { path, root } = await modelPathFor(modelId);
    if (status.running && status.modelId === modelId && handle?.isAlive()) return;
    if (handle) await stopCurrent();
    await waitForPortRelease(signal);

    const validation = validateLlamaServerOptions({
      modelPath: path, port: options.port, contextSize: options.contextSize, gpuLayers: options.gpuLayers,
    });
    if (validation.length) throw new Error(validation.join(" "));
    try {
      handle = await startWithLayers(path, root, options.gpuLayers, signal);
      publish({ running: true, modelId, gpuLayers: options.gpuLayers });
    } catch (gpuError) {
      if (options.gpuLayers <= 0 || signal?.aborted) throw gpuError;
      try {
        handle = await startWithLayers(path, root, 0, signal);
        publish({
          running: true,
          modelId,
          gpuLayers: 0,
          lastError: "Vulkan/GPU startup failed; using CPU fallback: " + (gpuError instanceof Error ? gpuError.message : String(gpuError)).slice(0, 300),
        });
      } catch (cpuError) {
        publish({ running: false, modelId: "", gpuLayers: 0, lastError: cpuError instanceof Error ? cpuError.message.slice(0, 500) : String(cpuError).slice(0, 500) });
        throw new Error("Teacher inference failed on GPU and CPU fallback: " + (cpuError instanceof Error ? cpuError.message : String(cpuError)));
      }
    }
  };

  const enqueue = (task: () => Promise<void>): Promise<void> => {
    const next = operation.then(task);
    operation = next.catch(() => undefined);
    return next;
  };

  return {
    activateModel(modelId, signal) {
      return enqueue(() => activate(modelId, signal));
    },
    deactivateModel() {
      return enqueue(async () => {
        await stopCurrent();
      });
    },
    getStatus() {
      const alive = Boolean(handle?.isAlive());
      return status.running && !alive
        ? { ...status, running: false, lastError: status.lastError ?? "llama-server exited unexpectedly." }
        : { ...status, running: status.running && alive };
    },
    async close() {
      closed = true;
      await enqueue(async () => { await stopCurrent(); });
    },
  };
}
