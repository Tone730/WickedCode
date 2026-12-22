import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";
import { createBackgroundTeacherDesktopService } from "./background-teacher-desktop-service";
import type { BackgroundTeacherPreferences } from "./background-teacher-preferences";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "wicked-teacher-service-"));
  roots.push(root);
  const models = join(root, "models");
  await mkdir(models);
  await writeFile(join(models, "code.gguf"), "teacher-model");
  await writeFile(join(models, "judge.gguf"), "evaluator-model");
  return { root, models };
}

function preferences(overrides: Partial<BackgroundTeacherPreferences> = {}): BackgroundTeacherPreferences {
  return {
    enabled: true,
    paused: false,
    teachers: [
      { id: "code", role: "code", modelId: "code.gguf", enabled: true, dailyBudget: 2, memoryMiB: 1024 },
    ],
    evaluatorModelId: "judge.gguf",
    intervalMinutes: 5,
    maxLessonsPerCycle: 1,
    ...overrides,
  };
}

describe("background teacher desktop service", () => {
  test("starts only on explicit opt-in and rotates teacher/evaluator through one local server", async () => {
    const { root, models } = await fixture();
    let serverRunning = false;
    const loaded: string[] = [];
    const inferred: string[] = [];
    const saved: string[] = [];
    const service = createBackgroundTeacherDesktopService({
      preferences: preferences(),
      executable: join(root, "llama-server.exe"),
      modelDirectory: models,
      statePath: join(root, "state.json"),
      knowledgePath: join(root, "approved.jsonl"),
      idleSeconds: () => 3600,
      availableRamMiB: () => 12_000,
      hardwareProbe: async () => ({ gpuMemoryGiB: 12 }),
      async fetchImpl(input, init) {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.endsWith("/health")) return new Response("", { status: serverRunning ? 200 : 503 });
        const model = (JSON.parse(init?.body as string) as { model: string }).model;
        inferred.push(model);
        const content = model === "judge.gguf"
          ? JSON.stringify({ approved: true, checksPassed: true, score: 0.95, rationale: "Verified synthetic lesson." })
          : "A self-contained synthetic lesson about reliable TypeScript testing.";
        return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
      },
      async launch({ args }) {
        loaded.push(args[args.indexOf("-m") + 1]);
        serverRunning = true;
        return { isAlive: () => serverRunning, async stop() { serverRunning = false; } };
      },
      onStatus(status) { if (status.completed) saved.push(String(status.completed)); },
    });

    expect(service.getStatus().enabled).toBe(true);
    expect(service.getStatus().running).toBe(false);
    await service.start();
    const deadline = Date.now() + 1_000;
    while (service.getStatus().completed === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(service.getStatus().running).toBe(true);
    expect(service.getStatus().completed).toBe(1);
    expect(inferred).toEqual(["code.gguf", "judge.gguf"]);
    expect(loaded).toEqual([
      join(models, "code.gguf"),
      join(models, "judge.gguf"),
    ]);
    expect(saved).toContain("1");
    expect(service.getStatus().teachers).toMatchObject([{ id: "code", dailyLimit: 2, lessonsToday: 1 }]);
    service.pause();
    expect(service.getStatus().paused).toBe(true);
    service.resume();
    expect(service.getStatus().paused).toBe(false);
    await service.stop();
    expect(serverRunning).toBe(false);
    expect(service.getStatus().running).toBe(false);
  });

  test("does not start inference when quiet hours are active", async () => {
    const { root, models } = await fixture();
    let launches = 0;
    const service = createBackgroundTeacherDesktopService({
      preferences: preferences({ quietHours: { start: "22:00", end: "06:00" } }),
      executable: join(root, "llama-server.exe"),
      modelDirectory: models,
      statePath: join(root, "state.json"),
      knowledgePath: join(root, "approved.jsonl"),
      idleSeconds: () => 3600,
      availableRamMiB: () => 12_000,
      hardwareProbe: async () => ({ gpuMemoryGiB: 12 }),
      now: () => new Date("2026-12-21T23:30:00"),
      async fetchImpl() { return new Response("", { status: 503 }); },
      async launch() {
        launches++;
        return { isAlive: () => true, async stop() {} };
      },
    });
    await service.start();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(launches).toBe(0);
    expect(service.getStatus().inference.running).toBe(false);
    await service.stop();
  });

  test("falls back to CPU-only scheduling when hardware telemetry fails", async () => {
    const { root, models } = await fixture();
    let running = false;
    const launched: Array<{ executable: string; gpuLayers: number }> = [];
    const cpuExecutable = join(root, "llama-server-cpu.exe");
    const service = createBackgroundTeacherDesktopService({
      preferences: preferences(),
      executable: join(root, "llama-server-vulkan.exe"),
      cpuExecutable,
      modelDirectory: models,
      statePath: join(root, "state.json"),
      knowledgePath: join(root, "approved.jsonl"),
      idleSeconds: () => 3600,
      availableRamMiB: () => 12_000,
      hardwareProbe: async () => { throw new Error("GPU probe unavailable"); },
      async fetchImpl(input, init) {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.endsWith("/health")) return new Response("", { status: running ? 200 : 503 });
        const model = (JSON.parse(init?.body as string) as { model: string }).model;
        const content = model === "judge.gguf"
          ? JSON.stringify({ approved: true, checksPassed: true, score: 0.9, rationale: "Passes." })
          : "A verified synthetic lesson.";
        return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
      },
      async launch({ executable, args }) {
        launched.push({ executable, gpuLayers: Number(args[args.indexOf("-ngl") + 1]) });
        running = true;
        return { isAlive: () => running, async stop() { running = false; } };
      },
    });
    await service.start();
    const deadline = Date.now() + 1_000;
    while (service.getStatus().completed === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(launched.length).toBeGreaterThan(0);
    expect(launched.every((entry) => entry.executable === cpuExecutable && entry.gpuLayers === 0)).toBe(true);
    await service.stop();
  });

  test("rejects disabled preferences and duplicate evaluator model before spawning", async () => {
    const { root, models } = await fixture();
    let launches = 0;
    const create = (prefs: BackgroundTeacherPreferences) => createBackgroundTeacherDesktopService({
      preferences: prefs,
      executable: join(root, "llama-server.exe"),
      modelDirectory: models,
      statePath: join(root, "state.json"),
      knowledgePath: join(root, "approved.jsonl"),
      hardwareProbe: async () => ({ gpuMemoryGiB: 0 }),
      async launch() {
        launches++;
        return { isAlive: () => true, async stop() {} };
      },
    });
    await expect(create(preferences({ enabled: false })).start()).rejects.toThrow("disabled");
    await expect(create(preferences({ evaluatorModelId: "code.gguf" })).start()).rejects.toThrow("different");
    expect(launches).toBe(0);
  });
});
