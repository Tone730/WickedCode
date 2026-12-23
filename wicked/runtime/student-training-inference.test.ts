import { describe, expect, test } from "bun:test";
import { runStudentTrainingWithInference } from "./student-training-inference";
import type { StudentAdapter, StudentTrainingOptions } from "./student-training-pipeline";

const previous: StudentAdapter = { id: "student-v1", artifactPath: "student-v1/adapter.bin", sha256: "a".repeat(64), createdAt: 1 };
const candidate: StudentAdapter = { id: "student-v2", artifactPath: "student-v2/adapter.bin", sha256: "b".repeat(64), createdAt: 2 };
const examples = Array.from({ length: 20 }, (_, index) => ({
  id: "example-" + index, prompt: "Synthetic prompt " + index, expected: "Expected answer " + index,
  qualityScore: 0.95, source: "approved-synthetic" as const,
}));
const baseline = { overall: 0.8, metrics: { coding: 0.8 }, sampleCount: 20 };
const improved = { overall: 0.83, metrics: { coding: 0.82 }, sampleCount: 20 };
function fixture() {
  let active: StudentAdapter | null = previous;
  const activated: Array<string | null> = [];
  const options: StudentTrainingOptions = {
    enabled: true,
    examples,
    backend: {
      async checkReadiness() { return { backend: "test", device: "cpu", ready: true, availableRamMiB: 8192, requiredRamMiB: 4096, availableVramMiB: 0, requiredVramMiB: 0 }; },
      async train() { return candidate; },
    },
    benchmark: { async evaluate(adapter) { return adapter?.id === candidate.id ? improved : baseline; } },
    adapters: {
      async getActive() { return active; },
      async verify() { return true; },
      async promote(adapter) { active = adapter; },
      async restore(adapter) { active = adapter; },
    },
  };
  return { options, activated, getActive: () => active, inference: {
    async activateAdapter(adapter: StudentAdapter | null) { activated.push(adapter?.id ?? null); },
  }};
}

describe("student training inference integration", () => {
  test("activates a newly promoted candidate after held-out evaluation", async () => {
    const f = fixture();
    const result = await runStudentTrainingWithInference(f.options, f.inference);
    expect(result.status).toBe("promoted");
    expect(f.activated).toEqual(["student-v2"]);
    expect(f.getActive()?.id).toBe("student-v2");
  });

  test("restores both durable active pointer and inference after activation failure", async () => {
    const f = fixture();
    f.inference.activateAdapter = async (adapter) => {
      f.activated.push(adapter?.id ?? null);
      if (adapter?.id === "student-v2") throw new Error("server refused adapter");
    };
    await expect(runStudentTrainingWithInference(f.options, f.inference)).rejects.toThrow("server refused adapter");
    expect(f.getActive()?.id).toBe("student-v1");
    expect(f.activated).toEqual(["student-v2", "student-v1"]);
  });
});
