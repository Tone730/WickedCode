import { describe, expect, test } from "bun:test";
import { createTaskExecutionController } from "./task-execution-controller";
import type { TaskPlan } from "./task-plan";

const plan: TaskPlan = {
  id: "controller-test", goal: "Inspect workspace", workspace: "/workspace", status: "planned",
  steps: [{
    id: "inspect", kind: "inspect", title: "Inspect workspace", status: "pending",
    requiresApproval: false, dependsOn: [], operation: { type: "inspect", target: "workspace" },
  }],
};

const host = {
  requestApproval: async () => true,
  executeStep: async () => "inspected",
};

describe("task execution controller", () => {
  test("runs a plan and releases the active slot after completion", async () => {
    const controller = createTaskExecutionController();
    expect(controller.active).toBe(false);
    const result = await controller.start(plan, host);
    expect(result.outcome).toBe("completed");
    expect(controller.active).toBe(false);
    expect(controller.cancel()).toBe(false);
  });

  test("rejects overlapping starts without disturbing the active run", async () => {
    const controller = createTaskExecutionController();
    let release!: () => void;
    const blockingHost = {
      requestApproval: async () => true,
      executeStep: async () => new Promise<string>((resolve) => { release = () => resolve("done"); }),
    };
    const pending = controller.start(plan, blockingHost);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.active).toBe(true);
    await expect(controller.start(plan, host)).rejects.toThrow("already running");
    release();
    expect((await pending).outcome).toBe("completed");
    expect(controller.active).toBe(false);
  });

  test("cancels an in-flight step and waits for its handler to settle", async () => {
    const controller = createTaskExecutionController();
    let observedSignal: AbortSignal | undefined;
    const blockingHost = {
      requestApproval: async () => true,
      executeStep: async (_step: unknown, context: { signal?: AbortSignal }) => new Promise<string>((resolve, reject) => {
        observedSignal = context.signal;
        context.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      }),
    };
    const pending = controller.start(plan, blockingHost);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.cancel()).toBe(true);
    expect(observedSignal?.aborted).toBe(true);
    expect((await pending).outcome).toBe("cancelled");
    expect(controller.active).toBe(false);
    expect(controller.cancel()).toBe(false);
  });

  test("forwards cancellation to an approval prompt and prevents execution", async () => {
    const controller = createTaskExecutionController();
    const approvalPlan: TaskPlan = {
      ...plan,
      id: "approval-controller-test",
      steps: [{ ...plan.steps[0]!, requiresApproval: true }],
    };
    let approvalSignal: AbortSignal | undefined;
    let executed = false;
    const blockingHost = {
      requestApproval: async (_step: unknown, _plan: unknown, context: { signal?: AbortSignal }) => new Promise<boolean>((resolve) => {
        approvalSignal = context.signal;
        context.signal?.addEventListener("abort", () => resolve(false), { once: true });
      }),
      executeStep: async () => { executed = true; return "should not run"; },
    };
    const pending = controller.start(approvalPlan, blockingHost);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.cancel()).toBe(true);
    expect(approvalSignal?.aborted).toBe(true);
    expect((await pending).outcome).toBe("cancelled");
    expect(executed).toBe(false);
  });

  test("forwards external caller cancellation", async () => {
    const controller = createTaskExecutionController();
    const external = new AbortController();
    const blockingHost = {
      requestApproval: async () => true,
      executeStep: async (_step: unknown, context: { signal?: AbortSignal }) => new Promise<string>((resolve, reject) => {
        context.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      }),
    };
    const pending = controller.start(plan, blockingHost, { signal: external.signal });
    await new Promise((resolve) => setTimeout(resolve, 0));
    external.abort();
    expect((await pending).outcome).toBe("cancelled");
  });
});
