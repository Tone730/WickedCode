import type { TaskStepKind } from "./task-plan";

export type TaskStepOperation =
  | { type: "inspect"; target: "workspace" | "file-list" | "text-file"; path?: string }
  | { type: "review" | "report"; prompt: string; inputStepIds: string[] }
  | { type: "edit"; path: string; content: string; expectedSha256: string }
  | { type: "command"; executable: string; args: string[]; purpose: string }
  | { type: "blender-pbr"; relativeSpecPath: string; outputDirectory: string; generatorScriptPath: string; reviewed: true; approved: true };

const MAX_TEXT = 64 * 1024;
const MAX_ARGS = 64;
const MAX_ARG_CHARS = 4_096;
const MAX_TOTAL_ARG_CHARS = 16_384;
const SAFE_EXECUTABLE = /^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,63}$/;
const SAFE_RELATIVE_PATH = /^(?!\/)(?![a-zA-Z]:)(?!\\\\)(?!.*(?:^|[\\/])\.\.(?:[\\/]|$))[a-zA-Z0-9._@+ -]+(?:[\\/][a-zA-Z0-9._@+ -]+)*$/;

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key)) && keys.every((key) => key in value);
}

function validText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && !value.includes("\0");
}

function validPath(value: unknown): value is string {
  return typeof value === "string" && value.length <= 512 && SAFE_RELATIVE_PATH.test(value) &&
    value.split(/[\\/]/).every((part) => part !== "." && part !== "..");
}

function validArgs(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length > MAX_ARGS) return false;
  let total = 0;
  for (let index = 0; index < value.length; index += 1) {
    const arg: unknown = value[index];
    if (typeof arg !== "string" || arg.length > MAX_ARG_CHARS || arg.includes("\0")) return false;
    total += arg.length;
    if (total > MAX_TOTAL_ARG_CHARS) return false;
  }
  return true;
}

/** Strictly validate declarative step data. This module never performs I/O or launches a process. */
export function validateTaskStepOperation(kind: TaskStepKind, value: unknown): string[] {
  const errors: string[] = [];
  if (!record(value)) return ["Task step operation must be an object."];
  const type = value.type;
  if (type !== kind) return ["Task step operation type must match its task kind."];

  if (kind === "inspect") {
    if (value.target === "workspace") {
      if (!exactKeys(value, ["type", "target"])) errors.push("Workspace inspection operation has unexpected fields.");
    } else if (value.target === "file-list" || value.target === "text-file") {
      if (!exactKeys(value, ["type", "target", "path"]) || !validPath(value.path)) errors.push("File inspection requires a safe workspace-relative path.");
    } else errors.push("Inspection target is not supported.");
  } else if (kind === "review" || kind === "report") {
    if (!exactKeys(value, ["type", "prompt", "inputStepIds"]) || !validText(value.prompt, 4_000) ||
        !Array.isArray(value.inputStepIds) || value.inputStepIds.length > 100 ||
        Array.from(value.inputStepIds).some((id) => typeof id !== "string" || !/^[a-zA-Z0-9._-]{1,64}$/.test(id)) ||
        new Set(value.inputStepIds).size !== value.inputStepIds.length) {
      errors.push("Review/report operation requires a bounded prompt and valid input step IDs.");
    }
  } else if (kind === "edit") {
    if (!exactKeys(value, ["type", "path", "content", "expectedSha256"]) || !validPath(value.path) ||
        typeof value.content !== "string" || value.content.length > MAX_TEXT || value.content.includes("\0") ||
        typeof value.expectedSha256 !== "string" || !/^[a-f0-9]{64}$/.test(value.expectedSha256)) {
      errors.push("Edit operation requires a safe relative path, bounded text content, and expected SHA-256.");
    }
  } else if (kind === "blender-pbr") {
    const absoluteScript = typeof value.generatorScriptPath === "string" && value.generatorScriptPath.length <= 1_024 &&
      /^(?:\\/|[a-zA-Z]:[\\\\/])/.test(value.generatorScriptPath) && !value.generatorScriptPath.includes("\\0");
    if (!exactKeys(value, ["type", "relativeSpecPath", "outputDirectory", "generatorScriptPath", "reviewed", "approved"]) ||
        !validPath(value.relativeSpecPath) || !validPath(value.outputDirectory) || !absoluteScript ||
        value.reviewed !== true || value.approved !== true) {
      errors.push("Blender PBR execution requires safe workspace-relative spec/output paths, an absolute bundled generator path, and explicit review/approval flags.");
    }
  } else if (kind === "command") {
    if (!exactKeys(value, ["type", "executable", "args", "purpose"]) ||
        typeof value.executable !== "string" || !SAFE_EXECUTABLE.test(value.executable) ||
        !validArgs(value.args) ||
        !validText(value.purpose, 500)) {
      errors.push("Command operation requires a reviewed executable name, bounded argv, and human-readable purpose.");
    }
  }
  return errors;
}
