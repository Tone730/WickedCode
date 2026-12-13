export type TranscriptWord = { text: string; startSeconds: number; endSeconds: number; speaker?: string };
export type FillerCutOptions = {
  fillerWords?: readonly string[];
  paddingSeconds?: number;
  mergeGapSeconds?: number;
  minimumWordSeconds?: number;
};
export type FillerCutSuggestion = {
  words: string[];
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
};
export type FillerCutPlan = {
  cuts: FillerCutSuggestion[];
  keepSegments: { startSeconds: number; endSeconds: number; durationSeconds: number }[];
  removedSeconds: number;
  keptSeconds: number;
};

/** Builds reviewable filler-word cut suggestions from word-level ASR timestamps. */
export function createFillerWordCutPlan(
  durationSeconds: number,
  words: readonly TranscriptWord[],
  options: FillerCutOptions = {},
): FillerCutPlan {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 24 * 60 * 60) {
    throw new Error("Media duration must be greater than zero and at most 24 hours.");
  }
  if (words.length > 100_000) throw new Error("Transcript contains too many word entries.");
  const padding = options.paddingSeconds ?? 0.04;
  const mergeGap = options.mergeGapSeconds ?? 0.18;
  const minimumWord = options.minimumWordSeconds ?? 0.015;
  for (const [value, label, max] of [[padding, "Padding", 2], [mergeGap, "Merge gap", 5], [minimumWord, "Minimum word duration", 2]] as const) {
    if (!Number.isFinite(value) || value < 0 || value > max) throw new Error(label + " is outside the supported range.");
  }
  const fillerWords = new Set((options.fillerWords ?? ["um", "uh", "erm", "er", "ah"]).map(normalizeToken).filter(Boolean));
  const candidates = words.map((word) => {
    if (typeof word.text !== "string" || word.text.length > 200 || !Number.isFinite(word.startSeconds) ||
      !Number.isFinite(word.endSeconds) || word.startSeconds < 0 || word.endSeconds <= word.startSeconds ||
      word.endSeconds > durationSeconds || word.endSeconds - word.startSeconds < minimumWord) {
      throw new Error("Transcript words must have valid text and positive timestamps within the media duration.");
    }
    return { token: normalizeToken(word.text), start: word.startSeconds, end: word.endSeconds, original: word.text.trim() };
  }).filter((word) => fillerWords.has(word.token)).sort((a, b) => a.start - b.start);

  const cuts: FillerCutSuggestion[] = [];
  for (const word of candidates) {
    const startSeconds = Math.max(0, word.start - padding);
    const endSeconds = Math.min(durationSeconds, word.end + padding);
    const previous = cuts[cuts.length - 1];
    if (previous && startSeconds - previous.endSeconds <= mergeGap) {
      previous.endSeconds = Number(Math.max(previous.endSeconds, endSeconds).toFixed(6));
      previous.durationSeconds = Number((previous.endSeconds - previous.startSeconds).toFixed(6));
      previous.words.push(word.original);
    } else {
      cuts.push({
        words: [word.original],
        startSeconds: Number(startSeconds.toFixed(6)),
        endSeconds: Number(endSeconds.toFixed(6)),
        durationSeconds: Number((endSeconds - startSeconds).toFixed(6)),
      });
    }
  }

  const keepSegments: FillerCutPlan["keepSegments"] = [];
  let cursor = 0;
  for (const cut of cuts) {
    if (cut.startSeconds > cursor) {
      keepSegments.push({
        startSeconds: Number(cursor.toFixed(6)),
        endSeconds: cut.startSeconds,
        durationSeconds: Number((cut.startSeconds - cursor).toFixed(6)),
      });
    }
    cursor = Math.max(cursor, cut.endSeconds);
  }
  if (cursor < durationSeconds) {
    keepSegments.push({
      startSeconds: Number(cursor.toFixed(6)),
      endSeconds: Number(durationSeconds.toFixed(6)),
      durationSeconds: Number((durationSeconds - cursor).toFixed(6)),
    });
  }
  const removedSeconds = Number(cuts.reduce((sum, cut) => sum + cut.durationSeconds, 0).toFixed(6));
  return {
    cuts,
    keepSegments,
    removedSeconds,
    keptSeconds: Number(keepSegments.reduce((sum, segment) => sum + segment.durationSeconds, 0).toFixed(6)),
  };
}

