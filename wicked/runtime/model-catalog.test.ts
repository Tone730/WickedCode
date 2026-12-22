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

  test("includes the three Wicked730 family models with honest hardware and artifact metadata", () => {
    const code = LOCAL_MODEL_CATALOG.find((model) => model.id === "wicked730-code-family");
    const deep = LOCAL_MODEL_CATALOG.find((model) => model.id === "wicked730-deep-family");
    const vision = LOCAL_MODEL_CATALOG.find((model) => model.id === "wicked730-vision-family");
    expect(code?.modelIds?.[0]).toContain("qwen3-coder-abliterated");
    expect(code?.quantizedSizeGB).toBeGreaterThan(18);
    expect(code?.hardwareNotes).toContain("not a fit");
    expect(deep?.modelIds?.[1]).toContain(":14b");
    expect(deep?.licenseSummary).toContain("verification");
    expect(vision?.tasks).toContain("vision");
    expect(vision?.modelIds?.[0]).toContain("qwen2.5-vl-abliterated");
  });

  test("exposes vision capability and exact Wicked730 model IDs to Model Hub consumers", async () => {
    const { buildModelHub } = await import("./model-hub");
    const rows = buildModelHub();
    const vision = rows.find((row) => row.key === "catalog:wicked730-vision-family");
    const code = rows.find((row) => row.key === "catalog:wicked730-code-family");
    expect(vision?.vision).toBe("yes");
    expect(vision?.modelIds?.[0]).toContain("qwen2.5-vl-abliterated");
    expect(code?.recommendedContext).toBe(32768);
  });

  test("identifies the three keyless GGUF checkpoints bundled in the desktop payload", () => {
    const qwen = LOCAL_MODEL_CATALOG.find((model) => model.id === "qwen25-coder-family");
    const smollm = LOCAL_MODEL_CATALOG.find((model) => model.id === "smollm-family");
    expect(qwen?.modelIds).toContain("Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF");
    expect(qwen?.modelIds).toContain("Qwen/Qwen2.5-0.5B-Instruct-GGUF");
    expect(smollm?.modelIds).toContain("HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF");
    expect(qwen?.licenseSummary).toContain("Apache-2.0");
    expect(smollm?.licenseSummary).toContain("Apache-2.0");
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
