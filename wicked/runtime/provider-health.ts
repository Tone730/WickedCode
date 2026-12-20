/**
 * Provider health and cooldown bookkeeping.
 *
 * This module does not retry requests or hide provider errors. The host records
 * failures from its real request adapter, then consults this registry before
 * selecting the next configured model. State is intentionally in-memory and
 * scoped to one host process; credentials and response bodies are never stored.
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
    this.baseCooldownMs = Math.max(1, options.baseCooldownMs ?? 1_000);
    this.maxCooldownMs = Math.max(this.baseCooldownMs, options.maxCooldownMs ?? 300_000);
    this.maxRetryAfterMs = Math.max(1, options.maxRetryAfterMs ?? 3_600_000);
  }

  recordFailure(provider: string, failure: ProviderFailure): ProviderHealthSnapshot {
    const key = this.assertProvider(provider);
    const previous = this.states.get(key);
    const failures = (previous?.consecutiveFailures ?? 0) + 1;
    const now = this.now();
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
    const state: ProviderHealthSnapshot = {
      provider: key,
      consecutiveFailures: failures,
      cooldownUntil: now + delay,
      lastFailureKind: failure.kind,
      ...(failure.kind === "http" ? { lastStatus: failure.status } : {}),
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
      available: true,
    };
    this.states.set(key, state);
    return { ...state };
  }

  get(provider: string): ProviderHealthSnapshot {
    const key = this.assertProvider(provider);
    const state = this.states.get(key);
    if (!state) return { provider: key, consecutiveFailures: 0, cooldownUntil: 0, available: true };
    return { ...state, available: state.cooldownUntil <= this.now() };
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

  private assertProvider(provider: string): string {
    if (typeof provider !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(provider)) {
      throw new Error("Provider ID must be a safe 1–128 character identifier.");
    }
    return provider;
  }
}
