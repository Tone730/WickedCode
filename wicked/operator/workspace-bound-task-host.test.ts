import { describe, expect, test } from "bun:test";
import { createWorkspaceBoundTaskRunnerHost } from "./workspace-bound-task-host";
import type { TaskPlan, TaskStep } from "./task-plan";

const step: TaskStep = {
  id: "inspect",
  kind: "inspect",
  title: "Inspect workspace",
  status: "pending",
  requiresApproval: false,
  dependsOn: [],
  operation: { type: "inspect", target: "workspace" },
};
const plan: TaskPlan = {
  id: "workspace-guard",
  goal: "Inspect workspace",
  workspace: "/projects/app",
  status: "planned",
  steps: [step],
};

function host(overrides: Partial<{
  requestApproval: (step: TaskStep, plan: Readonly<TaskPlan>, context: { signal?: AbortSignal }) => Promise<boolean>;
  executeStep: (step: TaskStep, context: { workspace: string; planId: string; signal?: AbortSignal }) => Promise<string>;
}> = {}) {
  return {
    requestApproval: overrides.requestApproval ?? (async () => true),
    executeStep: overrides.executeStep ?? (async () => "ok"),
  };
}

describe("workspace-bound task host", () => {
  test("allows operations while the canonical selected workspace matches", async () => {
    const wrapped = createWorkspaceBoundTaskRunnerHost(host(), plan.workspace, async () => "/projects/app");
    expect(await wrapped.requestApproval(step, plan, {})).toBe(true);
    expect(await wrapped.executeStep(step, { workspace: plan.workspace, planId: plan.id })).toBe("ok");
  });

  test("rejects a plan or execution context bound to a different workspace", async () => {
    const wrapped = createWorkspaceBoundTaskRunnerHost(host(), plan.workspace, async () => plan.workspace);
    await expect(wrapped.requestApproval(step, { ...plan, workspace: "/projects/other" }, {}))
      .rejects.toThrow("task plan is not bound");
    await expect(wrapped.executeStep(step, { workspace: "/projects/other", planId: plan.id }))
      .rejects.toThrow("execution context is not bound");
  });

  test("rejects an empty expected workspace at construction", () => {
    expect(() => createWorkspaceBoundTaskRunnerHost(host(), "  ", async () => plan.workspace))
      .toThrow("canonical task workspace is required");
  });

  test("rejects execution if the selected workspace changed before dispatch", async () => {
    let calls = 0;
    const wrapped = createWorkspaceBoundTaskRunnerHost(host({
      executeStep: async () => { calls += 1; return "should not run"; },
    }), plan.workspace, async () => "/projects/other");
    await expect(wrapped.executeStep(step, { workspace: plan.workspace, planId: plan.id })).rejects.toThrow("selected workspace changed");
    expect(calls).toBe(0);
  });

  test("does not accept an approval if workspace changes while the prompt is open", async () => {
    let current = plan.workspace;
    let resolvePrompt!: (approved: boolean) => void;
    const prompt = new Promise<boolean>((resolve) => { resolvePrompt = resolve; });
    const wrapped = createWorkspaceBoundTaskRunnerHost(host({
      requestApproval: async () => prompt,
    }), plan.workspace, async () => current);
    const pending = wrapped.requestApproval(step, plan, {});
    current = "/projects/other";
    resolvePrompt(true);
    expect(await pending).toBe(false);
  });

  test("rejects a result if the workspace changes while an operation is running", async () => {
    let current = plan.workspace;
    const wrapped = createWorkspaceBoundTaskRunnerHost(host({
      executeStep: async () => { current = "/projects/other"; return "result"; },
    }), plan.workspace, async () => current);
    await expect(wrapped.executeStep(step, { workspace: plan.workspace, planId: plan.id })).rejects.toThrow("selected workspace changed");
  });

  test("rejects missing workspace and pre-cancelled operations", async () => {
    const wrapped = createWorkspaceBoundTaskRunnerHost(host(), plan.workspace, async () => undefined);
    await expect(wrapped.executeStep(step, { workspace: plan.workspace, planId: plan.id })).rejects.toThrow("selected workspace changed");
    const controller = new AbortController();
    controller.abort();
    const matching = createWorkspaceBoundTaskRunnerHost(host(), plan.workspace, async () => plan.workspace);
    await expect(matching.executeStep(step, { workspace: plan.workspace, planId: plan.id, signal: controller.signal })).rejects.toThrow("cancelled");
  });
});
