import { isAbsolute, normalize, relative, resolve, sep } from "node:path";

export type GameAssetKind = "weapon-prop" | "prop" | "map-blockout" | "chain" | "clothing" | "foliage" | "vehicle-part" | "accessory";
export type GameAssetTarget = "roblox" | "fivem" | "rust" | "unity" | "unreal" | "generic";

export interface BlenderGameAssetRequest {
  name: string;
  kind: GameAssetKind;
  target: GameAssetTarget;
  specPath: string;
  outputDirectory: string;
  segments?: number;
  linkRadius?: number;
  linkThickness?: number;
  spacing?: number;
  gridWidth?: number;
  gridDepth?: number;
  torsoWidth?: number;
  torsoDepth?: number;
  torsoHeight?: number;
  sleeveLength?: number;
  sleeveDepth?: number;
  clothingStyle?: "shirt" | "hoodie" | "jacket" | "vest";
  accessoryType?: "bag" | "backpack" | "mask" | "shoe" | "cap";
  accessoryWidth?: number;
  accessoryHeight?: number;
  accessoryDepth?: number;
  vehicleLength?: number;
  vehicleWidth?: number;
  vehicleHeight?: number;
  wheelRadius?: number;
  vehicleComponents?: ("body" | "cabin" | "wheels" | "doors" | "hood" | "bumpers" | "spoiler" | "lights")[];
  mapTileSize?: number;
  mapWallHeight?: number;
  buildingFloors?: number;
  mapFeatures?: ("ground" | "perimeter" | "roads" | "landmarks" | "building" | "rooms" | "stairs" | "doors" | "windows" | "terrain" | "roof" | "ramps" | "sidewalks" | "road-markings" | "crosswalks" | "streetlights" | "traffic-lights" | "bus-stops" | "parking" | "road-signs" | "road-barriers" | "street-furniture" | "utility-infrastructure" | "perimeter-fencing" | "loading-docks" | "access-gates" | "security-booths" | "checkpoint-barriers" | "checkpoint-kiosk" | "checkpoint-surveillance" | "industrial-containers" | "pallet-stacks" | "forklift" | "dock-equipment" | "warehouse-racking" | "warehouse-mezzanine" | "warehouse-handling" | "warehouse-conveyor" | "warehouse-safety" | "warehouse-trailer-staging" | "warehouse-parcel-sorter" | "warehouse-dispatch" | "warehouse-inventory" | "warehouse-cold-storage" | "warehouse-maintenance" | "warehouse-staff-amenities" | "warehouse-quality-control" | "warehouse-access-control" | "warehouse-battery-charging" | "warehouse-fire-suppression" | "warehouse-electrical" | "warehouse-network" | "warehouse-hvac" | "warehouse-water-utilities" | "warehouse-security-systems" | "warehouse-packaging-line" | "warehouse-returns-processing" | "urban-street-market" | "rural-farmstead" | "urban-construction-site" | "vehicle-service-garage" | "vehicle-dealership-showroom" | "roadside-fuel-station" | "urban-car-wash" | "roadside-motel" | "urban-apartment-complex" | "vehicle-rental-depot" | "vehicle-impound-yard" | "multistorey-parking-garage" | "public-transit-terminal" | "fire-rescue-station" | "urban-public-park" | "urban-skate-park" | "community-recreation-center" | "outdoor-amphitheater" | "community-aquatic-center" | "outdoor-sports-complex" | "campground" | "airport-terminal" | "marina" | "railway-station" | "ferry-terminal" | "container-port-terminal" | "intermodal-rail-yard" | "truck-freight-terminal" | "regional-distribution-hub" | "warehouse-fulfillment-center" | "cold-storage-distribution-center" | "wastewater-treatment-plant" | "electrical-substation" | "solar-farm" | "wind-farm" | "geothermal-plant" | "hydroelectric-dam" | "water-treatment-plant")[];
}

export interface BlenderGameAssetJobPlan {
  status: "ready-for-approval";
  approvalRequired: true;
  executable: "blender";
  args: string[];
  summary: string;
  outputs: string[];
  limitations: string[];
}

const KINDS = new Set<GameAssetKind>(["weapon-prop", "prop", "map-blockout", "chain", "clothing", "foliage", "vehicle-part", "accessory"]);
const TARGETS = new Set<GameAssetTarget>(["roblox", "fivem", "rust", "unity", "unreal", "generic"]);

