import { describe, expect, test } from "bun:test";
import { detectDeveloperTools } from "./tool-detection";

describe("developer tool detection", () => {
  test("detects commands without executing them", () => {
    const checked: string[] = [];
    const results = detectDeveloperTools({
      platform: "linux",
      pathValue: "/usr/bin:/opt/tools",
      canAccess: (path) => { checked.push(path); return path === "/usr/bin/ffmpeg"; },
    });
    expect(results.find((item) => item.id === "ffmpeg")).toMatchObject({ status: "available", detectedCommand: "ffmpeg" });
    expect(checked.length).toBeGreaterThan(0);
    expect(results.find((item) => item.id === "gimp")).toMatchObject({ status: "manual" });
  });

  test("supports Windows executable suffixes", () => {
    const results = detectDeveloperTools({
      platform: "win32",
      pathValue: "C:\\Tools",
      pathExt: ".EXE;.CMD",
      canAccess: (path) => path === "C:\\Tools\\uv.EXE",
    });
    expect(results.find((item) => item.id === "uv")).toMatchObject({ status: "available", detectedCommand: "uv.EXE" });
  });

  test("reports missing commands without false installation claims", () => {
    const results = detectDeveloperTools({ platform: "linux", pathValue: "/empty", canAccess: () => false });
    expect(results.find((item) => item.id === "cargo-nextest")).toMatchObject({ status: "missing" });
    expect(results.find((item) => item.id === "dear-imgui")).toMatchObject({ status: "manual" });
  });
});
