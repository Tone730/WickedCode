import { describe, expect, test } from "bun:test";
import { buildAccessibilitySnapshot } from "./desktop-accessibility";
import { executeWindowsUiaAction, type WindowsUiaExecutionGate } from "./windows-uia-executor";
import type { WindowsUiaActionPlan } from "./windows-uia-actions";

const plan: WindowsUiaActionPlan = {
  version: 1,
  action: "invoke",
  snapshotId: "old-snapshot",
  capturedAt: "2026-12-19T12:00:00.000Z",
  window: { handle: "0x1234", processId: 42 },
  element: { preorderIndex: 1, role: "Button", name: "Save", automationId: "save", className: "Button" },
  requiresNativeConfirmation: true,
};

function snapshot(overrides: { handle?: string; processId?: number; name?: string; enabled?: boolean; capturedAt?: string } = {}) {
  return buildAccessibilitySnapshot({
    role: "Window",
    children: [{ role: "Button", name: overrides.name ?? "Save", automationId: "save", className: "Button", isEnabled: overrides.enabled ?? true }],
  }, {
    snapshotId: "fresh-snapshot",
    capturedAt: overrides.capturedAt ?? "2026-12-19T12:00:01.000Z",
    window: { handle: overrides.handle ?? "0x1234", processId: overrides.processId ?? 42, title: "Test" },
  });
}

function gate(overrides: Partial<WindowsUiaExecutionGate> = {}) {
  const calls: string[] = [];
  let authorized = true;
  const value: WindowsUiaExecutionGate = {
    isAuthorized: () => authorized,
    captureFreshSnapshot: async () => snapshot(),
    confirmNative: async () => { calls.push("confirm"); return true; },
    invokeHelper: async (args) => { calls.push("invoke:" + args.join("|")); return { exitCode: 0 }; },
    ...overrides,
  };
  return { value, calls, revoke: () => { authorized = false; } };
}

describe("fresh-snapshot Windows UIA executor", () => {
  test("requires fresh matching window/control and native approval before helper invocation", async () => {
    const state = gate();
    expect(await executeWindowsUiaAction(plan, state.value)).toEqual({ status: "completed" });
    expect(state.calls[0]).toBe("confirm");
    expect(state.calls[1]).toContain("invoke:");
  });

  test("rejects a changed foreground window or changed control fingerprint", async () => {
    const changedWindow = gate({ captureFreshSnapshot: async () => snapshot({ handle: "0x9999" }) });
    expect((await executeWindowsUiaAction(plan, changedWindow.value)).status).toBe("denied");
    expect(changedWindow.calls).toEqual([]);

    const changedControl = gate({ captureFreshSnapshot: async () => snapshot({ name: "Delete" }) });
    expect((await executeWindowsUiaAction(plan, changedControl.value)).status).toBe("denied");
    expect(changedControl.calls).toEqual([]);
  });

  test("rejects reused snapshot IDs and sensitive controls", async () => {
    const reused = gate({ captureFreshSnapshot: async () => buildAccessibilitySnapshot({
      role: "Window",
      children: [{ role: "Button", name: "Save", automationId: "save", className: "Button" }],
    }, {
      snapshotId: plan.snapshotId,
      capturedAt: "2026-12-19T12:00:02.000Z",
      window: { handle: "0x1234", processId: 42, title: "Test" },
    }) });
    expect((await executeWindowsUiaAction(plan, reused.value)).status).toBe("denied");

    const sensitive = gate({ captureFreshSnapshot: async () => snapshot({ name: "Reveal API key" }) });
    expect((await executeWindowsUiaAction(plan, sensitive.value)).status).toBe("denied");
  });

  test("rejects disabled controls and stale snapshot timestamps", async () => {
    const disabled = gate({ captureFreshSnapshot: async () => snapshot({ enabled: false }) });
    expect((await executeWindowsUiaAction(plan, disabled.value)).status).toBe("denied");
    const stale = gate({ captureFreshSnapshot: async () => snapshot({ capturedAt: "2026-12-19T11:59:00.000Z" }) });
    expect((await executeWindowsUiaAction(plan, stale.value)).status).toBe("denied");
  });

  test("rejects snapshots timestamped implausibly in the future", async () => {
    const future = gate({ captureFreshSnapshot: async () => snapshot({ capturedAt: new Date(Date.now() + 60_000).toISOString() }) });
    expect((await executeWindowsUiaAction(plan, future.value)).status).toBe("denied");
    expect(future.calls).toEqual([]);
  });

  test("does not invoke the helper if permission is revoked while native confirmation is open", async () => {
    const state = gate({ confirmNative: async () => { state.revoke(); return true; } });
    expect((await executeWindowsUiaAction(plan, state.value)).status).toBe("denied");
    expect(state.calls).toEqual([]);
  });

  test("rejects missing permission and helper failure", async () => {
    const denied = gate({ isAuthorized: () => false });
    expect((await executeWindowsUiaAction(plan, denied.value)).status).toBe("denied");
    const failed = gate({ invokeHelper: async () => ({ exitCode: 1, stderr: "rejected" }) });
    expect((await executeWindowsUiaAction(plan, failed.value)).status).toBe("denied");
  });
});
