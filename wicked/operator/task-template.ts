import { validateTaskPlan, type TaskPlan, type TaskStep, type TaskStepKind } from "./task-plan";

export interface TaskTemplateStep {
  id: string;
  kind: TaskStepKind;
  title: string;
  requiresApproval: boolean;
  dependsOn: string[];
}

export interface TaskTemplate {
  format: "wicked-code-task-template";
  version: 1;
  name: string;
  description: string;
  goal: string;
  steps: TaskTemplateStep[];
}

const MAX_TEMPLATE_BYTES = 256 * 1024;
const MAX_STEPS = 100;
const STEP_KINDS = new Set<TaskStepKind>(["inspect", "edit", "command", "review", "report"]);

function validateGraph(steps: readonly TaskTemplateStep[]): string | undefined {
  const byId = new Map(steps.map((step) => [step.id, step]));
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
  for (const step of steps) if (!visit(step.id)) return "Task template dependencies contain a cycle or missing reference.";
  return undefined;
}

function validateTemplate(value: unknown): TaskTemplate {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Task template must be a JSON object.");
  const raw = value as Record<string, unknown>;
  if (raw.format !== "wicked-code-task-template" || raw.version !== 1) throw new Error("Unsupported task template format or version.");
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const description = typeof raw.description === "string" ? raw.description.trim() : "";
  const goal = typeof raw.goal === "string" ? raw.goal.trim() : "";
  if (!name || name.length > 120 || description.length > 1_000 || !goal || goal.length > 2_000) {
    throw new Error("Task template name, description, or goal is missing or exceeds its limit.");
  }
  if (!Array.isArray(raw.steps) || raw.steps.length < 1 || raw.steps.length > MAX_STEPS) {
    throw new Error("Task template must contain between one and 100 steps.");
  }
  const ids = new Set<string>();
  const steps = raw.steps.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Task template step must be an object.");
    const step = entry as Record<string, unknown>;
    const id = typeof step.id === "string" ? step.id : "";
    const title = typeof step.title === "string" ? step.title.trim() : "";
    const kind = step.kind as TaskStepKind;
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(id) || ids.has(id)) throw new Error("Task template step IDs must be unique and valid.");
    ids.add(id);
    if (!STEP_KINDS.has(kind) || !title || title.length > 200) throw new Error("Task template step kind or title is invalid.");
    if (typeof step.requiresApproval !== "boolean") throw new Error("Task template step approval requirement must be boolean.");
    if (!Array.isArray(step.dependsOn) || step.dependsOn.length > MAX_STEPS || step.dependsOn.some((item) => typeof item !== "string")) {
      throw new Error("Task template step dependencies are invalid.");
    }
    return {
      id,
      kind,
      title,
      requiresApproval: step.requiresApproval || kind === "command" || kind === "edit",
      dependsOn: [...step.dependsOn] as string[],
    };
  });
  const graphError = validateGraph(steps);
  if (graphError) throw new Error(graphError);
  return { format: "wicked-code-task-template", version: 1, name, description, goal, steps };
}

/** Export a reusable template without workspace paths, execution results, or prior approvals. */
export function exportTaskTemplate(plan: TaskPlan, metadata: { name: string; description?: string }): string {
  const errors = validateTaskPlan(plan);
  if (errors.length) throw new Error(errors.join(" "));
  if (plan.steps.length < 1 || plan.steps.length > MAX_STEPS) throw new Error("Task plan must contain between one and 100 steps.");
  const template = validateTemplate({
    format: "wicked-code-task-template",
    version: 1,
    name: metadata.name,
    description: metadata.description ?? "",
    goal: plan.goal,
    steps: plan.steps.map((step) => ({
      id: step.id,
      kind: step.kind,
      title: step.title,
      requiresApproval: step.requiresApproval || step.kind === "command" || step.kind === "edit",
      dependsOn: [...step.dependsOn],
    })),
  });
  const serialized = JSON.stringify(template, null, 2);
  if (new TextEncoder().encode(serialized).byteLength > MAX_TEMPLATE_BYTES) throw new Error("Task template exceeds the 256 KiB limit.");
  return serialized;
}

/** Import into an explicitly supplied workspace; all execution state and approvals are reset. */
export function importTaskTemplate(serialized: string, options: { id: string; workspace: string }): TaskPlan {
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).byteLength > MAX_TEMPLATE_BYTES) {
    throw new Error("Task template is missing or exceeds the 256 KiB limit.");
  }
  if (!/^[a-zA-Z0-9._:-]{1,128}$/.test(options.id) || !options.workspace.trim()) {
    throw new Error("A valid new task ID and selected workspace are required.");
  }
  let parsed: unknown;
  try { parsed = JSON.parse(serialized); }
  catch { throw new Error("Task template JSON is malformed."); }
  const template = validateTemplate(parsed);
  const steps: TaskStep[] = template.steps.map((step) => ({
    id: step.id,
    kind: step.kind,
    title: step.title,
    status: "pending",
    requiresApproval: step.requiresApproval,
    dependsOn: [...step.dependsOn],
    approved: false,
  }));
  const plan: TaskPlan = { id: options.id, goal: template.goal, workspace: options.workspace, status: "planned", steps };
  const errors = validateTaskPlan(plan);
  if (errors.length) throw new Error(errors.join(" "));
  return plan;
}


/** Parse and validate an imported template without creating or approving a task. */
export function parseTaskTemplate(serialized: string): TaskTemplate {
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).byteLength > MAX_TEMPLATE_BYTES) {
    throw new Error("Task template is missing or exceeds the 256 KiB limit.");
  }
  let parsed: unknown;
  try { parsed = JSON.parse(serialized); }
  catch { throw new Error("Task template JSON is malformed."); }
  return validateTemplate(parsed);
}