function normalizeToken(value: string): string {
  return value.toLocaleLowerCase("en-US").replace(/^[^a-z]+|[^a-z]+$/g, "");
}


/** Normalizes common Whisper/faster-whisper verbose JSON word timestamp shapes. */
export function parseWhisperWordTimestamps(input: unknown): TranscriptWord[] {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Speech transcript must be a JSON object containing word timestamps.");
  }
  const root = input as Record<string, unknown>;
  const direct = Array.isArray(root.words) ? root.words : undefined;
  const segments = Array.isArray(root.segments) ? root.segments : undefined;
  const entries = direct ?? (segments
    ? segments.flatMap((segment) => {
      if (!segment || typeof segment !== "object" || Array.isArray(segment)) return [];
      const words = (segment as Record<string, unknown>).words;
      return Array.isArray(words) ? words : [];
    })
    : undefined);
  if (!entries || (direct === undefined && entries.length === 0)) throw new Error("No word-level timestamps found. Request verbose JSON with word timestamps from the speech recognizer.");
  if (entries.length > 100_000) throw new Error("Transcript contains too many word entries.");
  return entries.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("Each timestamp entry must be a word object.");
    }
    const word = entry as Record<string, unknown>;
    const text = typeof word.text === "string" ? word.text : typeof word.word === "string" ? word.word : undefined;
    const startSeconds = typeof word.startSeconds === "number" ? word.startSeconds : word.start;
    const endSeconds = typeof word.endSeconds === "number" ? word.endSeconds : word.end;
    if (typeof text !== "string" || typeof startSeconds !== "number" || typeof endSeconds !== "number") {
      throw new Error("Word entries need text/word, start, and end timestamp fields.");
    }
    const speakerValue = typeof word.speaker === "string" ? word.speaker : typeof word.speaker_id === "string" ? word.speaker_id : undefined;
    if (speakerValue !== undefined && (speakerValue.length > 80 || /[\r\n\0]/.test(speakerValue))) throw new Error("Transcript speaker labels must be at most 80 characters and contain no line breaks.");
    return { text, startSeconds, endSeconds, ...(speakerValue?.trim() ? { speaker: speakerValue.trim() } : {}) };
  });
}

/** Parses Wicked Code's versioned JSON transcript sidecar and rejects unknown schemas. */
export function parseTranscriptJson(input: string | unknown): TranscriptWord[] {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input) as unknown;
    } catch {
      throw new Error("Transcript sidecar must contain valid JSON.");
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Transcript sidecar must be a JSON object.");
  }
  const root = value as Record<string, unknown>;
  if (root.version !== 1) throw new Error("Unsupported transcript sidecar version; expected version 1.");
  if (!Array.isArray(root.words)) throw new Error("Transcript sidecar must contain a words array.");
  const words = parseWhisperWordTimestamps({ words: root.words });
  for (const word of words) {
    if (!word.text.trim() || word.text.length > 500 || !Number.isFinite(word.startSeconds) ||
      !Number.isFinite(word.endSeconds) || word.startSeconds < 0 || word.endSeconds <= word.startSeconds) {
      throw new Error("Transcript words must have non-empty text and positive timestamps.");
    }
  }
  return words;
}

export type TranscriptSpeaker = { id: string; wordCount: number; startSeconds: number; endSeconds: number };

