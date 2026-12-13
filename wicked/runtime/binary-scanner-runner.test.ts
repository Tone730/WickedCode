import { describe, expect, test } from "bun:test";
import { boundBinaryScannerOutput, createBinaryScannerCommand } from "./binary-scanner-runner";

describe("binary scanner command adapters", () => {
  test("builds YARA-X JSON scan arguments and requires an explicit rules file", () => {
    expect(createBinaryScannerCommand("yara-x", "/workspace/sample.exe", { rulesPath: "/workspace/rules.yar" }))
      .toMatchObject({ executable: "yr", args: ["scan", "--output-format", "json", "/workspace/rules.yar", "/workspace/sample.exe"], outputFormat: "json" });
    expect(() => createBinaryScannerCommand("yara-x", "/workspace/sample.exe")).toThrow("requires a rules file");
  });

  test("builds JSON arguments for capa and Detect It Easy", () => {
    expect(createBinaryScannerCommand("capa", "/workspace/sample.exe").args).toEqual(["--json", "/workspace/sample.exe"]);
    expect(createBinaryScannerCommand("detect-it-easy", "/workspace/sample.exe").args).toEqual(["-j", "/workspace/sample.exe"]);
  });

  test("uses Binwalk signature listing without extraction flags", () => {
    const command = createBinaryScannerCommand("binwalk", "/workspace/firmware.bin");
    expect(command.args).toEqual(["/workspace/firmware.bin"]);
    expect(command.args.some((arg) => /extract|carve/i.test(arg))).toBe(false);
    expect(command.outputFormat).toBe("text");
  });

  test("rejects empty paths and null bytes", () => {
    expect(() => createBinaryScannerCommand("capa", " ")).toThrow("valid target");
    expect(() => createBinaryScannerCommand("capa", ("sample" + String.fromCharCode(0) + ".exe"))).toThrow("valid target");
  });

  test("bounds output and validates the configured limit", () => {
    expect(boundBinaryScannerOutput("abcdef", 4)).toEqual({ output: "abcd", truncated: true });
    expect(boundBinaryScannerOutput("short", 10)).toEqual({ output: "short", truncated: false });
    expect(() => boundBinaryScannerOutput("x", 0)).toThrow("between 1 and 1,000,000");
  });
});
