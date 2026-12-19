import { createTaskPlanService, type TaskPlanService } from "./task-plan-service";
import { createWorkspaceBoundOperatorTaskRunnerHost } from "./operator-task-runner-host";
import type { OperatorTaskCaller, OperatorTaskIpcHandlers } from "./operator-task-host";
import type { TaskPlan, TaskStep } from "./task-plan";
import type { TaskPlanProviderApi } from "./task-plan-provider";
import { createTaskPlanProviderApi } from "./task-plan-provider";

/** The host-owned approval callback must never grant approval after cancellation. */
export type OperatorTaskApproval = (
  step: TaskStep,
  plan: Readonly<TaskPlan>,
  context: { signal?: AbortSignal },
) => Promise<boolean>;

export interface OperatorTaskProviderOptions {
  directory: string;
  handlers: OperatorTaskIpcHandlers;
  resolveCanonicalWorkspace: () => Promise<string | undefined>;
  getCurrentWorkspace: () => Promise<string | undefined>;
  requestApproval: OperatorTaskApproval;
}

export interface OperatorTaskProvider {
  service: TaskPlanService;
  api: TaskPlanProviderApi;
  close(): Promise<void>;
}

/**
 * Production composition used by Electron and integration tests. This keeps
 * workspace resolution, service lifetime, approval, and existing IPC handlers
 * on one tested path rather than testing isolated adapters only.
 */
export function createOperatorTaskProvider(options: OperatorTaskProviderOptions): OperatorTaskProvider {
  const service = createTaskPlanService(options.directory, (caller, plan) => {
    const providerCaller: OperatorTaskCaller = {
      signal: caller.signal,
      workspaceRoot: caller.workspaceRoot,
    };
    return createWorkspaceBoundOperatorTaskRunnerHost(
      options.handlers,
      providerCaller,
      options.requestApproval,
      plan.workspace,
      options.getCurrentWorkspace,
    );
  });
  const api = createTaskPlanProviderApi(service, options.resolveCanonicalWorkspace);
  return {
    service,
    api,
    close: () => api.close(),
  };
}
