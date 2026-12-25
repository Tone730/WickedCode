/**
 * Optional, training-ready Hugging Face checkpoints.
 *
 * These are deliberately separate from the bundled GGUF inference models:
 * common Transformers/PEFT/Unsloth training workflows need the original
 * Safetensors weights and tokenizer/config files. Nothing in this catalog is
 * downloaded or installed automatically.
 */
export interface TrainingCheckpointDefinition {
  id: string;
  displayName: string;
  repository: string;
  /** Immutable Hugging Face commit SHA; never use a moving branch such as main. */
  revision: string;
  license: "apache-2.0";
  format: "safetensors";
  /** Expected Transformers config.json model_type for checkpoint identity validation. */
  modelType: "qwen2" | "llama";
  estimatedDownloadBytes: number;
  gated: false;
  trustRemoteCode: false;
  trainingProfile: "small-lora";
  allowPatterns: readonly string[];
}

const COMMON_ALLOW_PATTERNS = [
  "*.safetensors",
  "*.json",
  "*.model",
  "*.txt",
  "*.tiktoken",
] as const;

/**
 * The revisions below are immutable snapshots. Estimates are for planning
 * disk space only; the downloader must still check available space and actual
 * Hub file metadata before starting a transfer.
 */
export const TRAINING_CHECKPOINT_CATALOG: readonly TrainingCheckpointDefinition[] = [
  {
    id: "qwen2.5-coder-1.5b-instruct",
    displayName: "Qwen2.5-Coder 1.5B Instruct (training checkpoint)",
    repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
    revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
    license: "apache-2.0",
    format: "safetensors",
    modelType: "qwen2",
    estimatedDownloadBytes: 3_100_000_000,
    gated: false,
    trustRemoteCode: false,
    trainingProfile: "small-lora",
    allowPatterns: COMMON_ALLOW_PATTERNS,
  },
  {
    id: "smollm2-1.7b-instruct",
    displayName: "SmolLM2 1.7B Instruct (training checkpoint)",
    repository: "HuggingFaceTB/SmolLM2-1.7B-Instruct",
    revision: "31b70e2e869a7173562077fd711b654946d38674",
    license: "apache-2.0",
    format: "safetensors",
    modelType: "llama",
    estimatedDownloadBytes: 3_422_777_952,
    gated: false,
    trustRemoteCode: false,
    trainingProfile: "small-lora",
    allowPatterns: COMMON_ALLOW_PATTERNS,
  },
] as const;

const ID_PATTERN = /^[a-z0-9][a-z0-9.-]{2,95}$/;
const REPOSITORY_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const REVISION_PATTERN = /^[a-f0-9]{40}$/;

function assertCatalogEntry(entry: TrainingCheckpointDefinition): void {
  if (!ID_PATTERN.test(entry.id) ||
      !REPOSITORY_PATTERN.test(entry.repository) ||
      !REVISION_PATTERN.test(entry.revision) ||
      entry.license !== "apache-2.0" ||
      entry.format !== "safetensors" ||
      !["qwen2", "llama"].includes(entry.modelType) ||
      entry.gated !== false ||
      entry.trustRemoteCode !== false ||
      !Number.isSafeInteger(entry.estimatedDownloadBytes) ||
      entry.estimatedDownloadBytes <= 0 ||
      entry.allowPatterns.length === 0 ||
      entry.allowPatterns.some((pattern) =>
        pattern.startsWith("/") || pattern.includes("..") || pattern.includes("\\") || pattern.includes("\0"),
      )) {
    throw new Error("Training checkpoint catalog contains an invalid or unsafe entry.");
  }
}

export function listTrainingCheckpoints(): readonly TrainingCheckpointDefinition[] {
  return TRAINING_CHECKPOINT_CATALOG;
}

export function getTrainingCheckpoint(id: string): TrainingCheckpointDefinition {
  const entry = TRAINING_CHECKPOINT_CATALOG.find((candidate) => candidate.id === id);
  if (!entry) throw new Error("Unknown training checkpoint: " + id);
  assertCatalogEntry(entry);
  return {
    ...entry,
    allowPatterns: [...entry.allowPatterns],
  };
}

/** Returns only fixed, catalog-owned Hub coordinates and file filters. */
export function createTrainingCheckpointDownloadPlan(id: string): {
  repository: string;
  revision: string;
  allowPatterns: string[];
  estimatedDownloadBytes: number;
  trustRemoteCode: false;
} {
  const entry = getTrainingCheckpoint(id);
  return {
    repository: entry.repository,
    revision: entry.revision,
    allowPatterns: [...entry.allowPatterns],
    estimatedDownloadBytes: entry.estimatedDownloadBytes,
    trustRemoteCode: false,
  };
}
