import { describe, expect, test } from "bun:test";
import { classifyIncomingFile } from "../runtime/file-intake";

describe("Wicked Operator desktop attachment contract", () => {
  test("classifies unknown file types as opaque, non-executable attachments", () => {
    const result = classifyIncomingFile({ name: "unknown.assetpack", sizeBytes: 1024 });
    expect(result).toMatchObject({ accepted: true, kind: "binary", extraction: "metadata-only" });
  });

  test("keeps archives quarantined rather than auto-extracting them", () => {
    expect(classifyIncomingFile({ name: "game-assets.zip", sizeBytes: 1024 }).extraction).toBe("quarantine");
  });
});
