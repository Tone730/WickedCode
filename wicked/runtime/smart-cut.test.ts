import { describe, expect, test } from "bun:test";
import { createSmartCutSegments, parseSilenceDetectionLog } from "./smart-cut";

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
