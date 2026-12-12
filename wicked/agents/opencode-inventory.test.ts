import { describe, expect, test } from "bun:test";
import {
  createOpenCodeCapabilityResolver,
  projectOpenCodeInventory,
} from "./opencode-inventory";
import type { OpenCodeModelRecord } from "./opencode-routing";

const models: OpenCodeModelRecord[] = [
  {
    providerID: "ollama",
    id: "coder",
    enabled: true,
    capabilities: { tools: true, vision: false },
    limit: { context: 16_384 },
  },
  { providerID: "ollama", id: "unknown-metadata" },
  { providerID: "vendor-custom", id: "private-model", capabilities: { tools: true }, limit: { context: 8_192 } },
  { providerID: "ollama", id: "disabled", enabled: false, capabilities: { tools: true }, limit: { context: 8_192 } },
];

describe("OpenCode live inventory adapter", () => {
  test("projects known capability metadata and preserves unknown values", () => {
    const inventory = projectOpenCodeInventory(models);
    expect(inventory).toHaveLength(3);
    expect(inventory[0]).toEqual({
      provider: "ollama",
      modelId: "coder",
      enabled: true,
      capabilities: { toolCalling: true, vision: false, contextLength: 16_384 },
    });
    expect(inventory[1]?.capabilities).toEqual({
      toolCalling: "unknown",
      vision: "unknown",
      contextLength: "unknown",
    });
  });

  test("requires explicit aliases for provider IDs outside the supported set", () => {
    expect(projectOpenCodeInventory(models).some((item) => item.modelId === "private-model")).toBe(false);
    expect(projectOpenCodeInventory(models, { providerAliases: { "vendor-custom": "custom" } })
      .some((item) => item.modelId === "private-model" && item.provider === "custom")).toBe(true);
  });

  test("resolver never promotes unknown capability metadata to support", () => {
    const resolve = createOpenCodeCapabilityResolver(models);
    expect(resolve({ provider: "ollama", modelId: "coder" })).toEqual({
      available: true, toolCalling: true, vision: false, contextLength: 16_384,
    });
    expect(resolve({ provider: "ollama", modelId: "unknown-metadata" })).toEqual({
      available: true, toolCalling: false, vision: false, contextLength: 0,
    });
  });

  test("disabled models are not considered available", () => {
    const resolve = createOpenCodeCapabilityResolver(models);
    expect(resolve({ provider: "ollama", modelId: "disabled" })?.available).toBe(false);
  });

  test("deduplicates provider/model pairs", () => {
    expect(projectOpenCodeInventory([...models, models[0]!]).filter((item) => item.modelId === "coder")).toHaveLength(1);
  });
});
