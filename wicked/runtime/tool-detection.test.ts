import { describe, expect, test } from "bun:test";
import { detectDeveloperTools } from "./tool-detection";

describe("developer tool detection", () => {
  test("detects commands without executing them", () => {
    const checked: string[] = [];
    const results = detectDeveloperTools({
      platform: "linux",
      pathValue: "/usr/bin:/opt/tools",
      canAccess: (path) => { checked.push(path); return path === "/usr/bin/ffmpeg"; },
      blenderVersionRoots: [],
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
      blenderVersionRoots: [],
    });
    expect(results.find((item) => item.id === "uv")).toMatchObject({ status: "available", detectedCommand: "uv.EXE" });
  });

  test("reports missing commands without false installation claims", () => {
    const results = detectDeveloperTools({ platform: "linux", pathValue: "/empty", canAccess: () => false, blenderVersionRoots: [] });
    expect(results.find((item) => item.id === "cargo-nextest")).toMatchObject({ status: "manual" });
    expect(results.find((item) => item.id === "dear-imgui")).toMatchObject({ status: "manual" });
  });

  test("detects Roblox and game-development CLI tools without executing them", () => {
    const results = detectDeveloperTools({
      platform: "win32",
      pathValue: "C:\\Tools",
      pathExt: ".EXE;.CMD",
      canAccess: (path) => path === "C:\\Tools\\rojo.EXE" || path === "C:\\Tools\\lune.EXE",
      blenderVersionRoots: [],
    });
    expect(results.find((item) => item.id === "rojo")).toMatchObject({ status: "available", detectedCommand: "rojo.EXE" });
    expect(results.find((item) => item.id === "lune")).toMatchObject({ status: "available", detectedCommand: "lune.EXE" });
  });

  test("detects Sollumz files without claiming the add-on is enabled or compatible", () => {
    const root = "C:\\Users\\Tester\\AppData\\Roaming\\Blender Foundation\\Blender\\4.2";
    const expected = root + "\\extensions\\user_default\\sollumz\\__init__.py";
    const results = detectDeveloperTools({
      platform: "win32",
      pathValue: "",
      blenderVersionRoots: [root],
      canAccess: (path) => path === expected,
    });
    expect(results.find((item) => item.id === "sollumz")).toMatchObject({
      status: "detected",
      detectedCommand: expected,
    });
    expect(results.find((item) => item.id === "sollumz")?.note).toContain("does not prove the add-on is enabled");
  });

  test("keeps GUI applications and absent Blender add-ons in manual verification state", () => {
    const results = detectDeveloperTools({ platform: "win32", pathValue: "C:\\Tools", canAccess: () => false, blenderVersionRoots: [] });
    for (const id of ["roblox-studio", "openiv", "codewalker", "txadmin", "sollumz"]) {
      expect(results.find((item) => item.id === id)).toMatchObject({ status: "manual" });
    }
  });

  test("detects FXServer only when its executable is on PATH", () => {
    const results = detectDeveloperTools({
      platform: "win32",
      pathValue: "C:\\FXServer",
      pathExt: ".EXE",
      canAccess: (path) => path === "C:\\FXServer\\FXServer.EXE",
      blenderVersionRoots: [],
    });
    expect(results.find((item) => item.id === "fxserver")).toMatchObject({ status: "available", detectedCommand: "FXServer.EXE" });
  });
});
