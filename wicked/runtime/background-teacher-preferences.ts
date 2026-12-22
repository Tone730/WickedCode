import type { BackgroundTeacherModel } from "./autonomous-teacher-daemon";

export interface BackgroundTeacherPreference {
  id: string;
  role: BackgroundTeacherModel["role"];
  modelId: string;
  enabled: boolean;
  /** Independent daily lesson allowance for this teacher. */
  dailyBudget: number;
  /** Estimated resident model + context footprint in MiB. */
  memoryMiB: number;
}

export interface BackgroundTeacherPreferences {
  /** Off by default; the user must explicitly enable autonomous teaching. */
  enabled: boolean;
  paused: boolean;
  teachers: BackgroundTeacherPreference[];
  evaluatorModelId: string;
  intervalMinutes: number;
  maxLessonsPerCycle: number;
  quietHours?: { start: string; end: string };
}

export const DEFAULT_BACKGROUND_TEACHER_PREFERENCES: BackgroundTeacherPreferences = {
  enabled: false,
  paused: false,
  teachers: [],
  evaluatorModelId: "",
  intervalMinutes: 60,
  maxLessonsPerCycle: 2,
};

const VALID_ROLES = new Set(["code", "reasoning", "vision", "general"]);
const VALID_ID = /^[a-z0-9][a-z0-9._:/-]{0,191}$/i;
const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function validateBackgroundTeacherPreferences(
  input: unknown,
): { valid: true; value: BackgroundTeacherPreferences } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, errors: ["Preferences must be an object."] };
  }
  const value = input as Record<string, unknown>;
  if (typeof value.enabled !== "boolean") errors.push("enabled must be a boolean.");
  if (typeof value.paused !== "boolean") errors.push("paused must be a boolean.");
  if (!Array.isArray(value.teachers)) errors.push("teachers must be an array.");
  if (typeof value.evaluatorModelId !== "string" ||
      (value.evaluatorModelId !== "" && !VALID_ID.test(value.evaluatorModelId)) ||
      (value.enabled === true && !VALID_ID.test(value.evaluatorModelId))) {
    errors.push("A valid local evaluator model ID is required when autonomous teaching is enabled.");
  }
  if (!Number.isInteger(value.intervalMinutes) || (value.intervalMinutes as number) < 5 || (value.intervalMinutes as number) > 1440) {
    errors.push("intervalMinutes must be an integer from 5 to 1440.");
  }
  if (!Number.isInteger(value.maxLessonsPerCycle) || (value.maxLessonsPerCycle as number) < 1 || (value.maxLessonsPerCycle as number) > 12) {
    errors.push("maxLessonsPerCycle must be an integer from 1 to 12.");
  }

  const teachers = Array.isArray(value.teachers) ? value.teachers : [];
  const ids = new Set<string>();
  const modelIds = new Set<string>();
  for (const [index, raw] of teachers.entries()) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push("Teacher " + index + " must be an object.");
      continue;
    }
    const teacher = raw as Record<string, unknown>;
    if (typeof teacher.id !== "string" || !VALID_ID.test(teacher.id) || ids.has(teacher.id)) {
      errors.push("Teacher " + index + " has an invalid or duplicate ID.");
    } else ids.add(teacher.id);
    if (typeof teacher.role !== "string" || !VALID_ROLES.has(teacher.role)) {
      errors.push("Teacher " + index + " has an unsupported role.");
    }
    if (typeof teacher.modelId !== "string" || !VALID_ID.test(teacher.modelId) || modelIds.has(teacher.modelId)) {
      errors.push("Teacher " + index + " has an invalid or duplicate model ID.");
    } else modelIds.add(teacher.modelId);
    if (typeof teacher.enabled !== "boolean") errors.push("Teacher " + index + " enabled must be a boolean.");
    if (!Number.isInteger(teacher.dailyBudget) || (teacher.dailyBudget as number) < 0 || (teacher.dailyBudget as number) > 96) {
      errors.push("Teacher " + index + " dailyBudget must be an integer from 0 to 96.");
    }
    if (!Number.isInteger(teacher.memoryMiB) || (teacher.memoryMiB as number) < 256 || (teacher.memoryMiB as number) > 262144) {
      errors.push("Teacher " + index + " memoryMiB must be an integer from 256 to 262144.");
    }
  }
  if (value.enabled === true && !teachers.some((teacher) =>
    teacher && typeof teacher === "object" && !Array.isArray(teacher) &&
    (teacher as Record<string, unknown>).enabled === true,
  )) {
    errors.push("Enable at least one teacher before enabling autonomous teaching.");
  }
  if (typeof value.evaluatorModelId === "string" && value.evaluatorModelId && modelIds.has(value.evaluatorModelId)) {
    errors.push("The evaluator model must be different from every teacher model.");
  }
  if (value.quietHours !== undefined) {
    const quiet = value.quietHours;
    if (!quiet || typeof quiet !== "object" || Array.isArray(quiet) ||
        typeof (quiet as Record<string, unknown>).start !== "string" ||
        typeof (quiet as Record<string, unknown>).end !== "string" ||
        !CLOCK.test((quiet as Record<string, string>).start) ||
        !CLOCK.test((quiet as Record<string, string>).end) ||
        (quiet as Record<string, string>).start === (quiet as Record<string, string>).end) {
      errors.push("quietHours must contain distinct valid local start and end times.");
    }
  }
  if (errors.length) return { valid: false, errors };
  return {
    valid: true,
    value: {
      enabled: value.enabled as boolean,
      paused: value.paused as boolean,
      teachers: teachers.map((teacher) => ({
        id: (teacher as Record<string, unknown>).id as string,
        role: (teacher as Record<string, unknown>).role as BackgroundTeacherModel["role"],
        modelId: (teacher as Record<string, unknown>).modelId as string,
        enabled: (teacher as Record<string, unknown>).enabled as boolean,
        dailyBudget: (teacher as Record<string, unknown>).dailyBudget as number,
        memoryMiB: (teacher as Record<string, unknown>).memoryMiB as number,
      })),
      evaluatorModelId: value.evaluatorModelId as string,
      intervalMinutes: value.intervalMinutes as number,
      maxLessonsPerCycle: value.maxLessonsPerCycle as number,
      ...(value.quietHours ? { quietHours: {
        start: (value.quietHours as { start: string }).start,
        end: (value.quietHours as { end: string }).end,
      } } : {}),
    },
  };
}

