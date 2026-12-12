import type { ShortFormPlatform } from "./media-pipeline";

export type MediaPresetId = "youtube-short" | "tiktok-story" | "product-teaser" | "tutorial";
export type MediaPreset = {
  id: MediaPresetId;
  name: string;
  description: string;
  platform: ShortFormPlatform;
  durationSeconds: number;
  aspectRatio: "9:16";
  width: 1080;
  height: 1920;
  frameRate: 30;
  captionStyle: "bold-center" | "karaoke" | "clean-lower-third";
  pacing: "fast" | "balanced" | "calm";
  includeCaptions: true;
  includeVoiceover: boolean;
  includeMusic: boolean;
  includeSoundEffects: boolean;
};

const PRESETS: readonly MediaPreset[] = [
  {
    id: "youtube-short",
    name: "YouTube Short",
    description: "Fast vertical storytelling with readable captions and a strong opening hook.",
    platform: "youtube-shorts",
    durationSeconds: 45,
    aspectRatio: "9:16",
    width: 1080,
    height: 1920,
    frameRate: 30,
    captionStyle: "bold-center",
    pacing: "fast",
    includeCaptions: true,
    includeVoiceover: true,
    includeMusic: true,
    includeSoundEffects: false,
  },
  {
    id: "tiktok-story",
    name: "TikTok Story",
    description: "Conversational short-form pacing with karaoke captions and optional narration.",
    platform: "tiktok",
    durationSeconds: 30,
    aspectRatio: "9:16",
    width: 1080,
    height: 1920,
    frameRate: 30,
    captionStyle: "karaoke",
    pacing: "balanced",
    includeCaptions: true,
    includeVoiceover: false,
    includeMusic: true,
    includeSoundEffects: true,
  },
  {
    id: "product-teaser",
    name: "Product Teaser",
    description: "A concise product reveal with clean captions, music, and deliberate visual beats.",
    platform: "youtube-shorts",
    durationSeconds: 20,
    aspectRatio: "9:16",
    width: 1080,
    height: 1920,
    frameRate: 30,
    captionStyle: "clean-lower-third",
    pacing: "fast",
    includeCaptions: true,
    includeVoiceover: true,
    includeMusic: true,
    includeSoundEffects: true,
  },
  {
    id: "tutorial",
    name: "Quick Tutorial",
    description: "A slower, legible walkthrough with lower-third captions and narration.",
    platform: "tiktok",
    durationSeconds: 60,
    aspectRatio: "9:16",
    width: 1080,
    height: 1920,
    frameRate: 30,
    captionStyle: "clean-lower-third",
    pacing: "calm",
    includeCaptions: true,
    includeVoiceover: true,
    includeMusic: false,
    includeSoundEffects: false,
  },
];

/** Returns detached preset values so callers can customize without mutating built-in defaults. */
export function listMediaPresets(): MediaPreset[] {
  return PRESETS.map((preset) => ({ ...preset }));
}

export function getMediaPreset(id: MediaPresetId): MediaPreset {
  const preset = PRESETS.find((candidate) => candidate.id === id);
  if (!preset) throw new Error("Unknown media preset: " + String(id));
  return { ...preset };
}

export type MediaPresetOverrides = Partial<Pick<
  MediaPreset,
  "durationSeconds" | "captionStyle" | "pacing" | "includeVoiceover" | "includeMusic" | "includeSoundEffects"
>>;

/** Applies bounded user overrides to a copy; it does not generate, render, or publish media. */
export function customizeMediaPreset(id: MediaPresetId, overrides: MediaPresetOverrides = {}): MediaPreset {
  const preset = getMediaPreset(id);
  const duration = overrides.durationSeconds ?? preset.durationSeconds;
  if (!Number.isInteger(duration) || duration < 1 || duration > 180) {
    throw new Error("Preset duration must be an integer from 1 to 180 seconds.");
  }
  if (overrides.captionStyle !== undefined && !["bold-center", "karaoke", "clean-lower-third"].includes(overrides.captionStyle)) {
    throw new Error("Unsupported preset caption style.");
  }
  if (overrides.pacing !== undefined && !["fast", "balanced", "calm"].includes(overrides.pacing)) {
    throw new Error("Unsupported preset pacing.");
  }
  return {
    ...preset,
    ...overrides,
    durationSeconds: duration,
    includeCaptions: true,
    aspectRatio: "9:16",
    width: 1080,
    height: 1920,
    frameRate: 30,
  };
}
