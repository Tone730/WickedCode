import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import {
  createBlenderGameAssetJobPlan,
  type BlenderGameAssetRequest,
} from "./blender-game-asset-pipeline";

const MAX_TEXTURE_BYTES = 128 * 1024 * 1024;
const PBR_MAPS = new Set([
  "baseColor", "normal", "roughness", "metallic", "ambientOcclusion", "height", "emissive",
]);
export interface ApprovedComfyUiPbrBlenderExecutionRequest {
  /** Workspace-relative path to the saved asset JSON. */
  relativeSpecPath: string;
  /** Workspace-relative output directory for generated .blend and interchange files. */
  outputDirectory: string;
  /** Absolute path to the bundled Blender generator script. */
  generatorScriptPath: string;
  /** Confirms visual review of imported textures, mesh targets, and the saved JSON. */
  reviewed: boolean;
  /** Explicitly approves launching Blender and writing the listed output files. */
  approved: boolean;
}
export interface ApprovedComfyUiPbrBlenderExecutionPlan {
  status: "ready-for-approval";
  approvalRequired: true;
  executable: "blender";
  args: string[];
  summary: string;
  outputs: string[];
  validatedSpecPath: string;
  validatedTextureFiles: string[];
  limitations: string[];
}
function isInside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel !== "" && rel !== "." && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}
async function regularFileInside(root: string, candidate: string, label: string): Promise<string> {
  const info = await lstat(candidate);
  if (info.isSymbolicLink() || !info.isFile() || info.size <= 0 || info.size > MAX_TEXTURE_BYTES) {
    throw new Error(label + " must be a non-empty regular file no larger than 128 MiB; symlinks are not allowed.");
  }
  const actual = await realpath(candidate);
  if (!isInside(root, actual)) throw new Error(label + " resolves outside the approved workspace.");
  return actual;
}

async function validateOutputDirectory(root: string, relativePath: string): Promise<void> {
  let current = root;
  for (const segment of relativePath.split(/[\\/]/)) {
    current = resolve(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new Error("Blender output directory cannot traverse symlinks or non-directory entries.");
      }
      const actual = await realpath(current);
      if (!isInside(root, actual)) throw new Error("Blender output directory resolves outside the approved workspace.");
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
      throw error;
    }
  }
}

/**
 * Validates the saved spec and every referenced PBR image before creating an
 * explicit Blender CLI plan. It does not spawn a process; the host must still
 * show the exact command and obtain approval at the execution boundary.
 */
export async function createApprovedComfyUiPbrBlenderExecutionPlan(
  request: ApprovedComfyUiPbrBlenderExecutionRequest,
  workspaceRoot: string,
): Promise<ApprovedComfyUiPbrBlenderExecutionPlan> {
  if (!request || typeof request !== "object") throw new Error("A Blender execution request is required.");
  if (request.reviewed !== true) throw new Error("Visually review the saved Blender spec and every referenced PBR map before execution.");
  if (request.approved !== true) throw new Error("Launching Blender requires explicit user approval.");
  if (typeof workspaceRoot !== "string" || !workspaceRoot.trim() || !isAbsolute(workspaceRoot)) {
    throw new Error("Workspace root must be an absolute path.");
  }
  if (typeof request.generatorScriptPath !== "string" || !isAbsolute(request.generatorScriptPath)) {
    throw new Error("Bundled Blender generator path must be absolute.");
  }
  for (const [label, value] of [["Asset spec path", request.relativeSpecPath], ["Output directory", request.outputDirectory]] as const) {
    if (typeof value !== "string" || !value.trim() || value.length > 512 || isAbsolute(value) ||
        /^[a-zA-Z]:/.test(value) || value.includes("\0") ||
        value.split(/[\\/]/).some((part) => !part || part === "." || part === "..")) {
      throw new Error(label + " must be a safe relative workspace path.");
    }
  }
  const root = await realpath(workspaceRoot);
  await validateOutputDirectory(root, request.outputDirectory);
  const requestedSpec = resolve(root, request.relativeSpecPath);
  if (!isInside(root, requestedSpec)) throw new Error("Asset spec must stay inside the approved workspace.");
  const specPath = await regularFileInside(root, requestedSpec, "Asset spec");
  const raw = await readFile(specPath, "utf8");
  let spec: unknown;
  try { spec = JSON.parse(raw); } catch { throw new Error("Asset spec is not valid JSON."); }
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new Error("Asset spec must be a JSON object.");
  const asset = spec as Record<string, unknown>;
  if (typeof asset.name !== "string" || !asset.name.trim() || asset.name.length > 80) {
    throw new Error("Asset spec must contain a valid asset name.");
  }
  const kind = asset.kind as BlenderGameAssetRequest["kind"];
  const target = (asset.target ?? "generic") as BlenderGameAssetRequest["target"];
  const materials = asset.pbrMaterials;
  const textureFiles: string[] = [];
  if (materials !== undefined) {
    if (!Array.isArray(materials) || materials.length > 64) throw new Error("Asset spec pbrMaterials must be an array containing at most 64 materials.");
    const specDirectory = await realpath(resolve(specPath, ".."));
    for (const material of materials) {
      if (!material || typeof material !== "object" || Array.isArray(material)) throw new Error("Every PBR material entry must be an object.");
      const textures = (material as Record<string, unknown>).textures;
      if (!textures || typeof textures !== "object" || Array.isArray(textures)) throw new Error("Every PBR material must contain a texture map object.");
      for (const [map, value] of Object.entries(textures as Record<string, unknown>)) {
        if (!PBR_MAPS.has(map) || typeof value !== "string" || !value.trim() || isAbsolute(value) ||
            /^[a-zA-Z]:/.test(value) || value.includes("\0") ||
            value.split(/[\\/]/).some((part) => !part || part === "." || part === "..")) {
          throw new Error("PBR texture paths must be safe, relative paths for supported maps.");
        }
        const requestedTexture = resolve(specDirectory, value);
        if (!isInside(specDirectory, requestedTexture)) throw new Error("PBR textures must remain beside the reviewed Blender spec.");
        textureFiles.push(await regularFileInside(root, requestedTexture, "PBR texture " + map));
      }
    }
  }
  const relativeSpec = relative(root, specPath);
  const plan = createBlenderGameAssetJobPlan({
    name: asset.name,
    kind,
    target,
    specPath: relativeSpec,
    outputDirectory: request.outputDirectory,
  }, root, request.generatorScriptPath);
  return {
    status: "ready-for-approval",
    approvalRequired: true,
    executable: plan.executable,
    args: plan.args,
    summary: "Reviewed Blender asset spec and " + textureFiles.length + " referenced PBR texture file(s) passed workspace/path checks. Review the exact command and outputs before launching Blender.",
    outputs: plan.outputs,
    validatedSpecPath: specPath,
    validatedTextureFiles: textureFiles,
    limitations: [
      ...plan.limitations,
      "Preflight confirms safe paths, regular files, and size limits; Blender still validates image decoding, dimensions, color-space support, UV alignment, and material appearance.",
      "This function creates a command plan only. The host process runner must show the exact command and obtain its own explicit execution approval before spawning Blender.",
    ],
  };
}
