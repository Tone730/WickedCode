import { lstat } from "node:fs/promises";
import { requestTaskStepApproval } from "../operator/task-step-approval";
import {
  createApprovedComfyUiPbrBlenderExecutionPlan,
  type ApprovedComfyUiPbrBlenderExecutionRequest,
  type ApprovedComfyUiPbrBlenderExecutionPlan,
} from "./comfyui-pbr-blender-execution";

export interface BlenderProcessResult {
  exitCode: number | null;
  signalCode: string | null;
}
export interface BlenderExecutionApprovalPrompt {
  executable: "blender";
  args: string[];
  summary: string;
  outputs: string[];
  cwd: string;
}
export interface ApprovedBlenderDispatchOptions {
  request: ApprovedComfyUiPbrBlenderExecutionRequest;
  workspaceRoot: string;
  signal?: AbortSignal;
  /** Host-owned UI must display the exact argv and outputs before returning true. */
  confirmExecution: (prompt: BlenderExecutionApprovalPrompt) => Promise<boolean>;
  /** Host-owned process runner; must execute argv without a shell and honor abort. */
  runProcess: (executable: "blender", args: string[], options: {
    cwd: string;
    signal?: AbortSignal;
    shell: false;
  }) => Promise<BlenderProcessResult>;
}
const REQUIRED_BLENDER_OUTPUT_SUFFIXES = [
  ".blend",
  "-preview.png",
  "-turntable-01.png",
  "-turntable-02.png",
  "-turntable-03.png",
  "-turntable-04.png",
  "-manifest.json",
] as const;

/** Do not mark a zero-exit Blender process complete unless its core deliverables exist. */
export async function verifyBlenderGameAssetOutputs(plan: ApprovedComfyUiPbrBlenderExecutionPlan): Promise<void> {
  const required = REQUIRED_BLENDER_OUTPUT_SUFFIXES.map((suffix) =>
    plan.outputs.find((output) => output.endsWith(suffix)),
  );
  if (required.some((output) => !output)) {
    throw new Error("Blender output plan is missing one or more required deliverables.");
  }
  for (const output of required as string[]) {
    let info;
    try { info = await lstat(output); }
    catch { throw new Error("Blender exited successfully but a required output is missing: " + output); }
    if (!info.isFile() || info.isSymbolicLink() || info.size <= 0) {
      throw new Error("Blender output is not a non-empty regular file: " + output);
    }
  }
}

export type ApprovedBlenderDispatchResult =
  | { status: "cancelled"; reason: string; plan?: ApprovedComfyUiPbrBlenderExecutionPlan }
  | { status: "completed"; plan: ApprovedComfyUiPbrBlenderExecutionPlan; process: BlenderProcessResult };

/**
 * Approval-gated adapter between validated Blender plans and a desktop host's
 * managed process runner. It never invokes a shell and never owns process APIs.
 */
export async function dispatchApprovedComfyUiPbrBlenderExecution(
  options: ApprovedBlenderDispatchOptions,
): Promise<ApprovedBlenderDispatchResult> {
  if (options.signal?.aborted) return { status: "cancelled", reason: "Task was cancelled before Blender preflight." };
  const plan = await createApprovedComfyUiPbrBlenderExecutionPlan(options.request, options.workspaceRoot);
  if (options.signal?.aborted) return { status: "cancelled", reason: "Task was cancelled after Blender preflight.", plan };

  const approved = await requestTaskStepApproval(options.signal, () => options.confirmExecution({
    executable: plan.executable,
    args: [...plan.args],
    summary: plan.summary,
    outputs: [...plan.outputs],
    cwd: options.workspaceRoot,
  }));
  if (!approved || options.signal?.aborted) {
    return { status: "cancelled", reason: "Blender execution was not approved or the task was cancelled.", plan };
  }

  const process = await options.runProcess(plan.executable, [...plan.args], {
    cwd: options.workspaceRoot,
    signal: options.signal,
    shell: false,
  });
  if (process.exitCode !== 0) {
    throw new Error(
      "Blender did not complete successfully (exit code: " +
      String(process.exitCode) + ", signal: " + String(process.signalCode) + ").",
    );
  }
  await verifyBlenderGameAssetOutputs(plan);
  return { status: "completed", plan, process };
}

import type { TaskOperationHost } from "../operator/task-operation-executor";

/**
 * Production bridge for the existing Operator main-process host. Its runCommand
 * handler owns command policy, native confirmation, managed child-process
 * lifecycle, cancellation, and output capture. The adapter never starts a child
 * process itself and treats any approval-required/cancelled/nonzero result as
 * a non-success.
 */
export async function dispatchApprovedComfyUiPbrBlenderThroughOperatorHost(
  request: ApprovedComfyUiPbrBlenderExecutionRequest,
  workspaceRoot: string,
  host: Pick<TaskOperationHost, "runCommand">,
  signal?: AbortSignal,
): Promise<ApprovedBlenderDispatchResult> {
  if (signal?.aborted) return { status: "cancelled", reason: "Task was cancelled before Blender preflight." };
  const plan = await createApprovedComfyUiPbrBlenderExecutionPlan(request, workspaceRoot);
  if (signal?.aborted) return { status: "cancelled", reason: "Task was cancelled after Blender preflight.", plan };

  const result = await host.runCommand({
    executable: plan.executable,
    args: [...plan.args],
    // The Operator handler resolves this against its canonical workspace root.
    cwd: ".",
    purpose: "Generate the visually reviewed Blender game asset and PBR materials. Expected outputs: " + plan.outputs.join(", "),
  }, signal);

  if (signal?.aborted || result.status === "cancelled") {
    return { status: "cancelled", reason: result.reason || "Blender task was cancelled.", plan };
  }
  if (result.status === "approval-required") {
    return { status: "cancelled", reason: result.reason || "Blender execution approval was declined.", plan };
  }
  if (result.status !== "completed" || result.exitCode !== 0) {
    throw new Error(result.reason || "Blender did not complete successfully (exit code: " + String(result.exitCode) + ").");
  }
  await verifyBlenderGameAssetOutputs(plan);
  return {
    status: "completed",
    plan,
    process: { exitCode: result.exitCode ?? null, signalCode: null },
  };
}
