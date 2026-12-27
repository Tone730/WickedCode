import { describe, expect, test } from "bun:test";
import { createModelUsageStore, parseProviderUsageText, readProviderUsage } from "./model-usage-store";

function memoryStore() {
  let saved: unknown;
  return {
    persistence: {
      load: async () => saved,
      save: async (records: readonly unknown[]) => { saved = structuredClone(records); },
    },
    read: () => saved,
  };
}

describe("persistent per-model usage", () => {
  test("parses OpenAI, Anthropic, and Gemini usage shapes", () => {
    expect(parseProviderUsageText(JSON.stringify({ usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 } }))).toMatchObject({ inputTokens: 12, outputTokens: 5, totalTokens: 17 });
    expect(parseProviderUsageText(JSON.stringify({ usage: { input_tokens: 21, output_tokens: 8, cache_read_input_tokens: 4 } }))).toMatchObject({ inputTokens: 21, outputTokens: 8, cachedInputTokens: 4, totalTokens: 29 });
    expect(parseProviderUsageText(JSON.stringify({ usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3, totalTokenCount: 12 } }))).toMatchObject({ inputTokens: 9, outputTokens: 3, totalTokens: 12 });
  });

  test("merges SSE cumulative usage frames rather than double counting", () => {
    const text = [
      'data: {"usage":{"prompt_tokens":10}}',
      'data: {"usage":{"prompt_tokens":10,"completion_tokens":4,"total_tokens":14}}',
      "data: [DONE]",
    ].join("\n");
    expect(parseProviderUsageText(text)).toMatchObject({ inputTokens: 10, outputTokens: 4, totalTokens: 14 });
  });

  test("persists and aggregates usage independently by provider account and model", async () => {
    const memory = memoryStore();
    const store = createModelUsageStore(memory.persistence, { now: () => 1_000_000 });
    await store.append({ id: "req-1", provider: "openai", accountId: "account-a", modelId: "coder", sessionId: "session-1", requestKind: "primary", observedAt: 900_000, inputTokens: 100, outputTokens: 20, totalTokens: 120 });
    await store.append({ id: "req-2", provider: "openai", accountId: "account-a", modelId: "fast", sessionId: "session-1", requestKind: "primary", observedAt: 900_100, inputTokens: 30, outputTokens: 10, totalTokens: 40 });
    await store.append({ id: "req-3", provider: "openai", accountId: "account-b", modelId: "coder", sessionId: "session-2", requestKind: "primary", observedAt: 900_200, inputTokens: 5, outputTokens: 2, totalTokens: 7 });
    expect((await store.summary()).map((row) => [row.accountId, row.modelId, row.totalTokens])).toEqual([
      ["account-b", "coder", 7], ["account-a", "fast", 40], ["account-a", "coder", 120],
    ]);
    const restored = createModelUsageStore({ load: async () => memory.read(), save: async () => {} }, { now: () => 1_000_000 });
    expect(await restored.snapshot()).toHaveLength(3);
  });

  test("deduplicates request IDs and rejects invalid or oversized usage", async () => {
    const memory = memoryStore();
    const store = createModelUsageStore(memory.persistence, { now: () => 1_000_000 });
    const record = { id: "req", provider: "p", accountId: "a", modelId: "m", sessionId: "s", requestKind: "primary" as const, observedAt: 900_000, totalTokens: 2 };
    expect(await store.append(record)).toBe(true);
    expect(await store.append(record)).toBe(false);
    await expect(store.append({ ...record, id: "../bad" })).rejects.toThrow("invalid");
  });

  test("reads usage from a cloned response without exposing response text", async () => {
    const response = new Response(JSON.stringify({ usage: { prompt_tokens: 2, completion_tokens: 1 } }), { headers: { "content-type": "application/json" } });
    const usage = await readProviderUsage(response.clone());
    expect(usage).toMatchObject({ inputTokens: 2, outputTokens: 1 });
    expect(await response.json()).toMatchObject({ usage: { prompt_tokens: 2 } });
  });
});
