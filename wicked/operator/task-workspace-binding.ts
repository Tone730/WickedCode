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
