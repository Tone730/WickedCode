import { describe, expect, test } from "bun:test";
import {
  assertStudentAdapterBaseCompatibility,
  getLlamaServerLoraArtifact,
  validateStudentAdapterManifest,
  type StudentAdapterManifest,
} from "./student-adapter-manifest";

const base = {
  catalogId: "qwen2.5-coder-1.5b-instruct",
  repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
  revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
};

function safetensorsManifest(): StudentAdapterManifest {
  return {
    schemaVersion: 1,
    adapterId: "student-v1",
    format: "peft-safetensors",
    baseModel: { ...base },
    artifact: { path: "adapter_model.safetensors", sha256: "a".repeat(64), sizeBytes: 1024 },
    training: { backend: "pinned-peft", backendVersion: "0.14.0", startedAt: 10, completedAt: 20 },
    evaluation: { benchmarkId: "heldout-v1", score: 0.91, sampleCount: 100, passedAt: 21 },
    createdAt: 22,
  };
}

function ggufManifest(): StudentAdapterManifest {
  return {
    ...safetensorsManifest(),
    format: "gguf-lora",
    artifact: { path: "adapter.gguf", sha256: "b".repeat(64), sizeBytes: 2048 },
    converter: {
      name: "llama.cpp",
      revision: "0123456789abcdef0123456789abcdef01234567",
      outputType: "f16",
    },
  };
}

describe("student adapter manifest contract", () => {
  test("normalizes and accepts a pinned Safetensors PEFT artifact", () => {
    const manifest = validateStudentAdapterManifest(safetensorsManifest());
    expect(manifest.format).toBe("peft-safetensors");
    expect(manifest.baseModel).toEqual(base);
    expect(manifest.artifact.sha256).toBe("a".repeat(64));
  });

  test("accepts GGUF only with pinned converter provenance", () => {
    const manifest = validateStudentAdapterManifest(ggufManifest());
    expect(manifest.format).toBe("gguf-lora");
    expect(getLlamaServerLoraArtifact(manifest)).toBe("adapter.gguf");
  });

  test("does not allow Safetensors to reach llama-server", () => {
    const manifest = validateStudentAdapterManifest(safetensorsManifest());
    expect(() => getLlamaServerLoraArtifact(manifest)).toThrow("Only a verified GGUF");
  });

  test("rejects base-model revision mismatch", () => {
    const manifest = validateStudentAdapterManifest(safetensorsManifest());
    expect(() => assertStudentAdapterBaseCompatibility(manifest, {
      ...base, revision: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    })).toThrow("incompatible");
  });

  test("accepts only exact catalog identity and revision", () => {
    const manifest = validateStudentAdapterManifest(safetensorsManifest());
    expect(() => assertStudentAdapterBaseCompatibility(manifest, base)).not.toThrow();
  });

  test("rejects path traversal and unexpected artifact filenames", () => {
    const manifest = safetensorsManifest();
    expect(() => validateStudentAdapterManifest({
      ...manifest, artifact: { ...manifest.artifact, path: "../adapter_model.safetensors" },
    })).toThrow("artifact path");
    expect(() => validateStudentAdapterManifest({
      ...manifest, artifact: { ...manifest.artifact, path: "adapter.bin" },
    })).toThrow("artifact path");
  });

  test("rejects missing converter pin and invalid converter revision", () => {
    const manifest = ggufManifest();
    const { converter: _converter, ...withoutConverter } = manifest;
    expect(() => validateStudentAdapterManifest(withoutConverter)).toThrow("pinned llama.cpp");
    expect(() => validateStudentAdapterManifest({
      ...manifest, converter: { ...manifest.converter!, revision: "main" },
    })).toThrow("pinned llama.cpp");
  });

  test("rejects invalid benchmark, chronology, size, and schema", () => {
    const manifest = safetensorsManifest();
    expect(() => validateStudentAdapterManifest({
      ...manifest, evaluation: { ...manifest.evaluation, score: 1.2 },
    })).toThrow("evaluation evidence");
    expect(() => validateStudentAdapterManifest({
      ...manifest, training: { ...manifest.training, completedAt: 1 },
    })).toThrow("training provenance");
    expect(() => validateStudentAdapterManifest({
      ...manifest, evaluation: { ...manifest.evaluation, passedAt: 19 },
    })).toThrow("evaluation evidence");
    expect(() => validateStudentAdapterManifest({
      ...manifest, createdAt: 20,
    })).toThrow("predates its evaluation");
    expect(() => validateStudentAdapterManifest({
      ...manifest, artifact: { ...manifest.artifact, sizeBytes: 0 },
    })).toThrow("artifact path");
    expect(() => validateStudentAdapterManifest({ ...manifest, schemaVersion: 2 })).toThrow("unsupported schema");
  });
});
