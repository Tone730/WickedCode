/**
 * Provider health and cooldown bookkeeping.
 *
 * This module does not retry requests or hide provider errors. The host records
 * outcomes from OpenCode's HTTP-response and retry hooks, then consults this
 * registry before selecting the next configured model. Persistence is provided
 * by PersistentProviderHealthRegistry; credentials and response bodies are never stored.
 */
export type ProviderFailure =
  | { kind: "http"; status: number; retryAfter?: string | number }
  | { kind: "network"; code?: string }
  | { kind: "timeout" }
  | { kind: "unknown" };

export interface ProviderHealthSnapshot {
  provider: string;
  consecutiveFailures: number;
  cooldownUntil: number;
  lastFailureKind?: ProviderFailure["kind"];
  lastStatus?: number;
  /** Epoch milliseconds of the most recent observed failure. */
  lastFailureAt?: number;
  /** Epoch milliseconds of the most recent observed successful response. */
  lastSuccessAt?: number;
  available: boolean;
}

export interface ProviderHealthOptions {
  now?: () => number;
  baseCooldownMs?: number;
  maxCooldownMs?: number;
  maxRetryAfterMs?: number;
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const RETRYABLE_NETWORK_CODES = new Set([
  "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN",
  "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT",
]);

function parseRetryAfter(value: string | number | undefined, now: number): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value * 1000;
  }
  if (typeof value !== "string" || !value.trim()) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
}

function isRetryable(failure: ProviderFailure): boolean {
  if (failure.kind === "timeout") return true;
  if (failure.kind === "network") {
    return failure.code === undefined || RETRYABLE_NETWORK_CODES.has(failure.code);
  }
  if (failure.kind === "http") return RETRYABLE_STATUS.has(failure.status);
  return false;
}

/**
 * Tracks transient provider failures and provides deterministic cooldown-based
 * candidate selection. A success resets the provider's failure streak.
 */
export class ProviderHealthRegistry {
  private readonly states = new Map<string, ProviderHealthSnapshot>();
  private readonly now: () => number;
  private readonly baseCooldownMs: number;
  private readonly maxCooldownMs: number;
  private readonly maxRetryAfterMs: number;

  constructor(options: ProviderHealthOptions = {}) {
    this.now = options.now ?? Date.now;
    const base = options.baseCooldownMs ?? 1_000;
    const maximum = options.maxCooldownMs ?? 300_000;
    const retryMaximum = options.maxRetryAfterMs ?? 3_600_000;
    if (!Number.isFinite(base) || base < 1 || !Number.isFinite(maximum) || maximum < 1 ||
        !Number.isFinite(retryMaximum) || retryMaximum < 1) {
      throw new Error("Provider cooldown settings must be finite positive numbers.");
    }
    this.baseCooldownMs = Math.floor(base);
    this.maxCooldownMs = Math.max(this.baseCooldownMs, Math.floor(maximum));
    this.maxRetryAfterMs = Math.floor(retryMaximum);
  }

  recordFailure(provider: string, failure: ProviderFailure): ProviderHealthSnapshot {
    const key = this.assertProvider(provider);
    this.assertFailure(failure);
    const previous = this.states.get(key);
    const failures = (previous?.consecutiveFailures ?? 0) + 1;
    const now = this.now();
    if (!Number.isFinite(now)) throw new Error("Provider health clock must return a finite timestamp.");
    const retryAfter = failure.kind === "http"
      ? parseRetryAfter(failure.retryAfter, now)
      : undefined;
    const retryable = isRetryable(failure);
    const exponential = Math.min(
      this.maxCooldownMs,
      this.baseCooldownMs * 2 ** Math.min(failures - 1, 20),
    );
    const delay = retryable
      ? Math.min(this.maxRetryAfterMs, Math.max(exponential, retryAfter ?? 0))
      : 0;
    const cooldownUntil = now + delay;
    if (!Number.isFinite(cooldownUntil)) throw new Error("Provider cooldown timestamp is outside the supported range.");
    const state: ProviderHealthSnapshot = {
      provider: key,
      consecutiveFailures: failures,
      cooldownUntil,
      lastFailureKind: failure.kind,
      ...(failure.kind === "http" ? { lastStatus: failure.status } : {}),
      lastFailureAt: now,
      ...(previous?.lastSuccessAt === undefined ? {} : { lastSuccessAt: previous.lastSuccessAt }),
      available: delay === 0,
    };
    this.states.set(key, state);
    return { ...state };
  }

  recordSuccess(provider: string): ProviderHealthSnapshot {
    const key = this.assertProvider(provider);
    const state: ProviderHealthSnapshot = {
      provider: key,
      consecutiveFailures: 0,
      cooldownUntil: 0,
      ...(this.states.get(key)?.lastFailureAt === undefined ? {} : { lastFailureAt: this.states.get(key)!.lastFailureAt }),
      lastSuccessAt: this.now(),
      available: true,
    };
    if (!Number.isFinite(state.lastSuccessAt)) throw new Error("Provider health clock must return a finite timestamp.");
    this.states.set(key, state);
    return { ...state };
  }

