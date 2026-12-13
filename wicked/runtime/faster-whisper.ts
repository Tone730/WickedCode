export type FasterWhisperOptions = {
  model?: "tiny" | "base" | "small" | "medium" | "large-v3" | "distil-large-v3";
  language?: string;
  computeType?: "int8" | "float16" | "int8_float16" | "float32";
  device?: "auto" | "cpu" | "cuda";
};

export type FasterWhisperCommand = { executable: "uv"; args: string[] };

/** Build an approval-gated uv invocation for the bundled, fixed transcription script. */
export function createFasterWhisperCommand(scriptPath: string, inputPath: string, options: FasterWhisperOptions = {}): FasterWhisperCommand {
  for (const [label, value] of [["Transcription script", scriptPath], ["Input media", inputPath]] as const) {
    if (typeof value !== "string" || value.length === 0 || value.length > 4096 || value.includes("\0")) {
      throw new Error(label + " path is invalid.");
    }
  }
  const model = options.model ?? "small";
  if (!["tiny", "base", "small", "medium", "large-v3", "distil-large-v3"].includes(model)) {
    throw new Error("Unsupported Faster-Whisper model.");
  }
  const computeType = options.computeType ?? "int8";
  if (!["int8", "float16", "int8_float16", "float32"].includes(computeType)) {
    throw new Error("Unsupported Faster-Whisper compute type.");
  }
  const device = options.device ?? "auto";
  if (!["auto", "cpu", "cuda"].includes(device)) throw new Error("Unsupported Faster-Whisper device.");
  const language = options.language ?? "";
  if (language && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(language)) throw new Error("Language must be a short language code such as en or en-US.");
  return {
    executable: "uv",
    args: ["run", "--with", "faster-whisper", "python", scriptPath, inputPath, model, language, computeType, device],
  };
}
