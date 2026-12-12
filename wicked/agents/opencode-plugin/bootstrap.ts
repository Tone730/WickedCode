import { loadAgentAssignments } from "../assignment-store";
import type { AgentRole } from "../model-assignment";
import { buildOpenCodePluginOptions } from "./config";

export type AgentRouterBootstrapResult =
  | { ready: true; options: NonNullable<ReturnType<typeof buildOpenCodePluginOptions>["options"]> }
  | { ready: false; reason: "not-configured" | "invalid"; diagnostics: string[] };

/**
 * Desktop startup bridge: load the user's persisted Model Hub assignments and
 * prepare validated OpenCode plugin options. This function does not modify
 * OpenCode config or install the plugin; the desktop host owns that lifecycle.
 */
export async function prepareAgentRouter(
  appDataDirectory: string,
  agentRoles: Record<string, AgentRole>,
): Promise<AgentRouterBootstrapResult> {
  let assignments;
  try {
    assignments = await loadAgentAssignments(appDataDirectory);
  } catch (error) {
    return {
      ready: false,
      reason: "invalid",
      diagnostics: [error instanceof Error ? error.message : "Unable to load agent assignments."],
    };
  }

  if (!assignments || Object.keys(assignments).length === 0) {
    return {
      ready: false,
      reason: "not-configured",
      diagnostics: ["No Wicked Code agent model assignments have been saved."],
    };
  }

  const result = buildOpenCodePluginOptions(assignments, agentRoles);
  if (!result.ok || !result.options) {
    return { ready: false, reason: "invalid", diagnostics: result.errors };
  }
  return { ready: true, options: result.options };
}
