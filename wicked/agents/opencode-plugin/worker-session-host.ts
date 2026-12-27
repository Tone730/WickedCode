import type { AgentWorkerDispatchHost, AgentWorkerResult, AgentWorkerTask } from "../worker-session-dispatch";
import type { ModelReference } from "../model-assignment";

export interface OpenCodeWorkerSessionApi {
  create(input: {
    title: string;
    location?: { directory: string };
    parentID?: string;
    agent?: string;
    model?: { providerID: string; id: string };
  }): Promise<{ id: string }>;
  prompt(input: { sessionID: string; text: string }): Promise<unknown>;
  wait(input: { sessionID: string }): Promise<unknown>;
  context(input: { sessionID: string }): Promise<unknown>;
  interrupt(input: { sessionID: string }): Promise<unknown>;
}

export interface OpenCodeWorkerPermissionApi {
  assert(input: {
    sessionID: string;
    action: string;
    resources: string[];
    save: string[];
    message: string;
    metadata: Record<string, unknown>;
  }): Promise<void>;
}

export interface OpenCodeWorkerSessionHostOptions {
  session: OpenCodeWorkerSessionApi;
  permission: OpenCodeWorkerPermissionApi;
  projectDirectory: string;
  resolveAgent(role: AgentWorkerTask["role"]): string | undefined;
}

function extractAssistantText(value: unknown): string {
  const root = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const messages = Array.isArray(value) ? value : Array.isArray(root.messages) ? root.messages : [];
  const output: string[] = [];
  for (const item of messages) {
    if (!item || typeof item !== "object") continue;
    const message = item as Record<string, unknown>;
    const info = message.info && typeof message.info === "object" ? message.info as Record<string, unknown> : {};
    const role = message.role ?? info.role;
    if (role !== "assistant") continue;
    const parts = Array.isArray(message.parts) ? message.parts : Array.isArray(message.content) ? message.content : [];
    for (const raw of parts) {
      if (!raw || typeof raw !== "object") continue;
      const part = raw as Record<string, unknown>;
      if ((part.type === "text" || part.type === undefined) && typeof part.text === "string" && part.text.trim()) {
        output.push(part.text.trim());
      }
    }
  }
  return output.join("\n\n").slice(-4_000);
}

/**
 * Bridges guarded worker dispatch to real OpenCode child sessions. Mutations still
 * pass through OpenCode's native permission engine; the separate dispatch approval
 * is a one-time, task-scoped permission request.
 */
export function createOpenCodeWorkerSessionHost(
  options: OpenCodeWorkerSessionHostOptions,
): AgentWorkerDispatchHost {
  let parentSession: Promise<{ id: string }> | undefined;
  const getParent = () => parentSession ??= options.session.create({
    title: "Wicked Code worker dispatch",
    location: { directory: options.projectDirectory },
  });

  return {
    async requestApproval(task, model) {
      const parent = await getParent();
      try {
        await options.permission.assert({
          sessionID: parent.id,
          action: "wicked-worker-dispatch",
          resources: [task.id],
          save: [],
          message: "Approve this worker task using " + model.provider + "/" + model.modelId + "?\n\n" + task.objective.slice(0, 2_000),
          metadata: { taskId: task.id, role: task.role, stage: task.stage, access: task.access },
        });
        return true;
      } catch {
        return false;
      }
    },

    async runTask(task, model: ModelReference, signal): Promise<AgentWorkerResult> {
      if (signal?.aborted) return { status: "cancelled", summary: "Worker dispatch was cancelled." };
      const agent = options.resolveAgent(task.role);
      if (!agent) throw new Error("No OpenCode agent is configured for worker role: " + task.role);
      const parent = await getParent();
      const child = await options.session.create({
        title: "Wicked " + task.role + ": " + task.objective.slice(0, 72),
        parentID: parent.id,
        agent,
        model: { providerID: model.provider, id: model.modelId },
      });
      const prompt = [
        "You are a specialized Wicked Code worker.",
        "Task ID: " + task.id,
        "Role: " + task.role,
        "Stage: " + task.stage,
        "Access policy: " + task.access,
        "Dependencies completed: " + task.dependsOn.join(", "),
        "Objective:",
        task.objective,
        "",
        "Work only on this objective. Follow the active OpenCode agent's native tool permissions and approval prompts.",
        "When finished, report a concise result, key findings, checks run, and changed file paths. Do not claim checks passed unless you ran them.",
      ].join("\n");
      const interrupt = () => { void options.session.interrupt({ sessionID: child.id }).catch(() => undefined); };
      signal?.addEventListener("abort", interrupt, { once: true });
      try {
        await options.session.prompt({ sessionID: child.id, text: prompt });
        await options.session.wait({ sessionID: child.id });
        if (signal?.aborted) return { status: "cancelled", summary: "Worker session was interrupted after cancellation.", sessionID: child.id };
        const context = await options.session.context({ sessionID: child.id });
        const summary = extractAssistantText(context) || "Worker session completed without a readable assistant summary.";
        return { status: "completed", summary, sessionID: child.id };
      } catch (error) {
        return {
          status: signal?.aborted ? "cancelled" : "failed",
          summary: error instanceof Error ? error.message.slice(0, 4_000) : "OpenCode worker session failed.",
          sessionID: child.id,
        };
      } finally {
        signal?.removeEventListener("abort", interrupt);
      }
    },
  };
}
