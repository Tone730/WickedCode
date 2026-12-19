import type { AccessibilityNode, AccessibilitySnapshot } from "./desktop-accessibility";
import { buildWindowsUiaActionArgs } from "./windows-uia-action-args";
import type { WindowsUiaActionPlan } from "./windows-uia-actions";

export interface WindowsUiaExecutionGate {
  /** Must reflect the live Operator input-control grant, not a cached UI toggle. */
  isAuthorized(): boolean;
  /** Obtain a brand-new local UIA snapshot immediately before approval. */
  captureFreshSnapshot(): Promise<AccessibilitySnapshot>;
  /** Show a native OS-owned confirmation naming the exact control and operation. */
  confirmNative(plan: WindowsUiaActionPlan): Promise<boolean>;
  /** Spawn the trusted PowerShell/helper pair with argv and shell:false. */
  invokeHelper(args: string[]): Promise<{ exitCode: number; stderr?: string }>;
}

function nodeAtPreorder(root: AccessibilityNode, target: number): AccessibilityNode | undefined {
  let index = 0;
  const pending = [root];
  while (pending.length) {
    const node = pending.pop()!;
    if (index === target) return node;
    index += 1;
    for (let i = node.children.length - 1; i >= 0; i -= 1) pending.push(node.children[i]);
  }
  return undefined;
}

/**
 * Fail-closed UIA action orchestration. A stale snapshot is never used to select a live
 * element: the current foreground tree is recaptured, the HWND/PID and exact fingerprint
 * are compared, and native approval is followed by a second live authorization check.
 */
export async function executeWindowsUiaAction(
  plan: WindowsUiaActionPlan,
  gate: WindowsUiaExecutionGate,
): Promise<{ status: "completed" } | { status: "denied"; reason: string }> {
  if (!gate.isAuthorized()) return { status: "denied", reason: "Operator input-control permission is not active." };

  let fresh: AccessibilitySnapshot;
  try {
    fresh = await gate.captureFreshSnapshot();
  } catch {
    return { status: "denied", reason: "A fresh foreground accessibility snapshot could not be captured." };
  }
  if (!gate.isAuthorized()) return { status: "denied", reason: "Operator permission was revoked while refreshing the foreground window." };

  const oldTime = Date.parse(plan.capturedAt);
  const freshTime = Date.parse(fresh.capturedAt);
  const now = Date.now();
  if (!fresh.snapshotId || fresh.snapshotId === plan.snapshotId ||
      !Number.isFinite(oldTime) || !Number.isFinite(freshTime) ||
      oldTime > now + 5_000 || freshTime > now + 5_000 || freshTime < oldTime) {
    return { status: "denied", reason: "The foreground accessibility snapshot is stale or has invalid timing metadata." };
  }
  if (fresh.window.handle.toLowerCase() !== plan.window.handle.toLowerCase() ||
      fresh.window.processId !== plan.window.processId) {
    return { status: "denied", reason: "The foreground window changed since the control was selected." };
  }

  const node = nodeAtPreorder(fresh.root, plan.element.preorderIndex);
  const sensitiveLabel = /password|passcode|one[ -]?time code|security code|recovery code|credit.?card|card number|\bcvv\b|social security|\bssn\b|api.?key|secret|token/i;
  if (!node || !node.enabled || node.offscreen || sensitiveLabel.test(node.name) ||
      node.role !== plan.element.role ||
      node.name !== plan.element.name ||
      (node.automationId ?? "") !== plan.element.automationId ||
      (node.className ?? "") !== plan.element.className) {
    return { status: "denied", reason: "The selected control no longer matches the fresh accessibility tree." };
  }

  let args: string[];
  try {
    args = buildWindowsUiaActionArgs(plan);
  } catch {
    return { status: "denied", reason: "The requested UI Automation action plan is invalid." };
  }

  let approved = false;
  try {
    approved = await gate.confirmNative(plan);
  } catch {
    return { status: "denied", reason: "Native confirmation could not be completed." };
  }
  if (!approved) return { status: "denied", reason: "The user declined the UI Automation action." };
  if (!gate.isAuthorized()) return { status: "denied", reason: "Operator permission was revoked during native confirmation." };

  try {
    const result = await gate.invokeHelper(args);
    if (result.exitCode !== 0) {
      return { status: "denied", reason: "Windows UI Automation helper rejected the action." };
    }
    return { status: "completed" };
  } catch {
    return { status: "denied", reason: "Windows UI Automation helper could not be executed." };
  }
}
