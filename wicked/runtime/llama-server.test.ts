import { describe, expect, test } from "bun:test";
import { buildLlamaServerArgs, llamaServerHealthUrl, validateLlamaServerOptions } from "./llama-server";

const valid = { modelPath: "C:/models/qwen.gguf", port: 8080, contextSize: 8192, gpuLayers: 24 };

describe("llama.cpp server launch configuration", () => {
  test("builds argv with loopback-only binding and explicit performance controls", () => {
    expect(buildLlamaServerArgs(valid)).toEqual([
      "-m", valid.modelPath, "--host", "127.0.0.1", "--port", "8080", "-c", "8192", "-ngl", "24", "--jinja",
    ]);
  });

  test("loads an optional GGUF LoRA adapter using the pinned llama.cpp server flag", () => {
    expect(buildLlamaServerArgs({ ...valid, loraPath: "C:/models/adapters/student-v1.gguf" })).toEqual([
      "-m", valid.modelPath, "--lora", "C:/models/adapters/student-v1.gguf",
      "--host", "127.0.0.1", "--port", "8080", "-c", "8192", "-ngl", "24", "--jinja",
    ]);
  });

  test("rejects non-GGUF or unresolved LoRA adapter paths", () => {
    expect(validateLlamaServerOptions({ ...valid, loraPath: "adapter.safetensors" }))
      .toContain("A resolved absolute GGUF LoRA adapter path is required.");
    expect(validateLlamaServerOptions({ ...valid, loraPath: "adapters/student.gguf" }))
      .toContain("A resolved absolute GGUF LoRA adapter path is required.");
    expect(validateLlamaServerOptions({ ...valid, loraPath: "C:/models/student.gguf" })).toEqual([]);
    expect(validateLlamaServerOptions({ ...valid, loraPath: "C:/models/\\0student.gguf" }))
      .toContain("A resolved absolute GGUF LoRA adapter path is required.");
    expect(validateLlamaServerOptions({ ...valid, loraPath: "\\\\\\\\server\\\\models\\\\student.gguf" })).toEqual([]);
  });

  test("requires a resolved absolute model path across Windows and POSIX formats", () => {
    expect(validateLlamaServerOptions({ ...valid, modelPath: "models/qwen.gguf" }))
      .toContain("A resolved absolute GGUF model path is required.");
    expect(validateLlamaServerOptions({ ...valid, modelPath: "C:/models/qwen.gguf" })).toEqual([]);
    expect(validateLlamaServerOptions({ ...valid, modelPath: "/opt/models/qwen.gguf" })).toEqual([]);
    expect(validateLlamaServerOptions({ ...valid, modelPath: "\\\\server\\models\\qwen.gguf" })).toEqual([]);
    expect(validateLlamaServerOptions({ ...valid, modelPath: "C:/models/\0qwen.gguf" }))
      .toContain("A resolved absolute GGUF model path is required.");
  });

  test("rejects unsafe ports and out-of-range memory controls", () => {
    expect(validateLlamaServerOptions({ ...valid, port: 80 })).toContain("llama.cpp port must be between 1024 and 65535.");
    expect(validateLlamaServerOptions({ ...valid, contextSize: 100000 })).toContain("Context size must be between 512 and 32768 tokens.");
    expect(validateLlamaServerOptions({ ...valid, gpuLayers: -1 })).toContain("GPU layers must be between 0 and 999.");
    expect(() => buildLlamaServerArgs({ ...valid, gpuLayers: 1000 })).toThrow();
  });

  test("health URLs always target loopback and reject invalid ports", () => {
    expect(llamaServerHealthUrl(8080)).toBe("http://127.0.0.1:8080/health");
    expect(() => llamaServerHealthUrl(443)).toThrow("Invalid llama.cpp port.");
  });
});
