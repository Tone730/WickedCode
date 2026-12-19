import { describe, expect, test } from "bun:test";
import { resolveScreenDisplayId } from "./screen-capture";

const displays = [{ id: "display-1" }, { id: "display-2" }];

describe("screen capture display selection", () => {
  test("defaults to the primary display", () => {
    expect(resolveScreenDisplayId(displays, undefined, "display-2")).toBe("display-2");
  });

  test("uses the first connected display if the primary is unavailable", () => {
    expect(resolveScreenDisplayId(displays, undefined, "missing")).toBe("display-1");
  });

  test("honors an explicitly selected connected display", () => {
    expect(resolveScreenDisplayId(displays, "display-1", "display-2")).toBe("display-1");
  });

  test("does not silently fall back when an explicit display was disconnected", () => {
    expect(() => resolveScreenDisplayId(displays, "display-3", "display-2")).toThrow("no longer available");
  });

  test("rejects empty display lists and malformed identifiers", () => {
    expect(() => resolveScreenDisplayId([], undefined, "display-1")).toThrow("No connected displays");
    expect(() => resolveScreenDisplayId(displays, "", "display-1")).toThrow("identifier is invalid");
    expect(() => resolveScreenDisplayId(displays, "x".repeat(129), "display-1")).toThrow("identifier is invalid");
  });
});
