import type { TaskRunnerHost } from "./task-runner";
import type { TaskPlan, TaskStep } from "./task-plan";

/**
 * Adds a fail-closed workspace-selection check around a task host.
 *
 * getCurrentWorkspace must return the canonical (realpath-resolved) selected
 * workspace root, or undefined when no workspace is selected. This guard is a
 * defense-in-depth check; host handlers must still bind filesystem/process
 * operations to the expected root rather than consulting mutable UI state.
 */
export function createWorkspaceBoundTaskRunnerHost(
  host: TaskRunnerHost,
  expectedWorkspace: string,
  getCurrentWorkspace: () => Promise<string | undefined>,
): TaskRunnerHost {
  const assertWorkspace = async (signal?: AbortSignal): Promise<void> => {
    if (signal?.aborted) throw new Error("Task operation was cancelled.");
    const current = await getCurrentWorkspace();
    if (!current || current !== expectedWorkspace) {
      throw new Error("The selected workspace changed. Re-select the task's original workspace before continuing.");
    }
    if (signal?.aborted) throw new Error("Task operation was cancelled.");
  };

  if (!expectedWorkspace.trim()) throw new Error("A canonical task workspace is required.");

  return {
    async requestApproval(step: TaskStep, plan: Readonly<TaskPlan>, context) {
      if (plan.workspace !== expectedWorkspace) {
        throw new Error("The task plan is not bound to the expected workspace.");
      }
      await assertWorkspace(context.signal);
      const approved = await host.requestApproval(step, plan, context);
      if (!approved) return false;
      try {
        await assertWorkspace(context.signal);
      } catch {
        return false;
      }
      return true;
    },
    async executeStep(step, context) {
      if (context.workspace !== expectedWorkspace) {
        throw new Error("The task execution context is not bound to the expected workspace.");
      }
      await assertWorkspace(context.signal);
      const result = await host.executeStep(step, context);
      await assertWorkspace(context.signal);
      return result;
    },
  };
}
