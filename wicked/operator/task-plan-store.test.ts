import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deleteTaskPlan, listTaskPlans, readTaskPlan, saveTaskPlan } from "./task-plan-store";
import type { TaskPlan } from "./task-plan";

let root = "";
afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); root = ""; });
async function setup() { root = await mkdtemp(join(tmpdir(), "wicked-task-plans-")); return join(root, "plans"); }
function sample(): TaskPlan {
  return { id: "plan-1", goal: "Run safe workflow", workspace: "/workspace", status: "running", steps: [
    { id: "scan", kind: "inspect", title: "Inspect", status: "completed", requiresApproval: false, dependsOn: [], result: "found files" },
    { id: "change", kind: "edit", title: "Edit", status: "running", requiresApproval: true, dependsOn: ["scan"], approved: true },
    { id: "build", kind: "command", title: "Build", status: "waiting-approval", requiresApproval: true, dependsOn: ["change"], approved: true },
  ] };
}
describe("persistent task plan store", () => {
  test("saves, lists, and reads plans while retaining completed work", async () => {
    const dir = await setup();
    const saved = await saveTaskPlan(dir, sample());
    expect(saved.completedSteps).toBe(1);
    const list = await listTaskPlans(dir);
    expect(list).toHaveLength(1);
    const plan = await readTaskPlan(dir, "plan-1");
    expect(plan.status).toBe("paused");
    expect(plan.steps[0]?.result).toBe("found files");
    expect(plan.steps[1]?.status).toBe("pending");
    expect(plan.steps[2]?.status).toBe("pending");
    expect(plan.steps[1]?.approved).toBe(false);
    expect(plan.steps[2]?.approved).toBe(false);
  });
  test("persists Blender task operations and clears their approvals after restart", async () => {
    const dir = await setup();
    const plan: TaskPlan = {
      id: "blender-plan", goal: "Generate a game prop", workspace: "/workspace", status: "planned",
      steps: [{
        id: "generate", kind: "blender-pbr", title: "Generate Blender asset", status: "pending",
        requiresApproval: true, dependsOn: [], approved: true,
        operation: {
          type: "blender-pbr", relativeSpecPath: "assets/prop.json", outputDirectory: "exports",
          generatorScriptPath: "/app/blender_asset_generator.py", reviewed: true,
        },
      }],
    };
    await saveTaskPlan(dir, plan);
    const recovered = await readTaskPlan(dir, "blender-plan");
    expect(recovered.steps[0]?.kind).toBe("blender-pbr");
    expect(recovered.steps[0]?.operation?.type).toBe("blender-pbr");
    expect(recovered.steps[0]?.approved).toBe(false);
  });
  test("rejects traversal IDs and invalid plans", async () => {
    const dir = await setup();
    await expect(readTaskPlan(dir, "../escape")).rejects.toThrow("ID is invalid");
    const plan = sample(); plan.steps[0]!.dependsOn = ["missing"];
    await expect(saveTaskPlan(dir, plan)).rejects.toThrow("invalid task plan");
  });
  test("rejects symlinked plan files", async () => {
    const dir = await setup(); await mkdir(dir, { recursive: true });
    await writeFile(join(root, "outside.json"), JSON.stringify(sample()));
    await symlink(join(root, "outside.json"), join(dir, "plan-1.json"));
    await expect(readTaskPlan(dir, "plan-1")).rejects.toThrow("regular file");
  });
  test("rejects malformed JSON and invalid stored step shapes", async () => {
    const dir = await setup(); await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "broken.json"), "{not json");
    await expect(readTaskPlan(dir, "broken")).rejects.toThrow("malformed JSON");
    const malformed = sample() as unknown as Record<string, unknown>;
    malformed.steps = [{ id: "bad", kind: "command", title: "Bad", status: "pending", requiresApproval: true, dependsOn: "not-an-array" }];
    await writeFile(join(dir, "malformed.json"), JSON.stringify(malformed));
    await expect(readTaskPlan(dir, "malformed")).rejects.toThrow("invalid step shape");
  });
  test("rejects a stored plan whose ID does not match its filename", async () => {
    const dir = await setup();
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "requested-plan.json"), JSON.stringify({ ...sample(), id: "different-plan" }));
    await expect(readTaskPlan(dir, "requested-plan")).rejects.toThrow("ID does not match its filename");
    await expect(listTaskPlans(dir)).rejects.toThrow("ID does not match its filename");
  });
  test("deletes only existing plans", async () => {
    const dir = await setup();
    await saveTaskPlan(dir, sample());
    expect(await deleteTaskPlan(dir, "plan-1")).toBe(true);
    expect(await deleteTaskPlan(dir, "plan-1")).toBe(false);
  });
});
