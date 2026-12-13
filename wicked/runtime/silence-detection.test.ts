import { describe, expect, test } from "bun:test";
import { createSilenceDetectionArgs } from "./silence-detection";

describe("FFmpeg silence detection arguments", () => {
  test("builds a shell-free argument vector with defaults", () => {
    expect(createSilenceDetectionArgs("/media/clip with spaces.mp4")).toEqual([
      "-hide_banner", "-nostats", "-i", "/media/clip with spaces.mp4", "-vn",
      "-af", "silencedetect=noise=-35dB:d=0.35", "-f", "null", "-",
    ]);
  });
  test("accepts configured thresholds and rejects invalid input", () => {
    expect(createSilenceDetectionArgs("clip.mp4", { noiseDb: -42.5, minimumSilenceSeconds: 0.6 })[6])
      .toBe("silencedetect=noise=-42.5dB:d=0.6");
    expect(() => createSilenceDetectionArgs("")).toThrow("input path");
    expect(() => createSilenceDetectionArgs("x", { noiseDb: 2 })).toThrow("between -100 and 0");
    expect(() => createSilenceDetectionArgs("x", { minimumSilenceSeconds: 0 })).toThrow("between 0.01 and 60");
  });
});
