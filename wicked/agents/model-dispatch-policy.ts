import type { ModelReference } from "./model-assignment";
import type { ModelEligibilityResolver } from "./capability-routing";

export type ModelDispatchPrivacy = "local-only" | "approved-hosted" | "any-configured";
export type ModelQuotaAvailability = "available" | "exhausted" | "unknown";

export interface ModelDispatchPolicyOptions {
  privacy: ModelDispatchPrivacy;
  /** When present, every selected provider must appear in this explicit allowlist. */
  allowedProviders?: readonly string[];
  isLocalProvider(provider: string): boolean;
  isProviderAvailable?(provider: string): boolean;
  /** Unknown quota is deliberately non-blocking; only a confirmed exhausted quota blocks. */
  getQuotaAvailability?(reference: ModelReference): ModelQuotaAvailability;
}

function assertProvider(value: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(value)) {
    throw new Error("Model provider ID is invalid.");
  }
  return value;
}

/**
 * Creates a host-owned model eligibility gate for primary and cross-provider fallback
 * candidates. The gate never guesses quota limits: unknown quota remains eligible.
 */
export function createModelDispatchEligibility(
  options: ModelDispatchPolicyOptions,
): ModelEligibilityResolver {
  if (!options || typeof options !== "object" ||
      !["local-only", "approved-hosted", "any-configured"].includes(options.privacy) ||
      typeof options.isLocalProvider !== "function") {
    throw new Error("Model dispatch privacy policy is invalid.");
  }
  if (options.allowedProviders !== undefined) {
    if (!Array.isArray(options.allowedProviders) || options.allowedProviders.length > 128) {
      throw new Error("Model dispatch provider allowlist is invalid.");
    }
    const seen = new Set<string>();
    for (const provider of options.allowedProviders) {
      assertProvider(provider);
      if (seen.has(provider)) throw new Error("Model dispatch provider allowlist contains duplicates.");
      seen.add(provider);
    }
  }

  const allowed = options.allowedProviders === undefined
    ? undefined
    : new Set(options.allowedProviders);

  return (reference) => {
    const provider = assertProvider(reference.provider);
    const local = options.isLocalProvider(provider);
    if (options.privacy === "local-only" && !local) return "blocked by local-only privacy policy";
    if (allowed && !allowed.has(provider) && !(options.privacy === "approved-hosted" && local)) return "provider is not in the explicit allowlist";
    if (options.privacy === "approved-hosted" && !local && !allowed?.has(provider)) {
      return "hosted provider is not explicitly approved";
    }
    if (options.isProviderAvailable && !options.isProviderAvailable(provider)) {
      return "provider is in cooldown or unavailable";
    }
    const quota = options.getQuotaAvailability?.(reference) ?? "unknown";
    if (quota !== "available" && quota !== "exhausted" && quota !== "unknown") {
      throw new Error("Model quota availability result is invalid.");
    }
    if (quota === "exhausted") return "model/account quota is confirmed exhausted";
    return undefined;
  };
}
