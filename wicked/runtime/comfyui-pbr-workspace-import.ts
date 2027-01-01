import { lstat, mkdir, open, realpath, unlink } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import type { ComfyUiOutputAsset } from "./comfyui-jobs";
import type { ComfyUiPbrWorkflowJobPlan } from "./comfyui-pbr-workflow-batch";

const MAX_IMAGE_BYTES = 128 * 1024 * 1024;
const MAPS = new Set<ComfyUiPbrWorkflowJobPlan["map"]>([
  "baseColor", "normal", "roughness", "metallic", "ambientOcclusion", "height", "emissive",
]);
export interface ComfyUiPbrImageDownloadClient {
  downloadImageOutput(asset: { filename: string; subfolder: string; type: "output" }): Promise<{
    filename: string; subfolder: string; contentType: string; bytes: Uint8Array;
  }>;
}
export interface ComfyUiPbrWorkspaceImportResult {
  map: ComfyUiPbrWorkflowJobPlan["map"];
  path: string;
  extension: string;
  sizeBytes: number;
  status: "saved-for-review";
}
function inside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel !== "" && rel !== "." && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}
function hasSignature(bytes: Uint8Array, extension: string): boolean {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  switch (extension) {
    case ".png": return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case ".jpg":
    case ".jpeg": return starts(0xff, 0xd8, 0xff);
    case ".tif":
    case ".tiff": return starts(0x49, 0x49, 0x2a, 0x00) || starts(0x4d, 0x4d, 0x00, 0x2a);
    case ".bmp": return starts(0x42, 0x4d);
    case ".exr": return starts(0x76, 0x2f, 0x31, 0x01);
    default: return false;
  }
}

/**
 * Downloads one explicitly selected ComfyUI output and saves it without overwriting.
 * The destination must remain inside the workspace; image signatures are checked before write.
 */
export async function importComfyUiPbrImageToWorkspace(
  client: ComfyUiPbrImageDownloadClient,
  asset: ComfyUiOutputAsset,
  map: ComfyUiPbrWorkflowJobPlan["map"],
  workspaceRoot: string,
  relativeAssetDirectory: string,
  approved: boolean,
): Promise<ComfyUiPbrWorkspaceImportResult> {
  if (approved !== true) throw new Error("Saving a ComfyUI PBR output requires explicit user approval.");
  if (!client || typeof client.downloadImageOutput !== "function") throw new Error("A ComfyUI image download client is required.");
  if (!asset || asset.type !== "output" || asset.mediaKind !== "image" || !MAPS.has(map)) {
    throw new Error("A recognized ComfyUI output image and supported PBR map are required.");
  }
  if (typeof workspaceRoot !== "string" || !isAbsolute(workspaceRoot)) throw new Error("Workspace root must be an absolute path.");
  if (typeof relativeAssetDirectory !== "string" || !relativeAssetDirectory.trim() ||
      isAbsolute(relativeAssetDirectory) || relativeAssetDirectory.includes("\0")) {
    throw new Error("PBR asset directory must be a non-empty relative workspace path.");
  }
  const segments = relativeAssetDirectory.split(/[\\/]/);
  if (segments.some((part) => !part || part === "." || part === ".." || /[<>:"|?*]/.test(part) ||
      /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(part))) {
    throw new Error("PBR asset directory contains an unsafe path segment.");
  }
  const root = await realpath(workspaceRoot);
  let safeTarget = root;
  for (const segment of segments) {
    const candidate = resolve(safeTarget, segment);
    if (!inside(root, candidate)) throw new Error("PBR asset directory must stay inside the selected workspace.");
    try {
      const info = await lstat(candidate);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error("PBR asset directory cannot traverse symlinks or non-directory entries.");
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        await mkdir(candidate);
      } else {
        throw error;
      }
    }
    safeTarget = await realpath(candidate);
    if (!inside(root, safeTarget)) throw new Error("PBR asset directory resolves outside the selected workspace.");
  }

  const downloaded = await client.downloadImageOutput({
    filename: asset.filename, subfolder: asset.subfolder, type: "output",
  });
  const extension = extname(downloaded.filename).toLowerCase();
  if (!Number.isSafeInteger(downloaded.bytes.byteLength) || downloaded.bytes.byteLength < 8 || downloaded.bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error("PBR image must contain 8 bytes to 128 MiB.");
  }
  if (!hasSignature(downloaded.bytes, extension)) throw new Error("Downloaded PBR image signature does not match its supported file extension.");
  const filePath = resolve(safeTarget, map + extension);
  if (!inside(safeTarget, filePath)) throw new Error("PBR output filename must stay inside the asset directory.");
  let created = false;
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(filePath, "wx", 0o600);
    created = true;
    await handle.writeFile(downloaded.bytes);
    await handle.sync();
    await handle.close();
    handle = undefined;
  } catch (error) {
    if (handle) await handle.close().catch(() => undefined);
    if (created) await unlink(filePath).catch(() => undefined);
    if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
      throw new Error("A PBR map file already exists; refusing to overwrite it.");
    }
    throw error;
  }
  return { map, path: filePath, extension, sizeBytes: downloaded.bytes.byteLength, status: "saved-for-review" };
}
