import { describe, expect, test } from "bun:test";
import { discoverLocalModels, discoverRuntimeModels, parseRuntimeModels } from "./discovery";

describe("llama.cpp custom port", () => {
  test("uses a validated loopback port", async () => {
    let requested = "";
    const result = await discoverRuntimeModels("llamacpp", {
      llamacppPort: 9090,
      fetcher: async (url) => { requested = url; return new Response(JSON.stringify({ data: [{ id: "qwen-local" }] }), { status: 200 }); },
    });
    expect(requested).toBe("http://127.0.0.1:9090/v1/models");
    expect(result.models[0]?.id).toBe("qwen-local");
  });
});

describe("local model discovery", () => {
  test("parses Ollama tags and model metadata", () => {
    const models = parseRuntimeModels("ollama", {
      models: [{
        name: "qwen2.5-coder:7b",
        size: 4_200_000_000,
        digest: "sha256:abc",
        capabilities: ["completion", "tools"],
        details: { family: "qwen2", parameter_size: "7.6B", quantization_level: "Q4_K_M" },
      }],
    });
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({
      id: "qwen2.5-coder:7b",
      runtime: "ollama",
      sizeBytes: 4_200_000_000,
      parameterSize: "7.6B",
      quantization: "Q4_K_M",
    });
  });

  test("parses LM Studio model list without assuming every model is loaded", () => {
    const models = parseRuntimeModels("lmstudio", {
      data: [
        { key: "local-model", display_name: "Local Model", type: "llm", max_context_length: 8192, loaded_instances: [{}] },
        { id: "another-model", type: "llm" },
      ],
    });
    expect(models).toHaveLength(2);
    expect(models[0]).toMatchObject({ id: "local-model", loaded: true, contextLength: 8192 });
    expect(models[1]?.loaded).toBe(false);
  });

  test("queries only runtime-selected loopback endpoints", async () => {
    const urls: string[] = [];
    const fetcher = async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ models: [] }), { status: 200 });
    };
    const results = await discoverLocalModels({ fetcher });
    expect(urls).toContain("http://127.0.0.1:11434/api/tags");
    expect(urls).toContain("http://127.0.0.1:1234/api/v1/models");
    expect(urls).toContain("http://127.0.0.1:8080/v1/models");
    expect(results.every((result) => result.available)).toBe(true);
  });

  test("parses llama.cpp OpenAI-compatible model inventory without inventing capabilities", () => {
    const models = parseRuntimeModels("llamacpp", {
      object: "list",
      data: [{ id: "qwen-coder-q4", object: "model", owned_by: "llama.cpp", meta: { n_ctx: 8192 } }],
    });
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({
      id: "qwen-coder-q4",
      runtime: "llamacpp",
      loaded: true,
      contextLength: 8192,
      capabilities: [],
    });
  });

  test("ignores malformed llama.cpp model entries", () => {
    expect(parseRuntimeModels("llamacpp", { data: [null, {}, { id: 42 }] })).toEqual([]);
  });

  test("reports unavailable runtime cleanly", async () => {
    const result = await discoverRuntimeModels("ollama", {
      fetcher: async () => new Response("offline", { status: 503 }),
    });
    expect(result.available).toBe(false);
    expect(result.models).toHaveLength(0);
    expect(result.error).toContain("503");
  });

  test("ignores malformed entries", () => {
    expect(parseRuntimeModels("ollama", { models: [null, {}, { name: 42 }] })).toEqual([]);
  });
});


describe("additional OpenAI-compatible local runtimes", () => {
  test.each([
    ["vllm", "http://127.0.0.1:8000/v1/models"],
    ["jan", "http://127.0.0.1:1337/v1/models"],
    ["koboldcpp", "http://127.0.0.1:5001/v1/models"],
  ] as const)("discovers %s through its fixed loopback endpoint", async (runtime, expectedUrl) => {
    let requested = "";
    const result = await discoverRuntimeModels(runtime, {
      fetcher: async (url) => {
        requested = url;
        return new Response(JSON.stringify({
          object: "list",
          data: [{ id: "local-coder", object: "model", owned_by: runtime, meta: { n_ctx: 8192 } }],
        }), { status: 200 });
      },
    });
    expect(requested).toBe(expectedUrl);
    expect(result).toMatchObject({
      runtime,
      available: true,
      models: [{ id: "local-coder", runtime, loaded: true, contextLength: 8192, capabilities: [] }],
    });
  });

  test("reports a failed additional runtime independently", async () => {
    const results = await Promise.all([
      discoverRuntimeModels("vllm", { fetcher: async () => new Response("offline", { status: 503 }) }),
      discoverRuntimeModels("jan", { fetcher: async () => new Response("offline", { status: 503 }) }),
      discoverRuntimeModels("koboldcpp", { fetcher: async () => new Response("offline", { status: 503 }) }),
    ]);
    expect(results.every((result) => !result.available && result.models.length === 0)).toBe(true);
  });
});

describe("LocalAI discovery", () => {
  test("requires the LocalAI readiness endpoint before reading its model inventory", async () => {
    const urls: string[] = [];
    const result = await discoverRuntimeModels("localai", {
      fetcher: async (url) => {
        urls.push(url);
        if (url.endsWith("/readyz")) return new Response("ready", { status: 200 });
        return new Response(JSON.stringify({ object: "list", data: [{ id: "qwen-local" }] }), { status: 200 });
      },
    });
    expect(urls).toEqual(["http://127.0.0.1:8080/readyz", "http://127.0.0.1:8080/v1/models"]);
    expect(result).toMatchObject({ runtime: "localai", available: true, models: [{ id: "qwen-local", runtime: "localai", capabilities: [] }] });
  });

  test("does not misidentify another OpenAI-compatible server without LocalAI readiness", async () => {
    const result = await discoverRuntimeModels("localai", {
      fetcher: async () => new Response("not found", { status: 404 }),
    });
    expect(result.available).toBe(false);
    expect(result.models).toEqual([]);
  });

  test("validates custom LocalAI ports and keeps requests on loopback", async () => {
    const urls: string[] = [];
    await discoverRuntimeModels("localai", {
      localaiPort: 9091,
      fetcher: async (url) => { urls.push(url); return new Response(url.endsWith("/readyz") ? "ready" : JSON.stringify({ data: [] }), { status: 200 }); },
    });
    expect(urls).toEqual(["http://127.0.0.1:9091/readyz", "http://127.0.0.1:9091/v1/models"]);
  });
});

describe("discoverLocalModels port forwarding", () => {
  test("passes the custom LocalAI port into its loopback readiness and model checks", async () => {
    const urls: string[] = [];
    const runtimes = await discoverLocalModels({
      localaiPort: 9091,
      fetcher: async (url) => {
        urls.push(url);
        if (url === "http://127.0.0.1:9091/readyz") return new Response("ready", { status: 200 });
        if (url === "http://127.0.0.1:9091/v1/models") return new Response(JSON.stringify({ data: [{ id: "localai-test" }] }), { status: 200 });
        return new Response("offline", { status: 503 });
      },
    });
    expect(urls).toContain("http://127.0.0.1:9091/readyz");
    expect(urls).toContain("http://127.0.0.1:9091/v1/models");
    expect(runtimes.find((runtime) => runtime.runtime === "localai")).toMatchObject({ available: true, models: [{ id: "localai-test" }] });
  });
});
