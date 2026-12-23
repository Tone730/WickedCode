import { spawn } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, sep, resolve } from "node:path";
import type { StudentAdapter, StudentAdapterStore } from "./student-training-pipeline";
import { assertStudentAdapterBaseCompatibility, getLlamaServerLoraArtifact, type ExpectedStudentAdapterBase } from "./student-adapter-manifest";
import { buildLlamaServerArgs, llamaServerHealthUrl, validateLlamaServerOptions } from "./llama-server";
import { isManagedProcessAlive, terminateManagedProcess } from "./managed-process";

export interface StudentServerHandle { isAlive(): boolean; stop(): Promise<void>; }
export interface StudentServerLaunchRequest { executable: string; args: string[]; cwd: string; signal?: AbortSignal; }
export interface StudentLlamaServerStatus {
  running: boolean;
  adapterId: string | null;
  gpuLayers: number;
  lastError?: string;
}
export interface StudentLlamaServerOptions {
  executable: string;
  cpuExecutable?: string;
  modelPath: string;
  adapterDirectory: string;
  store: Pick<StudentAdapterStore, "verify">;
  expectedBaseModel: ExpectedStudentAdapterBase;
  port: number;
  contextSize: number;
  gpuLayers: number;
  startupTimeoutMs?: number;
  pollIntervalMs?: number;
  fetchImpl?: typeof fetch;
  launch?: (request: StudentServerLaunchRequest) => Promise<StudentServerHandle>;
  onStatus?: (status: StudentLlamaServerStatus) => void;
}
export interface StudentLlamaServerManager {
  activateAdapter(adapter: StudentAdapter | null, signal?: AbortSignal): Promise<void>;
  getStatus(): StudentLlamaServerStatus;
  close(): Promise<void>;
}

function within(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}
function abortError(): Error {
  const error = new Error("Student inference activation was cancelled.");
  error.name = "AbortError";
  return error;
}
async function launchChild(request: StudentServerLaunchRequest): Promise<StudentServerHandle> {
  if (request.signal?.aborted) throw abortError();
  const child = spawn(request.executable, request.args, {
    cwd: request.cwd, env: process.env, shell: false, windowsHide: true, stdio: "ignore",
  });
  await new Promise<void>((resolvePromise, reject) => {
    let settled = false;
    const cleanup = () => {
      request.signal?.removeEventListener("abort", onAbort);
      child.removeListener("spawn", onSpawn);
      child.removeListener("error", onError);
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error); else resolvePromise();
    };
    const onSpawn = () => finish();
    const onError = (error: Error) => finish(error);
    const onAbort = () => {
      void terminateManagedProcess(child, { gracefulTimeoutMs: 3000, forceTimeoutMs: 3000 })
        .then(() => finish(abortError()))
        .catch((error) => finish(new Error("Cancelled student server cleanup failed: " + String(error))));
    };
    child.once("spawn", onSpawn);
    child.once("error", onError);
    request.signal?.addEventListener("abort", onAbort, { once: true });
    if (request.signal?.aborted) onAbort();
  });
  return {
    isAlive: () => isManagedProcessAlive(child),
    async stop() {
      if (isManagedProcessAlive(child)) await terminateManagedProcess(child, { gracefulTimeoutMs: 4000, forceTimeoutMs: 4000 });
    },
  };
}

/**
 * Owns the student inference process. Only a manifest-verified GGUF LoRA
 * compatible with the configured base checkpoint can be passed to --lora.
 * Adapter swaps are transactional: if the new server fails health checks, the
 * previously running model/adapter is restarted before the error is returned.
 */
