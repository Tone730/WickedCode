import { describe, expect, test } from "bun:test";
import { readProviderModels } from "./inventory";

describe("GUI Model Hub provider inventory", () => {
  test("normalizes provider model maps and sorts stable selections", () => {
    expect(readProviderModels({
      all: [
        { id: "ollama", models: { "z-coder": {}, "a-coder": {} } },
        { id: "openai", models: { "gpt-code": {} } },
      ],
    })).toEqual([
      { provider: "ollama", modelId: "a-coder" },
      { provider: "ollama", modelId: "z-coder" },
      { provider: "openai", modelId: "gpt-code" },
    ]);
  });

  test("supports provider aliases in response shape and excludes disabled models", () => {
    expect(readProviderModels({
      providers: [{
        providerID: "custom-local",
        models: {
          ready: { enabled: true },
          disabledStatus: { status: "disabled" },
          disabledFlag: { disabled: true },
          disabledEnabled: { enabled: false },
        },
      }],
    })).toEqual([{ provider: "custom-local", modelId: "ready" }]);
  });

  test("ignores malformed entries and deduplicates repeated providers", () => {
    expect(readProviderModels({
      all: [
        null,
        { models: { missingProvider: {} } },
        { id: "ollama", models: { coder: {} } },
        { id: "ollama", models: { coder: {} } },
      ],
    })).toEqual([{ provider: "ollama", modelId: "coder" }]);
  });

  test("returns an empty list for unknown API payloads", () => {
    expect(readProviderModels(null)).toEqual([]);
    expect(readProviderModels({ all: "not-an-array" })).toEqual([]);
  });
});
