import { describe, expect, test } from "bun:test";
import { createUserConfiguredQuotaSnapshot, createModelQuotaLedger, selectModelRoute, type ModelRouteCandidate } from "./model-routing";

const candidates: ModelRouteCandidate[] = [
  { provider: "cloud-a", accountId: "acct-1", modelId: "large-coder", tasks: ["coding", "reasoning"], locality: "hosted", enabled: true, providerAvailable: true },
  { provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder", tasks: ["coding"], locality: "hosted", enabled: true, providerAvailable: true },
  { provider: "local-llama", accountId: "local", modelId: "qwen-local", tasks: ["coding", "general"], locality: "local", enabled: true, providerAvailable: true },
];

describe("manual quota snapshot input", () => {
  test("accepts valid numeric snapshots and stamps them with host time", () => {
    expect(createUserConfiguredQuotaSnapshot({
      provider: "cloud-a", modelId: "large-coder", limit: 10, used: 12, resetAt: 500,
    }, () => 100)).toEqual({
      provider: "cloud-a", accountId: "cloud-a", modelId: "large-coder",
      limit: 10, used: 12, resetAt: 500, observedAt: 100, source: "user-configured",
    });
  });

  test("rejects malformed manual quota input", () => {
    const invalidInputs: unknown[] = [
      null, [], "cloud-a",
      { provider: {}, modelId: "model" },
      { provider: "cloud-a", modelId: 42 },
      { provider: "cloud-a", modelId: "model", limit: "10", used: 1 },
      { provider: "cloud-a", modelId: "model", limit: 10, used: -1 },
      { provider: "cloud-a", modelId: "model", limit: 10 },
      { provider: "cloud-a", modelId: "model", limit: 10, used: 1, resetAt: 1.5 },
    ];
    for (const input of invalidInputs) {
      expect(() => createUserConfiguredQuotaSnapshot(input, () => 100)).toThrow();
    }
  });

  test("rejects an invalid host clock", () => {
    expect(() => createUserConfiguredQuotaSnapshot({
      provider: "cloud-a", modelId: "model",
    }, () => Number.NaN)).toThrow("clock");
  });
});

describe("account and model aware routing", () => {
  test("tracks quota separately for each model under the same account", () => {
    const quota = createModelQuotaLedger(() => 100);
    quota.update({ provider: "cloud-a", accountId: "acct-1", modelId: "large-coder", limit: 100, used: 100, observedAt: 50, source: "provider" });
    quota.update({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder", limit: 1000, used: 2, observedAt: 50, source: "provider" });
    expect(quota.get({ provider: "cloud-a", accountId: "acct-1", modelId: "large-coder" }).status).toBe("exhausted");
    expect(quota.get({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder" })).toMatchObject({ status: "available", remaining: 998 });
  });

  test("falls back to another model when the preferred model quota is exhausted", () => {
    const quota = createModelQuotaLedger(() => 100);
    quota.update({ provider: "cloud-a", accountId: "acct-1", modelId: "large-coder", limit: 10, used: 10, observedAt: 50, source: "provider" });
    const result = selectModelRoute(candidates, { task: "coding", privacy: "approved-hosted", allowedProviders: ["cloud-a"], preferredModelIds: ["large-coder", "fast-coder"] }, quota);
    expect(result?.selected.modelId).toBe("fast-coder");
    expect(result?.skipped[0].reason).toBe("model-account-quota-exhausted");
  });

  test("preserves provider-reported usage above the stated limit", () => {
    const quota = createModelQuotaLedger(() => 100);
    const identity = { provider: "cloud-a", accountId: "acct-1", modelId: "large-coder" };
    quota.update({ ...identity, limit: 10, used: 12, observedAt: 80, source: "provider" });
    expect(quota.get(identity)).toMatchObject({
      status: "exhausted",
      remaining: 0,
      snapshot: { limit: 10, used: 12 },
    });
  });

  test("local-only routing never selects hosted models", () => {
    const result = selectModelRoute(candidates, { task: "coding", privacy: "local-only" }, createModelQuotaLedger());
    expect(result?.selected.modelId).toBe("qwen-local");
    expect(result?.skipped.some((item) => item.reason === "local-only-policy")).toBe(true);
  });

  test("unknown quota remains eligible without inventing limits or resets", () => {
    const quota = createModelQuotaLedger(() => 100);
    expect(quota.get({ provider: "cloud-a", accountId: "acct-1", modelId: "large-coder" }).status).toBe("unknown");
    const result = selectModelRoute(candidates, { task: "coding", privacy: "approved-hosted", allowedProviders: ["cloud-a"], preferredModelIds: ["large-coder"] }, quota);
    expect(result?.selected.modelId).toBe("large-coder");
    expect(result?.fallback).toBe(false);
  });

  test("does not use a quota snapshot older than the current observation", () => {
    const quota = createModelQuotaLedger(() => 100);
    quota.update({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder", limit: 10, used: 3, observedAt: 80, source: "provider" });
    quota.update({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder", limit: 10, used: 10, observedAt: 70, source: "provider" });
    expect(quota.get({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder" })).toMatchObject({ status: "available", remaining: 7 });
  });

  test("keeps the first snapshot when concurrent refreshes share an observation timestamp", () => {
    const quota = createModelQuotaLedger(() => 100);
    const identity = { provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder" };
    quota.update({ ...identity, limit: 10, used: 2, observedAt: 80, source: "provider" });
    const lateRefresh = quota.update({ ...identity, limit: 10, used: 10, observedAt: 80, source: "provider" });
    expect(lateRefresh).toMatchObject({ used: 2, observedAt: 80 });
    expect(quota.get(identity)).toMatchObject({ status: "available", remaining: 8 });
  });

  test("restores the first snapshot when persisted entries share an observation timestamp", () => {
    const quota = createModelQuotaLedger(() => 100);
    const identity = { provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder" };
    quota.restore([
      { ...identity, limit: 10, used: 2, observedAt: 80, source: "provider" },
      { ...identity, limit: 10, used: 10, observedAt: 80, source: "provider" },
    ]);
    expect(quota.get(identity)).toMatchObject({ status: "available", remaining: 8 });
  });

  test("keeps the existing ledger intact when a restored snapshot is invalid", () => {
    const quota = createModelQuotaLedger(() => 100);
    const identity = { provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder" };
    quota.update({ ...identity, limit: 10, used: 2, observedAt: 80, source: "provider" });
    expect(() => quota.restore([
      { ...identity, limit: 10, used: 10, observedAt: 90, source: "provider" },
      { ...identity, limit: -1, used: 0, observedAt: 95, source: "provider" },
    ])).toThrow("limit");
    expect(quota.get(identity)).toMatchObject({ status: "available", remaining: 8, snapshot: { observedAt: 80 } });
  });

  test("validates the clock even when the quota ledger is empty", () => {
    const quota = createModelQuotaLedger(() => Number.NaN);
    expect(() => quota.get({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder" })).toThrow("clock");
  });

  test("treats expired quota snapshots as unknown until refreshed", () => {
    const quota = createModelQuotaLedger(() => 500);
    quota.update({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder", limit: 10, used: 10, resetAt: 400, observedAt: 100, source: "provider" });
    expect(quota.get({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder" }).status).toBe("unknown");
  });


  test("treats stale quota without a reset timestamp as unknown", () => {
    const now = 10 * 24 * 60 * 60 * 1000;
    const quota = createModelQuotaLedger(() => now);
    quota.update({ provider: "cloud-a", accountId: "acct-1", modelId: "large-coder", limit: 10, used: 10, observedAt: now - 8 * 24 * 60 * 60 * 1000, source: "provider" });
    expect(quota.get({ provider: "cloud-a", accountId: "acct-1", modelId: "large-coder" })).toMatchObject({ status: "unknown", reason: "Quota snapshot is stale; refresh provider data before treating it as exhausted." });
  });

  test("allows a caller to configure the quota freshness window", () => {
    const quota = createModelQuotaLedger(() => 10_000, { maxAgeMs: 20_000 });
    quota.update({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder", limit: 10, used: 10, observedAt: 1, source: "provider" });
    expect(quota.get({ provider: "cloud-a", accountId: "acct-1", modelId: "fast-coder" }).status).toBe("exhausted");
  });

  test("rejects invalid freshness windows and clocks", () => {
    expect(() => createModelQuotaLedger(Date.now, { maxAgeMs: 0 })).toThrow("maxAgeMs");
    const quota = createModelQuotaLedger(() => Number.NaN);
    expect(() => quota.get({ provider: "cloud-a", accountId: "acct-1", modelId: "large-coder" })).toThrow("clock");
  });

  test("rejects malformed quota identifiers and values", () => {
    const quota = createModelQuotaLedger();
    expect(() => quota.update({ provider: "../evil", accountId: "a", modelId: "m", limit: 1, used: 0, observedAt: 1, source: "provider" })).toThrow("safe");
    expect(() => quota.update({ provider: "p", accountId: "a", modelId: "m", limit: -1, used: 0, observedAt: 1, source: "provider" })).toThrow("limit");
  });

  test("does not route hosted models in approved-hosted mode without explicit provider allowlist", () => {
    const result = selectModelRoute(candidates, { task: "coding", privacy: "approved-hosted" }, createModelQuotaLedger());
    expect(result?.selected.locality).toBe("local");
  });
});
