import { EventEmitter } from "node:events";
import { describe, expect, test } from "bun:test";
import type { ChildProcess } from "node:child_process";
import { terminateManagedProcess } from "./managed-process";

function fakeChild(options: { killed?: boolean; exitsOn?: "graceful" | "force" | "never" } = {}) {
  const child = new EventEmitter() as EventEmitter & {
    exitCode: number | null;
    killed: boolean;
    kill: (signal?: NodeJS.Signals) => boolean;
    removeListener: EventEmitter["removeListener"];
  };
  child.exitCode = null;
  child.killed = options.killed ?? false;
  child.kill = (signal?: NodeJS.Signals) => {
    child.killed = true;
    const shouldExit = options.exitsOn === "never" ? false
      : options.exitsOn === "force" ? signal === "SIGKILL"
      : signal !== "SIGKILL";
    if (shouldExit) queueMicrotask(() => {
      child.exitCode = 0;
      child.emit("exit", 0, null);
    });
    return true;
  };
  return child as unknown as ChildProcess;
}

describe("managed child process shutdown", () => {
  test("waits for the graceful exit event", async () => {
    const child = fakeChild({ exitsOn: "graceful" });
    await expect(terminateManagedProcess(child, { gracefulTimeoutMs: 20, forceTimeoutMs: 20 })).resolves.toBeUndefined();
    expect(child.exitCode).toBe(0);
  });

  test("escalates an already-signalled process and waits for forced exit", async () => {
    const child = fakeChild({ killed: true, exitsOn: "force" });
    await expect(terminateManagedProcess(child, { gracefulTimeoutMs: 1, forceTimeoutMs: 20 })).resolves.toBeUndefined();
    expect(child.exitCode).toBe(0);
  });

  test("does not claim success when the process refuses to exit", async () => {
    const child = fakeChild({ exitsOn: "never" });
    await expect(terminateManagedProcess(child, { gracefulTimeoutMs: 1, forceTimeoutMs: 1 }))
      .rejects.toThrow("handle remains active");
    expect(child.exitCode).toBeNull();
  });

  test("rejects invalid timeouts", async () => {
    await expect(terminateManagedProcess(fakeChild(), { gracefulTimeoutMs: -1 })).rejects.toThrow("timeouts");
  });
});
