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

import { createMultiAgentDispatchPlan } from "./dispatch-plan";

describe("complexity-driven multi-agent dispatch", () => {
  test("keeps quick questions on one agent", () => {
    const plan = createMultiAgentDispatchPlan({ prompt: "What does this function return?" });
    expect(plan.execution).toBe("single");
    expect(plan.tasks).toHaveLength(1);
    expect(plan.tasks[0].stage).toBe("specialist");
  });

  test("orders complex work through planning, specialists, review and validation", () => {
    const plan = createMultiAgentDispatchPlan({
      prompt: "1. Architect a provider migration\n2. Implement routing changes\n3. Add integration tests",
      changedFileCount: 10,
      highImpact: true,
    });
    expect(plan.execution).toBe("staged");
    expect(plan.tasks[0]).toMatchObject({ role: "planner", stage: "planning", dependsOn: [] });
    const specialistIds = plan.tasks.filter((task) => task.stage === "specialist").map((task) => task.id);
    const review = plan.tasks.find((task) => task.stage === "review");
    const validation = plan.tasks.find((task) => task.stage === "validation");
    expect(specialistIds.length).toBeGreaterThan(0);
    expect(review?.dependsOn).toEqual(specialistIds);
    expect(validation?.dependsOn).toEqual([review?.id]);
  });

  test("allows explicit quality-gate configuration without changing specialist selection", () => {
    const plan = createMultiAgentDispatchPlan({
      prompt: "Debug a Roblox Luau crash and add an integration test",
      changedFileCount: 4,
    }, { includeQualityGates: false });
    expect(plan.tasks.some((task) => task.role === "roblox-luau")).toBe(true);
    expect(plan.tasks.some((task) => task.stage === "review" || task.stage === "validation")).toBe(false);
  });

  test("clamps concurrency and avoids duplicate task IDs", () => {
    const plan = createMultiAgentDispatchPlan({
      prompt: "Debug a Roblox Luau crash and write documentation",
      changedFileCount: 5,
    }, { maxParallel: 99 });
    expect(plan.maxParallel).toBe(8);
    expect(new Set(plan.tasks.map((task) => task.id)).size).toBe(plan.tasks.length);
  });
});


import { scheduleMultiAgentTasks } from "./dispatch-plan";

describe("multi-agent execution scheduler", () => {
  const tasks = [
    { id: "plan", role: "planner" as const, stage: "planning" as const, dependsOn: [] },
    { id: "code", role: "coder" as const, stage: "specialist" as const, dependsOn: ["plan"] },
    { id: "docs", role: "documentation" as const, stage: "specialist" as const, dependsOn: ["plan"] },
    { id: "review", role: "reviewer" as const, stage: "review" as const, dependsOn: ["code", "docs"] },
  ];

  test("schedules independent specialists together and gates review", () => {
    expect(scheduleMultiAgentTasks(tasks, 2)).toEqual([
      { index: 0, taskIds: ["plan"] },
      { index: 1, taskIds: ["code", "docs"] },
      { index: 2, taskIds: ["review"] },
    ]);
  });

  test("respects the concurrency cap and preserves input order", () => {
    const plan = scheduleMultiAgentTasks(tasks, 1);
    expect(plan.map((wave) => wave.taskIds)).toEqual([["plan"], ["code"], ["docs"], ["review"]]);
  });

  test("rejects missing dependencies, cycles, duplicate IDs and unsafe limits", () => {
    expect(() => scheduleMultiAgentTasks([{ ...tasks[0], dependsOn: ["missing"] }])).toThrow("unknown task");
    expect(() => scheduleMultiAgentTasks([
      { ...tasks[1], dependsOn: ["docs"] },
      { ...tasks[2], dependsOn: ["code"] },
    ])).toThrow("cycle");
    expect(() => scheduleMultiAgentTasks([tasks[0], tasks[0]])).toThrow("unique");
    expect(() => scheduleMultiAgentTasks(tasks, 99)).toThrow("between 1 and 8");
  });
});
