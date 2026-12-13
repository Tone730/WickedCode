import { describe, expect, test } from "bun:test";
import { createFasterWhisperCommand } from "./faster-whisper";

describe("Faster-Whisper command builder", () => {
  test("builds a fixed argv invocation for local word timestamps", () => {
    const command = createFasterWhisperCommand("/workspace/clip.mp4", { model: "base", language: "en", platform: "posix" });
    expect(command.executable).toBe("python3");
    expect(command.args.slice(0, 1)).toEqual(["-c"]);
    expect(command.args.slice(-5)).toEqual(["/workspace/clip.mp4", "base", "en", "int8", "auto"]);
    expect(command.args[1]).toContain("word_timestamps=True");
    expect(command.args[1]).toContain("vad_filter=True");
    expect(command.args[1]).toContain("WICKED_TRANSCRIPT_JSON:");
  });
  test("selects Windows Python and accepts GPU compute settings", () => {
    const command = createFasterWhisperCommand("C:\\media\\clip.wav", { platform: "win32", device: "cuda", computeType: "float16" });
    expect(command.executable).toBe("python");
    expect(command.args.slice(-2)).toEqual(["float16", "cuda"]);
  });
  test("rejects invalid paths, model IDs, language and compute types", () => {
    expect(() => createFasterWhisperCommand("")).toThrow("path is invalid");
    expect(() => createFasterWhisperCommand("clip.wav", { model: "unknown" as never })).toThrow("Unsupported Faster-Whisper model");
    expect(() => createFasterWhisperCommand("clip.wav", { language: "English!" })).toThrow("Language must be");
    expect(() => createFasterWhisperCommand("clip.wav", { computeType: "bad" as never })).toThrow("Unsupported Faster-Whisper compute type");
  });
});
