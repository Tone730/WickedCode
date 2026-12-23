import { describe, expect, test } from "bun:test";
import { runStudentTraining, type StudentAdapter, type StudentTrainingExample } from "./student-training-pipeline";

const previous: StudentAdapter = {
  id: "student-v1",
  artifactPath: "adapters/student-v1.gguf",
  sha256: "a".repeat(64),
  createdAt: 1,
};
const candidate: StudentAdapter = {
  id: "student-v2",
  artifactPath: "adapters/student-v2.gguf",
  sha256: "b".repeat(64),
  createdAt: 2,
};
function examples(count = 20): StudentTrainingExample[] {
  return Array.from({ length: count }, (_, index) => ({
    id: "example-" + index,
    prompt: "Synthetic prompt " + index,
    expected: "Expected verified answer " + index,
    qualityScore: 0.95,
    source: "approved-synthetic" as const,
  }));
}
const baseline = { overall: 0.8, metrics: { coding: 0.8, reasoning: 0.8 }, sampleCount: 100 };
const improved = { overall: 0.83, metrics: { coding: 0.82, reasoning: 0.81 }, sampleCount: 100 };
const ready = () => ({
  backend: "test-cpu",
  device: "cpu" as const,
  ready: true,
  availableRamMiB: 8_192,
  requiredRamMiB: 4_096,
  availableVramMiB: 0,
  requiredVramMiB: 0,
});

