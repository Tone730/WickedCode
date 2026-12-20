import type { ChildProcess } from "node:child_process";

export interface ManagedProcessStopOptions {
  gracefulTimeoutMs?: number;
  forceTimeoutMs?: number;
}

export function isManagedProcessAlive(child: ChildProcess): boolean {
  return child.exitCode === null && child.signalCode === null;
}

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
  if (!isManagedProcessAlive(child)) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (exited: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.removeListener("exit", onExit);
      resolve(exited || !isManagedProcessAlive(child));
    };
    const onExit = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    child.once("exit", onExit);
    if (!isManagedProcessAlive(child)) finish(true);
  });
}

/**
 * Sends a graceful termination request, then escalates. It never reports
 * success or discards the caller's process handle until exit is observed.
 */
export async function terminateManagedProcess(
  child: ChildProcess,
  options: ManagedProcessStopOptions = {},
): Promise<void> {
  const gracefulTimeoutMs = options.gracefulTimeoutMs ?? 5000;
  const forceTimeoutMs = options.forceTimeoutMs ?? 5000;
  if (!Number.isFinite(gracefulTimeoutMs) || gracefulTimeoutMs < 0 ||
      !Number.isFinite(forceTimeoutMs) || forceTimeoutMs < 0) {
    throw new RangeError("Process termination timeouts must be non-negative finite numbers.");
  }
  if (!isManagedProcessAlive(child)) return;

  if (!child.killed) child.kill();
  if (await waitForExit(child, gracefulTimeoutMs)) return;

  // On Windows SIGKILL is mapped to TerminateProcess; on POSIX it forces exit.
  child.kill("SIGKILL");
  if (await waitForExit(child, forceTimeoutMs)) return;

  throw new Error("The managed process did not exit after graceful and forced termination; its handle remains active.");
}
