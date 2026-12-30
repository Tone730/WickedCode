import { Integration, Model, Provider } from "@opencode/plugin";
import { VENICE_PROVIDER_PROFILE, labelVeniceModelsWithTraits, parseVeniceModels, parseVeniceTraits } from "../../runtime/venice-provider";
import { ABLITERATOR_PROVIDER_PROFILE } from "../../runtime/abliterator-provider";
import { META_MUSE_PROVIDER_PROFILE, isMetaMuseConversationalModel } from "../../runtime/meta-muse-provider";
import type { Plugin as OpenCodePlugin } from "@opencode/plugin";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { Effect, Schema } from "effect";
import { join, resolve, relative, isAbsolute } from "node:path";
import { realpath, stat } from "node:fs/promises";
import { AgentRouterRpc } from "../../gui-plugin/rpc-contract";
import { createAgentAssignmentController } from "./assignment-rpc";
import { dispatchAgentWorkerTasks, type AgentWorkerTask } from "../worker-session-dispatch";
import { createModelDispatchEligibility } from "../model-dispatch-policy";
import { createModelUsageStore, readProviderUsage } from "../../runtime/model-usage-store";
import { createModelQuotaLedger, createUserConfiguredQuotaSnapshot, type ModelQuotaSnapshot } from "../../runtime/model-routing";
import { isQuotaAccountIdentityAvailable, resolveModelQuotaAccountId, resolveVerifiedUsageAccountId } from "../../runtime/model-account-identity";
import { createProviderQuotaAdapterRegistry } from "../../runtime/provider-quota-adapters";
import { PersistentProviderHealthRegistry } from "../../runtime/persistent-provider-health";
import { classifyProviderRetryType } from "../../runtime/provider-request-health";
import { createOpenCodeWorkerSessionHost } from "./worker-session-host";
import {
  openCodeGenerationOptions,
  resolveOpenCodeAgentRoute,
  type OpenCodeAgentRoutingConfig,
  type OpenCodeModelRecord,
} from "../opencode-routing";
import { resolveAgentRoles } from "./agent-roles";
import { formatCustomAgentPrompt } from "./custom-agent-prompt";
import { discoverLocalModels, parseRuntimeModels } from "../../runtime/discovery";
import { pullOllamaModel, type OllamaPullProgress } from "../../runtime/ollama-pull";
import { listHuggingFaceArtifacts, resolveHuggingFaceArtifact } from "../../runtime/huggingface-artifacts";
import { downloadModelArtifact } from "../../runtime/download";
import { createInstallRecord, transitionInstall, isTerminalInstallStatus } from "../../runtime/install-state";
import { saveInstallRecord } from "../../runtime/install-store";

// The pinned SDK defines Plugin.define as an identity helper; keep the server bundle self-contained.
function definePlugin<T extends OpenCodePlugin.Plugin>(plugin: T): T {
  return plugin;
}
import { evaluateCommand, type CommandRequest } from "../../operator/command-policy";
import { searchHuggingFaceModels as searchHuggingFaceModelCatalog } from "../../runtime/model-discovery";
import { GAME_MODEL_CANDIDATES } from "../../runtime/model-profiles";
import { detectDeveloperTools } from "../../runtime/tool-detection";
import { createDeveloperToolSetupPlan } from "../../runtime/tool-setup-plan";
import { createClipBatchPlan, createGifPlan, createShortFormPlan } from "../../runtime/media-pipeline";
import { createMediaProjectPlan, createMediaTimeline, createMediaTimelineRenderPlan, createMediaQualityCheckPlan, parseMediaQualityReport } from "../../runtime/media-project";
import { createComfyUiClient } from "../../runtime/comfyui";
import { probeHardware } from "../../runtime/probe";
import { parseComfyUiHistory, parseComfyUiQueue } from "../../runtime/comfyui-jobs";
import { createGenerationHistory, generationRecordFromComfyUiJob, type GenerationRecord } from "../../runtime/generation-history";
import { parseComfyUiModelCatalog } from "../../runtime/comfyui-models";
import { parseComfyUiManagerInstalledCatalog } from "../../runtime/comfyui-extensions";
import { discoverProjectInstructions } from "../../runtime/project-instructions";
import { AgentLoopGuard } from "../agent-loop-guard";
import { WickedExecutionLedger } from "../../runtime/execution-ledger";
import { createCustomAgentRegistry } from "../../runtime/custom-agent-registry";
import { resolveCustomAgentModel, resolveCustomAgentPermissionEffect } from "../../runtime/custom-agent";
import { inspectComfyUiWorkflow, inspectComfyUiWorkflowReadiness, parseComfyUiWorkflow } from "../../runtime/comfyui-workflow";
import { createBinaryAuditAgentBrief, createBinaryAuditPlan, createBinaryAuditReport, parseBinaryAuditAgentResult } from "../../runtime/binary-audit";
import { createBinaryAuditCaseLibrary } from "../../runtime/binary-audit-cases";
import { importBinaryScannerJson } from "../../runtime/binary-scanner-import";
import { correlateBinaryScannerEvidence, scannerEvidenceFromFindings } from "../../runtime/binary-scanner-correlation";
import { boundBinaryScannerOutput, createBinaryScannerCommand } from "../../runtime/binary-scanner-runner";
import { detectBinaryScannerExecutables, resolveBinaryScanProfile, type BinaryScanProfileId } from "../../runtime/binary-scanner-config";
import { createLoopbackMcpEndpoint } from "../../runtime/ida-mcp-config";
import { lookupNvdCve, lookupThreatIntel } from "../../runtime/threat-intel";
import { createMediaTimelineProjectLibrary, createMediaTimelineRecoveryStore, createMediaTimelineRevisionHistory, createMediaTimelineTemplateLibrary, exportMediaTimelineTemplate, importMediaTimelineTemplate } from "../../runtime/media-project-library";
import { searchKlipyMedia } from "../../runtime/klipy";
import { createKlipyFavoritesLibrary } from "../../runtime/klipy-favorites";
import { createFasterWhisperCommand } from "../../runtime/faster-whisper";
import { parseWhisperWordTimestamps } from "../../runtime/filler-word-cuts";
import { createSmartCutAnalysisPlan, createSmartCutSegments, parseSilenceDetectionLog } from "../../runtime/smart-cut";


// Reproduce the upstream tagged tool failure shape without importing an unexported schema subpath.
class WickedLoopToolError extends Schema.TaggedError<WickedLoopToolError>()("Tool.Error", {
  message: Schema.String,
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
}) {}

const STORAGE_KEY = "agent-model-assignments";
const MODEL_USAGE_STORAGE_KEY = "wicked-model-usage-v1";
const MODEL_QUOTA_STORAGE_KEY = "wicked-model-quotas-v1";
const MODEL_DISPATCH_POLICY_STORAGE_KEY = "wicked-model-dispatch-policy-v1";
const GENERATION_HISTORY_STORAGE_KEY = "wicked-generation-history";
const ROBLOX_MCP_STORAGE_KEY = "roblox-studio-mcp-enabled";
const UNREAL_MCP_STORAGE_KEY = "unreal-mcp-settings";
const IDA_MCP_STORAGE_KEY = "ida-pro-mcp-settings";
const VIRUSTOTAL_API_KEY_STORAGE = "wicked-virustotal-api-key";
const MALWAREBAZAAR_API_KEY_STORAGE = "wicked-malwarebazaar-api-key";
const KLIPY_APP_KEY_STORAGE = "wicked-klipy-app-key";
const GHIDRA_MCP_STORAGE_KEY = "ghidra-mcp-settings";
const ELEVENLABS_MCP_STORAGE_KEY = "elevenlabs-mcp-enabled";
const ELEVENLABS_MCP_SERVER_URL = "https://api.elevenlabs.io/v1/mcp";
const GITHUB_MCP_STORAGE_KEY = "github-mcp-enabled";
const GITHUB_MCP_SERVER_URL = "https://api.githubcopilot.com/mcp/";
const LLAMACPP_PORT_STORAGE_KEY = "llamacpp-provider-port";
const LLAMACPP_PROVIDER_CONFIG_KEY = "llamacpp-provider-config";
const LLAMACPP_PROVIDER_ID = "wicked-llamacpp";
const OPERATOR_POLICY_MODE_KEY = "operator-policy-mode";
const OPERATOR_AUTONOMY_KEY = "operator-autonomy-level";
const CUSTOM_AGENT_STORAGE_KEY = "custom-agent-profiles";
const MEDIA_PROJECT_LIBRARY_KEY = "wicked-media-timeline-projects";
const MEDIA_PROJECT_TEMPLATES_KEY = "wicked-media-timeline-templates";
const MEDIA_RECOVERY_KEY = "wicked-media-timeline-recovery";
const MEDIA_PROJECT_REVISIONS_KEY = "wicked-media-timeline-revisions";
type OperatorPolicyMode = "guarded" | "flexible";
type OperatorAutonomyLevel = "paranoid" | "cautious" | "balanced" | "autonomous";
type RouterOptions = Pick<OpenCodeAgentRoutingConfig, "agentRoles">;

type ModelDownloadProgressEvent = {
  jobId: string;
  modelId: string;
  status: "downloading" | "verifying" | "installed" | "failed" | "cancelled";
  bytesReceived: number;
  expectedBytes?: number;
  progress: number | null;
};

function opencodeConfigDirectory(): string {
  const explicit = process.env.OPENCODE_CONFIG_DIR?.trim();
  if (explicit) return resolve(explicit);
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  if (xdg) return resolve(xdg, "opencode");
  const appData = process.env.APPDATA?.trim();
  if (appData) return resolve(appData, "opencode");
  return resolve(homedir(), ".config", "opencode");
}

function readConfig(value: unknown): RouterOptions | undefined {
  const agentRoles = resolveAgentRoles(value);
  return agentRoles ? { agentRoles } : undefined;
}

