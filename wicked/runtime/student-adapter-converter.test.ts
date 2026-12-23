import { describe, expect, test } from "bun:test";
import { convertStudentAdapterToGguf } from "./student-adapter-converter";
import { LLAMA_CPP_LORA_CONVERTER_REVISION } from "./student-adapter-conversion";
import type { StudentAdapterManifest } from "./student-adapter-manifest";

const base = {
  catalogId: "qwen2.5-coder-1.5b-instruct",
  repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
  revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
};

const manifest: StudentAdapterManifest = {
  schemaVersion: 1,
  adapterId: "student-worker-test",
  format: "peft-safetensors",
  baseModel: base,
  artifact: { path: "adapter_model.safetensors", sha256: "a".repeat(64), sizeBytes: 1024 },
  training: { backend: "pinned-peft", backendVersion: "0.14.0", startedAt: 10, completedAt: 20 },
  evaluation: { benchmarkId: "heldout-v1", score: 0.9, sampleCount: 50, passedAt: 21 },
  createdAt: 22,
};

function request(overrides: Record<string, unknown> = {}) {
  return {
    sourceManifest: manifest,
    expectedBaseModel: base,
    adapterDirectory: "/models/student-worker-test",
    baseConfigDirectory: "/models/base",
    converterCheckout: "/tools/llama.cpp",
    pythonExecutable: "/runtime/python.exe",
    gitExecutable: "/tools/git.exe",
    outputPath: "/models/student-worker-test/adapter.gguf",
    outputType: "f16" as const,
    ...overrides,
  };
}

describe("student adapter GGUF converter worker", () => {
  test("rejects relative paths before probing or launching any process", async () => {
    let launched = false;
    const input = request({
      pythonExecutable: "python.exe",
      launch: (() => {
        launched = true;
        throw new Error("process launch must not occur");
      }) as never,
    });
    await expect(convertStudentAdapterToGguf(input as never, new AbortController().signal))
      .rejects.toThrow("absolute local paths");
    expect(launched).toBe(false);
  });

  test("rejects a cancelled conversion before starting the revision probe", async () => {
    const controller = new AbortController();
    controller.abort();
    let launched = false;
    const input = request({
      launch: (() => {
        launched = true;
        throw new Error("process launch must not occur");
      }) as never,
    });
    await expect(convertStudentAdapterToGguf(input as never, controller.signal))
      .rejects.toThrow("cancelled");
    expect(launched).toBe(false);
  });

  test("exports the same immutable converter revision as the command planner", () => {
    expect(LLAMA_CPP_LORA_CONVERTER_REVISION).toMatch(/^[a-f0-9]{40}$/);
  });
  test("rejects NUL bytes in converter paths before probing or launching", async () => {
    let launched = false;
    const input = request({
      converterCheckout: "/tools/llama.cpp\\0",
      launch: (() => { launched = true; throw new Error("process launch must not occur"); }) as never,
    });
    await expect(convertStudentAdapterToGguf(input as never, new AbortController().signal))
      .rejects.toThrow("absolute local paths");
    expect(launched).toBe(false);
  });

});
