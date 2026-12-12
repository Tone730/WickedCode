import { describe, expect, test } from "bun:test";
import { buildAgentAssignmentOverview } from "./model-hub-assignments";
import type { AgentModelAssignments, ModelReference } from "./model-assignment";

const primary: ModelReference = { provider: "ollama", modelId: "coder-primary" };
const fallback: ModelReference = { provider: "ollama", modelId: "coder-fallback" };
const assignments: AgentModelAssignments = {
  coder: { primary, fallback, temperature: 0.15, maxOutputTokens: 4096 },
  reviewer: { primary: { provider: "openrouter", modelId: "review-model" } },
};

describe("Model Hub agent assignment overview", () => {
  test("marks a role ready only after live capability preflight", () => {
    const overview = buildAgentAssignmentOverview(assignments, (model) => ({
      available: model.modelId !== "review-model",
      toolCalling: model.modelId === "coder-fallback",
      vision: false,
      contextLength: 16_384,
    }), { coder: { requiresTools: true } });

    expect(overview.valid).toBe(true);
    expect(overview.rows.find((row) => row.role === "coder")).toMatchObject({
      status: "ready",
      selected: fallback,
      selectedFrom: "fallback",
      temperature: 0.15,
    });
    expect(overview.rows.find((row) => row.role === "reviewer")?.status).toBe("unavailable");
  });

  test("shows unconfigured roles without inventing defaults", () => {
    const overview = buildAgentAssignmentOverview({}, () => undefined);
    const planner = overview.rows.find((row) => row.role === "planner");
    expect(planner?.status).toBe("unassigned");
    expect(planner?.selected).toBeUndefined();
  });

  test("rejects invalid configuration before any live provider lookup", () => {
    let lookups = 0;
    const overview = buildAgentAssignmentOverview(
      { coder: { primary: { provider: "not-a-provider", modelId: "x" } } } as unknown as AgentModelAssignments,
      () => { lookups++; return undefined; },
    );
    expect(overview.valid).toBe(false);
    expect(overview.rows.every((row) => row.status === "invalid")).toBe(true);
    expect(lookups).toBe(0);
  });
});
