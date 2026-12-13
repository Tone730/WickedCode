import { describe, expect, test } from "bun:test";
import { createFasterWhisperCommand } from "./faster-whisper";

describe("Faster-Whisper command builder", () => {
  test("builds a fixed argv invocation for local word timestamps", () => {
    const command = createFasterWhisperCommand("/workspace/transcribe.py", "/workspace/clip.mp4", { model: "base", language: "en", platform: "posix" });
    expect(command.executable).toBe("uv");
    expect(command.args.slice(0, 5)).toEqual(["run", "--with", "faster-whisper", "python", "/workspace/transcribe.py"]);
    expect(command.args.slice(-5)).toEqual(["/workspace/clip.mp4", "base", "en", "int8", "auto"]);
    
  });
  test("selects Windows Python and accepts GPU compute settings", () => {
    const command = createFasterWhisperCommand("C:\\wicked\\transcribe.py", "C:\\media\\clip.wav", { platform: "win32", device: "cuda", computeType: "float16" });
    expect(command.executable).toBe("uv");
    expect(command.args.slice(-2)).toEqual(["float16", "cuda"]);
  });
  test("rejects invalid paths, model IDs, language and compute types", () => {
    expect(() => createFasterWhisperCommand("/workspace/transcribe.py", "")).toThrow("path is invalid");
    expect(() => createFasterWhisperCommand("/workspace/transcribe.py", "clip.wav", { model: "unknown" as never })).toThrow("Unsupported Faster-Whisper model");
    expect(() => createFasterWhisperCommand("clip.wav", { language: "English!" })).toThrow("Language must be");
    expect(() => createFasterWhisperCommand("clip.wav", { computeType: "bad" as never })).toThrow("Unsupported Faster-Whisper compute type");
  });
});
