import { describe, expect, test } from "bun:test";
import {
  buildStudentAdapterConversionPlan,
  createConvertedStudentAdapterManifest,
  LLAMA_CPP_LORA_CONVERTER_REVISION,
  validatePeftLoraConfig,
} from "./student-adapter-conversion";
import type { StudentAdapterManifest } from "./student-adapter-manifest";

const base = {
  catalogId: "qwen2.5-coder-1.5b-instruct",
  repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
  revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
};

function sourceManifest(): StudentAdapterManifest {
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

const config = {
  peft_type: "LORA",
  base_model_name_or_path: base.repository,
  r: 8,
  lora_alpha: 16,
  target_modules: ["q_proj", "v_proj"],
};

function request(overrides: Record<string, unknown> = {}) {
  return {
    sourceManifest: sourceManifest(),
    expectedBaseModel: base,
    peftConfig: config,
    adapterDirectory: "/models/student-v1",
    baseConfigDirectory: "/models/base-config",
    converterScriptPath: "/tools/llama.cpp/convert_lora_to_gguf.py",
    pythonExecutable: "/runtime/python.exe",
    outputPath: "/models/student-v1/adapter.gguf",
    converterRevision: LLAMA_CPP_LORA_CONVERTER_REVISION,
    outputType: "f16" as const,
    availableDiskBytes: 2 * 1024 * 1024 * 1024,
    ...overrides,
  };
}

describe("student adapter GGUF conversion contract", () => {
  test("builds pinned shell-free argv with local base config and offline environment", () => {
    const plan = buildStudentAdapterConversionPlan(request());
    expect(plan.executable).toBe("/runtime/python.exe");
    expect(plan.args).toEqual([
      "/tools/llama.cpp/convert_lora_to_gguf.py",
      "--outfile", "/models/student-v1/adapter.gguf",
      "--outtype", "f16",
      "--base", "/models/base-config",
      "/models/student-v1",
    ]);
    expect(plan.converterRevision).toBe(LLAMA_CPP_LORA_CONVERTER_REVISION);
    expect(plan.environment.HF_HUB_OFFLINE).toBe("1");
    expect(plan.timeoutMs).toBe(30 * 60 * 1000);
    expect(plan.maximumOutputBytes).toBe(4 * 1024 * 1024 * 1024);
  });

  test("validates PEFT LoRA config and exact base repository", () => {
    expect(validatePeftLoraConfig(config, base.repository).r).toBe(8);
    expect(() => validatePeftLoraConfig({ ...config, base_model_name_or_path: "other/model" }, base.repository)).toThrow("compatible LoRA");
    expect(() => validatePeftLoraConfig({ ...config, peft_type: "PREFIX_TUNING" }, base.repository)).toThrow("compatible LoRA");
    expect(() => validatePeftLoraConfig({ ...config, target_modules: [] }, base.repository)).toThrow("compatible LoRA");
  });

  test("rejects floating or different converter revisions", () => {
    expect(() => buildStudentAdapterConversionPlan(request({ converterRevision: "main" }))).toThrow("exact pinned");
  });

  test("rejects base identity mismatch and GGUF as a source", () => {
    expect(() => buildStudentAdapterConversionPlan(request({
      expectedBaseModel: { ...base, revision: "a".repeat(40) },
    }))).toThrow("incompatible");
    expect(() => buildStudentAdapterConversionPlan(request({
      sourceManifest: {
        ...sourceManifest(),
        format: "gguf-lora",
        artifact: { path: "adapter.gguf", sha256: "b".repeat(64), sizeBytes: 1024 },
        converter: { name: "llama.cpp", revision: LLAMA_CPP_LORA_CONVERTER_REVISION, outputType: "f16" },
      },
    }))).toThrow("Only PEFT Safetensors");
  });

  test("rejects unsafe paths, insufficient disk, and excessive timeout", () => {
    expect(() => buildStudentAdapterConversionPlan(request({ pythonExecutable: "python.exe" }))).toThrow("absolute local path");
    expect(() => buildStudentAdapterConversionPlan(request({ outputPath: "/models/adapter.safetensors" }))).toThrow(".gguf");
    expect(() => buildStudentAdapterConversionPlan(request({ availableDiskBytes: 1 }))).toThrow("free disk");
    expect(() => buildStudentAdapterConversionPlan(request({ timeoutMs: 31 * 60 * 1000 }))).toThrow("timeout");
  });

  test("creates a new immutable GGUF manifest with converter provenance after output verification", () => {
    const converted = createConvertedStudentAdapterManifest(sourceManifest(), {
      adapterId: "student-v1.gguf",
      sha256: "b".repeat(64),
      sizeBytes: 2048,
      createdAt: 23,
      outputType: "q8_0",
    });
    expect(converted.format).toBe("gguf-lora");
    expect(converted.artifact).toEqual({ path: "adapter.gguf", sha256: "b".repeat(64), sizeBytes: 2048 });
    expect(converted.converter).toEqual({
      name: "llama.cpp",
      revision: LLAMA_CPP_LORA_CONVERTER_REVISION,
      outputType: "q8_0",
    });
    expect(() => createConvertedStudentAdapterManifest(sourceManifest(), {
      adapterId: "student-v1",
      sha256: "b".repeat(64),
      sizeBytes: 2048,
      createdAt: 23,
      outputType: "f16",
    })).toThrow("new immutable");
  });
});
