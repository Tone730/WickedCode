import { lstat, mkdir, open, realpath, unlink } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import {
  mergeComfyUiPbrMaterialIntoAssetSpec,
  type ComfyUiPbrBlenderHandoff,
} from "./comfyui-pbr-blender-handoff";

export interface ComfyUiPbrBlenderSpecWriteRequest {
  /** A workspace-relative destination for a new, reviewable Blender JSON spec. */
  relativeSpecPath: string;
  /** Existing geometry and scene settings to preserve in the generated spec. */
  assetSpec: Record<string, unknown>;
  handoff: ComfyUiPbrBlenderHandoff;
  /** Confirms the imported maps and their mesh assignments were visually reviewed. */
  reviewed: boolean;
  /** Confirms creation of this new workspace spec file. */
  approved: boolean;
}
export interface ComfyUiPbrBlenderSpecWriteResult {
  status: "saved-for-review";
  path: string;
  sizeBytes: number;
  approvalRequiredForBlenderRun: true;
  checks: string[];
}
function inside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel !== "" && rel !== "." && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

/**
 * Persists a reviewed ComfyUI PBR handoff as a new Blender asset spec.
 * It never overwrites an existing file and never launches Blender.
 */
export async function writeComfyUiPbrBlenderAssetSpec(
  request: ComfyUiPbrBlenderSpecWriteRequest,
  workspaceRoot: string,
): Promise<ComfyUiPbrBlenderSpecWriteResult> {
  if (!request || typeof request !== "object") throw new Error("A Blender asset spec write request is required.");
  if (request.approved !== true) throw new Error("Writing the Blender asset spec requires explicit user approval.");
  if (request.reviewed !== true) throw new Error("Visually review the imported PBR maps and mesh assignments before writing the Blender spec.");
  if (typeof workspaceRoot !== "string" || !workspaceRoot.trim() || !isAbsolute(workspaceRoot)) {
    throw new Error("Workspace root must be an absolute path.");
  }
  const relativePath = request.relativeSpecPath;
  if (typeof relativePath !== "string" || !relativePath.trim() || relativePath.length > 512 ||
      isAbsolute(relativePath) || /^[a-zA-Z]:/.test(relativePath) || relativePath.includes("\0")) {
    throw new Error("Blender spec destination must be a safe relative workspace path.");
  }
  const segments = relativePath.split(/[\\/]/);
  if (segments.some((part) => !part || part === "." || part === ".." ||
      /[<>:"|?*]/.test(part) || /[. ]$/.test(part) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(part))) {
    throw new Error("Blender spec destination contains an unsafe path segment.");
  }
  const root = await realpath(workspaceRoot);
  let parent = root;
  for (const segment of segments.slice(0, -1)) {
    const candidate = resolve(parent, segment);
    if (!inside(root, candidate)) throw new Error("Blender spec destination must stay inside the workspace.");
    try {
      const info = await lstat(candidate);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new Error("Blender spec destination cannot traverse symlinks or non-directory entries.");
      }
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        await mkdir(candidate);
      } else {
        throw error;
      }
    }
    parent = await realpath(candidate);
    if (!inside(root, parent)) throw new Error("Blender spec destination resolves outside the workspace.");
  }
  const destination = resolve(parent, segments[segments.length - 1]);
  if (!inside(root, destination)) throw new Error("Blender spec destination must stay inside the workspace.");
  if (resolve(request.handoff.specDirectory) !== parent) {
    throw new Error("Blender spec must be saved in the same directory as its referenced PBR textures.");
  }
  const merged = mergeComfyUiPbrMaterialIntoAssetSpec(request.assetSpec, request.handoff, true);
  const serialized = JSON.stringify(merged, null, 2) + "\n";
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  let created = false;
  try {
    handle = await open(destination, "wx", 0o600);
    created = true;
    await handle.writeFile(serialized, "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
  } catch (error) {
    if (handle) await handle.close().catch(() => undefined);
    if (created) await unlink(destination).catch(() => undefined);
    if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
      throw new Error("A Blender spec already exists at this path; refusing to overwrite it.");
    }
    throw error;
  }
  return {
    status: "saved-for-review",
    path: destination,
    sizeBytes: Buffer.byteLength(serialized, "utf8"),
    approvalRequiredForBlenderRun: true,
    checks: [
      "The original asset geometry and scene fields were preserved in a new JSON spec.",
      "Review the saved spec and confirm its mesh object names match the intended Blender scene.",
      "Blender has not been launched; a separate explicit approval is required to execute the generator.",
      "Blender will still validate image decoding, dimensions, and material assignment at runtime.",
    ],
  };
}
