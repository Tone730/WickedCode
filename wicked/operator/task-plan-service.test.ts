import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTaskPlanService } from "./task-plan-service";
import { saveTaskPlan, readTaskPlan } from "./task-plan-store";
import type { TaskPlan } from "./task-plan";

const directories: string[] = [];
async function directory() {
  const path = await mkdtemp(join(tmpdir(), "wicked-task-service-"));
  directories.push(path);
  return path;
}
afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

function samplePlan(): TaskPlan {
  return {
    id: "service-plan",
    goal: "Inspect workspace",
    workspace: "/workspace",
    status: "planned",
    steps: [{
      id: "inspect",
      kind: "inspect",
      title: "Inspect workspace",
      status: "pending",
      requiresApproval: false,
      dependsOn: [],
      operation: { type: "inspect", target: "workspace" },
    }],
  };
}

describe("task plan service", () => {
  test("loads a saved plan, runs it, and persists final checkpoints", async () => {
    const root = await directory();
    await saveTaskPlan(root, samplePlan());
    let seenCaller: AbortSignal | undefined;
    let hostPlanId = "";
    const service = createTaskPlanService(root, (caller, plan) => {
      seenCaller = caller.signal;
      hostPlanId = plan.id;
      return {
        requestApproval: async () => false,
        executeStep: async () => "workspace inspected",
      };
    });
    const caller = new AbortController();
    const result = await service.start("service-plan", { signal: caller.signal, workspaceRoot: "/workspace" });
    expect(result.outcome).toBe("completed");
    expect(seenCaller).toBe(caller.signal);
    expect(hostPlanId).toBe("service-plan");
    const stored = await readTaskPlan(root, "service-plan");
    expect(stored.status).toBe("completed");
    expect(stored.steps[0]?.result).toBe("workspace inspected");
    expect(service.active).toBe(false);
  });

  test("persists cancellation and does not execute after caller abort", async () => {
    const root = await directory();
    await saveTaskPlan(root, samplePlan());
    const caller = new AbortController();
    let started!: () => void;
    const began = new Promise<void>((resolve) => { started = resolve; });
    const service = createTaskPlanService(root, () => ({
      requestApproval: async () => false,
      executeStep: async (_step, context) => {
        started();
        await new Promise<void>((resolve) => context.signal?.addEventListener("abort", () => resolve(), { once: true }));
        throw new Error("aborted");
      },
    }));
    const run = service.start("service-plan", { signal: caller.signal, workspaceRoot: "/workspace" });
    await began;
    caller.abort();
    const result = await run;
    expect(result.outcome).toBe("cancelled");
    expect((await readTaskPlan(root, "service-plan")).status).toBe("cancelled");
  });

  test("rejects a concurrent start and keeps the first task active", async () => {
    const root = await directory();
    await saveTaskPlan(root, samplePlan());
    let release!: () => void;
    let began!: () => void;
    const started = new Promise<void>((resolve) => { began = resolve; });
    let hostFactoryCalls = 0;
    const service = createTaskPlanService(root, () => {
      hostFactoryCalls += 1;
      return {
        requestApproval: async () => false,
        executeStep: async () => {
          began();
          return await new Promise<string>((resolve) => { release = () => resolve("finished"); });
        },
      };
    });
    const first = service.start("service-plan", { signal: new AbortController().signal, workspaceRoot: "/workspace" });
    await started;
    expect(service.active).toBe(true);
    await expect(service.start("service-plan", { signal: new AbortController().signal, workspaceRoot: "/workspace" })).rejects.toThrow("already running");
    expect(hostFactoryCalls).toBe(1);
    expect(service.active).toBe(true);
    release();
    expect((await first).outcome).toBe("completed");
    expect(service.active).toBe(false);
  });

  test("explicit cancel aborts the active task and persists cancellation", async () => {
    const root = await directory();
    await saveTaskPlan(root, samplePlan());
    let began!: () => void;
    const started = new Promise<void>((resolve) => { began = resolve; });
    const service = createTaskPlanService(root, () => ({
      requestApproval: async () => false,
      executeStep: async (_step, context) => {
        began();
        await new Promise<void>((resolve) => context.signal?.addEventListener("abort", () => resolve(), { once: true }));
        throw new Error("cancelled");
      },
    }));
    const first = service.start("service-plan", { signal: new AbortController().signal, workspaceRoot: "/workspace" });
    await started;
    expect(service.cancel()).toBe(true);
    expect((await first).outcome).toBe("cancelled");
    expect((await readTaskPlan(root, "service-plan")).status).toBe("cancelled");
    expect(service.cancel()).toBe(false);
  });

  test("gives host setup an isolated copy of the loaded plan", async () => {
    const root = await directory();
    await saveTaskPlan(root, samplePlan());
    const service = createTaskPlanService(root, (_caller, plan) => {
      expect(plan.id).toBe("service-plan");
      expect(() => { (plan as TaskPlan).goal = "mutated host copy"; }).toThrow();
      return {
        requestApproval: async () => false,
        executeStep: async () => "unchanged",
      };
    });
    const result = await service.start("service-plan", { signal: new AbortController().signal, workspaceRoot: "/workspace" });
    expect(result.plan.goal).toBe("Inspect workspace");
    expect((await readTaskPlan(root, "service-plan")).goal).toBe("Inspect workspace");
  });

  test("freezes the host snapshot including nested steps and operation payloads", async () => {
    const root = await directory();
    await saveTaskPlan(root, samplePlan());
    let snapshotFrozen = false;
    const service = createTaskPlanService(root, (_caller, plan) => {
      snapshotFrozen = Object.isFrozen(plan) &&
        Object.isFrozen(plan.steps) &&
        Object.isFrozen(plan.steps[0]) &&
        Object.isFrozen(plan.steps[0]?.operation);
      expect(() => {
        (plan.steps[0] as { title: string }).title = "mutated";
      }).toThrow();
      return {
        requestApproval: async () => false,
        executeStep: async () => "snapshot remained isolated",
      };
    });
    const result = await service.start("service-plan", { signal: new AbortController().signal, workspaceRoot: "/workspace" });
    expect(snapshotFrozen).toBe(true);
    expect(result.outcome).toBe("completed");
    expect((await readTaskPlan(root, "service-plan")).steps[0]?.title).toBe("Inspect workspace");
  });

  test("close cancels an active task and waits for its persisted terminal checkpoint", async () => {
    const root = await directory();
    await saveTaskPlan(root, samplePlan());
    let began!: () => void;
    const started = new Promise<void>((resolve) => { began = resolve; });
    const service = createTaskPlanService(root, () => ({
      requestApproval: async () => false,
      executeStep: async (_step, context) => {
        began();
        await new Promise<void>((resolve) => context.signal?.addEventListener("abort", () => resolve(), { once: true }));
        throw new Error("shutdown cancellation");
      },
    }));
    const run = service.start("service-plan", { signal: new AbortController().signal, workspaceRoot: "/workspace" });
    await started;
    const closing = service.close();
    await closing;
    expect((await run).outcome).toBe("cancelled");
    expect((await readTaskPlan(root, "service-plan")).status).toBe("cancelled");
    expect(service.active).toBe(false);
  });

  test("close is idempotent and rejects future starts", async () => {
    const root = await directory();
    await saveTaskPlan(root, samplePlan());
    const service = createTaskPlanService(root, () => ({
      requestApproval: async () => false,
      executeStep: async () => "unused",
    }));
    const firstClose = service.close();
    expect(service.close()).toBe(firstClose);
    await firstClose;
    await expect(service.start("service-plan", { signal: new AbortController().signal, workspaceRoot: "/workspace" }))
      .rejects.toThrow("shutting down");
    expect(service.active).toBe(false);
  });

  test("rejects a saved plan when the provider workspace does not match", async () => {
    const root = await directory();
    await saveTaskPlan(root, samplePlan());
    let hostFactoryCalled = false;
    const service = createTaskPlanService(root, () => {
      hostFactoryCalled = true;
      return {
        requestApproval: async () => false,
        executeStep: async () => "must not run",
      };
    });
    await expect(service.start("service-plan", {
      signal: new AbortController().signal,
      workspaceRoot: "/different-workspace",
    })).rejects.toThrow("does not match");
    expect(hostFactoryCalled).toBe(false);
    expect(service.active).toBe(false);
    expect((await readTaskPlan(root, "service-plan")).status).toBe("planned");
  });

  test("rejects an unknown plan without activating the controller", async () => {
    const root = await directory();
    const service = createTaskPlanService(root, () => ({
      requestApproval: async () => false,
      executeStep: async () => "unused",
    }));
    await expect(service.start("missing", { signal: new AbortController().signal, workspaceRoot: "/workspace" })).rejects.toThrow();
    expect(service.active).toBe(false);
  });
});
