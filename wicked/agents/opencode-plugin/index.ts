import { Plugin } from "@opencode/plugin";
import { AgentRouterRpc } from "../../gui-plugin/rpc-contract";
import { createAgentAssignmentController } from "./assignment-rpc";
import {
  openCodeGenerationOptions,
  resolveOpenCodeAgentRoute,
  type OpenCodeAgentRoutingConfig,
  type OpenCodeModelRecord,
} from "../opencode-routing";
import {
  validateAgentAssignments,
  type AgentModelAssignments,
  type AgentRole,
} from "../model-assignment";

const STORAGE_KEY = "agent-model-assignments";
const roles: readonly AgentRole[] = [
  "orchestrator", "planner", "coder", "reviewer",
  "debugger", "researcher", "tester", "documentation",
];

type RouterOptions = Pick<OpenCodeAgentRoutingConfig, "agentRoles">;

function readConfig(value: unknown): RouterOptions | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const agentRoles = input.agentRoles;
  if (!agentRoles || typeof agentRoles !== "object" || Array.isArray(agentRoles)) return undefined;
  const mapping: Record<string, AgentRole> = {};
  for (const [agentID, role] of Object.entries(agentRoles)) {
    if (!agentID.trim() || agentID.length > 128 || typeof role !== "string" || !roles.includes(role as AgentRole)) {
      return undefined;
    }
    mapping[agentID] = role as AgentRole;
  }
  return { agentRoles: mapping };
}

function readAssignments(value: unknown): AgentModelAssignments {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const errors = validateAgentAssignments(value as AgentModelAssignments);
  return errors.length ? {} : structuredClone(value as AgentModelAssignments);
}

export default Plugin.define({
  id: "wicked.agent-router",
  async setup(ctx) {
    const config = readConfig(ctx.options);
    if (!config) {
      console.warn("[wicked.agent-router] Invalid or missing agentRoles; routing is disabled.");
      return;
    }

    const assignmentState = await createAgentAssignmentController({
      load: () => ctx.storage.get(STORAGE_KEY),
      save: async (value) => ctx.storage.set(STORAGE_KEY, JSON.parse(JSON.stringify(value))),
    });
    await ctx.rpc.register(AgentRouterRpc, {
      getAssignments: async () => ({ assignments: assignmentState.read() }),
      setAssignments: async (input) => {
        await assignmentState.replace((input as { assignments: unknown }).assignments);
        return { saved: true };
      },
    });

    await ctx.session.hook("experimental.model.resolve", async (event) => {
      const assignments = assignmentState.read();
      if (event.kind !== "primary" || Object.keys(assignments).length === 0) return;
      const models = await ctx.model.list();
      const routing: OpenCodeAgentRoutingConfig = { ...config, assignments };
      const result = resolveOpenCodeAgentRoute({
        agent: event.agent,
        current: event.model,
        config: routing,
        models: models as unknown as readonly OpenCodeModelRecord[],
      });
      if (result.routed && result.model) event.model = result.model;
    });

    await ctx.session.hook("context", (event) => {
      const assignments = assignmentState.read();
      const routing: OpenCodeAgentRoutingConfig = { ...config, assignments };
      const options = openCodeGenerationOptions(event.agent, routing);
      if (options.temperature !== undefined) event.options.temperature = options.temperature;
      if (options.maxTokens !== undefined) event.options.maxTokens = options.maxTokens;
    });
  },
});
