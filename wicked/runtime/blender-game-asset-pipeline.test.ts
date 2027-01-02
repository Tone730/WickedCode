import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { createBlenderGameAssetJobPlan } from "./blender-game-asset-pipeline";

const root = process.platform === "win32" ? "C:/workspace" : "/workspace";
const script = process.platform === "win32" ? "C:/app/plugins/wicked-code/dist/blender_asset_generator.py" : "/app/plugins/wicked-code/dist/blender_asset_generator.py";

describe("Blender game asset job planner", () => {
  test("creates an approval-gated Roblox prop blockout command", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "sci-fi crate", kind: "prop", target: "roblox",
      specPath: "assets/crate.json", outputDirectory: "exports/crate",
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(plan.approvalRequired).toBe(true);
    expect(plan.executable).toBe("blender");
    expect(plan.args).toContain("--background");
    expect(plan.args).toContain(resolve(root, "assets/crate.json"));
    expect(plan.args).toContain(resolve(root, "exports/crate"));
    expect(plan.outputs[0]).toBe(resolve(root, "exports/crate/sci-fi-crate.blend"));
    expect(plan.outputs).toContain(resolve(root, "exports/crate/sci-fi-crate-preview.png"));
    for (const suffix of ["-collision", "-lod1", "-lod2"]) {
      expect(plan.outputs).toContain(resolve(root, `exports/crate/sci-fi-crate${suffix}.fbx`));
      expect(plan.outputs).toContain(resolve(root, `exports/crate/sci-fi-crate${suffix}.glb`));
    }
    for (let angle = 1; angle <= 4; angle += 1) {
      expect(plan.outputs).toContain(resolve(root, `exports/crate/sci-fi-crate-turntable-${String(angle).padStart(2, "0")}.png`));
    }
    expect(plan.outputs).toContain(resolve(root, "exports/crate/sci-fi-crate-manifest.json"));
    expect(new Set(plan.outputs).size).toBe(plan.outputs.length);
    expect(plan.limitations.join(" ")).toContain("not a Roblox place upload");
  });

  test("supports a fictional weapon prop and bounded chain settings", () => {
    const weapon = createBlenderGameAssetJobPlan({
      name: "neon-rifle-prop", kind: "weapon-prop", target: "fivem",
      specPath: "asset.json", outputDirectory: "out",
    }, root, script);
    expect(weapon.limitations.join(" ")).toContain("non-functional game props");
    const chain = createBlenderGameAssetJobPlan({
      name: "chain", kind: "chain", target: "generic", specPath: "chain.json",
      outputDirectory: "out", segments: 64,
    }, root, script);
    expect(chain.args).toContain("--spec");
  });

  test("supports map, clothing, foliage, vehicle, and accessory blockouts", () => {
    for (const kind of ["map-blockout", "clothing", "foliage", "vehicle-part", "accessory"] as const) {
      const plan = createBlenderGameAssetJobPlan({
        name: kind, kind, target: "rust", specPath: "spec.json",
        outputDirectory: "out", gridWidth: 32, gridDepth: 32,
      }, root, script);
      expect(plan.status).toBe("ready-for-approval");
    }
  });

  test("accepts expanded modular map-building feature selections", () => {
    const plan = createBlenderGameAssetJobPlan({ name: "interior-kit", kind: "map-blockout", target: "fivem", specPath: "interior.json", outputDirectory: "out", mapFeatures: ["ground", "perimeter", "roads", "landmarks", "building", "rooms", "stairs", "doors", "windows", "terrain", "roof", "ramps", "sidewalks", "road-markings", "crosswalks", "streetlights", "traffic-lights", "bus-stops", "parking", "road-signs", "road-barriers", "street-furniture", "utility-infrastructure", "perimeter-fencing", "loading-docks", "access-gates"], buildingFloors: 3 }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({ name: "bus-stops-only", kind: "map-blockout", target: "fivem", specPath: "bus.json", outputDirectory: "out", mapFeatures: ["bus-stops"] }, root, script)).toThrow("Bus stops require both roads and sidewalks features.");
    expect(() => createBlenderGameAssetJobPlan({ name: "parking-only", kind: "map-blockout", target: "fivem", specPath: "parking.json", outputDirectory: "out", mapFeatures: ["parking"] }, root, script)).toThrow("Parking requires the roads feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "signs-only", kind: "map-blockout", target: "fivem", specPath: "signs.json", outputDirectory: "out", mapFeatures: ["road-signs"] }, root, script)).toThrow("Road signs require the roads feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "barriers-only", kind: "map-blockout", target: "fivem", specPath: "barriers.json", outputDirectory: "out", mapFeatures: ["road-barriers"] }, root, script)).toThrow("Road barriers require the roads feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "furniture-only", kind: "map-blockout", target: "fivem", specPath: "furniture.json", outputDirectory: "out", mapFeatures: ["street-furniture"] }, root, script)).toThrow("Street furniture requires the sidewalks feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "utility-only", kind: "map-blockout", target: "fivem", specPath: "utility.json", outputDirectory: "out", mapFeatures: ["utility-infrastructure"] }, root, script)).toThrow("Utility infrastructure requires the roads feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "fencing-only", kind: "map-blockout", target: "fivem", specPath: "fence.json", outputDirectory: "out", mapFeatures: ["perimeter-fencing"] }, root, script)).toThrow("Perimeter fencing requires the perimeter feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "dock-only", kind: "map-blockout", target: "fivem", specPath: "dock.json", outputDirectory: "out", mapFeatures: ["loading-docks"] }, root, script)).toThrow("Loading docks require the building feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "gate-only", kind: "map-blockout", target: "fivem", specPath: "gate.json", outputDirectory: "out", mapFeatures: ["access-gates"] }, root, script)).toThrow("Access gates require the perimeter-fencing feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "checkpoint-kiosk-only", kind: "map-blockout", target: "fivem", specPath: "kiosk.json", outputDirectory: "out", mapFeatures: ["checkpoint-kiosk"] }, root, script)).toThrow("Checkpoint kiosk requires access-gates and security-booths features.");
    expect(() => createBlenderGameAssetJobPlan({ name: "road-lines-only", kind: "map-blockout", target: "fivem", specPath: "road.json", outputDirectory: "out", mapFeatures: ["road-markings"] }, root, script)).toThrow("Road markings require the roads feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "crosswalks-only", kind: "map-blockout", target: "fivem", specPath: "crosswalk.json", outputDirectory: "out", mapFeatures: ["crosswalks"] }, root, script)).toThrow("Crosswalks require the roads feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "streetlights-only", kind: "map-blockout", target: "fivem", specPath: "lights.json", outputDirectory: "out", mapFeatures: ["streetlights"] }, root, script)).toThrow("Streetlights require the sidewalks feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "signals-only", kind: "map-blockout", target: "fivem", specPath: "signals.json", outputDirectory: "out", mapFeatures: ["traffic-lights"] }, root, script)).toThrow("Traffic lights require the roads feature.");
    expect(() => createBlenderGameAssetJobPlan({ name: "interior-kit", kind: "map-blockout", target: "fivem", specPath: "interior.json", outputDirectory: "out", mapFeatures: ["building", "rooms", "stairs", "doors", "windows", "terrain", "ground", "roads", "perimeter", "landmarks", "extra"] as never }, root, script)).toThrow("non-empty unique selection");
  });

  test("rejects invalid building floor counts", () => {
    expect(() => createBlenderGameAssetJobPlan({ name: "map-kit", kind: "map-blockout", target: "roblox", specPath: "map.json", outputDirectory: "out", buildingFloors: 6 }, root, script)).toThrow("Building floors must be an integer from 1 to 5.");
  });

  test("validates map feature selections and dimensions", () => {
    const plan = createBlenderGameAssetJobPlan({ name: "map-kit", kind: "map-blockout", target: "roblox", specPath: "map.json", outputDirectory: "out", gridWidth: 12, gridDepth: 8, mapTileSize: 4, mapWallHeight: 5, mapFeatures: ["ground", "roads", "landmarks"] }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({ name: "map-kit", kind: "map-blockout", target: "roblox", specPath: "map.json", outputDirectory: "out", mapTileSize: 0.1 }, root, script)).toThrow("Map tile size");
    expect(() => createBlenderGameAssetJobPlan({ name: "map-kit", kind: "map-blockout", target: "roblox", specPath: "map.json", outputDirectory: "out", mapFeatures: [] }, root, script)).toThrow("non-empty unique selection");
    expect(() => createBlenderGameAssetJobPlan({ name: "map-kit", kind: "map-blockout", target: "roblox", specPath: "map.json", outputDirectory: "out", mapFeatures: ["roads", "roads"] }, root, script)).toThrow("non-empty unique selection");
  });

  test("validates modular vehicle component selections", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "vehicle-kit", kind: "vehicle-part", target: "fivem", specPath: "vehicle.json", outputDirectory: "out",
      vehicleComponents: ["body", "wheels", "hood", "spoiler"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle-kit", kind: "vehicle-part", target: "fivem", specPath: "vehicle.json", outputDirectory: "out", vehicleComponents: [],
    }, root, script)).toThrow("non-empty unique selection");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle-kit", kind: "vehicle-part", target: "fivem", specPath: "vehicle.json", outputDirectory: "out", vehicleComponents: ["wheels", "wheels"],
    }, root, script)).toThrow("non-empty unique selection");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle-kit", kind: "vehicle-part", target: "fivem", specPath: "vehicle.json", outputDirectory: "out", vehicleComponents: ["engine"] as never,
    }, root, script)).toThrow("non-empty unique selection");
  });

  test("validates configurable vehicle blockout dimensions", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "vehicle", kind: "vehicle-part", target: "fivem", specPath: "vehicle.json", outputDirectory: "out",
      vehicleLength: 4.2, vehicleWidth: 1.9, vehicleHeight: 1.4, wheelRadius: 0.42,
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle", kind: "vehicle-part", target: "fivem", specPath: "vehicle.json", outputDirectory: "out", vehicleLength: 8.1,
    }, root, script)).toThrow("Vehicle length");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle", kind: "vehicle-part", target: "fivem", specPath: "vehicle.json", outputDirectory: "out", wheelRadius: Number.NaN,
    }, root, script)).toThrow("Wheel radius");
  });

  test("validates configurable chain dimensions", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "chain", kind: "chain", target: "fivem",
      specPath: "chain.json", outputDirectory: "out",
      segments: 16, linkRadius: 0.14, linkThickness: 0.04, spacing: 0.2,
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "chain", kind: "chain", target: "fivem",
      specPath: "chain.json", outputDirectory: "out", linkRadius: 0.1, linkThickness: 0.12,
    }, root, script)).toThrow("smaller than its link radius");
    expect(() => createBlenderGameAssetJobPlan({
      name: "chain", kind: "chain", target: "fivem",
      specPath: "chain.json", outputDirectory: "out", spacing: Number.NaN,
    }, root, script)).toThrow("Chain spacing");
  });

  test("validates configurable wearable dimensions", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "hoodie-blockout", kind: "clothing", target: "roblox",
      specPath: "wearables/hoodie.json", outputDirectory: "exports/hoodie",
      torsoWidth: 1.1, torsoDepth: 0.5, torsoHeight: 1.3, sleeveLength: 0.9, sleeveDepth: 0.38,
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "hoodie", kind: "clothing", target: "roblox",
      specPath: "wearable.json", outputDirectory: "out", torsoWidth: 3.1,
    }, root, script)).toThrow("Torso width");
    expect(() => createBlenderGameAssetJobPlan({
      name: "hoodie", kind: "clothing", target: "roblox",
      specPath: "wearable.json", outputDirectory: "out", sleeveDepth: Number.NaN,
    }, root, script)).toThrow("Sleeve depth");
  });

  test("validates clothing silhouette styles", () => {
    for (const clothingStyle of ["shirt", "hoodie", "jacket", "vest"] as const) {
      const plan = createBlenderGameAssetJobPlan({
        name: clothingStyle, kind: "clothing", target: "roblox",
        specPath: "clothing.json", outputDirectory: "out", clothingStyle,
      }, root, script);
      expect(plan.status).toBe("ready-for-approval");
    }
    expect(() => createBlenderGameAssetJobPlan({
      name: "bad", kind: "clothing", target: "fivem",
      specPath: "clothing.json", outputDirectory: "out", clothingStyle: "armor" as never,
    }, root, script)).toThrow("Unsupported clothing style");
  });

  test("validates accessory blockout types and dimensions", () => {
    for (const accessoryType of ["bag", "backpack", "mask", "shoe", "cap"] as const) {
      const plan = createBlenderGameAssetJobPlan({
        name: accessoryType, kind: "accessory", target: "fivem",
        specPath: "accessory.json", outputDirectory: "out",
        accessoryType, accessoryWidth: 0.8, accessoryHeight: 0.9, accessoryDepth: 0.4,
      }, root, script);
      expect(plan.status).toBe("ready-for-approval");
    }
    expect(() => createBlenderGameAssetJobPlan({
      name: "bad", kind: "accessory", target: "roblox",
      specPath: "spec.json", outputDirectory: "out", accessoryType: "helmet" as never,
    }, root, script)).toThrow("Unsupported accessory type");
    expect(() => createBlenderGameAssetJobPlan({
      name: "bad", kind: "accessory", target: "roblox",
      specPath: "spec.json", outputDirectory: "out", accessoryWidth: 2.6,
    }, root, script)).toThrow("Accessory width");
  });

  test("rejects workspace escapes and absolute paths", () => {
    expect(() => createBlenderGameAssetJobPlan({
      name: "bad", kind: "prop", target: "roblox",
      specPath: "../outside.json", outputDirectory: "out",
    }, root, script)).toThrow("inside the selected workspace");
    expect(() => createBlenderGameAssetJobPlan({
      name: "bad", kind: "prop", target: "roblox",
      specPath: "spec.json", outputDirectory: "/outside",
    }, root, script)).toThrow("relative workspace path");
  });

  test("bounds geometry settings and rejects unsafe names", () => {
    expect(() => createBlenderGameAssetJobPlan({
      name: "chain", kind: "chain", target: "generic", specPath: "spec.json",
      outputDirectory: "out", segments: 1000,
    }, root, script)).toThrow("2 to 64");
    expect(() => createBlenderGameAssetJobPlan({
      name: "../oops", kind: "prop", target: "roblox",
      specPath: "spec.json", outputDirectory: "out",
    }, root, script)).toThrow("cannot contain path separators");
  });

  test("requires access gates and security booths for checkpoint barriers", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "vehicle-checkpoint", kind: "map-blockout", target: "fivem",
      specPath: "maps/checkpoint.json", outputDirectory: "exports/checkpoint",
      mapFeatures: ["perimeter", "perimeter-fencing", "access-gates", "security-booths", "checkpoint-barriers"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle-checkpoint", kind: "map-blockout", target: "fivem",
      specPath: "maps/checkpoint.json", outputDirectory: "exports/checkpoint",
      mapFeatures: ["checkpoint-barriers"],
    }, root, script)).toThrow("Checkpoint barriers require access-gates and security-booths features.");
  });

  test("requires perimeter fencing and security booths for checkpoint surveillance", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "checkpoint-surveillance", kind: "map-blockout", target: "fivem",
      specPath: "maps/checkpoint.json", outputDirectory: "exports/checkpoint",
      mapFeatures: ["perimeter", "perimeter-fencing", "security-booths", "checkpoint-surveillance"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "checkpoint-surveillance", kind: "map-blockout", target: "fivem",
      specPath: "maps/checkpoint.json", outputDirectory: "exports/checkpoint",
      mapFeatures: ["checkpoint-surveillance"],
    }, root, script)).toThrow("Checkpoint surveillance requires perimeter-fencing and security-booths features.");
  });

  test("requires loading docks for dock equipment", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-dock-safety", kind: "map-blockout", target: "fivem",
      specPath: "maps/warehouse.json", outputDirectory: "exports/warehouse",
      mapFeatures: ["building", "roads", "loading-docks", "dock-equipment"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-dock-safety", kind: "map-blockout", target: "fivem",
      specPath: "maps/warehouse.json", outputDirectory: "exports/warehouse",
      mapFeatures: ["dock-equipment"],
    }, root, script)).toThrow("Dock equipment requires loading-docks features.");
  });

  test("requires building and roads for forklift props", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-forklift", kind: "map-blockout", target: "fivem",
      specPath: "maps/warehouse.json", outputDirectory: "exports/warehouse",
      mapFeatures: ["building", "roads", "forklift"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-forklift", kind: "map-blockout", target: "fivem",
      specPath: "maps/warehouse.json", outputDirectory: "exports/warehouse",
      mapFeatures: ["forklift"],
    }, root, script)).toThrow("Forklift requires both building and roads features.");
  });

  test("requires building and roads for pallet stacks", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-pallet-storage", kind: "map-blockout", target: "fivem",
      specPath: "maps/warehouse.json", outputDirectory: "exports/warehouse",
      mapFeatures: ["building", "roads", "pallet-stacks"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-pallet-storage", kind: "map-blockout", target: "fivem",
      specPath: "maps/warehouse.json", outputDirectory: "exports/warehouse",
      mapFeatures: ["pallet-stacks"],
    }, root, script)).toThrow("Pallet stacks require both building and roads features.");
  });

  test("requires building and roads for industrial containers", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-waste-yard", kind: "map-blockout", target: "fivem",
      specPath: "maps/warehouse.json", outputDirectory: "exports/warehouse",
      mapFeatures: ["building", "roads", "industrial-containers"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-waste-yard", kind: "map-blockout", target: "fivem",
      specPath: "maps/warehouse.json", outputDirectory: "exports/warehouse",
      mapFeatures: ["industrial-containers"],
    }, root, script)).toThrow("Industrial containers require both building and roads features.");
  });

  test("requires perimeter fencing for security booths", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "guard-shack", kind: "map-blockout", target: "fivem",
      specPath: "maps/yard.json", outputDirectory: "exports/yard",
      mapFeatures: ["perimeter", "perimeter-fencing", "security-booths"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "guard-shack", kind: "map-blockout", target: "fivem",
      specPath: "maps/yard.json", outputDirectory: "exports/yard",
      mapFeatures: ["security-booths"],
    }, root, script)).toThrow("Security booths require the perimeter-fencing feature.");
  });

  test("rejects relative generator paths and unknown targets", () => {
    expect(() => createBlenderGameAssetJobPlan({
      name: "prop", kind: "prop", target: "roblox",
      specPath: "spec.json", outputDirectory: "out",
    }, root, "generator.py")).toThrow("must be absolute");
    expect(() => createBlenderGameAssetJobPlan({
      name: "prop", kind: "prop", target: "source" as never,
      specPath: "spec.json", outputDirectory: "out",
    }, root, script)).toThrow("Unsupported game target");
  });
  test("requires building and roads for warehouse handling equipment", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-handling", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-handling"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-handling", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-handling"],
    }, root, script)).toThrow("Warehouse handling equipment requires both building and roads features.");
  });
  test("requires building and roads for warehouse mezzanine", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-mezzanine", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-mezzanine"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-mezzanine", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-mezzanine"],
    }, root, script)).toThrow("Warehouse mezzanine requires both building and roads features.");
  });
  test("requires building and roads for warehouse racking", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-racking", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-racking"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-racking", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-racking"],
    }, root, script)).toThrow("Warehouse racking requires both building and roads features.");
  });
  test("requires building and roads for warehouse conveyor equipment", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-conveyor", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-conveyor"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-conveyor", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-conveyor"],
    }, root, script)).toThrow("Warehouse conveyor equipment requires both building and roads features.");
  });
  test("requires building and roads for warehouse safety equipment", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-safety", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-safety"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-safety", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-safety"],
    }, root, script)).toThrow("Warehouse safety equipment requires both building and roads features.");
  });
  test("requires building and roads for warehouse trailer staging", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-trailer-staging", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-trailer-staging"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-trailer-staging", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-trailer-staging"],
    }, root, script)).toThrow("Warehouse trailer staging requires both building and roads features.");
  });

  test("requires building and roads for warehouse parcel sorter", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-parcel-sorter", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-parcel-sorter"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-parcel-sorter", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-parcel-sorter"],
    }, root, script)).toThrow("Warehouse parcel sorter requires both building and roads features.");
  });

  test("requires building and roads for warehouse dispatch", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-dispatch", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-dispatch"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-dispatch", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-dispatch"],
    }, root, script)).toThrow("Warehouse dispatch requires both building and roads features.");
  });

  test("requires building and roads for warehouse inventory", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-inventory", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-inventory"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-inventory", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-inventory"],
    }, root, script)).toThrow("Warehouse inventory requires both building and roads features.");
  });

  test("requires building and roads for warehouse cold storage", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-cold-storage", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-cold-storage"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-cold-storage", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-cold-storage"],
    }, root, script)).toThrow("Warehouse cold storage requires both building and roads features.");
  });

  test("requires building and roads for warehouse maintenance", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-maintenance", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-maintenance"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-maintenance", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-maintenance"],
    }, root, script)).toThrow("Warehouse maintenance requires both building and roads features.");
  });

  test("requires building and roads for warehouse staff amenities", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-staff-amenities", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-staff-amenities"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-staff-amenities", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-staff-amenities"],
    }, root, script)).toThrow("Warehouse staff amenities require both building and roads features.");
  });

  test("requires building and roads for warehouse quality control", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-quality-control", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-quality-control"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-quality-control", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-quality-control"],
    }, root, script)).toThrow("Warehouse quality control requires both building and roads features.");
  });

  test("requires building and roads for warehouse access control", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-access-control", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-access-control"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-access-control", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-access-control"],
    }, root, script)).toThrow("Warehouse access control requires both building and roads features.");
  });

  test("requires building and roads for warehouse battery charging", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-battery-charging", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-battery-charging"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-battery-charging", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-battery-charging"],
    }, root, script)).toThrow("Warehouse battery charging requires both building and roads features.");
  });

  test("requires building and roads for warehouse network infrastructure", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-network", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-network"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-network", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-network"],
    }, root, script)).toThrow("Warehouse network infrastructure requires both building and roads features.");
  });

  test("requires building and roads for warehouse electrical infrastructure", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-electrical", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-electrical"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-electrical", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-electrical"],
    }, root, script)).toThrow("Warehouse electrical infrastructure requires both building and roads features.");
  });

  test("requires building and roads for warehouse fire suppression", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-fire-suppression", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-fire-suppression"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-fire-suppression", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-fire-suppression"],
    }, root, script)).toThrow("Warehouse fire suppression requires both building and roads features.");
  });

  test("requires building and roads for warehouse HVAC", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-hvac", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-hvac"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-hvac", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-hvac"],
    }, root, script)).toThrow("Warehouse HVAC requires both building and roads features.");
  });

  test("requires building and roads for warehouse water utilities", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-water-utilities", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-water-utilities"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-water-utilities", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-water-utilities"],
    }, root, script)).toThrow("Warehouse water utilities require both building and roads features.");
  });

  test("requires building and roads for warehouse security systems", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-security-systems", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-security-systems"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-security-systems", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-security-systems"],
    }, root, script)).toThrow("Warehouse security systems require both building and roads features.");
  });

  test("requires building and roads for warehouse packaging line", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-packaging-line", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-packaging-line"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-packaging-line", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-packaging-line"],
    }, root, script)).toThrow("Warehouse packaging line requires both building and roads features.");
  });

  test("requires building and roads for warehouse returns processing", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-returns-processing", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["building", "roads", "warehouse-returns-processing"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-returns-processing", kind: "map-blockout", target: "fivem",
      specPath: "warehouse.json", outputDirectory: "out",
      mapFeatures: ["warehouse-returns-processing"],
    }, root, script)).toThrow("Warehouse returns processing requires both building and roads features.");
  });

  test("requires roads and sidewalks for urban street market", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "urban-street-market", kind: "map-blockout", target: "roblox",
      specPath: "market.json", outputDirectory: "out",
      mapFeatures: ["roads", "sidewalks", "urban-street-market"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "urban-street-market", kind: "map-blockout", target: "roblox",
      specPath: "market.json", outputDirectory: "out",
      mapFeatures: ["urban-street-market"],
    }, root, script)).toThrow("Urban street market requires both roads and sidewalks features.");
  });

  test("requires roads and terrain for rural farmstead", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "rural-farmstead", kind: "map-blockout", target: "rust",
      specPath: "farm.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "rural-farmstead"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "rural-farmstead", kind: "map-blockout", target: "rust",
      specPath: "farm.json", outputDirectory: "out",
      mapFeatures: ["rural-farmstead"],
    }, root, script)).toThrow("Rural farmstead requires both roads and terrain features.");
  });

  test("requires roads and terrain for urban construction site", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "urban-construction-site", kind: "map-blockout", target: "fivem",
      specPath: "site.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "urban-construction-site"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "urban-construction-site", kind: "map-blockout", target: "fivem",
      specPath: "site.json", outputDirectory: "out",
      mapFeatures: ["urban-construction-site"],
    }, root, script)).toThrow("Urban construction site requires both roads and terrain features.");
  });

  test("requires roads and building for vehicle service garage", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "vehicle-service-garage", kind: "map-blockout", target: "fivem",
      specPath: "garage.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "vehicle-service-garage"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle-service-garage", kind: "map-blockout", target: "fivem",
      specPath: "garage.json", outputDirectory: "out",
      mapFeatures: ["vehicle-service-garage"],
    }, root, script)).toThrow("Vehicle service garage requires both roads and building features.");
  });

  test("requires roads and building for vehicle dealership showroom", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "vehicle-dealership-showroom", kind: "map-blockout", target: "fivem",
      specPath: "showroom.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "vehicle-dealership-showroom"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle-dealership-showroom", kind: "map-blockout", target: "fivem",
      specPath: "showroom.json", outputDirectory: "out",
      mapFeatures: ["vehicle-dealership-showroom"],
    }, root, script)).toThrow("Vehicle dealership showroom requires both roads and building features.");
  });

  test("requires roads and building for community recreation center", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "community-recreation-center", kind: "map-blockout", target: "roblox",
      specPath: "recreation-center.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "community-recreation-center"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "community-recreation-center", kind: "map-blockout", target: "roblox",
      specPath: "recreation-center.json", outputDirectory: "out",
      mapFeatures: ["community-recreation-center"],
    }, root, script)).toThrow("Community recreation center requires both roads and building features.");
  });

  test("requires roads, terrain, and building for airport terminal", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "airport-terminal", kind: "map-blockout", target: "roblox",
      specPath: "airport.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "airport-terminal"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "airport-terminal", kind: "map-blockout", target: "roblox",
      specPath: "airport.json", outputDirectory: "out",
      mapFeatures: ["airport-terminal"],
    }, root, script)).toThrow("Airport terminal requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for electrical substation", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "electrical-substation", kind: "map-blockout", target: "fivem",
      specPath: "electrical-substation.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "electrical-substation"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "electrical-substation", kind: "map-blockout", target: "fivem",
      specPath: "electrical-substation.json", outputDirectory: "out",
      mapFeatures: ["electrical-substation"],
    }, root, script)).toThrow("Electrical substation requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for wastewater treatment plant", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "wastewater-treatment-plant", kind: "map-blockout", target: "fivem",
      specPath: "wastewater-treatment-plant.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "wastewater-treatment-plant"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "wastewater-treatment-plant", kind: "map-blockout", target: "fivem",
      specPath: "wastewater-treatment-plant.json", outputDirectory: "out",
      mapFeatures: ["wastewater-treatment-plant"],
    }, root, script)).toThrow("Wastewater treatment plant requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for cold storage distribution center", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "cold-storage-distribution-center", kind: "map-blockout", target: "fivem",
      specPath: "cold-storage-distribution-center.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "cold-storage-distribution-center"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "cold-storage-distribution-center", kind: "map-blockout", target: "fivem",
      specPath: "cold-storage-distribution-center.json", outputDirectory: "out",
      mapFeatures: ["cold-storage-distribution-center"],
    }, root, script)).toThrow("Cold storage distribution center requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for warehouse fulfillment center", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "warehouse-fulfillment-center", kind: "map-blockout", target: "fivem",
      specPath: "warehouse-fulfillment-center.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "warehouse-fulfillment-center"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "warehouse-fulfillment-center", kind: "map-blockout", target: "fivem",
      specPath: "warehouse-fulfillment-center.json", outputDirectory: "out",
      mapFeatures: ["warehouse-fulfillment-center"],
    }, root, script)).toThrow("Warehouse fulfillment center requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for regional distribution hub", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "regional-distribution-hub", kind: "map-blockout", target: "fivem",
      specPath: "regional-distribution-hub.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "regional-distribution-hub"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "regional-distribution-hub", kind: "map-blockout", target: "fivem",
      specPath: "regional-distribution-hub.json", outputDirectory: "out",
      mapFeatures: ["regional-distribution-hub"],
    }, root, script)).toThrow("Regional distribution hub requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for truck freight terminal", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "truck-freight-terminal", kind: "map-blockout", target: "fivem",
      specPath: "truck-freight-terminal.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "truck-freight-terminal"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "truck-freight-terminal", kind: "map-blockout", target: "fivem",
      specPath: "truck-freight-terminal.json", outputDirectory: "out",
      mapFeatures: ["truck-freight-terminal"],
    }, root, script)).toThrow("Truck freight terminal requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for intermodal rail yard", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "intermodal-rail-yard", kind: "map-blockout", target: "fivem",
      specPath: "intermodal-rail-yard.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "intermodal-rail-yard"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "intermodal-rail-yard", kind: "map-blockout", target: "fivem",
      specPath: "intermodal-rail-yard.json", outputDirectory: "out",
      mapFeatures: ["intermodal-rail-yard"],
    }, root, script)).toThrow("Intermodal rail yard requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for container port terminal", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "container-port-terminal", kind: "map-blockout", target: "fivem",
      specPath: "container-port-terminal.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "container-port-terminal"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "container-port-terminal", kind: "map-blockout", target: "fivem",
      specPath: "container-port-terminal.json", outputDirectory: "out",
      mapFeatures: ["container-port-terminal"],
    }, root, script)).toThrow("Container port terminal requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for ferry terminal", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "ferry-terminal", kind: "map-blockout", target: "fivem",
      specPath: "ferry-terminal.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "ferry-terminal"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "ferry-terminal", kind: "map-blockout", target: "fivem",
      specPath: "ferry-terminal.json", outputDirectory: "out",
      mapFeatures: ["ferry-terminal"],
    }, root, script)).toThrow("Ferry terminal requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for railway station", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "railway-station", kind: "map-blockout", target: "unity",
      specPath: "railway-station.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "railway-station"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "railway-station", kind: "map-blockout", target: "unity",
      specPath: "railway-station.json", outputDirectory: "out",
      mapFeatures: ["railway-station"],
    }, root, script)).toThrow("Railway station requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for marina", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "marina", kind: "map-blockout", target: "fivem",
      specPath: "marina.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "marina"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "marina", kind: "map-blockout", target: "fivem",
      specPath: "marina.json", outputDirectory: "out",
      mapFeatures: ["marina"],
    }, root, script)).toThrow("Marina requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for campground", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "campground", kind: "map-blockout", target: "fivem",
      specPath: "campground.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "campground"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "campground", kind: "map-blockout", target: "fivem",
      specPath: "campground.json", outputDirectory: "out",
      mapFeatures: ["campground"],
    }, root, script)).toThrow("Campground requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for outdoor sports complex", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "outdoor-sports-complex", kind: "map-blockout", target: "fivem",
      specPath: "sports-complex.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "outdoor-sports-complex"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "outdoor-sports-complex", kind: "map-blockout", target: "fivem",
      specPath: "sports-complex.json", outputDirectory: "out",
      mapFeatures: ["outdoor-sports-complex"],
    }, root, script)).toThrow("Outdoor sports complex requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for community aquatic center", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "community-aquatic-center", kind: "map-blockout", target: "fivem",
      specPath: "aquatic-center.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "community-aquatic-center"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "community-aquatic-center", kind: "map-blockout", target: "fivem",
      specPath: "aquatic-center.json", outputDirectory: "out",
      mapFeatures: ["community-aquatic-center"],
    }, root, script)).toThrow("Community aquatic center requires roads, terrain, and building features.");
  });

  test("requires roads and terrain for outdoor amphitheater", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "outdoor-amphitheater", kind: "map-blockout", target: "fivem",
      specPath: "amphitheater.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "outdoor-amphitheater"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "outdoor-amphitheater", kind: "map-blockout", target: "fivem",
      specPath: "amphitheater.json", outputDirectory: "out",
      mapFeatures: ["outdoor-amphitheater"],
    }, root, script)).toThrow("Outdoor amphitheater requires both roads and terrain features.");
  });

  test("requires roads and sidewalks for urban skate park", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "urban-skate-park", kind: "map-blockout", target: "fivem",
      specPath: "skate-park.json", outputDirectory: "out",
      mapFeatures: ["roads", "sidewalks", "urban-skate-park"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "urban-skate-park", kind: "map-blockout", target: "fivem",
      specPath: "skate-park.json", outputDirectory: "out",
      mapFeatures: ["urban-skate-park"],
    }, root, script)).toThrow("Urban skate park requires both roads and sidewalks features.");
  });

  test("requires roads and sidewalks for urban public park", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "urban-public-park", kind: "map-blockout", target: "roblox",
      specPath: "park.json", outputDirectory: "out",
      mapFeatures: ["roads", "sidewalks", "urban-public-park"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "urban-public-park", kind: "map-blockout", target: "roblox",
      specPath: "park.json", outputDirectory: "out",
      mapFeatures: ["urban-public-park"],
    }, root, script)).toThrow("Urban public park requires both roads and sidewalks features.");
  });

  test("requires roads and building for fire-rescue station", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "fire-rescue-station", kind: "map-blockout", target: "fivem",
      specPath: "fire-station.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "fire-rescue-station"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "fire-rescue-station", kind: "map-blockout", target: "fivem",
      specPath: "fire-station.json", outputDirectory: "out",
      mapFeatures: ["fire-rescue-station"],
    }, root, script)).toThrow("Fire-rescue station requires both roads and building features.");
  });

  test("requires roads and building for public transit terminal", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "public-transit-terminal", kind: "map-blockout", target: "fivem",
      specPath: "transit-terminal.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "public-transit-terminal"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "public-transit-terminal", kind: "map-blockout", target: "fivem",
      specPath: "transit-terminal.json", outputDirectory: "out",
      mapFeatures: ["public-transit-terminal"],
    }, root, script)).toThrow("Public transit terminal requires both roads and building features.");
  });

  test("requires roads and building for multistorey parking garage", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "multistorey-parking-garage", kind: "map-blockout", target: "fivem",
      specPath: "parking-garage.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "multistorey-parking-garage"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "multistorey-parking-garage", kind: "map-blockout", target: "fivem",
      specPath: "parking-garage.json", outputDirectory: "out",
      mapFeatures: ["multistorey-parking-garage"],
    }, root, script)).toThrow("Multistorey parking garage requires both roads and building features.");
  });

  test("requires roads and perimeter fencing for vehicle impound yard", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "vehicle-impound-yard", kind: "map-blockout", target: "fivem",
      specPath: "impound-yard.json", outputDirectory: "out",
      mapFeatures: ["roads", "perimeter", "perimeter-fencing", "vehicle-impound-yard"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle-impound-yard", kind: "map-blockout", target: "fivem",
      specPath: "impound-yard.json", outputDirectory: "out",
      mapFeatures: ["vehicle-impound-yard"],
    }, root, script)).toThrow("Vehicle impound yard requires roads, perimeter, and perimeter-fencing features.");
  });

  test("requires roads and building for vehicle rental depot", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "vehicle-rental-depot", kind: "map-blockout", target: "fivem",
      specPath: "rental-depot.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "vehicle-rental-depot"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "vehicle-rental-depot", kind: "map-blockout", target: "fivem",
      specPath: "rental-depot.json", outputDirectory: "out",
      mapFeatures: ["vehicle-rental-depot"],
    }, root, script)).toThrow("Vehicle rental depot requires both roads and building features.");
  });

  test("requires roads and building for urban apartment complex", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "urban-apartment-complex", kind: "map-blockout", target: "fivem",
      specPath: "apartments.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "urban-apartment-complex"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "urban-apartment-complex", kind: "map-blockout", target: "fivem",
      specPath: "apartments.json", outputDirectory: "out",
      mapFeatures: ["urban-apartment-complex"],
    }, root, script)).toThrow("Urban apartment complex requires both roads and building features.");
  });

  test("requires roads and building for roadside motel", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "roadside-motel", kind: "map-blockout", target: "fivem",
      specPath: "motel.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "roadside-motel"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "roadside-motel", kind: "map-blockout", target: "fivem",
      specPath: "motel.json", outputDirectory: "out",
      mapFeatures: ["roadside-motel"],
    }, root, script)).toThrow("Roadside motel requires both roads and building features.");
  });

  test("requires roads and building for urban car wash", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "urban-car-wash", kind: "map-blockout", target: "fivem",
      specPath: "car-wash.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "urban-car-wash"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "urban-car-wash", kind: "map-blockout", target: "fivem",
      specPath: "car-wash.json", outputDirectory: "out",
      mapFeatures: ["urban-car-wash"],
    }, root, script)).toThrow("Urban car wash requires both roads and building features.");
  });

  test("requires roads and building for roadside fuel station", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "roadside-fuel-station", kind: "map-blockout", target: "fivem",
      specPath: "fuel-station.json", outputDirectory: "out",
      mapFeatures: ["roads", "building", "roadside-fuel-station"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "roadside-fuel-station", kind: "map-blockout", target: "fivem",
      specPath: "fuel-station.json", outputDirectory: "out",
      mapFeatures: ["roadside-fuel-station"],
    }, root, script)).toThrow("Roadside fuel station requires both roads and building features.");
  });

  test("requires roads, terrain, and building for solar farm", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "solar-farm", kind: "map-blockout", target: "fivem",
      specPath: "solar-farm.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "solar-farm"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "solar-farm", kind: "map-blockout", target: "fivem",
      specPath: "solar-farm.json", outputDirectory: "out",
      mapFeatures: ["solar-farm"],
    }, root, script)).toThrow("Solar farm requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for wind farm", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "wind-farm", kind: "map-blockout", target: "fivem",
      specPath: "wind-farm.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "wind-farm"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "wind-farm", kind: "map-blockout", target: "fivem",
      specPath: "wind-farm.json", outputDirectory: "out",
      mapFeatures: ["wind-farm"],
    }, root, script)).toThrow("Wind farm requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for geothermal plant", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "geothermal-plant", kind: "map-blockout", target: "fivem",
      specPath: "geothermal-plant.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "geothermal-plant"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "geothermal-plant", kind: "map-blockout", target: "fivem",
      specPath: "geothermal-plant.json", outputDirectory: "out",
      mapFeatures: ["geothermal-plant"],
    }, root, script)).toThrow("Geothermal plant requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for hydroelectric dam", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "hydroelectric-dam", kind: "map-blockout", target: "fivem",
      specPath: "hydroelectric-dam.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "hydroelectric-dam"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "hydroelectric-dam", kind: "map-blockout", target: "fivem",
      specPath: "hydroelectric-dam.json", outputDirectory: "out",
      mapFeatures: ["hydroelectric-dam"],
    }, root, script)).toThrow("Hydroelectric dam requires roads, terrain, and building features.");
  });

  test("requires roads, terrain, and building for water treatment plant", () => {
    const plan = createBlenderGameAssetJobPlan({
      name: "water-treatment-plant", kind: "map-blockout", target: "fivem",
      specPath: "water-treatment-plant.json", outputDirectory: "out",
      mapFeatures: ["roads", "terrain", "building", "water-treatment-plant"],
    }, root, script);
    expect(plan.status).toBe("ready-for-approval");
    expect(() => createBlenderGameAssetJobPlan({
      name: "water-treatment-plant", kind: "map-blockout", target: "fivem",
      specPath: "water-treatment-plant.json", outputDirectory: "out",
      mapFeatures: ["water-treatment-plant"],
    }, root, script)).toThrow("Water treatment plant requires roads, terrain, and building features.");
  });

});