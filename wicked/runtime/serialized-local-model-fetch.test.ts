import { describe, expect, test } from "bun:test";
import { createSerializedLocalModelFetch } from "./serialized-local-model-fetch";

const baseUrl = "http://127.0.0.1:8081/v1";
const endpoint = baseUrl + "/chat/completions";
const request = (model: string, signal?: AbortSignal) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ model, messages: [{ role: "user", content: "synthetic lesson" }] }),
  signal,
});

describe("serialized local teacher inference", () => {
  test("switches one resident model sequentially and reuses the active model", async () => {
    const events: string[] = [];
    const runtime = createSerializedLocalModelFetch({
      baseUrl,
      async activateModel(model) { events.push("load:" + model); },
      async deactivateModel() { events.push("unload"); },
      async fetchImpl(_input, init) {
        const model = (JSON.parse(init?.body as string) as { model: string }).model;
        events.push("infer:" + model);
        return new Response(JSON.stringify({ choices: [{ message: { content: "lesson" } }] }), { status: 200 });
      },
    });
    const results = await Promise.all([
      runtime.fetch(endpoint, request("code-7b.gguf")),
      runtime.fetch(endpoint, request("code-7b.gguf")),
      runtime.fetch(endpoint, request("reasoning-7b.gguf")),
    ]);
    expect(results.every((response) => response.ok)).toBe(true);
    expect(events).toEqual([
      "load:code-7b.gguf", "infer:code-7b.gguf",
      "infer:code-7b.gguf",
      "load:reasoning-7b.gguf", "infer:reasoning-7b.gguf",
    ]);
    expect(runtime.getActiveModel()).toBe("reasoning-7b.gguf");
    await runtime.close();
    expect(events.at(-1)).toBe("unload");
    expect(runtime.getActiveModel()).toBeNull();
  });

  test("does not start inference for a request cancelled while queued", async () => {
    let activations = 0;
    const runtime = createSerializedLocalModelFetch({
      baseUrl,
      async activateModel() { activations++; },
      async fetchImpl() { return new Response("ok"); },
    });
    const controller = new AbortController();
    controller.abort();
    await expect(runtime.fetch(endpoint, request("code-7b.gguf", controller.signal))).rejects.toMatchObject({ name: "AbortError" });
    expect(activations).toBe(0);
    await runtime.close();
  });

  test("rejects remote URLs, alternate paths, and non-POST requests", async () => {
    const runtime = createSerializedLocalModelFetch({
      baseUrl,
      async activateModel() {},
      async fetchImpl() { return new Response("ok"); },
    });
    await expect(runtime.fetch("https://example.com/v1/chat/completions", request("code.gguf"))).rejects.toThrow("configured local");
    await expect(runtime.fetch(baseUrl + "/models", request("code.gguf"))).rejects.toThrow("configured local");
    await expect(runtime.fetch(endpoint, { method: "GET" })).rejects.toThrow("requires POST");
    await runtime.close();
  });

  test("rejects malformed bodies and unsafe model identifiers", async () => {
    const runtime = createSerializedLocalModelFetch({
      baseUrl,
      async activateModel() {},
      async fetchImpl() { return new Response("ok"); },
    });
    await expect(runtime.fetch(endpoint, { method: "POST", body: "not-json" })).rejects.toThrow("valid JSON");
    await expect(runtime.fetch(endpoint, request("../secret.gguf"))).rejects.toThrow("invalid");
    await runtime.close();
  });

  test("close waits for an active request, unloads once, and rejects later calls", async () => {
    const events: string[] = [];
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => { release = resolve; });
    const runtime = createSerializedLocalModelFetch({
      baseUrl,
      async activateModel(model) { events.push("load:" + model); },
      async deactivateModel() { events.push("unload"); },
      async fetchImpl() { await barrier; events.push("response"); return new Response("ok"); },
    });
    const pending = runtime.fetch(endpoint, request("code.gguf"));
    await Promise.resolve();
    await Promise.resolve();
    const closing = runtime.close();
    release();
    await pending;
    await closing;
    expect(events).toEqual(["load:code.gguf", "response", "unload"]);
    await expect(runtime.fetch(endpoint, request("code.gguf"))).rejects.toThrow("closed");
  });

  test("rejects non-loopback or credential-bearing base URLs", () => {
    expect(() => createSerializedLocalModelFetch({
      baseUrl: "https://127.0.0.1:8081/v1",
      async activateModel() {},
    })).toThrow("loopback");
    expect(() => createSerializedLocalModelFetch({
      baseUrl: "http://user:pass@127.0.0.1:8081/v1",
      async activateModel() {},
    })).toThrow("loopback");
  });
});
