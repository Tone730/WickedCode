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

  test("forwards both caller and task cancellation to the existing IPC handlers", async () => {
    const callerController = new AbortController();
    const taskController = new AbortController();
    const seen: AbortSignal[] = [];
    const list = async (_input: { path?: string }, caller: { signal: AbortSignal }) => { seen.push(caller.signal); return []; };
    const read = async (_input: { path: string }, caller: { signal: AbortSignal }) => { seen.push(caller.signal); return {}; };
    const write = async (_input: { path: string; content: string; expectedSha256: string }, caller: { signal: AbortSignal }) => { seen.push(caller.signal); return {}; };
    const command = async (_input: { executable: string; args: string[]; cwd: string; purpose: string }, caller: { signal: AbortSignal }) => {
      seen.push(caller.signal);
      return { status: "completed", reason: "ok", exitCode: 0 };
    };
    const host = createOperatorTaskHost({
      listWorkspaceFiles: list,
      readTextFile: read,
      writeTextFile: write,
      runCommand: command,
    }, { signal: callerController.signal });

    await host.listWorkspaceFiles(undefined, taskController.signal);
    await host.readTextFile("a.txt", taskController.signal);
    await host.writeTextFile({ path: "a.txt", content: "x", expectedSha256: "b".repeat(64) }, taskController.signal);
    await host.runCommand({ executable: "bun", args: [], cwd: ".", purpose: "test" }, taskController.signal);
    expect(seen).toHaveLength(4);
    expect(seen.every((signal) => signal !== taskController.signal && signal !== callerController.signal)).toBe(true);
    callerController.abort();
    expect(seen.every((signal) => signal.aborted)).toBe(true);
  });

  test("task cancellation also reaches the handler when caller remains active", async () => {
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
    taskController.abort();
    expect(seen?.aborted).toBe(true);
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
