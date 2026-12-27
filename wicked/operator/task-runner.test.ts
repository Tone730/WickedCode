import { TaskOperationApprovalRequiredError } from "./task-errors";
import { describe, expect, test } from "bun:test";
import { runTaskPlan, type TaskRunnerHost } from "./task-runner";
import type { TaskPlan, TaskStep } from "./task-plan";

function makePlan(): TaskPlan {
  return {
    id: "task-1", goal: "Build and verify", workspace: "/workspace", status: "planned",
    steps: [
      { id: "inspect", kind: "inspect", title: "Inspect project", status: "pending", requiresApproval: false, dependsOn: [], operation: { type: "inspect", target: "workspace" } },
      { id: "edit", kind: "edit", title: "Edit source", status: "pending", requiresApproval: false, dependsOn: ["inspect"], approved: false, operation: { type: "edit", path: "src/app.ts", content: "export {};", expectedSha256: "a".repeat(64) } },
      { id: "build", kind: "command", title: "Run build", status: "pending", requiresApproval: true, dependsOn: ["edit"], approved: false, operation: { type: "command", executable: "bun", args: ["run", "build"], purpose: "Build project" } },
      { id: "report", kind: "report", title: "Summarize", status: "pending", requiresApproval: false, dependsOn: ["build"], operation: { type: "report", prompt: "Summarize build results", inputStepIds: ["build"] } },
    ],
  };
}

function hostFor(
  approve: (step: TaskStep) => Promise<boolean> = async () => true,
  execute: (step: TaskStep) => Promise<string> = async (step) => "ok:" + step.id,
): TaskRunnerHost {
  return { requestApproval: async (step) => approve(step), executeStep: async (step) => execute(step) };
}

describe("reviewed task runner", () => {
  test("runs dependency order and requests approval for edit and command regardless of template flags", async () => {
    const order: string[] = [];
    const approvals: string[] = [];
    const result = await runTaskPlan(makePlan(), hostFor(
      async (step) => { approvals.push(step.id); return true; },
      async (step) => { order.push(step.id); return "done"; },
    ));
    expect(result.outcome).toBe("completed");
    expect(order).toEqual(["inspect", "edit", "build", "report"]);
    expect(approvals).toEqual(["edit", "build"]);
    expect(result.plan.steps.every((step) => step.status === "completed")).toBe(true);
    expect(result.plan.steps.find((step) => step.id === "edit")?.approved).toBe(true);
  });

  test("runs independent read-only inspections concurrently with a strict worker limit", async () => {
    const plan = makePlan();
    for (let index = 1; index <= 5; index += 1) {
      plan.steps.splice(index, 0, {
        id: "inspect-" + index,
        kind: "inspect",
        title: "Inspect independent area " + index,
        status: "pending",
        requiresApproval: false,
        dependsOn: [],
        operation: { type: "inspect", target: "file-list", path: "src" },
      });
    }
    let active = 0;
    let maximumActive = 0;
    const result = await runTaskPlan(plan, hostFor(async () => true, async (step) => {
      if (step.kind === "inspect") {
        active += 1;
        maximumActive = Math.max(maximumActive, active);
        await new Promise((resolve) => setTimeout(resolve, 10));
        active -= 1;
      }
      return "done:" + step.id;
    }));
    expect(result.outcome).toBe("completed");
    expect(maximumActive).toBeGreaterThan(1);
    expect(maximumActive).toBeLessThanOrEqual(3);
    expect(result.plan.steps.every((step) => step.status === "completed")).toBe(true);
  });

  test("does not start dependent edits until the entire parallel inspection batch succeeds", async () => {
    const plan = makePlan();
    plan.steps.splice(1, 0, {
      id: "inspect-extra",
      kind: "inspect",
      title: "Inspect another area",
      status: "pending",
      requiresApproval: false,
      dependsOn: [],
      operation: { type: "inspect", target: "file-list", path: "tests" },
    });
    const started: string[] = [];
    const result = await runTaskPlan(plan, hostFor(async () => true, async (step) => {
      started.push(step.id);
      if (step.id === "inspect-extra") throw new Error("read failed");
      return "ok";
    }));
    expect(result.outcome).toBe("failed");
    expect(result.plan.steps.find((step) => step.id === "inspect-extra")?.status).toBe("failed");
    expect(result.plan.steps.find((step) => step.id === "edit")?.status).toBe("pending");
    expect(started).toContain("inspect");
    expect(started).toContain("inspect-extra");
    expect(started).not.toContain("edit");
  });

  test("pauses before executing a step when approval is declined", async () => {
    const executed: string[] = [];
    const result = await runTaskPlan(makePlan(), hostFor(async () => false, async (step) => { executed.push(step.id); return "ok"; }));
    expect(result.outcome).toBe("paused");
    expect(result.plan.status).toBe("paused");
    expect(result.plan.steps.find((step) => step.id === "edit")?.status).toBe("waiting-approval");
    expect(executed).toEqual(["inspect"]);
  });

  test("fails closed and checkpoints when the host approval prompt throws", async () => {
    const checkpoints: TaskPlan[] = [];
    const executed: string[] = [];
    const result = await runTaskPlan(makePlan(), {
      requestApproval: async () => { throw new Error("native approval dialog unavailable"); },
      executeStep: async (step) => { executed.push(step.id); return "ok"; },
    }, { onCheckpoint: (plan) => checkpoints.push(plan) });
    expect(result.outcome).toBe("failed");
    expect(result.plan.status).toBe("failed");
    expect(result.plan.steps.find((step) => step.id === "edit")?.status).toBe("failed");
    expect(result.plan.steps.find((step) => step.id === "edit")?.result).toContain("dialog unavailable");
    expect(result.plan.steps.find((step) => step.id === "build")?.status).toBe("pending");
    expect(executed).toEqual(["inspect"]);
    expect(checkpoints.at(-1)?.status).toBe("failed");
  });

  test("treats an approval prompt error after cancellation as cancellation", async () => {
    const controller = new AbortController();
    const result = await runTaskPlan(makePlan(), {
      requestApproval: async () => {
        controller.abort();
        throw new Error("dialog closed during cancellation");
      },
      executeStep: async () => "must not run",
    }, { signal: controller.signal });
    expect(result.outcome).toBe("cancelled");
    expect(result.plan.status).toBe("cancelled");
    expect(result.plan.steps.find((step) => step.id === "edit")?.status).toBe("cancelled");
  });

  test("stops after a failed step and never runs dependants", async () => {
    const executed: string[] = [];
    const result = await runTaskPlan(makePlan(), hostFor(async () => true, async (step) => {
      executed.push(step.id);
      if (step.id === "edit") throw new Error("write rejected");
      return "ok";
    }));
    expect(result.outcome).toBe("failed");
    expect(executed).toEqual(["inspect", "edit"]);
    expect(result.plan.steps.find((step) => step.id === "build")?.status).toBe("pending");
  });

  test("bounds step result text", async () => {
    const result = await runTaskPlan(makePlan(), hostFor(async () => true, async () => "x".repeat(20_000)));
    expect(result.plan.steps[0]!.result?.length).toBe(16_000);
  });

  test("rejects cyclic dependencies", async () => {
    const plan = makePlan();
    plan.steps[0]!.dependsOn = ["report"];
    await expect(runTaskPlan(plan, hostFor())).rejects.toThrow("cycle");
  });

  test("cancels before starting another step", async () => {
    const controller = new AbortController();
    const executed: string[] = [];
    const result = await runTaskPlan(makePlan(), {
      requestApproval: async () => true,
      executeStep: async (step) => {
        executed.push(step.id);
        controller.abort();
        return "cancelled";
      },
    }, { signal: controller.signal });
    expect(result.outcome).toBe("cancelled");
    expect(executed).toEqual(["inspect"]);
    expect(result.plan.status).toBe("cancelled");
  });

  test("cancels while waiting for approval without executing the step", async () => {
    const controller = new AbortController();
    const executed: string[] = [];
    const result = await runTaskPlan(makePlan(), {
      requestApproval: async () => { controller.abort(); return true; },
      executeStep: async (step) => { executed.push(step.id); return "ok"; },
    }, { signal: controller.signal });
    expect(result.outcome).toBe("cancelled");
    expect(result.plan.steps.find((step) => step.id === "edit")?.status).toBe("cancelled");
    expect(executed).toEqual(["inspect"]);
  });

  test("writes checkpoints before and after each step transition", async () => {
    const snapshots: Array<{ status: string; first: string }> = [];
    const result = await runTaskPlan(makePlan(), hostFor(), {
      onCheckpoint: (plan) => snapshots.push({
        status: plan.status,
        first: plan.steps[0]!.status,
      }),
    });
    expect(result.outcome).toBe("completed");
    expect(snapshots.some((item) => item.status === "running" && item.first === "running")).toBe(true);
    expect(snapshots.at(-1)?.status).toBe("completed");
  });

  test("does not resume terminal plans", async () => {
    const plan = makePlan();
    plan.status = "completed";
    await expect(runTaskPlan(plan, hostFor())).rejects.toThrow("terminal");
  });
});


