import type { TaskPlanService } from "./task-plan-service";

export interface TaskPlanProviderCaller {
  signal: AbortSignal;
}

/**
 * Keeps renderer IPC thin: the canonical workspace is resolved by the main
 * process for every start, and lifecycle operations remain owned by the
 * provider-scoped task service.
 */
export function createTaskPlanProviderApi(
  service: TaskPlanService,
  resolveCanonicalWorkspace: () => Promise<string | undefined>,
) {
  return {
    async start(input: { id: string }, caller: TaskPlanProviderCaller): Promise<string> {
      if (caller.signal.aborted) throw new Error("Task start request was cancelled.");
      const workspaceRoot = await resolveCanonicalWorkspace();
      if (!workspaceRoot) throw new Error("Choose a workspace before starting a task plan.");
      if (caller.signal.aborted) throw new Error("Task start request was cancelled.");
      const result = await service.start(input.id, { signal: caller.signal, workspaceRoot });
      return JSON.stringify(result, null, 2);
    },
    cancel(): boolean {
      return service.cancel();
    },
    isRunning(): boolean {
      return service.active;
    },
    close(): Promise<void> {
      return service.close();
    },
  };
}
