import { describe, expect, test } from "bun:test";
import { createFillerWordCutPlan, editTranscriptWords, formatTranscriptAsJson, parseTranscriptJson, listTranscriptSpeakers, renameTranscriptSpeaker, mergeTranscriptSpeakers } from "./filler-word-cuts";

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

import { searchTranscriptWords } from "./filler-word-cuts";

describe("timestamped transcript search", () => {
  const words = [
    { text: "Hello", startSeconds: 0.2, endSeconds: 0.6 },
    { text: "there", startSeconds: 0.7, endSeconds: 1.0 },
    { text: "hello", startSeconds: 2, endSeconds: 2.3 },
  ];
  test("matches case-insensitively and preserves original timestamps and indices", () => {
    expect(searchTranscriptWords(words, "HEL")).toEqual([
      { ...words[0], index: 0 },
      { ...words[2], index: 2 },
    ]);
  });
  test("returns no matches for blank queries and respects the result cap", () => {
    expect(searchTranscriptWords(words, "  ")).toEqual([]);
    expect(searchTranscriptWords(words, "hello", 1)).toHaveLength(1);
  });
  test("rejects invalid limits and malformed matched transcript data", () => {
    expect(() => searchTranscriptWords(words, "hello", 0)).toThrow("between 1 and 500");
    expect(() => searchTranscriptWords([{ text: "um", startSeconds: 2, endSeconds: 1 }], "um")).toThrow("valid text");
  });
});

import { formatTranscriptAsWebVtt } from "./filler-word-cuts";

describe("WebVTT caption generation", () => {
  test("groups timestamped words into readable cues and sorts by source time", () => {
    expect(formatTranscriptAsWebVtt([
      { text: "world", startSeconds: 1, endSeconds: 1.4 },
      { text: "Hello", startSeconds: 0.2, endSeconds: 0.6 },
      { text: "again", startSeconds: 2, endSeconds: 2.4 },
    ], { maxWordsPerCue: 2 })).toBe(
      "WEBVTT\n\n00:00:00.200 --> 00:00:01.400\nHello world\n\n00:00:02.000 --> 00:00:02.400\nagain\n",
    );
  });
  test("uses saved speaker display names while retaining diarization IDs", () => {
    const words = [
      { text: "Hello", startSeconds: 0, endSeconds: 0.3, speaker: "speaker_1" },
      { text: "there", startSeconds: 0.4, endSeconds: 0.8, speaker: "speaker_1" },
      { text: "Welcome", startSeconds: 1, endSeconds: 1.4, speaker: "speaker_2" },
    ];
    const result = formatTranscriptAsWebVtt(words, {
      includeSpeakerLabels: true,
      speakerDisplayNames: { speaker_1: "Host", speaker_2: "Guest" },
    });
    expect(result).toContain("[Host] Hello there");
    expect(result).toContain("[Guest] Welcome");
    expect(words[0].speaker).toBe("speaker_1");
  });
  test("escapes cue markup and splits cues at the duration limit", () => {
    expect(formatTranscriptAsWebVtt([
      { text: "<tag>", startSeconds: 0, endSeconds: 0.4 },
      { text: "&next", startSeconds: 1, endSeconds: 1.4 },
    ], { maxCueSeconds: 0.5 })).toContain("&lt;tag&gt;");
    expect(formatTranscriptAsWebVtt([
      { text: "one", startSeconds: 0, endSeconds: 0.2 },
      { text: "two", startSeconds: 1, endSeconds: 1.2 },
    ], { maxCueSeconds: 0.5 })).toContain("00:00:01.000 -->");
  });
  test("applies caption sync offsets and clips cues before zero", () => {
    const words = [
      { text: "early", startSeconds: 0.1, endSeconds: 0.4 },
      { text: "later", startSeconds: 1, endSeconds: 1.4 },
    ];
    expect(formatTranscriptAsWebVtt(words, { timeOffsetSeconds: -0.5 })).toContain("00:00:00.500 --> 00:00:00.900");
    expect(formatTranscriptAsWebVtt(words, { timeOffsetSeconds: 0.5 })).toContain("00:00:00.600 --> 00:00:01.900");
  });
  test("rejects offsets outside the supported range", () => {
    expect(() => formatTranscriptAsWebVtt([], { timeOffsetSeconds: 31 })).toThrow("between -30 and 30");
  });
  test("starts a new cue when the character budget would be exceeded", () => {
    const result = formatTranscriptAsWebVtt([
      { text: "Short", startSeconds: 0, endSeconds: 0.3 },
      { text: "caption", startSeconds: 0.4, endSeconds: 0.8 },
      { text: "continues", startSeconds: 1, endSeconds: 1.5 },
    ], { maxCharactersPerCue: 13, breakOnPunctuation: false });
    expect(result).toContain("Short caption");
    expect(result).toContain("00:00:01.000 -->");
  });
  test("validates the character budget", () => {
    expect(() => formatTranscriptAsWebVtt([], { maxCharactersPerCue: 9 })).toThrow("between 10 and 120");
    expect(() => formatTranscriptAsWebVtt([], { maxCharactersPerCue: 121 })).toThrow("between 10 and 120");
  });
  test("rejects invalid cue settings and malformed words", () => {
    expect(() => formatTranscriptAsWebVtt([], { maxWordsPerCue: 0 })).toThrow("between 1 and 30");
    expect(() => formatTranscriptAsWebVtt([], { maxCueSeconds: 20 })).toThrow("between 0.5 and 15");
    expect(() => formatTranscriptAsWebVtt([{ text: " ", startSeconds: 0, endSeconds: 1 }])).toThrow("non-empty text");
  });
});

