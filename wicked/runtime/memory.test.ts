import { describe, expect, test } from "bun:test";
import { estimateModelMemory } from "./memory";

const gib = 1024 ** 3;

const model = {
  fileSizeBytes: 4.2 * gib,
  layers: 32,
  kvHeads: 8,
  headDimension: 128,
  contextTokens: 8192,
  kvBytesPerElement: 2,
};

describe("estimateModelMemory", () => {
  test("uses on-disk weight size and computes KV cache", () => {
    const result = estimateModelMemory(model, {
      systemRamGiB: 7.7,
      vramGiB: 9,
      gpuOffloadFraction: 1,
      runtimeOverheadGiB: 0.8,
    });
    expect(result.weightGiB).toBeCloseTo(4.2, 5);
    expect(result.kvCacheGiB).toBeCloseTo(1, 5);
    expect(result.totalGiB).toBeCloseTo(6, 5);
    expect(result.gpuAssessment).toBe("fits");
    expect(result.confidence).toBe("high");
  });

  test("KV cache grows linearly with context length", () => {
    const short = estimateModelMemory(model, { systemRamGiB: 16, vramGiB: 16 });
    const long = estimateModelMemory({ ...model, contextTokens: 16384 }, {
      systemRamGiB: 16, vramGiB: 16,
    });
    expect(long.kvCacheGiB).toBeCloseTo((short.kvCacheGiB ?? 0) * 2, 6);
  });

  test("splits CPU and GPU memory for partial offload", () => {
    const result = estimateModelMemory(model, {
      systemRamGiB: 16, vramGiB: 5, gpuOffloadFraction: 0.5,
    });
    expect(result.gpuGiB).toBeCloseTo((result.totalGiB ?? 0) * 0.5, 6);
    expect(result.systemGiB).toBeCloseTo((result.totalGiB ?? 0) * 0.5, 6);
  });

  test("does not fabricate fit when metadata is missing", () => {
    const result = estimateModelMemory({}, { systemRamGiB: 16, vramGiB: 12 });
    expect(result.totalGiB).toBeNull();
    expect(result.confidence).toBe("unknown");
    expect(result.gpuAssessment).toBe("unknown");
  });

  test("rejects invalid offload fractions", () => {
    expect(() => estimateModelMemory(model, {
      systemRamGiB: 16, vramGiB: 12, gpuOffloadFraction: 1.2,
    })).toThrow();
  });
});
