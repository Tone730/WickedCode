import { describe, expect, test } from "bun:test";
import { COMMUNITY_ABLITERATED_MODELS, GAME_MODEL_CANDIDATES, MODEL_DISCOVERY_PROFILES, validateModelCandidateEvidence } from "./model-profiles";

describe("specialized model discovery profiles", () => {
  test("includes Roblox, FiveM, game engines, security, and community-modified model discovery", () => {
    for (const id of ["roblox-luau", "fivem", "unity-unreal", "game-security", "abliterated-discovery"]) {
      expect(MODEL_DISCOVERY_PROFILES.find((profile) => profile.id === id)).toBeDefined();
    }
  });

  test("includes dedicated Roblox and FiveM fine-tunes with hardware and license caveats", () => {
    expect(GAME_MODEL_CANDIDATES.some((model) => model.domain === "roblox-luau" && model.repository === "qodelabs/qode1")).toBe(true);
    expect(GAME_MODEL_CANDIDATES.some((model) => model.domain === "fivem" && model.repository === "Kurror/fivem-qwen-coder")).toBe(true);
    expect(GAME_MODEL_CANDIDATES.find((model) => model.repository.includes("preferedev"))?.licenseStatus).toBe("conflicting");
    expect(GAME_MODEL_CANDIDATES.find((model) => model.domain === "general-abliterated" && model.hardwareFit12GBVRAM === "reasonable-candidate")?.repository).toContain("Qwen2.5-Coder-7B");
  });

  test("surfaces a 7B community abliterated coder candidate that can fit the target VRAM budget", () => {
    const candidate = COMMUNITY_ABLITERATED_MODELS.find((model) => model.hardwareFit12GBVRAM === "reasonable-candidate");
    expect(candidate?.repository).toContain("Qwen2.5-Coder-7B");
    expect(candidate?.quantizations.find((quant) => quant.name === "Q4_K_M")?.approximateSizeGB).toBeLessThan(5);
    expect(COMMUNITY_ABLITERATED_MODELS.find((model) => model.repository.includes("32B"))?.hardwareFit12GBVRAM).toBe("oversized");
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