import { formatTranscriptAsSrt } from "./filler-word-cuts";

describe("SubRip caption generation", () => {
  test("numbers cues and uses comma millisecond separators", () => {
    expect(formatTranscriptAsSrt([
      { text: "Good", startSeconds: 0.25, endSeconds: 0.7 },
      { text: "morning", startSeconds: 0.8, endSeconds: 1.2 },
    ])).toBe("1\n00:00:00,250 --> 00:00:01,200\nGood morning\n");
  });
  test("returns an empty string for an empty transcript", () => {
    expect(formatTranscriptAsSrt([])).toBe("");
  });
});

describe("punctuation-aware caption grouping", () => {
  test("ends cues at sentence punctuation and can disable punctuation splitting", () => {
    const words = [
      { text: "Hello.", startSeconds: 0, endSeconds: 0.4 },
      { text: "How", startSeconds: 0.6, endSeconds: 0.8 },
      { text: "are", startSeconds: 0.9, endSeconds: 1.0 },
      { text: "you?", startSeconds: 1.1, endSeconds: 1.4 },
    ];
    expect(formatTranscriptAsWebVtt(words)).toContain("Hello.\n\n00:00:00.600");
    expect(formatTranscriptAsWebVtt(words, { breakOnPunctuation: false })).toContain("Hello. How are you?");
  });
});



import { formatTranscriptAsAss } from "./filler-word-cuts";

