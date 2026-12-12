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

