export type TranscriptWord = { text: string; startSeconds: number; endSeconds: number };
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
