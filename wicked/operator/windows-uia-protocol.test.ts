import { describe, expect, test } from "bun:test";
import { parseWindowsUiaSnapshot } from "./windows-uia-protocol";

const response = {
  version: 1,
  capturedAt: "2026-12-19T12:00:00.000Z",
  window: { handle: "0x1234", processId: 42, title: "Calculator" },
  root: {
    role: "Window",
    name: "Calculator",
    isEnabled: true,
    children: [
      { role: "Button", name: "Seven", automationId: "num7", isEnabled: true, isOffscreen: false,
        bounds: { x: 1, y: 2, width: 30, height: 30 }, children: [] },
    ],
  },
};

describe("Windows UIA helper protocol", () => {
  test("parses a bounded read-only snapshot response", () => {
    const snapshot = parseWindowsUiaSnapshot(JSON.stringify(response), "snapshot-1");
    expect(snapshot.window).toEqual(response.window);
    expect(snapshot.nodeCount).toBe(2);
    expect(snapshot.root.children[0]).toMatchObject({ role: "Button", name: "Seven" });
  });

  test("rejects invalid JSON, oversized responses, and unsupported versions", () => {
    expect(() => parseWindowsUiaSnapshot("{", "x")).toThrow("invalid JSON");
    expect(() => parseWindowsUiaSnapshot(" ".repeat(2 * 1024 * 1024 + 1), "x")).toThrow("2 MiB");
    expect(() => parseWindowsUiaSnapshot(JSON.stringify({ ...response, version: 2 }), "x")).toThrow("version");
  });

  test("truncates oversized accessible labels instead of failing the whole snapshot", () => {
    const longTitle = "T".repeat(900);
    const longName = "N".repeat(900);
    const snapshot = parseWindowsUiaSnapshot(JSON.stringify({
      ...response,
      window: { ...response.window, title: longTitle },
      root: { ...response.root, name: longName },
    }), "x");
    expect(snapshot.window.title).toHaveLength(512);
    expect(snapshot.root.name).toHaveLength(300);
  });

  test("rejects malformed foreground identity and geometry", () => {
    expect(() => parseWindowsUiaSnapshot(JSON.stringify({
      ...response, window: { ...response.window, processId: 0 },
    }), "x")).toThrow("process ID");
    const invalidBounds = parseWindowsUiaSnapshot(JSON.stringify({
      ...response, root: { ...response.root, bounds: { x: 0, y: 0, width: -1, height: 1 } },
    }), "x");
    expect(invalidBounds.root).not.toHaveProperty("bounds");
  });

  test("rejects excessive depth and node counts before normalization", () => {
    let deep: Record<string, unknown> = { role: "Leaf", children: [] };
    for (let i = 0; i < 14; i++) deep = { role: "Panel", children: [deep] };
    expect(() => parseWindowsUiaSnapshot(JSON.stringify({ ...response, root: deep }), "x")).toThrow("depth");

    const many = Array.from({ length: 501 }, (_, i) => ({ role: "Button", name: String(i), children: [] }));
    expect(() => parseWindowsUiaSnapshot(JSON.stringify({
      ...response, root: { role: "Window", children: many },
    }), "x")).toThrow("node count");
  });

  test("rejects malformed accessibility state flags", () => {
    expect(() => parseWindowsUiaSnapshot(JSON.stringify({
      ...response, root: { ...response.root, isEnabled: "false" },
    }), "x")).toThrow("isEnabled must be boolean");
  });

  test("preserves the helper's truncation flag", () => {
    const snapshot = parseWindowsUiaSnapshot(JSON.stringify({ ...response, truncated: true }), "x");
    expect(snapshot.truncated).toBe(true);
  });

  test("password controls remain redacted through normalization", () => {
    const snapshot = parseWindowsUiaSnapshot(JSON.stringify({
      ...response,
      root: { role: "Edit", name: "Password", isPassword: true, value: "secret", text: "secret", children: [] },
    }), "x");
    expect(snapshot.root).not.toHaveProperty("value");
    expect(snapshot.root).not.toHaveProperty("text");
  });
});
