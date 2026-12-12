import { TRUSTED_MODEL_DOWNLOAD_HOSTS, type ModelDownloadDescriptor } from "./install-state";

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

export interface HuggingFaceArtifactCandidate {
  filename: string;
  sizeBytes: number;
  sha256: string;
  revision: string;
  gated: boolean;
  descriptor: ModelDownloadDescriptor;
}

interface HuggingFaceModelDetails {
  sha?: unknown;
  gated?: unknown;
  siblings?: unknown;
  tags?: unknown;
  cardData?: unknown;
}

export async function listHuggingFaceArtifacts(
  repository: string,
  options: { signal?: AbortSignal } = {},
): Promise<HuggingFaceArtifactCandidate[]> {
  const parts = repository.split("/");
  if (parts.length !== 2 || parts.some((part) => !/^[A-Za-z0-9_.-]{1,96}$/.test(part))) {
    throw new Error("Model repository must be an exact owner/name identifier.");
  }
  const url = new URL("https://huggingface.co/api/models/" + parts.map(encodeURIComponent).join("/"));
  url.searchParams.set("blobs", "true");
  const response = await fetch(url, {
    signal: options.signal,
    headers: { accept: "application/json", "user-agent": "WickedCode-ModelDiscovery/0.1" },
  });
  if (!response.ok) throw new Error("Hugging Face model metadata failed with HTTP " + response.status + ".");
  const value: unknown = await response.json();
  if (!value || typeof value !== "object") throw new Error("Hugging Face returned invalid model metadata.");
  const details = value as HuggingFaceModelDetails;
  if (typeof details.sha !== "string" || !/^[a-f0-9]{40}$/i.test(details.sha)) {
    throw new Error("Hugging Face did not return an immutable model revision.");
  }
  const revision = details.sha;
  const tags = Array.isArray(details.tags) ? details.tags.filter((tag): tag is string => typeof tag === "string") : [];
  const cardData = details.cardData && typeof details.cardData === "object" ? details.cardData as Record<string, unknown> : {};
  const licenseTag = tags.find((tag) => tag.startsWith("license:"));
  const license = typeof cardData.license === "string" ? cardData.license : licenseTag?.slice("license:".length);
  const gated = details.gated === true || typeof details.gated === "string";
  if (!Array.isArray(details.siblings)) return [];
  const allowedHosts = [...TRUSTED_MODEL_DOWNLOAD_HOSTS];
  return details.siblings.flatMap((entry): HuggingFaceArtifactCandidate[] => {
    if (!entry || typeof entry !== "object") return [];
    const file = entry as { rfilename?: unknown; size?: unknown; lfs?: unknown };
    if (typeof file.rfilename !== "string" || !/\.(gguf|safetensors|onnx|bin)$/i.test(file.rfilename)) return [];
    const lfs = file.lfs && typeof file.lfs === "object" ? file.lfs as { sha256?: unknown; size?: unknown } : {};
    const sha256 = typeof lfs.sha256 === "string" ? lfs.sha256 : undefined;
    const sizeBytes = typeof lfs.size === "number" ? lfs.size : typeof file.size === "number" ? file.size : undefined;
    if (!sha256 || !/^[a-f0-9]{64}$/i.test(sha256) || !sizeBytes || !Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) return [];
    const encodedFile = file.rfilename.split("/").map(encodeURIComponent).join("/");
    const downloadUrl = "https://huggingface.co/" + parts.map(encodeURIComponent).join("/") + "/resolve/" + revision + "/" + encodedFile;
    return [{
      filename: file.rfilename,
      sizeBytes,
      sha256,
      revision,
      gated,
      descriptor: {
        source: "huggingface",
        modelId: repository + "/" + file.rfilename,
        url: downloadUrl,
        expectedBytes: sizeBytes,
        sha256,
        ...(license ? { license } : {}),
        allowedHosts,
      },
    }];
  });
}
