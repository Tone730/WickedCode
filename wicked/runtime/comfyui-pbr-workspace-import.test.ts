import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ComfyUiOutputAsset } from "./comfyui-jobs";
import { importComfyUiPbrImageToWorkspace } from "./comfyui-pbr-workspace-import";

const roots: string[] = [];
async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "wicked-pbr-import-"));
  roots.push(root);
  return root;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
const asset: ComfyUiOutputAsset = {
  filename: "generated.png", subfolder: "Wicked/steel", type: "output",
  mediaKind: "image", viewPath: "/view?filename=generated.png&subfolder=Wicked%2Fsteel&type=output",
};
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function client(bytes = png) {
  let calls = 0;
  return {
    get calls() { return calls; },
    downloadImageOutput: async () => {
      calls += 1;
      return { filename: "generated.png", subfolder: "Wicked/steel", contentType: "image/png", bytes };
    },
  };
}

describe("ComfyUI PBR workspace import", () => {
  test("requires approval before downloading or writing", async () => {
    const root = await workspace();
    const api = client();
    await expect(importComfyUiPbrImageToWorkspace(api, asset, "baseColor", root, "assets/steel", false)).rejects.toThrow(/explicit user approval/);
    expect(api.calls).toBe(0);
  });

  test("saves a signature-checked image under the workspace with a map-specific name", async () => {
    const root = await workspace();
    const api = client();
    const result = await importComfyUiPbrImageToWorkspace(api, asset, "baseColor", root, "assets/steel", true);
    expect(result).toMatchObject({ map: "baseColor", extension: ".png", sizeBytes: 8, status: "saved-for-review" });
    expect(result.path).toBe(join(root, "assets/steel/baseColor.png"));
    expect([...await readFile(result.path)]).toEqual([...png]);
  });

  test("refuses to overwrite an existing map", async () => {
    const root = await workspace();
    const api = client();
    await importComfyUiPbrImageToWorkspace(api, asset, "normal", root, "assets/steel", true);
    await expect(importComfyUiPbrImageToWorkspace(api, asset, "normal", root, "assets/steel", true)).rejects.toThrow(/refusing to overwrite/);
    expect(await readdir(join(root, "assets/steel"))).toEqual(["normal.png"]);
  });

  test("rejects mismatched image signatures without creating a file", async () => {
    const root = await workspace();
    const api = client(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
    await expect(importComfyUiPbrImageToWorkspace(api, asset, "roughness", root, "assets/steel", true)).rejects.toThrow(/signature does not match/);
    await expect(readdir(join(root, "assets/steel"))).rejects.toThrow();
  });

  test("rejects traversal and symlink destinations outside the workspace before download", async () => {
    const root = await workspace();
    const outside = await workspace();
    const api = client();
    await expect(importComfyUiPbrImageToWorkspace(api, asset, "baseColor", root, "../outside", true)).rejects.toThrow(/unsafe path segment/);
    await symlink(outside, join(root, "escape"), "dir");
    await expect(importComfyUiPbrImageToWorkspace(api, asset, "baseColor", root, "escape/textures", true)).rejects.toThrow(/symlinks/);
    expect(api.calls).toBe(0);
    await expect(readdir(outside)).rejects.toThrow();
  });

  test("rejects non-output and non-image assets", async () => {
    const root = await workspace();
    const api = client();
    await expect(importComfyUiPbrImageToWorkspace(api, { ...asset, type: "input" }, "baseColor", root, "assets/steel", true)).rejects.toThrow(/output image/);
    await expect(importComfyUiPbrImageToWorkspace(api, { ...asset, mediaKind: "video" }, "baseColor", root, "assets/steel", true)).rejects.toThrow(/output image/);
    expect(api.calls).toBe(0);
  });
});
