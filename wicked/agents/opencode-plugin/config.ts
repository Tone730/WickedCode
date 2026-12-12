import {
  validateAgentAssignments,
  type AgentModelAssignments,
  type AgentRole,
} from "../model-assignment";
import type { OpenCodeAgentRoutingConfig } from "../opencode-routing";

const roles: readonly AgentRole[] = [
  "orchestrator", "planner", "coder", "reviewer",
  "debugger", "researcher", "tester", "documentation",
];

export interface OpenCodePluginOptionsResult {
  ok: boolean;
  options?: OpenCodeAgentRoutingConfig;
  errors: string[];
}

/**
 * Convert the validated Model Hub assignment state into the exact options
 * consumed by the OpenCode plugin. Agent IDs must be explicit because OpenCode
 * allows user-defined agent names; no role is inferred from a display label.
 */
export function buildOpenCodePluginOptions(
  assignments: AgentModelAssignments,
  agentRoles: Record<string, AgentRole>,
): OpenCodePluginOptionsResult {
  const errors = validateAgentAssignments(assignments);
  if (errors.length) return { ok: false, errors };
  if (!agentRoles || typeof agentRoles !== "object" || Array.isArray(agentRoles)) {
    errors.push("OpenCode agent role mapping must be an object.");
    return { ok: false, errors };
  }

  for (const [agentID, role] of Object.entries(agentRoles)) {
    if (!agentID.trim() || agentID.length > 128) {
      errors.push("OpenCode agent IDs must contain 1–128 non-whitespace characters.");
      continue;
    }
    if (typeof role !== "string" || !roles.includes(role)) {
      errors.push(`OpenCode agent "${agentID}" maps to an unknown Wicked role.`);
      continue;
    }
    if (!Object.hasOwn(assignments, role)) errors.push(`OpenCode agent "${agentID}" maps to an unassigned Wicked role.`);
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    options: {
      assignments: structuredClone(assignments),
      agentRoles: { ...agentRoles },
    },
    errors: [],
  };
}
