import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, rename, rm, statfs, lstat } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { getTrainingCheckpoint } from "./training-checkpoint-catalog";
import { TRUSTED_MODEL_DOWNLOAD_HOSTS } from "./install-state";

const HUB_API = "https://huggingface.co/api/models/";
const MAX_FILE_BYTES = 12 * 1024 * 1024 * 1024;
const MAX_TOTAL_BYTES = 16 * 1024 * 1024 * 1024;
const MIN_FREE_RESERVE_BYTES = 512 * 1024 * 1024;
const REDIRECT_LIMIT = 3;

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
type Integrity = { algorithm: "sha256" | "git-sha1"; value: string };
type HubSibling = {
  rfilename?: unknown;
  size?: unknown;
  blobId?: unknown;
  lfs?: { oid?: unknown; size?: unknown };
};
type HubModel = {
  id?: unknown;
  sha?: unknown;
  private?: unknown;
  gated?: unknown;
  tags?: unknown;
  siblings?: unknown;
};

export interface TrainingCheckpointFile {
  path: string;
  sizeBytes: number;
  integrity: Integrity;
}
export interface TrainingCheckpointProgress {
  file: string;
  fileBytes: number;
  fileSizeBytes: number;
  totalBytes: number;
  totalSizeBytes: number;
}
export interface TrainingCheckpointInstallOptions {
  checkpointId: string;
  storageDirectory: string;
  signal?: AbortSignal;
  fetcher?: Fetcher;
  getAvailableBytes?: (directory: string) => Promise<number>;
  onProgress?: (progress: TrainingCheckpointProgress) => void;
}
export interface InstalledTrainingCheckpoint {
  checkpointId: string;
  directory: string;
  repository: string;
  revision: string;
  files: readonly TrainingCheckpointFile[];
  totalBytes: number;
  manifestPath: string;
}

function safeRelativePath(value: string): boolean {
  if (!value || value.length > 512 || value.includes("\\") || value.includes("\0") || value.startsWith("/")) return false;
  return value.split("/").every((part) => part.length > 0 && part !== "." && part !== ".." && !part.includes(":"));
}
function matchesAllowPatterns(path: string, patterns: readonly string[]): boolean {
  const name = path.split("/").at(-1) ?? "";
  return patterns.some((pattern) => {
    if (pattern.startsWith("*.")) return name.toLowerCase().endsWith(pattern.slice(1).toLowerCase());
    return path === pattern;
  });
}
function getIntegrity(sibling: HubSibling): Integrity | undefined {
  const lfs = sibling.lfs?.oid;
  if (typeof lfs === "string") {
    const match = /^sha256:([a-f0-9]{64})$/i.exec(lfs);
    if (match) return { algorithm: "sha256", value: match[1].toLowerCase() };
  }
  if (typeof sibling.blobId === "string" && /^[a-f0-9]{40}$/i.test(sibling.blobId)) {
    return { algorithm: "git-sha1", value: sibling.blobId.toLowerCase() };
  }
  return undefined;
}
function gitBlobHash(size: number, bytes: Uint8Array): string {
  return createHash("sha1").update(`blob ${size}\0`).update(bytes).digest("hex");
}
function ensureNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Training checkpoint download cancelled.", "AbortError");
}
async function defaultAvailableBytes(directory: string): Promise<number> {
  const info = await statfs(directory);
  return Number(info.bavail) * Number(info.bsize);
}
function resolvedInside(root: string, path: string): string {
  const output = resolve(root, ...path.split("/"));
  const rel = relative(root, output);
  if (!rel || rel.startsWith(".." + sep) || rel === ".." || resolve(root) === output) {
    throw new Error("Checkpoint file path escaped its staging directory.");
  }
  return output;
}

