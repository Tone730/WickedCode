import { Plugin } from "@opencode/plugin";
import { AgentRouterRpc } from "../../gui-plugin/rpc-contract";
import { createAgentAssignmentController } from "./assignment-rpc";
import {
  openCodeGenerationOptions,
  resolveOpenCodeAgentRoute,
  type OpenCodeAgentRoutingConfig,
  type OpenCodeModelRecord,
} from "../opencode-routing";
import { resolveAgentRoles } from "./agent-roles";
import { discoverLocalModels } from "../../runtime/discovery";
import { pullOllamaModel, type OllamaPullProgress } from "../../runtime/ollama-pull";

const STORAGE_KEY = "agent-model-assignments";
type RouterOptions = Pick<OpenCodeAgentRoutingConfig, "agentRoles">;

function readConfig(value: unknown): RouterOptions | undefined {
  const agentRoles = resolveAgentRoles(value);
  return agentRoles ? { agentRoles } : undefined;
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
    let publishProgress: (progress: OllamaPullProgress) => void = () => {};
    const registration = await ctx.rpc.register(AgentRouterRpc, {
      getAssignments: async () => ({ assignments: assignmentState.read() }),
      setAssignments: async (input: unknown) => {
        await assignmentState.replace((input as { assignments: unknown }).assignments);
        return { saved: true };
      },
      getLocalModels: async () => {
        const runtimes = await discoverLocalModels();
        return {
          runtimes: runtimes.map((runtime) => ({
            runtime: runtime.runtime,
            available: runtime.available,
            ...(runtime.error ? { error: runtime.error } : {}),
            models: runtime.models.map((model) => ({
              id: model.id,
              runtime: model.runtime,
              displayName: model.displayName,
              ...(model.sizeBytes !== undefined ? { sizeBytes: model.sizeBytes } : {}),
              ...(model.quantization ? { quantization: model.quantization } : {}),
              ...(model.contextLength !== undefined ? { contextLength: model.contextLength } : {}),
              loaded: model.loaded,
              capabilities: model.capabilities,
            })),
          })),
        };
      },
      pullOllama: async (input, context) => pullOllamaModel({
        model: (input as { model: string }).model,
        signal: context.signal,
        onProgress: publishProgress,
      }),
    });
    publishProgress = (progress) => {
      void registration.events.emit("ollamaProgress", {
        status: progress.status,
        progress: progress.progress,
        ...(progress.digest ? { digest: progress.digest } : {}),
        ...(progress.total !== undefined ? { total: progress.total } : {}),
        ...(progress.completed !== undefined ? { completed: progress.completed } : {}),
      }).catch(() => {
        // A disconnected GUI must not interrupt a provider-owned Ollama pull.
      });
    };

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
      if (result.routed && result.model) event.model = result.model as typeof event.model;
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
