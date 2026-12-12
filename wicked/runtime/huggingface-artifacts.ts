import type { ModelDownloadDescriptor } from "./install-state";

const MODEL_API = "https://huggingface.co/api/models/";
const HUB_HOSTS = new Set([
  "huggingface.co",
  "cas-server.xethub.hf.co",
  "cas-server.xethub-eu.hf.co",
  "transfer.xethub.hf.co",
  "transfer.xethub-eu.hf.co",
  "us.aws.cdn.hf.co",
  "us.gcp.cdn.hf.co",
  "cdn-lfs-us-1.hf.co",
  "cdn-lfs-eu-1.hf.co",
]);
export const MAX_GGUF_ARTIFACT_BYTES = 20 * 1024 * 1024 * 1024;

interface ApiSibling {
  rfilename?: unknown;
  size?: unknown;
  lfs?: { oid?: unknown; size?: unknown };
}
interface ApiModel {
  id?: unknown;
  sha?: unknown;
  private?: unknown;
  gated?: unknown;
  tags?: unknown;
  siblings?: unknown;
}

export interface HuggingFaceArtifactCandidate {
  repository: string;
  revision: string;
  filename: string;
  sizeBytes: number;
  sha256: string;
  license?: string;
}

export interface ResolvedHuggingFaceArtifact {
  candidate: HuggingFaceArtifactCandidate;
  descriptor: ModelDownloadDescriptor;
}

export type HuggingFaceFetch = (url: string, init: RequestInit) => Promise<Response>;

function validRepository(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}\/[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(value);
}

function validFilename(value: string): boolean {
  if (!value || value.length > 512 || value.includes("\\") || !/\.gguf$/i.test(value)) return false;
  return value.split("/").every((part) => part.length > 0 && part !== "." && part !== "..");
}

function sha256FromLfs(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^sha256:([a-f0-9]{64})$/i.exec(value);
  return match?.[1].toLowerCase();
}

function licenseFromTags(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  const tag = value.find((item): item is string => typeof item === "string" && item.startsWith("license:"));
  return tag?.slice("license:".length);
}

async function readModel(
  repository: string,
  fetcher: HuggingFaceFetch,
  signal?: AbortSignal,
): Promise<{ revision: string; siblings: ApiSibling[]; license?: string }> {
  if (!validRepository(repository)) throw new Error("Hugging Face repository must use the owner/model format.");
  const path = repository.split("/").map(encodeURIComponent).join("/");
  const url = new URL(path, MODEL_API);
  url.searchParams.set("blobs", "true");
  const response = await fetcher(url.toString(), {
    method: "GET",
    redirect: "error",
    signal,
    headers: { accept: "application/json", "user-agent": "WickedCode-ModelInstaller/0.1" },
  });
  if (!response.ok) throw new Error("Hugging Face model metadata failed with HTTP " + response.status + ".");
  const value: unknown = await response.json();
  if (!value || typeof value !== "object") throw new Error("Hugging Face returned invalid model metadata.");
  const model = value as ApiModel;
  if (model.id !== repository) throw new Error("Hugging Face model identity did not match the requested repository.");
  if (model.private === true) throw new Error("Private Hugging Face repositories are not supported by the public model installer.");
  if (model.gated === true || typeof model.gated === "string") {
    throw new Error("Gated Hugging Face repositories require authentication and cannot be installed by the public downloader.");
  }
  if (typeof model.sha !== "string" || !/^[a-f0-9]{40}$/i.test(model.sha)) {
    throw new Error("Hugging Face did not return a pinned 40-character model revision.");
  }
  if (!Array.isArray(model.siblings)) throw new Error("Hugging Face model metadata did not include repository files.");
  return { revision: model.sha.toLowerCase(), siblings: model.siblings as ApiSibling[], license: licenseFromTags(model.tags) };
}

