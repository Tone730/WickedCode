import { describe, expect, test } from "bun:test";
import { createTaskPlanProviderApi } from "./task-plan-provider";
import type { TaskPlanService, TaskPlanServiceCaller } from "./task-plan-service";
import type { TaskRunnerResult } from "./task-runner";
import type { TaskPlan } from "./task-plan";

function fakeService() {
  const calls: { planId: string; caller: TaskPlanServiceCaller }[] = [];
  let active = false;
  let closed = false;
  const result: TaskRunnerResult = {
    plan: { id: "plan-a", goal: "Test provider", workspace: "/canonical/workspace", status: "completed", steps: [] } as TaskPlan,
    outcome: "completed",
    message: "Task plan completed.",
  };
  const service: TaskPlanService = {
    get active() { return active; },
    async start(planId, caller) {
      calls.push({ planId, caller });
      active = true;
      try { return result; } finally { active = false; }
    },
    cancel() { return active; },
    async close() { closed = true; },
  };
  return { service, calls, isClosed: () => closed };
}

describe("task plan provider API", () => {
  test("resolves the canonical workspace in the main process and forwards the IPC signal", async () => {
    const fake = fakeService();
    const controller = new AbortController();
    const api = createTaskPlanProviderApi(fake.service, async () => "/canonical/workspace");
    const serialized = await api.start({ id: "plan-a" }, { signal: controller.signal });
    expect(JSON.parse(serialized)).toMatchObject({ outcome: "completed", message: "Task plan completed.", plan: { id: "plan-a" } });
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({ planId: "plan-a", caller: { signal: controller.signal, workspaceRoot: "/canonical/workspace" } });
  });

  test("fails closed when no workspace is selected", async () => {
    const fake = fakeService();
    const api = createTaskPlanProviderApi(fake.service, async () => undefined);
    await expect(api.start({ id: "plan-a" }, { signal: new AbortController().signal })).rejects.toThrow("Choose a workspace");
    expect(fake.calls).toHaveLength(0);
  });

  test("does not resolve or start after the IPC caller is already cancelled", async () => {
    const fake = fakeService();
    let resolved = false;
    const api = createTaskPlanProviderApi(fake.service, async () => { resolved = true; return "/workspace"; });
    const controller = new AbortController();
    controller.abort();
    await expect(api.start({ id: "plan-a" }, { signal: controller.signal })).rejects.toThrow("cancelled");
    expect(resolved).toBe(false);
    expect(fake.calls).toHaveLength(0);
  });

  test("stops when the caller cancels while canonical workspace resolution is pending", async () => {
    const fake = fakeService();
    let finishResolution!: (value: string) => void;
    const resolution = new Promise<string>((resolve) => { finishResolution = resolve; });
    const api = createTaskPlanProviderApi(fake.service, () => resolution);
    const controller = new AbortController();
    const pending = api.start({ id: "plan-a" }, { signal: controller.signal });
    await Promise.resolve();
    controller.abort();
    finishResolution("/canonical/workspace");
    await expect(pending).rejects.toThrow("cancelled");
    expect(fake.calls).toHaveLength(0);
  });

  test("forwards cancel, running state, and awaited close to the provider service", async () => {
    const fake = fakeService();
    const api = createTaskPlanProviderApi(fake.service, async () => "/workspace");
    expect(api.isRunning()).toBe(false);
    expect(api.cancel()).toBe(false);
    await api.close();
    expect(fake.isClosed()).toBe(true);
  });
});
