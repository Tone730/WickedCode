import { describe, expect, test } from "bun:test";
import { createFasterWhisperCommand } from "./faster-whisper";
import { evaluateCommand } from "../../operator/command-policy";

describe("Faster-Whisper command builder", () => {
  test("builds a fixed argv invocation for local word timestamps", () => {
    const command = createFasterWhisperCommand("/workspace/clip.mp4", { model: "base", language: "en" });
    expect(command.executable).toBe("uv");
    expect(command.args.slice(0, 5)).toEqual(["run", "--with", "faster-whisper", "python", "-c"]);
    expect(command.args.slice(-5)).toEqual(["/workspace/clip.mp4", "base", "en", "int8", "auto"]);
    expect(command.args[5]).toContain("word_timestamps=True");
    expect(command.args[5]).toContain("WICKED_TRANSCRIPT_JSON:");
    expect(command.args[5]).not.toContain("\n");
    expect(command.args[5]).not.toContain(";");
  });
  test("accepts GPU compute settings", () => {
    const command = createFasterWhisperCommand("C:\\media\\clip.wav", { device: "cuda", computeType: "float16" });
    expect(command.executable).toBe("uv");
    expect(command.args.slice(-2)).toEqual(["float16", "cuda"]);
  });
  test("uses the approved build-tool path and requires native command approval", () => {
    const command = createFasterWhisperCommand("/workspace/clip.mp4");
    const decision = evaluateCommand({
      executable: command.executable,
      args: command.args,
      cwd: "/workspace",
      workspaceRoot: "/workspace",
      workspaceScope: "workspace",
      purpose: "Run local Faster-Whisper transcription with word timestamps.",
      policyMode: "guarded",
      autonomy: "paranoid",
    });
    expect(decision.allowed).toBe(true);
    expect(decision.approval).toBe("per-command");
  });
  test("rejects invalid paths, model IDs, language and compute types", () => {
    expect(() => createFasterWhisperCommand("")).toThrow("path is invalid");
    expect(() => createFasterWhisperCommand("clip.wav", { model: "unknown" as never })).toThrow("Unsupported Faster-Whisper model");
    expect(() => createFasterWhisperCommand("clip.wav", { language: "English!" })).toThrow("Language must be");
    expect(() => createFasterWhisperCommand("clip.wav", { computeType: "bad" as never })).toThrow("Unsupported Faster-Whisper compute type");
  });
});
