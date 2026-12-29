import { planAgentDispatch } from "./dispatch-plan";
import type { AgentModelAssignments, AgentRole, ModelReference } from "./model-assignment";
import type { AgentCapabilityRequirements, ModelCapabilityResolver, ModelEligibilityResolver } from "./capability-routing";

export interface AgentWorkerTask {
  id: string;
  role: AgentRole;
  stage: "planning" | "specialist" | "review" | "validation";
  dependsOn: string[];
  objective: string;
  /** Read-only tasks may share a wave. Any task that can change files/tools is serialized. */
  access: "read-only" | "mutating";
  requiresApproval?: boolean;
  requirements?: AgentCapabilityRequirements;
}

export interface AgentWorkerResult {
  status: "completed" | "failed" | "cancelled";
  summary: string;
  sessionID?: string;
  changedFiles?: string[];
}

export interface AgentWorkerDispatchHost {
  /** Fresh, explicit approval for the exact task and selected model. */
  requestApproval(task: Readonly<AgentWorkerTask>, model: Readonly<ModelReference>, signal?: AbortSignal): Promise<boolean>;
  /** Adapter creates a real provider session and sends the task; native tool permissions remain authoritative. */
  runTask(task: Readonly<AgentWorkerTask>, model: Readonly<ModelReference>, signal?: AbortSignal): Promise<AgentWorkerResult>;
}

export interface AgentWorkerDispatchOptions {
  maxParallel?: number;
  signal?: AbortSignal;
  /** Host-owned quota, privacy, account, and provider-health gate for every candidate. */
  isModelEligible?: ModelEligibilityResolver;
}

export interface AgentWorkerDispatchReport {
  status: "completed" | "failed" | "cancelled" | "paused";
  results: Array<{ taskId: string; role: AgentRole; model: ModelReference; result?: AgentWorkerResult; error?: string }>;
  diagnostics: string[];
}

const MAX_TASKS = 64;
const MAX_OBJECTIVE_CHARS = 12_000;
const MAX_SUMMARY_CHARS = 4_000;
const MAX_CHANGED_FILES = 128;

function validateTasks(tasks: readonly AgentWorkerTask[]): string[] {
  if (!Array.isArray(tasks) || tasks.length < 1 || tasks.length > MAX_TASKS) {
    return ["Worker dispatch requires between 1 and 64 tasks."];
  }
  const ids = new Set<string>();
  for (const task of tasks) {
    if (!task || typeof task.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(task.id) ||
        ids.has(task.id) || typeof task.objective !== "string" || !task.objective.trim() ||
        task.objective.length > MAX_OBJECTIVE_CHARS ||
        !["read-only", "mutating"].includes(task.access) ||
        !["planning", "specialist", "review", "validation"].includes(task.stage) ||
        !Array.isArray(task.dependsOn) || task.dependsOn.length > MAX_TASKS ||
        task.dependsOn.some((id: string) => typeof id !== "string" || !id.trim()) ||
        (task.requiresApproval !== undefined && typeof task.requiresApproval !== "boolean")) {
      return ["Worker task contains invalid or out-of-bounds fields."];
    }
    ids.add(task.id);
  }
  for (const task of tasks) {
    if (new Set(task.dependsOn).size !== task.dependsOn.length) return ["Worker task contains duplicate dependencies: " + task.id];
    for (const dependency of task.dependsOn) {
      if (!ids.has(dependency) || dependency === task.id) return ["Worker task has an unknown or self dependency: " + task.id];
    }
  }
  return [];
}

function makeWaves(tasks: readonly AgentWorkerTask[], maxParallel: number): AgentWorkerTask[][] {
  const done = new Set<string>();
  const waves: AgentWorkerTask[][] = [];
  while (done.size < tasks.length) {
    const ready = tasks.filter((task) => !done.has(task.id) && task.dependsOn.every((id) => done.has(id)));
    if (!ready.length) throw new Error("Worker task dependencies contain a cycle.");
    // A mutating task is always isolated, even if the plan lists other ready work.
    const readOnly = ready.filter((task) => task.access === "read-only" && task.requiresApproval !== true).slice(0, maxParallel);
    const wave = readOnly.length ? readOnly : [ready[0]!];
    waves.push(wave);
    for (const task of wave) done.add(task.id);
  }
  return waves;
}

