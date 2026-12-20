export type LocalRuntime = "ollama" | "lmstudio" | "llamacpp" | "vllm" | "jan" | "koboldcpp" | "localai";

export interface DiscoveredLocalModel {
  id: string;
  runtime: LocalRuntime;
  displayName: string;
  sizeBytes?: number;
  digest?: string;
  family?: string;
  parameterSize?: string;
  quantization?: string;
  contextLength?: number;
  loaded: boolean;
  capabilities: string[];
  rawMetadata: Record<string, unknown>;
}

export interface RuntimeDiscoveryResult {
  runtime: LocalRuntime;
  available: boolean;
  models: DiscoveredLocalModel[];
  error?: string;
}

export type LocalFetch = (url: string, init?: RequestInit) => Promise<Response>;

const ENDPOINTS: Record<LocalRuntime, string> = {
  ollama: "http://127.0.0.1:11434/api/tags",
  lmstudio: "http://127.0.0.1:1234/api/v1/models",
  llamacpp: "http://127.0.0.1:8080/v1/models",
  vllm: "http://127.0.0.1:8000/v1/models",
  jan: "http://127.0.0.1:1337/v1/models",
  koboldcpp: "http://127.0.0.1:5001/v1/models",
  localai: "http://127.0.0.1:8080/v1/models",
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function parseOllama(payload: unknown): DiscoveredLocalModel[] {
  const root = record(payload);
  if (!root || !Array.isArray(root.models)) return [];
  return root.models.flatMap((entry) => {
    const item = record(entry);
    const details = record(item?.details);
    const id = text(item?.name) ?? text(item?.model);
    if (!item || !id) return [];
    return [{
      id,
      runtime: "ollama" as const,
      displayName: id,
      sizeBytes: number(item.size),
      digest: text(item.digest),
      family: text(details?.family),
      parameterSize: text(details?.parameter_size),
      quantization: text(details?.quantization_level),
      loaded: false,
      capabilities: stringArray(item.capabilities),
      rawMetadata: { ...(details ?? {}) },
    }];
  });
}

function parseLmStudio(payload: unknown): DiscoveredLocalModel[] {
  const root = record(payload);
  if (!root) return [];
  // LM Studio's /api/v1/models response uses a data array. Accept the common
  // /v1/models shape as a compatibility fallback without inventing metadata.
  const entries = Array.isArray(root.data) ? root.data : Array.isArray(root.models) ? root.models : [];
  return entries.flatMap((entry) => {
    const item = record(entry);
    const id = text(item?.key) ?? text(item?.id) ?? text(item?.model);
    if (!item || !id) return [];
    const loadedInstances = Array.isArray(item.loaded_instances) ? item.loaded_instances : [];
    const loaded = loadedInstances.length > 0 || item.state === "loaded";
    return [{
      id,
      runtime: "lmstudio" as const,
      displayName: text(item.display_name) ?? text(item.name) ?? id,
      sizeBytes: number(item.size_bytes) ?? number(item.size),
      family: text(item.architecture) ?? text(item.family),
      parameterSize: text(item.params_string) ?? text(item.parameter_size),
      contextLength: number(item.max_context_length) ?? number(item.context_length),
      loaded,
      capabilities: stringArray(item.capabilities),
      rawMetadata: {
        type: item.type,
        format: item.format,
        quantization: item.quantization,
      },
    }];
  });
}

function parseLlamaCpp(payload: unknown): DiscoveredLocalModel[] {
  const root = record(payload);
  if (!root || !Array.isArray(root.data)) return [];
  return root.data.flatMap((entry) => {
    const item = record(entry);
    const id = text(item?.id);
    if (!item || !id) return [];
    const meta = record(item.meta);
    return [{
      id,
      runtime: "llamacpp" as const,
      displayName: id,
      ...(number(meta?.n_ctx) !== undefined ? { contextLength: number(meta?.n_ctx) } : {}),
      // An OpenAI-compatible /v1/models response proves the server exposes this model,
      // but does not prove tool, vision, or structured-output support.
      loaded: true,
      capabilities: [],
      rawMetadata: { object: item.object, owned_by: item.owned_by, ...(meta ?? {}) },
    }];
  });
}

function parseOpenAiCompatible(runtime: Exclude<LocalRuntime, "ollama" | "lmstudio">, payload: unknown): DiscoveredLocalModel[] {
  const root = record(payload);
  if (!root || !Array.isArray(root.data)) return [];
  return root.data.flatMap((entry) => {
    const item = record(entry);
    const id = text(item?.id);
    if (!item || !id) return [];
    const meta = record(item.meta);
    const contextLength = number(meta?.n_ctx) ?? number(item.context_length) ?? number(item.max_model_len);
    return [{
      id,
      runtime,
      displayName: id,
      ...(contextLength !== undefined ? { contextLength } : {}),
      // OpenAI-compatible model inventory proves availability, not tool/vision support.
      loaded: true,
      capabilities: [],
      rawMetadata: {
        object: item.object,
        owned_by: item.owned_by,
        ...(meta ?? {}),
      },
    }];
  });
}

export function parseRuntimeModels(runtime: LocalRuntime, payload: unknown): DiscoveredLocalModel[] {
  if (runtime === "ollama") return parseOllama(payload);
  if (runtime === "lmstudio") return parseLmStudio(payload);
  return parseOpenAiCompatible(runtime, payload);
}

/**
 * Queries only fixed loopback endpoints. Callers cannot supply arbitrary URLs,
 * preventing this discovery helper from becoming an SSRF-capable URL fetcher.
 */
export async function discoverRuntimeModels(
  runtime: LocalRuntime,
  options: { fetcher?: LocalFetch; timeoutMs?: number; llamacppPort?: number; localaiPort?: number } = {},
): Promise<RuntimeDiscoveryResult> {
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = options.timeoutMs ?? 2500;
  try {
    const endpoint = runtime === "llamacpp" && Number.isInteger(options.llamacppPort) && (options.llamacppPort ?? 0) >= 1024 && (options.llamacppPort ?? 0) <= 65535
      ? "http://127.0.0.1:" + options.llamacppPort + "/v1/models"
      : ENDPOINTS[runtime];
    if (runtime === "localai") {
      const port = Number.isInteger(options.localaiPort) && (options.localaiPort ?? 0) >= 1024 && (options.localaiPort ?? 0) <= 65535 ? options.localaiPort : 8080;
      const ready = await fetcher("http://127.0.0.1:" + port + "/readyz", { signal: AbortSignal.timeout(timeoutMs) });
      if (!ready.ok) return { runtime, available: false, models: [], error: `LocalAI readiness returned HTTP ${ready.status}` };
      const response = await fetcher("http://127.0.0.1:" + port + "/v1/models", { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) return { runtime, available: false, models: [], error: `LocalAI model inventory returned HTTP ${response.status}` };
      const payload: unknown = await response.json();
      return { runtime, available: true, models: parseRuntimeModels(runtime, payload) };
    }
    const response = await fetcher(endpoint, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      return { runtime, available: false, models: [], error: `Runtime returned HTTP ${response.status}` };
    }
    const payload: unknown = await response.json();
    return { runtime, available: true, models: parseRuntimeModels(runtime, payload) };
  } catch (error) {
    return {
      runtime,
      available: false,
      models: [],
      error: error instanceof Error ? error.message : "Runtime discovery failed",
    };
  }
}

export async function discoverLocalModels(
  options: { fetcher?: LocalFetch; timeoutMs?: number; llamacppPort?: number; localaiPort?: number } = {},
): Promise<RuntimeDiscoveryResult[]> {
  return Promise.all([
    discoverRuntimeModels("ollama", options),
    discoverRuntimeModels("lmstudio", options),
    discoverRuntimeModels("llamacpp", options),
    discoverRuntimeModels("vllm", options),
    discoverRuntimeModels("jan", options),
    discoverRuntimeModels("koboldcpp", options),
    discoverRuntimeModels("localai", options),
  ]);
}
