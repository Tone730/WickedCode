/**
 * Keyless anonymous teacher routing, adapted from the latest Wicked730 daemon.
 *
 * This is a separate, opt-in learning lane. It only accepts IDs from the
 * built-in synthetic curriculum; it is not a chat provider and cannot receive
 * workspace files, user prompts, source code, credentials, or conversation data.
 * Providers may retain or train on prompts, so synthetic-only is a hard boundary.
 */

export interface AnonymousTeacherProvider {
  id: string;
  name: string;
  baseUrl: string;
  models: readonly string[];
  minIntervalMs: number;
  privacy: string;
  healthUrl?: string;
}

export const ANONYMOUS_TEACHER_PROVIDERS: readonly AnonymousTeacherProvider[] = [
  {
    id: "ovh-anonymous",
    name: "OVHcloud anonymous AI Endpoints",
    baseUrl: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
    models: [
      "Qwen3.8-27B", "Qwen3.6-27B", "qwen3.6-35b-a3b",
      "DeepSeek-V4.1-Flash-1017", "Qwen3.5-397B-A17B", "Qwen3.5-9B",
      "gpt-oss-120b", "gpt-oss-20b", "Meta-Llama-3_3-70B-Instruct",
      "Mistral-Small-3.2-24B-Instruct-2506", "gemma-4-26b-a4b",
      "nemotron3-nano-30b", "nemotron3-omni-30b", "laguna-xs-2.1",
      "Qwen2.5-VL-72B-Instruct", "qwen3-vl-30b-a3b", "Olala-v1.0-mini-7A1B",
    ],
    minIntervalMs: 31_000,
    privacy: "EU-hosted; synthetic curriculum only. Provider documentation describes no prompt storage/sharing for this service.",
  },
  {
    id: "kilo-gateway",
    name: "Kilo Gateway free models",
    baseUrl: "https://ai-gateway.kilo.ai/api/v1",
    models: [
      "kilo-auto/free", "nvidia/nemotron-3-ultra-550b-a55b:free",
      "nvidia/nemotron-3.5-super-vl:free", "nvidia/nemotron-3.5-lightning:free",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
      "prime-intellect/intellect-4:free", "openrouter/free",
      "upstage/solar-mini-4-5-free", "scaledown/toolcall:free",
      "scaledown/toolcall-fast:free", "recursive/flint-v1.1:free",
      "~recursive/flint-latest:free", "liquid/lfm-3-1.7b:free",
      "stealth/glyph-cluster",
    ],
    minIntervalMs: 20_000,
    privacy: "Free routes may train on prompts; synthetic curriculum only. Never send private code or personal data.",
  },
  {
    id: "jarvisclaw-free",
    name: "JarvisClaw auto/free",
    baseUrl: "https://api.jarvisclaw.ai/v1",
    models: ["auto/free"],
    minIntervalMs: 30_000,
    privacy: "Terms not located; synthetic curriculum only.",
  },
  {
    id: "blockrun-free",
    name: "BlockRun free models",
    baseUrl: "https://blockrun.ai/api/v1",
    models: [
      "poolside/laguna-xs-2.1", "nvidia/nemotron-3.5-lightning",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
      "thinkingmachines/inkling-2-small", "nvidia/nemotron-3-ultra-550b",
      "nvidia/nemotron-3-super-120b", "nvidia/nemotron-3.5-bolt",
      "nvidia/minimax-m3.1-flash", "stepfun/step-5-preview",
    ],
    minIntervalMs: 30_000,
    privacy: "Free-tier hosts may improve service with prompts; synthetic curriculum only. Check returned model because routes may substitute.",
  },
] as const;

