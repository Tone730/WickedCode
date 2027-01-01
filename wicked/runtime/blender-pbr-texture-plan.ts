import { isAbsolute, normalize, relative, resolve, sep } from "node:path";

export type PbrTextureMap = "baseColor" | "normal" | "roughness" | "metallic" | "ambientOcclusion" | "height" | "emissive";
export type PbrTextureInput = Partial<Record<PbrTextureMap, string>>;

export interface BlenderPbrMaterialRequest {
  name: string;
  target: "roblox" | "fivem" | "rust" | "unity" | "unreal" | "generic";
  textureDirectory: string;
  outputDirectory: string;
  textures: PbrTextureInput;
  /** Optional exact Blender mesh object names receiving this material. */
  objectNames?: string[];
  baseColor?: [number, number, number, number];
  metallic?: number;
  roughness?: number;
}

export interface BlenderPbrMaterialPlan {
  status: "ready-for-approval";
  approvalRequired: true;
  materialName: string;
  target: BlenderPbrMaterialRequest["target"];
  objectNames?: string[];
  outputManifest: string;
  textureInputs: Array<{ map: PbrTextureMap; path: string; colorSpace: "sRGB" | "Non-Color" }>;
  scalarDefaults: { baseColor: [number, number, number, number]; metallic: number; roughness: number };
  checks: string[];
  limitations: string[];
}

const MAPS: PbrTextureMap[] = ["baseColor", "normal", "roughness", "metallic", "ambientOcclusion", "height", "emissive"];
const NON_COLOR = new Set<PbrTextureMap>(["normal", "roughness", "metallic", "ambientOcclusion", "height"]);
const TARGETS = new Set(["roblox", "fivem", "rust", "unity", "unreal", "generic"]);

function workspaceFile(root: string, value: string, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 512 || isAbsolute(value)) {
    throw new Error(label + " must be a relative workspace path.");
  }
  const result = resolve(root, normalize(value));
  const rel = relative(resolve(root), result);
  if (!rel || rel === "." || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) {
    throw new Error(label + " must stay inside the selected workspace.");
  }
  return result;
}

function unit(value: number | undefined, fallback: number, label: string): number {
  const actual = value ?? fallback;
  if (typeof actual !== "number" || !Number.isFinite(actual) || actual < 0 || actual > 1) {
    throw new Error(label + " must be between 0 and 1.");
  }
  return actual;
}


export interface BlenderPbrGeneratorMaterialSpec {
  name: string;
  objectNames?: string[];
  textures: Partial<Record<PbrTextureMap, string>>;
  scalars: { baseColor: [number, number, number, number]; metallic: number; roughness: number };
}

/**
 * Converts an approved material plan into the relative-path JSON shape consumed
 * by blender_asset_generator.py. Paths are relative to the asset spec directory.
 */
export function createBlenderPbrGeneratorMaterialSpec(
  plan: BlenderPbrMaterialPlan,
  specDirectory: string,
): BlenderPbrGeneratorMaterialSpec {
  if (!plan || plan.status !== "ready-for-approval" || plan.approvalRequired !== true) {
    throw new Error("An approval-gated Blender PBR material plan is required.");
  }
  const root = resolve(specDirectory);
  if (!isAbsolute(specDirectory) || !specDirectory.trim()) {
    throw new Error("Blender asset spec directory must be an absolute path.");
  }
  const textures: Partial<Record<PbrTextureMap, string>> = {};
  for (const input of plan.textureInputs) {
    const rel = relative(root, resolve(input.path));
    if (!rel || rel === "." || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) {
      throw new Error("Every PBR texture must be inside the asset spec directory before Blender generation.");
    }
    textures[input.map] = rel.split(sep).join("/");
  }
  if (!Object.keys(textures).length) {
    throw new Error("At least one approved PBR texture is required for Blender material generation.");
  }
  return {
    name: plan.materialName,
    ...(plan.objectNames ? { objectNames: [...plan.objectNames] } : {}),
    textures,
    scalars: {
      baseColor: [...plan.scalarDefaults.baseColor] as [number, number, number, number],
      metallic: plan.scalarDefaults.metallic,
      roughness: plan.scalarDefaults.roughness,
    },
  };
}

