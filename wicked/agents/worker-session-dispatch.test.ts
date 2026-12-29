import { describe, expect, it, vi } from "vitest";
import { dispatchAgentWorkerTasks, type AgentWorkerDispatchHost, type AgentWorkerTask } from "./worker-session-dispatch";
import type { AgentModelAssignments } from "./model-assignment";
import { createModelDispatchEligibility } from "./model-dispatch-policy";

const assignments: AgentModelAssignments = {
  researcher: { primary: { provider: "local", modelId: "research" } },
  coder: { primary: { provider: "local", modelId: "coder" } },
  reviewer: { primary: { provider: "local", modelId: "reviewer" } },
};
const capabilities = () => ({ available: true, toolCalling: true, vision: false, contextLength: 16_000 });
const tasks: AgentWorkerTask[] = [
  { id: "research", role: "researcher", stage: "specialist", dependsOn: [], objective: "Inspect the code", access: "read-only" },
  { id: "review", role: "reviewer", stage: "review", dependsOn: ["research"], objective: "Review the findings", access: "read-only" },
];

describe("dispatchAgentWorkerTasks", () => {
  it("preflights every model before starting any session", async () => {
    const host: AgentWorkerDispatchHost = { requestApproval: vi.fn(async () => true), runTask: vi.fn(async () => ({ status: "completed", summary: "ok" })) };
    const result = await dispatchAgentWorkerTasks(tasks, assignments, (model) => model.modelId === "reviewer" ? undefined : capabilities(), host);
    expect(result.status).toBe("failed");
    expect(host.runTask).not.toHaveBeenCalled();
  });

  it("runs dependency waves in order and returns bounded results", async () => {
    const order: string[] = [];
    const host: AgentWorkerDispatchHost = {
      requestApproval: vi.fn(async () => true),
      runTask: vi.fn(async (task) => { order.push(task.id); return { status: "completed", summary: "x".repeat(5000) }; }),
    };
    const result = await dispatchAgentWorkerTasks(tasks, assignments, capabilities, host);
    expect(result.status).toBe("completed");
    expect(order).toEqual(["research", "review"]);
    expect(result.results[0]?.result?.summary).toHaveLength(4000);
  });

  it("serializes mutating work and requires approval", async () => {
    const mutating: AgentWorkerTask[] = [
      { id: "write-a", role: "coder", stage: "specialist", dependsOn: [], objective: "Edit A", access: "mutating" },
      { id: "write-b", role: "coder", stage: "specialist", dependsOn: [], objective: "Edit B", access: "mutating" },
    ];
    let active = 0;
    let peak = 0;
    const host: AgentWorkerDispatchHost = {
      requestApproval: vi.fn(async () => true),
      runTask: vi.fn(async () => { active++; peak = Math.max(peak, active); await Promise.resolve(); active--; return { status: "completed", summary: "done" }; }),
    };
    const result = await dispatchAgentWorkerTasks(mutating, assignments, capabilities, host, { maxParallel: 4 });
    expect(result.status).toBe("completed");
    expect(host.requestApproval).toHaveBeenCalledTimes(2);
    expect(peak).toBe(1);
  });

  it("stops dependent work after approval is declined", async () => {
    const host: AgentWorkerDispatchHost = { requestApproval: vi.fn(async () => false), runTask: vi.fn(async () => ({ status: "completed", summary: "unexpected" })) };
    const result = await dispatchAgentWorkerTasks([{ ...tasks[0]!, access: "mutating" }, tasks[1]!], assignments, capabilities, host);
    expect(result.status).toBe("paused");
    expect(host.runTask).not.toHaveBeenCalled();
  });

  it("preflights cross-provider fallbacks against quota and privacy policy", async () => {
    const withFallback: AgentModelAssignments = {
      researcher: {
        primary: { provider: "hosted", modelId: "research-cloud" },
        fallbacks: [{ provider: "local", modelId: "research-local" }],
      },
      reviewer: { primary: { provider: "local", modelId: "reviewer" } },
    };
    const selected: string[] = [];
    const host: AgentWorkerDispatchHost = {
      requestApproval: vi.fn(async () => true),
      runTask: vi.fn(async (_task, model) => {
        selected.push(model.provider + "/" + model.modelId);
        return { status: "completed", summary: "ok" };
      }),
    };
    const result = await dispatchAgentWorkerTasks(tasks, withFallback, capabilities, host, {
      isModelEligible: createModelDispatchEligibility({
        privacy: "approved-hosted",
        allowedProviders: ["local"],
        isLocalProvider: (provider) => provider === "local",
        getQuotaAvailability: (model) => model.modelId === "research-local" ? "available" : "unknown",
      }),
    });
    expect(result.status).toBe("completed");
    expect(selected[0]).toBe("local/research-local");
    expect(result.results[0]?.model.provider).toBe("local");
  });

  it("fails closed when every configured candidate is excluded by policy", async () => {
    const host: AgentWorkerDispatchHost = {
      requestApproval: vi.fn(async () => true),
      runTask: vi.fn(async () => ({ status: "completed", summary: "unexpected" })),
    };
    const result = await dispatchAgentWorkerTasks(tasks, assignments, capabilities, host, {
      isModelEligible: () => "model/account quota is confirmed exhausted",
    });
    expect(result.status).toBe("failed");
    expect(result.diagnostics.some((item) => item.includes("quota is confirmed exhausted"))).toBe(true);
    expect(host.runTask).not.toHaveBeenCalled();
  });

  it("rejects dependency cycles and malformed concurrency", async () => {
    const cyclic = [{ ...tasks[0]!, dependsOn: ["review"] }, tasks[1]!];
    const host: AgentWorkerDispatchHost = { requestApproval: vi.fn(async () => true), runTask: vi.fn(async () => ({ status: "completed", summary: "" })) };
    expect((await dispatchAgentWorkerTasks(cyclic, assignments, capabilities, host)).status).toBe("failed");
    expect((await dispatchAgentWorkerTasks(tasks, assignments, capabilities, host, { maxParallel: 99 })).status).toBe("failed");
  });
});