/** Returns stable, first-appearance speaker summaries for transcript-level speaker controls. */
export function listTranscriptSpeakers(words: readonly TranscriptWord[]): TranscriptSpeaker[] {
  if (words.length > 100_000) throw new Error("Transcript contains too many word entries.");
  const speakers = new Map<string, TranscriptSpeaker>();
  for (const word of words) {
    if (word.speaker === undefined || !word.speaker.trim()) continue;
    const id = word.speaker.trim();
    if (id.length > 80 || /[\r\n\u0000]/.test(id)) throw new Error("Transcript speaker labels must be at most 80 characters and contain no line breaks.");
    if (!Number.isFinite(word.startSeconds) || !Number.isFinite(word.endSeconds) || word.startSeconds < 0 || word.endSeconds <= word.startSeconds) {
      throw new Error("Transcript words must have valid timestamps.");
    }
    const existing = speakers.get(id);
    if (existing) {
      existing.wordCount++;
      existing.startSeconds = Math.min(existing.startSeconds, word.startSeconds);
      existing.endSeconds = Math.max(existing.endSeconds, word.endSeconds);
    } else {
      speakers.set(id, { id, wordCount: 1, startSeconds: word.startSeconds, endSeconds: word.endSeconds });
    }
  }
  return [...speakers.values()];
}

/** Renames one speaker consistently across every word, without mutating the input. */
export function renameTranscriptSpeaker(words: readonly TranscriptWord[], from: string, to: string): TranscriptWord[] {
  const source = from.trim();
  const target = to.trim();
  if (!source || !target || target.length > 80 || /[\r\n\u0000]/.test(target)) {
    throw new Error("Speaker names must contain 1–80 characters and no line breaks.");
  }
  if (words.length > 100_000) throw new Error("Transcript contains too many word entries.");
  return words.map((word) => word.speaker?.trim() === source ? { ...word, speaker: target } : { ...word });
}

/** Merges all words from one speaker into another speaker identity. */
export function mergeTranscriptSpeakers(words: readonly TranscriptWord[], from: string, into: string): TranscriptWord[] {
  const source = from.trim();
  const target = into.trim();
  if (!source || !target || source === target) throw new Error("Choose two different, non-empty speaker names.");
  return renameTranscriptSpeaker(words, source, target);
}

export type TranscriptWordEdit = {
  index: number;
  text?: string;
  speaker?: string;
  startSeconds?: number;
  endSeconds?: number;
  remove?: boolean;
};

/** Applies validated, index-based transcript edits atomically without mutating the source array. */
export function editTranscriptWords(
  words: readonly TranscriptWord[],
  edits: readonly TranscriptWordEdit[],
): TranscriptWord[] {
  if (words.length > 100_000 || edits.length > 100_000) {
    throw new Error("Transcript edit contains too many entries.");
  }
  const byIndex = new Map<number, TranscriptWordEdit>();
  for (const edit of edits) {
    if (!Number.isInteger(edit.index) || edit.index < 0 || edit.index >= words.length) {
      throw new Error("Transcript edit index is outside the word list.");
    }
    if (byIndex.has(edit.index)) throw new Error("A transcript word can only be edited once per operation.");
    if (edit.remove !== undefined && typeof edit.remove !== "boolean") {
      throw new Error("Transcript remove flag must be boolean.");
    }
    if (edit.remove && (edit.text !== undefined || edit.speaker !== undefined || edit.startSeconds !== undefined || edit.endSeconds !== undefined)) {
      throw new Error("A removed transcript word cannot also contain field edits.");
    }
    byIndex.set(edit.index, edit);
  }
  return words.flatMap((word, index) => {
    const edit = byIndex.get(index);
    if (!edit) return [{ ...word }];
    if (edit.remove) return [];
    const updated = {
      text: edit.text === undefined ? word.text : edit.text,
      speaker: edit.speaker === undefined ? word.speaker : edit.speaker.trim() || undefined,
      startSeconds: edit.startSeconds === undefined ? word.startSeconds : edit.startSeconds,
      endSeconds: edit.endSeconds === undefined ? word.endSeconds : edit.endSeconds,
    };
    if (updated.speaker !== undefined && (updated.speaker.length > 80 || /[\r\n\u0000]/.test(updated.speaker))) {
      throw new Error("Transcript speaker labels must be at most 80 characters and contain no line breaks.");
    }
    if (typeof updated.text !== "string" || !updated.text.trim() || updated.text.length > 500) {
      throw new Error("Edited transcript text must contain 1–500 characters.");
    }
    if (!Number.isFinite(updated.startSeconds) || !Number.isFinite(updated.endSeconds) ||
      updated.startSeconds < 0 || updated.endSeconds <= updated.startSeconds) {
      throw new Error("Edited transcript words must have positive, valid timestamps.");
    }
    return [updated];
  });
}

