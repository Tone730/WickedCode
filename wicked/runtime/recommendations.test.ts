import { describe, expect, test } from "bun:test";
import { recommendLocalModels } from "./recommendations";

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
