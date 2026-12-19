import { describe, expect, test } from "bun:test";
import { buildScreenVisionAttachment } from "./vision-attachment";

describe("screen vision attachment", () => {
  test("creates the OpenCode data-URL attachment without rewriting image bytes", () => {
    const uri = "data:image/png;base64,aGVsbG8=";
    const result = buildScreenVisionAttachment(uri, "Display 2", "2026-12-19T12:00:00.000Z");
    expect(result.uri).toBe(uri);
    expect(result.name).toBe("wicked-screen-capture.png");
    expect(result.description).toContain("Display 2");
  });

  test("rejects non-PNG and malformed base64 data URLs", () => {
    expect(() => buildScreenVisionAttachment("data:image/jpeg;base64,aGVsbG8=", "Display 1", "2026-12-19T12:00:00Z")).toThrow("valid PNG");
    expect(() => buildScreenVisionAttachment("data:image/png;base64,abc", "Display 1", "2026-12-19T12:00:00Z")).toThrow("valid PNG");
  });

  test("rejects empty and oversized screenshots", () => {
    expect(() => buildScreenVisionAttachment("data:image/png;base64,", "Display 1", "2026-12-19T12:00:00Z")).toThrow();
    const oversized = "A".repeat(Math.ceil((8 * 1024 * 1024 + 1) / 3) * 4);
    expect(() => buildScreenVisionAttachment("data:image/png;base64," + oversized, "Display 1", "2026-12-19T12:00:00Z")).toThrow("8 MiB");
  });

  test("rejects missing display labels and invalid timestamps", () => {
    expect(() => buildScreenVisionAttachment("data:image/png;base64,aGVsbG8=", " ", "2026-12-19T12:00:00Z")).toThrow("display label");
    expect(() => buildScreenVisionAttachment("data:image/png;base64,aGVsbG8=", "Display 1", "not-a-date")).toThrow("timestamp");
  });
});
