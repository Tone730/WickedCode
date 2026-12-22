import { describe, expect, test } from "bun:test";
import {
  DEFAULT_BACKGROUND_TEACHER_PREFERENCES,
  createRecommendedBackgroundTeacherPreferences,
  isWithinBackgroundTeacherQuietHours,
  validateBackgroundTeacherPreferences,
} from "./background-teacher-preferences";

const valid = {
  enabled: true,
  paused: false,
  teachers: [
    { id: "code", role: "code", modelId: "coder-7b", enabled: true, dailyBudget: 24, memoryMiB: 6000 },
    { id: "reasoning", role: "reasoning", modelId: "reasoner-7b", enabled: true, dailyBudget: 12, memoryMiB: 6000 },
  ],
  evaluatorModelId: "judge-3b",
  intervalMinutes: 60,
  maxLessonsPerCycle: 2,
  quietHours: { start: "23:00", end: "07:00" },
};

describe("background teacher preferences", () => {
  test("autonomous teaching is disabled by default", () => {
    expect(DEFAULT_BACKGROUND_TEACHER_PREFERENCES.enabled).toBe(false);
    expect(DEFAULT_BACKGROUND_TEACHER_PREFERENCES.teachers).toEqual([]);
  });

  test("accepts independent teacher budgets and distinct evaluator", () => {
    const result = validateBackgroundTeacherPreferences(valid);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.teachers.map((teacher) => teacher.dailyBudget)).toEqual([24, 12]);
    }
  });

  test("rejects duplicate models and evaluator self-review", () => {
    const duplicate = structuredClone(valid);
    duplicate.teachers[1].modelId = duplicate.teachers[0].modelId;
    expect(validateBackgroundTeacherPreferences(duplicate).valid).toBe(false);
    const selfReview = { ...valid, evaluatorModelId: "coder-7b" };
    expect(validateBackgroundTeacherPreferences(selfReview).valid).toBe(false);
  });

  test("rejects unsafe budgets, invalid roles, and malformed model identifiers", () => {
    const invalid = structuredClone(valid);
    invalid.teachers[0].dailyBudget = 500;
    invalid.teachers[1].role = "admin";
    invalid.teachers[1].modelId = "../private/model";
    expect(validateBackgroundTeacherPreferences(invalid).valid).toBe(false);
  });

  test("requires explicit booleans and bounded scheduling values", () => {
    expect(validateBackgroundTeacherPreferences({ ...valid, enabled: "yes" }).valid).toBe(false);
    expect(validateBackgroundTeacherPreferences({ ...valid, intervalMinutes: 1 }).valid).toBe(false);
    expect(validateBackgroundTeacherPreferences({ ...valid, maxLessonsPerCycle: 99 }).valid).toBe(false);
  });

  test("quiet hours handle normal daytime ranges", () => {
    const quiet = { start: "09:00", end: "17:00" };
    expect(isWithinBackgroundTeacherQuietHours(new Date(2026, 0, 1, 9, 0), quiet)).toBe(true);
    expect(isWithinBackgroundTeacherQuietHours(new Date(2026, 0, 1, 16, 59), quiet)).toBe(true);
    expect(isWithinBackgroundTeacherQuietHours(new Date(2026, 0, 1, 17, 0), quiet)).toBe(false);
  });

  test("quiet hours handle midnight crossover and end boundary", () => {
    const quiet = { start: "23:00", end: "07:00" };
    expect(isWithinBackgroundTeacherQuietHours(new Date(2026, 0, 1, 23, 30), quiet)).toBe(true);
    expect(isWithinBackgroundTeacherQuietHours(new Date(2026, 0, 2, 2, 0), quiet)).toBe(true);
    expect(isWithinBackgroundTeacherQuietHours(new Date(2026, 0, 2, 7, 0), quiet)).toBe(false);
    expect(isWithinBackgroundTeacherQuietHours(new Date(2026, 0, 2, 12, 0), quiet)).toBe(false);
  });

  test("invalid or absent quiet hours do not block work", () => {
    expect(isWithinBackgroundTeacherQuietHours(new Date(2026, 0, 1, 12, 0))).toBe(false);
    expect(isWithinBackgroundTeacherQuietHours(new Date(2026, 0, 1, 12, 0), { start: "12:00", end: "12:00" })).toBe(false);
  });
});

describe("recommended background teacher configuration", () => {
  test("uses bundled models with independent teacher budgets and a separate evaluator", () => {
    const configured = createRecommendedBackgroundTeacherPreferences([
      "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf",
      "smollm2-1.7b-instruct-q4_k_m.gguf",
      "qwen2.5-0.5b-instruct-q4_k_m.gguf",
    ]);
    expect(configured.enabled).toBe(false);
    expect(configured.teachers).toHaveLength(2);
    expect(configured.teachers[0].role).toBe("code");
    expect(configured.teachers[1].role).toBe("general");
    expect(configured.teachers.every((teacher) => teacher.enabled && teacher.dailyBudget === 12)).toBe(true);
    expect(configured.evaluatorModelId).not.toBe(configured.teachers[0].modelId);
    expect(configured.evaluatorModelId).not.toBe(configured.teachers[1].modelId);
    expect(validateBackgroundTeacherPreferences(configured).valid).toBe(true);
  });

  test("refuses setup if any bundled model is missing", () => {
    expect(() => createRecommendedBackgroundTeacherPreferences([
      "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf",
    ])).toThrow("Install or restore the bundled teacher models first");
  });
});
