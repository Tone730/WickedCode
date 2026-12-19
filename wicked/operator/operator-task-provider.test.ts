import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createOperatorTaskProvider } from "./operator-task-provider";
import { saveTaskPlan } from "./task-plan-store";
import type { TaskPlan } from "./task-plan";

const directories: string[] = [];
async function directory() {
  const path = await mkdtemp(join(tmpdir(), "wicked-operator-provider-"));
  directories.push(path);
  return path;
}
afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

function plan(workspace = "/canonical/workspace"): TaskPlan {
  return {
    id: "provider-plan",
    goal: "Inspect the selected workspace",
    workspace,
    status: "planned",
    steps: [{
      id: "inspect",
      kind: "inspect",
      title: "Inspect workspace",
      status: "pending",
      requiresApproval: true,
      dependsOn: [],
      operation: { type: "inspect", target: "workspace" },
    }],
  };
}

function handlers(onList: () => void = () => {}) {
  return {
    listWorkspaceFiles: async (_input: { path?: string }, caller: { signal: AbortSignal; workspaceRoot?: string }) => {
      expect(caller.workspaceRoot).toBe("/canonical/workspace");
      onList();
      return ["src/index.ts"];
    },
    readTextFile: async () => ({ path: "src/index.ts", content: "", sizeBytes: 0, sha256: "0".repeat(64) }),
    writeTextFile: async () => ({ path: "src/index.ts", sizeBytes: 0, recoveryId: "recovery", sha256: "0".repeat(64) }),
    runCommand: async () => ({ status: "completed", risk: "low", approval: "approved", reason: "ok", exitCode: 0 }),
  };
}

describe("Operator task provider production composition", () => {
  test("runs a saved plan through provider API, approval boundary, workspace guard, and existing handlers", async () => {
    const root = await directory();
    await saveTaskPlan(root, plan());
    let dispatches = 0;
    let approvals = 0;
    const provider = createOperatorTaskProvider({
      directory: root,
      handlers: handlers(() => { dispatches += 1; }),
      resolveCanonicalWorkspace: async () => "/canonical/workspace",
      getCurrentWorkspace: async () => "/canonical/workspace",
      requestApproval: async () => { approvals += 1; return true; },
    });
    const result = JSON.parse(await provider.api.start({ id: "provider-plan" }, { signal: new AbortController().signal }));
    expect(result.outcome).toBe("completed");
    expect(result.plan.status).toBe("completed");
    expect(dispatches).toBe(1);
    expect(approvals).toBe(1);
    await provider.close();
  });

  test("does not dispatch when the selected workspace changes during approval", async () => {
    const root = await directory();
    await saveTaskPlan(root, plan());
    let currentWorkspace = "/canonical/workspace";
    let dispatches = 0;
    const provider = createOperatorTaskProvider({
      directory: root,
      handlers: handlers(() => { dispatches += 1; }),
      resolveCanonicalWorkspace: async () => "/canonical/workspace",
      getCurrentWorkspace: async () => currentWorkspace,
      requestApproval: async () => { currentWorkspace = "/other/workspace"; return true; },
    });
    const result = JSON.parse(await provider.api.start({ id: "provider-plan" }, { signal: new AbortController().signal }));
    expect(result.outcome).toBe("paused");
    expect(dispatches).toBe(0);
    await provider.close();
  });

  test("rejects a saved plan from a different workspace before approval or dispatch", async () => {
    const root = await directory();
    await saveTaskPlan(root, plan("/other/workspace"));
    let approvals = 0;
    let dispatches = 0;
    const provider = createOperatorTaskProvider({
      directory: root,
      handlers: handlers(() => { dispatches += 1; }),
      resolveCanonicalWorkspace: async () => "/canonical/workspace",
      getCurrentWorkspace: async () => "/canonical/workspace",
      requestApproval: async () => { approvals += 1; return true; },
    });
    await expect(provider.api.start({ id: "provider-plan" }, { signal: new AbortController().signal }))
      .rejects.toThrow("does not match");
    expect(approvals).toBe(0);
    expect(dispatches).toBe(0);
    await provider.close();
  });
  test("provider shutdown cancels an open approval and waits for the terminal checkpoint", async () => {
    const root = await directory();
    await saveTaskPlan(root, plan());
    let approvalStarted!: () => void;
    const started = new Promise<void>((resolve) => { approvalStarted = resolve; });
    let dispatches = 0;
    const provider = createOperatorTaskProvider({
      directory: root,
      handlers: handlers(() => { dispatches += 1; }),
      resolveCanonicalWorkspace: async () => "/canonical/workspace",
      getCurrentWorkspace: async () => "/canonical/workspace",
      requestApproval: async () => {
        approvalStarted();
        return await new Promise<boolean>(() => {});
      },
    });
    const run = provider.api.start({ id: "provider-plan" }, { signal: new AbortController().signal });
    await started;
    const closing = provider.close();
    const result = JSON.parse(await run);
    await closing;
    expect(result.outcome).toBe("cancelled");
    expect(dispatches).toBe(0);
  });

});
