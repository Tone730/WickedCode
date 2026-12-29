export type ModelTask = "coding" | "reasoning" | "general" | "vision";
export type RoutePrivacy = "local-only" | "approved-hosted" | "any-configured";

export interface ModelRouteCandidate {
  provider: string;
  accountId: string;
  modelId: string;
  tasks: readonly ModelTask[];
  locality: "local" | "hosted";
  enabled: boolean;
  /** A provider cooldown is independent from model/account quota. */
  providerAvailable: boolean;
}

export interface ModelQuotaSnapshot {
  provider: string;
  accountId: string;
  modelId: string;
  /** Account-wide snapshots apply to every model under this provider/account. */
  scope?: "account" | "model";
  /** Omit when the provider does not expose a reliable limit. */
  limit?: number;
  /** Omit when usage is unknown. */
  used?: number;
  /** Provider-supplied reset timestamp in epoch milliseconds. */
  resetAt?: number;
  observedAt: number;
  source: "provider" | "local-policy" | "user-configured";
}

export interface RouteRequest {
  task: ModelTask;
  privacy: RoutePrivacy;
  /** Explicit provider allowlist; omitted means any configured provider allowed by privacy. */
  allowedProviders?: readonly string[];
  /** Preferred model IDs in priority order. */
  preferredModelIds?: readonly string[];
  /** Fallback is opt-in; false means only the first eligible preference is returned. */
  allowFallback?: boolean;
}

export interface ModelRouteDecision {
  selected: ModelRouteCandidate;
  considered: number;
  skipped: Array<{ provider: string; accountId: string; modelId: string; reason: string }>;
  fallback: boolean;
}

function assertIdentifier(value: string, label: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(value)) {
    throw new Error(label + " must be a safe 1–160 character identifier.");
  }
  return value;
}

function quotaKey(value: Pick<ModelQuotaSnapshot, "provider" | "accountId" | "modelId"> & { scope?: "account" | "model" }): string {
  const scope = value.scope ?? "model";
  if (scope !== "account" && scope !== "model") throw new Error("Quota scope is invalid.");
  const modelId = assertIdentifier(value.modelId, "Model ID");
  if ((scope === "account") !== (modelId === "*")) throw new Error("Account-wide quota snapshots must use the reserved * model ID.");
  return JSON.stringify([
    assertIdentifier(value.provider, "Provider ID"),
    assertIdentifier(value.accountId, "Account ID"),
    scope,
    modelId,
  ]);
}

function validateQuota(value: ModelQuotaSnapshot): ModelQuotaSnapshot {
  const normalized = {
    provider: assertIdentifier(value.provider, "Provider ID"),
    accountId: assertIdentifier(value.accountId, "Account ID"),
    modelId: assertIdentifier(value.modelId, "Model ID"),
    scope: value.scope ?? "model",
    observedAt: value.observedAt,
    source: value.source,
    ...(value.limit === undefined ? {} : { limit: value.limit }),
    ...(value.used === undefined ? {} : { used: value.used }),
    ...(value.resetAt === undefined ? {} : { resetAt: value.resetAt }),
  };
  if (normalized.scope !== "account" && normalized.scope !== "model") throw new Error("Quota scope is invalid.");
  if ((normalized.scope === "account") !== (normalized.modelId === "*")) throw new Error("Account-wide quota snapshots must use the reserved * model ID.");
  if (!Number.isSafeInteger(normalized.observedAt) || normalized.observedAt < 0) throw new Error("Quota observation time is invalid.");
  if (normalized.limit !== undefined && (!Number.isFinite(normalized.limit) || normalized.limit < 0)) throw new Error("Quota limit is invalid.");
  if (normalized.used !== undefined && (!Number.isFinite(normalized.used) || normalized.used < 0)) throw new Error("Quota usage is invalid.");
  if (normalized.resetAt !== undefined && (!Number.isSafeInteger(normalized.resetAt) || normalized.resetAt < 0)) throw new Error("Quota reset time is invalid.");
  if (normalized.source !== "provider" && normalized.source !== "local-policy" && normalized.source !== "user-configured") throw new Error("Quota source is invalid.");
  if (normalized.limit !== undefined && normalized.used !== undefined && normalized.used > normalized.limit) {
    normalized.used = normalized.limit;
  }
  return normalized;
}

/**
 * Tracks quota independently for each provider/account/model tuple.
 * Missing provider data remains unknown; this ledger never invents a free-tier
 * limit, reset time, or exhaustion state. Snapshots older than the configured
 * freshness window (seven days by default) become unknown. Persistence belongs
 * to the host.
 */