function workspacePath(root: string, value: string, label: string): string {
  if (!value.trim() || value.length > 512 || isAbsolute(value)) throw new Error(label + " must be a relative workspace path.");
  const resolved = resolve(root, normalize(value));
  const rel = relative(resolve(root), resolved);
  if (!rel || rel === "." || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) {
    throw new Error(label + " must stay inside the selected workspace.");
  }
  return resolved;
}

/** Creates an approval-gated Blender CLI plan. It never launches Blender or writes files. */
export function createBlenderGameAssetJobPlan(
  input: BlenderGameAssetRequest,
  workspaceRoot: string,
  generatorScriptPath: string,
): BlenderGameAssetJobPlan {
  if (!input || typeof input !== "object") throw new Error("Asset request is required.");
  if (typeof input.name !== "string" || !input.name.trim() || input.name.length > 80 || /[\\/\0]/.test(input.name)) {
    throw new Error("Asset name must be 1–80 characters and cannot contain path separators.");
  }
  if (!KINDS.has(input.kind)) throw new Error("Unsupported game asset kind.");
  if (!TARGETS.has(input.target)) throw new Error("Unsupported game target.");
  const specPath = workspacePath(workspaceRoot, input.specPath, "Asset spec path");
  const outputDirectory = workspacePath(workspaceRoot, input.outputDirectory, "Output directory");
  if (input.segments !== undefined && (!Number.isInteger(input.segments) || input.segments < 2 || input.segments > 64)) {
    throw new Error("Chain segments must be an integer from 2 to 64.");
  }
  for (const [label, value] of [["Chain link radius", input.linkRadius], ["Chain link thickness", input.linkThickness], ["Chain spacing", input.spacing]] as const) {
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 0.5)) throw new Error(label + " must be a finite number greater than 0 and no greater than 0.5.");
  }
  if (input.linkRadius !== undefined && input.linkThickness !== undefined && input.linkThickness >= input.linkRadius) throw new Error("Chain link thickness must be smaller than its link radius.");
  for (const [label, value] of [["Grid width", input.gridWidth], ["Grid depth", input.gridDepth]] as const) {
    if (value !== undefined && (!Number.isInteger(value) || value < 2 || value > 32)) throw new Error(label + " must be an integer from 2 to 32.");
  }
  for (const [label, value] of [["Map tile size", input.mapTileSize], ["Map wall height", input.mapWallHeight]] as const) {
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0.5 || value > 10)) throw new Error(label + " must be a finite number from 0.5 to 10.");
  }
  if (input.buildingFloors !== undefined && (!Number.isInteger(input.buildingFloors) || input.buildingFloors < 1 || input.buildingFloors > 5)) throw new Error("Building floors must be an integer from 1 to 5.");
  if (input.mapFeatures !== undefined) {
    const allowed = new Set(["ground", "perimeter", "roads", "landmarks", "building", "rooms", "stairs", "doors", "windows", "terrain", "roof", "ramps", "sidewalks", "road-markings", "crosswalks", "streetlights", "traffic-lights", "bus-stops", "parking", "road-signs", "road-barriers", "street-furniture", "utility-infrastructure", "perimeter-fencing", "loading-docks", "access-gates", "security-booths", "checkpoint-barriers", "checkpoint-kiosk", "checkpoint-surveillance", "industrial-containers", "pallet-stacks", "forklift", "dock-equipment", "warehouse-racking", "warehouse-mezzanine", "warehouse-handling", "warehouse-conveyor", "warehouse-safety", "warehouse-trailer-staging", "warehouse-parcel-sorter", "warehouse-dispatch", "warehouse-inventory", "warehouse-cold-storage", "warehouse-maintenance", "warehouse-staff-amenities", "warehouse-quality-control", "warehouse-access-control", "warehouse-battery-charging", "warehouse-fire-suppression", "warehouse-electrical", "warehouse-network", "warehouse-hvac", "warehouse-water-utilities", "warehouse-security-systems", "warehouse-packaging-line", "warehouse-returns-processing", "urban-street-market", "rural-farmstead", "urban-construction-site", "vehicle-service-garage", "vehicle-dealership-showroom", "roadside-fuel-station", "urban-car-wash", "roadside-motel", "urban-apartment-complex", "vehicle-rental-depot", "vehicle-impound-yard", "multistorey-parking-garage", "public-transit-terminal", "fire-rescue-station", "urban-public-park", "urban-skate-park", "community-recreation-center", "outdoor-amphitheater", "community-aquatic-center", "outdoor-sports-complex", "campground", "airport-terminal", "marina", "railway-station", "ferry-terminal", "container-port-terminal", "intermodal-rail-yard", "truck-freight-terminal", "regional-distribution-hub", "warehouse-fulfillment-center", "cold-storage-distribution-center", "wastewater-treatment-plant", "electrical-substation", "solar-farm", "wind-farm", "geothermal-plant", "hydroelectric-dam", "water-treatment-plant"]);
    if (!Array.isArray(input.mapFeatures) || input.mapFeatures.length === 0 || input.mapFeatures.length > 94 || input.mapFeatures.some((part) => typeof part !== "string" || !allowed.has(part)) || new Set(input.mapFeatures).size !== input.mapFeatures.length) throw new Error("Map features must be a non-empty unique selection of supported features.");
    if (input.mapFeatures.includes("road-markings") && !input.mapFeatures.includes("roads")) throw new Error("Road markings require the roads feature.");
    if (input.mapFeatures.includes("crosswalks") && !input.mapFeatures.includes("roads")) throw new Error("Crosswalks require the roads feature.");
    if (input.mapFeatures.includes("streetlights") && !input.mapFeatures.includes("sidewalks")) throw new Error("Streetlights require the sidewalks feature.");
    if (input.mapFeatures.includes("traffic-lights") && !input.mapFeatures.includes("roads")) throw new Error("Traffic lights require the roads feature.");
    if (input.mapFeatures.includes("bus-stops") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("sidewalks"))) throw new Error("Bus stops require both roads and sidewalks features.");
    if (input.mapFeatures.includes("parking") && !input.mapFeatures.includes("roads")) throw new Error("Parking requires the roads feature.");
    if (input.mapFeatures.includes("road-signs") && !input.mapFeatures.includes("roads")) throw new Error("Road signs require the roads feature.");
    if (input.mapFeatures.includes("road-barriers") && !input.mapFeatures.includes("roads")) throw new Error("Road barriers require the roads feature.");
    if (input.mapFeatures.includes("street-furniture") && !input.mapFeatures.includes("sidewalks")) throw new Error("Street furniture requires the sidewalks feature.");
    if (input.mapFeatures.includes("utility-infrastructure") && !input.mapFeatures.includes("roads")) throw new Error("Utility infrastructure requires the roads feature.");
    if (input.mapFeatures.includes("perimeter-fencing") && !input.mapFeatures.includes("perimeter")) throw new Error("Perimeter fencing requires the perimeter feature.");
    if (input.mapFeatures.includes("loading-docks") && !input.mapFeatures.includes("building")) throw new Error("Loading docks require the building feature.");
    if (input.mapFeatures.includes("access-gates") && !input.mapFeatures.includes("perimeter-fencing")) throw new Error("Access gates require the perimeter-fencing feature.");
    if (input.mapFeatures.includes("security-booths") && !input.mapFeatures.includes("perimeter-fencing")) throw new Error("Security booths require the perimeter-fencing feature.");
    if (input.mapFeatures.includes("checkpoint-barriers") && (!input.mapFeatures.includes("access-gates") || !input.mapFeatures.includes("security-booths"))) throw new Error("Checkpoint barriers require access-gates and security-booths features.");
    if (input.mapFeatures.includes("checkpoint-kiosk") && (!input.mapFeatures.includes("access-gates") || !input.mapFeatures.includes("security-booths"))) throw new Error("Checkpoint kiosk requires access-gates and security-booths features.");
    if (input.mapFeatures.includes("checkpoint-surveillance") && (!input.mapFeatures.includes("perimeter-fencing") || !input.mapFeatures.includes("security-booths"))) throw new Error("Checkpoint surveillance requires perimeter-fencing and security-booths features.");
    if (input.mapFeatures.includes("industrial-containers") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Industrial containers require both building and roads features.");
    if (input.mapFeatures.includes("pallet-stacks") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Pallet stacks require both building and roads features.");
    if (input.mapFeatures.includes("forklift") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Forklift requires both building and roads features.");
    if (input.mapFeatures.includes("dock-equipment") && !input.mapFeatures.includes("loading-docks")) throw new Error("Dock equipment requires loading-docks features.");
    if (input.mapFeatures.includes("warehouse-racking") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse racking requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-mezzanine") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse mezzanine requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-handling") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse handling equipment requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-conveyor") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse conveyor equipment requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-safety") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse safety equipment requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-trailer-staging") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse trailer staging requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-parcel-sorter") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse parcel sorter requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-dispatch") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse dispatch requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-inventory") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse inventory requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-cold-storage") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse cold storage requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-maintenance") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse maintenance requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-staff-amenities") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse staff amenities require both building and roads features.");
    if (input.mapFeatures.includes("warehouse-quality-control") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse quality control requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-access-control") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse access control requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-battery-charging") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse battery charging requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-fire-suppression") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse fire suppression requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-electrical") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse electrical infrastructure requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-network") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse network infrastructure requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-hvac") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse HVAC requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-water-utilities") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse water utilities require both building and roads features.");
    if (input.mapFeatures.includes("warehouse-security-systems") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse security systems require both building and roads features.");
    if (input.mapFeatures.includes("warehouse-packaging-line") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse packaging line requires both building and roads features.");
    if (input.mapFeatures.includes("warehouse-returns-processing") && (!input.mapFeatures.includes("building") || !input.mapFeatures.includes("roads"))) throw new Error("Warehouse returns processing requires both building and roads features.");
    if (input.mapFeatures.includes("urban-street-market") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("sidewalks"))) throw new Error("Urban street market requires both roads and sidewalks features.");
    if (input.mapFeatures.includes("rural-farmstead") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain"))) throw new Error("Rural farmstead requires both roads and terrain features.");
    if (input.mapFeatures.includes("urban-construction-site") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain"))) throw new Error("Urban construction site requires both roads and terrain features.");
    if (input.mapFeatures.includes("vehicle-service-garage") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Vehicle service garage requires both roads and building features.");
    if (input.mapFeatures.includes("vehicle-dealership-showroom") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Vehicle dealership showroom requires both roads and building features.");
    if (input.mapFeatures.includes("roadside-fuel-station") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Roadside fuel station requires both roads and building features.");
    if (input.mapFeatures.includes("urban-car-wash") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Urban car wash requires both roads and building features.");
    if (input.mapFeatures.includes("roadside-motel") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Roadside motel requires both roads and building features.");
    if (input.mapFeatures.includes("urban-apartment-complex") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Urban apartment complex requires both roads and building features.");
    if (input.mapFeatures.includes("vehicle-rental-depot") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Vehicle rental depot requires both roads and building features.");
    if (input.mapFeatures.includes("community-recreation-center") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Community recreation center requires both roads and building features.");
    if (input.mapFeatures.includes("outdoor-amphitheater") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain"))) throw new Error("Outdoor amphitheater requires both roads and terrain features.");
    if (input.mapFeatures.includes("airport-terminal") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Airport terminal requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("marina") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Marina requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("railway-station") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Railway station requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("ferry-terminal") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Ferry terminal requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("container-port-terminal") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Container port terminal requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("intermodal-rail-yard") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Intermodal rail yard requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("truck-freight-terminal") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Truck freight terminal requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("regional-distribution-hub") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Regional distribution hub requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("warehouse-fulfillment-center") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Warehouse fulfillment center requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("cold-storage-distribution-center") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Cold storage distribution center requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("wastewater-treatment-plant") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Wastewater treatment plant requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("electrical-substation") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Electrical substation requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("solar-farm") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Solar farm requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("wind-farm") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Wind farm requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("geothermal-plant") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Geothermal plant requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("hydroelectric-dam") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Hydroelectric dam requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("water-treatment-plant") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Water treatment plant requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("campground") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Campground requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("outdoor-sports-complex") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Outdoor sports complex requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("community-aquatic-center") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("terrain") || !input.mapFeatures.includes("building"))) throw new Error("Community aquatic center requires roads, terrain, and building features.");
    if (input.mapFeatures.includes("urban-skate-park") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("sidewalks"))) throw new Error("Urban skate park requires both roads and sidewalks features.");
    if (input.mapFeatures.includes("urban-public-park") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("sidewalks"))) throw new Error("Urban public park requires both roads and sidewalks features.");
    if (input.mapFeatures.includes("fire-rescue-station") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Fire-rescue station requires both roads and building features.");
    if (input.mapFeatures.includes("public-transit-terminal") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Public transit terminal requires both roads and building features.");
    if (input.mapFeatures.includes("multistorey-parking-garage") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("building"))) throw new Error("Multistorey parking garage requires both roads and building features.");
    if (input.mapFeatures.includes("vehicle-impound-yard") && (!input.mapFeatures.includes("roads") || !input.mapFeatures.includes("perimeter") || !input.mapFeatures.includes("perimeter-fencing"))) throw new Error("Vehicle impound yard requires roads, perimeter, and perimeter-fencing features.");
  }
  for (const [label, value] of [["Torso width", input.torsoWidth], ["Torso depth", input.torsoDepth], ["Torso height", input.torsoHeight], ["Sleeve length", input.sleeveLength], ["Sleeve depth", input.sleeveDepth]] as const) {
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0.1 || value > 3)) throw new Error(label + " must be a finite number from 0.1 to 3.");
  }
  if (input.clothingStyle !== undefined && !["shirt", "hoodie", "jacket", "vest"].includes(input.clothingStyle)) throw new Error("Unsupported clothing style.");
  if (input.accessoryType !== undefined && !["bag", "backpack", "mask", "shoe", "cap"].includes(input.accessoryType)) throw new Error("Unsupported accessory type.");
  for (const [label, value] of [["Vehicle length", input.vehicleLength], ["Vehicle width", input.vehicleWidth], ["Vehicle height", input.vehicleHeight], ["Wheel radius", input.wheelRadius]] as const) {
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0.1 || value > 8)) throw new Error(label + " must be a finite number from 0.1 to 8.");
  }
  if (input.vehicleComponents !== undefined) {
    const allowed = new Set(["body", "cabin", "wheels", "doors", "hood", "bumpers", "spoiler", "lights"]);
    if (!Array.isArray(input.vehicleComponents) || input.vehicleComponents.length === 0 || input.vehicleComponents.length > 8 || new Set(input.vehicleComponents).size !== input.vehicleComponents.length || input.vehicleComponents.some((part) => !allowed.has(part))) throw new Error("Vehicle components must be a non-empty unique selection of supported parts.");
  }
  for (const [label, value] of [["Accessory width", input.accessoryWidth], ["Accessory height", input.accessoryHeight], ["Accessory depth", input.accessoryDepth]] as const) {
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0.1 || value > 2.5)) throw new Error(label + " must be a finite number from 0.1 to 2.5.");
  }
  if (!isAbsolute(generatorScriptPath)) throw new Error("Bundled Blender generator path must be absolute.");
  const args = [
    "--background", "--factory-startup", "--python", generatorScriptPath, "--",
    "--spec", specPath, "--output", outputDirectory,
  ];
  const stem = input.name.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "wicked-asset";
  const outputs = [
    resolve(outputDirectory, stem + ".blend"),
    resolve(outputDirectory, stem + ".fbx"),
    resolve(outputDirectory, stem + ".glb"),
    resolve(outputDirectory, stem + "-collision.fbx"),
    resolve(outputDirectory, stem + "-collision.glb"),
    resolve(outputDirectory, stem + "-lod1.fbx"),
    resolve(outputDirectory, stem + "-lod1.glb"),
    resolve(outputDirectory, stem + "-lod2.fbx"),
    resolve(outputDirectory, stem + "-lod2.glb"),
    resolve(outputDirectory, stem + "-preview.png"),
    resolve(outputDirectory, stem + "-turntable-01.png"),
    resolve(outputDirectory, stem + "-turntable-02.png"),
    resolve(outputDirectory, stem + "-turntable-03.png"),
    resolve(outputDirectory, stem + "-turntable-04.png"),
    resolve(outputDirectory, stem + "-manifest.json"),
  ];
  const limitations = [
    "This first generator creates procedural blockouts and a preview render, not finished production-quality meshes; refine geometry, UVs, textures, rigging, collisions, and LODs in Blender.",
    "FBX and GLB are interchange exports. Separate base, collision-proxy, and LOD handoffs are generated when Blender exporters are available; inspect them in the target editor before use. They are not a Roblox place upload, FiveM resource, Rust Unity asset bundle, or Unreal cooked asset.",
    "FiveM/GTA V final export still requires a compatible Sollumz version and review in the target game toolchain.",
    "Weapon-shaped assets are fictional, non-functional game props only; the generator does not model working mechanisms.",
    "The command is a proposal only. The host must request user approval before running Blender or writing outputs.",
  ];
  return {
    status: "ready-for-approval", approvalRequired: true, executable: "blender", args,
    summary: "Generate a Blender scene and FBX/GLB interchange blockout for " + input.target + ". Review the exact command and output paths before approval.",
    outputs, limitations,
  };
}
