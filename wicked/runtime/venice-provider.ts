export type VenicePrivacyTier = "private" | "anonymized" | "tee" | "e2ee" | "unknown";

export interface VeniceModelCapabilities {
  functionCalling: boolean;
  reasoning: boolean;
  vision: boolean;
  code: boolean;
  uncensored: boolean;
  webSearch: boolean;
}

export interface VeniceModel {
  id: string;
  name: string;
  type: string;
  privacy: VenicePrivacyTier;
  contextLength?: number;
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
  capabilities: VeniceModelCapabilities;
}

export interface VeniceProviderProfile {
  id: "venice";
  label: "Venice AI";
  baseUrl: "https://api.venice.ai/api/v1";
  protocol: "openai-compatible";
  endpoints: {
    chatCompletions: "/chat/completions";
    models: "/models";
    traits: "/models/traits";
    embeddings: "/embeddings";
    imageGeneration: "/images/generations";
  };
  authentication: "bearer-secret-reference";
  supportsStreaming: true;
  supportsToolCalls: true;
  supportsStructuredOutput: true;
  supportsVision: "per-model";
  supportsWebSearch: "venice_parameters";
  privacyMustBeShownPerModel: true;
  /** Do not silently add application-level content filtering or response rewriting. */
  contentHandling: "provider-and-model-controlled";
  responseTransformation: "passthrough";
}

export const VENICE_PROVIDER_PROFILE: VeniceProviderProfile = {
  id: "venice",
  label: "Venice AI",
  baseUrl: "https://api.venice.ai/api/v1",
  protocol: "openai-compatible",
  endpoints: {
    chatCompletions: "/chat/completions",
    models: "/models",
    traits: "/models/traits",
    embeddings: "/embeddings",
    imageGeneration: "/images/generations",
  },
  authentication: "bearer-secret-reference",
  supportsStreaming: true,
  supportsToolCalls: true,
  supportsStructuredOutput: true,
  supportsVision: "per-model",
  supportsWebSearch: "venice_parameters",
  privacyMustBeShownPerModel: true,
  contentHandling: "provider-and-model-controlled",
  responseTransformation: "passthrough",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function capability(source: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.some(key => source[key] === true);
}

function privacyTier(value: unknown): VenicePrivacyTier {
  if (typeof value !== "string") return "unknown";
  const normalized = value.toLowerCase().replace(/[^a-z]/g, "");
  if (normalized === "private") return "private";
  if (normalized === "anonymized" || normalized === "anonymous") return "anonymized";
  if (normalized === "tee") return "tee";
  if (normalized === "e2ee") return "e2ee";
  return "unknown";
}

/** Normalize live GET /models results; never assume all catalog models share features. */
export function parseVeniceModels(payload: unknown): VeniceModel[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) {
    throw new Error("Venice model catalog response must contain a data array.");
  }
  const models: VeniceModel[] = [];
  const seen = new Set<string>();
  for (const raw of payload.data) {
    if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id.trim() || seen.has(raw.id)) continue;
    seen.add(raw.id);
    const spec = isRecord(raw.model_spec) ? raw.model_spec : {};
    const caps = isRecord(spec.capabilities) ? spec.capabilities : {};
    const pricing = isRecord(spec.pricing) ? spec.pricing : {};
    models.push({
      id: raw.id,
      name: typeof raw.name === "string" && raw.name.trim() ? raw.name : raw.id,
      type: typeof raw.type === "string" ? raw.type : "unknown",
      privacy: privacyTier(spec.privacy ?? raw.privacy),
      ...(finiteNumber(spec.context_length ?? raw.context_length) === undefined ? {} : {
        contextLength: finiteNumber(spec.context_length ?? raw.context_length),
      }),
      ...(finiteNumber(pricing.input) === undefined ? {} : { inputPricePerMillion: finiteNumber(pricing.input) }),
      ...(finiteNumber(pricing.output) === undefined ? {} : { outputPricePerMillion: finiteNumber(pricing.output) }),
      capabilities: {
        functionCalling: capability(caps, "supportsFunctionCalling", "functionCalling"),
        reasoning: capability(caps, "supportsReasoning", "reasoning"),
        vision: capability(caps, "supportsVision", "vision"),
        code: capability(caps, "supportsCode", "code"),
        uncensored: capability(caps, "uncensored", "isUncensored") || spec.uncensored === true,
        webSearch: capability(caps, "supportsWebSearch", "webSearch"),
      },
    });
  }
  return models;
}

/** Resolve Venice traits such as default_code and most_uncensored from the live API. */
export function parseVeniceTraits(payload: unknown): Record<string, string> {
  if (!isRecord(payload)) throw new Error("Venice model traits response must be an object.");
  const source = isRecord(payload.data) ? payload.data : payload;
  const traits: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "string" && value.trim()) traits[key] = value;
    else if (isRecord(value) && typeof value.model_id === "string") traits[key] = value.model_id;
    else if (isRecord(value) && typeof value.id === "string") traits[key] = value.id;
  }
  return traits;
}


const VENICE_TRAIT_LABELS: Readonly<Record<string, string>> = {
  default: "Default",
  default_code: "Default code",
  default_vision: "Default vision",
  default_fast: "Default fast",
  default_reasoning: "Default reasoning",
  most_uncensored: "Most uncensored",
};

/** Add account-selected Venice trait labels without inventing capabilities or changing model IDs. */
export function labelVeniceModelsWithTraits(
  models: readonly VeniceModel[],
  traits: Readonly<Record<string, string>>,
): VeniceModel[] {
  const labelsByModel = new Map<string, string[]>();
  for (const [trait, modelId] of Object.entries(traits)) {
    const label = VENICE_TRAIT_LABELS[trait];
    if (!label || !models.some(model => model.id === modelId)) continue;
    const labels = labelsByModel.get(modelId) ?? [];
    labels.push(label);
    labelsByModel.set(modelId, labels);
  }
  return models.map(model => {
    const labels = labelsByModel.get(model.id);
    if (!labels?.length) return { ...model, capabilities: { ...model.capabilities } };
    const suffix = labels.join(", ");
    return {
      ...model,
      name: model.name.includes("(" + suffix + ")") ? model.name : model.name + " (" + suffix + ")",
      capabilities: { ...model.capabilities },
    };
  });
}

export function findVeniceModel(models: readonly VeniceModel[], id: string): VeniceModel | undefined {
  return models.find(model => model.id === id);
}

export function canUseVeniceWebSearch(model: VeniceModel | undefined): boolean {
  return model?.capabilities.webSearch === true;
}
