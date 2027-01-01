import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createApprovedComfyUiPbrBlenderExecutionPlan } from "../runtime/comfyui-pbr-blender-execution";
import { createOperatorTaskRunnerHost, createWorkspaceBoundOperatorTaskRunnerHost } from "./operator-task-runner-host";
import type { TaskPlan, TaskStep } from "./task-plan";

const temporaryRoots: string[] = [];
async function blenderWorkspace() {
  const root = await mkdtemp(join(tmpdir(), "wicked-operator-blender-"));
  temporaryRoots.push(root);
  await mkdir(join(root, "assets"), { recursive: true });
  await writeFile(join(root, "assets", "prop.asset.json"), JSON.stringify({
    name: "Operator Prop", kind: "prop", target: "generic", components: [{ type: "cube", name: "body" }],
  }));
  return root;
}
afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const plan: TaskPlan = {
  id: "host-composition",
  goal: "Inspect workspace",
  workspace: "/workspace",
  status: "planned",
  steps: [{
    id: "inspect",
    kind: "inspect",
    title: "Inspect workspace",
    status: "pending",
    requiresApproval: true,
    dependsOn: [],
    operation: { type: "inspect", target: "workspace" },
  }],
};

describe("Operator task runner host composition", () => {
  test("delegates approval and typed inspection to the existing IPC handlers", async () => {
    const caller = new AbortController();
    let approvalStep: TaskStep | undefined;
    let listedPath: string | undefined = "not-called";
    const host = createOperatorTaskRunnerHost({
      listWorkspaceFiles: async ({ path }) => { listedPath = path; return ["src/index.ts"]; },
      readTextFile: async () => ({ path: "x", content: "", sizeBytes: 0, sha256: "0".repeat(64) }),
      writeTextFile: async () => ({ path: "x", sizeBytes: 0, recoveryId: "r", sha256: "0".repeat(64) }),
      runCommand: async () => ({ status: "completed", reason: "ok", exitCode: 0 }),
    }, { signal: caller.signal }, async (step) => { approvalStep = step; return true; });

    expect(await host.requestApproval(plan.steps[0]!, plan, {})).toBe(true);
    expect(approvalStep?.id).toBe("inspect");
    expect(await host.executeStep(plan.steps[0]!, { workspace: plan.workspace, planId: plan.id })).toContain("src/index.ts");
    expect(listedPath).toBeUndefined();
  });

  test("passes approval cancellation through without inventing a grant", async () => {
    const caller = new AbortController();
    const task = new AbortController();
    let receivedSignal: AbortSignal | undefined;
    const host = createOperatorTaskRunnerHost({
      listWorkspaceFiles: async () => [],
      readTextFile: async () => ({}),
      writeTextFile: async () => ({}),
      runCommand: async () => ({ status: "denied", reason: "denied" }),
    }, { signal: caller.signal }, async (_step, _plan, context) => {
      receivedSignal = context.signal;
      return false;
    });
    expect(await host.requestApproval(plan.steps[0]!, plan, { signal: task.signal })).toBe(false);
    expect(receivedSignal).toBe(task.signal);
  });

  test("delegates edit and command through the existing handlers", async () => {
    const caller = new AbortController();
    const calls: string[] = [];
    const host = createOperatorTaskRunnerHost({
      listWorkspaceFiles: async () => [],
      readTextFile: async () => ({}),
      writeTextFile: async (input) => { calls.push("write:" + input.expectedSha256); return { path: input.path }; },
      runCommand: async (input) => { calls.push("command:" + input.args.join(" ")); return { status: "completed", reason: "ok", exitCode: 0 }; },
    }, { signal: caller.signal }, async () => true);

    const edit: TaskStep = {
      ...plan.steps[0]!, id: "edit", kind: "edit", operation: {
        type: "edit", path: "src/a.ts", content: "updated", expectedSha256: "a".repeat(64),
      },
    };
    const command: TaskStep = {
      ...plan.steps[0]!, id: "command", kind: "command", operation: {
        type: "command", executable: "bun", args: ["test"], purpose: "Run tests",
      },
    };
    await host.executeStep(edit, { workspace: plan.workspace, planId: plan.id });
    await host.executeStep(command, { workspace: plan.workspace, planId: plan.id });
    expect(calls).toEqual(["write:" + "a".repeat(64), "command:test"]);
  });
  test("defers edit approval to the existing native file-edit handler", async () => {
    const caller = new AbortController();
    let promptCalls = 0;
    const host = createOperatorTaskRunnerHost({
      listWorkspaceFiles: async () => [],
      readTextFile: async () => ({}),
      writeTextFile: async () => ({}),
      runCommand: async () => ({ status: "completed", reason: "ok", exitCode: 0 }),
    }, { signal: caller.signal }, async () => { promptCalls += 1; return true; });
    const edit: TaskStep = {
      ...plan.steps[0]!, id: "edit", kind: "edit", operation: {
        type: "edit", path: "src/a.ts", content: "updated", expectedSha256: "a".repeat(64),
      },
    };
    expect(await host.requestApproval(edit, plan, {})).toBe(true);
    expect(promptCalls).toBe(0);
  });

  test("defers command approval to the existing native command handler", async () => {
    const caller = new AbortController();
    let promptCalls = 0;
    const host = createOperatorTaskRunnerHost({
      listWorkspaceFiles: async () => [],
      readTextFile: async () => ({}),
      writeTextFile: async () => ({}),
      runCommand: async () => ({ status: "completed", reason: "ok", exitCode: 0 }),
    }, { signal: caller.signal }, async () => { promptCalls += 1; return true; });
    const command: TaskStep = {
      ...plan.steps[0]!, id: "command", kind: "command", operation: {
        type: "command", executable: "bun", args: ["test"], purpose: "Run tests",
      },
    };
    expect(await host.requestApproval(command, plan, {})).toBe(true);
    expect(promptCalls).toBe(0);
  });

  test("does not treat a pre-cancelled handler-owned approval as granted", async () => {
    const caller = new AbortController();
    caller.abort();
    const host = createOperatorTaskRunnerHost({
      listWorkspaceFiles: async () => [],
      readTextFile: async () => ({}),
      writeTextFile: async () => ({}),
      runCommand: async () => ({ status: "completed", reason: "ok", exitCode: 0 }),
    }, { signal: caller.signal }, async () => true);
    const edit: TaskStep = {
      ...plan.steps[0]!, id: "edit", kind: "edit", operation: {
        type: "edit", path: "src/a.ts", content: "updated", expectedSha256: "a".repeat(64),
      },
    };
    expect(await host.requestApproval(edit, plan, {})).toBe(false);
  });

  test("does not accept a late approval after task cancellation", async () => {
    const caller = new AbortController();
    const task = new AbortController();
    let resolvePrompt!: (approved: boolean) => void;
    const prompt = new Promise<boolean>((resolve) => { resolvePrompt = resolve; });
    const host = createOperatorTaskRunnerHost({
      listWorkspaceFiles: async () => [],
      readTextFile: async () => ({}),
      writeTextFile: async () => ({}),
      runCommand: async () => ({ status: "denied", reason: "denied" }),
    }, { signal: caller.signal }, async () => prompt);
    const approval = host.requestApproval(plan.steps[0]!, plan, { signal: task.signal });
    task.abort();
    expect(await approval).toBe(false);
    resolvePrompt(true);
    await Promise.resolve();
  });


  test("composes live workspace checks with the existing edit and command handlers", async () => {
    const caller = new AbortController();
    let currentWorkspace = "/workspace";
    const dispatched: string[] = [];
    let approvalCalls = 0;
    const edit: TaskStep = {
      ...plan.steps[0]!, id: "edit", kind: "edit", operation: {
        type: "edit", path: "src/a.ts", content: "new", expectedSha256: "b".repeat(64),
      },
    };
    const command: TaskStep = {
      ...plan.steps[0]!, id: "command", kind: "command", operation: {
        type: "command", executable: "bun", args: ["test"], purpose: "Run tests",
      },
    };
    const taskPlan: TaskPlan = { ...plan, workspace: "/workspace", steps: [edit, command] };
    const host = createWorkspaceBoundOperatorTaskRunnerHost({
      listWorkspaceFiles: async () => [],
      readTextFile: async () => ({}),
      writeTextFile: async (input, context) => {
        expect(context.workspaceRoot).toBe("/workspace");
        dispatched.push("edit:" + input.path);
        return { path: input.path };
      },
      runCommand: async (input, context) => {
        expect(context.workspaceRoot).toBe("/workspace");
        dispatched.push("command:" + input.executable);
        return { status: "completed", reason: "ok", exitCode: 0 };
      },
    }, { signal: caller.signal, workspaceRoot: "/workspace" }, async () => {
      approvalCalls += 1;
      return true;
    }, "/workspace", async () => currentWorkspace);

    expect(await host.requestApproval(edit, taskPlan, {})).toBe(true);
    expect(await host.executeStep(edit, { workspace: "/workspace", planId: taskPlan.id })).toContain("src/a.ts");
    expect(await host.requestApproval(command, taskPlan, {})).toBe(true);
    expect(await host.executeStep(command, { workspace: "/workspace", planId: taskPlan.id })).toContain("exitCode");
    expect(approvalCalls).toBe(0);
    expect(dispatched).toEqual(["edit:src/a.ts", "command:bun"]);

    currentWorkspace = "/other";
    await expect(host.executeStep(edit, { workspace: "/workspace", planId: taskPlan.id }))
      .rejects.toThrow("selected workspace changed");
    expect(dispatched).toHaveLength(2);
  });

  test("routes Blender PBR task steps through host approval and the existing process policy", async () => {
    const workspace = await blenderWorkspace();
    const caller = new AbortController();
    const executionPlan = await createApprovedComfyUiPbrBlenderExecutionPlan({
      relativeSpecPath: "assets/prop.asset.json",
      outputDirectory: "exports",
      generatorScriptPath: process.platform === "win32" ? "C:/app/blender_asset_generator.py" : "/app/blender_asset_generator.py",
      reviewed: true,
      approved: true,
    }, workspace);
    let taskApprovalCalls = 0;
    let commandExecutable = "";
    const host = createOperatorTaskRunnerHost({
      listWorkspaceFiles: async () => [],
      readTextFile: async () => ({}),
      writeTextFile: async () => ({}),
      runCommand: async (input, context) => {
        expect(context.workspaceRoot).toBe(workspace);
        commandExecutable = input.executable;
        expect(input.cwd).toBe(".");
        expect(input.args).toContain("--background");
        for (const output of executionPlan.outputs) {
          await mkdir(dirname(output), { recursive: true });
          await writeFile(output, "simulated Blender deliverable");
        }
        return { status: "completed", reason: "Blender completed", exitCode: 0 };
      },
    }, { signal: caller.signal, workspaceRoot: workspace }, async (step) => {
      taskApprovalCalls += 1;
      expect(step.kind).toBe("blender-pbr");
      return true;
    });
    const blenderStep: TaskStep = {
      id: "blender-pbr", kind: "blender-pbr", title: "Generate reviewed Blender asset", status: "pending",
      requiresApproval: true, dependsOn: [], operation: {
        type: "blender-pbr", relativeSpecPath: "assets/prop.asset.json", outputDirectory: "exports",
        generatorScriptPath: process.platform === "win32" ? "C:/app/blender_asset_generator.py" : "/app/blender_asset_generator.py",
        reviewed: true,
      },
    };
    expect(await host.requestApproval(blenderStep, { ...plan, workspace }, {})).toBe(true);
    blenderStep.approved = true;
    const result = await host.executeStep(blenderStep, { workspace, planId: "operator-blender" });
    expect(JSON.parse(result)).toMatchObject({ status: "completed", exitCode: 0 });
    expect(taskApprovalCalls).toBe(1);
    expect(commandExecutable).toBe("blender");
  });

  test("rejects a mismatched provider caller workspace before constructing the host", () => {
    const caller = new AbortController();
    expect(() => createWorkspaceBoundOperatorTaskRunnerHost({
      listWorkspaceFiles: async () => [],
      readTextFile: async () => ({}),
      writeTextFile: async () => ({}),
      runCommand: async () => ({ status: "completed", reason: "ok", exitCode: 0 }),
    }, { signal: caller.signal, workspaceRoot: "/other" }, async () => true,
    "/workspace", async () => "/workspace")).toThrow("does not match");
  });

});
