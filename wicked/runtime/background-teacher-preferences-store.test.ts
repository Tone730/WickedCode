import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";
import { createBackgroundTeacherPreferencesStore } from "./background-teacher-preferences-store";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "wicked-teacher-prefs-"));
  roots.push(root);
  return root;
}

const configured = {
  enabled: true,
  paused: false,
  teachers: [
    { id: "code", role: "code", modelId: "code.gguf", enabled: true, dailyBudget: 4, memoryMiB: 4096 },
  ],
  evaluatorModelId: "judge.gguf",
  intervalMinutes: 30,
  maxLessonsPerCycle: 2,
  quietHours: { start: "23:00", end: "07:00" },
};

describe("background teacher preference store", () => {
  test("loads safe defaults without enabling autonomous teaching", async () => {
    const root = await fixture();
    const store = createBackgroundTeacherPreferencesStore(join(root, "state", "teachers.json"));
    const value = await store.load();
    expect(value.enabled).toBe(false);
    expect(value.teachers).toEqual([]);
    expect(value.intervalMinutes).toBe(60);
  });

  test("can save an unconfigured disabled draft before any models are installed", async () => {
    const root = await fixture();
    const store = createBackgroundTeacherPreferencesStore(join(root, "state", "teachers.json"));
    const value = await store.save({
      enabled: false, paused: false, teachers: [], evaluatorModelId: "",
      intervalMinutes: 60, maxLessonsPerCycle: 2,
    });
    expect(value.enabled).toBe(false);
    expect(value.evaluatorModelId).toBe("");
  });

  test("does not allow enabling autonomous teaching without a teacher and separate evaluator", async () => {
    const root = await fixture();
    const store = createBackgroundTeacherPreferencesStore(join(root, "state", "teachers.json"));
    await expect(store.save({
      enabled: true, paused: false, teachers: [], evaluatorModelId: "",
      intervalMinutes: 60, maxLessonsPerCycle: 2,
    })).rejects.toThrow("evaluator");
  });

  test("persists and restores validated preferences atomically", async () => {
    const root = await fixture();
    const path = join(root, "state", "teachers.json");
    const store = createBackgroundTeacherPreferencesStore(path);
    await store.save(configured);
    expect(await store.load()).toEqual(configured);
    const file = await readFile(path, "utf8");
    expect(JSON.parse(file)).toEqual(configured);
  });

  test("rejects invalid preferences without replacing the existing settings", async () => {
    const root = await fixture();
    const path = join(root, "state", "teachers.json");
    const store = createBackgroundTeacherPreferencesStore(path);
    await store.save(configured);
    await expect(store.save({ ...configured, teachers: [{ ...configured.teachers[0], dailyBudget: -1 }] })).rejects.toThrow("rejected");
    expect(await store.load()).toEqual(configured);
  });

  test("rejects corrupt saved settings instead of silently enabling defaults", async () => {
    const root = await fixture();
    const path = join(root, "teachers.json");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(path, "{broken", "utf8");
    const store = createBackgroundTeacherPreferencesStore(path);
    await expect(store.load()).rejects.toThrow();
  });
});
