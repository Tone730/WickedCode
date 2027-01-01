export type TaskStepKind = "inspect" | "edit" | "command" | "review" | "report" | "blender-pbr";
export type TaskStepStatus = "pending" | "running" | "waiting-approval" | "completed" | "failed" | "cancelled";

import { validateTaskStepOperation, type TaskStepOperation } from "./task-step-operation";

export interface TaskStep {
  id: string;
  kind: TaskStepKind;
  title: string;
  status: TaskStepStatus;
  requiresApproval: boolean;
  dependsOn: string[];
  result?: string;
  approved?: boolean;
  operation?: TaskStepOperation;
}

export interface TaskPlan {
  id: string;
  goal: string;
  workspace: string;
  status: "planned" | "running" | "paused" | "completed" | "failed" | "cancelled";
  steps: TaskStep[];
}

export function validateTaskPlan(plan: TaskPlan): string[] {
  const errors: string[] = [];
  if (!plan.id.trim() || !plan.goal.trim() || !plan.workspace.trim()) errors.push("Plan ID, goal, and workspace are required.");
  const ids = new Set<string>();
  for (const step of plan.steps) {
    if (!step.id.trim() || ids.has(step.id)) errors.push("Task step IDs must be unique and non-empty.");
    ids.add(step.id);
    if (!step.title.trim()) errors.push("Every task step needs a title.");
    if (step.kind === "command" && !step.requiresApproval) errors.push("Command steps must pass through the operator approval policy.");
    if (step.kind === "blender-pbr" && !step.requiresApproval) errors.push("Blender PBR steps must pass through the operator approval policy.");
    if (step.operation !== undefined) errors.push(...validateTaskStepOperation(step.kind, step.operation));
  }
  for (const step of plan.steps) {
    for (const dependency of step.dependsOn) {
      if (!ids.has(dependency) || dependency === step.id) errors.push("Task step dependency is missing or self-referential.");
    }
    if (step.operation && (step.kind === "review" || step.kind === "report")) {
      const inputs = (step.operation as { inputStepIds?: unknown }).inputStepIds;
      if (Array.isArray(inputs)) for (const inputId of inputs) {
        if (typeof inputId === "string" && (!ids.has(inputId) || inputId === step.id || !step.dependsOn.includes(inputId))) {
          errors.push("Review/report inputs must reference existing, distinct explicit dependency steps.");
        }
      }
    }
  }
  const byId = new Map(plan.steps.map((step) => [step.id, step]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return false;
    if (visited.has(id)) return true;
    const step = byId.get(id);
    if (!step) return false;
    visiting.add(id);
    for (const dependency of step.dependsOn) if (!visit(dependency)) return false;
    visiting.delete(id);
    visited.add(id);
    return true;
  };
  for (const step of plan.steps) if (!visit(step.id)) {
    errors.push("Task step dependencies contain a cycle.");
    break;
  }
  return errors;
}

export function nextRunnableSteps(plan: TaskPlan): TaskStep[] {
  if (validateTaskPlan(plan).length || plan.status === "cancelled" || plan.status === "completed") return [];
  const complete = new Set(plan.steps.filter((step) => step.status === "completed").map((step) => step.id));
  return plan.steps.filter((step) =>
    step.status === "pending" && step.dependsOn.every((dependency) => complete.has(dependency)),
  ).map((step) => structuredClone(step));
}
