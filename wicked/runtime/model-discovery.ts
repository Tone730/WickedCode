export interface HuggingFaceModelCandidate {
  id: string;
  downloads: number;
  likes: number;
  pipelineTag?: string;
  license?: string;
  tags: string[];
  lastModified?: string;
  modelCardUrl: string;
  gated: boolean;
}

interface HuggingFaceApiModel {
  id?: unknown;
  downloads?: unknown;
  likes?: unknown;
  pipeline_tag?: unknown;
  tags?: unknown;
  lastModified?: unknown;
  private?: unknown;
  gated?: unknown;
}

export async function searchHuggingFaceModels(
  query: string,
  options: { limit?: number; signal?: AbortSignal } = {},
): Promise<HuggingFaceModelCandidate[]> {
  const term = query.trim();
  if (!term || term.length > 128) throw new Error("Model search query must contain 1–128 characters.");
  const limit = Math.max(1, Math.min(Math.trunc(options.limit ?? 20), 25));
  const url = new URL("https://huggingface.co/api/models");
  url.searchParams.set("search", term);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("sort", "downloads");
  url.searchParams.set("direction", "-1");
  url.searchParams.set("filter", "text-generation");
  const response = await fetch(url, {
    signal: options.signal,
    headers: { accept: "application/json", "user-agent": "WickedCode-ModelDiscovery/0.1" },
  });
  if (!response.ok) throw new Error("Hugging Face model search failed with HTTP " + response.status + ".");
  const value: unknown = await response.json();
  if (!Array.isArray(value)) throw new Error("Hugging Face returned an unexpected model catalog response.");
  return value.slice(0, limit).flatMap((entry): HuggingFaceModelCandidate[] => {
    if (!entry || typeof entry !== "object") return [];
    const model = entry as HuggingFaceApiModel;
    if (typeof model.id !== "string" || model.private === true) return [];
    const tags = Array.isArray(model.tags) ? model.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 100) : [];
    const licenseTag = tags.find((tag) => tag.startsWith("license:"));
    return [{
      id: model.id,
      downloads: typeof model.downloads === "number" ? model.downloads : 0,
      likes: typeof model.likes === "number" ? model.likes : 0,
      ...(typeof model.pipeline_tag === "string" ? { pipelineTag: model.pipeline_tag } : {}),
      ...(licenseTag ? { license: licenseTag.slice("license:".length) } : {}),
      tags,
      ...(typeof model.lastModified === "string" ? { lastModified: model.lastModified } : {}),
      modelCardUrl: "https://huggingface.co/" + model.id,
      gated: model.gated === true || typeof model.gated === "string",
    }];
  });
}

export type LocalModelRuntimeId = "ollama" | "llama.cpp";

export interface LocalRuntimeModel {
  id: string;
  ownedBy?: string;
}

export interface LocalModelRuntimeStatus {
  runtime: LocalModelRuntimeId;
  baseUrl: string;
  available: boolean;
  models: LocalRuntimeModel[];
  error?: string;
}

const LOCAL_RUNTIME_ENDPOINTS: ReadonlyArray<{ runtime: LocalModelRuntimeId; baseUrl: string; path: string }> = [
  { runtime: "ollama", baseUrl: "http://127.0.0.1:11434", path: "/api/tags" },
  { runtime: "llama.cpp", baseUrl: "http://127.0.0.1:8080", path: "/v1/models" },
];

/**
 * Checks the conventional loopback endpoints for Ollama and llama.cpp.
 * This is a read-only discovery request: it never downloads models or sends prompts.
 * Hosts and ports are fixed here to prevent arbitrary endpoint/SSRF probing.
 */
export async function discoverLocalModelRuntimes(
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<LocalModelRuntimeStatus[]> {
  const timeoutMs = Math.max(250, Math.min(Math.trunc(options.timeoutMs ?? 1500), 5000));
  return Promise.all(LOCAL_RUNTIME_ENDPOINTS.map(async (endpoint): Promise<LocalModelRuntimeStatus> => {
    const controller = new AbortController();
    const abort = () => controller.abort(options.signal?.reason);
    options.signal?.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      if (options.signal?.aborted) throw new Error("Discovery cancelled.");
      const response = await fetch(endpoint.baseUrl + endpoint.path, {
        method: "GET",
        signal: controller.signal,
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const payload: unknown = await response.json();
      const models: LocalRuntimeModel[] = [];
      if (endpoint.runtime === "ollama") {
        if (!payload || typeof payload !== "object" || !Array.isArray((payload as { models?: unknown }).models)) {
          throw new Error("Unexpected Ollama model-list response.");
        }
        for (const item of (payload as { models: unknown[] }).models) {
          if (!item || typeof item !== "object") continue;
          const model = item as { name?: unknown; model?: unknown };
          const id = typeof model.name === "string" ? model.name : model.model;
          if (typeof id === "string" && id.trim()) models.push({ id: id.trim() });
        }
      } else {
        if (!payload || typeof payload !== "object" || !Array.isArray((payload as { data?: unknown }).data)) {
          throw new Error("Unexpected llama.cpp model-list response.");
        }
        for (const item of (payload as { data: unknown[] }).data) {
          if (!item || typeof item !== "object") continue;
          const model = item as { id?: unknown; owned_by?: unknown };
          if (typeof model.id === "string" && model.id.trim()) {
            models.push({ id: model.id.trim(), ...(typeof model.owned_by === "string" ? { ownedBy: model.owned_by } : {}) });
          }
        }
      }
      return { runtime: endpoint.runtime, baseUrl: endpoint.baseUrl, available: true, models };
    } catch (error) {
      return {
        runtime: endpoint.runtime,
        baseUrl: endpoint.baseUrl,
        available: false,
        models: [],
        error: error instanceof Error ? error.message : "Local runtime unavailable.",
      };
    } finally {
      clearTimeout(timeout);
      options.signal?.removeEventListener("abort", abort);
    }
  }));
}
