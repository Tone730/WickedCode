import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, rename, rm, statfs } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { getTrainingCheckpoint, type TrainingCheckpointDefinition } from "./training-checkpoint-catalog";
import { TRUSTED_MODEL_DOWNLOAD_HOSTS } from "./install-state";

const API = "https://huggingface.co/api/models/";
const MAX_FILES = 256;
const MAX_FILE_BYTES = 8 * 1024 * 1024 * 1024;
const MAX_TOTAL_BYTES = 16 * 1024 * 1024 * 1024;

interface HubSibling {
  rfilename?: unknown;
  size?: unknown;
  blobId?: unknown;
  lfs?: { oid?: unknown; size?: unknown };
}
interface HubModel {
  id?: unknown;
  sha?: unknown;
  private?: unknown;
  gated?: unknown;
  tags?: unknown;
  siblings?: unknown;
}
export type TrainingCheckpointFetch = (url: string, init: RequestInit) => Promise<Response>;
export interface TrainingCheckpointProgress {
  checkpointId: string;
  file: string;
  filesCompleted: number;
  filesTotal: number;
  bytesReceived: number;
  totalBytes: number;
  progress: number;
}
export interface InstalledTrainingCheckpoint {
  checkpointId: string;
  directory: string;
  files: number;
  bytes: number;
  manifest: Array<{ path: string; sizeBytes: number; sha256: string; gitBlobId: string }>;
}
export interface TrainingCheckpointDownloadOptions {
  checkpointId: string;
  storageDirectory: string;
  signal?: AbortSignal;
  fetcher?: TrainingCheckpointFetch;
  onProgress?: (progress: TrainingCheckpointProgress) => void;
}

function isSafeRelativePath(value: string): boolean {
  return value.length > 0 && value.length <= 512 && !value.includes("\\\\") &&
    !value.startsWith("/") && !value.includes("\\0") &&
    value.split("/").every((part) => part.length > 0 && part !== "." && part !== ".." && !part.includes(":"));
}
function matchesAllowPattern(path: string, patterns: readonly string[]): boolean {
  const name = path.split("/").at(-1) ?? "";
  return patterns.some((pattern) => pattern.startsWith("*.") && name.toLowerCase().endsWith(pattern.slice(1).toLowerCase()));
}
function parseSha256(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^(?:sha256:)?([a-f0-9]{64})$/i.exec(value);
  return match?.[1].toLowerCase();
}
function parseGitBlobId(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-f0-9]{40}$/i.test(value) ? value.toLowerCase() : undefined;
}
function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Training checkpoint download cancelled.", "AbortError");
}

async function fetchPinnedManifest(
  checkpoint: TrainingCheckpointDefinition,
  fetcher: TrainingCheckpointFetch,
  signal?: AbortSignal,
): Promise<Array<{ path: string; size: number; sha256?: string; gitBlobId: string }>> {
  const repo = checkpoint.repository.split("/").map(encodeURIComponent).join("/");
  const url = new URL(repo + "/revision/" + checkpoint.revision, API);
  url.searchParams.set("blobs", "true");
  const response = await fetcher(url.toString(), { method: "GET", redirect: "error", signal, headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Training checkpoint metadata request failed with HTTP " + response.status + ".");
  const model = await response.json() as HubModel;
  const hasApacheLicense = Array.isArray(model.tags) && model.tags.includes("license:apache-2.0");
  if (model.id !== checkpoint.repository || model.sha !== checkpoint.revision || model.private === true ||
      model.gated === true || typeof model.gated === "string" || !hasApacheLicense || !Array.isArray(model.siblings)) {
    throw new Error("Hub metadata did not match the catalog's public, pinned checkpoint revision.");
  }
  const files: Array<{ path: string; size: number; sha256?: string; gitBlobId: string }> = [];
  let total = 0;
  for (const raw of model.siblings as HubSibling[]) {
    if (typeof raw.rfilename !== "string" || !isSafeRelativePath(raw.rfilename) ||
        !matchesAllowPattern(raw.rfilename, checkpoint.allowPatterns)) continue;
    const size = raw.lfs?.size ?? raw.size;
    const gitBlobId = parseGitBlobId(raw.blobId);
    const sha256 = parseSha256(raw.lfs?.oid);
    if (!Number.isSafeInteger(size) || (size as number) <= 0 || (size as number) > MAX_FILE_BYTES || !gitBlobId) {
      throw new Error("A catalog-selected checkpoint file is missing a valid size or Git blob identity: " + raw.rfilename);
    }
    if (raw.lfs && !sha256) throw new Error("A large checkpoint file is missing its SHA-256 LFS identity: " + raw.rfilename);
    total += size as number;
    if (!Number.isSafeInteger(total) || total > MAX_TOTAL_BYTES) throw new Error("Checkpoint exceeds the 16 GiB safety limit.");
    files.push({ path: raw.rfilename, size: size as number, ...(sha256 ? { sha256 } : {}), gitBlobId });
    if (files.length > MAX_FILES) throw new Error("Checkpoint contains too many selected files.");
  }
  if (!files.some((file) => file.path.toLowerCase().endsWith(".safetensors"))) {
    throw new Error("Pinned checkpoint manifest contains no Safetensors weights.");
  }
  if (!files.some((file) => /(^|\/)(config|tokenizer|special_tokens_map)\.json$/i.test(file.path))) {
    throw new Error("Pinned checkpoint manifest is missing required model or tokenizer configuration.");
  }
  return files;
}

async function fetchFile(
  url: string,
  fetcher: TrainingCheckpointFetch,
  signal?: AbortSignal,
): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= 3; hop++) {
    assertNotAborted(signal);
    const response = await fetcher(current, { method: "GET", redirect: "manual", signal, headers: { "Accept-Encoding": "identity" } });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get("location");
    await response.body?.cancel().catch(() => undefined);
    if (!location || hop === 3) throw new Error("Checkpoint file redirect is missing or exceeds the redirect limit.");
    const next = new URL(location, current);
    if (next.protocol !== "https:" || next.username || next.password || (next.port && next.port !== "443") ||
        !TRUSTED_MODEL_DOWNLOAD_HOSTS.has(next.hostname.toLowerCase())) {
      throw new Error("Checkpoint file redirect left the trusted HTTPS model hosts.");
    }
    current = next.toString();
  }
  throw new Error("Checkpoint file redirect limit exceeded.");
}