export const BUILT_IN_TEACHER_CURRICULUM = {
  "typescript-retries": {
    skill: "typescript-testing",
    prompt: "Teach a robust TypeScript retry-with-exponential-backoff implementation. Include jitter, cancellation, bounded attempts, Retry-After handling, and focused unit tests. Do not assume retrying non-idempotent operations is safe.",
  },
  "windows-packaging": {
    skill: "windows-desktop-builds",
    prompt: "Give a reproducible checklist for packaging a cross-platform Electron desktop application as a Windows x64 installer. Cover native dependencies, offline assets, signing, checksums, smoke tests, and CI artifact validation.",
  },
  "git-recovery": {
    skill: "git-workflows",
    prompt: "Explain a safe Git workflow for recovering from a failed push, reconciling diverged branches, preserving work, and opening a reviewable pull request. Include commands and verification steps.",
  },
  "dns-diagnostics": {
    skill: "network-diagnostics",
    prompt: "Teach end-to-end DNS troubleshooting on Windows. Include resolver cache, authoritative lookup, DNS over HTTPS considerations, common failure modes, and commands that do not change system settings.",
  },
  "local-model-serving": {
    skill: "local-inference",
    prompt: "Compare practical local GGUF inference deployment on Windows with llama.cpp CPU and Vulkan backends. Explain VRAM/RAM budgeting, context/KV cache, fallback, health checks, and how to verify tool calling.",
  },
  "secure-tool-execution": {
    skill: "agent-tooling",
    prompt: "Design a secure coding-agent tool execution flow with workspace scoping, explicit approval for risky actions, process timeouts, output limits, audit logs, and recovery from partial writes.",
  },
  "python-project-quality": {
    skill: "python-engineering",
    prompt: "Give a production-quality Python project structure and test strategy for a CLI plus background worker. Cover typing, configuration validation, structured logs, deterministic tests, and graceful shutdown.",
  },
  "model-license-audit": {
    skill: "model-governance",
    prompt: "Describe a rigorous process to verify an open-weight model's license and redistribution rights. Distinguish base weights, fine-tune, quantization, tokenizer, code, and model-card claims; specify evidence to archive.",
  },
} as const;

export type BuiltInTeacherQuestionId = keyof typeof BUILT_IN_TEACHER_CURRICULUM;

export interface AnonymousTeacherAnswer {
  questionId: BuiltInTeacherQuestionId;
  providerId: string;
  requestedModel: string;
  servedModel: string;
  text: string;
  attempts: number;
  cached: boolean;
  receivedAt: number;
}

export interface AnonymousTeacherState {
  version: 1;
  modelCursor: Record<string, number>;
  lastCallAt: Record<string, number>;
  modelCooldownUntil: Record<string, number>;
  providerCooldownUntil: Record<string, number>;
  dailyRequests: Record<string, number>;
  cache: Record<string, AnonymousTeacherAnswer>;
}

export interface AnonymousTeacherStateStore {
  load(): Promise<unknown>;
  save(state: AnonymousTeacherState): Promise<void>;
}

export interface AnonymousTeacherRouterOptions {
  fetcher?: (url: string, init: RequestInit) => Promise<Response>;
  stateStore?: AnonymousTeacherStateStore;
  providers?: readonly AnonymousTeacherProvider[];
  now?: () => number;
  maxRequestsPerModelPerDay?: number;
  maxAttemptsPerQuestion?: number;
  requestTimeoutMs?: number;
}

export class AnonymousTeacherHttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "AnonymousTeacherHttpError";
  }
}

