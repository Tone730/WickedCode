import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  DEFAULT_BACKGROUND_TEACHER_PREFERENCES,
  validateBackgroundTeacherPreferences,
  type BackgroundTeacherPreferences,
} from "./background-teacher-preferences";

export interface BackgroundTeacherPreferencesStore {
  load(): Promise<BackgroundTeacherPreferences>;
  save(value: unknown): Promise<BackgroundTeacherPreferences>;
}

export function createBackgroundTeacherPreferencesStore(path: string): BackgroundTeacherPreferencesStore {
  const target = resolve(path);
  return {
    async load() {
      let raw: unknown;
      try {
        raw = JSON.parse(await readFile(target, "utf8")) as unknown;
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
          return structuredClone(DEFAULT_BACKGROUND_TEACHER_PREFERENCES);
        }
        throw error;
      }
      const result = validateBackgroundTeacherPreferences(raw);
      if (!result.valid) {
        throw new Error("Saved background teacher preferences are invalid: " + result.errors.join(" "));
      }
      return result.value;
    },
    async save(value) {
      const result = validateBackgroundTeacherPreferences(value);
      if (!result.valid) throw new Error("Background teacher preferences rejected: " + result.errors.join(" "));
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      const temporary = target + "." + randomUUID() + ".tmp";
      let handle: Awaited<ReturnType<typeof open>> | undefined;
      try {
        handle = await open(temporary, "wx", 0o600);
        await handle.writeFile(JSON.stringify(result.value, null, 2), "utf8");
        await handle.sync();
        await handle.close();
        handle = undefined;
        await rename(temporary, target);
      } catch (error) {
        if (handle) await handle.close().catch(() => undefined);
        await unlink(temporary).catch(() => undefined);
        throw error;
      }
      return result.value;
    },
  };
}
