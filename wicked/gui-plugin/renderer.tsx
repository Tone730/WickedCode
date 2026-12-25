import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import type { Plugin } from "@opencode/plugin/gui";
import type { definition } from "./definition";
import { GAME_MCP_CATALOG } from "../runtime/game-mcp-catalog";
import { DEVELOPER_TOOL_CATALOG } from "../runtime/tool-catalog";
import { readProviderModels, type ModelOption } from "./inventory";
import { AgentRouterRpc } from "./rpc-contract";
import { createMediaProjectPlan, createMediaTimeline, replaceMediaTimelineClipSource, moveMediaTimelineTrack, setMediaTimelineClipAutomation, getMediaTimelinePreviewAtTime, splitMediaTimelineClip, rippleDeleteMediaTimelineClip, slipMediaTimelineClip, snapMediaTimelineClipStart, moveMediaTimelineSelection, createMediaTimelineRenderPlan, createMediaQualityCheckPlan, parseMediaQualityReport, assessMediaQuality, exportMediaTimelineProject, importMediaTimelineProject, type MediaTimelineTrack, type MediaTrackKind } from "../runtime/media-project";
import { createAudioWaveformPlan } from "../runtime/media-pipeline";
import { listCaptionStylePresets } from "../runtime/caption-style-presets";
import { parseSilenceDetectionLog, createSmartCutSegments, createSmartCutMontageClips } from "../runtime/smart-cut";
import { createFillerWordCutPlan, editTranscriptWords, listTranscriptSpeakers, renameTranscriptSpeaker, mergeTranscriptSpeakers, formatTranscriptAsAss, formatTranscriptAsSrt, formatTranscriptAsWebVtt, parseWhisperWordTimestamps, searchTranscriptWords, formatTranscriptAsPlainText, formatTranscriptAsCsv, formatTranscriptAsJson, parseTranscriptJson, type FillerCutPlan } from "../runtime/filler-word-cuts";
import { parseTranscriptSpeakerProfileLibrary, upsertTranscriptSpeakerProfile, removeTranscriptSpeakerProfile, formatTranscriptSpeakerProfileLibrary } from "../runtime/transcript-speaker-profiles";
import { OperatorIpc } from "./operator-ipc";
import { listComfyUiWorkflowEditableInputs, listComfyUiWorkflowModelInputs, inspectComfyUiWorkflowModels, inspectComfyUiWorkflowResources, updateComfyUiWorkflowInput, updateComfyUiWorkflowModelInput, type ComfyUiWorkflowModelReport } from "../runtime/comfyui-workflow";
import { createComfyUiWorkflowPortabilityReport, exportComfyUiWorkflowPortabilityReport } from "../runtime/comfyui-portability";
import { exportComfyUiWorkflowPackage, importComfyUiWorkflowPackage } from "../runtime/comfyui-workflow-package";
import { exportComfyUiWorkflowBundle, importComfyUiWorkflowBundle, mergeComfyUiWorkflowPresets } from "../runtime/comfyui-workflow-library";
import { upsertComfyUiModelResourceProfile, removeComfyUiModelResourceProfile, exportComfyUiModelResourceBundle, importComfyUiModelResourceBundle, mergeComfyUiModelResourceProfiles } from "../runtime/comfyui-model-resources";
import { parseComfyUiExtensionManifestCatalog, parseComfyUiManagerInstalledCatalog, diagnoseComfyUiExtensions, type ComfyUiExtensionDiagnostic } from "../runtime/comfyui-extensions";
import { countBinaryAuditCasesByDisposition, queryBinaryAuditCases, type BinaryAuditCaseFindingFilter, type BinaryAuditCaseReviewFilter, type BinaryAuditCaseSort } from "../runtime/binary-audit-case-query";

function parseTranscriptSource(source: string) {
  const parsed: unknown = JSON.parse(source);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) &&
    (parsed as Record<string, unknown>).version === 1) {
    return parseTranscriptJson(parsed);
  }
  return parseWhisperWordTimestamps(parsed);
}

type BinaryAuditFindingDraft = { id: string; title: string; severity: "info" | "low" | "moderate" | "high" | "critical"; confidence: "low" | "medium" | "high"; status: "needs-review" | "confirmed" | "false-positive"; reviewRationale?: string; address?: string; description: string; evidence: string[]; impact?: string; recommendation?: string };
type SavedMediaTimelineProject = { id: string; name: string; createdAt: number; updatedAt: number; timeline: { durationSeconds: number; tracks: MediaTimelineTrack[] } };
type SavedMediaTimelineTemplate = { id: string; name: string; createdAt: number; updatedAt: number; durationSeconds: number; tracks: Array<{ id: string; kind: "video" | "audio" | "caption" }> };
type SavedMediaTimelineRevision = { id: string; projectId: string; projectName: string; savedAt: number; timeline: { durationSeconds: number; tracks: MediaTimelineTrack[] } };
type PromptCategory = "image" | "video" | "audio" | "voice" | "editing" | "general";
type SavedPrompt = { id: string; name: string; category: PromptCategory; prompt: string; tags: readonly string[]; favorite: boolean; updatedAt: number };
type Role = "orchestrator" | "planner" | "coder" | "reviewer" | "debugger" | "researcher" | "tester" | "documentation" | "game-developer" | "roblox-luau" | "fivem" | "game-security";
type Assignment = { primary: ModelOption & { baseUrl?: string }; fallback?: ModelOption & { baseUrl?: string }; temperature?: number; maxOutputTokens?: number };
type LocalRuntimeModel = {
  id: string;
  runtime: "ollama" | "lmstudio" | "llamacpp" | "vllm" | "jan" | "koboldcpp" | "localai";
  displayName: string;
  sizeBytes?: number;
  quantization?: string;
  contextLength?: number;
  loaded: boolean;
  capabilities: string[];
};
type LocalRuntime = {
  runtime: "ollama" | "lmstudio" | "llamacpp" | "vllm" | "jan" | "koboldcpp" | "localai";
  available: boolean;
  error?: string;
  models: LocalRuntimeModel[];
};
type OllamaProgress = { status: string; progress: number | null; total?: number; completed?: number };
type ModelCandidate = { id: string; downloads: number; likes: number; pipelineTag?: string; license?: string; tags: string[]; lastModified?: string; modelCardUrl: string; gated: boolean };
type HuggingFaceArtifact = { repository: string; revision: string; filename: string; sizeBytes: number; sha256: string; license?: string };
type ModelDownloadProgress = { jobId: string; modelId: string; status: string; bytesReceived: number; expectedBytes?: number; progress: number | null };
type InstalledModel = { id: string; displayName: string; path: string; sizeBytes: number };
type LlamaServerState = { running: boolean; port: number; modelId: string; executable: string; log: string };
type GameModelCandidate = {
  domain: "roblox-luau" | "fivem" | "general-abliterated";
  repository: string;
  baseModel: string;
  license: string;
  licenseStatus: "declared" | "conflicting" | "other";
  quantizations: Array<{ name: string; approximateSizeGB?: number }>;
  hardwareFit12GBVRAM: "reasonable-candidate" | "oversized" | "unverified";
  notes: string[];
  modelCardUrl: string;
};
type ToolStatus = { id: string; name: string; category: string; status: "available" | "missing" | "manual"; detectedCommand?: string; note: string };
type CustomAgentProfile = { version: 1; name: string; description: string; mode: "primary" | "subagent" | "all"; systemPrompt: string; model?: { provider: string; modelId: string }; temperature?: number; maxIterations: number; disabled: boolean; permissions: Record<string, "allow" | "ask" | "deny" | Record<string, "allow" | "ask" | "deny">> };
type OperatorPolicyMode = "guarded" | "flexible";
type OperatorAutonomyLevel = "paranoid" | "cautious" | "balanced" | "autonomous";
type ToolSetupPlan = { toolId: string; toolName: string; platform: "win32" | "darwin" | "linux" | "unknown"; status: "supported" | "manual"; summary: string; commands: Array<{ executable: string; args: string[]; purpose: string; phase: "inspect" | "install" }>; approvalRequired: boolean };
type McpResult = { enabled: boolean; message?: string };
type McpServerStatus = { name: string; status: "connected" | "pending" | "disabled" | "failed" | "needs_auth"; title?: string; error?: string };
type UnrealMcpResult = { enabled: boolean; port: number; message?: string };
type ElevenLabsMcpResult = { enabled: boolean; serverUrl?: string; message?: string };
type GitHubMcpResult = { enabled: boolean; serverUrl: string; message?: string };
type ComfyUiDashboard = { available: boolean; message: string; running: number; pending: number; jobs: Array<{ promptId: string; state: "running" | "pending" | "completed" | "failed" | "unknown"; kind?: "image" | "video" | "gif" | "audio"; createdAt?: number; updatedAt?: number; error?: string; outputs: Array<{ filename: string; mediaKind: "image" | "video" | "animated" | "audio" | "unknown"; viewPath: string }> }> };
type ComfyUiInstalledExtensions = { available: boolean; complete: boolean; message: string; installed: Array<{ id: string; name: string; version?: string; repository?: string; nodeClasses: string[]; pythonDependencies: string[]; restartRequired?: boolean }> };
type ComfyUiCatalog = { available: boolean; message: string; nodeTypes: string[]; nodeTypeCount: number; truncated: boolean; warnings: string[]; selectors: Array<{ nodeType: string; nodeName: string; inputName: string; kind: "checkpoint" | "lora" | "vae" | "controlnet" | "upscaler" | "embedding" | "clip" | "unet" | "other"; choices: string[] }>; hardware?: ComfyUiHardwareReport };
type ComfyUiHardwareReport = { snapshot: { platform: "windows" | "linux" | "macos" | "unknown"; systemMemoryGiB: number; gpu?: { vendor: "nvidia" | "amd" | "intel" | "apple" | "unknown"; name?: string; memoryGiB?: number }; availableBackends: Array<"cuda" | "rocm" | "vulkan" | "metal" | "cpu">; localServers?: Array<"ollama" | "lmstudio" | "llamacpp" | "vllm" | "jan" | "koboldcpp" | "localai"> }; backendCandidates: Array<"cuda" | "rocm" | "vulkan" | "metal" | "cpu">; diagnostics: Array<{ probe: string; ok: boolean; detail: string }> };
type ComfyUiWorkflowReport = { available: boolean; message: string; nodeCount: number; classTypes: string[]; missingNodeTypes: string[]; outputs: Array<{ nodeId: string; classType: string; displayName: string; mediaKind: "image" | "video" | "animated" | "audio" | "unknown" }>; mediaKinds: Array<"image" | "video" | "animated" | "audio">; canSubmit: boolean; warnings: string[]; readiness: { catalogStatus: "available" | "unavailable" | "error"; nodeCount: number; outputCount: number; missingNodeTypes: string[]; checkedModelCount: number; staleModelCount: number; invalidLinks: Array<{ nodeId: string; inputName: string; reason: "malformed-link" | "missing-node" | "invalid-output-index"; targetNodeId?: string; outputIndex?: number }>; invalidInputs: Array<{ nodeId: string; classType: string; inputName: string; reason: "missing-required-input" | "invalid-input-type" | "invalid-choice" | "out-of-range" }>; blockers: string[]; warnings: string[]; readyToSubmit: boolean } };

export const ROLES: readonly { id: Role; agentId: string; title: string; description: string }[] = [
  { id: "orchestrator", agentId: "general", title: "Orchestrator", description: "Coordinates work and delegates tasks." },
  { id: "planner", agentId: "plan", title: "Planner", description: "Breaks requests into implementation steps." },
  { id: "coder", agentId: "build", title: "Coder", description: "Writes and modifies project code." },
  { id: "reviewer", agentId: "reviewer", title: "Reviewer", description: "Reviews changes and identifies risks." },
  { id: "debugger", agentId: "debugger", title: "Debugger", description: "Investigates failures and regressions." },
  { id: "researcher", agentId: "explore", title: "Researcher", description: "Researches APIs, libraries, and technical options." },
  { id: "tester", agentId: "tester", title: "Tester", description: "Creates and runs tests." },
  { id: "documentation", agentId: "documentation", title: "Documentation", description: "Writes and maintains project documentation." },
  { id: "game-developer", agentId: "game-developer", title: "Game Developer", description: "Builds gameplay systems, game loops, physics, and project tooling." },
  { id: "roblox-luau", agentId: "roblox-luau", title: "Roblox / Luau", description: "Specializes in Roblox Studio, Luau, Rojo, Studio plugins, and private-place tests." },
  { id: "fivem", agentId: "fivem", title: "FiveM / Cfx.re", description: "Specializes in Lua resources, fxmanifest, NUI, ACE, OneSync, and private-server workflows." },
  { id: "game-security", agentId: "game-security", title: "Game Security", description: "Focuses on server authority, anti-cheat defense, telemetry, and authorized testing." },
];

export function ModelHubPage(props: {
  ctx: Parameters<Plugin.Setup<typeof definition>>[0];
  target?: string;
}) {
  const ctx = props.ctx;
  const saved = ctx.stores.assignments;
  const backgroundThemeStore = ctx.stores.backgroundTheme;
  const promptLibraryStore = ctx.stores.promptLibrary;
  const captionStyleLibraryStore = ctx.stores.captionStyleLibrary;
  const transcriptSpeakerProfilesStore = ctx.stores.transcriptSpeakerProfiles;
  const comfyUiWorkflowLibraryStore = ctx.stores.comfyUiWorkflowLibrary;
  const comfyUiModelResourceProfilesStore = ctx.stores.comfyUiModelResourceProfiles;
  const mediaRenderHistoryStore = ctx.stores.mediaRenderHistory;
  const operator = ctx.main(OperatorIpc);
  type TeacherStatus = { enabled: boolean; configured: boolean; running: boolean; paused: boolean; completed: number; rejected: number; lastRunAt: number; lastError?: string; inference: { running: boolean; modelId: string; gpuLayers: number; lastError?: string }; teachers: Array<{ id: string; role: string; lessonsToday: number; dailyLimit: number }>; lastResourceDecisions: Array<{ teacherId: string; mode: string; reason?: string }> };
  type StudentCheckpointCatalogEntry = { id: string; displayName: string; repository: string; revision: string; estimatedDownloadBytes: number; license: string; format: string; trainingProfile: string; modelType: string; baseModelStatus: "verified-base-registered" | "matching-base-required" };
  type StudentCheckpointDownloadStatus = {
    phase: "idle" | "downloading" | "cancelling" | "completed" | "cancelled" | "failed" | "closed";
    updatedAt: number;
    progress?: { checkpointId: string; file: string; filesCompleted: number; filesTotal: number; bytesReceived: number; totalBytes: number; progress: number };
    result?: { checkpointId: string; directory: string; files: number; bytes: number };
    error?: string;
  };
  type StudentTrainingPanelStatus = {
    configured: boolean;
    setupError?: string | null;
    examples: { available: number; rejected: number; filePresent: boolean };
    lifecycle: {
      phase: string;
      updatedAt: number;
      error?: string;
      readiness?: { ready: boolean; backend: string; device: string; availableRamMiB: number; requiredRamMiB: number; availableVramMiB: number; requiredVramMiB: number; reason?: string };
      progress?: { phase: string; completedSteps: number; totalSteps: number; message: string };
      result?: { status?: string; reason?: string };
    };
    inference?: { running: boolean; adapterId: string | null; gpuLayers: number; lastError?: string };
  };

  const getRouter = () => ctx.client.rpc(AgentRouterRpc) as unknown as {
    getOperatorPolicyMode(input: Record<string, never>): Promise<{ mode: OperatorPolicyMode }>;
    setOperatorPolicyMode(input: { mode: OperatorPolicyMode }): Promise<{ saved: boolean; mode: OperatorPolicyMode }>;
    getOperatorAutonomy(input: Record<string, never>): Promise<{ level: OperatorAutonomyLevel }>;
    setOperatorAutonomy(input: { level: OperatorAutonomyLevel }): Promise<{ saved: boolean; level: OperatorAutonomyLevel }>;
    getAssignments(input: Record<string, never>): Promise<{ assignments: Record<string, Assignment> }>;
    listCustomAgents(input: { mode?: "primary" | "subagent" | "all"; includeDisabled?: boolean }): Promise<{ agents: CustomAgentProfile[] }>;
    listMediaTimelineProjects(input: Record<string, never>): Promise<{ projects: SavedMediaTimelineProject[]; recovery?: SavedMediaTimelineProject | null }>;
    saveMediaTimelineProject(input: { id?: string; name: string; durationSeconds: number; tracks: MediaTimelineTrack[] }): Promise<{ saved: boolean; project: SavedMediaTimelineProject }>;
    duplicateMediaTimelineProject(input: { id: string; name?: string }): Promise<{ duplicated: boolean; project: SavedMediaTimelineProject }>;
    listMediaTimelineTemplates(input: Record<string, never>): Promise<{ templates: SavedMediaTimelineTemplate[] }>;
    saveMediaTimelineTemplate(input: { id?: string; name: string; durationSeconds: number; tracks: MediaTimelineTrack[] }): Promise<{ saved: boolean; template: SavedMediaTimelineTemplate }>;
    removeMediaTimelineTemplate(input: { id: string }): Promise<{ removed: boolean }>;
    duplicateMediaTimelineTemplate(input: { id: string; name?: string }): Promise<{ duplicated: boolean; template: SavedMediaTimelineTemplate }>;
    exportMediaTimelineTemplate(input: { id: string }): Promise<{ json: string }>;
    importMediaTimelineTemplate(input: { source: string }): Promise<{ imported: boolean; template: SavedMediaTimelineTemplate }>;
    removeMediaTimelineProject(input: { id: string }): Promise<{ removed: boolean }>;
    listMediaTimelineProjectRevisions(input: { projectId: string }): Promise<{ revisions: SavedMediaTimelineRevision[] }>;
    restoreMediaTimelineProjectRevision(input: { projectId: string; revisionId: string }): Promise<{ restored: boolean; project: SavedMediaTimelineProject }>;
    saveCustomAgent(input: { profile: CustomAgentProfile }): Promise<{ saved: boolean; profile: CustomAgentProfile }>;
    removeCustomAgent(input: { name: string }): Promise<{ removed: boolean }>;
    setCustomAgentDisabled(input: { name: string; disabled: boolean }): Promise<{ saved: boolean; profile: CustomAgentProfile }>;

    detectDeveloperTools(input: Record<string, never>): Promise<{ tools: ToolStatus[] }>;
    getDeveloperToolSetupPlan(input: { toolId: string }): Promise<ToolSetupPlan>;
    setAssignments(input: { assignments: Record<string, Assignment> }): Promise<{ saved: boolean }>;
    getLocalModels(input: { llamacppPort?: number; localaiPort?: number }): Promise<{ runtimes: LocalRuntime[] }>;
    connectLlamaCppProvider(input: { port: number; modelId: string; contextLength: number }): Promise<{ providerId: string; modelId: string; toolsSupported: boolean }>;
    disconnectLlamaCppProvider(input: Record<string, never>): Promise<{ disconnected: boolean }>;
    verifyLlamaCppToolCalling(input: Record<string, never>): Promise<{ supported: boolean; reason: string }>;
    searchHuggingFaceModels(input: { query: string; limit?: number }): Promise<{ candidates: ModelCandidate[] }>;
    listHuggingFaceArtifacts(input: { repository: string }): Promise<{ candidates: HuggingFaceArtifact[] }>;
    downloadHuggingFaceArtifact(input: { repository: string; filename: string; revision: string; sha256: string; sizeBytes: number }, options?: { signal?: AbortSignal }): Promise<{ jobId: string; modelId: string; filename: string; bytesReceived: number; sha256: string; path: string }>;
    getGameModelCandidates(input: Record<string, never>): Promise<{ candidates: GameModelCandidate[] }>;
    getGitHubMcp(input: Record<string, never>): Promise<GitHubMcpResult>;
    getMcpServerStatuses(input: Record<string, never>): Promise<{ servers: McpServerStatus[] }>;
    setGitHubMcp(input: { enabled: boolean }): Promise<GitHubMcpResult>;
    getRobloxStudioMcp(input: Record<string, never>): Promise<McpResult>;
    setRobloxStudioMcp(input: { enabled: boolean }): Promise<McpResult>;
    getUnrealMcp(input: Record<string, never>): Promise<UnrealMcpResult>;
    getIdaProMcp(input: Record<string, never>): Promise<UnrealMcpResult & { endpointPath: "/mcp" | "/sse" }>;
    getGhidraMcp(input: Record<string, never>): Promise<UnrealMcpResult>;
    setGhidraMcp(input: { enabled: boolean; port: number }): Promise<UnrealMcpResult>;
    setKlipyAppKey(input: { appKey: string }): Promise<{ configured: boolean }>;
    getKlipyAppKeyStatus(input: Record<string, never>): Promise<{ configured: boolean }>;
    searchKlipyMedia(input: { query: string; kind?: "gifs" | "stickers" | "memes" | "clips"; page?: number; perPage?: number }): Promise<{ items: { id: string; title: string; slug?: string; previewUrl?: string; mediaUrl?: string; kind: "gifs" | "stickers" | "memes" | "clips" }[] }>;
    listKlipyFavorites(input: Record<string, never>): Promise<{ items: { id: string; title: string; slug?: string; previewUrl?: string; mediaUrl?: string; kind: "gifs" | "stickers" | "memes" | "clips"; savedAt: number }[] }>;
    saveKlipyFavorite(input: { item: { id: string; title: string; slug?: string; previewUrl?: string; mediaUrl?: string; kind: "gifs" | "stickers" | "memes" | "clips" } }): Promise<{ items: { id: string; title: string; slug?: string; previewUrl?: string; mediaUrl?: string; kind: "gifs" | "stickers" | "memes" | "clips"; savedAt: number }[] }>;
    removeKlipyFavorite(input: { id: string }): Promise<{ items: { id: string; title: string; slug?: string; previewUrl?: string; mediaUrl?: string; kind: "gifs" | "stickers" | "memes" | "clips"; savedAt: number }[] }>;
    setVirusTotalApiKey(input: { apiKey: string }): Promise<{ configured: boolean }>;
    getVirusTotalApiKeyStatus(input: Record<string, never>): Promise<{ configured: boolean }>;
    setMalwareBazaarApiKey(input: { apiKey: string }): Promise<{ configured: boolean }>;
    getMalwareBazaarApiKeyStatus(input: Record<string, never>): Promise<{ configured: boolean }>;
    lookupThreatIntel(input: { provider: "virustotal" | "malwarebazaar"; hash: string }): Promise<{ provider: string; query: string; found: boolean; verdict?: string; detections?: number; totalEngines?: number; fileName?: string; fileType?: string; firstSeen?: string; lastSeen?: string; permalink?: string; tags: string[]; message?: string }>;
    lookupNvdCve(input: { cveId: string }): Promise<{ cveId: string; found: boolean; description?: string; severity?: string; score?: number; vector?: string; published?: string; lastModified?: string; weaknesses: string[]; references: string[] }>;
    getBinaryScannerStatus(input: Record<string, never>): Promise<{ scanners: { scanner: "yara-x" | "capa" | "detect-it-easy" | "binwalk"; availability: "unknown" | "available" | "unavailable"; detail?: string }[] }>;
    resolveBinaryScanProfile(input: { profile: "quick-triage" | "deep-static" | "firmware-review" }): Promise<{ profile: { id: string; name: string; description: string; scanners: string[]; target: string; requiresAnalystReview: true }; scanners: { id: string; name: string; executable: string; versionArgs: string[]; outputFormats: string[]; purpose: string; platforms: string[] }[] }>;
    importBinaryScannerJson(input: { scanner: "yara-x" | "capa" | "detect-it-easy" | "binwalk"; source: string }): Promise<{ scanner: "yara-x" | "capa" | "detect-it-easy" | "binwalk"; findings: { id: string; title: string; severity: "info" | "low" | "moderate" | "high" | "critical"; confidence: "low" | "medium" | "high"; status: "needs-review" | "confirmed" | "false-positive"; reviewRationale?: string; address?: string; description: string; evidence: string[]; impact?: string; recommendation?: string }[]; warnings: string[] }>;
    listBinaryAuditCases(input: Record<string, never>): Promise<{ cases: { id: string; name: string; createdAt: number; updatedAt: number; plan: { fileName: string; format?: string; architecture?: string; target?: "application" | "firmware" | "library" | "unknown"; entryPoint?: string; imports?: string[] }; findings: { id: string; title: string; severity: "info" | "low" | "moderate" | "high" | "critical"; confidence: "low" | "medium" | "high"; status: "needs-review" | "confirmed" | "false-positive"; reviewRationale?: string; address?: string; description: string; evidence: string[]; impact?: string; recommendation?: string }[]; notes: string[]; report?: string; reviewStatus?: "not-reviewed" | "in-review" | "reviewed" }[] }>;
    saveBinaryAuditCase(input: { id?: string; name: string; plan: { fileName: string; format?: string; architecture?: string; target?: "application" | "firmware" | "library" | "unknown"; entryPoint?: string; imports?: string[] }; findings?: { id: string; title: string; severity: "info" | "low" | "moderate" | "high" | "critical"; confidence: "low" | "medium" | "high"; status: "needs-review" | "confirmed" | "false-positive"; reviewRationale?: string; address?: string; description: string; evidence: string[]; impact?: string; recommendation?: string }[]; notes?: string[]; report?: string; reviewStatus?: "not-reviewed" | "in-review" | "reviewed" }): Promise<{ auditCase: { id: string; name: string; updatedAt: number } }>;
    removeBinaryAuditCase(input: { id: string }): Promise<{ cases: { id: string; name: string; updatedAt: number }[] }>;
    exportBinaryAuditCase(input: { id: string }): Promise<{ source: string }>;
    importBinaryAuditCase(input: { source: string }): Promise<{ auditCase: { id: string; name: string; updatedAt: number } }>;
    exportBinaryAuditArchive(input: { ids?: string[] }): Promise<{ source: string }>;
    importBinaryAuditArchive(input: { source: string }): Promise<{ auditCases: { id: string; name: string; updatedAt: number }[] }>;
    createBinaryAuditPlan(input: { fileName: string; format?: string; architecture?: string; target?: "application" | "firmware" | "library" | "unknown"; entryPoint?: string; imports?: string[] }): Promise<{ fileName: string; target: string; summary: string; tasks: { id: string; title: string; purpose: string; evidence: string[]; recommendedTools: string[] }[]; reportSections: string[]; authorizationNote: string }>;
    createBinaryAuditAgentBrief(input: { fileName: string; format?: string; architecture?: string; target?: "application" | "firmware" | "library" | "unknown"; entryPoint?: string; imports?: string[] }): Promise<string>;
    queueBinaryAuditAgentBrief(input: { fileName: string; format?: string; architecture?: string; target?: "application" | "firmware" | "library" | "unknown"; entryPoint?: string; imports?: string[] }): Promise<{ queued: boolean }>;
    createBinaryAuditReport(input: { plan: { fileName: string; format?: string; architecture?: string; target?: "application" | "firmware" | "library" | "unknown"; entryPoint?: string }; findings: { id: string; title: string; severity: "info" | "low" | "moderate" | "high" | "critical"; confidence: "low" | "medium" | "high"; status: "needs-review" | "confirmed" | "false-positive"; reviewRationale?: string; address?: string; description: string; evidence: string[]; impact?: string; recommendation?: string }[] }): Promise<string>;
    parseBinaryAuditAgentResult(input: { source: string; plan: { fileName: string; format?: string; architecture?: string; target?: "application" | "firmware" | "library" | "unknown"; entryPoint?: string } }): Promise<{ findings: { id: string; title: string; severity: "info" | "low" | "moderate" | "high" | "critical"; confidence: "low" | "medium" | "high"; status: "needs-review" | "false-positive"; reviewRationale?: string; address?: string; description: string; evidence: string[]; impact?: string; recommendation?: string }[]; report: string }>;
    setIdaProMcp(input: { enabled: boolean; port: number; endpointPath: "/mcp" | "/sse" }): Promise<UnrealMcpResult & { endpointPath: "/mcp" | "/sse" }>;
    getElevenLabsMcp(input: Record<string, never>): Promise<ElevenLabsMcpResult>;
    getComfyUiStatus(input: Record<string, never>): Promise<ComfyUiDashboard>;
    getComfyUiCatalog(input: Record<string, never>): Promise<ComfyUiCatalog>;
    getComfyUiInstalledExtensions(input: Record<string, never>): Promise<ComfyUiInstalledExtensions>;
    inspectComfyUiWorkflow(input: { source: string }): Promise<ComfyUiWorkflowReport>;
    submitComfyUiWorkflow(input: { source: string; approved: true }): Promise<{ submitted: true; promptId: string }>;
    setElevenLabsMcp(input: { enabled: boolean }): Promise<ElevenLabsMcpResult>;
    setUnrealMcp(input: { enabled: boolean; port: number }): Promise<UnrealMcpResult>;
    pullOllama(input: { model: string }, options?: { signal?: AbortSignal }): Promise<{ model: string; digest?: string; totalBytes?: number }>;
    events: {
      on(name: "ollamaProgress", listener: (event: { data: OllamaProgress }) => void): () => void;
      on(name: "modelDownloadProgress", listener: (event: { data: ModelDownloadProgress }) => void): () => void;
    };
  };
  const [backgroundTheme, setBackgroundThemeState] = createSignal<"cyberpunk" | "wicked-fire" | "wicked-mono">(backgroundThemeStore.value.value ?? "cyberpunk");
  const [teacherPreferences, setTeacherPreferences] = createSignal("");
  const [teacherStatus, setTeacherStatus] = createSignal<TeacherStatus>();
  const [teacherBusy, setTeacherBusy] = createSignal(false);
  const [teacherMessage, setTeacherMessage] = createSignal("");
  const refreshTeacherPanel = async () => {
    setTeacherBusy(true);
    try {
      const [preferences, status] = await Promise.all([
        operator.getBackgroundTeacherPreferences(),
        operator.getBackgroundTeacherStatus(),
      ]);
      setTeacherPreferences(JSON.stringify(JSON.parse(preferences), null, 2));
      setTeacherStatus(JSON.parse(status) as TeacherStatus);
      setTeacherMessage("");
    } catch (error) {
      setTeacherMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setTeacherBusy(false);
    }
  };
  const configureRecommendedTeachers = async () => {
    setTeacherBusy(true);
    try {
      const saved = await operator.configureRecommendedBackgroundTeachers();
      setTeacherPreferences(JSON.stringify(JSON.parse(saved), null, 2));
      setTeacherStatus(JSON.parse(await operator.getBackgroundTeacherStatus()) as TeacherStatus);
      setTeacherMessage("Recommended bundled teachers configured. Press Start when you are ready to allow background inference.");
    } catch (error) {
      setTeacherMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setTeacherBusy(false);
    }
  };
  const saveTeacherPreferences = async () => {
    setTeacherBusy(true);
    try {
      const parsed: unknown = JSON.parse(teacherPreferences());
      const saved = await operator.saveBackgroundTeacherPreferences({ serialized: JSON.stringify(parsed) });
      setTeacherPreferences(JSON.stringify(JSON.parse(saved), null, 2));
      setTeacherStatus(JSON.parse(await operator.getBackgroundTeacherStatus()) as TeacherStatus);
      setTeacherMessage("Preferences saved. Background teaching remains opt-in.");
    } catch (error) {
      setTeacherMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setTeacherBusy(false);
    }
  };
  const runTeacherAction = async (action: "start" | "pause" | "resume" | "stop") => {
    setTeacherBusy(true);
    try {
      const raw = action === "start" ? await operator.startBackgroundTeachers()
        : action === "pause" ? await operator.pauseBackgroundTeachers()
        : action === "resume" ? await operator.resumeBackgroundTeachers()
        : await operator.stopBackgroundTeachers();
      setTeacherStatus(JSON.parse(raw) as TeacherStatus);
      setTeacherMessage("Background teacher " + action + " request completed.");
    } catch (error) {
      setTeacherMessage(error instanceof Error ? error.message : String(error));
      try { setTeacherStatus(JSON.parse(await operator.getBackgroundTeacherStatus()) as TeacherStatus); } catch { /* retain last status */ }
    } finally {
      setTeacherBusy(false);
    }
  };

  const [studentCheckpointCatalog, setStudentCheckpointCatalog] = createSignal<StudentCheckpointCatalogEntry[]>([]);
  const [selectedStudentCheckpointId, setSelectedStudentCheckpointId] = createSignal("qwen2.5-coder-1.5b-instruct");
  const [studentCheckpointDownloadStatus, setStudentCheckpointDownloadStatus] = createSignal<StudentCheckpointDownloadStatus>();
  const [studentCheckpointBusy, setStudentCheckpointBusy] = createSignal(false);
  const [studentCheckpointMessage, setStudentCheckpointMessage] = createSignal("");
  const refreshStudentCheckpointDownloads = async () => {
    setStudentCheckpointBusy(true);
    try {
      const [catalog, status] = await Promise.all([
        operator.listStudentTrainingCheckpoints(),
        operator.getStudentCheckpointDownloadStatus(),
      ]);
      const entries = JSON.parse(catalog) as StudentCheckpointCatalogEntry[];
      setStudentCheckpointCatalog(entries);
      if (!entries.some((entry) => entry.id === selectedStudentCheckpointId()) && entries[0]) setSelectedStudentCheckpointId(entries[0].id);
      setStudentCheckpointDownloadStatus(JSON.parse(status) as StudentCheckpointDownloadStatus);
      setStudentCheckpointMessage("");
    } catch (error) {
      setStudentCheckpointMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setStudentCheckpointBusy(false);
    }
  };
  const startStudentCheckpointDownload = async () => {
    setStudentCheckpointBusy(true);
    try {
      const raw = await operator.startStudentCheckpointDownload({ checkpointId: selectedStudentCheckpointId() });
      setStudentCheckpointDownloadStatus(JSON.parse(raw) as StudentCheckpointDownloadStatus);
      setStudentCheckpointMessage("Checkpoint download started. You can continue using the Model Hub while it runs.");
    } catch (error) {
      setStudentCheckpointMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setStudentCheckpointBusy(false);
    }
  };
  const cancelStudentCheckpointDownload = async () => {
    setStudentCheckpointBusy(true);
    try {
      const cancelled = await operator.cancelStudentCheckpointDownload();
      setStudentCheckpointDownloadStatus(JSON.parse(await operator.getStudentCheckpointDownloadStatus()) as StudentCheckpointDownloadStatus);
      setStudentCheckpointMessage(cancelled ? "Checkpoint download cancellation requested." : "There is no active checkpoint download to cancel.");
    } catch (error) {
      setStudentCheckpointMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setStudentCheckpointBusy(false);
    }
  };
  const [studentTrainingStatus, setStudentTrainingStatus] = createSignal<StudentTrainingPanelStatus>();
  const [studentTrainingBusy, setStudentTrainingBusy] = createSignal(false);
  const [studentTrainingMessage, setStudentTrainingMessage] = createSignal("");
  const refreshStudentTrainingPanel = async () => {
    if (studentTrainingBusy()) return;
    setStudentTrainingBusy(true);
    try {
      const previousPhase = studentTrainingStatus()?.lifecycle.phase;
      const next = JSON.parse(await operator.getStudentTrainingStatus()) as StudentTrainingPanelStatus;
      setStudentTrainingStatus(next);
      setStudentTrainingMessage("");
      if ((previousPhase === "training" || previousPhase === "cancelling") &&
          next.lifecycle.phase !== "training" && next.lifecycle.phase !== "cancelling") {
        void refreshTeacherPanel();
      }
    } catch (error) {
      setStudentTrainingMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setStudentTrainingBusy(false);
    }
  };
  const checkStudentTrainingReadiness = async () => {
    setStudentTrainingBusy(true);
    try {
      const result = JSON.parse(await operator.checkStudentTrainingReadiness()) as {
        readiness: NonNullable<StudentTrainingPanelStatus["lifecycle"]["readiness"]>;
        lifecycle: StudentTrainingPanelStatus["lifecycle"];
        examples: StudentTrainingPanelStatus["examples"];
        inference?: StudentTrainingPanelStatus["inference"];
      };
      setStudentTrainingStatus((current) => ({
        configured: true,
        setupError: null,
        examples: result.examples,
        lifecycle: result.lifecycle,
        inference: result.inference,
      }));
      setStudentTrainingMessage(result.readiness.ready
        ? "Local training backend passed its fresh hardware and runtime readiness check."
        : "Training is blocked by the current hardware or runtime readiness result.");
      void refreshTeacherPanel();
    } catch (error) {
      setStudentTrainingMessage(error instanceof Error ? error.message : String(error));
      try { setStudentTrainingStatus(JSON.parse(await operator.getStudentTrainingStatus()) as StudentTrainingPanelStatus); } catch { /* keep the last known setup state */ }
    } finally {
      setStudentTrainingBusy(false);
    }
  };
  const startStudentTraining = async () => {
    setStudentTrainingBusy(true);
    try {
      const result = JSON.parse(await operator.startStudentTraining()) as {
        started: boolean;
        cancelled?: boolean;
        lifecycle?: StudentTrainingPanelStatus["lifecycle"];
        examples?: StudentTrainingPanelStatus["examples"];
      };
      if (result.lifecycle) {
        setStudentTrainingStatus((current) => ({
          configured: current?.configured ?? true,
          setupError: current?.setupError ?? null,
          examples: result.examples ?? current?.examples ?? { available: 0, rejected: 0, filePresent: false },
          lifecycle: result.lifecycle!,
          inference: current?.inference,
        }));
      }
      setStudentTrainingMessage(result.cancelled ? "Training start was cancelled." : result.started ? "Local student training started." : "Training did not start.");
      void refreshTeacherPanel();
    } catch (error) {
      setStudentTrainingMessage(error instanceof Error ? error.message : String(error));
      try { setStudentTrainingStatus(JSON.parse(await operator.getStudentTrainingStatus()) as StudentTrainingPanelStatus); } catch { /* keep the last known setup state */ }
    } finally {
      setStudentTrainingBusy(false);
    }
  };
  const cancelStudentTraining = async () => {
    setStudentTrainingBusy(true);
    try {
      const cancelled = await operator.cancelStudentTraining();
      setStudentTrainingMessage(cancelled ? "Cancellation requested; waiting for the worker to shut down safely." : "No active student-training run to cancel.");
      setStudentTrainingStatus(JSON.parse(await operator.getStudentTrainingStatus()) as StudentTrainingPanelStatus);
      void refreshTeacherPanel();
    } catch (error) {
      setStudentTrainingMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setStudentTrainingBusy(false);
    }
  };
  onMount(() => {
    void refreshStudentTrainingPanel();
    void refreshStudentCheckpointDownloads();
  });
  createEffect(() => {
    const phase = studentCheckpointDownloadStatus()?.phase;
    if (phase !== "downloading" && phase !== "cancelling") return;
    const timer = setInterval(() => {
      if (studentCheckpointBusy()) return;
      void operator.getStudentCheckpointDownloadStatus().then((raw) => {
        setStudentCheckpointDownloadStatus(JSON.parse(raw) as StudentCheckpointDownloadStatus);
      }).catch((error) => {
        setStudentCheckpointMessage(error instanceof Error ? error.message : String(error));
      });
    }, 1_000);
    onCleanup(() => clearInterval(timer));
  });
  createEffect(() => {
    const phase = studentTrainingStatus()?.lifecycle.phase;
    if (phase !== "training" && phase !== "cancelling") return;
    const timer = setInterval(() => { if (!studentTrainingBusy()) void refreshStudentTrainingPanel(); }, 1_500);
    onCleanup(() => clearInterval(timer));
  });

  const selectBackgroundTheme = (theme: "cyberpunk" | "wicked-fire" | "wicked-mono") => {
    setBackgroundThemeState(theme);
    backgroundThemeStore.set({ value: theme });
  };
  const [models, setModels] = createSignal<ModelOption[]>([]);
  const [toolStatuses, setToolStatuses] = createSignal<ToolStatus[]>([]);
  const [toolScanBusy, setToolScanBusy] = createSignal(false);
  const [toolScanMessage, setToolScanMessage] = createSignal("");
  const [toolSetupPlans, setToolSetupPlans] = createSignal<Record<string, ToolSetupPlan>>({});
  const [toolPlanBusy, setToolPlanBusy] = createSignal("");
  const [toolQuery, setToolQuery] = createSignal("");
  const [toolCategory, setToolCategory] = createSignal("all");
  const visibleDeveloperTools = createMemo(() => DEVELOPER_TOOL_CATALOG.filter((tool) => {
    const query = toolQuery().trim().toLowerCase();
    const matchesQuery = !query || [tool.name, tool.id, tool.purpose, tool.category, tool.command ?? ""].some((value) => value.toLowerCase().includes(query));
    return matchesQuery && (toolCategory() === "all" || (toolCategory() === "cli" ? tool.kind === "cli" : tool.category === toolCategory()));
  }));
  const [localRuntimes, setLocalRuntimes] = createSignal<LocalRuntime[]>([]);
  const [installedModels, setInstalledModels] = createSignal<InstalledModel[]>([]);
  const [selectedGguf, setSelectedGguf] = createSignal("");
  const [llamaPort, setLlamaPort] = createSignal("8080");
  const [localAiPort, setLocalAiPort] = createSignal("8080");
  const [llamaContext, setLlamaContext] = createSignal("4096");
  const [llamaGpuLayers, setLlamaGpuLayers] = createSignal("99");
  const [llamaServerState, setLlamaServerState] = createSignal<LlamaServerState>({ running: false, port: 8080, modelId: "", executable: "", log: "" });
  const [llamaBusy, setLlamaBusy] = createSignal(false);
  const [llamaMessage, setLlamaMessage] = createSignal("");
  const [modelSearchQuery, setModelSearchQuery] = createSignal("abliterated coder");
  const [modelCandidates, setModelCandidates] = createSignal<ModelCandidate[]>([]);
  const [artifactRepository, setArtifactRepository] = createSignal("");
  const [artifactCandidates, setArtifactCandidates] = createSignal<HuggingFaceArtifact[]>([]);
  const [artifactBusy, setArtifactBusy] = createSignal(false);
  const [downloadBusy, setDownloadBusy] = createSignal("");
  const [downloadStatus, setDownloadStatus] = createSignal("");
  let activeModelDownload: AbortController | undefined;
  const [gameModelCandidates, setGameModelCandidates] = createSignal<GameModelCandidate[]>([]);
  const [modelSearchBusy, setModelSearchBusy] = createSignal(false);
  const [robloxMcpEnabled, setRobloxMcpEnabled] = createSignal(false);
  const [unrealMcpEnabled, setUnrealMcpEnabled] = createSignal(false);
  const [idaMcpEnabled, setIdaMcpEnabled] = createSignal(false);
  const [ghidraMcpEnabled, setGhidraMcpEnabled] = createSignal(false);
  const [ghidraMcpPort, setGhidraMcpPort] = createSignal("8081");
  const [idaMcpPort, setIdaMcpPort] = createSignal("13337");
  const [idaMcpEndpointPath, setIdaMcpEndpointPath] = createSignal<"/mcp" | "/sse">("/mcp");
  const [klipyAppKey, setKlipyAppKey] = createSignal("");
  const [klipyConfigured, setKlipyConfigured] = createSignal(false);
  const [klipyQuery, setKlipyQuery] = createSignal("");
  const [klipyKind, setKlipyKind] = createSignal<"gifs" | "stickers" | "memes" | "clips">("gifs");
  const [klipyBusy, setKlipyBusy] = createSignal(false);
  const [klipyPage, setKlipyPage] = createSignal(1);
  const [klipyHasMore, setKlipyHasMore] = createSignal(false);
  const [klipyItems, setKlipyItems] = createSignal<{ id: string; title: string; slug?: string; previewUrl?: string; mediaUrl?: string; kind: "gifs" | "stickers" | "memes" | "clips" }[]>([]);
  const [klipyFavorites, setKlipyFavorites] = createSignal<{ id: string; title: string; slug?: string; previewUrl?: string; mediaUrl?: string; kind: "gifs" | "stickers" | "memes" | "clips"; savedAt: number }[]>([]);
  const [klipyTimelineDuration, setKlipyTimelineDuration] = createSignal("3");
  const [virusTotalApiKey, setVirusTotalApiKey] = createSignal("");
  const [virusTotalConfigured, setVirusTotalConfigured] = createSignal(false);
  const [malwareBazaarApiKey, setMalwareBazaarApiKey] = createSignal("");
  const [malwareBazaarConfigured, setMalwareBazaarConfigured] = createSignal(false);
  const [threatIntelHash, setThreatIntelHash] = createSignal("");
  const [threatIntelProvider, setThreatIntelProvider] = createSignal<"virustotal" | "malwarebazaar">("virustotal");
  const [threatIntelBusy, setThreatIntelBusy] = createSignal(false);
  const [threatIntelResult, setThreatIntelResult] = createSignal<Awaited<ReturnType<ReturnType<typeof getRouter>["lookupThreatIntel"]>> | undefined>();
  const [cveId, setCveId] = createSignal("");
  const [cveBusy, setCveBusy] = createSignal(false);
  const [cveResult, setCveResult] = createSignal<{ cveId: string; found: boolean; description?: string; severity?: string; score?: number; vector?: string; published?: string; lastModified?: string; weaknesses: string[]; references: string[] } | undefined>();
  const [binaryAuditFile, setBinaryAuditFile] = createSignal("");
  const [binaryAuditFormat, setBinaryAuditFormat] = createSignal("");
  const [binaryAuditArchitecture, setBinaryAuditArchitecture] = createSignal("");
  const [binaryAuditTarget, setBinaryAuditTarget] = createSignal<"application" | "firmware" | "library" | "unknown">("unknown");
  const [binaryAuditEntryPoint, setBinaryAuditEntryPoint] = createSignal("");
  const [binaryAuditImports, setBinaryAuditImports] = createSignal("");
  const [binaryAuditPlan, setBinaryAuditPlan] = createSignal<Awaited<ReturnType<ReturnType<typeof getRouter>["createBinaryAuditPlan"]>> | undefined>();
  const [binaryAuditAgentBrief, setBinaryAuditAgentBrief] = createSignal("");
  const [binaryAuditBusy, setBinaryAuditBusy] = createSignal(false);
  const [binaryAuditFindingsJson, setBinaryAuditFindingsJson] = createSignal("[]");
  const [binaryAuditAgentResultJson, setBinaryAuditAgentResultJson] = createSignal("");
  const [binaryAuditFindingFilter, setBinaryAuditFindingFilter] = createSignal<"all" | "needs-review" | "confirmed" | "false-positive">("all");
  const parsedBinaryAuditFindings = createMemo<BinaryAuditFindingDraft[]>(() => {
    try {
      const parsed: unknown = JSON.parse(binaryAuditFindingsJson());
      return Array.isArray(parsed) ? parsed.filter((item): item is BinaryAuditFindingDraft => !!item && typeof item === "object" && typeof (item as BinaryAuditFindingDraft).id === "string" && typeof (item as BinaryAuditFindingDraft).title === "string") : [];
    } catch { return []; }
  });
  const binaryAuditFindingsJsonError = createMemo(() => {
    try {
      const parsed: unknown = JSON.parse(binaryAuditFindingsJson());
      if (!Array.isArray(parsed)) return "The evidence log must be a JSON array.";
      const invalidIndex = parsed.findIndex((item) => !item || typeof item !== "object" || Array.isArray(item) || typeof (item as Record<string, unknown>).id !== "string" || typeof (item as Record<string, unknown>).title !== "string");
      return invalidIndex >= 0 ? `Finding ${invalidIndex + 1} needs a string ID and title.` : "";
    } catch { return "The evidence log is not valid JSON."; }
  });
  const filteredBinaryAuditFindings = createMemo(() => parsedBinaryAuditFindings().filter((finding) => binaryAuditFindingFilter() === "all" || finding.status === binaryAuditFindingFilter()));
  const duplicateBinaryAuditFindingIds = createMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const finding of parsedBinaryAuditFindings()) {
      if (seen.has(finding.id)) duplicates.add(finding.id);
      else seen.add(finding.id);
    }
    return [...duplicates];
  });
  const binaryAuditFindingCounts = createMemo(() => {
    const findings = parsedBinaryAuditFindings();
    return { total: findings.length, needsReview: findings.filter((finding) => finding.status === "needs-review").length, confirmed: findings.filter((finding) => finding.status === "confirmed").length, falsePositive: findings.filter((finding) => finding.status === "false-positive").length };
  });
  const binaryAuditCaseDisposition = (findings: { status: "needs-review" | "confirmed" | "false-positive" }[]) => {
    const confirmed = findings.filter((finding) => finding.status === "confirmed").length;
    const needsReview = findings.filter((finding) => finding.status === "needs-review").length;
    const falsePositives = findings.filter((finding) => finding.status === "false-positive").length;
    return `${confirmed} confirmed · ${needsReview} needs review · ${falsePositives} false positives`;
  };
  const [binaryScannerKind, setBinaryScannerKind] = createSignal<"yara-x" | "capa" | "detect-it-easy" | "binwalk">("yara-x");
  const [binaryScannerJson, setBinaryScannerJson] = createSignal("");
  const [binaryScannerStatus, setBinaryScannerStatus] = createSignal<Awaited<ReturnType<ReturnType<typeof getRouter>["getBinaryScannerStatus"]>> | undefined>();
  const [binaryScanProfileId, setBinaryScanProfileId] = createSignal<"quick-triage" | "deep-static" | "firmware-review">("quick-triage");
  const [binaryScanProfile, setBinaryScanProfile] = createSignal<Awaited<ReturnType<ReturnType<typeof getRouter>["resolveBinaryScanProfile"]>> | undefined>();

  const [binaryAuditReport, setBinaryAuditReport] = createSignal("");
  const [binaryAuditCases, setBinaryAuditCases] = createSignal<{ id: string; name: string; createdAt: number; updatedAt: number; plan: { fileName: string; format?: string; architecture?: string; target?: "application" | "firmware" | "library" | "unknown"; entryPoint?: string; imports?: string[] }; findings: { id: string; title: string; severity: "info" | "low" | "moderate" | "high" | "critical"; confidence: "low" | "medium" | "high"; status: "needs-review" | "confirmed" | "false-positive"; reviewRationale?: string; address?: string; description: string; evidence: string[]; impact?: string; recommendation?: string }[]; notes: string[]; report?: string; reviewStatus?: "not-reviewed" | "in-review" | "reviewed" }[]>([]);
  const [binaryAuditCaseName, setBinaryAuditCaseName] = createSignal("");
  const [binaryAuditCaseId, setBinaryAuditCaseId] = createSignal("");
  const [binaryAuditCaseNotes, setBinaryAuditCaseNotes] = createSignal("");
  const [binaryAuditTransfer, setBinaryAuditTransfer] = createSignal("");
  const [binaryAuditCaseSearch, setBinaryAuditCaseSearch] = createSignal("");
  const [binaryAuditCaseReviewFilter, setBinaryAuditCaseReviewFilter] = createSignal<BinaryAuditCaseReviewFilter>("all");
  const [binaryAuditCaseFindingFilter, setBinaryAuditCaseFindingFilter] = createSignal<BinaryAuditCaseFindingFilter>("all");
  const [binaryAuditCaseSort, setBinaryAuditCaseSort] = createSignal<BinaryAuditCaseSort>("updated-desc");
  const [binaryAuditCaseReviewStatus, setBinaryAuditCaseReviewStatus] = createSignal<"not-reviewed" | "in-review" | "reviewed">("not-reviewed");
  const binaryAuditCaseDispositionCounts = createMemo(() => countBinaryAuditCasesByDisposition(binaryAuditCases()));
  const filteredBinaryAuditCases = createMemo(() => queryBinaryAuditCases(binaryAuditCases(), {
    search: binaryAuditCaseSearch(),
    reviewStatus: binaryAuditCaseReviewFilter(),
    findingStatus: binaryAuditCaseFindingFilter(),
    sort: binaryAuditCaseSort(),
  }));


  const [elevenLabsMcpEnabled, setElevenLabsMcpEnabled] = createSignal(false);
  const [githubMcpEnabled, setGitHubMcpEnabled] = createSignal(false);
  const [mcpServerStatuses, setMcpServerStatuses] = createSignal<McpServerStatus[]>([]);
  const [comfyUiDashboard, setComfyUiDashboard] = createSignal<ComfyUiDashboard>();
  const [comfyUiBusy, setComfyUiBusy] = createSignal(false);
  const [comfyUiHistoryQuery, setComfyUiHistoryQuery] = createSignal("");
  const [comfyUiHistoryState, setComfyUiHistoryState] = createSignal("all");
  const [comfyUiHistoryKind, setComfyUiHistoryKind] = createSignal("all");
  const [comfyUiCatalog, setComfyUiCatalog] = createSignal<ComfyUiCatalog>();
  const [comfyUiHardware, setComfyUiHardware] = createSignal<ComfyUiHardwareReport>();
  const [comfyUiHardwareBusy, setComfyUiHardwareBusy] = createSignal(false);
  const [comfyUiHardwareMessage, setComfyUiHardwareMessage] = createSignal("");
  const [comfyUiResourceModel, setComfyUiResourceModel] = createSignal("");
  const [comfyUiResourceVram, setComfyUiResourceVram] = createSignal("");
  const [comfyUiResourceRam, setComfyUiResourceRam] = createSignal("");
  const [comfyUiResourceProfileMessage, setComfyUiResourceProfileMessage] = createSignal("");
  const [comfyUiResourceBundleSource, setComfyUiResourceBundleSource] = createSignal("");
  const [comfyUiResourceBundleExport, setComfyUiResourceBundleExport] = createSignal("");
  const comfyUiResourceProfiles = () => comfyUiModelResourceProfilesStore.value?.profiles ?? [];
  const [comfyUiCatalogBusy, setComfyUiCatalogBusy] = createSignal(false);
  const [comfyUiRequiredExtensionSource, setComfyUiRequiredExtensionSource] = createSignal("[]");
  const [comfyUiInstalledExtensionSource, setComfyUiInstalledExtensionSource] = createSignal("[]");
  const [comfyUiInstalledExtensionCatalogComplete, setComfyUiInstalledExtensionCatalogComplete] = createSignal(false);
  const [comfyUiExtensionDiagnostics, setComfyUiExtensionDiagnostics] = createSignal<ComfyUiExtensionDiagnostic[]>([]);
  const [comfyUiExtensionMessage, setComfyUiExtensionMessage] = createSignal("");
  const [comfyUiExtensionBusy, setComfyUiExtensionBusy] = createSignal(false);
  const [comfyUiCatalogKind, setComfyUiCatalogKind] = createSignal("all");
  const [comfyUiWorkflowSource, setComfyUiWorkflowSource] = createSignal("");
  const [comfyUiWorkflowPresetName, setComfyUiWorkflowPresetName] = createSignal("");
  const [comfyUiWorkflowBundleSource, setComfyUiWorkflowBundleSource] = createSignal("");
  const [comfyUiWorkflowBundleExport, setComfyUiWorkflowBundleExport] = createSignal("");
  const [comfyUiWorkflowReport, setComfyUiWorkflowReport] = createSignal<ComfyUiWorkflowReport>();
  const [comfyUiWorkflowBusy, setComfyUiWorkflowBusy] = createSignal(false);
  const [comfyUiWorkflowMessage, setComfyUiWorkflowMessage] = createSignal("");
  const [comfyUiWorkflowSubmitBusy, setComfyUiWorkflowSubmitBusy] = createSignal(false);
  const [comfyUiWorkflowPromptId, setComfyUiWorkflowPromptId] = createSignal("");
  const [comfyUiPortabilityExport, setComfyUiPortabilityExport] = createSignal("");
  const [comfyUiWorkflowPackageSource, setComfyUiWorkflowPackageSource] = createSignal("");
  const [comfyUiWorkflowPackageExport, setComfyUiWorkflowPackageExport] = createSignal("");
  const comfyUiWorkflowPresets = () => comfyUiWorkflowLibraryStore.value?.workflows ?? [];
  const comfyUiEditableFields = createMemo(() => {
    try { return listComfyUiWorkflowEditableInputs(JSON.parse(comfyUiWorkflowSource())); }
    catch { return []; }
  });
  const comfyUiModelFields = createMemo(() => {
    if (!comfyUiCatalog()?.available) return [];
    try { return listComfyUiWorkflowModelInputs(JSON.parse(comfyUiWorkflowSource()), comfyUiCatalog()?.selectors ?? []); }
    catch { return []; }
  });
  const comfyUiModelReport = createMemo<ComfyUiWorkflowModelReport | undefined>(() => {
    try {
      const workflow = JSON.parse(comfyUiWorkflowSource());
      const catalog = comfyUiCatalog();
      return inspectComfyUiWorkflowModels(workflow, catalog?.available ? catalog.selectors : undefined);
    } catch { return undefined; }
  });
  const comfyUiPortabilityReport = createMemo(() => {
    try {
      const catalog = comfyUiCatalog();
      return createComfyUiWorkflowPortabilityReport(
        JSON.parse(comfyUiWorkflowSource()),
        catalog?.available ? Object.fromEntries(catalog.nodeTypes.map((nodeType) => [nodeType, {}])) : undefined,
        catalog?.available ? catalog.selectors : undefined,
        !!catalog && !catalog.available,
      );
    } catch { return undefined; }
  });
  const exportComfyUiWorkflowHandoffPackage = () => {
    try {
      const report = comfyUiPortabilityReport();
      if (!report) throw new Error("Import a valid API-format workflow before exporting a handoff package.");
      setComfyUiWorkflowPackageExport(exportComfyUiWorkflowPackage(comfyUiWorkflowSource(), report));
      setComfyUiWorkflowMessage("Workflow handoff package prepared. It includes workflow JSON, node/model requirements, and the current portability snapshot.");
    } catch (cause) {
      setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Could not export the workflow handoff package.");
    }
  };
  const loadComfyUiWorkflowHandoffPackage = () => {
    try {
      const imported = importComfyUiWorkflowPackage(comfyUiWorkflowPackageSource());
      setComfyUiWorkflowSource(imported.workflow.source);
      setComfyUiWorkflowPackageSource("");
      setComfyUiWorkflowPackageExport("");
      setComfyUiPortabilityExport("");
      setComfyUiWorkflowMessage("Validated workflow package loaded into the editor. Nothing was submitted to ComfyUI and no extensions or models were installed.");
    } catch (cause) {
      setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Could not import the workflow handoff package.");
    }
  };
  const prepareComfyUiPortabilityExport = () => {
    try {
      const report = comfyUiPortabilityReport();
      if (!report) throw new Error("Import a valid API-format workflow before exporting its portability report.");
      setComfyUiPortabilityExport(exportComfyUiWorkflowPortabilityReport(report));
    } catch (cause) {
      setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Could not export the portability report.");
    }
  };
  const [promptQuery, setPromptQuery] = createSignal("");
  const [promptCategoryFilter, setPromptCategoryFilter] = createSignal<"all" | PromptCategory>("all");
  const [comfyUiPromptTarget, setComfyUiPromptTarget] = createSignal("");
  const [promptName, setPromptName] = createSignal("");
  const [promptCategory, setPromptCategory] = createSignal<PromptCategory>("general");
  const [promptText, setPromptText] = createSignal("");
  const [promptTags, setPromptTags] = createSignal("");
  const [editingPromptId, setEditingPromptId] = createSignal("");
  const promptTemplates = () => promptLibraryStore.value?.templates ?? [];
  const visiblePrompts = createMemo(() => {
    const query = promptQuery().trim().toLocaleLowerCase();
    return promptTemplates().filter((item) => (promptCategoryFilter() === "all" || item.category === promptCategoryFilter()) && (!query || [item.name, item.prompt, ...item.tags].some((value) => value.toLocaleLowerCase().includes(query))))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt - a.updatedAt);
  });
  const [mediaTitle, setMediaTitle] = createSignal("New short-form project");
  const [mediaPlatform, setMediaPlatform] = createSignal<"youtube-shorts" | "tiktok">("youtube-shorts");
  const [mediaDuration, setMediaDuration] = createSignal("45");
  const [mediaOutput, setMediaOutput] = createSignal("exports/short-form");
  const [mediaScript, setMediaScript] = createSignal("");
  const [mediaSource, setMediaSource] = createSignal("assets/source.mp4");
  const [mediaBrowsePath, setMediaBrowsePath] = createSignal("");
  const [mediaWorkspaceEntries, setMediaWorkspaceEntries] = createSignal<string[]>([]);
  const [mediaWorkspaceSelection, setMediaWorkspaceSelection] = createSignal("");
  const [pendingMediaRelink, setPendingMediaRelink] = createSignal<{ trackId: string; clipId: string }>();
  const [mediaBrowseMessage, setMediaBrowseMessage] = createSignal("");
  const [mediaVoicePath, setMediaVoicePath] = createSignal("stems/voiceover.wav");
  const [mediaMusicPath, setMediaMusicPath] = createSignal("stems/music.wav");
  const [mediaCaptionsPath, setMediaCaptionsPath] = createSignal("captions/subtitles.srt");
  const [mediaSfxPath, setMediaSfxPath] = createSignal("stems/sound-effects.wav");
  const [mediaVisualPath, setMediaVisualPath] = createSignal("visuals/generated.mp4");
  const [mediaIncludeVoice, setMediaIncludeVoice] = createSignal(true);
  const [mediaIncludeCaptions, setMediaIncludeCaptions] = createSignal(true);
  const [mediaIncludeMusic, setMediaIncludeMusic] = createSignal(true);
  const [mediaIncludeSfx, setMediaIncludeSfx] = createSignal(false);
  const [mediaIncludeVisuals, setMediaIncludeVisuals] = createSignal(false);
  const mediaProjectPreview = createMemo<{ plan?: ReturnType<typeof createMediaProjectPlan>; error?: string }>(() => {
    try {
      return { plan: createMediaProjectPlan({
        title: mediaTitle(), platform: mediaPlatform(), outputDirectory: mediaOutput(), durationSeconds: Number(mediaDuration()),
        script: mediaScript(), sourceVideo: mediaSource().trim() ? mediaSource() : undefined,
        voiceoverPath: mediaIncludeVoice() ? mediaVoicePath() : undefined,
        musicPath: mediaIncludeMusic() ? mediaMusicPath() : undefined,
        captionsPath: mediaIncludeCaptions() ? mediaCaptionsPath() : undefined,
        soundEffectPaths: mediaIncludeSfx() ? [mediaSfxPath()] : [],
        visualAssetPaths: mediaIncludeVisuals() ? [mediaVisualPath()] : [],
        includeVoiceover: mediaIncludeVoice(), includeCaptions: mediaIncludeCaptions(), includeMusic: mediaIncludeMusic(),
        includeSoundEffects: mediaIncludeSfx(), includeGeneratedVisuals: mediaIncludeVisuals(),
      }) };
    } catch (cause) { return { error: cause instanceof Error ? cause.message : "Project settings are invalid." }; }
  });
  const [smartCutLog, setSmartCutLog] = createSignal("");
  const [smartCutLeading, setSmartCutLeading] = createSignal("0.12");
  const [smartCutTrailing, setSmartCutTrailing] = createSignal("0.18");
  const [smartCutMinimum, setSmartCutMinimum] = createSignal("0.25");
  const [smartCutMinimumGap, setSmartCutMinimumGap] = createSignal("0.08");
  const [smartCutSegments, setSmartCutSegments] = createSignal<Array<{ startSeconds: number; endSeconds: number; durationSeconds: number }>>([]);
  const [smartCutError, setSmartCutError] = createSignal("");
  const [fillerTranscriptJson, setFillerTranscriptJson] = createSignal("");
  const [transcriptSelectedIndex, setTranscriptSelectedIndex] = createSignal(-1);
  const [transcriptEditText, setTranscriptEditText] = createSignal("");
  const [transcriptEditSpeaker, setTranscriptEditSpeaker] = createSignal("");
  const [transcriptEditStart, setTranscriptEditStart] = createSignal("");
  const [transcriptEditEnd, setTranscriptEditEnd] = createSignal("");
  const [transcriptSpeakerSource, setTranscriptSpeakerSource] = createSignal("");
  const [transcriptSpeakerTarget, setTranscriptSpeakerTarget] = createSignal("");
  const [transcriptSpeakerRename, setTranscriptSpeakerRename] = createSignal("");
  const transcriptSpeakers = createMemo(() => { try { return listTranscriptSpeakers(transcriptEditorWords()); } catch { return []; } });
  const [speakerProfileId, setSpeakerProfileId] = createSignal("");
  const [speakerProfileName, setSpeakerProfileName] = createSignal("");
  const [speakerProfileRole, setSpeakerProfileRole] = createSignal("");
  const [speakerProfileColor, setSpeakerProfileColor] = createSignal("#7c5cff");
  const [speakerProfileVoiceNotes, setSpeakerProfileVoiceNotes] = createSignal("");
  const [speakerProfileJson, setSpeakerProfileJson] = createSignal("");
  const [speakerProfileError, setSpeakerProfileError] = createSignal("");
  const savedSpeakerProfiles = () => transcriptSpeakerProfilesStore.value?.profiles ?? [];
  const speakerDisplayNames = () => Object.fromEntries(savedSpeakerProfiles().map((profile) => [profile.id, profile.displayName]));
  const loadSpeakerProfile = (id: string) => {
    setSpeakerProfileId(id);
    const profile = savedSpeakerProfiles().find((entry) => entry.id === id);
    setSpeakerProfileName(profile?.displayName ?? id);
    setSpeakerProfileRole(profile?.role ?? "");
    setSpeakerProfileColor(profile?.color ?? "#7c5cff");
    setSpeakerProfileVoiceNotes(profile?.voiceNotes ?? "");
    setSpeakerProfileError("");
  };
  const saveSpeakerProfile = () => {
    try {
      const library = upsertTranscriptSpeakerProfile(savedSpeakerProfiles(), {
        id: speakerProfileId(), displayName: speakerProfileName(), role: speakerProfileRole(),
        color: speakerProfileColor(), voiceNotes: speakerProfileVoiceNotes(),
      });
      transcriptSpeakerProfilesStore.set({ profiles: library.profiles });
      setSpeakerProfileError("");
      setMediaTimelineMessage("Saved speaker profile for " + speakerProfileId() + ".");
    } catch (cause) { setSpeakerProfileError(cause instanceof Error ? cause.message : "Could not save speaker profile."); }
  };
  const deleteSpeakerProfile = () => {
    try {
      const library = removeTranscriptSpeakerProfile(savedSpeakerProfiles(), speakerProfileId());
      transcriptSpeakerProfilesStore.set({ profiles: library.profiles });
      loadSpeakerProfile(speakerProfileId());
      setMediaTimelineMessage("Removed speaker profile metadata. Transcript words were not changed.");
    } catch (cause) { setSpeakerProfileError(cause instanceof Error ? cause.message : "Could not remove speaker profile."); }
  };
  const exportSpeakerProfiles = () => setSpeakerProfileJson(formatTranscriptSpeakerProfileLibrary(savedSpeakerProfiles()));
  const importSpeakerProfiles = () => {
    try {
      const imported = parseTranscriptSpeakerProfileLibrary(speakerProfileJson());
      const merged = new Map(savedSpeakerProfiles().map((profile) => [profile.id, profile]));
      for (const profile of imported.profiles) merged.set(profile.id, profile);
      const library = parseTranscriptSpeakerProfileLibrary({ version: 1, profiles: [...merged.values()] });
      transcriptSpeakerProfilesStore.set({ profiles: library.profiles });
      setSpeakerProfileError("");
      setMediaTimelineMessage("Imported " + imported.profiles.length + " speaker profiles.");
    } catch (cause) { setSpeakerProfileError(cause instanceof Error ? cause.message : "Could not import speaker profiles."); }
  };
  const transcriptEditorWords = createMemo(() => { try { return parseTranscriptSource(fillerTranscriptJson()); } catch { return []; } });
  const [fillerPlainText, setFillerPlainText] = createSignal("");
  const [fillerCsv, setFillerCsv] = createSignal("");
  const [fillerJsonExport, setFillerJsonExport] = createSignal("");
  const [fillerPlainTextTimestamps, setFillerPlainTextTimestamps] = createSignal(false);
  const [fillerPlainTextSpeakers, setFillerPlainTextSpeakers] = createSignal(false);
  const [fillerCutPlan, setFillerCutPlan] = createSignal<FillerCutPlan>();
  const [fillerCutError, setFillerCutError] = createSignal("");
  const [fillerCutPadding, setFillerCutPadding] = createSignal("0.04");
  const [fillerCutMergeGap, setFillerCutMergeGap] = createSignal("0.18");
  const [fillerCutWords, setFillerCutWords] = createSignal("um, uh, erm, er, ah");
  const [fillerCaptionVtt, setFillerCaptionVtt] = createSignal("");
  const [fillerCaptionSrt, setFillerCaptionSrt] = createSignal("");
  const [fillerCaptionError, setFillerCaptionError] = createSignal("");
  const [fillerCutSearch, setFillerCutSearch] = createSignal("");
  const fillerTranscriptMatches = createMemo(() => {
    const query = fillerCutSearch().trim();
    if (!query) return [];
    try { return searchTranscriptWords(parseTranscriptSource(fillerTranscriptJson()), query, 50); }
    catch { return []; }
  });
  const [mediaTracks, setMediaTracks] = createSignal<MediaTimelineTrack[]>([
    { id: "video-1", kind: "video", clips: [] },
    { id: "audio-1", kind: "audio", clips: [] },
    { id: "captions-1", kind: "caption", clips: [] },
  ]);
  const [mediaTimelineZoom, setMediaTimelineZoom] = createSignal(1);
  const [mediaSelectedClipIds, setMediaSelectedClipIds] = createSignal<string[]>([]);
  const [mediaSnapEnabled, setMediaSnapEnabled] = createSignal(true);
  const [mediaSnapGrid, setMediaSnapGrid] = createSignal("0.1");
  const [mediaSnapThreshold, setMediaSnapThreshold] = createSignal("0.2");
  const [mediaTimelineMessage, setMediaTimelineMessage] = createSignal("");
  const [mediaProjectFileBusy, setMediaProjectFileBusy] = createSignal(false);
  const [savedMediaProjects, setSavedMediaProjects] = createSignal<SavedMediaTimelineProject[]>([]);
  const [selectedSavedMediaProject, setSelectedSavedMediaProject] = createSignal("");
  const [savedMediaTemplates, setSavedMediaTemplates] = createSignal<SavedMediaTimelineTemplate[]>([]);
  const [selectedMediaTemplate, setSelectedMediaTemplate] = createSignal("");
  const [mediaTemplateName, setMediaTemplateName] = createSignal("");
  const [mediaTemplateJson, setMediaTemplateJson] = createSignal("");
  const [savedMediaRevisions, setSavedMediaRevisions] = createSignal<SavedMediaTimelineRevision[]>([]);
  const [selectedMediaRevision, setSelectedMediaRevision] = createSignal("");
  const [mediaProjectLibraryBusy, setMediaProjectLibraryBusy] = createSignal(false);
  const [mediaSourceAuditBusy, setMediaSourceAuditBusy] = createSignal(false);
  const [mediaSourceAuditMessage, setMediaSourceAuditMessage] = createSignal("");
  const [mediaRecoveryProject, setMediaRecoveryProject] = createSignal<SavedMediaTimelineProject>();
  const [mediaRecoveryReady, setMediaRecoveryReady] = createSignal(false);
  const [mediaRecoveryDecisionMade, setMediaRecoveryDecisionMade] = createSignal(false);
  const [mediaRecoveryMessage, setMediaRecoveryMessage] = createSignal("");
  const [mediaPlayhead, setMediaPlayhead] = createSignal(0);
  const [mediaPreviewPlaying, setMediaPreviewPlaying] = createSignal(false);
  const [mediaLocalPreview, setMediaLocalPreview] = createSignal<Record<string, { dataUrl: string; mimeType: string; sizeBytes: number }>>({});
  const loadLocalMediaPreview = async (clip: { clipId: string; source: string }) => {
    try {
      const result = await operator.readMediaPreview({ path: clip.source }, { signal: ctx.signal });
      setMediaLocalPreview((current) => ({ ...current, [clip.clipId]: result }));
      setMediaTimelineMessage("Local preview loaded (" + Math.round(result.sizeBytes / 1024) + " KiB).");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not load local media preview.");
    }
  };
  const refreshMediaTimelineTemplates = async () => {
    try {
      const result = await getRouter().listMediaTimelineTemplates({});
      setSavedMediaTemplates(result.templates);
      if (!result.templates.some((template) => template.id === selectedMediaTemplate())) setSelectedMediaTemplate("");
      setMediaTimelineMessage("Loaded " + result.templates.length + " reusable timeline templates.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not load timeline templates.");
    }
  };
  const createStarterMediaTimelineTemplates = async () => {
    const starters = [
      { name: "Vertical Short · 60s", durationSeconds: 60, tracks: [{ id: "video-main", kind: "video" }, { id: "video-overlay", kind: "video" }, { id: "voiceover", kind: "audio" }, { id: "music", kind: "audio" }, { id: "captions", kind: "caption" }] },
      { name: "Quick Tutorial · 90s", durationSeconds: 90, tracks: [{ id: "screen-recording", kind: "video" }, { id: "camera", kind: "video" }, { id: "narration", kind: "audio" }, { id: "music", kind: "audio" }, { id: "captions", kind: "caption" }] },
      { name: "Podcast · 120s", durationSeconds: 120, tracks: [{ id: "camera-a", kind: "video" }, { id: "camera-b", kind: "video" }, { id: "voice-a", kind: "audio" }, { id: "voice-b", kind: "audio" }, { id: "music", kind: "audio" }, { id: "captions", kind: "caption" }] },
    ] as const;
    setMediaProjectLibraryBusy(true);
    try {
      const existing = new Set(savedMediaTemplates().map((template) => template.name));
      const created: SavedMediaTimelineTemplate[] = [];
      for (const starter of starters) {
        if (existing.has(starter.name)) continue;
        const result = await getRouter().saveMediaTimelineTemplate({
          name: starter.name,
          durationSeconds: starter.durationSeconds,
          tracks: starter.tracks.map((track) => ({ ...track, clips: [] })),
        });
        created.push(result.template);
      }
      if (created.length) {
        setSavedMediaTemplates((current) => [...created, ...current.filter((item) => !created.some((added) => added.id === item.id))]);
        setSelectedMediaTemplate(created[0].id);
        setMediaTemplateName(created[0].name);
      }
      setMediaTimelineMessage(created.length ? "Added " + created.length + " starter layouts. Apply one to replace the current empty track structure." : "Starter layouts already exist in your library.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not create starter layouts.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const saveMediaTimelineTemplate = async () => {
    setMediaProjectLibraryBusy(true);
    try {
      const result = await getRouter().saveMediaTimelineTemplate({
        name: mediaTitle().trim().slice(0, 72) + " layout",
        durationSeconds: Number(mediaDuration()),
        tracks: mediaTracks(),
      });
      setSavedMediaTemplates((current) => [result.template, ...current.filter((item) => item.id !== result.template.id)]);
      setSelectedMediaTemplate(result.template.id);
      setMediaTimelineMessage("Saved reusable track layout. Media clips and source paths were not included.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not save timeline template.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const exportSelectedMediaTimelineTemplate = async () => {
    const id = selectedMediaTemplate();
    if (!id) return;
    setMediaProjectLibraryBusy(true);
    try {
      const result = await getRouter().exportMediaTimelineTemplate({ id });
      setMediaTemplateJson(result.json);
      setMediaTimelineMessage("Template JSON exported below. It contains track layout only, not clips or source media.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not export timeline template.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const importMediaTimelineTemplateJson = async () => {
    setMediaProjectLibraryBusy(true);
    try {
      const result = await getRouter().importMediaTimelineTemplate({ source: mediaTemplateJson() });
      setSavedMediaTemplates((current) => [result.template, ...current.filter((item) => item.id !== result.template.id)]);
      setSelectedMediaTemplate(result.template.id);
      setMediaTimelineMessage("Imported template: " + result.template.name + ". Review it in the template selector before applying.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not import timeline template.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const applyMediaTimelineTemplate = () => {
    const template = savedMediaTemplates().find((item) => item.id === selectedMediaTemplate());
    if (!template) return;
    setMediaTracks(template.tracks.map((track) => ({ ...track, clips: [] })));
    setMediaDuration(String(template.durationSeconds));
    setMediaSelectedClipIds([]);
    setMediaPlayhead(0);
    setMediaTitle(template.name.replace(/ layout$/, ""));
    setMediaTimelineMessage("Applied template scaffold with empty tracks. Existing timeline content was replaced; add your media clips.");
  };
  const renameMediaTimelineTemplate = async () => {
    const template = savedMediaTemplates().find((item) => item.id === selectedMediaTemplate());
    const name = mediaTemplateName().trim();
    if (!template) return;
    if (!name || name.length > 80) {
      setMediaTimelineMessage("Enter a template name between 1 and 80 characters.");
      return;
    }
    setMediaProjectLibraryBusy(true);
    try {
      const result = await getRouter().saveMediaTimelineTemplate({
        id: template.id,
        name,
        durationSeconds: template.durationSeconds,
        tracks: template.tracks.map((track) => ({ ...track, clips: [] })),
      });
      setSavedMediaTemplates((current) => [result.template, ...current.filter((item) => item.id !== result.template.id)]);
      setMediaTemplateName(result.template.name);
      setMediaTimelineMessage("Renamed template. Its track layout and creation history were preserved.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not rename timeline template.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const duplicateMediaTimelineTemplate = async () => {
    const id = selectedMediaTemplate();
    if (!id) return;
    setMediaProjectLibraryBusy(true);
    try {
      const result = await getRouter().duplicateMediaTimelineTemplate({ id });
      setSavedMediaTemplates((current) => [result.template, ...current.filter((item) => item.id !== result.template.id)]);
      setSelectedMediaTemplate(result.template.id);
      setMediaTimelineMessage("Created an independent template copy. No media clips or source paths were copied.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not duplicate timeline template.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const deleteMediaTimelineTemplate = async () => {
    const id = selectedMediaTemplate();
    if (!id) return;
    setMediaProjectLibraryBusy(true);
    try {
      await getRouter().removeMediaTimelineTemplate({ id });
      setSavedMediaTemplates((current) => current.filter((item) => item.id !== id));
      setSelectedMediaTemplate("");
      setMediaTimelineMessage("Timeline template deleted.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not delete timeline template.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const auditCurrentMediaProjectSources = async () => {
    if (mediaSourceAuditBusy()) return;
    setMediaSourceAuditBusy(true);
    setMediaSourceAuditMessage("Checking timeline source files in the selected workspace…");
    try {
      const sources = [...new Set(mediaTracks().flatMap((track) => track.clips.map((clip) => clip.source)))];
      const paths = sources.map((source) => {
        const normalized = source.replace(/\\/g, "/");
        const parts = normalized.split("/").filter(Boolean);
        const fileName = parts.pop() ?? "";
        return { source, parent: parts.join("/") || ".", fileName };
      });
      const directories = [...new Set(paths.map((path) => path.parent))];
      const listings = new Map<string, readonly string[] | null>();
      await Promise.all(directories.map(async (directory) => {
        try {
          listings.set(directory, await operator.listWorkspaceFiles({ path: directory }, { signal: ctx.signal }));
        } catch {
          listings.set(directory, null);
        }
      }));
      const available: string[] = [];
      const missing: string[] = [];
      const unknown: string[] = [];
      for (const path of paths) {
        const entries = listings.get(path.parent);
        if (!path.fileName || entries === null || entries === undefined) unknown.push(path.source);
        else if (entries.includes(path.fileName)) available.push(path.source);
        else missing.push(path.source);
      }
      const preview = (items: string[]) => items.slice(0, 4).join(", ") + (items.length > 4 ? " …" : "");
      const details = [
        available.length + " available",
        missing.length + " missing" + (missing.length ? ": " + preview(missing) : ""),
        unknown.length + " not checked" + (unknown.length ? ": " + preview(unknown) : ""),
      ].join(" · ");
      setMediaSourceAuditMessage("Source audit: " + details + ". No project paths or files were changed.");
    } catch (cause) {
      setMediaSourceAuditMessage(cause instanceof Error ? cause.message : "Could not audit timeline sources.");
    } finally {
      setMediaSourceAuditBusy(false);
    }
  };
  const refreshSavedMediaProjects = async () => {
    try {
      const result = await getRouter().listMediaTimelineProjects({});
      setSavedMediaProjects(result.projects);
      if (result.recovery) {
        setMediaRecoveryProject(result.recovery);
        setMediaRecoveryMessage("A recovery snapshot from " + new Date(result.recovery.updatedAt).toLocaleString() + " is available.");
      } else {
        setMediaRecoveryProject(undefined);
        setMediaRecoveryDecisionMade(true);
      }
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not load saved projects.");
    }
  };
  const saveCurrentMediaProject = async () => {
    setMediaProjectLibraryBusy(true);
    try {
      const result = await getRouter().saveMediaTimelineProject({
        ...(selectedSavedMediaProject() ? { id: selectedSavedMediaProject() } : {}),
        name: mediaTitle(),
        durationSeconds: Number(mediaDuration()),
        tracks: mediaTracks(),
      });
      setSelectedSavedMediaProject(result.project.id);
      setSavedMediaProjects((current) => [result.project, ...current.filter((item) => item.id !== result.project.id)]);
      await refreshMediaProjectRevisions();
      setMediaTimelineMessage("Project saved to Wicked Code. Its previous version is available in project history.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not save project.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const duplicateSavedMediaProject = async () => {
    const id = selectedSavedMediaProject();
    if (!id) return;
    setMediaProjectLibraryBusy(true);
    try {
      const source = savedMediaProjects().find((item) => item.id === id);
      const result = await getRouter().duplicateMediaTimelineProject({ id });
      setSavedMediaProjects((current) => [result.project, ...current.filter((item) => item.id !== result.project.id)]);
      setSelectedSavedMediaProject(result.project.id);
      setSavedMediaRevisions([]);
      setSelectedMediaRevision("");
      setMediaTimelineMessage("Created independent copy: " + result.project.name + ". The original project was not changed.");
      if (source) setMediaTitle(source.name + " copy");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not duplicate project.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const openSavedMediaProject = async () => {
    const project = savedMediaProjects().find((item) => item.id === selectedSavedMediaProject());
    if (!project) return;
    setMediaTracks(project.timeline.tracks);
    setMediaDuration(String(project.timeline.durationSeconds));
    setMediaTitle(project.name);
    setMediaSelectedClipIds([]);
    setMediaPlayhead(0);
    setMediaTimelineMessage("Restored saved project. Verify that referenced media files are available.");
    void refreshMediaProjectRevisions();
  };
  const refreshMediaProjectRevisions = async () => {
    const projectId = selectedSavedMediaProject();
    if (!projectId) { setSavedMediaRevisions([]); setSelectedMediaRevision(""); return; }
    try {
      const result = await getRouter().listMediaTimelineProjectRevisions({ projectId });
      setSavedMediaRevisions(result.revisions);
      setSelectedMediaRevision(result.revisions[0]?.id ?? "");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not load project history.");
    }
  };
  const restoreMediaProjectRevision = async () => {
    const projectId = selectedSavedMediaProject();
    const revisionId = selectedMediaRevision();
    if (!projectId || !revisionId) return;
    setMediaProjectLibraryBusy(true);
    try {
      const result = await getRouter().restoreMediaTimelineProjectRevision({ projectId, revisionId });
      setMediaTracks(result.project.timeline.tracks);
      setMediaDuration(String(result.project.timeline.durationSeconds));
      setMediaTitle(result.project.name);
      setMediaSelectedClipIds([]);
      setMediaPlayhead(0);
      setSavedMediaProjects((current) => current.map((item) => item.id === result.project.id ? result.project : item));
      setMediaTimelineMessage("Restored an earlier revision. Your previous current version was also preserved in history.");
      await refreshMediaProjectRevisions();
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not restore project revision.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const deleteSavedMediaProject = async () => {
    const id = selectedSavedMediaProject();
    if (!id) return;
    setMediaProjectLibraryBusy(true);
    try {
      await getRouter().removeMediaTimelineProject({ id });
      setSavedMediaProjects((current) => current.filter((item) => item.id !== id));
      setSelectedSavedMediaProject("");
      setSavedMediaRevisions([]);
      setSelectedMediaRevision("");
      setMediaTimelineMessage("Saved project and its revision history deleted.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not delete saved project.");
    } finally {
      setMediaProjectLibraryBusy(false);
    }
  };
  const exportMediaTimelineFile = () => {
    try {
      const serialized = exportMediaTimelineProject(Number(mediaDuration()), mediaTracks());
      const blob = new Blob([serialized], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "wicked-media-timeline-" + new Date().toISOString().slice(0, 10) + ".json";
      anchor.click();
      URL.revokeObjectURL(url);
      setMediaTimelineMessage("Timeline project exported. Source media remains in its original locations.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not export timeline project.");
    }
  };
  const analyzeSmartCut = () => {
    try {
      const duration = Number(mediaDuration());
      const silence = parseSilenceDetectionLog(smartCutLog(), duration);
      const segments = createSmartCutSegments(duration, silence, {
        leadingPaddingSeconds: Number(smartCutLeading()),
        trailingPaddingSeconds: Number(smartCutTrailing()),
        minimumClipSeconds: Number(smartCutMinimum()),
        minimumGapSeconds: Number(smartCutMinimumGap()),
      });
      setSmartCutSegments(segments);
      setSmartCutError("");
      setMediaTimelineMessage("Smart Cut proposed " + segments.length + " keep segments. Review before adding them to the timeline.");
    } catch (cause) {
      setSmartCutSegments([]);
      setSmartCutError(cause instanceof Error ? cause.message : "Could not analyze silence log.");
    }
  };
  const analyzeFillerWordCuts = () => {
    try {
      const source = fillerTranscriptJson();
      if (!source.trim() || source.length > 5_000_000) throw new Error("Paste word-level transcript JSON (maximum 5 MB).");
      const words = parseTranscriptSource(source);
      const plan = createFillerWordCutPlan(Number(mediaDuration()), words, {
        paddingSeconds: Number(fillerCutPadding()),
        mergeGapSeconds: Number(fillerCutMergeGap()),
        fillerWords: fillerCutWords().split(",").map((word) => word.trim()).filter(Boolean),
      });
      setFillerCutPlan(plan);
      setFillerCutError("");
      setMediaTimelineMessage("Found " + plan.cuts.length + " filler-word cut suggestions. Review each range before adding the montage track.");
    } catch (cause) {
      setFillerCutPlan(undefined);
      setFillerCutError(cause instanceof Error ? cause.message : "Could not analyze transcript timestamps.");
    }
  };
  const [fillerCaptionMaxWords, setFillerCaptionMaxWords] = createSignal("8");
  const [fillerCaptionMaxSeconds, setFillerCaptionMaxSeconds] = createSignal("5");
  const [fillerCaptionMaxCharacters, setFillerCaptionMaxCharacters] = createSignal("42");
  const [fillerCaptionTimeOffset, setFillerCaptionTimeOffset] = createSignal("0");
  const [fillerCaptionBreakPunctuation, setFillerCaptionBreakPunctuation] = createSignal(true);
  const [fillerCaptionIncludeSpeakers, setFillerCaptionIncludeSpeakers] = createSignal(false);
  const transcriptCaptionOptions = () => ({ maxWordsPerCue: Number(fillerCaptionMaxWords()), maxCueSeconds: Number(fillerCaptionMaxSeconds()), maxCharactersPerCue: Number(fillerCaptionMaxCharacters()), timeOffsetSeconds: Number(fillerCaptionTimeOffset()), breakOnPunctuation: fillerCaptionBreakPunctuation(), includeSpeakerLabels: fillerCaptionIncludeSpeakers(), speakerDisplayNames: speakerDisplayNames() });
  const generatePlainTextTranscript = () => {
    try {
      const source = fillerTranscriptJson();
      if (!source.trim() || source.length > 5_000_000) throw new Error("Paste word-level transcript JSON (maximum 5 MB).");
      const words = parseTranscriptSource(source);
      setFillerPlainText(formatTranscriptAsPlainText(words, { includeTimestamps: fillerPlainTextTimestamps(), includeSpeakerLabels: fillerPlainTextSpeakers(), speakerDisplayNames: speakerDisplayNames() }));
      setFillerCaptionError("");
      setMediaTimelineMessage("Generated plain-text transcript from " + words.length + " timestamped words.");
    } catch (cause) {
      setFillerPlainText("");
      setFillerCaptionError(cause instanceof Error ? cause.message : "Could not generate plain-text transcript.");
    }
  };
  const downloadPlainTextTranscript = () => {
    const transcript = fillerPlainText();
    if (!transcript) return;
    const url = URL.createObjectURL(new Blob([transcript], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-transcript.txt";
    anchor.click();
    URL.revokeObjectURL(url);
    setMediaTimelineMessage("Plain-text transcript downloaded.");
  };
  const generateCsvTranscript = () => {
    try {
      const source = fillerTranscriptJson();
      if (!source.trim() || source.length > 5_000_000) throw new Error("Paste word-level transcript JSON (maximum 5 MB).");
      const words = parseTranscriptSource(source);
      setFillerCsv(formatTranscriptAsCsv(words));
      setFillerCaptionError("");
      setMediaTimelineMessage("Generated CSV transcript from " + words.length + " timestamped words.");
    } catch (cause) {
      setFillerCsv("");
      setFillerCaptionError(cause instanceof Error ? cause.message : "Could not generate CSV transcript.");
    }
  };
  const downloadCsvTranscript = () => {
    const csv = fillerCsv();
    if (!csv) return;
    const url = URL.createObjectURL(new Blob(["\\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-transcript.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    setMediaTimelineMessage("CSV transcript downloaded.");
  };

  const generateJsonTranscript = () => {
    try {
      const source = fillerTranscriptJson();
      if (!source.trim() || source.length > 5_000_000) throw new Error("Paste word-level transcript JSON (maximum 5 MB).");
      const words = parseTranscriptSource(source);
      setFillerJsonExport(formatTranscriptAsJson(words));
      setFillerCaptionError("");
      setMediaTimelineMessage("Generated versioned JSON transcript from " + words.length + " timestamped words.");
    } catch (cause) {
      setFillerJsonExport("");
      setFillerCaptionError(cause instanceof Error ? cause.message : "Could not generate JSON transcript.");
    }
  };
  const downloadJsonTranscript = () => {
    const json = fillerJsonExport();
    if (!json) return;
    const url = URL.createObjectURL(new Blob([json], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-transcript.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setMediaTimelineMessage("JSON transcript downloaded.");
  };

  const generateTranscriptCaptions = () => {
    try {
      const source = fillerTranscriptJson();
      if (!source.trim() || source.length > 5_000_000) throw new Error("Paste word-level transcript JSON (maximum 5 MB).");
      const words = parseTranscriptSource(source);
      setFillerCaptionVtt(formatTranscriptAsWebVtt(words, transcriptCaptionOptions()));
      setFillerCaptionError("");
      setMediaTimelineMessage("Generated WebVTT captions from " + words.length + " timestamped words.");
    } catch (cause) {
      setFillerCaptionVtt("");
      setFillerCaptionError(cause instanceof Error ? cause.message : "Could not generate caption file.");
    }
  };
  const [fillerCaptionAss, setFillerCaptionAss] = createSignal("");
  const [fillerCaptionPreset, setFillerCaptionPreset] = createSignal("clean");
  const [customCaptionPresetName, setCustomCaptionPresetName] = createSignal("");
  const savedCaptionPresets = () => captionStyleLibraryStore.value?.presets ?? [];
  const saveCurrentCaptionPreset = () => {
    const name = customCaptionPresetName().trim();
    if (!name || name.length > 80) { setFillerCaptionError("Custom caption preset names must be 1 to 80 characters."); return; }
    const presets = savedCaptionPresets();
    if (presets.length >= 100) { setFillerCaptionError("You can save up to 100 custom caption presets."); return; }
    const preset = { id: "custom-" + Date.now().toString(36), name, description: "User-saved caption settings.", maxWordsPerCue: Number(fillerCaptionMaxWords()), maxCueSeconds: Number(fillerCaptionMaxSeconds()), maxCharactersPerCue: Number(fillerCaptionMaxCharacters()), breakOnPunctuation: fillerCaptionBreakPunctuation(), includeSpeakerLabels: fillerCaptionIncludeSpeakers(), fontName: fillerAssFont().trim(), fontSize: Number(fillerAssFontSize()), alignment: Number(fillerAssAlignment()), outline: Number(fillerAssOutline()), shadow: Number(fillerAssShadow()), marginVertical: Number(fillerAssMargin()) };
    if (!preset.fontName || preset.fontName.length > 80 || !Number.isFinite(preset.maxWordsPerCue) || preset.maxWordsPerCue < 1 || preset.maxWordsPerCue > 30 || !Number.isFinite(preset.maxCueSeconds) || preset.maxCueSeconds <= 0 || preset.maxCueSeconds > 30 || !Number.isFinite(preset.maxCharactersPerCue) || preset.maxCharactersPerCue < 8 || preset.maxCharactersPerCue > 200 || !Number.isFinite(preset.fontSize) || preset.fontSize < 12 || preset.fontSize > 120 || !Number.isFinite(preset.alignment) || preset.alignment < 1 || preset.alignment > 9 || !Number.isFinite(preset.outline) || preset.outline < 0 || preset.outline > 8 || !Number.isFinite(preset.shadow) || preset.shadow < 0 || preset.shadow > 5 || !Number.isFinite(preset.marginVertical) || preset.marginVertical < 0 || preset.marginVertical > 500) { setFillerCaptionError("One or more caption settings are outside supported limits."); return; }
    captionStyleLibraryStore.set({ presets: [...presets, preset] });
    setFillerCaptionPreset(preset.id);
    setCustomCaptionPresetName("");
    setFillerCaptionError("");
    setMediaTimelineMessage("Saved custom caption preset: " + name + ".");
  };
  const updateSelectedCaptionPreset = () => {
    const id = fillerCaptionPreset();
    const current = savedCaptionPresets();
    const existing = current.find((preset) => preset.id === id);
    if (!existing) { setFillerCaptionError("Select a saved custom preset before updating it."); return; }
    const updated = { ...existing, maxWordsPerCue: Number(fillerCaptionMaxWords()), maxCueSeconds: Number(fillerCaptionMaxSeconds()), maxCharactersPerCue: Number(fillerCaptionMaxCharacters()), breakOnPunctuation: fillerCaptionBreakPunctuation(), includeSpeakerLabels: fillerCaptionIncludeSpeakers(), fontName: fillerAssFont().trim(), fontSize: Number(fillerAssFontSize()), alignment: Number(fillerAssAlignment()), outline: Number(fillerAssOutline()), shadow: Number(fillerAssShadow()), marginVertical: Number(fillerAssMargin()) };
    if (!updated.fontName || updated.fontName.length > 80 || !Number.isFinite(updated.maxWordsPerCue) || updated.maxWordsPerCue < 1 || updated.maxWordsPerCue > 30 || !Number.isFinite(updated.maxCueSeconds) || updated.maxCueSeconds <= 0 || updated.maxCueSeconds > 30 || !Number.isFinite(updated.maxCharactersPerCue) || updated.maxCharactersPerCue < 8 || updated.maxCharactersPerCue > 200 || !Number.isFinite(updated.fontSize) || updated.fontSize < 12 || updated.fontSize > 120 || !Number.isFinite(updated.alignment) || updated.alignment < 1 || updated.alignment > 9 || !Number.isFinite(updated.outline) || updated.outline < 0 || updated.outline > 8 || !Number.isFinite(updated.shadow) || updated.shadow < 0 || updated.shadow > 5 || !Number.isFinite(updated.marginVertical) || updated.marginVertical < 0 || updated.marginVertical > 500) { setFillerCaptionError("One or more caption settings are outside supported limits."); return; }
    captionStyleLibraryStore.set({ presets: current.map((preset) => preset.id === id ? updated : preset) });
    setFillerCaptionError("");
    setMediaTimelineMessage("Updated custom caption preset: " + existing.name + ".");
  };
  const removeCustomCaptionPreset = (id: string) => {
    captionStyleLibraryStore.set({ presets: savedCaptionPresets().filter((preset) => preset.id !== id) });
    if (fillerCaptionPreset() === id) setFillerCaptionPreset("clean");
  };
  const applyCaptionStylePreset = (id: string) => {
    try {
      const preset = listCaptionStylePresets().find((item) => item.id === id) ?? savedCaptionPresets().find((item) => item.id === id);
      if (!preset) throw new Error("Unknown caption style preset.");
      setFillerCaptionPreset(id);
      setFillerCaptionMaxWords(String(preset.maxWordsPerCue));
      setFillerCaptionMaxSeconds(String(preset.maxCueSeconds));
      setFillerCaptionMaxCharacters(String(preset.maxCharactersPerCue));
      setFillerCaptionBreakPunctuation(preset.breakOnPunctuation);
      setFillerCaptionIncludeSpeakers(preset.includeSpeakerLabels);
      setFillerAssFont(preset.fontName);
      setFillerAssFontSize(String(preset.fontSize));
      setFillerAssAlignment(String(preset.alignment));
      setFillerAssOutline(String(preset.outline));
      setFillerAssShadow(String(preset.shadow));
      setFillerAssMargin(String(preset.marginVertical));
      setMediaTimelineMessage("Applied caption preset: " + preset.name + ". You can customize any setting before export.");
    } catch (cause) { setFillerCaptionError(cause instanceof Error ? cause.message : "Could not apply caption preset."); }
  };
  const [fillerAssFont, setFillerAssFont] = createSignal("Arial");
  const [fillerAssFontSize, setFillerAssFontSize] = createSignal("48");
  const [fillerAssAlignment, setFillerAssAlignment] = createSignal("2");
  const [fillerAssOutline, setFillerAssOutline] = createSignal("2");
  const [fillerAssShadow, setFillerAssShadow] = createSignal("1");
  const [fillerAssMargin, setFillerAssMargin] = createSignal("45");
  const generateTranscriptAss = () => {
    try {
      const source = fillerTranscriptJson();
      if (!source.trim() || source.length > 5_000_000) throw new Error("Paste word-level transcript JSON (maximum 5 MB).");
      const words = parseTranscriptSource(source);
      setFillerCaptionAss(formatTranscriptAsAss(words, { fontName: fillerAssFont(), fontSize: Number(fillerAssFontSize()), alignment: Number(fillerAssAlignment()), outline: Number(fillerAssOutline()), shadow: Number(fillerAssShadow()), marginVertical: Number(fillerAssMargin()), speakerColors: Object.fromEntries(savedSpeakerProfiles().map((profile) => [profile.id, profile.color ?? "#7c5cff"])), ...transcriptCaptionOptions() }));
      setFillerCaptionError("");
      setMediaTimelineMessage("Generated styled ASS subtitles from " + words.length + " timestamped words.");
    } catch (cause) {
      setFillerCaptionAss("");
      setFillerCaptionError(cause instanceof Error ? cause.message : "Could not generate ASS subtitle file.");
    }
  };
  const downloadTranscriptAss = () => {
    const ass = fillerCaptionAss();
    if (!ass) return;
    const url = URL.createObjectURL(new Blob([ass], { type: "text/x-ssa;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-transcript-subtitles.ass";
    anchor.click();
    URL.revokeObjectURL(url);
    setMediaTimelineMessage("ASS subtitle file downloaded.");
  };

  const generateTranscriptSrt = () => {
    try {
      const source = fillerTranscriptJson();
      if (!source.trim() || source.length > 5_000_000) throw new Error("Paste word-level transcript JSON (maximum 5 MB).");
      const words = parseTranscriptSource(source);
      setFillerCaptionSrt(formatTranscriptAsSrt(words, transcriptCaptionOptions()));
      setFillerCaptionError("");
      setMediaTimelineMessage("Generated SubRip captions from " + words.length + " timestamped words.");
    } catch (cause) {
      setFillerCaptionSrt("");
      setFillerCaptionError(cause instanceof Error ? cause.message : "Could not generate SubRip caption file.");
    }
  };
  const downloadTranscriptSrt = () => {
    const srt = fillerCaptionSrt();
    if (!srt) return;
    const url = URL.createObjectURL(new Blob([srt], { type: "application/x-subrip;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-transcript-captions.srt";
    anchor.click();
    URL.revokeObjectURL(url);
    setMediaTimelineMessage("SubRip caption file downloaded.");
  };

  const downloadTranscriptCaptions = () => {
    const vtt = fillerCaptionVtt();
    if (!vtt) return;
    const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-transcript-captions.vtt";
    anchor.click();
    URL.revokeObjectURL(url);
    setMediaTimelineMessage("WebVTT caption file downloaded.");
  };

  const applyFillerWordCuts = () => {
    const plan = fillerCutPlan();
    const source = mediaSource().trim();
    if (!plan || !source || !plan.keepSegments.length) return;
    const stamp = Date.now();
    const clips = plan.keepSegments.map((segment, index) => ({
      id: "filler-cut-" + stamp + "-" + index,
      source,
      startSeconds: Number(plan.keepSegments.slice(0, index).reduce((sum, item) => sum + item.durationSeconds, 0).toFixed(6)),
      sourceOffsetSeconds: segment.startSeconds,
      durationSeconds: segment.durationSeconds,
    }));
    setMediaTracks([...mediaTracks(), { id: "filler-cut-track-" + stamp, kind: "video" as const, clips }]);
    setMediaDuration(String(Math.max(Number(mediaDuration()), Number(clips.reduce((sum, clip) => sum + clip.durationSeconds, 0).toFixed(3)))));
    setMediaPlayhead(0);
    setMediaSelectedClipIds([]);
    setMediaTimelineMessage("Added a separate transcript-based montage track. Existing tracks and source media remain unchanged.");
  };

  const importMediaIntoWorkspace = async () => {
    try {
      const attached = await operator.attachFiles({ signal: ctx.signal });
      const media = attached.filter((item) => /\.(?:mp4|mov|mkv|webm|avi|m4v|mp3|wav|m4a|aac|flac|ogg|opus|gif|png|jpe?g|webp)$/i.test(item.name));
      await browseMediaWorkspace(".wicked/attachments");
      setMediaBrowseMessage(media.length
        ? "Imported " + media.length + " media file(s) into .wicked/attachments. Choose one below to use it in the timeline."
        : "No supported media files were imported. Choose video, audio, image, or GIF files in the file picker.");
    } catch (cause) {
      setMediaBrowseMessage(cause instanceof Error ? cause.message : "Could not import media into the workspace.");
    }
  };
  const browseMediaWorkspace = async (path = mediaBrowsePath()) => {
    try {
      const entries = await operator.listWorkspaceFiles({ path: path || "." }, { signal: ctx.signal });
      const supported = /\.(?:mp4|mov|mkv|webm|avi|m4v|mp3|wav|m4a|aac|flac|ogg|opus|gif|png|jpe?g|webp)$/i;
      setMediaBrowsePath(path);
      setMediaWorkspaceEntries(entries.filter((entry) => entry.startsWith("[DIR] ") || supported.test(entry)).slice(0, 500));
      setMediaWorkspaceSelection("");
      setMediaBrowseMessage("Showing supported media and folders in " + (path || "workspace root") + ".");
    } catch (cause) {
      setMediaBrowseMessage(cause instanceof Error ? cause.message : "Could not browse workspace media.");
    }
  };
  const selectMediaWorkspaceEntry = async (entry: string) => {
    if (!entry) return;
    if (entry.startsWith("[DIR] ")) {
      const directory = entry.slice(6);
      await browseMediaWorkspace(mediaBrowsePath() ? mediaBrowsePath() + "/" + directory : directory);
      return;
    }
    const path = mediaBrowsePath() ? mediaBrowsePath() + "/" + entry : entry;
    const relinkTarget = pendingMediaRelink();
    if (relinkTarget) {
      try {
        setMediaTracks((tracks) => replaceMediaTimelineClipSource(Number(mediaDuration()), tracks, relinkTarget.trackId, relinkTarget.clipId, path));
        setPendingMediaRelink(undefined);
        setMediaBrowseMessage("Relinked " + relinkTarget.clipId + " to " + path + ". Other clips and edit settings were preserved.");
        setMediaTimelineMessage("Media source relinked for one selected clip.");
      } catch (cause) {
        setMediaBrowseMessage(cause instanceof Error ? cause.message : "Could not relink the selected clip.");
      }
      return;
    }
    if (/\\.(?:mp3|wav|m4a|aac|flac|ogg|opus)$/i.test(entry)) {
      setMediaVoicePath(path);
      setMediaIncludeVoice(true);
      setMediaBrowseMessage("Selected audio source: " + path);
    } else {
      setMediaSource(path);
      setMediaBrowseMessage("Selected visual media source: " + path);
    }
  };
  const browseMediaParent = async () => {
    const parts = mediaBrowsePath().split("/").filter(Boolean);
    parts.pop();
    await browseMediaWorkspace(parts.join("/"));
  };

  const applySmartCutSegments = () => {
    try {
      const source = mediaSource().trim();
      if (!source || !smartCutSegments().length) throw new Error("Choose a source and analyze silence before adding a montage.");
      if (mediaTracks().length >= 16) throw new Error("The timeline already has the maximum of 16 tracks.");
      const stamp = Date.now().toString(36);
      const clips = createSmartCutMontageClips(source, smartCutSegments(), "smart-cut-" + stamp);
      const trackId = "smart-cut-track-" + stamp;
      const montageDuration = clips.reduce((sum, clip) => sum + clip.durationSeconds, 0);
      const validated = createMediaTimeline(Math.max(Number(mediaDuration()), montageDuration, 1), [
        ...mediaTracks(),
        { id: trackId, kind: "video", clips },
      ]);
      setMediaTracks(validated.tracks);
      setMediaDuration(String(validated.durationSeconds));
      setMediaPlayhead(0);
      setMediaSelectedClipIds(clips.map((clip) => clip.id));
      setMediaTimelineMessage("Added a validated Smart Cut montage track. Source offsets are preserved; the montage uses compressed timeline positions. Existing tracks and source files remain unchanged.");
    } catch (cause) {
      setSmartCutError(cause instanceof Error ? cause.message : "Could not add Smart Cut montage.");
    }
  };

  const importMediaTimelineFile = async (file?: File) => {
    if (!file) return;
    setMediaProjectFileBusy(true);
    try {
      const imported = importMediaTimelineProject(await file.text());
      setMediaTracks(imported.tracks);
      setMediaDuration(String(imported.durationSeconds));
      setMediaSelectedClipIds([]);
      setMediaPlayhead(0);
      setMediaTimelineMessage("Timeline project restored from " + file.name + ". Verify that referenced media files are available.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not import timeline project.");
    } finally {
      setMediaProjectFileBusy(false);
    }
  };
  onMount(() => {
    void refreshSavedMediaProjects().finally(() => setMediaRecoveryReady(true));
  });
  let recoverySaveTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(() => {
    const ready = mediaRecoveryReady();
    const durationSeconds = Number(mediaDuration());
    const tracks = mediaTracks();
    const name = mediaTitle();
    if (!ready || !mediaRecoveryDecisionMade() || !Number.isFinite(durationSeconds) || durationSeconds <= 0 || tracks.length === 0) return;
    if (recoverySaveTimer) clearTimeout(recoverySaveTimer);
    recoverySaveTimer = setTimeout(() => {
      void getRouter().saveMediaTimelineProject({ id: "recovery-latest", name, durationSeconds, tracks }).then((result) => {
        setMediaRecoveryProject(result.project);
        setMediaRecoveryMessage("Autosaved recovery snapshot.");
      }).catch((cause) => {
        setMediaRecoveryMessage(cause instanceof Error ? cause.message : "Autosave recovery failed.");
      });
    }, 1200);
  });
  onCleanup(() => { if (recoverySaveTimer) clearTimeout(recoverySaveTimer); });
  const restoreMediaRecovery = () => {
    const project = mediaRecoveryProject();
    if (!project) return;
    setMediaTracks(project.timeline.tracks);
    setMediaDuration(String(project.timeline.durationSeconds));
    setMediaTitle(project.name);
    setMediaSelectedClipIds([]);
    setMediaPlayhead(0);
    setMediaRecoveryDecisionMade(true);
    setMediaRecoveryMessage("Recovered unsaved edits. Save as a named project when ready.");
  };
  const dismissMediaRecovery = async () => {
    try {
      await getRouter().removeMediaTimelineProject({ id: "recovery-latest" });
      setMediaRecoveryProject(undefined);
      setMediaRecoveryDecisionMade(true);
      setMediaRecoveryMessage("Recovery snapshot dismissed.");
    } catch (cause) {
      setMediaRecoveryMessage(cause instanceof Error ? cause.message : "Could not dismiss recovery snapshot.");
    }
  };
  const previewVideoElements: Record<string, HTMLVideoElement> = {};
  const previewAudioElements: Record<string, HTMLAudioElement> = {};
  const mediaPlayheadPreview = createMemo(() => {
    try { return getMediaTimelinePreviewAtTime(Number(mediaDuration()), mediaTracks(), Math.min(Number(mediaDuration()), Math.max(0, mediaPlayhead()))); }
    catch { return { timeSeconds: 0, video: [], audio: [], local: [] }; }
  });
  const seekMediaPreview = (value: string) => {
    const time = Number(value);
    if (!Number.isFinite(time)) return;
    setMediaPlayhead(time);
    const preview = getMediaTimelinePreviewAtTime(Number(mediaDuration()), mediaTracks(), time);
    for (const clip of preview.video) { const element = previewVideoElements[clip.clipId]; if (element) element.currentTime = clip.sourceTimeSeconds; }
    for (const clip of preview.audio) { const element = previewAudioElements[clip.clipId]; if (element) element.currentTime = clip.sourceTimeSeconds; }
    for (const clip of preview.local) {
      const cached = mediaLocalPreview()[clip.clipId];
      if (!cached) continue;
      const element = cached.mimeType.startsWith("video/") ? previewVideoElements[clip.clipId] : previewAudioElements[clip.clipId];
      if (element) element.currentTime = clip.sourceTimeSeconds;
    }
  };
  const playMediaPreview = () => {
    setMediaPreviewPlaying(true);
    const preview = mediaPlayheadPreview();
    for (const clip of preview.video) { const element = previewVideoElements[clip.clipId]; if (element) void element.play().catch(() => {}); }
    for (const clip of preview.audio) { const element = previewAudioElements[clip.clipId]; if (element) void element.play().catch(() => {}); }
    for (const clip of preview.local) {
      const cached = mediaLocalPreview()[clip.clipId];
      if (!cached) continue;
      const element = cached.mimeType.startsWith("video/") ? previewVideoElements[clip.clipId] : previewAudioElements[clip.clipId];
      if (element) void element.play().catch(() => {});
    }
  };
  const pauseMediaPreview = () => {
    setMediaPreviewPlaying(false);
    for (const element of Object.values(previewVideoElements)) element.pause();
    for (const element of Object.values(previewAudioElements)) element.pause();
  };
  const updatePreviewPlayhead = (clip: { trackId: string; startSeconds: number; sourceOffsetSeconds: number }, sourceTime: number, kind: "video" | "audio") => {
    const preview = mediaPlayheadPreview();
    const localVideo = preview.local.filter((item) => mediaLocalPreview()[item.clipId]?.mimeType.startsWith("video/"));
    const localAudio = preview.local.filter((item) => {
      const mime = mediaLocalPreview()[item.clipId]?.mimeType;
      return !!mime && mime.startsWith("audio/");
    });
    const activeVideo = [...preview.video, ...localVideo];
    const activeAudio = [...preview.audio, ...localAudio];
    const masterTrackId = activeVideo[0]?.trackId ?? activeAudio[0]?.trackId;
    if (clip.trackId !== masterTrackId || (kind === "audio" && activeVideo.length > 0)) return;
    setMediaPlayhead(Math.min(Number(mediaDuration()), Math.max(0, clip.startSeconds + sourceTime - clip.sourceOffsetSeconds)));
  };
  const preparePreviewElement = (element: HTMLMediaElement, clip: { sourceTimeSeconds: number; gain?: number }) => {
    element.currentTime = clip.sourceTimeSeconds;
    if (element instanceof HTMLAudioElement && clip.gain !== undefined) element.volume = Math.min(1, clip.gain);
    if (mediaPreviewPlaying()) void element.play().catch(() => {});
  };
  const mediaRenderRecords = () => mediaRenderHistoryStore.value?.records ?? [];
  const [mediaRenderAuditBusy, setMediaRenderAuditBusy] = createSignal(false);
  const [mediaRenderAuditMessage, setMediaRenderAuditMessage] = createSignal("");
  const auditMediaRenderFiles = async () => {
    if (mediaRenderAuditBusy() || mediaRenderRecords().length === 0) return;
    setMediaRenderAuditBusy(true);
    setMediaRenderAuditMessage("Checking whether recent export files still exist in the selected workspace…");
    try {
      const records = mediaRenderRecords();
      const paths = records.map((record) => {
        const parts = record.outputPath.replace(/\\/g, "/").split("/").filter(Boolean);
        const fileName = parts.pop() ?? "";
        return { parent: parts.join("/") || ".", fileName };
      });
      const directories = [...new Set(paths.map((path) => path.parent))];
      const directoryEntries = new Map<string, readonly string[] | null>();
      await Promise.all(directories.map(async (directory) => {
        try {
          const entries = await operator.listWorkspaceFiles({ path: directory }, { signal: ctx.signal });
          directoryEntries.set(directory, entries);
        } catch {
          directoryEntries.set(directory, null);
        }
      }));
      const audited = records.map((record, index) => {
        const path = paths[index];
        if (!path.fileName || record.state !== "completed") return { ...record, availability: "unknown" as const };
        const entries = directoryEntries.get(path.parent);
        if (!entries) return { ...record, availability: "unknown" as const };
        if (entries === null) return { ...record, availability: "unknown" as const };
        return { ...record, availability: entries.includes(path.fileName) ? "available" as const : "missing" as const };
      });
      mediaRenderHistoryStore.set({ records: audited });
      const available = audited.filter((record) => record.availability === "available").length;
      const missing = audited.filter((record) => record.availability === "missing").length;
      const unknown = audited.length - available - missing;
      setMediaRenderAuditMessage("Export audit complete: " + available + " available, " + missing + " missing, " + unknown + " not checked.");
    } catch (cause) {
      setMediaRenderAuditMessage(cause instanceof Error ? cause.message : "Could not audit recent exports.");
    } finally {
      setMediaRenderAuditBusy(false);
    }
  };
  const saveMediaRenderRecord = (record: { outputPath: string; state: "completed" | "failed"; quality: "passed" | "failed" | "not-inspected"; summary: string }) => {
    const duration = Math.max(0, Number(mediaDuration()) || 0);
    const records = [{ id: "render-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8), ...record, createdAt: Date.now(), durationSeconds: duration }, ...mediaRenderRecords()].slice(0, 100);
    mediaRenderHistoryStore.set({ records });
  };
  const [mediaRenderOutput, setMediaRenderOutput] = createSignal("final.mp4");
  const [mediaRenderBusy, setMediaRenderBusy] = createSignal(false);
  const [mediaRenderMessage, setMediaRenderMessage] = createSignal("");
  const [mediaQualityMessage, setMediaQualityMessage] = createSignal("");
  const executeMediaRender = async () => {
    const preview = mediaRenderPreview();
    if (!preview.plan || mediaRenderBusy()) return;
    const outputPath = mediaRenderOutput().trim();
    setMediaRenderBusy(true);
    setMediaRenderMessage("Submitting the local FFmpeg render to Wicked Operator. Review and approve the command if prompted.");
    setMediaQualityMessage("");
    let renderCompleted = false;
    try {
      const result = await operator.runCommand({
        executable: "ffmpeg",
        args: [...preview.plan.args],
        cwd: ".",
        purpose: "Render the reviewed Media Studio timeline to " + outputPath,
      }, { signal: ctx.signal });
      if (result.status !== "completed" || result.exitCode !== 0) {
        const summary = result.reason || result.stderr || ("FFmpeg did not complete (status: " + result.status + ", exit: " + String(result.exitCode ?? "unknown") + ").");
        setMediaRenderMessage(summary);
        saveMediaRenderRecord({ outputPath, state: "failed", quality: "not-inspected", summary });
        return;
      }
      renderCompleted = true;
      setMediaRenderMessage("Render completed successfully. Output: " + outputPath);
    } catch (cause) {
      const summary = cause instanceof Error ? cause.message : "The local FFmpeg render failed.";
      setMediaRenderMessage(summary);
      saveMediaRenderRecord({ outputPath, state: "failed", quality: "not-inspected", summary });
      return;
    } finally {
      if (!renderCompleted) setMediaRenderBusy(false);
    }

    // Inspection is a separate, read-only operation. Its failure must never relabel a
    // completed export as a failed render.
    setMediaQualityMessage("Inspecting the rendered file with FFprobe. A separate read-only command approval may appear.");
    try {
      const qualityPlan = createMediaQualityCheckPlan(outputPath);
      const inspection = await operator.runCommand({
        executable: qualityPlan.executable,
        args: [...qualityPlan.args],
        cwd: ".",
        purpose: qualityPlan.purpose,
      }, { signal: ctx.signal });
      if (inspection.status !== "completed" || inspection.exitCode !== 0 || !inspection.stdout) {
        const summary = "Quality inspection did not complete: " +
          (inspection.reason || inspection.stderr || ("status " + inspection.status + ", exit " + String(inspection.exitCode ?? "unknown")));
        setMediaQualityMessage("Render completed; " + summary);
        saveMediaRenderRecord({ outputPath, state: "completed", quality: "not-inspected", summary });
        return;
      }
      const report = parseMediaQualityReport(inspection.stdout);
      const expectedDuration = Number(mediaDuration());
      const assessment = assessMediaQuality(report, {
        expectedDurationSeconds: Number.isFinite(expectedDuration) && expectedDuration > 0 ? expectedDuration : undefined,
        durationToleranceSeconds: Number.isFinite(expectedDuration) && expectedDuration > 0 ? Math.max(2, expectedDuration * 0.05) : undefined,
        requireAudio: mediaTracks().some((track) => track.kind === "audio" && track.clips.length > 0),
      });
      const issueText = assessment.issues.map((issue) => issue.severity.toUpperCase() + ": " + issue.message).join(" ");
      const summary = (assessment.passed ? "Quality check passed." : "Quality check failed.") +
        (issueText ? " " + issueText : "") +
        " Container: " + (report.container ?? "unknown") + "; duration: " + String(report.durationSeconds ?? "unknown") +
        "s; video: " + report.videoStreams + "; audio: " + report.audioStreams + "; subtitles: " + report.subtitleStreams + ".";
      setMediaQualityMessage(summary);
      saveMediaRenderRecord({ outputPath, state: "completed", quality: assessment.passed ? "passed" : "failed", summary });
    } catch (cause) {
      const summary = "Quality inspection failed: " + (cause instanceof Error ? cause.message : "FFprobe could not inspect the output.");
      setMediaQualityMessage("Render completed; " + summary);
      saveMediaRenderRecord({ outputPath, state: "completed", quality: "not-inspected", summary });
    } finally {
      setMediaRenderBusy(false);
    }
  };
  const mediaRenderPreview = createMemo(() => {
    try { return { plan: createMediaTimelineRenderPlan(Number(mediaDuration()), mediaTracks(), mediaRenderOutput()) }; }
    catch (cause) { return { error: cause instanceof Error ? cause.message : "Render plan is not ready." }; }
  });
  const mediaQualityCheckPreview = createMemo(() => {
    try { return { plan: createMediaQualityCheckPlan(mediaRenderOutput()) }; }
    catch (cause) { return { error: cause instanceof Error ? cause.message : "Quality-check plan is not ready." }; }
  });
  const [mediaWaveformOutput, setMediaWaveformOutput] = createSignal("exports/short-form/audio-waveform.png");
  const [mediaWaveformClipId, setMediaWaveformClipId] = createSignal("");
  const [mediaWaveformImage, setMediaWaveformImage] = createSignal("");
  const [mediaWaveformImageMessage, setMediaWaveformImageMessage] = createSignal("");
  const mediaWaveformAudioClips = createMemo(() => mediaTracks().filter((track) => track.kind === "audio").flatMap((track) => track.clips.map((clip) => ({ trackId: track.id, ...clip }))));
  const mediaWaveformSelectedClip = createMemo(() => mediaWaveformAudioClips().find((clip) => clip.id === mediaWaveformClipId()) ?? mediaWaveformAudioClips()[0]);
  const selectWaveformClip = (clipId: string) => { setMediaWaveformClipId(clipId); setMediaWaveformImage(""); setMediaWaveformImageMessage(""); };
  const loadWaveformImage = async () => {
    try {
      const result = await operator.readMediaPreview({ path: mediaWaveformOutput() }, { signal: ctx.signal });
      if (result.mimeType !== "image/png") throw new Error("The selected waveform preview must be a PNG image.");
      setMediaWaveformImage(result.dataUrl);
      setMediaWaveformImageMessage("Waveform image loaded (" + Math.round(result.sizeBytes / 1024) + " KiB).");
    } catch (cause) {
      setMediaWaveformImage("");
      setMediaWaveformImageMessage(cause instanceof Error ? cause.message : "Could not load waveform image.");
    }
  };
  const mediaWaveformPreview = createMemo(() => {
    const audio = mediaWaveformSelectedClip();
    if (!audio) return { error: "Add an audio clip to create a waveform extraction plan." };
    try { return { plan: createAudioWaveformPlan({ input: audio.source, output: mediaWaveformOutput(), startSeconds: audio.sourceOffsetSeconds, durationSeconds: audio.durationSeconds }) }; }
    catch (cause) { return { error: cause instanceof Error ? cause.message : "Waveform plan is not ready." }; }
  });
  const mediaTimelinePreview = createMemo(() => {
    try { return { timeline: createMediaTimeline(Number(mediaDuration()), mediaTracks()) }; }
    catch (cause) { return { error: cause instanceof Error ? cause.message : "Timeline is invalid." }; }
  });
  const moveMediaTrack = (trackId: string, direction: -1 | 1) => {
    try {
      setMediaTracks((tracks) => moveMediaTimelineTrack(tracks, trackId, direction));
      setMediaTimelineMessage("Track order updated.");
    } catch (cause) {
      setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not reorder track.");
    }
  };
  const updateMediaTrackGain = (trackId: string, raw: string) => {
    const gain = Number(raw);
    if (!Number.isFinite(gain) || gain < 0 || gain > 2) return;
    setMediaTracks((tracks) => tracks.map((track) => track.id === trackId ? { ...track, gain } : track));
  };
  const addMediaTrack = (kind: MediaTrackKind) => {
    const id = kind + "-" + (mediaTracks().filter((track) => track.kind === kind).length + 1);
    setMediaTracks((tracks) => [...tracks, { id, kind, clips: [] }]);
    setMediaTimelineMessage(kind + " track added.");
  };
  const addMediaClip = (trackId: string) => {
    setMediaTracks((tracks) => tracks.map((track) => {
      if (track.id !== trackId) return track;
      const index = track.clips.length + 1;
      const source = track.kind === "video" ? mediaSource() : track.kind === "audio" ? mediaVoicePath() : mediaCaptionsPath();
      const startSeconds = track.kind === "caption" ? 0 : track.clips.reduce((end, clip) => Math.max(end, clip.startSeconds + clip.durationSeconds), 0);
      const durationSeconds = track.kind === "caption" ? Number(mediaDuration()) : Math.max(1, Math.min(5, Number(mediaDuration()) - startSeconds));
      if (startSeconds + durationSeconds > Number(mediaDuration())) return track;
      return { ...track, clips: [...track.clips, { id: track.id + "-clip-" + index, source, startSeconds, sourceOffsetSeconds: 0, durationSeconds, ...(track.kind === "audio" ? { gain: 1 } : {}) }] };
    }));
    setMediaTimelineMessage("Clip added. Edit its source and timing below.");
  };
  const [mediaSplitPosition, setMediaSplitPosition] = createSignal<Record<string, string>>({});
  const [mediaAutomationDrafts, setMediaAutomationDrafts] = createSignal<Record<string, string>>({});
  const splitMediaClip = (trackId: string, clipId: string) => {
    try {
      const rawPosition = mediaSplitPosition()[clipId];
      const splitAt = rawPosition === undefined || rawPosition.trim() === "" ? undefined : Number(rawPosition);
      setMediaTracks(splitMediaTimelineClip(Number(mediaDuration()), mediaTracks(), trackId, clipId, splitAt));
      setMediaTimelineMessage("Clip split at the selected timeline position; source timing and outer fades were preserved.");
    } catch (cause) { setMediaTimelineMessage(cause instanceof Error ? cause.message : "Unable to split this clip."); }
  };
  const rippleDeleteMediaClip = (trackId: string, clipId: string) => {
    try {
      setMediaTracks(rippleDeleteMediaTimelineClip(Number(mediaDuration()), mediaTracks(), trackId, clipId));
      setMediaSelectedClipIds((ids) => ids.filter((id) => id !== clipId));
      setMediaTimelineMessage("Clip removed and later clips shifted left across all tracks.");
    } catch (cause) { setMediaTimelineMessage(cause instanceof Error ? cause.message : "Unable to ripple-delete this clip."); }
  };
  const slipMediaClip = (trackId: string, clipId: string, deltaSeconds: number) => {
    try {
      setMediaTracks(slipMediaTimelineClip(Number(mediaDuration()), mediaTracks(), trackId, clipId, deltaSeconds));
      setMediaTimelineMessage("Source window adjusted; timeline position and clip duration were preserved.");
    } catch (cause) { setMediaTimelineMessage(cause instanceof Error ? cause.message : "Unable to slip this clip."); }
  };
  const updateMediaAutomation = (trackId: string, clipId: string, property: "opacity" | "gain", raw: string) => {
    try {
      const keyframes = raw.trim() === "" ? [] : raw.split(",").map((entry) => {
        const [time, value, ...extra] = entry.split(":").map((part) => Number(part.trim()));
        if (extra.length || !Number.isFinite(time) || !Number.isFinite(value)) throw new Error("Use comma-separated time:value pairs, for example 0:1, 2:0.5.");
        return { timeSeconds: time, value };
      });
      setMediaTracks(setMediaTimelineClipAutomation(Number(mediaDuration()), mediaTracks(), trackId, clipId, property, keyframes));
      setMediaAutomationDrafts((drafts) => { const next = { ...drafts }; delete next[clipId + "-" + property]; return next; });
      setMediaTimelineMessage(property === "opacity" ? "Video opacity keyframes updated." : "Audio gain keyframes updated.");
    } catch (cause) { setMediaTimelineMessage(cause instanceof Error ? cause.message : "Unable to update automation."); }
  };
  const updateMediaClip = (trackId: string, clipId: string, field: "source" | "startSeconds" | "sourceOffsetSeconds" | "durationSeconds" | "gain" | "fadeInSeconds" | "fadeOutSeconds" | "transitionInSeconds", value: string) => {
    setMediaTracks((tracks) => tracks.map((track) => track.id !== trackId ? track : {
      ...track, clips: track.clips.map((clip) => {
        if (clip.id !== clipId) return clip;
        let nextValue: string | number = field === "source" ? value : value.trim() === "" ? Number.NaN : Number(value);
        if (field === "startSeconds" && mediaSnapEnabled() && typeof nextValue === "number" && Number.isFinite(nextValue)) {
          nextValue = snapMediaTimelineClipStart(Number(mediaDuration()), tracks, trackId, clipId, nextValue, { gridSeconds: Math.max(0.01, Math.min(10, Number(mediaSnapGrid()) || 0.1)), thresholdSeconds: Math.max(0, Math.min(2, Number(mediaSnapThreshold()) || 0)), playheadSeconds: mediaPlayhead() });
        }
        return { ...clip, [field]: nextValue };
      }),
    }));
  };
  const removeMediaClip = (trackId: string, clipId: string) => {
    setMediaTracks((tracks) => tracks.map((track) => track.id !== trackId ? track : { ...track, clips: track.clips.filter((clip) => clip.id !== clipId) }));
    setMediaSelectedClipIds((ids) => ids.filter((id) => id !== clipId));
  };
  const toggleMediaClipSelection = (clipId: string, selected: boolean) => setMediaSelectedClipIds((ids) => selected ? [...new Set([...ids, clipId])] : ids.filter((id) => id !== clipId));
  const moveSelectedMediaClips = (deltaSeconds: number) => {
    try {
      setMediaTracks((tracks) => moveMediaTimelineSelection(Number(mediaDuration()), tracks, mediaSelectedClipIds(), deltaSeconds));
      setMediaTimelineMessage("Selected clips moved together; relative spacing was preserved.");
    } catch (cause) { setMediaTimelineMessage(cause instanceof Error ? cause.message : "Unable to move selected clips."); }
  };
  const removeSelectedMediaClips = () => {
    const selected = new Set(mediaSelectedClipIds());
    setMediaTracks((tracks) => tracks.map((track) => ({ ...track, clips: track.clips.filter((clip) => !selected.has(clip.id)) })));
    setMediaSelectedClipIds([]);
    setMediaTimelineMessage("Selected clips removed from the timeline.");
  };
  const selectAllMediaClips = () => setMediaSelectedClipIds(mediaTracks().flatMap((track) => track.clips.map((clip) => clip.id)));
  const alignSelectedMediaClips = (edge: "start" | "end") => {
    const selected = new Set(mediaSelectedClipIds());
    const clips = mediaTracks().flatMap((track) => track.clips.filter((clip) => selected.has(clip.id)));
    if (clips.length === 0) return;
    const groupEdge = edge === "start" ? Math.min(...clips.map((clip) => clip.startSeconds)) : Math.max(...clips.map((clip) => clip.startSeconds + clip.durationSeconds));
    moveSelectedMediaClips(mediaPlayhead() - groupEdge);
  };
  const removeMediaTrack = (trackId: string) => {
    const removedIds = new Set(mediaTracks().find((track) => track.id === trackId)?.clips.map((clip) => clip.id) ?? []);
    setMediaTracks((tracks) => tracks.length <= 1 ? tracks : tracks.filter((track) => track.id !== trackId));
    setMediaSelectedClipIds((ids) => ids.filter((id) => !removedIds.has(id)));
  };
  const [unrealMcpPort, setUnrealMcpPort] = createSignal("8000");
  const [mcpBusy, setMcpBusy] = createSignal("");
  const [mcpMessage, setMcpMessage] = createSignal("");
  const [customAgents, setCustomAgents] = createSignal<CustomAgentProfile[]>([]);
  const [customAgentName, setCustomAgentName] = createSignal("");
  const [customAgentDescription, setCustomAgentDescription] = createSignal("");
  const [customAgentMode, setCustomAgentMode] = createSignal<CustomAgentProfile["mode"]>("subagent");
  const [customAgentPrompt, setCustomAgentPrompt] = createSignal("");
  const [customAgentPermissions, setCustomAgentPermissions] = createSignal("{}");
  const [customAgentModelProvider, setCustomAgentModelProvider] = createSignal("");
  const [customAgentModelId, setCustomAgentModelId] = createSignal("");
  const [customAgentTemperature, setCustomAgentTemperature] = createSignal("");
  const [customAgentMaxIterations, setCustomAgentMaxIterations] = createSignal("20");
  const [customAgentEditing, setCustomAgentEditing] = createSignal("");
  const [customAgentBusy, setCustomAgentBusy] = createSignal(false);
  const [customAgentMessage, setCustomAgentMessage] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [operatorPolicyMode, setOperatorPolicyMode] = createSignal<OperatorPolicyMode>("guarded");
  const [operatorPolicyBusy, setOperatorPolicyBusy] = createSignal(false);
  const [operatorPolicyMessage, setOperatorPolicyMessage] = createSignal("");
  const [operatorAutonomy, setOperatorAutonomy] = createSignal<OperatorAutonomyLevel>("balanced");
  const [operatorAutonomyBusy, setOperatorAutonomyBusy] = createSignal(false);
  const [operatorAutonomyMessage, setOperatorAutonomyMessage] = createSignal("");
  const [localLoading, setLocalLoading] = createSignal(false);
  const [pulling, setPulling] = createSignal(false);
  const [pullModel, setPullModel] = createSignal("qwen2.5-coder:7b");
  const [pullStatus, setPullStatus] = createSignal("");
  const [error, setError] = createSignal("");
  let activePull: AbortController | undefined;
  const [filter, setFilter] = createSignal("");
  onMount(() => {
    void getRouter().getGameModelCandidates({}).then((result) => setGameModelCandidates(result.candidates)).catch(() => {});
    const unsubscribe = getRouter().events.on("ollamaProgress", (event) => {
      const progress = event.data;
      const amount = progress.progress === null ? "" : ` ${progress.progress}%`;
      setPullStatus(progress.status + amount);
    });
    const unsubscribeDownload = getRouter().events.on("modelDownloadProgress", (event) => {
      const progress = event.data;
      const amount = progress.expectedBytes
        ? ` ${formatBytes(progress.bytesReceived)} / ${formatBytes(progress.expectedBytes)}`
        : ` ${formatBytes(progress.bytesReceived)}`;
      setDownloadStatus(progress.status + amount + (progress.progress === null ? "" : ` · ${progress.progress}%`));
    });
    onCleanup(() => {
      unsubscribe();
      unsubscribeDownload();
      activePull?.abort();
      activeModelDownload?.abort();
    });
    void refresh();
    void refreshDeveloperTools();
    void refreshLocalRuntimes();
    void refreshInstalledModels();
    void refreshLlamaServerState();
    void syncOperatorPolicyMode();
    void syncOperatorAutonomy();
    void syncAssignments();
    void syncCustomAgents();
    void syncEditorMcp();
    void refreshComfyUi();
  });

  const syncOperatorPolicyMode = async () => {
    try {
      const result = await getRouter().getOperatorPolicyMode({});
      setOperatorPolicyMode(result.mode);
    } catch (cause) {
      setOperatorPolicyMessage(cause instanceof Error ? cause.message : "Could not load operator policy.");
    }
  };

  const saveOperatorPolicyMode = async (mode: OperatorPolicyMode) => {
    setOperatorPolicyBusy(true);
    setOperatorPolicyMessage("");
    try {
      const result = await getRouter().setOperatorPolicyMode({ mode });
      if (result.saved) {
        setOperatorPolicyMode(result.mode);
        setOperatorPolicyMessage("Saved. New Operator commands will use this policy.");
      }
    } catch (cause) {
      setOperatorPolicyMessage(cause instanceof Error ? cause.message : "Could not save operator policy.");
    } finally {
      setOperatorPolicyBusy(false);
    }
  };

  const syncOperatorAutonomy = async () => {
    try {
      const result = await getRouter().getOperatorAutonomy({});
      setOperatorAutonomy(result.level);
    } catch (cause) {
      setOperatorAutonomyMessage(cause instanceof Error ? cause.message : "Could not load autonomy settings.");
    }
  };

  const saveOperatorAutonomy = async (level: OperatorAutonomyLevel) => {
    setOperatorAutonomyBusy(true);
    setOperatorAutonomyMessage("");
    try {
      const result = await getRouter().setOperatorAutonomy({ level });
      if (result.saved) {
        setOperatorAutonomy(result.level);
        setOperatorAutonomyMessage("Saved. New agent tool calls will use this autonomy profile.");
      }
    } catch (cause) {
      setOperatorAutonomyMessage(cause instanceof Error ? cause.message : "Could not save autonomy settings.");
    } finally {
      setOperatorAutonomyBusy(false);
    }
  };

  const syncCustomAgents = async () => {
    try {
      const result = await getRouter().listCustomAgents({ includeDisabled: true });
      setCustomAgents(result.agents);
    } catch (cause) {
      setCustomAgentMessage(cause instanceof Error ? cause.message : "Could not load custom agents.");
    }
  };

  const resetCustomAgentEditor = () => {
    setCustomAgentEditing("");
    setCustomAgentName("");
    setCustomAgentDescription("");
    setCustomAgentMode("subagent");
    setCustomAgentPrompt("");
    setCustomAgentPermissions("{}");
    setCustomAgentModelProvider("");
    setCustomAgentModelId("");
    setCustomAgentTemperature("");
    setCustomAgentMaxIterations("20");
  };

  const editCustomAgent = (profile: CustomAgentProfile) => {
    setCustomAgentEditing(profile.name);
    setCustomAgentName(profile.name);
    setCustomAgentDescription(profile.description);
    setCustomAgentMode(profile.mode);
    setCustomAgentPrompt(profile.systemPrompt);
    setCustomAgentPermissions(JSON.stringify(profile.permissions, null, 2));
    setCustomAgentModelProvider(profile.model?.provider ?? "");
    setCustomAgentModelId(profile.model?.modelId ?? "");
    setCustomAgentTemperature(profile.temperature === undefined ? "" : String(profile.temperature));
    setCustomAgentMaxIterations(String(profile.maxIterations));
    setCustomAgentMessage("Editing " + profile.name);
  };

  const saveCustomAgent = async () => {
    setCustomAgentBusy(true);
    setCustomAgentMessage("");
    try {
      const permissions = JSON.parse(customAgentPermissions());
      if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) {
        throw new Error("Permissions must be a JSON object.");
      }
      const provider = customAgentModelProvider().trim();
      const modelId = customAgentModelId().trim();
      if (!!provider !== !!modelId) throw new Error("Enter both model provider and model ID, or leave both blank.");
      const temperatureText = customAgentTemperature().trim();
      const temperature = temperatureText ? Number(temperatureText) : undefined;
      if (temperature !== undefined && (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)) {
        throw new Error("Temperature must be between 0 and 2.");
      }
      const existing = customAgents().find((agent) => agent.name === customAgentEditing());
      const profile: CustomAgentProfile = {
        version: 1,
        name: customAgentName().trim(),
        description: customAgentDescription().trim(),
        mode: customAgentMode(),
        systemPrompt: customAgentPrompt(),
        maxIterations: Number(customAgentMaxIterations()),
        disabled: existing?.disabled ?? false,
        permissions,
        ...(provider && modelId ? { model: { provider, modelId } } : {}),
        ...(temperature !== undefined ? { temperature } : {}),
      };
      const result = await getRouter().saveCustomAgent({ profile });
      setCustomAgents((current) => [...current.filter((agent) => agent.name !== result.profile.name), result.profile].sort((a, b) => a.name.localeCompare(b.name)));
      setCustomAgentMessage("Saved " + result.profile.name + ". Native OpenCode permissions remain authoritative.");
      resetCustomAgentEditor();
    } catch (cause) {
      setCustomAgentMessage(cause instanceof Error ? cause.message : "Could not save custom agent.");
    } finally {
      setCustomAgentBusy(false);
    }
  };

  const toggleCustomAgentDisabled = async (profile: CustomAgentProfile) => {
    setCustomAgentBusy(true);
    try {
      const result = await getRouter().setCustomAgentDisabled({ name: profile.name, disabled: !profile.disabled });
      setCustomAgents((current) => current.map((agent) => agent.name === profile.name ? result.profile : agent));
      setCustomAgentMessage(result.profile.disabled ? "Disabled " + profile.name : "Enabled " + profile.name);
    } catch (cause) {
      setCustomAgentMessage(cause instanceof Error ? cause.message : "Could not update custom agent.");
    } finally {
      setCustomAgentBusy(false);
    }
  };

  const removeCustomAgent = async (profile: CustomAgentProfile) => {
    setCustomAgentBusy(true);
    try {
      const result = await getRouter().removeCustomAgent({ name: profile.name });
      if (result.removed) setCustomAgents((current) => current.filter((agent) => agent.name !== profile.name));
      if (customAgentEditing() === profile.name) resetCustomAgentEditor();
      setCustomAgentMessage(result.removed ? "Removed " + profile.name : "Agent was already removed.");
    } catch (cause) {
      setCustomAgentMessage(cause instanceof Error ? cause.message : "Could not remove custom agent.");
    } finally {
      setCustomAgentBusy(false);
    }
  };

  const syncAssignments = async () => {
    try {
      const document = await getRouter().getAssignments({});
      saved.set(document.assignments as typeof saved.value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load saved agent assignments.");
    }
  };

  const refreshComfyUi = async () => {
    if (comfyUiBusy()) return;
    setComfyUiBusy(true);
    try {
      setComfyUiDashboard(await getRouter().getComfyUiStatus({}));
    } catch (cause) {
      setComfyUiDashboard({ available: false, message: cause instanceof Error ? cause.message : "Could not read local ComfyUI status.", running: 0, pending: 0, jobs: [] });
    } finally {
      setComfyUiBusy(false);
    }
  };

  const visibleComfyUiHistory = createMemo(() => {
    const query = comfyUiHistoryQuery().trim().toLocaleLowerCase();
    return (comfyUiDashboard()?.jobs ?? []).filter((job) => {
      const matchesQuery = !query || job.promptId.toLocaleLowerCase().includes(query) ||
        job.outputs.some((asset) => asset.filename.toLocaleLowerCase().includes(query));
      const matchesState = comfyUiHistoryState() === "all" || job.state === comfyUiHistoryState();
      const matchesKind = comfyUiHistoryKind() === "all" ||
        job.outputs.some((asset) => asset.mediaKind === comfyUiHistoryKind());
      return matchesQuery && matchesState && matchesKind;
    });
  });

  const exportComfyUiHistory = () => {
    const jobs = visibleComfyUiHistory();
    if (!jobs.length) return;
    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      source: "Wicked Code · ComfyUI generation history",
      filters: {
        query: comfyUiHistoryQuery(),
        state: comfyUiHistoryState(),
        mediaKind: comfyUiHistoryKind(),
      },
      jobs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-comfyui-history-" + new Date().toISOString().slice(0, 10) + ".json";
    anchor.style.display = "none";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const refreshComfyUiCatalog = async () => {
    if (comfyUiCatalogBusy()) return;
    setComfyUiCatalogBusy(true);
    try {
      const result = await getRouter().getComfyUiCatalog({});
      setComfyUiCatalog(result);
      if (result.hardware) setComfyUiHardware(result.hardware);
    } catch (cause) {
      setComfyUiCatalog({ available: false, message: cause instanceof Error ? cause.message : "Could not read the ComfyUI model catalog.", nodeTypes: [], nodeTypeCount: 0, truncated: false, warnings: [], selectors: [] });
    } finally {
      setComfyUiCatalogBusy(false);
    }
  };

  const loadComfyUiManagerInventory = async () => {
    if (comfyUiExtensionBusy()) return;
    setComfyUiExtensionBusy(true);
    setComfyUiExtensionMessage("");
    try {
      const result = await getRouter().getComfyUiInstalledExtensions({});
      if (!result.available) throw new Error(result.message);
      setComfyUiInstalledExtensionSource(JSON.stringify(result.installed, null, 2));
      setComfyUiInstalledExtensionCatalogComplete(result.complete);
      const required = parseComfyUiExtensionManifestCatalog(comfyUiRequiredExtensionSource());
      const diagnostics = diagnoseComfyUiExtensions(required, result.installed, result.complete);
      setComfyUiExtensionDiagnostics(diagnostics);
      setComfyUiExtensionMessage(result.message + " Compared " + required.length + " required manifests against " + result.installed.length + " Manager records.");
    } catch (cause) {
      setComfyUiExtensionDiagnostics([]);
      setComfyUiExtensionMessage(cause instanceof Error ? cause.message : "Could not load the local ComfyUI-Manager inventory.");
    } finally {
      setComfyUiExtensionBusy(false);
    }
  };

  const analyzeComfyUiExtensions = () => {
    try {
      const required = parseComfyUiExtensionManifestCatalog(comfyUiRequiredExtensionSource());
      const installedValue: unknown = JSON.parse(comfyUiInstalledExtensionSource());
      const installed = Array.isArray(installedValue)
        ? parseComfyUiExtensionManifestCatalog(comfyUiInstalledExtensionSource())
        : parseComfyUiManagerInstalledCatalog(installedValue);
      const diagnostics = diagnoseComfyUiExtensions(required, installed, comfyUiInstalledExtensionCatalogComplete());
      setComfyUiExtensionDiagnostics(diagnostics);
      setComfyUiExtensionMessage("Analyzed " + required.length + " required extension manifests against " + installed.length + " installed manifests. Unknown results are preserved when discovery is incomplete.");
    } catch (cause) {
      setComfyUiExtensionDiagnostics([]);
      setComfyUiExtensionMessage(cause instanceof Error ? cause.message : "Could not analyze extension metadata.");
    }
  };

  const matchingComfyUiSelectorCount = createMemo(() => {
    const selectors = comfyUiCatalog()?.selectors ?? [];
    return selectors.filter((selector) => comfyUiCatalogKind() === "all" || selector.kind === comfyUiCatalogKind()).length;
  });
  const visibleComfyUiSelectors = createMemo(() => {
    const selectors = comfyUiCatalog()?.selectors ?? [];
    return selectors.filter((selector) => comfyUiCatalogKind() === "all" || selector.kind === comfyUiCatalogKind()).slice(0, 100);
  });

  const probeComfyUiHardware = async () => {
    if (comfyUiHardwareBusy() || comfyUiCatalogBusy()) return;
    setComfyUiHardwareBusy(true);
    setComfyUiHardwareMessage("");
    try {
      const report = await getRouter().getComfyUiCatalog({});
      if (report.hardware) {
        setComfyUiHardware(report.hardware);
        setComfyUiHardwareMessage("Hardware snapshot refreshed. Runtime candidates are not treated as usable inference backends until initialization is verified.");
      } else {
        setComfyUiHardwareMessage("The connected plugin did not return hardware diagnostics. Update the Wicked Code plugin and retry.");
      }
      setComfyUiCatalog(report);
    } catch (cause) {
      setComfyUiHardwareMessage(cause instanceof Error ? cause.message : "Could not inspect local hardware.");
    } finally {
      setComfyUiHardwareBusy(false);
    }
  };

  const comfyUiResourceEstimate = createMemo(() => {
    const hardware = comfyUiHardware()?.snapshot;
    return inspectComfyUiWorkflowResources(
      comfyUiModelFields().map((field) => field.value),
      hardware,
      comfyUiResourceProfiles().map((profile) => ({
        model: profile.model,
        ...(profile.estimatedVramGiB !== undefined ? { estimatedVramGiB: profile.estimatedVramGiB } : {}),
        ...(profile.estimatedRamGiB !== undefined ? { estimatedRamGiB: profile.estimatedRamGiB } : {}),
        source: "user" as const,
      })),
    );
  });

  const saveComfyUiResourceProfile = () => {
    try {
      const model = comfyUiResourceModel().trim();
      const vramText = comfyUiResourceVram().trim();
      const ramText = comfyUiResourceRam().trim();
      const profile = upsertComfyUiModelResourceProfile(comfyUiResourceProfiles(), {
        model,
        ...(vramText ? { estimatedVramGiB: Number(vramText) } : {}),
        ...(ramText ? { estimatedRamGiB: Number(ramText) } : {}),
      });
      comfyUiModelResourceProfilesStore.set({ profiles: profile });
      setComfyUiResourceProfileMessage("Saved model resource profile. Estimates are user-supplied planning values, not measured guarantees.");
    } catch (cause) {
      setComfyUiResourceProfileMessage(cause instanceof Error ? cause.message : "Could not save the model resource profile.");
    }
  };
  const exportComfyUiResourceProfiles = () => {
    try {
      setComfyUiResourceBundleExport(exportComfyUiModelResourceBundle(comfyUiResourceProfiles()));
      setComfyUiResourceProfileMessage("Resource profile bundle exported. Copy the JSON to transfer profiles to another Wicked Code installation.");
    } catch (cause) {
      setComfyUiResourceProfileMessage(cause instanceof Error ? cause.message : "Could not export resource profiles.");
    }
  };
  const importComfyUiResourceProfiles = () => {
    try {
      const incoming = importComfyUiModelResourceBundle(comfyUiResourceBundleSource());
      const merged = mergeComfyUiModelResourceProfiles(comfyUiResourceProfiles(), incoming);
      comfyUiModelResourceProfilesStore.set({ profiles: merged.profiles });
      setComfyUiResourceBundleSource("");
      setComfyUiResourceBundleExport("");
      setComfyUiResourceProfileMessage("Imported " + merged.imported + " profile(s); skipped " + merged.skipped + " name collision(s). Existing local profiles were not overwritten.");
    } catch (cause) {
      setComfyUiResourceProfileMessage(cause instanceof Error ? cause.message : "Could not import resource profiles.");
    }
  };

  const deleteComfyUiResourceProfile = (model: string) => {
    try {
      comfyUiModelResourceProfilesStore.set({ profiles: removeComfyUiModelResourceProfile(comfyUiResourceProfiles(), model) });
      setComfyUiResourceProfileMessage("Removed resource profile for " + model + ".");
    } catch (cause) {
      setComfyUiResourceProfileMessage(cause instanceof Error ? cause.message : "Could not remove the resource profile.");
    }
  };

  const inspectComfyUiWorkflow = async () => {
    if (comfyUiWorkflowBusy()) return;
    setComfyUiWorkflowBusy(true);
    setComfyUiWorkflowMessage("");
    setComfyUiWorkflowReport(undefined);
    try {
      const report = await getRouter().inspectComfyUiWorkflow({ source: comfyUiWorkflowSource() });
      setComfyUiWorkflowReport(report);
      setComfyUiWorkflowMessage(report.canSubmit ? "Workflow inspection complete. All node types are available." : "Workflow inspection complete. Resolve missing node types before submission.");
    } catch (cause) {
      setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Could not inspect this workflow.");
    } finally {
      setComfyUiWorkflowBusy(false);
    }
  };

  const updateComfyUiWorkflowField = (nodeId: string, inputName: string, kind: "text" | "integer" | "number", rawValue: string) => {
    try {
      if (kind !== "text" && !rawValue.trim()) throw new Error("Enter a numeric value before applying the change.");
      const current = JSON.parse(comfyUiWorkflowSource()) as Record<string, unknown>;
      const value = kind === "text" ? rawValue : Number(rawValue);
      const updated = updateComfyUiWorkflowInput(current, nodeId, inputName, value);
      setComfyUiWorkflowSource(JSON.stringify(updated, null, 2)); setComfyUiWorkflowPackageExport(""); setComfyUiPortabilityExport("");
      setComfyUiWorkflowReport(undefined);
      setComfyUiWorkflowPromptId("");
      setComfyUiWorkflowMessage("Workflow edited. Inspect it again before submission.");
    } catch (cause) {
      setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Could not update this workflow input.");
    }
  };
  const updateComfyUiWorkflowModel = (nodeId: string, inputName: string, value: string) => {
    try {
      const current = JSON.parse(comfyUiWorkflowSource()) as Record<string, unknown>;
      const updated = updateComfyUiWorkflowModelInput(current, nodeId, inputName, value, comfyUiCatalog()?.selectors ?? []);
      setComfyUiWorkflowSource(JSON.stringify(updated, null, 2));
      setComfyUiWorkflowReport(undefined);
      setComfyUiWorkflowPromptId("");
      setComfyUiWorkflowMessage("Model selection changed. Inspect the workflow again before submission.");
    } catch (cause) {
      setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Could not update this model selection.");
    }
  };
  const submitComfyUiWorkflow = async () => {
    if (comfyUiWorkflowSubmitBusy() || !comfyUiWorkflowReport()?.canSubmit) return;
    const approved = window.confirm("Submit this inspected workflow to your local ComfyUI instance now? This starts generation and may consume compute resources.");
    if (!approved) return;
    setComfyUiWorkflowSubmitBusy(true);
    setComfyUiWorkflowMessage("");
    try {
      const result = await getRouter().submitComfyUiWorkflow({ source: comfyUiWorkflowSource(), approved: true });
      setComfyUiWorkflowPromptId(result.promptId);
      setComfyUiWorkflowMessage("Workflow submitted to local ComfyUI.");
    } catch (cause) {
      setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Workflow submission failed.");
    } finally {
      setComfyUiWorkflowSubmitBusy(false);
    }
  };

  const runCveLookup = async () => {
    if (cveBusy()) return;
    setCveBusy(true);
    setCveResult(undefined);
    try {
      setCveResult(await getRouter().lookupNvdCve({ cveId: cveId().trim() }));
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "NVD CVE lookup failed.");
    } finally {
      setCveBusy(false);
    }
  };

  const saveKlipyAppKey = async () => {
    try {
      const result = await getRouter().setKlipyAppKey({ appKey: klipyAppKey() });
      setKlipyConfigured(result.configured);
      setKlipyAppKey("");
      setKlipyItems([]);
      setMcpMessage(result.configured ? "KLIPY app key saved locally." : "KLIPY app key cleared.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not save KLIPY app key.");
    }
  };

  const searchKlipy = async () => {
    if (klipyBusy() || !klipyQuery().trim()) return;
    setKlipyBusy(true);
    setKlipyItems([]);
    setKlipyPage(1);
    try {
      const result = await getRouter().searchKlipyMedia({ query: klipyQuery().trim(), kind: klipyKind(), page: 1, perPage: 24 });
      setKlipyItems(result.items);
      setKlipyHasMore(result.items.length === 24);
      setMcpMessage(result.items.length ? "KLIPY returned " + result.items.length + " results." : "KLIPY returned no matching media.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "KLIPY search failed.");
    } finally {
      setKlipyBusy(false);
    }
  };

  const loadMoreKlipy = async () => {
    if (klipyBusy() || !klipyHasMore()) return;
    setKlipyBusy(true);
    const nextPage = klipyPage() + 1;
    try {
      const result = await getRouter().searchKlipyMedia({ query: klipyQuery().trim(), kind: klipyKind(), page: nextPage, perPage: 24 });
      setKlipyItems((previous) => {
        const ids = new Set(previous.map((item) => item.id));
        return [...previous, ...result.items.filter((item) => !ids.has(item.id))];
      });
      setKlipyPage(nextPage);
      setKlipyHasMore(result.items.length === 24);
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not load more KLIPY results.");
    } finally {
      setKlipyBusy(false);
    }
  };
  const loadKlipyFavorites = async () => {
    try { setKlipyFavorites((await getRouter().listKlipyFavorites({})).items); }
    catch (cause) { setMcpMessage(cause instanceof Error ? cause.message : "Could not load KLIPY favorites."); }
  };
  const addKlipyMediaToTimeline = (item: { id: string; title: string; mediaUrl?: string; kind: "gifs" | "stickers" | "memes" | "clips" }) => {
    try {
      if (!item.mediaUrl) throw new Error("This KLIPY result has no downloadable media URL.");
      const sourceUrl = new URL(item.mediaUrl);
      if (sourceUrl.protocol !== "https:" || sourceUrl.username || sourceUrl.password || sourceUrl.href.length > 2048) {
        throw new Error("Only secure HTTPS KLIPY media URLs can be added.");
      }
      const clipDuration = Number(klipyTimelineDuration());
      if (!Number.isFinite(clipDuration) || clipDuration < 0.25 || clipDuration > 180) {
        throw new Error("Set the timeline reference duration between 0.25 and 180 seconds.");
      }
      const startSeconds = Number(mediaPlayhead());
      const endSeconds = startSeconds + clipDuration;
      if (endSeconds > 180) throw new Error("Move the playhead earlier or shorten the media reference; timelines are limited to 180 seconds.");
      const trackId = "klipy-assets";
      const existing = mediaTracks();
      const target = existing.find((track) => track.id === trackId);
      if (!target && existing.length >= 16) throw new Error("The timeline already has the maximum of 16 tracks.");
      const clipId = "klipy-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
      const clip = { id: clipId, source: sourceUrl.toString(), startSeconds, sourceOffsetSeconds: 0, durationSeconds: clipDuration };
      const nextTracks = target
        ? existing.map((track) => track.id === trackId ? { ...track, clips: [...track.clips, clip] } : track)
        : [...existing, { id: trackId, kind: "video" as const, clips: [clip] }];
      const nextDuration = Math.max(Number(mediaDuration()), endSeconds, 1);
      const validated = createMediaTimeline(nextDuration, nextTracks);
      setMediaTracks(validated.tracks);
      setMediaDuration(String(nextDuration));
      setMediaSelectedClipIds([clipId]);
      setMediaPlayhead(startSeconds);
      setMediaTimelineMessage("Added KLIPY " + item.kind + " as an HTTPS timeline reference. Confirm usage rights/attribution and download a local copy if your render workflow requires local files.");
      setMcpMessage("Added " + item.title + " to the Media Studio timeline.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not add KLIPY media to the timeline.");
    }
  };

  const saveKlipyFavorite = async (item: { id: string; title: string; slug?: string; previewUrl?: string; mediaUrl?: string; kind: "gifs" | "stickers" | "memes" | "clips" }) => {
    try { setKlipyFavorites((await getRouter().saveKlipyFavorite({ item })).items); setMcpMessage("Saved to your local KLIPY favorites."); }
    catch (cause) { setMcpMessage(cause instanceof Error ? cause.message : "Could not save KLIPY favorite."); }
  };
  const removeKlipyFavorite = async (id: string) => {
    try { setKlipyFavorites((await getRouter().removeKlipyFavorite({ id })).items); }
    catch (cause) { setMcpMessage(cause instanceof Error ? cause.message : "Could not remove KLIPY favorite."); }
  };
  const saveVirusTotalApiKey = async () => {
    try {
      const result = await getRouter().setVirusTotalApiKey({ apiKey: virusTotalApiKey() });
      setVirusTotalConfigured(result.configured);
      setVirusTotalApiKey("");
      setMcpMessage(result.configured ? "VirusTotal API key saved locally." : "VirusTotal API key cleared.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not save VirusTotal API key.");
    }
  };

  const saveMalwareBazaarApiKey = async () => {
    try {
      const result = await getRouter().setMalwareBazaarApiKey({ apiKey: malwareBazaarApiKey() });
      setMalwareBazaarConfigured(result.configured);
      setMalwareBazaarApiKey("");
      setMcpMessage(result.configured ? "MalwareBazaar Auth-Key saved locally." : "MalwareBazaar Auth-Key cleared.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not save MalwareBazaar Auth-Key.");
    }
  };

  const runThreatIntelLookup = async () => {
    if (threatIntelBusy()) return;
    setThreatIntelBusy(true);
    setThreatIntelResult(undefined);
    try {
      const result = await getRouter().lookupThreatIntel({ provider: threatIntelProvider(), hash: threatIntelHash().trim() });
      setThreatIntelResult(result);
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Threat-intelligence lookup failed.");
    } finally {
      setThreatIntelBusy(false);
    }
  };

  const syncEditorMcp = async () => {
    try {
      const [github, roblox, unreal, elevenLabs, ida, ghidra, vtStatus, mbStatus, klipyStatus, serverStatuses] = await Promise.all([
        getRouter().getGitHubMcp({}),
        getRouter().getRobloxStudioMcp({}),
        getRouter().getUnrealMcp({}),
        getRouter().getElevenLabsMcp({}),
        getRouter().getIdaProMcp({}),
        getRouter().getGhidraMcp({}),
        getRouter().getVirusTotalApiKeyStatus({}),
        getRouter().getMalwareBazaarApiKeyStatus({}),
        getRouter().getKlipyAppKeyStatus({}),
        getRouter().getMcpServerStatuses({}),
      ]);
      setGitHubMcpEnabled(github.enabled);
      setRobloxMcpEnabled(roblox.enabled);
      setUnrealMcpEnabled(unreal.enabled);
      setUnrealMcpPort(String(unreal.port));
      setElevenLabsMcpEnabled(elevenLabs.enabled);
      setIdaMcpEnabled(ida.enabled);
      setIdaMcpPort(String(ida.port));
      setIdaMcpEndpointPath(ida.endpointPath);
      setGhidraMcpEnabled(ghidra.enabled);
      setGhidraMcpPort(String(ghidra.port));
      setVirusTotalConfigured(vtStatus.configured);
      setMalwareBazaarConfigured(mbStatus.configured);
      setKlipyConfigured(klipyStatus.configured);
      setMcpServerStatuses(serverStatuses.servers);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read game-editor MCP settings.");
    }
  };

  const refreshMcpServerStatuses = async () => {
    const result = await getRouter().getMcpServerStatuses({});
    setMcpServerStatuses(result.servers);
  };

  const refreshMcpStatuses = async () => {
    if (mcpBusy()) return;
    setMcpBusy("refresh");
    try {
      await refreshMcpServerStatuses();
      setMcpMessage("MCP server status refreshed.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not refresh MCP server status.");
    } finally {
      setMcpBusy("");
    }
  };

  const toggleRobloxMcp = async () => {
    if (mcpBusy()) return;
    setMcpBusy("roblox");
    setMcpMessage("");
    try {
      const result = await getRouter().setRobloxStudioMcp({ enabled: !robloxMcpEnabled() });
      setRobloxMcpEnabled(result.enabled);
      await refreshMcpServerStatuses();
      setMcpMessage(result.message ?? "Roblox Studio MCP settings updated.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not update Roblox Studio MCP.");
    } finally {
      setMcpBusy("");
    }
  };

  const toggleGitHubMcp = async () => {
    if (mcpBusy()) return;
    setMcpBusy("github");
    setMcpMessage("");
    try {
      const result = await getRouter().setGitHubMcp({ enabled: !githubMcpEnabled() });
      setGitHubMcpEnabled(result.enabled);
      await refreshMcpServerStatuses();
      setMcpMessage(result.message ?? "GitHub MCP settings updated.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not update GitHub MCP.");
    } finally {
      setMcpBusy("");
    }
  };

  const toggleElevenLabsMcp = async () => {
    if (mcpBusy()) return;
    setMcpBusy("elevenlabs");
    setMcpMessage("");
    try {
      const result = await getRouter().setElevenLabsMcp({ enabled: !elevenLabsMcpEnabled() });
      setElevenLabsMcpEnabled(result.enabled);
      await refreshMcpServerStatuses();
      setMcpMessage(result.message ?? "ElevenLabs MCP settings updated.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not update ElevenLabs MCP.");
    } finally {
      setMcpBusy("");
    }
  };

  const setBinaryAuditFindingStatus = (findingId: string, status: BinaryAuditFindingDraft["status"]) => {
    try {
      const parsed: unknown = JSON.parse(binaryAuditFindingsJson());
      if (!Array.isArray(parsed)) throw new Error("Findings must be a JSON array.");
      const index = parsed.findIndex((item) => !!item && typeof item === "object" && (item as { id?: unknown }).id === findingId);
      if (index < 0) throw new Error("Finding was not found in the evidence log.");
      parsed[index] = { ...(parsed[index] as Record<string, unknown>), status };
      setBinaryAuditFindingsJson(JSON.stringify(parsed, null, 2));
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not update finding review status.");
    }
  };

  const setBinaryAuditFindingRationale = (findingId: string, reviewRationale: string) => {
    try {
      if (reviewRationale.length > 2000) throw new Error("Finding review rationale must be at most 2,000 characters.");
      const parsed: unknown = JSON.parse(binaryAuditFindingsJson());
      if (!Array.isArray(parsed)) throw new Error("Findings must be a JSON array.");
      const index = parsed.findIndex((item) => !!item && typeof item === "object" && (item as { id?: unknown }).id === findingId);
      if (index < 0) throw new Error("Finding was not found in the evidence log.");
      parsed[index] = { ...(parsed[index] as Record<string, unknown>), reviewRationale };
      setBinaryAuditFindingsJson(JSON.stringify(parsed, null, 2));
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not update finding review rationale.");
    }
  };

  const refreshBinaryAuditCases = async () => {
    try {
      const result = await getRouter().listBinaryAuditCases({});
      setBinaryAuditCases(result.cases);
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not load saved Binary Audit cases.");
    }
  };

  const saveCurrentBinaryAuditCase = async () => {
    const plan = binaryAuditPlan();
    if (!plan || binaryAuditBusy()) return;
    if (binaryAuditFindingsJsonError()) { setMcpMessage(binaryAuditFindingsJsonError()); return; }
    if (duplicateBinaryAuditFindingIds().length) { setMcpMessage("Finding IDs must be unique before saving a case."); return; }
    setBinaryAuditBusy(true);
    try {
      const findings = JSON.parse(binaryAuditFindingsJson());
      if (!Array.isArray(findings)) throw new Error("Findings must be a JSON array.");
      const result = await getRouter().saveBinaryAuditCase({
        ...(binaryAuditCaseId() ? { id: binaryAuditCaseId() } : {}),
        name: binaryAuditCaseName().trim() || plan.fileName,
        plan: { fileName: plan.fileName, target: plan.target as "application" | "firmware" | "library" | "unknown", ...(binaryAuditFormat().trim() ? { format: binaryAuditFormat().trim() } : {}), ...(binaryAuditArchitecture().trim() ? { architecture: binaryAuditArchitecture().trim() } : {}), ...(binaryAuditEntryPoint().trim() ? { entryPoint: binaryAuditEntryPoint().trim() } : {}), imports: binaryAuditImports().split(",").map((value) => value.trim()).filter(Boolean).slice(0, 200) },
        findings,
        notes: binaryAuditCaseNotes().split("\n").filter((note) => note.trim()).slice(0, 100),
        report: binaryAuditReport(),
        reviewStatus: binaryAuditCaseReviewStatus(),
      });
      setBinaryAuditCaseId(result.auditCase.id);
      await refreshBinaryAuditCases();
      setMcpMessage("Binary Audit case saved locally.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not save Binary Audit case.");
    } finally { setBinaryAuditBusy(false); }
  };

  const openBinaryAuditCase = async (id: string) => {
    const item = binaryAuditCases().find((entry) => entry.id === id);
    if (!item || binaryAuditBusy()) return;
    setBinaryAuditBusy(true);
    try {
      setBinaryAuditCaseId(item.id);
      setBinaryAuditCaseName(item.name);
      setBinaryAuditCaseReviewStatus(item.reviewStatus ?? "not-reviewed");
      setBinaryAuditFile(item.plan.fileName);
      setBinaryAuditFormat(item.plan.format ?? "");
      setBinaryAuditArchitecture(item.plan.architecture ?? "");
      setBinaryAuditTarget(item.plan.target ?? "unknown");
      setBinaryAuditEntryPoint(item.plan.entryPoint ?? "");
      setBinaryAuditImports((item.plan.imports ?? []).join(", "));
      setBinaryAuditFindingsJson(JSON.stringify(item.findings, null, 2));
      setBinaryAuditCaseNotes(item.notes.join("\n"));
      setBinaryAuditReport(item.report ?? "");
      const plan = await getRouter().createBinaryAuditPlan({
        fileName: item.plan.fileName,
        target: item.plan.target ?? "unknown",
        ...(item.plan.format ? { format: item.plan.format } : {}),
        ...(item.plan.architecture ? { architecture: item.plan.architecture } : {}),
        ...(item.plan.entryPoint ? { entryPoint: item.plan.entryPoint } : {}),
        ...(item.plan.imports ? { imports: item.plan.imports } : {}),
      });
      setBinaryAuditPlan(plan);
      const brief = await getRouter().createBinaryAuditAgentBrief({
        fileName: item.plan.fileName,
        ...(binaryAuditFormat().trim() ? { format: binaryAuditFormat().trim() } : {}),
        ...(binaryAuditArchitecture().trim() ? { architecture: binaryAuditArchitecture().trim() } : {}),
        target: binaryAuditTarget(),
        ...(binaryAuditEntryPoint().trim() ? { entryPoint: binaryAuditEntryPoint().trim() } : {}),
        imports: binaryAuditImports().split(",").map((value) => value.trim()).filter(Boolean).slice(0, 200),
      });
      setBinaryAuditAgentBrief(brief);
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not reopen Binary Audit case.");
    } finally { setBinaryAuditBusy(false); }
  };

  const exportBinaryAuditCase = async (id: string) => {
    try {
      const result = await getRouter().exportBinaryAuditCase({ id });
      setBinaryAuditTransfer(result.source);
      setMcpMessage("Case export prepared as versioned JSON.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not export Binary Audit case.");
    }
  };

  const importBinaryAuditCase = async () => {
    if (!binaryAuditTransfer().trim()) return;
    try {
      const result = await getRouter().importBinaryAuditCase({ source: binaryAuditTransfer() });
      await refreshBinaryAuditCases();
      setBinaryAuditCaseId(result.auditCase.id);
      await openBinaryAuditCase(result.auditCase.id);
      setMcpMessage("Binary Audit case imported.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not import Binary Audit case.");
    }
  };

  const exportFilteredBinaryAuditArchive = async () => {
    const ids = filteredBinaryAuditCases().map((item) => item.id);
    try {
      const result = await getRouter().exportBinaryAuditArchive({ ids });
      setBinaryAuditTransfer(result.source);
      setMcpMessage(`Exported ${ids.length} filtered Binary Audit cases as a versioned archive.`);
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not export Binary Audit archive.");
    }
  };

  const importBinaryAuditArchive = async () => {
    if (!binaryAuditTransfer().trim()) return;
    try {
      const result = await getRouter().importBinaryAuditArchive({ source: binaryAuditTransfer() });
      await refreshBinaryAuditCases();
      setMcpMessage(`Imported ${result.auditCases.length} Binary Audit cases.`);
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not import Binary Audit archive.");
    }
  };

  const deleteBinaryAuditCase = async (id: string) => {
    try {
      await getRouter().removeBinaryAuditCase({ id });
      await refreshBinaryAuditCases();
      if (binaryAuditCaseId() === id) setBinaryAuditCaseId("");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not delete Binary Audit case.");
    }
  };

  const importBinaryAuditAgentResult = async () => {
    const plan = binaryAuditPlan();
    if (!plan || !binaryAuditAgentResultJson().trim() || binaryAuditBusy()) return;
    setBinaryAuditBusy(true);
    try {
      const result = await getRouter().parseBinaryAuditAgentResult({
        source: binaryAuditAgentResultJson(),
        plan: { fileName: plan.fileName, target: plan.target as "application" | "firmware" | "library" | "unknown", ...(binaryAuditFormat().trim() ? { format: binaryAuditFormat().trim() } : {}), ...(binaryAuditArchitecture().trim() ? { architecture: binaryAuditArchitecture().trim() } : {}), ...(binaryAuditEntryPoint().trim() ? { entryPoint: binaryAuditEntryPoint().trim() } : {}) },
      });
      const existing = JSON.parse(binaryAuditFindingsJson());
      if (!Array.isArray(existing)) throw new Error("Existing findings must be a JSON array.");
      const used = new Set(existing.map((item) => item && typeof item.id === "string" ? item.id : "").filter(Boolean));
      const additions = result.findings.map((finding) => {
        let id = finding.id;
        let suffix = 2;
        while (used.has(id)) id = finding.id + "-" + suffix++;
        used.add(id);
        return { ...finding, id };
      });
      setBinaryAuditFindingsJson(JSON.stringify([...existing, ...additions], null, 2));
      setBinaryAuditReport(result.report);
      setMcpMessage(additions.length + " agent finding(s) imported. All agent claims marked confirmed were downgraded to needs-review; review evidence before disposition.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not import agent findings.");
    } finally { setBinaryAuditBusy(false); }
  };

  const buildBinaryAuditReport = async () => {
    const plan = binaryAuditPlan();
    if (!plan || binaryAuditBusy()) return;
    if (binaryAuditFindingsJsonError()) { setMcpMessage(binaryAuditFindingsJsonError()); return; }
    if (duplicateBinaryAuditFindingIds().length) { setMcpMessage("Finding IDs must be unique before generating a report."); return; }
    setBinaryAuditBusy(true);
    try {
      const findings = JSON.parse(binaryAuditFindingsJson());
      if (!Array.isArray(findings)) throw new Error("Findings must be a JSON array.");
      const report = await getRouter().createBinaryAuditReport({
        plan: { fileName: plan.fileName, target: plan.target as "application" | "firmware" | "library" | "unknown", ...(binaryAuditFormat().trim() ? { format: binaryAuditFormat().trim() } : {}), ...(binaryAuditArchitecture().trim() ? { architecture: binaryAuditArchitecture().trim() } : {}), ...(binaryAuditEntryPoint().trim() ? { entryPoint: binaryAuditEntryPoint().trim() } : {}) },
        findings,
      });
      setBinaryAuditReport(report);
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not generate binary audit report.");
    } finally { setBinaryAuditBusy(false); }
  };

  const refreshBinaryScannerStatus = async () => {
    try {
      const status = await getRouter().getBinaryScannerStatus({});
      setBinaryScannerStatus(status);
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not check local scanner executables.");
    }
  };

  const loadBinaryScanProfile = async () => {
    try {
      const profile = await getRouter().resolveBinaryScanProfile({ profile: binaryScanProfileId() });
      setBinaryScanProfile(profile);
      setBinaryAuditTarget(profile.profile.target as "application" | "firmware" | "library" | "unknown");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not load scanner profile.");
    }
  };

  const importBinaryScannerResults = async () => {
    if (binaryAuditBusy()) return;
    setBinaryAuditBusy(true);
    try {
      const imported = await getRouter().importBinaryScannerJson({ scanner: binaryScannerKind(), source: binaryScannerJson() });
      const existing = JSON.parse(binaryAuditFindingsJson());
      if (!Array.isArray(existing)) throw new Error("Existing findings must be a JSON array before importing scanner results.");
      const used = new Set(existing.map((item) => item && typeof item.id === "string" ? item.id : "").filter(Boolean));
      const additions = imported.findings.map((finding) => {
        let id = finding.id;
        let suffix = 2;
        while (used.has(id)) id = finding.id + "-" + suffix++;
        used.add(id);
        return { ...finding, id };
      });
      setBinaryAuditFindingsJson(JSON.stringify([...existing, ...additions], null, 2));
      setMcpMessage(imported.warnings.length ? imported.warnings.join(" ") : additions.length + " scanner finding(s) imported as needs-review.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not import scanner results.");
    } finally { setBinaryAuditBusy(false); }
  };

  const buildBinaryAuditPlan = async () => {
    const fileName = binaryAuditFile().trim();
    if (!fileName || binaryAuditBusy()) return;
    setBinaryAuditBusy(true);
    try {
      const plan = await getRouter().createBinaryAuditPlan({
        fileName,
        ...(binaryAuditFormat().trim() ? { format: binaryAuditFormat().trim() } : {}),
        ...(binaryAuditArchitecture().trim() ? { architecture: binaryAuditArchitecture().trim() } : {}),
        target: binaryAuditTarget(),
        ...(binaryAuditEntryPoint().trim() ? { entryPoint: binaryAuditEntryPoint().trim() } : {}),
        imports: binaryAuditImports().split(",").map((value) => value.trim()).filter(Boolean).slice(0, 200),
      });
      setBinaryAuditPlan(plan);
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not build binary audit plan.");
    } finally { setBinaryAuditBusy(false); }
  };

  const queueBinaryAuditBriefForAgent = async () => {
    const fileName = binaryAuditFile().trim();
    if (!fileName || !binaryAuditAgentBrief()) return;
    setBinaryAuditBusy(true);
    try {
      const result = await getRouter().queueBinaryAuditAgentBrief({
        fileName,
        ...(binaryAuditFormat().trim() ? { format: binaryAuditFormat().trim() } : {}),
        ...(binaryAuditArchitecture().trim() ? { architecture: binaryAuditArchitecture().trim() } : {}),
        target: binaryAuditTarget(),
        ...(binaryAuditEntryPoint().trim() ? { entryPoint: binaryAuditEntryPoint().trim() } : {}),
        imports: binaryAuditImports().split(",").map((value) => value.trim()).filter(Boolean).slice(0, 200),
      });
      setMcpMessage(result.queued ? "Binary audit brief queued for the next agent context build." : "Could not queue the binary audit brief.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not queue the binary audit brief.");
    } finally { setBinaryAuditBusy(false); }
  };

  const toggleGhidraMcp = async () => {
    if (mcpBusy()) return;
    const port = Number(ghidraMcpPort());
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setMcpMessage("Use a loopback Ghidra MCP port between 1024 and 65535.");
      return;
    }
    setMcpBusy("ghidra");
    setMcpMessage("");
    try {
      const result = await getRouter().setGhidraMcp({ enabled: !ghidraMcpEnabled(), port });
      setGhidraMcpEnabled(result.enabled);
      await refreshMcpServerStatuses();
      setMcpMessage(result.message ?? "Ghidra MCP settings updated.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not update Ghidra MCP.");
    } finally {
      setMcpBusy("");
    }
  };

  const toggleIdaMcp = async () => {
    if (mcpBusy()) return;
    const port = Number(idaMcpPort());
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setMcpMessage("Use a loopback IDA MCP port between 1024 and 65535.");
      return;
    }
    setMcpBusy("ida");
    setMcpMessage("");
    try {
      const result = await getRouter().setIdaProMcp({ enabled: !idaMcpEnabled(), port, endpointPath: idaMcpEndpointPath() });
      setIdaMcpEnabled(result.enabled);
      await refreshMcpServerStatuses();
      setMcpMessage(result.message ?? "IDA Pro MCP settings updated.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not update IDA Pro MCP.");
    } finally {
      setMcpBusy("");
    }
  };

  const toggleUnrealMcp = async () => {
    if (mcpBusy()) return;
    const port = Number(unrealMcpPort());
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setMcpMessage("Use a loopback MCP port between 1024 and 65535.");
      return;
    }
    setMcpBusy("unreal");
    setMcpMessage("");
    try {
      const result = await getRouter().setUnrealMcp({ enabled: !unrealMcpEnabled(), port });
      setUnrealMcpEnabled(result.enabled);
      await refreshMcpServerStatuses();
      setMcpMessage(result.message ?? "Unreal MCP settings updated.");
    } catch (cause) {
      setMcpMessage(cause instanceof Error ? cause.message : "Could not update Unreal MCP.");
    } finally {
      setMcpBusy("");
    }
  };

  const searchModelCatalog = async () => {
    const query = modelSearchQuery().trim();
    if (!query || modelSearchBusy()) return;
    setModelSearchBusy(true);
    setError("");
    try {
      const result = await getRouter().searchHuggingFaceModels({ query, limit: 20 });
      setModelCandidates(result.candidates);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Hugging Face model search failed.");
    } finally { setModelSearchBusy(false); }
  };

  const inspectHuggingFaceArtifacts = async (candidate: ModelCandidate | GameModelCandidate) => {
    const repository = "id" in candidate ? candidate.id : candidate.repository;
    if (("gated" in candidate && candidate.gated) || artifactBusy()) return;
    setArtifactBusy(true);
    setArtifactRepository(repository);
    setArtifactCandidates([]);
    setDownloadStatus("");
    setError("");
    try {
      const result = await getRouter().listHuggingFaceArtifacts({ repository });
      setArtifactCandidates(result.candidates);
      if (!result.candidates.length) setDownloadStatus("No public GGUF files with verified SHA-256 metadata were found in this repository.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not inspect Hugging Face GGUF artifacts.");
    } finally {
      setArtifactBusy(false);
    }
  };

  const downloadHuggingFaceArtifact = async (artifact: HuggingFaceArtifact) => {
    if (downloadBusy()) return;
    setDownloadBusy(artifact.filename);
    setDownloadStatus("Resolving a pinned, hash-verified download…");
    setError("");
    activeModelDownload = new AbortController();
    try {
      const result = await getRouter().downloadHuggingFaceArtifact(
        { repository: artifact.repository, filename: artifact.filename, revision: artifact.revision, sha256: artifact.sha256, sizeBytes: artifact.sizeBytes },
        { signal: activeModelDownload.signal },
      );
      setDownloadStatus(`Verified and stored ${result.filename} · ${formatBytes(result.bytesReceived)} · SHA-256 ${result.sha256.slice(0, 12)}… · ${result.path}`);
    } catch (cause) {
      const cancelled = cause instanceof Error && (cause.name === "AbortError" || /abort|cancel/i.test(cause.message));
      setDownloadStatus(cancelled ? "Model download cancelled." : "Model download failed.");
      setError(cancelled ? "" : cause instanceof Error ? cause.message : "Hugging Face model download failed.");
    } finally {
      activeModelDownload = undefined;
      setDownloadBusy("");
    }
  };

  const cancelModelDownload = () => activeModelDownload?.abort();

  const refreshDeveloperTools = async () => {
    setToolScanBusy(true);
    setToolScanMessage("");
    try {
      const result = await getRouter().detectDeveloperTools({});
      setToolStatuses(result.tools);
      const available = result.tools.filter((tool) => tool.status === "available").length;
      const manual = result.tools.filter((tool) => tool.status === "manual").length;
      setToolScanMessage(`Found ${available} command-line tools. ${manual} libraries or GUI apps need manual verification.`);
    } catch (cause) {
      setToolScanMessage(cause instanceof Error ? cause.message : "Could not inspect local developer tools.");
    } finally {
      setToolScanBusy(false);
    }
  };

  const toolStatus = (id: string) => toolStatuses().find((item) => item.id === id);

  const loadToolSetupPlan = async (toolId: string) => {
    setToolPlanBusy(toolId);
    try {
      const plan = await getRouter().getDeveloperToolSetupPlan({ toolId });
      setToolSetupPlans((current) => ({ ...current, [toolId]: plan }));
    } catch (cause) {
      setToolScanMessage(cause instanceof Error ? cause.message : "Could not create a setup plan.");
    } finally {
      setToolPlanBusy("");
    }
  };

  const formatSetupCommand = (command: ToolSetupPlan["commands"][number]) =>
    [command.executable, ...command.args.map((arg) => /\\s/.test(arg) ? JSON.stringify(arg) : arg)].join(" ");


  const refreshLocalRuntimes = async (llamacppPort?: number, localaiPort?: number) => {
    setLocalLoading(true);
    try {
      const result = await getRouter().getLocalModels({ ...(llamacppPort ? { llamacppPort } : {}), ...(localaiPort ? { localaiPort } : {}) });
      setLocalRuntimes(result.runtimes);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not discover local inference runtimes.");
    } finally {
      setLocalLoading(false);
    }
  };

  const refreshInstalledModels = async () => {
    try {
      const files = await operator.listInstalledModels({ signal: ctx.signal });
      setInstalledModels([...files]);
      if (!files.some((file) => file.id === selectedGguf())) setSelectedGguf(files[0]?.id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not list installed GGUF models.");
    }
  };

  const refreshLlamaServerState = async () => {
    try {
      const state = await operator.getLlamaServerState({ signal: ctx.signal });
      setLlamaServerState(state);
      setLlamaPort(String(state.port));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read llama.cpp server state.");
    }
  };

  const startLlamaServer = async () => {
    const port = Number(llamaPort());
    const contextSize = Number(llamaContext());
    const gpuLayers = Number(llamaGpuLayers());
    if (!selectedGguf()) { setError("Select a downloaded GGUF model first."); return; }
    setLlamaBusy(true);
    setError("");
    setLlamaMessage("Starting llama.cpp and waiting for its local health endpoint…");
    try {
      const state = await operator.startLlamaServer({ modelId: selectedGguf(), port, contextSize, gpuLayers }, { signal: ctx.signal });
      setLlamaServerState(state);
      const inventory = await getRouter().getLocalModels({ llamacppPort: port });
      const local = inventory.runtimes.find((runtime) => runtime.runtime === "llamacpp");
      const model = local?.models.find((entry) => entry.id === state.modelId || entry.id.includes(selectedGguf())) ?? local?.models[0];
      if (!local?.available || !model) throw new Error("llama.cpp started, but its OpenAI-compatible model inventory could not be read.");
      const connected = await getRouter().connectLlamaCppProvider({ port, modelId: model.id, contextLength: model.contextLength ?? contextSize });
      setLlamaMessage("Running " + connected.modelId + " as OpenCode provider " + connected.providerId + ". Tool calling remains disabled until a separate capability test passes.");
      await refresh();
      await refreshLocalRuntimes(port);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start local llama.cpp.");
      setLlamaMessage("llama.cpp start or provider registration failed.");
      await refreshLlamaServerState();
    } finally { setLlamaBusy(false); }
  };

  const verifyLlamaCppTools = async () => {
    setLlamaBusy(true);
    setError("");
    try {
      const result = await getRouter().verifyLlamaCppToolCalling({});
      setLlamaMessage(result.reason);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Tool-call verification failed.");
    } finally { setLlamaBusy(false); }
  };

  const stopLlamaServer = async () => {
    setLlamaBusy(true);
    setError("");
    try {
      const state = await operator.stopLlamaServer({ signal: ctx.signal });
      await getRouter().disconnectLlamaCppProvider({});
      setLlamaServerState(state);
      setLlamaMessage("Local llama.cpp server stopped and provider removed.");
      await refresh();
      await refreshLocalRuntimes();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not stop llama.cpp.");
    } finally { setLlamaBusy(false); }
  };

  const installOllamaModel = async () => {
    const model = pullModel().trim();
    if (!model || pulling()) return;
    setPulling(true);
    activePull = new AbortController();
    setPullStatus("Starting Ollama pull…");
    setError("");
    try {
      const result = await getRouter().pullOllama({ model }, { signal: activePull.signal });
      setPullStatus(`Installed ${result.model}`);
      await refreshLocalRuntimes();
    } catch (cause) {
      const cancelled = cause instanceof Error && (cause.name === "AbortError" || /abort|cancel/i.test(cause.message));
      setError(cancelled ? "" : cause instanceof Error ? cause.message : "Ollama model pull failed.");
      setPullStatus(cancelled ? "Pull cancelled" : "Pull failed");
    } finally {
      activePull = undefined;
      setPulling(false);
    }
  };

  const cancelOllamaPull = () => activePull?.abort();

  const formatBytes = (value?: number) => {
    if (value === undefined || !Number.isFinite(value)) return "Size unknown";
    if (value >= 1024 ** 3) return (value / 1024 ** 3).toFixed(1) + " GiB";
    return (value / 1024 ** 2).toFixed(0) + " MiB";
  };

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      // The authenticated server ref is supplied by OpenCode; credentials never enter plugin storage.
      const client = ctx.client as unknown as { provider: { list(): Promise<unknown> } };
      const response = await client.provider.list();
      const payload = response && typeof response === "object" && "data" in response
        ? (response as { data: unknown }).data
        : response;
      setModels(readProviderModels(payload));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load provider inventory.");
    } finally {
      setLoading(false);
    }
  };

  const options = createMemo(() => {
    const query = filter().trim().toLocaleLowerCase();
    return models().filter((item) => !query ||
      item.modelId.toLocaleLowerCase().includes(query) ||
      item.provider.toLocaleLowerCase().includes(query));
  });

  const key = (model?: ModelOption) => model ? model.provider + "::" + model.modelId : "";
  let mutationQueue: Promise<void> = Promise.resolve();

  const parse = (value: string) => {
    const split = value.indexOf("::");
    if (split < 1) return undefined;
    const found = models().find((item) => item.provider === value.slice(0, split) && item.modelId === value.slice(split + 2));
    return found ? { ...found } : undefined;
  };

  const save = (role: Role, slot: "primary" | "fallback", value: string) => {
    const perform = async () => {
    const reference = parse(value);
    const next = structuredClone(saved.value ?? {}) as Record<string, Assignment>;
    const current = next[role];
    if (!value && slot === "primary") delete next[role];
    else if (!value && slot === "fallback") {
      if (current) delete current.fallback;
    } else {
      if (!reference) return;
      const assignment: Assignment = current ? structuredClone(current) : { primary: reference };
      if (slot === "primary") assignment.primary = reference;
      else assignment.fallback = reference;
      if (assignment.fallback && key(assignment.primary) === key(assignment.fallback)) {
        setError("Primary and fallback must be different models.");
        return;
      }
      next[role] = assignment;
    }
    setError("");
    try {
      await getRouter().setAssignments({ assignments: next });
      saved.set(next as typeof saved.value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save agent assignments.");
    }
    };
    const queued = mutationQueue.then(perform, perform);
    mutationQueue = queued.then(() => undefined, () => undefined);
    return queued;
  };

  const savePromptTemplate = () => {
    const name = promptName().trim();
    const prompt = promptText();
    if (!name || name.length > 120 || !prompt.trim() || prompt.length > 12000) {
      setComfyUiWorkflowMessage("Prompt name and prompt text are required (maximum 120 and 12,000 characters).");
      return;
    }
    const tags = [...new Set(promptTags().split(",").map((tag) => tag.trim()).filter(Boolean))];
    if (tags.length > 20 || tags.some((tag) => tag.length > 48)) {
      setComfyUiWorkflowMessage("Use no more than 20 tags, each 48 characters or fewer.");
      return;
    }
    const current = promptTemplates();
    const id = editingPromptId() || `prompt-${Date.now()}`;
    const next: SavedPrompt = { id, name, category: promptCategory(), prompt, tags, favorite: current.find((item) => item.id === id)?.favorite ?? false, updatedAt: Date.now() };
    const templates = current.some((item) => item.id === id) ? current.map((item) => item.id === id ? next : item) : [...current, next];
    if (templates.length > 500) {
      setComfyUiWorkflowMessage("Prompt library is full (500 prompts maximum). Delete an entry before adding another.");
      return;
    }
    promptLibraryStore.set({ templates });
    setEditingPromptId(""); setPromptName(""); setPromptText(""); setPromptTags(""); setPromptCategory("general");
    setComfyUiWorkflowMessage("Prompt saved to your persistent library.");
  };
  const editPromptTemplate = (item: SavedPrompt) => {
    setEditingPromptId(item.id); setPromptName(item.name); setPromptCategory(item.category); setPromptText(item.prompt); setPromptTags(item.tags.join(", "));
  };
  const togglePromptFavorite = (id: string) => promptLibraryStore.set({ templates: promptTemplates().map((item) => item.id === id ? { ...item, favorite: !item.favorite } : item) });
  const removePromptTemplate = (id: string) => {
    promptLibraryStore.set({ templates: promptTemplates().filter((item) => item.id !== id) });
    if (editingPromptId() === id) setEditingPromptId("");
  };
  const usePromptInMediaStudio = (prompt: string) => {
    setMediaScript(prompt);
    setComfyUiWorkflowMessage("Prompt loaded into Media Studio's script field.");
  };
  const saveComfyUiWorkflowPreset = () => {
    const name = comfyUiWorkflowPresetName().trim();
    const source = comfyUiWorkflowSource();
    if (!name || name.length > 120) { setComfyUiWorkflowMessage("Enter a workflow preset name (maximum 120 characters)."); return; }
    if (!source.trim() || source.length > 5_000_000) { setComfyUiWorkflowMessage("Import a workflow first (maximum 5 MB)."); return; }
    try {
      const parsed = JSON.parse(source);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Workflow must be an API-format JSON object.");
      const current = comfyUiWorkflowPresets();
      if (current.length >= 50) { setComfyUiWorkflowMessage("Workflow preset library is full (50 presets maximum). Delete one before saving another."); return; }
      const id = "workflow-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
      comfyUiWorkflowLibraryStore.set({ workflows: [...current, { id, name, source, updatedAt: Date.now() }] });
      setComfyUiWorkflowPresetName("");
      setComfyUiWorkflowMessage("Workflow preset saved locally. Applying it later will require a fresh inspection.");
    } catch (cause) { setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Workflow JSON is invalid."); }
  };
  const loadComfyUiWorkflowPreset = (id: string) => {
    const preset = comfyUiWorkflowPresets().find((item) => item.id === id);
    if (!preset) return;
    setComfyUiWorkflowSource(preset.source); setComfyUiWorkflowPackageExport(""); setComfyUiPortabilityExport(""); setComfyUiWorkflowReport(undefined); setComfyUiWorkflowPromptId("");
    setComfyUiWorkflowMessage("Loaded preset: " + preset.name + ". Inspect the workflow again before submission.");
  };
  const deleteComfyUiWorkflowPreset = (id: string) => {
    comfyUiWorkflowLibraryStore.set({ workflows: comfyUiWorkflowPresets().filter((item) => item.id !== id) });
    setComfyUiWorkflowMessage("Workflow preset deleted.");
  };

  const exportComfyUiWorkflowPresets = () => {
    try {
      setComfyUiWorkflowBundleExport(exportComfyUiWorkflowBundle(comfyUiWorkflowPresets()));
      setComfyUiWorkflowMessage("Workflow bundle exported. Copy the JSON below to transfer it to another Wicked Code installation.");
    } catch (cause) { setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Could not export workflow presets."); }
  };
  const importComfyUiWorkflowPresets = () => {
    try {
      const incoming = importComfyUiWorkflowBundle(comfyUiWorkflowBundleSource());
      const merged = mergeComfyUiWorkflowPresets(comfyUiWorkflowPresets(), incoming);
      comfyUiWorkflowLibraryStore.set({ workflows: merged.workflows });
      setComfyUiWorkflowBundleSource("");
      setComfyUiWorkflowBundleExport("");
      setComfyUiWorkflowMessage("Imported " + merged.imported + " workflow preset(s); skipped " + merged.skipped + " ID collision(s). Local presets were not overwritten.");
    } catch (cause) { setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Could not import workflow bundle."); }
  };

  const applyPromptToComfyUiWorkflow = (prompt: string) => {
    try {
      const textTargets = comfyUiEditableFields().filter((field) => field.inputName === "text");
      const target = textTargets.find((field) => field.nodeId === comfyUiPromptTarget()) ?? (textTargets.length === 1 ? textTargets[0] : undefined);
      if (!target) throw new Error(textTargets.length ? "Choose the ComfyUI text node to receive this prompt." : "Import a ComfyUI API workflow with an editable text input first.");
      const current = JSON.parse(comfyUiWorkflowSource()) as Record<string, unknown>;
      const updated = updateComfyUiWorkflowInput(current, target.nodeId, target.inputName, prompt.slice(0, 10000));
      setComfyUiWorkflowSource(JSON.stringify(updated, null, 2));
      setComfyUiWorkflowReport(undefined);
      setComfyUiWorkflowPromptId("");
      setComfyUiWorkflowMessage("Prompt applied to text input on node " + target.nodeId + ". Inspect the updated workflow before submitting.");
    } catch (cause) {
      setComfyUiWorkflowMessage(cause instanceof Error ? cause.message : "Could not apply this prompt to the workflow.");
    }
  };

  return (
    <div class={`wicked-theme-shell wicked-theme-${backgroundTheme()}`}>
    <ctx.ui.SettingsLayout
      title="Wicked Model Hub"
      description="Discover connected models and assign specialized models to Wicked Code agents."
      actions={<ctx.ui.Button variant="neutral" busy={loading()} onClick={() => void refresh()}>Refresh models</ctx.ui.Button>}
    >

      <ctx.ui.SettingsSection title="Autonomous background teachers" footer="Set up the two bundled teacher models and a separate evaluator in one click. Each teacher has its own daily lesson budget. Press Start to opt in; after that, teachers resume from saved settings and work during eligible idle periods. Approved lessons grow the knowledge base; model-weight training remains a separate, gated workflow.">
        <div class="wicked-hub-tool-actions">
          <ctx.ui.Button variant="submit" disabled={teacherBusy() || teacherStatus()?.configured} onClick={() => void configureRecommendedTeachers()}>Set up bundled teachers</ctx.ui.Button>
          <ctx.ui.Button variant="neutral" busy={teacherBusy()} onClick={() => void refreshTeacherPanel()}>Refresh teacher status</ctx.ui.Button>
          <ctx.ui.Button variant="submit" disabled={teacherBusy() || studentTrainingBusy() || !teacherStatus()?.configured || teacherStatus()?.running || teacherStatus()?.paused || studentTrainingStatus()?.lifecycle.phase === "training" || studentTrainingStatus()?.lifecycle.phase === "cancelling"} onClick={() => void runTeacherAction("start")}>Start</ctx.ui.Button>
          <ctx.ui.Button variant="neutral" disabled={teacherBusy() || !teacherStatus()?.enabled || teacherStatus()?.paused || (!teacherStatus()?.running && studentTrainingStatus()?.lifecycle.phase !== "training" && studentTrainingStatus()?.lifecycle.phase !== "cancelling")} onClick={() => void runTeacherAction("pause")}>Pause</ctx.ui.Button>
          <ctx.ui.Button variant="neutral" disabled={teacherBusy() || !teacherStatus()?.paused || studentTrainingStatus()?.lifecycle.phase === "training" || studentTrainingStatus()?.lifecycle.phase === "cancelling"} onClick={() => void runTeacherAction("resume")}>Resume</ctx.ui.Button>
          <ctx.ui.Button variant="ghost" disabled={teacherBusy()} onClick={() => void runTeacherAction("stop")}>Stop</ctx.ui.Button>
        </div>
        <Show when={teacherStatus()}>{(status) => (
          <div class="wicked-hub-tool-card">
            <div class="wicked-hub-role-heading"><strong>{status().running ? "Running" : status().enabled ? "Enabled · idle" : "Disabled"}</strong><span>{status().paused ? "Paused" : status().configured ? "Configured" : "Needs configuration"}</span></div>
            <p>{status().completed} lessons accepted · {status().rejected} rejected · {status().teachers.length} teacher(s) registered</p>
            <Show when={status().inference.running}><p>Active model: {status().inference.modelId} · GPU layers: {status().inference.gpuLayers}</p></Show>
            <For each={status().teachers}>{(teacher) => <p>{teacher.id} · {teacher.role} · {teacher.lessonsToday}/{teacher.dailyLimit} lessons today</p>}</For>
            <Show when={status().lastError}><p role="alert">{status().lastError}</p></Show>
            <Show when={status().inference.lastError}><p role="alert">{status().inference.lastError}</p></Show>
            <For each={status().lastResourceDecisions}>{(decision) => <small>{decision.teacherId}: {decision.mode}{decision.reason ? " · " + decision.reason : ""}</small>}</For>
          </div>
        )}</Show>
        <label><span>Teacher preferences (JSON)</span><textarea rows={16} spellcheck={false} value={teacherPreferences()} onInput={(event) => setTeacherPreferences(event.currentTarget.value)} /></label>
        <p>Configure each teacher with a unique ID and model ID, role (code, reasoning, vision, or general), enabled flag, independent dailyBudget (0–96), and estimated memoryMiB. Set evaluatorModelId to a different installed model. intervalMinutes must be 5–1440; maxLessonsPerCycle must be 1–12. Save validates the complete configuration before applying it.</p>
        <div class="wicked-hub-tool-actions">
          <ctx.ui.Button variant="submit" busy={teacherBusy()} onClick={() => void saveTeacherPreferences()}>Validate and save preferences</ctx.ui.Button>
          <ctx.ui.Button variant="ghost" disabled={teacherBusy()} onClick={() => void refreshTeacherPanel()}>Reload saved JSON</ctx.ui.Button>
        </div>
        <Show when={teacherMessage()}><p class="wicked-hub-runtime-status" role="status">{teacherMessage()}</p></Show>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Student training checkpoints" footer="Downloads are explicit and cancellable. Only catalogued public Apache-2.0 Safetensors checkpoints at immutable revisions are accepted. Files are integrity-checked and installed atomically under Wicked Code's local training directory.">
        <div class="wicked-hub-tool-actions">
          <label><span>Training checkpoint</span>
            <select value={selectedStudentCheckpointId()} onChange={(event) => setSelectedStudentCheckpointId(event.currentTarget.value)}>
              <For each={studentCheckpointCatalog()}>{(checkpoint) => <option value={checkpoint.id}>{checkpoint.displayName} · {(checkpoint.estimatedDownloadBytes / 1_000_000_000).toFixed(1)} GB · {checkpoint.baseModelStatus === "verified-base-registered" ? "base registered" : "base required"}</option>}</For>
            </select>
          </label>
          <ctx.ui.Button variant="neutral" busy={studentCheckpointBusy()} onClick={() => void refreshStudentCheckpointDownloads()}>Refresh checkpoint catalog</ctx.ui.Button>
          <ctx.ui.Button variant="submit" disabled={studentCheckpointBusy() || !studentCheckpointCatalog().length || studentCheckpointDownloadStatus()?.phase === "downloading" || studentCheckpointDownloadStatus()?.phase === "cancelling"} onClick={() => void startStudentCheckpointDownload()}>Download checkpoint</ctx.ui.Button>
          <ctx.ui.Button variant="ghost" disabled={studentCheckpointBusy() || (studentCheckpointDownloadStatus()?.phase !== "downloading" && studentCheckpointDownloadStatus()?.phase !== "cancelling")} onClick={() => void cancelStudentCheckpointDownload()}>Cancel download</ctx.ui.Button>
        </div>
        <Show when={studentCheckpointDownloadStatus()}>{(download) => (
          <div class="wicked-hub-tool-card">
            <div class="wicked-hub-role-heading"><strong>{download().phase}</strong><span>{download().progress ? download().progress!.progress.toFixed(1) + "%" : "No transfer progress yet"}</span></div>
            <Show when={download().progress}>{(progress) => <p>{progress().checkpointId} · {progress().file || "Finalizing"} · {progress().filesCompleted}/{progress().filesTotal} files · {(progress().bytesReceived / 1_000_000_000).toFixed(2)}/{(progress().totalBytes / 1_000_000_000).toFixed(2)} GB</p>}</Show>
            <Show when={download().error}><p role="alert">{download().error}</p></Show>
            <Show when={download().result}><p>Verified checkpoint installed: {download().result!.checkpointId} · {download().result!.files} files · {(download().result!.bytes / 1_000_000_000).toFixed(2)} GB</p></Show>
          </div>
        )}</Show>
        <Show when={studentCheckpointMessage()}><p class="wicked-hub-runtime-status" role="status">{studentCheckpointMessage()}</p></Show>
      </ctx.ui.SettingsSection>
      <Show when={studentCheckpointCatalog().find((checkpoint) => checkpoint.id === selectedStudentCheckpointId())?.baseModelStatus === "matching-base-required"}>
        <p class="wicked-hub-runtime-status" role="status">This checkpoint is available for download and verification, but training remains disabled until a matching GGUF inference base is registered and verified. Wicked Code will not reuse another model family's base or adapter.</p>
      </Show>
      <ctx.ui.SettingsSection title="Local student-model training" footer="Student training is separate from the autonomous background teachers. Active teachers are temporarily stopped for readiness checks and training to release memory and get accurate hardware readings, then restarted afterward if they are still enabled and not paused. It only uses evaluator-approved synthetic lessons, requires a fresh readiness check and a second confirmation, and promotes an adapter only after conversion, benchmark, and verification gates pass.">
        <div class="wicked-hub-tool-actions">
          <ctx.ui.Button variant="neutral" busy={studentTrainingBusy()} onClick={() => void refreshStudentTrainingPanel()}>Refresh training setup</ctx.ui.Button>
          <ctx.ui.Button variant="neutral" disabled={studentTrainingBusy() || !studentTrainingStatus()?.configured || studentTrainingStatus()?.lifecycle.phase === "training" || studentTrainingStatus()?.lifecycle.phase === "cancelling"} onClick={() => void checkStudentTrainingReadiness()}>Check hardware and runtime</ctx.ui.Button>
          <ctx.ui.Button variant="submit" disabled={studentTrainingBusy() || selectedStudentCheckpointId() !== "qwen2.5-coder-1.5b-instruct" || !studentTrainingStatus()?.configured || studentTrainingStatus()?.lifecycle.phase !== "ready" || studentTrainingStatus()?.lifecycle.readiness?.ready !== true || (studentTrainingStatus()?.examples.available ?? 0) < 20} onClick={() => void startStudentTraining()}>Start student training</ctx.ui.Button>
          <ctx.ui.Button variant="ghost" disabled={studentTrainingBusy() || studentTrainingStatus()?.lifecycle.phase !== "training"} onClick={() => void cancelStudentTraining()}>Cancel training</ctx.ui.Button>
        </div>
        <Show when={studentTrainingStatus()}>{(status) => (
          <div class="wicked-hub-tool-card">
            <div class="wicked-hub-role-heading">
              <strong>{status().lifecycle.phase}</strong>
              <span>{status().configured ? "Training setup detected" : "Setup incomplete"}</span>
            </div>
            <p>{status().examples.available} approved synthetic lessons available · {status().examples.rejected} rejected · minimum 20 required</p>
            <Show when={status().setupError}><p role="alert">{status().setupError}</p></Show>
            <Show when={status().lifecycle.readiness}>{(readiness) => (
              <p>
                {readiness().ready ? "Ready" : "Blocked"} · {readiness().backend} · {readiness().device}
                {" · RAM "}{(readiness().availableRamMiB / 1024).toFixed(1)} / {(readiness().requiredRamMiB / 1024).toFixed(1)} GiB
                {" · VRAM "}{(readiness().availableVramMiB / 1024).toFixed(1)} / {(readiness().requiredVramMiB / 1024).toFixed(1)} GiB
                {readiness().reason ? " · " + readiness().reason : ""}
              </p>
            )}</Show>
            <Show when={status().lifecycle.progress}>{(progress) => (
              <p>
                {progress().phase} · {progress().completedSteps}/{progress().totalSteps || "—"} · {progress().message}
              </p>
            )}</Show>
            <Show when={status().inference?.running}><p>Student inference active · adapter {status().inference?.adapterId ?? "base"} · GPU layers {status().inference?.gpuLayers}</p></Show>
            <Show when={status().lifecycle.result?.status}><p>Training result: {status().lifecycle.result?.status}</p></Show>
            <Show when={status().configured && status().lifecycle.error}><p role="alert">{status().lifecycle.error}</p></Show>
            <Show when={status().inference?.lastError}><p role="alert">{status().inference?.lastError}</p></Show>
          </div>
        )}</Show>
        <p>Setup locations: <code>wicked-code/training/python-env</code> for the Python environment, <code>wicked-code/training/checkpoints/qwen2.5-coder-1.5b-instruct</code> for the pinned Safetensors checkpoint, and <code>wicked-code/training/llama.cpp</code> for the exact pinned offline LoRA converter. The worker source is bundled with the desktop installer; Python packages, the checkpoint, and converter checkout are not installed or downloaded automatically. Git must be available in the trusted system PATH, and the Python environment must have the pinned converter's `gguf-py` package installed. The worker runs with the current OS user permissions and is not OS-sandboxed; there is no OS-level memory quota.</p>
        <p>Important hardware note: Vulkan support is for inference and does not prove AMD GPU training support. The worker probes the actual PyTorch backend. CPU training currently requires at least 24 GiB available RAM, so a 16 GiB system may be blocked rather than silently attempting an unsafe run.</p>
        <Show when={studentTrainingMessage()}><p class="wicked-hub-runtime-status" role="status">{studentTrainingMessage()}</p></Show>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Wicked Code backgrounds" footer="Background selection is local to this settings view. Your default cyberpunk appearance remains available at all times.">
        <div class="wicked-theme-options">
          <button type="button" class={backgroundTheme() === "cyberpunk" ? "wicked-theme-choice active" : "wicked-theme-choice"} onClick={() => selectBackgroundTheme("cyberpunk")}>
            <span class="wicked-theme-preview wicked-theme-preview-cyberpunk" />
            <strong>Cyberpunk glass</strong><small>Original Wicked Code look</small>
          </button>
          <button type="button" class={backgroundTheme() === "wicked-fire" ? "wicked-theme-choice active" : "wicked-theme-choice"} onClick={() => selectBackgroundTheme("wicked-fire")}>
            <span class="wicked-theme-preview wicked-theme-preview-fire" />
            <strong>Wicked Leak · Inferno</strong><small>Anime red, gold and fire</small>
          </button>
          <button type="button" class={backgroundTheme() === "wicked-mono" ? "wicked-theme-choice active" : "wicked-theme-choice"} onClick={() => selectBackgroundTheme("wicked-mono")}>
            <span class="wicked-theme-preview wicked-theme-preview-mono" />
            <strong>Wicked Leak · Noir</strong><small>Monochrome gothic style</small>
          </button>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Developer mode and safety controls" footer="This setting governs local tool execution, not what you may ask the model. Wicked Operator does not scan, classify, or log natural-language prompts. Developer mode reduces arbitrary allowlist refusals; OpenCode and model-provider permissions or policies remain separate.">
        <div class="wicked-hub-policy">
          <label for="wicked-operator-policy">Tool execution mode</label>
          <select id="wicked-operator-policy" value={operatorPolicyMode()} disabled={operatorPolicyBusy()} onChange={(event) => void saveOperatorPolicyMode(event.currentTarget.value as OperatorPolicyMode)}>
            <option value="guarded">Guarded — reviewed tools only</option>
            <option value="flexible">Developer mode — allow unlisted tools with approval</option>
          </select>
          <p>{operatorPolicyMode() === "flexible"
            ? "Developer mode is enabled. Unlisted non-shell executables are no longer rejected solely because they are absent from Wicked Code's reviewed tool list. Project scripts, module execution, and package execution/scaffolding can also be attempted with native approval. Publishing is treated as an external network action and requires approval. OpenCode's native permission flow still controls execution. Workspace scope and credential/configuration restrictions remain separate controls. This setting does not inspect your prompts or override model/provider policies."
            : "Guarded mode is enabled. Only reviewed executables can run through Wicked Operator. Choose Developer mode to avoid allowlist-only refusals for custom compilers, SDKs, build tools, and project-specific CLIs."}</p>
          <p>Prompt privacy: this command setting evaluates structured tool calls only. It does not monitor, score, or retain your natural-language requests. Chat history and provider data handling are governed by the app and model provider settings.</p>
          <Show when={operatorPolicyMessage()}><span role="status">{operatorPolicyMessage()}</span></Show>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Agent autonomy and custom behavior" footer="These settings reduce unnecessary prompts for reviewed developer checks and customize response style. They never disable hard security blocks or override OpenCode/provider policy.">
        <div class="wicked-hub-policy">
          <label for="wicked-operator-autonomy">Autonomy profile</label>
          <select id="wicked-operator-autonomy" value={operatorAutonomy()} disabled={operatorAutonomyBusy()} onChange={(event) => void saveOperatorAutonomy(event.currentTarget.value as OperatorAutonomyLevel)}>
            <option value="paranoid">Paranoid — require approval for all build checks</option>
            <option value="cautious">Cautious — auto-approve TypeScript and ESLint checks</option>
            <option value="balanced">Balanced — also auto-approve reviewed formatters and static analysis</option>
            <option value="autonomous">Autonomous — also auto-approve Vitest and Pytest</option>
          </select>
          <p>{operatorAutonomy() === "autonomous"
            ? "Autonomous profile is enabled. Only the reviewed build/check tools listed above can run without a per-command prompt. Package installs, writes, network operations, arbitrary scripts, and destructive actions still require approval or remain blocked."
            : operatorAutonomy() === "balanced"
              ? "Balanced profile auto-approves selected compilers, formatters, and static-analysis checks. Test runners, package managers, file mutations, and network tools still require approval."
              : operatorAutonomy() === "cautious"
                ? "Cautious profile auto-approves only TypeScript and ESLint checks. Other build tools and all mutations or network operations require approval."
                : "Paranoid profile keeps per-command approval for all build, write, and network operations."}</p>
          <p>Custom agent behavior profiles are available as a runtime foundation for initiative, verbosity, response style, and user instructions. They do not grant extra tool permissions or override higher-priority instructions.</p>
          <Show when={operatorAutonomyMessage()}><span role="status">{operatorAutonomyMessage()}</span></Show>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Model inventory" footer={error() || "Only models reported by the OpenCode server running this plugin are listed. Capability details are not inferred."}>
        <div class="wicked-hub-toolbar">
          <label>
            <span>Search models</span>
            <input value={filter()} onInput={(event) => setFilter(event.currentTarget.value)} placeholder="Filter provider or model…" />
          </label>
        </div>
        <div class="wicked-hub-inventory">
          <Show when={!loading()} fallback={<p>Loading provider inventory…</p>}>
            <Show when={options().length > 0} fallback={<p>No models found. Connect a provider or refresh the inventory.</p>}>
              <For each={options()}>
                {(item) => <div class="wicked-hub-model"><strong>{item.modelId}</strong><span>{item.provider}</span></div>}
              </For>
            </Show>
          </Show>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Game and abliterated model shortlist" footer="These are published community model cards, not pre-approved downloads. Check the exact artifact, revision, chat template, license, and tool-call compatibility. License conflicts are explicitly flagged.">
        <div class="wicked-hub-model-results">
          <For each={gameModelCandidates()}>
            {(candidate) => (
              <div class="wicked-hub-model-result">
                <strong>{candidate.domain === "roblox-luau" ? "Roblox / Luau" : candidate.domain === "fivem" ? "FiveM / Cfx.re" : "Abliterated coding"} · {candidate.repository}</strong>
                <span>Base: {candidate.baseModel}</span>
                <span>License: {candidate.license} · {candidate.licenseStatus === "conflicting" ? "Needs license review" : candidate.licenseStatus === "other" ? "Verify terms" : "Declared"}</span>
                <span>12 GB VRAM: {candidate.hardwareFit12GBVRAM.replaceAll("-", " ")}</span>
                <span>{candidate.quantizations.length ? candidate.quantizations.map((q) => q.name + (q.approximateSizeGB ? " ~" + q.approximateSizeGB + " GB" : "")).join(" · ") : "Quantization size not verified"}</span>
                <span>{candidate.notes.join(" ")}</span>
                <a href={candidate.modelCardUrl} target="_blank" rel="noreferrer">Open model card</a>
                <ctx.ui.Button variant="neutral" busy={artifactBusy() && artifactRepository() === candidate.repository} disabled={artifactBusy()} onClick={() => void inspectHuggingFaceArtifacts(candidate)}>Inspect verified GGUF files</ctx.ui.Button>
              </div>
            )}
          </For>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Model discovery" footer="Searches public Hugging Face metadata. Only public GGUF files with a pinned revision, exact size, SHA-256, and trusted HTTPS redirect can be downloaded. Files are stored in the Wicked model directory; this does not yet launch a standalone llama.cpp runtime. Use Ollama or LM Studio for active inference.">
        <div class="wicked-hub-local-actions">
          <label>
            <span>Search models (coding, Roblox, FiveM, abliterated)</span>
            <input value={modelSearchQuery()} onInput={(event) => setModelSearchQuery(event.currentTarget.value)} placeholder="e.g. abliterated coder" />
          </label>
          <ctx.ui.Button variant="neutral" busy={modelSearchBusy()} disabled={!modelSearchQuery().trim()} onClick={() => void searchModelCatalog()}>Search Hugging Face</ctx.ui.Button>
        </div>
        <Show when={modelCandidates().length > 0}>
          <div class="wicked-hub-model-results">
            <For each={modelCandidates()}>
              {(candidate) => (
                <div class="wicked-hub-model-result">
                  <strong>{candidate.id}</strong>
                  <span>{candidate.license ?? "License not declared in API tags"} · {candidate.gated ? "Gated" : "Public"} · {candidate.downloads.toLocaleString()} downloads</span>
                  <a href={candidate.modelCardUrl} target="_blank" rel="noreferrer">Open model card</a>
                  <ctx.ui.Button variant="ghost" disabled={candidate.gated || artifactBusy() || !!downloadBusy()} busy={artifactBusy() && artifactRepository() === candidate.id} onClick={() => void inspectHuggingFaceArtifacts(candidate)}>Inspect verified GGUF files</ctx.ui.Button>
                </div>
              )}
            </For>
          </div>
        </Show>
        <Show when={artifactRepository()}>
          <div class="wicked-hub-artifacts">
            <strong>Verified GGUF artifacts · {artifactRepository()}</strong>
            <For each={artifactCandidates()}>
              {(artifact) => (
                <div class="wicked-hub-artifact">
                  <div>
                    <strong>{artifact.filename}</strong>
                    <span>{formatBytes(artifact.sizeBytes)} · {artifact.license ?? "License not declared"} · revision {artifact.revision.slice(0, 10)}</span>
                  </div>
                  <ctx.ui.Button variant="neutral" busy={downloadBusy() === artifact.filename} disabled={!!downloadBusy()} onClick={() => void downloadHuggingFaceArtifact(artifact)}>Download and verify</ctx.ui.Button>
                </div>
              )}
            </For>
            <Show when={downloadBusy()}>
              <ctx.ui.Button variant="ghost" onClick={cancelModelDownload}>Cancel model download</ctx.ui.Button>
            </Show>
            <Show when={downloadStatus()}><p class="wicked-hub-runtime-status">{downloadStatus()}</p></Show>
          </div>
        </Show>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Local inference" footer="Discovery uses fixed loopback endpoints only. Ollama pulls are user-initiated; llama.cpp can be started and registered automatically. Tool calling remains disabled until verified for that exact model.">
        <div class="wicked-hub-local-actions">
          <label>
            <span>Ollama model name</span>
            <input value={pullModel()} onInput={(event) => setPullModel(event.currentTarget.value)} placeholder="e.g. qwen2.5-coder:7b" />
          </label>
          <ctx.ui.Button variant="neutral" busy={pulling()} disabled={!pullModel().trim() || pulling()} onClick={() => void installOllamaModel()}>Pull with Ollama</ctx.ui.Button>
          <label><span>LocalAI loopback port</span><input type="number" min="1024" max="65535" value={localAiPort()} onInput={(event) => setLocalAiPort(event.currentTarget.value)} /></label>
          <ctx.ui.Button variant="neutral" busy={localLoading()} onClick={() => void refreshLocalRuntimes(undefined, Number(localAiPort()))}>Refresh runtimes</ctx.ui.Button>
          <ctx.ui.Button variant="ghost" disabled={!pulling()} onClick={cancelOllamaPull}>Cancel pull</ctx.ui.Button>
        </div>
        <Show when={pullStatus()}><p class="wicked-hub-runtime-status">{pullStatus()}</p></Show>
        <Show when={!localLoading()} fallback={<p>Checking local runtimes…</p>}>
          <For each={localRuntimes()}>
            {(runtime) => (
              <div class="wicked-hub-runtime">
                <div class="wicked-hub-role-heading"><strong>{runtime.runtime === "ollama" ? "Ollama" : runtime.runtime === "lmstudio" ? "LM Studio" : runtime.runtime === "llamacpp" ? "llama.cpp server" : runtime.runtime === "localai" ? "LocalAI" : runtime.runtime === "vllm" ? "vLLM" : runtime.runtime === "jan" ? "Jan" : "KoboldCpp"}</strong><span>{runtime.available ? "Available" : "Not detected"}</span></div>
                <Show when={runtime.error}><p>{runtime.error}</p></Show>
                <Show when={runtime.models.length > 0} fallback={<p>{runtime.available ? "No local models found." : "Start the local runtime, then refresh."}</p>}>
                  <For each={runtime.models}>
                    {(model) => <div class="wicked-hub-model"><strong>{model.displayName}</strong><span>{formatBytes(model.sizeBytes)}{model.loaded ? " · Loaded" : ""}</span></div>}
                  </For>
                </Show>
              </div>
            )}
          </For>
        </Show>
        <div class="wicked-hub-llamacpp">
          <div>
            <strong>Standalone llama.cpp · GGUF</strong>
            <p>Run downloaded GGUF files locally without Ollama or LM Studio. Requires a trusted `llama-server` executable on PATH built for your CPU/GPU backend. The server binds to 127.0.0.1 only.</p>
          </div>
          <div class="wicked-hub-local-actions">
            <label>
              <span>Installed GGUF model</span>
              <select value={selectedGguf()} onChange={(event) => setSelectedGguf(event.currentTarget.value)}>
                <option value="">Select downloaded model</option>
                <For each={installedModels()}>{(model) => <option value={model.id}>{model.displayName} · {formatBytes(model.sizeBytes)}</option>}</For>
              </select>
            </label>
            <label><span>Loopback port</span><input type="number" min="1024" max="65535" value={llamaPort()} onInput={(event) => setLlamaPort(event.currentTarget.value)} /></label>
            <label><span>Context tokens</span><input type="number" min="512" max="32768" value={llamaContext()} onInput={(event) => setLlamaContext(event.currentTarget.value)} /></label>
            <label><span>GPU layers (0 = CPU)</span><input type="number" min="0" max="999" value={llamaGpuLayers()} onInput={(event) => setLlamaGpuLayers(event.currentTarget.value)} /></label>
            <ctx.ui.Button variant="neutral" busy={llamaBusy()} disabled={!selectedGguf() || llamaBusy() || llamaServerState().running} onClick={() => void startLlamaServer()}>Start local model</ctx.ui.Button>
            <ctx.ui.Button variant="ghost" busy={llamaBusy()} disabled={!llamaServerState().running || llamaBusy()} onClick={() => void stopLlamaServer()}>Stop server</ctx.ui.Button>
            <ctx.ui.Button variant="ghost" disabled={llamaBusy()} onClick={() => void refreshInstalledModels()}>Refresh files</ctx.ui.Button>
            <ctx.ui.Button variant="neutral" busy={llamaBusy()} disabled={!llamaServerState().running || llamaBusy()} onClick={() => void verifyLlamaCppTools()}>Verify tool calling</ctx.ui.Button>
          </div>
          <Show when={llamaMessage()}><p class="wicked-hub-runtime-status">{llamaMessage()}</p></Show>
          <Show when={llamaServerState().running}>
            <p class="wicked-hub-runtime-status">Running {llamaServerState().modelId} at 127.0.0.1:{llamaServerState().port} via {llamaServerState().executable}</p>
          </Show>
          <Show when={llamaServerState().log}><pre class="wicked-hub-runtime-log">{llamaServerState().log}</pre></Show>
          <p class="wicked-hub-runtime-status">The provider is registered in OpenCode automatically after startup. Tool calling is intentionally disabled until a model-specific tool-call probe passes; use another tool-capable provider for autonomous agent actions in the meantime.</p>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Repository and developer integrations" footer="GitHub MCP uses GitHub's official hosted remote server and OpenCode-managed OAuth. Grant only the repository and organization access you intend. Git pushes, commits, PR creation, merges, releases, and other external writes should be reviewed and approved.">
        <div class="wicked-hub-mcp-row">
          <div>
            <strong>GitHub MCP</strong>
            <p>{githubMcpEnabled() ? "Connected configuration · GitHub OAuth may be required" : "Not connected"}</p>
            <p>Repository search and files · branches · commits · pull requests and reviews · issues · releases · Actions workflows</p>
          </div>
          <ctx.ui.Button variant="neutral" busy={mcpBusy() === "github"} disabled={!!mcpBusy()} onClick={() => void toggleGitHubMcp()}>{githubMcpEnabled() ? "Disconnect" : "Connect GitHub"}</ctx.ui.Button>
        </div>
        <Show when={mcpMessage()}><p class="wicked-hub-runtime-status">{mcpMessage()}</p></Show>
        <div class="wicked-hub-runtime-status" aria-live="polite">
          <div class="wicked-hub-mcp-row">
            <strong>Live OpenCode MCP server status</strong>
            <ctx.ui.Button variant="neutral" busy={mcpBusy() === "refresh"} disabled={!!mcpBusy()} onClick={() => void refreshMcpStatuses()}>Refresh</ctx.ui.Button>
          </div>
          <Show when={mcpServerStatuses().length > 0} fallback={<p>No MCP servers are currently registered.</p>}>
            <For each={mcpServerStatuses()}>{(server) => <p><strong>{server.title ?? server.name}</strong> · {server.status}{server.error ? " · " + server.error : ""}</p>}</For>
          </Show>
        </div>
        <p class="wicked-hub-runtime-status">Official endpoint: https://api.githubcopilot.com/mcp/ · GitHub authorization is handled by the host; Wicked Code does not store a personal access token.</p>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="AI creative media integrations" footer="ElevenLabs is a hosted service. Enabling it registers the official remote MCP endpoint; complete OAuth in the connection flow. Usage and generation may consume your ElevenLabs plan credits.">
        <div class="wicked-hub-mcp-row">
          <div>
            <strong>ElevenLabs Creative MCP</strong>
            <p>{elevenLabsMcpEnabled() ? "Connected configuration · OAuth sign-in may be required" : "Not connected"}</p>
            <p>Voiceovers · Scribe transcription · dubbing · music · sound effects · image/video generation · Studio</p>
          </div>
          <ctx.ui.Button variant="neutral" busy={mcpBusy() === "elevenlabs"} disabled={!!mcpBusy()} onClick={() => void toggleElevenLabsMcp()}>{elevenLabsMcpEnabled() ? "Disconnect" : "Connect ElevenLabs"}</ctx.ui.Button>
        </div>
        <Show when={mcpMessage()}><p class="wicked-hub-runtime-status">{mcpMessage()}</p></Show>
        <p class="wicked-hub-runtime-status">Official endpoint: https://api.elevenlabs.io/v1/mcp · Access is scoped to your ElevenLabs workspace and can be revoked there.</p>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Prompt library" footer="Prompts are stored in your Wicked Code global settings store on this installation. Keep prompts free of secrets; this feature does not sync them to a cloud service.">
        <div class="wicked-media-form-grid">
          <label>Prompt name<input value={promptName()} maxLength={120} placeholder="Cinematic product hero" onInput={(event) => setPromptName(event.currentTarget.value)} /></label>
          <label>Category<select value={promptCategory()} onChange={(event) => setPromptCategory(event.currentTarget.value as PromptCategory)}>
            <option value="general">General</option><option value="image">Image</option><option value="video">Video</option><option value="audio">Audio</option><option value="voice">Voice</option><option value="editing">Editing</option>
          </select></label>
          <label>Tags (comma separated)<input value={promptTags()} placeholder="cinematic, product, 9:16" onInput={(event) => setPromptTags(event.currentTarget.value)} /></label>
        </div>
        <label>Prompt text<textarea rows={5} maxLength={12000} value={promptText()} placeholder="Write a reusable prompt…" onInput={(event) => setPromptText(event.currentTarget.value)} /></label>
        <div class="wicked-hub-tool-actions">
          <ctx.ui.Button onClick={savePromptTemplate}>{editingPromptId() ? "Update prompt" : "Save prompt"}</ctx.ui.Button>
          <Show when={editingPromptId()}><ctx.ui.Button variant="ghost" onClick={() => { setEditingPromptId(""); setPromptName(""); setPromptText(""); setPromptTags(""); setPromptCategory("general"); }}>Cancel edit</ctx.ui.Button></Show>
          <span>{promptTemplates().length} / 500 saved</span>
        </div>
        <label>Search saved prompts<input value={promptQuery()} placeholder="Search names, prompt text, or tags…" onInput={(event) => setPromptQuery(event.currentTarget.value)} /></label>
        <div class="wicked-media-form-grid">
          <label>Filter category<select value={promptCategoryFilter()} onChange={(event) => setPromptCategoryFilter(event.currentTarget.value as "all" | PromptCategory)}>
            <option value="all">All categories</option><option value="general">General</option><option value="image">Image</option><option value="video">Video</option><option value="audio">Audio</option><option value="voice">Voice</option><option value="editing">Editing</option>
          </select></label>
          <label>ComfyUI prompt destination<select value={comfyUiPromptTarget()} onChange={(event) => setComfyUiPromptTarget(event.currentTarget.value)} disabled={!comfyUiEditableFields().some((field) => field.inputName === "text")}>
            <option value="">Choose text node…</option>
            <For each={comfyUiEditableFields().filter((field) => field.inputName === "text")}>{(field) => <option value={field.nodeId}>Node {field.nodeId} · {field.classType}</option>}</For>
          </select></label>
        </div>
        <p class="wicked-hub-runtime-status">{visiblePrompts().length} shown · {promptTemplates().filter((item) => item.favorite).length} favorites · {promptTemplates().length} total</p>
        <Show when={visiblePrompts().length > 0} fallback={<p class="wicked-hub-runtime-status">No saved prompts match this search yet.</p>}>
          <div class="wicked-hub-tool-catalog">
            <For each={visiblePrompts()}>{(item) => <article class="wicked-hub-tool-card">
              <div class="wicked-hub-role-heading"><strong>{item.name}</strong><span>{item.category} · {item.favorite ? "Favorite" : "Saved"}</span></div>
              <p>{item.prompt.length > 320 ? item.prompt.slice(0, 320) + "…" : item.prompt}</p>
              <Show when={item.tags.length}><p>{item.tags.map((tag) => `#${tag}`).join(" · ")}</p></Show>
              <div class="wicked-hub-tool-actions">
                <ctx.ui.Button variant="neutral" onClick={() => usePromptInMediaStudio(item.prompt)}>Use in Media Studio</ctx.ui.Button>
                <ctx.ui.Button variant="neutral" disabled={!comfyUiEditableFields().some((field) => field.inputName === "text")} onClick={() => applyPromptToComfyUiWorkflow(item.prompt)}>Apply to ComfyUI</ctx.ui.Button>
                <ctx.ui.Button variant="ghost" onClick={() => togglePromptFavorite(item.id)}>{item.favorite ? "★ Favorited" : "☆ Favorite"}</ctx.ui.Button>
                <ctx.ui.Button variant="ghost" onClick={() => editPromptTemplate(item)}>Edit</ctx.ui.Button>
                <ctx.ui.Button variant="ghost" onClick={() => removePromptTemplate(item.id)}>Delete</ctx.ui.Button>
              </div>
            </article>}</For>
          </div>
        </Show>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="ComfyUI · local image and video generation" footer="Read-only connection to the local ComfyUI service at 127.0.0.1:8188. Workflow submission remains a separate approval-gated action.">
        <div class="wicked-hub-mcp-row">
          <div>
            <strong>{comfyUiDashboard()?.available ? "ComfyUI connected" : "ComfyUI not connected"}</strong>
            <p>{comfyUiDashboard()?.message ?? "Checking local ComfyUI…"}</p>
            <p>{comfyUiDashboard()?.running ?? 0} running · {comfyUiDashboard()?.pending ?? 0} queued</p>
          </div>
          <ctx.ui.Button variant="neutral" busy={comfyUiBusy()} disabled={comfyUiBusy()} onClick={() => void refreshComfyUi()}>Refresh status</ctx.ui.Button>
        </div>
        <div class="wicked-media-track">
          <div class="wicked-media-output-heading"><strong>Recent generation history</strong><span>{comfyUiDashboard()?.jobs.length ?? 0} jobs</span></div>
          <p>Recent ComfyUI queue and history entries. Preview links stay on the local ComfyUI service.</p>
          <div class="wicked-media-options">
            <input aria-label="Search generation history" value={comfyUiHistoryQuery()} onInput={(event) => setComfyUiHistoryQuery(event.currentTarget.value)} placeholder="Search prompt ID or output filename…" />
            <select aria-label="Filter generation history by state" value={comfyUiHistoryState()} onChange={(event) => setComfyUiHistoryState(event.currentTarget.value)}>
              <option value="all">All states</option><option value="running">Running</option><option value="pending">Queued</option><option value="completed">Completed</option><option value="failed">Failed</option><option value="unknown">Other</option>
            </select>
            <select aria-label="Filter generation history by media type" value={comfyUiHistoryKind()} onChange={(event) => setComfyUiHistoryKind(event.currentTarget.value)}>
              <option value="all">All media</option><option value="image">Images</option><option value="video">Video</option><option value="animated">GIFs</option><option value="audio">Audio</option>
            </select>
            <span>{visibleComfyUiHistory().length} matching · {comfyUiDashboard()?.jobs.length ?? 0} loaded</span>
            <ctx.ui.Button variant="neutral" disabled={visibleComfyUiHistory().length === 0} onClick={exportComfyUiHistory}>Export matching jobs</ctx.ui.Button>
          </div>
          <Show when={(comfyUiDashboard()?.jobs.length ?? 0) > 0} fallback={<p>No recent local generation jobs were returned. Refresh after running a workflow.</p>}>
            <Show when={visibleComfyUiHistory().length > 0} fallback={<p>No generations match these filters.</p>}>
            <div class="wicked-media-options"><For each={visibleComfyUiHistory()}>{(job) => <div class="wicked-media-track">
              <div class="wicked-media-output-heading"><strong>{job.state.toUpperCase()}</strong><span>{job.promptId}</span></div>
              <Show when={job.kind || job.createdAt || job.updatedAt}>
                <p>{job.kind ? job.kind.toUpperCase() + " · " : ""}{job.createdAt ? "First seen " + new Date(job.createdAt).toLocaleString() : ""}{job.updatedAt ? " · Updated " + new Date(job.updatedAt).toLocaleString() : ""}</p>
              </Show>
              <Show when={job.error}><p role="alert">{job.error}</p></Show>
              <Show when={job.outputs.length > 0}><div class="wicked-media-options"><For each={job.outputs}>{(asset) => <div class="wicked-media-track">
                <a href={"http://127.0.0.1:8188" + asset.viewPath} target="_blank" rel="noopener noreferrer">{asset.mediaKind.toUpperCase()} · {asset.filename}</a>
                <Show when={asset.mediaKind === "image" || asset.mediaKind === "animated"}>
                  <img class="wicked-media-preview" src={"http://127.0.0.1:8188" + asset.viewPath} alt={"ComfyUI output " + asset.filename} loading="lazy" />
                </Show>
                <Show when={asset.mediaKind === "video"}>
                  <video class="wicked-media-preview" src={"http://127.0.0.1:8188" + asset.viewPath} controls preload="metadata" />
                </Show>
                <Show when={asset.mediaKind === "audio"}>
                  <audio src={"http://127.0.0.1:8188" + asset.viewPath} controls preload="metadata" />
                </Show>
              </div>}</For></div></Show>
            </div>}</For></div>
            </Show>
          </Show>
        </div>
        <div class="wicked-media-track">
          <div class="wicked-media-output-heading"><strong>Installed model catalog</strong><span>{comfyUiCatalog()?.selectors.length ?? 0} selectors</span></div>
          <p>{comfyUiCatalog()?.message ?? "Model choices have not been loaded yet. Refresh to inspect local checkpoints and adapters."}</p>
          <div class="wicked-media-options">
            <select value={comfyUiCatalogKind()} onChange={(event) => setComfyUiCatalogKind(event.currentTarget.value)} aria-label="Filter ComfyUI model category">
              <option value="all">All model categories</option>
              <option value="checkpoint">Checkpoints</option><option value="lora">LoRAs</option><option value="vae">VAEs</option><option value="controlnet">ControlNets</option><option value="upscaler">Upscalers</option><option value="embedding">Embeddings</option><option value="clip">CLIP</option><option value="clip_vision">CLIP Vision</option><option value="style_model">Style Models</option><option value="ipadapter">IP-Adapter</option><option value="motion_model">Motion Models</option><option value="hypernetwork">Hypernetworks</option><option value="gligen">GLIGEN</option><option value="unet">UNet</option>
            </select>
            <ctx.ui.Button variant="neutral" busy={comfyUiCatalogBusy()} disabled={comfyUiCatalogBusy()} onClick={() => void refreshComfyUiCatalog()}>Refresh model catalog</ctx.ui.Button>
          </div>
          <Show when={comfyUiCatalog()?.available}>
            <p>{comfyUiCatalog()?.nodeTypeCount ?? 0} node types inspected · {matchingComfyUiSelectorCount()} matching selectors · showing up to 100{comfyUiCatalog()?.truncated ? " · catalog scan capped" : ""}</p>
            <div class="wicked-media-options"><For each={visibleComfyUiSelectors()}>{(selector) => <div class="wicked-media-track">
              <div class="wicked-media-output-heading"><strong>{selector.nodeName}</strong><span>{selector.kind.toUpperCase()}</span></div>
              <p>{selector.nodeType} · {selector.inputName}</p>
              <div class="wicked-media-options"><For each={selector.choices.slice(0, 50)}>{(choice) => <span>{choice}</span>}</For></div>
              <Show when={selector.choices.length > 50}><p>Showing the first 50 of {selector.choices.length} available choices.</p></Show>
            </div>}</For></div>
            <Show when={comfyUiCatalog()?.warnings.length}><p>{comfyUiCatalog()?.warnings.join(" ")}</p></Show>
          </Show>
        </div>
        <div class="wicked-media-track">
          <div class="wicked-media-output-heading"><strong>Custom-node extension diagnostics</strong><span>Explicit metadata only</span></div>
          <p>Compare required extension manifests with an installed-extension manifest export. This does not install, update, enable, or restart anything. Missing entries are only confirmed when the installed catalog is marked complete.</p>
          <label>Required extension manifest JSON<textarea rows={4} maxlength="256000" value={comfyUiRequiredExtensionSource()} onInput={(event) => setComfyUiRequiredExtensionSource(event.currentTarget.value)} placeholder='[{"id":"example.nodes","name":"Example Nodes","version":"1.2.0","nodeClasses":["ExampleSampler"],"pythonDependencies":["numpy>=1.26"]}]' /></label>
          <label>Installed extension manifest JSON or ComfyUI-Manager /customnode/installed response<textarea rows={4} maxlength="256000" value={comfyUiInstalledExtensionSource()} onInput={(event) => setComfyUiInstalledExtensionSource(event.currentTarget.value)} placeholder='[{"id":"example.nodes","name":"Example Nodes","version":"1.1.0"}]' /></label>
          <label><input type="checkbox" checked={comfyUiInstalledExtensionCatalogComplete()} onChange={(event) => setComfyUiInstalledExtensionCatalogComplete(event.currentTarget.checked)} /> Installed manifest list is a complete inventory</label>
          <div class="wicked-media-options">
            <ctx.ui.Button variant="neutral" busy={comfyUiExtensionBusy()} disabled={comfyUiExtensionBusy()} onClick={() => void loadComfyUiManagerInventory()}>Fetch installed list from local ComfyUI-Manager</ctx.ui.Button>
            <ctx.ui.Button variant="neutral" onClick={analyzeComfyUiExtensions}>Analyze extension metadata</ctx.ui.Button>
          </div>
          <Show when={comfyUiExtensionMessage()}><p>{comfyUiExtensionMessage()}</p></Show>
          <Show when={comfyUiExtensionDiagnostics().length > 0}>
            <div class="wicked-media-options"><For each={comfyUiExtensionDiagnostics()}>{(item) => <div class="wicked-media-track">
              <div class="wicked-media-output-heading"><strong>{item.name}</strong><span>{item.state.toUpperCase()}</span></div>
              <p>{item.id}{item.requiredVersion ? " · required " + item.requiredVersion : ""}{item.installedVersion ? " · installed " + item.installedVersion : ""}</p>
              <Show when={item.nodeClasses.length > 0}><p>Declared node classes: {item.nodeClasses.join(", ")}</p></Show>
              <Show when={item.pythonDependencies.length > 0}><p>Declared Python dependencies: {item.pythonDependencies.join(", ")}</p></Show>
              <p>Restart requirement: {item.restartRequired === null ? "unknown" : item.restartRequired ? "declared" : "not declared"}</p>
              <Show when={item.notes.length > 0}><p>{item.notes.join(" ")}</p></Show>
            </div>}</For></div>
          </Show>
        </div>
        <div class="wicked-media-track">
          <div class="wicked-media-output-heading"><strong>Workflow import and inspection</strong><span>API JSON · 5 MB max</span></div>
          <p>Paste a ComfyUI API-format workflow JSON export to inspect its nodes and outputs. UI-editor graph exports are not accepted by this importer.</p>
          <label class="wicked-media-wide-field">Workflow JSON<textarea rows="8" maxlength="5000000" placeholder='{"1":{"class_type":"...","inputs":{}}}' value={comfyUiWorkflowSource()} onInput={(event) => { setComfyUiWorkflowSource(event.currentTarget.value); setComfyUiWorkflowPackageExport(""); setComfyUiPortabilityExport(""); setComfyUiWorkflowReport(undefined); setComfyUiWorkflowPromptId(""); setComfyUiWorkflowMessage("Workflow changed. Inspect it again before submission."); }} /></label>
          <div class="wicked-media-track">
            <div class="wicked-media-output-heading"><strong>Saved workflow presets</strong><span>{comfyUiWorkflowPresets().length} / 50</span></div>
            <p>Store reusable API-format workflow JSON in this installation global settings. Presets contain workflow configuration only; they do not include model files or generated outputs.</p>
            <div class="wicked-media-options">
              <input aria-label="Workflow preset name" maxlength="120" placeholder="Preset name · e.g. Portrait SDXL" value={comfyUiWorkflowPresetName()} onInput={(event) => setComfyUiWorkflowPresetName(event.currentTarget.value)} />
              <ctx.ui.Button variant="neutral" disabled={!comfyUiWorkflowSource().trim() || comfyUiWorkflowPresets().length >= 50} onClick={saveComfyUiWorkflowPreset}>Save current workflow</ctx.ui.Button>
            </div>
            <div class="wicked-media-track">
              <div class="wicked-media-output-heading"><strong>Share workflow presets</strong><span>Versioned JSON bundle · 20 MB max</span></div>
              <p>Export presets to move them between Wicked Code installations, or import a bundle. Imports are validated and merged; matching IDs are skipped and never overwrite local presets.</p>
              <div class="wicked-hub-tool-actions"><ctx.ui.Button variant="neutral" onClick={exportComfyUiWorkflowPresets} disabled={!comfyUiWorkflowPresets().length}>Export bundle</ctx.ui.Button></div>
              <Show when={comfyUiWorkflowBundleExport()}>
                <label class="wicked-media-wide-field">Exported bundle JSON<textarea rows="6" readonly value={comfyUiWorkflowBundleExport()} /></label>
              </Show>
              <label class="wicked-media-wide-field">Import bundle JSON<textarea rows="5" maxlength="20000000" placeholder='Paste a Wicked Code workflow bundle JSON here' value={comfyUiWorkflowBundleSource()} onInput={(event) => setComfyUiWorkflowBundleSource(event.currentTarget.value)} /></label>
              <ctx.ui.Button variant="neutral" onClick={importComfyUiWorkflowPresets} disabled={!comfyUiWorkflowBundleSource().trim()}>Validate and import bundle</ctx.ui.Button>
            </div>
            <Show when={comfyUiWorkflowPresets().length > 0} fallback={<p>No saved workflow presets yet.</p>}>
              <div class="wicked-media-options"><For each={[...comfyUiWorkflowPresets()].sort((a, b) => b.updatedAt - a.updatedAt)}>{(preset) => <div class="wicked-media-track">
                <div class="wicked-media-output-heading"><strong>{preset.name}</strong><span>{new Date(preset.updatedAt).toLocaleString()}</span></div>
                <div class="wicked-hub-tool-actions"><ctx.ui.Button variant="neutral" onClick={() => loadComfyUiWorkflowPreset(preset.id)}>Load preset</ctx.ui.Button><ctx.ui.Button variant="ghost" onClick={() => deleteComfyUiWorkflowPreset(preset.id)}>Delete</ctx.ui.Button></div>
              </div>}</For></div>
            </Show>
          </div>
          <Show when={comfyUiEditableFields().length > 0}>
            <div class="wicked-media-track">
              <div class="wicked-media-output-heading"><strong>Safe prompt and generation controls</strong><span>{comfyUiEditableFields().length} editable inputs</span></div>
              <p>Only existing prompt text and common generation settings are editable here. Model links, node connections, file paths, and unknown inputs remain unchanged.</p>
              <div class="wicked-media-form-grid">
                <For each={comfyUiEditableFields()}>{(field) => <label>{field.classType} · node {field.nodeId} · {field.inputName}
                  <input type={field.kind === "text" ? "text" : "number"} step={field.kind === "integer" ? "1" : "any"} value={String(field.value)} onChange={(event) => updateComfyUiWorkflowField(field.nodeId, field.inputName, field.kind, event.currentTarget.value)} />
                </label>}</For>
              </div>
            </div>
          </Show>
          <Show when={comfyUiModelFields().length > 0}>
            <div class="wicked-media-track">
              <div class="wicked-media-output-heading"><strong>Installed model selections</strong><span>{comfyUiModelFields().length} catalog-backed inputs</span></div>
              <p>Choices are matched to the exact workflow node type and input using the latest loaded local ComfyUI catalog. A current value missing from the catalog is shown as stale; only advertised choices can be selected.</p>
              <div class="wicked-media-form-grid">
                <For each={comfyUiModelFields()}>{(field) => <label>{field.classType} · node {field.nodeId} · {field.inputName}
                  <select value={field.currentChoiceAvailable ? field.value : ""} onChange={(event) => updateComfyUiWorkflowModel(field.nodeId, field.inputName, event.currentTarget.value)}>
                    <option value="">{field.currentChoiceAvailable ? "Choose a model…" : "Current model unavailable · choose replacement"}</option>
                    <For each={field.choices}>{(choice) => <option value={choice}>{choice}</option>}</For>
                  </select>
                </label>}</For>
              </div>
              <Show when={comfyUiModelReport()}>{(modelReport) => <div class="wicked-media-track" aria-live="polite">
                <div class="wicked-media-output-heading"><strong>Model availability check</strong><span>{modelReport().checkedCount} checked · {modelReport().availableCount} advertised · {modelReport().missingCount} stale</span></div>
                <Show when={modelReport().diagnostics.length > 0} fallback={<p>Model availability is unknown: no matching model selectors were found in this workflow and catalog.</p>}>
                  <For each={modelReport().diagnostics}>{(item) => <p><strong>{item.status === "available" ? "Available" : "Not advertised"}</strong> · {item.classType} · node {item.nodeId} · {item.inputName}: {item.requestedModel}{item.status === "missing" ? " — this may be a stale catalog selection; it does not prove the model file is absent." : ""}</p>}</For>
                </Show>
                <Show when={modelReport().warnings.length > 0}><p>{modelReport().warnings.join(" ")}</p></Show>
                <Show when={!comfyUiCatalog()?.available}><p>Connect to ComfyUI and refresh its model catalog to check current advertised choices.</p></Show>
              </div>}</Show>
            </div>
          </Show>
          <div class="wicked-media-options">
            <ctx.ui.Button variant="submit" busy={comfyUiWorkflowBusy()} disabled={comfyUiWorkflowBusy() || !comfyUiWorkflowSource().trim()} onClick={() => void inspectComfyUiWorkflow()}>Inspect workflow</ctx.ui.Button>
            <ctx.ui.Button variant="neutral" busy={comfyUiHardwareBusy()} disabled={comfyUiHardwareBusy()} onClick={() => void probeComfyUiHardware()}>Probe hardware</ctx.ui.Button>
            <ctx.ui.Button variant="neutral" disabled={comfyUiWorkflowBusy() || (!comfyUiWorkflowSource() && !comfyUiWorkflowReport())} onClick={() => { setComfyUiWorkflowSource(""); setComfyUiWorkflowPackageExport(""); setComfyUiPortabilityExport(""); setComfyUiWorkflowReport(undefined); setComfyUiWorkflowPromptId(""); setComfyUiWorkflowMessage(""); }}>Clear</ctx.ui.Button>
          </div>
          <Show when={comfyUiWorkflowMessage()}><p>{comfyUiWorkflowMessage()}</p></Show>
          <Show when={comfyUiHardwareMessage()}><p>{comfyUiHardwareMessage()}</p></Show>
          <Show when={comfyUiHardware()}>
            <div class="wicked-media-track">
              <strong>Detected hardware · {comfyUiHardware()!.snapshot.platform}</strong>
              <p>System RAM: {comfyUiHardware()!.snapshot.systemMemoryGiB.toFixed(1)} GiB · GPU: {comfyUiHardware()!.snapshot.gpu?.name ?? "Not identified"} · {comfyUiHardware()!.snapshot.gpu?.memoryGiB !== undefined ? comfyUiHardware()!.snapshot.gpu!.memoryGiB!.toFixed(1) + " GiB VRAM" : "VRAM unknown"}.</p>
              <p>Runtime candidates: {comfyUiHardware()!.backendCandidates.join(", ") || "None detected"}. These are discovery candidates, not proof of a working inference backend.</p>
              <p>Planning budgets: {comfyUiResourceEstimate().availableRamBudgetGiB !== undefined ? comfyUiResourceEstimate().availableRamBudgetGiB + " GiB system RAM" : "RAM budget unknown"} · {comfyUiResourceEstimate().availableVramBudgetGiB !== undefined ? comfyUiResourceEstimate().availableVramBudgetGiB + " GiB VRAM" : "VRAM budget unknown"}.</p>
              <p>Model requirements: {comfyUiResourceEstimate().knownModelCount}/{comfyUiResourceEstimate().selectedModelCount} selected model(s) have explicit resource metadata. {comfyUiResourceEstimate().status === "unknown" ? "Per-model requirements are unknown; no fit claim is made." : "Estimate status: " + comfyUiResourceEstimate().status + ". " + comfyUiResourceEstimate().fit + "."}</p>
              <Show when={comfyUiHardware()!.diagnostics.length > 0}><details><summary>Hardware probe diagnostics</summary><For each={comfyUiHardware()!.diagnostics}>{(item) => <p>{item.probe}: {item.ok ? "detected" : "not detected"}{item.detail ? " · " + item.detail : ""}</p>}</For></details></Show>
              <details>
                <summary>Model resource profiles ({comfyUiResourceProfiles().length}/200)</summary>
                <p>Enter estimates from trusted model documentation or your own measurements. These values are not automatically inferred.</p>
                <label>Exact model filename or catalog name<input value={comfyUiResourceModel()} maxlength="500" placeholder="checkpoint.safetensors" onInput={(event) => setComfyUiResourceModel(event.currentTarget.value)} /></label>
                <label>Estimated VRAM (GiB)<input type="number" min="0" max="1024" step="0.1" value={comfyUiResourceVram()} placeholder="e.g. 8" onInput={(event) => setComfyUiResourceVram(event.currentTarget.value)} /></label>
                <label>Estimated system RAM (GiB)<input type="number" min="0" max="1024" step="0.1" value={comfyUiResourceRam()} placeholder="e.g. 4" onInput={(event) => setComfyUiResourceRam(event.currentTarget.value)} /></label>
                <ctx.ui.Button variant="submit" onClick={saveComfyUiResourceProfile}>Save / update profile</ctx.ui.Button>
                <Show when={comfyUiResourceProfileMessage()}><p aria-live="polite">{comfyUiResourceProfileMessage()}</p></Show>
                <Show when={comfyUiResourceProfiles().length > 0}>
                  <For each={comfyUiResourceProfiles()}>{(profile) => <div class="wicked-media-output-heading">
                    <span>{profile.model} · VRAM {profile.estimatedVramGiB ?? "—"} GiB · RAM {profile.estimatedRamGiB ?? "—"} GiB</span>
                    <ctx.ui.Button variant="ghost" onClick={() => deleteComfyUiResourceProfile(profile.model)}>Remove</ctx.ui.Button>
                  </div>}</For>
                </Show>
                <div class="wicked-media-track">
                  <div class="wicked-media-output-heading"><strong>Share model resource profiles</strong><span>Versioned JSON · 2 MB max</span></div>
                  <p>Export profiles for another Wicked Code installation. Imports are validated and merged; existing local model names are skipped, never overwritten.</p>
                  <div class="wicked-hub-tool-actions"><ctx.ui.Button variant="neutral" onClick={exportComfyUiResourceProfiles} disabled={!comfyUiResourceProfiles().length}>Export profiles</ctx.ui.Button></div>
                  <Show when={comfyUiResourceBundleExport()}>
                    <label class="wicked-media-wide-field">Exported profile bundle JSON<textarea rows="5" readonly value={comfyUiResourceBundleExport()} /></label>
                  </Show>
                  <label class="wicked-media-wide-field">Import profile bundle JSON<textarea rows="4" maxlength="2000000" placeholder="Paste a Wicked Code model resource bundle JSON here" value={comfyUiResourceBundleSource()} onInput={(event) => setComfyUiResourceBundleSource(event.currentTarget.value)} /></label>
                  <ctx.ui.Button variant="neutral" onClick={importComfyUiResourceProfiles} disabled={!comfyUiResourceBundleSource().trim()}>Validate and import profiles</ctx.ui.Button>
                </div>
              </details>
            </div>
          </Show>
          <Show when={comfyUiWorkflowReport()}>{(report) => <div class="wicked-media-options">
            <div class="wicked-media-output-heading"><strong>{report().nodeCount} workflow nodes</strong><span>{report().outputs.length} output nodes</span></div>
            <p>Node types: {report().classTypes.join(", ")}</p>
            <Show when={report().missingNodeTypes.length > 0}><p>Node classes not advertised by the current catalog (not proof that an extension is absent): {report().missingNodeTypes.join(", ")}</p></Show>
            <Show when={report().outputs.length > 0}><div class="wicked-media-options"><For each={report().outputs}>{(output) => <div class="wicked-media-track"><strong>{output.displayName}</strong><span>{output.mediaKind.toUpperCase()} · node {output.nodeId}</span></div>}</For></div></Show>
            <Show when={report().warnings.length > 0}><p>{report().warnings.join(" ")}</p></Show>
            <div class="wicked-media-track">
              <div class="wicked-media-output-heading"><strong>Pre-generation readiness</strong><span>{report().readiness.readyToSubmit ? "Ready for approval" : "Blocked"}</span></div>
              <p>Node catalog: {report().readiness.catalogStatus} · {report().readiness.missingNodeTypes.length} unadvertised node classes · {report().readiness.checkedModelCount} model selections checked · {report().readiness.staleModelCount} stale selections · {report().readiness.outputCount} outputs.</p>
              <Show when={report().readiness.catalogStatus === "error"}><p>The catalog request failed. Node and model availability are unknown; check the local ComfyUI server and /object_info endpoint, then inspect again.</p></Show>
              <Show when={report().readiness.catalogStatus === "unavailable"}><p>No live catalog was supplied. Node and model availability have not been checked.</p></Show>
              <Show when={report().readiness.blockers.length > 0}><p>Resolve before submission: {report().readiness.blockers.join(" ")}</p></Show>
              <Show when={report().readiness.invalidLinks.length > 0}>
                <p>Workflow link issues:</p>
                <For each={report().readiness.invalidLinks}>{(issue) => <p>Node {issue.nodeId} · {issue.inputName}: {issue.reason}{issue.targetNodeId ? " · target " + issue.targetNodeId : ""}{issue.outputIndex !== undefined ? " · output " + issue.outputIndex : ""}</p>}</For>
              </Show>
              <Show when={report().readiness.invalidInputs.length > 0}>
                <p>Workflow input issues:</p>
                <For each={report().readiness.invalidInputs}>{(issue) => <p>Node {issue.nodeId} ({issue.classType}) · {issue.inputName}: {issue.reason}</p>}</For>
              </Show>
              <Show when={report().readiness.warnings.length > 0}><p>{report().readiness.warnings.join(" ")}</p></Show>
            </div>
            <Show when={comfyUiPortabilityReport()}>{(portability) => <div class="wicked-media-track">
              <div class="wicked-media-output-heading"><strong>Workflow portability report</strong><span>{portability().status.replace("-", " ")} · {portability().nodes.length} displayed node classes · {portability().unadvertisedNodeCount} unadvertised · {portability().models.length} model selections</span></div>
              <p>Compares this workflow with the currently loaded target catalog. Unadvertised items are review leads, not proof that extensions or model files are absent.</p>
              <p>Catalog status: {portability().catalogStatus}</p>
              <Show when={portability().nodes.length > 0}>
                <details><summary>Required node classes</summary>
                  <For each={portability().nodes}>{(item) => <p>{item.status === "advertised" ? "Advertised" : item.status === "unadvertised" ? "Not advertised" : "Unknown"} · {item.classType}</p>}</For>
                </details>
              </Show>
              <Show when={portability().models.length > 0}>
                <details><summary>Model selections</summary>
                  <For each={portability().models}>{(item) => <p>{item.status === "advertised" ? "Advertised" : item.status === "unadvertised" ? "Not advertised" : "Unknown"} · node {item.nodeId} · {item.classType} · {item.inputName}: {item.requestedValue}</p>}</For>
                </details>
              </Show>
              <strong>Preparation checklist</strong>
              <For each={portability().checklist}>{(item) => <p>□ {item}</p>}</For>
              <Show when={portability().warnings.length > 0}><p>{portability().warnings.join(" ")}</p></Show>
              <ctx.ui.Button variant="neutral" onClick={prepareComfyUiPortabilityExport}>Prepare JSON portability export</ctx.ui.Button>
              <div class="wicked-media-track">
                <div class="wicked-media-output-heading"><strong>Portable workflow handoff package</strong><span>Versioned JSON · 12 MB max</span></div>
                <p>Includes the API workflow, required node classes, known model selections, and this target's portability snapshot. Import validates the package and loads the workflow into the editor only; it never submits, installs, or overwrites saved presets.</p>
                <ctx.ui.Button variant="neutral" onClick={exportComfyUiWorkflowHandoffPackage}>Export handoff package</ctx.ui.Button>
                <Show when={comfyUiWorkflowPackageExport()}>
                  <label class="wicked-media-wide-field">Handoff package JSON<textarea rows={8} readonly value={comfyUiWorkflowPackageExport()} /></label>
                </Show>
                <label class="wicked-media-wide-field">Import handoff package JSON<textarea rows={6} maxlength="12000000" placeholder="Paste a Wicked Code ComfyUI workflow package" value={comfyUiWorkflowPackageSource()} onInput={(event) => setComfyUiWorkflowPackageSource(event.currentTarget.value)} /></label>
                <ctx.ui.Button variant="neutral" onClick={loadComfyUiWorkflowHandoffPackage} disabled={!comfyUiWorkflowPackageSource().trim()}>Validate and load into editor</ctx.ui.Button>
              </div>
              <Show when={comfyUiPortabilityExport()}>
                <label class="wicked-media-wide-field">Versioned portability report JSON<textarea rows={8} readonly value={comfyUiPortabilityExport()} /></label>
                <p>Copy this report to transfer the compatibility findings to another machine or project handoff.</p>
              </Show>
            </div>}</Show>
            <p>Inspection does not execute or submit the workflow. Generation starts only after the separate approval step.</p>
            <Show when={report().readiness.readyToSubmit}><ctx.ui.Button variant="submit" busy={comfyUiWorkflowSubmitBusy()} disabled={comfyUiWorkflowSubmitBusy() || comfyUiWorkflowBusy()} onClick={() => void submitComfyUiWorkflow()}>Review and approve · submit to ComfyUI</ctx.ui.Button></Show>
            <Show when={comfyUiWorkflowPromptId()}><p>ComfyUI prompt ID: {comfyUiWorkflowPromptId()}</p></Show>
          </div>}</Show>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Media Studio · short-form production" footer="This workspace builds a reviewable project plan only. It does not call ElevenLabs, render files, upload, or publish. Generated assets and FFmpeg renders remain separate approval-gated actions.">
        <div class="wicked-media-studio">
          <details class="wicked-media-preview-panel" open>
            <summary><strong>Workspace media browser</strong><span>Local assets · no upload</span></summary>
            <p>Browse media already inside the selected Operator workspace. Choose a video or image for the visual source, or an audio file for the voiceover source. Files stay in place; this only fills the timeline source fields.</p>
            <div class="wicked-media-options">
              <button type="button" onClick={() => void importMediaIntoWorkspace()}>Import media from computer</button>
              <button type="button" onClick={() => void browseMediaWorkspace("")}>Browse workspace root</button>
              <button type="button" onClick={() => void browseMediaParent()} disabled={!mediaBrowsePath()}>Up one folder</button>
              <button type="button" onClick={() => void browseMediaWorkspace()} disabled={!mediaWorkspaceEntries().length}>Refresh folder</button>
              <Show when={pendingMediaRelink()}><button type="button" onClick={() => { setPendingMediaRelink(undefined); setMediaBrowseMessage("Source relinking cancelled; the timeline was not changed."); }}>Cancel relink</button></Show>
            </div>
            <p>Current folder: {mediaBrowsePath() || "workspace root"}</p>
            <label>Media files and folders
              <select value={mediaWorkspaceSelection()} onChange={(event) => { setMediaWorkspaceSelection(event.currentTarget.value); void selectMediaWorkspaceEntry(event.currentTarget.value); }}>
                <option value="">Choose a file or folder</option>
                <For each={mediaWorkspaceEntries()}>{(entry) => <option value={entry}>{entry}</option>}</For>
              </select>
            </label>
            <Show when={mediaBrowseMessage()}><p class="wicked-media-notice">{mediaBrowseMessage()}</p></Show>
            <p>Visual source: <code>{mediaSource()}</code></p>
            <p>Voiceover source: <code>{mediaVoicePath()}</code></p>
          </details>
          <details class="wicked-media-preview-panel">
            <summary><strong>Smart Cut · silence-based edit suggestions</strong><span>OpenRoll-inspired workflow</span></summary>
            <p>Paste FFmpeg <code>silencedetect</code> output for the source. This proposes keep-ranges with adjustable speech padding; it does not run FFmpeg or alter source files.</p>
            <label>Silence detection log<textarea rows={6} value={smartCutLog()} onInput={(event) => setSmartCutLog(event.currentTarget.value)} placeholder="[silencedetect] silence_start: 2.4&#10;[silencedetect] silence_end: 3.1 | silence_duration: 0.7" /></label>
            <div class="wicked-media-form-grid">
              <label>Leading padding (s)<input type="number" min="0" max="10" step="0.01" value={smartCutLeading()} onInput={(event) => setSmartCutLeading(event.currentTarget.value)} /></label>
              <label>Trailing padding (s)<input type="number" min="0" max="10" step="0.01" value={smartCutTrailing()} onInput={(event) => setSmartCutTrailing(event.currentTarget.value)} /></label>
              <label>Minimum kept clip (s)<input type="number" min="0" max="60" step="0.05" value={smartCutMinimum()} onInput={(event) => setSmartCutMinimum(event.currentTarget.value)} /></label>
              <label>Merge silence gaps up to (s)<input type="number" min="0" max="10" step="0.01" value={smartCutMinimumGap()} onInput={(event) => setSmartCutMinimumGap(event.currentTarget.value)} /></label>
            </div>
            <div class="wicked-media-options">
              <button type="button" onClick={analyzeSmartCut} disabled={!smartCutLog().trim()}>Analyze silence log</button>
              <button type="button" onClick={applySmartCutSegments} disabled={!smartCutSegments().length || !mediaSource().trim()}>Add montage track</button>
            </div>
            <Show when={smartCutError()}><p role="alert">{smartCutError()}</p></Show>
            <Show when={smartCutSegments().length > 0}>
              <p>{smartCutSegments().length} suggested segments · {smartCutSegments().reduce((sum, item) => sum + item.durationSeconds, 0).toFixed(2)}s total kept.</p>
              <ol><For each={smartCutSegments()}>{(segment) => <li>{segment.startSeconds.toFixed(2)}s–{segment.endSeconds.toFixed(2)}s · {segment.durationSeconds.toFixed(2)}s</li>}</For></ol>
            </Show>
          </details>
          <details class="wicked-media-preview-panel">
            <summary><strong>Smart Cut · transcript filler-word suggestions</strong><span>Word-timestamp workflow</span></summary>
            <p>Paste Whisper or faster-whisper JSON with word-level timestamps. To transcribe automatically, ask the Wicked agent: “Run wicked_smart_cut_transcribe on path/to/my-video.mp4.” The tool uses uv to provision its Python environment and Faster-Whisper package; uv must be installed, and the first run may download the selected model. Choose a model (tiny/base/small/medium/large-v3/distil-large-v3), language, CPU/CUDA device, and compute type in the agent request. The tool reads media locally, requires a workspace file and native command approval, and returns JSON to paste below. Segment-only transcripts are not precise enough.</p>
            <label>Word-level transcript JSON<textarea rows={7} value={fillerTranscriptJson()} onInput={(event) => setFillerTranscriptJson(event.currentTarget.value)} placeholder={'{"words":[{"word":"Hello","start":0.2,"end":0.6},{"word":"um","start":1,"end":1.3}]}'} /></label>
            <Show when={transcriptEditorWords().length > 0}>
              <section class="wicked-transcript-editor" aria-label="Transcript word editor">
                <strong>Transcript editor · {transcriptEditorWords().length} words</strong>
                <p>Select a word to correct its text or timing. Remove words that should not appear in captions.</p>
                <Show when={transcriptSpeakers().length > 0}>
                  <div class="wicked-media-options" aria-label="Transcript speaker manager">
                    <strong>Speakers · {transcriptSpeakers().length}</strong>
                    <p>Reusable profiles keep display names, roles, accent colors, and voice notes separate from transcript speaker IDs.</p>
                    <label>Profile for speaker<select value={speakerProfileId()} onChange={(event) => loadSpeakerProfile(event.currentTarget.value)}><option value="">Choose transcript speaker</option><For each={transcriptSpeakers()}>{(speaker) => <option value={speaker.id}>{speaker.id}</option>}</For></select></label>
                    <Show when={speakerProfileId()}>
                      <label>Display name<input value={speakerProfileName()} onInput={(event) => setSpeakerProfileName(event.currentTarget.value)} maxlength="80" /></label>
                      <label>Role / description<input value={speakerProfileRole()} onInput={(event) => setSpeakerProfileRole(event.currentTarget.value)} maxlength="80" placeholder="Host, guest, narrator…" /></label>
                      <label>Accent color<input type="color" value={speakerProfileColor()} onInput={(event) => setSpeakerProfileColor(event.currentTarget.value)} /></label>
                      <label>Voice notes<textarea rows={2} value={speakerProfileVoiceNotes()} onInput={(event) => setSpeakerProfileVoiceNotes(event.currentTarget.value)} maxlength="1000" placeholder="Optional production notes; no voice synthesis is implied." /></label>
                      <button type="button" onClick={saveSpeakerProfile}>Save speaker profile</button>
                      <Show when={savedSpeakerProfiles().some((profile) => profile.id === speakerProfileId())}><button type="button" onClick={deleteSpeakerProfile}>Delete profile</button></Show>
                    </Show>
                    <p>{savedSpeakerProfiles().length} saved profiles · {savedSpeakerProfiles().map((profile) => profile.displayName).join(", ")}</p>
                    <button type="button" onClick={exportSpeakerProfiles}>Export profiles JSON</button>
                    <textarea rows={4} value={speakerProfileJson()} onInput={(event) => setSpeakerProfileJson(event.currentTarget.value)} placeholder="Paste a version 1 speaker-profile JSON file to import, or export first." />
                    <button type="button" onClick={importSpeakerProfiles} disabled={!speakerProfileJson().trim()}>Import / merge profiles</button>
                    <Show when={speakerProfileError()}><p role="alert">{speakerProfileError()}</p></Show>
                    <ul><For each={transcriptSpeakers()}>{(speaker) => <li>{speaker.id} · {speaker.wordCount} words · {speaker.startSeconds.toFixed(2)}–{speaker.endSeconds.toFixed(2)}s</li>}</For></ul>
                    <label>Rename speaker<select value={transcriptSpeakerSource()} onChange={(event) => { setTranscriptSpeakerSource(event.currentTarget.value); setTranscriptSpeakerRename(event.currentTarget.value); }}><option value="">Choose speaker</option><For each={transcriptSpeakers()}>{(speaker) => <option value={speaker.id}>{speaker.id}</option>}</For></select></label>
                    <label>New speaker name<input value={transcriptSpeakerRename()} onInput={(event) => setTranscriptSpeakerRename(event.currentTarget.value)} maxlength="80" placeholder="New speaker name" /></label>
                    <button type="button" disabled={!transcriptSpeakerSource().trim() || !transcriptSpeakerRename().trim()} onClick={() => { try { const updated = renameTranscriptSpeaker(transcriptEditorWords(), transcriptSpeakerSource(), transcriptSpeakerRename()); setFillerTranscriptJson(formatTranscriptAsJson(updated)); setTranscriptSpeakerSource(""); setTranscriptSpeakerRename(""); setFillerCutPlan(undefined); setMediaTimelineMessage("Speaker renamed throughout transcript."); } catch (cause) { setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not rename speaker."); } }}>Rename throughout transcript</button>
                    <label>Merge speaker into<select value={transcriptSpeakerTarget()} onChange={(event) => setTranscriptSpeakerTarget(event.currentTarget.value)}><option value="">Choose destination</option><For each={transcriptSpeakers().filter((speaker) => speaker.id !== transcriptSpeakerSource())}>{(speaker) => <option value={speaker.id}>{speaker.id}</option>}</For></select></label>
                    <button type="button" disabled={!transcriptSpeakerSource().trim() || !transcriptSpeakerTarget().trim()} onClick={() => { try { const updated = mergeTranscriptSpeakers(transcriptEditorWords(), transcriptSpeakerSource(), transcriptSpeakerTarget()); setFillerTranscriptJson(formatTranscriptAsJson(updated)); setTranscriptSpeakerSource(""); setTranscriptSpeakerTarget(""); setTranscriptSpeakerRename(""); setFillerCutPlan(undefined); setMediaTimelineMessage("Speaker identities merged throughout transcript."); } catch (cause) { setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not merge speakers."); } }}>Merge speaker</button>
                  </div>
                </Show>
                <ol><For each={transcriptEditorWords().slice(0, 200)}>{(word, index) => <li>
                  <button type="button" onClick={() => { const selected = transcriptEditorWords()[index()]; if (selected) { setTranscriptSelectedIndex(index()); setTranscriptEditText(selected.text); setTranscriptEditSpeaker(selected.speaker ?? ""); setTranscriptEditStart(String(selected.startSeconds)); setTranscriptEditEnd(String(selected.endSeconds)); setMediaPlayhead(selected.startSeconds); } }}>{word.speaker ? "[" + word.speaker + "] " : ""}{word.text} · {word.startSeconds.toFixed(2)}–{word.endSeconds.toFixed(2)}s</button>
                  <button type="button" aria-label={"Remove transcript word " + word.text} onClick={() => { try { const updated = editTranscriptWords(transcriptEditorWords(), [{ index: index(), remove: true }]); setFillerTranscriptJson(formatTranscriptAsJson(updated)); setTranscriptSelectedIndex(-1); setFillerCutPlan(undefined); setMediaTimelineMessage("Transcript word removed. Regenerate captions or cut suggestions."); } catch (cause) { setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not remove transcript word."); } }}>Remove</button>
                </li>}</For></ol>
                <Show when={transcriptEditorWords().length > 200}><p>Showing the first 200 words; exports include the complete transcript.</p></Show>
                <Show when={transcriptSelectedIndex() >= 0}>
                  <div class="wicked-media-form-grid">
                    <label>Word text<input value={transcriptEditText()} onInput={(event) => setTranscriptEditText(event.currentTarget.value)} maxlength="500" /></label>
                    <label>Speaker label<input value={transcriptEditSpeaker()} onInput={(event) => setTranscriptEditSpeaker(event.currentTarget.value)} maxlength="80" placeholder="Speaker 1 (optional)" /></label>

                    <label>Start time (seconds)<input type="number" min="0" step="0.001" value={transcriptEditStart()} onInput={(event) => setTranscriptEditStart(event.currentTarget.value)} /></label>
                    <label>End time (seconds)<input type="number" min="0" step="0.001" value={transcriptEditEnd()} onInput={(event) => setTranscriptEditEnd(event.currentTarget.value)} /></label>
                  </div>
                  <div class="wicked-media-options"><button type="button" onClick={() => { try { const updated = editTranscriptWords(transcriptEditorWords(), [{ index: transcriptSelectedIndex(), text: transcriptEditText(), speaker: transcriptEditSpeaker(), startSeconds: Number(transcriptEditStart()), endSeconds: Number(transcriptEditEnd()) }]); setFillerTranscriptJson(formatTranscriptAsJson(updated)); setTranscriptSelectedIndex(-1); setFillerCutPlan(undefined); setMediaTimelineMessage("Transcript word updated. Regenerate captions or cut suggestions."); } catch (cause) { setMediaTimelineMessage(cause instanceof Error ? cause.message : "Could not update transcript word."); } }}>Apply word edit</button><button type="button" onClick={() => setTranscriptSelectedIndex(-1)}>Cancel</button></div>
                </Show>
              </section>
            </Show>
            <div class="wicked-media-form-grid">
              <label>Cut padding (s)<input type="number" min="0" max="2" step="0.01" value={fillerCutPadding()} onInput={(event) => setFillerCutPadding(event.currentTarget.value)} /></label>
              <label>Merge nearby fillers (s)<input type="number" min="0" max="5" step="0.01" value={fillerCutMergeGap()} onInput={(event) => setFillerCutMergeGap(event.currentTarget.value)} /></label>
              <label>Filler words (comma-separated)<input value={fillerCutWords()} onInput={(event) => setFillerCutWords(event.currentTarget.value)} maxlength="1000" placeholder="um, uh, erm, er, ah" /></label>
            </div>
            <div class="wicked-media-options">
              <button type="button" onClick={analyzeFillerWordCuts} disabled={!fillerTranscriptJson().trim()}>Analyze transcript</button>
              <button type="button" onClick={applyFillerWordCuts} disabled={!fillerCutPlan()?.keepSegments.length || !mediaSource().trim()}>Add montage track</button>
            </div>
            <div class="wicked-media-options">
              <label class="wicked-media-checkbox"><input type="checkbox" checked={fillerPlainTextTimestamps()} onChange={(event) => setFillerPlainTextTimestamps(event.currentTarget.checked)} /> Include timestamps in plain-text transcript</label>
              <label class="wicked-media-checkbox"><input type="checkbox" checked={fillerPlainTextSpeakers()} onChange={(event) => setFillerPlainTextSpeakers(event.currentTarget.checked)} /> Include speaker labels in plain-text transcript</label>
              <button type="button" onClick={generatePlainTextTranscript} disabled={!fillerTranscriptJson().trim()}>Generate plain-text transcript</button>
              <button type="button" onClick={downloadPlainTextTranscript} disabled={!fillerPlainText()}>Download .txt</button>
            </div>
            <label>Plain-text transcript preview<textarea rows={5} value={fillerPlainText()} readOnly /></label>
            <div class="wicked-media-options">
              <button type="button" onClick={generateCsvTranscript} disabled={!fillerTranscriptJson().trim()}>Generate timestamped CSV</button>
              <button type="button" onClick={downloadCsvTranscript} disabled={!fillerCsv()}>Download .csv</button>
            </div>
            <label>CSV transcript preview<textarea rows={5} value={fillerCsv()} readOnly /></label>
            <div class="wicked-media-options">
              <button type="button" onClick={generateJsonTranscript} disabled={!fillerTranscriptJson().trim()}>Generate structured JSON</button>
              <button type="button" onClick={downloadJsonTranscript} disabled={!fillerJsonExport()}>Download .json</button>
            </div>
            <label>JSON transcript preview<textarea rows={5} value={fillerJsonExport()} readOnly /></label>
            <div class="wicked-media-form-grid">
              <label>Maximum words per caption<input type="number" min="1" max="30" step="1" value={fillerCaptionMaxWords()} onInput={(event) => setFillerCaptionMaxWords(event.currentTarget.value)} /></label>
              <label>Maximum caption duration (seconds)<input type="number" min="0.5" max="15" step="0.5" value={fillerCaptionMaxSeconds()} onInput={(event) => setFillerCaptionMaxSeconds(event.currentTarget.value)} /></label>
              <label>Maximum characters per caption<input type="number" min="10" max="120" step="1" value={fillerCaptionMaxCharacters()} onInput={(event) => setFillerCaptionMaxCharacters(event.currentTarget.value)} /></label>
              <label>Caption sync offset (seconds)<input type="number" min="-30" max="30" step="0.1" value={fillerCaptionTimeOffset()} onInput={(event) => setFillerCaptionTimeOffset(event.currentTarget.value)} /></label>
              <label class="wicked-media-checkbox"><input type="checkbox" checked={fillerCaptionBreakPunctuation()} onChange={(event) => setFillerCaptionBreakPunctuation(event.currentTarget.checked)} /> Break cues at sentence punctuation</label>
              <label class="wicked-media-checkbox"><input type="checkbox" checked={fillerCaptionIncludeSpeakers()} onChange={(event) => setFillerCaptionIncludeSpeakers(event.currentTarget.checked)} /> Include speaker labels in captions</label>
            </div>
            <div class="wicked-media-options">
              <button type="button" onClick={generateTranscriptCaptions} disabled={!fillerTranscriptJson().trim()}>Generate WebVTT captions</button>
              <button type="button" onClick={downloadTranscriptCaptions} disabled={!fillerCaptionVtt()}>Download .vtt</button>
            </div>
            <div class="wicked-media-options">
              <button type="button" onClick={generateTranscriptSrt} disabled={!fillerTranscriptJson().trim()}>Generate SubRip captions</button>
              <button type="button" onClick={downloadTranscriptSrt} disabled={!fillerCaptionSrt()}>Download .srt</button>
            </div>
            <label>Caption style preset<select value={fillerCaptionPreset()} onChange={(event) => applyCaptionStylePreset(event.currentTarget.value)}><For each={[...listCaptionStylePresets(), ...savedCaptionPresets()]}>{(preset) => <option value={preset.id}>{preset.name} · {preset.description}</option>}</For></select></label>
            <div class="wicked-media-options"><label>Save current style<input value={customCaptionPresetName()} onInput={(event) => setCustomCaptionPresetName(event.currentTarget.value)} maxlength="80" placeholder="My caption style" /></label><button type="button" onClick={saveCurrentCaptionPreset}>Save custom preset</button><button type="button" onClick={updateSelectedCaptionPreset} disabled={!savedCaptionPresets().some((preset) => preset.id === fillerCaptionPreset())}>Update selected preset</button><For each={savedCaptionPresets()}>{(preset) => <button type="button" onClick={() => removeCustomCaptionPreset(preset.id)}>Delete {preset.name}</button>}</For></div>
            <div class="wicked-media-form-grid">
              <label>ASS font family<input value={fillerAssFont()} onInput={(event) => setFillerAssFont(event.currentTarget.value)} maxlength="80" /></label>
              <label>ASS font size<input type="number" min="12" max="120" step="1" value={fillerAssFontSize()} onInput={(event) => setFillerAssFontSize(event.currentTarget.value)} /></label>
              <label>ASS subtitle position<select value={fillerAssAlignment()} onChange={(event) => setFillerAssAlignment(event.currentTarget.value)}>
                <option value="1">Bottom left</option><option value="2">Bottom center</option><option value="3">Bottom right</option>
                <option value="4">Middle left</option><option value="5">Middle center</option><option value="6">Middle right</option>
                <option value="7">Top left</option><option value="8">Top center</option><option value="9">Top right</option>
              </select></label>
              <label>Outline thickness<input type="number" min="0" max="8" step="0.5" value={fillerAssOutline()} onInput={(event) => setFillerAssOutline(event.currentTarget.value)} /></label>
              <label>Shadow depth<input type="number" min="0" max="5" step="0.5" value={fillerAssShadow()} onInput={(event) => setFillerAssShadow(event.currentTarget.value)} /></label>
              <label>Vertical margin<input type="number" min="0" max="500" step="1" value={fillerAssMargin()} onInput={(event) => setFillerAssMargin(event.currentTarget.value)} /></label>
            </div>
            <div class="wicked-media-options">
              <button type="button" onClick={generateTranscriptAss} disabled={!fillerTranscriptJson().trim()}>Generate styled ASS subtitles</button>
              <button type="button" onClick={downloadTranscriptAss} disabled={!fillerCaptionAss()}>Download .ass</button>
            </div>
            <Show when={fillerCaptionAss()}><label>Generated ASS preview<textarea rows={7} readOnly value={fillerCaptionAss()} /></label></Show>
            <Show when={fillerCaptionSrt()}><label>Generated SubRip preview<textarea rows={7} readOnly value={fillerCaptionSrt()} /></label></Show>
            <Show when={fillerCaptionError()}><p role="alert">{fillerCaptionError()}</p></Show>
            <Show when={fillerCaptionVtt()}><label>Generated WebVTT preview<textarea rows={7} readOnly value={fillerCaptionVtt()} /></label></Show>
            <Show when={fillerCutError()}><p role="alert">{fillerCutError()}</p></Show>
            <Show when={fillerCutPlan()}>
              {(plan) => <>
                <p>{plan().cuts.length} suggested cuts · {plan().removedSeconds.toFixed(2)}s removed · {plan().keptSeconds.toFixed(2)}s kept.</p>
                <label>Find a word in this transcript<input value={fillerCutSearch()} onInput={(event) => setFillerCutSearch(event.currentTarget.value)} placeholder="Search transcript words…" /></label>
                <Show when={fillerCutSearch().trim()}>
                  <p>{fillerTranscriptMatches().length} matching words shown (maximum 50). Select a result to move the timeline playhead to its timestamp.</p>
                  <ul><For each={fillerTranscriptMatches()}>{(match) => <li><button type="button" onClick={() => setMediaPlayhead(match.startSeconds)}>{match.text} · {match.startSeconds.toFixed(2)}s</button></li>}</For></ul>
                </Show>
                <ol><For each={plan().cuts}>{(cut) => <li>{cut.startSeconds.toFixed(2)}s–{cut.endSeconds.toFixed(2)}s · {cut.words.join(", ")}</li>}</For></ol>
              </>}
            </Show>
          </details>
          <div class="wicked-media-studio-intro">
            <div><strong>AI-assisted production workspace</strong><p>Plan narration, captions, music, effects, visuals, and vertical video assembly in one editable sequence.</p></div>
            <span class={elevenLabsMcpEnabled() ? "wicked-media-status is-connected" : "wicked-media-status"}>{elevenLabsMcpEnabled() ? "ElevenLabs configured" : "ElevenLabs not connected"}</span>
          </div>
          <div class="wicked-media-form-grid">
            <label>Project title<input value={mediaTitle()} onInput={(event) => setMediaTitle(event.currentTarget.value)} maxlength="120" /></label>
            <label>Destination platform<select value={mediaPlatform()} onChange={(event) => setMediaPlatform(event.currentTarget.value as "youtube-shorts" | "tiktok")}><option value="youtube-shorts">YouTube Shorts</option><option value="tiktok">TikTok</option></select></label>
            <label>Target duration (seconds)<input type="number" min="1" max="180" value={mediaDuration()} onInput={(event) => setMediaDuration(event.currentTarget.value)} /></label>
            <label>Output directory<input value={mediaOutput()} onInput={(event) => setMediaOutput(event.currentTarget.value)} /></label>
          </div>
          <label class="wicked-media-wide-field">Narration script<textarea rows="4" maxlength="20000" placeholder="Write or paste the approved narration script…" value={mediaScript()} onInput={(event) => setMediaScript(event.currentTarget.value)} /></label>
          <div class="wicked-media-wide-field"><label>Source video path<input value={mediaSource()} onInput={(event) => setMediaSource(event.currentTarget.value)} placeholder="assets/source.mp4" /></label></div>
          <div class="wicked-media-options">
            <label><input type="checkbox" checked={mediaIncludeVoice()} onChange={(event) => setMediaIncludeVoice(event.currentTarget.checked)} /> Generate voiceover</label>
            <label><input type="checkbox" checked={mediaIncludeCaptions()} onChange={(event) => setMediaIncludeCaptions(event.currentTarget.checked)} /> Create captions</label>
            <label><input type="checkbox" checked={mediaIncludeMusic()} onChange={(event) => setMediaIncludeMusic(event.currentTarget.checked)} /> Generate music</label>
            <label><input type="checkbox" checked={mediaIncludeSfx()} onChange={(event) => setMediaIncludeSfx(event.currentTarget.checked)} /> Add sound effects</label>
            <label><input type="checkbox" checked={mediaIncludeVisuals()} onChange={(event) => setMediaIncludeVisuals(event.currentTarget.checked)} /> Generate / animate visuals</label>
          </div>
          <div class="wicked-media-form-grid">
            <Show when={mediaIncludeVoice()}><label>Voiceover output<input value={mediaVoicePath()} onInput={(event) => setMediaVoicePath(event.currentTarget.value)} /></label></Show>
            <Show when={mediaIncludeCaptions()}><label>Captions output<input value={mediaCaptionsPath()} onInput={(event) => setMediaCaptionsPath(event.currentTarget.value)} /></label></Show>
            <Show when={mediaIncludeMusic()}><label>Music output<input value={mediaMusicPath()} onInput={(event) => setMediaMusicPath(event.currentTarget.value)} /></label></Show>
            <Show when={mediaIncludeSfx()}><label>Sound-effect output<input value={mediaSfxPath()} onInput={(event) => setMediaSfxPath(event.currentTarget.value)} /></label></Show>
            <Show when={mediaIncludeVisuals()}><label>Generated visual output<input value={mediaVisualPath()} onInput={(event) => setMediaVisualPath(event.currentTarget.value)} /></label></Show>
          </div>
          <Show when={mediaProjectPreview().error}><p class="wicked-media-validation" role="alert">{mediaProjectPreview().error}</p></Show>
          <Show when={mediaProjectPreview().plan}>{(preview) => <>
            <div class="wicked-media-output-heading"><strong>Production timeline</strong><span>{preview().stages.length} stages · {preview().resolution} · {preview().aspectRatio} · {preview().frameRate} fps</span></div>
            <p class="wicked-media-notice">Export profile: {preview().container.toUpperCase()} · {preview().videoCodec.toUpperCase()} video · {preview().audioCodec.toUpperCase()} audio. Review platform-specific limits before export.</p>
            <ol class="wicked-media-timeline"><For each={preview().stages}>{(stage, index) => <li>
              <span class="wicked-media-stage-number">{String(index() + 1).padStart(2, "0")}</span>
              <div><strong>{stage.id.replaceAll("-", " ")}</strong><p>{stage.purpose}</p><span>{stage.service} · approval required</span></div>
            </li>}</For></ol>
            <section class="wicked-media-timeline-editor" aria-label="Editable multitrack timeline">
              <div class="wicked-media-output-heading"><strong>Multitrack editor</strong><span>{mediaTimelinePreview().timeline?.tracks.reduce((count, track) => count + track.clips.length, 0) ?? "Review required"}</span></div>
              <p class="wicked-media-notice">Arrange clip timing, source offsets, audio gain, and fade-in/fade-out envelopes across independent video, audio, and caption tracks. Fades are included in the generated FFmpeg filter graph. This is an editable timeline plan; full-length SRT tracks can be muxed as selectable MP4 subtitles. Use the preview monitor to audition browser-accessible clips at a shared playhead.</p>
              <div class="wicked-media-options">
                <button type="button" onClick={() => void saveCurrentMediaProject()} disabled={mediaProjectLibraryBusy()}>Save project</button>
                <button type="button" onClick={() => void saveMediaTimelineTemplate()} disabled={mediaProjectLibraryBusy()}>Save layout template</button>
                <button type="button" onClick={() => void refreshMediaTimelineTemplates()} disabled={mediaProjectLibraryBusy()}>Load templates</button>
                <button type="button" onClick={() => void createStarterMediaTimelineTemplates()} disabled={mediaProjectLibraryBusy()}>Add starter layouts</button>
                <select aria-label="Saved timeline templates" value={selectedMediaTemplate()} onChange={(event) => { const id = event.currentTarget.value; setSelectedMediaTemplate(id); setMediaTemplateName(savedMediaTemplates().find((item) => item.id === id)?.name ?? ""); }}>
                  <option value="">Templates ({savedMediaTemplates().length})</option>
                  <For each={savedMediaTemplates()}>{(template) => <option value={template.id}>{template.name} · {template.tracks.length} tracks · {template.durationSeconds}s</option>}</For>
                </select>
                <input aria-label="Template name" value={mediaTemplateName()} maxLength={80} onInput={(event) => setMediaTemplateName(event.currentTarget.value)} placeholder="Selected template name" disabled={!selectedMediaTemplate() || mediaProjectLibraryBusy()} />
                <button type="button" onClick={() => void renameMediaTimelineTemplate()} disabled={!selectedMediaTemplate() || !mediaTemplateName().trim() || mediaProjectLibraryBusy()}>Rename template</button>
                <button type="button" onClick={applyMediaTimelineTemplate} disabled={!selectedMediaTemplate() || mediaProjectLibraryBusy()}>Apply template</button>
                <button type="button" onClick={() => void duplicateMediaTimelineTemplate()} disabled={!selectedMediaTemplate() || mediaProjectLibraryBusy()}>Duplicate template</button>
                <button type="button" onClick={() => void deleteMediaTimelineTemplate()} disabled={!selectedMediaTemplate() || mediaProjectLibraryBusy()}>Delete template</button>
                <button type="button" onClick={() => void exportSelectedMediaTimelineTemplate()} disabled={!selectedMediaTemplate() || mediaProjectLibraryBusy()}>Export template JSON</button>
                <button type="button" onClick={() => void importMediaTimelineTemplateJson()} disabled={!mediaTemplateJson().trim() || mediaProjectLibraryBusy()}>Import template JSON</button>
                <textarea aria-label="Timeline template JSON" rows={5} maxLength={65536} value={mediaTemplateJson()} onInput={(event) => setMediaTemplateJson(event.currentTarget.value)} placeholder="Export a selected template here, or paste a Wicked Code template JSON bundle to import." />
                <Show when={mediaRecoveryProject()}>
                  <button type="button" onClick={restoreMediaRecovery}>Restore recovery snapshot</button>
                  <button type="button" onClick={() => void dismissMediaRecovery()}>Dismiss recovery</button>
                </Show>
                <select aria-label="Saved media projects" value={selectedSavedMediaProject()} onChange={(event) => { setSelectedSavedMediaProject(event.currentTarget.value); setSavedMediaRevisions([]); setSelectedMediaRevision(""); }}>
                  <option value="">Saved projects ({savedMediaProjects().length})</option>
                  <For each={savedMediaProjects()}>{(project) => <option value={project.id}>{project.name} · {new Date(project.updatedAt).toLocaleString()}</option>}</For>
                </select>
                <button type="button" onClick={() => void refreshSavedMediaProjects()} disabled={mediaProjectLibraryBusy()}>Refresh</button>
                <button type="button" onClick={() => void auditCurrentMediaProjectSources()} disabled={mediaSourceAuditBusy()}>{mediaSourceAuditBusy() ? "Checking sources…" : "Check source files"}</button>
                <Show when={mediaSourceAuditMessage()}><p class="wicked-media-notice" role="status">{mediaSourceAuditMessage()}</p></Show>
                <button type="button" onClick={() => void openSavedMediaProject()} disabled={!selectedSavedMediaProject() || mediaProjectLibraryBusy()}>Open saved</button>
                <button type="button" onClick={() => void duplicateSavedMediaProject()} disabled={!selectedSavedMediaProject() || mediaProjectLibraryBusy()}>Duplicate project</button>
                <button type="button" onClick={() => void refreshMediaProjectRevisions()} disabled={!selectedSavedMediaProject() || mediaProjectLibraryBusy()}>Load history</button>
                <select aria-label="Project revisions" value={selectedMediaRevision()} onChange={(event) => setSelectedMediaRevision(event.currentTarget.value)} disabled={savedMediaRevisions().length === 0}>
                  <option value="">Revisions ({savedMediaRevisions().length})</option>
                  <For each={savedMediaRevisions()}>{(revision) => <option value={revision.id}>{new Date(revision.savedAt).toLocaleString()} · {revision.timeline.tracks.reduce((count, track) => count + track.clips.length, 0)} clips</option>}</For>
                </select>
                <button type="button" onClick={() => void restoreMediaProjectRevision()} disabled={!selectedSavedMediaProject() || !selectedMediaRevision() || mediaProjectLibraryBusy()}>Restore revision</button>
                <button type="button" onClick={() => void deleteSavedMediaProject()} disabled={!selectedSavedMediaProject() || mediaProjectLibraryBusy()}>Delete saved</button>
                <button type="button" onClick={exportMediaTimelineFile}>Export project JSON</button>
                <label class="wicked-media-file-import">Import project JSON<input type="file" accept="application/json,.json" disabled={mediaProjectFileBusy()} onChange={(event) => { const file = event.currentTarget.files?.[0]; void importMediaTimelineFile(file); event.currentTarget.value = ""; }} /></label>
                <button type="button" onClick={() => addMediaTrack("video")}>+ Video track</button>
                <button type="button" onClick={() => addMediaTrack("audio")}>+ Audio track</button>
                <button type="button" onClick={() => addMediaTrack("caption")}>+ Caption track</button>
              </div>
              <div class="wicked-media-group-tools"><strong>{mediaSelectedClipIds().length} clips selected</strong><button type="button" onClick={selectAllMediaClips}>Select all</button><button type="button" onClick={() => setMediaSelectedClipIds([])} disabled={mediaSelectedClipIds().length === 0}>Clear selection</button><button type="button" disabled={mediaSelectedClipIds().length === 0} onClick={() => alignSelectedMediaClips("start")}>Align group start to playhead</button><button type="button" disabled={mediaSelectedClipIds().length === 0} onClick={() => alignSelectedMediaClips("end")}>Align group end to playhead</button><button type="button" disabled={mediaSelectedClipIds().length === 0} onClick={() => moveSelectedMediaClips(-1)}>Move −1s</button><button type="button" disabled={mediaSelectedClipIds().length === 0} onClick={() => moveSelectedMediaClips(-0.1)}>Move −0.1s</button><button type="button" disabled={mediaSelectedClipIds().length === 0} onClick={() => moveSelectedMediaClips(0.1)}>Move +0.1s</button><button type="button" disabled={mediaSelectedClipIds().length === 0} onClick={() => moveSelectedMediaClips(1)}>Move +1s</button><button type="button" disabled={mediaSelectedClipIds().length === 0} onClick={removeSelectedMediaClips}>Remove selected</button></div>
              <div class="wicked-media-snap"><label><input type="checkbox" checked={mediaSnapEnabled()} onChange={(event) => setMediaSnapEnabled(event.currentTarget.checked)} /> Snap clip starts</label><label>Grid (s)<input type="number" min="0.01" max="10" step="0.05" value={mediaSnapGrid()} onInput={(event) => setMediaSnapGrid(event.currentTarget.value)} /></label><label>Snap range (s)<input type="number" min="0" max="2" step="0.05" value={mediaSnapThreshold()} onInput={(event) => setMediaSnapThreshold(event.currentTarget.value)} /></label></div>
              <label class="wicked-media-zoom">Timeline zoom · {mediaTimelineZoom().toFixed(2)}×<input aria-label="Timeline zoom" type="range" min="1" max="4" step="0.25" value={mediaTimelineZoom()} onInput={(event) => setMediaTimelineZoom(Number(event.currentTarget.value))} /></label>
              <div class="wicked-media-visual-scroll"><div class="wicked-media-visual" aria-label="Timeline clip overview" style={{ width: (mediaTimelineZoom() * 100) + "%", "min-width": "100%" }}>
                <div class="wicked-media-visual-ruler"><span>0s</span><span>{Math.round(Number(mediaDuration()) / 4)}s</span><span>{Math.round(Number(mediaDuration()) / 2)}s</span><span>{Math.round(Number(mediaDuration()) * 3 / 4)}s</span><span>{mediaDuration()}s</span></div>
                <For each={mediaTimelinePreview().timeline?.tracks ?? []}>{(track) => <div class="wicked-media-visual-row">
                  <span class="wicked-media-visual-label">{track.kind.toUpperCase()} · {track.id}</span>
                  <div class="wicked-media-visual-lane">
                    <For each={track.clips}>{(clip) => <div class={"wicked-media-visual-clip wicked-media-visual-" + track.kind} title={clip.source + " · " + clip.startSeconds + "s → " + (clip.startSeconds + clip.durationSeconds) + "s"} style={{ left: (clip.startSeconds / Number(mediaDuration()) * 100) + "%", width: (clip.durationSeconds / Number(mediaDuration()) * 100) + "%" }}>
                      <Show when={track.kind === "audio" && mediaWaveformImage() && mediaWaveformSelectedClip()?.id === clip.id}><img class="wicked-media-waveform-lane-image" src={mediaWaveformImage()} alt="" aria-hidden="true" /></Show>
                      <span>{clip.id}</span>
                    </div>}</For>
                    <div class="wicked-media-visual-playhead" style={{ left: (Math.min(Number(mediaDuration()), Math.max(0, mediaPlayhead())) / Math.max(0.1, Number(mediaDuration())) * 100) + "%" }} aria-hidden="true" />
                  </div>
                </div>}</For>
              </div></div>
              <div class="wicked-media-preview-panel">
                <div class="wicked-media-output-heading"><strong>Timeline preview monitor</strong><span>{mediaPlayhead().toFixed(1)}s / {mediaDuration()}s</span></div>
                <label>Playhead <input aria-label="Timeline preview position" type="range" min="0" max={mediaDuration()} step="0.1" value={Math.min(Number(mediaDuration()), mediaPlayhead())} onInput={(event) => seekMediaPreview(event.currentTarget.value)} /></label>
                <div class="wicked-media-options"><button type="button" onClick={playMediaPreview} disabled={mediaPlayheadPreview().video.length + mediaPlayheadPreview().audio.length + mediaPlayheadPreview().local.filter((clip) => !!mediaLocalPreview()[clip.clipId]).length === 0}>Play active clips together</button><button type="button" onClick={pauseMediaPreview}>Pause all</button><button type="button" onClick={() => seekMediaPreview("0")}>Return to start</button></div>
                <Show when={mediaPlayheadPreview().video.length === 0 && mediaPlayheadPreview().audio.length === 0 && mediaPlayheadPreview().local.length === 0}><p class="wicked-media-notice">No browser-previewable clips at this position. Use absolute HTTP(S) media URLs; local filesystem paths are intentionally not exposed to the browser preview.</p></Show>
                <For each={mediaPlayheadPreview().video}>{(clip) => <div class="wicked-media-preview-item"><strong>{clip.trackId} · {clip.clipId}</strong><video ref={(element) => { previewVideoElements[clip.clipId] = element; }} src={clip.source} controls preload="metadata" onLoadedMetadata={(event) => preparePreviewElement(event.currentTarget, clip)} onTimeUpdate={(event) => updatePreviewPlayhead(clip, event.currentTarget.currentTime, "video")} /></div>}</For>
                <For each={mediaPlayheadPreview().audio}>{(clip) => <div class="wicked-media-preview-item"><strong>{clip.trackId} · {clip.clipId}</strong><audio ref={(element) => { previewAudioElements[clip.clipId] = element; }} src={clip.source} controls preload="metadata" onLoadedMetadata={(event) => preparePreviewElement(event.currentTarget, clip)} onTimeUpdate={(event) => updatePreviewPlayhead(clip, event.currentTarget.currentTime, "audio")} /></div>}</For>
                <For each={mediaPlayheadPreview().local}>{(clip) => <div class="wicked-media-preview-item">
                  <strong>{clip.trackId} · {clip.clipId} · Local file</strong>
                  <Show when={mediaLocalPreview()[clip.clipId]} fallback={<button type="button" onClick={() => void loadLocalMediaPreview(clip)}>Load local preview</button>}>
                    <Show when={mediaLocalPreview()[clip.clipId]?.mimeType.startsWith("video/")} fallback={<audio ref={(element) => { if (element) previewAudioElements[clip.clipId] = element; }} src={mediaLocalPreview()[clip.clipId]?.dataUrl} controls preload="metadata" onLoadedMetadata={(event) => preparePreviewElement(event.currentTarget, clip)} onTimeUpdate={(event) => updatePreviewPlayhead(clip, event.currentTarget.currentTime, "audio")} />}>
                      <video ref={(element) => { if (element) previewVideoElements[clip.clipId] = element; }} src={mediaLocalPreview()[clip.clipId]?.dataUrl} controls preload="metadata" onLoadedMetadata={(event) => preparePreviewElement(event.currentTarget, clip)} onTimeUpdate={(event) => updatePreviewPlayhead(clip, event.currentTarget.currentTime, "video")} />
                    </Show>
                    <p class="wicked-media-notice">{Math.round((mediaLocalPreview()[clip.clipId]?.sizeBytes ?? 0) / 1024)} KiB · workspace-scoped local preview</p>
                  </Show>
                </div>}</For>
                <p class="wicked-media-notice">Preview only: active video and audio clips are positioned to the same timeline playhead and can be started or paused together. Local clips are loaded only on request through a workspace-scoped IPC bridge; files over 24 MiB remain available to approved FFmpeg workflows but are not loaded into renderer memory. This does not render or publish.</p>
              </div>
              <For each={mediaTracks()}>{(track) => <div class="wicked-media-track">
                <div class="wicked-media-output-heading"><strong>{track.kind.toUpperCase()} · {track.id}</strong><span>{track.clips.length} clips</span></div>
                <Show when={track.kind === "audio"}><label>Track volume · {Math.round((track.gain ?? 1) * 100)}%<input aria-label={"Track volume " + track.id} type="range" min="0" max="2" step="0.05" value={track.gain ?? 1} onInput={(event) => updateMediaTrackGain(track.id, event.currentTarget.value)} /></label></Show>
                <div class="wicked-media-options"><button type="button" onClick={() => moveMediaTrack(track.id, -1)} disabled={mediaTracks()[0]?.id === track.id}>Move track up</button><button type="button" onClick={() => moveMediaTrack(track.id, 1)} disabled={mediaTracks()[mediaTracks().length - 1]?.id === track.id}>Move track down</button></div>
                <div class="wicked-media-options">
                  <button type="button" onClick={() => addMediaClip(track.id)} disabled={track.clips.length >= 100}>+ Add clip</button>
                  <button type="button" onClick={() => removeMediaTrack(track.id)} disabled={mediaTracks().length <= 1}>Remove track</button>
                </div>
                <Show when={track.clips.length === 0}><p class="wicked-media-notice">No clips on this track yet.</p></Show>
                <For each={track.clips}>{(clip) => <div class="wicked-media-clip"><label class="wicked-media-clip-select"><input type="checkbox" checked={mediaSelectedClipIds().includes(clip.id)} onChange={(event) => toggleMediaClipSelection(clip.id, event.currentTarget.checked)} /> Select for group editing</label>
                  <label>Source path<input value={clip.source} onInput={(event) => updateMediaClip(track.id, clip.id, "source", event.currentTarget.value)} /></label>
                  <button type="button" onClick={() => { setPendingMediaRelink({ trackId: track.id, clipId: clip.id }); void browseMediaWorkspace(mediaBrowsePath()); setMediaBrowseMessage("Choose a replacement file in the Workspace media browser, then select it. Only this clip will be relinked."); }}>Relink source…</button>
                  <label>Timeline start (s)<input type="number" min="0" step="0.1" value={clip.startSeconds} onChange={(event) => updateMediaClip(track.id, clip.id, "startSeconds", event.currentTarget.value)} /></label>
                  <div class="wicked-media-options" aria-label={"Nudge " + clip.id + " on timeline"}><button type="button" onClick={() => updateMediaClip(track.id, clip.id, "startSeconds", String(clip.startSeconds - 1))}>−1s</button><button type="button" onClick={() => updateMediaClip(track.id, clip.id, "startSeconds", String(clip.startSeconds - 0.1))}>−0.1s</button><button type="button" onClick={() => updateMediaClip(track.id, clip.id, "startSeconds", String(clip.startSeconds + 0.1))}>+0.1s</button><button type="button" onClick={() => updateMediaClip(track.id, clip.id, "startSeconds", String(clip.startSeconds + 1))}>+1s</button><button type="button" onClick={() => updateMediaClip(track.id, clip.id, "startSeconds", String(mediaPlayhead()))}>Align start to playhead</button><button type="button" onClick={() => updateMediaClip(track.id, clip.id, "startSeconds", String(mediaPlayhead() - clip.durationSeconds))}>Align end to playhead</button></div>
                  <label>Source offset (s)<input type="number" min="0" step="0.1" value={clip.sourceOffsetSeconds} onInput={(event) => updateMediaClip(track.id, clip.id, "sourceOffsetSeconds", event.currentTarget.value)} /></label>
                  <div class="wicked-media-options" aria-label={"Slip source window for " + clip.id}><button type="button" onClick={() => slipMediaClip(track.id, clip.id, -1)}>Slip source −1s</button><button type="button" onClick={() => slipMediaClip(track.id, clip.id, -0.1)}>−0.1s</button><button type="button" onClick={() => slipMediaClip(track.id, clip.id, 0.1)}>+0.1s</button><button type="button" onClick={() => slipMediaClip(track.id, clip.id, 1)}>+1s</button></div>
                  <label>Duration (s)<input type="number" min="0.1" step="0.1" value={clip.durationSeconds} onInput={(event) => updateMediaClip(track.id, clip.id, "durationSeconds", event.currentTarget.value)} /></label>
                  <Show when={track.kind === "audio"}>
                    <label>Gain (0–2)<input type="number" min="0" max="2" step="0.1" value={clip.gain ?? 1} onInput={(event) => updateMediaClip(track.id, clip.id, "gain", event.currentTarget.value)} /></label>
                    <label>Gain automation · time:value pairs (0–2)<input value={mediaAutomationDrafts()[clip.id + "-gain"] ?? (clip.gainKeyframes ?? []).map((point) => point.timeSeconds + ":" + point.value).join(", ")} placeholder="0:1, 2:0.5, 4:1" onInput={(event) => setMediaAutomationDrafts((drafts) => ({ ...drafts, [clip.id + "-gain"]: event.currentTarget.value }))} onBlur={(event) => updateMediaAutomation(track.id, clip.id, "gain", event.currentTarget.value)} /></label>
                    <Show when={mediaWaveformImage() && mediaWaveformSelectedClip()?.id === clip.id}>
                      <div class="wicked-media-clip-waveform">
                        <div class="wicked-media-output-heading"><strong>Waveform reference · {clip.durationSeconds}s clip</strong><span>Source offset {clip.sourceOffsetSeconds}s</span></div>
                        <img src={mediaWaveformImage()} alt={"Waveform reference for " + clip.id} />
                      </div>
                    </Show>
                  </Show>
                  <Show when={track.kind === "video"}><label>Transition in (s)<input type="number" min="0" step="0.1" value={clip.transitionInSeconds ?? 0} onInput={(event) => updateMediaClip(track.id, clip.id, "transitionInSeconds", event.currentTarget.value)} /></label><label>Opacity automation · time:value pairs (0–1)<input value={mediaAutomationDrafts()[clip.id + "-opacity"] ?? (clip.opacityKeyframes ?? []).map((point) => point.timeSeconds + ":" + point.value).join(", ")} placeholder="0:0, 1:1, 4:0.5" onInput={(event) => setMediaAutomationDrafts((drafts) => ({ ...drafts, [clip.id + "-opacity"]: event.currentTarget.value }))} onBlur={(event) => updateMediaAutomation(track.id, clip.id, "opacity", event.currentTarget.value)} /></label></Show>
                  <Show when={track.kind !== "caption"}><label>Fade in (s)<input type="number" min="0" step="0.1" value={clip.fadeInSeconds ?? 0} onInput={(event) => updateMediaClip(track.id, clip.id, "fadeInSeconds", event.currentTarget.value)} /></label><label>Fade out (s)<input type="number" min="0" step="0.1" value={clip.fadeOutSeconds ?? 0} onInput={(event) => updateMediaClip(track.id, clip.id, "fadeOutSeconds", event.currentTarget.value)} /></label></Show>
                  <label>Split at timeline time (s)<input type="number" min={clip.startSeconds + 0.01} max={clip.startSeconds + clip.durationSeconds - 0.01} step="0.1" placeholder={String(clip.startSeconds + clip.durationSeconds / 2)} value={mediaSplitPosition()[clip.id] ?? ""} onInput={(event) => setMediaSplitPosition((positions) => ({ ...positions, [clip.id]: event.currentTarget.value }))} /></label>
                  <button type="button" onClick={() => splitMediaClip(track.id, clip.id)} disabled={track.kind === "caption" || clip.durationSeconds < 0.2}>Split clip</button>
                  <button type="button" onClick={() => removeMediaClip(track.id, clip.id)}>Remove clip</button>
                  <button type="button" onClick={() => rippleDeleteMediaClip(track.id, clip.id)}>Ripple delete</button>
                </div>}</For>
              </div>}</For>
              <Show when={mediaTimelinePreview().error}><p class="wicked-media-validation" role="alert">{mediaTimelinePreview().error}</p></Show>
              <Show when={mediaTimelinePreview().timeline}><p class="wicked-media-notice">Timeline validates: {mediaTimelinePreview().timeline?.durationSeconds}s · {mediaTimelinePreview().timeline?.tracks.length} tracks. Clips are normalized by start time.</p></Show>
              <div class="wicked-media-export">
                <div class="wicked-media-output-heading"><strong>Render command preview</strong><span>FFmpeg · local export</span></div>
                <label>MP4 output path<input value={mediaRenderOutput()} onInput={(event) => setMediaRenderOutput(event.currentTarget.value)} /></label>
                <Show when={mediaRenderPreview().error}><p class="wicked-media-validation" role="alert">{mediaRenderPreview().error}</p></Show>
                <Show when={mediaRenderPreview().plan}><pre class="wicked-hub-runtime-log">{mediaRenderPreview().plan?.args.map((arg) => JSON.stringify(arg)).join(" ")}</pre><p class="wicked-media-notice">Review the source paths and output. Running this submits the shell-free argument list to Wicked Operator; host approval may be required.</p><button type="button" class="wicked-button" disabled={mediaRenderBusy()} onClick={() => void executeMediaRender()}>{mediaRenderBusy() ? "Rendering…" : "Render timeline locally"}</button></Show>
                <Show when={mediaRenderMessage()}><p class="wicked-media-notice" role="status">{mediaRenderMessage()}</p></Show>
                <Show when={mediaQualityMessage()}><p class="wicked-media-notice" role="status">{mediaQualityMessage()}</p></Show>
                <Show when={mediaRenderRecords().length > 0}>
                  <section class="wicked-media-render-history" aria-label="Recent render history">
                    <div class="wicked-media-output-heading"><strong>Recent renders</strong><span>{mediaRenderRecords().length} saved locally in Wicked Code</span></div>
                    <div class="wicked-media-options"><button type="button" disabled={mediaRenderAuditBusy()} onClick={() => void auditMediaRenderFiles()}>{mediaRenderAuditBusy() ? "Checking exports…" : "Check exported files"}</button><button type="button" onClick={() => mediaRenderHistoryStore.set({ records: [] })}>Clear render history</button></div>
                    <Show when={mediaRenderAuditMessage()}><p class="wicked-media-notice" role="status">{mediaRenderAuditMessage()}</p></Show>
                    <For each={mediaRenderRecords()}>{(record) => <article class="wicked-media-history-row">
                      <strong>{record.outputPath}</strong>
                      <span>{new Date(record.createdAt).toLocaleString()} · {record.durationSeconds}s · {record.quality === "passed" ? "Quality passed" : record.quality === "failed" ? "Quality failed" : "Not inspected"} · {record.availability === "available" ? "File available" : record.availability === "missing" ? "File missing" : "File not checked"}</span>
                      <p>{record.summary}</p>
                    </article>}</For>
                  </section>
                </Show>
              <Show when={mediaQualityCheckPreview().plan}><p class="wicked-media-notice">After rendering, inspect the output with this read-only FFprobe command:</p><pre class="wicked-hub-runtime-log">{mediaQualityCheckPreview().plan?.args.map((arg) => JSON.stringify(arg)).join(" ")}</pre></Show>
              <div class="wicked-media-waveform-tools">
                <div class="wicked-media-output-heading"><strong>Audio waveform extraction</strong><span>FFmpeg · PNG</span></div>
                <label>Audio clip<select value={mediaWaveformSelectedClip()?.id ?? ""} onChange={(event) => selectWaveformClip(event.currentTarget.value)}>
                  <For each={mediaWaveformAudioClips()}>{(clip) => <option value={clip.id}>{clip.id} · {clip.durationSeconds}s · source {clip.sourceOffsetSeconds}s</option>}</For>
                </select></label>
                <label>Waveform image output<input value={mediaWaveformOutput()} onInput={(event) => setMediaWaveformOutput(event.currentTarget.value)} /></label>
                <Show when={mediaWaveformPreview().error}><p class="wicked-media-notice">{mediaWaveformPreview().error}</p></Show>
                <Show when={mediaWaveformPreview().plan}><pre class="wicked-hub-runtime-log">{mediaWaveformPreview().plan?.args.map((arg) => JSON.stringify(arg)).join(" ")}</pre><p class="wicked-media-notice">Command preview only for the selected clip's source range. FFmpeg execution requires separate explicit approval. The resulting PNG is a visual waveform reference; no file is generated by this panel.</p></Show>
                <div class="wicked-media-options"><button type="button" onClick={() => void loadWaveformImage()}>Load generated waveform PNG</button></div>
                <Show when={mediaWaveformImageMessage()}><p class="wicked-media-notice">{mediaWaveformImageMessage()}</p></Show>
                <Show when={mediaWaveformImage()}><img class="wicked-media-waveform-image" src={mediaWaveformImage()} alt="Generated audio waveform" /></Show>
              </div>
              </div>
              <Show when={mediaTimelineMessage()}><p class="wicked-media-notice">{mediaTimelineMessage()}</p></Show>
              <Show when={mediaRecoveryMessage()}><p class="wicked-media-notice">{mediaRecoveryMessage()}</p></Show>
            </section>
            <p class="wicked-media-notice">Ready for review. Each remote generation and local render must be approved separately. Publishing is not part of this workflow.</p>
          </>}</Show>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Game editor integrations" footer="Roblox Studio MCP uses the editor's official local launcher and still requires enabling the MCP server inside Studio. Unreal MCP is an unauthenticated experimental loopback endpoint; never expose it on a network interface.">
        <div class="wicked-hub-mcp-row">
          <div>
            <strong>Roblox Studio MCP</strong>
            <p>{robloxMcpEnabled() ? "Launcher registered" : "Not registered"}</p>
          </div>
          <ctx.ui.Button variant="neutral" busy={mcpBusy() === "roblox"} disabled={!!mcpBusy()} onClick={() => void toggleRobloxMcp()}>{robloxMcpEnabled() ? "Disable" : "Enable"}</ctx.ui.Button>
        </div>
        <div class="wicked-hub-mcp-row">
          <div>
            <strong>Unreal / UEFN MCP</strong>
            <p>{unrealMcpEnabled() ? "Loopback endpoint registered" : "Not registered"}</p>
          </div>
          <label class="wicked-hub-mcp-port">
            <span>Local port</span>
            <input type="number" min="1024" max="65535" value={unrealMcpPort()} onInput={(event) => setUnrealMcpPort(event.currentTarget.value)} />
          </label>
          <ctx.ui.Button variant="neutral" busy={mcpBusy() === "unreal"} disabled={!!mcpBusy()} onClick={() => void toggleUnrealMcp()}>{unrealMcpEnabled() ? "Disable" : "Enable"}</ctx.ui.Button>
        </div>
        <Show when={mcpMessage()}><p class="wicked-hub-runtime-status">{mcpMessage()}</p></Show>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="KLIPY media library" footer="Search GIFs, stickers, memes, and clips. Your app key stays in local plugin storage and is never returned to the interface. Review KLIPY attribution and branding requirements before shipping media in your app.">
        <div class="wicked-hub-tool-filters">
          <label><span>KLIPY app key</span><input type="password" autocomplete="off" placeholder={klipyConfigured() ? "Key saved (enter to replace)" : "Paste KLIPY app key"} value={klipyAppKey()} onInput={(event) => setKlipyAppKey(event.currentTarget.value)} /></label>
          <ctx.ui.Button variant="neutral" onClick={() => void saveKlipyAppKey()}>{klipyConfigured() ? "Save / clear key" : "Save key"}</ctx.ui.Button>
          <p class="wicked-hub-runtime-status">{klipyConfigured() ? "KLIPY app key configured locally." : "Add a KLIPY app key from the KLIPY developer portal to enable search."}</p>
          <select aria-label="KLIPY media type" value={klipyKind()} onChange={(event) => setKlipyKind(event.currentTarget.value as "gifs" | "stickers" | "memes" | "clips")}><option value="gifs">GIFs</option><option value="stickers">Stickers</option><option value="memes">Memes</option><option value="clips">Clips</option></select>
          <input aria-label="Search KLIPY" placeholder="Search reactions, moods, topics…" value={klipyQuery()} onInput={(event) => setKlipyQuery(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter") void searchKlipy(); }} />
          <ctx.ui.Button variant="submit" busy={klipyBusy()} disabled={!klipyConfigured() || klipyBusy() || !klipyQuery().trim()} onClick={() => void searchKlipy()}>Search KLIPY</ctx.ui.Button>
          <label><span>Timeline reference duration (seconds)</span><input type="number" min="0.25" max="180" step="0.25" value={klipyTimelineDuration()} onInput={(event) => setKlipyTimelineDuration(event.currentTarget.value)} /></label>
        </div>
        <Show when={klipyItems().length > 0}>
          <p class="wicked-hub-runtime-status">Media search provided by <a href="https://klipy.com" target="_blank" rel="noreferrer">KLIPY</a>.</p>
          <div class="wicked-hub-tool-filters">
            <For each={klipyItems()}>{(item) => <div class="wicked-hub-runtime-status">
              <Show when={item.previewUrl}><img src={item.previewUrl} alt={item.title} loading="lazy" style={{ "max-width": "180px", "max-height": "130px", "object-fit": "contain" }} /></Show>
              <strong>{item.title}</strong>
              <ctx.ui.Button variant="neutral" onClick={() => void saveKlipyFavorite(item)}>Save favorite</ctx.ui.Button>
              <ctx.ui.Button variant="neutral" disabled={!item.mediaUrl} onClick={() => addKlipyMediaToTimeline(item)}>Add to Media Studio timeline</ctx.ui.Button>
              <Show when={item.mediaUrl}><p><a href={item.mediaUrl} target="_blank" rel="noreferrer">Open media</a></p></Show>
            </div>}</For>
          </div>
          <Show when={klipyHasMore()}><ctx.ui.Button variant="neutral" busy={klipyBusy()} disabled={klipyBusy()} onClick={() => void loadMoreKlipy()}>Load more results</ctx.ui.Button></Show>
        </Show>
        <div class="wicked-hub-tool-filters">
          <ctx.ui.Button variant="neutral" onClick={() => void loadKlipyFavorites()}>Load saved favorites</ctx.ui.Button>
          <strong>Saved locally ({klipyFavorites().length}/200)</strong>
          <For each={klipyFavorites()}>{(item) => <div class="wicked-hub-runtime-status">
            <strong>{item.title}</strong>
            <Show when={item.previewUrl}><img src={item.previewUrl} alt={item.title} loading="lazy" style={{ "max-width": "140px", "max-height": "100px", "object-fit": "contain" }} /></Show>
            <Show when={item.mediaUrl}><p><a href={item.mediaUrl} target="_blank" rel="noreferrer">Open media</a></p></Show>
            <ctx.ui.Button variant="neutral" disabled={!item.mediaUrl} onClick={() => addKlipyMediaToTimeline(item)}>Add to Media Studio timeline</ctx.ui.Button>
            <ctx.ui.Button variant="neutral" onClick={() => void removeKlipyFavorite(item.id)}>Remove favorite</ctx.ui.Button>
          </div>}</For>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Threat intelligence APIs" footer="Read-only hash reputation lookups. API keys are stored in Wicked Code's local plugin storage and are never returned to the interface. Do not upload or execute samples through this panel.">
        <div class="wicked-hub-tool-filters">
          <label><span>VirusTotal API key</span><input type="password" autocomplete="off" placeholder={virusTotalConfigured() ? "Key saved (enter to replace)" : "Paste API key"} value={virusTotalApiKey()} onInput={(event) => setVirusTotalApiKey(event.currentTarget.value)} /></label>
          <ctx.ui.Button variant="neutral" onClick={() => void saveVirusTotalApiKey()}>{virusTotalConfigured() ? "Save / clear key" : "Save key"}</ctx.ui.Button>
          <p class="wicked-hub-runtime-status">{virusTotalConfigured() ? "VirusTotal key configured locally." : "VirusTotal key not configured. MalwareBazaar lookup does not require a key."}</p>
          <label><span>MalwareBazaar Auth-Key</span><input type="password" autocomplete="off" placeholder={malwareBazaarConfigured() ? "Key saved (enter to replace)" : "Paste Auth-Key"} value={malwareBazaarApiKey()} onInput={(event) => setMalwareBazaarApiKey(event.currentTarget.value)} /></label>
          <ctx.ui.Button variant="neutral" onClick={() => void saveMalwareBazaarApiKey()}>{malwareBazaarConfigured() ? "Save / clear key" : "Save key"}</ctx.ui.Button>
          <p class="wicked-hub-runtime-status">{malwareBazaarConfigured() ? "MalwareBazaar Auth-Key configured locally." : "MalwareBazaar Auth-Key not configured."}</p>
          <select aria-label="Threat intelligence provider" value={threatIntelProvider()} onChange={(event) => setThreatIntelProvider(event.currentTarget.value as "virustotal" | "malwarebazaar")}><option value="virustotal">VirusTotal</option><option value="malwarebazaar">MalwareBazaar</option></select>
          <input aria-label="File hash" placeholder="MD5, SHA-1, or SHA-256 hash" value={threatIntelHash()} onInput={(event) => setThreatIntelHash(event.currentTarget.value)} />
          <ctx.ui.Button variant="submit" busy={threatIntelBusy()} disabled={threatIntelBusy() || !threatIntelHash().trim()} onClick={() => void runThreatIntelLookup()}>Look up hash</ctx.ui.Button>
        </div>
        <div class="wicked-hub-tool-filters">
          <input aria-label="CVE identifier" placeholder="CVE-2024-1234" value={cveId()} onInput={(event) => setCveId(event.currentTarget.value)} />
          <ctx.ui.Button variant="neutral" busy={cveBusy()} disabled={cveBusy() || !cveId().trim()} onClick={() => void runCveLookup()}>Look up CVE in NVD</ctx.ui.Button>
        </div>
        <Show when={cveResult()}>{(result) => <div class="wicked-hub-runtime-status">
          <strong>{result().cveId} · {result().severity ?? (result().found ? "Severity unavailable" : "Not found")}</strong>
          <Show when={result().score !== undefined}><p>CVSS: {result().score} · {result().vector}</p></Show>
          <p>{result().description ?? "No English description returned."}</p>
          <Show when={result().weaknesses.length > 0}><p>Weaknesses: {result().weaknesses.join(", ")}</p></Show>
          <ul>{result().references.map((url) => <li><a href={url} target="_blank" rel="noreferrer">{url}</a></li>)}</ul>
        </div>}</Show>
        <Show when={threatIntelResult()}>{(result) => <div class="wicked-hub-runtime-status">
          <strong>{result().provider}: {result().verdict ?? (result().found ? "Found" : "No match")}</strong>
          <p>{result().query} · {result().fileName ?? "Unknown filename"} · {result().fileType ?? "Unknown file type"}</p>
          <Show when={result().detections !== undefined}><p>Detections: {result().detections}/{result().totalEngines ?? "?"}</p></Show>
          <Show when={result().tags.length > 0}><p>Tags: {result().tags.join(", ")}</p></Show>
          <Show when={result().permalink}><a href={result().permalink} target="_blank" rel="noreferrer">Open VirusTotal report</a></Show>
        </div>}</Show>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Binary analysis integrations" footer="IDA Pro MCP is an optional local MCP bridge. Keep the listener bound to loopback; inspect the server’s advertised tools before use. The older SourceForge IDA-Pro-Code archive is documented separately and is not bundled.">
        <div class="wicked-hub-mcp-row">
          <div><strong>Ghidra MCP</strong><p>{ghidraMcpEnabled() ? "Loopback MCP endpoint registered" : "Not registered"}</p></div>
          <label class="wicked-hub-mcp-port"><span>Local port</span><input type="number" min="1024" max="65535" value={ghidraMcpPort()} onInput={(event) => setGhidraMcpPort(event.currentTarget.value)} /></label>
          <ctx.ui.Button variant="neutral" busy={mcpBusy() === "ghidra"} disabled={!!mcpBusy()} onClick={() => void toggleGhidraMcp()}>{ghidraMcpEnabled() ? "Disable" : "Enable"}</ctx.ui.Button>
        </div>
        <p class="wicked-hub-runtime-status">Streamable HTTP endpoint: http://127.0.0.1:{ghidraMcpPort()}/mcp · Configure Ghidra MCP bridge with Streamable HTTP on the same loopback port.</p>
        <div class="wicked-hub-mcp-row">
          <div>
            <strong>IDA Pro MCP</strong>
            <p>{idaMcpEnabled() ? "Loopback MCP endpoint registered" : "Not registered"}</p>
          </div>
          <label class="wicked-hub-mcp-port">
            <span>Local port</span>
            <input type="number" min="1024" max="65535" value={idaMcpPort()} onInput={(event) => setIdaMcpPort(event.currentTarget.value)} />
          </label>
          <label class="wicked-hub-mcp-port"><span>Endpoint</span><select value={idaMcpEndpointPath()} onChange={(event) => setIdaMcpEndpointPath(event.currentTarget.value as "/mcp" | "/sse")}><option value="/mcp">Streamable HTTP (/mcp)</option><option value="/sse">Legacy SSE (/sse)</option></select></label>
          <ctx.ui.Button variant="neutral" busy={mcpBusy() === "ida"} disabled={!!mcpBusy()} onClick={() => void toggleIdaMcp()}>{idaMcpEnabled() ? "Disable" : "Enable"}</ctx.ui.Button>
        </div>
        <p class="wicked-hub-runtime-status">Endpoint preview: http://127.0.0.1:{idaMcpPort()}{idaMcpEndpointPath()} · Requires a separately installed IDA Pro MCP server and a compatible IDA Pro installation.</p>
        <div class="wicked-hub-game-mcp-catalog">
          <details class="wicked-hub-game-mcp-card" open>
            <summary><strong>Local scanner manager</strong><span>PATH detection · scan profiles</span></summary>
            <p>Checks executable presence only; it does not launch scanners. A PATH miss may mean the tool is installed elsewhere.</p>
            <ctx.ui.Button variant="neutral" onClick={() => void refreshBinaryScannerStatus()}>Check local scanner tools</ctx.ui.Button>
            <Show when={binaryScannerStatus()}>
              <For each={binaryScannerStatus()?.scanners ?? []}>{(scanner) => <p><strong>{scanner.scanner}</strong> · {scanner.availability} · {scanner.detail}</p>}</For>
            </Show>
            <label>Scan profile
              <select value={binaryScanProfileId()} onChange={(event) => setBinaryScanProfileId(event.currentTarget.value as "quick-triage" | "deep-static" | "firmware-review")}>
                <option value="quick-triage">Quick triage</option>
                <option value="deep-static">Deep static review</option>
                <option value="firmware-review">Firmware review</option>
              </select>
            </label>
            <ctx.ui.Button variant="neutral" onClick={() => void loadBinaryScanProfile()}>Load profile</ctx.ui.Button>
            <Show when={binaryScanProfile()}>
              <p><strong>{binaryScanProfile()?.profile.name}</strong> · {binaryScanProfile()?.profile.description}</p>
              <ul><For each={binaryScanProfile()?.scanners ?? []}>{(scanner) => <li><strong>{scanner.name}</strong> · <code>{scanner.executable}</code> · {scanner.purpose}</li>}</For></ul>
              <p>Planning only. No commands are run; analyst review is required.</p>
            </Show>
          </details>
        </div>
        <div class="wicked-hub-tool-filters">
          <input aria-label="Binary file name" placeholder="Binary file name (e.g. firmware.bin)" value={binaryAuditFile()} onInput={(event) => setBinaryAuditFile(event.currentTarget.value)} />
          <input aria-label="Binary format" placeholder="Format (PE, ELF, Mach-O...)" value={binaryAuditFormat()} onInput={(event) => setBinaryAuditFormat(event.currentTarget.value)} />
          <input aria-label="Binary architecture" placeholder="Architecture (x64, ARM64...)" value={binaryAuditArchitecture()} onInput={(event) => setBinaryAuditArchitecture(event.currentTarget.value)} />
          <select aria-label="Binary audit target" value={binaryAuditTarget()} onChange={(event) => setBinaryAuditTarget(event.currentTarget.value as typeof binaryAuditTarget extends () => infer T ? T : never)}>
            <option value="unknown">Unknown target</option><option value="application">Application</option><option value="firmware">Firmware</option><option value="library">Library</option>
          </select>
          <input aria-label="Binary entry point" placeholder="Entry point (optional)" value={binaryAuditEntryPoint()} onInput={(event) => setBinaryAuditEntryPoint(event.currentTarget.value)} />
          <input aria-label="Binary imports" placeholder="Imports, comma-separated (optional)" value={binaryAuditImports()} onInput={(event) => setBinaryAuditImports(event.currentTarget.value)} />
          <ctx.ui.Button variant="neutral" busy={binaryAuditBusy()} disabled={!binaryAuditFile().trim()} onClick={() => void buildBinaryAuditPlan()}>Build audit plan</ctx.ui.Button>
        </div>
        <Show when={binaryAuditPlan()}>
          <div class="wicked-hub-game-mcp-catalog">
            <strong>{binaryAuditPlan()?.summary}</strong>
            <details class="wicked-hub-game-mcp-card">
              <summary><strong>Agent-ready audit task</strong><span>Use with connected IDA / Ghidra MCP</span></summary>
              <p>This brief directs the active coding agent to discover tools actually exposed by the connected MCP server, collect address-backed evidence, and distinguish observations from hypotheses. It does not claim an analysis has already run.</p>
              <textarea aria-label="Agent-ready binary audit task brief" rows={18} readOnly value={binaryAuditAgentBrief()} />
              <div class="wicked-hub-tool-actions"><ctx.ui.Button variant="neutral" disabled={!binaryAuditAgentBrief()} onClick={() => void navigator.clipboard?.writeText(binaryAuditAgentBrief())}>Copy agent task</ctx.ui.Button><ctx.ui.Button variant="submit" busy={binaryAuditBusy()} disabled={!binaryAuditAgentBrief() || binaryAuditBusy()} onClick={() => void queueBinaryAuditBriefForAgent()}>Queue for next agent turn</ctx.ui.Button></div>
            </details>
            <For each={binaryAuditPlan()?.tasks ?? []}>{(task) => <details class="wicked-hub-game-mcp-card"><summary><strong>{task.title}</strong><span>{task.id}</span></summary><p>{task.purpose}</p><strong>Evidence to collect</strong><ul><For each={task.evidence}>{(item) => <li>{item}</li>}</For></ul><strong>Suggested IDA MCP tools</strong><ul><For each={task.recommendedTools}>{(tool) => <li><code>{tool}</code></li>}</For></ul></details>}</For>
            <strong>Report sections</strong>
            <ol><For each={binaryAuditPlan()?.reportSections ?? []}>{(item) => <li>{item}</li>}</For></ol>
            <p>{binaryAuditPlan()?.authorizationNote}</p>
            <details class="wicked-hub-game-mcp-card">
              <summary><strong>Record findings and generate report</strong><span>JSON evidence log</span></summary>
              <p>Paste analyst-reviewed findings. Every finding must include at least one evidence reference such as an address, cross-reference, decompiler excerpt, or tool result.</p>
              <details class="wicked-hub-game-mcp-card">
                <summary><strong>Import local scanner output</strong><span>YARA-X / capa / Detect It Easy / Binwalk</span></summary>
                <p>Run the scanner locally against an authorized file, then paste its output. YARA-X, capa, and Detect It Easy use JSON; Binwalk uses its standard text table. Findings remain unconfirmed review leads; this panel does not execute scanners or binaries.</p>
                <select aria-label="Scanner output type" value={binaryScannerKind()} onChange={(event) => setBinaryScannerKind(event.currentTarget.value as "yara-x" | "capa" | "detect-it-easy" | "binwalk")}>
                  <option value="yara-x">YARA-X JSON</option>
                  <option value="capa">capa --json</option><option value="detect-it-easy">Detect It Easy -j</option><option value="binwalk">Binwalk text output</option>
                </select>
                <textarea aria-label="Scanner output" rows={8} value={binaryScannerJson()} onInput={(event) => setBinaryScannerJson(event.currentTarget.value)} placeholder={binaryScannerKind() === "binwalk" ? "Paste Binwalk DECIMAL / HEXADECIMAL / DESCRIPTION output" : "Paste scanner JSON output"} />
                <ctx.ui.Button variant="neutral" busy={binaryAuditBusy()} disabled={!binaryScannerJson().trim()} onClick={() => void importBinaryScannerResults()}>Import scanner findings</ctx.ui.Button>
              </details>
              <details class="wicked-hub-game-mcp-card">
                <summary><strong>Import agent findings</strong><span>Validate JSON · require evidence</span></summary>
                <p>Paste the findings JSON returned by the audit agent (an object with a findings array). Imported findings are assigned needs-review even if the agent labels them confirmed. Duplicate IDs are adjusted automatically.</p>
                <textarea aria-label="Agent audit result JSON" rows={8} value={binaryAuditAgentResultJson()} onInput={(event) => setBinaryAuditAgentResultJson(event.currentTarget.value)} placeholder={'{"findings":[{"id":"F-001","title":"Potential issue","severity":"high","confidence":"medium","status":"confirmed","description":"Observed behavior...","evidence":["0x401000: decompiler excerpt"]}]}'}/>
                <ctx.ui.Button variant="neutral" busy={binaryAuditBusy()} disabled={!binaryAuditAgentResultJson().trim() || binaryAuditBusy()} onClick={() => void importBinaryAuditAgentResult()}>Validate and import agent findings</ctx.ui.Button>
              </details>
              <textarea aria-label="Binary audit findings JSON" rows={10} value={binaryAuditFindingsJson()} onInput={(event) => setBinaryAuditFindingsJson(event.currentTarget.value)} />
              <p>Finding review: {binaryAuditFindingCounts().needsReview} needs review · {binaryAuditFindingCounts().confirmed} confirmed · {binaryAuditFindingCounts().falsePositive} false positives · {binaryAuditFindingCounts().total} total. Status changes update the evidence JSON; save the case to retain them.</p>
              <Show when={binaryAuditFindingsJsonError()}><p role="alert">{binaryAuditFindingsJsonError()} Correct the evidence JSON before saving or generating a report.</p></Show>
              <Show when={duplicateBinaryAuditFindingIds().length > 0}><p role="alert">Duplicate finding IDs: {duplicateBinaryAuditFindingIds().join(", ")}. Edit the evidence JSON so every finding has a unique ID before saving or generating a report.</p></Show>
              <div class="wicked-hub-tool-actions">
                <label class="wicked-hub-field">Filter findings
                  <select aria-label="Filter findings by analyst status" value={binaryAuditFindingFilter()} onChange={(event) => setBinaryAuditFindingFilter(event.currentTarget.value as "all" | "needs-review" | "confirmed" | "false-positive")}>
                    <option value="all">All findings ({parsedBinaryAuditFindings().length})</option>
                    <option value="needs-review">Needs review</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="false-positive">False positive</option>
                  </select>
                </label>
              </div>
              <div class="wicked-hub-tool-catalog">
                <For each={filteredBinaryAuditFindings()}>{(finding) => (
                  <div class="wicked-hub-tool-card">
                    <strong>{finding.id} · {finding.title}</strong>
                    <span>{finding.severity} severity · {finding.confidence} confidence{finding.address ? " · " + finding.address : ""}</span>
                    <label class="wicked-hub-field">Analyst finding status
                      <select aria-label={"Status for finding " + finding.id} value={finding.status} onChange={(event) => setBinaryAuditFindingStatus(finding.id, event.currentTarget.value as BinaryAuditFindingDraft["status"])}>
                        <option value="needs-review">Needs review</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="false-positive">False positive</option>
                      </select>
                    </label>
                    <label class="wicked-hub-field">Analyst review rationale
                      <textarea aria-label={"Review rationale for finding " + finding.id} rows={3} maxLength={2000} value={finding.reviewRationale ?? ""} onInput={(event) => setBinaryAuditFindingRationale(finding.id, event.currentTarget.value)} placeholder="Why was this finding confirmed, rejected, or left for further review?" />
                    </label>
                  </div>
                )}</For>
                <Show when={parsedBinaryAuditFindings().length > 0 && filteredBinaryAuditFindings().length === 0}><p>No findings match this status filter.</p></Show>
              </div>
              <ctx.ui.Button variant="neutral" busy={binaryAuditBusy()} disabled={!!binaryAuditFindingsJsonError() || duplicateBinaryAuditFindingIds().length > 0} onClick={() => void buildBinaryAuditReport()}>Generate report</ctx.ui.Button>
              <textarea aria-label="Binary Audit analyst notes" rows={4} value={binaryAuditCaseNotes()} onInput={(event) => setBinaryAuditCaseNotes(event.currentTarget.value)} placeholder="Analyst notes (one note per line)" />
              <div class="wicked-hub-tool-actions">
                <ctx.ui.Button variant="neutral" onClick={() => binaryAuditCaseId() && void exportBinaryAuditCase(binaryAuditCaseId())} disabled={!binaryAuditCaseId()}>Export case JSON</ctx.ui.Button>
                <ctx.ui.Button variant="neutral" onClick={() => void importBinaryAuditCase()} disabled={!binaryAuditTransfer().trim()}>Import case JSON</ctx.ui.Button>
                <ctx.ui.Button variant="neutral" onClick={() => void exportFilteredBinaryAuditArchive()} disabled={filteredBinaryAuditCases().length === 0}>Export filtered archive</ctx.ui.Button>
                <ctx.ui.Button variant="neutral" onClick={() => void importBinaryAuditArchive()} disabled={!binaryAuditTransfer().trim()}>Import archive JSON</ctx.ui.Button>
              </div>
              <textarea aria-label="Binary Audit case JSON transfer" rows={8} value={binaryAuditTransfer()} onInput={(event) => setBinaryAuditTransfer(event.currentTarget.value)} placeholder="Exported case JSON appears here; paste a versioned case export to import." />
              <div class="wicked-hub-tool-actions">
                <input aria-label="Binary Audit case name" value={binaryAuditCaseName()} onInput={(event) => setBinaryAuditCaseName(event.currentTarget.value)} placeholder="Case name (defaults to file name)" />
                <ctx.ui.Button variant="neutral" busy={binaryAuditBusy()} disabled={!binaryAuditPlan() || !!binaryAuditFindingsJsonError() || duplicateBinaryAuditFindingIds().length > 0} onClick={() => void saveCurrentBinaryAuditCase()}>{binaryAuditCaseId() ? "Update saved case" : "Save case"}</ctx.ui.Button>
                <ctx.ui.Button variant="neutral" onClick={() => void refreshBinaryAuditCases()}>Refresh saved cases</ctx.ui.Button>
              </div>
              <Show when={binaryAuditCaseId()}>
                <label class="wicked-hub-field">Case review status
                  <select aria-label="Binary Audit case review status" value={binaryAuditCaseReviewStatus()} onChange={(event) => setBinaryAuditCaseReviewStatus(event.currentTarget.value as "not-reviewed" | "in-review" | "reviewed")}>
                    <option value="not-reviewed">Not reviewed</option>
                    <option value="in-review">In review</option>
                    <option value="reviewed">Reviewed</option>
                  </select>
                </label>
              </Show>
              <Show when={binaryAuditCases().length > 0}>
                <div class="wicked-hub-tool-actions">
                  <input aria-label="Search saved Binary Audit cases" value={binaryAuditCaseSearch()} onInput={(event) => setBinaryAuditCaseSearch(event.currentTarget.value)} placeholder="Search cases, files, findings, severity..." />
                  <select aria-label="Filter Binary Audit cases by review status" value={binaryAuditCaseReviewFilter()} onChange={(event) => setBinaryAuditCaseReviewFilter(event.currentTarget.value as BinaryAuditCaseReviewFilter)}>
                    <option value="all">All review states</option>
                    <option value="not-reviewed">Not reviewed</option>
                    <option value="in-review">In review</option>
                    <option value="reviewed">Reviewed</option>
                  </select>
                  <select aria-label="Filter saved Binary Audit cases by finding disposition" value={binaryAuditCaseFindingFilter()} onChange={(event) => setBinaryAuditCaseFindingFilter(event.currentTarget.value as "all" | "needs-review" | "confirmed" | "false-positive")}>
                    <option value="all">All finding dispositions ({binaryAuditCases().length} cases)</option>
                    <option value="needs-review">Needs review ({binaryAuditCaseDispositionCounts().needsReview} cases)</option>
                    <option value="confirmed">Confirmed ({binaryAuditCaseDispositionCounts().confirmed} cases)</option>
                    <option value="false-positive">False positives ({binaryAuditCaseDispositionCounts().falsePositive} cases)</option>
                  </select>
                  <select aria-label="Sort saved Binary Audit cases" value={binaryAuditCaseSort()} onChange={(event) => setBinaryAuditCaseSort(event.currentTarget.value as "updated-desc" | "updated-asc" | "name-asc" | "findings-desc")}>
                    <option value="updated-desc">Newest updated</option>
                    <option value="updated-asc">Oldest updated</option>
                    <option value="name-asc">Name A–Z</option>
                    <option value="findings-desc">Most findings</option>
                  </select>
                </div>
                <div class="wicked-hub-tool-catalog">
                  <For each={filteredBinaryAuditCases()}>{(item) => (
                    <div class="wicked-hub-tool-card">
                      <strong>{item.name}</strong><span>{item.plan.fileName} · {item.findings.length} finding(s) · {(item.reviewStatus ?? "not-reviewed").replace("-", " ")}</span><small>{binaryAuditCaseDisposition(item.findings)}</small><small>Created {new Date(item.createdAt).toLocaleString()} · Updated {new Date(item.updatedAt).toLocaleString()}</small>
                      <div class="wicked-hub-tool-actions">
                        <ctx.ui.Button variant="neutral" onClick={() => void openBinaryAuditCase(item.id)}>Open</ctx.ui.Button>
                        <ctx.ui.Button variant="neutral" onClick={() => void deleteBinaryAuditCase(item.id)}>Delete</ctx.ui.Button>
                      </div>
                    </div>
                  )}</For>
                  <Show when={filteredBinaryAuditCases().length === 0}><p>No saved cases match these filters.</p></Show>
                </div>
              </Show>
              <Show when={binaryAuditReport()}>
                <textarea aria-label="Generated binary audit report" rows={18} readOnly value={binaryAuditReport()} />
              </Show>
            </details>
          </div>
        </Show>
        <Show when={mcpMessage()}><p class="wicked-hub-runtime-status">{mcpMessage()}</p></Show>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Game editor MCP catalog" footer="Automatic setup is currently available for Roblox Studio and Unreal/UEFN. Unity CLI and community FiveM integrations remain manual; review their setup and security notes before connecting.">
        <div class="wicked-hub-game-mcp-catalog">
          <For each={GAME_MCP_CATALOG}>{(integration) => (
            <details class="wicked-hub-game-mcp-card">
              <summary>
                <strong>{integration.name}</strong>
                <span>{integration.publisher === "official" ? "Official" : "Community"} · {integration.transport} · {integration.autoConfigure ? "Quick setup" : "Manual setup"}</span>
              </summary>
              <p>Platforms: {integration.platforms.join(", ")}</p>
              <p>Capabilities: {integration.capabilities.join(" · ")}</p>
              <strong>Setup</strong>
              <ol><For each={integration.setup}>{(step) => <li>{step}</li>}</For></ol>
              <strong>Security</strong>
              <ul><For each={integration.security}>{(note) => <li>{note}</li>}</For></ul>
            </details>
          )}</For>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Developer tools and integrations" footer="Detection checks executable names on PATH only. It does not execute tools, install software, or prove version/runtime compatibility. Libraries and GUI applications require manual verification. Network diagnostics and OSINT tools must be used only passively or against systems you own or are authorized to assess.">
        <div class="wicked-hub-tool-actions">
          <ctx.ui.Button variant="neutral" busy={toolScanBusy()} onClick={() => void refreshDeveloperTools()}>Scan installed tools</ctx.ui.Button>
          <Show when={toolScanMessage()}><span>{toolScanMessage()}</span></Show>
        </div>
        <div class="wicked-hub-tool-filters">
          <input aria-label="Search developer tools" placeholder="Search tools, commands, or skills..." value={toolQuery()} onInput={(event) => setToolQuery(event.currentTarget.value)} />
          <select aria-label="Filter tools by category" value={toolCategory()} onChange={(event) => setToolCategory(event.currentTarget.value)}>
            <option value="all">All tools and categories</option>
            <option value="cli">CLI tools only</option>
            <For each={[...new Set(DEVELOPER_TOOL_CATALOG.map((tool) => tool.category))]}>{(category) => <option value={category}>{category}</option>}</For>
          </select>
          <span>{visibleDeveloperTools().length} of {DEVELOPER_TOOL_CATALOG.length} tools</span>
        </div>
        <div class="wicked-hub-tool-catalog">
          <For each={visibleDeveloperTools()}>{(tool) => {
            const status = () => toolStatus(tool.id);
            return (
              <details class="wicked-hub-tool-card">
                <summary>
                  <strong>{tool.name}</strong>
                  <span>{tool.kind.toUpperCase()} · {tool.category} · {status()?.status ?? "not scanned"}</span>
                </summary>
                <p>{tool.purpose}</p>
                <p><strong>Command:</strong> {tool.command ?? "Library / application / workflow"}</p>
                <p><strong>Detection:</strong> {status()?.note ?? "Run a scan to check PATH."}</p>
                <p><strong>Usage:</strong> {tool.safeUse}</p>
                <p><strong>Setup:</strong> {tool.installHint}</p>
                <ctx.ui.Button variant="neutral" busy={toolPlanBusy() === tool.id} disabled={!!toolPlanBusy()} onClick={() => void loadToolSetupPlan(tool.id)}>View platform setup plan</ctx.ui.Button>
                <Show when={toolSetupPlans()[tool.id]}>{(plan) => (
                  <div class="wicked-hub-tool-plan">
                    <strong>{plan().platform} · {plan().status === "supported" ? "Reviewable setup" : "Manual setup"}</strong>
                    <p>{plan().summary}</p>
                    <For each={plan().commands}>{(command) => (
                      <div class="wicked-hub-tool-command">
                        <span>{command.phase === "inspect" ? "Inspect first" : "Installation command"} · {command.purpose}</span>
                        <code>{formatSetupCommand(command)}</code>
                      </div>
                    )}</For>
                    <p>Commands are suggestions only. Wicked Code has not executed them. Review the target, then run any installation command through the approved Operator workflow.</p>
                  </div>
                )}</Show>
              </details>
            );
          }}</For>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Custom specialist agents" footer="Profiles are saved locally by the server plugin. When an active OpenCode agent ID matches a profile name, its instructions and optional temperature are applied. A requested model is selected only when it is enabled in the active provider and the profile mode matches the primary/subagent run; cross-provider switching is not supported. Custom profile permission settings are preferences only and never block tool calls; native OpenCode permissions and approvals remain in control. Max-iteration limits are stored but not enforced.">
        <div class="wicked-hub-role">
          <div class="wicked-hub-role-heading"><strong>{customAgentEditing() ? "Edit specialist" : "Create specialist"}</strong><span>{customAgents().length} / 100 saved</span></div>
          <label><span>Agent ID (lowercase)</span><input value={customAgentName()} onInput={(event) => setCustomAgentName(event.currentTarget.value)} placeholder="security-reviewer" maxLength={48} /></label>
          <label><span>Description</span><input value={customAgentDescription()} onInput={(event) => setCustomAgentDescription(event.currentTarget.value)} placeholder="Reviews application security and code quality" maxLength={500} /></label>
          <label><span>Availability</span><select value={customAgentMode()} onChange={(event) => setCustomAgentMode(event.currentTarget.value as CustomAgentProfile["mode"])}><option value="subagent">Subagent</option><option value="primary">Primary</option><option value="all">Primary and subagent</option></select></label>
          <label><span>Maximum iterations (1–100)</span><input type="number" min="1" max="100" value={customAgentMaxIterations()} onInput={(event) => setCustomAgentMaxIterations(event.currentTarget.value)} /></label>
          <label><span>Model provider (optional)</span><input value={customAgentModelProvider()} onInput={(event) => setCustomAgentModelProvider(event.currentTarget.value)} placeholder="ollama" maxLength={64} /></label>
          <label><span>Model ID (optional)</span><input value={customAgentModelId()} onInput={(event) => setCustomAgentModelId(event.currentTarget.value)} placeholder="qwen2.5-coder:14b" maxLength={256} /></label>
          <label><span>Temperature (optional, 0–2)</span><input type="number" min="0" max="2" step="0.1" value={customAgentTemperature()} onInput={(event) => setCustomAgentTemperature(event.currentTarget.value)} /></label>
          <label><span>Specialist instructions</span><textarea rows="5" value={customAgentPrompt()} onInput={(event) => setCustomAgentPrompt(event.currentTarget.value)} placeholder="Describe the specialist's responsibilities and working approach..." maxLength={12000} /></label>
          <label><span>Tool permission preferences (JSON)</span><textarea rows="4" value={customAgentPermissions()} onInput={(event) => setCustomAgentPermissions(event.currentTarget.value)} /></label>
          <div class="wicked-hub-tool-actions">
            <ctx.ui.Button variant="submit" busy={customAgentBusy()} disabled={customAgentBusy()} onClick={() => void saveCustomAgent()}>{customAgentEditing() ? "Save changes" : "Create agent"}</ctx.ui.Button>
            <ctx.ui.Button variant="ghost" disabled={customAgentBusy()} onClick={resetCustomAgentEditor}>Clear editor</ctx.ui.Button>
            <ctx.ui.Button variant="ghost" disabled={customAgentBusy()} onClick={() => void syncCustomAgents()}>Refresh</ctx.ui.Button>
          </div>
          <Show when={customAgentMessage()}><p class="wicked-hub-runtime-status">{customAgentMessage()}</p></Show>
        </div>
        <div class="wicked-hub-tool-catalog">
          <For each={customAgents()}>{(agent) => (
            <article class="wicked-hub-tool-card">
              <div class="wicked-hub-role-heading"><strong>{agent.name}</strong><span>{agent.disabled ? "Disabled" : agent.mode}</span></div>
              <p>{agent.description}</p>
              <p>{agent.maxIterations} max iterations · {Object.keys(agent.permissions).length} permission rules</p>
              <div class="wicked-hub-tool-actions">
                <ctx.ui.Button variant="neutral" disabled={customAgentBusy()} onClick={() => editCustomAgent(agent)}>Edit</ctx.ui.Button>
                <ctx.ui.Button variant="ghost" disabled={customAgentBusy()} onClick={() => void toggleCustomAgentDisabled(agent)}>{agent.disabled ? "Enable" : "Disable"}</ctx.ui.Button>
                <ctx.ui.Button variant="ghost" disabled={customAgentBusy()} onClick={() => void removeCustomAgent(agent)}>Remove</ctx.ui.Button>
              </div>
            </article>
          )}</For>
        </div>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title="Agent model assignments" footer="Assignments are persisted by the server plugin. OpenCode's current model-resolve hook only switches within the active provider, so cross-provider assignments are saved but will not route yet. Capability support is not inferred, and tool permissions remain unchanged.">
        <For each={ROLES}>
          {(role) => {
            const assignment = () => saved.value?.[role.id] as Assignment | undefined;
            return (
              <div class="wicked-hub-role">
                <div class="wicked-hub-role-heading"><strong>{role.title}</strong><span>{assignment() ? "Configured" : "Unassigned"}</span></div>
                <p>{role.description}</p>
                <p class="wicked-hub-agent-id">OpenCode agent ID: {role.agentId}</p>
                <label>
                  <span>Primary model</span>
                  <select value={key(assignment()?.primary)} onChange={(event) => save(role.id, "primary", event.currentTarget.value)}>
                    <option value="">Not assigned</option>
                    <For each={models()}>{(item) => <option value={key(item)}>{item.provider} / {item.modelId}</option>}</For>
                  </select>
                </label>
                <label>
                  <span>Fallback model</span>
                  <select disabled={!assignment()?.primary} value={key(assignment()?.fallback)} onChange={(event) => save(role.id, "fallback", event.currentTarget.value)}>
                    <option value="">No fallback</option>
                    <For each={models()}>{(item) => <option value={key(item)}>{item.provider} / {item.modelId}</option>}</For>
                  </select>
                </label>
              </div>
            );
          }}
        </For>
      </ctx.ui.SettingsSection>
    </ctx.ui.SettingsLayout>
    </div>
  );
}

