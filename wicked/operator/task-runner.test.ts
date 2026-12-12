import { describe, expect, test } from "bun:test";
import { createTaskRunner, type TaskStore } from "./task-runner";
import type { TaskPlan } from "./task-plan";

function fixture(): { store: TaskStore; plan: TaskPlan } {
  const plan: TaskPlan = {
    id: "game-build", goal: "Build and test", workspace: "/game", status: "planned",
    steps: [
      { id: "inspect", kind: "inspect", title: "Inspect project", status: "pending", requiresApproval: false, dependsOn: [] },
      { id: "build", kind: "command", title: "Build", status: "pending", requiresApproval: true, dependsOn: ["inspect"] },
      { id: "review", kind: "review", title: "Review build", status: "pending", requiresApproval: false, dependsOn: ["build"] },
    ],
  };
  let current = structuredClone(plan);
  return {
    plan,
    store: {
      load: async (id) => id === current.id ? structuredClone(current) : undefined,
      save: async (value) => { current = structuredClone(value); },
    },
  };
}

describe("resumable task runner", () => {
  test("checkpoints each step and pauses at command approval", async () => {
    const state = fixture();
    const calls: string[] = [];
    const runner = createTaskRunner(state.store, {
      execute: async (step, options) => {
        calls.push(step.id + ":" + options.approvalGranted);
        return step.id === "build" && !options.approvalGranted
          ? { status: "approval-required", result: "Build requires approval." }
          : { status: "completed", result: "ok" };
      },
    });
    const paused = await runner.run(state.plan.id);
    expect(paused.status).toBe("paused");
    expect(paused.plan.steps[1]?.status).toBe("waiting-approval");
    const completed = await runner.approve(state.plan.id, "build");
    expect(completed.status).toBe("completed");
    expect(calls).toEqual(["inspect:false", "build:false", "build:true", "review:false"]);
  });

  test("does not run a command step without explicit approval", async () => {
    const state = fixture();
    const runner = createTaskRunner(state.store, {
      execute: async (step) => step.kind === "command"
        ? { status: "approval-required" }
        : { status: "completed" },
    });
    const result = await runner.run(state.plan.id);
    expect(result.plan.steps[1]?.status).toBe("waiting-approval");
    expect(result.plan.steps[2]?.status).toBe("pending");
  });

  test("reports missing plans without creating state", async () => {
    const state = fixture();
    const runner = createTaskRunner(state.store, { execute: async () => ({ status: "completed" }) });
    expect((await runner.run("missing")).status).toBe("not-found");
  });
});
