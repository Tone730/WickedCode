import { describe, expect, test } from "bun:test";
import { openCodeGenerationOptions, resolveOpenCodeAgentRoute } from "./opencode-routing";
import type { OpenCodeAgentRoutingConfig, OpenCodeModelRecord } from "./opencode-routing";

const config: OpenCodeAgentRoutingConfig = {
  agentRoles: { build: "coder", review: "reviewer" },
  assignments: {
    coder: {
      primary: { provider: "ollama", modelId: "qwen-coder" },
      fallback: { provider: "ollama", modelId: "deepseek-coder" },
      temperature: 0.15,
      maxOutputTokens: 4096,
    },
  },
};

const models: OpenCodeModelRecord[] = [
  { providerID: "ollama", id: "qwen-coder", capabilities: { tools: false }, limit: { context: 8192 } },
  { providerID: "ollama", id: "deepseek-coder", capabilities: { tools: true }, limit: { context: 16384 } },
  { providerID: "openai", id: "gpt-coder", capabilities: { tools: true }, limit: { context: 32768 } },
];

describe("OpenCode routing adapter", () => {
  test("routes to a compatible same-provider fallback", () => {
    const result = resolveOpenCodeAgentRoute({
      agent: "build",
      current: { providerID: "ollama", id: "default" },
      config,
      models,
    });
    expect(result).toMatchObject({
      routed: true,
      role: "coder",
      model: { providerID: "ollama", id: "deepseek-coder" },
      selectedFrom: "fallback",
    });
  });

  test("does not route across providers even when that model is available", () => {
    const crossProvider: OpenCodeAgentRoutingConfig = {
      agentRoles: { build: "coder" },
      assignments: {
        coder: { primary: { provider: "openai", modelId: "gpt-coder" } },
      },
    };
    const result = resolveOpenCodeAgentRoute({
      agent: "build",
      current: { providerID: "ollama", id: "default" },
      config: crossProvider,
      models,
    });
    expect(result.routed).toBe(false);
    expect(result.model).toBeUndefined();
    expect(result.diagnostics.some((item) => item.includes("Primary"))).toBe(true);
  });

  test("leaves unmapped OpenCode agents unchanged", () => {
    const result = resolveOpenCodeAgentRoute({
      agent: "explore",
      current: { providerID: "ollama", id: "default" },
      config,
      models,
    });
    expect(result.routed).toBe(false);
    expect(result.diagnostics[0]).toContain("No Wicked role mapping");
  });

  test("does not route when tool capability metadata is missing or false", () => {
    const result = resolveOpenCodeAgentRoute({
      agent: "build",
      current: { providerID: "ollama", id: "default" },
      config,
      models: [{ providerID: "ollama", id: "qwen-coder", limit: { context: 8192 } }],
    });
    expect(result.routed).toBe(false);
  });


  test("routes all game specialist roles and applies their generation overrides", () => {
    const specialistRoles = ["game-developer", "roblox-luau", "fivem", "game-security"] as const;
    const specialistConfig: OpenCodeAgentRoutingConfig = {
      agentRoles: {
        "game-developer": "game-developer",
        "roblox-luau": "roblox-luau",
        fivem: "fivem",
        "game-security": "game-security",
      },
      assignments: {
        "game-developer": { primary: { provider: "ollama", modelId: "game-developer" }, temperature: 0.2, maxOutputTokens: 2048 },
        "roblox-luau": { primary: { provider: "ollama", modelId: "roblox-luau" }, temperature: 0.2, maxOutputTokens: 2048 },
        fivem: { primary: { provider: "ollama", modelId: "fivem" }, temperature: 0.2, maxOutputTokens: 2048 },
        "game-security": { primary: { provider: "ollama", modelId: "game-security" }, temperature: 0.2, maxOutputTokens: 2048 },
      },
    };
    const specialistModels: OpenCodeModelRecord[] = specialistRoles.map((role) => ({
      providerID: "ollama",
      id: role,
      capabilities: { tools: true },
      limit: { context: 8192 },
    }));

    for (const role of specialistRoles) {
      const result = resolveOpenCodeAgentRoute({
        agent: role,
        current: { providerID: "ollama", id: "default" },
        config: specialistConfig,
        models: specialistModels,
      });
      expect(result).toMatchObject({
        routed: true,
        role,
        model: { providerID: "ollama", id: role },
        selectedFrom: "primary",
      });
      expect(openCodeGenerationOptions(role, specialistConfig)).toEqual({
        temperature: 0.2,
        maxTokens: 2048,
      });
    }
  });

  test("skips an exhausted primary and selects an eligible same-provider fallback", () => {
    const eligibility = (reference: { provider: string; modelId: string }) =>
      reference.modelId === "qwen-coder" ? "model/account quota is confirmed exhausted" : undefined;
    const result = resolveOpenCodeAgentRoute({
      agent: "build",
      current: { providerID: "ollama", id: "default" },
      config,
      models,
      isEligible: eligibility,
    });
    expect(result).toMatchObject({
      routed: true,
      model: { providerID: "ollama", id: "deepseek-coder" },
      selectedFrom: "fallback",
    });
    expect(result.diagnostics.some((item) => item.includes("quota"))).toBe(true);
  });

  test("does not select a fallback when every same-provider candidate is policy-blocked", () => {
    const result = resolveOpenCodeAgentRoute({
      agent: "build",
      current: { providerID: "ollama", id: "default" },
      config,
      models,
      isEligible: () => "provider is in cooldown or unavailable",
    });
    expect(result.routed).toBe(false);
    expect(result.model).toBeUndefined();
    expect(result.diagnostics.filter((item) => item.includes("cooldown"))).toHaveLength(2);
  });

  test("evaluates quota and privacy eligibility before accepting a primary", () => {
    const result = resolveOpenCodeAgentRoute({
      agent: "build",
      current: { providerID: "ollama", id: "default" },
      config,
      models: models.map((model) => model.id === "qwen-coder"
        ? { ...model, capabilities: { ...model.capabilities, tools: true } }
        : model),
      isEligible: (reference) => reference.provider === "ollama" ? undefined : "blocked by local-only privacy policy",
    });
    expect(result.routed).toBe(true);
    expect(result.model?.id).toBe("qwen-coder");
  });

  test("applies only configured generation overrides", () => {
    expect(openCodeGenerationOptions("build", config)).toEqual({
      temperature: 0.15,
      maxTokens: 4096,
    });
    expect(openCodeGenerationOptions("review", config)).toEqual({});
  });
});
