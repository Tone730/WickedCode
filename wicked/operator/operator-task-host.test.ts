import { describe, expect, test } from "bun:test";
import { createOperatorTaskHost } from "./operator-task-host";

describe("Operator task host adapter", () => {
  test("maps typed operations to existing handler input shapes", async () => {
    const calls: unknown[] = [];
    const controller = new AbortController();
    const host = createOperatorTaskHost({
      listWorkspaceFiles: async (input) => { calls.push(["list", input]); return []; },
      readTextFile: async (input) => { calls.push(["read", input]); return { content: "ok" }; },
      writeTextFile: async (input) => { calls.push(["write", input]); return { path: input.path }; },
      runCommand: async (input) => { calls.push(["command", input]); return { status: "completed", reason: "ok", exitCode: 0 }; },
    }, { signal: controller.signal });

    await host.listWorkspaceFiles(undefined);
    await host.listWorkspaceFiles("src");
    await host.readTextFile("src/main.ts");
    await host.writeTextFile({ path: "src/main.ts", content: "new", expectedSha256: "a".repeat(64) });
    await host.runCommand({ executable: "bun", args: ["run", "build"], cwd: ".", purpose: "Build" });

    expect(calls).toEqual([
      ["list", { path: undefined }],
      ["list", { path: "src" }],
      ["read", { path: "src/main.ts" }],
      ["write", { path: "src/main.ts", content: "new", expectedSha256: "a".repeat(64) }],
      ["command", { executable: "bun", args: ["run", "build"], cwd: ".", purpose: "Build" }],
    ]);
  });

  test("forwards the saved plan workspace to every existing IPC handler", async () => {
    const controller = new AbortController();
    const expectedRoot = "/canonical/workspace";
    const seen: Array<string | undefined> = [];
    const host = createOperatorTaskHost({
      listWorkspaceFiles: async (_input, caller) => { seen.push(caller.workspaceRoot); return []; },
      readTextFile: async (_input, caller) => { seen.push(caller.workspaceRoot); return {}; },
      writeTextFile: async (_input, caller) => { seen.push(caller.workspaceRoot); return {}; },
      runCommand: async (_input, caller) => { seen.push(caller.workspaceRoot); return { status: "completed", reason: "ok", exitCode: 0 }; },
    }, { signal: controller.signal, workspaceRoot: expectedRoot });

    await host.listWorkspaceFiles(undefined);
    await host.readTextFile("src/main.ts");
    await host.writeTextFile({ path: "src/main.ts", content: "x", expectedSha256: "c".repeat(64) });
    await host.runCommand({ executable: "bun", args: ["test"], cwd: ".", purpose: "Run tests" });
    expect(seen).toEqual([expectedRoot, expectedRoot, expectedRoot, expectedRoot]);
  });

  test("does not dispatch handlers when caller or task is already cancelled", async () => {
    const callerController = new AbortController();
    const taskController = new AbortController();
    let calls = 0;
    const handlers = {
      listWorkspaceFiles: async () => { calls += 1; return []; },
      readTextFile: async () => { calls += 1; return {}; },
      writeTextFile: async () => { calls += 1; return {}; },
      runCommand: async () => { calls += 1; return { status: "completed", reason: "ok", exitCode: 0 }; },
    };

    callerController.abort();
    const callerBound = createOperatorTaskHost(handlers, { signal: callerController.signal, workspaceRoot: "/workspace" });
    await expect(callerBound.listWorkspaceFiles(undefined)).rejects.toThrow("before handler dispatch");

    callerController = new AbortController();
    taskController.abort();
    const taskBound = createOperatorTaskHost(handlers, { signal: callerController.signal, workspaceRoot: "/workspace" });
    await expect(taskBound.readTextFile("a.txt", taskController.signal)).rejects.toThrow("before handler dispatch");
    expect(calls).toBe(0);
  });

  test("forwards caller cancellation to in-flight IPC handlers", async () => {
    const callerController = new AbortController();
    const taskController = new AbortController();
    const seen: AbortSignal[] = [];
    const waitForAbort = (caller: { signal: AbortSignal }) => new Promise<{ status: string; reason: string; exitCode: number }>((resolve) => {
      seen.push(caller.signal);
      caller.signal.addEventListener("abort", () => resolve({ status: "cancelled", reason: "aborted", exitCode: -1 }), { once: true });
    });
    const host = createOperatorTaskHost({
      listWorkspaceFiles: async (_input, caller) => { await waitForAbort(caller); return []; },
      readTextFile: async (_input, caller) => { await waitForAbort(caller); return {}; },
      writeTextFile: async (_input, caller) => { await waitForAbort(caller); return {}; },
      runCommand: async (_input, caller) => waitForAbort(caller),
    }, { signal: callerController.signal });

    const pending = [
      host.listWorkspaceFiles(undefined, taskController.signal),
      host.readTextFile("a.txt", taskController.signal),
      host.writeTextFile({ path: "a.txt", content: "x", expectedSha256: "b".repeat(64) }, taskController.signal),
      host.runCommand({ executable: "bun", args: [], cwd: ".", purpose: "test" }, taskController.signal),
    ];
    await Promise.resolve();
    callerController.abort();
    await Promise.all(pending);
    expect(seen).toHaveLength(4);
    expect(seen.every((signal) => signal.aborted)).toBe(true);
  });

  test("task cancellation reaches an in-flight handler while caller remains active", async () => {
    const callerController = new AbortController();
    const taskController = new AbortController();
    let seen: AbortSignal | undefined;
    const host = createOperatorTaskHost({
      listWorkspaceFiles: async (_input, caller) => new Promise((resolve) => {
        seen = caller.signal;
        caller.signal.addEventListener("abort", () => resolve([]), { once: true });
      }),
      readTextFile: async (_input, caller) => { seen = caller.signal; return {}; },
      writeTextFile: async (_input, caller) => { seen = caller.signal; return {}; },
      runCommand: async (_input, caller) => { seen = caller.signal; return { status: "completed", reason: "ok", exitCode: 0 }; },
    }, { signal: callerController.signal });
    const pending = host.listWorkspaceFiles(undefined, taskController.signal);
    await Promise.resolve();
    taskController.abort();
    await pending;
    expect(seen?.aborted).toBe(true);
    expect(callerController.signal.aborted).toBe(false);
  });

  test("removes composed abort listeners after a handler completes", async () => {
    const callerController = new AbortController();
    const taskController = new AbortController();
    let seen: AbortSignal | undefined;
    const host = createOperatorTaskHost({
      listWorkspaceFiles: async (_input, caller) => { seen = caller.signal; return []; },
      readTextFile: async (_input, caller) => { seen = caller.signal; return {}; },
      writeTextFile: async (_input, caller) => { seen = caller.signal; return {}; },
      runCommand: async (_input, caller) => { seen = caller.signal; return { status: "completed", reason: "ok", exitCode: 0 }; },
    }, { signal: callerController.signal });
    await host.listWorkspaceFiles(undefined, taskController.signal);
    expect(seen?.aborted).toBe(false);
    callerController.abort();
    expect(seen?.aborted).toBe(false);
  });

  test("uses the original IPC caller signal when no task signal is supplied", async () => {
    const callerController = new AbortController();
    let seen: AbortSignal | undefined;
    const list = async (_input: { path?: string }, caller: { signal: AbortSignal }) => {
      seen = caller.signal;
      return [];
    };
    const read = async (_input: { path: string }, caller: { signal: AbortSignal }) => { seen = caller.signal; return {}; };
    const write = async (_input: { path: string; content: string; expectedSha256: string }, caller: { signal: AbortSignal }) => { seen = caller.signal; return {}; };
    const command = async (_input: { executable: string; args: string[]; cwd: string; purpose: string }, caller: { signal: AbortSignal }) => {
      seen = caller.signal;
      return { status: "completed", reason: "ok", exitCode: 0 };
    };
    const host = createOperatorTaskHost({
      listWorkspaceFiles: list,
      readTextFile: read,
      writeTextFile: write,
      runCommand: command,
    }, { signal: callerController.signal });
    await host.listWorkspaceFiles(undefined);
    expect(seen).toBe(callerController.signal);
  });
});
