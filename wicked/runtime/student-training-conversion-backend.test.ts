import { describe, expect, test } from "bun:test";
import { createConvertedStudentTrainingBackend, type StudentAdapterConversionImport } from "./student-training-conversion-backend";
import type { StudentAdapter, StudentTrainingBackend } from "./student-training-pipeline";
import type { StudentAdapterManifest } from "./student-adapter-manifest";
import type { PersistentStudentAdapterStore } from "./student-adapter-store";

const base = {
  catalogId: "qwen2.5-coder-1.5b-instruct",
  repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
  revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
};
const sourceManifest: StudentAdapterManifest = {
  schemaVersion: 1, adapterId: "student-peft-v1", format: "peft-safetensors",
  baseModel: base,
  artifact: { path: "adapter_model.safetensors", sha256: "a".repeat(64), sizeBytes: 1024 },
  training: { backend: "pytorch-peft", backendVersion: "0.14.0", startedAt: 10, completedAt: 20 },
  evaluation: { benchmarkId: "worker-validation-v1", score: 0.9, sampleCount: 20, passedAt: 21 },
  createdAt: 22,
};
const ggufManifest: StudentAdapterManifest = {
  ...sourceManifest, adapterId: "student-peft-v1.gguf", format: "gguf-lora",
  artifact: { path: "adapter.gguf", sha256: "b".repeat(64), sizeBytes: 2048 },
  converter: { name: "llama.cpp", revision: "6a72ead8115d17ffe8d37bd32d49cd1135548f96", outputType: "f16" },
};
const trained: StudentAdapter = {
  id: sourceManifest.adapterId, artifactPath: sourceManifest.adapterId + "/" + sourceManifest.artifact.path,
  sha256: sourceManifest.artifact.sha256, createdAt: 22, manifest: sourceManifest,
};
const imported: StudentAdapter = {
  id: ggufManifest.adapterId, artifactPath: ggufManifest.adapterId + "/" + ggufManifest.artifact.path,
  sha256: ggufManifest.artifact.sha256, createdAt: 23, manifest: ggufManifest,
};
function backend(overrides: Partial<StudentTrainingBackend> = {}): StudentTrainingBackend {
  return {
    checkReadiness: async () => ({
      backend: "test-trainer", device: "cpu", ready: true,
      availableRamMiB: 8192, requiredRamMiB: 1024, availableVramMiB: 0, requiredVramMiB: 0,
    }),
    train: async () => trained, ...overrides,
  };
}
function setup(trainer = backend(), verify = true) {
  let request: unknown;
  let conversions = 0;
  const store = { verify: async () => verify } as unknown as PersistentStudentAdapterStore;
  const convert = (async (value: unknown) => {
    request = value; conversions++;
    return {
      adapter: imported, manifest: ggufManifest, outputPath: "/tmp/student.gguf", sizeBytes: 2048,
      sha256: ggufManifest.artifact.sha256, converterRevision: ggufManifest.converter!.revision,
    };
  }) as StudentAdapterConversionImport;
  const bridge = createConvertedStudentTrainingBackend({
    trainer, store, expectedBaseModel: base,
    conversionRequestFor: () => ({
      adapterDirectory: "/tmp/student-peft", baseConfigDirectory: "/models/base",
      converterCheckout: "/tools/llama.cpp", pythonExecutable: "/runtime/python.exe",
      gitExecutable: "/tools/git.exe", outputPath: "/tmp/student-peft/adapter.gguf", outputType: "f16",
    }),
    convertAndImport: convert,
  });
  return { bridge, getRequest: () => request, getConversions: () => conversions };
}
describe("converted student training backend bridge", () => {
  test("converts and verifies the pinned-base PEFT candidate", async () => {
    const { bridge, getRequest, getConversions } = setup();
    const result = await bridge.train([], new AbortController().signal);
    expect(result).toEqual(imported);
    expect((getRequest() as { sourceManifest: StudentAdapterManifest }).sourceManifest).toEqual(sourceManifest);
    expect(getConversions()).toBe(1);
  });
  test("rejects a PEFT result without a manifest", async () => {
    const { bridge, getConversions } = setup(backend({ train: async () => ({ ...trained, manifest: undefined }) }));
    await expect(bridge.train([], new AbortController().signal)).rejects.toThrow("manifest-verified");
    expect(getConversions()).toBe(0);
  });
  test("rejects an incompatible base before conversion", async () => {
    const wrong = { ...sourceManifest, baseModel: { ...base, revision: "3".repeat(40) } };
    const { bridge, getConversions } = setup(backend({ train: async () => ({ ...trained, manifest: wrong }) }));
    await expect(bridge.train([], new AbortController().signal)).rejects.toThrow("incompatible");
    expect(getConversions()).toBe(0);
  });
  test("rejects an imported adapter that fails immutable-store verification", async () => {
    const { bridge } = setup(backend(), false);
    await expect(bridge.train([], new AbortController().signal)).rejects.toThrow("immutable store verification");
  });
});
