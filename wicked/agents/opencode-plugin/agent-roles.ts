import type { AgentRole } from "../model-assignment";

export type WickedWorkMode = "plan" | "build" | "explore";
export type WickedWorkModeProfile = {
  id: WickedWorkMode;
  role: AgentRole;
  intent: string;
  mutationPolicy: "read-only" | "native-permission-gated";
};

/**
 * Ollie Code-inspired work modes. These map to OpenCode's built-in agent IDs;
 * this metadata does not override the host's native tool permissions.
 */
export const WICKED_WORK_MODES: Readonly<Record<WickedWorkMode, WickedWorkModeProfile>> = {
  plan: {
    id: "plan",
    role: "planner",
    intent: "Analyze the request, inspect relevant files, and return an implementation plan without changing project files.",
    mutationPolicy: "read-only",
  },
  build: {
    id: "build",
    role: "coder",
    intent: "Implement the approved task, run relevant checks, and report changed files and results.",
    mutationPolicy: "native-permission-gated",
  },
  explore: {
    id: "explore",
    role: "researcher",
    intent: "Read and explain the codebase, trace behavior, and identify relevant files without changing project files.",
    mutationPolicy: "read-only",
  },
};

export function resolveWickedWorkMode(value: unknown): WickedWorkModeProfile | undefined {
  if (typeof value !== "string" || !(value in WICKED_WORK_MODES)) return undefined;
  return WICKED_WORK_MODES[value as WickedWorkMode];
}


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
  "web-development": "coder",
  "frontend-ui": "coder",
  "nui-imgui": "coder",
  "gui-development": "coder",
  "rust-development": "coder",
  "python-development": "coder",
  "dns-networking": "researcher",
  "osint-research": "researcher",
  "isp-diagnostics": "researcher",
  "image-creation": "coder",
  "video-production": "coder",
  "ascii-art": "coder",
  "web-tools": "tester",
  "media-pipeline": "coder",
  "short-form-video": "coder",
  "ai-media-generation": "coder",
  "blender-3d": "coder",
  "gta-mod-tooling": "coder",
  "roblox-studio": "roblox-luau",
  "fivem-ecosystem": "fivem",
  "game-asset-pipeline": "coder",
  "rust-game-assets": "game-developer",
} as const satisfies Readonly<Record<string, AgentRole>>;

const roles = new Set<AgentRole>([
  "orchestrator", "planner", "coder", "reviewer",
  "debugger", "researcher", "tester", "documentation",
  "game-developer", "roblox-luau", "fivem", "game-security",
]);

/** Uses the pinned OpenCode built-ins plus all bundled specialist profiles shipped by Wicked Code. */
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
