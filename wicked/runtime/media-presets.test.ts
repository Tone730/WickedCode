import { describe, expect, test } from "bun:test";
import { customizeMediaPreset, getMediaPreset, listMediaPresets } from "./media-presets";

describe("built-in media presets", () => {
  test("lists detached presets for short-form workflows", () => {
    const presets = listMediaPresets();
    expect(presets.map((preset) => preset.id)).toEqual(["youtube-short", "tiktok-story", "product-teaser", "tutorial"]);
    expect(presets.every((preset) => preset.aspectRatio === "9:16" && preset.width === 1080 && preset.height === 1920)).toBe(true);
    presets[0].name = "changed";
    expect(getMediaPreset("youtube-short").name).toBe("YouTube Short");
  });

  test("customizes duration, pacing, caption style and production stages without mutating defaults", () => {
    const custom = customizeMediaPreset("tutorial", {
      durationSeconds: 90,
      pacing: "balanced",
      captionStyle: "karaoke",
      includeMusic: true,
    });
    expect(custom).toMatchObject({
      durationSeconds: 90,
      pacing: "balanced",
      captionStyle: "karaoke",
      includeMusic: true,
      includeCaptions: true,
    });
    expect(getMediaPreset("tutorial").durationSeconds).toBe(60);
  });

  test("rejects invalid duration and unsupported preset IDs", () => {
    expect(() => customizeMediaPreset("youtube-short", { durationSeconds: 181 })).toThrow("1 to 180");
    expect(() => customizeMediaPreset("youtube-short", { durationSeconds: 1.5 })).toThrow("integer");
    expect(() => getMediaPreset("unknown" as never)).toThrow("Unknown media preset");
  });
});