export async function listHuggingFaceArtifacts(
  repository: string,
  options: { limit?: number; signal?: AbortSignal; fetcher?: HuggingFaceFetch } = {},
): Promise<HuggingFaceArtifactCandidate[]> {
  const fetcher = options.fetcher ?? fetch;
  const model = await readModel(repository, fetcher, options.signal);
  const limit = Math.max(1, Math.min(Math.trunc(options.limit ?? 50), 100));
  const results: HuggingFaceArtifactCandidate[] = [];
  for (const sibling of model.siblings) {
    if (typeof sibling.rfilename !== "string" || !validFilename(sibling.rfilename)) continue;
    const sha256 = sha256FromLfs(sibling.lfs?.oid);
    const sizeBytes = sibling.lfs?.size ?? sibling.size;
    if (!sha256 || typeof sizeBytes !== "number" || !Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) continue;
    if (sizeBytes > MAX_GGUF_ARTIFACT_BYTES) continue;
    results.push({
      repository,
      revision: model.revision,
      filename: sibling.rfilename,
      sizeBytes,
      sha256,
      ...(model.license ? { license: model.license } : {}),
    });
    if (results.length >= limit) break;
  }
  return results;
}

export async function resolveHuggingFaceArtifact(
  repository: string,
  filename: string,
  options: { signal?: AbortSignal; fetcher?: HuggingFaceFetch } = {},
): Promise<ResolvedHuggingFaceArtifact> {
  if (!validFilename(filename)) throw new Error("Only safe GGUF artifact paths can be installed.");
  const fetcher = options.fetcher ?? fetch;
  const candidates = await listHuggingFaceArtifacts(repository, { limit: 100, signal: options.signal, fetcher });
  const candidate = candidates.find((item) => item.filename === filename);
  if (!candidate) throw new Error("The requested GGUF file has no verified SHA-256 and size in the pinned repository revision.");

  const encodedRepo = repository.split("/").map(encodeURIComponent).join("/");
  const encodedFile = filename.split("/").map(encodeURIComponent).join("/");
  const url = "https://huggingface.co/" + encodedRepo + "/resolve/" + candidate.revision + "/" + encodedFile;
  const response = await fetcher(url, {
    method: "HEAD",
    redirect: "manual",
    signal: options.signal,
    headers: { accept: "application/octet-stream", "user-agent": "WickedCode-ModelInstaller/0.1" },
  });

  let downloadUrl = url;
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (!location) throw new Error("Hugging Face download redirect did not include a location.");
    downloadUrl = new URL(location, url).toString();
  } else if (response.status !== 200 && response.status !== 206) {
    throw new Error("Hugging Face artifact resolution failed with HTTP " + response.status + ".");
  }
  const responseRevision = response.headers.get("x-repo-commit");
  if (responseRevision && responseRevision.toLowerCase() !== candidate.revision) {
    throw new Error("Hugging Face download redirect revision did not match the pinned model revision.");
  }
  const linkedEtag = response.headers.get("x-linked-etag");
  if (linkedEtag) {
    const normalizedEtag = linkedEtag.trim().replace(/^"|"$/g, "").replace(/^sha256:/i, "");
    if (normalizedEtag.toLowerCase() !== candidate.sha256) {
      throw new Error("Hugging Face download redirect SHA-256 did not match repository metadata.");
    }
  }
  const linkedSize = response.headers.get("x-linked-size");
  if (linkedSize && (!/^\\d+$/.test(linkedSize) || Number(linkedSize) !== candidate.sizeBytes)) {
    throw new Error("Hugging Face download redirect size did not match repository metadata.");
  }
  await response.body?.cancel().catch(() => undefined);

  const parsed = new URL(downloadUrl);
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    (parsed.port && parsed.port !== "443") ||
    !HUB_HOSTS.has(parsed.hostname.toLowerCase())
  ) {
    throw new Error("Hugging Face redirected the artifact to an untrusted download host.");
  }

  const modelId = repository + "@" + candidate.revision + ":" + filename;
  if (modelId.length > 256) throw new Error("Resolved model artifact identity is too long.");
  return {
    candidate,
    descriptor: {
      source: "huggingface",
      modelId,
      url: downloadUrl,
      expectedBytes: candidate.sizeBytes,
      sha256: candidate.sha256,
      license: candidate.license,
      allowedHosts: [parsed.hostname.toLowerCase()],
    },
  };
}