describe("ASS subtitle generation", () => {
  test("emits a styled ASS script and converts timestamps to centiseconds", () => {
    const ass = formatTranscriptAsAss([
      { text: "Hello", startSeconds: 0.255, endSeconds: 0.8 },
      { text: "world!", startSeconds: 0.9, endSeconds: 1.25 },
    ]);
    expect(ass).toContain("[V4+ Styles]");
    expect(ass).toContain("Dialogue: 0,00:00:00.25,00:00:01.25,Default");
    expect(ass).toContain("Hello world!");
  });
  test("escapes ASS override syntax in transcript text", () => {
    const ass = formatTranscriptAsAss([{ text: "{\\b1} <tag>", startSeconds: 0, endSeconds: 0.5 }]);
    expect(ass).toContain("\\{");
    expect(ass).toContain("\\}");
  });
  test("applies saved speaker profile colors to labeled cues", () => {
    const ass = formatTranscriptAsAss([
      { text: "Hello", startSeconds: 0, endSeconds: 0.4, speaker: "speaker_1" },
    ], {
      includeSpeakerLabels: true,
      speakerDisplayNames: { speaker_1: "Jordan" },
      speakerColors: { speaker_1: "#12A4EF" },
    });
    expect(ass).toContain("{\\\\c&H00EFA412&}[Jordan] {\\\\r}Hello");
  });
  test("rejects malformed speaker colors and avoids ambiguous display-name coloring", () => {
    expect(() => formatTranscriptAsAss([], { speakerColors: { speaker_1: "red" } }))
      .toThrow("six-digit hexadecimal");
    const ass = formatTranscriptAsAss([
      { text: "Hello", startSeconds: 0, endSeconds: 0.4, speaker: "speaker_1" },
      { text: "Again", startSeconds: 1, endSeconds: 1.4, speaker: "speaker_2" },
    ], {
      includeSpeakerLabels: true,
      speakerDisplayNames: { speaker_1: "Jordan", speaker_2: "Jordan" },
      speakerColors: { speaker_1: "#12A4EF", speaker_2: "#FF0000" },
    });
    expect(ass).not.toContain("{\\\\c&H");
  });
  test("returns a valid script with no dialogue events for an empty transcript", () => {
    const ass = formatTranscriptAsAss([]);
    expect(ass).toContain("[Events]");
    expect(ass).not.toContain("Dialogue:");
  });
});


describe("ASS subtitle style options", () => {
  test("applies a validated font, size, alignment, outline, shadow, and margin", () => {
    const ass = formatTranscriptAsAss([{ text: "Styled", startSeconds: 0, endSeconds: 1 }], {
      fontName: "Inter", fontSize: 36, alignment: 8, outline: 3, shadow: 2, marginVertical: 72,
    });
    expect(ass).toContain("Style: Default,Inter,36,");
    expect(ass).toContain(",3,2,8,60,60,72,1");
  });
  test("rejects invalid ASS style values and font injection", () => {
    expect(() => formatTranscriptAsAss([], { fontName: "Arial,Malicious" })).toThrow("font name");
    expect(() => formatTranscriptAsAss([], { fontSize: 200 })).toThrow("font size");
    expect(() => formatTranscriptAsAss([], { alignment: 0 })).toThrow("alignment");
    expect(() => formatTranscriptAsAss([], { outline: 9 })).toThrow("outline");
    expect(() => formatTranscriptAsAss([], { shadow: -1 })).toThrow("shadow");
    expect(() => formatTranscriptAsAss([], { marginVertical: 501 })).toThrow("margin");
  });
});

import { formatTranscriptAsPlainText } from "./filler-word-cuts";

describe("plain text transcript export", () => {
  const words = [
    { text: "world!", startSeconds: 1, endSeconds: 1.4 },
    { text: "Hello", startSeconds: 0.2, endSeconds: 0.6 },
  ];
  test("joins sorted words into readable text", () => {
    expect(formatTranscriptAsPlainText(words)).toBe("Hello world!\n");
  });
  test("can include source timestamps on each word", () => {
    expect(formatTranscriptAsPlainText(words, { includeTimestamps: true })).toBe("[00:00:00.200] Hello\n[00:00:01.000] world!\n");
  });
  test("can include speaker labels with or without timestamps", () => {
    const labeled = [{ text: "Hello", startSeconds: 0, endSeconds: 0.5, speaker: "Host" }];
    expect(formatTranscriptAsPlainText(labeled, { includeSpeakerLabels: true })).toBe("[Host] Hello\n");
    expect(formatTranscriptAsPlainText(labeled, { includeTimestamps: true, includeSpeakerLabels: true })).toBe("[00:00:00.000] [Host] Hello\n");
    expect(formatTranscriptAsPlainText(labeled, { includeSpeakerLabels: true, speakerDisplayNames: { Host: "Jordan" } })).toBe("[Jordan] Hello\n");
    expect(formatTranscriptAsPlainText(labeled, { includeSpeakerLabels: true, speakerDisplayNames: { Host: "Jordan\nInjected" } })).toBe("[Jordan Injected] Hello\n");
  });
  test("sanitizes embedded line breaks and validates entries", () => {
    expect(formatTranscriptAsPlainText([{ text: "one\ntwo", startSeconds: 0, endSeconds: 1 }])).toBe("one two\n");
    expect(() => formatTranscriptAsPlainText([{ text: "bad", startSeconds: 0, endSeconds: 0 }])).toThrow("positive timestamps");
  });
});