export type TranscriptSearchMatch = TranscriptWord & { index: number };

/** Finds timestamped transcript words without changing their original order. */
export function searchTranscriptWords(words: readonly TranscriptWord[], query: string, limit = 100): TranscriptSearchMatch[] {
  if (words.length > 100_000) throw new Error("Transcript contains too many word entries.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error("Search result limit must be between 1 and 500.");
  const needle = query.trim().toLocaleLowerCase("en-US");
  if (!needle) return [];
  const matches: TranscriptSearchMatch[] = [];
  for (let index = 0; index < words.length && matches.length < limit; index++) {
    const word = words[index];
    if (typeof word.text !== "string" || !Number.isFinite(word.startSeconds) || !Number.isFinite(word.endSeconds) ||
      word.startSeconds < 0 || word.endSeconds <= word.startSeconds) {
      throw new Error("Transcript words must have valid text and positive timestamps.");
    }
    if (word.text.toLocaleLowerCase("en-US").includes(needle)) matches.push({ ...word, index });
  }
  return matches;
}

export type TranscriptSpeakerDisplayNames = Readonly<Record<string, string>>;
export type TranscriptCaptionOptions = { maxWordsPerCue?: number; maxCueSeconds?: number; maxCharactersPerCue?: number; timeOffsetSeconds?: number; breakOnPunctuation?: boolean; includeSpeakerLabels?: boolean; speakerDisplayNames?: TranscriptSpeakerDisplayNames };

/** Converts word-level ASR timestamps into reviewable WebVTT caption cues. */
export function formatTranscriptAsWebVtt(words: readonly TranscriptWord[], options: TranscriptCaptionOptions = {}): string {
  if (words.length > 100_000) throw new Error("Transcript contains too many word entries.");
  const maxWords = options.maxWordsPerCue ?? 8;
  const maxSeconds = options.maxCueSeconds ?? 5;
  const maxCharacters = options.maxCharactersPerCue ?? 42;
  const timeOffset = options.timeOffsetSeconds ?? 0;
  const breakOnPunctuation = options.breakOnPunctuation ?? true;
  if (!Number.isInteger(maxWords) || maxWords < 1 || maxWords > 30) throw new Error("Caption words per cue must be between 1 and 30.");
  if (!Number.isFinite(maxSeconds) || maxSeconds < 0.5 || maxSeconds > 15) throw new Error("Caption cue duration must be between 0.5 and 15 seconds.");
  if (!Number.isInteger(maxCharacters) || maxCharacters < 10 || maxCharacters > 120) throw new Error("Caption characters per cue must be between 10 and 120.");
  if (!Number.isFinite(timeOffset) || timeOffset < -30 || timeOffset > 30) throw new Error("Caption time offset must be between -30 and 30 seconds.");
  const ordered = words.map((word) => {
    if (typeof word.text !== "string" || !word.text.trim() || word.text.length > 500 ||
      !Number.isFinite(word.startSeconds) || !Number.isFinite(word.endSeconds) ||
      word.startSeconds < 0 || word.endSeconds <= word.startSeconds) {
      throw new Error("Caption words must have non-empty text and positive timestamps.");
    }
    return {
      ...word,
      startSeconds: word.startSeconds + timeOffset,
      endSeconds: word.endSeconds + timeOffset,
      text: word.text.replaceAll(String.fromCharCode(13), " ").replaceAll(String.fromCharCode(10), " ").trim(),
    };
  }).filter((word) => word.endSeconds > 0)
    .map((word) => ({ ...word, startSeconds: Math.max(0, word.startSeconds) }))
    .sort((a, b) => a.startSeconds - b.startSeconds);
  const cues: string[] = [];
  let group: typeof ordered = [];
  const flush = () => {
    if (!group.length) return;
    const start = group[0].startSeconds;
    const end = Math.max(...group.map((word) => word.endSeconds), start + 0.1);
    const speakerId = group[0].speaker;
    const speakerLabel = speakerId ? (options.speakerDisplayNames?.[speakerId] ?? speakerId) : "";
    const speakerPrefix = options.includeSpeakerLabels && speakerLabel ? "[" + speakerLabel.replace(/[\r\n\0]/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") + "] " : "";
    cues.push(formatVttTime(start) + " --> " + formatVttTime(end) + "\n" + speakerPrefix +
      group.map((word) => word.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")).join(" "));
    group = [];
  };
  for (const word of ordered) {
    const currentCharacters = group.reduce((total, item) => total + item.text.length, 0) + Math.max(0, group.length - 1);
    if (group.length && ((options.includeSpeakerLabels && word.speaker !== group[0].speaker) || group.length >= maxWords || word.endSeconds - group[0].startSeconds > maxSeconds || currentCharacters + 1 + word.text.length > maxCharacters)) flush();
    group.push(word);
    if (breakOnPunctuation && /[.!?]["'”’)}\]]*$/.test(word.text)) flush();
  }
  flush();
  return "WEBVTT\n\n" + cues.join("\n\n") + (cues.length ? "\n" : "");
}

function formatVttTime(seconds: number): string {
  const milliseconds = Math.round(seconds * 1000);
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const wholeSeconds = Math.floor((milliseconds % 60_000) / 1000);
  const millis = milliseconds % 1000;
  return [hours, minutes, wholeSeconds].map((part) => String(part).padStart(2, "0")).join(":") +
    "." + String(millis).padStart(3, "0");
}

/** Converts word-level timestamps to SubRip (.srt) captions. */
export function formatTranscriptAsSrt(words: readonly TranscriptWord[], options: TranscriptCaptionOptions = {}): string {
  const vtt = formatTranscriptAsWebVtt(words, options);
  const separator = vtt.indexOf("\n\n");
  const body = separator >= 0 ? vtt.slice(separator + 2) : vtt;
  const cues = body.trim();
  if (!cues) return "";
  return cues.split(/\n\n/).map((cue, index) => {
    const lines = cue.split("\n");
    const timing = lines.shift() ?? "";
    return String(index + 1) + "\n" + timing.replace(/\./g, ",") + "\n" + lines.join("\n");
  }).join("\n\n") + "\n";
}


/** Converts word-level timestamps into styled Advanced SubStation Alpha subtitles. */
export type AssSubtitleStyleOptions = {
  /** Optional speaker ID to #RRGGBB mappings from reusable speaker profiles. */
  speakerColors?: Readonly<Record<string, string>>;
  fontName?: string;
  fontSize?: number;
  alignment?: number;
  outline?: number;
  shadow?: number;
  marginVertical?: number;
};

/** Converts word-level timestamps into styled Advanced SubStation Alpha subtitles. */
export function formatTranscriptAsAss(
  words: readonly TranscriptWord[],
  options: TranscriptCaptionOptions & AssSubtitleStyleOptions = {},
): string {
  const fontName = options.fontName ?? "Arial";
  const fontSize = options.fontSize ?? 48;
  const alignment = options.alignment ?? 2;
  const outline = options.outline ?? 2;
  const shadow = options.shadow ?? 1;
  const marginVertical = options.marginVertical ?? 45;
  if (typeof fontName !== "string" || !fontName.trim() || fontName.length > 80 || /[,\r\n]/.test(fontName)) {
    throw new Error("ASS font name must be 1–80 characters without commas or line breaks.");
  }
  if (!Number.isInteger(fontSize) || fontSize < 12 || fontSize > 120) throw new Error("ASS font size must be an integer between 12 and 120.");
  if (!Number.isInteger(alignment) || alignment < 1 || alignment > 9) throw new Error("ASS alignment must be an integer between 1 and 9.");
  if (!Number.isFinite(outline) || outline < 0 || outline > 8) throw new Error("ASS outline must be between 0 and 8.");
  if (!Number.isFinite(shadow) || shadow < 0 || shadow > 5) throw new Error("ASS shadow must be between 0 and 5.");
  if (!Number.isInteger(marginVertical) || marginVertical < 0 || marginVertical > 500) throw new Error("ASS vertical margin must be an integer between 0 and 500.");
  const speakerColorByLabel = new Map<string, string>();
  const labelCounts = new Map<string, number>();
  for (const [speakerId, color] of Object.entries(options.speakerColors ?? {})) {
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error("Speaker colors must use six-digit hexadecimal colors.");
    const label = (options.speakerDisplayNames?.[speakerId] ?? speakerId)
      .replace(/[\r\n\0]/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
    speakerColorByLabel.set(label, color);
  }
  for (const [label, count] of labelCounts) if (count > 1) speakerColorByLabel.delete(label);
  const vtt = formatTranscriptAsWebVtt(words, options);
  const separator = vtt.indexOf("\n\n");
  const body = separator >= 0 ? vtt.slice(separator + 2).trim() : "";
  const events = body ? body.split(/\n\n/).map((cue) => {
    const lines = cue.split("\n");
    const timing = lines.shift() ?? "";
    const match = /^(\d{2}):(\d{2}):(\d{2})\.(\d{3}) --> (\d{2}):(\d{2}):(\d{2})\.(\d{3})$/.exec(timing);
    if (!match) throw new Error("Could not parse generated caption timing.");
    const assTime = (h: string, m: string, s: string, ms: string) =>
      h + ":" + m + ":" + s + "." + String(Math.floor(Number(ms) / 10)).padStart(2, "0");
    let text = lines.join("\\N").replace(/\\/g, "\\\\").replace(/{/g, "\\{").replace(/}/g, "\\}");
    const speakerMatch = /^\[([^\]\r\n]{1,80})\] /.exec(text);
    const color = speakerMatch ? speakerColorByLabel.get(speakerMatch[1]) : undefined;
    if (speakerMatch && color && options.includeSpeakerLabels) {
      const hex = color.slice(1);
      const assColor = "&H00" + hex.slice(4, 6) + hex.slice(2, 4) + hex.slice(0, 2) + "&";
      text = "{\\c" + assColor + "}" + speakerMatch[0] + "{\\r}" + text.slice(speakerMatch[0].length);
    }
    return "Dialogue: 0," + assTime(match[1], match[2], match[3], match[4]) + "," +
      assTime(match[5], match[6], match[7], match[8]) + ",Default,,0,0,0,," + text;
  }) : [];
  return [
    "[Script Info]", "Title: Wicked Code Transcript", "ScriptType: v4.00+", "WrapStyle: 2",
    "ScaledBorderAndShadow: yes", "", "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Default," + fontName.trim() + "," + fontSize + ",&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1," + outline + "," + shadow + "," + alignment + ",60,60," + marginVertical + ",1",
    "", "[Events]", "Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text",
    ...events, "",
  ].join("\n");
}

export type TranscriptTextOptions = { includeTimestamps?: boolean; includeSpeakerLabels?: boolean; speakerDisplayNames?: TranscriptSpeakerDisplayNames };

/** Formats validated word timestamps as a readable plain-text transcript. */
export function formatTranscriptAsPlainText(words: readonly TranscriptWord[], options: TranscriptTextOptions = {}): string {
  if (words.length > 100_000) throw new Error("Transcript contains too many word entries.");
  const ordered = words.map((word) => {
    if (typeof word.text !== "string" || !word.text.trim() || word.text.length > 500 ||
      !Number.isFinite(word.startSeconds) || !Number.isFinite(word.endSeconds) ||
      word.startSeconds < 0 || word.endSeconds <= word.startSeconds) {
      throw new Error("Transcript words must have non-empty text and positive timestamps.");
    }
    const text = word.text.replace(/[\r\n\t]+/g, " ").trim();
    return { ...word, text };
  }).sort((a, b) => a.startSeconds - b.startSeconds);
  const formatWord = (word: typeof ordered[number]) => {
    const speakerLabel = word.speaker ? (options.speakerDisplayNames?.[word.speaker] ?? word.speaker) : "";
    const safeLabel = speakerLabel.replace(/[\r\n\0]/g, " ");
    return (options.includeSpeakerLabels && safeLabel ? "[" + safeLabel + "] " : "") + word.text;
  };
  if (!options.includeTimestamps) return ordered.map(formatWord).join(" ").trim() + (ordered.length ? "\n" : "");
  return ordered.map((word) => "[" + formatVttTime(word.startSeconds) + "] " + formatWord(word)).join("\n") + (ordered.length ? "\n" : "");
}


/** Exports timestamped transcript words as RFC 4180-compatible CSV. */
/** Exports validated, timestamp-sorted word data as a versioned JSON sidecar. */
export function formatTranscriptAsJson(words: readonly TranscriptWord[]): string {
  if (words.length > 100_000) throw new Error("Transcript contains too many word entries.");
  const ordered = words.map((word) => {
    if (typeof word.text !== "string" || !word.text.trim() || word.text.length > 500 ||
      !Number.isFinite(word.startSeconds) || !Number.isFinite(word.endSeconds) ||
      word.startSeconds < 0 || word.endSeconds <= word.startSeconds) {
      throw new Error("Transcript words must have non-empty text and positive timestamps.");
    }
    return { text: word.text, startSeconds: Number(word.startSeconds.toFixed(6)), endSeconds: Number(word.endSeconds.toFixed(6)), ...(word.speaker ? { speaker: word.speaker } : {}) };
  }).sort((a, b) => a.startSeconds - b.startSeconds);
  return JSON.stringify({ version: 1, words: ordered }, null, 2) + "\n";
}

export function formatTranscriptAsCsv(words: readonly TranscriptWord[]): string {
  if (words.length > 100_000) throw new Error("Transcript contains too many word entries.");
  const ordered = words.map((word) => {
    if (typeof word.text !== "string" || !word.text.trim() || word.text.length > 500 ||
      !Number.isFinite(word.startSeconds) || !Number.isFinite(word.endSeconds) ||
      word.startSeconds < 0 || word.endSeconds <= word.startSeconds) {
      throw new Error("Transcript words must have non-empty text and positive timestamps.");
    }
    const text = word.text.replace(/[\r\n\t]+/g, " ").trim();
    // Prefix spreadsheet formula markers so exported transcript text stays inert.
    return { ...word, text: /^[\s\uFEFF\u200B]*[=+@-]/.test(text) ? "'" + text : text };
  }).sort((a, b) => a.startSeconds - b.startSeconds);
  const quote = (value: string) => '"' + value.replace(/"/g, '""') + '"';
  const hasSpeakers = ordered.some((word) => Boolean(word.speaker));
  const header = hasSpeakers ? "start_seconds,end_seconds,text,speaker" : "start_seconds,end_seconds,text";
  return [header, ...ordered.map((word) =>
    [word.startSeconds.toFixed(3), word.endSeconds.toFixed(3), quote(word.text), ...(hasSpeakers ? [quote(word.speaker ?? "")] : [])].join(","),
  )].join("\n") + "\n";
}
