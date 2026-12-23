import { describe, expect, test } from "bun:test";
import { createStudentTrainingDesktopService } from "./student-training-desktop-service";
import type { StudentTrainingBackend } from "./student-training-pipeline";
import type { PersistentStudentAdapterStore } from "./student-adapter-store";

const base = {
  catalogId: "qwen2.5-coder-1.5b-instruct",
  repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
  revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
};
function fixture() {
  let trainCalls = 0;
  const trainer: StudentTrainingBackend = {
    async checkReadiness() {
      return { backend: "test-worker", device: "cpu", ready: true, availableRamMiB: 8192, requiredRamMiB: 1024, availableVramMiB: 0, requiredVramMiB: 0 };
    },
    async train() { trainCalls++; throw new Error("Training must not start in this test."); },
  };
  const store = {
    async getActive() { return null; },
    async verify() { return true; },
    async promote() {},
    async restore() {},
  } as unknown as PersistentStudentAdapterStore;
  const service = createStudentTrainingDesktopService({
    trainer, store, expectedBaseModel: base,
    benchmark: { async evaluate() { return { overall: 0.8, metrics: { coding: 0.8 }, sampleCount: 20 }; } },
    conversionRequestFor() {
      return {
        adapterDirectory: "/managed/student",
        baseConfigDirectory: "/managed/checkpoint",
        converterCheckout: "/managed/llama.cpp",
        pythonExecutable: "/managed/python.exe",
        gitExecutable: "/managed/git.exe",
        outputPath: "/managed/student/adapter.gguf",
        outputType: "f16",
      };
    },
    inference: { async activateAdapter() {} },
    now: () => 1234,
  });
  return { service, getTrainCalls: () => trainCalls };
}

describe("student training desktop lifecycle service", () => {
  test("requires affirmative user confirmation before training", async () => {
    const f = fixture();
    await expect(f.service.start([], false)).rejects.toThrow("explicit user confirmation");
    expect(f.getTrainCalls()).toBe(0);
    expect(f.service.getStatus().phase).toBe("idle");
  });

  test("publishes a readiness probe and exposes the hardware result", async () => {
    const f = fixture();
    const observed: string[] = [];
    const unsubscribe = f.service.subscribe((status) => observed.push(status.phase));
    const readiness = await f.service.checkReadiness();
    expect(readiness.ready).toBe(true);
    expect(f.service.getStatus().phase).toBe("ready");
    expect(f.service.getStatus().readiness?.backend).toBe("test-worker");
    expect(observed).toEqual(["idle", "checking", "ready"]);
    unsubscribe();
    await f.service.close();
    expect(f.service.getStatus().phase).toBe("closed");
    await expect(f.service.checkReadiness()).rejects.toThrow("closed");
  });

  test("isolates status subscriber exceptions during registration and publication", async () => {
    const f = fixture();
    expect(() => f.service.subscribe(() => { throw new Error("broken view"); })).not.toThrow();
    const observed: string[] = [];
    const unsubscribe = f.service.subscribe((status) => observed.push(status.phase));
    await f.service.checkReadiness();
    expect(observed).toEqual(["idle", "checking", "ready"]);
    unsubscribe();
    await f.service.close();
  });


  test("publishes only bounded worker progress while a training run is active", async () => {
    const f = fixture();
    const observed: number[] = [];
    f.service.subscribe((status) => {
      if (status.progress) {
        observed.push(status.progress.completedSteps);
        status.progress.message = "mutated by UI";
      }
    });
    const run = f.service.start([], true);
    expect(f.service.reportProgress({
      phase: "training", completedSteps: 3, totalSteps: 10, message: "Training step 3 of 10",
    })).toBe(true);
    expect(f.service.getStatus().progress?.completedSteps).toBe(3);
    expect(f.service.reportProgress({
      phase: "training", completedSteps: 11, totalSteps: 10, message: "Invalid count",
    })).toBe(false);
    expect(f.service.reportProgress({
      phase: "training", completedSteps: 4, totalSteps: 10, message: "token=do-not-show",
    })).toBe(false);
    await run;
    expect(observed).toEqual([3, 3]);
    expect(f.service.getStatus().phase).toBe("completed");
    expect(f.service.getStatus().progress?.completedSteps).toBe(3);
    expect(f.service.getStatus().progress?.message).toBe("Training step 3 of 10");
    await f.service.close();
  });

  test("does not accept progress outside an active training run", () => {
    const f = fixture();
    expect(f.service.reportProgress({
      phase: "loading", completedSteps: 0, totalSteps: 0, message: "Loading model",
    })).toBe(false);
  });

  test("does not allow a second lifecycle operation after close", async () => {
    const f = fixture();
    await f.service.close();
    await expect(f.service.start([], true)).rejects.toThrow("closed");
  });
});
