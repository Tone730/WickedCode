import { describe, expect, test } from "bun:test";
import { createTaskOperationExecutor, type TaskOperationHost } from "./task-operation-executor";
import type { TaskStep } from "./task-plan";

function step(operation: NonNullable<TaskStep["operation"]>, kind = operation.type): TaskStep {
  return { id: "step-1", kind: kind as TaskStep["kind"], title: "Test", status: "pending", requiresApproval: false, dependsOn: [], operation };
}

function fakeHost(overrides: Partial<TaskOperationHost> = {}): TaskOperationHost {
  return {
    listWorkspaceFiles: async (path) => ({ path }),
    readTextFile: async (path) => ({ path, content: "text" }),
    writeTextFile: async (input) => ({ ...input, recoveryId: "recovery" }),
    runCommand: async () => ({ status: "completed", reason: "ok", exitCode: 0, stdout: "built" }),
    ...overrides,
  };
}

describe("typed task operation executor", () => {
  test("routes workspace, list and text inspection to existing host methods", async () => {
    const calls: string[] = [];
    const executor = createTaskOperationExecutor(fakeHost({
      listWorkspaceFiles: async (path) => { calls.push("list:" + String(path)); return []; },
      readTextFile: async (path) => { calls.push("read:" + path); return "file"; },
    }));
    await executor(step({ type: "inspect", target: "workspace" }), { workspace: "/project" });
    await executor(step({ type: "inspect", target: "file-list", path: "src" }), { workspace: "/project" });
    await executor(step({ type: "inspect", target: "text-file", path: "src/app.ts" }), { workspace: "/project" });
    expect(calls).toEqual(["list:undefined", "list:src", "read:src/app.ts"]);
  });

  test("passes edit hash precondition unchanged to the host write boundary", async () => {
    let received: unknown;
    const executor = createTaskOperationExecutor(fakeHost({ writeTextFile: async (input) => { received = input; return "saved"; } }));
    const operation = { type: "edit" as const, path: "src/app.ts", content: "new", expectedSha256: "a".repeat(64) };
    await executor(step(operation), { workspace: "/project" });
    expect(received).toEqual({ path: "src/app.ts", content: "new", expectedSha256: "a".repeat(64) });
  });

  test("uses argv command boundary and rejects nonzero or denied command results", async () => {
    let received: unknown;
    const executor = createTaskOperationExecutor(fakeHost({ runCommand: async (input) => {
      received = input;
      return { status: "completed", reason: "ok", exitCode: 0, stdout: "built" };
    } }));
    await executor(step({ type: "command", executable: "bun", args: ["run", "build"], purpose: "Build" }), { workspace: "/project" });
    expect(received).toEqual({ executable: "bun", args: ["run", "build"], cwd: ".", purpose: "Build" });
    const denied = createTaskOperationExecutor(fakeHost({ runCommand: async () => ({ status: "denied", reason: "blocked" }) }));
    await expect(denied(step({ type: "command", executable: "bun", args: [], purpose: "Build" }), { workspace: "/project" })).rejects.toThrow("blocked");
  });

  test("does not return inspection results when cancellation arrives during the host read", async () => {
    const controller = new AbortController();
    const executor = createTaskOperationExecutor(fakeHost({
      listWorkspaceFiles: async () => {
        controller.abort();
        return ["src"];
      },
    }));
    await expect(executor(step({ type: "inspect", target: "workspace" }), {
      workspace: "/project",
      signal: controller.signal,
    })).rejects.toThrow("cancelled");
  });

  test("does not accept a command result after cancellation", async () => {
    const controller = new AbortController();
    const executor = createTaskOperationExecutor(fakeHost({
      runCommand: async () => {
        controller.abort();
        return { status: "completed", reason: "finished", exitCode: 0 };
      },
    }));
    await expect(executor(step({
      type: "command", executable: "bun", args: ["run", "build"], purpose: "Build",
    }), { workspace: "/project", signal: controller.signal })).rejects.toThrow("cancelled");
  });

  test("serializes an undefined host result without returning an undefined task result", async () => {
    const executor = createTaskOperationExecutor(fakeHost({
      listWorkspaceFiles: async () => undefined,
    }));
    await expect(executor(step({ type: "inspect", target: "workspace" }), {
      workspace: "/project",
    })).resolves.toBe("undefined");
  });

  test("refuses review/report without calling the host", async () => {
    const executor = createTaskOperationExecutor(fakeHost());
    await expect(executor(step({ type: "report", prompt: "Summarize", inputStepIds: [] }), { workspace: "/project" })).rejects.toThrow("not connected");
  });

  test("checks cancellation before dispatch and rejects malformed operations", async () => {
    const controller = new AbortController();
    controller.abort();
    const executor = createTaskOperationExecutor(fakeHost());
    await expect(executor(step({ type: "inspect", target: "workspace" }), { workspace: "/project", signal: controller.signal })).rejects.toThrow("cancelled");
    await expect(executor(step({ type: "inspect", target: "text-file", path: "../secret" }), { workspace: "/project" })).rejects.toThrow("safe workspace-relative");
  });
});
