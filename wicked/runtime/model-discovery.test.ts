import { describe, expect, test } from "bun:test";
import { searchHuggingFaceModels } from "./model-discovery";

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
        { id: "bad-entry" },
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
