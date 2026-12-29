import { describe, expect, test } from "bun:test";
import { PersistentProviderHealthRegistry } from "./persistent-provider-health";
import { classifyProviderRequestError, classifyProviderRetryType, createProviderRequestHealthAdapter } from "./provider-request-health";

function response(status: number, retryAfter: string | null = null) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => name.toLowerCase() === "retry-after" ? retryAfter : null },
  };
}

describe("provider request health adapter", () => {
  test("records HTTP failures and honours Retry-After without changing the response", async () => {
    let now = 1_000;
    const storage = { get: async () => undefined, set: async () => undefined };
    const health = new PersistentProviderHealthRegistry(storage, { now: () => now });
    await health.initialize();
    const request = createProviderRequestHealthAdapter(health);
    const result = response(429, "10");
    const returned = await request("provider-a", async () => result);
    expect(returned).toBe(result);
    expect(health.get("provider-a")).toMatchObject({
      available: false, lastFailureKind: "http", lastStatus: 429, cooldownUntil: 11_000,
    });
    now = 11_000;
    expect(health.get("provider-a").available).toBe(true);
  });

  test("records success after a successful provider response", async () => {
    const health = new PersistentProviderHealthRegistry(
      { get: async () => undefined, set: async () => undefined },
    );
    await health.initialize();
    await health.recordFailure("provider-a", { kind: "timeout" });
    const request = createProviderRequestHealthAdapter(health);
    const result = response(200);
    expect(await request("provider-a", async () => result)).toBe(result);
    expect(health.get("provider-a")).toMatchObject({ available: true, consecutiveFailures: 0 });
  });

  test("records transport failures but rethrows the original error", async () => {
    const health = new PersistentProviderHealthRegistry(
      { get: async () => undefined, set: async () => undefined },
    );
    await health.initialize();
    const request = createProviderRequestHealthAdapter(health);
    const error = Object.assign(new TypeError("network failed; do not persist"), { code: "ECONNRESET" });
    let thrown: unknown;
    try { await request("provider-a", async () => { throw error; }); } catch (value) { thrown = value; }
    expect(thrown).toBe(error);
    expect(health.get("provider-a")).toMatchObject({ lastFailureKind: "network", available: false });
  });

  test("does not classify intentional aborts or arbitrary application errors", () => {
    expect(classifyProviderRequestError(Object.assign(new Error("cancelled"), { name: "AbortError" }))).toBeUndefined();
    expect(classifyProviderRequestError(new Error("application error"))).toBeUndefined();
    expect(classifyProviderRequestError(Object.assign(new Error("timed out"), { name: "TimeoutError" })))
      .toEqual({ kind: "timeout" });
  });

  test("health storage failure never masks provider response or original request error", async () => {
    const health = new PersistentProviderHealthRegistry(
      { get: async () => undefined, set: async () => { throw new Error("disk unavailable"); } },
    );
    await health.initialize();
    const diagnostics: string[] = [];
    const request = createProviderRequestHealthAdapter(health, {
      onHealthWriteError: (value) => diagnostics.push(value),
    });
    const result = response(503);
    expect(await request("provider-a", async () => result)).toBe(result);
    expect(diagnostics).toEqual(["failure-record"]);
    const error = Object.assign(new TypeError("network"), { code: "ECONNRESET" });
    let thrown: unknown;
    try { await request("provider-a", async () => { throw error; }); } catch (value) { thrown = value; }
    expect(thrown).toBe(error);
    expect(diagnostics).toEqual(["failure-record", "failure-record"]);
  });

  test("classifies only known structured OpenCode retry error types", () => {
    expect(classifyProviderRetryType("TimeoutError")).toEqual({ kind: "timeout" });
    expect(classifyProviderRetryType("ECONNRESET")).toEqual({ kind: "network", code: "ECONNRESET" });
    expect(classifyProviderRetryType("FetchError")).toEqual({ kind: "network" });
    expect(classifyProviderRetryType("APIError")).toBeUndefined();
    expect(classifyProviderRetryType("UnknownError")).toBeUndefined();
    expect(classifyProviderRetryType("x".repeat(129))).toBeUndefined();
  });

});