import type { TaskOperationHost } from "./task-operation-executor";

export interface OperatorTaskCaller {
  signal: AbortSignal;
}

export interface OperatorTaskIpcHandlers {
  listWorkspaceFiles(input: { path?: string }, caller: OperatorTaskCaller): Promise<unknown>;
  readTextFile(input: { path: string }, caller: OperatorTaskCaller): Promise<unknown>;
  writeTextFile(input: { path: string; content: string; expectedSha256: string }, caller: OperatorTaskCaller): Promise<unknown>;
  runCommand(input: { executable: string; args: string[]; cwd: string; purpose: string }, caller: OperatorTaskCaller): Promise<{
    status: string;
    reason: string;
    exitCode?: number;
    stdout?: string;
    stderr?: string;
  }>;
}

/**
 * Adapts the existing main-process Operator handlers to the typed task
 * dispatcher. The handlers remain the security boundary: this adapter adds no
 * filesystem/process access and never fabricates approval. The same IPC caller
 * signal is forwarded so native dialogs and child processes can be cancelled.
 */
export function createOperatorTaskHost(
  handlers: OperatorTaskIpcHandlers,
  caller: OperatorTaskCaller,
): TaskOperationHost {
  return {
    listWorkspaceFiles: (path, signal) => handlers.listWorkspaceFiles(
      { path },
      signal ? { signal } : caller,
    ),
    readTextFile: (path, signal) => handlers.readTextFile(
      { path },
      signal ? { signal } : caller,
    ),
    writeTextFile: (input, signal) => handlers.writeTextFile(
      input,
      signal ? { signal } : caller,
    ),
    runCommand: (input, signal) => handlers.runCommand(
      { ...input, args: [...input.args] },
      signal ? { signal } : caller,
    ),
  };
}
