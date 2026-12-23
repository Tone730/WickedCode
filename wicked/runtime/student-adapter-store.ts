import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, open, readFile, realpath, rename, rm, unlink } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import type { StudentAdapter, StudentAdapterStore } from "./student-training-pipeline";
import { validateStudentAdapterManifest, type StudentAdapterManifest } from "./student-adapter-manifest";

interface ActivePointer {
  schemaVersion: 1;
  adapter: StudentAdapter | null;
}

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/i;
const HASH_PATTERN = /^[a-f0-9]{64}$/i;
const MAX_ARTIFACT_BYTES = 4 * 1024 * 1024 * 1024;

function isWithin(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== "..");
}

function validateAdapter(value: unknown): StudentAdapter {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Adapter metadata is invalid.");
  const adapter = value as Record<string, unknown>;
  if (typeof adapter.id !== "string" || !ID_PATTERN.test(adapter.id) ||
      typeof adapter.artifactPath !== "string" || !adapter.artifactPath ||
      adapter.artifactPath.startsWith("/") || adapter.artifactPath.includes("\\") ||
      /^[a-z]:/i.test(adapter.artifactPath) ||
      adapter.artifactPath.split("/").some((part) => !part || part === "." || part === "..") ||
      !HASH_PATTERN.test(String(adapter.sha256)) ||
      !Number.isFinite(adapter.createdAt) || Number(adapter.createdAt) < 0) {
    throw new Error("Adapter metadata contains unsafe or invalid fields.");
  }
  const prefix = adapter.id + "/";
  const filename = adapter.artifactPath.startsWith(prefix) ? adapter.artifactPath.slice(prefix.length) : "";
  if (!["adapter.bin", "adapter_model.safetensors", "adapter.gguf"].includes(filename)) {
    throw new Error("Adapter artifact path must use a supported immutable artifact filename.");
  }
  let manifest: StudentAdapterManifest | undefined;
  if (adapter.manifest !== undefined) {
    manifest = validateStudentAdapterManifest(adapter.manifest);
    if (manifest.adapterId !== adapter.id || manifest.artifact.path !== filename ||
        manifest.artifact.sha256.toLowerCase() !== String(adapter.sha256).toLowerCase()) {
      throw new Error("Adapter metadata does not match its compatibility manifest.");
    }
  } else if (filename !== "adapter.bin") {
    throw new Error("Typed adapter artifacts require a compatibility manifest.");
  }
  return {
    id: adapter.id,
    artifactPath: adapter.artifactPath,
    sha256: String(adapter.sha256).toLowerCase(),
    createdAt: Number(adapter.createdAt),
    ...(manifest ? { manifest } : {}),
  };
}

/**
 * Filesystem-backed, immutable student adapter versions.
 *
 * Artifacts are staged below the managed root and atomically renamed into their
 * final version directory. The active pointer is replaced atomically only after
 * the artifact has been re-opened and its digest verified.
 */
