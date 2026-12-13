import { describe, expect, test } from "bun:test";
import { createFillerWordCutPlan } from "./filler-word-cuts";

describe("transcript filler-word cut suggestions", () => {
  test("finds default filler words and preserves surrounding speech", () => {
    const plan = createFillerWordCutPlan(8, [
      { text: "Hello", startSeconds: 0.2, endSeconds: 0.6 },
      { text: "um,", startSeconds: 1, endSeconds: 1.3 },
      { text: "there", startSeconds: 1.7, endSeconds: 2.1 },
      { text: "uh", startSeconds: 2.25, endSeconds: 2.5 },
    ], { paddingSeconds: 0.05, mergeGapSeconds: 0.2 });
    expect(plan.cuts).toEqual([
      { words: ["um,"], startSeconds: 0.95, endSeconds: 1.35, durationSeconds: 0.4 },
      { words: ["uh"], startSeconds: 2.2, endSeconds: 2.55, durationSeconds: 0.35 },
    ]);
    expect(plan.keepSegments).toEqual([
      { startSeconds: 0, endSeconds: 0.95, durationSeconds: 0.95 },
      { startSeconds: 1.35, endSeconds: 2.2, durationSeconds: 0.85 },
      { startSeconds: 2.55, endSeconds: 8, durationSeconds: 5.45 },
    ]);
    expect(plan.removedSeconds).toBe(0.75);
    expect(plan.keptSeconds).toBe(7.25);
  });

  test("supports a caller-defined vocabulary and empty transcripts", () => {
    const plan = createFillerWordCutPlan(4, [
      { text: "like", startSeconds: 1, endSeconds: 1.2 },
    ], { fillerWords: ["like"] });
    expect(plan.cuts).toHaveLength(1);
    expect(createFillerWordCutPlan(4, []).keepSegments).toEqual([
      { startSeconds: 0, endSeconds: 4, durationSeconds: 4 },
    ]);
  });

  test("rejects malformed timestamps and excessive input", () => {
    expect(() => createFillerWordCutPlan(3, [{ text: "um", startSeconds: 2, endSeconds: 4 }])).toThrow("within the media duration");
    expect(() => createFillerWordCutPlan(3, [{ text: "uh", startSeconds: 1, endSeconds: 1 }])).toThrow("valid text");
    expect(() => createFillerWordCutPlan(3, [], { paddingSeconds: 3 })).toThrow("supported range");
  });
});

import { parseWhisperWordTimestamps } from "./filler-word-cuts";

describe("Whisper word timestamp normalization", () => {
  test("reads verbose Whisper words and faster-whisper segment words", () => {
    expect(parseWhisperWordTimestamps({ words: [{ word: " um", start: 1, end: 1.2 }] }))
      .toEqual([{ text: " um", startSeconds: 1, endSeconds: 1.2 }]);
    expect(parseWhisperWordTimestamps({ segments: [{ words: [{ text: "uh", start: 2, end: 2.3 }] }] }))
      .toEqual([{ text: "uh", startSeconds: 2, endSeconds: 2.3 }]);
  });
  test("rejects segment-only transcripts and malformed timestamp entries", () => {
    expect(() => parseWhisperWordTimestamps({ segments: [{ text: "no words" }] })).toThrow("No word-level timestamps");
    expect(() => parseWhisperWordTimestamps({ words: [{ word: "um", start: "1", end: 2 }] })).toThrow("need text/word");
  });
});
