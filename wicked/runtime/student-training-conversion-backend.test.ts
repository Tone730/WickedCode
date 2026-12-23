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
  schemaVersion: 1,
  adapterId: "student-peft-v1",
  format: "peft-safetensors",
  baseModel: base,
  artifact: { path: "adapter_model.safetensors", sha256: "a".repeat(64), sizeBytes: 1024 },
  training: { backend: "pinned-peft", backendVersion: "0.14.0", startedAt: 10, completedAt: 20 },
  evaluation: { benchmarkId: "heldout-v1", score: 0.9, sampleCount: 20, passedAt: 21 },
  createdAt: 22,
};

const ggufManifest: StudentAdapterManifest = {
  ...sourceManifest,
  adapterId: "student-peft-v1.gguf",
  format: "gguf-lora",
  artifact: { path: "adapter.gguf", sha256: "b".repeat(64), sizeBytes: 2048 },
  converter: { name: "llama.cpp", revision: "6a72ead8115d17ffe8d37bd32d49cd1135548f96", outputType: "f16" },
};

const trained: StudentAdapter = {
  id: sourceManifest.adapterId,
  artifactPath: sourceManifest.adapterId + "/" + sourceManifest.artifact.path,
  sha256: sourceManifest.artifact.sha256,
  createdAt: 22,
  manifest: sourceManifest,
};
const imported: StudentAdapter = {
  id: ggufManifest.adapterId,
  artifactPath: ggufManifest.adapterId + "/" + ggufManifest.artifact.path,
  sha256: ggufManifest.artifact.sha256,
  createdAt: 23,
  manifest: ggufManifest,
};

function backend(overrides: Partial<StudentTrainingBackend> = {}): StudentTrainingBackend {
  return {
    checkReadiness: async () => ({
      backend: "test-trainer", device: "cpu", ready: true,
      availableRamMiB: 8192, requiredRamMiB: 1024,
      availableVramMiB: 0, requiredVramMiB: 0,
    }),
    train: async () => trained,
    ...overrides,
  };
}

function setup(trainer = backend(), overrides: Record<string, unknown> = {}) {
  let conversionRequest: unknown;
  let importedCount = 0;
  const store = { verify: async (adapter: StudentAdapter) => adapter.id === imported.id } as unknown as PersistentStudentAdapterStore;
  const convert = (async (request: unknown) => {
    conversionRequest = request;
    importedCount++;
    return { adapter: imported, manifest: ggufManifest, outputPath: "/tmp/student.gguf", sizeBytes: 2048, sha256: ggufManifest.artifact.sha256, converterRevision: ggufManifest.converter!.revision };
  }) as StudentAdapterConversionImport;
  const bridge = createConvertedStudentTrainingBackend({
    trainer,
    store,
    expectedBaseModel: base,
    conversionRequestFor: () => ({
      adapterDirectory: "/tmp/student-peft",
      baseConfigDirectory: "/models/base",
      converterCheckout: "/tools/llama.cpp",
      pythonExecutable: "/runtime/python.exe",
      gitExecutable: "/tools/git.exe",
      outputPath: "/tmp/student-peft/adapter.gguf",
      outputType: "f16",
    }),
    convertAndImport: convert,
    ...overrides,
  } as never);
  return { bridge, getRequest: () => conversionRequest, getImportedCount: () => importedCount };
}

describe("converted student training backend bridge", () => {
  test("delegates readiness and returns only a verified imported GGUF candidate", async () => {
    const ready = await backend().checkReadiness(new AbortController().signal);
    const { bridge, getRequest, getImportedCount } = setup();
    expect(await bridge.checkReadiness(new AbortController().signal)).toEqual(ready);
    const result = await bridge.train([], new AbortController().signal);
    expect(result).toEqual(imported);
    expect((getRequest() as { sourceManifest: StudentAdapterManifest }).sourceManifest).toEqual(sourceManifest);
    expect(getImportedCount()).toBe(1);
  });

  test("rejects a PEFT trainer result without a compatibility manifest before conversion", async () => {
    const { bridge, getImportedCount } = setup(backend({
      train: async () => ({ ...trained, manifest: undefined }),
    }));
    await expect(bridge.train([], new AbortController().signal)).rejects.toThrow("manifest-verified");
    expect(getImportedCount()).toBe(0);
  });

  test("rejects a trainer adapter whose base checkpoint differs from the configured base", async () => {
    const wrong = { ...sourceManifest, baseModel: { ...base, revision: "3".repeat(40) } };
    const { bridge, getImportedCount } = setup(backend({
      train: async () => ({ ...trained, manifest: wrong }),
    }));
    await expect(bridge.train([], new AbortController().signal)).rejects.toThrow("incompatible");
    expect(getImportedCount()).toBe(0);
  });

  test("rejects an imported GGUF candidate that fails immutable-store verification", async () => {
    const { bridge } = setup(backend(), {
      store: { verify: async () => false },
    });
    await expect(bridge.train([], new AbortController().signal)).rejects.toThrow("immutable store verification");
  });
});
