import type { ModelCapabilityResolver, RuntimeModelCapabilities } from "./capability-routing";
import type { ModelProvider, ModelReference } from "./model-assignment";
import type { OpenCodeModelRecord } from "./opencode-routing";

const supportedProviders: readonly ModelProvider[] = [
  "ollama", "lmstudio", "llamacpp", "openai", "anthropic", "openrouter", "custom",
];

export interface OpenCodeInventoryOptions {
  /**
   * Explicit aliases for OpenCode provider IDs that differ from Wicked's
   * provider IDs. No fuzzy matching or display-name inference is performed.
   */
  providerAliases?: Partial<Record<string, ModelProvider>>;
}

export interface OpenCodeInventoryEntry {
  provider: ModelProvider;
  modelId: string;
  enabled: boolean;
  capabilities: {
    toolCalling: boolean | "unknown";
    vision: boolean | "unknown";
    contextLength: number | "unknown";
  };
}

function providerFor(
  providerID: string,
  aliases: Partial<Record<string, ModelProvider>>,
): ModelProvider | undefined {
  const alias = aliases[providerID];
  if (alias) return alias;
  return supportedProviders.includes(providerID as ModelProvider)
    ? providerID as ModelProvider
    : undefined;
}

/**
 * Convert OpenCode's live model list into a conservative Wicked inventory.
 * Missing tool/vision/context fields stay unknown in the display projection.
 * The capability resolver maps unknown booleans to false and unknown context
 * to zero, so unknown metadata can never satisfy a positive requirement.
 */
export function projectOpenCodeInventory(
  models: readonly OpenCodeModelRecord[],
  options: OpenCodeInventoryOptions = {},
): OpenCodeInventoryEntry[] {
  const entries: OpenCodeInventoryEntry[] = [];
  const seen = new Set<string>();

  for (const model of models) {
    if (!model || typeof model.providerID !== "string" || typeof model.id !== "string") continue;
    const provider = providerFor(model.providerID, options.providerAliases ?? {});
    if (!provider) continue;
    const key = `${provider}\u0000${model.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const context = model.limit?.context;
    entries.push({
      provider,
      modelId: model.id,
      enabled: model.enabled !== false,
      capabilities: {
        toolCalling: typeof model.capabilities?.tools === "boolean" ? model.capabilities.tools : "unknown",
        vision: typeof model.capabilities?.vision === "boolean" ? model.capabilities.vision : "unknown",
        contextLength: Number.isSafeInteger(context) && (context ?? 0) > 0 ? context! : "unknown",
      },
    });
  }
  return entries;
}

/** Build a live resolver suitable for createModelHubController and dispatch preflight. */
export function createOpenCodeCapabilityResolver(
  models: readonly OpenCodeModelRecord[],
  options: OpenCodeInventoryOptions = {},
): ModelCapabilityResolver {
  const inventory = new Map<string, RuntimeModelCapabilities>();
  for (const model of models) {
    if (!model || typeof model.providerID !== "string" || typeof model.id !== "string") continue;
    const provider = providerFor(model.providerID, options.providerAliases ?? {});
    if (!provider) continue;
    const key = `${provider}\u0000${model.id}`;
    inventory.set(key, {
      available: model.enabled !== false,
      toolCalling: model.capabilities?.tools === true,
      vision: model.capabilities?.vision === true,
      contextLength: Number.isSafeInteger(model.limit?.context) && (model.limit?.context ?? 0) > 0
        ? model.limit!.context!
        : 0,
    });
  }

  return (reference: ModelReference) =>
    inventory.get(`${reference.provider}\u0000${reference.modelId}`);
}
