export interface AbliteratorProviderProfile {
  id: "abliterator";
  label: "Abliterator";
  openAiBaseUrl: "https://abliterator.ai/v1";
  anthropicBaseUrl: "https://abliterator.ai";
  authentication: "bearer-secret-reference";
  environmentVariable: "ABLITERATOR_API_KEY";
  protocols: readonly ["chat-completions", "anthropic-messages"];
  models: readonly {
    id: string;
    label: string;
    role: "fast" | "advanced-reasoning";
    contextLength: 1048576;
  }[];
  usage: "prepaid-metered";
  privacyClaim: "provider-stated-zero-content-retention";
  /** Generation behavior belongs to the selected provider/model; do not add hidden content filters. */
  contentHandling: "provider-and-model-controlled";
  responseTransformation: "passthrough";
}

export const ABLITERATOR_PROVIDER_PROFILE: AbliteratorProviderProfile = {
  id: "abliterator",
  label: "Abliterator",
  openAiBaseUrl: "https://abliterator.ai/v1",
  anthropicBaseUrl: "https://abliterator.ai",
  authentication: "bearer-secret-reference",
  environmentVariable: "ABLITERATOR_API_KEY",
  protocols: ["chat-completions", "anthropic-messages"],
  models: [
    { id: "deepseek-v4.1-flash-abliterated", label: "DeepSeek V4.1 Flash Abliterated", role: "fast", contextLength: 1048576 },
    { id: "kimi-k3.1-pro-abliterated", label: "Kimi K3.1 Pro Abliterated", role: "advanced-reasoning", contextLength: 1048576 },
  ],
  usage: "prepaid-metered",
  privacyClaim: "provider-stated-zero-content-retention",
  contentHandling: "provider-and-model-controlled",
  responseTransformation: "passthrough",
};

/** The API's published model list is a starting snapshot, not a live capability guarantee. */
export function findAbliteratorModel(id: string) {
  return ABLITERATOR_PROVIDER_PROFILE.models.find(model => model.id === id);
}
