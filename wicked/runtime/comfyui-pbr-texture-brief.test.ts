import { describe, expect, test } from "bun:test";
import { createComfyUiPbrTextureBrief } from "./comfyui-pbr-texture-brief";

describe("ComfyUI PBR texture generation briefs", () => {
  test("creates consistent per-map prompts and color-space intent", () => {
    const brief = createComfyUiPbrTextureBrief({
      materialName: "aged steel",
      materialDescription: "dark forged steel with restrained edge wear and fine machining marks",
      target: "fivem",
      maps: ["baseColor", "normal", "roughness", "metallic", "ambientOcclusion", "height", "emissive"],
      resolution: 2048,
      tileable: true,
      seed: 1234,
    });
    expect(brief.status).toBe("brief-ready");
    expect(brief.approvalRequired).toBe(true);
    expect(brief.maps).toHaveLength(7);
    expect(brief.maps.map((map) => map.colorSpace)).toEqual([
      "sRGB", "Non-Color", "Non-Color", "Non-Color", "Non-Color", "Non-Color", "sRGB",
    ]);
    expect(brief.maps.every((map) => map.positivePrompt.includes("aged steel"))).toBe(true);
    expect(brief.maps[0].positivePrompt).toContain("seamlessly tileable");
    expect(brief.maps[1].positivePrompt).toContain("tangent-space normal map");
    expect(brief.maps[2].positivePrompt).toContain("white means rough");
    expect(brief.maps[3].positivePrompt).toContain("white for metal regions");
    expect(brief.seed).toBe(1234);
    expect(brief.limitations.join(" ")).toContain("does not build or submit");
  });

  test("deduplicates neither silently nor ambiguously and rejects invalid inputs", () => {
    const base = {
      materialName: "fabric", materialDescription: "woven dark canvas", target: "roblox" as const,
      maps: ["baseColor"] as ("baseColor")[], resolution: 1024 as const, tileable: false,
    };
    expect(() => createComfyUiPbrTextureBrief({ ...base, maps: ["baseColor", "baseColor"] as never })).toThrow(/unique/);
    expect(() => createComfyUiPbrTextureBrief({ ...base, maps: [] })).toThrow(/between 1 and 7/);
    expect(() => createComfyUiPbrTextureBrief({ ...base, materialName: "../bad" })).toThrow(/path separators/);
    expect(() => createComfyUiPbrTextureBrief({ ...base, target: "unknown" as never })).toThrow(/Unsupported game target/);
    expect(() => createComfyUiPbrTextureBrief({ ...base, resolution: 8192 as never })).toThrow(/resolution/);
    expect(() => createComfyUiPbrTextureBrief({ ...base, seed: -1 })).toThrow(/Seed/);
  });

  test("supports all game targets and creates a single-map brief", () => {
    for (const target of ["roblox", "fivem", "rust", "unity", "unreal", "generic"] as const) {
      const brief = createComfyUiPbrTextureBrief({
        materialName: "stone", materialDescription: "rough gray stone", target,
        maps: ["height"], resolution: 512, tileable: false,
      });
      expect(brief.target).toBe(target);
      expect(brief.maps).toHaveLength(1);
      expect(brief.maps[0].colorSpace).toBe("Non-Color");
    }
  });

  test("rejects unsafe control characters and oversized descriptions", () => {
    const base = {
      materialName: "steel", materialDescription: "clean steel", target: "unity" as const,
      maps: ["baseColor"] as ("baseColor")[], resolution: 1024 as const, tileable: false,
    };
    expect(() => createComfyUiPbrTextureBrief({ ...base, materialDescription: "x".repeat(1001) })).toThrow(/length/);
    expect(() => createComfyUiPbrTextureBrief({ ...base, materialName: "bad\0name" })).toThrow(/length/);
  });
});
