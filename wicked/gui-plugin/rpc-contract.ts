import type { Rpc } from "@opencode/schema/rpc";

const ModelReference = {
  type: "object",
  additionalProperties: false,
  properties: {
    provider: { type: "string", minLength: 1, maxLength: 128 },
    modelId: { type: "string", minLength: 1, maxLength: 256 },
    baseUrl: { type: "string", minLength: 1, maxLength: 2048 },
  },
  required: ["provider", "modelId"],
} as const;

const Assignment = {
  type: "object",
  additionalProperties: false,
  properties: {
    primary: ModelReference,
    fallback: ModelReference,
    temperature: { type: "number", minimum: 0, maximum: 2 },
    maxOutputTokens: { type: "integer", minimum: 1 },
  },
  required: ["primary"],
} as const;

const Assignments = {
  type: "object",
  additionalProperties: false,
  properties: {
    orchestrator: Assignment,
    planner: Assignment,
    coder: Assignment,
    reviewer: Assignment,
    debugger: Assignment,
    researcher: Assignment,
    tester: Assignment,
    documentation: Assignment,
    "game-developer": Assignment,
    "roblox-luau": Assignment,
    fivem: Assignment,
    "game-security": Assignment,
  },
} as const;

const LlamaCppProviderInput = {
  type: "object",
  additionalProperties: false,
  properties: {
    port: { type: "integer", minimum: 1024, maximum: 65535 },
    modelId: { type: "string", minLength: 1, maxLength: 256 },
    contextLength: { type: "integer", minimum: 512, maximum: 32768 },
  },
  required: ["port", "modelId", "contextLength"],
} as const;

const LlamaCppProviderResult = {
  type: "object",
  additionalProperties: false,
  properties: {
    providerId: { type: "string" },
    modelId: { type: "string" },
    toolsSupported: { type: "boolean" },
  },
  required: ["providerId", "modelId", "toolsSupported"],
} as const;

const RuntimeModel = {
  type: "object",
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    runtime: { type: "string", enum: ["ollama", "lmstudio", "llamacpp", "vllm", "jan", "koboldcpp", "localai"] },
    displayName: { type: "string" },
    sizeBytes: { type: "number", minimum: 0 },
    quantization: { type: "string" },
    contextLength: { type: "number", minimum: 0 },
    loaded: { type: "boolean" },
    capabilities: { type: "array", items: { type: "string" } },
  },
  required: ["id", "runtime", "displayName", "loaded", "capabilities"],
} as const;

const Runtime = {
  type: "object",
  additionalProperties: false,
  properties: {
    runtime: { type: "string", enum: ["ollama", "lmstudio", "llamacpp", "vllm", "jan", "koboldcpp", "localai"] },
    available: { type: "boolean" },
    error: { type: "string" },
    models: { type: "array", items: RuntimeModel },
  },
  required: ["runtime", "available", "models"],
} as const;

const LocalRuntimes = {
  type: "object",
  additionalProperties: false,
  properties: { runtimes: { type: "array", items: Runtime } },
  required: ["runtimes"],
} as const;

const OllamaProgress = {
  type: "object",
  additionalProperties: false,
  properties: {
    status: { type: "string" },
    digest: { type: "string" },
    total: { type: "number", minimum: 0 },
    completed: { type: "number", minimum: 0 },
    progress: { anyOf: [{ type: "number", minimum: 0, maximum: 100 }, { type: "null" }] },
  },
  required: ["status", "progress"],
} as const;

const OllamaPull = {
  type: "object",
  additionalProperties: false,
  properties: { model: { type: "string", minLength: 1, maxLength: 256 } },
  required: ["model"],
} as const;

const OllamaPullResult = {
  type: "object",
  additionalProperties: false,
  properties: {
    model: { type: "string" },
    digest: { type: "string" },
    totalBytes: { type: "number", minimum: 0 },
  },
  required: ["model"],
} as const;

const GameModelCandidate = {
  type: "object",
  additionalProperties: false,
  properties: {
    domain: { type: "string", enum: ["roblox-luau", "fivem", "general-abliterated"] },
    repository: { type: "string" },
    baseModel: { type: "string" },
    license: { type: "string" },
    licenseStatus: { type: "string", enum: ["declared", "conflicting", "other"] },
    quantizations: { type: "array", items: { type: "object", additionalProperties: false, properties: { name: { type: "string" }, approximateSizeGB: { type: "number" } }, required: ["name"] } },
    hardwareFit12GBVRAM: { type: "string", enum: ["reasonable-candidate", "oversized", "unverified"] },
    notes: { type: "array", items: { type: "string" } },
    modelCardUrl: { type: "string" },
  },
  required: ["domain", "repository", "baseModel", "license", "licenseStatus", "quantizations", "hardwareFit12GBVRAM", "notes", "modelCardUrl"],
} as const;

const ModelSearch = {
  type: "object",
  additionalProperties: false,
  properties: {
    query: { type: "string", minLength: 1, maxLength: 128 },
    limit: { type: "integer", minimum: 1, maximum: 25 },
  },
  required: ["query"],
} as const;

const ModelCandidate = {
  type: "object",
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    downloads: { type: "number" },
    likes: { type: "number" },
    pipelineTag: { type: "string" },
    license: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    lastModified: { type: "string" },
    modelCardUrl: { type: "string" },
    gated: { type: "boolean" },
  },
  required: ["id", "downloads", "likes", "tags", "modelCardUrl", "gated"],
} as const;

const ModelSearchResult = {
  type: "object",
  additionalProperties: false,
  properties: { candidates: { type: "array", items: ModelCandidate } },
  required: ["candidates"],
} as const;

const HuggingFaceArtifactCandidate = {
  type: "object",
  additionalProperties: false,
  properties: {
    repository: { type: "string" },
    revision: { type: "string" },
    filename: { type: "string" },
    sizeBytes: { type: "integer", minimum: 1 },
    sha256: { type: "string", pattern: "^[a-f0-9]{64}$" },
    license: { type: "string" },
  },
  required: ["repository", "revision", "filename", "sizeBytes", "sha256"],
} as const;

const HuggingFaceArtifactList = {
  type: "object",
  additionalProperties: false,
  properties: { repository: { type: "string", minLength: 3, maxLength: 192 } },
  required: ["repository"],
} as const;

const HuggingFaceArtifactListResult = {
  type: "object",
  additionalProperties: false,
  properties: { candidates: { type: "array", items: HuggingFaceArtifactCandidate } },
  required: ["candidates"],
} as const;

