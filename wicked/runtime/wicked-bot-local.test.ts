import { describe, expect, test } from "bun:test";
import { createWickedBotLocalAdapter, type WickedBotFetch } from "./wicked-bot-local";

function response(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

describe("Wicked Bot local inference adapters", () => {
  test("discovers and chats with Ollama using its native API", async () => {
    const calls: Array<{ url: string; body?: Record<string, unknown> }> = [];
    const fetcher: WickedBotFetch = async (url, init) => {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : undefined;
      calls.push({ url, body });
      return url.endsWith("/api/tags")
        ? response({ models: [{ name: "qwen3:8b", details: { context_length: 32768 } }] })
        : response({ message: { content: "Hello from local." }, prompt_eval_count: 12, eval_count: 4 });
    };
    const adapter = createWickedBotLocalAdapter({ runtime: "ollama", fetcher });
    const models = await adapter.listModels();
    expect(models[0]).toMatchObject({ id: "qwen3:8b", local: true, providerId: "wicked-local-ollama" });
    const result = await adapter.generate({
      model: models[0],
      messages: [{ role: "user", content: "hello" }],
    });
    expect(result).toMatchObject({ content: "Hello from local.", usage: { inputTokens: 12, outputTokens: 4 } });
    expect(calls[0].url).toBe("http://127.0.0.1:11434/api/tags");
    expect(calls[1].url).toBe("http://127.0.0.1:11434/api/chat");
    expect(calls[1].body?.stream).toBe(false);
  });

  test("uses OpenAI-compatible endpoints for llama.cpp and LM Studio", async () => {
    const calls: string[] = [];
    const fetcher: WickedBotFetch = async (url) => {
      calls.push(url);
      if (url.endsWith("/v1/models")) return response({ data: [{ id: "local-model" }] });
      return response({ choices: [{ message: { content: "Compatible response" }, finish_reason: "stop" }] });
    };
    const adapter = createWickedBotLocalAdapter({ runtime: "llamacpp", fetcher });
    const models = await adapter.listModels();
    const result = await adapter.generate({ model: models[0], messages: [{ role: "user", content: "hi" }] });
    expect(result.content).toBe("Compatible response");
    expect(calls).toEqual([
      "http://127.0.0.1:8080/v1/models",
      "http://127.0.0.1:8080/v1/chat/completions",
    ]);
  });

  test("rejects invalid ports and models from another provider", async () => {
    expect(() => createWickedBotLocalAdapter({ runtime: "ollama", port: 80 })).toThrow("port");
    const adapter = createWickedBotLocalAdapter({ runtime: "ollama", fetcher: async () => response({ models: [] }) });
    await expect(adapter.generate({
      model: {
        id: "remote", providerId: "hosted", providerKind: "openai-compatible",
        displayName: "Remote", capabilities: ["chat"], local: false, available: true,
      },
      messages: [{ role: "user", content: "hello" }],
    })).rejects.toThrow("does not belong");
  });

  test("reports HTTP errors without hiding the provider response", async () => {
    const adapter = createWickedBotLocalAdapter({
      runtime: "ollama",
      fetcher: async () => response({ error: "bad", message: "model missing" }, 404),
    });
    await expect(adapter.listModels()).rejects.toThrow("model missing");
  });
  test("streams Ollama NDJSON chunks incrementally", async () => {
    const fetcher: WickedBotFetch = async (_url, init) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({ stream: true });
      const encoder = new TextEncoder();
      const chunks = [
        '{"message":{"content":"hello "},"done":false}\n',
        '{"message":{"content":"world"},"done":true,"prompt_eval_count":8,"eval_count":2}\n',
      ];
      return new Response(new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
          controller.close();
        },
      }), { status: 200 });
    };
    const adapter = createWickedBotLocalAdapter({ runtime: "ollama", fetcher });
    const [model] = await adapter.listModels().then((models) => models.length
      ? models : Promise.resolve([{ id: "qwen", providerId: "wicked-local-ollama", providerKind: "ollama" as const, displayName: "Qwen", capabilities: ["chat"] as const, local: true, available: true }]));
    const deltas: string[] = [];
    const result = await adapter.stream!({ model, messages: [{ role: "user", content: "hi" }] }, (delta) => deltas.push(delta));
    expect(deltas).toEqual(["hello ", "world"]);
    expect(result).toMatchObject({ content: "hello world", usage: { inputTokens: 8, outputTokens: 2 } });
  });

});
