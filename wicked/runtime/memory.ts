export type MemoryConfidence = "high" | "medium" | "low" | "unknown";
export type FitAssessment = "fits" | "tight" | "exceeds" | "unknown";

export interface ModelMemoryMetadata {
  /** Actual model file size in bytes (preferred; e.g. GGUF file size). */
  fileSizeBytes?: number;
  /** Parameter count in billions, used only when file size is unavailable. */
  parametersBillions?: number;
  /** Quantization weight bits, e.g. 4 for Q4. */
  weightBits?: number;
  layers?: number;
  /** Number of key/value heads. */
  kvHeads?: number;
  /** Per-head dimension. */
  headDimension?: number;
  contextTokens?: number;
  /** KV cache element size in bytes: 2 for FP16, 1 for 8-bit, 0.5 for 4-bit. */
  kvBytesPerElement?: number;
}

export interface MemoryBudget {
  /** Usable memory budget after OS/application reserve, in GiB. */
  systemRamGiB: number;
  /** Usable GPU memory budget after display/runtime reserve, in GiB. */
  vramGiB: number;
  /** Fraction of model weights intended for GPU offload, from 0 to 1. */
  gpuOffloadFraction?: number;
  /** Additional runtime allocation in GiB, if known. */
  runtimeOverheadGiB?: number;
}

export interface MemoryEstimate {
  weightGiB: number | null;
  kvCacheGiB: number | null;
  runtimeOverheadGiB: number;
  totalGiB: number | null;
  gpuGiB: number | null;
  systemGiB: number | null;
  confidence: MemoryConfidence;
  gpuAssessment: FitAssessment;
  systemAssessment: FitAssessment;
  notes: string[];
}

const GIB = 1024 ** 3;

function finitePositive(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

function assess(required: number | null, available: number): FitAssessment {
  if (required === null) return "unknown";
  if (required > available) return "exceeds";
  if (required > available * 0.85) return "tight";
  return "fits";
}

/**
 * Conservative planning estimate, not a guarantee that a backend can load a model.
 * Actual file size is preferred because quantization formats have metadata/scales overhead.
 */
export function estimateModelMemory(
  model: ModelMemoryMetadata,
  budget: MemoryBudget,
): MemoryEstimate {
  const notes: string[] = [];
  const offload = budget.gpuOffloadFraction ?? 1;
  if (!Number.isFinite(offload) || offload < 0 || offload > 1) {
    throw new RangeError("gpuOffloadFraction must be between 0 and 1");
  }
  if (!finitePositive(budget.systemRamGiB) || !Number.isFinite(budget.vramGiB) || budget.vramGiB < 0) {
    throw new RangeError("Memory budgets must be finite and non-negative (system RAM must be positive)");
  }

  let weightGiB: number | null = null;
  let confidence: MemoryConfidence = "unknown";
  if (finitePositive(model.fileSizeBytes)) {
    weightGiB = model.fileSizeBytes / GIB;
    confidence = "high";
    notes.push("Weight estimate uses the supplied on-disk model file size.");
  } else if (finitePositive(model.parametersBillions) && finitePositive(model.weightBits)) {
    // Raw packed weights plus a modest allowance for quantization metadata/scales.
    weightGiB = (model.parametersBillions * 1e9 * model.weightBits / 8 / GIB) * 1.12;
    confidence = "medium";
    notes.push("Weight estimate is derived from parameter count and bit width; actual formats vary.");
  } else {
    notes.push("Weight memory is unknown: provide the actual file size or parameter count and quantization.");
  }

  let kvCacheGiB: number | null = null;
  if (
    finitePositive(model.layers) &&
    finitePositive(model.kvHeads) &&
    finitePositive(model.headDimension) &&
    finitePositive(model.contextTokens) &&
    finitePositive(model.kvBytesPerElement)
  ) {
    // K and V tensors, for every layer, token, KV head, and head dimension.
    kvCacheGiB =
      (2 * model.layers * model.contextTokens * model.kvHeads *
        model.headDimension * model.kvBytesPerElement) / GIB;
  } else {
    notes.push("KV-cache estimate is unknown until layer, KV-head, head-dimension, context, and cache dtype metadata are supplied.");
    if (confidence === "high") confidence = "medium";
  }

  const overhead = budget.runtimeOverheadGiB ?? 1;
  if (!Number.isFinite(overhead) || overhead < 0) {
    throw new RangeError("runtimeOverheadGiB must be finite and non-negative");
  }
  const totalGiB = weightGiB === null || kvCacheGiB === null
    ? null
    : weightGiB + kvCacheGiB + overhead;
  const gpuGiB = totalGiB === null ? null : totalGiB * offload;
  const systemGiB = totalGiB === null ? null : totalGiB - gpuGiB;

  if (totalGiB !== null && offload < 1) {
    notes.push("GPU/system split is a planning approximation; backend layer placement and staging buffers vary.");
  }
  if (totalGiB !== null) {
    notes.push("Does not include all backend-specific fragmentation, graph, or temporary workspace allocations.");
  }

  return {
    weightGiB,
    kvCacheGiB,
    runtimeOverheadGiB: overhead,
    totalGiB,
    gpuGiB,
    systemGiB,
    confidence,
    gpuAssessment: assess(gpuGiB, budget.vramGiB),
    systemAssessment: assess(systemGiB, budget.systemRamGiB),
    notes,
  };
}
