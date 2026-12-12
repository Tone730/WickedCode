import { buildInferencePlan, type HardwareSnapshot } from "./profile";
import { estimateModelMemory, type MemoryEstimate, type ModelMemoryMetadata } from "./memory";
import { findLocalModels, type LocalModelPreset, type ModelTask } from "./model-catalog";

export interface ModelRecommendation {
  model: LocalModelPreset;
  estimate: MemoryEstimate;
  /** "unknown" means the catalog lacks a concrete artifact size/configuration. */
  readiness: "fits" | "tight" | "exceeds" | "unknown";
  backend: string;
  contextTokens: number;
}

export function recommendLocalModels(
  hardware: HardwareSnapshot,
  task: ModelTask,
  artifacts: Record<string, ModelMemoryMetadata> = {},
): ModelRecommendation[] {
  const plan = buildInferencePlan(hardware);
  const models = findLocalModels(task);
  return models.map((model) => {
    const estimate = estimateModelMemory(artifacts[model.id] ?? {}, {
      systemRamGiB: plan.hostMemoryBudgetGiB,
      vramGiB: plan.gpuMemoryBudgetGiB,
      gpuOffloadFraction: plan.gpuOffloadRecommended ? 1 : 0,
    });
    const readiness = estimate.totalGiB === null
      ? "unknown"
      : estimate.gpuAssessment === "exceeds" || estimate.systemAssessment === "exceeds"
        ? "exceeds"
        : estimate.gpuAssessment === "tight" || estimate.systemAssessment === "tight"
          ? "tight"
          : "fits";
    return { model, estimate, readiness, backend: plan.backend, contextTokens: plan.contextTokens };
  });
}

/**
 * Sorts recommendations by estimated hardware readiness without implying a
 * coding-quality benchmark. Unknown estimates stay visible, but below models
 * with concrete fit evidence; oversized candidates remain available at the end.
 */
export function rankLocalModelRecommendations(
  recommendations: readonly ModelRecommendation[],
): ModelRecommendation[] {
  const readinessRank: Record<ModelRecommendation["readiness"], number> = {
    fits: 0,
    tight: 1,
    unknown: 2,
    exceeds: 3,
  };
  const confidenceRank: Record<ModelRecommendation["estimate"]["confidence"], number> = {
    high: 0,
    medium: 1,
    low: 2,
    unknown: 3,
  };
  return [...recommendations].sort((a, b) =>
    readinessRank[a.readiness] - readinessRank[b.readiness] ||
    confidenceRank[a.estimate.confidence] - confidenceRank[b.estimate.confidence] ||
    (a.estimate.totalGiB ?? Number.POSITIVE_INFINITY) - (b.estimate.totalGiB ?? Number.POSITIVE_INFINITY) ||
    a.model.name.localeCompare(b.model.name)
  );
}
