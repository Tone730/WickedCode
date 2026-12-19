import type { TaskRunnerHost } from "./task-runner";
import type { TaskStep, TaskPlan } from "./task-plan";
import { createTaskOperationExecutor } from "./task-operation-executor";
import { createOperatorTaskHost, type OperatorTaskCaller, type OperatorTaskIpcHandlers } from "./operator-task-host";
import { requestTaskStepApproval } from "./task-step-approval";
import { createWorkspaceBoundTaskRunnerHost } from "./workspace-bound-task-host";

/**
 * Composes the typed operation dispatcher with the existing Operator IPC
 * handlers. Approval remains a separately injected, host-owned operation:
 * this factory never grants approval or bypasses the handlers' own policies.
 */
export function createOperatorTaskRunnerHost(
  handlers: OperatorTaskIpcHandlers,
  caller: OperatorTaskCaller,
  requestApproval: (
    step: TaskStep,
    plan: Readonly<TaskPlan>,
    context: { signal?: AbortSignal },
  ) => Promise<boolean>,
): TaskRunnerHost {
  const operationHost = createOperatorTaskHost(handlers, caller);
  const executeOperation = createTaskOperationExecutor(operationHost);
  return {
    requestApproval: (step, plan, context) => {
      // Edits and commands are approved by their existing main-process handlers.
      // The task-level prompt remains for other step kinds; handler-owned prompts
      // are the sole confirmation for writes and commands to avoid double dialogs.
      if (step.operation?.type === "edit" || step.operation?.type === "command") {
        return Promise.resolve(!caller.signal.aborted && !context.signal?.aborted);
      }
      return requestTaskStepApproval(context.signal, () => requestApproval(step, plan, context));
    },
    executeStep: (step, context) => executeOperation(step, context),
  };
}


/**
 * Canonical composition for a provider-owned task run. It binds every existing
 * Operator handler call to the plan workspace and checks the live selection
 * around approvals and execution. The handlers remain responsible for their
 * own realpath, path-policy, hash, native-confirmation, and process checks.
 */
export function createWorkspaceBoundOperatorTaskRunnerHost(
  handlers: OperatorTaskIpcHandlers,
  caller: OperatorTaskCaller,
  requestApproval: (
    step: TaskStep,
    plan: Readonly<TaskPlan>,
    context: { signal?: AbortSignal },
  ) => Promise<boolean>,
  expectedWorkspace: string,
  getCurrentWorkspace: () => Promise<string | undefined>,
): TaskRunnerHost {
  if (caller.workspaceRoot !== undefined && caller.workspaceRoot !== expectedWorkspace) {
    throw new Error("Operator task caller workspace does not match the expected canonical workspace.");
  }
  const boundCaller = { ...caller, workspaceRoot: expectedWorkspace };
  const host = createOperatorTaskRunnerHost(handlers, boundCaller, requestApproval);
  return createWorkspaceBoundTaskRunnerHost(host, expectedWorkspace, getCurrentWorkspace);
}