function emptyState(): AnonymousTeacherState {
  return {
    version: 1,
    modelCursor: {},
    lastCallAt: {},
    modelCooldownUntil: {},
    providerCooldownUntil: {},
    dailyRequests: {},
    cache: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function restoreState(value: unknown): AnonymousTeacherState {
  if (!isRecord(value) || value.version !== 1) return emptyState();
  const copyNumbers = (candidate: unknown): Record<string, number> => {
    if (!isRecord(candidate)) return {};
    return Object.fromEntries(Object.entries(candidate).filter(([, n]) =>
      typeof n === "number" && Number.isFinite(n) && n >= 0,
    )) as Record<string, number>;
  };
  const cache: Record<string, AnonymousTeacherAnswer> = {};
  if (isRecord(value.cache)) {
    for (const [key, raw] of Object.entries(value.cache)) {
      if (!isRecord(raw) || typeof raw.questionId !== "string" ||
          !Object.prototype.hasOwnProperty.call(BUILT_IN_TEACHER_CURRICULUM, raw.questionId) ||
          typeof raw.providerId !== "string" || typeof raw.requestedModel !== "string" ||
          typeof raw.servedModel !== "string" || typeof raw.text !== "string" ||
          raw.text.length > 64_000 || typeof raw.attempts !== "number" ||
          typeof raw.receivedAt !== "number") continue;
      cache[key] = {
        questionId: raw.questionId as BuiltInTeacherQuestionId,
        providerId: raw.providerId,
        requestedModel: raw.requestedModel,
        servedModel: raw.servedModel,
        text: raw.text,
        attempts: raw.attempts,
        cached: false,
        receivedAt: raw.receivedAt,
      };
    }
  }
  return {
    version: 1,
    modelCursor: copyNumbers(value.modelCursor),
    lastCallAt: copyNumbers(value.lastCallAt),
    modelCooldownUntil: copyNumbers(value.modelCooldownUntil),
    providerCooldownUntil: copyNumbers(value.providerCooldownUntil),
    dailyRequests: copyNumbers(value.dailyRequests),
    cache,
  };
}

function retryAfterMs(value: string | null, now: number): number | undefined {
  if (!value?.trim()) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
}

function cooldownFor(error: unknown, now: number, failures: number): number {
  if (error instanceof AnonymousTeacherHttpError && error.retryAfterMs !== undefined) {
    // Server-directed Retry-After is a minimum. Do not cap it and retry early;
    // other models/providers remain eligible while this lane cools down.
    return error.retryAfterMs;
  }
  if (error instanceof AnonymousTeacherHttpError && (error.status === 401 || error.status === 403)) {
    return 15 * 60_000;
  }
  const base = error instanceof AnonymousTeacherHttpError && error.status === 429 ? 180_000 : 30_000;
  return Math.min(30 * 60_000, base * 2 ** Math.min(Math.max(0, failures - 1), 4));
}

function privacySafeSyntheticPrompt(prompt: string): boolean {
  const blocked = [
    /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/i,
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
    /\bsk-[A-Za-z0-9_-]{16,}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\b(?:api[_-]?key|private[_-]?key|access[_-]?token|password|passwd|client[_-]?secret)\s*[:=]\s*[^\s]{8,}/i,
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
    /(?:[A-Z]:\\Users\\|\/Users\/)[^\\/\s]+/i,
  ];
  return !blocked.some((pattern) => pattern.test(prompt));
}

export class AnonymousTeacherRouter {
  private readonly providers: readonly AnonymousTeacherProvider[];
  private readonly fetcher: (url: string, init: RequestInit) => Promise<Response>;
  private readonly now: () => number;
  private readonly maxRequestsPerModelPerDay: number;
  private readonly maxAttemptsPerQuestion: number;
  private readonly requestTimeoutMs: number;
  private state = emptyState();
  private loaded = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly options: AnonymousTeacherRouterOptions = {}) {
    this.providers = options.providers ?? ANONYMOUS_TEACHER_PROVIDERS;
    this.fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
    this.now = options.now ?? Date.now;
    this.maxRequestsPerModelPerDay = Math.max(1, options.maxRequestsPerModelPerDay ?? 20);
    this.maxAttemptsPerQuestion = Math.max(1, options.maxAttemptsPerQuestion ?? 24);
    this.requestTimeoutMs = Math.max(1_000, options.requestTimeoutMs ?? 90_000);
    const ids = new Set<string>();
    for (const provider of this.providers) {
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(provider.id) || ids.has(provider.id) ||
          !/^https:\/\//.test(provider.baseUrl) || provider.models.length === 0 ||
          provider.models.some((model) => !model.trim()) || provider.minIntervalMs < 0) {
        throw new Error("Anonymous teacher provider configuration is invalid.");
      }
      ids.add(provider.id);
    }
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.state = restoreState(await this.options.stateStore?.load());
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    await this.options.stateStore?.save(structuredClone(this.state));
  }

  private async serialized<T>(operation: () => Promise<T>): Promise<T> {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const result = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    this.queue = this.queue.then(async () => {
      try { resolve(await operation()); } catch (error) { reject(error); }
    });
    return result;
  }

  async ask(questionId: BuiltInTeacherQuestionId, excludeProviderId?: string): Promise<AnonymousTeacherAnswer> {
    if (typeof questionId !== "string" || !Object.prototype.hasOwnProperty.call(BUILT_IN_TEACHER_CURRICULUM, questionId)) {
      throw new Error("Only built-in synthetic curriculum question IDs can use anonymous teachers.");
    }
    return this.serialized(async () => {
      await this.ensureLoaded();
      const now = this.now();
      const day = new Date(now).toISOString().slice(0, 10);
      const cacheKey = day + ":" + questionId + (excludeProviderId ? ":exclude:" + excludeProviderId : "");
      const cached = this.state.cache[cacheKey];
      if (cached) return { ...cached, cached: true };
      const question = BUILT_IN_TEACHER_CURRICULUM[questionId];
      if (!privacySafeSyntheticPrompt(question.prompt)) {
        throw new Error("Built-in curriculum failed the outbound privacy filter.");
      }
      const ordered = [
        ...this.providers.filter((provider) => provider.id !== excludeProviderId),
        ...this.providers.filter((provider) => provider.id === excludeProviderId),
      ];
      const failures = new Map<string, number>();
      const trail: string[] = [];
      let attempts = 0;

      for (const provider of ordered) {
        if (this.state.providerCooldownUntil[provider.id] > this.now()) continue;
        const models = provider.models;
        const start = (this.state.modelCursor[provider.id] ?? 0) % models.length;
        for (let offset = 0; offset < models.length && attempts < this.maxAttemptsPerQuestion; offset++) {
          const index = (start + offset) % models.length;
          const model = models[index];
          const modelKey = provider.id + "/" + model;
          const currentTime = this.now();
          if (this.state.modelCooldownUntil[modelKey] > currentTime) continue;
          const lastCall = this.state.lastCallAt[modelKey] ?? 0;
          if (currentTime - lastCall < provider.minIntervalMs) continue;

          // Each model has an independent daily quota. Exhausting one model
          // skips it and lets the router continue with other eligible models.
          const dailyKey = day + ":" + modelKey;
          if ((this.state.dailyRequests[dailyKey] ?? 0) >= this.maxRequestsPerModelPerDay) continue;

          this.state.modelCursor[provider.id] = (index + 1) % models.length;
          this.state.lastCallAt[modelKey] = currentTime;
          this.state.dailyRequests[dailyKey] = (this.state.dailyRequests[dailyKey] ?? 0) + 1;
          attempts++;
          await this.persist();

          try {
            const answer = await this.request(provider, model, question.prompt);
            const result: AnonymousTeacherAnswer = {
              questionId,
              providerId: provider.id,
              requestedModel: model,
              servedModel: answer.model || model,
              text: answer.text,
              attempts,
              cached: false,
              receivedAt: this.now(),
            };
            this.state.providerCooldownUntil[provider.id] = 0;
            this.state.modelCooldownUntil[modelKey] = 0;
            this.state.cache[cacheKey] = result;
            const cacheEntries = Object.entries(this.state.cache).sort((a, b) => b[1].receivedAt - a[1].receivedAt);
            this.state.cache = Object.fromEntries(cacheEntries.slice(0, 500));
            await this.persist();
            return result;
          } catch (error) {
            const previous = failures.get(modelKey) ?? 0;
            failures.set(modelKey, previous + 1);
            const delay = cooldownFor(error, this.now(), previous + 1);
            this.state.modelCooldownUntil[modelKey] = this.now() + delay;
            const status = error instanceof AnonymousTeacherHttpError ? error.status : undefined;
            trail.push(provider.id + "/" + model + (status ? " HTTP " + status : " failed"));
            if (status === 401 || status === 403) {
              this.state.providerCooldownUntil[provider.id] = this.now() + delay;
              break;
            }
          }
        }
        await this.persist();
      }
      throw new Error("No anonymous teacher is currently available. Attempts: " + attempts + ". " + trail.slice(-12).join("; "));
    });
  }

  private async readBoundedResponse(response: Response, maxBytes: number): Promise<string> {
    const declaredLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new AnonymousTeacherHttpError("Teacher response exceeded the 64 KiB limit.");
    }
    if (!response.body) return "";
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new AnonymousTeacherHttpError("Teacher response exceeded the 64 KiB limit.");
        }
        chunks.push(part.value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
  }

  private async request(
    provider: AnonymousTeacherProvider,
    model: string,
    prompt: string,
  ): Promise<{ text: string; model?: string }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    try {
      const response = await this.fetcher(provider.baseUrl.replace(/\/+$/, "") + "/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "WickedCode-SyntheticTeacher/1.0" },
        body: JSON.stringify({
          model,
          max_tokens: 768,
          temperature: 0.2,
          messages: [
            { role: "system", content: "You are a technical curriculum teacher. Answer the built-in synthetic lesson with concrete, verifiable steps. Do not request private data." },
            { role: "user", content: prompt },
          ],
        }),
        signal: controller.signal,
      });
      const raw = await this.readBoundedResponse(response, 64_000);
      if (!response.ok) {
        throw new AnonymousTeacherHttpError(
          "Teacher request failed with HTTP " + response.status + ".",
          response.status,
          retryAfterMs(response.headers.get("retry-after"), this.now()),
        );
      }
      if (raw.length > 64_000) throw new AnonymousTeacherHttpError("Teacher response exceeded the 64 KiB limit.");
      let payload: unknown;
      try { payload = JSON.parse(raw); } catch { throw new AnonymousTeacherHttpError("Teacher returned invalid JSON."); }
      if (!isRecord(payload) || !Array.isArray(payload.choices) || !isRecord(payload.choices[0])) {
        throw new AnonymousTeacherHttpError("Teacher returned an unsupported response shape.");
      }
      const message = payload.choices[0].message;
      if (!isRecord(message) || typeof message.content !== "string" || !message.content.trim()) {
        throw new AnonymousTeacherHttpError("Teacher returned an empty answer.");
      }
      return {
        text: message.content.trim(),
        ...(typeof payload.model === "string" ? { model: payload.model } : {}),
      };
    } catch (error) {
      if (error instanceof AnonymousTeacherHttpError) throw error;
      throw new AnonymousTeacherHttpError(error instanceof Error ? error.message : "Teacher network request failed.");
    } finally {
      clearTimeout(timeout);
    }
  }

  getStatus(): { providers: Array<{ id: string; available: boolean; cooldownUntil: number; nextModelIndex: number; models: Array<{ id: string; requestsToday: number; dailyLimit: number; limitReached: boolean; cooldownUntil: number }> }> } {
    const day = new Date(this.now()).toISOString().slice(0, 10);
    return {
      providers: this.providers.map((provider) => ({
        id: provider.id,
        available: (this.state.providerCooldownUntil[provider.id] ?? 0) <= this.now() && provider.models.some((model) => {
          const key = provider.id + "/" + model;
          const count = this.state.dailyRequests[day + ":" + key] ?? 0;
          return count < this.maxRequestsPerModelPerDay &&
            (this.state.modelCooldownUntil[key] ?? 0) <= this.now() &&
            this.now() - (this.state.lastCallAt[key] ?? 0) >= provider.minIntervalMs;
        }),
        cooldownUntil: this.state.providerCooldownUntil[provider.id] ?? 0,
        nextModelIndex: this.state.modelCursor[provider.id] ?? 0,
        models: provider.models.map((model) => {
          const key = provider.id + "/" + model;
          const requestsToday = this.state.dailyRequests[day + ":" + key] ?? 0;
          return {
            id: model,
            requestsToday,
            dailyLimit: this.maxRequestsPerModelPerDay,
            limitReached: requestsToday >= this.maxRequestsPerModelPerDay,
            cooldownUntil: this.state.modelCooldownUntil[key] ?? 0,
          };
        }),
      })),
    };
  }
}
