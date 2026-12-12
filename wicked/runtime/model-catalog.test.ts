import { describe, expect, test } from "bun:test";
import { findLocalModels, LOCAL_MODEL_CATALOG } from "./model-catalog";

describe("local model family catalog", () => {
  test("includes strong coding and reasoning families", () => {
    for (const id of ["qwen3-coder-family", "devstral-small-family", "deepseek-coder-family", "starcoder2-family", "dolphin-family", "community-abliterated-coder-family"]) {
      expect(LOCAL_MODEL_CATALOG.find((model) => model.id === id)).toBeDefined();
    }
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
