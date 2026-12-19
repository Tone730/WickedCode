import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportTaskTemplate } from "./task-template";
import { deleteTaskTemplate, listTaskTemplates, readTaskTemplate, saveTaskTemplate } from "./task-template-library";
import type { TaskPlan } from "./task-plan";

const plan: TaskPlan = {
  id: "not-persisted", goal: "Inspect and verify a project.", workspace: "/private/workspace", status: "completed",
  steps: [{ id: "inspect", kind: "inspect", title: "Inspect repository", status: "completed", requiresApproval: false, dependsOn: [], result: "private output" }],
};
const serialized = exportTaskTemplate(plan, { name: "Repository review", description: "Inspect, then report." });
const directories: string[] = [];
async function tempDirectory() {
  const path = await mkdtemp(join(tmpdir(), "wicked-template-library-"));
  directories.push(path);
  return path;
}
afterEach(async () => { await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });

describe("local task template library", () => {
  test("saves, lists, and reads validated portable templates without leaking workspace or results", async () => {
    const root = await tempDirectory();
    const saved = await saveTaskTemplate(root, "repo-review", serialized);
    expect(saved).toMatchObject({ id: "repo-review", name: "Repository review", stepCount: 1 });
    expect(await listTaskTemplates(root)).toHaveLength(1);
    const loaded = await readTaskTemplate(root, "repo-review");
    expect(loaded.goal).toBe(plan.goal);
    const disk = await readFile(join(root, "repo-review.json"), "utf8");
    expect(disk).not.toContain("/private/workspace");
    expect(disk).not.toContain("private output");
  });

  test("rejects duplicate IDs unless replacement is explicitly requested", async () => {
    const root = await tempDirectory();
    await saveTaskTemplate(root, "repo-review", serialized);
    await expect(saveTaskTemplate(root, "repo-review", serialized)).rejects.toThrow("already exists");
    await expect(saveTaskTemplate(root, "repo-review", serialized, true)).resolves.toMatchObject({ id: "repo-review" });
  });

  test("rejects traversal IDs, malformed documents, and oversized content", async () => {
    const root = await tempDirectory();
    await expect(saveTaskTemplate(root, "../escape", serialized)).rejects.toThrow("ID is invalid");
    await expect(saveTaskTemplate(root, "bad", "{")).rejects.toThrow("malformed");
    await expect(saveTaskTemplate(root, "large", "x".repeat(300_000))).rejects.toThrow("256 KiB");
  });

  test("refuses a symbolic-link library root and symbolic-link entries", async () => {
    const root = await tempDirectory();
    const real = join(root, "real");
    const alias = join(root, "alias");
    await mkdir(real);
    await symlink(real, alias, "dir");
    await expect(listTaskTemplates(alias)).rejects.toThrow("symbolic link");
    await symlink(join(real, "missing.json"), join(real, "linked.json"), "file");
    await expect(listTaskTemplates(real)).rejects.toThrow("regular file");
  });

  test("deletes only an existing regular entry", async () => {
    const root = await tempDirectory();
    await saveTaskTemplate(root, "repo-review", serialized);
    expect(await deleteTaskTemplate(root, "repo-review")).toBe(true);
    expect(await deleteTaskTemplate(root, "repo-review")).toBe(false);
    expect(await listTaskTemplates(root)).toEqual([]);
  });

  test("caps the number of library entries", async () => {
    const root = await tempDirectory();
    for (let index = 0; index < 201; index++) await writeFile(join(root, "entry-" + index + ".json"), serialized);
    await expect(listTaskTemplates(root)).rejects.toThrow("200-item limit");
  });
});
