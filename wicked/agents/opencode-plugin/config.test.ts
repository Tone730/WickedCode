import { describe, expect, test } from "bun:test";
import { buildOpenCodePluginOptions } from "./config";
import type { AgentModelAssignments } from "../model-assignment";

const assignments: AgentModelAssignments = {
  coder: { primary: { provider: "ollama", modelId: "qwen-coder" } },
  reviewer: { primary: { provider: "openrouter", modelId: "review-model" } },
};

describe("OpenCode plugin option bridge", () => {
  test("builds the plugin's exact options from explicit agent mappings", () => {
    const result = buildOpenCodePluginOptions(assignments, {
      build: "coder",
      review: "reviewer",
    });
    expect(result.ok).toBe(true);
    expect(result.options).toEqual({
      assignments,
      agentRoles: { build: "coder", review: "reviewer" },
    });
  });

  test("rejects mappings to roles without assignments", () => {
    const result = buildOpenCodePluginOptions(assignments, { plan: "planner" });
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.includes("unassigned"))).toBe(true);
  });

  test("rejects invalid role names and malformed assignments", () => {
    const result = buildOpenCodePluginOptions(
      { coder: { primary: { provider: "invalid provider", modelId: "x" } } } as unknown as AgentModelAssignments,
      { build: "coder" },
    );
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.includes("provider"))).toBe(true);
  });

  test("rejects malformed inputs without throwing", () => {
    const result = buildOpenCodePluginOptions(null as unknown as AgentModelAssignments, { build: "coder" });
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  test("does not infer agent roles from names", () => {
    const result = buildOpenCodePluginOptions(assignments, { custom_agent: "coder" });
    expect(result.ok).toBe(true);
    expect(result.options?.agentRoles.custom_agent).toBe("coder");
  });
});
