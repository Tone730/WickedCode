export type ModelOption = { provider: string; modelId: string };

/**
 * Normalize OpenCode's provider-list response without guessing capability support.
 * The API returns providers with a model map; disabled models are omitted from choices.
 */
export function readProviderModels(value: unknown): ModelOption[] {
  const root = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const source = Array.isArray(root.all) ? root.all : Array.isArray(root.providers) ? root.providers : [];
  const result: ModelOption[] = [];
  const seen = new Set<string>();
  for (const item of source) {
    if (!item || typeof item !== "object") continue;
    const provider = item as Record<string, unknown>;
    const providerID = typeof provider.id === "string"
      ? provider.id
      : typeof provider.providerID === "string" ? provider.providerID : undefined;
    const models = provider.models && typeof provider.models === "object"
      ? provider.models as Record<string, unknown>
      : {};
    if (!providerID) continue;
    for (const [modelId, metadata] of Object.entries(models)) {
      if (metadata && typeof metadata === "object") {
        const model = metadata as Record<string, unknown>;
        if (model.status === "disabled" || model.enabled === false || model.disabled === true) continue;
      }
      const key = providerID + "\u0000" + modelId;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ provider: providerID, modelId });
    }
  }
  return result.sort((a, b) => a.provider.localeCompare(b.provider) || a.modelId.localeCompare(b.modelId));
}