const HuggingFaceArtifactDownload = {
  type: "object",
  additionalProperties: false,
  properties: {
    repository: { type: "string", minLength: 3, maxLength: 192 },
    filename: { type: "string", minLength: 1, maxLength: 512 },
    revision: { type: "string", pattern: "^[a-f0-9]{40}$" },
    sha256: { type: "string", pattern: "^[a-f0-9]{64}$" },
    sizeBytes: { type: "integer", minimum: 1 },
  },
  required: ["repository", "filename", "revision", "sha256", "sizeBytes"],
} as const;

const HuggingFaceArtifactDownloadResult = {
  type: "object",
  additionalProperties: false,
  properties: {
    jobId: { type: "string" },
    modelId: { type: "string" },
    filename: { type: "string" },
    bytesReceived: { type: "integer", minimum: 1 },
    sha256: { type: "string", pattern: "^[a-f0-9]{64}$" },
    path: { type: "string" },
  },
  required: ["jobId", "modelId", "filename", "bytesReceived", "sha256", "path"],
} as const;

const ModelDownloadProgress = {
  type: "object",
  additionalProperties: false,
  properties: {
    jobId: { type: "string" },
    modelId: { type: "string" },
    status: { type: "string", enum: ["downloading", "verifying", "installed", "failed", "cancelled"] },
    bytesReceived: { type: "integer", minimum: 0 },
    expectedBytes: { type: "integer", minimum: 1 },
    progress: { anyOf: [{ type: "number", minimum: 0, maximum: 100 }, { type: "null" }] },
  },
  required: ["jobId", "modelId", "status", "bytesReceived", "progress"],
} as const;

const RobloxMcpToggle = {
  type: "object",
  additionalProperties: false,
  properties: { enabled: { type: "boolean" } },
  required: ["enabled"],
} as const;

const RobloxMcpResult = {
  type: "object",
  additionalProperties: false,
  properties: {
    enabled: { type: "boolean" },
    message: { type: "string" },
  },
  required: ["enabled", "message"],
} as const;

const IdaProMcpToggle = {
  type: "object",
  additionalProperties: false,
  properties: {
    enabled: { type: "boolean" },
    port: { type: "integer", minimum: 1024, maximum: 65535 },
    endpointPath: { type: "string", enum: ["/mcp", "/sse"] },
  },
  required: ["enabled", "port"],
} as const;

const IdaProMcpResult = {
  type: "object",
  additionalProperties: false,
  properties: { enabled: { type: "boolean" }, port: { type: "integer" }, endpointPath: { type: "string", enum: ["/mcp", "/sse"] }, message: { type: "string" } },
  required: ["enabled", "port", "endpointPath", "message"],
} as const;

const UnrealMcpToggle = {
  type: "object",
  additionalProperties: false,
  properties: {
    enabled: { type: "boolean" },
    port: { type: "integer", minimum: 1024, maximum: 65535 },
  },
  required: ["enabled", "port"],
} as const;

const GitHubMcpToggle = {
  type: "object",
  additionalProperties: false,
  properties: { enabled: { type: "boolean" } },
  required: ["enabled"],
} as const;

const GitHubMcpResult = {
  type: "object",
  additionalProperties: false,
  properties: { enabled: { type: "boolean" }, message: { type: "string" }, serverUrl: { type: "string" } },
  required: ["enabled", "serverUrl"],
} as const;

const ElevenLabsMcpToggle = {
  type: "object",
  additionalProperties: false,
  properties: { enabled: { type: "boolean" } },
  required: ["enabled"],
} as const;

const ElevenLabsMcpResult = {
  type: "object",
  additionalProperties: false,
  properties: { enabled: { type: "boolean" }, message: { type: "string" }, serverUrl: { type: "string" } },
  required: ["enabled", "message", "serverUrl"],
} as const;

const UnrealMcpResult = {
  type: "object",
  additionalProperties: false,
  properties: {
    enabled: { type: "boolean" },
    port: { type: "integer", minimum: 1024, maximum: 65535 },
    message: { type: "string" },
  },
  required: ["enabled", "port", "message"],
} as const;

const DeveloperToolDetectionResult = {
  type: "object",
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    category: { type: "string" },
    status: { type: "string", enum: ["available", "missing", "manual"] },
    detectedCommand: { type: "string" },
    note: { type: "string" },
  },
  required: ["id", "name", "category", "status", "note"],
} as const;

const DeveloperToolSetupPlan = {
  type: "object",
  additionalProperties: false,
  properties: {
    toolId: { type: "string" },
    toolName: { type: "string" },
    platform: { type: "string", enum: ["win32", "darwin", "linux", "unknown"] },
    status: { type: "string", enum: ["supported", "manual"] },
    summary: { type: "string" },
    commands: { type: "array", items: { type: "object", additionalProperties: false, properties: { executable: { type: "string" }, args: { type: "array", items: { type: "string" } }, purpose: { type: "string" }, phase: { type: "string", enum: ["inspect", "install"] } }, required: ["executable", "args", "purpose", "phase"] } },
    approvalRequired: { type: "boolean" },
  },
  required: ["toolId", "toolName", "platform", "status", "summary", "commands", "approvalRequired"],
} as const;

const OperatorPolicyMode = {
  type: "object",
  additionalProperties: false,
  properties: { mode: { type: "string", enum: ["guarded", "flexible"] } },
  required: ["mode"],
} as const;

const OperatorPolicyModeResult = {
  type: "object",
  additionalProperties: false,
  properties: { mode: { type: "string", enum: ["guarded", "flexible"] }, saved: { type: "boolean" } },
  required: ["mode"],
} as const;

const OperatorAutonomy = {
  type: "object",
  additionalProperties: false,
  properties: { level: { type: "string", enum: ["paranoid", "cautious", "balanced", "autonomous"] } },
  required: ["level"],
} as const;

const OperatorAutonomyResult = {
  type: "object",
  additionalProperties: false,
  properties: { level: { type: "string", enum: ["paranoid", "cautious", "balanced", "autonomous"] }, saved: { type: "boolean" } },
  required: ["level"],
} as const;

const Document = {
  type: "object",
  additionalProperties: false,
  properties: { assignments: Assignments },
  required: ["assignments"],
} as const;

