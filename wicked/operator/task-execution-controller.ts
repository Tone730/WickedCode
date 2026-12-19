import { runTaskPlan, type TaskRunnerHost, type TaskRunnerResult } from "./task-runner";
import type { TaskPlan } from "./task-plan";

export interface TaskExecutionController {
  readonly active: boolean;
  start(
    plan: TaskPlan,
    host: TaskRunnerHost,
    options?: {
      signal?: AbortSignal;
      onCheckpoint?: (plan: TaskPlan) => Promise<void> | void;
    },
  ): Promise<TaskRunnerResult>;
  cancel(): boolean;
}

/**
 * Owns one in-process task run. It prevents overlapping starts and composes
 * caller cancellation with an explicit cancel request. Persistence remains the
 * caller's onCheckpoint responsibility; this controller never claims a plan
 * is durable unless the supplied checkpoint callback succeeds.
 */
export function createTaskExecutionController(): TaskExecutionController {
  let current: AbortController | undefined;
  let running = false;

  return {
    get active() { return running; },
    async start(plan, host, options = {}) {
      if (running) throw new Error("A task is already running in this Operator session.");
      const controller = new AbortController();
      current = controller;
      running = true;
      const external = options.signal;
      const abortExternal = () => controller.abort(external?.reason);
      if (external?.aborted) abortExternal();
      else external?.addEventListener("abort", abortExternal, { once: true });
      try {
        return await runTaskPlan(plan, host, {
          signal: controller.signal,
          onCheckpoint: options.onCheckpoint,
        });
      } finally {
        external?.removeEventListener("abort", abortExternal);
        if (current === controller) current = undefined;
        running = false;
      }
    },
    cancel() {
      if (!current || !running) return false;
      current.abort(new Error("Task cancelled by Operator."));
      return true;
    },
  };
}
