import { describe, expect, test } from "bun:test";
import {
  createTrainingCheckpointDownloadPlan,
  getTrainingCheckpoint,
  listTrainingCheckpoints,
} from "./training-checkpoint-catalog";

describe("pinned training checkpoint catalog", () => {
  test("contains only immutable, ungated Apache-2.0 Safetensors checkpoints", () => {
    const checkpoints = listTrainingCheckpoints();
    expect(checkpoints.length).toBeGreaterThanOrEqual(2);
    for (const checkpoint of checkpoints) {
      expect(checkpoint.revision).toMatch(/^[a-f0-9]{40}$/);
      expect(checkpoint.license).toBe("apache-2.0");
      expect(checkpoint.format).toBe("safetensors");
      expect(checkpoint.gated).toBe(false);
      expect(checkpoint.trustRemoteCode).toBe(false);
      expect(checkpoint.allowPatterns).toContain("*.safetensors");
      expect(checkpoint.allowPatterns).toContain("*.json");
    }
  });

  test("resolves the Qwen coder training checkpoint to a fixed upstream revision", () => {
    const checkpoint = getTrainingCheckpoint("qwen2.5-coder-1.5b-instruct");
    expect(checkpoint.repository).toBe("Qwen/Qwen2.5-Coder-1.5B-Instruct");
    expect(checkpoint.revision).toBe("2e1fd397ee46e1388853d2af2c993145b0f1098a");
  });

  test("builds a download plan without accepting arbitrary repository URLs", () => {
    const plan = createTrainingCheckpointDownloadPlan("smollm2-1.7b-instruct");
    expect(plan.repository).toBe("HuggingFaceTB/SmolLM2-1.7B-Instruct");
    expect(plan.revision).toBe("31b70e2e869a7173562077fd711b654946d38674");
    expect(plan.trustRemoteCode).toBe(false);
    expect(plan.allowPatterns).not.toContain("*.bin");
  });

  test("rejects unknown checkpoint IDs", () => {
    expect(() => getTrainingCheckpoint("https://example.com/model")).toThrow("Unknown training checkpoint");
  });
});
