import { describe, expect, test } from "bun:test";
import { dispatchApprovedComfyUiPbrBlenderExecution } from "./comfyui-pbr-blender-dispatch";

const baseRequest = {
  relativeSpecPath: "assets/prop.asset.json",
  outputDirectory: "exports",
  generatorScriptPath: process.platform === "win32" ? "C:/app/blender_asset_generator.py" : "/app/blender_asset_generator.py",
  reviewed: true,
  approved: true,
};

describe("approved Blender process dispatch", () => {
  test("shows exact argv and outputs, then dispatches without a shell only after approval", async () => {
    const calls: unknown[] = [];
    const result = await dispatchApprovedComfyUiPbrBlenderExecution({
      request: baseRequest,
      workspaceRoot: "/workspace",
      confirmExecution: async (prompt) => {
        calls.push(["confirm", prompt]);
        expect(prompt.executable).toBe("blender");
        expect(prompt.args).toContain("--background");
        expect(prompt.outputs.length).toBeGreaterThan(0);
        return true;
      },
      runProcess: async (executable, args, options) => {
        calls.push(["run", executable, args, options]);
        return { exitCode: 0, signalCode: null };
      },
    });
    expect(result.status).toBe("completed");
    expect(calls.map((call) => (call as unknown[])[0])).toEqual(["confirm", "run"]);
    expect((calls[1] as unknown[])[3]).toMatchObject({ cwd: "/workspace", shell: false });
  });

  test("does not start Blender when the user declines", async () => {
    let started = false;
    const result = await dispatchApprovedComfyUiPbrBlenderExecution({
      request: baseRequest,
      workspaceRoot: "/workspace",
      confirmExecution: async () => false,
      runProcess: async () => {
        started = true;
        return { exitCode: 0, signalCode: null };
      },
    });
    expect(result.status).toBe("cancelled");
    expect(started).toBe(false);
  });

  test("does not start Blender when cancelled before dispatch", async () => {
    const controller = new AbortController();
    controller.abort();
    let prompted = false;
    const result = await dispatchApprovedComfyUiPbrBlenderExecution({
      request: baseRequest,
      workspaceRoot: "/workspace",
      signal: controller.signal,
      confirmExecution: async () => {
        prompted = true;
        return true;
      },
      runProcess: async () => ({ exitCode: 0, signalCode: null }),
    });
    expect(result.status).toBe("cancelled");
    expect(prompted).toBe(false);
  });

  test("reports nonzero Blender exit rather than claiming completion", async () => {
    await expect(dispatchApprovedComfyUiPbrBlenderExecution({
      request: baseRequest,
      workspaceRoot: "/workspace",
      confirmExecution: async () => true,
      runProcess: async () => ({ exitCode: 2, signalCode: null }),
    })).rejects.toThrow(/did not complete successfully/);
  });
});
