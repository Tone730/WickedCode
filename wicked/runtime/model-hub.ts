import type { DiscoveredLocalModel, LocalRuntime } from "./discovery";
import { LOCAL_MODEL_CATALOG, type LocalModelPreset, type ModelFamily, type ModelTask } from "./model-catalog";
import type { ModelRecommendation } from "./recommendations";

export type HubProvider = LocalRuntime | "openrouter";
export type HubInstallFilter = "all" | "installed" | "not-installed";
export type HubReadiness = ModelRecommendation["readiness"];

export interface ModelHubFilters {
  query?: string;
  task?: ModelTask | "all";
  family?: ModelFamily | "all";
  provider?: HubProvider | "all";
  install?: HubInstallFilter;
  readiness?: HubReadiness | "all";
  requiresTools?: boolean;
  requiresVision?: boolean;
}

export interface ModelHubRow {
  key: string;
  kind: "catalog" | "installed";
  title: string;
  subtitle: string;
  family?: string;
  tasks: ModelTask[];
  providers: HubProvider[];
  installed: boolean;
  loaded?: boolean;
  sizeBytes?: number;
  quantization?: string;
  contextLength?: number;
  capabilities: string[];
  modelIds?: string[];
  recommendedContext?: number;
  quantizedSizeGB?: number;
  hardwareNotes?: string;
  modelSizes?: string[];
  licenseSummary?: string;
  readiness?: HubReadiness;
  notes: string[];
  /** False/unknown capability metadata is never promoted to a positive claim. */
  toolCalling: "yes" | "no" | "unknown";
  vision: "yes" | "no" | "unknown";
}

export interface ModelHubInput {
  discovered?: DiscoveredLocalModel[];
  recommendations?: ModelRecommendation[];
  filters?: ModelHubFilters;
}

function includesQuery(row: ModelHubRow, query: string): boolean {
  const haystack = [row.title, row.subtitle, row.family ?? "", row.key, ...row.tasks, ...row.providers]
    .join(" ")
    .toLocaleLowerCase();
  return haystack.includes(query);
}

function capabilityState(capabilities: string[], names: string[]): "yes" | "no" | "unknown" {
  if (names.some((name) => capabilities.includes(name))) return "yes";
  return capabilities.length ? "no" : "unknown";
}

const RUNTIME_NAMES: Record<LocalRuntime, string> = {
  ollama: "Ollama",
  lmstudio: "LM Studio",
  llamacpp: "llama.cpp",
  vllm: "vLLM",
  jan: "Jan",
  koboldcpp: "KoboldCpp",
  localai: "LocalAI",
};

function installedRow(model: DiscoveredLocalModel): ModelHubRow {
  // Runtime capability metadata does not establish the model's training/task specialization.
  const tasks: ModelTask[] = [];
  return {
    key: `installed:${model.runtime}:${model.id}`,
    kind: "installed",
    title: model.displayName,
    subtitle: `Installed in ${RUNTIME_NAMES[model.runtime]}`,
    family: model.family,
    tasks,
    providers: [model.runtime],
    installed: true,
    loaded: model.loaded,
    sizeBytes: model.sizeBytes,
    quantization: model.quantization,
    contextLength: model.contextLength,
    capabilities: [...model.capabilities],
    notes: [],
    toolCalling: capabilityState(model.capabilities, ["tools", "tool_use", "function_calling"]),
    vision: capabilityState(model.capabilities, ["vision", "image"]),
  };
}

function catalogRow(model: LocalModelPreset, recommendation?: ModelRecommendation): ModelHubRow {
  const providers: HubProvider[] = model.sources.map((source) =>
    source === "lm-studio" ? "lmstudio" : source === "llama.cpp" ? "llamacpp" : source,
  );
  return {
    key: `catalog:${model.id}`,
    kind: "catalog",
    title: model.name,
    subtitle: model.description,
    family: model.family,
    tasks: [...model.tasks],
    providers,
    installed: false,
    capabilities: model.tasks.includes("vision") ? ["vision"] : [],
    modelIds: model.modelIds ? [...model.modelIds] : undefined,
    contextLength: model.contextLength,
    recommendedContext: model.recommendedContext,
    quantizedSizeGB: model.quantizedSizeGB,
    hardwareNotes: model.hardwareNotes,
    modelSizes: model.modelSizes ? [...model.modelSizes] : undefined,
    licenseSummary: model.licenseSummary,
    readiness: recommendation?.readiness ?? "unknown",
    notes: [...model.notes],
    toolCalling: "unknown",
    vision: model.tasks.includes("vision") ? "yes" : "unknown",
  };
}

/**
 * Build a provider-neutral Model Hub list from family presets and live local discovery.
 * Catalog families and installed artifacts remain separate rows: no guessed model-to-family
 * matching, artifact URL, license, size, or compatibility is introduced here.
 */
export function buildModelHub(input: ModelHubInput = {}): ModelHubRow[] {
  const discovered = input.discovered ?? [];
  const recommendations = new Map((input.recommendations ?? []).map((item) => [item.model.id, item]));
  const rows = [
    ...discovered.map(installedRow),
    ...LOCAL_MODEL_CATALOG.map((model) => catalogRow(model, recommendations.get(model.id))),
  ];
  const filters = input.filters ?? {};
  const query = filters.query?.trim().toLocaleLowerCase();

  return rows
    .filter((row) => !query || includesQuery(row, query))
    .filter((row) => !filters.task || filters.task === "all" || row.tasks.includes(filters.task))
    .filter((row) => !filters.family || filters.family === "all" || row.family === filters.family)
    .filter((row) => !filters.provider || filters.provider === "all" || row.providers.includes(filters.provider))
    .filter((row) => !filters.install || filters.install === "all" ||
      (filters.install === "installed" ? row.installed : !row.installed))
    .filter((row) => !filters.readiness || filters.readiness === "all" ||
      row.readiness === filters.readiness)
    .filter((row) => !filters.requiresTools || row.toolCalling === "yes")
    .filter((row) => !filters.requiresVision || row.vision === "yes")
    .sort((a, b) => Number(b.installed) - Number(a.installed) || a.title.localeCompare(b.title));
}
