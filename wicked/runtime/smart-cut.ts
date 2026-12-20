export type SilenceInterval = { startSeconds: number; endSeconds: number };
export type SmartCutOptions = {
  leadingPaddingSeconds?: number;
  trailingPaddingSeconds?: number;
  minimumClipSeconds?: number;
  minimumGapSeconds?: number;
};
export type SmartCutSegment = { startSeconds: number; endSeconds: number; durationSeconds: number };
const finiteRange = (value: number, label: string, maximum: number): number => {
  if (!Number.isFinite(value) || value < 0 || value > maximum) throw new Error(label + " is outside the supported range.");
  return value;
};
/** Parses FFmpeg silencedetect stderr output into normalized silence intervals. */
export function parseSilenceDetectionLog(log: string, durationSeconds: number): SilenceInterval[] {
  finiteRange(durationSeconds, "Media duration", 24 * 60 * 60);
  if (durationSeconds <= 0) throw new Error("Media duration must be greater than zero.");
  const starts: number[] = [];
  const intervals: SilenceInterval[] = [];
  for (const line of log.split(/\r?\n/)) {
    const startMatch = line.match(/silence_start:\s*(-?\d+(?:\.\d+)?)/);
    if (startMatch) {
      const start = Number(startMatch[1]);
      if (Number.isFinite(start) && start >= 0 && start <= durationSeconds) starts.push(start);
    }
    const endMatch = line.match(/silence_end:\s*(-?\d+(?:\.\d+)?)/);
    if (endMatch) {
      const end = Number(endMatch[1]);
      const start = starts.shift();
      if (start !== undefined && Number.isFinite(end) && end > start && end <= durationSeconds) intervals.push({ startSeconds: start, endSeconds: end });
    }
  }
  if (starts.length) intervals.push({ startSeconds: starts[0], endSeconds: durationSeconds });
  return intervals.sort((a, b) => a.startSeconds - b.startSeconds);
}
/** Converts detected silence into suggested keep-ranges; it never edits or deletes source media. */
export function createSmartCutSegments(
  durationSeconds: number,
  silence: readonly SilenceInterval[],
  options: SmartCutOptions = {},
): SmartCutSegment[] {
  finiteRange(durationSeconds, "Media duration", 24 * 60 * 60);
  if (durationSeconds <= 0) throw new Error("Media duration must be greater than zero.");
  const leading = finiteRange(options.leadingPaddingSeconds ?? 0.12, "Leading padding", 10);
  const trailing = finiteRange(options.trailingPaddingSeconds ?? 0.18, "Trailing padding", 10);
  const minimumClip = finiteRange(options.minimumClipSeconds ?? 0.25, "Minimum clip duration", 60);
  const minimumGap = finiteRange(options.minimumGapSeconds ?? 0.08, "Minimum silence gap", 10);
  const normalized = silence.map((item) => {
    if (!Number.isFinite(item.startSeconds) || !Number.isFinite(item.endSeconds) || item.startSeconds < 0 || item.endSeconds <= item.startSeconds || item.endSeconds > durationSeconds) {
      throw new Error("Silence intervals must be ordered positive ranges within the media duration.");
    }
    return { startSeconds: Math.max(0, item.startSeconds - leading), endSeconds: Math.min(durationSeconds, item.endSeconds + trailing) };
  }).sort((a, b) => a.startSeconds - b.startSeconds);
  const merged: SilenceInterval[] = [];
  for (const item of normalized) {
    const previous = merged[merged.length - 1];
    if (previous && item.startSeconds - previous.endSeconds <= minimumGap) previous.endSeconds = Math.max(previous.endSeconds, item.endSeconds);
    else merged.push({ ...item });
  }
  const kept: SmartCutSegment[] = [];
  let cursor = 0;
  for (const item of merged) {
    if (item.startSeconds - cursor >= minimumClip) kept.push({ startSeconds: Number(cursor.toFixed(6)), endSeconds: Number(item.startSeconds.toFixed(6)), durationSeconds: Number((item.startSeconds - cursor).toFixed(6)) });
    cursor = Math.max(cursor, item.endSeconds);
  }
  if (durationSeconds - cursor >= minimumClip) kept.push({ startSeconds: Number(cursor.toFixed(6)), endSeconds: Number(durationSeconds.toFixed(6)), durationSeconds: Number((durationSeconds - cursor).toFixed(6)) });
  return kept;
}

