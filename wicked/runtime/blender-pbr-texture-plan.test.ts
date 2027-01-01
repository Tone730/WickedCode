import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { createBlenderPbrGeneratorMaterialSpec, createBlenderPbrMaterialPlan } from "./blender-pbr-texture-plan";

const root = process.platform === "win32" ? "C:/workspace" : "/workspace";

describe("Blender PBR texture handoff planner", () => {
  test("maps PBR inputs with correct color-space intent and safe output manifest", () => {
    const plan = createBlenderPbrMaterialPlan({
      name: "weathered steel",
      target: "fivem",
      textureDirectory: "assets/textures/steel",
      outputDirectory: "exports/steel",
      textures: {
        baseColor: "assets/textures/steel/albedo.png",
        normal: "assets/textures/steel/normal.png",
        roughness: "assets/textures/steel/roughness.png",
        metallic: "assets/textures/steel/metallic.png",
        ambientOcclusion: "assets/textures/steel/ao.png",
        height: "assets/textures/steel/height.png",
        emissive: "assets/textures/steel/emissive.png",
      },
      metallic: 0.8,
      roughness: 0.35,
    }, root);
    expect(plan.status).toBe("ready-for-approval");
    expect(plan.approvalRequired).toBe(true);
    expect(plan.materialName).toBe("weathered-steel");
    expect(plan.outputManifest).toBe(resolve(root, "exports/steel/weathered-steel-pbr-material.json"));
    expect(plan.textureInputs.map((item) => item.colorSpace)).toEqual([
      "sRGB", "Non-Color", "Non-Color", "Non-Color", "Non-Color", "Non-Color", "sRGB",
    ]);
    expect(plan.scalarDefaults.metallic).toBe(0.8);
    expect(plan.scalarDefaults.roughness).toBe(0.35);
    expect(plan.checks.join(" ")).toContain("UV coverage");
    expect(plan.limitations.join(" ")).toContain("not an image generator");
  });

  test("allows an untextured material with safe defaults", () => {
    const plan = createBlenderPbrMaterialPlan({
      name: "plain cloth", target: "roblox", textureDirectory: "textures",
      outputDirectory: "exports", textures: {},
    }, root);
    expect(plan.textureInputs).toEqual([]);
    expect(plan.scalarDefaults).toEqual({ baseColor: [0.8, 0.8, 0.8, 1], metallic: 0, roughness: 0.65 });
  });

  test("rejects unknown maps, traversal, and maps outside texture directory", () => {
    expect(() => createBlenderPbrMaterialPlan({
      name: "bad", target: "generic", textureDirectory: "textures", outputDirectory: "out",
      textures: { albedo: "textures/a.png" } as never,
    }, root)).toThrow("Unsupported PBR texture map");
    expect(() => createBlenderPbrMaterialPlan({
      name: "bad", target: "generic", textureDirectory: "textures", outputDirectory: "out",
      textures: { baseColor: "../outside.png" },
    }, root)).toThrow("stay inside the selected workspace");
    expect(() => createBlenderPbrMaterialPlan({
      name: "bad", target: "generic", textureDirectory: "textures", outputDirectory: "out",
      textures: { normal: "other/normal.png" },
    }, root)).toThrow("inside the selected texture directory");
  });

  test("rejects unsafe, duplicate, and excessive Blender mesh targets", () => {
    const base = { name: "steel", target: "fivem" as const, textureDirectory: "textures", outputDirectory: "out", textures: {} };
    expect(() => createBlenderPbrMaterialPlan({ ...base, objectNames: ["Body", "../escape"] }, root)).toThrow("unique safe Blender mesh");
    expect(() => createBlenderPbrMaterialPlan({ ...base, objectNames: ["Body", "Body"] }, root)).toThrow("unique safe Blender mesh");
    expect(() => createBlenderPbrMaterialPlan({ ...base, objectNames: Array.from({ length: 257 }, (_, i) => "Mesh" + i) }, root)).toThrow("unique safe Blender mesh");
  });

  test("rejects invalid scalar values, colors, names, and targets", () => {
    const base = { name: "mat", target: "unity" as const, textureDirectory: "textures", outputDirectory: "out", textures: {} };
    expect(() => createBlenderPbrMaterialPlan({ ...base, metallic: 1.1 }, root)).toThrow("Metallic");
    expect(() => createBlenderPbrMaterialPlan({ ...base, roughness: -0.1 }, root)).toThrow("Roughness");
    expect(() => createBlenderPbrMaterialPlan({ ...base, baseColor: [1, 0, 0] as never }, root)).toThrow("Base color");
    expect(() => createBlenderPbrMaterialPlan({ ...base, name: "../escape" }, root)).toThrow("path separators");
    expect(() => createBlenderPbrMaterialPlan({ ...base, target: "source" as never }, root)).toThrow("Unsupported game target");
  });
});

describe("Blender PBR generator spec serialization", () => {
  test("converts workspace texture paths to spec-relative generator inputs", () => {
    const plan = createBlenderPbrMaterialPlan({
      name: "steel", target: "fivem", textureDirectory: "assets/textures",
      outputDirectory: "exports", textures: {
        baseColor: "assets/textures/albedo.png",
        normal: "assets/textures/normal.png",
      }, metallic: 0.7, roughness: 0.4, objectNames: ["Body_Main", "Trim_Left"],
    }, root);
    const spec = createBlenderPbrGeneratorMaterialSpec(plan, resolve(root, "assets"));
    expect(spec).toEqual({
      name: "steel",
      objectNames: ["Body_Main", "Trim_Left"],
      textures: { baseColor: "textures/albedo.png", normal: "textures/normal.png" },
      scalars: { baseColor: [0.8, 0.8, 0.8, 1], metallic: 0.7, roughness: 0.4 },
    });
  });

  test("rejects texture paths outside the Blender asset spec directory", () => {
    const plan = createBlenderPbrMaterialPlan({
      name: "steel", target: "generic", textureDirectory: "assets/textures",
      outputDirectory: "exports", textures: { baseColor: "assets/textures/albedo.png" },
    }, root);
    expect(() => createBlenderPbrGeneratorMaterialSpec(plan, resolve(root, "other"))).toThrow("inside the asset spec directory");
    expect(() => createBlenderPbrGeneratorMaterialSpec(plan, "relative/path")).toThrow("absolute path");
  });
});