/**
 * Builds an approval-gated PBR texture handoff for Blender. It validates paths and
 * color-space intent but never runs Blender, loads images, or claims textures exist.
 */
export function createBlenderPbrMaterialPlan(
  input: BlenderPbrMaterialRequest,
  workspaceRoot: string,
): BlenderPbrMaterialPlan {
  if (!input || typeof input !== "object") throw new Error("PBR material request is required.");
  if (typeof input.name !== "string" || !input.name.trim() || input.name.length > 80 || /[\\/\0]/.test(input.name)) {
    throw new Error("Material name must be 1–80 characters and cannot contain path separators.");
  }
  if (!TARGETS.has(input.target)) throw new Error("Unsupported game target.");
  const textureDirectory = workspaceFile(workspaceRoot, input.textureDirectory, "Texture directory");
  const outputDirectory = workspaceFile(workspaceRoot, input.outputDirectory, "Output directory");
  if (!input.textures || typeof input.textures !== "object" || Array.isArray(input.textures)) {
    throw new Error("Texture map assignments must be an object.");
  }
  if (input.objectNames !== undefined && (!Array.isArray(input.objectNames) || input.objectNames.length < 1 || input.objectNames.length > 256 ||
      input.objectNames.some((name) => typeof name !== "string" || !name.trim() || name.length > 128 || /[\\/\0]/.test(name)) ||
      new Set(input.objectNames).size !== input.objectNames.length)) {
    throw new Error("objectNames must contain 1–256 unique safe Blender mesh object names.");
  }
  const textureInputs: BlenderPbrMaterialPlan["textureInputs"] = [];
  for (const [rawMap, rawPath] of Object.entries(input.textures)) {
    if (!MAPS.includes(rawMap as PbrTextureMap)) throw new Error("Unsupported PBR texture map: " + rawMap);
    if (typeof rawPath !== "string" || !rawPath.trim()) throw new Error("Texture map paths must be non-empty relative paths.");
    const path = workspaceFile(workspaceRoot, rawPath, "Texture map " + rawMap);
    const rel = relative(textureDirectory, path);
    if (!rel || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) {
      throw new Error("Texture map " + rawMap + " must be inside the selected texture directory.");
    }
    textureInputs.push({
      map: rawMap as PbrTextureMap,
      path,
      colorSpace: NON_COLOR.has(rawMap as PbrTextureMap) ? "Non-Color" : "sRGB",
    });
  }
  const baseColor = input.baseColor ?? [0.8, 0.8, 0.8, 1];
  if (!Array.isArray(baseColor) || baseColor.length !== 4 ||
      baseColor.some((value) => typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1)) {
    throw new Error("Base color must contain four values between 0 and 1.");
  }
  const stem = input.name.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "wicked-material";
  return {
    status: "ready-for-approval",
    approvalRequired: true,
    materialName: stem,
    target: input.target,
    ...(input.objectNames ? { objectNames: [...input.objectNames] } : {}),
    outputManifest: resolve(outputDirectory, stem + "-pbr-material.json"),
    textureInputs,
    scalarDefaults: {
      baseColor: [...baseColor] as [number, number, number, number],
      metallic: unit(input.metallic, 0, "Metallic"),
      roughness: unit(input.roughness, 0.65, "Roughness"),
    },
    checks: [
      "Confirm every texture file exists and is readable before applying it in Blender.",
      "Verify UV coverage, texel density, seams, and texture resolution on the target mesh.",
      "Keep base-color and emissive maps in sRGB; interpret normal, roughness, metallic, AO, and height maps as Non-Color data.",
      "Inspect normal-map channel convention and strength; do not assume DirectX and OpenGL normal maps are interchangeable.",
      "Review target-engine shader, channel packing, compression, and texture-memory budgets.",
      "Bake or generate missing maps only after explicit approval; inspect generated results before export.",
    ],
    limitations: [
      "This is a validated handoff plan, not an image generator or a Blender material application command.",
      "Texture paths are workspace-relative inputs; this plan does not verify file existence or image contents.",
      "No native Roblox, FiveM/GTA V, Rust, Unity, or Unreal package is created.",
      "ComfyUI generation remains a separate approved job; generated files must be reviewed and assigned before export.",
    ],
  };
}
