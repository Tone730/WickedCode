import type { TaskOperationHost } from "./task-operation-executor";

export interface OperatorTaskCaller {
  signal: AbortSignal;
  /** Canonical workspace captured from the saved task plan, when task-bound. */
  workspaceRoot?: string;
}

export interface OperatorTaskIpcHandlers {
  listWorkspaceFiles(input: { path?: string }, caller: OperatorTaskCaller): Promise<string[]>;
  readTextFile(input: { path: string }, caller: OperatorTaskCaller): Promise<{
    path: string;
    content: string;
    sizeBytes: number;
    sha256: string;
  }>;
  writeTextFile(input: { path: string; content: string; expectedSha256: string }, caller: OperatorTaskCaller): Promise<{
    path: string;
    sizeBytes: number;
    recoveryId: string;
    sha256: string;
  }>;
  runCommand(input: { executable: string; args: readonly string[]; cwd: string; purpose: string }, caller: OperatorTaskCaller): Promise<{
    status: string;
    risk: string;
    approval: string;
    reason: string;
    exitCode?: number;
    stdout?: string;
    stderr?: string;
    durationMs?: number;
  }>;
}

/**
 * Adapts the existing main-process Operator handlers to the typed task
 * dispatcher. The handlers remain the security boundary: this adapter adds no
 * filesystem/process access and never fabricates approval. The same IPC caller
 * signal is forwarded so native dialogs and child processes can be cancelled.
 */
async function withCombinedSignal<T>(
  callerSignal: AbortSignal,
  taskSignal: AbortSignal | undefined,
  operation: (caller: OperatorTaskCaller) => Promise<T>,
  workspaceRoot: string | undefined,
): Promise<T> {
  if (callerSignal.aborted || taskSignal?.aborted) {
    throw new Error("Task operation was cancelled before handler dispatch.");
  }
  if (!taskSignal) return operation({ signal: callerSignal, workspaceRoot });
  const combined = new AbortController();
  const forward = (source: AbortSignal) => {
    if (!combined.signal.aborted) combined.abort(source.reason);
  };
  if (callerSignal.aborted) forward(callerSignal);
  if (taskSignal.aborted) forward(taskSignal);
  const abortCaller = () => forward(callerSignal);
  const abortTask = () => forward(taskSignal);
  callerSignal.addEventListener("abort", abortCaller, { once: true });
  taskSignal.addEventListener("abort", abortTask, { once: true });
  try {
    if (combined.signal.aborted) {
      throw new Error("Task operation was cancelled before handler dispatch.");
    }
    return await operation({ signal: combined.signal, workspaceRoot });
  } finally {
    callerSignal.removeEventListener("abort", abortCaller);
    taskSignal.removeEventListener("abort", abortTask);
  }
}

/**
 * Adapts the existing main-process Operator handlers to the typed task
 * dispatcher. The handlers remain the security boundary: this adapter adds no
 * filesystem/process access and never fabricates approval. Both the task and
 * original IPC caller cancellation signals are preserved.
 */
export function createOperatorTaskHost(
  handlers: OperatorTaskIpcHandlers,
  caller: OperatorTaskCaller,
): TaskOperationHost {
  return {
    listWorkspaceFiles: (path, signal) => withCombinedSignal(caller.signal, signal, (combined) =>
      handlers.listWorkspaceFiles({ path }, combined), caller.workspaceRoot),
    readTextFile: (path, signal) => withCombinedSignal(caller.signal, signal, (combined) =>
      handlers.readTextFile({ path }, combined), caller.workspaceRoot),
    writeTextFile: (input, signal) => withCombinedSignal(caller.signal, signal, (combined) =>
      handlers.writeTextFile(input, combined), caller.workspaceRoot),
    runCommand: (input, signal) => withCombinedSignal(caller.signal, signal, (combined) =>
      handlers.runCommand({ ...input, args: [...input.args] }, combined), caller.workspaceRoot),
  };
}
