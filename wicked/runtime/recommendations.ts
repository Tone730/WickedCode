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
