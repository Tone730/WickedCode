import { describe, expect, test } from "bun:test";
import { findLocalModels, LOCAL_MODEL_CATALOG } from "./model-catalog";

describe("local model family catalog", () => {
  test("keeps catalog IDs unique so presets cannot shadow one another", () => {
    const ids = LOCAL_MODEL_CATALOG.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("includes strong coding and reasoning families", () => {
    for (const id of ["qwen3-coder-family", "qwen25-coder-family", "qwen35-small-family", "smollm-family", "phi-mini-family", "minicpm-family", "olmo-family", "granite-instruct-family", "ministral-family", "lfm-family", "nemotron-family", "rwkv-family", "mamba-family", "jamba-family", "gemma3-family", "llama32-family", "tinyllama-family", "codegemma-family", "yicoder-family", "internlm-family", "opencoder-family", "falcon3-family", "deepseek-v2-family", "codeqwen-family", "devstral-small-family", "deepseek-coder-family", "starcoder2-family", "dolphin-family", "community-abliterated-coder-family"]) {
      expect(LOCAL_MODEL_CATALOG.find((model) => model.id === id)).toBeDefined();
    }
  });

  test("records model sizes and license caveats for new families", () => {
    for (const id of ["qwen25-coder-family", "smollm-family", "phi-mini-family", "lfm-family", "nemotron-family", "gemma3-family", "llama32-family", "tinyllama-family", "codegemma-family", "yicoder-family", "internlm-family", "opencoder-family", "falcon3-family", "deepseek-v2-family", "codeqwen-family"]) {
      const model = LOCAL_MODEL_CATALOG.find((entry) => entry.id === id);
      expect(model).toBeDefined();
      expect(model?.modelSizes).toBeDefined();
      expect(model?.licenseSummary).toBeDefined();
    }
    expect(LOCAL_MODEL_CATALOG.find((entry) => entry.id === "lfm-family")?.licenseSummary).toContain("review");
    expect(LOCAL_MODEL_CATALOG.find((entry) => entry.id === "nemotron-family")?.licenseSummary).toContain("review");
  });

  test("filters by task without claiming unverified artifact readiness", () => {
    const coding = findLocalModels("coding");
    expect(coding.length).toBeGreaterThan(5);
    for (const model of coding) {
      expect(model.sources.length).toBeGreaterThan(0);
      expect(model.notes.length).toBeGreaterThan(0);
    }
  });
});
