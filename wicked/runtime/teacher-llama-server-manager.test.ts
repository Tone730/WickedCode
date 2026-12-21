import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";
import { createTeacherLlamaServerManager } from "./teacher-llama-server-manager";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "wicked-teacher-models-"));
  directories.push(root);
  await writeFile(join(root, "code.gguf"), "model");
  await writeFile(join(root, "reasoning.gguf"), "model");
  return root;
}

describe("teacher llama-server manager", () => {
  test("loads one model at a time and reuses the active model", async () => {
    const modelDirectory = await fixture();
    let running = false;
    const launches: string[] = [];
    let stops = 0;
    const manager = createTeacherLlamaServerManager({
      executable: join(modelDirectory, "llama-server.exe"),
      modelDirectory,
      port: 8089,
      contextSize: 2048,
      gpuLayers: 20,
      fetchImpl: async () => new Response("", { status: running ? 200 : 503 }),
      async launch({ args }) {
        const model = args[args.indexOf("-m") + 1];
        launches.push(model);
        running = true;
        return {
          isAlive: () => running,
          async stop() { running = false; stops++; },
        };
      },
    });
    await manager.activateModel("code.gguf");
    await manager.activateModel("code.gguf");
    expect(launches).toHaveLength(1);
    expect(manager.getStatus()).toMatchObject({ running: true, modelId: "code.gguf", gpuLayers: 20 });
    await manager.activateModel("reasoning.gguf");
    expect(launches).toHaveLength(2);
    expect(stops).toBe(1);
    expect(manager.getStatus()).toMatchObject({ running: true, modelId: "reasoning.gguf" });
    await manager.close();
    expect(running).toBe(false);
    expect(stops).toBe(2);
  });

  test("falls back to CPU if GPU model startup fails", async () => {
    const modelDirectory = await fixture();
    let running = false;
    const layers: number[] = [];
    const executables: string[] = [];
    const gpuExecutable = join(modelDirectory, "llama-server-vulkan.exe");
    const cpuExecutable = join(modelDirectory, "llama-server-cpu.exe");
    const manager = createTeacherLlamaServerManager({
      executable: gpuExecutable,
      cpuExecutable,
      modelDirectory,
      port: 8090,
      contextSize: 2048,
      gpuLayers: 24,
      fetchImpl: async () => new Response("", { status: running ? 200 : 503 }),
      async launch({ executable, args }) {
        executables.push(executable);
        const selected = Number(args[args.indexOf("-ngl") + 1]);
        layers.push(selected);
        if (selected > 0) throw new Error("Vulkan allocation failed");
        running = true;
        return { isAlive: () => running, async stop() { running = false; } };
      },
    });
    await manager.activateModel("code.gguf");
    expect(layers).toEqual([24, 0]);
    expect(executables).toEqual([gpuExecutable, cpuExecutable]);
    expect(manager.getStatus()).toMatchObject({ running: true, modelId: "code.gguf", gpuLayers: 0 });
    expect(manager.getStatus().lastError).toContain("CPU fallback");
    await manager.close();
  });

  test("rejects path traversal, separators, missing models, and non-GGUF files", async () => {
    const modelDirectory = await fixture();
    let launches = 0;
    const manager = createTeacherLlamaServerManager({
      executable: join(modelDirectory, "llama-server.exe"),
      modelDirectory,
      port: 8091,
      contextSize: 2048,
      gpuLayers: 0,
      fetchImpl: async () => new Response("", { status: 503 }),
      async launch() {
        launches++;
        return { isAlive: () => true, async stop() {} };
      },
    });
    await expect(manager.activateModel("../outside.gguf")).rejects.toThrow("installed GGUF");
    await expect(manager.activateModel("..\\outside.gguf")).rejects.toThrow("installed GGUF");
    await expect(manager.activateModel("missing.gguf")).rejects.toThrow();
    await expect(manager.activateModel("code.txt")).rejects.toThrow("installed GGUF");
    expect(launches).toBe(0);
    await manager.close();
  });

  test("rejects a model symlink that resolves outside the managed model directory", async () => {
    const modelDirectory = await fixture();
    const outside = await mkdtemp(join(tmpdir(), "wicked-outside-model-"));
    directories.push(outside);
    await writeFile(join(outside, "escape.gguf"), "outside");
    const { symlink } = await import("node:fs/promises");
    await symlink(join(outside, "escape.gguf"), join(modelDirectory, "escape.gguf"));
    const manager = createTeacherLlamaServerManager({
      executable: join(modelDirectory, "llama-server.exe"),
      modelDirectory,
      port: 8092,
      contextSize: 2048,
      gpuLayers: 0,
      fetchImpl: async () => new Response("", { status: 503 }),
      async launch() { throw new Error("must not launch"); },
    });
    await expect(manager.activateModel("escape.gguf")).rejects.toThrow("escaped");
    await manager.close();
  });

  test("reports a teacher server that exits unexpectedly", async () => {
    const modelDirectory = await fixture();
    let running = false;
    const manager = createTeacherLlamaServerManager({
      executable: join(modelDirectory, "llama-server.exe"),
      modelDirectory,
      port: 8094,
      contextSize: 2048,
      gpuLayers: 0,
      fetchImpl: async () => new Response("", { status: running ? 200 : 503 }),
      async launch() {
        running = true;
        return { isAlive: () => running, async stop() { running = false; } };
      },
    });
    await manager.activateModel("code.gguf");
    running = false;
    expect(manager.getStatus()).toMatchObject({ running: false, lastError: "llama-server exited unexpectedly." });
    await manager.close();
  });

  test("validates server configuration before any model can load", async () => {
    const modelDirectory = await fixture();
    expect(() => createTeacherLlamaServerManager({
      executable: "llama-server.exe",
      modelDirectory,
      port: 8093,
      contextSize: 2048,
      gpuLayers: 0,
    })).toThrow("absolute");
  });
});
