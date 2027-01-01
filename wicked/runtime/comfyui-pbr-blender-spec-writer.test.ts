import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ComfyUiPbrWorkspaceImportResult } from "./comfyui-pbr-workspace-import";
import { createComfyUiPbrBlenderHandoff } from "./comfyui-pbr-blender-handoff";
import { writeComfyUiPbrBlenderAssetSpec } from "./comfyui-pbr-blender-spec-writer";

const roots: string[] = [];
async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "wicked-pbr-spec-write-"));
  roots.push(root);
  return root;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
function imported(root: string, map: ComfyUiPbrWorkspaceImportResult["map"]): ComfyUiPbrWorkspaceImportResult {
  return {
    map, path: join(root, "assets", "steel", map + ".png"),
    extension: ".png", sizeBytes: 1024, status: "saved-for-review",
  };
}
function handoff(root: string) {
  return createComfyUiPbrBlenderHandoff({
    name: "Steel",
    target: "fivem",
    textureDirectory: "assets/steel",
    outputDirectory: "exports",
    importedTextures: [imported(root, "baseColor"), imported(root, "normal")],
    reviewed: true,
    approved: true,
    objectNames: ["weapon_body"],
    metallic: 0.8,
    roughness: 0.35,
  }, root);
}
function request(root: string) {
  return {
    relativeSpecPath: "assets/steel/weapon.asset.json",
    assetSpec: {
      kind: "prop",
      name: "weapon-prop",
      target: "fivem",
      components: [{ type: "cube", name: "weapon_body" }],
    },
    handoff: handoff(root),
    reviewed: true,
    approved: true,
  };
}

describe("ComfyUI PBR Blender asset spec writer", () => {
  test("requires explicit approval and visual review before writing", async () => {
    const root = await workspace();
    await expect(writeComfyUiPbrBlenderAssetSpec({ ...request(root), approved: false }, root)).rejects.toThrow(/explicit user approval/);
    await expect(writeComfyUiPbrBlenderAssetSpec({ ...request(root), reviewed: false }, root)).rejects.toThrow(/visually reviewed/);
    await expect(readFile(join(root, "assets", "steel", "weapon.asset.json"))).rejects.toThrow();
  });

  test("writes a new valid JSON spec and preserves original geometry fields", async () => {
    const root = await workspace();
    const result = await writeComfyUiPbrBlenderAssetSpec(request(root), root);
    expect(result.status).toBe("saved-for-review");
    expect(result.approvalRequiredForBlenderRun).toBe(true);
    expect(result.path).toBe(join(root, "assets", "steel", "weapon.asset.json"));
    const raw = await readFile(result.path, "utf8");
    const parsed = JSON.parse(raw);
    expect(parsed.kind).toBe("prop");
    expect(parsed.components).toEqual([{ type: "cube", name: "weapon_body" }]);
    expect(parsed.pbrMaterials).toEqual([handoff(root).generatorSpec]);
    expect(raw.endsWith("\n")).toBe(true);
    expect(result.sizeBytes).toBe(Buffer.byteLength(raw, "utf8"));
    expect(result.checks.join(" ")).toContain("separate explicit approval");
  });

  test("refuses to overwrite an existing Blender spec", async () => {
    const root = await workspace();
    const first = await writeComfyUiPbrBlenderAssetSpec(request(root), root);
    await expect(writeComfyUiPbrBlenderAssetSpec(request(root), root)).rejects.toThrow(/refusing to overwrite/);
    expect(await readFile(first.path, "utf8")).toContain('"weapon-prop"');
  });

  test("rejects traversal and unsafe Windows path segments", async () => {
    const root = await workspace();
    await expect(writeComfyUiPbrBlenderAssetSpec({ ...request(root), relativeSpecPath: "../outside.json" }, root)).rejects.toThrow(/unsafe path segment/);
    await expect(writeComfyUiPbrBlenderAssetSpec({ ...request(root), relativeSpecPath: "assets/CON/spec.json" }, root)).rejects.toThrow(/unsafe path segment/);
    await expect(writeComfyUiPbrBlenderAssetSpec({ ...request(root), relativeSpecPath: "C:/outside.json" }, root)).rejects.toThrow(/safe relative workspace path/);
  });

  test("rejects symlinked destination directories", async () => {
    const root = await workspace();
    const outside = await workspace();
    await symlink(outside, join(root, "escape"), "dir");
    await expect(writeComfyUiPbrBlenderAssetSpec({
      ...request(root), relativeSpecPath: "escape/weapon.asset.json",
    }, root)).rejects.toThrow(/symlinks/);
  });

  test("requires the spec to live beside its relative-path PBR textures", async () => {
    const root = await workspace();
    await expect(writeComfyUiPbrBlenderAssetSpec({
      ...request(root), relativeSpecPath: "assets/weapon.asset.json",
    }, root)).rejects.toThrow(/same directory as its referenced PBR textures/);
  });

  test("requires an absolute workspace root", async () => {
    const root = await workspace();
    await expect(writeComfyUiPbrBlenderAssetSpec(request(root), "relative-root")).rejects.toThrow(/absolute path/);
  });
});
