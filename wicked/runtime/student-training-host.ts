import { lstat, mkdir, readdir, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { getTrainingCheckpoint } from "./training-checkpoint-catalog";
import type { ExpectedStudentAdapterBase } from "./student-adapter-manifest";
import { ProcessStudentTrainingBackend, type StudentTrainingProgress } from "./student-training-worker";

export interface CatalogStudentTrainingHostOptions {
  /** Existing application-owned data directory. It is never inferred from a prompt. */
  appDataDirectory: string;
  /** Explicitly provisioned Python environment directory; no packages are installed here. */
  pythonEnvironmentDirectory: string;
  /** Explicitly packaged worker directory containing worker.py. */
  workerPackageDirectory: string;
  /** Explicitly provisioned interpreter, required to be inside pythonEnvironmentDirectory. */
  pythonExecutable: string;
  /** Existing checkpoint storage directory populated by downloadTrainingCheckpoint. */
  checkpointStorageDirectory: string;
  checkpointId: string;
  readinessTimeoutMs?: number;
  trainingTimeoutMs?: number;
  /** Receives validated, bounded progress emitted by the offline worker on stderr. */
  onProgress?: (progress: StudentTrainingProgress) => void;
}

/** Paths are canonicalized before checking containment; symlinked files are rejected. */
function within(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}

async function existingDirectory(path: string, label: string): Promise<string> {
  if (!isAbsolute(path) || path.includes("\0")) throw new TypeError(label + " must be an absolute path.");
  const info = await lstat(path);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(label + " must be a real directory, not a symlink.");
  return realpath(path);
}

async function existingFile(path: string, label: string, root: string): Promise<string> {
  if (!isAbsolute(path) || path.includes("\0")) throw new TypeError(label + " must be an absolute path.");
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error(label + " must be a regular file, not a symlink.");
  const canonical = await realpath(path);
  if (!within(root, canonical)) throw new Error(label + " escapes its approved directory.");
  return canonical;
}

async function validateCheckpoint(directory: string, expectedModelType: string): Promise<void> {
  const pending = [directory];
  let files = 0;
  let hasWeights = false;
  let hasConfig = false;
  while (pending.length) {
    const current = pending.pop()!;
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isSymbolicLink()) throw new Error("Training checkpoint contains a symbolic link.");
      if (entry.isDirectory()) {
        pending.push(path);
        continue;
      }
      if (!entry.isFile()) throw new Error("Training checkpoint contains an unsupported filesystem entry.");
      files++;
      if (files > 256) throw new Error("Training checkpoint contains too many files.");
      if (entry.name.toLowerCase().endsWith(".safetensors")) hasWeights = true;
      if (entry.name.toLowerCase() === "config.json") hasConfig = true;
    }
  }
  if (!hasWeights || !hasConfig) throw new Error("Pinned training checkpoint is incomplete; install it with the verified checkpoint downloader first.");
  let config: unknown;
  try {
    config = JSON.parse(await readFile(join(directory, "config.json"), "utf8")) as unknown;
  } catch {
    throw new Error("Training checkpoint config.json is missing, invalid, or unreadable.");
  }
  if (!config || typeof config !== "object" || Array.isArray(config) ||
      !("model_type" in config) || config.model_type !== expectedModelType) {
    throw new Error("Training checkpoint model_type does not match its immutable catalog identity.");
  }
}

/**
 * Builds the only supported host configuration for the bundled PEFT worker.
 * Model identity and worker arguments come exclusively from the immutable
 * catalog. The host never accepts a repository, revision, script argument,
 * dataset path, shell command, or artifact destination from UI text.
 */
export async function createCatalogStudentTrainingBackend(
  options: CatalogStudentTrainingHostOptions,
): Promise<{ backend: ProcessStudentTrainingBackend; expectedBaseModel: ExpectedStudentAdapterBase; artifactRoot: string }> {
  const checkpoint = getTrainingCheckpoint(options.checkpointId);
  const appDataRoot = await existingDirectory(options.appDataDirectory, "Application data directory");
  const pythonRoot = await existingDirectory(options.pythonEnvironmentDirectory, "Python environment directory");
  const workerRoot = await existingDirectory(options.workerPackageDirectory, "Worker package directory");
  const checkpointRoot = await existingDirectory(options.checkpointStorageDirectory, "Checkpoint storage directory");
  if (!within(appDataRoot, checkpointRoot)) throw new Error("Checkpoint storage must be inside the application data directory.");

  const checkpointDirectory = await existingDirectory(join(checkpointRoot, checkpoint.id), "Pinned checkpoint directory");
  if (!within(checkpointRoot, checkpointDirectory)) throw new Error("Pinned checkpoint resolves outside checkpoint storage.");
  await validateCheckpoint(checkpointDirectory, checkpoint.modelType);

  const pythonExecutable = await existingFile(resolve(options.pythonExecutable), "Python executable", pythonRoot);
  const workerScript = await existingFile(join(workerRoot, "worker.py"), "Training worker script", workerRoot);
  const artifactRoot = join(appDataRoot, "student-adapters");
  await mkdir(artifactRoot, { recursive: true, mode: 0o700 });
  const canonicalArtifactRoot = await realpath(artifactRoot);
  if (!within(appDataRoot, canonicalArtifactRoot)) throw new Error("Student adapter store escapes application data.");

  const args = [
    workerScript,
    "--checkpoint-dir", checkpointDirectory,
    "--artifact-root", canonicalArtifactRoot,
    "--catalog-id", checkpoint.id,
    "--repository", checkpoint.repository,
    "--revision", checkpoint.revision,
  ];
  const backend = new ProcessStudentTrainingBackend({
    executable: pythonExecutable,
    args,
    cwd: workerRoot,
    artifactRoot: canonicalArtifactRoot,
    env: {
      HF_HUB_OFFLINE: "1",
      TRANSFORMERS_OFFLINE: "1",
      HF_DATASETS_OFFLINE: "1",
      PYTHONNOUSERSITE: "1",
    },
    readinessTimeoutMs: options.readinessTimeoutMs,
    trainingTimeoutMs: options.trainingTimeoutMs,
    onProgress: options.onProgress,
  });
  return {
    backend,
    artifactRoot: canonicalArtifactRoot,
    expectedBaseModel: {
      catalogId: checkpoint.id,
      repository: checkpoint.repository,
      revision: checkpoint.revision,
    },
  };
}