/**
 * Preflights every role/model before opening any session, then dispatches dependency
 * waves. Read-only tasks may run concurrently; mutating tasks run alone and require
 * explicit approval. This coordinator never executes tools or bypasses host permissions.
 */
export async function dispatchAgentWorkerTasks(
  tasks: readonly AgentWorkerTask[],
  assignments: AgentModelAssignments,
  getCapabilities: ModelCapabilityResolver,
  host: AgentWorkerDispatchHost,
  options: AgentWorkerDispatchOptions = {},
): Promise<AgentWorkerDispatchReport> {
  const validation = validateTasks(tasks);
  if (validation.length) return { status: "failed", results: [], diagnostics: validation };
  const maxParallel = options.maxParallel ?? 3;
  if (!Number.isSafeInteger(maxParallel) || maxParallel < 1 || maxParallel > 8) {
    return { status: "failed", results: [], diagnostics: ["maxParallel must be an integer between 1 and 8."] };
  }
  let waves: AgentWorkerTask[][];
  try { waves = makeWaves(tasks, maxParallel); }
  catch (error) { return { status: "failed", results: [], diagnostics: [error instanceof Error ? error.message : "Invalid worker dependencies."] }; }

  const plans = new Map<string, ModelReference>();
  const diagnostics: string[] = [];
  for (const task of tasks) {
    const plan = planAgentDispatch({ role: task.role, requirements: task.requirements }, assignments, getCapabilities, options.isModelEligible);
    if (!plan.ready || !plan.model) diagnostics.push(task.id + ": " + plan.diagnostics.join(" "));
    else plans.set(task.id, plan.model);
  }
  if (diagnostics.length) return { status: "failed", results: [], diagnostics };

  const results: AgentWorkerDispatchReport["results"] = [];
  const completed = new Set<string>();
  for (const wave of waves) {
    if (options.signal?.aborted) return { status: "cancelled", results, diagnostics };
    const runOne = async (task: AgentWorkerTask) => {
      const model = plans.get(task.id)!;
      if (task.access === "mutating" || task.requiresApproval) {
        let approved = false;
        try { approved = await host.requestApproval(structuredClone(task), structuredClone(model), options.signal); }
        catch (error) {
          return { taskId: task.id, role: task.role, model, error: error instanceof Error ? error.message : "Approval request failed." };
        }
        if (!approved) return { taskId: task.id, role: task.role, model, error: "Approval declined or dismissed." };
      }
      try {
        const result = await host.runTask(structuredClone(task), structuredClone(model), options.signal);
        if (!result || !["completed", "failed", "cancelled"].includes(result.status) || typeof result.summary !== "string") {
          return { taskId: task.id, role: task.role, model, error: "Worker adapter returned an invalid result." };
        }
        const safeResult: AgentWorkerResult = {
          status: result.status,
          summary: result.summary.slice(0, MAX_SUMMARY_CHARS),
          ...(typeof result.sessionID === "string" ? { sessionID: result.sessionID.slice(0, 128) } : {}),
          ...(Array.isArray(result.changedFiles) ? { changedFiles: result.changedFiles.slice(0, MAX_CHANGED_FILES).map((path) => String(path).slice(0, 512)) } : {}),
        };
        return { taskId: task.id, role: task.role, model, result: safeResult };
      } catch (error) {
        return { taskId: task.id, role: task.role, model, error: error instanceof Error ? error.message.slice(0, MAX_SUMMARY_CHARS) : "Worker session failed." };
      }
    };

    const waveResults = wave.length > 1
      ? await Promise.all(wave.map(runOne))
      : [await runOne(wave[0]!)];
    results.push(...waveResults);
    const failed = waveResults.find((item) => item.error || item.result?.status === "failed" || item.result?.status === "cancelled");
    if (failed) {
      const cancelled = options.signal?.aborted || failed.result?.status === "cancelled";
      return {
        status: cancelled ? "cancelled" : failed.error === "Approval declined or dismissed." ? "paused" : "failed",
        results,
        diagnostics: cancelled ? ["Dispatch cancelled; dependent tasks were not started."] : [failed.error ?? "Worker task failed; dependent tasks were not started."],
      };
    }
    for (const item of waveResults) completed.add(item.taskId);
  }
  return { status: completed.size === tasks.length ? "completed" : "failed", results, diagnostics };
}
