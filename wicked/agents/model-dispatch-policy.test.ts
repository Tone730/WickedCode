import { describe, expect, it, vi } from "vitest";
import { createModelDispatchEligibility } from "./model-dispatch-policy";

const local = { provider: "ollama", modelId: "qwen-coder" };
const hosted = { provider: "openrouter", modelId: "coder-cloud" };

describe("createModelDispatchEligibility", () => {
  it("blocks hosted models under local-only policy", () => {
    const eligible = createModelDispatchEligibility({
      privacy: "local-only",
      isLocalProvider: (provider) => provider === "ollama",
    });
    expect(eligible(local)).toBeUndefined();
    expect(eligible(hosted)).toContain("local-only");
  });

  it("requires explicit approval for hosted providers", () => {
    const eligible = createModelDispatchEligibility({
      privacy: "approved-hosted",
      isLocalProvider: (provider) => provider === "ollama",
      allowedProviders: ["openrouter"],
    });
    expect(eligible(local)).toBeUndefined();
    expect(eligible(hosted)).toBeUndefined();
    const denied = createModelDispatchEligibility({
      privacy: "approved-hosted",
      isLocalProvider: (provider) => provider === "ollama",
    });
    expect(denied(hosted)).toContain("not explicitly approved");
  });

  it("blocks providers outside an explicit allowlist", () => {
    const eligible = createModelDispatchEligibility({
      privacy: "any-configured",
      allowedProviders: ["ollama"],
      isLocalProvider: (provider) => provider === "ollama",
    });
    expect(eligible(local)).toBeUndefined();
    expect(eligible(hosted)).toContain("allowlist");
  });

  it("excludes provider cooldowns and confirmed model/account quota exhaustion", () => {
    const eligible = createModelDispatchEligibility({
      privacy: "any-configured",
      isLocalProvider: () => false,
      isProviderAvailable: (provider) => provider !== "openrouter",
      getQuotaAvailability: (reference) => reference.modelId === "exhausted" ? "exhausted" : "available",
    });
    expect(eligible(hosted)).toContain("cooldown");
    expect(eligible({ provider: "anthropic", modelId: "exhausted" })).toContain("quota");
  });

  it("keeps unknown quota eligible rather than inventing a limit", () => {
    const eligible = createModelDispatchEligibility({
      privacy: "any-configured",
      isLocalProvider: () => false,
      getQuotaAvailability: () => "unknown",
    });
    expect(eligible(hosted)).toBeUndefined();
  });

  it("validates malformed policy configuration and allowlists", () => {
    expect(() => createModelDispatchEligibility({
      privacy: "unsafe" as never, isLocalProvider: () => true,
    })).toThrow("privacy policy");
    expect(() => createModelDispatchEligibility({
      privacy: "any-configured", isLocalProvider: () => true,
      allowedProviders: ["ollama", "ollama"],
    })).toThrow("duplicates");
  });

  it("rejects malformed quota callback results", () => {
    const eligible = createModelDispatchEligibility({
      privacy: "any-configured",
      isLocalProvider: () => true,
      getQuotaAvailability: vi.fn(() => "maybe" as never),
    });
    expect(() => eligible(local)).toThrow("quota availability");
  });
});