import { formatTranscriptAsCsv } from "./filler-word-cuts";

describe("CSV transcript export", () => {
  test("exports timestamp-sorted rows with stable millisecond precision", () => {
    expect(formatTranscriptAsCsv([
      { text: "second", startSeconds: 1.2, endSeconds: 1.55 },
      { text: "first", startSeconds: 0.1, endSeconds: 0.4567 },
    ])).toBe('start_seconds,end_seconds,text\n0.100,0.457,"first"\n1.200,1.550,"second"\n');
  });
  test("includes a speaker column only when the transcript has speaker labels", () => {
    expect(formatTranscriptAsCsv([{ text: "Hello", startSeconds: 0, endSeconds: 0.5, speaker: "Host" }]))
      .toBe('start_seconds,end_seconds,text,speaker\n0.000,0.500,"Hello","Host"\n');
    expect(formatTranscriptAsCsv([{ text: "Hello", startSeconds: 0, endSeconds: 0.5, speaker: "Host" }, { text: "there", startSeconds: 0.5, endSeconds: 1 }]))
      .toContain('0.500,1.000,"there",""');
  });
  test("escapes quotes and flattens embedded line separators", () => {
    expect(formatTranscriptAsCsv([{ text: 'say "hello"\nagain', startSeconds: 0, endSeconds: 1 }]))
      .toBe('start_seconds,end_seconds,text\n0.000,1.000,"say ""hello"" again"\n');
  });
  test("neutralizes spreadsheet formula prefixes in transcript text", () => {
    const csv = formatTranscriptAsCsv([
      { text: "=1+1", startSeconds: 0, endSeconds: 0.5 },
      { text: "+SUM(A1:A2)", startSeconds: 1, endSeconds: 1.5 },
      { text: "@command", startSeconds: 2, endSeconds: 2.5 },
      { text: "-2+3", startSeconds: 3, endSeconds: 3.5 },
      { text: "\uFEFF=hidden", startSeconds: 4, endSeconds: 4.5 },
      { text: "\u200B+hidden", startSeconds: 5, endSeconds: 5.5 },
      { text: "ordinary text", startSeconds: 6, endSeconds: 6.5 },
    ]);
    expect(csv).toContain('"\'=1+1"');
    expect(csv).toContain('"\'+SUM(A1:A2)"');
    expect(csv).toContain('"\'@command"');
    expect(csv).toContain('"\'-2+3"');
    expect(csv).toContain('"\'=hidden"');
    expect(csv).toContain('"\'\u200B+hidden"');
    expect(csv).toContain('"ordinary text"');
  });
  test("rejects invalid timestamps and returns a header for empty input", () => {
    expect(formatTranscriptAsCsv([])).toBe("start_seconds,end_seconds,text\n");
    expect(() => formatTranscriptAsCsv([{ text: "bad", startSeconds: 2, endSeconds: 1 }])).toThrow("positive timestamps");
  });
});

