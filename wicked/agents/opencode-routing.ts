import {
  validateAgentAssignments,
  type AgentModelAssignments,
  type AgentRole,
} from "./model-assignment";
import {
  resolveCompatibleAgentModel,
  type RuntimeModelCapabilities,
} from "./capability-routing";

export interface OpenCodeModelRecord {
  providerID: string;
  id: string;
  enabled?: boolean;
  capabilities?: { tools?: boolean; vision?: boolean };
  limit?: { context?: number };
}

export interface OpenCodeModelSelection {
  providerID: string;
  id: string;
  variant?: string;
}

export interface OpenCodeRouteResult {
  routed: boolean;
  role?: AgentRole;
  model?: OpenCodeModelSelection;
  selectedFrom?: "primary" | "fallback";
  diagnostics: string[];
}

export interface OpenCodeGenerationOptions {
  temperature?: number;
  maxTokens?: number;
}

export interface OpenCodeAgentRoutingConfig {
  assignments: AgentModelAssignments;
  /** Explicit mapping from OpenCode agent IDs (for example "build") to Wicked roles. */
  agentRoles: Record<string, AgentRole>;
}

const knownRoles: readonly AgentRole[] = [
  "orchestrator", "planner", "coder", "reviewer",
  "debugger", "researcher", "tester", "documentation",
  "game-developer", "roblox-luau", "fivem", "game-security",
];

function roleForAgent(agent: string, mapping: Record<string, AgentRole>): AgentRole | undefined {
  const role = mapping[agent];
  return role && knownRoles.includes(role) ? role : undefined;
}

/**
 * Resolve a Wicked assignment against OpenCode's live model inventory.
 * OpenCode's experimental model.resolve hook only permits switching models
 * within the currently selected provider, so cross-provider candidates are
 * deliberately treated as unavailable here.
 */
export function resolveOpenCodeAgentRoute(input: {
  agent: string;
  current: OpenCodeModelSelection;
  config: OpenCodeAgentRoutingConfig;
  models: readonly OpenCodeModelRecord[];
  /** Optional account/model quota gate applied before selecting primary or fallback. */
  isModelAvailable?: (providerID: string, modelId: string) => boolean;
}): OpenCodeRouteResult {
  const role = roleForAgent(input.agent, input.config.agentRoles);
  if (!role) return { routed: false, diagnostics: ["No Wicked role mapping exists for this OpenCode agent."] };

  const errors = validateAgentAssignments(input.config.assignments);
  if (errors.length) return { routed: false, role, diagnostics: errors };

  const inventory = new Map<string, OpenCodeModelRecord>();
  for (const model of input.models) {
    if (model && typeof model.providerID === "string" && typeof model.id === "string") {
      inventory.set(`${model.providerID}\u0000${model.id}`, model);
    }
  }

  const providerFor = (provider: string): string => provider;
  const getCapabilities = (reference: { provider: string; modelId: string }): RuntimeModelCapabilities | undefined => {
    const providerID = providerFor(reference.provider);
    // Provider changes are not supported by OpenCode's model.resolve hook.
    if (providerID !== input.current.providerID) return undefined;
    const model = inventory.get(`${providerID}\u0000${reference.modelId}`);
    if (!model || model.enabled === false) return undefined;
    if (input.isModelAvailable && !input.isModelAvailable(providerID, reference.modelId)) return undefined;
    return {
      available: true,
      toolCalling: model.capabilities?.tools === true,
      vision: model.capabilities?.vision === true,
      contextLength: model.limit?.context ?? 0,
    };
  };

  const resolution = resolveCompatibleAgentModel(
    role,
    input.config.assignments,
    { requiresTools: true },
    getCapabilities,
  );
  if (!resolution.selected) {
    return { routed: false, role, diagnostics: resolution.diagnostics };
  }

  return {
    routed: resolution.selected.provider === input.current.providerID &&
      resolution.selected.modelId !== input.current.id,
    role,
    model: { providerID: input.current.providerID, id: resolution.selected.modelId },
    selectedFrom: resolution.selectedFrom,
    diagnostics: resolution.diagnostics,
  };
}

/** Apply only explicitly configured generation overrides; leave OpenCode defaults untouched otherwise. */
export function openCodeGenerationOptions(
  agent: string,
  config: OpenCodeAgentRoutingConfig,
): OpenCodeGenerationOptions {
  const role = roleForAgent(agent, config.agentRoles);
  if (!role || validateAgentAssignments(config.assignments).length) return {};
  const assignment = config.assignments[role];
  if (!assignment) return {};
  return {
    ...(assignment.temperature !== undefined ? { temperature: assignment.temperature } : {}),
    ...(assignment.maxOutputTokens !== undefined ? { maxTokens: assignment.maxOutputTokens } : {}),
  };
}
