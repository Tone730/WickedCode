export type DeepSeekModelId = "deepseek-flash" | "deepseek-v4-pro";
export type DeepSeekApiProtocol = "chat-completions" | "responses" | "anthropic-messages";

export interface DeepSeekCapabilityProfile {
  model: DeepSeekModelId;
  protocols: readonly DeepSeekApiProtocol[];
  toolCalls: true;
  jsonOutput: true;
  thinkingModes: readonly ["thinking", "non-thinking"];
  reasoningContentMustRoundTrip: true;
  fimCompletion: "beta-non-thinking-only";
  contextCaching: "provider-managed";
  appFeatures: {
    webSearch: boolean;
    deepThinkingSearch: boolean;
    urlReading: boolean;
    fileInput: boolean;
    safetyChecks: boolean;
    standaloneSearchFetch: boolean;
    standaloneOcr: boolean;
    standaloneAsr: boolean;
    standaloneTts: boolean;
  };
}

/**
 * Conservative, versioned capability hints based on DeepSeek's official API
 * documentation. These are not a substitute for live model/endpoint probing.
 * Unknown models intentionally have no profile.
 */
const COMMON_PROTOCOLS = ["chat-completions", "responses", "anthropic-messages"] as const;

export const DEEPSEEK_CAPABILITY_PROFILES: readonly DeepSeekCapabilityProfile[] = [
  {
    model: "deepseek-flash",
    protocols: COMMON_PROTOCOLS,
    toolCalls: true,
    jsonOutput: true,
    thinkingModes: ["thinking", "non-thinking"],
    reasoningContentMustRoundTrip: true,
    fimCompletion: "beta-non-thinking-only",
    contextCaching: "provider-managed",
    appFeatures: {
      webSearch: true,
      deepThinkingSearch: true,
      urlReading: true,
      fileInput: true,
      safetyChecks: true,
      standaloneSearchFetch: true,
      standaloneOcr: true,
      standaloneAsr: true,
      standaloneTts: true,
    },
  },
  {
    model: "deepseek-v4-pro",
    protocols: COMMON_PROTOCOLS,
    toolCalls: true,
    jsonOutput: true,
    thinkingModes: ["thinking", "non-thinking"],
    reasoningContentMustRoundTrip: true,
    fimCompletion: "beta-non-thinking-only",
    contextCaching: "provider-managed",
    appFeatures: {
      webSearch: false,
      deepThinkingSearch: false,
      urlReading: false,
      fileInput: false,
      safetyChecks: false,
      standaloneSearchFetch: false,
      standaloneOcr: false,
      standaloneAsr: false,
      standaloneTts: false,
    },
  },
] as const;

export function findDeepSeekCapabilityProfile(model: string): DeepSeekCapabilityProfile | undefined {
  return DEEPSEEK_CAPABILITY_PROFILES.find((profile) => profile.model === model);
}

/** FIM is beta and is documented only for non-thinking requests. */
export function canUseDeepSeekFim(model: string, thinking: boolean): boolean {
  const profile = findDeepSeekCapabilityProfile(model);
  return profile?.fimCompletion === "beta-non-thinking-only" && !thinking;
}