/** Server-owned persistence bridge shared by the GUI and server plugin halves. */
export const AgentRouterRpc = {
  id: "wicked.agent-router",
  methods: {
    getOperatorPolicyMode: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: OperatorPolicyModeResult,
    },
    setOperatorPolicyMode: {
      input: OperatorPolicyMode,
      output: { type: "object", additionalProperties: false, properties: { saved: { type: "boolean" }, mode: { type: "string", enum: ["guarded", "flexible"] } }, required: ["saved", "mode"] },
    },
    getOperatorAutonomy: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: OperatorAutonomyResult,
    },
    setOperatorAutonomy: {
      input: OperatorAutonomy,
      output: { type: "object", additionalProperties: false, properties: { saved: { type: "boolean" }, level: { type: "string", enum: ["paranoid", "cautious", "balanced", "autonomous"] } }, required: ["saved", "level"] },
    },
    getAssignments: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: Document,
    },
    getProviderHealth: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: {
        available: { type: "boolean" },
        providers: { type: "array", maxItems: 128, items: { type: "object", additionalProperties: false, properties: {
          provider: { type: "string" }, available: { type: "boolean" },
          consecutiveFailures: { type: "integer", minimum: 0 }, cooldownUntil: { type: "number", minimum: 0 },
          lastFailureKind: { type: "string", enum: ["http", "network", "timeout", "unknown"] },
          lastStatus: { type: "integer", minimum: 100, maximum: 599 },
          lastFailureAt: { type: "number", minimum: 0 },
          lastSuccessAt: { type: "number", minimum: 0 },
        }, required: ["provider", "available", "consecutiveFailures", "cooldownUntil"] } },
      }, required: ["available", "providers"] },
    },
    listSkills: {
      input: { type: "object", additionalProperties: false, properties: { scope: { type: "string", enum: ["builtin", "user", "project"] }, query: { type: "string", maxLength: 256 } } },
      output: { type: "object", additionalProperties: false, properties: { skills: { type: "array", maxItems: 500, items: { type: "object", additionalProperties: true } } }, required: ["skills"] },
    },
    inspectGitHubRepository: {
      input: { type: "object", additionalProperties: false, properties: { repository: { type: "string", minLength: 3, maxLength: 201 } }, required: ["repository"] },
      output: { type: "object", additionalProperties: false, properties: {
        summary: { type: "object", additionalProperties: true },
        branches: { type: "array", maxItems: 20, items: { type: "object", additionalProperties: true } },
        commits: { type: "array", maxItems: 10, items: { type: "object", additionalProperties: true } },
        readOnly: { type: "boolean" },
      }, required: ["summary", "branches", "commits", "readOnly"] },
    },
    listGitHubWorkflows: {
      input: { type: "object", additionalProperties: false, properties: { repository: { type: "string", minLength: 3, maxLength: 201 } }, required: ["repository"] },
      output: { type: "object", additionalProperties: false, properties: { repository: { type: "string" }, workflows: { type: "array", maxItems: 100, items: { type: "object", additionalProperties: false, properties: { id: { type: "integer" }, name: { type: "string" }, path: { type: "string" }, state: { type: "string" }, url: { type: "string" } }, required: ["id", "name", "path", "state", "url"] } } }, required: ["repository", "workflows"] },
    },
    listGitHubWorkflowRuns: {
      input: { type: "object", additionalProperties: false, properties: { repository: { type: "string", minLength: 3, maxLength: 201 }, perPage: { type: "integer", minimum: 1, maximum: 50 }, page: { type: "integer", minimum: 1, maximum: 100 }, branch: { type: "string", maxLength: 200 } }, required: ["repository"] },
      output: { type: "object", additionalProperties: false, properties: { repository: { type: "string" }, totalCount: { type: "integer" }, runs: { type: "array", maxItems: 50, items: { type: "object", additionalProperties: true } } }, required: ["repository", "totalCount", "runs"] },
    },
    listGitHubWorkflowJobs: {
      input: { type: "object", additionalProperties: false, properties: { repository: { type: "string", minLength: 3, maxLength: 201 }, runId: { type: "integer", minimum: 1 } }, required: ["repository", "runId"] },
      output: { type: "object", additionalProperties: false, properties: { repository: { type: "string" }, runId: { type: "integer" }, jobs: { type: "array", maxItems: 100, items: { type: "object", additionalProperties: true } } }, required: ["repository", "runId", "jobs"] },
    },
    searchSkillMarketplace: {
      input: { type: "object", additionalProperties: false, properties: { query: { type: "string", minLength: 1, maxLength: 128 }, limit: { type: "integer", minimum: 1, maximum: 25 } }, required: ["query"] },
      output: { type: "object", additionalProperties: false, properties: { repositories: { type: "array", maxItems: 25, items: { type: "object", additionalProperties: true } } }, required: ["repositories"] },
    },
    listMarketplaceSkills: {
      input: { type: "object", additionalProperties: false, properties: { repository: { type: "string", minLength: 3, maxLength: 201 } }, required: ["repository"] },
      output: { type: "object", additionalProperties: false, properties: { repository: { type: "object", additionalProperties: true }, revision: { type: "string", pattern: "^[a-f0-9]{40}$" }, skills: { type: "array", maxItems: 200, items: { type: "object", additionalProperties: true } } }, required: ["repository", "revision", "skills"] },
    },
    listMarketplaceSkillHistory: {
      input: { type: "object", additionalProperties: false, properties: { repository: { type: "string", minLength: 3, maxLength: 201 }, path: { type: "string", minLength: 1, maxLength: 512 }, limit: { type: "integer", minimum: 1, maximum: 20 } }, required: ["repository", "path"] },
      output: { type: "object", additionalProperties: false, properties: { revisions: { type: "array", maxItems: 20, items: { type: "object", additionalProperties: false, properties: { revision: { type: "string", pattern: "^[a-f0-9]{40}$" }, date: { type: "string" }, message: { type: "string", maxLength: 500 }, url: { type: "string" } }, required: ["revision", "date", "message", "url"] } } }, required: ["revisions"] },
    },
    inspectMarketplaceSkill: {
      input: { type: "object", additionalProperties: false, properties: { repository: { type: "string", minLength: 3, maxLength: 201 }, path: { type: "string", minLength: 1, maxLength: 512 } }, required: ["repository", "path"] },
      output: { type: "object", additionalProperties: false, properties: { repository: { type: "object", additionalProperties: true }, path: { type: "string" }, revision: { type: "string", pattern: "^[a-f0-9]{40}$" }, license: { type: "string" }, licenseUrl: { type: ["string", "null"] }, content: { type: "string", maxLength: 64000 }, contentSha: { type: "string" }, warning: { type: "string" } }, required: ["repository", "path", "revision", "license", "content", "warning"] },
    },
    installMarketplaceSkill: {
      input: { type: "object", additionalProperties: false, properties: { repository: { type: "string", minLength: 3, maxLength: 201 }, path: { type: "string", minLength: 1, maxLength: 512 }, revision: { type: "string", pattern: "^[a-f0-9]{40}$" }, scope: { type: "string", enum: ["user", "project"] } }, required: ["repository", "path", "revision", "scope"] },
      output: { type: "object", additionalProperties: false, properties: { saved: { type: "boolean" }, skill: { type: "object", additionalProperties: true } }, required: ["saved", "skill"] },
    },
    resolveSkill: {
      input: { type: "object", additionalProperties: false, properties: { id: { type: "string", minLength: 1, maxLength: 64 } }, required: ["id"] },
      output: { type: "object", additionalProperties: false, properties: { skill: { anyOf: [{ type: "object", additionalProperties: true }, { type: "null" }] } }, required: ["skill"] },
    },
    importSkillMarkdown: {
      input: { type: "object", additionalProperties: false, properties: { markdown: { type: "string", minLength: 1, maxLength: 64000 }, scope: { type: "string", enum: ["user", "project"] }, sourcePath: { type: "string", minLength: 1, maxLength: 1024 } }, required: ["markdown", "scope", "sourcePath"] },
      output: { type: "object", additionalProperties: false, properties: { saved: { type: "boolean" }, skill: { type: "object", additionalProperties: true } }, required: ["saved", "skill"] },
    },
    discoverProjectSkills: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: {
        discovered: { type: "integer", minimum: 0 }, imported: { type: "integer", minimum: 0 }, scannedFiles: { type: "integer", minimum: 0 },
        issues: { type: "array", maxItems: 100, items: { type: "object", additionalProperties: false, properties: {
          directory: { type: "string", maxLength: 2048 }, path: { type: "string", maxLength: 1024 }, reason: { type: "string", maxLength: 1000 },
        }, required: ["directory", "reason"] } },
      }, required: ["discovered", "imported", "scannedFiles", "issues"] },
    },
    getActiveSkills: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { ids: { type: "array", maxItems: 8, items: { type: "string", minLength: 1, maxLength: 64 } } }, required: ["ids"] },
    },
    setActiveSkills: {
      input: { type: "object", additionalProperties: false, properties: { ids: { type: "array", maxItems: 8, uniqueItems: true, items: { type: "string", minLength: 1, maxLength: 64, pattern: "^[a-z0-9][a-z0-9-]{0,63}$" } } }, required: ["ids"] },
      output: { type: "object", additionalProperties: false, properties: { ids: { type: "array", maxItems: 8, items: { type: "string", minLength: 1, maxLength: 64 } } }, required: ["ids"] },
    },
    removeSkill: {
      input: { type: "object", additionalProperties: false, properties: { scope: { type: "string", enum: ["user", "project"] }, id: { type: "string", minLength: 1, maxLength: 64 } }, required: ["scope", "id"] },
      output: { type: "object", additionalProperties: false, properties: { removed: { type: "boolean" } }, required: ["removed"] },
    },
    listCustomAgents: {
      input: { type: "object", additionalProperties: false, properties: {
        mode: { type: "string", enum: ["primary", "subagent", "all"] },
        includeDisabled: { type: "boolean" },
      } },
      output: { type: "object", additionalProperties: false, properties: {
        agents: { type: "array", items: { type: "object", additionalProperties: true } },
      }, required: ["agents"] },
    },
    saveCustomAgent: {
      input: { type: "object", additionalProperties: false, properties: {
        profile: { type: "object", additionalProperties: true },
      }, required: ["profile"] },
      output: { type: "object", additionalProperties: false, properties: {
        saved: { type: "boolean" }, profile: { type: "object", additionalProperties: true },
      }, required: ["saved", "profile"] },
    },
    removeCustomAgent: {
      input: { type: "object", additionalProperties: false, properties: {
        name: { type: "string", minLength: 1, maxLength: 48 },
      }, required: ["name"] },
      output: { type: "object", additionalProperties: false, properties: { removed: { type: "boolean" } }, required: ["removed"] },
    },
    listMediaTimelineProjects: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { projects: { type: "array", items: { type: "object", additionalProperties: true } }, recovery: { type: ["object", "null"], additionalProperties: true } }, required: ["projects", "recovery"] },
    },
    listMediaTimelineTemplates: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { templates: { type: "array", items: { type: "object", additionalProperties: true } } }, required: ["templates"] },
    },
    exportMediaTimelineTemplate: {
      input: { type: "object", additionalProperties: false, properties: { id: { type: "string", minLength: 1, maxLength: 64 } }, required: ["id"] },
      output: { type: "object", additionalProperties: false, properties: { json: { type: "string", maxLength: 65536 } }, required: ["json"] },
    },
    importMediaTimelineTemplate: {
      input: { type: "object", additionalProperties: false, properties: { source: { type: "string", minLength: 1, maxLength: 65536 } }, required: ["source"] },
      output: { type: "object", additionalProperties: false, properties: { imported: { type: "boolean" }, template: { type: "object", additionalProperties: true } }, required: ["imported", "template"] },
    },
    saveMediaTimelineTemplate: {
      input: { type: "object", additionalProperties: false, properties: {
        id: { type: "string", minLength: 1, maxLength: 64 },
        name: { type: "string", minLength: 1, maxLength: 80 },
        durationSeconds: { type: "number", minimum: 1, maximum: 180 },
        tracks: { type: "array", minItems: 1, maxItems: 16, items: { type: "object", additionalProperties: true } },
      }, required: ["name", "durationSeconds", "tracks"] },
      output: { type: "object", additionalProperties: false, properties: { saved: { type: "boolean" }, template: { type: "object", additionalProperties: true } }, required: ["saved", "template"] },
    },
    duplicateMediaTimelineTemplate: {
      input: { type: "object", additionalProperties: false, properties: {
        id: { type: "string", minLength: 1, maxLength: 64 },
        name: { type: "string", minLength: 1, maxLength: 80 },
      }, required: ["id"] },
      output: { type: "object", additionalProperties: false, properties: { duplicated: { type: "boolean" }, template: { type: "object", additionalProperties: true } }, required: ["duplicated", "template"] },
    },
    removeMediaTimelineTemplate: {
      input: { type: "object", additionalProperties: false, properties: { id: { type: "string", minLength: 1, maxLength: 64 } }, required: ["id"] },
      output: { type: "object", additionalProperties: false, properties: { removed: { type: "boolean" } }, required: ["removed"] },
    },
    duplicateMediaTimelineProject: {
      input: { type: "object", additionalProperties: false, properties: {
        id: { type: "string", minLength: 1, maxLength: 64 },
        name: { type: "string", minLength: 1, maxLength: 80 },
      }, required: ["id"] },
      output: { type: "object", additionalProperties: false, properties: {
        duplicated: { type: "boolean" }, project: { type: "object", additionalProperties: true },
      }, required: ["duplicated", "project"] },
    },
    saveMediaTimelineProject: {
      input: { type: "object", additionalProperties: false, properties: {
        id: { type: "string", minLength: 1, maxLength: 64 },
        name: { type: "string", minLength: 1, maxLength: 80 },
        durationSeconds: { type: "number", minimum: 1, maximum: 180 },
        tracks: { type: "array", minItems: 1, maxItems: 16, items: { type: "object", additionalProperties: true } },
      }, required: ["name", "durationSeconds", "tracks"] },
      output: { type: "object", additionalProperties: false, properties: { saved: { type: "boolean" }, project: { type: "object", additionalProperties: true } }, required: ["saved", "project"] },
    },
    listMediaTimelineProjectRevisions: {
      input: { type: "object", additionalProperties: false, properties: { projectId: { type: "string", minLength: 1, maxLength: 64 } }, required: ["projectId"] },
      output: { type: "object", additionalProperties: false, properties: { revisions: { type: "array", items: { type: "object", additionalProperties: true } } }, required: ["revisions"] },
    },
    restoreMediaTimelineProjectRevision: {
      input: { type: "object", additionalProperties: false, properties: { projectId: { type: "string", minLength: 1, maxLength: 64 }, revisionId: { type: "string", minLength: 1, maxLength: 64 } }, required: ["projectId", "revisionId"] },
      output: { type: "object", additionalProperties: false, properties: { restored: { type: "boolean" }, project: { type: "object", additionalProperties: true } }, required: ["restored", "project"] },
    },
    removeMediaTimelineProject: {
      input: { type: "object", additionalProperties: false, properties: { id: { type: "string", minLength: 1, maxLength: 64 } }, required: ["id"] },
      output: { type: "object", additionalProperties: false, properties: { removed: { type: "boolean" } }, required: ["removed"] },
    },
    setCustomAgentDisabled: {
      input: { type: "object", additionalProperties: false, properties: {
        name: { type: "string", minLength: 1, maxLength: 48 }, disabled: { type: "boolean" },
      }, required: ["name", "disabled"] },
      output: { type: "object", additionalProperties: false, properties: {
        saved: { type: "boolean" }, profile: { type: "object", additionalProperties: true },
      }, required: ["saved", "profile"] },
    },
    setAssignments: {
      input: Document,
      output: {
        type: "object",
        additionalProperties: false,
        properties: { saved: { type: "boolean" } },
        required: ["saved"],
      },
    },
    verifyLlamaCppToolCalling: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { supported: { type: "boolean" }, reason: { type: "string" } }, required: ["supported", "reason"] },
    },
    connectLlamaCppProvider: {
      input: LlamaCppProviderInput,
      output: LlamaCppProviderResult,
    },
    disconnectLlamaCppProvider: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { disconnected: { type: "boolean" } }, required: ["disconnected"] },
    },
    detectDeveloperTools: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { tools: { type: "array", items: DeveloperToolDetectionResult } }, required: ["tools"] },
    },
    getDeveloperToolSetupPlan: {
      input: { type: "object", additionalProperties: false, properties: { toolId: { type: "string", minLength: 1, maxLength: 96 } }, required: ["toolId"] },
      output: DeveloperToolSetupPlan,
    },
    getLocalModels: {
      input: { type: "object", additionalProperties: false, properties: { llamacppPort: { type: "integer", minimum: 1024, maximum: 65535 }, localaiPort: { type: "integer", minimum: 1024, maximum: 65535 } } },
      output: LocalRuntimes,
    },
    pullOllama: {
      input: OllamaPull,
      output: OllamaPullResult,
    },
    getGameModelCandidates: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { candidates: { type: "array", items: GameModelCandidate } }, required: ["candidates"] },
    },
    searchHuggingFaceModels: {
      input: ModelSearch,
      output: ModelSearchResult,
    },
    listHuggingFaceArtifacts: {
      input: HuggingFaceArtifactList,
      output: HuggingFaceArtifactListResult,
    },
    downloadHuggingFaceArtifact: {
      input: HuggingFaceArtifactDownload,
      output: HuggingFaceArtifactDownloadResult,
    },
    getRobloxStudioMcp: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { enabled: { type: "boolean" } }, required: ["enabled"] },
    },
    setRobloxStudioMcp: {
      input: RobloxMcpToggle,
      output: RobloxMcpResult,
    },
    getGitHubMcp: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: GitHubMcpResult,
    },
    getMcpServerStatuses: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: {
        type: "object", additionalProperties: false,
        properties: { servers: { type: "array", items: {
          type: "object", additionalProperties: false,
          properties: {
            name: { type: "string" },
            status: { type: "string", enum: ["connected", "pending", "disabled", "failed", "needs_auth"] },
            title: { type: "string" },
            error: { type: "string" },
          },
          required: ["name", "status"],
        } } },
        required: ["servers"],
      },
    },
    setGitHubMcp: {
      input: GitHubMcpToggle,
      output: GitHubMcpResult,
    },
    getElevenLabsMcp: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { enabled: { type: "boolean" }, serverUrl: { type: "string" } }, required: ["enabled", "serverUrl"] },
    },
    submitComfyUiWorkflow: {
      input: {
        type: "object", additionalProperties: false,
        properties: { source: { type: "string", minLength: 2, maxLength: 5000000 }, approved: { type: "boolean", const: true } },
        required: ["source", "approved"],
      },
      output: {
        type: "object", additionalProperties: false,
        properties: { submitted: { type: "boolean", const: true }, promptId: { type: "string", minLength: 1, maxLength: 200 } },
        required: ["submitted", "promptId"],
      },
    },
    inspectComfyUiWorkflow: {
      input: { type: "object", additionalProperties: false, properties: { source: { type: "string", minLength: 2, maxLength: 5000000 } }, required: ["source"] },
      output: {
        type: "object", additionalProperties: false,
        properties: {
          available: { type: "boolean" }, message: { type: "string" },
          nodeCount: { type: "integer", minimum: 1 }, classTypes: { type: "array", items: { type: "string" } },
          missingNodeTypes: { type: "array", items: { type: "string" } },
          outputs: { type: "array", items: { type: "object", additionalProperties: false, properties: {
            nodeId: { type: "string" }, classType: { type: "string" }, displayName: { type: "string" },
            mediaKind: { type: "string", enum: ["image", "video", "animated", "audio", "unknown"] },
          }, required: ["nodeId", "classType", "displayName", "mediaKind"] } },
          mediaKinds: { type: "array", items: { type: "string", enum: ["image", "video", "animated", "audio"] } },
          canSubmit: { type: "boolean" }, warnings: { type: "array", items: { type: "string" } },
          readiness: {
            type: "object", additionalProperties: false,
            properties: {
              catalogStatus: { type: "string", enum: ["available", "unavailable", "error"] },
              nodeCount: { type: "integer", minimum: 0 }, outputCount: { type: "integer", minimum: 0 },
              missingNodeTypes: { type: "array", items: { type: "string" } },
              checkedModelCount: { type: "integer", minimum: 0 }, staleModelCount: { type: "integer", minimum: 0 },
              invalidLinks: { type: "array", items: { type: "object", additionalProperties: false, properties: {
                nodeId: { type: "string" }, inputName: { type: "string" },
                reason: { type: "string", enum: ["malformed-link", "missing-node", "invalid-output-index"] },
                targetNodeId: { type: "string" }, outputIndex: { type: "integer", minimum: 0 },
              }, required: ["nodeId", "inputName", "reason"] } },
              invalidInputs: { type: "array", items: { type: "object", additionalProperties: false, properties: {
                nodeId: { type: "string" }, classType: { type: "string" }, inputName: { type: "string" },
                reason: { type: "string", enum: ["missing-required-input", "invalid-input-type", "invalid-choice", "out-of-range"] },
              }, required: ["nodeId", "classType", "inputName", "reason"] } },
              blockers: { type: "array", items: { type: "string" } },
              warnings: { type: "array", items: { type: "string" } },
              readyToSubmit: { type: "boolean" },
            },
            required: ["catalogStatus", "nodeCount", "outputCount", "missingNodeTypes", "checkedModelCount", "staleModelCount", "invalidLinks", "invalidInputs", "blockers", "warnings", "readyToSubmit"],
          },
        },
        required: ["available", "message", "nodeCount", "classTypes", "missingNodeTypes", "outputs", "mediaKinds", "canSubmit", "warnings", "readiness"],
      },
    },
    getComfyUiInstalledExtensions: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: {
        type: "object", additionalProperties: false,
        properties: {
          available: { type: "boolean" },
          complete: { type: "boolean" },
          message: { type: "string" },
          installed: { type: "array", items: {
            type: "object", additionalProperties: false,
            properties: {
              id: { type: "string" }, name: { type: "string" }, version: { type: "string" },
              repository: { type: "string" }, nodeClasses: { type: "array", items: { type: "string" } },
              pythonDependencies: { type: "array", items: { type: "string" } }, restartRequired: { type: "boolean" },
            },
            required: ["id", "name", "nodeClasses", "pythonDependencies"],
          } },
        },
        required: ["available", "complete", "message", "installed"],
      },
    },
    getComfyUiCatalog: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: {
        type: "object", additionalProperties: false,
        properties: {
          available: { type: "boolean" }, message: { type: "string" }, nodeTypeCount: { type: "integer", minimum: 0 },
          truncated: { type: "boolean" }, nodeTypes: { type: "array", items: { type: "string" } }, warnings: { type: "array", items: { type: "string" } },
          hardware: {
            type: "object", additionalProperties: false,
            properties: {
              snapshot: {
                type: "object", additionalProperties: false,
                properties: {
                  platform: { type: "string", enum: ["windows", "linux", "macos", "unknown"] },
                  systemMemoryGiB: { type: "number", minimum: 0 },
                  gpu: { type: "object", additionalProperties: false, properties: {
                    vendor: { type: "string", enum: ["nvidia", "amd", "intel", "apple", "unknown"] },
                    name: { type: "string" }, memoryGiB: { type: "number", minimum: 0 },
                  }, required: ["vendor"] },
                  availableBackends: { type: "array", items: { type: "string", enum: ["cuda", "rocm", "vulkan", "metal", "cpu"] } },
                  localServers: { type: "array", items: { type: "string", enum: ["ollama", "lmstudio", "llamacpp", "vllm", "jan", "koboldcpp", "localai"] } },
                }, required: ["platform", "systemMemoryGiB", "availableBackends"],
              },
              backendCandidates: { type: "array", items: { type: "string", enum: ["cuda", "rocm", "vulkan", "metal", "cpu"] } },
              diagnostics: { type: "array", items: { type: "object", additionalProperties: false, properties: {
                probe: { type: "string" }, ok: { type: "boolean" }, detail: { type: "string" },
              }, required: ["probe", "ok", "detail"] } },
            }, required: ["snapshot", "backendCandidates", "diagnostics"],
          },
          selectors: { type: "array", items: {
            type: "object", additionalProperties: false,
            properties: {
              nodeType: { type: "string" }, nodeName: { type: "string" }, inputName: { type: "string" },
              kind: { type: "string", enum: ["checkpoint", "lora", "vae", "controlnet", "upscaler", "embedding", "clip", "unet", "other"] },
              choices: { type: "array", items: { type: "string" } },
            }, required: ["nodeType", "nodeName", "inputName", "kind", "choices"],
          } },
        }, required: ["available", "message", "nodeTypeCount", "truncated", "nodeTypes", "warnings", "selectors"],
      },
    },
    getComfyUiStatus: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: {
        type: "object", additionalProperties: false,
        properties: {
          available: { type: "boolean" }, message: { type: "string" }, running: { type: "integer" }, pending: { type: "integer" },
          jobs: { type: "array", items: {
            type: "object", additionalProperties: false,
            properties: {
              promptId: { type: "string" }, state: { type: "string", enum: ["running", "pending", "completed", "failed", "unknown"] },
              outputs: { type: "array", items: {
                type: "object", additionalProperties: false,
                properties: { filename: { type: "string" }, mediaKind: { type: "string", enum: ["image", "video", "animated", "audio", "unknown"] }, viewPath: { type: "string" } },
                required: ["filename", "mediaKind", "viewPath"],
              } },
            }, required: ["promptId", "state", "outputs"],
          } },
        }, required: ["available", "message", "running", "pending", "jobs"],
      },
    },
    setElevenLabsMcp: {
      input: ElevenLabsMcpToggle,
      output: ElevenLabsMcpResult,
    },
    parseBinaryAuditAgentResult: {
      input: { type: "object", additionalProperties: false, properties: {
        source: { type: "string", minLength: 1, maxLength: 256000 },
        plan: { type: "object", additionalProperties: false, properties: { fileName: { type: "string", minLength: 1, maxLength: 260 }, format: { type: "string", maxLength: 80 }, architecture: { type: "string", maxLength: 80 }, target: { type: "string", enum: ["application", "firmware", "library", "unknown"] }, entryPoint: { type: "string", maxLength: 80 } }, required: ["fileName"] },
      }, required: ["source", "plan"] },
      output: { type: "object", additionalProperties: false, properties: {
        findings: { type: "array", maxItems: 100, items: { type: "object", additionalProperties: true } },
        report: { type: "string", maxLength: 200000 },
      }, required: ["findings", "report"] },
    },
    createBinaryAuditReport: {
      input: { type: "object", additionalProperties: false, properties: {
        plan: { type: "object", additionalProperties: false, properties: { fileName: { type: "string", minLength: 1, maxLength: 260 }, format: { type: "string", maxLength: 80 }, architecture: { type: "string", maxLength: 80 }, target: { type: "string", enum: ["application", "firmware", "library", "unknown"] }, entryPoint: { type: "string", maxLength: 80 } }, required: ["fileName"] },
        findings: { type: "array", maxItems: 100, items: { type: "object", additionalProperties: false, properties: {
          id: { type: "string", minLength: 1, maxLength: 64 }, title: { type: "string", minLength: 1, maxLength: 180 }, severity: { type: "string", enum: ["info", "low", "moderate", "high", "critical"] }, confidence: { type: "string", enum: ["low", "medium", "high"] }, status: { type: "string", enum: ["needs-review", "confirmed", "false-positive"] }, reviewRationale: { type: "string", maxLength: 2000 }, address: { type: "string", maxLength: 100 }, description: { type: "string", minLength: 1, maxLength: 4000 }, evidence: { type: "array", minItems: 1, maxItems: 20, items: { type: "string", maxLength: 500 } }, impact: { type: "string", maxLength: 2000 }, recommendation: { type: "string", maxLength: 2000 }
        }, required: ["id", "title", "severity", "confidence", "status", "description", "evidence"] } },
      }, required: ["plan", "findings"] },
      output: { type: "string" },
    },
    getBinaryScannerStatus: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { scanners: { type: "array", items: { type: "object", additionalProperties: false, properties: { scanner: { type: "string", enum: ["yara-x", "capa", "detect-it-easy", "binwalk"] }, availability: { type: "string", enum: ["unknown", "available", "unavailable"] }, detail: { type: "string" } }, required: ["scanner", "availability"] } } }, required: ["scanners"] },
    },
    resolveBinaryScanProfile: {
      input: { type: "object", additionalProperties: false, properties: { profile: { type: "string", enum: ["quick-triage", "deep-static", "firmware-review"] } }, required: ["profile"] },
      output: { type: "object", additionalProperties: true, required: ["profile", "scanners"] },
    },
    importBinaryScannerJson: {
      input: { type: "object", additionalProperties: false, properties: { scanner: { type: "string", enum: ["yara-x", "capa", "detect-it-easy", "binwalk"] }, source: { type: "string", minLength: 2, maxLength: 2000000 } }, required: ["scanner", "source"] },
      output: { type: "object", additionalProperties: false, properties: {
        scanner: { type: "string", enum: ["yara-x", "capa", "detect-it-easy", "binwalk"] },
        findings: { type: "array", items: { type: "object" } },
        warnings: { type: "array", items: { type: "string" } },
      }, required: ["scanner", "findings", "warnings"] },
    },
    correlateBinaryScannerEvidence: {
      input: { type: "object", additionalProperties: false, properties: {
        findings: { type: "array", maxItems: 400, items: { type: "object", additionalProperties: true, required: ["scanner", "finding"] } },
      }, required: ["findings"] },
      output: { type: "object", additionalProperties: false, properties: { groups: { type: "array", items: { type: "object", additionalProperties: true } } }, required: ["groups"] },
    },
    listBinaryAuditCases: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { cases: { type: "array", items: { type: "object", additionalProperties: true } } }, required: ["cases"] },
    },
    saveBinaryAuditCase: {
      input: { type: "object", additionalProperties: true, properties: {
        id: { type: "string", minLength: 1, maxLength: 80 },
        name: { type: "string", minLength: 1, maxLength: 160 },
        plan: { type: "object", additionalProperties: true },
        findings: { type: "array", maxItems: 100, items: { type: "object", additionalProperties: true } },
        notes: { type: "array", maxItems: 100, items: { type: "string", maxLength: 4000 } },
        report: { type: "string", maxLength: 200000 },
        reviewStatus: { type: "string", enum: ["not-reviewed", "in-review", "reviewed"] },
      }, required: ["name", "plan"] },
      output: { type: "object", additionalProperties: true, required: ["auditCase"] },
    },
    removeBinaryAuditCase: {
      input: { type: "object", additionalProperties: false, properties: { id: { type: "string", minLength: 1, maxLength: 80 } }, required: ["id"] },
      output: { type: "object", additionalProperties: false, properties: { cases: { type: "array", items: { type: "object", additionalProperties: true } } }, required: ["cases"] },
    },
    exportBinaryAuditCase: {
      input: { type: "object", additionalProperties: false, properties: { id: { type: "string", minLength: 1, maxLength: 80 } }, required: ["id"] },
      output: { type: "object", additionalProperties: false, properties: { source: { type: "string", maxLength: 2000000 } }, required: ["source"] },
    },
    importBinaryAuditCase: {
      input: { type: "object", additionalProperties: false, properties: { source: { type: "string", minLength: 2, maxLength: 2000000 } }, required: ["source"] },
      output: { type: "object", additionalProperties: true, required: ["auditCase"] },
    },
    exportBinaryAuditArchive: {
      input: { type: "object", additionalProperties: false, properties: { ids: { type: "array", maxItems: 50, items: { type: "string", minLength: 1, maxLength: 80 } } } },
      output: { type: "object", additionalProperties: false, properties: { source: { type: "string", maxLength: 8000000 } }, required: ["source"] },
    },
    importBinaryAuditArchive: {
      input: { type: "object", additionalProperties: false, properties: { source: { type: "string", minLength: 2, maxLength: 8000000 } }, required: ["source"] },
      output: { type: "object", additionalProperties: true, required: ["auditCases"] },
    },
    queueBinaryAuditAgentBrief: {
      input: { type: "object", additionalProperties: false, properties: {
        fileName: { type: "string", minLength: 1, maxLength: 260 }, format: { type: "string", maxLength: 80 }, architecture: { type: "string", maxLength: 80 },
        target: { type: "string", enum: ["application", "firmware", "library", "unknown"] }, entryPoint: { type: "string", maxLength: 80 },
        imports: { type: "array", maxItems: 200, items: { type: "string", maxLength: 256 } },
      }, required: ["fileName"] },
      output: { type: "object", additionalProperties: false, properties: { queued: { type: "boolean" } }, required: ["queued"] },
    },
    createBinaryAuditAgentBrief: {
      input: { type: "object", additionalProperties: false, properties: {
        fileName: { type: "string", minLength: 1, maxLength: 260 }, format: { type: "string", maxLength: 80 }, architecture: { type: "string", maxLength: 80 },
        target: { type: "string", enum: ["application", "firmware", "library", "unknown"] }, entryPoint: { type: "string", maxLength: 80 },
        imports: { type: "array", maxItems: 200, items: { type: "string", maxLength: 256 } },
      }, required: ["fileName"] },
      output: { type: "string" },
    },
    createBinaryAuditPlan: {
      input: { type: "object", additionalProperties: false, properties: {
        fileName: { type: "string", minLength: 1, maxLength: 260 }, format: { type: "string", maxLength: 80 }, architecture: { type: "string", maxLength: 80 },
        target: { type: "string", enum: ["application", "firmware", "library", "unknown"] }, entryPoint: { type: "string", maxLength: 80 },
        imports: { type: "array", maxItems: 200, items: { type: "string", maxLength: 256 } },
      }, required: ["fileName"] },
      output: { type: "object", additionalProperties: true, required: ["fileName", "target", "summary", "tasks", "reportSections", "authorizationNote"] },
    },
    setKlipyAppKey: {
      input: { type: "object", additionalProperties: false, properties: { appKey: { type: "string", maxLength: 256 } }, required: ["appKey"] },
      output: { type: "object", additionalProperties: false, properties: { configured: { type: "boolean" } }, required: ["configured"] },
    },
    getKlipyAppKeyStatus: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { configured: { type: "boolean" } }, required: ["configured"] },
    },
    listKlipyFavorites: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { items: { type: "array", maxItems: 200, items: { type: "object", additionalProperties: false, properties: {
        id: { type: "string" }, title: { type: "string" }, slug: { type: "string" }, previewUrl: { type: "string" }, mediaUrl: { type: "string" },
        kind: { type: "string", enum: ["gifs", "stickers", "memes", "clips"] }, savedAt: { type: "number" },
      }, required: ["id", "title", "kind", "savedAt"] } } }, required: ["items"] },
    },
    saveKlipyFavorite: {
      input: { type: "object", additionalProperties: false, properties: { item: { type: "object", additionalProperties: false, properties: {
        id: { type: "string", minLength: 1, maxLength: 256 }, title: { type: "string", maxLength: 300 }, slug: { type: "string", maxLength: 300 },
        previewUrl: { type: "string", maxLength: 2048 }, mediaUrl: { type: "string", maxLength: 2048 },
        kind: { type: "string", enum: ["gifs", "stickers", "memes", "clips"] },
      }, required: ["id", "title", "kind"] } }, required: ["item"] },
      output: { type: "object", additionalProperties: true, required: ["items"] },
    },
    removeKlipyFavorite: {
      input: { type: "object", additionalProperties: false, properties: { id: { type: "string", minLength: 1, maxLength: 256 } }, required: ["id"] },
      output: { type: "object", additionalProperties: true, required: ["items"] },
    },
    searchKlipyMedia: {
      input: { type: "object", additionalProperties: false, properties: {
        query: { type: "string", minLength: 1, maxLength: 200 }, kind: { type: "string", enum: ["gifs", "stickers", "memes", "clips"] },
        page: { type: "integer", minimum: 1, maximum: 10000 }, perPage: { type: "integer", minimum: 1, maximum: 50 },
        customerId: { type: "string", maxLength: 128 }, locale: { type: "string", maxLength: 12 },
      }, required: ["query"] },
      output: { type: "object", additionalProperties: false, properties: { items: { type: "array", maxItems: 50, items: { type: "object", additionalProperties: false, properties: {
        id: { type: "string" }, title: { type: "string" }, slug: { type: "string" }, previewUrl: { type: "string" }, mediaUrl: { type: "string" }, kind: { type: "string", enum: ["gifs", "stickers", "memes", "clips"] },
      }, required: ["id", "title", "kind"] } } }, required: ["items"] },
    },
    setVirusTotalApiKey: {
      input: { type: "object", additionalProperties: false, properties: { apiKey: { type: "string", maxLength: 512 } }, required: ["apiKey"] },
      output: { type: "object", additionalProperties: false, properties: { configured: { type: "boolean" } }, required: ["configured"] },
    },
    getVirusTotalApiKeyStatus: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { configured: { type: "boolean" } }, required: ["configured"] },
    },
    setMalwareBazaarApiKey: {
      input: { type: "object", additionalProperties: false, properties: { apiKey: { type: "string", maxLength: 512 } }, required: ["apiKey"] },
      output: { type: "object", additionalProperties: false, properties: { configured: { type: "boolean" } }, required: ["configured"] },
    },
    getMalwareBazaarApiKeyStatus: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { configured: { type: "boolean" } }, required: ["configured"] },
    },
    lookupNvdCve: {
      input: { type: "object", additionalProperties: false, properties: { cveId: { type: "string", minLength: 8, maxLength: 32 } }, required: ["cveId"] },
      output: { type: "object", additionalProperties: false, properties: {
        cveId: { type: "string" }, found: { type: "boolean" }, description: { type: "string" }, severity: { type: "string" },
        score: { type: "number" }, vector: { type: "string" }, published: { type: "string" }, lastModified: { type: "string" },
        weaknesses: { type: "array", items: { type: "string" } }, references: { type: "array", items: { type: "string" } },
      }, required: ["cveId", "found", "weaknesses", "references"] },
    },
    lookupThreatIntel: {
      input: { type: "object", additionalProperties: false, properties: { provider: { type: "string", enum: ["virustotal", "malwarebazaar"] }, hash: { type: "string", minLength: 32, maxLength: 64 } }, required: ["provider", "hash"] },
      output: { type: "object", additionalProperties: false, properties: {
        provider: { type: "string" }, query: { type: "string" }, found: { type: "boolean" }, verdict: { type: "string" },
        detections: { type: "integer" }, totalEngines: { type: "integer" }, fileName: { type: "string" }, fileType: { type: "string" },
        firstSeen: { type: "string" }, lastSeen: { type: "string" }, permalink: { type: "string" }, tags: { type: "array", items: { type: "string" } }, message: { type: "string" },
      }, required: ["provider", "query", "found", "tags"] },
    },
    getGhidraMcp: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { enabled: { type: "boolean" }, port: { type: "integer" } }, required: ["enabled", "port"] },
    },
    setGhidraMcp: {
      input: { type: "object", additionalProperties: false, properties: { enabled: { type: "boolean" }, port: { type: "integer", minimum: 1024, maximum: 65535 } }, required: ["enabled", "port"] },
      output: { type: "object", additionalProperties: false, properties: { enabled: { type: "boolean" }, port: { type: "integer" }, message: { type: "string" } }, required: ["enabled", "port", "message"] },
    },
    getIdaProMcp: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: IdaProMcpResult,
    },
    setIdaProMcp: {
      input: IdaProMcpToggle,
      output: IdaProMcpResult,
    },
    getUnrealMcp: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: { type: "object", additionalProperties: false, properties: { enabled: { type: "boolean" }, port: { type: "integer" } }, required: ["enabled", "port"] },
    },
    setUnrealMcp: {
      input: UnrealMcpToggle,
      output: UnrealMcpResult,
    },
  },
  events: {
    ollamaProgress: { schema: OllamaProgress },
    modelDownloadProgress: { schema: ModelDownloadProgress },
  },
} satisfies Rpc.PortableDefinition;
