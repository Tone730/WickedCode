/**
 * Versioned compatibility metadata for immutable student adapter artifacts.
 *
 * A manifest records what a trainer produced; it does not itself prove that
 * the artifact is valid. Callers must verify the artifact bytes against
 * artifact.sha256 and validate the base checkpoint identity before conversion
 * or activation.
 */
export type StudentAdapterFormat = "peft-safetensors" | "gguf-lora";

export interface StudentAdapterManifest {
  schemaVersion: 1;
  adapterId: string;
  format: StudentAdapterFormat;
  baseModel: {
    catalogId: string;
    repository: string;
    revision: string;
  };
  artifact: {
    /** Relative path within this adapter's immutable version directory. */
    path: string;
    sha256: string;
    sizeBytes: number;
  };
  training: {
    backend: string;
    backendVersion: string;
    startedAt: number;
    completedAt: number;
  };
  evaluation: {
    benchmarkId: string;
    score: number;
    sampleCount: number;
    passedAt: number;
  };
  createdAt: number;
  /** Required for GGUF artifacts so runtime compatibility is explicit. */
  converter?: {
    name: "llama.cpp";
    revision: string;
    outputType: "f16" | "bf16" | "q8_0" | "f32";
  };
}

export interface ExpectedStudentAdapterBase {
  catalogId: string;
  repository: string;
  revision: string;
}

const ID = /^[a-z0-9][a-z0-9._-]{0,127}$/i;
const REPOSITORY = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const SHA256 = /^[a-f0-9]{64}$/i;
const REVISION = /^[a-f0-9]{40}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function safeRelativeArtifactPath(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.trim() !== value ||
      value.startsWith("/") || value.includes("\\") || /^[a-z]:/i.test(value)) return false;
  const parts = value.split("/");
  return parts.every((part) => part.length > 0 && part !== "." && part !== "..");
}

function finiteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** Validate untrusted JSON and return a normalized, detached manifest value. */
export function validateStudentAdapterManifest(value: unknown): StudentAdapterManifest {
  if (!isRecord(value) || value.schemaVersion !== 1 ||
      typeof value.adapterId !== "string" || !ID.test(value.adapterId) ||
      !["peft-safetensors", "gguf-lora"].includes(String(value.format)) ||
      !isRecord(value.baseModel) || !isRecord(value.artifact) ||
      !isRecord(value.training) || !isRecord(value.evaluation)) {
    throw new Error("Student adapter manifest has an unsupported schema or invalid structure.");
  }

  const base = value.baseModel;
  const artifact = value.artifact;
  const training = value.training;
  const evaluation = value.evaluation;
  if (typeof base.catalogId !== "string" || !ID.test(base.catalogId) ||
      typeof base.repository !== "string" || !REPOSITORY.test(base.repository) ||
      typeof base.revision !== "string" || !REVISION.test(base.revision)) {
    throw new Error("Student adapter manifest has an invalid pinned base-model identity.");
  }

  const expectedFile = value.format === "gguf-lora" ? "adapter.gguf" : "adapter_model.safetensors";
  if (!safeRelativeArtifactPath(artifact.path) || artifact.path !== expectedFile ||
      typeof artifact.sha256 !== "string" || !SHA256.test(artifact.sha256) ||
      !Number.isSafeInteger(artifact.sizeBytes) || Number(artifact.sizeBytes) <= 0 ||
      Number(artifact.sizeBytes) > 4 * 1024 * 1024 * 1024) {
    throw new Error("Student adapter manifest has an invalid artifact path, digest, or size.");
  }

  if (typeof training.backend !== "string" || !training.backend.trim() || training.backend.length > 128 ||
      typeof training.backendVersion !== "string" || !training.backendVersion.trim() || training.backendVersion.length > 128 ||
      !finiteNonNegative(training.startedAt) || !finiteNonNegative(training.completedAt) ||
      training.completedAt < training.startedAt) {
    throw new Error("Student adapter manifest has invalid training provenance.");
  }

  if (typeof evaluation.benchmarkId !== "string" || !ID.test(evaluation.benchmarkId) ||
      typeof evaluation.score !== "number" || !Number.isFinite(evaluation.score) ||
      evaluation.score < 0 || evaluation.score > 1 ||
      !Number.isSafeInteger(evaluation.sampleCount) || Number(evaluation.sampleCount) <= 0 ||
      !finiteNonNegative(evaluation.passedAt) || evaluation.passedAt < training.completedAt) {
    throw new Error("Student adapter manifest has invalid evaluation evidence.");
  }

  if (!finiteNonNegative(value.createdAt) || value.createdAt < evaluation.passedAt) {
    throw new Error("Student adapter manifest has an invalid creation timestamp or predates its evaluation.");
  }

  let converter: StudentAdapterManifest["converter"];
  if (value.format === "gguf-lora") {
    if (!isRecord(value.converter) || value.converter.name !== "llama.cpp" ||
        typeof value.converter.revision !== "string" || !REVISION.test(value.converter.revision) ||
        !["f16", "bf16", "q8_0", "f32"].includes(String(value.converter.outputType))) {
      throw new Error("GGUF LoRA manifest requires pinned llama.cpp converter provenance.");
    }
    converter = {
      name: "llama.cpp",
      revision: value.converter.revision,
      outputType: value.converter.outputType as "f16" | "bf16" | "q8_0" | "f32",
    };
  } else if (value.converter !== undefined) {
    throw new Error("Safetensors adapters cannot claim GGUF converter provenance.");
  }

  return {
    schemaVersion: 1,
    adapterId: value.adapterId,
    format: value.format as StudentAdapterFormat,
    baseModel: { catalogId: base.catalogId, repository: base.repository, revision: base.revision },
    artifact: {
      path: artifact.path,
      sha256: artifact.sha256.toLowerCase(),
      sizeBytes: Number(artifact.sizeBytes),
    },
    training: {
      backend: training.backend,
      backendVersion: training.backendVersion,
      startedAt: Number(training.startedAt),
      completedAt: Number(training.completedAt),
    },
    evaluation: {
      benchmarkId: evaluation.benchmarkId,
      score: evaluation.score,
      sampleCount: Number(evaluation.sampleCount),
      passedAt: Number(evaluation.passedAt),
    },
    createdAt: Number(value.createdAt),
    ...(converter ? { converter } : {}),
  };
}

/** Reject an adapter trained against any other catalog checkpoint revision. */
export function assertStudentAdapterBaseCompatibility(
  manifest: StudentAdapterManifest,
  expected: ExpectedStudentAdapterBase,
): void {
  if (manifest.baseModel.catalogId !== expected.catalogId ||
      manifest.baseModel.repository !== expected.repository ||
      manifest.baseModel.revision !== expected.revision) {
    throw new Error("Student adapter is incompatible with the selected base-model checkpoint.");
  }
}

/** llama-server --lora accepts the converted GGUF artifact, never PEFT Safetensors. */
export function getLlamaServerLoraArtifact(manifest: StudentAdapterManifest): string {
  if (manifest.format !== "gguf-lora" || !manifest.converter) {
    throw new Error("Only a verified GGUF LoRA adapter can be supplied to llama-server.");
  }
  return manifest.artifact.path;
}
