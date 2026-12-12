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

  test("applies only configured generation overrides", () => {
    expect(openCodeGenerationOptions("build", config)).toEqual({
      temperature: 0.15,
      maxTokens: 4096,
    });
    expect(openCodeGenerationOptions("review", config)).toEqual({});
  });
});
