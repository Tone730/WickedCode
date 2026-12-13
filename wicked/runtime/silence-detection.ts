export type SilenceDetectionCommandOptions = {
  noiseDb?: number;
  minimumSilenceSeconds?: number;
};

/** Builds an argument vector for a local FFmpeg silence scan; callers must spawn FFmpeg without a shell. */
export function createSilenceDetectionArgs(
  inputPath: string,
  options: SilenceDetectionCommandOptions = {},
): string[] {
  if (typeof inputPath !== "string" || !inputPath.trim() || inputPath.length > 4096 || inputPath.includes("\0")) {
    throw new Error("A valid local media input path is required.");
  }
  const noiseDb = options.noiseDb ?? -35;
  const minimumSilence = options.minimumSilenceSeconds ?? 0.35;
  if (!Number.isFinite(noiseDb) || noiseDb < -100 || noiseDb > 0) throw new Error("Silence noise threshold must be between -100 and 0 dB.");
  if (!Number.isFinite(minimumSilence) || minimumSilence < 0.01 || minimumSilence > 60) throw new Error("Minimum silence duration must be between 0.01 and 60 seconds.");
  const filter = "silencedetect=noise=" + Number(noiseDb.toFixed(2)) + "dB:d=" + Number(minimumSilence.toFixed(3));
  return ["-hide_banner", "-nostats", "-i", inputPath, "-vn", "-af", filter, "-f", "null", "-"];
}
