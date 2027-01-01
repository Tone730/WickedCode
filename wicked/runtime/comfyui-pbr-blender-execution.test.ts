import { afterEach, describe, expect, test } from "bun:test";
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createApprovedComfyUiPbrBlenderExecutionPlan } from "./comfyui-pbr-blender-execution";

const roots: string[] = [];
async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "wicked-pbr-exec-"));
  roots.push(root);
  return root;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
const generator = process.platform === "win32"
  ? "C:/app/plugins/wicked-code/dist/blender_asset_generator.py"
  : "/app/plugins/wicked-code/dist/blender_asset_generator.py";
async function fixture(root: string) {
  const directory = join(root, "assets", "steel");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "baseColor.png"), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  await writeFile(join(directory, "normal.png"), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const spec = {
    name: "Steel Prop",
    kind: "prop",
    target: "fivem",
    components: [{ type: "cube", name: "weapon_body" }],
    pbrMaterials: [{
      name: "Steel",
      objectNames: ["weapon_body"],
      textures: { baseColor: "baseColor.png", normal: "normal.png" },
      scalars: { metallic: 0.8, roughness: 0.35 },
    }],
  };
  await writeFile(join(directory, "weapon.asset.json"), JSON.stringify(spec));
  return { directory, specPath: "assets/steel/weapon.asset.json" };
}
function request(specPath: string) {
  return {
    relativeSpecPath: specPath,
    outputDirectory: "exports/steel",
    generatorScriptPath: generator,
    reviewed: true,
    approved: true,
  };
}

describe("approved ComfyUI PBR Blender execution preflight", () => {
  test("validates saved spec and referenced PBR files and returns explicit CLI plan", async () => {
    const root = await workspace();
    const { directory, specPath } = await fixture(root);
    const plan = await createApprovedComfyUiPbrBlenderExecutionPlan(request(specPath), root);
    expect(plan.status).toBe("ready-for-approval");
    expect(plan.approvalRequired).toBe(true);
    expect(plan.executable).toBe("blender");
    expect(plan.args).toContain("--background");
    expect(plan.args).toContain(resolve(directory, "weapon.asset.json"));
    expect(plan.validatedSpecPath).toBe(resolve(directory, "weapon.asset.json"));
    expect(plan.validatedTextureFiles).toEqual([
      resolve(directory, "baseColor.png"), resolve(directory, "normal.png"),
    ]);
    expect(plan.outputs).toContain(resolve(root, "exports/steel/Steel-Prop.blend"));
    expect(plan.limitations.join(" ")).toContain("does not");
  });

  test("requires separate visual review and explicit execution approval", async () => {
    const root = await workspace();
    const { specPath } = await fixture(root);
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan({ ...request(specPath), reviewed: false }, root)).rejects.toThrow(/Visually review/);
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan({ ...request(specPath), approved: false }, root)).rejects.toThrow(/explicit user approval/);
  });

  test("rejects missing, empty, and oversized PBR files", async () => {
    const root = await workspace();
    const { directory, specPath } = await fixture(root);
    await rm(join(directory, "normal.png"));
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan(request(specPath), root)).rejects.toThrow();
    await writeFile(join(directory, "normal.png"), Buffer.alloc(0));
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan(request(specPath), root)).rejects.toThrow(/regular file/);
  });

  test("rejects PBR traversal and absolute texture paths", async () => {
    const root = await workspace();
    const { directory, specPath } = await fixture(root);
    const path = join(directory, "weapon.asset.json");
    const parsed = JSON.parse(await readFile(path, "utf8"));
    parsed.pbrMaterials[0].textures.normal = "../../outside.png";
    await writeFile(path, JSON.stringify(parsed));
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan(request(specPath), root)).rejects.toThrow(/safe, relative paths/);
    parsed.pbrMaterials[0].textures.normal = process.platform === "win32" ? "C:/outside.png" : "/outside.png";
    await writeFile(path, JSON.stringify(parsed));
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan(request(specPath), root)).rejects.toThrow(/safe, relative paths/);
  });

  test("rejects a symlinked PBR image", async () => {
    const root = await workspace();
    const { directory, specPath } = await fixture(root);
    const outside = await workspace();
    const outsideImage = join(outside, "outside.png");
    await writeFile(outsideImage, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    await rm(join(directory, "normal.png"));
    await symlink(outsideImage, join(directory, "normal.png"));
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan(request(specPath), root)).rejects.toThrow(/regular file/);
  });

  test("rejects a symlinked output directory before creating a Blender plan", async () => {
    const root = await workspace();
    const { specPath } = await fixture(root);
    const outside = await workspace();
    await symlink(outside, join(root, "exports"), "dir");
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan({
      ...request(specPath), outputDirectory: "exports/steel",
    }, root)).rejects.toThrow(/cannot traverse symlinks/);
  });

  test("rejects an invalid spec and workspace escapes", async () => {
    const root = await workspace();
    await mkdir(join(root, "assets"), { recursive: true });
    await writeFile(join(root, "assets", "broken.json"), "{");
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan(request("assets/broken.json"), root)).rejects.toThrow(/valid JSON/);
    await expect(createApprovedComfyUiPbrBlenderExecutionPlan(request("../outside.json"), root)).rejects.toThrow(/safe relative workspace path/);
  });
});