const DEFAULT_QUOTA_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function createModelQuotaLedger(now: () => number = Date.now, options: { maxAgeMs?: number } = {}) {
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_QUOTA_MAX_AGE_MS;
  if (!Number.isSafeInteger(maxAgeMs) || maxAgeMs < 1) throw new Error("Quota snapshot maxAgeMs must be a positive safe integer.");
  const entries = new Map<string, ModelQuotaSnapshot>();
  return {
    update(raw: ModelQuotaSnapshot): ModelQuotaSnapshot {
      const value = validateQuota(raw);
      const key = quotaKey(value);
      const previous = entries.get(key);
      if (previous && value.observedAt < previous.observedAt) return { ...previous };
      entries.set(key, value);
      return { ...value };
    },
    get(identity: Pick<ModelQuotaSnapshot, "provider" | "accountId" | "modelId">) {
      const currentTime = now();
      if (!Number.isSafeInteger(currentTime) || currentTime < 0) throw new Error("Quota ledger clock must return a non-negative safe integer.");
      const value = entries.get(quotaKey(identity)) ?? entries.get(quotaKey({ ...identity, modelId: "*", scope: "account" }));
      if (!value) return { status: "unknown" as const };
      if (currentTime - value.observedAt > maxAgeMs) {
        return { status: "unknown" as const, snapshot: { ...value }, reason: "Quota snapshot is stale; refresh provider data before treating it as exhausted." };
      }
      if (value.resetAt !== undefined && value.resetAt <= currentTime) {
        return { status: "unknown" as const, snapshot: { ...value }, reason: "Provider quota window may have reset; refresh provider data." };
      }
      if (value.limit === undefined || value.used === undefined) {
        return { status: "unknown" as const, snapshot: { ...value } };
      }
      const remaining = Math.max(0, value.limit - value.used);
      return {
        status: remaining === 0 ? "exhausted" as const : "available" as const,
        remaining,
        snapshot: { ...value },
      };
    },
    restore(snapshots: readonly ModelQuotaSnapshot[]): void {
      if (!Array.isArray(snapshots) || snapshots.length > 10_000) throw new Error("Stored quota ledger is invalid or exceeds its record limit.");
      entries.clear();
      for (const snapshot of snapshots) {
        const value = validateQuota(snapshot);
        const key = quotaKey(value);
        const previous = entries.get(key);
        if (!previous || value.observedAt >= previous.observedAt) entries.set(key, value);
      }
    },
    remove(identity: Pick<ModelQuotaSnapshot, "provider" | "accountId" | "modelId">): boolean {
      return entries.delete(quotaKey(identity));
    },
    snapshot(): ModelQuotaSnapshot[] {
      return [...entries.values()].map((value) => ({ ...value }));
    },
  };
}

export function selectModelRoute(
  candidates: readonly ModelRouteCandidate[],
  request: RouteRequest,
  quotas: ReturnType<typeof createModelQuotaLedger>,
): ModelRouteDecision | undefined {
  const preferred = new Map((request.preferredModelIds ?? []).map((id, index) => [id, index]));
  const allowed = request.allowedProviders ? new Set(request.allowedProviders) : undefined;
  const skipped: ModelRouteDecision["skipped"] = [];
  const eligible: ModelRouteCandidate[] = [];

  for (const candidate of candidates) {
    const identity = {
      provider: assertIdentifier(candidate.provider, "Provider ID"),
      accountId: assertIdentifier(candidate.accountId, "Account ID"),
      modelId: assertIdentifier(candidate.modelId, "Model ID"),
    };
    let reason: string | undefined;
    if (!candidate.enabled) reason = "disabled";
    else if (!candidate.tasks.includes(request.task)) reason = "task-not-supported";
    else if (allowed && !allowed.has(candidate.provider)) reason = "provider-not-allowed";
    else if (request.privacy === "local-only" && candidate.locality !== "local") reason = "local-only-policy";
    else if (request.privacy === "approved-hosted" && candidate.locality === "hosted" && (!allowed || !allowed.has(candidate.provider))) reason = "hosted-provider-not-explicitly-allowed";
    else if (!candidate.providerAvailable) reason = "provider-cooldown";
    else if (quotas.get(identity).status === "exhausted") reason = "model-account-quota-exhausted";
    if (reason) skipped.push({ ...identity, reason });
    else eligible.push(candidate);
  }

  eligible.sort((a, b) => {
    const aRank = preferred.get(a.modelId) ?? Number.MAX_SAFE_INTEGER;
    const bRank = preferred.get(b.modelId) ?? Number.MAX_SAFE_INTEGER;
    return aRank - bRank;
  });
  const selected = eligible[0];
  if (!selected) return undefined;
  const primaryPreference = request.preferredModelIds?.[0];
  const fallback = primaryPreference !== undefined && selected.modelId !== primaryPreference;
  if (fallback && request.allowFallback === false) return undefined;
  return { selected: { ...selected }, considered: candidates.length, skipped, fallback };
}
