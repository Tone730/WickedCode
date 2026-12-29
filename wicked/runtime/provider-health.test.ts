import { describe, expect, test } from "bun:test";
import { ProviderHealthRegistry } from "./provider-health";

describe("provider health cooldowns", () => {
  test("cools down a provider on rate limits and honours Retry-After seconds", () => {
    let now = 10_000;
    const health = new ProviderHealthRegistry({ now: () => now, baseCooldownMs: 1_000 });
    const result = health.recordFailure("openrouter", { kind: "http", status: 429, retryAfter: "12" });
    expect(result.cooldownUntil).toBe(22_000);
    expect(result.lastFailureAt).toBe(10_000);
    expect(health.isAvailable("openrouter")).toBe(false);
    now = 22_000;
    expect(health.isAvailable("openrouter")).toBe(true);
  });

  test("parses an HTTP-date Retry-After header", () => {
    const now = Date.parse("2026-12-20T12:00:00.000Z");
    const health = new ProviderHealthRegistry({ now: () => now, baseCooldownMs: 100 });
    const result = health.recordFailure("provider-a", {
      kind: "http", status: 503, retryAfter: "Sun, 20 Dec 2026 12:00:05 GMT",
    });
    expect(result.cooldownUntil).toBe(now + 5_000);
  });

  test("uses bounded exponential cooldowns for repeated transient failures", () => {
    let now = 0;
    const health = new ProviderHealthRegistry({
      now: () => now, baseCooldownMs: 1_000, maxCooldownMs: 4_000,
    });
    expect(health.recordFailure("provider-a", { kind: "timeout" }).cooldownUntil).toBe(1_000);
    now = 1_000;
    expect(health.recordFailure("provider-a", { kind: "network", code: "ECONNRESET" }).cooldownUntil).toBe(3_000);
    now = 3_000;
    expect(health.recordFailure("provider-a", { kind: "timeout" }).cooldownUntil).toBe(7_000);
  });

  test("does not cool down on non-retryable client errors", () => {
    const health = new ProviderHealthRegistry({ now: () => 100 });
    const result = health.recordFailure("provider-a", { kind: "http", status: 400 });
    expect(result.available).toBe(true);
    expect(result.cooldownUntil).toBe(100);
  });

  test("keeps candidate priority while excluding cooling providers", () => {
    const health = new ProviderHealthRegistry({ now: () => 1_000 });
    health.recordFailure("provider-b", { kind: "http", status: 429 });
    const candidates = [
      { provider: "provider-a", model: "first" },
      { provider: "provider-b", model: "second" },
      { provider: "provider-c", model: "third" },
    ];
    expect(health.availableCandidates(candidates).map((item) => item.model))
      .toEqual(["first", "third"]);
  });

  test("resets failure history after a successful request", () => {
    let now = 100;
    const health = new ProviderHealthRegistry({ now: () => now });
    health.recordFailure("provider-a", { kind: "timeout" });
    now = 250;
    expect(health.recordSuccess("provider-a")).toMatchObject({
      consecutiveFailures: 0, cooldownUntil: 0, available: true,
      lastFailureAt: 100, lastSuccessAt: 250,
    });
    expect(health.get("provider-a").consecutiveFailures).toBe(0);
  });

  test("caps Retry-After and rejects unsafe provider identifiers", () => {
    const health = new ProviderHealthRegistry({ now: () => 0, maxRetryAfterMs: 60_000 });
    expect(health.recordFailure("provider-a", {
      kind: "http", status: 429, retryAfter: "99999",
    }).cooldownUntil).toBe(60_000);
    expect(() => health.get("../provider")).toThrow("safe");
  });
  test("rejects malformed HTTP status and network error codes", () => {
    const health = new ProviderHealthRegistry({ now: () => 0 });
    expect(() => health.recordFailure("provider-a", { kind: "http", status: 999 })).toThrow("between 100 and 599");
    expect(() => health.recordFailure("provider-a", { kind: "network", code: "../secret" })).toThrow("code is invalid");
    expect(() => health.recordFailure("provider-a", { kind: "network", code: "x".repeat(65) })).toThrow("code is invalid");
  });

  test("rejects non-finite cooldown configuration and clock values", () => {
    expect(() => new ProviderHealthRegistry({ baseCooldownMs: Number.POSITIVE_INFINITY })).toThrow("finite positive");
    expect(() => new ProviderHealthRegistry({ maxCooldownMs: Number.NaN })).toThrow("finite positive");
    const health = new ProviderHealthRegistry({ now: () => Number.NaN });
    expect(() => health.recordFailure("provider-a", { kind: "timeout" })).toThrow("finite timestamp");
  });

  test("rejects a non-finite clock when reading existing provider state", () => {
    let now = 0;
    const health = new ProviderHealthRegistry({ now: () => now });
    health.recordFailure("provider-a", { kind: "timeout" });
    now = Number.POSITIVE_INFINITY;
    expect(() => health.get("provider-a")).toThrow("finite timestamp");
    expect(() => health.isAvailable("provider-a")).toThrow("finite timestamp");
  });

  test("restores bounded provider state and recomputes availability", () => {
    const health = new ProviderHealthRegistry({ now: () => 5_000 });
    const count = health.restore([
      { provider: "provider-a", consecutiveFailures: 2, cooldownUntil: 6_000, lastFailureKind: "timeout", lastFailureAt: 4_500, lastSuccessAt: 3_000, available: false },
      { provider: "provider-d", consecutiveFailures: 1, cooldownUntil: 6_000, lastFailureAt: Number.NaN, available: false },
      { provider: "../bad", consecutiveFailures: 1, cooldownUntil: 9_000, available: false },
      { provider: "provider-b", consecutiveFailures: -1, cooldownUntil: 9_000, available: false },
      { provider: "provider-c", consecutiveFailures: 1, cooldownUntil: 4_000, lastStatus: 999, available: true },
    ]);
    expect(count).toBe(1);
    expect(health.get("provider-a")).toMatchObject({ consecutiveFailures: 2, available: false, lastFailureAt: 4_500, lastSuccessAt: 3_000 });
    expect(health.get("provider-b").consecutiveFailures).toBe(0);
  });

  test("restores no more than 128 provider records", () => {
    const health = new ProviderHealthRegistry({ now: () => 0 });
    const records = Array.from({ length: 140 }, (_, i) => ({
      provider: "provider-" + i, consecutiveFailures: 0, cooldownUntil: 0, available: true,
    }));
    expect(health.restore(records)).toBe(128);
    expect(health.snapshot()).toHaveLength(128);
  });

  test("rejects retry-after strings that are unbounded", () => {
    const health = new ProviderHealthRegistry({ now: () => 0 });
    expect(() => health.recordFailure("provider-a", {
      kind: "http", status: 429, retryAfter: "x".repeat(129),
    })).toThrow("Retry-After value is invalid");
  });

});