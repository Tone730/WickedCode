import { Plugin } from "@opencode/plugin";
import {
  openCodeGenerationOptions,
  resolveOpenCodeAgentRoute,
  type OpenCodeAgentRoutingConfig,
  type OpenCodeModelRecord,
} from "../opencode-routing";
import { validateAgentAssignments, type AgentRole } from "../model-assignment";

const roles: readonly AgentRole[] = [
  "orchestrator", "planner", "coder", "reviewer",
  "debugger", "researcher", "tester", "documentation",
];

function readConfig(value: unknown): OpenCodeAgentRoutingConfig | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const assignments = input.assignments;
  const agentRoles = input.agentRoles;
  if (!assignments || typeof assignments !== "object" || Array.isArray(assignments)) return undefined;
  if (!agentRoles || typeof agentRoles !== "object" || Array.isArray(agentRoles)) return undefined;
  const typedAssignments = assignments as OpenCodeAgentRoutingConfig["assignments"];
  if (validateAgentAssignments(typedAssignments).length) return undefined;
  const mapping: Record<string, AgentRole> = {};
  for (const [agentID, role] of Object.entries(agentRoles)) {
    if (!agentID.trim() || agentID.length > 128 || typeof role !== "string" || !roles.includes(role as AgentRole)) {
      return undefined;
    }
    mapping[agentID] = role as AgentRole;
  }
  return { assignments: typedAssignments, agentRoles: mapping };
}

export default Plugin.define({
  id: "wicked.agent-router",
  async setup(ctx) {
    const config = readConfig(ctx.options);
    if (!config) {
      console.warn("[wicked.agent-router] Invalid or missing plugin options; routing is disabled.");
      return;
    }

    await ctx.session.hook("experimental.model.resolve", async (event) => {
      // Only route the main agent loop. Auxiliary title/compaction/generate requests
      // retain OpenCode's own model selection.
      if (event.kind !== "primary") return;
      const models = await ctx.model.list();
      const result = resolveOpenCodeAgentRoute({
        agent: event.agent,
        current: event.model,
        config,
        models: models as unknown as readonly OpenCodeModelRecord[],
      });
      if (result.routed && result.model) event.model = result.model;
    });

    await ctx.session.hook("context", (event) => {
      const options = openCodeGenerationOptions(event.agent, config);
      if (options.temperature !== undefined) event.options.temperature = options.temperature;
      if (options.maxTokens !== undefined) event.options.maxTokens = options.maxTokens;
    });
  },
});
