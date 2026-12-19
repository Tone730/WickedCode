import type { TaskRunnerHost } from "./task-runner";
import type { TaskStep, TaskPlan } from "./task-plan";
import { createTaskOperationExecutor } from "./task-operation-executor";
import { createOperatorTaskHost, type OperatorTaskCaller, type OperatorTaskIpcHandlers } from "./operator-task-host";
import { requestTaskStepApproval } from "./task-step-approval";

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
    requestApproval: (step, plan, context) => requestTaskStepApproval(context.signal, () => requestApproval(step, plan, context)),
    executeStep: (step, context) => executeOperation(step, context),
  };
}