describe("opt-in student adapter training", () => {
  test("is disabled unless the user explicitly opts in", async () => {
    let trained = false;
    const result = await runStudentTraining({
      examples: examples(),
      backend: { async checkReadiness() { return ready(); }, async train() { trained = true; return candidate; } },
      benchmark: { async evaluate() { return baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() {}, async restore() {} },
    });
    expect(result.status).toBe("disabled");
    expect(trained).toBe(false);
  });

  test("defers training before benchmarks when the backend memory budget is not met", async () => {
    let trained = false;
    let benchmarked = false;
    const result = await runStudentTraining({
      enabled: true,
      examples: examples(),
      backend: {
        async checkReadiness() {
          return {
            backend: "optional-local-lora",
            device: "amd" as const,
            ready: true,
            availableRamMiB: 16_384,
            requiredRamMiB: 32_768,
            availableVramMiB: 12_288,
            requiredVramMiB: 16_384,
          };
        },
        async train() { trained = true; return candidate; },
      },
      benchmark: { async evaluate() { benchmarked = true; return baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() {}, async restore() {} },
    });
    expect(result.status).toBe("deferred");
    expect(trained).toBe(false);
    expect(benchmarked).toBe(false);
    if (result.status === "deferred") expect(result.device).toBe("amd");
  });

  test("defers when a backend omits the mandatory hardware preflight", async () => {
    let trained = false;
    const backend = {
      async train() { trained = true; return candidate; },
    } as unknown as import("./student-training-pipeline").StudentTrainingBackend;
    const result = await runStudentTraining({
      enabled: true, examples: examples(), backend,
      benchmark: { async evaluate() { return baseline; } },
      adapters: { async getActive() { return null; }, async verify() { return true; },
        async promote() {}, async restore() {} },
    });
    expect(result.status).toBe("deferred");
    expect(trained).toBe(false);
  });

  test("defers malformed hardware readiness instead of starting a trainer", async () => {
    let trained = false;
    const result = await runStudentTraining({
      enabled: true,
      examples: examples(),
      backend: {
        async checkReadiness() {
          return {
            backend: "local-trainer",
            device: "nvidia" as const,
            ready: true,
            availableRamMiB: Number.NaN,
            requiredRamMiB: 1024,
            availableVramMiB: 8192,
            requiredVramMiB: 4096,
          };
        },
        async train() { trained = true; return candidate; },
      },
      benchmark: { async evaluate() { return baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() {}, async restore() {} },
    });
    expect(result.status).toBe("deferred");
    expect(trained).toBe(false);
  });

  test("rejects raw user content, unconsented contributions, secrets, and duplicates", async () => {
    const input = examples();
    input[0] = { ...input[0], source: "raw-user-content" };
    input[1] = { ...input[1], source: "user-contributed-consented", consented: false };
    input[2] = { ...input[2], expected: "api_key=supersecretcredential" };
    input[3] = { ...input[3], prompt: input[4].prompt, expected: input[4].expected };
    let trainedCount = 0;
    const result = await runStudentTraining({
      enabled: true,
      examples: input,
      minimumExamples: 16,
      backend: { async checkReadiness() { return ready(); }, async train(dataset) { trainedCount = dataset.length; return candidate; } },
      benchmark: { async evaluate(adapter) { return adapter?.id === "student-v2" ? improved : baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() {}, async restore() {} },
    });
    expect(result.status).toBe("promoted");
    expect(trainedCount).toBe(16);
    if (result.status === "promoted") expect(result.rejected).toBe(4);
  });

  test("requires explicit consent for user-contributed examples", async () => {
    const input = examples();
    input[0] = { ...input[0], source: "user-contributed-consented", consented: true };
    let count = 0;
    const result = await runStudentTraining({
      enabled: true,
      examples: input,
      backend: { async checkReadiness() { return ready(); }, async train(dataset) { count = dataset.length; return candidate; } },
      benchmark: { async evaluate(adapter) { return adapter?.id === "student-v2" ? improved : baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() {}, async restore() {} },
    });
    expect(result.status).toBe("promoted");
    expect(count).toBe(20);
  });

  test("does not train until enough high-quality approved examples exist", async () => {
    let trained = false;
    const input = examples(5);
    input[0] = { ...input[0], qualityScore: 0.2 };
    const result = await runStudentTraining({
      enabled: true,
      examples: input,
      backend: { async checkReadiness() { return ready(); }, async train() { trained = true; return candidate; } },
      benchmark: { async evaluate() { return baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() {}, async restore() {} },
    });
    expect(result.status).toBe("insufficient-data");
    expect(trained).toBe(false);
  });

  test("requires a verified manifest pinned to the selected base model before promotion", async () => {
    let promoted = false;
    const result = await runStudentTraining({
      enabled: true,
      examples: examples(),
      expectedBaseModel: {
        catalogId: "qwen2.5-coder-1.5b-instruct",
        repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
        revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
      },
      backend: { async checkReadiness() { return ready(); }, async train() { return candidate; } },
      benchmark: { async evaluate() { return baseline; } },
      adapters: {
        async getActive() { return null; },
        async verify() { return true; },
        async promote() { promoted = true; },
        async restore() {},
      },
    });
    expect(result.status).toBe("rejected");
    expect(promoted).toBe(false);
  });

  test("promotes only a candidate that improves held-out score without regressions", async () => {
    let active = previous;
    const result = await runStudentTraining({
      enabled: true,
      examples: examples(),
      backend: { async checkReadiness() { return ready(); }, async train() { return candidate; } },
      benchmark: { async evaluate(adapter) { return adapter?.id === "student-v2" ? improved : baseline; } },
      adapters: {
        async getActive() { return active; },
        async verify() { return true; },
        async promote(adapter) { active = adapter; },
        async restore(adapter) { active = adapter ?? previous; },
      },
    });
    expect(result.status).toBe("promoted");
    expect(active.id).toBe("student-v2");
  });

  test("rejects a candidate that regresses a specialist benchmark", async () => {
    let promoted = false;
    const regressed = { overall: 0.9, metrics: { coding: 0.95, reasoning: 0.6 }, sampleCount: 100 };
    const result = await runStudentTraining({
      enabled: true,
      examples: examples(),
      backend: { async checkReadiness() { return ready(); }, async train() { return candidate; } },
      benchmark: { async evaluate(adapter) { return adapter?.id === "student-v2" ? regressed : baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() { promoted = true; }, async restore() {} },
    });
    expect(result.status).toBe("rejected");
    expect(promoted).toBe(false);
  });

  test("restores the previous adapter if promotion fails", async () => {
    let restored: StudentAdapter | null | undefined;
    await expect(runStudentTraining({
      enabled: true,
      examples: examples(),
      backend: { async checkReadiness() { return ready(); }, async train() { return candidate; } },
      benchmark: { async evaluate(adapter) { return adapter?.id === "student-v2" ? improved : baseline; } },
      adapters: {
        async getActive() { return previous; },
        async verify() { return true; },
        async promote() { throw new Error("pointer write failed"); },
        async restore(adapter) { restored = adapter; },
      },
    })).rejects.toThrow("pointer write failed");
    expect(restored?.id).toBe("student-v1");
  });

  test("refuses to promote after cancellation", async () => {
    const controller = new AbortController();
    let promoted = false;
    const resultPromise = runStudentTraining({
      enabled: true,
      examples: examples(),
      backend: { async checkReadiness() { return ready(); }, async train() { controller.abort(); return candidate; } },
      benchmark: { async evaluate() { return baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() { promoted = true; }, async restore() {} },
    }, controller.signal);
    await expect(resultPromise).rejects.toThrow("cancelled");
    expect(promoted).toBe(false);
  });
  test("verifies candidate bytes before benchmarking or promotion", async () => {
    let benchmarkCalls = 0;
    let promoted = false;
    await expect(runStudentTraining({
      enabled: true, examples: examples(),
      backend: { async checkReadiness() { return ready(); }, async train() { return candidate; } },
      benchmark: { async evaluate() { benchmarkCalls++; return baseline; } },
      adapters: { async getActive() { return previous; },
        async verify(adapter) { return adapter.id === "student-v1"; },
        async promote() { promoted = true; }, async restore() {} },
    })).rejects.toThrow("checksum does not match");
    expect(benchmarkCalls).toBe(1);
    expect(promoted).toBe(false);
  });

  test("refuses to benchmark or train from an unverified active adapter", async () => {
    let trained = false;
    let benchmarkCalls = 0;
    await expect(runStudentTraining({
      enabled: true, examples: examples(),
      backend: { async checkReadiness() { return ready(); }, async train() { trained = true; return candidate; } },
      benchmark: { async evaluate() { benchmarkCalls++; return baseline; } },
      adapters: {
        async getActive() { return previous; },
        async verify() { return false; },
        async promote() {},
        async restore() {},
      },
    })).rejects.toThrow("Active adapter artifact is missing");
    expect(trained).toBe(false);
    expect(benchmarkCalls).toBe(0);
  });

  test("rejects unsafe adapter artifact paths", async () => {
    const unsafe = { ...candidate, artifactPath: "../outside/model.gguf" };
    await expect(runStudentTraining({
      enabled: true, examples: examples(),
      backend: { async checkReadiness() { return ready(); }, async train() { return unsafe; } },
      benchmark: { async evaluate() { return baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() {}, async restore() {} },
    })).rejects.toThrow("unsafe adapter artifact");
  });

  test("requires identical held-out metric sets", async () => {
    const mismatched = { overall: 0.9, metrics: { coding: 0.9, reasoning: 0.9, vision: 0.9 }, sampleCount: 100 };
    let promoted = false;
    const result = await runStudentTraining({
      enabled: true, examples: examples(),
      backend: { async checkReadiness() { return ready(); }, async train() { return candidate; } },
      benchmark: { async evaluate(adapter) { return adapter?.id === "student-v2" ? mismatched : baseline; } },
      adapters: { async getActive() { return previous; },
        async verify() { return true; }, async promote() { promoted = true; }, async restore() {} },
    });
    expect(result.status).toBe("rejected");
    expect(promoted).toBe(false);
  });

});
