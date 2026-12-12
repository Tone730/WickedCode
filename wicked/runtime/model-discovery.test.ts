import { describe, expect, test } from "bun:test";
import { listHuggingFaceArtifacts, searchHuggingFaceModels } from "./model-discovery";

describe("Hugging Face model discovery", () => {
  test("validates query and caps result count before network access", async () => {
    await expect(searchHuggingFaceModels(" ")).rejects.toThrow("1–128 characters");
    await expect(searchHuggingFaceModels("x".repeat(129))).rejects.toThrow("1–128 characters");
  });

  test("uses only the official Hugging Face API and filters private models", async () => {
    const original = globalThis.fetch;
    let requested = "";
    globalThis.fetch = (async (input) => {
      requested = String(input);
      return new Response(JSON.stringify([
        { id: "publisher/public-coder", downloads: 100, likes: 10, tags: ["text-generation", "license:apache-2.0", "abliterated"], private: false, gated: false },
        { id: "publisher/private-model", private: true, tags: [] },
        { downloads: 1 },
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    try {
      const results = await searchHuggingFaceModels("abliterated coder", { limit: 99 });
      expect(new URL(requested).origin).toBe("https://huggingface.co");
      expect(new URL(requested).pathname).toBe("/api/models");
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({ id: "publisher/public-coder", license: "apache-2.0", gated: false });
    } finally {
      globalThis.fetch = original;
    }
  });

  test("rejects failed API responses", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response("unavailable", { status: 503 })) as typeof fetch;
    try {
      await expect(searchHuggingFaceModels("Qwen coder")).rejects.toThrow("HTTP 503");
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("Hugging Face artifact resolution", () => {
  test("resolves exact revision, LFS size, SHA-256, and trusted redirect hosts", async () => {
    const original = globalThis.fetch;
    const revision = "a".repeat(40);
    const digest = "b".repeat(64);
    let requested = "";
    globalThis.fetch = (async (input) => {
      requested = String(input);
      return new Response(JSON.stringify({
        sha: revision,
        gated: false,
        tags: ["license:apache-2.0"],
        cardData: { license: "apache-2.0" },
        siblings: [
          { rfilename: "qwen-coder-q4.gguf", size: 1234, lfs: { sha256: digest, size: 1234 } },
          { rfilename: "README.md", size: 10 },
          { rfilename: "missing-hash.gguf", size: 99 },
        ],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    try {
      const files = await listHuggingFaceArtifacts("owner/model");
      expect(new URL(requested).origin).toBe("https://huggingface.co");
      expect(new URL(requested).searchParams.get("blobs")).toBe("true");
      expect(files).toHaveLength(1);
      expect(files[0]).toMatchObject({
        filename: "qwen-coder-q4.gguf",
        revision,
        sizeBytes: 1234,
        sha256: digest,
        gated: false,
      });
      expect(files[0].descriptor).toMatchObject({
        source: "huggingface",
        expectedBytes: 1234,
        sha256: digest,
        license: "apache-2.0",
      });
      expect(files[0].descriptor.url).toContain("/resolve/" + revision + "/qwen-coder-q4.gguf");
    } finally {
      globalThis.fetch = original;
    }
  });

  test("rejects ambiguous repository IDs and missing immutable revisions", async () => {
    await expect(listHuggingFaceArtifacts("../owner/model")).rejects.toThrow("owner/name");
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ siblings: [] }), { status: 200 })) as typeof fetch;
    try {
      await expect(listHuggingFaceArtifacts("owner/model")).rejects.toThrow("immutable model revision");
    } finally {
      globalThis.fetch = original;
    }
  });
});
