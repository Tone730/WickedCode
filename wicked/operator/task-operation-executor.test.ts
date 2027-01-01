import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createApprovedComfyUiPbrBlenderExecutionPlan } from "../runtime/comfyui-pbr-blender-execution";
import { createTaskOperationExecutor, type TaskOperationHost } from "./task-operation-executor";
import type { TaskStep } from "./task-plan";

function step(operation: NonNullable<TaskStep["operation"]>, kind = operation.type): TaskStep {
  return { id: "step-1", kind: kind as TaskStep["kind"], title: "Test", status: "pending", requiresApproval: false, dependsOn: [], operation };
}

function fakeHost(overrides: Partial<TaskOperationHost> = {}): TaskOperationHost {
  return {
    listWorkspaceFiles: async (path) => ({ path }),
    readTextFile: async (path) => ({ path, content: "text" }),
    writeTextFile: async (input) => ({ ...input, recoveryId: "recovery" }),
    runCommand: async () => ({ status: "completed", reason: "ok", exitCode: 0, stdout: "built" }),
    ...overrides,
  };
}

const temporaryRoots: string[] = [];
async function blenderWorkspace() {
  const root = await mkdtemp(join(tmpdir(), "wicked-task-blender-"));
  temporaryRoots.push(root);
  await mkdir(join(root, "assets"), { recursive: true });
  await writeFile(join(root, "assets", "prop.asset.json"), JSON.stringify({
    name: "Task Prop", kind: "prop", target: "generic", components: [{ type: "cube", name: "body" }],
  }));
  return root;
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("typed task operation executor", () => {
  test("routes workspace, list and text inspection to existing host methods", async () => {
    const calls: string[] = [];
    const executor = createTaskOperationExecutor(fakeHost({
      listWorkspaceFiles: async (path) => { calls.push("list:" + String(path)); return []; },
      readTextFile: async (path) => { calls.push("read:" + path); return "file"; },
    }));
    await executor(step({ type: "inspect", target: "workspace" }), { workspace: "/project" });
    await executor(step({ type: "inspect", target: "file-list", path: "src" }), { workspace: "/project" });
    await executor(step({ type: "inspect", target: "text-file", path: "src/app.ts" }), { workspace: "/project" });
    expect(calls).toEqual(["list:undefined", "list:src", "read:src/app.ts"]);
  });

  test("passes edit hash precondition unchanged to the host write boundary", async () => {
    let received: unknown;
    const executor = createTaskOperationExecutor(fakeHost({ writeTextFile: async (input) => { received = input; return "saved"; } }));
    const operation = { type: "edit" as const, path: "src/app.ts", content: "new", expectedSha256: "a".repeat(64) };
    await executor(step(operation), { workspace: "/project" });
    expect(received).toEqual({ path: "src/app.ts", content: "new", expectedSha256: "a".repeat(64) });
  });

  test("uses argv command boundary and rejects nonzero or denied command results", async () => {
    let received: unknown;
    const executor = createTaskOperationExecutor(fakeHost({ runCommand: async (input) => {
      received = input;
      return { status: "completed", reason: "ok", exitCode: 0, stdout: "built" };
    } }));
    await executor(step({ type: "command", executable: "bun", args: ["run", "build"], purpose: "Build" }), { workspace: "/project" });
    expect(received).toEqual({ executable: "bun", args: ["run", "build"], cwd: ".", purpose: "Build" });
    const denied = createTaskOperationExecutor(fakeHost({ runCommand: async () => ({ status: "denied", reason: "blocked" }) }));
    await expect(denied(step({ type: "command", executable: "bun", args: [], purpose: "Build" }), { workspace: "/project" })).rejects.toThrow("blocked");
  });

  test("dispatches reviewed Blender PBR tasks through the existing host command boundary", async () => {
    const workspace = await blenderWorkspace();
    const executionPlan = await createApprovedComfyUiPbrBlenderExecutionPlan({
      relativeSpecPath: "assets/prop.asset.json",
      outputDirectory: "exports",
      generatorScriptPath: process.platform === "win32" ? "C:/app/blender_asset_generator.py" : "/app/blender_asset_generator.py",
      reviewed: true,
      approved: true,
    }, workspace);
    let command: { executable: string; args: string[]; cwd: string; purpose: string } | undefined;
    const executor = createTaskOperationExecutor(fakeHost({ runCommand: async (input) => {
      command = input;
      for (const output of executionPlan.outputs) {
        await mkdir(dirname(output), { recursive: true });
        await writeFile(output, "simulated Blender deliverable");
      }
      return { status: "completed", reason: "Blender completed", exitCode: 0 };
    } }));
    const operation = {
      type: "blender-pbr" as const,
      relativeSpecPath: "assets/prop.asset.json",
      outputDirectory: "exports",
      generatorScriptPath: process.platform === "win32" ? "C:/app/blender_asset_generator.py" : "/app/blender_asset_generator.py",
      reviewed: true as const,
    };
    const result = await executor({ ...step(operation, "blender-pbr"), requiresApproval: true, approved: true }, { workspace });
    expect(JSON.parse(result)).toMatchObject({ status: "completed", exitCode: 0 });
    expect(command?.executable).toBe("blender");
    expect(command?.args).toContain("--background");
    expect(command?.cwd).toBe(".");
    expect(command?.purpose).toContain("Expected outputs:");
  });

  test("does not preflight or launch Blender before task-level approval", async () => {
    const workspace = await blenderWorkspace();
    let commandCalls = 0;
    const executor = createTaskOperationExecutor(fakeHost({ runCommand: async () => {
      commandCalls += 1;
      return { status: "completed", reason: "ok", exitCode: 0 };
    } }));
    const operation = {
      type: "blender-pbr" as const,
      relativeSpecPath: "assets/prop.asset.json",
      outputDirectory: "exports",
      generatorScriptPath: process.platform === "win32" ? "C:/app/blender_asset_generator.py" : "/app/blender_asset_generator.py",
      reviewed: true as const,
    };
    await expect(executor({ ...step(operation, "blender-pbr"), requiresApproval: true, approved: false }, { workspace }))
      .rejects.toThrow("Launching Blender requires explicit user approval");
    expect(commandCalls).toBe(0);
  });

  test("pauses Blender tasks when the native host approval is declined", async () => {
    const workspace = await blenderWorkspace();
    const executor = createTaskOperationExecutor(fakeHost({ runCommand: async () => ({ status: "approval-required", reason: "Approve Blender launch" }) }));
    const operation = {
      type: "blender-pbr" as const,
      relativeSpecPath: "assets/prop.asset.json",
      outputDirectory: "exports",
      generatorScriptPath: process.platform === "win32" ? "C:/app/blender_asset_generator.py" : "/app/blender_asset_generator.py",
      reviewed: true as const,
    };
    await expect(executor({ ...step(operation, "blender-pbr"), requiresApproval: true, approved: true }, { workspace })).rejects.toThrow("Approve Blender launch");
  });

  test("does not return inspection results when cancellation arrives during the host read", async () => {
    const controller = new AbortController();
    const executor = createTaskOperationExecutor(fakeHost({
      listWorkspaceFiles: async () => {
        controller.abort();
        return ["src"];
      },
    }));
    await expect(executor(step({ type: "inspect", target: "workspace" }), {
      workspace: "/project",
      signal: controller.signal,
    })).rejects.toThrow("cancelled");
  });

  test("does not accept a command result after cancellation", async () => {
    const controller = new AbortController();
    const executor = createTaskOperationExecutor(fakeHost({
      runCommand: async () => {
        controller.abort();
        return { status: "completed", reason: "finished", exitCode: 0 };
      },
    }));
    await expect(executor(step({
      type: "command", executable: "bun", args: ["run", "build"], purpose: "Build",
    }), { workspace: "/project", signal: controller.signal })).rejects.toThrow("cancelled");
  });

  test("serializes an undefined host result without returning an undefined task result", async () => {
    const executor = createTaskOperationExecutor(fakeHost({
      listWorkspaceFiles: async () => undefined,
    }));
    await expect(executor(step({ type: "inspect", target: "workspace" }), {
      workspace: "/project",
    })).resolves.toBe("undefined");
  });

  test("refuses review/report without calling the host", async () => {
    const executor = createTaskOperationExecutor(fakeHost());
    await expect(executor(step({ type: "report", prompt: "Summarize", inputStepIds: [] }), { workspace: "/project" })).rejects.toThrow("not connected");
  });

  test("checks cancellation before dispatch and rejects malformed operations", async () => {
    const controller = new AbortController();
    controller.abort();
    const executor = createTaskOperationExecutor(fakeHost());
    await expect(executor(step({ type: "inspect", target: "workspace" }), { workspace: "/project", signal: controller.signal })).rejects.toThrow("cancelled");
    await expect(executor(step({ type: "inspect", target: "text-file", path: "../secret" }), { workspace: "/project" })).rejects.toThrow("safe workspace-relative");
  });
});
