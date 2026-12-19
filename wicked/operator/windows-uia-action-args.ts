import type { WindowsUiaActionPlan } from "./windows-uia-actions";

const ROLE_ACTIONS: Record<WindowsUiaActionPlan["action"], ReadonlySet<string>> = {
  invoke: new Set(["Button", "Hyperlink", "MenuItem", "SplitButton"]),
  toggle: new Set(["CheckBox", "ToggleButton"]),
  select: new Set(["ListItem", "TabItem", "TreeItem", "RadioButton"]),
};

/**
 * Converts a previously validated action plan into fixed PowerShell parameters.
 * The executable and script path are resolved by the trusted host, never by this
 * function or by model/user supplied plan fields.
 */
export function buildWindowsUiaActionArgs(plan: WindowsUiaActionPlan): string[] {
  if (!plan || plan.version !== 1 || plan.requiresNativeConfirmation !== true) {
    throw new Error("A versioned action plan requiring native confirmation is mandatory.");
  }
  if (!["invoke", "toggle", "select"].includes(plan.action)) {
    throw new Error("Unsupported Windows UI Automation action.");
  }
  if (!/^0x[0-9a-fA-F]{1,16}$/.test(plan.window.handle) ||
      !Number.isSafeInteger(plan.window.processId) || plan.window.processId < 1) {
    throw new Error("The foreground window identity is invalid.");
  }
  const element = plan.element;
  if (!Number.isInteger(element.preorderIndex) || element.preorderIndex < 0 || element.preorderIndex > 499) {
    throw new Error("The accessibility element index is outside the bounded snapshot.");
  }
  if (!ROLE_ACTIONS[plan.action].has(element.role)) {
    throw new Error("The element role is not approved for this action.");
  }
  const fields: Array<[string, string, number]> = [
    ["Role", element.role, 80],
    ["Name", element.name, 300],
    ["AutomationId", element.automationId, 128],
    ["ClassName", element.className, 128],
  ];
  for (const [label, value, max] of fields) {
    if (typeof value !== "string" || value.length > max || value.includes("\\0")) {
      throw new Error("The " + label + " fingerprint is invalid.");
    }
  }
  if (typeof plan.snapshotId !== "string" || !plan.snapshotId.length || plan.snapshotId.length > 128 ||
      typeof plan.capturedAt !== "string" || !Number.isFinite(Date.parse(plan.capturedAt))) {
    throw new Error("The snapshot identity or capture time is invalid.");
  }
  return [
    "-NoLogo", "-NoProfile", "-NonInteractive", "-File",
    "-Action", plan.action,
    "-WindowHandle", plan.window.handle,
    "-ProcessId", String(plan.window.processId),
    "-PreorderIndex", String(element.preorderIndex),
    "-Role", element.role,
    "-Name", element.name,
    "-AutomationId", element.automationId,
    "-ClassName", element.className,
  ];
}
