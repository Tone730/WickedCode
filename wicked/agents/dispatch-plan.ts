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
