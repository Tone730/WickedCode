import { describe, expect, test } from "bun:test";
import { buildAccessibilitySnapshot } from "./desktop-accessibility";
import { prepareWindowsUiaAction } from "./windows-uia-actions";

const windowIdentity = { handle: "0x1234", processId: 42, title: "Calculator" };

function snapshot(children: Parameters<typeof buildAccessibilitySnapshot>[0]["children"]) {
  return buildAccessibilitySnapshot({
    role: "Window",
    name: "Calculator",
    children,
  }, { snapshotId: "snapshot-1", window: windowIdentity, capturedAt: "2026-12-19T12:00:00.000Z" });
}

describe("Windows UI Automation action policy", () => {
  test("creates a snapshot-local invoke plan with an explicit confirmation requirement", () => {
    const current = snapshot([{ role: "Button", name: "Seven", automationId: "num7", className: "Button" }]);
    expect(prepareWindowsUiaAction(current, windowIdentity, {
      snapshotId: "snapshot-1", ref: "e1", action: "invoke",
    })).toEqual({
      version: 1,
      action: "invoke",
      snapshotId: "snapshot-1",
      capturedAt: "2026-12-19T12:00:00.000Z",
      window: { handle: "0x1234", processId: 42 },
      element: { preorderIndex: 1, role: "Button", name: "Seven", automationId: "num7", className: "Button" },
      requiresNativeConfirmation: true,
    });
  });

  test("allows only role-appropriate toggle and selection patterns", () => {
    const current = snapshot([
      { role: "CheckBox", name: "Enable feature" },
      { role: "ListItem", name: "Option A" },
    ]);
    expect(prepareWindowsUiaAction(current, windowIdentity, {
      snapshotId: "snapshot-1", ref: "e1", action: "toggle",
    }).action).toBe("toggle");
    expect(prepareWindowsUiaAction(current, windowIdentity, {
      snapshotId: "snapshot-1", ref: "e2", action: "select",
    }).action).toBe("select");
  });

  test("rejects unsupported role/action combinations and sensitive labels", () => {
    const current = snapshot([
      { role: "Edit", name: "Search" },
      { role: "Button", name: "Delete account" },
      { role: "Button", name: "Password visibility" },
    ]);
    expect(() => prepareWindowsUiaAction(current, windowIdentity, {
      snapshotId: "snapshot-1", ref: "e1", action: "invoke",
    })).toThrow("role");
    expect(prepareWindowsUiaAction(current, windowIdentity, {
      snapshotId: "snapshot-1", ref: "e2", action: "invoke",
    }).requiresNativeConfirmation).toBe(true);
    expect(() => prepareWindowsUiaAction(current, windowIdentity, {
      snapshotId: "snapshot-1", ref: "e3", action: "invoke",
    })).toThrow("sensitive");
  });

  test("rejects stale refs, changed windows, disabled and offscreen elements", () => {
    const current = snapshot([
      { role: "Button", name: "Save" },
      { role: "Button", name: "Disabled", isEnabled: false },
      { role: "Button", name: "Offscreen", isOffscreen: true },
    ]);
    const request = { snapshotId: "snapshot-1", ref: "e1", action: "invoke" as const };
    expect(() => prepareWindowsUiaAction(current, { ...windowIdentity, processId: 99 }, request)).toThrow("stale");
    expect(() => prepareWindowsUiaAction(current, windowIdentity, { ...request, snapshotId: "old" })).toThrow("stale");
    expect(() => prepareWindowsUiaAction(current, windowIdentity, { ...request, ref: "e2" })).toThrow("stale");
    expect(() => prepareWindowsUiaAction(current, windowIdentity, { ...request, ref: "e3" })).toThrow("stale");
  });

  test("rejects malformed and unsupported requests", () => {
    const current = snapshot([{ role: "Button", name: "Save" }]);
    expect(() => prepareWindowsUiaAction(current, windowIdentity, {
      snapshotId: "snapshot-1", ref: "e1", action: "execute" as never,
    })).toThrow("Unsupported");
    expect(() => prepareWindowsUiaAction(current, windowIdentity, {
      snapshotId: "snapshot-1", ref: "arbitrary-selector", action: "invoke",
    })).toThrow("snapshot-local");
  });

  test("rejects refs outside the normalized snapshot node set", () => {
    const current = snapshot([{ role: "Button", name: "Save" }]);
    expect(() => prepareWindowsUiaAction(current, windowIdentity, {
      snapshotId: "snapshot-1", ref: "e9", action: "invoke",
    })).toThrow("stale");
  });
});