describe("JSON transcript export", () => {
  test("exports sorted words with stable timestamps and a schema version", () => {
    const json = formatTranscriptAsJson([
      { text: "later", startSeconds: 1.12345678, endSeconds: 1.5 },
      { text: "first", startSeconds: 0, endSeconds: 0.4567894 },
    ]);
    expect(JSON.parse(json)).toEqual({
      version: 1,
      words: [
        { text: "first", startSeconds: 0, endSeconds: 0.456789 },
        { text: "later", startSeconds: 1.123457, endSeconds: 1.5 },
      ],
    });
    expect(json.endsWith("\n")).toBe(true);
  });
  test("returns an empty versioned transcript and rejects invalid words", () => {
    expect(JSON.parse(formatTranscriptAsJson([]))).toEqual({ version: 1, words: [] });
    expect(() => formatTranscriptAsJson([{ text: "bad", startSeconds: 1, endSeconds: 1 }])).toThrow("positive timestamps");
  });
});


describe("versioned JSON transcript sidecar parsing", () => {
  test("round-trips the exported schema into validated word timestamps", () => {
    const words = [
      { text: "second", startSeconds: 1.25, endSeconds: 1.6 },
      { text: "first", startSeconds: 0.1, endSeconds: 0.4 },
    ];
    expect(parseTranscriptJson(formatTranscriptAsJson(words))).toEqual([
      { text: "first", startSeconds: 0.1, endSeconds: 0.4 },
      { text: "second", startSeconds: 1.25, endSeconds: 1.6 },
    ]);
  });
  test("round-trips optional speaker labels", () => {
    const labeled = [{ text: "Hello", startSeconds: 0, endSeconds: 0.5, speaker: "Host" }];
    expect(parseTranscriptJson(formatTranscriptAsJson(labeled))).toEqual(labeled);
    expect(parseTranscriptJson({ version: 1, words: [{ word: "Hi", start: 0, end: 0.4, speaker_id: "speaker_2" }] }))
      .toEqual([{ text: "Hi", startSeconds: 0, endSeconds: 0.4, speaker: "speaker_2" }]);
    expect(() => parseTranscriptJson({ version: 1, words: [{ text: "Hi", start: 0, end: 0.4, speaker: "bad\nlabel" }] }))
      .toThrow("speaker labels");
  });
  test("accepts an already parsed versioned object", () => {
    expect(parseTranscriptJson({ version: 1, words: [{ text: "hello", startSeconds: 0, endSeconds: 0.5 }] }))
      .toEqual([{ text: "hello", startSeconds: 0, endSeconds: 0.5 }]);
  });
  test("rejects malformed JSON, unknown versions, and invalid word entries", () => {
    expect(() => parseTranscriptJson("{")).toThrow("valid JSON");
    expect(() => parseTranscriptJson({ version: 2, words: [] })).toThrow("Unsupported transcript sidecar version");
    expect(() => parseTranscriptJson({ version: 1, words: [{ text: "bad", startSeconds: 1, endSeconds: 1 }] }))
      .toThrow("positive timestamps");
  });
});


describe("speaker-aware caption exports", () => {
  const words = [
    { text: "Hello", startSeconds: 0, endSeconds: 0.4, speaker: "Host" },
    { text: "there.", startSeconds: 0.4, endSeconds: 0.8, speaker: "Host" },
    { text: "Welcome", startSeconds: 1, endSeconds: 1.4, speaker: "Guest" },
  ];
  test("labels caption cues and starts a new cue when the speaker changes", () => {
    const vtt = formatTranscriptAsWebVtt(words, { includeSpeakerLabels: true });
    expect(vtt).toContain("[Host] Hello there.");
    expect(vtt).toContain("[Guest] Welcome");
    expect(vtt.match(/ --> /g)?.length).toBe(2);
  });
  test("keeps speaker labels optional for compatibility", () => {
    const vtt = formatTranscriptAsWebVtt(words);
    expect(vtt).not.toContain("[Host]");
    expect(vtt).toContain("Hello there.");
  });
});

