import { createHash } from "node:crypto";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createReadStream } from "node:fs";
import { lstat, readFile, statfs } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { buildStudentAdapterConversionPlan, createConvertedStudentAdapterManifest, LLAMA_CPP_LORA_CONVERTER_REVISION, type StudentAdapterConversionRequest } from "./student-adapter-conversion";
import { validateStudentAdapterManifest, type ExpectedStudentAdapterBase, type StudentAdapterManifest } from "./student-adapter-manifest";
import { terminateManagedProcess } from "./managed-process";

const MAX_DIAGNOSTIC_BYTES = 64 * 1024;
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024 * 1024;

export interface StudentAdapterConverterRequest {
  sourceManifest: StudentAdapterManifest;
  expectedBaseModel: ExpectedStudentAdapterBase;
  adapterDirectory: string;
  baseConfigDirectory: string;
  converterCheckout: string;
  pythonExecutable: string;
  gitExecutable: string;
  outputPath: string;
  outputType: "f16" | "bf16" | "q8_0" | "f32";
  timeoutMs?: number;
  launch?: typeof spawn;
}

export interface StudentAdapterConverterResult {
  manifest: StudentAdapterManifest;
  outputPath: string;
  sizeBytes: number;
  sha256: string;
  converterRevision: string;
}

/** Hashes a regular file incrementally; never buffers a multi-gigabyte adapter in memory. */
async function hashRegularFile(path: string, maximumBytes: number): Promise<{ sizeBytes: number; sha256: string }> {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || info.size <= 0 || info.size > maximumBytes) {
    throw new Error("Adapter input/output must be a non-empty regular file within the configured size limit.");
  }
  const hash = createHash("sha256");
  let sizeBytes = 0;
  for await (const chunk of createReadStream(path)) {
    sizeBytes += chunk.byteLength;
    if (sizeBytes > maximumBytes) throw new Error("Adapter file exceeded its size limit while hashing.");
    hash.update(chunk);
  }
  if (sizeBytes !== info.size) throw new Error("Adapter file changed while it was being verified.");
  return { sizeBytes, sha256: hash.digest("hex") };
}

function isWithin(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel));
}

async function runCapture(executable: string, args: string[], cwd: string, launch: typeof spawn, signal: AbortSignal): Promise<string> {
  if (signal.aborted) throw new Error("GGUF conversion was cancelled.");
  const child = launch(executable, args, { cwd, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }) as unknown as ChildProcessWithoutNullStreams;
  return await new Promise<string>((resolvePromise, rejectPromise) => {
    let output = "";
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      if (error) rejectPromise(error); else resolvePromise(output.trim());
    };
    const abort = () => { void terminateManagedProcess(child).finally(() => finish(new Error("GGUF conversion was cancelled."))); };
    signal.addEventListener("abort", abort, { once: true });
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
      if (Buffer.byteLength(output, "utf8") > 4096) {
        void terminateManagedProcess(child).finally(() => finish(new Error("Git revision probe returned excessive output.")));
      }
    });
    child.stderr.on("data", () => {});
    child.once("error", (error) => finish(new Error("Unable to start pinned Git revision probe: " + error.message)));
    child.once("close", (code) => {
      if (settled) return;
      if (signal.aborted) return finish(new Error("GGUF conversion was cancelled."));
      if (code !== 0) return finish(new Error("Pinned Git revision probe failed with exit code " + String(code) + "."));
      finish();
    });
  });
}

/**
 * Executes the pinned llama.cpp PEFT-to-GGUF converter. This verifies the
 * checkout commit and source artifact before launch, forces offline mode,
 * launches Python without a shell, and hashes the resulting file incrementally.
 * It does not activate the adapter or silently install Python dependencies.
 */