export function createStudentLlamaServerManager(options: StudentLlamaServerOptions): StudentLlamaServerManager {
  if (!isAbsolute(options.executable) || options.executable.includes("\0")) throw new Error("A resolved absolute llama-server executable is required.");
  if (options.cpuExecutable && (!isAbsolute(options.cpuExecutable) || options.cpuExecutable.includes("\0"))) throw new Error("A resolved absolute CPU llama-server executable is required.");
  if (!isAbsolute(options.modelPath) || options.modelPath.includes("\0") || !isAbsolute(options.adapterDirectory) || options.adapterDirectory.includes("\0")) throw new Error("Student model and adapter store paths must be absolute and cannot contain NUL bytes.");
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) throw new Error("Student llama-server port must be between 1024 and 65535.");
  if (!Number.isInteger(options.contextSize) || options.contextSize < 512 || options.contextSize > 32768) throw new Error("Student context size must be between 512 and 32768.");
  if (!Number.isInteger(options.gpuLayers) || options.gpuLayers < 0 || options.gpuLayers > 999) throw new Error("Student GPU layer count must be between 0 and 999.");

  const startupTimeoutMs = Math.max(1000, Math.min(options.startupTimeoutMs ?? 60000, 180000));
  const pollIntervalMs = Math.max(100, Math.min(options.pollIntervalMs ?? 500, 5000));
  const fetchImpl = options.fetchImpl ?? fetch;
  const launch = options.launch ?? launchChild;
  const healthUrl = llamaServerHealthUrl(options.port);
  let modelPathPromise: Promise<string> | undefined;
  let adapterRootPromise: Promise<string> | undefined;
  let handle: StudentServerHandle | undefined;
  let current: { adapter: StudentAdapter | null; loraPath?: string } | undefined;
  let status: StudentLlamaServerStatus = { running: false, adapterId: null, gpuLayers: 0 };
  let operation: Promise<void> = Promise.resolve();
  let closed = false;

  const publish = (next: StudentLlamaServerStatus) => { status = next; options.onStatus?.({ ...status }); };
  const resolveModel = async () => {
    modelPathPromise ??= realpath(options.modelPath);
    const path = await modelPathPromise;
    const info = await stat(path);
    if (!info.isFile() || info.size <= 0) throw new Error("Student base model must be a non-empty regular GGUF file.");
    return path;
  };
  const resolveAdapter = async (adapter: StudentAdapter | null): Promise<string | undefined> => {
    if (!adapter) return undefined;
    if (!adapter.manifest) throw new Error("Student adapter has no compatibility manifest.");
    assertStudentAdapterBaseCompatibility(adapter.manifest, options.expectedBaseModel);
    const relativeArtifact = getLlamaServerLoraArtifact(adapter.manifest);
    if (adapter.manifest.adapterId !== adapter.id || adapter.manifest.artifact.path !== "adapter.gguf" ||
        adapter.artifactPath !== adapter.id + "/" + relativeArtifact ||
        adapter.sha256 !== adapter.manifest.artifact.sha256) {
      throw new Error("Student adapter metadata does not match its GGUF compatibility manifest.");
    }
    if (!(await options.store.verify(adapter))) throw new Error("Student GGUF adapter failed immutable store verification.");
    adapterRootPromise ??= realpath(options.adapterDirectory);
    const root = await adapterRootPromise;
    const path = await realpath(resolve(root, adapter.id, relativeArtifact));
    if (!within(root, path)) throw new Error("Student LoRA artifact escaped the managed adapter store.");
    const info = await stat(path);
    if (!info.isFile() || info.size !== adapter.manifest.artifact.sizeBytes) throw new Error("Student LoRA artifact size changed after verification.");
    return path;
  };
  const waitForPortRelease = async (signal?: AbortSignal) => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (signal?.aborted) throw abortError();
      const response = await fetchImpl(healthUrl, { signal: AbortSignal.timeout(500) }).catch(() => undefined);
      if (!response?.ok) return;
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 150));
    }
    throw new Error("Previous student inference server did not release its port.");
  };
  const start = async (loraPath: string | undefined, signal?: AbortSignal): Promise<{ handle: StudentServerHandle; gpuLayers: number }> => {
    const modelPath = await resolveModel();
    const root = await realpath(options.adapterDirectory);
    const layersToTry = options.gpuLayers > 0 ? [options.gpuLayers, 0] : [0];
    let lastError: unknown;
    for (let index = 0; index < layersToTry.length; index++) {
      const gpuLayers = layersToTry[index];
      const args = buildLlamaServerArgs({ modelPath, ...(loraPath ? { loraPath } : {}), port: options.port, contextSize: options.contextSize, gpuLayers });
      const errors = validateLlamaServerOptions({ modelPath, ...(loraPath ? { loraPath } : {}), port: options.port, contextSize: options.contextSize, gpuLayers });
      if (errors.length) throw new Error(errors.join(" "));
      const executable = gpuLayers > 0 ? options.executable : options.cpuExecutable ?? options.executable;
      let child: StudentServerHandle | undefined;
      try {
        child = await launch({ executable, args, cwd: root, signal });
        const deadline = Date.now() + startupTimeoutMs;
        while (Date.now() < deadline) {
          if (signal?.aborted) throw abortError();
          if (!child.isAlive()) throw new Error("llama-server exited before student adapter became active.");
          const response = await fetchImpl(healthUrl, { signal: AbortSignal.timeout(1000) }).catch(() => undefined);
          if (response?.ok) return { handle: child, gpuLayers };
          await new Promise((resolvePromise) => setTimeout(resolvePromise, pollIntervalMs));
        }
        throw new Error("Student llama-server did not become healthy before timeout.");
      } catch (error) {
        lastError = error;
        await child?.stop().catch(() => undefined);
        if (index === layersToTry.length - 1 || signal?.aborted) throw error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Student llama-server failed to start.");
  };
  const stopCurrent = async () => {
    const old = handle;
    handle = undefined;
    if (old) await old.stop();
    publish({ running: false, adapterId: null, gpuLayers: 0 });
  };
  const activate = async (adapter: StudentAdapter | null, signal?: AbortSignal) => {
    if (closed) throw new Error("Student llama-server manager is closed.");
    if (signal?.aborted) throw abortError();
    const loraPath = await resolveAdapter(adapter);
    const adapterId = adapter?.id ?? null;
    if (current?.adapter?.id === adapterId && status.running && handle?.isAlive()) return;
    const previous = current;
    await stopCurrent();
    try {
      // Keep port-release failures inside the activation transaction so rollback is attempted.
      await waitForPortRelease(signal);
      const started = await start(loraPath, signal);
      handle = started.handle;
      current = { adapter, ...(loraPath ? { loraPath } : {}) };
      publish({ running: true, adapterId, gpuLayers: started.gpuLayers,
        ...(started.gpuLayers === 0 && options.gpuLayers > 0 ? { lastError: "GPU startup failed; student inference is using CPU fallback." } : {}) });
    } catch (activationError) {
      if (previous && !signal?.aborted) {
        try {
          await waitForPortRelease();
          const restored = await start(previous.loraPath);
          handle = restored.handle;
          current = previous;
          publish({ running: true, adapterId: previous.adapter?.id ?? null, gpuLayers: restored.gpuLayers,
            lastError: "New adapter activation failed; previous adapter was restored." });
        } catch (rollbackError) {
          current = undefined;
          publish({ running: false, adapterId: null, gpuLayers: 0,
            lastError: "Adapter activation and rollback both failed: " + String(rollbackError).slice(0, 300) });
          throw new Error("Student adapter activation failed and previous inference could not be restored: " + String(rollbackError));
        }
      } else {
        current = undefined;
        publish({ running: false, adapterId: null, gpuLayers: 0,
          lastError: activationError instanceof Error ? activationError.message.slice(0, 400) : String(activationError).slice(0, 400) });
      }
      throw activationError;
    }
  };
  const enqueue = (task: () => Promise<void>) => {
    const next = operation.then(task);
    operation = next.catch(() => undefined);
    return next;
  };
  return {
    activateAdapter(adapter, signal) { return enqueue(() => activate(adapter, signal)); },
    getStatus() {
      const alive = Boolean(handle?.isAlive());
      return status.running && !alive ? { ...status, running: false, lastError: status.lastError ?? "llama-server exited unexpectedly." } : { ...status, running: status.running && alive };
    },
    async close() {
      closed = true;
      await enqueue(async () => { await stopCurrent(); current = undefined; });
    },
  };
}
