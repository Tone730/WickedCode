import { TaskOperationApprovalRequiredError } from "./task-errors";
import type { TaskStep } from "./task-plan";
import { validateTaskStepOperation } from "./task-step-operation";
import { dispatchApprovedComfyUiPbrBlenderThroughOperatorHost } from "../runtime/comfyui-pbr-blender-dispatch";

export interface TaskOperationHost {
  listWorkspaceFiles(path: string | undefined, signal?: AbortSignal): Promise<unknown>;
  readTextFile(path: string, signal?: AbortSignal): Promise<unknown>;
  writeTextFile(input: { path: string; content: string; expectedSha256: string }, signal?: AbortSignal): Promise<unknown>;
  runCommand(input: { executable: string; args: string[]; cwd: string; purpose: string }, signal?: AbortSignal): Promise<{
    status: string; reason: string; exitCode?: number; stdout?: string; stderr?: string;
  }>;
}

function serialize(value: unknown): string {
  if (typeof value === "string") return value;
  const serialized = JSON.stringify(value);
  return serialized === undefined ? String(value) : serialized;
}

function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new Error("Task operation cancelled.");
}

/**
 * Narrow dispatcher for typed task operations. It deliberately delegates all
 * filesystem and process work to the existing main-process IPC handlers, which
 * retain their path checks, native approval dialogs, command policy and audit.
 * Review/report stay blocked until a model/session adapter is explicitly wired.
 */
export function createTaskOperationExecutor(host: TaskOperationHost) {
  return async (step: TaskStep, context: { workspace: string; signal?: AbortSignal }): Promise<string> => {
    if (!step.operation) throw new Error("Task step has no typed operation payload.");
    const errors = validateTaskStepOperation(step.kind, step.operation);
    if (errors.length) throw new Error(errors.join(" "));
    if (context.signal?.aborted) throw new Error("Task operation cancelled before dispatch.");

    const operation = step.operation;
    if (operation.type === "inspect") {
      if (operation.target === "workspace") {
        const result = await host.listWorkspaceFiles(undefined, context.signal);
        throwIfCancelled(context.signal);
        return serialize(result);
      }
      if (operation.target === "file-list") {
        const result = await host.listWorkspaceFiles(operation.path, context.signal);
        throwIfCancelled(context.signal);
        return serialize(result);
      }
      const result = await host.readTextFile(operation.path!, context.signal);
      throwIfCancelled(context.signal);
      return serialize(result);
    }
    if (operation.type === "edit") {
      return serialize(await host.writeTextFile({
        path: operation.path,
        content: operation.content,
        expectedSha256: operation.expectedSha256,
      }, context.signal));
    }
    if (operation.type === "blender-pbr") {
      const result = await dispatchApprovedComfyUiPbrBlenderThroughOperatorHost({
        relativeSpecPath: operation.relativeSpecPath,
        outputDirectory: operation.outputDirectory,
        generatorScriptPath: operation.generatorScriptPath,
        reviewed: operation.reviewed,
        approved: step.approved === true,
      }, context.workspace, host, context.signal);
      if (result.status === "cancelled") {
        if (context.signal?.aborted) throw new Error("Blender task operation cancelled.");
        throw new TaskOperationApprovalRequiredError(result.reason || "Blender execution approval is required.");
      }
      throwIfCancelled(context.signal);
      return serialize({ status: result.status, outputs: result.plan.outputs, exitCode: result.process.exitCode });
    }
    if (operation.type === "command") {
      const result = await host.runCommand({
        executable: operation.executable,
        args: [...operation.args],
        cwd: ".",
        purpose: operation.purpose,
      }, context.signal);
      throwIfCancelled(context.signal);
      if (result.status === "approval-required") {
        throw new TaskOperationApprovalRequiredError(result.reason || "Command approval was declined.");
      }
      if (result.status !== "completed" || result.exitCode !== 0) {
        throw new Error(result.reason || "Approved command did not complete successfully.");
      }
      return serialize({ exitCode: result.exitCode, stdout: result.stdout ?? "", stderr: result.stderr ?? "" });
    }
    throw new Error("Review/report task operations are not connected to a model session and cannot execute.");
  };
}
