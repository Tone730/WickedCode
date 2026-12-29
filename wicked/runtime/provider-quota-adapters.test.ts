import { describe, expect, test } from "bun:test";
import { createProviderQuotaAdapterRegistry, type ProviderQuotaAdapter } from "./provider-quota-adapters";

function adapter(overrides: Partial<ProviderQuotaAdapter> = {}): ProviderQuotaAdapter {
  return {
    provider: "verified-provider",
    label: "Verified provider",
    scope: "account-model",
    authentication: "existing-provider-credentials",
    async refresh(request) {
      return { ...request, limit: 100, used: 25, resetAt: 2_000, observedAt: 1_000 };
    },
    ...overrides,
  };
}

describe("provider quota adapter registry", () => {
  test("does not guess support for providers without an explicit adapter", async () => {
    const registry = createProviderQuotaAdapterRegistry();
    expect(await registry.refresh({ provider: "unknown", accountId: "acct", modelId: "model" }))
      .toEqual({ status: "unsupported", provider: "unknown" });
    expect(registry.list()).toEqual([]);
  });

  test("normalizes a verified provider response without retaining extra fields", async () => {
    const registry = createProviderQuotaAdapterRegistry([adapter({
      async refresh(request) {
        return { ...request, limit: 100, used: 25, observedAt: 1_000, credential: "must-not-escape" } as never;
      },
    })]);
    expect(await registry.refresh({ provider: "verified-provider", accountId: "acct", modelId: "model" }))
      .toEqual({
        status: "refreshed",
        snapshot: {
          provider: "verified-provider", accountId: "acct", modelId: "model",
          limit: 100, used: 25, observedAt: 1_000, source: "provider",
        },
      });
  });

  test("normalizes account-wide quota data without assigning it to one model", async () => {
    const registry = createProviderQuotaAdapterRegistry([adapter({
      scope: "account",
      async refresh(request) { return { ...request, modelId: "*", scope: "account", limit: 50, used: 20, observedAt: 1_000 }; },
    })]);
    expect(await registry.refresh({ provider: "verified-provider", accountId: "acct", modelId: "model-a" }))
      .toMatchObject({ status: "refreshed", snapshot: { modelId: "*", scope: "account", limit: 50, used: 20 } });
  });

  test("rejects account-wide results that claim a model-specific identity", async () => {
    const registry = createProviderQuotaAdapterRegistry([adapter({
      scope: "account",
      async refresh(request) { return { ...request, limit: 50, used: 20, observedAt: 1_000 }; },
    })]);
    expect(await registry.refresh({ provider: "verified-provider", accountId: "acct", modelId: "model-a" }))
      .toMatchObject({ status: "unavailable", reason: "invalid-response" });
  });

  test("rejects mismatched identities and partial limit data", async () => {
    const mismatch = createProviderQuotaAdapterRegistry([adapter({
      async refresh(request) { return { ...request, accountId: "other", limit: 100, used: 1, observedAt: 1 }; },
    })]);
    expect(await mismatch.refresh({ provider: "verified-provider", accountId: "acct", modelId: "model" }))
      .toMatchObject({ status: "unavailable", reason: "invalid-response" });

    const partial = createProviderQuotaAdapterRegistry([adapter({
      async refresh(request) { return { ...request, limit: 100, observedAt: 1 }; },
    })]);
    expect(await partial.refresh({ provider: "verified-provider", accountId: "acct", modelId: "model" }))
      .toMatchObject({ status: "unavailable", reason: "invalid-response" });
  });

  test("sanitizes adapter exceptions instead of leaking provider error details", async () => {
    const registry = createProviderQuotaAdapterRegistry([adapter({
      async refresh() { throw new Error("secret token response body"); },
    })]);
    expect(await registry.refresh({ provider: "verified-provider", accountId: "acct", modelId: "model" }))
      .toEqual({ status: "unavailable", provider: "verified-provider", reason: "request-failed" });
  });

  test("rejects malformed runtime adapter definitions", () => {
    expect(() => createProviderQuotaAdapterRegistry([adapter({ label: 42 as never })])).toThrow("label is invalid");
    expect(() => createProviderQuotaAdapterRegistry([adapter({ refresh: undefined as never })])).toThrow("refresh handler is invalid");
    expect(() => createProviderQuotaAdapterRegistry([null as never])).toThrow("definition is invalid");
  });

  test("rejects duplicate providers and unsafe identities", async () => {
    expect(() => createProviderQuotaAdapterRegistry([adapter(), adapter()])).toThrow("Only one");
    const registry = createProviderQuotaAdapterRegistry();
    await expect(registry.refresh({ provider: "../unsafe", accountId: "acct", modelId: "model" })).rejects.toThrow("safe");
  });

  test("times out a provider adapter that never settles", async () => {
    const registry = createProviderQuotaAdapterRegistry([adapter({
      async refresh() { return new Promise(() => {}); },
    })], { timeoutMs: 5 });
    expect(await registry.refresh({ provider: "verified-provider", accountId: "acct", modelId: "model" }))
      .toEqual({ status: "unavailable", provider: "verified-provider", reason: "timeout" });
  });

  test("returns promptly when the caller aborts a pending adapter request", async () => {
    const registry = createProviderQuotaAdapterRegistry([adapter({
      async refresh() { return new Promise(() => {}); },
    })], { timeoutMs: 10_000 });
    const controller = new AbortController();
    const pending = registry.refresh(
      { provider: "verified-provider", accountId: "acct", modelId: "model" },
      controller.signal,
    );
    controller.abort();
    await expect(pending).resolves.toEqual({
      status: "unavailable", provider: "verified-provider", reason: "request-failed",
    });
  });

  test("rejects invalid timeout configuration", () => {
    expect(() => createProviderQuotaAdapterRegistry([], { timeoutMs: 0 })).toThrow("timeout");
    expect(() => createProviderQuotaAdapterRegistry([], { timeoutMs: 120_001 })).toThrow("timeout");
  });

  test("returns no-data and honors an already-aborted signal", async () => {
    const registry = createProviderQuotaAdapterRegistry([adapter({ async refresh() { return undefined; } })]);
    expect(await registry.refresh({ provider: "verified-provider", accountId: "acct", modelId: "model" }))
      .toMatchObject({ status: "unavailable", reason: "no-data" });
    const controller = new AbortController();
    controller.abort();
    expect(await registry.refresh({ provider: "verified-provider", accountId: "acct", modelId: "model" }, controller.signal))
      .toMatchObject({ status: "unavailable", reason: "request-failed" });
  });
});
