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


  test("discovers Ollama and llama.cpp models through fixed loopback APIs", async () => {
    const original = globalThis.fetch;
    const requested: string[] = [];
    globalThis.fetch = (async (input) => {
      const url = String(input);
      requested.push(url);
      if (url.endsWith("/api/tags")) {
        return new Response(JSON.stringify({ models: [{ name: "qwen-coder:7b" }, { model: "llama3:8b" }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [{ id: "local-coder", owned_by: "llama.cpp" }] }), { status: 200 });
    }) as typeof fetch;
    try {
      const { discoverLocalModelRuntimes } = await import("./model-discovery");
      const result = await discoverLocalModelRuntimes();
      expect(requested).toEqual([
        "http://127.0.0.1:11434/api/tags",
        "http://127.0.0.1:8080/v1/models",
      ]);
      expect(result[0]).toMatchObject({ runtime: "ollama", available: true, models: [{ id: "qwen-coder:7b" }, { id: "llama3:8b" }] });
      expect(result[1]).toMatchObject({ runtime: "llama.cpp", available: true, models: [{ id: "local-coder", ownedBy: "llama.cpp" }] });
    } finally {
      globalThis.fetch = original;
    }
  });

  test("reports unavailable local runtimes without failing the whole discovery", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response("offline", { status: 503 })) as typeof fetch;
    try {
      const { discoverLocalModelRuntimes } = await import("./model-discovery");
      const result = await discoverLocalModelRuntimes();
      expect(result).toHaveLength(2);
      expect(result.every((runtime) => !runtime.available && runtime.models.length === 0)).toBe(true);
      expect(result[0].error).toContain("503");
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

