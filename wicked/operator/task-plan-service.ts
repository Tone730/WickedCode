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
}

export interface TaskPlanService {
  readonly active: boolean;
  start(planId: string, caller: TaskPlanServiceCaller): Promise<TaskRunnerResult>;
  cancel(): boolean;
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
  return {
    get active() { return controller.active; },
    async start(planId, caller) {
      if (caller.signal.aborted) throw new Error("Task start request was cancelled.");
      // Fast-fail before disk reads or host construction when another task owns
      // this provider. The controller remains the authoritative race-safe gate.
      if (controller.active) throw new Error("A task is already running in this Operator session.");
      const plan = await readTaskPlan(directory, planId);
      if (caller.signal.aborted) throw new Error("Task start request was cancelled.");
      // Another caller may have started while this request was loading its plan.
      // Re-check before constructing a host with provider-owned capabilities.
      if (controller.active) throw new Error("A task is already running in this Operator session.");
      const hostPlan = freezePlanSnapshot(structuredClone(plan));
      return controller.start(plan, createHost(caller, hostPlan), {
        signal: caller.signal,
        onCheckpoint: async (checkpoint) => {
          await saveTaskPlan(directory, checkpoint);
        },
      });
    },
    cancel() {
      return controller.cancel();
    },
  };
}
