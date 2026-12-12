import {
  validateAgentAssignments,
  type AgentModelAssignments,
  type AgentRole,
  type ModelReference,
} from "./model-assignment";
import {
  planAgentDispatch,
  type AgentDispatchPlan,
} from "./dispatch-plan";
import type {
  AgentCapabilityRequirements,
  ModelCapabilityResolver,
} from "./capability-routing";

export const WICKED_AGENT_ROLES: readonly AgentRole[] = [
  "orchestrator", "planner", "coder", "reviewer",
  "debugger", "researcher", "tester", "documentation",
  "game-developer", "roblox-luau", "fivem", "game-security",
];

export interface AgentAssignmentOverviewRow {
  role: AgentRole;
  status: "ready" | "unassigned" | "unavailable" | "invalid";
  primary?: ModelReference;
  fallback?: ModelReference;
  selected?: ModelReference;
  selectedFrom?: "primary" | "fallback";
  temperature?: number;
  maxOutputTokens?: number;
  diagnostics: string[];
}

export interface AgentAssignmentOverview {
  valid: boolean;
  validationErrors: string[];
  rows: AgentAssignmentOverviewRow[];
}

/**
 * Build the Model Hub's role-assignment panel from saved preferences and live
 * provider capability metadata. A configured assignment is never labelled ready
 * until dispatch preflight confirms the selected model is currently compatible.
 */
export function buildAgentAssignmentOverview(
  assignments: AgentModelAssignments,
  getCapabilities: ModelCapabilityResolver,
  requirements: Partial<Record<AgentRole, AgentCapabilityRequirements>> = {},
): AgentAssignmentOverview {
  const validationErrors = validateAgentAssignments(assignments);
  if (validationErrors.length) {
    return {
      valid: false,
      validationErrors,
      rows: WICKED_AGENT_ROLES.map((role) => ({
        role,
        status: "invalid",
        diagnostics: validationErrors,
      })),
    };
  }

  const rows = WICKED_AGENT_ROLES.map((role): AgentAssignmentOverviewRow => {
    const assignment = assignments[role];
    if (!assignment) {
      return { role, status: "unassigned", diagnostics: ["No model assignment is configured."] };
    }

    const plan: AgentDispatchPlan = planAgentDispatch(
      { role, requirements: requirements[role] },
      assignments,
      getCapabilities,
    );
    return {
      role,
      status: plan.ready ? "ready" : "unavailable",
      primary: assignment.primary,
      fallback: assignment.fallback,
      selected: plan.model,
      selectedFrom: plan.selectedFrom,
      temperature: assignment.temperature,
      maxOutputTokens: assignment.maxOutputTokens,
      diagnostics: plan.diagnostics,
    };
  });

  return { valid: true, validationErrors: [], rows };
}
