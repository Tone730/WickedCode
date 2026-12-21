import { EventEmitter } from "node:events";
import { describe, expect, test } from "bun:test";
import type { ChildProcess } from "node:child_process";
import { isManagedProcessAlive, terminateManagedProcess } from "./managed-process";

function fakeChild(options: { killed?: boolean; exitsOn?: "graceful" | "force" | "never" } = {}) {
  const child = new EventEmitter() as EventEmitter & {
    exitCode: number | null;
    signalCode: NodeJS.Signals | null;
    killed: boolean;
    kill: (signal?: NodeJS.Signals) => boolean;
    removeListener: EventEmitter["removeListener"];
  };
  child.exitCode = null;
  child.signalCode = null;
  child.killed = options.killed ?? false;
  child.kill = (signal?: NodeJS.Signals) => {
    child.killed = true;
    const shouldExit = options.exitsOn === "never" ? false
      : options.exitsOn === "force" ? signal === "SIGKILL"
      : signal !== "SIGKILL";
    if (shouldExit) queueMicrotask(() => {
      child.exitCode = signal === "SIGKILL" ? null : 0;
      child.signalCode = signal === "SIGKILL" ? "SIGKILL" : null;
      child.emit("exit", child.exitCode, child.signalCode);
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
    expect(child.exitCode).toBeNull();
    expect(child.signalCode).toBe("SIGKILL");
    expect(isManagedProcessAlive(child)).toBe(false);
  });

  test("does not claim success when the process refuses to exit", async () => {
    const child = fakeChild({ exitsOn: "never" });
    await expect(terminateManagedProcess(child, { gracefulTimeoutMs: 1, forceTimeoutMs: 1 }))
      .rejects.toThrow("handle remains active");
    expect(child.exitCode).toBeNull();
  });

  test("recognizes a process that already exited from a signal", async () => {
    const child = fakeChild({ exitsOn: "never" });
    (child as unknown as { signalCode: NodeJS.Signals | null }).signalCode = "SIGTERM";
    expect(isManagedProcessAlive(child)).toBe(false);
    await expect(terminateManagedProcess(child, { gracefulTimeoutMs: 1, forceTimeoutMs: 1 })).resolves.toBeUndefined();
  });

  test("rejects invalid timeouts", async () => {
    await expect(terminateManagedProcess(fakeChild(), { gracefulTimeoutMs: -1 })).rejects.toThrow("timeouts");
  });
});
