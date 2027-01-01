import { isAbsolute, relative, resolve, sep } from "node:path";
import type { ComfyUiPbrWorkspaceImportResult } from "./comfyui-pbr-workspace-import";
import {
  createBlenderPbrGeneratorMaterialSpec,
  createBlenderPbrMaterialPlan,
  type BlenderPbrMaterialPlan,
  type BlenderPbrGeneratorMaterialSpec,
  type BlenderPbrMaterialRequest,
  type PbrTextureMap,
} from "./blender-pbr-texture-plan";

export interface ComfyUiPbrBlenderHandoffRequest {
  name: string;
  target: BlenderPbrMaterialRequest["target"];
  textureDirectory: string;
  outputDirectory: string;
  importedTextures: readonly ComfyUiPbrWorkspaceImportResult[];
  /** Confirms the user visually reviewed every supplied map for content and suitability. */
  reviewed: boolean;
  /** Confirms the user wants a Blender material handoff prepared. */
  approved: boolean;
  objectNames?: string[];
  baseColor?: [number, number, number, number];
  metallic?: number;
  roughness?: number;
}
export interface ComfyUiPbrBlenderHandoff {
  status: "ready-for-review";
  approvalRequired: true;
  plan: BlenderPbrMaterialPlan;
  generatorSpec: BlenderPbrGeneratorMaterialSpec;
  specDirectory: string;
  checks: string[];
}
const MAPS = new Set<PbrTextureMap>([
  "baseColor", "normal", "roughness", "metallic", "ambientOcclusion", "height", "emissive",
]);
function isInside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return !!rel && rel !== "." && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

/**
 * Joins reviewed ComfyUI workspace imports to the Blender PBR planner and generator
 * spec. It prepares a handoff only; a separate approval is still required to run Blender.
 */
export function createComfyUiPbrBlenderHandoff(
  request: ComfyUiPbrBlenderHandoffRequest,
  workspaceRoot: string,
): ComfyUiPbrBlenderHandoff {
  if (!request || typeof request !== "object") throw new Error("A ComfyUI-to-Blender PBR handoff request is required.");
  if (request.approved !== true) throw new Error("Preparing the Blender PBR handoff requires explicit approval.");
  if (request.reviewed !== true) throw new Error("Review every imported PBR map before preparing the Blender handoff.");
  if (typeof workspaceRoot !== "string" || !workspaceRoot.trim() || !isAbsolute(workspaceRoot)) {
    throw new Error("Workspace root must be an absolute path.");
  }
  if (!Array.isArray(request.importedTextures) || request.importedTextures.length < 1 || request.importedTextures.length > 7) {
    throw new Error("One to seven imported PBR textures are required.");
  }
  if (typeof request.textureDirectory !== "string" || !request.textureDirectory.trim() ||
      isAbsolute(request.textureDirectory) || request.textureDirectory.includes("\0") ||
      request.textureDirectory.split(/[\\/]/).some((part) => !part || part === "." || part === "..")) {
    throw new Error("Texture directory must be a safe relative workspace path.");
  }
  const root = resolve(workspaceRoot);
  const textureDirectory = resolve(root, request.textureDirectory);
  if (!isInside(root, textureDirectory)) throw new Error("Texture directory must stay inside the selected workspace.");
  const textures: Partial<Record<PbrTextureMap, string>> = {};
  const seen = new Set<PbrTextureMap>();
  for (const item of request.importedTextures) {
    if (!item || item.status !== "saved-for-review" || !MAPS.has(item.map)) {
      throw new Error("Every PBR input must be a successfully saved ComfyUI output awaiting review.");
    }
    if (seen.has(item.map)) throw new Error("Each PBR map may be assigned only once.");
    seen.add(item.map);
    if (typeof item.path !== "string" || !isAbsolute(item.path)) throw new Error("Imported PBR texture paths must be absolute workspace paths.");
    const absolutePath = resolve(item.path);
    if (!isInside(textureDirectory, absolutePath)) throw new Error("Every imported texture must be inside the selected texture directory.");
    const relativePath = relative(root, absolutePath);
    if (!isInside(root, absolutePath)) throw new Error("Imported PBR texture must remain inside the selected workspace.");
    textures[item.map] = relativePath.split(sep).join("/");
  }
  const plan = createBlenderPbrMaterialPlan({
    name: request.name,
    target: request.target,
    textureDirectory: request.textureDirectory,
    outputDirectory: request.outputDirectory,
    textures,
    ...(request.objectNames ? { objectNames: request.objectNames } : {}),
    ...(request.baseColor ? { baseColor: request.baseColor } : {}),
    ...(request.metallic !== undefined ? { metallic: request.metallic } : {}),
    ...(request.roughness !== undefined ? { roughness: request.roughness } : {}),
  }, root);
  const generatorSpec = createBlenderPbrGeneratorMaterialSpec(plan, textureDirectory);
  return {
    status: "ready-for-review",
    approvalRequired: true,
    plan,
    generatorSpec,
    specDirectory: textureDirectory,
    checks: [
      "The user confirmed that every imported map was visually reviewed; verify map semantics and UV alignment again on the target mesh.",
      "The generator spec targets only the explicitly named Blender mesh objects when objectNames are supplied.",
      "Review color-space assignments and scalar defaults before running Blender.",
      "A separate explicit approval is still required before executing the Blender generator.",
      "The handoff does not prove the files decode correctly; Blender performs actual image loading and dimension checks.",
    ],
  };
}