export class PersistentStudentAdapterStore implements StudentAdapterStore {
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly directoryPath: string) {}

  private exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation, operation);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  private async root(): Promise<string> {
    const root = resolve(this.directoryPath);
    await mkdir(root, { recursive: true, mode: 0o700 });
    return realpath(root);
  }

  private async adapterFile(adapter: StudentAdapter): Promise<string> {
    const safe = validateAdapter(adapter);
    const root = await this.root();
    const file = resolve(root, ...safe.artifactPath.split("/"));
    if (!isWithin(root, file) || file === root) throw new Error("Adapter artifact escapes the managed store.");
    const segments = safe.artifactPath.split("/");
    let current = root;
    for (const segment of segments) {
      current = join(current, segment);
      const stat = await lstat(current);
      if (stat.isSymbolicLink()) throw new Error("Adapter artifact paths cannot contain symbolic links.");
    }
    const stat = await lstat(file);
    if (!stat.isFile()) throw new Error("Adapter artifact must be a regular file.");
    const canonical = await realpath(file);
    if (!isWithin(root, canonical)) throw new Error("Adapter artifact resolves outside the managed store.");
    return canonical;
  }

  async publishCandidate(id: string, artifact: Uint8Array, createdAt = Date.now()): Promise<StudentAdapter> {
    return this.exclusive(async () => {
      if (!ID_PATTERN.test(id)) throw new Error("Invalid adapter ID.");
      if (!(artifact instanceof Uint8Array) || artifact.byteLength === 0 || artifact.byteLength > MAX_ARTIFACT_BYTES) {
        throw new Error("Adapter artifact is empty or exceeds the 4 GiB safety limit.");
      }
      if (!Number.isFinite(createdAt) || createdAt < 0) throw new Error("Invalid adapter creation time.");
      const artifactBytes = new Uint8Array(artifact);
      const root = await this.root();
      const finalDirectory = join(root, id);
      try {
        await lstat(finalDirectory);
        throw new Error("Adapter IDs are immutable and cannot be reused.");
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
      }
      const staging = join(root, "." + id + "." + randomUUID() + ".staging");
      try {
        await mkdir(staging, { mode: 0o700 });
        const artifactPath = join(staging, "adapter.bin");
        const handle = await open(artifactPath, "wx", 0o600);
        try {
          await handle.writeFile(artifactBytes);
          await handle.sync();
        } finally {
          await handle.close();
        }
        await rename(staging, finalDirectory);
      } catch (error) {
        await rm(staging, { recursive: true, force: true }).catch(() => undefined);
        throw error;
      }
      return {
        id,
        artifactPath: id + "/adapter.bin",
        sha256: createHash("sha256").update(artifactBytes).digest("hex"),
        createdAt,
      };
    });
  }

  async publishCandidateWithManifest(manifestInput: StudentAdapterManifest, artifact: Uint8Array): Promise<StudentAdapter> {
    return this.exclusive(async () => {
      const manifest = validateStudentAdapterManifest(manifestInput);
      if (!(artifact instanceof Uint8Array) || artifact.byteLength === 0 || artifact.byteLength > MAX_ARTIFACT_BYTES) {
        throw new Error("Adapter artifact is empty or exceeds the 4 GiB safety limit.");
      }
      if (artifact.byteLength !== manifest.artifact.sizeBytes) {
        throw new Error("Adapter artifact size does not match its compatibility manifest.");
      }
      const bytes = new Uint8Array(artifact);
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (digest !== manifest.artifact.sha256) {
        throw new Error("Adapter artifact checksum does not match its compatibility manifest.");
      }
      const root = await this.root();
      const finalDirectory = join(root, manifest.adapterId);
      try {
        await lstat(finalDirectory);
        throw new Error("Adapter IDs are immutable and cannot be reused.");
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
      }
      const staging = join(root, "." + manifest.adapterId + "." + randomUUID() + ".staging");
      try {
        await mkdir(staging, { mode: 0o700 });
        const artifactHandle = await open(join(staging, manifest.artifact.path), "wx", 0o600);
        try { await artifactHandle.writeFile(bytes); await artifactHandle.sync(); }
        finally { await artifactHandle.close(); }
        const manifestHandle = await open(join(staging, "manifest.json"), "wx", 0o600);
        try { await manifestHandle.writeFile(JSON.stringify(manifest), "utf8"); await manifestHandle.sync(); }
        finally { await manifestHandle.close(); }
        await rename(staging, finalDirectory);
      } catch (error) {
        await rm(staging, { recursive: true, force: true }).catch(() => undefined);
        throw error;
      }
      return {
        id: manifest.adapterId,
        artifactPath: manifest.adapterId + "/" + manifest.artifact.path,
        sha256: digest,
        createdAt: manifest.createdAt,
        manifest,
      };
    });
  }

  /**
   * Imports a converter output without buffering the GGUF in RAM. The source is
   * streamed into a private staging directory while its size and SHA-256 are
   * checked against the immutable manifest; only then is the version published
   * with an atomic same-volume rename.
   */
  async publishCandidateFromFileWithManifest(
    manifestInput: StudentAdapterManifest,
    sourcePath: string,
  ): Promise<StudentAdapter> {
    return this.exclusive(async () => {
      const manifest = validateStudentAdapterManifest(manifestInput);
      if (typeof sourcePath !== "string" || !sourcePath || !resolve(sourcePath).startsWith(sep) && !/^[A-Za-z]:[\\\\/]/.test(sourcePath)) {
        throw new Error("Adapter import source must be an absolute local file path.");
      }
      const source = resolve(sourcePath);
      const sourceInfo = await lstat(source);
      if (!sourceInfo.isFile() || sourceInfo.isSymbolicLink() ||
          sourceInfo.size !== manifest.artifact.sizeBytes ||
          sourceInfo.size <= 0 || sourceInfo.size > MAX_ARTIFACT_BYTES) {
        throw new Error("Converted adapter source must be a regular file matching the manifest size and limit.");
      }
      const root = await this.root();
      const finalDirectory = join(root, manifest.adapterId);
      try {
        await lstat(finalDirectory);
        throw new Error("Adapter IDs are immutable and cannot be reused.");
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
      }
      const staging = join(root, "." + manifest.adapterId + "." + randomUUID() + ".staging");
      try {
        await mkdir(staging, { mode: 0o700 });
        const artifactHandle = await open(join(staging, manifest.artifact.path), "wx", 0o600);
        const hash = createHash("sha256");
        let copied = 0;
        try {
          for await (const chunk of createReadStream(source, { highWaterMark: 1024 * 1024 })) {
            copied += chunk.byteLength;
            if (copied > manifest.artifact.sizeBytes || copied > MAX_ARTIFACT_BYTES) {
              throw new Error("Converted adapter changed or exceeded its declared size during import.");
            }
            hash.update(chunk);
            await artifactHandle.write(chunk);
          }
          await artifactHandle.sync();
        } finally {
          await artifactHandle.close();
        }
        const after = await lstat(source);
        const digest = hash.digest("hex");
        if (copied !== manifest.artifact.sizeBytes || after.size !== sourceInfo.size ||
            after.mtimeMs !== sourceInfo.mtimeMs || digest !== manifest.artifact.sha256) {
          throw new Error("Converted adapter bytes changed or failed manifest SHA-256 verification during import.");
        }
        const manifestHandle = await open(join(staging, "manifest.json"), "wx", 0o600);
        try {
          await manifestHandle.writeFile(JSON.stringify(manifest), "utf8");
          await manifestHandle.sync();
        } finally {
          await manifestHandle.close();
        }
        await rename(staging, finalDirectory);
        return {
          id: manifest.adapterId,
          artifactPath: manifest.adapterId + "/" + manifest.artifact.path,
          sha256: digest,
          createdAt: manifest.createdAt,
          manifest,
        };
      } catch (error) {
        await rm(staging, { recursive: true, force: true }).catch(() => undefined);
        throw error;
      }
    });
  }

  async verify(candidate: StudentAdapter): Promise<boolean> {
    let handle: Awaited<ReturnType<typeof open>> | undefined;
    try {
      const safe = validateAdapter(candidate);
      if (safe.manifest) {
        const root = await this.root();
        const manifestPath = join(root, safe.id, "manifest.json");
        const manifestStat = await lstat(manifestPath);
        if (!manifestStat.isFile() || manifestStat.isSymbolicLink() || manifestStat.size > 64 * 1024) return false;
        const storedManifest = validateStudentAdapterManifest(JSON.parse(await readFile(manifestPath, "utf8")));
        if (JSON.stringify(storedManifest) !== JSON.stringify(safe.manifest)) return false;
      }
      const path = await this.adapterFile(safe);
      // Inspect the opened file itself, not only the earlier path lookup. This
      // bounds verification memory and rejects oversized/tampered files before
      // reading their contents.
      handle = await open(path, "r");
      const initial = await handle.stat();
      if (!initial.isFile() || initial.size <= 0 || initial.size > MAX_ARTIFACT_BYTES) return false;

      const hash = createHash("sha256");
      const buffer = Buffer.allocUnsafe(1024 * 1024);
      let position = 0;
      while (position < initial.size) {
        const length = Math.min(buffer.length, initial.size - position);
        const { bytesRead } = await handle.read(buffer, 0, length, position);
        if (bytesRead <= 0) return false;
        hash.update(buffer.subarray(0, bytesRead));
        position += bytesRead;
      }
      const final = await handle.stat();
      if (final.size !== initial.size || final.mtimeMs !== initial.mtimeMs) return false;
      return hash.digest("hex") === safe.sha256;
    } catch {
      return false;
    } finally {
      await handle?.close().catch(() => undefined);
    }
  }

  async getActive(): Promise<StudentAdapter | null> {
    const root = await this.root();
    let value: unknown;
    try {
      value = JSON.parse(await readFile(join(root, "active.json"), "utf8"));
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
      throw error;
    }
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        (value as Record<string, unknown>).schemaVersion !== 1 ||
        !("adapter" in value)) throw new Error("Active adapter pointer is corrupt.");
    const adapterValue = (value as ActivePointer).adapter;
    if (adapterValue === null) return null;
    const adapter = validateAdapter(adapterValue);
    if (!(await this.verify(adapter))) throw new Error("Active adapter is missing or failed checksum verification.");
    return adapter;
  }

  async promote(candidate: StudentAdapter): Promise<void> {
    return this.exclusive(async () => {
      const safe = validateAdapter(candidate);
      if (!(await this.verify(safe))) throw new Error("Cannot promote an unverified adapter artifact.");
      await this.writePointer({ schemaVersion: 1, adapter: safe });
    });
  }

  async restore(previous: StudentAdapter | null): Promise<void> {
    return this.exclusive(async () => {
      if (previous !== null) {
        const safe = validateAdapter(previous);
        if (!(await this.verify(safe))) throw new Error("Cannot restore an adapter that fails verification.");
        await this.writePointer({ schemaVersion: 1, adapter: safe });
      } else {
        await this.writePointer({ schemaVersion: 1, adapter: null });
      }
    });
  }

  private async writePointer(pointer: ActivePointer): Promise<void> {
    const root = await this.root();
    const destination = join(root, "active.json");
    const temporary = join(root, ".active." + randomUUID() + ".tmp");
    let handle: Awaited<ReturnType<typeof open>> | undefined;
    try {
      handle = await open(temporary, "wx", 0o600);
      await handle.writeFile(JSON.stringify(pointer), "utf8");
      await handle.sync();
      await handle.close();
      handle = undefined;
      await rename(temporary, destination);
    } catch (error) {
      if (handle) await handle.close().catch(() => undefined);
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  }
}
