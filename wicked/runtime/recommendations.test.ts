import { describe, expect, test } from "bun:test";
import { recommendLocalModels, rankLocalModelRecommendations } from "./recommendations";

describe("recommendLocalModels", () => {
  test("keeps readiness unknown until a concrete artifact is described", () => {
    const results = recommendLocalModels({
      platform: "windows",
      systemMemoryGiB: 16,
      gpu: { vendor: "amd", memoryGiB: 12 },
      availableBackends: ["cpu"],
      localServers: ["ollama"],
    }, "coding");
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((item) => item.readiness === "unknown")).toBe(true);
    expect(results.every((item) => item.backend === "cpu")).toBe(true);
  });


  test("ranks concrete fit evidence ahead of unknown and oversized estimates", () => {
    const base = recommendLocalModels({
      platform: "windows",
      systemMemoryGiB: 32,
      gpu: { vendor: "nvidia", memoryGiB: 24 },
      availableBackends: ["cuda", "cpu"],
      localServers: ["ollama"],
    }, "coding", {
      "starcoder2-family": {
        fileSizeBytes: 3 * 1024 ** 3,
        layers: 32,
        kvHeads: 8,
        headDimension: 128,
        contextTokens: 4096,
        kvBytesPerElement: 2,
      },
      "qwen3-coder-family": {
        fileSizeBytes: 30 * 1024 ** 3,
        layers: 64,
        kvHeads: 8,
        headDimension: 128,
        contextTokens: 32768,
        kvBytesPerElement: 2,
      },
    });
    const ranked = rankLocalModelRecommendations(base);
    expect(ranked[0].readiness).toBe("fits");
    expect(ranked[ranked.length - 1].readiness).toBe("exceeds");
    expect(rankLocalModelRecommendations(ranked).map((item) => item.model.id))
      .toEqual(ranked.map((item) => item.model.id));
    expect(base[0].model.id).not.toBe(ranked[0].model.id);
  });

  test("uses artifact metadata for an actual memory assessment", () => {
    const results = recommendLocalModels({
      platform: "windows",
      systemMemoryGiB: 32,
      gpu: { vendor: "nvidia", memoryGiB: 24 },
      availableBackends: ["cuda", "cpu"],
      localServers: ["llamacpp"],
    }, "coding", {
      "starcoder2-family": {
        fileSizeBytes: 3 * 1024 ** 3,
        layers: 32,
        kvHeads: 8,
        headDimension: 128,
        contextTokens: 4096,
        kvBytesPerElement: 2,
      },
    });
    const starcoder = results.find((item) => item.model.id === "starcoder2-family");
    expect(starcoder?.readiness).toBe("fits");
    expect(starcoder?.backend).toBe("cuda");
  });
});
