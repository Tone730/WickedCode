import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dispatchApprovedComfyUiPbrBlenderExecution, dispatchApprovedComfyUiPbrBlenderThroughOperatorHost } from "./comfyui-pbr-blender-dispatch";

const roots: string[] = [];
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "wicked-blender-dispatch-"));
  roots.push(root);
  await mkdir(join(root, "assets"), { recursive: true });
  await writeFile(join(root, "assets", "prop.asset.json"), JSON.stringify({
    name: "Dispatch Prop", kind: "prop", target: "generic",
    components: [{ type: "cube", name: "body" }],
  }));
  return root;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function writeRequiredOutputs(root: string) {
  const output = join(root, "exports");
  await mkdir(output, { recursive: true });
  for (const suffix of [".blend", "-preview.png", "-turntable-01.png", "-turntable-02.png", "-turntable-03.png", "-turntable-04.png", "-manifest.json"]) {
    await writeFile(join(output, "Dispatch-Prop" + suffix), "verified");
  }
}
function request() {
  return {
    relativeSpecPath: "assets/prop.asset.json",
    outputDirectory: "exports",
    generatorScriptPath: process.platform === "win32" ? "C:/app/blender_asset_generator.py" : "/app/blender_asset_generator.py",
    reviewed: true,
    approved: true,
  };
}

describe("approved Blender process dispatch", () => {
  test("shows exact argv and outputs, then dispatches without a shell only after approval", async () => {
    const root = await fixture();
    const calls: unknown[] = [];
    const result = await dispatchApprovedComfyUiPbrBlenderExecution({
      request: request(),
      workspaceRoot: root,
      confirmExecution: async (prompt) => {
        calls.push(["confirm", prompt]);
        expect(prompt.executable).toBe("blender");
        expect(prompt.args).toContain("--background");
        expect(prompt.outputs.length).toBeGreaterThan(0);
        return true;
      },
      runProcess: async (executable, args, options) => {
        calls.push(["run", executable, args, options]);
        await writeRequiredOutputs(root);
        return { exitCode: 0, signalCode: null };
      },
    });
    expect(result.status).toBe("completed");
    expect(calls.map((call) => (call as unknown[])[0])).toEqual(["confirm", "run"]);
    expect((calls[1] as unknown[])[3]).toMatchObject({ cwd: root, shell: false });
  });

  test("does not report success when Blender exits zero but core outputs are missing", async () => {
    const root = await fixture();
    await expect(dispatchApprovedComfyUiPbrBlenderExecution({
      request: request(),
      workspaceRoot: root,
      confirmExecution: async () => true,
      runProcess: async () => ({ exitCode: 0, signalCode: null }),
    })).rejects.toThrow("required output is missing");
  });

  test("does not start Blender when the user declines", async () => {
    const root = await fixture();
    let started = false;
    const result = await dispatchApprovedComfyUiPbrBlenderExecution({
      request: request(),
      workspaceRoot: root,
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
    const root = await fixture();
    const controller = new AbortController();
    controller.abort();
    let prompted = false;
    const result = await dispatchApprovedComfyUiPbrBlenderExecution({
      request: request(),
      workspaceRoot: root,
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
    const root = await fixture();
    await expect(dispatchApprovedComfyUiPbrBlenderExecution({
      request: request(),
      workspaceRoot: root,
      confirmExecution: async () => true,
      runProcess: async () => ({ exitCode: 2, signalCode: null }),
    })).rejects.toThrow(/did not complete successfully/);
  });
});


describe("Blender dispatch through the existing Operator host", () => {
  test("routes the exact plan through the host command approval boundary", async () => {
    const root = await fixture();
    let command: { executable: string; args: string[]; cwd: string; purpose: string } | undefined;
    const result = await dispatchApprovedComfyUiPbrBlenderThroughOperatorHost(
      request(),
      root,
      {
        runCommand: async (input) => {
          command = input;
          await writeRequiredOutputs(root);
          return { status: "completed", reason: "Blender completed", exitCode: 0, stdout: "", stderr: "" };
        },
      },
    );
    expect(result.status).toBe("completed");
    expect(command?.executable).toBe("blender");
    expect(command?.args).toContain("--background");
    expect(command?.cwd).toBe(".");
    expect(command?.purpose).toContain("Expected outputs:");
  });

  test("does not report host completion when core Blender outputs are missing", async () => {
    const root = await fixture();
    await expect(dispatchApprovedComfyUiPbrBlenderThroughOperatorHost(
      request(),
      root,
      { runCommand: async () => ({ status: "completed", reason: "Blender completed", exitCode: 0 }) },
    )).rejects.toThrow("required output is missing");
  });

  test("does not treat the host's declined approval as success", async () => {
    const root = await fixture();
    let invoked = false;
    const result = await dispatchApprovedComfyUiPbrBlenderThroughOperatorHost(
      request(),
      root,
      {
        runCommand: async () => {
          invoked = true;
          return { status: "approval-required", reason: "User declined Blender execution" };
        },
      },
    );
    expect(invoked).toBe(true);
    expect(result.status).toBe("cancelled");
    if (result.status === "cancelled") expect(result.reason).toContain("declined");
  });

  test("propagates cancellation to the existing Operator host", async () => {
    const root = await fixture();
    const controller = new AbortController();
    let receivedSignal: AbortSignal | undefined;
    const result = await dispatchApprovedComfyUiPbrBlenderThroughOperatorHost(
      request(),
      root,
      {
        runCommand: async (_input, signal) => {
          receivedSignal = signal;
          return { status: "cancelled", reason: "Task cancelled", exitCode: -1 };
        },
      },
      controller.signal,
    );
    expect(result.status).toBe("cancelled");
    expect(receivedSignal).toBe(controller.signal);
  });

  test("rejects nonzero host process results", async () => {
    const root = await fixture();
    await expect(dispatchApprovedComfyUiPbrBlenderThroughOperatorHost(
      request(),
      root,
      {
        runCommand: async () => ({ status: "failed", reason: "Blender exited with code 3", exitCode: 3 }),
      },
    )).rejects.toThrow("Blender exited with code 3");
  });
});
