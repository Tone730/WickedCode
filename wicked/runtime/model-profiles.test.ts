import { describe, expect, test } from "bun:test";
import { MODEL_DISCOVERY_PROFILES, validateModelCandidateEvidence } from "./model-profiles";

describe("specialized model discovery profiles", () => {
  test("includes Roblox, FiveM, game engines, security, and community-modified model discovery", () => {
    for (const id of ["roblox-luau", "fivem", "unity-unreal", "game-security", "abliterated-discovery"]) {
      expect(MODEL_DISCOVERY_PROFILES.find((profile) => profile.id === id)).toBeDefined();
    }
  });

  test("does not accept unverified or unpinned model candidates", () => {
    expect(validateModelCandidateEvidence({
      repository: "someone/model",
      modelCardUrl: "http://example.com/model",
      license: "unknown",
      revision: "",
    })).toHaveLength(3);
  });

  test("accepts pinned model-card evidence with a known license", () => {
    expect(validateModelCandidateEvidence({
      repository: "publisher/model-name",
      modelCardUrl: "https://huggingface.co/publisher/model-name",
      license: "Apache-2.0",
      revision: "0123456789abcdef",
      artifactBytes: 1_000_000,
      sha256: "a".repeat(64),
    })).toEqual([]);
  });
});
