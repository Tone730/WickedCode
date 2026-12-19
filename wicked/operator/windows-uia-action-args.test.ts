import { describe, expect, test } from "bun:test";
import { buildWindowsUiaActionArgs } from "./windows-uia-action-args";
import type { WindowsUiaActionPlan } from "./windows-uia-actions";

const plan: WindowsUiaActionPlan = {
  version: 1,
  action: "invoke",
  snapshotId: "snapshot-1",
  capturedAt: "2026-12-19T12:00:00.000Z",
  window: { handle: "0x1234", processId: 42 },
  element: { preorderIndex: 3, role: "Button", name: "Save", automationId: "save", className: "Button" },
  requiresNativeConfirmation: true,
};

describe("Windows UIA action argument builder", () => {
  test("creates only fixed helper parameters and preserves fingerprint values as individual arguments", () => {
    expect(buildWindowsUiaActionArgs(plan)).toEqual([
      "-NoLogo", "-NoProfile", "-NonInteractive", "-File",
      "-Action", "invoke", "-WindowHandle", "0x1234", "-ProcessId", "42",
      "-PreorderIndex", "3", "-Role", "Button", "-Name", "Save",
      "-AutomationId", "save", "-ClassName", "Button",
    ]);
  });

  test("preserves spaces and shell metacharacters as inert individual argv values", () => {
    expect(buildWindowsUiaActionArgs({ ...plan, element: { ...plan.element, name: "Save & close; $HOME" } }))
      .toContain("Save & close; $HOME");
  });

  test("rejects missing confirmation, invalid identity, out-of-range index, and role mismatch", () => {
    expect(() => buildWindowsUiaActionArgs({ ...plan, requiresNativeConfirmation: false })).toThrow("confirmation");
    expect(() => buildWindowsUiaActionArgs({ ...plan, window: { ...plan.window, handle: "not-a-handle" } })).toThrow("identity");
    expect(() => buildWindowsUiaActionArgs({ ...plan, element: { ...plan.element, preorderIndex: 500 } })).toThrow("index");
    expect(() => buildWindowsUiaActionArgs({ ...plan, element: { ...plan.element, role: "Edit" } })).toThrow("role");
  });

  test("rejects embedded NUL bytes before process argument construction", () => {
    expect(() => buildWindowsUiaActionArgs({
      ...plan,
      element: { ...plan.element, name: "Save\\0button" },
    })).toThrow("fingerprint");
  });

  test("rejects malformed fingerprints and stale plan metadata", () => {
    expect(() => buildWindowsUiaActionArgs({ ...plan, element: { ...plan.element, name: "x".repeat(301) } })).toThrow("fingerprint");
    expect(() => buildWindowsUiaActionArgs({ ...plan, capturedAt: "not-a-date" })).toThrow("capture time");
  });
});
