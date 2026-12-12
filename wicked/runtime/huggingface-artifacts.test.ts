import { describe, expect, test } from "bun:test";
import {
  listHuggingFaceArtifacts,
  resolveHuggingFaceArtifact,
  MAX_GGUF_ARTIFACT_BYTES,
  type HuggingFaceFetch,
} from "./huggingface-artifacts";

const sha = "a".repeat(64);
const revision = "b".repeat(40);
const size = 1024 * 1024;

function metadata(overrides: Record<string, unknown> = {}) {
  return {
    id: "acme/qwen-coder",
    sha: revision,
    tags: ["license:apache-2.0", "text-generation"],
    siblings: [
      { rfilename: "Qwen-Coder-Q4_K_M.gguf", lfs: { oid: "sha256:" + sha, size }, size },
      { rfilename: "model.safetensors", lfs: { oid: "sha256:" + sha, size }, size },
      { rfilename: "../escape.gguf", lfs: { oid: "sha256:" + sha, size }, size },
      { rfilename: "oversized.gguf", lfs: { oid: "sha256:" + sha, size: MAX_GGUF_ARTIFACT_BYTES + 1 }, size: MAX_GGUF_ARTIFACT_BYTES + 1 },
    ],
    ...overrides,
  };
}

function apiFetcher(value: unknown, redirect = "https://us.aws.cdn.hf.co/model?token=opaque"): HuggingFaceFetch {
  return async (url, init) => {
    if (url.includes("/api/models/")) {
      expect(init.method).toBe("GET");
      expect(init.redirect).toBe("error");
      return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
    }
    expect(init.method).toBe("HEAD");
    expect(init.redirect).toBe("manual");
    return new Response(null, {
      status: 302,
      headers: {
        location: redirect,
        "x-repo-commit": revision,
        "x-linked-etag": "sha256:" + sha,
        "x-linked-size": String(size),
      },
    });
  };
}

describe("verified Hugging Face GGUF artifact resolution", () => {
  test("lists only pinned, public GGUF files with LFS SHA-256 and exact sizes", async () => {
    const files = await listHuggingFaceArtifacts("acme/qwen-coder", { fetcher: apiFetcher(metadata()) });
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({
      repository: "acme/qwen-coder",
      revision,
      filename: "Qwen-Coder-Q4_K_M.gguf",
      sizeBytes: size,
      sha256: sha,
      license: "apache-2.0",
    });
  });

  test("resolves a direct signed CDN URL and pins the download descriptor", async () => {
    const result = await resolveHuggingFaceArtifact("acme/qwen-coder", "Qwen-Coder-Q4_K_M.gguf", {
      fetcher: apiFetcher(metadata()),
    });
    expect(result.descriptor.source).toBe("huggingface");
    expect(result.descriptor.expectedBytes).toBe(size);
    expect(result.descriptor.sha256).toBe(sha);
    expect(result.descriptor.allowedHosts).toContain("us.aws.cdn.hf.co");
    expect(result.descriptor.allowedHosts.every((host) => ["huggingface.co", "cas-server.xethub.hf.co", "cas-server.xethub-eu.hf.co", "transfer.xethub.hf.co", "transfer.xethub-eu.hf.co", "us.aws.cdn.hf.co", "us.gcp.cdn.hf.co", "cdn-lfs-us-1.hf.co", "cdn-lfs-eu-1.hf.co"].includes(host))).toBe(true);
    expect(result.descriptor.url).toBe("https://us.aws.cdn.hf.co/model?token=opaque");
    expect(result.candidate.revision).toBe(revision);
  });

  test("rejects private or gated repositories and unsafe filenames", async () => {
    await expect(listHuggingFaceArtifacts("acme/qwen-coder", { fetcher: apiFetcher(metadata({ gated: "auto" })) }))
      .rejects.toThrow("Gated");
    await expect(resolveHuggingFaceArtifact("acme/qwen-coder", "../model.gguf", { fetcher: apiFetcher(metadata()) }))
      .rejects.toThrow("safe GGUF");
  });

  test("rejects untrusted redirects and mismatched redirect integrity headers", async () => {
    await expect(resolveHuggingFaceArtifact("acme/qwen-coder", "Qwen-Coder-Q4_K_M.gguf", {
      fetcher: apiFetcher(metadata(), "https://evil.example/model"),
    })).rejects.toThrow("untrusted");
    const badHashFetcher: HuggingFaceFetch = async (url, init) => {
      if (url.includes("/api/models/")) {
        return new Response(JSON.stringify(metadata()), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(null, { status: 302, headers: {
        location: "https://us.aws.cdn.hf.co/model",
        "x-repo-commit": revision,
        "x-linked-etag": "sha256:" + "c".repeat(64),
        "x-linked-size": String(size),
      } });
    };
    await expect(resolveHuggingFaceArtifact("acme/qwen-coder", "Qwen-Coder-Q4_K_M.gguf", { fetcher: badHashFetcher }))
      .rejects.toThrow("SHA-256");
  });

  test("rejects invalid repository IDs and revisions without making unsafe requests", async () => {
    let calls = 0;
    const fetcher: HuggingFaceFetch = async () => {
      calls += 1;
      return new Response("{}", { status: 200 });
    };
    await expect(listHuggingFaceArtifacts("../acme/model", { fetcher })).rejects.toThrow("owner/model");
    await expect(listHuggingFaceArtifacts("acme/model", {
      fetcher: async () => new Response(JSON.stringify({ id: "acme/model", sha: "branch", siblings: [] }), { status: 200 }),
    })).rejects.toThrow("pinned 40-character");
    expect(calls).toBe(0);
  });
});
