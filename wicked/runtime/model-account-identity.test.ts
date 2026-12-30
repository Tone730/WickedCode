import { describe, expect, test } from "bun:test";
import { formatQuotaAccountLabel, isQuotaAccountIdentityAvailable, resolveModelQuotaAccountId, resolveVerifiedUsageAccountId } from "./model-account-identity";

describe("model quota account identity", () => {
  test("separates saved credentials without exposing credential secrets", () => {
    expect(resolveModelQuotaAccountId("openai", { type: "credential", id: "cred_one" }))
      .toBe("credential:cred_one");
    expect(resolveModelQuotaAccountId("openai", { type: "credential", id: "cred_two" }))
      .toBe("credential:cred_two");
  });

  test("keeps environment and unconnected providers in the provider bucket", () => {
    expect(resolveModelQuotaAccountId("openai", { type: "env", name: "OPENAI_API_KEY" })).toBe("openai");
    expect(resolveModelQuotaAccountId("openai", undefined)).toBe("openai");
  });

  test("rejects unsafe provider and credential identifiers", () => {
    expect(() => resolveModelQuotaAccountId("../openai", undefined)).toThrow("Provider ID");
    expect(() => resolveModelQuotaAccountId("openai", { type: "credential", id: "bad id" })).toThrow("Credential");
    expect(() => resolveModelQuotaAccountId("openai", { type: "credential", id: "a".repeat(150) })).toThrow("Credential");
    expect(() => resolveModelQuotaAccountId("openai", { type: "env", name: "OPENAI API KEY" })).toThrow("Environment");
  });
});

describe("quota account labels", () => {
  test("labels provider defaults and masks saved credential identifiers", () => {
    expect(formatQuotaAccountLabel("openai", "openai")).toBe("provider default");
    expect(formatQuotaAccountLabel("credential:cred_sensitive_full", "openai"))
      .toBe("saved sign-in · …e_full");
  });

  test("does not display arbitrary account identifiers", () => {
    expect(formatQuotaAccountLabel("other-account-name", "openai")).toBe("separate account");
  });
});


describe("quota account identity lookup availability", () => {
  test("treats lookup failures as unknown rather than provider-default identity", () => {
    const unavailable = new Set(["openai"]);
    expect(isQuotaAccountIdentityAvailable(unavailable, "openai")).toBe(false);
    expect(isQuotaAccountIdentityAvailable(unavailable, "anthropic")).toBe(true);
  });
});

describe("verified usage account resolution", () => {
  test("uses the resolved account only while identity remains available", async () => {
    const unavailable = new Set<string>();
    const resolve = async () => "credential:cred_verified";
    const result = await resolveVerifiedUsageAccountId(
      "openai",
      resolve,
      (provider) => !unavailable.has(provider),
    );
    expect(result).toBe("credential:cred_verified");
  });

  test("skips usage when identity is already unavailable without calling resolver", async () => {
    const unavailable = new Set(["openai"]);
    let calls = 0;
    const result = await resolveVerifiedUsageAccountId(
      "openai",
      async () => { calls += 1; return "openai"; },
      (provider) => !unavailable.has(provider),
    );
    expect(result).toBeUndefined();
    expect(calls).toBe(0);
  });

  test("skips usage if identity becomes unavailable during async lookup", async () => {
    const unavailable = new Set<string>();
    const result = await resolveVerifiedUsageAccountId(
      "openai",
      async () => {
        unavailable.add("openai");
        return "openai";
      },
      (provider) => !unavailable.has(provider),
    );
    expect(result).toBeUndefined();
  });

  test("fails closed when lookup rejects or returns an unsafe account ID", async () => {
    const available = () => true;
    await expect(resolveVerifiedUsageAccountId("openai", async () => {
      throw new Error("sensitive host detail");
    }, available)).resolves.toBeUndefined();
    await expect(resolveVerifiedUsageAccountId("openai", async () => "../wrong-account", available))
      .resolves.toBeUndefined();
  });
});