describe("transcript speaker management", () => {
  const words = [
    { text: "Hello", startSeconds: 0, endSeconds: 0.4, speaker: "Host" },
    { text: "there", startSeconds: 0.4, endSeconds: 0.8, speaker: "Guest" },
    { text: "again", startSeconds: 1, endSeconds: 1.3, speaker: "Host" },
    { text: "!", startSeconds: 1.3, endSeconds: 1.4 },
  ];
  test("lists speakers in first-appearance order with counts and time ranges", () => {
    expect(listTranscriptSpeakers(words)).toEqual([
      { id: "Host", wordCount: 2, startSeconds: 0, endSeconds: 1.3 },
      { id: "Guest", wordCount: 1, startSeconds: 0.4, endSeconds: 0.8 },
    ]);
  });
  test("renames a speaker consistently without mutating source words", () => {
    const renamed = renameTranscriptSpeaker(words, "Host", "Narrator");
    expect(renamed.map((word) => word.speaker)).toEqual(["Narrator", "Guest", "Narrator", undefined]);
    expect(words[0].speaker).toBe("Host");
  });
  test("merges speakers into one identity", () => {
    expect(mergeTranscriptSpeakers(words, "Guest", "Host").map((word) => word.speaker))
      .toEqual(["Host", "Host", "Host", undefined]);
  });
  test("rejects unsafe names and invalid merge choices", () => {
    expect(() => renameTranscriptSpeaker(words, "Host", "bad\nname")).toThrow("Speaker names");
    expect(() => mergeTranscriptSpeakers(words, "Host", "Host")).toThrow("different");
  });
});

describe("word-level transcript editing", () => {
  const words = [
    { text: "Hello", startSeconds: 0, endSeconds: 0.4 },
    { text: "um", startSeconds: 0.5, endSeconds: 0.7 },
    { text: "world", startSeconds: 0.8, endSeconds: 1.2 },
  ];
  test("edits text and timing and removes selected words without mutating input", () => {
    const edited = editTranscriptWords(words, [
      { index: 0, text: "Hi", endSeconds: 0.35 },
      { index: 1, remove: true },
      { index: 2, startSeconds: 0.75 },
    ]);
    expect(edited).toEqual([
      { text: "Hi", startSeconds: 0, endSeconds: 0.35 },
      { text: "world", startSeconds: 0.75, endSeconds: 1.2 },
    ]);
    expect(words[0].text).toBe("Hello");
    expect(words).toHaveLength(3);
  });
  test("assigns, changes, and clears speaker labels", () => {
    const assigned = editTranscriptWords(words, [{ index: 0, speaker: "Narrator" }]);
    expect(assigned[0].speaker).toBe("Narrator");
    expect(editTranscriptWords(assigned, [{ index: 0, speaker: " " }])[0].speaker).toBeUndefined();
    expect(() => editTranscriptWords(words, [{ index: 0, speaker: "bad\nlabel" }])).toThrow("speaker labels");
    expect(() => editTranscriptWords(words, [{ index: 0, remove: true, speaker: "Host" }])).toThrow("cannot also contain field edits");
  });
  test("rejects duplicate/out-of-range indexes and invalid edits atomically", () => {
    expect(() => editTranscriptWords(words, [{ index: 1, text: "one" }, { index: 1, text: "two" }]))
      .toThrow("only be edited once");
    expect(() => editTranscriptWords(words, [{ index: 3, remove: true }])).toThrow("outside the word list");
    expect(() => editTranscriptWords(words, [{ index: 0, text: " " }])).toThrow("1–500 characters");
    expect(() => editTranscriptWords(words, [{ index: 0, startSeconds: 2, endSeconds: 1 }]))
      .toThrow("positive, valid timestamps");
    expect(() => editTranscriptWords(words, [{ index: 0, remove: true, text: "oops" }]))
      .toThrow("cannot also contain field edits");
  });
});
