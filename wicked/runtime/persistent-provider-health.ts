import {
  ProviderHealthRegistry,
  type ProviderFailure,
  type ProviderHealthOptions,
  type ProviderHealthSnapshot,
} from "./provider-health";

export interface ProviderHealthStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

/**
 * Host-side persistence wrapper. Stores only bounded provider identifiers,
 * cooldown timestamps, counters, and fixed failure classifications.
 * Never stores credentials, request bodies, prompts, responses, or raw errors.
 */
export class PersistentProviderHealthRegistry {
  private readonly registry: ProviderHealthRegistry;
  private writeQueue: Promise<void> = Promise.resolve();
  private initialized = false;

  constructor(
    private readonly storage: ProviderHealthStorage,
    options: ProviderHealthOptions = {},
    private readonly storageKey = "wicked.provider-health.v1",
  ) {
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(storageKey)) {
      throw new Error("Provider health storage key is invalid.");
    }
    this.registry = new ProviderHealthRegistry(options);
  }

  async initialize(): Promise<number> {
    const stored = await this.storage.get(this.storageKey);
    const count = this.registry.restore(stored);
    this.initialized = true;
    return count;
  }

  async recordFailure(provider: string, failure: ProviderFailure): Promise<ProviderHealthSnapshot> {
    this.assertInitialized();
    const result = this.registry.recordFailure(provider, failure);
    await this.persist();
    return result;
  }

  async recordSuccess(provider: string): Promise<ProviderHealthSnapshot> {
    this.assertInitialized();
    const result = this.registry.recordSuccess(provider);
    await this.persist();
    return result;
  }

  get(provider: string): ProviderHealthSnapshot {
    this.assertInitialized();
    return this.registry.get(provider);
  }

  availableCandidates<T extends { provider: string }>(candidates: readonly T[]): T[] {
    this.assertInitialized();
    return this.registry.availableCandidates(candidates);
  }

  snapshot(): ProviderHealthSnapshot[] {
    this.assertInitialized();
    return this.registry.snapshot();
  }

  private persist(): Promise<void> {
    const snapshot = this.registry.snapshot().slice(0, 128).map((item) => ({
      provider: item.provider,
      consecutiveFailures: item.consecutiveFailures,
      cooldownUntil: item.cooldownUntil,
      ...(item.lastFailureKind ? { lastFailureKind: item.lastFailureKind } : {}),
      ...(item.lastStatus !== undefined ? { lastStatus: item.lastStatus } : {}),
      ...(item.lastFailureAt !== undefined ? { lastFailureAt: item.lastFailureAt } : {}),
      ...(item.lastSuccessAt !== undefined ? { lastSuccessAt: item.lastSuccessAt } : {}),
      available: item.available,
    }));
    this.writeQueue = this.writeQueue.then(() => this.storage.set(this.storageKey, snapshot));
    return this.writeQueue;
  }

  private assertInitialized(): void {
    if (!this.initialized) throw new Error("Provider health storage must be initialized before use.");
  }
}