async function loadPinnedManifest(
  repository: string,
  revision: string,
  allowPatterns: readonly string[],
  fetcher: Fetcher,
  signal?: AbortSignal,
): Promise<{ license: string; files: TrainingCheckpointFile[]; totalBytes: number }> {
  const encodedRepository = repository.split("/").map(encodeURIComponent).join("/");
  const url = new URL(`${encodedRepository}/revision/${revision}`, HUB_API);
  url.searchParams.set("blobs", "true");
  const response = await fetcher(url.toString(), {
    method: "GET",
    redirect: "error",
    signal,
    headers: { accept: "application/json", "user-agent": "WickedCode-TrainingCheckpoint/1.0" },
  });
  if (!response.ok) throw new Error(`Hugging Face checkpoint metadata returned HTTP ${response.status}.`);
  const modelValue: unknown = await response.json();
  if (!modelValue || typeof modelValue !== "object") throw new Error("Hugging Face returned invalid checkpoint metadata.");
  const model = modelValue as HubModel;
  if (model.id !== repository || model.sha !== revision) throw new Error("Hub repository or immutable revision did not match the catalog entry.");
  if (model.private === true || model.gated === true || (typeof model.gated === "string" && model.gated !== "false")) {
    throw new Error("Private or gated checkpoints cannot be downloaded by the public checkpoint installer.");
  }
  const tags = Array.isArray(model.tags) ? model.tags : [];
  if (!tags.includes("license:apache-2.0")) throw new Error("Checkpoint license metadata did not confirm Apache-2.0.");
  if (!Array.isArray(model.siblings)) throw new Error("Hub metadata did not include a file manifest.");

  const files: TrainingCheckpointFile[] = [];
  let totalBytes = 0;
  for (const raw of model.siblings) {
    if (!raw || typeof raw !== "object") continue;
    const sibling = raw as HubSibling;
    if (typeof sibling.rfilename !== "string" || !safeRelativePath(sibling.rfilename) ||
        !matchesAllowPatterns(sibling.rfilename, allowPatterns)) continue;
    const size = sibling.lfs?.size ?? sibling.size;
    const integrity = getIntegrity(sibling);
    if (!Number.isSafeInteger(size) || typeof size !== "number" || size <= 0 ||
        size > MAX_FILE_BYTES || !integrity) {
      throw new Error(`Checkpoint file is missing a safe size or verifiable upstream hash: ${sibling.rfilename}`);
    }
    if (files.some((file) => file.path.toLowerCase() === sibling.rfilename!.toLowerCase())) {
      throw new Error("Hub manifest contains duplicate case-insensitive file paths.");
    }
    totalBytes += size;
    if (!Number.isSafeInteger(totalBytes) || totalBytes > MAX_TOTAL_BYTES) {
      throw new Error("Checkpoint manifest exceeds the supported total download size.");
    }
    files.push({ path: sibling.rfilename, sizeBytes: size, integrity });
    if (files.length > 256) throw new Error("Checkpoint manifest exceeds the supported file-count limit.");
  }
  if (!files.some((file) => file.path.toLowerCase().endsWith(".safetensors"))) {
    throw new Error("Pinned checkpoint manifest does not contain a Safetensors weight file.");
  }
  if (files.length === 0) throw new Error("Pinned checkpoint manifest contains no supported files.");
  return { license: "apache-2.0", files, totalBytes };
}