test("runner refuses template-only steps without a typed operation", async () => {
  const plan = makePlan();
  delete plan.steps[0]!.operation;
  const executed: string[] = [];
  const result = await runTaskPlan(plan, hostFor(async () => true, async (step) => { executed.push(step.id); return "ok"; }));
  expect(result.outcome).toBe("failed");
  expect(result.message).toContain("typed operation payload");
  expect(executed).toEqual([]);
});


test("runner pauses instead of failing when a host command reports native approval required", async () => {
  const plan = makePlan();
  const result = await runTaskPlan(plan, {
    requestApproval: async () => true,
    executeStep: async (step) => {
      if (step.id === "inspect") return "inspected";
      if (step.id === "edit") return "edited";
      throw new TaskOperationApprovalRequiredError("User declined the native command confirmation.");
    },
  });
  expect(result.outcome).toBe("paused");
  expect(result.plan.status).toBe("paused");
  expect(result.plan.steps.find((step) => step.id === "build")?.status).toBe("waiting-approval");
  expect(result.plan.steps.find((step) => step.id === "build")?.approved).toBe(false);
  expect(result.plan.steps.find((step) => step.id === "build")?.result).toContain("declined");
  expect(result.plan.steps.find((step) => step.id === "report")?.status).toBe("pending");
});

test("ordinary host failures still fail the plan", async () => {
  const plan = makePlan();
  const result = await runTaskPlan(plan, {
    requestApproval: async () => true,
    executeStep: async (step) => {
      if (step.id === "edit") throw new Error("disk failure");
      return "ok";
    },
  });
  expect(result.outcome).toBe("failed");
  expect(result.plan.steps.find((step) => step.id === "edit")?.status).toBe("failed");
});
