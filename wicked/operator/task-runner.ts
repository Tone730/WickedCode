import { TaskOperationApprovalRequiredError } from "./task-errors";
import { nextRunnableSteps, validateTaskPlan, type TaskPlan, type TaskStep } from "./task-plan";

const MAX_STEP_RESULT_CHARS = 16_000;

export interface TaskRunnerHost {
  /** Must present a fresh, explicit host-owned approval prompt for this exact step. */
  requestApproval(step: TaskStep, plan: Readonly<TaskPlan>, context: { signal?: AbortSignal }): Promise<boolean>;
  /** Host adapter must route each kind through its own existing policy boundary. */
  executeStep(step: TaskStep, context: { workspace: string; planId: string; signal?: AbortSignal }): Promise<string>;
}

export interface TaskRunnerResult {
  plan: TaskPlan;
  outcome: "completed" | "paused" | "failed" | "cancelled";
  message: string;
}

function boundedResult(value: string): string {
  return value.slice(0, MAX_STEP_RESULT_CHARS);
}

/**
 * Execute a plan sequentially, one dependency-ready step at a time.
 * This engine does not execute commands itself: all side effects are delegated
 * to the trusted host adapter, which must retain its own path/command policies.
 */
export async function runTaskPlan(
  input: TaskPlan,
  host: TaskRunnerHost,
  options: { signal?: AbortSignal; onCheckpoint?: (plan: TaskPlan) => Promise<void> | void } = {},
): Promise<TaskRunnerResult> {
  const plan = structuredClone(input);
  const errors = validateTaskPlan(plan);
  if (errors.length) throw new Error(errors.join(" "));
  if (plan.status === "completed" || plan.status === "cancelled" || plan.status === "failed") {
    throw new Error("A terminal task plan cannot be resumed.");
  }

  const checkpoint = async () => { await options.onCheckpoint?.(structuredClone(plan)); };
  plan.status = "running";
  await checkpoint();
  while (true) {
    if (options.signal?.aborted) {
      for (const step of plan.steps) if (step.status === "pending" || step.status === "running" || step.status === "waiting-approval") step.status = "cancelled";
      plan.status = "cancelled";
      await checkpoint();
      return { plan, outcome: "cancelled", message: "Task cancelled; no further steps will run." };
    }

    const runnable = nextRunnableSteps(plan);
    if (runnable.length === 0) {
      const waiting = plan.steps.find((step) => step.status === "waiting-approval");
      if (waiting) {
        plan.status = "paused";
        await checkpoint();
        return { plan, outcome: "paused", message: "Waiting for explicit approval of: " + waiting.title };
      }
      const failed = plan.steps.find((step) => step.status === "failed");
      if (failed) {
        plan.status = "failed";
        await checkpoint();
        return { plan, outcome: "failed", message: "Task stopped after a failed step: " + failed.title };
      }
      const unfinished = plan.steps.find((step) => step.status !== "completed");
      if (unfinished) {
        plan.status = "failed";
        await checkpoint();
        return { plan, outcome: "failed", message: "Task has blocked or unresolved dependencies at: " + unfinished.title };
      }
      plan.status = "completed";
      await checkpoint();
      return { plan, outcome: "completed", message: "All task steps completed." };
    }

    const step = plan.steps.find((candidate) => candidate.id === runnable[0]!.id)!;
    if (!step.operation) {
      step.status = "failed";
      step.result = "No typed operation payload is attached; this plan is review-only and cannot execute.";
      plan.status = "failed";
      await checkpoint();
      return { plan, outcome: "failed", message: "Task step has no typed operation payload: " + step.title };
    }
    const approvalRequired = step.requiresApproval || step.kind === "edit" || step.kind === "command" || step.kind === "blender-pbr";
    if (approvalRequired && step.approved !== true) {
      step.status = "waiting-approval";
      await checkpoint();
      let approved: boolean;
      try {
        approved = await host.requestApproval(structuredClone(step), structuredClone(plan), { signal: options.signal });
      } catch (error) {
        if (options.signal?.aborted) continue;
        step.status = "failed";
        step.result = boundedResult(error instanceof Error ? error.message : "Task approval could not be completed.");
        plan.status = "failed";
        await checkpoint();
        return { plan, outcome: "failed", message: "Task approval failed: " + step.title };
      }
      if (options.signal?.aborted) continue;
      if (!approved) {
        plan.status = "paused";
        await checkpoint();
        return { plan, outcome: "paused", message: "Approval declined or dismissed for: " + step.title };
      }
      step.approved = true;
      step.status = "pending";
      await checkpoint();
      continue;
    }

    step.status = "running";
    await checkpoint();
    try {
      const result = await host.executeStep(structuredClone(step), {
        workspace: plan.workspace,
        planId: plan.id,
        signal: options.signal,
      });
      if (options.signal?.aborted) {
        step.status = "cancelled";
        step.result = "Cancelled while the step was running.";
        await checkpoint();
        continue;
      }
      step.result = boundedResult(result);
      step.status = "completed";
      await checkpoint();
    } catch (error) {
      if (error instanceof TaskOperationApprovalRequiredError && !options.signal?.aborted) {
        step.status = "waiting-approval";
        step.approved = false;
        step.result = boundedResult(error.message);
        plan.status = "paused";
        await checkpoint();
        return { plan, outcome: "paused", message: "Native approval is required to continue: " + step.title };
      }
      step.status = options.signal?.aborted ? "cancelled" : "failed";
      step.result = boundedResult(error instanceof Error ? error.message : "Task step failed.");
      await checkpoint();
      if (step.status === "cancelled") continue;
      plan.status = "failed";
      await checkpoint();
      return { plan, outcome: "failed", message: "Task step failed: " + step.title };
    }
  }
}
