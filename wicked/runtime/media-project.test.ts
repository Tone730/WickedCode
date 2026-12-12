import { describe, expect, test } from "bun:test";
import { createMediaProjectPlan, createMediaTimeline } from "./media-project";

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


describe("editable media timeline", () => {
  test("normalizes clips into timeline order and retains separate tracks", () => {
    const timeline = createMediaTimeline(45, [
      { id: "music", kind: "audio", clips: [{ id: "bed", source: "music.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 45, gain: 0.25 }] },
      { id: "video", kind: "video", clips: [
        { id: "outro", source: "outro.mp4", startSeconds: 35, sourceOffsetSeconds: 0, durationSeconds: 10 },
        { id: "intro", source: "intro.mp4", startSeconds: 0, sourceOffsetSeconds: 2, durationSeconds: 8 },
      ] },
    ]);
    expect(timeline.tracks[1].clips.map((clip) => clip.id)).toEqual(["intro", "outro"]);
    expect(timeline.tracks[0].clips[0].gain).toBe(0.25);
    expect(timeline.tracks).toHaveLength(2);
  });

  test("rejects invalid timing, duplicate IDs, invalid gain, and excessive tracks", () => {
    expect(() => createMediaTimeline(20, [{ id: "v", kind: "video", clips: [{ id: "late", source: "v.mp4", startSeconds: 15, sourceOffsetSeconds: 0, durationSeconds: 10 }] }])).toThrow("timing or gain");
    expect(() => createMediaTimeline(20, [{ id: "a", kind: "audio", clips: [{ id: "same", source: "a.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5 }] }, { id: "b", kind: "audio", clips: [{ id: "same", source: "b.wav", startSeconds: 5, sourceOffsetSeconds: 0, durationSeconds: 5 }] }])).toThrow("Clip IDs must be unique");
    expect(() => createMediaTimeline(20, [{ id: "a", kind: "audio", clips: [{ id: "bad-gain", source: "a.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5, gain: 3 }] }])).toThrow("timing or gain");
    expect(() => createMediaTimeline(20, Array.from({ length: 17 }, (_, i) => ({ id: "t" + i, kind: "video" as const, clips: [] })))).toThrow("between 1 and 16");
  });
});
