import {
  validateAgentAssignments,
  type AgentModelAssignments,
  type AgentRole,
  type ModelReference,
} from "./model-assignment";
import {
  resolveCompatibleAgentModel,
  type AgentCapabilityRequirements,
  type ModelCapabilityResolver,
  type ModelEligibilityResolver,
} from "./capability-routing";

export interface AgentDispatchRequest {
  role: AgentRole;
  requirements?: AgentCapabilityRequirements;
}

export interface AgentDispatchPlan {
  ready: boolean;
  role: AgentRole;
  model?: ModelReference;
  selectedFrom?: "primary" | "fallback";
  temperature?: number;
  maxOutputTokens?: number;
  diagnostics: string[];
}

/**
 * Preflight an agent dispatch before opening a model session.
 * Invalid persisted configuration is rejected before any provider lookup;
 * primary/fallback selection must satisfy the caller's live capability requirements.
 */
export function planAgentDispatch(
  request: AgentDispatchRequest,
  assignments: AgentModelAssignments,
  getCapabilities: ModelCapabilityResolver,
  isEligible?: ModelEligibilityResolver,
): AgentDispatchPlan {
  const validationErrors = validateAgentAssignments(assignments);
  if (validationErrors.length) {
    return { ready: false, role: request.role, diagnostics: validationErrors };
  }

  const assignment = assignments[request.role];
  if (!assignment) {
    return {
      ready: false,
      role: request.role,
      diagnostics: ["No model assignment is configured for this agent."],
    };
  }

  const resolution = resolveCompatibleAgentModel(
    request.role,
    assignments,
    request.requirements ?? {},
    getCapabilities,
    isEligible,
  );
  if (!resolution.selected) {
    return { ready: false, role: request.role, diagnostics: resolution.diagnostics };
  }

  return {
    ready: true,
    role: request.role,
    model: resolution.selected,
    selectedFrom: resolution.selectedFrom,
    temperature: assignment.temperature,
    maxOutputTokens: assignment.maxOutputTokens,
    diagnostics: resolution.diagnostics,
  };
}

import { assessTaskComplexity, type TaskComplexityInput, type TaskComplexityAssessment } from "./task-complexity";

export type MultiAgentStage = "planning" | "specialist" | "review" | "validation";
export interface MultiAgentTask {
  id: string;
  role: AgentRole;
  stage: MultiAgentStage;
  dependsOn: string[];
}
export interface MultiAgentDispatchPlan {
  assessment: TaskComplexityAssessment;
  tasks: MultiAgentTask[];
  maxParallel: number;
  execution: "single" | "staged";
}
export interface MultiAgentDispatchOptions {
  maxParallel?: number;
  includeQualityGates?: boolean;
}

function safeParallelLimit(value: number | undefined): number {
  if (value === undefined || !Number.isSafeInteger(value)) return 3;
  return Math.max(1, Math.min(8, value));
}

/**
 * Convert a complexity assessment into a dependency-aware collaboration plan.
 * This is a planning primitive only: each role still needs a valid model assignment,
 * live capability checks, and the host's normal tool/approval policy before execution.
 */
export function createMultiAgentDispatchPlan(
  input: TaskComplexityInput,
  options: MultiAgentDispatchOptions = {},
): MultiAgentDispatchPlan {
  const assessment = assessTaskComplexity(input);
  const maxParallel = safeParallelLimit(options.maxParallel);
  const includeQualityGates = options.includeQualityGates !== false;
  const tasks: MultiAgentTask[] = [];
  const add = (role: AgentRole, stage: MultiAgentStage, dependsOn: string[] = []) => {
    const id = stage + ":" + role;
    if (!tasks.some((task) => task.id === id)) tasks.push({ id, role, stage, dependsOn: [...dependsOn] });
    return id;
  };

  if (assessment.tier === "quick") {
    add(assessment.suggestedRoles[0] ?? "researcher", "specialist");
    return { assessment, tasks, maxParallel, execution: "single" };
  }

  const planningDependencies: string[] = [];
  if (assessment.tier === "complex") planningDependencies.push(add("planner", "planning"));
  const qualityRoles = new Set<AgentRole>(["reviewer", "tester"]);
  const specialists = assessment.suggestedRoles.filter((role) => !qualityRoles.has(role) && role !== "planner");
  const specialistIds = (specialists.length ? specialists : ["coder" as AgentRole])
    .map((role) => add(role, "specialist", planningDependencies));

  if (includeQualityGates && assessment.tier === "complex") {
    const reviewId = add("reviewer", "review", specialistIds);
    add("tester", "validation", [reviewId]);
  } else if (includeQualityGates && assessment.tier === "standard" && specialistIds.length > 1) {
    const reviewId = add("reviewer", "review", specialistIds);
    add("tester", "validation", [reviewId]);
  }

  return { assessment, tasks, maxParallel, execution: "staged" };
}


export interface MultiAgentExecutionWave {
  index: number;
  taskIds: string[];
}

/**
 * Produce deterministic, dependency-safe batches for a multi-agent plan.
 * This scheduler never starts agents; the host must preflight each task's model
 * and apply native permissions before executing a wave.
 */
export function scheduleMultiAgentTasks(
  tasks: readonly MultiAgentTask[],
  maxParallel = 3,
): MultiAgentExecutionWave[] {
  if (!Array.isArray(tasks) || tasks.length > 64) {
    throw new Error("Multi-agent plans must contain between 0 and 64 tasks.");
  }
  if (!Number.isSafeInteger(maxParallel) || maxParallel < 1 || maxParallel > 8) {
    throw new Error("Multi-agent concurrency must be an integer between 1 and 8.");
  }

  const byId = new Map<string, MultiAgentTask>();
  for (const task of tasks) {
    if (!task || typeof task.id !== "string" || !task.id.trim() || task.id.length > 160 ||
        !["planning", "specialist", "review", "validation"].includes(task.stage) ||
        !["orchestrator", "planner", "coder", "reviewer", "debugger", "researcher", "tester", "documentation", "game-developer", "roblox-luau", "fivem", "game-security"].includes(task.role) ||
        !Array.isArray(task.dependsOn) || task.dependsOn.some((id: string) => typeof id !== "string" || !id.trim())) {
      throw new Error("Multi-agent task contains invalid fields.");
    }
    if (byId.has(task.id)) throw new Error("Multi-agent task IDs must be unique.");
    byId.set(task.id, task);
  }
  for (const task of tasks) {
    if (new Set(task.dependsOn).size !== task.dependsOn.length) {
      throw new Error(`Task ${task.id} contains duplicate dependencies.`);
    }
    for (const dependency of task.dependsOn) {
      if (!byId.has(dependency)) throw new Error(`Task ${task.id} depends on unknown task ${dependency}.`);
      if (dependency === task.id) throw new Error(`Task ${task.id} cannot depend on itself.`);
    }
  }

  const completed = new Set<string>();
  const waves: MultiAgentExecutionWave[] = [];
  while (completed.size < tasks.length) {
    const ready = tasks
      .filter((task) => !completed.has(task.id) && task.dependsOn.every((id: string) => completed.has(id)))
      .slice(0, maxParallel);
    if (!ready.length) throw new Error("Multi-agent task dependencies contain a cycle.");
    const taskIds = ready.map((task) => task.id);
    waves.push({ index: waves.length, taskIds });
    for (const id of taskIds) completed.add(id);
  }
  return waves;
}