export default definePlugin({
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

    // Persist numeric usage metadata only; provider prompts, responses, and credentials are excluded.
    const modelUsageStore = createModelUsageStore({
      load: async () => {
        const stored = await ctx.storage.get(MODEL_USAGE_STORAGE_KEY) as { records?: unknown } | unknown[] | undefined;
        if (Array.isArray(stored)) return stored;
        return stored && typeof stored === "object" && Array.isArray((stored as { records?: unknown }).records)
          ? (stored as { records: unknown[] }).records : [];
      },
      save: async (records) => ctx.storage.set(MODEL_USAGE_STORAGE_KEY, { records: JSON.parse(JSON.stringify(records)) }),
    });
    try { await modelUsageStore.load(); }
    catch {
      console.warn("[wicked.agent-router] Stored model usage data was invalid; starting a clean usage ledger.");
      await ctx.storage.set(MODEL_USAGE_STORAGE_KEY, { records: [] });
      await modelUsageStore.load();
    }

    // Quota remains unknown unless a provider or the user supplies a real limit and usage snapshot.
    const modelQuotaLedger = createModelQuotaLedger();
    // No provider is advertised as refreshable until a verified adapter is registered.
    const providerQuotaAdapters = createProviderQuotaAdapterRegistry();
    const quotaAccountIdCache = new Map<string, string>();
    const quotaAccountIdentityUnavailable = new Set<string>();
    const quotaAccountIdInFlight = new Map<string, Promise<string>>();
    const getQuotaAccountId = (provider: string): Promise<string> => {
      const pending = quotaAccountIdInFlight.get(provider);
      if (pending) return pending;
      const request = (async (): Promise<string> => {
        let connection: { type: "credential"; id: string } | { type: "env"; name: string } | undefined;
        try {
          const active = await ctx.integration.connection.active(provider);
          if (active?.type === "credential" || active?.type === "env") connection = active;
        } catch {
          // A failed identity lookup is not proof that the provider uses its default account.
          // Keep quota unknown rather than applying a potentially unrelated provider-level snapshot.
          quotaAccountIdentityUnavailable.add(provider);
          quotaAccountIdCache.delete(provider);
          return provider;
        }
        try {
          // Only clear the unavailable marker after the active connection has been
          // converted into a validated account identity. Malformed credential IDs
          // must never fall back to a stale or provider-default quota bucket.
          const accountId = resolveModelQuotaAccountId(provider, connection);
          quotaAccountIdentityUnavailable.delete(provider);
          quotaAccountIdCache.set(provider, accountId);
          return accountId;
        } catch {
          quotaAccountIdentityUnavailable.add(provider);
          quotaAccountIdCache.delete(provider);
          return provider;
        }
      })();
      quotaAccountIdInFlight.set(provider, request);
      void request.then(
        () => { if (quotaAccountIdInFlight.get(provider) === request) quotaAccountIdInFlight.delete(provider); },
        () => { if (quotaAccountIdInFlight.get(provider) === request) quotaAccountIdInFlight.delete(provider); },
      );
      return request;
    };
    const refreshQuotaAccountIds = async (providers: readonly string[]) => {
      await Promise.all([...new Set(providers)].map((provider) => getQuotaAccountId(provider)));
    };
    const cachedQuotaAccountId = (provider: string) => quotaAccountIdCache.get(provider) ?? provider;
    const savedQuotaState = await ctx.storage.get(MODEL_QUOTA_STORAGE_KEY) as { quotas?: unknown } | undefined;
    if (savedQuotaState && Array.isArray(savedQuotaState.quotas)) {
      try { modelQuotaLedger.restore(savedQuotaState.quotas as ModelQuotaSnapshot[]); }
      catch { console.warn("[wicked.agent-router] Invalid stored model quota snapshots were ignored."); }
    }

    const providerHealth = new PersistentProviderHealthRegistry({
      get: async (key) => await ctx.storage.get(key),
      set: async (key, value) => { await ctx.storage.set(key, JSON.parse(JSON.stringify(value))); },
    });
    try { await providerHealth.initialize(); }
    catch {
      console.warn("[wicked.agent-router] Invalid provider health state was discarded; starting a clean health registry.");
      try {
        await ctx.storage.set("wicked.provider-health.v1", []);
        await providerHealth.initialize();
      } catch {
        console.warn("[wicked.agent-router] Provider health storage is unavailable; cooldown filtering remains disabled.");
      }
    }

    const readDispatchPolicy = async () => {
      const stored = await ctx.storage.get(MODEL_DISPATCH_POLICY_STORAGE_KEY) as { privacy?: unknown; allowedProviders?: unknown } | undefined;
      const privacy = stored?.privacy === "local-only" || stored?.privacy === "approved-hosted" || stored?.privacy === "any-configured"
        ? stored.privacy : "any-configured";
      const allowedProviders = Array.isArray(stored?.allowedProviders) &&
        stored.allowedProviders.length <= 128 &&
        stored.allowedProviders.every((item) => typeof item === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(item))
        ? stored.allowedProviders as string[] : undefined;
      return { privacy, ...(allowedProviders ? { allowedProviders } : {}) } as const;
    };
    // Register cloud providers through OpenCode's native integration and provider registries.
    // API keys are stored by OpenCode's credential manager, never in Wicked project storage.
    const cloudProviderSpecs = [
      {
        id: "wicked-venice",
        integrationID: "wicked-venice",
        name: "Venice AI",
        baseURL: VENICE_PROVIDER_PROFILE.baseUrl,
        keyLabel: "Venice AI API key",
      },
      {
        id: "wicked-abliterator",
        integrationID: "wicked-abliterator",
        name: "Abliterator",
        baseURL: ABLITERATOR_PROVIDER_PROFILE.openAiBaseUrl,
        keyLabel: "Abliterator API key",
      },
      {
        id: "wicked-meta-muse",
        integrationID: "wicked-meta-muse",
        name: "Meta Muse",
        baseURL: META_MUSE_PROVIDER_PROFILE.openAiBaseUrl,
        keyLabel: "Meta Model API key",
      },
    ] as const;
    await ctx.integration.transform((editor) => {
      for (const spec of cloudProviderSpecs) {
        editor.update(spec.integrationID, (integration) => { integration.name = spec.name; });
        editor.method.update({
          integrationID: spec.integrationID,
          method: { type: "key", label: spec.keyLabel },
        });
      }
    });
    await ctx.integration.reload();

    const makeCloudModel = (
      providerId: ReturnType<typeof Provider.ID.make>,
      modelId: string,
      name: string,
      contextLength: number,
      outputLength: number,
      input: string[] = ["text"],
      tools = false,
    ) => ({
      ...Model.Info.default(providerId, Model.ID.make(modelId)),
      name,
      type: "chat" as const,
      capabilities: { tools, input, output: ["text"] },
      limit: {
        context: Math.max(512, Math.min(Math.floor(contextLength), 2_000_000)),
        output: Math.max(128, Math.min(Math.floor(outputLength), 1_000_000)),
      },
    });

    const abliteratorModels = ABLITERATOR_PROVIDER_PROFILE.models.map((model) =>
      makeCloudModel(
        Provider.ID.make("wicked-abliterator"),
        model.id,
        model.label,
        model.contextLength,
        32768,
      ),
    );
    const museModels = META_MUSE_PROVIDER_PROFILE.models
      .filter(isMetaMuseConversationalModel)
      .map((model) => makeCloudModel(
        Provider.ID.make("wicked-meta-muse"),
        model.id,
        model.id + (model.availability === "preview" ? " (Preview)" : ""),
        model.contextTokens ?? 200000,
        model.maxOutputTokens ?? 32768,
        [...model.inputModalities],
      ));

    const installCloudProvider = async (
      spec: typeof cloudProviderSpecs[number],
      models: ReturnType<typeof makeCloudModel>[],
    ) => {
      const providerId = Provider.ID.make(spec.id);
      await ctx.provider.transform((editor) => {
        const existing = editor.get(providerId);
        if (existing && existing.provider.name !== spec.name) {
          throw new Error("Provider ID " + spec.id + " is already owned by another provider.");
        }
        if (existing) {
          editor.update(providerId, (provider) => {
            provider.name = spec.name;
            // Respect a user's disabled/auto activation choice and any configured gateway URL.
            provider.package = "@opencode/ai/providers/openai-compatible";
            provider.integrationID = Integration.ID.make(spec.integrationID);
            provider.settings = {
              ...provider.settings,
              baseURL: provider.settings?.baseURL ?? spec.baseURL,
              provider: spec.id,
            };
          });
          // Preserve a previously discovered live catalog if discovery is temporarily unavailable.
          if (models.length > 0) editor.models.set(providerId, models);
          return;
        }
        editor.add({
          info: {
            ...Provider.Info.empty(providerId),
            name: spec.name,
            activation: "enabled",
            package: "@opencode/ai/providers/openai-compatible",
            integrationID: Integration.ID.make(spec.integrationID),
            settings: { baseURL: spec.baseURL, provider: spec.id },
          },
          models,
        });
      });
    };

    await installCloudProvider(cloudProviderSpecs[1], abliteratorModels);
    await installCloudProvider(cloudProviderSpecs[2], museModels);
    // Venice's catalog is account-dependent. Never invent model IDs: discover the live list
    // only after OpenCode has an active, host-managed credential for this integration.
    await installCloudProvider(cloudProviderSpecs[0], []);
    try {
      const connection = await ctx.integration.connection.active("wicked-venice");
      const credential = connection ? await ctx.integration.connection.resolve(connection) : undefined;
      if (credential?.type === "key") {
        const response = await fetch(VENICE_PROVIDER_PROFILE.baseUrl + "/models", {
          headers: { authorization: "Bearer " + credential.key },
          signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error("Venice model discovery returned HTTP " + response.status + ".");
        const liveModels = parseVeniceModels(await response.json());
        // Traits are account-selected recommendations, not capability guarantees. Fetch
        // independently so a traits outage never discards a valid /models catalog.
        let traits: Record<string, string> = {};
        try {
          const traitsResponse = await fetch(VENICE_PROVIDER_PROFILE.baseUrl + "/models/traits", {
            headers: { authorization: "Bearer " + credential.key },
            signal: AbortSignal.timeout(12000),
          });
          if (!traitsResponse.ok) throw new Error("Venice model traits returned HTTP " + traitsResponse.status + ".");
          traits = parseVeniceTraits(await traitsResponse.json());
        } catch (error) {
          console.warn("[wicked.agent-router] Venice model traits are unavailable; using the live model catalog without trait labels:", error);
        }
        const modelsWithTraits = labelVeniceModelsWithTraits(liveModels, traits);
        const veniceModels = modelsWithTraits.map((model) =>
          makeCloudModel(
            Provider.ID.make("wicked-venice"),
            model.id,
            model.name + (model.capabilities.uncensored && !model.name.toLowerCase().includes("uncensored") ? " (Uncensored)" : ""),
            model.contextLength ?? 200000,
            32768,
            model.capabilities.vision ? ["text", "image"] : ["text"],
            model.capabilities.functionCalling,
          ),
        );
        await installCloudProvider(cloudProviderSpecs[0], veniceModels);
      }
    } catch (error) {
      console.warn("[wicked.agent-router] Venice model discovery is unavailable; provider remains registered without a live catalog:", error);
    }
    await ctx.provider.reload();

    let customAgentRegistry: ReturnType<typeof createCustomAgentRegistry>;
    try {
      const savedCustomAgents = await ctx.storage.get(CUSTOM_AGENT_STORAGE_KEY);
      customAgentRegistry = createCustomAgentRegistry(
        Array.isArray(savedCustomAgents) ? savedCustomAgents : [],
      );
    } catch (error) {
      // A malformed profile must not prevent the coding agent from starting.
      console.warn("[wicked.agent-router] Ignoring invalid saved custom agent profiles:", error);
      customAgentRegistry = createCustomAgentRegistry();
    }
    const mediaRecoveryStore = createMediaTimelineRecoveryStore({
      load: () => ctx.storage.get(MEDIA_RECOVERY_KEY),
      save: async (value) => ctx.storage.set(MEDIA_RECOVERY_KEY, JSON.parse(JSON.stringify(value))),
      clear: async () => ctx.storage.set(MEDIA_RECOVERY_KEY, null),
    });
    const mediaProjectRevisionHistory = createMediaTimelineRevisionHistory({
      load: () => ctx.storage.get(MEDIA_PROJECT_REVISIONS_KEY),
      save: async (value) => ctx.storage.set(MEDIA_PROJECT_REVISIONS_KEY, JSON.parse(JSON.stringify(value))),
    });
    const mediaTimelineTemplateLibrary = createMediaTimelineTemplateLibrary({
      load: () => ctx.storage.get(MEDIA_PROJECT_TEMPLATES_KEY),
      save: async (value) => ctx.storage.set(MEDIA_PROJECT_TEMPLATES_KEY, JSON.parse(JSON.stringify(value))),
    });
    const mediaProjectLibrary = createMediaTimelineProjectLibrary({
      load: () => ctx.storage.get(MEDIA_PROJECT_LIBRARY_KEY),
      save: async (value) => ctx.storage.set(MEDIA_PROJECT_LIBRARY_KEY, JSON.parse(JSON.stringify(value))),
    });
    const persistCustomAgents = async () => {
      await ctx.storage.set(CUSTOM_AGENT_STORAGE_KEY, JSON.parse(JSON.stringify(customAgentRegistry.list({ includeDisabled: true }))));
    };
    let robloxMcpRegistration: { dispose(): Promise<void> } | undefined;
    const configureRobloxStudioMcp = async (enabled: boolean) => {
      if (!enabled) {
        await ctx.storage.set(ROBLOX_MCP_STORAGE_KEY, false);
        await robloxMcpRegistration?.dispose();
        robloxMcpRegistration = undefined;
        await ctx.mcp.reload();
        return { enabled: false, message: "Wicked Roblox Studio MCP connection disabled." };
      }
      if (process.platform !== "win32" && process.platform !== "darwin") {
        throw new Error("The official Roblox Studio MCP launcher is currently configured for Windows and macOS only.");
      }
      if (!robloxMcpRegistration) {
        robloxMcpRegistration = await ctx.mcp.transform((editor) => {
          editor.set("Wicked_Roblox_Studio", process.platform === "win32"
            ? {
                type: "local",
                command: ["cmd.exe", "/c", "%LOCALAPPDATA%\\Roblox\\mcp.bat"],
                timeout: { startup: 30_000, execution: 120_000 },
              }
            : {
                type: "local",
                command: ["/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP"],
                timeout: { startup: 30_000, execution: 120_000 },
              });
        });
      }
      try {
        await ctx.mcp.reload();
        await ctx.storage.set(ROBLOX_MCP_STORAGE_KEY, true);
      } catch (error) {
        await robloxMcpRegistration.dispose();
        robloxMcpRegistration = undefined;
        throw error;
      }
      return {
        enabled: true,
        message: "Wicked Roblox Studio MCP configured. Enable 'Studio as MCP server' in Roblox Studio's Assistant > Manage MCP Servers, then check the connection status.",
      };
    };
    let unrealMcpRegistration: { dispose(): Promise<void> } | undefined;
    const configureUnrealMcp = async (enabled: boolean, port: number) => {
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Unreal MCP port must be an integer between 1024 and 65535.");
      await unrealMcpRegistration?.dispose();
      unrealMcpRegistration = undefined;
      await ctx.storage.set(UNREAL_MCP_STORAGE_KEY, { enabled: false, port });
      try {
        if (enabled) {
          unrealMcpRegistration = await ctx.mcp.transform((editor) => {
            editor.set("Wicked_Unreal_UEFN", {
              type: "remote",
              url: "http://127.0.0.1:" + port + "/mcp",
              oauth: false,
              timeout: { startup: 15_000, execution: 120_000 },
            });
          });
        }
        await ctx.mcp.reload();
        await ctx.storage.set(UNREAL_MCP_STORAGE_KEY, { enabled, port });
      } catch (error) {
        await unrealMcpRegistration?.dispose();
        unrealMcpRegistration = undefined;
        await ctx.storage.set(UNREAL_MCP_STORAGE_KEY, { enabled: false, port });
        throw error;
      }
      return {
        enabled,
        port,
        message: enabled
          ? "Wicked Unreal/UEFN MCP points only to 127.0.0.1:" + port + ". Enable Unreal MCP in the editor and keep its listener loopback-only; this experimental endpoint has no authentication."
          : "Wicked Unreal/UEFN MCP connection disabled.",
      };
    };
    let idaMcpRegistration: { dispose(): Promise<void> } | undefined;
    let queuedBinaryAuditBrief: string | undefined;
    const configureIdaMcp = async (enabled: boolean, port: number, endpointPath: "/mcp" | "/sse" = "/mcp") => {
      const endpointUrl = createLoopbackMcpEndpoint(port, endpointPath);
      await idaMcpRegistration?.dispose();
      idaMcpRegistration = undefined;
      await ctx.storage.set(IDA_MCP_STORAGE_KEY, { enabled: false, port, endpointPath });
      try {
        if (enabled) {
          idaMcpRegistration = await ctx.mcp.transform((editor) => {
            editor.set("Wicked_IDA_Pro", {
              type: "remote",
              url: endpointUrl,
              oauth: false,
              timeout: { startup: 15_000, execution: 120_000 },
            });
          });
        }
        await ctx.mcp.reload();
        await ctx.storage.set(IDA_MCP_STORAGE_KEY, { enabled, port, endpointPath });
      } catch (error) {
        await idaMcpRegistration?.dispose();
        idaMcpRegistration = undefined;
        await ctx.storage.set(IDA_MCP_STORAGE_KEY, { enabled: false, port, endpointPath });
        throw error;
      }
      return {
        enabled,
        port,
        endpointPath,
        message: enabled
          ? "IDA Pro MCP registered at 127.0.0.1:" + port + endpointPath + ". Start the local IDA MCP server, then review its available tools and permissions."
          : "IDA Pro MCP connection disabled.",
      };
    };
    let ghidraMcpRegistration: { dispose(): Promise<void> } | undefined;
    const configureGhidraMcp = async (enabled: boolean, port: number) => {
      const endpointUrl = createLoopbackMcpEndpoint(port, "/mcp");
      await ghidraMcpRegistration?.dispose();
      ghidraMcpRegistration = undefined;
      await ctx.storage.set(GHIDRA_MCP_STORAGE_KEY, { enabled: false, port });
      try {
        if (enabled) {
          ghidraMcpRegistration = await ctx.mcp.transform((editor) => {
            editor.set("Wicked_Ghidra", {
              type: "remote",
              url: endpointUrl,
              oauth: false,
              timeout: { startup: 15_000, execution: 120_000 },
            });
          });
        }
        await ctx.mcp.reload();
        await ctx.storage.set(GHIDRA_MCP_STORAGE_KEY, { enabled, port });
      } catch (error) {
        await ghidraMcpRegistration?.dispose();
        ghidraMcpRegistration = undefined;
        await ctx.storage.set(GHIDRA_MCP_STORAGE_KEY, { enabled: false, port });
        throw error;
      }
      return {
        enabled, port,
        message: enabled
          ? "Ghidra MCP registered at 127.0.0.1:" + port + "/mcp. Start the Ghidra bridge with Streamable HTTP enabled and review its advertised tools."
          : "Ghidra MCP connection disabled.",
      };
    };
    let elevenLabsMcpRegistration: { dispose(): Promise<void> } | undefined;
    const configureElevenLabsMcp = async (enabled: boolean) => {
      await elevenLabsMcpRegistration?.dispose();
      elevenLabsMcpRegistration = undefined;
      await ctx.storage.set(ELEVENLABS_MCP_STORAGE_KEY, false);
      try {
        if (enabled) {
          elevenLabsMcpRegistration = await ctx.mcp.transform((editor) => {
            editor.set("Wicked_ElevenLabs_Creative", {
              type: "remote",
              url: ELEVENLABS_MCP_SERVER_URL,
              oauth: {},
              timeout: { startup: 30_000, execution: 180_000 },
            });
          });
        }
        await ctx.mcp.reload();
        await ctx.storage.set(ELEVENLABS_MCP_STORAGE_KEY, enabled);
      } catch (error) {
        await elevenLabsMcpRegistration?.dispose();
        elevenLabsMcpRegistration = undefined;
        await ctx.storage.set(ELEVENLABS_MCP_STORAGE_KEY, false);
        throw error;
      }
      return {
        enabled,
        serverUrl: ELEVENLABS_MCP_SERVER_URL,
        message: enabled
          ? "ElevenLabs Creative MCP configured. Complete the OAuth sign-in when prompted, then review the tools exposed by your ElevenLabs workspace."
          : "ElevenLabs Creative MCP disconnected from Wicked Code.",
      };
    };
    let githubMcpRegistration: { dispose(): Promise<void> } | undefined;
    const configureGitHubMcp = async (enabled: boolean) => {
      await githubMcpRegistration?.dispose();
      githubMcpRegistration = undefined;
      await ctx.storage.set(GITHUB_MCP_STORAGE_KEY, false);
      try {
        if (enabled) {
          githubMcpRegistration = await ctx.mcp.transform((editor) => {
            editor.set("Wicked_GitHub", {
              type: "remote",
              url: GITHUB_MCP_SERVER_URL,
              oauth: {},
              timeout: { startup: 30_000, execution: 180_000 },
            });
          });
        }
        await ctx.mcp.reload();
        await ctx.storage.set(GITHUB_MCP_STORAGE_KEY, enabled);
      } catch (error) {
        await githubMcpRegistration?.dispose();
        githubMcpRegistration = undefined;
        await ctx.storage.set(GITHUB_MCP_STORAGE_KEY, false);
        throw error;
      }
      return {
        enabled,
        serverUrl: GITHUB_MCP_SERVER_URL,
        message: enabled
          ? "GitHub MCP configured. Complete GitHub OAuth when prompted, then review the available repository, pull-request, issue, and Actions tools. Write operations remain subject to GitHub permissions and Wicked Code approvals."
          : "GitHub MCP disconnected from Wicked Code.",
      };
    };
    if (await ctx.storage.get(GITHUB_MCP_STORAGE_KEY) === true) {
      try { await configureGitHubMcp(true); }
      catch (error) {
        await ctx.storage.set(GITHUB_MCP_STORAGE_KEY, false);
        console.warn("[wicked.agent-router] Could not restore GitHub MCP:", error);
      }
    }
    if (await ctx.storage.get(ELEVENLABS_MCP_STORAGE_KEY) === true) {
      try { await configureElevenLabsMcp(true); }
      catch (error) {
        await ctx.storage.set(ELEVENLABS_MCP_STORAGE_KEY, false);
        console.warn("[wicked.agent-router] Could not restore ElevenLabs MCP:", error);
      }
    }
    const savedIda = await ctx.storage.get(IDA_MCP_STORAGE_KEY) as { enabled?: boolean; port?: number; endpointPath?: "/mcp" | "/sse" } | undefined;
    if (savedIda?.enabled === true) {
      try { await configureIdaMcp(true, savedIda.port ?? 13337, savedIda.endpointPath ?? "/mcp"); }
      catch (error) {
        await ctx.storage.set(IDA_MCP_STORAGE_KEY, { enabled: false, port: savedIda.port ?? 13337, endpointPath: savedIda.endpointPath ?? "/mcp" });
        console.warn("[wicked.agent-router] Could not restore IDA Pro MCP connection:", error);
      }
    }
    const savedGhidra = await ctx.storage.get(GHIDRA_MCP_STORAGE_KEY) as { enabled?: boolean; port?: number } | undefined;
    if (savedGhidra?.enabled === true) {
      try { await configureGhidraMcp(true, savedGhidra.port ?? 8081); }
      catch (error) {
        await ctx.storage.set(GHIDRA_MCP_STORAGE_KEY, { enabled: false, port: savedGhidra.port ?? 8081 });
        console.warn("[wicked.agent-router] Could not restore Ghidra MCP connection:", error);
      }
    }
    const savedUnreal = await ctx.storage.get(UNREAL_MCP_STORAGE_KEY) as { enabled?: boolean; port?: number } | undefined;
    if (savedUnreal?.enabled === true) {
      try { await configureUnrealMcp(true, savedUnreal.port ?? 8000); }
      catch (error) {
        await ctx.storage.set(UNREAL_MCP_STORAGE_KEY, { enabled: false, port: savedUnreal.port ?? 8000 });
        console.warn("[wicked.agent-router] Could not restore Unreal MCP connection:", error);
      }
    }
    if (await ctx.storage.get(ROBLOX_MCP_STORAGE_KEY) === true) {
      try {
        await configureRobloxStudioMcp(true);
      } catch (error) {
        await ctx.storage.set(ROBLOX_MCP_STORAGE_KEY, false);
        console.warn("[wicked.agent-router] Could not restore Roblox Studio MCP connection:", error);
      }
    }
    let publishProgress: (progress: OllamaPullProgress) => void = () => {};
    let publishModelDownloadProgress: (progress: ModelDownloadProgressEvent) => void = () => {};
    const registration = await ctx.rpc.register(AgentRouterRpc, {
      getOperatorPolicyMode: async () => {
        const stored = await ctx.storage.get(OPERATOR_POLICY_MODE_KEY);
        const mode: OperatorPolicyMode = stored === "flexible" ? "flexible" : "guarded";
        return { mode };
      },
      setOperatorPolicyMode: async (input: unknown) => {
        const value = input as { mode?: unknown };
        if (value?.mode !== "guarded" && value?.mode !== "flexible") throw new Error("Operator policy mode must be guarded or flexible.");
        await ctx.storage.set(OPERATOR_POLICY_MODE_KEY, value.mode);
        return { saved: true, mode: value.mode };
      },
      getOperatorAutonomy: async () => {
        const stored = await ctx.storage.get(OPERATOR_AUTONOMY_KEY);
        const levels = new Set(["paranoid", "cautious", "balanced", "autonomous"]);
        const level: OperatorAutonomyLevel = typeof stored === "string" && levels.has(stored) ? stored as OperatorAutonomyLevel : "balanced";
        return { level };
      },
      setOperatorAutonomy: async (input: unknown) => {
        const value = input as { level?: unknown };
        if (!["paranoid", "cautious", "balanced", "autonomous"].includes(String(value?.level))) {
          throw new Error("Operator autonomy must be paranoid, cautious, balanced, or autonomous.");
        }
        const level = value.level as OperatorAutonomyLevel;
        await ctx.storage.set(OPERATOR_AUTONOMY_KEY, level);
        return { saved: true, level };
      },
      getAssignments: async () => ({ assignments: assignmentState.read() }),
      getModelUsageSummary: async () => ({ models: await modelUsageStore.summary() }),
      getModelQuotas: async () => ({ quotas: modelQuotaLedger.snapshot() }),
      getModelQuotaAccount: async (input: unknown) => {
        if (!input || typeof input !== "object" || Array.isArray(input) || typeof (input as { provider?: unknown }).provider !== "string") {
          throw new Error("Provider ID is required to resolve the quota account.");
        }
        const provider = (input as { provider: string }).provider;
        const accountId = await getQuotaAccountId(provider);
        if (!isQuotaAccountIdentityAvailable(quotaAccountIdentityUnavailable, provider)) {
          throw new Error("The active provider account could not be verified. Retry before editing quota data.");
        }
        return { accountId };
      },
      getProviderQuotaAdapters: async () => ({ adapters: providerQuotaAdapters.list() }),
      refreshProviderQuota: async (input: unknown) => {
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          throw new Error("Provider quota refresh request is invalid.");
        }
        const value = input as { provider?: unknown; accountId?: unknown; modelId?: unknown };
        if (typeof value.provider !== "string" || typeof value.accountId !== "string" || typeof value.modelId !== "string") {
          throw new Error("Provider, account ID, and model ID must be strings.");
        }
        const { provider, accountId, modelId } = value;
        const trustedAccountId = await getQuotaAccountId(provider);
        if (!isQuotaAccountIdentityAvailable(quotaAccountIdentityUnavailable, provider)) {
          throw new Error("The active provider account could not be verified. Quota refresh was not started.");
        }
        if (accountId !== trustedAccountId) {
          throw new Error("Quota account ID does not match the active OpenCode connection.");
        }
        const result = await providerQuotaAdapters.refresh({ provider, accountId: trustedAccountId, modelId });
        if (result.status === "refreshed") {
          modelQuotaLedger.update(result.snapshot);
          await ctx.storage.set(MODEL_QUOTA_STORAGE_KEY, { quotas: JSON.parse(JSON.stringify(modelQuotaLedger.snapshot())) });
        }
        return result;
      },
      setModelQuota: async (input: unknown) => {
        const snapshot = createUserConfiguredQuotaSnapshot(input);
        const trustedAccountId = await getQuotaAccountId(snapshot.provider);
        if (!isQuotaAccountIdentityAvailable(quotaAccountIdentityUnavailable, snapshot.provider)) {
          throw new Error("The active provider account could not be verified. Quota data was not saved.");
        }
        if (snapshot.accountId !== trustedAccountId) {
          throw new Error("Quota account ID does not match the active OpenCode connection.");
        }
        const saved = modelQuotaLedger.update(snapshot);
        await ctx.storage.set(MODEL_QUOTA_STORAGE_KEY, { quotas: JSON.parse(JSON.stringify(modelQuotaLedger.snapshot())) });
        return { saved: true, quota: saved };
      },
      getModelDispatchPolicy: async () => ({ policy: await readDispatchPolicy() }),
      setModelDispatchPolicy: async (input: unknown) => {
        const value = input as { privacy?: unknown; allowedProviders?: unknown };
        if (!value || !["local-only", "approved-hosted", "any-configured"].includes(String(value.privacy))) {
          throw new Error("Model dispatch privacy policy is invalid.");
        }
        if (value.allowedProviders !== undefined &&
            (!Array.isArray(value.allowedProviders) || value.allowedProviders.length > 128 ||
             !value.allowedProviders.every((item) => typeof item === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(item)))) {
          throw new Error("Model dispatch provider allowlist is invalid.");
        }
        const privacy = value.privacy as "local-only" | "approved-hosted" | "any-configured";
        const policy: { privacy: "local-only" | "approved-hosted" | "any-configured"; allowedProviders?: string[] } = {
          privacy,
          ...(value.allowedProviders === undefined ? {} : { allowedProviders: [...new Set(value.allowedProviders as string[])] }),
        };
        const persistedPolicy = JSON.parse(JSON.stringify(policy)) as {
          privacy: "local-only" | "approved-hosted" | "any-configured";
          allowedProviders?: string[];
        };
        await ctx.storage.set(MODEL_DISPATCH_POLICY_STORAGE_KEY, persistedPolicy);
        return { saved: true, policy: persistedPolicy };
      },
      dispatchWorkerTasks: async (input: unknown) => {
        const value = input as { tasks?: unknown; maxParallel?: unknown };
        if (!Array.isArray(value?.tasks) || value.tasks.length < 1 || value.tasks.length > 64) {
          throw new Error("Worker dispatch requires between 1 and 64 tasks.");
        }
        if (value.maxParallel !== undefined && (!Number.isSafeInteger(value.maxParallel) || (value.maxParallel as number) < 1 || (value.maxParallel as number) > 8)) {
          throw new Error("maxParallel must be an integer between 1 and 8.");
        }
        const models = await ctx.model.list() as unknown as Array<{
          providerID: string; id: string; enabled?: boolean;
          capabilities?: { tools?: boolean; vision?: boolean }; limit?: { context?: number };
        }>;
        const getCapabilities = (reference: { provider: string; modelId: string }) => {
          const model = models.find((item) => item.providerID === reference.provider && item.id === reference.modelId);
          if (!model || model.enabled === false) return undefined;
          return {
            available: true,
            toolCalling: model.capabilities?.tools === true,
            vision: model.capabilities?.vision === true,
            contextLength: model.limit?.context ?? 0,
          };
        };
        const host = createOpenCodeWorkerSessionHost({
          session: ctx.session,
          permission: ctx.permission,
          projectDirectory: ctx.location.directory,
          resolveAgent: (role) => Object.entries(config.agentRoles).find(([, assignedRole]) => assignedRole === role)?.[0],
        });
        const configuredModels = await ctx.model.list();
        await refreshQuotaAccountIds(configuredModels.data.map((model) => model.providerID));
        const savedPolicy = await readDispatchPolicy();
        const eligibility = createModelDispatchEligibility({
          ...savedPolicy,
          isLocalProvider: (provider) => new Set(["ollama", "lmstudio", "lm-studio", "llamacpp", "llama.cpp", "wicked-llamacpp", "local", "localai", "vllm", "jan", "gpt4all", "koboldcpp"]).has(provider.toLowerCase()),
          isProviderAvailable: (provider) => {
            try { return providerHealth.get(provider).available; }
            catch { return true; }
          },
          getQuotaAvailability: (reference) => isQuotaAccountIdentityAvailable(quotaAccountIdentityUnavailable, reference.provider)
            ? modelQuotaLedger.get({
                provider: reference.provider,
                accountId: cachedQuotaAccountId(reference.provider),
                modelId: reference.modelId,
              }).status
            : "unknown",
        });
        return await dispatchAgentWorkerTasks(
          value.tasks as AgentWorkerTask[],
          assignmentState.read(),
          getCapabilities,
          host,
          { maxParallel: value.maxParallel as number | undefined, isModelEligible: eligibility },
        );
      },
      listCustomAgents: async (input: unknown) => {
        const value = input as { mode?: unknown; includeDisabled?: unknown };
        if (value?.mode !== undefined && !["primary", "subagent", "all"].includes(String(value.mode))) {
          throw new Error("Custom agent mode is invalid.");
        }
        if (value?.includeDisabled !== undefined && typeof value.includeDisabled !== "boolean") {
          throw new Error("includeDisabled must be boolean.");
        }
        return { agents: customAgentRegistry.list({
          ...(value.mode ? { mode: value.mode as "primary" | "subagent" | "all" } : {}),
          includeDisabled: value.includeDisabled === true,
        }) };
      },
      saveCustomAgent: async (input: unknown) => {
        const value = input as { profile?: unknown };
        const profile = customAgentRegistry.save(value?.profile);
        await persistCustomAgents();
        return { saved: true, profile };
      },
      removeCustomAgent: async (input: unknown) => {
        const value = input as { name?: unknown };
        if (typeof value?.name !== "string" || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(value.name)) {
          throw new Error("Custom agent name is invalid.");
        }
        const removed = customAgentRegistry.remove(value.name);
        if (removed) await persistCustomAgents();
        return { removed };
      },
      setCustomAgentDisabled: async (input: unknown) => {
        const value = input as { name?: unknown; disabled?: unknown };
        if (typeof value?.name !== "string" || typeof value.disabled !== "boolean") {
          throw new Error("Custom agent name and disabled state are required.");
        }
        const profile = customAgentRegistry.setDisabled(value.name, value.disabled);
        await persistCustomAgents();
        return { saved: true, profile };
      },
      listMediaTimelineProjects: async () => ({ projects: (await mediaProjectLibrary.list()).filter((project) => project.id !== "recovery-latest"), recovery: (await mediaRecoveryStore.load()) ?? null }),
      listMediaTimelineTemplates: async () => ({ templates: await mediaTimelineTemplateLibrary.list() }),
      exportMediaTimelineTemplate: async (input: unknown) => {
        const value = input as { id?: unknown };
        if (typeof value.id !== "string") throw new Error("Template ID is required.");
        const template = (await mediaTimelineTemplateLibrary.list()).find((item) => item.id === value.id);
        if (!template) throw new Error("Timeline template was not found.");
        return { json: exportMediaTimelineTemplate(template) };
      },
      importMediaTimelineTemplate: async (input: unknown) => {
        const value = input as { source?: unknown };
        if (typeof value.source !== "string") throw new Error("Template JSON text is required.");
        const imported = importMediaTimelineTemplate(value.source);
        const template = await mediaTimelineTemplateLibrary.save({
          name: imported.name,
          durationSeconds: imported.durationSeconds,
          tracks: imported.tracks.map((track) => ({ ...track, clips: [] })),
        });
        return { imported: true, template };
      },
      saveMediaTimelineTemplate: async (input: unknown) => {
        const value = input as { id?: unknown; name?: unknown; durationSeconds?: unknown; tracks?: unknown };
        if (value.id !== undefined && typeof value.id !== "string") throw new Error("Template ID is invalid.");
        if (typeof value.name !== "string" || typeof value.durationSeconds !== "number" || !Array.isArray(value.tracks)) throw new Error("Template name, duration, and tracks are required.");
        const template = await mediaTimelineTemplateLibrary.save({
          ...(value.id ? { id: value.id } : {}),
          name: value.name,
          durationSeconds: value.durationSeconds,
          tracks: value.tracks as import("../../runtime/media-project").MediaTimelineTrack[],
        });
        return { saved: true, template };
      },
      duplicateMediaTimelineTemplate: async (input: unknown) => {
        const value = input as { id?: unknown; name?: unknown };
        if (typeof value?.id !== "string") throw new Error("Template ID is required.");
        if (value.name !== undefined && typeof value.name !== "string") throw new Error("Template name is invalid.");
        const template = await mediaTimelineTemplateLibrary.duplicate({ id: value.id, ...(value.name !== undefined ? { name: value.name } : {}) });
        return { duplicated: true, template };
      },
      removeMediaTimelineTemplate: async (input: unknown) => {
        const value = input as { id?: unknown };
        if (typeof value.id !== "string") throw new Error("Template ID is required.");
        return { removed: await mediaTimelineTemplateLibrary.remove(value.id) };
      },
      duplicateMediaTimelineProject: async (input: unknown) => {
        const value = input as { id?: unknown; name?: unknown };
        if (typeof value?.id !== "string") throw new Error("Project ID is required.");
        if (value.name !== undefined && typeof value.name !== "string") throw new Error("Project name is invalid.");
        const project = await mediaProjectLibrary.duplicate({ id: value.id, ...(value.name !== undefined ? { name: value.name } : {}) });
        return { duplicated: true, project };
      },
      saveMediaTimelineProject: async (input: unknown) => {
        const value = input as { id?: unknown; name?: unknown; durationSeconds?: unknown; tracks?: unknown };
        if (value?.id !== undefined && typeof value.id !== "string") throw new Error("Project ID is invalid.");
        if (typeof value?.name !== "string" || typeof value.durationSeconds !== "number" || !Array.isArray(value.tracks)) {
          throw new Error("Project name, duration, and tracks are required.");
        }
        if (value.id && value.id !== "recovery-latest") {
          const previous = (await mediaProjectLibrary.list()).find((item) => item.id === value.id);
          if (previous) await mediaProjectRevisionHistory.capture(previous);
        }
        const project = value.id === "recovery-latest"
          ? await mediaRecoveryStore.save({ name: value.name, durationSeconds: value.durationSeconds, tracks: value.tracks as import("../../runtime/media-project").MediaTimelineTrack[] })
          : await mediaProjectLibrary.save({ ...(value.id ? { id: value.id } : {}), name: value.name, durationSeconds: value.durationSeconds, tracks: value.tracks as import("../../runtime/media-project").MediaTimelineTrack[] });
        return { saved: true, project };
      },
      listMediaTimelineProjectRevisions: async (input: unknown) => {
        const value = input as { projectId?: unknown };
        if (typeof value?.projectId !== "string") throw new Error("Project ID is required.");
        return { revisions: await mediaProjectRevisionHistory.list(value.projectId) };
      },
      restoreMediaTimelineProjectRevision: async (input: unknown) => {
        const value = input as { projectId?: unknown; revisionId?: unknown };
        if (typeof value?.projectId !== "string" || typeof value.revisionId !== "string") throw new Error("Project and revision IDs are required.");
        const revision = (await mediaProjectRevisionHistory.list(value.projectId)).find((item) => item.id === value.revisionId);
        if (!revision) throw new Error("Project revision was not found.");
        const current = (await mediaProjectLibrary.list()).find((item) => item.id === value.projectId);
        if (!current) throw new Error("Saved project was not found.");
        await mediaProjectRevisionHistory.capture(current);
        const project = await mediaProjectLibrary.save({ id: current.id, name: revision.projectName, durationSeconds: revision.timeline.durationSeconds, tracks: revision.timeline.tracks });
        return { restored: true, project };
      },
      removeMediaTimelineProject: async (input: unknown) => {
        const value = input as { id?: unknown };
        if (typeof value?.id !== "string") throw new Error("Project ID is required.");
        if (value.id === "recovery-latest") { await mediaRecoveryStore.clear(); return { removed: true }; }
        await mediaProjectRevisionHistory.removeProject(value.id);
        return { removed: await mediaProjectLibrary.remove(value.id) };
      },
      detectDeveloperTools: async () => ({ tools: detectDeveloperTools() }),
      getDeveloperToolSetupPlan: async (input: unknown) => {
        const value = input as { toolId?: unknown };
        if (typeof value?.toolId !== "string" || value.toolId.length < 1 || value.toolId.length > 96) throw new Error("Developer tool ID is invalid.");
        return createDeveloperToolSetupPlan(value.toolId);
      },
      setAssignments: async (input: unknown) => {
        await assignmentState.replace((input as { assignments: unknown }).assignments);
        return { saved: true };
      },
      connectLlamaCppProvider: async (input: unknown, context) => {
        const value = input as { port: number; modelId: string; contextLength: number };
        if (!Number.isInteger(value.port) || value.port < 1024 || value.port > 65535) throw new Error("llama.cpp port is invalid.");
        if (!value.modelId.trim() || value.modelId.length > 256) throw new Error("llama.cpp model ID is invalid.");
        const response = await fetch("http://127.0.0.1:" + value.port + "/v1/models", { signal: context.signal });
        if (!response.ok) throw new Error("llama.cpp model endpoint returned HTTP " + response.status + ".");
        const discovered = parseRuntimeModels("llamacpp", await response.json());
        if (!discovered.some((model) => model.id === value.modelId)) throw new Error("Selected model was not returned by the local llama.cpp server.");
        const providerId = Provider.ID.make(LLAMACPP_PROVIDER_ID);
        const modelId = Model.ID.make(value.modelId);
        const base = Model.Info.default(providerId, modelId);
        const model = {
          ...base,
          name: value.modelId,
          capabilities: { tools: false, input: ["text"], output: ["text"], temperature: true },
          limit: { context: Math.max(512, Math.min(value.contextLength, 32768)), output: 4096 },
        };
        await ctx.provider.transform((editor) => {
          const existing = editor.get(providerId);
          if (existing && existing.provider.name !== "Wicked llama.cpp") {
            throw new Error("Provider ID wicked-llamacpp is already owned by another provider.");
          }
          if (existing) editor.remove(providerId);
          editor.add({
            info: {
              ...Provider.Info.empty(providerId),
              name: "Wicked llama.cpp",
              activation: "enabled",
              package: "@opencode/ai/providers/openai-compatible",
              settings: { baseURL: "http://127.0.0.1:" + value.port + "/v1" },
            },
            models: [model],
          });
        });
        await ctx.storage.set(LLAMACPP_PORT_STORAGE_KEY, value.port);
        await ctx.storage.set(LLAMACPP_PROVIDER_CONFIG_KEY, { port: value.port, modelId: value.modelId, contextLength: value.contextLength });
        await ctx.provider.reload();
        return { providerId: LLAMACPP_PROVIDER_ID, modelId: value.modelId, toolsSupported: false };
      },
      verifyLlamaCppToolCalling: async (_input: unknown, context) => {
        const saved = await ctx.storage.get(LLAMACPP_PROVIDER_CONFIG_KEY);
        if (!saved || typeof saved !== "object") return { supported: false, reason: "Connect a running llama.cpp model before testing tool calls." };
        const config = saved as { port?: unknown; modelId?: unknown };
        if (typeof config.port !== "number" || typeof config.modelId !== "string") return { supported: false, reason: "Saved local provider settings are invalid." };
        try {
          const response = await fetch("http://127.0.0.1:" + config.port + "/v1/chat/completions", {
            method: "POST",
            signal: context.signal,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              model: config.modelId,
              messages: [{ role: "user", content: "Call wicked_probe exactly once with ok set to true." }],
              tools: [{
                type: "function",
                function: {
                  name: "wicked_probe",
                  description: "A harmless capability check. Do not perform external actions.",
                  parameters: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false },
                },
              }],
              tool_choice: { type: "function", function: { name: "wicked_probe" } },
              temperature: 0,
              max_tokens: 128,
            }),
          });
          if (!response.ok) return { supported: false, reason: "llama.cpp tool-call probe returned HTTP " + response.status + "." };
          const result = await response.json() as { choices?: Array<{ message?: { tool_calls?: Array<{ function?: { name?: string; arguments?: string } }> } }> };
          const call = result.choices?.[0]?.message?.tool_calls?.find((item) => item.function?.name === "wicked_probe");
          if (!call?.function?.arguments) return { supported: false, reason: "Model did not return the required structured tool call; tool support remains disabled." };
          let args: unknown;
          try { args = JSON.parse(call.function.arguments); } catch { return { supported: false, reason: "Model returned malformed tool-call arguments; tool support remains disabled." }; }
          if (!args || typeof args !== "object" || (args as { ok?: unknown }).ok !== true) {
            return { supported: false, reason: "Model returned invalid probe arguments; tool support remains disabled." };
          }
          const providerId = Provider.ID.make(LLAMACPP_PROVIDER_ID);
          const modelId = Model.ID.make(config.modelId);
          await ctx.provider.transform((editor) => {
            const existing = editor.get(providerId);
            if (!existing || existing.provider.name !== "Wicked llama.cpp" || !existing.models.has(modelId)) return;
            editor.models.update(providerId, modelId, (model) => { model.capabilities.tools = true; });
          });
          await ctx.provider.reload();
          return { supported: true, reason: "Structured tool calling passed the local probe. This model can now be considered for tool-using agents." };
        } catch (error) {
          return { supported: false, reason: error instanceof Error ? error.message : "Local tool-call verification failed." };
        }
      },
      disconnectLlamaCppProvider: async () => {
        const providerId = Provider.ID.make(LLAMACPP_PROVIDER_ID);
        await ctx.provider.transform((editor) => {
          const existing = editor.get(providerId);
          if (existing?.provider.name === "Wicked llama.cpp") editor.remove(providerId);
        });
        await ctx.storage.remove(LLAMACPP_PORT_STORAGE_KEY);
        await ctx.storage.remove(LLAMACPP_PROVIDER_CONFIG_KEY);
        await ctx.provider.reload();
        return { disconnected: true };
      },
      getLocalModels: async (input: unknown) => {
        const requested = input as { llamacppPort?: number; localaiPort?: number };
        const requestedPort = requested.llamacppPort;
        const storedPort = await ctx.storage.get(LLAMACPP_PORT_STORAGE_KEY);
        const port = Number.isInteger(requestedPort) ? requestedPort : typeof storedPort === "number" ? storedPort : undefined;
        const localaiPort = Number.isInteger(requested.localaiPort) ? requested.localaiPort : undefined;
        const runtimes = await discoverLocalModels({ llamacppPort: port, localaiPort });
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
      getGameModelCandidates: async () => ({ candidates: GAME_MODEL_CANDIDATES.map((candidate) => ({ ...candidate, quantizations: candidate.quantizations.map((quantization) => ({ ...quantization })), notes: [...candidate.notes] })) }),
      searchHuggingFaceModels: async (input: unknown, context) => {
        const value = input as { query: string; limit?: number };
        return { candidates: await searchHuggingFaceModelCatalog(value.query, { limit: value.limit, signal: context.signal }) };
      },
      listHuggingFaceArtifacts: async (input: unknown, context) => {
        const value = input as { repository: string };
        const candidates = await listHuggingFaceArtifacts(value.repository, { signal: context.signal });
        return { candidates };
      },
      downloadHuggingFaceArtifact: async (input: unknown, context) => {
        const value = input as { repository: string; filename: string; revision: string; sha256: string; sizeBytes: number };
        const resolvedArtifact = await resolveHuggingFaceArtifact(value.repository, value.filename, { signal: context.signal });
        if (
          resolvedArtifact.candidate.revision !== value.revision ||
          resolvedArtifact.candidate.sha256 !== value.sha256 ||
          resolvedArtifact.candidate.sizeBytes !== value.sizeBytes
        ) {
          throw new Error("The Hugging Face repository changed since inspection. Inspect the artifact again before downloading.");
        }
        const descriptor = resolvedArtifact.descriptor;
        const jobId = randomUUID();
        const stateDirectory = join(opencodeConfigDirectory(), "state", "model-installs");
        const modelDirectory = resolve(process.env.WICKED_MODEL_DIR?.trim() || join(opencodeConfigDirectory(), "models"));
        let record = createInstallRecord({ jobId, descriptor });
        await saveInstallRecord(stateDirectory, record);
        record = transitionInstall(record, "downloading");
        await saveInstallRecord(stateDirectory, record);
        let lastProgress = -1;
        let pendingProgress = Promise.resolve();
        try {
          const downloaded = await downloadModelArtifact({
            storageDirectory: modelDirectory,
            descriptor,
            signal: context.signal,
            extension: "gguf",
            onProgress: (progress) => {
              const percent = progress.progress ?? Math.floor(progress.bytesReceived / (1024 * 1024));
              if (percent === lastProgress) return;
              lastProgress = percent;
              pendingProgress = pendingProgress.then(async () => {
                record = {
                  ...record,
                  bytesReceived: progress.bytesReceived,
                  ...(progress.expectedBytes !== undefined ? { expectedBytes: progress.expectedBytes } : {}),
                  progress: progress.progress,
                  updatedAt: Date.now(),
                };
                await saveInstallRecord(stateDirectory, record);
                publishModelDownloadProgress({
                  jobId,
                  modelId: descriptor.modelId,
                  status: "downloading",
                  bytesReceived: progress.bytesReceived,
                  ...(progress.expectedBytes !== undefined ? { expectedBytes: progress.expectedBytes } : {}),
                  progress: progress.progress,
                });
              }).catch((error) => {
                console.warn("[wicked.agent-router] Could not persist model download progress:", error);
              });
            },
          });
          await pendingProgress;
          record = transitionInstall(record, "verifying", { bytesReceived: downloaded.bytesReceived });
          await saveInstallRecord(stateDirectory, record);
          publishModelDownloadProgress({
            jobId, modelId: descriptor.modelId, status: "verifying",
            bytesReceived: downloaded.bytesReceived, expectedBytes: descriptor.expectedBytes, progress: 100,
          });
          record = transitionInstall(record, "installed", { bytesReceived: downloaded.bytesReceived });
          await saveInstallRecord(stateDirectory, record);
          publishModelDownloadProgress({
            jobId, modelId: descriptor.modelId, status: "installed",
            bytesReceived: downloaded.bytesReceived, expectedBytes: descriptor.expectedBytes, progress: 100,
          });
          return {
            jobId,
            modelId: descriptor.modelId,
            filename: resolvedArtifact.candidate.filename,
            bytesReceived: downloaded.bytesReceived,
            sha256: downloaded.sha256,
            path: downloaded.path,
          };
        } catch (error) {
          await pendingProgress;
          if (!isTerminalInstallStatus(record.status)) {
            const cancelled = context.signal.aborted || (error instanceof Error && error.name === "AbortError");
            const detail = error instanceof Error ? error.message : "Model download failed.";
            record = transitionInstall(record, cancelled ? "cancelled" : "failed", {
              error: cancelled ? undefined : detail,
            });
            await saveInstallRecord(stateDirectory, record);
            publishModelDownloadProgress({
              jobId,
              modelId: descriptor.modelId,
              status: cancelled ? "cancelled" : "failed",
              bytesReceived: record.bytesReceived,
              ...(record.expectedBytes !== undefined ? { expectedBytes: record.expectedBytes } : {}),
              progress: record.progress,
            });
          }
          throw error;
        }
      },
      getRobloxStudioMcp: async () => ({ enabled: await ctx.storage.get(ROBLOX_MCP_STORAGE_KEY) === true }),
      setRobloxStudioMcp: async (input: unknown) => configureRobloxStudioMcp((input as { enabled: boolean }).enabled),
      getGitHubMcp: async () => ({
        enabled: await ctx.storage.get(GITHUB_MCP_STORAGE_KEY) === true,
        serverUrl: GITHUB_MCP_SERVER_URL,
      }),
      getMcpServerStatuses: async () => ({
        servers: (await ctx.mcp.list()).data.map((server) => ({
          name: server.name,
          status: server.status.status,
          ...(server.title ? { title: server.title } : {}),
          ...("error" in server.status && server.status.error ? { error: server.status.error.slice(0, 500) } : {}),
        })),
      }),
      setGitHubMcp: async (input: unknown) => configureGitHubMcp((input as { enabled: boolean }).enabled),
      getElevenLabsMcp: async () => ({
        enabled: await ctx.storage.get(ELEVENLABS_MCP_STORAGE_KEY) === true,
        serverUrl: ELEVENLABS_MCP_SERVER_URL,
      }),
      setElevenLabsMcp: async (input: unknown) => configureElevenLabsMcp((input as { enabled: boolean }).enabled),
      getComfyUiInstalledExtensions: async () => {
        try {
          const payload = await createComfyUiClient().getInstalledCustomNodes();
          const installed = parseComfyUiManagerInstalledCatalog(payload);
          return {
            available: true,
            complete: false,
            message: "Loaded the local ComfyUI-Manager installed-package inventory. Manager metadata does not prove that every custom node installed outside Manager is represented, so missing entries remain unknown.",
            installed,
          };
        } catch (error) {
          return {
            available: false,
            complete: false,
            message: error instanceof Error
              ? "ComfyUI-Manager installed inventory is unavailable: " + error.message
              : "ComfyUI-Manager installed inventory is unavailable. Confirm Manager is installed and /customnode/installed is supported.",
            installed: [],
          };
        }
      },
      getComfyUiCatalog: async () => {
        const hardware = await probeHardware();
        const hardwareReport = {
          snapshot: hardware.snapshot,
          backendCandidates: hardware.backendCandidates,
          diagnostics: hardware.diagnostics,
        };
        try {
          const payload = await createComfyUiClient().getNodeCatalog();
          const catalog = parseComfyUiModelCatalog(payload);
          return { available: true, message: "Read model choices from local ComfyUI metadata. No models were downloaded or changed.", ...catalog, hardware: hardwareReport };
        } catch {
          return { available: false, message: "Could not read the local ComfyUI model catalog. Hardware diagnostics are still available.", nodeTypes: [], nodeTypeCount: 0, truncated: false, warnings: [], selectors: [], hardware: hardwareReport };
        }
      },
      inspectComfyUiWorkflow: async (input: unknown) => {
        const source = (input as { source: string }).source;
        const workflow = parseComfyUiWorkflow(source);
        try {
          const catalogPayload = await createComfyUiClient().getNodeCatalog();
          const report = inspectComfyUiWorkflow(workflow, catalogPayload as Record<string, unknown>);
          const modelCatalog = parseComfyUiModelCatalog(catalogPayload);
          const readiness = inspectComfyUiWorkflowReadiness(workflow, catalogPayload as Record<string, unknown>, modelCatalog.selectors);
          return { ...report, readiness, available: true, message: "Workflow parsed and checked against the live local ComfyUI node and model catalogs." };
        } catch {
          const report = inspectComfyUiWorkflow(workflow);
          const readiness = inspectComfyUiWorkflowReadiness(workflow, undefined, undefined, true);
          return {
            ...report, canSubmit: false, readiness, available: false,
            message: "Workflow structure was inspected, but the ComfyUI node catalog could not be read. This does not mean custom nodes are missing. Check the local server and /object_info endpoint, then retry inspection.",
          };
        }
      },
      submitComfyUiWorkflow: async (input: unknown) => {
        const value = input as { source: string; approved: boolean };
        if (value.approved !== true) throw new Error("Workflow submission requires explicit approval.");
        const workflow = parseComfyUiWorkflow(value.source);
        const client = createComfyUiClient();
        const catalogPayload = await client.getNodeCatalog();
        const report = inspectComfyUiWorkflow(workflow, catalogPayload as Record<string, unknown>);
        const modelCatalog = parseComfyUiModelCatalog(catalogPayload);
        const readiness = inspectComfyUiWorkflowReadiness(workflow, catalogPayload as Record<string, unknown>, modelCatalog.selectors);
        if (!readiness.readyToSubmit) throw new Error("ComfyUI workflow preflight blocked submission: " + readiness.blockers.join(" "));
        const result = await client.submitWorkflow({ approved: true, workflow });
        if (!result || typeof result !== "object" || typeof (result as { prompt_id?: unknown }).prompt_id !== "string") {
          throw new Error("ComfyUI did not return a valid prompt ID; check its queue before retrying.");
        }
        return { submitted: true, promptId: (result as { prompt_id: string }).prompt_id };
      },
      getComfyUiStatus: async () => {
        const stored = await ctx.storage.get(GENERATION_HISTORY_STORAGE_KEY);
        let generationHistory = createGenerationHistory();
        if (Array.isArray(stored)) {
          try {
            generationHistory = createGenerationHistory(stored as GenerationRecord[]);
          } catch {
            // Corrupt or stale history must never make ComfyUI status unavailable.
            generationHistory = createGenerationHistory();
          }
        }
        const toStatusJob = (record: GenerationRecord) => ({
          promptId: record.id.replace(/^comfyui-/, ""),
          state: record.state === "queued" ? "pending" as const : record.state === "cancelled" ? "unknown" as const : record.state,
          kind: record.kind,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          ...(record.error ? { error: record.error } : {}),
          outputs: record.artifacts.slice(0, 12).map((asset) => ({
            filename: asset.label,
            mediaKind: asset.kind === "gif" ? "animated" as const : asset.kind,
            viewPath: asset.uri,
          })),
        });
        try {
          const client = createComfyUiClient();
          const [queuePayload, historyPayload] = await Promise.all([client.getQueue(), client.getRecentHistory(12)]);
          const queue = parseComfyUiQueue(queuePayload);
          const history = parseComfyUiHistory(historyPayload);
          const seen = new Set<string>();
          const observed = [...queue.running, ...queue.pending, ...history.jobs].filter((job) => {
            if (seen.has(job.promptId)) return false;
            seen.add(job.promptId);
            return true;
          });
          const observedAt = Date.now();
          for (const job of observed) {
            const record = generationRecordFromComfyUiJob(job, observedAt);
            if (record) generationHistory.save(record);
          }
          await ctx.storage.set(GENERATION_HISTORY_STORAGE_KEY, generationHistory.list({ limit: 500 }).map((record) => JSON.parse(JSON.stringify(record))));
          const liveJobs = observed.slice(0, 20).map((job) => {
            const saved = generationHistory.get("comfyui-" + job.promptId);
            return saved ? toStatusJob(saved) : {
              promptId: job.promptId,
              state: job.state,
              outputs: job.outputs.slice(0, 12).map((asset) => ({ filename: asset.filename, mediaKind: asset.mediaKind, viewPath: asset.viewPath })),
            };
          });
          const seenJobIds = new Set<string>();
          const jobs = [...liveJobs, ...generationHistory.list({ limit: 100 }).map(toStatusJob)]
            .filter((job) => {
              if (seenJobIds.has(job.promptId)) return false;
              seenJobIds.add(job.promptId);
              return true;
            })
            .slice(0, 100);
          return { available: true, message: "Connected to local ComfyUI.", running: queue.running.length, pending: queue.pending.length, jobs };
        } catch {
          return {
            available: false,
            message: "ComfyUI is not reachable at http://127.0.0.1:8188. Showing previously observed generations.",
            running: 0,
            pending: 0,
            jobs: generationHistory.list({ limit: 100 }).map(toStatusJob),
          };
        }
      },
      getBinaryScannerStatus: async () => ({ scanners: detectBinaryScannerExecutables() }),
      resolveBinaryScanProfile: async (input: unknown) => resolveBinaryScanProfile((input as { profile: BinaryScanProfileId }).profile),
      importBinaryScannerJson: async (input: unknown) => importBinaryScannerJson((input as { scanner: "yara-x" | "capa" | "detect-it-easy" | "binwalk" }).scanner, (input as { source: string }).source),
      correlateBinaryScannerEvidence: async (input: unknown) => {
        const value = input as { findings?: unknown };
        if (!Array.isArray(value?.findings) || value.findings.length > 400) throw new Error("Provide at most 400 normalized scanner findings.");
        return { groups: correlateBinaryScannerEvidence(value.findings as Parameters<typeof correlateBinaryScannerEvidence>[0]) };
      },
      listBinaryAuditCases: async () => ({ cases: await createBinaryAuditCaseLibrary(ctx.storage).list() }),
      saveBinaryAuditCase: async (input: unknown) => {
        const value = input as Parameters<ReturnType<typeof createBinaryAuditCaseLibrary>["save"]>[0];
        return { auditCase: await createBinaryAuditCaseLibrary(ctx.storage).save(value) };
      },
      removeBinaryAuditCase: async (input: unknown) => {
        const value = input as { id: string };
        return { cases: await createBinaryAuditCaseLibrary(ctx.storage).remove(value.id) };
      },
      exportBinaryAuditCase: async (input: unknown) => {
        const value = input as { id: string };
        return { source: await createBinaryAuditCaseLibrary(ctx.storage).exportCase(value.id) };
      },
      importBinaryAuditCase: async (input: unknown) => {
        const value = input as { source: string };
        return { auditCase: await createBinaryAuditCaseLibrary(ctx.storage).importCase(value.source) };
      },
      exportBinaryAuditArchive: async (input: unknown) => {
        const value = input as { ids?: string[] };
        return { source: await createBinaryAuditCaseLibrary(ctx.storage).exportArchive(value.ids) };
      },
      importBinaryAuditArchive: async (input: unknown) => {
        const value = input as { source: string };
        return { auditCases: await createBinaryAuditCaseLibrary(ctx.storage).importArchive(value.source) };
      },
      createBinaryAuditPlan: async (input: unknown) => createBinaryAuditPlan(input as Parameters<typeof createBinaryAuditPlan>[0]),
      createBinaryAuditAgentBrief: async (input: unknown) => createBinaryAuditAgentBrief(input as Parameters<typeof createBinaryAuditAgentBrief>[0]),
      queueBinaryAuditAgentBrief: async (input: unknown) => {
        queuedBinaryAuditBrief = createBinaryAuditAgentBrief(input as Parameters<typeof createBinaryAuditAgentBrief>[0]);
        return { queued: true };
      },
      createBinaryAuditReport: async (input: unknown) => createBinaryAuditReport(input as Parameters<typeof createBinaryAuditReport>[0]),
      parseBinaryAuditAgentResult: async (input: unknown) => parseBinaryAuditAgentResult((input as { source: string }).source, (input as { plan: Parameters<typeof parseBinaryAuditAgentResult>[1] }).plan),
      setKlipyAppKey: async (input: unknown) => {
        const appKey = (input as { appKey: string }).appKey.trim();
        if (appKey.length > 256 || /[/?#]/.test(appKey)) throw new Error("KLIPY app key is invalid.");
        if (appKey) await ctx.storage.set(KLIPY_APP_KEY_STORAGE, appKey);
        else await ctx.storage.remove(KLIPY_APP_KEY_STORAGE);
        return { configured: !!appKey };
      },
      getKlipyAppKeyStatus: async () => ({ configured: !!(await ctx.storage.get(KLIPY_APP_KEY_STORAGE)) }),
      listKlipyFavorites: async () => ({ items: await createKlipyFavoritesLibrary(ctx.storage).list() }),
      saveKlipyFavorite: async (input: unknown) => {
        const value = input as { item: import("../../runtime/klipy").KlipyMediaItem };
        return { items: await createKlipyFavoritesLibrary(ctx.storage).save(value.item) };
      },
      removeKlipyFavorite: async (input: unknown) => {
        const value = input as { id: string };
        return { items: await createKlipyFavoritesLibrary(ctx.storage).remove(value.id) };
      },
      searchKlipyMedia: async (input: unknown, context: { signal: AbortSignal }) => {
        const value = input as { query: string; kind?: "gifs" | "stickers" | "memes" | "clips"; page?: number; perPage?: number; customerId?: string; locale?: string };
        const appKey = await ctx.storage.get(KLIPY_APP_KEY_STORAGE) as string | undefined;
        if (!appKey) throw new Error("Configure a KLIPY app key before searching.");
        return { items: await searchKlipyMedia({ appKey, query: value.query, kind: value.kind, page: value.page, perPage: value.perPage, customerId: value.customerId, locale: value.locale, signal: context.signal }) };
      },
      setVirusTotalApiKey: async (input: unknown) => {
        const apiKey = (input as { apiKey: string }).apiKey.trim();
        if (apiKey.length > 512) throw new Error("VirusTotal API key is too long.");
        if (apiKey) await ctx.storage.set(VIRUSTOTAL_API_KEY_STORAGE, apiKey);
        else await ctx.storage.remove(VIRUSTOTAL_API_KEY_STORAGE);
        return { configured: !!apiKey };
      },
      getVirusTotalApiKeyStatus: async () => ({ configured: !!(await ctx.storage.get(VIRUSTOTAL_API_KEY_STORAGE)) }),
      setMalwareBazaarApiKey: async (input: unknown) => {
        const apiKey = (input as { apiKey: string }).apiKey.trim();
        if (apiKey.length > 512) throw new Error("MalwareBazaar Auth-Key is too long.");
        if (apiKey) await ctx.storage.set(MALWAREBAZAAR_API_KEY_STORAGE, apiKey);
        else await ctx.storage.remove(MALWAREBAZAAR_API_KEY_STORAGE);
        return { configured: !!apiKey };
      },
      getMalwareBazaarApiKeyStatus: async () => ({ configured: !!(await ctx.storage.get(MALWAREBAZAAR_API_KEY_STORAGE)) }),
      lookupNvdCve: async (input: unknown, context: { signal: AbortSignal }) => {
        const value = input as { cveId: string };
        return lookupNvdCve(value.cveId, { signal: context.signal });
      },
      lookupThreatIntel: async (input: unknown, context: { signal: AbortSignal }) => {
        const value = input as { provider: "virustotal" | "malwarebazaar"; hash: string };
        const apiKey = value.provider === "virustotal" ? await ctx.storage.get(VIRUSTOTAL_API_KEY_STORAGE) as string | undefined : await ctx.storage.get(MALWAREBAZAAR_API_KEY_STORAGE) as string | undefined;
        return lookupThreatIntel({ provider: value.provider, hash: value.hash, apiKey, signal: context.signal });
      },
      getGhidraMcp: async () => {
        const saved = await ctx.storage.get(GHIDRA_MCP_STORAGE_KEY) as { enabled?: boolean; port?: number } | undefined;
        return { enabled: saved?.enabled === true, port: saved?.port ?? 8081 };
      },
      setGhidraMcp: async (input: unknown) => {
        const value = input as { enabled: boolean; port: number };
        return configureGhidraMcp(value.enabled, value.port);
      },
      getIdaProMcp: async () => {
        const saved = await ctx.storage.get(IDA_MCP_STORAGE_KEY) as { enabled?: boolean; port?: number; endpointPath?: "/mcp" | "/sse" } | undefined;
        return { enabled: saved?.enabled === true, port: saved?.port ?? 13337, endpointPath: saved?.endpointPath === "/sse" ? "/sse" : "/mcp" };
      },
      setIdaProMcp: async (input: unknown) => {
        const value = input as { enabled: boolean; port: number; endpointPath?: "/mcp" | "/sse" };
        return configureIdaMcp(value.enabled, value.port, value.endpointPath ?? "/mcp");
      },
      getUnrealMcp: async () => {
        const saved = await ctx.storage.get(UNREAL_MCP_STORAGE_KEY) as { enabled?: boolean; port?: number } | undefined;
        return { enabled: saved?.enabled === true, port: saved?.port ?? 8000 };
      },
      setUnrealMcp: async (input: unknown) => {
        const value = input as { enabled: boolean; port: number };
        return configureUnrealMcp(value.enabled, value.port);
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

    publishModelDownloadProgress = (progress) => {
      void registration.events.emit("modelDownloadProgress", progress).catch(() => {
        // A disconnected GUI must not corrupt or interrupt a verified model download.
      });
    };


    const operatorToolRegistration = await ctx.tool.transform((editor) => {
      editor.add({
        name: "wicked_operator",
        description: "Run a local developer tool through Wicked Operator. Guarded mode uses the reviewed executable list; Developer mode does not reject an unlisted non-shell executable solely because it is unlisted. OpenCode's native permission flow still governs execution. This tool evaluates structured execution details only; it does not inspect or classify the user's natural-language prompt. Workspace scope is the default; unrestricted scope must be explicitly requested. Shell wrappers, inline code, credential arguments, privileged system control, and destructive operations remain blocked by the current Operator policy.",
        input: Schema.Struct({
          executable: Schema.String,
          args: Schema.Array(Schema.String),
          cwd: Schema.optional(Schema.String),
          purpose: Schema.String,
          workspaceScope: Schema.optional(Schema.Literals(["workspace", "unrestricted"])),
        }),
        execute: async (input, call) => {
          const root = await realpath(ctx.location.directory);
          const cwd = await realpath(resolve(root, input.cwd ?? "."));
          const request: CommandRequest = {
            executable: input.executable,
            args: [...input.args],
            cwd,
            workspaceRoot: root,
            workspaceScope: input.workspaceScope ?? "workspace",
            purpose: input.purpose,
            policyMode: (await ctx.storage.get(OPERATOR_POLICY_MODE_KEY)) === "flexible" ? "flexible" : "guarded",
            autonomy: (["paranoid", "cautious", "balanced", "autonomous"].includes(String(await ctx.storage.get(OPERATOR_AUTONOMY_KEY)))
              ? await ctx.storage.get(OPERATOR_AUTONOMY_KEY) : "balanced") as OperatorAutonomyLevel,
          };
          const decision = evaluateCommand(request);
          if (!decision.allowed || decision.approval === "blocked") {
            return { content: "Wicked Operator blocked this command: " + decision.reason };
          }
          const quote = (value: string) => process.platform === "win32"
            ? "'" + value.replace(/'/g, "''") + "'"
            : "'" + value.replace(/'/g, "'\\''") + "'";
          const invocation = [input.executable, ...input.args].map(quote).join(" ");
          const command = process.platform === "win32"
            ? "Set-Location -LiteralPath " + quote(cwd) + "; & " + invocation
            : "cd -- " + quote(cwd) + " && " + invocation;
          try {
            const result = await Effect.runPromise(call.tool.call("bash", { command }), { signal: call.signal });
            const content = typeof result.content === "string"
              ? result.content
              : Array.isArray(result.content)
                ? result.content.map((item: { type?: string; text?: string }) => item.type === "text" ? item.text ?? "" : "[attached file output]").join("\\n")
                : "";
            return {
              content: [
                "Wicked Operator risk: " + decision.risk,
                "Purpose: " + input.purpose,
                decision.approval === "per-command" ? "OpenCode's native shell permission flow was used for this command." : "",
                content,
              ].filter(Boolean).join("\n"),
              ...(result.metadata ? { metadata: result.metadata } : {}),
            };
          } catch (error) {
            const message = error instanceof Error ? error.message : "Command failed.";
            return { content: "Wicked Operator command failed: " + message };
          }
        },
      });
      editor.add({
        name: "wicked_smart_cut_detect",
        description: "Analyze local media with FFmpeg silencedetect and return Smart Cut keep-segments. If durationSeconds is omitted, first inspect the media with FFprobe. Both local commands use Wicked Operator policy and OpenCode's native command approval. Never edits the source file.",
        input: Schema.Struct({
          inputPath: Schema.String,
          durationSeconds: Schema.optional(Schema.Number),
          noiseDb: Schema.optional(Schema.Number),
          minimumSilenceSeconds: Schema.optional(Schema.Number),
          leadingPaddingSeconds: Schema.optional(Schema.Number),
          trailingPaddingSeconds: Schema.optional(Schema.Number),
          minimumClipSeconds: Schema.optional(Schema.Number),
          minimumGapSeconds: Schema.optional(Schema.Number),
        }),
        execute: async (input, call) => {
          try {
            const root = await realpath(ctx.location.directory);
            const mediaPath = await realpath(resolve(root, input.inputPath));
            const quote = (value: string) => process.platform === "win32"
              ? "'" + value.replace(/'/g, "''") + "'"
              : "'" + value.replace(/'/g, "'\\''") + "'";
            const runApproved = async (executable: string, args: string[], purpose: string) => {
              const request: CommandRequest = {
                executable,
                args,
                cwd: root,
                workspaceRoot: root,
                workspaceScope: "workspace",
                purpose,
                policyMode: (await ctx.storage.get(OPERATOR_POLICY_MODE_KEY)) === "flexible" ? "flexible" : "guarded",
                autonomy: "paranoid",
              };
              const decision = evaluateCommand(request);
              if (!decision.allowed || decision.approval === "blocked") throw new Error("Wicked Operator blocked " + executable + ": " + decision.reason);
              const invocation = [executable, ...args].map(quote).join(" ");
              const command = process.platform === "win32"
                ? "Set-Location -LiteralPath " + quote(root) + "; & " + invocation
                : "cd -- " + quote(root) + " && " + invocation;
              return await Effect.runPromise(call.tool.call("bash", { command }), { signal: call.signal });
            };
            let durationSeconds = input.durationSeconds;
            let probeMetadata: unknown;
            if (durationSeconds === undefined) {
              const probe = createMediaQualityCheckPlan(mediaPath);
              const probeResult = await runApproved(probe.executable, probe.args, "Read media metadata and determine duration for Smart Cut; no media changes.");
              const probeOutput = typeof probeResult.content === "string"
                ? probeResult.content
                : Array.isArray(probeResult.content)
                  ? probeResult.content.map((item: { type?: string; text?: string }) => item.type === "text" ? item.text ?? "" : "").join("\n")
                  : "";
              const report = parseMediaQualityReport(probeOutput);
              if (report.durationSeconds === null || report.durationSeconds <= 0) {
                throw new Error("FFprobe did not return a valid positive media duration.");
              }
              durationSeconds = report.durationSeconds;
              probeMetadata = probeResult.metadata;
            }
            if (typeof durationSeconds !== "number" || !Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 24 * 60 * 60) {
              throw new Error("Media duration must be positive and no longer than 24 hours.");
            }
            const args = createSmartCutAnalysisPlan(mediaPath, {
              noiseThresholdDb: input.noiseDb,
              minimumSilenceSeconds: input.minimumSilenceSeconds,
            }).args;
            const result = await runApproved("ffmpeg", args, "Analyze media audio for Smart Cut silence intervals; source media remains unchanged.");
            const log = typeof result.content === "string"
              ? result.content
              : Array.isArray(result.content)
                ? result.content.map((item: { type?: string; text?: string }) => item.type === "text" ? item.text ?? "" : "").join("\n")
                : "";
            const silence = parseSilenceDetectionLog(log, durationSeconds);
            const segments = createSmartCutSegments(durationSeconds, silence, {
              leadingPaddingSeconds: input.leadingPaddingSeconds,
              trailingPaddingSeconds: input.trailingPaddingSeconds,
              minimumClipSeconds: input.minimumClipSeconds,
              minimumGapSeconds: input.minimumGapSeconds,
            });
            return {
              content: JSON.stringify({
                status: "complete",
                durationSeconds,
                durationSource: input.durationSeconds === undefined ? "ffprobe" : "provided",
                sourceModified: false,
                noiseDb: input.noiseDb ?? -35,
                minimumSilenceSeconds: input.minimumSilenceSeconds ?? 0.35,
                silenceIntervals: silence,
                keepSegments: segments,
                totalKeptSeconds: Number(segments.reduce((sum, segment) => sum + segment.durationSeconds, 0).toFixed(3)),
                note: "Review the suggested segments before applying them to a timeline.",
              }, null, 2),
              ...(result.metadata ? { metadata: result.metadata } : {}),
              ...(probeMetadata ? { probeMetadata } : {}),
            };
          } catch (error) {
            const message = error instanceof Error ? error.message : "Smart Cut analysis failed.";
            return { content: "Smart Cut analysis failed: " + message };
          }
        },
      });
      editor.add({
        name: "wicked_smart_cut_transcribe",
        description: "Transcribe workspace media locally with Faster-Whisper and return word-level timestamps for Smart Cut. Requires uv; uv provisions the Python environment and faster-whisper package, and the selected model may download on first use. Uses Wicked Operator policy and OpenCode native command approval. Audio is processed locally; nothing is uploaded by this tool.",
        input: Schema.Struct({
          inputPath: Schema.String,
          model: Schema.optional(Schema.Literals(["tiny", "base", "small", "medium", "large-v3", "distil-large-v3"])),
          language: Schema.optional(Schema.String),
          computeType: Schema.optional(Schema.Literals(["int8", "float16", "int8_float16", "float32"])),
          device: Schema.optional(Schema.Literals(["auto", "cpu", "cuda"])),
        }),
        execute: async (input, call) => {
          try {
            const root = await realpath(ctx.location.directory);
            const mediaPath = await realpath(resolve(root, input.inputPath));
            const relativePath = relative(root, mediaPath);
            if (!relativePath || relativePath === "." || relativePath.startsWith("..") || isAbsolute(relativePath)) {
              throw new Error("Input media must be a file inside the current workspace.");
            }
            const command = createFasterWhisperCommand(mediaPath, {
              model: input.model,
              language: input.language,
              computeType: input.computeType,
              device: input.device,
            });
            const request: CommandRequest = {
              executable: command.executable,
              args: command.args,
              cwd: root,
              workspaceRoot: root,
              workspaceScope: "workspace",
              purpose: "Run local Faster-Whisper transcription with word timestamps for Smart Cut; read media only.",
              policyMode: (await ctx.storage.get(OPERATOR_POLICY_MODE_KEY)) === "flexible" ? "flexible" : "guarded",
              autonomy: "paranoid",
            };
            const decision = evaluateCommand(request);
            if (!decision.allowed || decision.approval === "blocked") {
              throw new Error("Wicked Operator blocked local transcription: " + decision.reason);
            }
            const quote = (value: string) => process.platform === "win32"
              ? "'" + value.replace(/'/g, "''") + "'"
              : "'" + value.replace(/'/g, "'\\''") + "'";
            const invocation = [command.executable, ...command.args].map(quote).join(" ");
            const shellCommand = process.platform === "win32"
              ? "Set-Location -LiteralPath " + quote(root) + "; & " + invocation
              : "cd -- " + quote(root) + " && " + invocation;
            const result = await Effect.runPromise(call.tool.call("bash", { command: shellCommand }), { signal: call.signal });
            const output = typeof result.content === "string"
              ? result.content
              : Array.isArray(result.content)
                ? result.content.map((item: { type?: string; text?: string }) => item.type === "text" ? item.text ?? "" : "").join("\n")
                : "";
            const marker = "WICKED_TRANSCRIPT_JSON:";
            const markerIndex = output.lastIndexOf(marker);
            if (markerIndex < 0) throw new Error("Faster-Whisper returned no transcript marker. Confirm faster-whisper is installed and the model can load.");
            const parsed = JSON.parse(output.slice(markerIndex + marker.length).trim()) as { language?: string; words?: unknown };
            const words = parseWhisperWordTimestamps(parsed);
            if (words.length === 0) throw new Error("Faster-Whisper returned no word timestamps. Check the media audio and retry.");
            return {
              content: JSON.stringify({
                status: "complete",
                provider: "faster-whisper",
                execution: "local",
                language: parsed.language ?? input.language ?? "auto",
                wordCount: words.length,
                transcript: { words: words.map((word) => ({ word: word.text, start: word.startSeconds, end: word.endSeconds })) },
                note: "Pass transcript.words to the Smart Cut filler-word planner and review all proposed cuts before applying.",
              }, null, 2),
              ...(result.metadata ? { metadata: result.metadata } : {}),
            };
          } catch (error) {
            const message = error instanceof Error ? error.message : "Local transcription failed.";
            return { content: "Local Faster-Whisper transcription failed: " + message };
          }
        },
      });
      editor.add({
        name: "wicked_binary_scan",
        description: "Run one installed local static-analysis scanner against a file inside the current workspace. YARA-X requires an explicit workspace rules file. Uses Wicked Operator policy and native command approval; commands are invoked without shell interpolation, no extraction or remediation is performed, and output is capped.",
        input: Schema.Struct({
          scanner: Schema.Literals(["yara-x", "capa", "detect-it-easy", "binwalk"]),
          inputPath: Schema.String,
          rulesPath: Schema.optional(Schema.String),
        }),
        execute: async (input, call) => {
          try {
            const root = await realpath(ctx.location.directory);
            const resolveWorkspaceFile = async (value: string, label: string) => {
              if (!value.trim() || isAbsolute(value)) throw new Error(label + " must be a relative path inside the workspace.");
              const resolved = await realpath(resolve(root, value));
              const rel = relative(root, resolved);
              if (!rel || rel === "." || rel.startsWith("..") || isAbsolute(rel)) {
                throw new Error(label + " must resolve to a file inside the current workspace.");
              }
              const metadata = await stat(resolved);
              if (!metadata.isFile()) throw new Error(label + " must be a regular file.");
              return resolved;
            };
            const targetPath = await resolveWorkspaceFile(input.inputPath, "Input file");
            const rulesPath = input.rulesPath ? await resolveWorkspaceFile(input.rulesPath, "YARA-X rules file") : undefined;
            const command = createBinaryScannerCommand(input.scanner, targetPath, { rulesPath });
            const request: CommandRequest = {
              executable: command.executable,
              args: command.args,
              cwd: root,
              workspaceRoot: root,
              workspaceScope: "workspace",
              purpose: command.purpose,
              policyMode: (await ctx.storage.get(OPERATOR_POLICY_MODE_KEY)) === "flexible" ? "flexible" : "guarded",
              autonomy: "paranoid",
            };
            const decision = evaluateCommand(request);
            if (!decision.allowed || decision.approval === "blocked") {
              throw new Error("Wicked Operator blocked " + command.executable + ": " + decision.reason);
            }
            const quote = (value: string) => process.platform === "win32"
              ? "'" + value.replace(/'/g, "''") + "'"
              : "'" + value.replace(/'/g, "'\\''") + "'";
            const invocation = [command.executable, ...command.args].map(quote).join(" ");
            const shellCommand = process.platform === "win32"
              ? "Set-Location -LiteralPath " + quote(root) + "; & " + invocation
              : "cd -- " + quote(root) + " && " + invocation;
            const result = await Effect.runPromise(call.tool.call("bash", { command: shellCommand }), { signal: call.signal });
            const rawOutput = typeof result.content === "string"
              ? result.content
              : Array.isArray(result.content)
                ? result.content.map((item: { type?: string; text?: string }) => item.type === "text" ? item.text ?? "" : "[non-text scanner output omitted]").join("\n")
                : "";
            const bounded = boundBinaryScannerOutput(rawOutput);
            let normalized: ReturnType<typeof importBinaryScannerJson> | undefined;
            let normalizationWarning: string | undefined;
            if (!bounded.truncated && bounded.output.trim()) {
              try {
                normalized = importBinaryScannerJson(input.scanner, bounded.output);
              } catch (error) {
                normalizationWarning = error instanceof Error
                  ? "Output was retained verbatim because normalization could not recognize this scanner version's output: " + error.message
                  : "Output was retained verbatim because its format could not be normalized.";
              }
            } else if (bounded.truncated) {
              normalizationWarning = "Output was truncated at the configured limit; normalized findings were not generated to avoid presenting a partial result as complete.";
            } else {
              normalizationWarning = "The scanner returned no text output. Check its exit status and local CLI configuration.";
            }
            return {
              content: JSON.stringify({
                status: "complete",
                scanner: input.scanner,
                target: relative(root, targetPath),
                outputFormat: command.outputFormat,
                output: bounded.output,
                truncated: bounded.truncated,
                ...(normalized ? {
                  normalizedFindings: normalized.findings,
                  normalizationWarnings: normalized.warnings,
                  normalizedFindingCount: normalized.findings.length,
                  evidenceGroups: correlateBinaryScannerEvidence(scannerEvidenceFromFindings(normalized.findings)),
                } : { normalizationWarning }),
                analystReviewRequired: true,
                note: "Normalized items are conservative review leads only. A zero-match result is not proof of safety. Review raw output, scanner version, rule provenance, addresses, and supporting disassembly before assigning severity or confirming any finding. No files were extracted or modified by Wicked Code.",
              }, null, 2),
              ...(result.metadata ? { metadata: result.metadata } : {}),
            };
          } catch (error) {
            const message = error instanceof Error ? error.message : "Binary scan failed.";
            return { content: "Local binary scan failed: " + message };
          }
        },
      });
      editor.add({
        name: "wicked_media_plan",
        description: "Create a validated local FFmpeg render plan for an animated GIF or a 9:16 YouTube Shorts/TikTok export. This tool only prepares argv steps; execute each step separately through wicked_operator so OpenCode can request approval. It never uploads or publishes.",
        input: Schema.Struct({
          action: Schema.Literals(["gif", "short-form", "clip-batch"]),
          clips: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, startSeconds: Schema.Number, durationSeconds: Schema.Number, output: Schema.String }))),
          input: Schema.String,
          output: Schema.String,
          palettePath: Schema.optional(Schema.String),
          platform: Schema.optional(Schema.Literals(["youtube-shorts", "tiktok"])),
          startSeconds: Schema.optional(Schema.Number),
          durationSeconds: Schema.Number,
          width: Schema.optional(Schema.Number),
          fps: Schema.optional(Schema.Number),
          subtitles: Schema.optional(Schema.String),
          burnSubtitles: Schema.optional(Schema.Boolean),
          normalizeAudio: Schema.optional(Schema.Boolean),
        }),
        execute: async (input) => {
          try {
            const steps = input.action === "clip-batch"
              ? input.platform && input.clips
                ? createClipBatchPlan(input.input, input.clips, input.platform)
                : (() => { throw new Error("Clip batches require a platform and a list of clip IDs, timestamps, durations, and output paths."); })()
              : input.action === "gif"
              ? input.palettePath
                ? createGifPlan(input.input, input.output, input.palettePath, {
                    startSeconds: input.startSeconds,
                    durationSeconds: input.durationSeconds,
                    width: input.width,
                    fps: input.fps,
                  })
                : (() => { throw new Error("GIF planning requires a separate palettePath output."); })()
              : input.platform
                ? createShortFormPlan({
                    platform: input.platform,
                    input: input.input,
                    output: input.output,
                    startSeconds: input.startSeconds ?? 0,
                    durationSeconds: input.durationSeconds,
                    subtitles: input.subtitles,
                    burnSubtitles: input.burnSubtitles,
                    normalizeAudio: input.normalizeAudio,
                  }).steps
                : (() => { throw new Error("Short-form planning requires platform: youtube-shorts or tiktok."); })();
            return {
              content: JSON.stringify({
                status: "plan-ready",
                note: "Run these steps individually through wicked_operator; review the exact paths and approve any overwrite or processing command.",
                steps: steps.map((step) => ({
                  id: step.id,
                  executable: step.executable,
                  args: step.args,
                  purpose: step.purpose,
                  output: step.output,
                })),
              }),
            };
          } catch (error) {
            return { content: "Wicked media planner: " + (error instanceof Error ? error.message : "Could not create the media plan.") };
          }
        },
      });
      editor.add({
        name: "wicked_media_project_plan",
        description: "Create a staged AI media production workflow combining approved scripts, connected ElevenLabs MCP capabilities, editable audio/visual stems, and local FFmpeg assembly. It does not invent MCP tool names, execute generation, render, upload, or publish. Review and approve each stage.",
        input: Schema.Struct({
          title: Schema.String,
          platform: Schema.Literals(["youtube-shorts", "tiktok"]),
          outputDirectory: Schema.String,
          durationSeconds: Schema.Number,
          script: Schema.optional(Schema.String),
          sourceVideo: Schema.optional(Schema.String),
          voiceoverPath: Schema.optional(Schema.String),
          musicPath: Schema.optional(Schema.String),
          soundEffectPaths: Schema.optional(Schema.Array(Schema.String)),
          visualAssetPaths: Schema.optional(Schema.Array(Schema.String)),
          captionsPath: Schema.optional(Schema.String),
          includeVoiceover: Schema.optional(Schema.Boolean),
          includeCaptions: Schema.optional(Schema.Boolean),
          includeMusic: Schema.optional(Schema.Boolean),
          includeSoundEffects: Schema.optional(Schema.Boolean),
          includeGeneratedVisuals: Schema.optional(Schema.Boolean),
        }),
        execute: async (input) => {
          try {
            const plan = createMediaProjectPlan(input);
            return {
              content: JSON.stringify({
                status: "review-required",
                note: "This is a plan only. Use currently discovered ElevenLabs MCP tools for remote generation, then execute local render commands separately through wicked_operator. No upload or publishing is included.",
                ...plan,
              }),
            };
          } catch (error) {
            return { content: "Wicked media project planner: " + (error instanceof Error ? error.message : "Could not create the project plan.") };
          }
        },
      });
      editor.add({
        name: "wicked_media_timeline_plan",
        description: "Validate and normalize an editable multitrack video, audio, and caption timeline. Returns a sorted timeline model only; does not render, alter assets, or publish.",
        input: Schema.Struct({
          durationSeconds: Schema.Number,
          tracks: Schema.Array(Schema.Struct({
            id: Schema.String,
            kind: Schema.Literals(["video", "audio", "caption"]),
            clips: Schema.Array(Schema.Struct({
              id: Schema.String,
              source: Schema.String,
              startSeconds: Schema.Number,
              sourceOffsetSeconds: Schema.Number,
              durationSeconds: Schema.Number,
              gain: Schema.optional(Schema.Number),
            })),
          })),
        }),
        execute: async (input) => {
          try {
            return { content: JSON.stringify({ status: "timeline-ready", note: "Review clip order, timing, source rights, and audio levels before rendering.", ...createMediaTimeline(input.durationSeconds, input.tracks) }) };
          } catch (error) {
            return { content: "Wicked media timeline: " + (error instanceof Error ? error.message : "Could not validate the timeline.") };
          }
        },
      });
      editor.add({
        name: "wicked_media_quality_check_plan",
        description: "Build a read-only FFprobe metadata inspection command for a rendered media file. It does not modify the file; execute through Wicked Operator after reviewing the path.",
        input: Schema.Struct({ inputPath: Schema.String }),
        execute: async (input) => {
          try {
            return { content: JSON.stringify({ status: "approval-required", ...createMediaQualityCheckPlan(input.inputPath) }) };
          } catch (error) {
            return { content: "Wicked media quality check: " + (error instanceof Error ? error.message : "Could not compile the inspection plan.") };
          }
        },
      });
      editor.add({
        name: "wicked_media_quality_report",
        description: "Parse pasted FFprobe JSON into a structured media quality report. Does not execute processes or access files.",
        input: Schema.Struct({ ffprobeJson: Schema.String }),
        execute: async (input) => {
          try {
            return { content: JSON.stringify({ status: "report-ready", ...parseMediaQualityReport(input.ffprobeJson) }) };
          } catch (error) {
            return { content: "Wicked media quality report: " + (error instanceof Error ? error.message : "Could not parse FFprobe output.") };
          }
        },
      });
      editor.add({
        name: "wicked_media_timeline_export_plan",
        description: "Compile a validated multitrack video/audio timeline into a local FFmpeg argv plan. Returns commands for review and separate approval; it does not execute, overwrite, upload, or publish.",
        input: Schema.Struct({
          durationSeconds: Schema.Number,
          outputPath: Schema.String,
          tracks: Schema.Array(Schema.Struct({
            id: Schema.String,
            kind: Schema.Literals(["video", "audio", "caption"]),
            clips: Schema.Array(Schema.Struct({
              id: Schema.String,
              source: Schema.String,
              startSeconds: Schema.Number,
              sourceOffsetSeconds: Schema.Number,
              durationSeconds: Schema.Number,
              gain: Schema.optional(Schema.Number),
            })),
          })),
        }),
        execute: async (input) => {
          try {
            return { content: JSON.stringify({ status: "approval-required", note: "Review source files, output path, framing, and audio mix before executing this FFmpeg command through Wicked Operator. One full-length SRT caption track is muxed as selectable MP4 subtitles; partial and VTT tracks are rejected.", ...createMediaTimelineRenderPlan(input.durationSeconds, input.tracks, input.outputPath) }) };
          } catch (error) {
            return { content: "Wicked media export planner: " + (error instanceof Error ? error.message : "Could not compile the render plan.") };
          }
        },
      });
    });

    await ctx.session.hook("experimental.model.resolve", async (event) => {
      const customProfile = customAgentRegistry.get(event.agent);
      const assignments = assignmentState.read();
      const configuredModels = await ctx.model.list();
      await refreshQuotaAccountIds(configuredModels.data.map((model) => model.providerID));
      const savedPolicy = await readDispatchPolicy();
      const isModelEligible = createModelDispatchEligibility({
        ...savedPolicy,
        isLocalProvider: (provider) => new Set([
          "ollama", "lmstudio", "lm-studio", "llamacpp", "llama.cpp",
          "wicked-llamacpp", "local", "localai", "vllm", "jan", "gpt4all", "koboldcpp",
        ]).has(provider.toLowerCase()),
        isProviderAvailable: (provider) => {
          try { return providerHealth.get(provider).available; }
          catch { return true; }
        },
        getQuotaAvailability: (reference) => isQuotaAccountIdentityAvailable(quotaAccountIdentityUnavailable, reference.provider)
          ? modelQuotaLedger.get({
              provider: reference.provider,
              accountId: cachedQuotaAccountId(reference.provider),
              modelId: reference.modelId,
            }).status
          : "unknown",
      });
      const shouldCheckCustomModel = customProfile && !customProfile.disabled &&
        customProfile.model && (customProfile.mode === "all" || customProfile.mode === event.kind);
      if (shouldCheckCustomModel) {
        const models = await ctx.model.list();
        const selected = resolveCustomAgentModel(
          customProfile,
          event.kind,
          event.model,
          models as unknown as Array<{ providerID: string; id: string; enabled?: boolean }>,
        );
        if (selected && !isModelEligible({ provider: selected.providerID, modelId: selected.id })) {
          event.model = { ...event.model, ...selected } as typeof event.model;
          return;
        }
      }
      if (event.kind !== "primary" || Object.keys(assignments).length === 0) return;
      const models = await ctx.model.list();
      const routing: OpenCodeAgentRoutingConfig = { ...config, assignments };
      const result = resolveOpenCodeAgentRoute({
        agent: event.agent,
        current: event.model,
        config: routing,
        models: models as unknown as readonly OpenCodeModelRecord[],
        isEligible: isModelEligible,
      });
      if (result.routed && result.model) event.model = result.model as typeof event.model;
    });

    // Observe provider outcomes and numeric usage at the real OpenCode response boundary.
    // Usage inspection reads only a bounded clone and never stores request/response content.
    await ctx.session.hook("http.response", async (event) => {
      try {
        if (event.response.ok) await providerHealth.recordSuccess(event.model.providerID);
        else await providerHealth.recordFailure(event.model.providerID, {
          kind: "http",
          status: event.response.status,
          ...(event.response.headers.get("retry-after") !== null
            ? { retryAfter: event.response.headers.get("retry-after")! } : {}),
        });
      } catch {
        console.warn("[wicked.agent-router] Provider health update could not be persisted.");
      }
      const contentType = event.response.headers.get("content-type")?.toLowerCase() ?? "";
      if (!event.response.ok || (!contentType.includes("json") && !contentType.includes("event-stream"))) return;
      try {
        const usage = await readProviderUsage(event.response.clone());
        if (!usage) return;
        // Resolve the active saved credential at response time so usage totals
        // stay aligned with the same account buckets used by quota eligibility.
        // If identity cannot be verified, omit this usage record rather than
        // misattributing it to the provider-default account.
        const accountId = await resolveVerifiedUsageAccountId(
          event.model.providerID,
          getQuotaAccountId,
          (provider) => isQuotaAccountIdentityAvailable(quotaAccountIdentityUnavailable, provider),
        );
        if (!accountId) {
          console.warn("[wicked.agent-router] Usage metadata was skipped because the provider account identity could not be verified.");
          return;
        }
        await modelUsageStore.append({
          id: randomUUID(),
          provider: event.model.providerID,
          accountId,
          modelId: event.model.id,
          sessionId: event.sessionID,
          requestKind: event.kind,
          observedAt: Date.now(),
          ...usage,
        });
      } catch {
        console.warn("[wicked.agent-router] Provider usage metadata could not be recorded.");
      }
    });

    await ctx.session.hook("retry", async (event) => {
      if (event.error.status !== undefined) return;
      const failure = classifyProviderRetryType(event.error.type);
      if (!failure) return;
      try { await providerHealth.recordFailure(event.model.providerID, failure); }
      catch { console.warn("[wicked.agent-router] Provider transport health could not be persisted."); }
    });

    // Guard actual tool execution per session. The before hook can reject a repeated call
    // before it runs; the idle hook releases the bounded session state between turns.
    const loopGuards = new Map<string, AgentLoopGuard>();
    // Apply custom-agent preferences inside OpenCode's native permission evaluation.
    // A profile may add ask/deny restrictions, but "allow" never bypasses host policy.
    const customAgentPermissionRegistration = await ctx.permission.hook("evaluate", (event) => {
      if (!event.agent) return;
      const profile = customAgentRegistry.get(event.agent);
      if (!profile) return;
      const effect = resolveCustomAgentPermissionEffect(
        profile,
        event.action,
        event.resources,
        event.effect,
      );
      if (effect === event.effect) return;
      event.effect = effect;
      if (effect === "deny") event.message = "Denied by the active Wicked custom-agent profile: " + profile.name;
      else if (effect === "ask") event.message = "Approval required by the active Wicked custom-agent profile: " + profile.name;
    });

    const toolLoopRegistration = await ctx.tool.hook("execute.before", (event) => {
      // Custom profile permission preferences are metadata only. They never block
      // tools or replace the host's own permission and approval decisions.

      let guard = loopGuards.get(event.sessionID);
      if (!guard) {
        if (loopGuards.size >= 500) {
          const oldest = loopGuards.keys().next().value;
          if (oldest) loopGuards.delete(oldest);
        }
        guard = new AgentLoopGuard({ maxCalls: 40, repeatThreshold: 4, historySize: 32 });
        loopGuards.set(event.sessionID, guard);
      }
      const decision = guard.record({ toolName: event.tool, arguments: event.input });
      if (decision.action === "warn") {
        console.warn("[wicked.agent-router] Repeated tool call detected:", {
          sessionID: event.sessionID,
          tool: event.tool,
          repeatedCount: decision.repeatedCount,
        });
      }
      if (decision.action === "stop") {
        throw new WickedLoopToolError({
          message: decision.reason === "call-budget"
            ? "Wicked Code stopped this turn because it reached the 40-call tool budget. Review the task and start a new turn if more work is needed."
            : "Wicked Code stopped this turn because the same tool call repeated without progress. Change the arguments or inspect the previous result before retrying.",
          metadata: { reason: decision.reason, totalCalls: decision.totalCalls, repeatedCount: decision.repeatedCount },
        });
      }
    });
    // Record actual tool lifecycle outcomes using OpenCode's pinned execute.after hook.
    // Only identifiers and fixed summaries are persisted: never prompts, arguments, outputs, or errors.
    const executionLedger = new WickedExecutionLedger({
      storage: {
        get: (key) => ctx.storage.get(key),
        set: (key, value) => ctx.storage.set(key, value as Parameters<typeof ctx.storage.set>[1]),
      },
      namespace: "opencode-global",
    });
    const workspaceFingerprint = async () => {
      const directory = ctx.location.project.directory;
      const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(directory));
      const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      return "workspace-" + fingerprint;
    };
    const appendExecutionAudit = async (
      event: { sessionID: string; agent: string; tool: string },
      outcome: "started" | "succeeded" | "failed",
    ) => {
      try {
        await executionLedger.append({
          sessionId: event.sessionID,
          workspaceId: await workspaceFingerprint(),
          actor: event.agent,
          action: event.tool,
          outcome,
          summary: outcome === "started"
            ? "Tool execution started; input omitted."
            : outcome === "succeeded"
              ? "Tool execution completed; output omitted."
              : "Tool execution failed; error details omitted.",
        });
      } catch {
        // Storage/provider errors may contain sensitive implementation details; log no error payload.
        // Auditing is best-effort and must never prevent the host tool from running or settling.
        console.warn("[wicked.agent-router] Could not persist execution audit event.");
      }
    };
    const executionAuditBeforeRegistration = await ctx.tool.hook("execute.before", async (event) => {
      await appendExecutionAudit(event, "started");
    });
    const executionAuditAfterRegistration = await ctx.tool.hook("execute.after", async (event) => {
      await appendExecutionAudit(event, event.status === "completed" ? "succeeded" : "failed");
    });

    const loopIdleRegistration = await ctx.session.hook("experimental.idle", (event) => {
      loopGuards.delete(event.sessionID);
    });

    await ctx.session.hook("context", async (event) => {
      const queuedAuditBrief = queuedBinaryAuditBrief;
      queuedBinaryAuditBrief = undefined;
      if (queuedAuditBrief && !event.system.some((part) => part.type === "text" && part.metadata?.wickedBinaryAuditBrief === true)) {
        event.system.push({
          type: "text",
          text: queuedAuditBrief,
          metadata: { wickedBinaryAuditBrief: true },
        });
      }
      // OpenCode supplies the active directory and canonical project root for this plugin scope.
      // Workspace instruction files are re-read for each request so edits take effect immediately.
      let projectInstructions;
      try {
        projectInstructions = await discoverProjectInstructions(
          ctx.location.project.directory,
          ctx.location.directory,
        );
      } catch (error) {
        console.warn("[wicked.agent-router] Could not load workspace instructions:", error);
        projectInstructions = undefined;
      }
      if (projectInstructions?.text && !event.system.some((part) =>
        part.type === "text" && part.metadata?.wickedProjectInstructions === true
      )) {
        event.system.push({
          type: "text",
          text: projectInstructions.text,
          metadata: { wickedProjectInstructions: true, files: projectInstructions.files },
        });
      }
      const customProfile = customAgentRegistry.get(event.agent);
      if (customProfile && !customProfile.disabled && !event.system.some((part) =>
        part.type === "text" && part.metadata?.wickedCustomAgentProfile === customProfile.name
      )) {
        event.system.push({
          type: "text",
          text: formatCustomAgentPrompt(customProfile),
          metadata: { wickedCustomAgentProfile: customProfile.name },
        });
        if (customProfile.temperature !== undefined) event.options.temperature = customProfile.temperature;
      }
      const assignments = assignmentState.read();
      const routing: OpenCodeAgentRoutingConfig = { ...config, assignments };
      const options = openCodeGenerationOptions(event.agent, routing);
      if (options.temperature !== undefined) event.options.temperature = options.temperature;
      if (options.maxTokens !== undefined) event.options.maxTokens = options.maxTokens;
    });

    return async () => {
      await operatorToolRegistration.dispose();
      await customAgentPermissionRegistration.dispose();
      await toolLoopRegistration.dispose();
      await loopIdleRegistration.dispose();
      await executionAuditBeforeRegistration.dispose();
      await executionAuditAfterRegistration.dispose();
      loopGuards.clear();
      await registration.dispose();
      await githubMcpRegistration?.dispose();
      await robloxMcpRegistration?.dispose();
    };
  },
});
