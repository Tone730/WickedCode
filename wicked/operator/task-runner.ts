import { nextRunnableSteps, validateTaskPlan, type TaskPlan, type TaskStep } from "./task-plan";

export interface TaskStore {
  load(id: string): Promise<TaskPlan | undefined>;
  save(plan: TaskPlan): Promise<void>;
}

export interface TaskStepResult {
  status: "completed" | "approval-required" | "failed";
  result?: string;
}

export interface TaskStepExecutor {
  execute(step: TaskStep, options: { signal: AbortSignal; approvalGranted: boolean }): Promise<TaskStepResult>;
}

export interface TaskRunResult {
  plan: TaskPlan;
  status: "completed" | "paused" | "failed" | "cancelled" | "not-found";
}

export function createTaskRunner(store: TaskStore, executor: TaskStepExecutor) {
  const active = new Map<string, AbortController>();
  const read = async (id: string) => {
    const plan = await store.load(id);
    return plan ? structuredClone(plan) : undefined;
  };
  const persist = async (plan: TaskPlan) => {
    await store.save(structuredClone(plan));
  };

  const run = async (id: string): Promise<TaskRunResult> => {
    if (active.has(id)) {
      const plan = await read(id);
      return plan ? { plan, status: "paused" } : { plan: undefined as never, status: "not-found" };
    }
    const plan = await read(id);
    if (!plan) return { plan: undefined as never, status: "not-found" };
    const errors = validateTaskPlan(plan);
    if (errors.length) {
      plan.status = "failed";
      await persist(plan);
      return { plan, status: "failed" };
    }
    const controller = new AbortController();
    active.set(id, controller);
    plan.status = "running";
    await persist(plan);
    try {
      while (!controller.signal.aborted) {
        const step = nextRunnableSteps(plan)[0];
        if (!step) break;
        const current = plan.steps.find((item) => item.id === step.id)!;
        current.status = "running";
        await persist(plan);
        let result: TaskStepResult;
        try {
          result = await executor.execute(structuredClone(current), {
            signal: controller.signal,
            approvalGranted: current.approved === true,
          });
        } catch (error) {
          result = { status: "failed", result: error instanceof Error ? error.message : "Step execution failed." };
        }
        if (controller.signal.aborted) {
          current.status = "cancelled";
          plan.status = "cancelled";
          await persist(plan);
          return { plan, status: "cancelled" };
        }
        current.result = result.result;
        current.approved = false;
        if (result.status === "approval-required") {
          current.status = "waiting-approval";
          plan.status = "paused";
          await persist(plan);
          return { plan, status: "paused" };
        }
        if (result.status === "failed") {
          current.status = "failed";
          plan.status = "failed";
          await persist(plan);
          return { plan, status: "failed" };
        }
        current.status = "completed";
        await persist(plan);
      }
      if (controller.signal.aborted) {
        plan.status = "cancelled";
        for (const step of plan.steps) if (step.status === "pending" || step.status === "running") step.status = "cancelled";
        await persist(plan);
        return { plan, status: "cancelled" };
      }
      const complete = plan.steps.every((step) => step.status === "completed");
      plan.status = complete ? "completed" : "paused";
      await persist(plan);
      return { plan, status: complete ? "completed" : "paused" };
    } finally {
      active.delete(id);
    }
  };

  return {
    read,
    run,
    async approve(id: string, stepId: string): Promise<TaskRunResult> {
      const plan = await read(id);
      if (!plan) return { plan: undefined as never, status: "not-found" };
      const step = plan.steps.find((item) => item.id === stepId);
      if (!step || step.status !== "waiting-approval") return { plan, status: "paused" };
      step.approved = true;
      step.status = "pending";
      plan.status = "paused";
      await persist(plan);
      return run(id);
    },
    async cancel(id: string): Promise<TaskRunResult> {
      active.get(id)?.abort();
      const plan = await read(id);
      if (!plan) return { plan: undefined as never, status: "not-found" };
      plan.status = "cancelled";
      for (const step of plan.steps) if (step.status === "pending" || step.status === "waiting-approval") step.status = "cancelled";
      await persist(plan);
      return { plan, status: "cancelled" };
    },
  };
}
