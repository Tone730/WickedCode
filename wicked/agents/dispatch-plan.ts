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
