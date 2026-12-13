export type FasterWhisperOptions = {
  model?: "tiny" | "base" | "small" | "medium" | "large-v3" | "distil-large-v3";
  language?: string;
  computeType?: "int8" | "float16" | "int8_float16" | "float32";
  device?: "auto" | "cpu" | "cuda";
  platform?: "win32" | "posix";
};

export type FasterWhisperCommand = { executable: "python" | "python3"; args: string[] };

/**
 * Builds a fixed, shell-free Python argv invocation. The caller must pass argv
 * directly to the host's approved command runner; never interpolate user input
 * into the script or execute it through a shell string.
 */
export function createFasterWhisperCommand(inputPath: string, options: FasterWhisperOptions = {}): FasterWhisperCommand {
  if (typeof inputPath !== "string" || inputPath.length === 0 || inputPath.length > 4096 || inputPath.includes("\0")) {
    throw new Error("Input media path is invalid.");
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
  const script = [
    "import json, sys",
    "from faster_whisper import WhisperModel",
    "audio_path, model_size, language, compute_type, device = sys.argv[1:6]",
    "model = WhisperModel(model_size, device=device, compute_type=compute_type)",
    "segments, info = model.transcribe(audio_path, language=language or None, word_timestamps=True, vad_filter=True)",
    "words = []",
    "for segment in segments:",
    "    for word in (segment.words or []):",
    "        if len(words) >= 100000: raise RuntimeError('Transcript exceeds 100000 words')",
    "        words.append({'word': word.word, 'start': word.start, 'end': word.end})",
    "print('WICKED_TRANSCRIPT_JSON:' + json.dumps({'language': info.language, 'words': words}, ensure_ascii=False))",
  ].join("\n");
  return {
    executable: options.platform === "win32" ? "python" : "python3",
    args: ["-c", script, inputPath, model, language, computeType, device],
  };
}
