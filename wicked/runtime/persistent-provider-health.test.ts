import { describe, expect, test } from "bun:test";
import { PersistentProviderHealthRegistry } from "./persistent-provider-health";

describe("persistent provider health registry", () => {
  test("restores cooldowns and persists later provider outcomes", async () => {
    let now = 10_000;
    const values = new Map<string, unknown>([["wicked.provider-health.v1", [
      { provider: "provider-a", consecutiveFailures: 2, cooldownUntil: 20_000, lastFailureKind: "timeout" },
    ]]]);
    const storage = {
      get: async (key: string) => values.get(key),
      set: async (key: string, value: unknown) => { values.set(key, value); },
    };
    const health = new PersistentProviderHealthRegistry(storage, { now: () => now });
    expect(health.get.bind(health, "provider-a")).toThrow("initialized");
    expect(await health.initialize()).toBe(1);
    expect(health.get("provider-a").available).toBe(false);
    now = 20_000;
    expect(health.get("provider-a").available).toBe(true);
    await health.recordFailure("provider-b", { kind: "http", status: 429, retryAfter: "30" });
    expect(values.get("wicked.provider-health.v1")).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: "provider-b", lastFailureKind: "http", lastStatus: 429 }),
    ]));
    await health.recordSuccess("provider-b");
    expect(health.get("provider-b")).toMatchObject({
      consecutiveFailures: 0,
      lastFailureAt: 20_000,
      lastSuccessAt: 20_000,
    });
    expect(values.get("wicked.provider-health.v1")).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: "provider-b", lastFailureAt: 20_000, lastSuccessAt: 20_000 }),
    ]));
  });

  test("does not persist request payloads or error details", async () => {
    let stored: unknown;
    const storage = {
      get: async () => undefined,
      set: async (_key: string, value: unknown) => { stored = value; },
    };
    const health = new PersistentProviderHealthRegistry(storage);
    await health.initialize();
    await health.recordFailure("provider-a", { kind: "network", code: "ECONNRESET" });
    const serialized = JSON.stringify(stored);
    expect(serialized).not.toContain("prompt");
    expect(serialized).not.toContain("credential");
    expect(serialized).not.toContain("ECONNRESET");
    expect(serialized).toContain('"lastFailureKind":"network"');
  });

  test("rejects use before initialization and invalid storage keys", async () => {
    const storage = { get: async () => undefined, set: async () => undefined };
    expect(() => new PersistentProviderHealthRegistry(storage, {}, "../unsafe")).toThrow("storage key");
    const health = new PersistentProviderHealthRegistry(storage);
    expect(() => health.snapshot()).toThrow("initialized");
  });
});
