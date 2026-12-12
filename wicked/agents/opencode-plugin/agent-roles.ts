import type { AgentRole } from "../model-assignment";

export const DEFAULT_AGENT_ROLES = {
  build: "coder",
  plan: "planner",
  general: "orchestrator",
  explore: "researcher",
  reviewer: "reviewer",
  debugger: "debugger",
  tester: "tester",
  documentation: "documentation",
  "game-developer": "game-developer",
  "roblox-luau": "roblox-luau",
  fivem: "fivem",
  "game-security": "game-security",
} as const satisfies Readonly<Record<string, AgentRole>>;

const roles = new Set<AgentRole>([
  "orchestrator", "planner", "coder", "reviewer",
  "debugger", "researcher", "tester", "documentation",
  "game-developer", "roblox-luau", "fivem", "game-security",
]);

/** Uses the four pinned OpenCode built-ins plus the four profiles shipped by Wicked Code. */
export function resolveAgentRoles(value: unknown): Record<string, AgentRole> | undefined {
  if (value === undefined || value === null) return { ...DEFAULT_AGENT_ROLES };
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const supplied = input.agentRoles;
  if (supplied === undefined) return { ...DEFAULT_AGENT_ROLES };
  if (!supplied || typeof supplied !== "object" || Array.isArray(supplied)) return undefined;

  const result: Record<string, AgentRole> = { ...DEFAULT_AGENT_ROLES };
  for (const [agentID, role] of Object.entries(supplied)) {
    if (!agentID.trim() || agentID.length > 128 || typeof role !== "string" || !roles.has(role as AgentRole)) {
      return undefined;
    }
    result[agentID] = role as AgentRole;
  }
  return result;
}
