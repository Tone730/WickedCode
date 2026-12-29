import type { ModelQuotaSnapshot } from "./model-routing";

export interface ProviderQuotaRefreshRequest {
  provider: string;
  accountId: string;
  modelId: string;
}

export interface ProviderQuotaRefreshValue {
  /** Must match the request identity exactly. */
  provider: string;
  accountId: string;
  modelId: string;
  scope?: "account" | "model";
  limit?: number;
  used?: number;
  resetAt?: number;
  observedAt: number;
}

export interface ProviderQuotaAdapter {
  /** Stable provider ID used by the host's configured provider instance. */
  provider: string;
  /** Human-readable label for settings UI; never used for routing. */
  label: string;
  /** Adapters must report account/model-scoped data, not aggregate estimates. */
  scope: "account-model" | "account";
  /** Whether this adapter can query the provider without additional setup. */
  authentication: "existing-provider-credentials" | "additional-setup";
  refresh(
    request: ProviderQuotaRefreshRequest,
    signal?: AbortSignal,
  ): Promise<ProviderQuotaRefreshValue | undefined>;
}

export type ProviderQuotaRefreshResult =
  | { status: "refreshed"; snapshot: ModelQuotaSnapshot }
  | { status: "unsupported"; provider: string }
  | { status: "unavailable"; provider: string; reason: "not-configured" | "no-data" | "invalid-response" | "request-failed" | "timeout" };

const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/;

function validateIdentifier(value: string, label: string): string {
  if (typeof value !== "string" || !IDENTIFIER.test(value)) {
    throw new Error(label + " must be a safe 1–160 character identifier.");
  }
  return value;
}

function validateValue(
  request: ProviderQuotaRefreshRequest,
  value: ProviderQuotaRefreshValue,
): ModelQuotaSnapshot | undefined {
  if (!value || typeof value !== "object") return undefined;
  if (value.provider !== request.provider || value.accountId !== request.accountId) return undefined;
  const scope = value.scope ?? "model";
  if (scope !== "account" && scope !== "model") return undefined;
  if ((scope === "account" && value.modelId !== "*") || (scope === "model" && value.modelId !== request.modelId)) return undefined;
  if (!Number.isSafeInteger(value.observedAt) || value.observedAt < 0) return undefined;
  if (value.limit !== undefined && (!Number.isFinite(value.limit) || value.limit < 0)) return undefined;
  if (value.used !== undefined && (!Number.isFinite(value.used) || value.used < 0)) return undefined;
  if ((value.limit === undefined) !== (value.used === undefined)) return undefined;
  if (value.resetAt !== undefined && (!Number.isSafeInteger(value.resetAt) || value.resetAt < 0)) return undefined;
  return {
    provider: request.provider,
    accountId: request.accountId,
    modelId: scope === "account" ? "*" : request.modelId,
    scope,
    ...(value.limit === undefined ? {} : { limit: value.limit }),
    ...(value.used === undefined ? {} : { used: value.used }),
    ...(value.resetAt === undefined ? {} : { resetAt: value.resetAt }),
    observedAt: value.observedAt,
    source: "provider",
  };
}

/**
 * Explicit allowlist of provider-specific quota adapters.
 *
 * This registry intentionally ships empty: providers have different APIs and
 * authentication models. A provider must be implemented against verified
 * documentation before it is registered. No generic endpoint probing occurs.
 */
export interface ProviderQuotaAdapterRegistryOptions {
  /** Maximum time allowed for one adapter request. Defaults to 15 seconds. */
  timeoutMs?: number;
}

export function createProviderQuotaAdapterRegistry(
  adapters: readonly ProviderQuotaAdapter[] = [],
  options: ProviderQuotaAdapterRegistryOptions = {},
) {
  const timeoutMs = options.timeoutMs ?? 15_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new Error("Quota adapter timeout must be a safe integer from 1 to 120000 milliseconds.");
  }
  const byProvider = new Map<string, ProviderQuotaAdapter>();
  for (const adapter of adapters) {
    if (!adapter || typeof adapter !== "object") throw new Error("Quota adapter definition is invalid.");
    const provider = validateIdentifier(adapter.provider, "Provider ID");
    if (byProvider.has(provider)) throw new Error("Only one quota adapter may be registered per provider.");
    if (typeof adapter.label !== "string" || !adapter.label.trim() || adapter.label.length > 120) throw new Error("Quota adapter label is invalid.");
    if (typeof adapter.refresh !== "function") throw new Error("Quota adapter refresh handler is invalid.");
    if (adapter.scope !== "account-model" && adapter.scope !== "account") throw new Error("Quota adapter scope is invalid.");
    if (adapter.authentication !== "existing-provider-credentials" && adapter.authentication !== "additional-setup") {
      throw new Error("Quota adapter authentication mode is invalid.");
    }
    byProvider.set(provider, adapter);
  }

  return {
    list(): Array<Pick<ProviderQuotaAdapter, "provider" | "label" | "scope" | "authentication">> {
      return [...byProvider.values()].map(({ provider, label, scope, authentication }) => ({ provider, label, scope, authentication }));
    },
    async refresh(request: ProviderQuotaRefreshRequest, signal?: AbortSignal): Promise<ProviderQuotaRefreshResult> {
      const normalized = {
        provider: validateIdentifier(request.provider, "Provider ID"),
        accountId: validateIdentifier(request.accountId, "Account ID"),
        modelId: validateIdentifier(request.modelId, "Model ID"),
      };
      const adapter = byProvider.get(normalized.provider);
      if (!adapter) return { status: "unsupported", provider: normalized.provider };
      if (signal?.aborted) return { status: "unavailable", provider: normalized.provider, reason: "request-failed" };
      const controller = new AbortController();
      let timedOut = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let rejectCallerAbort: ((reason?: unknown) => void) | undefined;
      const callerAbort = new Promise<never>((_, reject) => { rejectCallerAbort = reject; });
      const abortFromCaller = () => {
        controller.abort(signal?.reason);
        rejectCallerAbort?.(new Error("Quota refresh cancelled by caller."));
      };
      signal?.addEventListener("abort", abortFromCaller, { once: true });
      try {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            timedOut = true;
            controller.abort(new Error("Quota refresh timed out."));
            reject(new Error("Quota refresh timed out."));
          }, timeoutMs);
        });
        const value = await Promise.race([adapter.refresh(normalized, controller.signal), timeout, callerAbort]);
        if (signal?.aborted) return { status: "unavailable", provider: normalized.provider, reason: "request-failed" };
        if (value === undefined) return { status: "unavailable", provider: normalized.provider, reason: "no-data" };
        const snapshot = validateValue(normalized, value);
        if (!snapshot) return { status: "unavailable", provider: normalized.provider, reason: "invalid-response" };
        return { status: "refreshed", snapshot };
      } catch {
        // Never surface provider error bodies, headers, tokens, or credential details.
        return { status: "unavailable", provider: normalized.provider, reason: timedOut ? "timeout" : "request-failed" };
      } finally {
        if (timer !== undefined) clearTimeout(timer);
        signal?.removeEventListener("abort", abortFromCaller);
      }
    },
  };
}