async function fetchVerifiedResponse(url: string, fetcher: Fetcher, signal?: AbortSignal): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= REDIRECT_LIMIT; hop++) {
    ensureNotAborted(signal);
    const response = await fetcher(current, {
      method: "GET",
      redirect: "manual",
      signal,
      headers: { accept: "application/octet-stream", "accept-encoding": "identity", "user-agent": "WickedCode-TrainingCheckpoint/1.0" },
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get("location");
    await response.body?.cancel().catch(() => undefined);
    if (!location || hop === REDIRECT_LIMIT) throw new Error("Checkpoint download exceeded the trusted redirect limit.");
    const next = new URL(location, current);
    const host = next.hostname.toLowerCase();
    if (next.protocol !== "https:" || next.username || next.password || (next.port && next.port !== "443") ||
        !TRUSTED_MODEL_DOWNLOAD_HOSTS.has(host)) {
      throw new Error("Checkpoint download redirect escaped the trusted HTTPS host registry.");
    }
    current = next.toString();
  }
  throw new Error("Checkpoint download exceeded the trusted redirect limit.");
}

async function downloadOneFile(
  repository: string,
  revision: string,
  file: TrainingCheckpointFile,
  stagingDirectory: string,
  fetcher: Fetcher,
  signal: AbortSignal | undefined,
  onBytes: (bytes: number) => void,
): Promise<void> {
  const target = resolvedInside(stagingDirectory, file.path);
  await mkdir(dirname(target), { recursive: true, mode: 0o700 });
  const temporary = target + "." + randomUUID() + ".part";
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const encodedRepository = repository.split("/").map(encodeURIComponent).join("/");
    const encodedPath = file.path.split("/").map(encodeURIComponent).join("/");
    const url = `https://huggingface.co/${encodedRepository}/resolve/${revision}/${encodedPath}`;
    const response = await fetchVerifiedResponse(url, fetcher, signal);
    if (!response.ok || !response.body) throw new Error(`Checkpoint file ${file.path} returned HTTP ${response.status} or an empty body.`);
    const length = response.headers.get("content-length");
    if (length && (!/^\d+$/.test(length) || Number(length) !== file.sizeBytes)) {
      throw new Error(`Checkpoint file ${file.path} content length did not match its manifest.`);
    }
    const sha256 = createHash("sha256");
    const sha1 = createHash("sha1");
    handle = await open(temporary, "wx", 0o600);
    reader = response.body.getReader();
    let received = 0;
    const gitHeader = Buffer.from(`blob ${file.sizeBytes}\0`, "utf8");
    sha1.update(gitHeader);
    while (true) {
      ensureNotAborted(signal);
      const part = await reader.read();
      if (part.done) break;
      if (!part.value?.byteLength) continue;
      received += part.value.byteLength;
      if (received > file.sizeBytes) throw new Error(`Checkpoint file ${file.path} exceeded its manifest size.`);
      sha256.update(part.value);
      sha1.update(part.value);
      let offset = 0;
      while (offset < part.value.byteLength) {
        const result = await handle.write(part.value, offset, part.value.byteLength - offset, null);
        if (result.bytesWritten <= 0) throw new Error("Unable to write checkpoint file.");
        offset += result.bytesWritten;
      }
      onBytes(part.value.byteLength);
    }
    reader.releaseLock();
    reader = undefined;
    if (received !== file.sizeBytes) throw new Error(`Checkpoint file ${file.path} size did not match its manifest.`);
    const actual = file.integrity.algorithm === "sha256" ? sha256.digest("hex") : sha1.digest("hex");
    if (actual !== file.integrity.value) throw new Error(`Checkpoint file ${file.path} failed upstream hash verification.`);
    await handle.sync();
    await handle.close();
    handle = undefined;
    // Link is atomic and refuses to overwrite an unexpected path.
    const { link, unlink } = await import("node:fs/promises");
    await link(temporary, target);
    await unlink(temporary);
    const info = await lstat(target);
    if (!info.isFile() || info.isSymbolicLink() || info.size !== file.sizeBytes) {
      throw new Error(`Checkpoint file ${file.path} changed during publication.`);
    }
  } catch (error) {
    if (reader) { await reader.cancel(error).catch(() => undefined); reader.releaseLock(); }
    if (handle) await handle.close().catch(() => undefined);
    const { unlink } = await import("node:fs/promises");
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

/**
 * Downloads only a catalog-owned immutable checkpoint. Files are selected from
 * the pinned Hub manifest, individually hash-verified (LFS SHA-256 or Git blob
 * SHA-1), staged privately, and published by one same-volume directory rename.
 * Partial downloads are discarded on failure; resumable transfer is deliberately
 * not advertised until chunk integrity and restart semantics are implemented.
 */
export async function installTrainingCheckpoint(
  options: TrainingCheckpointInstallOptions,
): Promise<InstalledTrainingCheckpoint> {
  const entry = getTrainingCheckpoint(options.checkpointId);
  const root = resolve(options.storageDirectory);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const finalDirectory = join(root, entry.id);
  try {
    await lstat(finalDirectory);
    throw new Error("Training checkpoint is already installed; refusing to overwrite it.");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  ensureNotAborted(options.signal);
  const fetcher = options.fetcher ?? fetch;
  const manifest = await loadPinnedManifest(entry.repository, entry.revision, entry.allowPatterns, fetcher, options.signal);
  const freeBytes = await (options.getAvailableBytes ?? defaultAvailableBytes)(root);
  if (!Number.isSafeInteger(freeBytes) || freeBytes < manifest.totalBytes + MIN_FREE_RESERVE_BYTES) {
    throw new Error("Insufficient free disk space for the verified checkpoint and safety reserve.");
  }
  const staging = join(root, `.${entry.id}.staging-${randomUUID()}`);
  await mkdir(staging, { recursive: false, mode: 0o700 });
  let totalBytes = 0;
  try {
    for (const file of manifest.files) {
      ensureNotAborted(options.signal);
      let fileBytes = 0;
      await downloadOneFile(entry.repository, entry.revision, file, staging, fetcher, options.signal, (chunkBytes) => {
        fileBytes += chunkBytes;
        totalBytes += chunkBytes;
        options.onProgress?.({
          file: file.path,
          fileBytes,
          fileSizeBytes: file.sizeBytes,
          totalBytes,
          totalSizeBytes: manifest.totalBytes,
        });
      });
    }
    ensureNotAborted(options.signal);
    const manifestPath = join(staging, "wicked-checkpoint-manifest.json");
    const manifestHandle = await open(manifestPath, "wx", 0o600);
    try {
      await manifestHandle.writeFile(JSON.stringify({
        schemaVersion: 1,
        checkpointId: entry.id,
        repository: entry.repository,
        revision: entry.revision,
        license: manifest.license,
        format: entry.format,
        trustRemoteCode: false,
        installedAt: new Date().toISOString(),
        files: manifest.files,
      }, null, 2) + "\n", "utf8");
      await manifestHandle.sync();
    } finally {
      await manifestHandle.close();
    }
    ensureNotAborted(options.signal);
    await rename(staging, finalDirectory);
    return {
      checkpointId: entry.id,
      directory: finalDirectory,
      repository: entry.repository,
      revision: entry.revision,
      files: manifest.files,
      totalBytes: manifest.totalBytes,
      manifestPath: join(finalDirectory, "wicked-checkpoint-manifest.json"),
    };
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}
