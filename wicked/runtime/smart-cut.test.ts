import { describe, expect, test } from "bun:test";
import { createSmartCutAnalysisPlan, createSmartCutMontageClips, createSmartCutSegments, parseSilenceDetectionLog } from "./smart-cut";

describe("FFmpeg Smart Cut analysis plan", () => {
  test("passes source paths as one argument and captures silence detection on stderr", () => {
    const plan = createSmartCutAnalysisPlan("C:/My Videos/voice take.mp4", {
      noiseThresholdDb: -32, minimumSilenceSeconds: 0.5,
    });
    expect(plan.executable).toBe("ffmpeg");
    expect(plan.output).toBe("stderr");
    expect(plan.args).toEqual([
      "-hide_banner", "-nostats", "-i", "C:/My Videos/voice take.mp4",
      "-af", "silencedetect=noise=-32dB:d=0.5", "-f", "null", "-",
    ]);
  });
  test("rejects invalid paths and out-of-range detector settings", () => {
    expect(() => createSmartCutAnalysisPlan("")).toThrow("valid source path");
    expect(() => createSmartCutAnalysisPlan("bad\\0path")).toThrow("valid source path");
    expect(() => createSmartCutAnalysisPlan("clip.mp4", { noiseThresholdDb: -100 })).toThrow("-90 and -10");
    expect(() => createSmartCutAnalysisPlan("clip.mp4", { minimumSilenceSeconds: 0 })).toThrow("0.1 and 10");
  });
});

describe("Smart Cut montage clips", () => {
  test("compresses keep-ranges while retaining original source offsets", () => {
    expect(createSmartCutMontageClips("interview.mp4", [
      { startSeconds: 2, endSeconds: 4, durationSeconds: 2 },
      { startSeconds: 8, endSeconds: 11, durationSeconds: 3 },
    ], "smart-cut")).toEqual([
      { id: "smart-cut-0", source: "interview.mp4", startSeconds: 0, sourceOffsetSeconds: 2, durationSeconds: 2 },
      { id: "smart-cut-1", source: "interview.mp4", startSeconds: 2, sourceOffsetSeconds: 8, durationSeconds: 3 },
    ]);
  });
  test("rejects unordered, inconsistent, and excessive segment data", () => {
    expect(() => createSmartCutMontageClips("clip.mp4", [
      { startSeconds: 4, endSeconds: 5, durationSeconds: 1 },
      { startSeconds: 2, endSeconds: 3, durationSeconds: 1 },
    ], "cut")).toThrow("ordered");
    expect(() => createSmartCutMontageClips("clip.mp4", [
      { startSeconds: 2, endSeconds: 5, durationSeconds: 1 },
    ], "cut")).toThrow("internally consistent");
    expect(() => createSmartCutMontageClips("clip.mp4", [
      { startSeconds: 0, endSeconds: 1, durationSeconds: 1 },
    ], "../cut")).toThrow("ID prefix");
  });
});

describe("local smart-cut suggestions", () => {
  test("parses FFmpeg silence start/end pairs and trailing silence", () => {
    expect(parseSilenceDetectionLog("[silencedetect] silence_start: 2.0\n[silencedetect] silence_end: 3.0 | silence_duration: 1.0\n[silencedetect] silence_start: 8", 10))
      .toEqual([{ startSeconds: 2, endSeconds: 3 }, { startSeconds: 8, endSeconds: 10 }]);
  });
  test("keeps speech with configurable handles around silence", () => {
    const segments = createSmartCutSegments(10, [{ startSeconds: 2, endSeconds: 4 }, { startSeconds: 4.04, endSeconds: 6 }], {
      leadingPaddingSeconds: 0.1, trailingPaddingSeconds: 0.1, minimumGapSeconds: 0.1,
    });
    expect(segments).toEqual([
      { startSeconds: 0, endSeconds: 1.9, durationSeconds: 1.9 },
      { startSeconds: 6.1, endSeconds: 10, durationSeconds: 3.9 },
    ]);
  });
  test("does not create tiny fragments and rejects invalid ranges", () => {
    expect(createSmartCutSegments(3, [{ startSeconds: 0.1, endSeconds: 2.9 }])).toEqual([]);
    expect(() => createSmartCutSegments(5, [{ startSeconds: 4, endSeconds: 6 }])).toThrow("within the media duration");
    expect(() => parseSilenceDetectionLog("", 0)).toThrow("greater than zero");
  });
});
