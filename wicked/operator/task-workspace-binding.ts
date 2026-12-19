/**
 * Enforces the immutable workspace captured by a saved task plan at the
 * existing Operator handler boundary. Ordinary interactive calls omit the
 * expected root and continue through the normal selected-workspace policy.
 */
export function assertTaskWorkspace(root: string, expectedWorkspace: string | undefined): void {
  if (expectedWorkspace !== undefined && root !== expectedWorkspace) {
    throw new Error("The selected workspace no longer matches this task's original workspace.");
  }
}


/**
 * Reads the private task binding added by the main-process task adapter.
 * OpenCode's public IPC Caller type intentionally does not expose this field,
 * so the extension is checked at this narrow boundary instead of widening or
 * modifying the upstream SDK contract.
 */
export function getTaskWorkspaceRoot<T extends { signal: AbortSignal }>(caller: T): string | undefined {
  const workspaceRoot = (caller as { workspaceRoot?: unknown }).workspaceRoot;
  return typeof workspaceRoot === "string" && workspaceRoot.length > 0 ? workspaceRoot : undefined;
}
