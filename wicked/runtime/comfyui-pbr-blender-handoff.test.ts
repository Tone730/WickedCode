import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ComfyUiPbrWorkspaceImportResult } from "./comfyui-pbr-workspace-import";
import { createComfyUiPbrBlenderHandoff } from "./comfyui-pbr-blender-handoff";

const roots: string[] = [];
async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "wicked-pbr-handoff-"));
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
function request(root: string) {
  return {
    name: "Steel",
    target: "fivem" as const,
    textureDirectory: "assets/steel",
    outputDirectory: "exports",
    importedTextures: [imported(root, "baseColor"), imported(root, "normal"), imported(root, "roughness")],
    reviewed: true,
    approved: true,
    objectNames: ["weapon_body", "weapon_slide"],
    metallic: 0.8,
    roughness: 0.35,
  };
}

describe("ComfyUI PBR to Blender handoff", () => {
  test("requires explicit approval and visual review", async () => {
    const root = await workspace();
    await expect(createComfyUiPbrBlenderHandoff({ ...request(root), approved: false }, root)).toThrow(/explicit approval/);
    await expect(createComfyUiPbrBlenderHandoff({ ...request(root), reviewed: false }, root)).toThrow(/visually reviewed/);
  });

  test("builds a Blender material plan and relative generator spec from imported maps", async () => {
    const root = await workspace();
    const handoff = createComfyUiPbrBlenderHandoff(request(root), root);
    expect(handoff.status).toBe("ready-for-review");
    expect(handoff.approvalRequired).toBe(true);
    expect(handoff.plan.target).toBe("fivem");
    expect(handoff.plan.objectNames).toEqual(["weapon_body", "weapon_slide"]);
    expect(handoff.plan.textureInputs).toEqual([
      { map: "baseColor", path: join(root, "assets/steel/baseColor.png"), colorSpace: "sRGB" },
      { map: "normal", path: join(root, "assets/steel/normal.png"), colorSpace: "Non-Color" },
      { map: "roughness", path: join(root, "assets/steel/roughness.png"), colorSpace: "Non-Color" },
    ]);
    expect(handoff.generatorSpec).toEqual({
      name: "Steel",
      objectNames: ["weapon_body", "weapon_slide"],
      textures: { baseColor: "baseColor.png", normal: "normal.png", roughness: "roughness.png" },
      scalars: { baseColor: [0.8, 0.8, 0.8, 1], metallic: 0.8, roughness: 0.35 },
    });
    expect(handoff.checks.some((item) => item.includes("separate explicit approval"))).toBe(true);
  });

  test("rejects duplicate map assignments", async () => {
    const root = await workspace();
    const input = request(root);
    input.importedTextures = [imported(root, "normal"), imported(root, "normal")];
    expect(() => createComfyUiPbrBlenderHandoff(input, root)).toThrow(/only once/);
  });

  test("rejects imported files outside the selected texture directory or workspace", async () => {
    const root = await workspace();
    const outsideTexture = request(root);
    outsideTexture.importedTextures = [{ ...imported(root, "baseColor"), path: join(root, "other", "baseColor.png") }];
    expect(() => createComfyUiPbrBlenderHandoff(outsideTexture, root)).toThrow(/inside the selected texture directory/);
    const outsideWorkspace = request(root);
    outsideWorkspace.importedTextures = [{ ...imported(root, "baseColor"), path: join(tmpdir(), "foreign.png") }];
    expect(() => createComfyUiPbrBlenderHandoff(outsideWorkspace, root)).toThrow(/inside the selected texture directory/);
  });

  test("rejects unsafe texture directory segments before preparing a handoff", async () => {
    const root = await workspace();
    expect(() => createComfyUiPbrBlenderHandoff({ ...request(root), textureDirectory: "../outside" }, root)).toThrow(/safe relative workspace path/);
    expect(() => createComfyUiPbrBlenderHandoff({ ...request(root), textureDirectory: "assets/../outside" }, root)).toThrow(/safe relative workspace path/);
    expect(() => createComfyUiPbrBlenderHandoff({ ...request(root), textureDirectory: join(root, "absolute") }, root)).toThrow(/safe relative workspace path/);
  });

  test("rejects imported results that are not saved-for-review", async () => {
    const root = await workspace();
    const input = request(root);
    input.importedTextures = [{ ...imported(root, "baseColor"), status: "failed" as "saved-for-review" }];
    expect(() => createComfyUiPbrBlenderHandoff(input, root)).toThrow(/successfully saved/);
  });
});
