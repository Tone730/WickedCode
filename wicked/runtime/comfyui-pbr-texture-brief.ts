export type PbrMapKind = "baseColor" | "normal" | "roughness" | "metallic" | "ambientOcclusion" | "height" | "emissive";
export type PbrTextureResolution = 512 | 1024 | 2048 | 4096;
export interface ComfyUiPbrTextureBriefInput {
  materialName: string;
  materialDescription: string;
  target: "roblox" | "fivem" | "rust" | "unity" | "unreal" | "generic";
  maps: PbrMapKind[];
  resolution: PbrTextureResolution;
  tileable: boolean;
  seed?: number;
}
export interface ComfyUiPbrTextureBrief {
  status: "brief-ready";
  approvalRequired: true;
  materialName: string;
  target: ComfyUiPbrTextureBriefInput["target"];
  resolution: PbrTextureResolution;
  tileable: boolean;
  seed?: number;
  maps: Array<{
    kind: PbrMapKind;
    positivePrompt: string;
    negativePrompt: string;
    colorSpace: "sRGB" | "Non-Color";
    generationNotes: string[];
  }>;
  sharedConsistencyPrompt: string;
  reviewChecklist: string[];
  limitations: string[];
}
const MAPS: PbrMapKind[] = ["baseColor", "normal", "roughness", "metallic", "ambientOcclusion", "height", "emissive"];
const TARGETS = new Set(["roblox", "fivem", "rust", "unity", "unreal", "generic"]);
const NON_COLOR = new Set<PbrMapKind>(["normal", "roughness", "metallic", "ambientOcclusion", "height"]);
const MAP_GUIDANCE: Record<PbrMapKind, { prompt: string; negative: string; notes: string[] }> = {
  baseColor: {
    prompt: "Create an albedo/base-color texture only: diffuse surface coloration, no baked lighting, no cast shadows, no ambient occlusion, no specular highlights, no directional gradients.",
    negative: "lighting, shadows, reflections, highlights, baked ambient occlusion, perspective, text, watermark, border",
    notes: ["Keep color values free of baked illumination.", "Check palette consistency against the approved material reference."],
  },
  normal: {
    prompt: "Create a tangent-space normal map for the same surface details, neutral flat-normal background, consistent feature scale, clearly encoded surface direction.",
    negative: "albedo colors, grayscale height output, lighting, shadows, text, watermark, border",
    notes: ["Confirm OpenGL or DirectX green-channel convention in the target pipeline.", "Inspect strength and seams on the actual UV-mapped mesh."],
  },
  roughness: {
    prompt: "Create a roughness data map in grayscale: white means rough, black means smooth, encode only micro-surface roughness variation.",
    negative: "RGB color, lighting, cast shadows, metallic response, text, watermark, border",
    notes: ["Verify whether the target shader expects roughness or inverted glossiness."],
  },
  metallic: {
    prompt: "Create a metallic data map in grayscale: white for metal regions, black for non-metal regions, crisp physically plausible material boundaries.",
    negative: "RGB color, lighting, cast shadows, reflections, text, watermark, border",
    notes: ["Use near-binary values for simple metal/non-metal separation unless the shader specifies otherwise."],
  },
  ambientOcclusion: {
    prompt: "Create a neutral grayscale ambient-occlusion map describing only local crevice and contact occlusion, with no direct lighting or color.",
    negative: "albedo color, directional shadows, cast shadows, reflections, text, watermark, border",
    notes: ["Avoid treating AO as a substitute for real lighting or baked shadow maps."],
  },
  height: {
    prompt: "Create a grayscale height/displacement map with consistent height scale, smooth gradients where physically appropriate, and no lighting cues.",
    negative: "RGB color, cast shadows, perspective, text, watermark, border",
    notes: ["Confirm height range and displacement scale before applying; excessive displacement can damage silhouettes."],
  },
  emissive: {
    prompt: "Create an emissive mask/color map identifying only intended self-illuminated regions; keep non-emissive areas black.",
    negative: "external lighting, cast shadows, specular reflections, text, watermark, border",
    notes: ["Review emission intensity separately in the target engine; texture values alone do not define final brightness."],
  },
};
function cleanText(value: unknown, label: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\0]/.test(value)) {
    throw new Error(label + " must be non-empty text within the allowed length.");
  }
  return value.trim();
}
/** Produces consistent, map-specific ComfyUI prompt briefs; it does not submit jobs or create image files. */
export function createComfyUiPbrTextureBrief(input: ComfyUiPbrTextureBriefInput): ComfyUiPbrTextureBrief {
  if (!input || typeof input !== "object") throw new Error("PBR texture brief input is required.");
  const materialName = cleanText(input.materialName, "Material name", 80);
  const materialDescription = cleanText(input.materialDescription, "Material description", 1000);
  if (/[\\/]/.test(materialName)) throw new Error("Material name cannot contain path separators.");
  if (!TARGETS.has(input.target)) throw new Error("Unsupported game target.");
  if (![512, 1024, 2048, 4096].includes(input.resolution)) throw new Error("Texture resolution must be 512, 1024, 2048, or 4096.");
  if (!Array.isArray(input.maps) || input.maps.length < 1 || input.maps.length > MAPS.length) {
    throw new Error("Select between 1 and 7 PBR texture maps.");
  }
  const maps = [...new Set(input.maps)];
  if (maps.length !== input.maps.length || maps.some((map) => !MAPS.includes(map))) {
    throw new Error("PBR map selections must be unique supported map names.");
  }
  if (input.seed !== undefined && (!Number.isSafeInteger(input.seed) || input.seed < 0)) {
    throw new Error("Seed must be a non-negative safe integer.");
  }
  const sharedConsistencyPrompt = [
    "Material: " + materialName + ".",
    "Surface description: " + materialDescription + ".",
    "All maps must describe the exact same material, geometry detail scale, wear placement, and surface identity.",
    input.tileable ? "Make the texture seamlessly tileable on all four edges; avoid edge-specific objects or directional composition." : "Create a UV-friendly texture sheet without a requirement for seamless tiling.",
    "Output a flat, orthographic texture image with no object render, no perspective scene, no labels, no border, and no watermark.",
    "Target workflow: " + input.target + ".",
  ].join(" ");
  return {
    status: "brief-ready",
    approvalRequired: true,
    materialName,
    target: input.target,
    resolution: input.resolution,
    tileable: input.tileable,
    ...(input.seed === undefined ? {} : { seed: input.seed }),
    maps: maps.map((kind) => {
      const guidance = MAP_GUIDANCE[kind];
      return {
        kind,
        positivePrompt: sharedConsistencyPrompt + " " + guidance.prompt,
        negativePrompt: guidance.negative,
        colorSpace: NON_COLOR.has(kind) ? "Non-Color" : "sRGB",
        generationNotes: [...guidance.notes],
      };
    }),
    sharedConsistencyPrompt,
    reviewChecklist: [
      "Generate each map with the same approved material description and seed where supported.",
      "Review every generated map for semantic correctness; do not trust the prompt alone.",
      "Check edge continuity for tileable textures and inspect seams in Blender.",
      "Verify map alignment, resolution, UV coverage, and channel conventions on the target mesh.",
      "Assign color spaces and shader inputs explicitly; never feed data maps through sRGB conversion.",
      "Approve the complete set before saving it into the project or applying it to a production asset.",
    ],
    limitations: [
      "This creates generation briefs only; it does not build or submit a ComfyUI workflow.",
      "Model, sampler, node availability, VRAM use, and output dimensions must be checked against the live ComfyUI instance.",
      "Generated images require human review and may need cleanup, baking, packing, or channel conversion.",
      "No Blender material, FBX/GLB export, or native game package is created.",
    ],
  };
}
