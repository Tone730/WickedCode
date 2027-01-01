import { describe, expect, test } from "bun:test";
import { validateTaskStepOperation } from "./task-step-operation";

describe("task step operation validation", () => {
  test("accepts only workspace-relative inspect requests", () => {
    expect(validateTaskStepOperation("inspect", { type: "inspect", target: "workspace" })).toEqual([]);
    expect(validateTaskStepOperation("inspect", { type: "inspect", target: "text-file", path: "src/main.ts" })).toEqual([]);
    expect(validateTaskStepOperation("inspect", { type: "inspect", target: "text-file", path: "../secrets.txt" }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("inspect", { type: "inspect", target: "text-file", path: "C:\\secret.txt" }).length).toBeGreaterThan(0);
  });

  test("requires review/report inputs to be bounded and well-formed", () => {
    expect(validateTaskStepOperation("review", { type: "review", prompt: "Review changed files", inputStepIds: ["inspect-1"] })).toEqual([]);
    expect(validateTaskStepOperation("report", { type: "report", prompt: "", inputStepIds: [] }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("review", { type: "review", prompt: "Review", inputStepIds: ["same", "same"] }).length).toBeGreaterThan(0);
    const sparseIds = new Array(1);
    expect(validateTaskStepOperation("review", { type: "review", prompt: "Review", inputStepIds: sparseIds }).length).toBeGreaterThan(0);
  });

  test("requires edits to carry a safe path and expected content hash", () => {
    const edit = { type: "edit", path: "src/app.ts", content: "export {};", expectedSha256: "a".repeat(64) };
    expect(validateTaskStepOperation("edit", edit)).toEqual([]);
    expect(validateTaskStepOperation("edit", { ...edit, path: "../../outside" }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("edit", { ...edit, expectedSha256: "unknown" }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("edit", { ...edit, expectedSha256: "A".repeat(64) }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("edit", { ...edit, extra: true }).length).toBeGreaterThan(0);
  });

  test("accepts argv data but rejects malformed executable and oversized argument lists", () => {
    expect(validateTaskStepOperation("command", { type: "command", executable: "bun", args: ["test", "wicked"], purpose: "Run unit tests" })).toEqual([]);
    expect(validateTaskStepOperation("command", { type: "command", executable: "C:\\Windows\\cmd.exe", args: [], purpose: "Run" }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("command", { type: "command", executable: "bun", args: Array(65).fill("x"), purpose: "Run" }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("command", { type: "command", executable: "bun", args: Array(5).fill("x".repeat(4_000)), purpose: "Run" }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("command", { type: "command", executable: "bun", args: ["bad\0arg"], purpose: "Run" }).length).toBeGreaterThan(0);
    const sparseArgs = new Array(1);
    expect(validateTaskStepOperation("command", { type: "command", executable: "bun", args: sparseArgs, purpose: "Run" }).length).toBeGreaterThan(0);
  });

  test("requires reviewed Blender PBR specs and safe execution paths", () => {
    const operation = { type: "blender-pbr", relativeSpecPath: "assets/prop.asset.json", outputDirectory: "exports", generatorScriptPath: "/app/blender_asset_generator.py", reviewed: true, approved: true };
    expect(validateTaskStepOperation("blender-pbr", operation)).toEqual([]);
    expect(validateTaskStepOperation("blender-pbr", { ...operation, relativeSpecPath: "../outside.json" }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("blender-pbr", { ...operation, generatorScriptPath: "blender_asset_generator.py" }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("blender-pbr", { ...operation, reviewed: false }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("blender-pbr", { ...operation, extra: true }).length).toBeGreaterThan(0);
  });

  test("rejects kind mismatches and unknown operation fields", () => {
    expect(validateTaskStepOperation("edit", { type: "command", executable: "bun", args: [], purpose: "Run" }).length).toBeGreaterThan(0);
    expect(validateTaskStepOperation("inspect", { type: "inspect", target: "workspace", shell: "no" }).length).toBeGreaterThan(0);
  });
});
