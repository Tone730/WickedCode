import { describe, expect, it, vi } from "vitest";
import { createOpenCodeWorkerSessionHost } from "./worker-session-host";
import type { AgentWorkerTask } from "../worker-session-dispatch";

const task: AgentWorkerTask = {
  id: "inspect-types", role: "researcher", stage: "specialist", dependsOn: [],
  objective: "Inspect the type definitions.", access: "read-only",
};
const model = { provider: "ollama", modelId: "qwen2.5-coder:7b" };

function createSession() {
  const created: Array<Record<string, unknown>> = [];
  const session = {
    create: vi.fn(async (input: Record<string, unknown>) => {
      created.push(input);
      return { id: created.length === 1 ? "parent-session" : "worker-session" };
    }),
    prompt: vi.fn(async () => ({})),
    wait: vi.fn(async () => ({})),
    context: vi.fn(async () => ({
      messages: [
        { role: "user", content: [{ type: "text", text: "Inspect." }] },
        { role: "assistant", content: [{ type: "text", text: "Found three relevant types." }] },
      ],
    })),
    interrupt: vi.fn(async () => ({})),
  };
  const permission = { assert: vi.fn(async () => undefined) };
  return { session, permission, created };
}

describe("createOpenCodeWorkerSessionHost", () => {
  it("creates a parent and real child session, prompts, waits, and captures the result", async () => {
    const mock = createSession();
    const host = createOpenCodeWorkerSessionHost({
      session: mock.session,
      permission: mock.permission,
      projectDirectory: "C:/workspace",
      resolveAgent: (role) => role === "researcher" ? "explore" : undefined,
    });
    const result = await host.runTask(task, model);
    expect(result.status).toBe("completed");
    expect(result.summary).toContain("Found three relevant types.");
    expect(result.sessionID).toBe("worker-session");
    expect(mock.created[0]).toEqual({ title: "Wicked Code worker dispatch", location: { directory: "C:/workspace" } });
    expect(mock.created[1]).toMatchObject({
      parentID: "parent-session", agent: "explore",
      model: { providerID: "ollama", id: "qwen2.5-coder:7b" },
    });
    expect(mock.session.prompt).toHaveBeenCalledTimes(1);
    expect(mock.session.wait).toHaveBeenCalledWith({ sessionID: "worker-session" });
  });

  it("uses a task-scoped native permission assertion for mutating work", async () => {
    const mock = createSession();
    const host = createOpenCodeWorkerSessionHost({
      session: mock.session, permission: mock.permission,
      projectDirectory: "C:/workspace", resolveAgent: () => "build",
    });
    const approved = await host.requestApproval({ ...task, access: "mutating" }, model);
    expect(approved).toBe(true);
    expect(mock.permission.assert).toHaveBeenCalledWith(expect.objectContaining({
      sessionID: "parent-session", action: "wicked-worker-dispatch",
      resources: ["inspect-types"],
    }));
  });

  it("fails closed when the native approval is rejected", async () => {
    const mock = createSession();
    mock.permission.assert.mockRejectedValue(new Error("denied"));
    const host = createOpenCodeWorkerSessionHost({
      session: mock.session, permission: mock.permission,
      projectDirectory: "C:/workspace", resolveAgent: () => "build",
    });
    expect(await host.requestApproval({ ...task, access: "mutating" }, model)).toBe(false);
  });

  it("does not start a child after cancellation", async () => {
    const mock = createSession();
    const host = createOpenCodeWorkerSessionHost({
      session: mock.session, permission: mock.permission,
      projectDirectory: "C:/workspace", resolveAgent: () => "explore",
    });
    const controller = new AbortController();
    controller.abort();
    const result = await host.runTask(task, model, controller.signal);
    expect(result.status).toBe("cancelled");
    expect(mock.session.create).not.toHaveBeenCalled();
  });
});
