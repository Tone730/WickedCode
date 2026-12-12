import { describe, expect, test } from "bun:test";
import { planAgentDispatch } from "./dispatch-plan";
import type { AgentModelAssignments, ModelReference } from "./model-assignment";

const primary: ModelReference = { provider: "ollama", modelId: "qwen-coder" };
const fallback: ModelReference = { provider: "openrouter", modelId: "coder-fallback" };
const assignments: AgentModelAssignments = {
  coder: { primary, fallback, temperature: 0.2, maxOutputTokens: 4096 },
};

const resolver = (reference: ModelReference) => ({
  available: reference.modelId === "qwen-coder" || reference.modelId === "coder-fallback",
  toolCalling: reference.modelId === "coder-fallback",
  vision: false,
  contextLength: 16_384,
});

describe("agent dispatch preflight", () => {
  test("selects the primary when it satisfies the request", () => {
    const plan = planAgentDispatch({ role: "coder" }, assignments, resolver);
    expect(plan).toMatchObject({
      ready: true,
      model: primary,
      selectedFrom: "primary",
      temperature: 0.2,
      maxOutputTokens: 4096,
    });
  });

  test("uses fallback only when it meets the requested capabilities", () => {
    const plan = planAgentDispatch(
      { role: "coder", requirements: { requiresTools: true, minimumContext: 8192 } },
      assignments,
      resolver,
    );
    expect(plan).toMatchObject({ ready: true, model: fallback, selectedFrom: "fallback" });
  });

  test("refuses dispatch when neither model satisfies requirements", () => {
    const plan = planAgentDispatch(
      { role: "coder", requirements: { requiresVision: true } },
      assignments,
      resolver,
    );
    expect(plan.ready).toBe(false);
    expect(plan.model).toBeUndefined();
    expect(plan.diagnostics.length).toBeGreaterThan(0);
  });

  test("rejects malformed persisted assignment data before provider lookup", () => {
    let lookups = 0;
    const plan = planAgentDispatch(
      { role: "coder" },
      { coder: { primary: { provider: "bad provider", modelId: "bad" } } } as unknown as AgentModelAssignments,
      () => {
        lookups++;
        return undefined;
      },
    );
    expect(plan.ready).toBe(false);
    expect(lookups).toBe(0);
    expect(plan.diagnostics.some((message) => message.includes("provider"))).toBe(true);
  });

  test("does not create a dispatch plan for an unassigned role", () => {
    const plan = planAgentDispatch({ role: "reviewer" }, assignments, resolver);
    expect(plan.ready).toBe(false);
    expect(plan.diagnostics).toContain("No model assignment is configured for this agent.");
  });
});
