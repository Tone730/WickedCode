import { describe, expect, test } from "bun:test";
import { classifyIncomingFile } from "./file-intake";

describe("universal file intake", () => {
  test("accepts common source, document, media, archive, and opaque binary types", () => {
    const cases = [
      ["main.luau", "code", "text"],
      ["resource.lua", "code", "text"],
      ["project.rbxlx", "binary", "metadata-only"],
      ["design.pdf", "document", "document-parser"],
      ["scene.blend", "binary", "metadata-only"],
      ["reference.png", "image", "vision"],
      ["clip.mp4", "video", "metadata-only"],
      ["voice.wav", "audio", "transcription"],
      ["assets.zip", "archive", "quarantine"],
      ["unknown.custom", "binary", "metadata-only"],
    ] as const;
    for (const [name, kind, extraction] of cases) {
      const result = classifyIncomingFile({ name, sizeBytes: 1024 });
      expect(result.accepted).toBe(true);
      expect(result.kind).toBe(kind);
      expect(result.extraction).toBe(extraction);
    }
  });

  test("rejects path traversal and oversized files", () => {
    expect(classifyIncomingFile({ name: "../secrets.txt", sizeBytes: 12 }).accepted).toBe(false);
    expect(classifyIncomingFile({ name: "safe.txt", relativePath: "nested/../../secrets.txt", sizeBytes: 12 }).accepted).toBe(false);
    expect(classifyIncomingFile({ name: "C:\\Windows\\system.ini", sizeBytes: 12 }).accepted).toBe(false);
    expect(classifyIncomingFile({ name: "large.bin", sizeBytes: 513 * 1024 * 1024 }).accepted).toBe(false);
  });

  test("keeps large text files attached without trying to index them", () => {
    const result = classifyIncomingFile({ name: "dump.log", sizeBytes: 40 * 1024 * 1024 });
    expect(result.accepted).toBe(true);
    expect(result.extraction).toBe("metadata-only");
  });

  test("never executes or extracts uploaded archives automatically", () => {
    const result = classifyIncomingFile({ name: "project.7z", sizeBytes: 1024 });
    expect(result.extraction).toBe("quarantine");
    expect(result.warnings.join(" ")).toContain("isolated");
  });
});