  get(provider: string): ProviderHealthSnapshot {
    const key = this.assertProvider(provider);
    const state = this.states.get(key);
    if (!state) return { provider: key, consecutiveFailures: 0, cooldownUntil: 0, available: true };
    const now = this.now();
    if (!Number.isFinite(now)) throw new Error("Provider health clock must return a finite timestamp.");
    return { ...state, available: state.cooldownUntil <= now };
  }

  isAvailable(provider: string): boolean {
    return this.get(provider).available;
  }

  /** Preserve caller priority while skipping providers in an active cooldown. */
  availableCandidates<T extends { provider: string }>(candidates: readonly T[]): T[] {
    return candidates.filter((candidate) => this.isAvailable(candidate.provider));
  }

  /** Returns a copy; no internal mutable state escapes. */
  snapshot(): ProviderHealthSnapshot[] {
    return [...this.states.keys()].map((provider) => this.get(provider));
  }

  /** Restore bounded, validated state from trusted host storage. Invalid records are skipped. */
  restore(value: unknown): number {
    if (!Array.isArray(value)) return 0;
    const restored = new Map<string, ProviderHealthSnapshot>();
    for (const item of value.slice(0, 128)) {
      if (!item || typeof item !== "object") continue;
      const candidate = item as Partial<ProviderHealthSnapshot>;
      try {
        const provider = this.assertProvider(candidate.provider as string);
        if (!Number.isSafeInteger(candidate.consecutiveFailures) || (candidate.consecutiveFailures as number) < 0 ||
            !Number.isFinite(candidate.cooldownUntil) || (candidate.cooldownUntil as number) < 0) continue;
        if (candidate.lastFailureKind !== undefined &&
            !["http", "network", "timeout", "unknown"].includes(candidate.lastFailureKind)) continue;
        if (candidate.lastStatus !== undefined &&
            (!Number.isInteger(candidate.lastStatus) || candidate.lastStatus < 100 || candidate.lastStatus > 599)) continue;
        if (candidate.lastFailureAt !== undefined && (!Number.isFinite(candidate.lastFailureAt) || candidate.lastFailureAt < 0)) continue;
        if (candidate.lastSuccessAt !== undefined && (!Number.isFinite(candidate.lastSuccessAt) || candidate.lastSuccessAt < 0)) continue;
        if (restored.has(provider)) continue;
        const now = this.now();
        if (!Number.isFinite(now)) throw new Error("Provider health clock must return a finite timestamp.");
        restored.set(provider, {
          provider,
          consecutiveFailures: candidate.consecutiveFailures as number,
          cooldownUntil: candidate.cooldownUntil as number,
          ...(candidate.lastFailureKind ? { lastFailureKind: candidate.lastFailureKind } : {}),
          ...(candidate.lastStatus !== undefined ? { lastStatus: candidate.lastStatus } : {}),
          ...(candidate.lastFailureAt !== undefined ? { lastFailureAt: candidate.lastFailureAt } : {}),
          ...(candidate.lastSuccessAt !== undefined ? { lastSuccessAt: candidate.lastSuccessAt } : {}),
          available: (candidate.cooldownUntil as number) <= now,
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes("clock")) throw error;
      }
    }
    this.states.clear();
    for (const [provider, state] of restored) this.states.set(provider, state);
    return restored.size;
  }

  private assertFailure(failure: ProviderFailure): void {
    if (!failure || typeof failure !== "object") throw new Error("Provider failure details are invalid.");
    if (failure.kind === "http") {
      if (!Number.isInteger(failure.status) || failure.status < 100 || failure.status > 599) {
        throw new Error("Provider HTTP status must be an integer between 100 and 599.");
      }
      if (failure.retryAfter !== undefined &&
          !((typeof failure.retryAfter === "number" && Number.isFinite(failure.retryAfter) && failure.retryAfter >= 0) ||
            (typeof failure.retryAfter === "string" && failure.retryAfter.length <= 128))) {
        throw new Error("Provider Retry-After value is invalid.");
      }
      return;
    }
    if (failure.kind === "network") {
      if (failure.code !== undefined &&
          (typeof failure.code !== "string" || !/^[A-Za-z0-9_]{1,64}$/.test(failure.code))) {
        throw new Error("Provider network error code is invalid.");
      }
      return;
    }
    if (failure.kind !== "timeout" && failure.kind !== "unknown") {
      throw new Error("Provider failure kind is unsupported.");
    }
  }

  private assertProvider(provider: string): string {
    if (typeof provider !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(provider)) {
      throw new Error("Provider ID must be a safe 1–128 character identifier.");
    }
    return provider;
  }
}
