import { describe, expect, test } from "bun:test";
import { createMediaProjectPlan } from "./media-project";

describe("AI media project planner", () => {
  test("creates an editable ElevenLabs-to-FFmpeg production workflow", () => {
    const plan = createMediaProjectPlan({
      title: "Launch teaser",
      platform: "youtube-shorts",
      outputDirectory: "exports/launch",
      durationSeconds: 45,
      script: "A short approved narration.",
      sourceVideo: "source.mp4",
      voiceoverPath: "stems/voice.wav",
      musicPath: "stems/music.wav",
      soundEffectPaths: ["stems/hit.wav"],
      visualAssetPaths: ["visuals/intro.mp4"],
      captionsPath: "captions/launch.srt",
      includeVoiceover: true,
      includeMusic: true,
      includeCaptions: true,
    });
    expect(plan).toMatchObject({ aspectRatio: "9:16", resolution: "1080x1920", frameRate: 30, videoCodec: "h264", audioCodec: "aac", container: "mp4", publishRequiresSeparateConfirmation: true });
    expect(plan.stages.map((stage) => stage.id)).toEqual([
      "review-script-and-assets", "generate-voiceover", "create-captions", "generate-music",
      "create-sound-effects", "create-visual-assets", "assemble-and-render-review", "quality-check-and-final-approval",
    ]);
    expect(plan.stages.every((stage) => stage.approvalRequired)).toBe(true);
    expect(plan.stages.find((stage) => stage.id === "generate-voiceover")?.service).toBe("elevenlabs-mcp");
    expect(plan.stages.find((stage) => stage.id === "assemble-and-render-review")?.service).toBe("local-ffmpeg");
  });

  test("allows a local-only source-video workflow without optional generation", () => {
    const plan = createMediaProjectPlan({ title: "Trim review", platform: "tiktok", outputDirectory: "exports/review", durationSeconds: 20, sourceVideo: "raw.mp4" });
    expect(plan.stages.map((stage) => stage.id)).toEqual(["review-script-and-assets", "assemble-and-render-review", "quality-check-and-final-approval"]);
  });

  test("requires script and destination paths for enabled generation stages", () => {
    expect(() => createMediaProjectPlan({ title: "Missing script", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, includeVoiceover: true, voiceoverPath: "voice.wav" })).toThrow("A script is required");
    expect(() => createMediaProjectPlan({ title: "Missing path", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, script: "Hello", includeVoiceover: true })).toThrow("voiceover output path");
    expect(() => createMediaProjectPlan({ title: "Missing music", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, includeMusic: true })).toThrow("music output path");
  });

  test("requires source media and destinations for optional generation stages", () => {
    expect(() => createMediaProjectPlan({ title: "No caption source", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, captionsPath: "captions.srt", includeCaptions: true })).toThrow("source video or voiceover");
    expect(() => createMediaProjectPlan({ title: "No SFX output", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, includeSoundEffects: true })).toThrow("sound-effect output path");
    expect(() => createMediaProjectPlan({ title: "No visual output", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, includeGeneratedVisuals: true })).toThrow("visual-asset output path");
  });

  test("rejects duplicate paths, invalid duration, and excessive assets", () => {
    expect(() => createMediaProjectPlan({ title: "Collision", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, sourceVideo: "same.mp4", voiceoverPath: "same.mp4" })).toThrow("must be unique");
    expect(() => createMediaProjectPlan({ title: "Case collision", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, sourceVideo: "Assets\\Clip.MP4", voiceoverPath: "assets/clip.mp4" })).toThrow("case-insensitive");
    expect(() => createMediaProjectPlan({ title: "Output collision", platform: "tiktok", outputDirectory: "exports/final", durationSeconds: 20, sourceVideo: "exports\\final" })).toThrow("output directory");
    expect(() => createMediaProjectPlan({ title: "Too long", platform: "tiktok", outputDirectory: "out", durationSeconds: 181 })).toThrow("between 1 and 180");
    expect(() => createMediaProjectPlan({ title: "Too many", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, soundEffectPaths: Array.from({ length: 13 }, (_, i) => "sfx/" + i + ".wav") })).toThrow("at most 12");
  });
});
