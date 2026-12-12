/**
 * Wicked Bot's provider-neutral model gateway.
 *
 * Local-first by default. Hosted providers are opt-in fallbacks, never a
 * prerequisite for chat. This module deliberately contains no vendor SDK.
 */
export type WickedBotProviderKind = "ollama" | "llamacpp" | "openai-compatible" | "custom";

export type WickedBotCapability =
  | "chat"
  | "tools"
  | "vision"
  | "json"
  | "embeddings"
  | "audio-input"
  | "audio-output";

export interface WickedBotModel {
  id: string;
  providerId: string;
  providerKind: WickedBotProviderKind;
  displayName: string;
  capabilities: readonly WickedBotCapability[];
  local: boolean;
  available: boolean;
  contextLength?: number;
}

export interface WickedBotMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface WickedBotGenerateInput {
  model: WickedBotModel;
  messages: readonly WickedBotMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

export interface WickedBotGenerateResult {
  content: string;
  finishReason?: "stop" | "length" | "tool-calls" | "unknown";
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface WickedBotProviderAdapter {
  readonly providerId: string;
  listModels(signal?: AbortSignal): Promise<readonly WickedBotModel[]>;
  generate(input: WickedBotGenerateInput): Promise<WickedBotGenerateResult>;
  /** Optional incremental output; adapters without streaming use generate(). */
  stream?(input: WickedBotGenerateInput, onDelta: (delta: string) => void): Promise<WickedBotGenerateResult>;
}

export interface WickedBotPreferences {
  /** Defaults to local-first. */
  routing?: "local-first" | "preferred-model";
  preferredModelId?: string;
  /** Hosted models are considered only when explicitly enabled. */
  allowHostedFallback?: boolean;
  requiredCapabilities?: readonly WickedBotCapability[];
}

export interface WickedBotTurnInput {
  messages: readonly WickedBotMessage[];
  preferences?: WickedBotPreferences;
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

export interface WickedBotTurnResult extends WickedBotGenerateResult {
  selectedModel: WickedBotModel;
  attemptedModels: readonly string[];
}

function supports(model: WickedBotModel, required: readonly WickedBotCapability[]): boolean {
  return required.every((capability) => model.capabilities.includes(capability));
}

/** Deterministic routing; local models win unless a preferred model is requested. */
export function rankWickedBotModels(
  models: readonly WickedBotModel[],
  preferences: WickedBotPreferences = {},
): WickedBotModel[] {
  const required = preferences.requiredCapabilities ?? ["chat"];
  return models
    .filter((model) => model.available && supports(model, required))
    .filter((model) => preferences.allowHostedFallback === true || model.local)
    .slice()
    .sort((a, b) => {
      if (preferences.routing === "preferred-model" && preferences.preferredModelId) {
        const aPreferred = a.id === preferences.preferredModelId ? 1 : 0;
        const bPreferred = b.id === preferences.preferredModelId ? 1 : 0;
        if (aPreferred !== bPreferred) return bPreferred - aPreferred;
      }
      if (a.local !== b.local) return a.local ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
}

/**
 * Runs a single assistant generation against available adapters. Hosted
 * fallback is never attempted unless the user explicitly enables it.
 */
export class WickedBot {
  constructor(private readonly adapters: readonly WickedBotProviderAdapter[]) {}

  async listModels(signal?: AbortSignal): Promise<WickedBotModel[]> {
    const results = await Promise.all(this.adapters.map(async (adapter) => {
      try {
        return await adapter.listModels(signal);
      } catch {
        // An unavailable provider must not make local model discovery fail.
        return [];
      }
    }));
    return results.flat().filter((model) => model.providerId.length > 0 && model.id.length > 0);
  }

  /** Streams assistant text while preserving local-first privacy routing. */
  async stream(input: WickedBotTurnInput, onDelta: (delta: string) => void): Promise<WickedBotTurnResult> {
    if (input.messages.length === 0) throw new Error("Wicked Bot requires at least one message.");
    if (input.signal?.aborted) throw new Error("Wicked Bot request was cancelled.");
    const preferences = input.preferences ?? {};
    const models = rankWickedBotModels(await this.listModels(input.signal), preferences);
    if (models.length === 0) throw new Error("No available model matches the requested capabilities and provider preferences.");
    const attemptedModels: string[] = [];
    let lastError: unknown;
    for (const model of models) {
      if (input.signal?.aborted) throw new Error("Wicked Bot request was cancelled.");
      const provider = this.adapters.find((candidate) => candidate.providerId === model.providerId);
      if (!provider) continue;
      attemptedModels.push(model.id);
      try {
        const request: WickedBotGenerateInput = {
          model, messages: input.messages,
          ...(input.temperature === undefined ? {} : { temperature: input.temperature }),
          ...(input.maxOutputTokens === undefined ? {} : { maxOutputTokens: input.maxOutputTokens }),
          ...(input.signal ? { signal: input.signal } : {}),
        };
        let result: WickedBotGenerateResult;
        if (provider.stream) result = await provider.stream(request, onDelta);
        else {
          result = await provider.generate(request);
          if (result.content) onDelta(result.content);
        }
        return { ...result, selectedModel: model, attemptedModels };
      } catch (error) {
        lastError = error;
        if (!model.local || preferences.allowHostedFallback !== true) break;
      }
    }
    if (lastError instanceof Error) throw lastError;
    throw new Error("No configured Wicked Bot provider could complete the request.");
  }

  async generate(input: WickedBotTurnInput): Promise<WickedBotTurnResult> {
    if (input.messages.length === 0) throw new Error("Wicked Bot requires at least one message.");
    if (input.signal?.aborted) throw new Error("Wicked Bot request was cancelled.");
    const preferences = input.preferences ?? {};
    const models = rankWickedBotModels(await this.listModels(input.signal), preferences);
    if (models.length === 0) {
      throw new Error("No available model matches the requested capabilities and provider preferences.");
    }

    const attemptedModels: string[] = [];
    let lastError: unknown;
    for (const model of models) {
      if (input.signal?.aborted) throw new Error("Wicked Bot request was cancelled.");
      const adapter = this.adapters.find((candidate) => candidate.providerId === model.providerId);
      if (!adapter) continue;
      attemptedModels.push(model.id);
      try {
        const result = await adapter.generate({
          model,
          messages: input.messages,
          ...(input.temperature === undefined ? {} : { temperature: input.temperature }),
          ...(input.maxOutputTokens === undefined ? {} : { maxOutputTokens: input.maxOutputTokens }),
          ...(input.signal ? { signal: input.signal } : {}),
        });
        return { ...result, selectedModel: model, attemptedModels };
      } catch (error) {
        lastError = error;
        // A local failure never silently sends data to a cloud provider.
        if (!model.local || preferences.allowHostedFallback !== true) break;
      }
    }
    if (lastError instanceof Error) throw lastError;
    throw new Error("No configured Wicked Bot provider could complete the request.");
  }
}

/** Capability roadmap exposed to UI without pretending unimplemented tools exist. */
export const WICKED_BOT_FEATURES = [
  { id: "local-chat", label: "Local model chat", status: "foundation" },
  { id: "provider-routing", label: "Provider-independent model routing", status: "foundation" },
  { id: "persistent-memory", label: "Project and user memory", status: "planned" },
  { id: "web-research", label: "Web research and source citations", status: "planned" },
  { id: "tool-agents", label: "Tool-using specialist agents", status: "planned" },
  { id: "voice", label: "Speech input and output", status: "planned" },
  { id: "vision", label: "Image understanding", status: "planned" },
  { id: "media-generation", label: "Image, audio, video and GIF workflows", status: "planned" },
  { id: "multi-agent", label: "Multi-agent collaboration", status: "planned" },
] as const;
