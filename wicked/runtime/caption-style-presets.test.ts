import { getCaptionStylePreset, listCaptionStylePresets } from "./caption-style-presets";

describe("caption style presets", () => {
  test("provides useful built-in styles with stable unique IDs", () => {
    const presets = listCaptionStylePresets();
    expect(presets.map((preset) => preset.id)).toEqual(["clean", "short-form", "podcast", "minimal", "cinematic"]);
    expect(new Set(presets.map((preset) => preset.id)).size).toBe(presets.length);
    expect(presets.every((preset) => preset.maxWordsPerCue >= 1 && preset.maxWordsPerCue <= 30)).toBe(true);
  });

  test("returns an isolated preset copy for UI customization", () => {
    const preset = getCaptionStylePreset("podcast");
    preset.fontSize = 120;
    expect(getCaptionStylePreset("podcast").fontSize).toBe(44);
    expect(getCaptionStylePreset("podcast").includeSpeakerLabels).toBe(true);
  });

  test("rejects unknown preset IDs", () => {
    expect(() => getCaptionStylePreset("not-a-preset")).toThrow("Unknown caption style preset");
  });
});