/**
 * Adds one reviewed PBR generator entry to an existing Blender asset JSON object.
 * Existing spec fields are preserved; ambiguous or overlapping multi-material assignments are rejected.
 */
export function mergeComfyUiPbrMaterialIntoAssetSpec(
  assetSpec: Record<string, unknown>,
  handoff: ComfyUiPbrBlenderHandoff,
  approved: boolean,
): Record<string, unknown> {
  if (approved !== true) throw new Error("Adding PBR materials to the Blender asset spec requires explicit approval.");
  if (!assetSpec || typeof assetSpec !== "object" || Array.isArray(assetSpec)) {
    throw new Error("An existing Blender asset spec object is required.");
  }
  if (!handoff || handoff.status !== "ready-for-review" || handoff.approvalRequired !== true) {
    throw new Error("A valid reviewed ComfyUI PBR Blender handoff is required.");
  }
  const existing = assetSpec.pbrMaterials;
  if (existing !== undefined && (!Array.isArray(existing) || existing.length > 63)) {
    throw new Error("Existing pbrMaterials must be an array with room for another material.");
  }
  const materials = (existing ?? []) as unknown[];
  const next = handoff.generatorSpec;
  const all = [...materials, next];
  const names = new Set<string>();
  const assigned = new Set<string>();
  for (const material of all) {
    if (!material || typeof material !== "object" || Array.isArray(material)) {
      throw new Error("Every existing PBR material entry must be an object.");
    }
    const entry = material as { name?: unknown; objectNames?: unknown };
    if (typeof entry.name !== "string" || !entry.name.trim()) throw new Error("Every PBR material entry must have a name.");
    const normalizedName = entry.name.trim().toLocaleLowerCase("en-US");
    if (names.has(normalizedName)) throw new Error("PBR material names must be unique.");
    names.add(normalizedName);
    if (all.length > 1 && (!Array.isArray(entry.objectNames) || entry.objectNames.length < 1)) {
      throw new Error("Every material must specify objectNames when multiple PBR materials are assigned.");
    }
    if (entry.objectNames !== undefined) {
      if (!Array.isArray(entry.objectNames) || entry.objectNames.length < 1 || entry.objectNames.some((value) => typeof value !== "string" || !value.trim())) {
        throw new Error("PBR objectNames must be a non-empty array of mesh names.");
      }
      for (const objectName of entry.objectNames as string[]) {
        if (assigned.has(objectName)) throw new Error("A Blender mesh cannot receive more than one PBR material in this asset spec.");
        assigned.add(objectName);
      }
    }
  }
  const merged = JSON.parse(JSON.stringify(assetSpec)) as Record<string, unknown>;
  merged.pbrMaterials = all;
  return merged;
}
