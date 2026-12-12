export type LocalRuntime = "ollama" | "lmstudio";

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

export function parseRuntimeModels(runtime: LocalRuntime, payload: unknown): DiscoveredLocalModel[] {
  return runtime === "ollama" ? parseOllama(payload) : parseLmStudio(payload);
}

/**
 * Queries only fixed loopback endpoints. Callers cannot supply arbitrary URLs,
 * preventing this discovery helper from becoming an SSRF-capable URL fetcher.
 */
export async function discoverRuntimeModels(
  runtime: LocalRuntime,
  options: { fetcher?: LocalFetch; timeoutMs?: number } = {},
): Promise<RuntimeDiscoveryResult> {
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = options.timeoutMs ?? 2500;
  try {
    const response = await fetcher(ENDPOINTS[runtime], { signal: AbortSignal.timeout(timeoutMs) });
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
  options: { fetcher?: LocalFetch; timeoutMs?: number } = {},
): Promise<RuntimeDiscoveryResult[]> {
  return Promise.all([
    discoverRuntimeModels("ollama", options),
    discoverRuntimeModels("lmstudio", options),
  ]);
}
