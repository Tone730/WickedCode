import { describe, expect, test } from "bun:test";
import {
  buildAccessibilitySnapshot,
  isSameForegroundWindow,
  resolveSnapshotElement,
  type RawAccessibilityNode,
} from "./desktop-accessibility";

const windowIdentity = { handle: "0x1234", processId: 42, title: "Calculator" };

describe("bounded accessibility snapshots", () => {
  test("normalizes UIA nodes and keeps references scoped to one snapshot", () => {
    const root: RawAccessibilityNode = {
      role: "Window", name: "Calculator", children: [
        { role: "Button", name: "Seven", automationId: "num7", isEnabled: true, bounds: { x: 1, y: 2, width: 30, height: 30 } },
      ],
    };
    const snapshot = buildAccessibilitySnapshot(root, { snapshotId: "snap-1", window: windowIdentity });
    expect(snapshot.nodeCount).toBe(2);
    expect(resolveSnapshotElement(snapshot, "snap-1", "e1")).toMatchObject({ role: "Button", name: "Seven" });
    expect(resolveSnapshotElement(snapshot, "snap-old", "e1")).toBeUndefined();
  });

  test("never exports password values or text", () => {
    const snapshot = buildAccessibilitySnapshot({
      role: "Edit", name: "Password", isPassword: true, value: "super-secret", text: "super-secret",
    }, { snapshotId: "snap-2", window: windowIdentity });
    expect(snapshot.root).not.toHaveProperty("value");
    expect(snapshot.root).not.toHaveProperty("text");
  });

  test("bounds depth, node count, strings, and invalid geometry", () => {
    const snapshot = buildAccessibilitySnapshot({
      role: "Window", name: "W".repeat(900), children: [
        { role: "Button", name: "A", bounds: { x: Number.NaN, y: 0, width: 20, height: 20 } },
        { role: "Button", name: "B" },
      ],
    }, { snapshotId: "snap-3", window: windowIdentity, maxNodes: 2 });
    expect(snapshot.nodeCount).toBe(2);
    expect(snapshot.truncated).toBe(true);
    expect(snapshot.root.name).toHaveLength(300);
    expect(snapshot.root.children[0]).not.toHaveProperty("bounds");
  });

  test("does not resolve disabled or offscreen controls", () => {
    const snapshot = buildAccessibilitySnapshot({
      role: "Window", children: [
        { role: "Button", name: "Disabled", isEnabled: false },
        { role: "Button", name: "Hidden", isOffscreen: true },
      ],
    }, { snapshotId: "snap-4", window: windowIdentity });
    expect(resolveSnapshotElement(snapshot, "snap-4", "e1")).toBeUndefined();
    expect(resolveSnapshotElement(snapshot, "snap-4", "e2")).toBeUndefined();
  });

  test("authorizes only a live snapshot element in the same foreground window", async () => {
    const { authorizeSnapshotAction } = await import("./desktop-accessibility");
    const snapshot = buildAccessibilitySnapshot({
      role: "Window", children: [{ role: "Button", name: "Save", isEnabled: true }],
    }, { snapshotId: "snap-action", window: windowIdentity });
    expect(authorizeSnapshotAction(snapshot, windowIdentity, "snap-action", "e1")).toMatchObject({ name: "Save" });
    expect(authorizeSnapshotAction(snapshot, { ...windowIdentity, processId: 43 }, "snap-action", "e1")).toBeUndefined();
    expect(authorizeSnapshotAction(snapshot, windowIdentity, "old-snapshot", "e1")).toBeUndefined();
  });

  test("requires the exact foreground window handle and process identity", () => {
    expect(isSameForegroundWindow(windowIdentity, windowIdentity)).toBe(true);
    expect(isSameForegroundWindow(windowIdentity, { ...windowIdentity, processId: 99 })).toBe(false);
    expect(isSameForegroundWindow(windowIdentity, undefined)).toBe(false);
  });

  test("rejects invalid window metadata and timestamps", () => {
    expect(() => buildAccessibilitySnapshot({}, {
      snapshotId: "bad", window: { ...windowIdentity, processId: 0 },
    })).toThrow("window identity");
    expect(() => buildAccessibilitySnapshot({}, {
      snapshotId: "bad", window: windowIdentity, capturedAt: "not-a-date",
    })).toThrow("timestamp");
  });
});