export async function convertStudentAdapterToGguf(
  request: StudentAdapterConverterRequest,
  signal: AbortSignal,
): Promise<StudentAdapterConverterResult> {
  const source = validateStudentAdapterManifest(request.sourceManifest);
  const rawPaths = [request.converterCheckout, request.adapterDirectory, request.baseConfigDirectory, request.pythonExecutable, request.gitExecutable, request.outputPath];
  if (rawPaths.some((value) => typeof value !== "string" || !isAbsolute(value) || value.includes("\0"))) {
    throw new Error("Converter paths must be absolute local paths without NUL bytes.");
  }
  const checkout = resolve(request.converterCheckout);
  const script = resolve(checkout, "convert_lora_to_gguf.py");
  const adapterDirectory = resolve(request.adapterDirectory);
  const baseConfigDirectory = resolve(request.baseConfigDirectory);
  const outputPath = resolve(request.outputPath);
  const pythonExecutable = resolve(request.pythonExecutable);
  const gitExecutable = resolve(request.gitExecutable);
  if (!isWithin(checkout, script) || !outputPath.toLowerCase().endsWith(".gguf")) {
    throw new Error("Converter script must be inside the pinned checkout and output must be a GGUF file.");
  }
  const launch = request.launch ?? spawn;
  const revision = await runCapture(gitExecutable, ["-C", checkout, "rev-parse", "--verify", "HEAD"], checkout, launch, signal);
  if (revision !== LLAMA_CPP_LORA_CONVERTER_REVISION) {
    throw new Error("Local llama.cpp checkout does not match the pinned converter commit.");
  }

  const sourcePath = resolve(adapterDirectory, "adapter_model.safetensors");
  const configPath = resolve(adapterDirectory, "adapter_config.json");
  const [sourceDigest, configInfo, baseInfo, scriptInfo, outputParentInfo, disk] = await Promise.all([
    hashRegularFile(sourcePath, MAX_OUTPUT_BYTES),
    lstat(configPath),
    lstat(baseConfigDirectory),
    lstat(script),
    lstat(resolve(outputPath, "..")),
    statfs(resolve(outputPath, "..")),
  ]);
  if (sourceDigest.sha256 !== source.artifact.sha256 || sourceDigest.sizeBytes !== source.artifact.sizeBytes) {
    throw new Error("Safetensors input bytes do not match the source adapter manifest.");
  }
  if (!configInfo.isFile() || configInfo.isSymbolicLink() || !baseInfo.isDirectory() || baseInfo.isSymbolicLink() ||
      !scriptInfo.isFile() || scriptInfo.isSymbolicLink() || !outputParentInfo.isDirectory()) {
    throw new Error("Adapter config, base checkpoint, converter script, or output directory is not a safe local filesystem object.");
  }
  const peftConfig = JSON.parse(await readFile(configPath, "utf8")) as unknown;
  const availableDiskBytes = Number(disk.bavail) * Number(disk.bsize);
  const planRequest: StudentAdapterConversionRequest = {
    sourceManifest: source,
    expectedBaseModel: request.expectedBaseModel,
    peftConfig,
    adapterDirectory,
    baseConfigDirectory,
    converterScriptPath: script,
    pythonExecutable,
    outputPath,
    converterRevision: revision,
    outputType: request.outputType,
    availableDiskBytes,
    timeoutMs: request.timeoutMs,
  };
  const plan = buildStudentAdapterConversionPlan(planRequest);
  try {
    await lstat(outputPath);
    throw new Error("Conversion output path already exists; immutable outputs cannot be overwritten.");
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
  }

  await new Promise<void>((resolvePromise, rejectPromise) => {
    if (signal.aborted) return rejectPromise(new Error("GGUF conversion was cancelled."));
    const child = launch(plan.executable, plan.args, {
      cwd: checkout,
      shell: false,
      windowsHide: true,
      env: {
        PATH: process.env.PATH,
        SYSTEMROOT: process.env.SYSTEMROOT,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        ...plan.environment,
      },
      stdio: ["ignore", "ignore", "pipe"],
    }) as unknown as ChildProcessWithoutNullStreams;
    let settled = false;
    let timedOut = false;
    let diagnostics = Buffer.alloc(0);
    const timer = setTimeout(() => {
      timedOut = true;
      void terminateManagedProcess(child).finally(() => finish(new Error("GGUF converter timed out.")));
    }, plan.timeoutMs);
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (error) rejectPromise(error); else resolvePromise();
    };
    const abort = () => { void terminateManagedProcess(child).finally(() => finish(new Error("GGUF conversion was cancelled."))); };
    signal.addEventListener("abort", abort, { once: true });
    child.stderr.on("data", (chunk: Buffer) => {
      if (diagnostics.byteLength < MAX_DIAGNOSTIC_BYTES) {
        const remaining = MAX_DIAGNOSTIC_BYTES - diagnostics.byteLength;
        diagnostics = Buffer.concat([diagnostics, chunk.subarray(0, remaining)]);
      }
    });
    child.once("error", (error) => finish(new Error("Unable to start GGUF converter: " + error.message)));
    child.once("close", (code, childSignal) => {
      if (settled) return;
      if (signal.aborted) return finish(new Error("GGUF conversion was cancelled."));
      if (timedOut) return finish(new Error("GGUF converter timed out."));
      if (code !== 0) return finish(new Error("GGUF converter failed (exit " + String(code) + ", signal " + String(childSignal) + "): " + diagnostics.toString("utf8")));
      finish();
    });
  });

  const outputDigest = await hashRegularFile(outputPath, plan.maximumOutputBytes);
  const createdAt = Math.max(Date.now(), source.createdAt, source.evaluation.passedAt);
  const manifest = createConvertedStudentAdapterManifest(source, {
    adapterId: source.adapterId + ".gguf",
    sha256: outputDigest.sha256,
    sizeBytes: outputDigest.sizeBytes,
    createdAt,
    outputType: request.outputType,
  });
  return {
    manifest,
    outputPath,
    sizeBytes: outputDigest.sizeBytes,
    sha256: outputDigest.sha256,
    converterRevision: revision,
  };
}


/**
 * End-to-end conversion and immutable import. The GGUF remains on disk and is
 * streamed into the adapter store; this avoids a multi-gigabyte Uint8Array copy.
 */
export async function convertAndImportStudentAdapterToGguf(
  request: StudentAdapterConverterRequest,
  signal: AbortSignal,
  store: import("./student-adapter-store").PersistentStudentAdapterStore,
): Promise<StudentAdapterConverterResult & { adapter: import("./student-training-pipeline").StudentAdapter }> {
  const converted = await convertStudentAdapterToGguf(request, signal);
  if (signal.aborted) throw new Error("GGUF conversion was cancelled before immutable import.");
  const adapter = await store.publishCandidateFromFileWithManifest(converted.manifest, converted.outputPath);
  return { ...converted, adapter };
}