export type SmartCutAnalysisPlan = {
  executable: "ffmpeg";
  args: string[];
  purpose: string;
  output: "stderr";
};

/** Builds a shell-free FFmpeg silence-analysis command. It reads the source and writes no media output. */
export function createSmartCutAnalysisPlan(
  sourcePath: string,
  options: { noiseThresholdDb?: number; minimumSilenceSeconds?: number } = {},
): SmartCutAnalysisPlan {
  const source = sourcePath.trim();
  if (!source || source.length > 4_096 || source.includes("\\0")) {
    throw new Error("Smart Cut requires a valid source path.");
  }
  const threshold = options.noiseThresholdDb ?? -35;
  const minimumSilence = options.minimumSilenceSeconds ?? 0.35;
  if (!Number.isFinite(threshold) || threshold < -90 || threshold > -10) {
    throw new Error("Silence noise threshold must be between -90 and -10 dB.");
  }
  if (!Number.isFinite(minimumSilence) || minimumSilence < 0.1 || minimumSilence > 10) {
    throw new Error("Minimum silence duration must be between 0.1 and 10 seconds.");
  }
  return {
    executable: "ffmpeg",
    args: [
      "-hide_banner", "-nostats", "-i", source,
      "-af", "silencedetect=noise=" + threshold + "dB:d=" + minimumSilence,
      "-f", "null", "-",
    ],
    purpose: "Analyze audio silence boundaries without modifying the source media.",
    output: "stderr",
  };
}

export type SmartCutMontageClip = {
  id: string;
  source: string;
  startSeconds: number;
  sourceOffsetSeconds: number;
  durationSeconds: number;
};

/** Converts reviewed keep-ranges into a compact montage while retaining original source offsets. */
export function createSmartCutMontageClips(
  source: string,
  segments: readonly SmartCutSegment[],
  idPrefix: string,
): SmartCutMontageClip[] {
  const cleanSource = source.trim();
  if (!cleanSource || cleanSource.length > 4_096 || cleanSource.includes("\\0")) {
    throw new Error("Smart Cut montage requires a valid source reference.");
  }
  if (!/^[a-zA-Z0-9_-]{1,32}$/.test(idPrefix)) throw new Error("Smart Cut montage ID prefix is invalid.");
  if (!segments.length || segments.length > 100) throw new Error("Smart Cut montage requires 1 to 100 keep segments.");
  let timelineCursor = 0;
  let previousEnd = -1;
  return segments.map((segment, index) => {
    if (!Number.isFinite(segment.startSeconds) || !Number.isFinite(segment.endSeconds) ||
        !Number.isFinite(segment.durationSeconds) || segment.startSeconds < 0 ||
        segment.endSeconds <= segment.startSeconds || segment.durationSeconds <= 0 ||
        Math.abs((segment.endSeconds - segment.startSeconds) - segment.durationSeconds) > 0.00001 ||
        segment.startSeconds < previousEnd) {
      throw new Error("Smart Cut montage segments must be ordered, positive, and internally consistent.");
    }
    previousEnd = segment.endSeconds;
    const clip = {
      id: idPrefix + "-" + index,
      source: cleanSource,
      startSeconds: Number(timelineCursor.toFixed(6)),
      sourceOffsetSeconds: Number(segment.startSeconds.toFixed(6)),
      durationSeconds: Number(segment.durationSeconds.toFixed(6)),
    };
    timelineCursor += segment.durationSeconds;
    return clip;
  });
}