/** Uses local wall-clock time. Supports quiet periods that cross midnight. */
export function isWithinBackgroundTeacherQuietHours(
  date: Date,
  quietHours?: { start: string; end: string },
): boolean {
  if (!quietHours || !CLOCK.test(quietHours.start) || !CLOCK.test(quietHours.end) || quietHours.start === quietHours.end) return false;
  const current = date.getHours() * 60 + date.getMinutes();
  const [startHour, startMinute] = quietHours.start.split(":").map(Number);
  const [endHour, endMinute] = quietHours.end.split(":").map(Number);
  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  return start < end ? current >= start && current < end : current >= start || current < end;
}

/** Built-in offline model roles used by the one-click local teacher setup. */
export const RECOMMENDED_BACKGROUND_TEACHER_MODELS = {
  codeTeacher: "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf",
  generalTeacher: "smollm2-1.7b-instruct-q4_k_m.gguf",
  evaluator: "qwen2.5-0.5b-instruct-q4_k_m.gguf",
} as const;

/** Builds a ready-to-review configuration. The user must still press Start. */
export function createRecommendedBackgroundTeacherPreferences(
  installedModelIds: readonly string[],
): BackgroundTeacherPreferences {
  const installed = new Set(installedModelIds);
  const required = Object.values(RECOMMENDED_BACKGROUND_TEACHER_MODELS);
  const missing = required.filter((modelId) => !installed.has(modelId));
  if (missing.length) {
    throw new Error("Install or restore the bundled teacher models first: " + missing.join(", "));
  }
  return {
    enabled: false,
    paused: false,
    teachers: [
      {
        id: "wicked-code-teacher",
        role: "code",
        modelId: RECOMMENDED_BACKGROUND_TEACHER_MODELS.codeTeacher,
        enabled: true,
        dailyBudget: 12,
        memoryMiB: 2560,
      },
      {
        id: "wicked-general-teacher",
        role: "general",
        modelId: RECOMMENDED_BACKGROUND_TEACHER_MODELS.generalTeacher,
        enabled: true,
        dailyBudget: 12,
        memoryMiB: 2560,
      },
    ],
    evaluatorModelId: RECOMMENDED_BACKGROUND_TEACHER_MODELS.evaluator,
    intervalMinutes: 60,
    maxLessonsPerCycle: 2,
  };
}
