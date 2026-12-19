import {
  authorizeSnapshotAction,
  type AccessibilityNode,
  type AccessibilitySnapshot,
} from "./desktop-accessibility";

export type WindowsUiaActionKind = "invoke" | "toggle" | "select";

export interface WindowsUiaActionRequest {
  snapshotId: string;
  ref: string;
  action: WindowsUiaActionKind;
}

export interface WindowsUiaActionPlan {
  version: 1;
  action: WindowsUiaActionKind;
  snapshotId: string;
  capturedAt: string;
  window: { handle: string; processId: number };
  element: {
    preorderIndex: number;
    role: string;
    name: string;
    automationId: string;
    className: string;
  };
  requiresNativeConfirmation: true;
}

const ACTION_ROLES: Record<WindowsUiaActionKind, ReadonlySet<string>> = {
  invoke: new Set(["Button", "Hyperlink", "MenuItem", "SplitButton"]),
  toggle: new Set(["CheckBox", "ToggleButton"]),
  select: new Set(["ListItem", "TabItem", "TreeItem", "RadioButton"]),
};

const SENSITIVE_LABEL = /password|passcode|one[ -]?time code|security code|recovery code|credit.?card|card number|\bcvv\b|social security|\bssn\b|api.?key|secret|token/i;

function findPreorderIndex(root: AccessibilityNode, ref: string): number | undefined {
  let index = 0;
  const pending = [root];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.ref === ref) return index;
    index += 1;
    for (let i = node.children.length - 1; i >= 0; i -= 1) pending.push(node.children[i]);
  }
  return undefined;
}

/**
 * Produces a narrowly-scoped action descriptor. It does not execute an OS action:
 * the Windows host must re-resolve the element, compare its fingerprint and HWND/PID,
 * check the requested UIA pattern, and obtain native confirmation immediately before use.
 */
export function prepareWindowsUiaAction(
  snapshot: AccessibilitySnapshot,
  currentWindow: AccessibilitySnapshot["window"] | undefined,
  request: WindowsUiaActionRequest,
): WindowsUiaActionPlan {
  if (!request || !["invoke", "toggle", "select"].includes(request.action)) {
    throw new Error("Unsupported Windows UI Automation action.");
  }
  if (typeof request.snapshotId !== "string" || request.snapshotId.length > 128 ||
      typeof request.ref !== "string" || !/^e[0-9a-z]{1,8}$/.test(request.ref)) {
    throw new Error("A valid snapshot-local element reference is required.");
  }
  const node = authorizeSnapshotAction(snapshot, currentWindow, request.snapshotId, request.ref);
  if (!node) throw new Error("The accessibility element is stale, unavailable, disabled, offscreen, or belongs to another foreground window.");
  if (!ACTION_ROLES[request.action].has(node.role)) {
    throw new Error("The selected control role does not support this approved action type.");
  }
  if (SENSITIVE_LABEL.test(node.name)) {
    throw new Error("Controls with potentially sensitive labels cannot be activated through this UI Automation action layer.");
  }
  const preorderIndex = findPreorderIndex(snapshot.root, node.ref);
  if (preorderIndex === undefined || preorderIndex > 499) {
    throw new Error("The selected element is outside the bounded accessibility snapshot.");
  }
  return {
    version: 1,
    action: request.action,
    snapshotId: snapshot.snapshotId,
    capturedAt: snapshot.capturedAt,
    window: { handle: snapshot.window.handle, processId: snapshot.window.processId },
    element: {
      preorderIndex,
      role: node.role,
      name: node.name,
      automationId: node.automationId ?? "",
      className: node.className ?? "",
    },
    requiresNativeConfirmation: true,
  };
}
