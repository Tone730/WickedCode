import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, lstat, rename, unlink, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { validateTaskPlan, type TaskPlan } from "./task-plan";

const MAX_PLANS = 100;
const MAX_PLAN_BYTES = 2 * 1024 * 1024;
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

export interface TaskPlanEntry {
  id: string;
  goal: string;
  status: TaskPlan["status"];
  stepCount: number;
  completedSteps: number;
  updatedAt: string;
}

function validId(id: string): string {
  if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new Error("Task plan ID is invalid.");
  return id;
}

async function ensureDirectory(directory: string): Promise<string> {
  const root = resolve(directory);
  await mkdir(root, { recursive: true });
  const info = await lstat(root);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Task plan store must be a real directory.");
  return root;
}

function parseStoredTaskPlan(value: unknown): TaskPlan {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Stored task plan must be a JSON object.");
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.goal !== "string" || typeof raw.workspace !== "string" ||
      !["planned", "running", "paused", "completed", "failed", "cancelled"].includes(String(raw.status)) ||
      !Array.isArray(raw.steps) || raw.steps.length < 1 || raw.steps.length > 100) {
    throw new Error("Stored task plan metadata or step count is invalid.");
  }
  const validKinds = new Set(["inspect", "edit", "command", "review", "report", "blender-pbr"]);
  const validStatuses = new Set(["pending", "running", "waiting-approval", "completed", "failed", "cancelled"]);
  for (const entry of raw.steps) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Stored task plan contains an invalid step.");
    const step = entry as Record<string, unknown>;
    if (typeof step.id !== "string" || typeof step.title !== "string" ||
        !validKinds.has(String(step.kind)) || !validStatuses.has(String(step.status)) ||
        typeof step.requiresApproval !== "boolean" || !Array.isArray(step.dependsOn) ||
        step.dependsOn.length > 100 || step.dependsOn.some((dependency) => typeof dependency !== "string") ||
        (step.result !== undefined && typeof step.result !== "string") ||
        (step.approved !== undefined && typeof step.approved !== "boolean") ||
        (step.operation !== undefined && (!step.operation || typeof step.operation !== "object" || Array.isArray(step.operation)))) {
      throw new Error("Stored task plan contains an invalid step shape.");
    }
  }
  return value as TaskPlan;
}

function recoverForResume(plan: TaskPlan): TaskPlan {
  const recovered = structuredClone(plan);
  let interrupted = false;
  for (const step of recovered.steps) {
    if (step.status === "running" || step.status === "waiting-approval") {
      step.status = "pending";
      interrupted = true;
    }
    // Never persist an approval across application restarts.
    if (step.kind === "edit" || step.kind === "command" || step.requiresApproval) {
      step.approved = false;
    }
  }
  if (recovered.status === "running" || recovered.status === "planned") recovered.status = interrupted ? "paused" : "planned";
  if (recovered.status === "paused") recovered.status = "paused";
  return recovered;
}

async function readEntry(root: string, id: string): Promise<{ plan: TaskPlan; entry: TaskPlanEntry }> {
  const file = join(root, validId(id) + ".json");
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size > MAX_PLAN_BYTES) throw new Error("Stored task plan is not a bounded regular file.");
  let parsed: unknown;
  try { parsed = JSON.parse(await readFile(file, "utf8")); }
  catch { throw new Error("Stored task plan contains malformed JSON."); }
  const plan = recoverForResume(parseStoredTaskPlan(parsed));
  if (plan.id !== id) throw new Error("Stored task plan ID does not match its filename.");
  validId(plan.id);
  const errors = validateTaskPlan(plan);
  if (errors.length) throw new Error("Stored task plan failed validation: " + errors.join(" "));
  return {
    plan,
    entry: {
      id: plan.id,
      goal: plan.goal,
      status: plan.status,
      stepCount: plan.steps.length,
      completedSteps: plan.steps.filter((step) => step.status === "completed").length,
      updatedAt: info.mtime.toISOString(),
    },
  };
}

export async function listTaskPlans(directory: string): Promise<TaskPlanEntry[]> {
  const root = await ensureDirectory(directory);
  const names = (await readdir(root)).filter((name) => name.endsWith(".json"));
  if (names.length > MAX_PLANS) throw new Error("Task plan store exceeds the 100-plan limit.");
  const entries: TaskPlanEntry[] = [];
  for (const name of names) {
    const id = name.slice(0, -5);
    if (!ID_PATTERN.test(id) || basename(name) !== name) continue;
    entries.push((await readEntry(root, id)).entry);
  }
  return entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveTaskPlan(directory: string, plan: TaskPlan): Promise<TaskPlanEntry> {
  validId(plan.id);
  const errors = validateTaskPlan(plan);
  if (errors.length) throw new Error("Cannot persist invalid task plan: " + errors.join(" "));
  const root = await ensureDirectory(directory);
  const target = join(root, plan.id + ".json");
  const existing = await lstat(target).then((info) => info, (error: NodeJS.ErrnoException) => error.code === "ENOENT" ? undefined : Promise.reject(error));
  if (existing && (!existing.isFile() || existing.isSymbolicLink())) throw new Error("Refusing to replace a non-regular task plan entry.");
  if (!existing && (await readdir(root)).filter((name) => name.endsWith(".json")).length >= MAX_PLANS) throw new Error("Task plan store reached its 100-plan limit.");
  const serialized = JSON.stringify(plan, null, 2);
  if (new TextEncoder().encode(serialized).byteLength > MAX_PLAN_BYTES) throw new Error("Task plan exceeds the 2 MiB storage limit.");
  const temp = join(root, "." + plan.id + "." + randomUUID() + ".tmp");
  try {
    await writeFile(temp, serialized, { encoding: "utf8", flag: "wx", mode: 0o600 });
    const info = await lstat(temp);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("Temporary task plan failed validation.");
    await rename(temp, target);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
  return (await readEntry(root, plan.id)).entry;
}

export async function readTaskPlan(directory: string, id: string): Promise<TaskPlan> {
  return (await readEntry(await ensureDirectory(directory), id)).plan;
}

export async function deleteTaskPlan(directory: string, id: string): Promise<boolean> {
  const root = await ensureDirectory(directory);
  const target = join(root, validId(id) + ".json");
  const info = await lstat(target).catch((error: NodeJS.ErrnoException) => error.code === "ENOENT" ? undefined : Promise.reject(error));
  if (!info) return false;
  if (!info.isFile() || info.isSymbolicLink()) throw new Error("Refusing to delete a non-regular task plan entry.");
  await unlink(target);
  return true;
}
