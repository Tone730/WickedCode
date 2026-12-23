import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStudentLlamaServerManager, type StudentServerLaunchRequest } from "./student-llama-server-manager";
import type { StudentAdapter } from "./student-training-pipeline";

const roots: string[] = [];
async function tempRoot() {
  const path = await mkdtemp(join(tmpdir(), "wicked-student-server-"));
  roots.push(path);
  return path;
}
afterEach(async () => { await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });

const base = {
  catalogId: "qwen2.5-coder-1.5b-instruct",
  repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
  revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
};

describe("student llama-server manager", () => {
  test("loads only a verified GGUF adapter using --lora and reports healthy activation", async () => {
    const root = await tempRoot();
    const adapterRoot = join(root, "adapters");
    const adapterDirectory = join(adapterRoot, "student-v1");
    await mkdir(adapterDirectory, { recursive: true });
    const modelPath = join(root, "base.gguf");
    const loraPath = join(adapterDirectory, "adapter.gguf");
    await writeFile(modelPath, "base-model");
    await writeFile(loraPath, "gguf-lora");
    const adapter: StudentAdapter = {
      id: "student-v1",
      artifactPath: "student-v1/adapter.gguf",
      sha256: "a".repeat(64),
      createdAt: 40,
      manifest: {
        schemaVersion: 1,
        adapterId: "student-v1",
        format: "gguf-lora",
        baseModel: base,
        artifact: { path: "adapter.gguf", sha256: "a".repeat(64), sizeBytes: 9 },
        training: { backend: "test", backendVersion: "1", startedAt: 10, completedAt: 20 },
        evaluation: { benchmarkId: "held-out-v1", score: 0.9, sampleCount: 20, passedAt: 30 },
        createdAt: 40,
        converter: { name: "llama.cpp", revision: "6a72ead8115d17ffe8d37bd32d49cd1135548f96", outputType: "f16" },
      },
    };
    let launchRequest: StudentServerLaunchRequest | undefined;
    let healthChecks = 0;
    const manager = createStudentLlamaServerManager({
      executable: join(root, "llama-server.exe"),
      modelPath,
      adapterDirectory: adapterRoot,
      store: { verify: async () => true },
      expectedBaseModel: base,
      port: 18080,
      contextSize: 2048,
      gpuLayers: 0,
      fetchImpl: (async () => new Response("ok", { status: ++healthChecks === 1 ? 503 : 200 })) as typeof fetch,
      launch: async (request) => {
        launchRequest = request;
        return { isAlive: () => true, stop: async () => undefined };
      },
    });
    await manager.activateAdapter(adapter);
    expect(launchRequest?.args).toContain("--lora");
    expect(launchRequest?.args).toContain(loraPath);
    expect(manager.getStatus()).toMatchObject({ running: true, adapterId: "student-v1", gpuLayers: 0 });
    await manager.close();
  });

  test("rejects an adapter trained against a different pinned base before process launch", async () => {
    const root = await tempRoot();
    const adapterRoot = join(root, "adapters");
    await mkdir(adapterRoot, { recursive: true });
    const modelPath = join(root, "base.gguf");
    await writeFile(modelPath, "base-model");
    let launched = false;
    const manager = createStudentLlamaServerManager({
      executable: join(root, "llama-server.exe"),
      modelPath,
      adapterDirectory: adapterRoot,
      store: { verify: async () => true },
      expectedBaseModel: base,
      port: 18081,
      contextSize: 2048,
      gpuLayers: 0,
      launch: async () => {
        launched = true;
        return { isAlive: () => true, stop: async () => undefined };
      },
    });
    const wrong = {
      id: "wrong-base",
      artifactPath: "wrong-base/adapter.gguf",
      sha256: "a".repeat(64),
      createdAt: 40,
      manifest: {
        schemaVersion: 1 as const,
        adapterId: "wrong-base",
        format: "gguf-lora" as const,
        baseModel: { ...base, revision: "3".repeat(40) },
        artifact: { path: "adapter.gguf", sha256: "a".repeat(64), sizeBytes: 10 },
        training: { backend: "test", backendVersion: "1", startedAt: 10, completedAt: 20 },
        evaluation: { benchmarkId: "held-out-v1", score: 0.9, sampleCount: 20, passedAt: 30 },
        createdAt: 40,
        converter: { name: "llama.cpp" as const, revision: "6a72ead8115d17ffe8d37bd32d49cd1135548f96", outputType: "f16" as const },
      },
    };
    await expect(manager.activateAdapter(wrong)).rejects.toThrow("incompatible");
    expect(launched).toBe(false);
    await manager.close();
  });
  test("rejects NUL bytes in model and adapter-store paths before runtime setup", async () => {
    const root = await tempRoot();
    expect(() => createStudentLlamaServerManager({
      executable: join(root, "llama-server.exe"),
      modelPath: join(root, "base.gguf") + "\0",
      adapterDirectory: join(root, "adapters"),
      store: { verify: async () => true },
      expectedBaseModel: base,
      port: 18082,
      contextSize: 2048,
      gpuLayers: 0,
    })).toThrow("cannot contain NUL bytes");
  });

});