/**
 * Downloads only catalog-owned immutable checkpoints. Files are streamed into a
 * private staging tree, checked against both Git blob identity and LFS SHA-256,
 * then published with one same-volume directory rename. Partial downloads are
 * discarded; resumable range requests are intentionally not enabled.
 */
export async function downloadTrainingCheckpoint(
  options: TrainingCheckpointDownloadOptions,
): Promise<InstalledTrainingCheckpoint> {
  const checkpoint = getTrainingCheckpoint(options.checkpointId);
  const fetcher = options.fetcher ?? fetch;
  const root = resolve(options.storageDirectory);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const finalDirectory = join(root, checkpoint.id);
  const staging = join(root, "." + checkpoint.id + "." + randomUUID() + ".staging");
  let stagingCreated = false;
  try {
    assertNotAborted(options.signal);
    const files = await fetchPinnedManifest(checkpoint, fetcher, options.signal);
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    const disk = await statfs(root);
    const availableBytes = Number(disk.bavail) * Number(disk.bsize);
    if (!Number.isSafeInteger(availableBytes) || availableBytes < totalBytes + 512 * 1024 * 1024) {
      throw new Error("Not enough free disk space for the checkpoint and safety margin.");
    }
    await mkdir(staging, { recursive: false, mode: 0o700 });
    stagingCreated = true;
    const manifest: InstalledTrainingCheckpoint["manifest"] = [];
    let completedBytes = 0;
    for (let index = 0; index < files.length; index++) {
      assertNotAborted(options.signal);
      const file = files[index];
      const repo = checkpoint.repository.split("/").map(encodeURIComponent).join("/");
      const encodedPath = file.path.split("/").map(encodeURIComponent).join("/");
      const url = "https://huggingface.co/" + repo + "/resolve/" + checkpoint.revision + "/" + encodedPath;
      const response = await fetchFile(url, fetcher, options.signal);
      if (!response.ok || !response.body) throw new Error("Checkpoint file request failed for " + file.path + " (HTTP " + response.status + ").");
      const headerLength = response.headers.get("content-length");
      if (headerLength && (!/^\d+$/.test(headerLength) || Number(headerLength) !== file.size)) {
        await response.body.cancel().catch(() => undefined);
        throw new Error("Checkpoint file content length did not match the pinned manifest: " + file.path);
      }
      const target = join(staging, file.path);
      if (!target.startsWith(staging + "/") && !target.startsWith(staging + "\\\\")) throw new Error("Unsafe checkpoint output path.");
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      const handle = await open(target, "wx", 0o600);
      const sha256 = createHash("sha256");
      const gitSha1 = createHash("sha1").update("blob " + file.size + "\0");
      const reader = response.body.getReader();
      let fileBytes = 0;
      try {
        while (true) {
          assertNotAborted(options.signal);
          const { done, value } = await reader.read();
          if (done) break;
          if (!value?.byteLength) continue;
          fileBytes += value.byteLength;
          if (fileBytes > file.size) throw new Error("Checkpoint file exceeded its pinned size: " + file.path);
          sha256.update(value);
          gitSha1.update(value);
          let offset = 0;
          while (offset < value.byteLength) {
            const write = await handle.write(value, offset, value.byteLength - offset, null);
            if (write.bytesWritten <= 0) throw new Error("Unable to write checkpoint file: " + file.path);
            offset += write.bytesWritten;
          }
          options.onProgress?.({
            checkpointId: checkpoint.id, file: file.path, filesCompleted: index,
            filesTotal: files.length, bytesReceived: completedBytes + fileBytes,
            totalBytes, progress: Math.min(99, Math.floor(((completedBytes + fileBytes) / totalBytes) * 100)),
          });
        }
      } catch (error) {
        await reader.cancel(error).catch(() => undefined);
        throw error;
      } finally {
        reader.releaseLock();
        await handle.sync();
        await handle.close();
      }
      if (fileBytes !== file.size || gitSha1.digest("hex") !== file.gitBlobId ||
          (file.sha256 && sha256.digest("hex") !== file.sha256)) {
        throw new Error("Checkpoint file integrity verification failed: " + file.path);
      }
      manifest.push({ path: file.path, sizeBytes: fileBytes, sha256: sha256.digest ? "" : "", gitBlobId: file.gitBlobId });
      manifest[manifest.length - 1].sha256 = file.sha256 ?? createHash("sha256").update(await BunlessReadFile(target)).digest("hex");
      completedBytes += fileBytes;
    }
    assertNotAborted(options.signal);
    try {
      await lstat(finalDirectory);
      throw new Error("This training checkpoint is already installed.");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await rename(staging, finalDirectory);
    stagingCreated = false;
    options.onProgress?.({
      checkpointId: checkpoint.id, file: "", filesCompleted: files.length, filesTotal: files.length,
      bytesReceived: totalBytes, totalBytes, progress: 100,
    });
    return { checkpointId: checkpoint.id, directory: finalDirectory, files: files.length, bytes: totalBytes, manifest };
  } catch (error) {
    if (stagingCreated) await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}
