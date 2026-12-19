import { createTaskExecutionController, type TaskExecutionController } from "./task-execution-controller";
import { readTaskPlan, saveTaskPlan } from "./task-plan-store";
import type { TaskPlan } from "./task-plan";
import type { TaskRunnerHost, TaskRunnerResult } from "./task-runner";

function freezePlanSnapshot<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) freezePlanSnapshot(child);
    Object.freeze(value);
  }
  return value;
}

export interface TaskPlanServiceCaller {
  signal: AbortSignal;
  /** Canonical workspace selected by the provider for this start request. */
  workspaceRoot: string;
}

export interface TaskPlanService {
  readonly active: boolean;
  start(planId: string, caller: TaskPlanServiceCaller): Promise<TaskRunnerResult>;
  cancel(): boolean;
  /** Stop accepting starts, cancel the active run, and wait for startup/execution to settle. */
  close(): Promise<void>;
}

/**
 * Provider-lifetime orchestration for saved task plans. The injected host
 * factory must bind to the real provider handlers and caller signal. Every
 * runner checkpoint is persisted before the next transition can proceed.
 */
export function createTaskPlanService(
  directory: string,
  createHost: (caller: TaskPlanServiceCaller, plan: Readonly<TaskPlan>) => TaskRunnerHost,
  controller: TaskExecutionController = createTaskExecutionController(),
): TaskPlanService {
  let closing = false;
  let pendingStarts = 0;
  let activeRun: Promise<TaskRunnerResult> | undefined;
  let closePromise: Promise<void> | undefined;
  const pendingStartWaiters = new Set<() => void>();

  const waitForPendingStarts = () => pendingStarts === 0
    ? Promise.resolve()
    : new Promise<void>((resolve) => pendingStartWaiters.add(resolve));

  return {
    get active() { return controller.active; },
    async start(planId, caller) {
      if (closing) throw new Error("Task plan service is shutting down.");
      if (caller.signal.aborted) throw new Error("Task start request was cancelled.");
      pendingStarts += 1;
      try {
      // Fast-fail before disk reads or host construction when another task owns
      // this provider. The controller remains the authoritative race-safe gate.
      if (controller.active) throw new Error("A task is already running in this Operator session.");
      const plan = await readTaskPlan(directory, planId);
      if (!caller.workspaceRoot || plan.workspace !== caller.workspaceRoot) {
        throw new Error("Saved task plan does not match the currently selected canonical workspace.");
      }
      if (closing) throw new Error("Task plan service is shutting down.");
      if (caller.signal.aborted) throw new Error("Task start request was cancelled.");
      // Another caller may have started while this request was loading its plan.
      // Re-check before constructing a host with provider-owned capabilities.
      if (controller.active) throw new Error("A task is already running in this Operator session.");
      const hostPlan = freezePlanSnapshot(structuredClone(plan));
      const run = controller.start(plan, createHost(caller, hostPlan), {
        signal: caller.signal,
        onCheckpoint: async (checkpoint) => {
          await saveTaskPlan(directory, checkpoint);
        },
      });
      activeRun = run;
      try {
        return await run;
      } finally {
        if (activeRun === run) activeRun = undefined;
      }
      } finally {
        pendingStarts -= 1;
        if (pendingStarts === 0) {
          for (const resolve of pendingStartWaiters) resolve();
          pendingStartWaiters.clear();
        }
      }
    },
    cancel() {
      return controller.cancel();
    },
    close() {
      if (closePromise) return closePromise;
      closing = true;
      controller.cancel();
      closePromise = (async () => {
        await waitForPendingStarts();
        if (activeRun) await activeRun.catch(() => undefined);
      })();
      return closePromise;
    },
  };
}
