"""Procedural, non-destructive Blender blockout generator for Wicked Code.

Input is a JSON asset specification passed after --. This creates game-asset
blockouts and exports interchange files; it does not produce proprietary game
archives or execute user-supplied Python.
"""
import argparse
import json
import math
import os
import re
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--spec", required=True)
    parser.add_argument("--output", required=True)
    return parser.parse_args(argv)


def clean_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def material(name, color, metallic=0.0, roughness=0.65):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_cube(name, location, scale, mat, bevel=0.04):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Edge bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return obj


def add_cylinder(name, location, radius, depth, mat, rotation=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=radius, depth=depth, location=location, rotation=rotation or (0, 0, 0))
    obj = bpy.context.object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    bevel = obj.modifiers.new("Edge bevel", "BEVEL")
    bevel.width = min(radius * 0.12, 0.025)
    bevel.segments = 2
    obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return obj


def build_weapon_prop(spec, mats):
    # Fictional, non-functional game prop silhouette only; no internal mechanism.
    metal, accent, dark = mats
    add_cube("Prop receiver", (0, 0, 1.0), (1.25, 0.22, 0.28), metal)
    add_cube("Prop stock", (-0.88, 0, 0.98), (0.58, 0.2, 0.24), dark)
    add_cube("Prop grip", (-0.18, 0, 0.72), (0.2, 0.18, 0.48), dark, 0.025)
    add_cylinder("Prop barrel", (0.92, 0, 1.0), 0.065, 0.9, metal, (0, math.pi / 2, 0))
    add_cube("Prop sight", (0.12, 0, 1.2), (0.3, 0.16, 0.12), accent, 0.02)
    add_cube("Prop side detail", (0.18, -0.125, 1.0), (0.34, 0.025, 0.12), accent, 0.01)


def build_chain(spec, mats):
    metal = mats[0]
    count = spec.get("segments", 12)
    major_radius = spec.get("linkRadius", 0.12)
    minor_radius = spec.get("linkThickness", 0.035)
    spacing = spec.get("spacing", 0.22)
    if isinstance(count, bool) or not isinstance(count, int) or count < 2 or count > 64:
        raise ValueError("Chain segments must be an integer from 2 to 64.")
    if any(isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value <= 0 or value > 0.5 for value in (major_radius, minor_radius, spacing)):
        raise ValueError("Chain link radius, thickness, and spacing must be positive and no greater than 0.5.")
    if minor_radius >= major_radius:
        raise ValueError("Chain link thickness must be smaller than its link radius.")
    for i in range(count):
        x = (i - (count - 1) / 2) * float(spacing)
        bpy.ops.mesh.primitive_torus_add(major_radius=float(major_radius), minor_radius=float(minor_radius), major_segments=20, minor_segments=10, location=(x, 0, 0.9))
        obj = bpy.context.object
        obj.name = "Chain link %02d" % (i + 1)
        obj.rotation_euler[1] = math.pi / 2 if i % 2 else 0
        obj.data.materials.append(metal)
        for polygon in obj.data.polygons:
            polygon.use_smooth = True


def build_environment(spec, mats):
    concrete, accent, dark = mats
    width = max(2, min(32, int(spec.get("gridWidth", 6))))
    depth = max(2, min(32, int(spec.get("gridDepth", 6))))
    spacing = _bounded_dimension(spec, "mapTileSize", 3.0, 0.5, 10.0)
    wall_height = _bounded_dimension(spec, "mapWallHeight", 3.0, 0.5, 10.0)
    allowed = {"ground", "perimeter", "roads", "landmarks", "building", "rooms", "stairs", "doors", "windows", "terrain", "roof", "ramps", "sidewalks", "road-markings", "crosswalks", "streetlights", "traffic-lights", "bus-stops", "parking", "road-signs", "road-barriers", "street-furniture", "utility-infrastructure", "perimeter-fencing", "loading-docks", "access-gates", "security-booths", "checkpoint-barriers", "checkpoint-kiosk", "checkpoint-surveillance", "industrial-containers", "pallet-stacks", "forklift", "dock-equipment", "warehouse-racking", "warehouse-mezzanine", "warehouse-handling", "warehouse-conveyor", "warehouse-safety", "warehouse-trailer-staging", "warehouse-parcel-sorter", "warehouse-dispatch", "warehouse-inventory", "warehouse-cold-storage", "warehouse-maintenance", "warehouse-staff-amenities", "warehouse-quality-control", "warehouse-access-control", "warehouse-battery-charging", "warehouse-fire-suppression", "warehouse-electrical", "warehouse-network", "warehouse-hvac", "warehouse-water-utilities", "warehouse-security-systems", "warehouse-packaging-line", "warehouse-returns-processing", "urban-street-market", "rural-farmstead", "urban-construction-site", "vehicle-service-garage", "vehicle-dealership-showroom", "roadside-fuel-station", "urban-car-wash", "roadside-motel", "urban-apartment-complex", "vehicle-rental-depot", "vehicle-impound-yard", "multistorey-parking-garage", "public-transit-terminal", "fire-rescue-station", "urban-public-park", "urban-skate-park", "community-recreation-center", "outdoor-amphitheater", "community-aquatic-center", "outdoor-sports-complex", "campground", "airport-terminal", "marina", "railway-station", "ferry-terminal", "container-port-terminal", "intermodal-rail-yard", "truck-freight-terminal", "regional-distribution-hub", "warehouse-fulfillment-center", "cold-storage-distribution-center", "wastewater-treatment-plant", "electrical-substation", "solar-farm", "wind-farm", "geothermal-plant", "hydroelectric-dam", "water-treatment-plant"}
    features = spec.get("mapFeatures", sorted(allowed))
    if not isinstance(features, list) or not features or len(features) > len(allowed) or any(not isinstance(part, str) or part not in allowed for part in features) or len(set(features)) != len(features):
        raise ValueError("mapFeatures must be a non-empty unique list of supported map features.")
    selected = set(features)
    if "road-markings" in selected and "roads" not in selected:
        raise ValueError("Road markings require the roads feature.")
    if "crosswalks" in selected and "roads" not in selected:
        raise ValueError("Crosswalks require the roads feature.")
    if "streetlights" in selected and "sidewalks" not in selected:
        raise ValueError("Streetlights require the sidewalks feature.")
    if "traffic-lights" in selected and "roads" not in selected:
        raise ValueError("Traffic lights require the roads feature.")
    if "bus-stops" in selected and ("roads" not in selected or "sidewalks" not in selected):
        raise ValueError("Bus stops require both roads and sidewalks features.")
    if "parking" in selected and "roads" not in selected:
        raise ValueError("Parking requires the roads feature.")
    if "road-signs" in selected and "roads" not in selected:
        raise ValueError("Road signs require the roads feature.")
    if "road-barriers" in selected and "roads" not in selected:
        raise ValueError("Road barriers require the roads feature.")
    if "street-furniture" in selected and "sidewalks" not in selected:
        raise ValueError("Street furniture requires the sidewalks feature.")
    if "utility-infrastructure" in selected and "roads" not in selected:
        raise ValueError("Utility infrastructure requires the roads feature.")
    if "perimeter-fencing" in selected and "perimeter" not in selected:
        raise ValueError("Perimeter fencing requires the perimeter feature.")
    if "loading-docks" in selected and "building" not in selected:
        raise ValueError("Loading docks require the building feature.")
    if "access-gates" in selected and "perimeter-fencing" not in selected:
        raise ValueError("Access gates require the perimeter-fencing feature.")
    if "security-booths" in selected and "perimeter-fencing" not in selected:
        raise ValueError("Security booths require the perimeter-fencing feature.")
    if "checkpoint-barriers" in selected and ("access-gates" not in selected or "security-booths" not in selected):
        raise ValueError("Checkpoint barriers require access-gates and security-booths features.")
    if "checkpoint-kiosk" in selected and ("access-gates" not in selected or "security-booths" not in selected):
        raise ValueError("Checkpoint kiosk requires access-gates and security-booths features.")
    if "checkpoint-surveillance" in selected and ("perimeter-fencing" not in selected or "security-booths" not in selected):
        raise ValueError("Checkpoint surveillance requires perimeter-fencing and security-booths features.")
    if "industrial-containers" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Industrial containers require both building and roads features.")
    if "pallet-stacks" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Pallet stacks require both building and roads features.")
    if "forklift" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Forklift requires both building and roads features.")
    if "dock-equipment" in selected and "loading-docks" not in selected:
        raise ValueError("Dock equipment requires loading-docks features.")
    if "warehouse-mezzanine" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse mezzanine requires both building and roads features.")
    if "warehouse-handling" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse handling equipment requires both building and roads features.")
    if "warehouse-conveyor" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse conveyor equipment requires both building and roads features.")
    if "warehouse-safety" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse safety equipment requires both building and roads features.")
    if "warehouse-trailer-staging" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse trailer staging requires both building and roads features.")
    if "warehouse-parcel-sorter" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse parcel sorter requires both building and roads features.")
    if "warehouse-dispatch" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse dispatch requires both building and roads features.")
    if "warehouse-inventory" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse inventory requires both building and roads features.")
    if "warehouse-cold-storage" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse cold storage requires both building and roads features.")
    if "warehouse-maintenance" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse maintenance requires both building and roads features.")
    if "warehouse-staff-amenities" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse staff amenities require both building and roads features.")
    if "warehouse-quality-control" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse quality control requires both building and roads features.")
    if "warehouse-access-control" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse access control requires both building and roads features.")
    if "warehouse-battery-charging" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse battery charging requires both building and roads features.")
    if "warehouse-fire-suppression" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse fire suppression requires both building and roads features.")
    if "warehouse-electrical" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse electrical infrastructure requires both building and roads features.")
    if "warehouse-network" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse network infrastructure requires both building and roads features.")
    if "warehouse-hvac" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse HVAC requires both building and roads features.")
    if "warehouse-water-utilities" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse water utilities require both building and roads features.")
    if "warehouse-security-systems" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse security systems require both building and roads features.")
    if "warehouse-packaging-line" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse packaging line requires both building and roads features.")
    if "warehouse-returns-processing" in selected and ("building" not in selected or "roads" not in selected):
        raise ValueError("Warehouse returns processing requires both building and roads features.")
    if "urban-street-market" in selected and ("roads" not in selected or "sidewalks" not in selected):
        raise ValueError("Urban street market requires both roads and sidewalks features.")
    if "rural-farmstead" in selected and ("roads" not in selected or "terrain" not in selected):
        raise ValueError("Rural farmstead requires both roads and terrain features.")
    if "urban-construction-site" in selected and ("roads" not in selected or "terrain" not in selected):
        raise ValueError("Urban construction site requires both roads and terrain features.")
    if "vehicle-service-garage" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Vehicle service garage requires both roads and building features.")
    if "vehicle-dealership-showroom" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Vehicle dealership showroom requires both roads and building features.")
    if "roadside-fuel-station" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Roadside fuel station requires both roads and building features.")
    if "urban-car-wash" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Urban car wash requires both roads and building features.")
    if "roadside-motel" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Roadside motel requires both roads and building features.")
    if "urban-apartment-complex" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Urban apartment complex requires both roads and building features.")
    if "vehicle-rental-depot" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Vehicle rental depot requires both roads and building features.")
    if "community-recreation-center" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Community recreation center requires both roads and building features.")
    if "outdoor-amphitheater" in selected and ("roads" not in selected or "terrain" not in selected):
        raise ValueError("Outdoor amphitheater requires both roads and terrain features.")
    if "airport-terminal" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Airport terminal requires roads, terrain, and building features.")
    if "marina" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Marina requires roads, terrain, and building features.")
    if "railway-station" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Railway station requires roads, terrain, and building features.")
    if "ferry-terminal" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Ferry terminal requires roads, terrain, and building features.")
    if "container-port-terminal" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Container port terminal requires roads, terrain, and building features.")
    if "intermodal-rail-yard" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Intermodal rail yard requires roads, terrain, and building features.")
    if "truck-freight-terminal" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Truck freight terminal requires roads, terrain, and building features.")
    if "regional-distribution-hub" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Regional distribution hub requires roads, terrain, and building features.")
    if "warehouse-fulfillment-center" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Warehouse fulfillment center requires roads, terrain, and building features.")
    if "cold-storage-distribution-center" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Cold storage distribution center requires roads, terrain, and building features.")
    if "wastewater-treatment-plant" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Wastewater treatment plant requires roads, terrain, and building features.")
    if "electrical-substation" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Electrical substation requires roads, terrain, and building features.")
    if "solar-farm" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Solar farm requires roads, terrain, and building features.")
    if "wind-farm" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Wind farm requires roads, terrain, and building features.")
    if "geothermal-plant" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Geothermal plant requires roads, terrain, and building features.")
    if "hydroelectric-dam" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Hydroelectric dam requires roads, terrain, and building features.")
    if "water-treatment-plant" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Water treatment plant requires roads, terrain, and building features.")
    if "campground" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Campground requires roads, terrain, and building features.")
    if "outdoor-sports-complex" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Outdoor sports complex requires roads, terrain, and building features.")
    if "community-aquatic-center" in selected and ("roads" not in selected or "terrain" not in selected or "building" not in selected):
        raise ValueError("Community aquatic center requires roads, terrain, and building features.")
    if "urban-skate-park" in selected and ("roads" not in selected or "sidewalks" not in selected):
        raise ValueError("Urban skate park requires both roads and sidewalks features.")
    if "urban-public-park" in selected and ("roads" not in selected or "sidewalks" not in selected):
        raise ValueError("Urban public park requires both roads and sidewalks features.")
    if "fire-rescue-station" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Fire-rescue station requires both roads and building features.")
    if "public-transit-terminal" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Public transit terminal requires both roads and building features.")
    if "multistorey-parking-garage" in selected and ("roads" not in selected or "building" not in selected):
        raise ValueError("Multistorey parking garage requires both roads and building features.")
    if "vehicle-impound-yard" in selected and ("roads" not in selected or "perimeter" not in selected or "perimeter-fencing" not in selected):
        raise ValueError("Vehicle impound yard requires roads, perimeter, and perimeter-fencing features.")
    if "ground" in selected:
        for x in range(width):
            for y in range(depth):
                tile_height = 0.15
                add_cube("Blockout floor %02d_%02d" % (x, y), ((x - width / 2) * spacing, (y - depth / 2) * spacing, -tile_height / 2), (spacing - 0.06, spacing - 0.06, tile_height), concrete, 0.015)
    if "perimeter" in selected:
        for x in range(width):
            for y in (-1, 1):
                add_cube("Perimeter wall", ((x - width / 2) * spacing, y * depth * spacing / 2, wall_height / 2), (spacing, 0.25, wall_height), dark)
        for y in range(depth):
            for x in (-1, 1):
                add_cube("Perimeter wall", (x * width * spacing / 2, (y - depth / 2) * spacing, wall_height / 2), (0.25, spacing, wall_height), dark)
    if "roads" in selected:
        road_width = spacing * 0.42
        add_cube("Main road blockout", (0, 0, 0.025), (width * spacing, road_width, 0.05), dark)
        add_cube("Cross road blockout", (0, 0, 0.03), (road_width, depth * spacing, 0.05), dark)
    if "landmarks" in selected:
        add_cube("Landmark platform", (0, 0, 0.25), (min(width * spacing * 0.4, 4), min(depth * spacing * 0.4, 4), 0.5), accent, 0.04)
    if "sidewalks" in selected:
        sidewalk = max(0.6, spacing * 0.22)
        add_cube("North sidewalk", (0, depth * spacing / 2 - sidewalk / 2, 0.11), (width * spacing, sidewalk, 0.18), concrete, 0.02)
        add_cube("South sidewalk", (0, -depth * spacing / 2 + sidewalk / 2, 0.11), (width * spacing, sidewalk, 0.18), concrete, 0.02)
        add_cube("East sidewalk", (width * spacing / 2 - sidewalk / 2, 0, 0.11), (sidewalk, depth * spacing, 0.18), concrete, 0.02)
        add_cube("West sidewalk", (-width * spacing / 2 + sidewalk / 2, 0, 0.11), (sidewalk, depth * spacing, 0.18), concrete, 0.02)
    if "road-markings" in selected:
        # Raised, low-profile dashes remain editable meshes and avoid texture dependencies.
        road_width = spacing * 0.42
        dash_length = min(1.1, spacing * 0.32)
        dash_gap = max(0.45, spacing * 0.2)
        count_x = max(1, int((width * spacing) / (dash_length + dash_gap)))
        count_y = max(1, int((depth * spacing) / (dash_length + dash_gap)))
        for index in range(count_x):
            x = -width * spacing / 2 + dash_length / 2 + index * (dash_length + dash_gap)
            add_cube("Road center dash", (x, 0, 0.065), (dash_length, 0.055, 0.025), accent, 0.008)
        for index in range(count_y):
            y = -depth * spacing / 2 + dash_length / 2 + index * (dash_length + dash_gap)
            add_cube("Cross-road center dash", (0, y, 0.07), (0.055, dash_length, 0.025), accent, 0.008)
        # Edge lines are continuous and make road width legible in top-down previews.
        add_cube("Road edge north", (0, road_width / 2 - 0.04, 0.065), (width * spacing, 0.035, 0.025), accent, 0.005)
        add_cube("Road edge south", (0, -road_width / 2 + 0.04, 0.065), (width * spacing, 0.035, 0.025), accent, 0.005)
        add_cube("Cross-road edge east", (road_width / 2 - 0.04, 0, 0.07), (0.035, depth * spacing, 0.025), accent, 0.005)
        add_cube("Cross-road edge west", (-road_width / 2 + 0.04, 0, 0.07), (0.035, depth * spacing, 0.025), accent, 0.005)
    if "crosswalks" in selected:
        # Four editable zebra crossings around the central intersection.
        # Each stripe is a separate low-profile mesh for easy recoloring/removal.
        road_width = spacing * 0.42
        stripe_width = min(0.14, spacing * 0.045)
        stripe_length = road_width * 0.76
        stripe_count = 7
        stripe_pitch = stripe_width * 1.8
        for side in (-1, 1):
            crossing_x = side * road_width * 0.78
            for index in range(stripe_count):
                y = (index - (stripe_count - 1) / 2) * stripe_pitch
                add_cube("Crosswalk horizontal stripe", (crossing_x, y, 0.078), (stripe_width, stripe_length, 0.025), accent, 0.006)
            crossing_y = side * road_width * 0.78
            for index in range(stripe_count):
                x = (index - (stripe_count - 1) / 2) * stripe_pitch
                add_cube("Crosswalk vertical stripe", (x, crossing_y, 0.078), (stripe_length, stripe_width, 0.025), accent, 0.006)
    if "streetlights" in selected:
        # Four editable low-poly streetlight assemblies placed on sidewalk corners.
        sidewalk = max(0.6, spacing * 0.22)
        lamp_x = width * spacing / 2 - sidewalk / 2
        lamp_y = depth * spacing / 2 - sidewalk / 2
        for side_x in (-1, 1):
            for side_y in (-1, 1):
                x = side_x * lamp_x
                y = side_y * lamp_y
                add_cylinder("Streetlight pole", (x, y, 1.62), 0.055, 3.0, dark)
                add_cylinder("Streetlight base", (x, y, 0.22), 0.13, 0.22, accent)
                add_cube("Streetlight arm", (x - side_x * 0.18, y, 3.08), (0.42, 0.07, 0.07), dark, 0.025)
                add_cube("Streetlight lamp housing", (x - side_x * 0.38, y, 3.02), (0.28, 0.22, 0.12), accent, 0.035)
    if "bus-stops" in selected:
        # Four editable curbside bus-stop assemblies: shelter, bench, pole and sign.
        sidewalk = max(0.6, spacing * 0.22)
        stop_offset = max(1.0, spacing * 0.7)
        for side in (-1, 1):
            for axis in ("north", "south"):
                x = side * stop_offset
                y = (depth * spacing / 2 - sidewalk / 2) * (1 if axis == "north" else -1)
                add_cube("Bus stop shelter platform", (x, y, 0.23), (2.4, 0.72, 0.12), accent, 0.025)
                add_cube("Bus stop shelter roof", (x, y, 2.25), (2.4, 0.82, 0.12), dark, 0.035)
                for post_x in (-0.95, 0.95):
                    for post_y in (-0.28, 0.28):
                        add_cylinder("Bus stop shelter post", (x + post_x, y + post_y, 1.22), 0.035, 2.0, dark)
                panel_y = y + (0.31 if axis == "north" else -0.31)
                add_cube("Bus stop rear panel", (x, panel_y, 1.25), (2.25, 0.06, 1.85), concrete, 0.015)
                bench_y = y - (0.12 if axis == "north" else -0.12)
                add_cube("Bus stop bench seat", (x, bench_y, 0.62), (1.45, 0.38, 0.12), dark, 0.025)
                sign_x = x + (1.45 if side > 0 else -1.45)
                add_cylinder("Bus stop sign pole", (sign_x, y, 1.35), 0.035, 2.5, dark)
                add_cube("Bus stop sign plate", (sign_x, y, 2.35), (0.42, 0.07, 0.48), accent, 0.025)
    if "parking" in selected:
        # Six independently editable parking bays with raised painted-line blockouts.
        bay_width = 2.5
        bay_depth = min(5.2, max(3.8, spacing * 1.4))
        parking_y = -depth * spacing * 0.28
        add_cube("Parking lot surface", (0, parking_y, 0.07), (bay_width * 3 + 0.25, bay_depth, 0.08), dark, 0.015)
        for index in range(4):
            x = (index - 1.5) * bay_width
            add_cube("Parking bay divider", (x, parking_y, 0.125), (0.045, bay_depth - 0.12, 0.025), accent, 0.004)
        for side in (-1, 1):
            add_cube("Parking lot end line", (side * bay_width * 1.5, parking_y, 0.125), (0.045, bay_depth - 0.12, 0.025), accent, 0.004)
    if "road-signs" in selected:
        # Four independently editable roadside sign assemblies around the junction.
        sign_colors = material("Road sign face", (0.82, 0.12, 0.075), roughness=0.5)
        sign_back = material("Road sign backing", (0.18, 0.2, 0.22), metallic=0.35)
        sidewalk = max(0.6, spacing * 0.22)
        sign_x = width * spacing / 2 - sidewalk - 0.35
        sign_y = depth * spacing / 2 - sidewalk - 0.35
        for side_x in (-1, 1):
            for side_y in (-1, 1):
                x = side_x * sign_x
                y = side_y * sign_y
                add_cylinder("Road sign pole", (x, y, 1.45), 0.035, 2.8, sign_back)
                board_x = x - side_x * 0.06
                board_y = y - side_y * 0.06
                add_cube("Road sign face", (board_x, board_y, 2.35), (0.58, 0.09, 0.58), sign_colors, 0.055)
                add_cube("Road sign rear plate", (board_x, board_y + side_y * 0.055, 2.35), (0.62, 0.045, 0.62), sign_back, 0.025)
    if "road-barriers" in selected:
        # Two editable guardrail runs with posts and continuous rail segments.
        rail_mat = material("Guardrail galvanized metal", (0.48, 0.52, 0.56), metallic=0.78, roughness=0.32)
        post_mat = material("Guardrail post metal", (0.28, 0.31, 0.34), metallic=0.72, roughness=0.4)
        rail_length = max(4.0, min(width * spacing * 0.62, 24.0))
        post_count = max(3, min(12, int(rail_length / 2.0) + 1))
        for side in (-1, 1):
            y = side * depth * spacing * 0.28
            add_cube("Guardrail lower beam", (0, y, 0.72), (rail_length, 0.10, 0.12), rail_mat, 0.035)
            add_cube("Guardrail upper beam", (0, y, 0.98), (rail_length, 0.10, 0.12), rail_mat, 0.035)
            for index in range(post_count):
                x = -rail_length / 2 + index * rail_length / (post_count - 1)
                add_cube("Guardrail support post", (x, y, 0.53), (0.12, 0.16, 0.92), post_mat, 0.025)
                add_cube("Guardrail base plate", (x, y, 0.12), (0.32, 0.28, 0.06), post_mat, 0.012)
    if "street-furniture" in selected:
        # Small, separately editable sidewalk props: benches, bins, hydrants and mailboxes.
        bench_mat = material("Street furniture painted metal", (0.16, 0.2, 0.24), metallic=0.42, roughness=0.58)
        wood_mat = material("Bench seat slats", (0.34, 0.19, 0.09), roughness=0.72)
        bin_mat = material("Trash bin", (0.12, 0.28, 0.22), metallic=0.25, roughness=0.62)
        hydrant_mat = material("Fire hydrant red", (0.78, 0.045, 0.025), roughness=0.48)
        mailbox_mat = material("Mailbox blue", (0.035, 0.16, 0.48), metallic=0.28, roughness=0.5)
        sidewalk = max(0.6, spacing * 0.22)
        edge_x = width * spacing / 2 - sidewalk * 0.62
        edge_y = depth * spacing / 2 - sidewalk * 0.62
        for side_x, side_y in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
            x = side_x * edge_x
            y = side_y * edge_y
            # Bench: seat, backrest and two supports remain independently editable.
            add_cube("Street bench seat", (x, y, 0.58), (1.35, 0.38, 0.10), wood_mat, 0.025)
            add_cube("Street bench backrest", (x, y + side_y * 0.18, 0.92), (1.35, 0.08, 0.58), wood_mat, 0.025)
            for leg_x in (-0.52, 0.52):
                add_cube("Street bench support", (x + leg_x, y, 0.32), (0.09, 0.30, 0.52), bench_mat, 0.018)
            # Lidded public bin.
            bin_x = x - side_x * 0.92
            add_cube("Public trash bin body", (bin_x, y, 0.48), (0.42, 0.38, 0.78), bin_mat, 0.055)
            add_cube("Public trash bin lid", (bin_x, y, 0.89), (0.46, 0.42, 0.08), dark, 0.025)
            # Compact hydrant assembly with barrel and side outlets.
            hydrant_x = x + side_x * 0.95
            add_cylinder("Fire hydrant barrel", (hydrant_x, y, 0.42), 0.16, 0.78, hydrant_mat)
            add_cylinder("Fire hydrant cap", (hydrant_x, y, 0.86), 0.19, 0.12, hydrant_mat)
            add_cylinder("Fire hydrant side outlet", (hydrant_x, y - side_y * 0.19, 0.48), 0.075, 0.28, hydrant_mat)
            # Mailbox post and box.
            mail_x = x - side_x * 1.55
            add_cylinder("Mailbox support post", (mail_x, y, 0.55), 0.045, 1.1, dark)
            add_cube("Mailbox body", (mail_x, y, 1.12), (0.52, 0.34, 0.42), mailbox_mat, 0.09)
            add_cube("Mailbox flag", (mail_x + side_x * 0.3, y, 1.18), (0.08, 0.045, 0.32), hydrant_mat, 0.015)
    if "utility-infrastructure" in selected:
        # Roadside utility poles, insulators, overhead cable runs and service cabinets.
        pole_mat = material("Utility pole treated timber", (0.34, 0.22, 0.12), roughness=0.78)
        hardware_mat = material("Utility hardware", (0.42, 0.45, 0.48), metallic=0.76, roughness=0.38)
        cable_mat = material("Overhead utility cable", (0.045, 0.05, 0.055), metallic=0.28, roughness=0.5)
        cabinet_mat = material("Utility service cabinet", (0.34, 0.39, 0.34), metallic=0.22, roughness=0.62)
        span = max(5.0, min(width * spacing * 0.68, 26.0))
        for side in (-1, 1):
            y = side * depth * spacing * 0.39
            for index in range(3):
                x = -span / 2 + index * span / 2
                add_cylinder("Utility pole shaft", (x, y, 3.4), 0.14, 6.8, pole_mat)
                add_cube("Utility pole crossarm", (x, y, 6.55), (1.65, 0.14, 0.16), hardware_mat, 0.025)
                for offset in (-0.62, 0, 0.62):
                    add_cylinder("Utility insulator", (x + offset, y, 6.78), 0.075, 0.3, hardware_mat)
                add_cube("Utility pole base collar", (x, y, 0.22), (0.34, 0.34, 0.42), hardware_mat, 0.035)
            # Distinct cable spans follow the roadside line; represented as slim blockout runs.
            for index in range(2):
                x_mid = -span / 4 + index * span / 2
                add_cube("Overhead utility cable", (x_mid, y, 6.82), (span / 2, 0.045, 0.045), cable_mat, 0.02)
            cabinet_x = -span / 2 + 1.0
            cabinet_y = y - side * 0.75
            add_cube("Utility service cabinet", (cabinet_x, cabinet_y, 0.72), (0.9, 0.65, 1.35), cabinet_mat, 0.06)
            add_cube("Utility cabinet access door", (cabinet_x, cabinet_y - side * 0.335, 0.72), (0.72, 0.035, 1.12), hardware_mat, 0.025)
    if "perimeter-fencing" in selected:
        # Modular fence panels with separate posts, rails and mesh-look slats.
        fence_mat = material("Perimeter fence galvanized steel", (0.34, 0.39, 0.42), metallic=0.78, roughness=0.38)
        post_mat = material("Perimeter fence posts", (0.22, 0.26, 0.29), metallic=0.72, roughness=0.42)
        fence_w = width * spacing
        fence_d = depth * spacing
        panel_count_x = max(2, min(16, width))
        panel_count_y = max(2, min(16, depth))
        def fence_run_x(y, count):
            span = fence_w * 0.92
            for i in range(count + 1):
                x = -span / 2 + i * span / count
                if "access-gates" in selected and y < 0 and abs(x) < span / count * 0.55:
                    continue
                add_cube("Fence vertical post", (x, y, 1.05), (0.12, 0.12, 2.1), post_mat, 0.025)
                add_cube("Fence post cap", (x, y, 2.14), (0.16, 0.16, 0.08), fence_mat, 0.018)
            for i in range(count):
                x = -span / 2 + (i + 0.5) * span / count
                panel = span / count
                if "access-gates" in selected and y < 0 and abs(x) < panel * 0.55:
                    continue
                add_cube("Fence upper rail", (x, y, 1.98), (panel, 0.075, 0.075), fence_mat, 0.012)
                add_cube("Fence lower rail", (x, y, 0.18), (panel, 0.075, 0.075), fence_mat, 0.012)
                for j in range(1, 7):
                    z = 0.25 + j * 0.245
                    add_cube("Chain link mesh vertical wire", (x, y, z), (panel * 0.94, 0.025, 0.025), fence_mat, 0.004)
        def fence_run_y(x, count):
            span = fence_d * 0.92
            for i in range(count + 1):
                y = -span / 2 + i * span / count
                add_cube("Fence vertical post", (x, y, 1.05), (0.12, 0.12, 2.1), post_mat, 0.025)
                add_cube("Fence post cap", (x, y, 2.14), (0.16, 0.16, 0.08), fence_mat, 0.018)
            for i in range(count):
                y = -span / 2 + (i + 0.5) * span / count
                panel = span / count
                add_cube("Fence upper rail", (x, y, 1.98), (0.075, panel, 0.075), fence_mat, 0.012)
                add_cube("Fence lower rail", (x, y, 0.18), (0.075, panel, 0.075), fence_mat, 0.012)
                for j in range(1, 7):
                    z = 0.25 + j * 0.245
                    add_cube("Chain link mesh vertical wire", (x, y, z), (0.025, panel * 0.94, 0.025), fence_mat, 0.004)
        fence_x = fence_w * 0.46
        fence_y = fence_d * 0.46
        fence_run_x(-fence_y, panel_count_x)
        fence_run_x(fence_y, panel_count_x)
        fence_run_y(-fence_x, panel_count_y)
        fence_run_y(fence_x, panel_count_y)
    if "access-gates" in selected:
        # Double-leaf swing gate fitted into the front perimeter opening.
        gate_mat = material("Access gate galvanized steel", (0.28, 0.33, 0.36), metallic=0.78, roughness=0.38)
        gate_dark = material("Access gate hardware", (0.12, 0.15, 0.17), metallic=0.68, roughness=0.42)
        gate_span = width * spacing * 0.92
        opening_y = -depth * spacing * 0.46
        opening_width = min(max(gate_span / max(2, width), 2.4), 5.0)
        post_x = opening_width / 2 + 0.12
        for side in (-1, 1):
            add_cube("Access gate reinforced hinge post", (side * post_x, opening_y, 1.35), (0.2, 0.2, 2.7), gate_dark, 0.025)
            add_cube("Access gate post footing", (side * post_x, opening_y, 0.16), (0.48, 0.48, 0.32), concrete, 0.035)
            leaf_x = side * opening_width / 4
            add_cube("Access gate swing leaf frame", (leaf_x, opening_y - 0.08, 1.15), (opening_width / 2 - 0.12, 0.12, 1.9), gate_mat, 0.025)
            for rail_z in (0.32, 1.95):
                add_cube("Access gate horizontal rail", (leaf_x, opening_y - 0.16, rail_z), (opening_width / 2 - 0.12, 0.06, 0.08), gate_dark, 0.01)
            for slat in range(1, 7):
                sx = leaf_x - (opening_width / 4 - 0.12) + slat * ((opening_width / 2 - 0.24) / 7)
                add_cube("Access gate vertical infill", (sx, opening_y - 0.16, 1.15), (0.045, 0.055, 1.45), gate_dark, 0.008)
            for hinge_z in (0.45, 1.75):
                add_cylinder("Access gate hinge barrel", (side * (opening_width / 2 + 0.015), opening_y - 0.19, hinge_z), 0.055, 0.22, gate_dark, (math.pi / 2, 0, 0))
        add_cube("Access gate center latch", (0, opening_y - 0.2, 1.15), (0.12, 0.12, 0.28), gate_dark, 0.015)
    if "checkpoint-barriers" in selected:
        # Two independent vehicle-control arms span the access lane; geometry is editable and non-animated.
        barrier_paint = material("Checkpoint barrier arm white", (0.88, 0.9, 0.86), roughness=0.48)
        barrier_red = material("Checkpoint barrier red safety bands", (0.78, 0.035, 0.025), roughness=0.42)
        barrier_hardware = material("Checkpoint barrier mechanism", (0.13, 0.16, 0.18), metallic=0.62, roughness=0.4)
        signal_red = material("Checkpoint signal red", (0.8, 0.015, 0.01), roughness=0.3)
        signal_amber = material("Checkpoint signal amber", (0.95, 0.42, 0.015), roughness=0.3)
        lane_width = min(max(width * spacing * 0.92, 2.4), 5.0)
        lane_y = -depth * spacing * 0.46 - 0.25
        arm_length = lane_width * 0.52
        for side in (-1, 1):
            pivot_x = side * (lane_width / 2 + 0.22)
            add_cube("Checkpoint barrier pedestal", (pivot_x, lane_y, 0.48), (0.62, 0.62, 0.96), barrier_hardware, 0.06)
            add_cube("Checkpoint barrier motor housing", (pivot_x, lane_y - 0.34, 0.98), (0.72, 0.34, 0.42), barrier_hardware, 0.045)
            arm_center_x = pivot_x - side * arm_length / 2
            add_cube("Checkpoint vehicle barrier arm", (arm_center_x, lane_y - 0.48, 1.28), (arm_length, 0.095, 0.095), barrier_paint, 0.025)
            for band in range(1, 6):
                bx = pivot_x - side * (arm_length * band / 6)
                add_cube("Checkpoint barrier reflective red band", (bx, lane_y - 0.535, 1.28), (0.18, 0.018, 0.102), barrier_red, 0.008)
            add_cube("Checkpoint barrier pivot cap", (pivot_x, lane_y - 0.49, 1.28), (0.22, 0.16, 0.22), barrier_hardware, 0.025)
            add_cube("Checkpoint barrier warning light red", (pivot_x, lane_y - 0.55, 1.58), (0.18, 0.12, 0.12), signal_red, 0.025)
            add_cube("Checkpoint barrier warning light amber", (pivot_x, lane_y - 0.55, 1.4), (0.18, 0.12, 0.1), signal_amber, 0.02)
            add_cube("Checkpoint barrier base anchor", (pivot_x, lane_y, 0.08), (0.82, 0.82, 0.16), concrete, 0.025)
    if "checkpoint-kiosk" in selected:
        # Driver-facing entry kiosk opposite the guard booth, built from separate editable meshes.
        kiosk_body = material("Checkpoint kiosk enclosure", (0.16, 0.2, 0.23), metallic=0.28, roughness=0.56)
        kiosk_trim = material("Checkpoint kiosk trim", (0.045, 0.055, 0.065), metallic=0.62, roughness=0.38)
        kiosk_screen = material("Checkpoint kiosk display", (0.025, 0.22, 0.29), metallic=0.12, roughness=0.2)
        kiosk_button = material("Checkpoint kiosk access button", (0.06, 0.58, 0.2), metallic=0.08, roughness=0.35)
        kiosk_x = -(width * spacing * 0.46 + 1.72)
        kiosk_y = -depth * spacing * 0.46 - 0.25
        add_cube("Checkpoint kiosk concrete pad", (kiosk_x, kiosk_y - 0.12, 0.08), (1.35, 1.2, 0.16), concrete, 0.035)
        add_cube("Checkpoint driver kiosk pedestal", (kiosk_x, kiosk_y - 0.18, 0.72), (0.66, 0.58, 1.28), kiosk_body, 0.055)
        add_cube("Checkpoint kiosk display bezel", (kiosk_x, kiosk_y - 0.49, 1.12), (0.42, 0.055, 0.28), kiosk_trim, 0.025)
        add_cube("Checkpoint kiosk display screen", (kiosk_x, kiosk_y - 0.525, 1.13), (0.34, 0.018, 0.19), kiosk_screen, 0.012)
        add_cube("Checkpoint kiosk keypad", (kiosk_x - 0.12, kiosk_y - 0.5, 0.78), (0.2, 0.045, 0.18), kiosk_trim, 0.012)
        for row in range(3):
            for col in range(3):
                add_cube("Checkpoint kiosk keypad key", (kiosk_x - 0.18 + col * 0.06, kiosk_y - 0.53, 0.84 - row * 0.055), (0.035, 0.018, 0.028), kiosk_body, 0.004)
        add_cube("Checkpoint kiosk card reader", (kiosk_x + 0.16, kiosk_y - 0.51, 0.78), (0.11, 0.045, 0.22), kiosk_trim, 0.012)
        add_cube("Checkpoint kiosk intercom speaker", (kiosk_x + 0.12, kiosk_y - 0.51, 0.98), (0.09, 0.035, 0.08), kiosk_trim, 0.01)
        add_cube("Checkpoint kiosk call button", (kiosk_x + 0.12, kiosk_y - 0.54, 0.88), (0.075, 0.035, 0.075), kiosk_button, 0.025)
        add_cube("Checkpoint kiosk canopy", (kiosk_x, kiosk_y - 0.12, 1.52), (1.08, 0.9, 0.12), kiosk_trim, 0.045)
        add_cube("Checkpoint kiosk canopy fascia", (kiosk_x, kiosk_y - 0.59, 1.45), (0.9, 0.045, 0.12), kiosk_body, 0.015)
        for side in (-1, 1):
            add_cylinder("Checkpoint kiosk protective bollard", (kiosk_x + side * 0.58, kiosk_y - 0.2, 0.42), 0.075, 0.72, kiosk_trim)
            add_cylinder("Checkpoint kiosk bollard cap", (kiosk_x + side * 0.58, kiosk_y - 0.2, 0.8), 0.078, 0.08, kiosk_button)
    if "checkpoint-surveillance" in selected:
        # Four perimeter camera/floodlight masts; all housings, brackets and optics are editable meshes.
        mast_metal = material("Checkpoint surveillance mast", (0.16, 0.19, 0.21), metallic=0.78, roughness=0.34)
        camera_shell = material("Checkpoint camera housing", (0.055, 0.07, 0.08), metallic=0.58, roughness=0.3)
        camera_lens = material("Checkpoint camera lens", (0.025, 0.18, 0.24), metallic=0.35, roughness=0.16)
        floodlight_face = material("Checkpoint floodlight panel", (0.82, 0.86, 0.78), metallic=0.12, roughness=0.3)
        mast_height = max(4.2, wall_height + 1.2)
        for x_side in (-1, 1):
            for y_side in (-1, 1):
                mast_x = x_side * width * spacing * 0.46
                mast_y = y_side * depth * spacing * 0.46
                add_cylinder("Checkpoint surveillance mast pole", (mast_x, mast_y, mast_height / 2), 0.085, mast_height, mast_metal)
                add_cube("Checkpoint surveillance mast base", (mast_x, mast_y, 0.18), (0.48, 0.48, 0.36), concrete, 0.035)
                add_cube("Checkpoint camera support arm", (mast_x - x_side * 0.34, mast_y, mast_height - 0.55), (0.72, 0.075, 0.075), mast_metal, 0.018)
                add_cube("Checkpoint camera housing", (mast_x - x_side * 0.68, mast_y, mast_height - 0.58), (0.34, 0.22, 0.2), camera_shell, 0.035)
                add_cylinder("Checkpoint camera lens", (mast_x - x_side * 0.68, mast_y - 0.12, mast_height - 0.58), 0.065, 0.045, camera_lens, (math.pi / 2, 0, 0))
                add_cube("Checkpoint floodlight bracket", (mast_x + x_side * 0.34, mast_y, mast_height - 0.28), (0.68, 0.07, 0.07), mast_metal, 0.015)
                add_cube("Checkpoint floodlight housing", (mast_x + x_side * 0.65, mast_y - 0.02, mast_height - 0.34), (0.34, 0.24, 0.2), camera_shell, 0.025)
                add_cube("Checkpoint floodlight lens panel", (mast_x + x_side * 0.65, mast_y - 0.15, mast_height - 0.34), (0.26, 0.025, 0.13), floodlight_face, 0.012)
    if "industrial-containers" in selected:
        # Three separately editable commercial waste/recycling containers for warehouse service yards.
        container_blue = material("Industrial waste container blue", (0.035, 0.19, 0.48), metallic=0.32, roughness=0.58)
        container_green = material("Industrial recycling container green", (0.045, 0.32, 0.16), metallic=0.28, roughness=0.58)
        container_dark = material("Industrial container trim", (0.055, 0.07, 0.075), metallic=0.62, roughness=0.4)
        container_lid = material("Industrial container lid", (0.12, 0.14, 0.15), metallic=0.42, roughness=0.48)
        container_positions = [(-1.8, container_blue, "General waste"), (0.0, container_green, "Recycling"), (1.8, container_blue, "Service waste")]
        container_y = depth * spacing * 0.28
        for offset, body_material, label in container_positions:
            cx = offset
            add_cube(label + " container body", (cx, container_y, 0.78), (1.42, 1.18, 1.48), body_material, 0.055)
            add_cube(label + " container front panel", (cx, container_y - 0.605, 0.82), (1.18, 0.035, 1.12), body_material, 0.025)
            add_cube(label + " container lid", (cx, container_y, 1.56), (1.48, 1.24, 0.16), container_lid, 0.045)
            add_cube(label + " container front lip", (cx, container_y - 0.63, 1.5), (1.2, 0.055, 0.1), container_dark, 0.012)
            for wheel_x in (-0.48, 0.48):
                add_cylinder(label + " container wheel", (cx + wheel_x, container_y - 0.48, 0.22), 0.13, 0.09, container_dark, (math.pi / 2, 0, 0))
            for side_x in (-0.64, 0.64):
                add_cube(label + " container side reinforcement", (cx + side_x, container_y, 0.82), (0.06, 1.05, 1.24), container_dark, 0.018)
            add_cube(label + " container identification plate", (cx, container_y - 0.635, 1.16), (0.38, 0.025, 0.2), container_lid, 0.012)
        # Shared service-yard hardstand keeps the bin cluster visually grounded.
        add_cube("Industrial container service pad", (0, container_y, 0.045), (6.1, 1.75, 0.09), concrete, 0.035)
    if "pallet-stacks" in selected:
        # Editable timber pallets and stacked freight crates for warehouse yards.
        timber = material("Pallet timber", (0.34, 0.19, 0.075), roughness=0.82)
        timber_edge = material("Pallet timber edge", (0.48, 0.29, 0.12), roughness=0.78)
        crate_a = material("Freight crate olive", (0.24, 0.29, 0.16), roughness=0.72)
        crate_b = material("Freight crate charcoal", (0.16, 0.19, 0.2), metallic=0.12, roughness=0.68)
        crate_mark = material("Freight crate markings", (0.72, 0.66, 0.43), roughness=0.7)
        pallet_y = depth * spacing * 0.22
        for stack_index, (px, py_offset, crate_material) in enumerate(((-2.4, 0.0, crate_a), (0.0, 0.0, crate_b), (2.4, 0.0, crate_a))):
            base_x = px
            base_y = pallet_y + py_offset
            # Three runners and five deck boards form an individual reusable pallet.
            for runner_x in (-0.48, 0.0, 0.48):
                add_cube("Pallet %d runner" % (stack_index + 1), (base_x + runner_x, base_y, 0.13), (0.14, 1.12, 0.2), timber, 0.018)
            for board_index in range(5):
                board_y = base_y - 0.48 + board_index * 0.24
                add_cube("Pallet %d deck board" % (stack_index + 1), (base_x, board_y, 0.25), (1.18, 0.19, 0.07), timber_edge, 0.012)
            # Two stacked freight cases remain distinct meshes for later replacement/rigging.
            for tier in range(2):
                z = 0.82 + tier * 1.08
                add_cube("Freight stack %d crate %d" % (stack_index + 1, tier + 1), (base_x, base_y, z), (1.08, 0.96, 1.0), crate_material, 0.045)
                for strap_x in (-0.39, 0.39):
                    add_cube("Freight crate vertical strap", (base_x + strap_x, base_y - 0.49, z), (0.055, 0.025, 0.9), container_dark if "industrial-containers" in selected else timber, 0.008)
                add_cube("Freight crate shipping label", (base_x, base_y - 0.505, z), (0.34, 0.025, 0.2), crate_mark, 0.01)
        add_cube("Pallet storage hardstand", (0, pallet_y, 0.045), (8.0, 2.5, 0.09), concrete, 0.035)
    if "forklift" in selected:
        # Static, editable forklift prop; no operational controls or moving machinery.
        lift_yellow = material("Forklift safety yellow", (0.92, 0.52, 0.035), metallic=0.22, roughness=0.52)
        lift_dark = material("Forklift dark chassis", (0.045, 0.055, 0.06), metallic=0.55, roughness=0.48)
        lift_glass = material("Forklift cab glazing", (0.12, 0.22, 0.26), metallic=0.18, roughness=0.24)
        lift_seat = material("Forklift seat", (0.12, 0.1, 0.085), roughness=0.82)
        lift_x, lift_y = 0.0, -depth * spacing * 0.2
        # Rear counterweight and operator compartment.
        add_cube("Forklift lower chassis", (lift_x, lift_y, 0.62), (1.28, 2.0, 0.62), lift_yellow, 0.1)
        add_cube("Forklift rear counterweight", (lift_x, lift_y + 0.78, 0.75), (1.35, 0.55, 0.9), lift_yellow, 0.12)
        add_cube("Forklift operator seat", (lift_x, lift_y + 0.25, 1.18), (0.58, 0.52, 0.18), lift_seat, 0.055)
        add_cube("Forklift steering column", (lift_x, lift_y - 0.18, 1.2), (0.07, 0.07, 0.48), lift_dark, 0.018)
        # Overhead safety cage.
        for side_x in (-0.53, 0.53):
            add_cube("Forklift overhead guard upright", (lift_x + side_x, lift_y + 0.12, 1.82), (0.075, 0.075, 1.18), lift_dark, 0.018)
        add_cube("Forklift overhead guard roof", (lift_x, lift_y + 0.12, 2.42), (1.22, 1.5, 0.09), lift_dark, 0.025)
        add_cube("Forklift front windscreen", (lift_x, lift_y - 0.47, 1.82), (0.92, 0.035, 0.92), lift_glass, 0.012)
        # Mast, carriage and two fixed forks.
        for side_x in (-0.49, 0.49):
            add_cube("Forklift mast rail", (lift_x + side_x, lift_y - 1.03, 1.52), (0.12, 0.14, 2.55), lift_dark, 0.025)
        add_cube("Forklift mast crossbar", (lift_x, lift_y - 1.03, 2.58), (1.12, 0.16, 0.13), lift_yellow, 0.02)
        add_cube("Forklift carriage", (lift_x, lift_y - 1.15, 0.82), (1.12, 0.18, 0.72), lift_dark, 0.025)
        for fork_x in (-0.34, 0.34):
            add_cube("Forklift fork tine", (lift_x + fork_x, lift_y - 1.75, 0.34), (0.13, 1.35, 0.12), lift_yellow, 0.018)
        # Four non-functional solid wheel props.
        for wheel_x in (-0.62, 0.62):
            for wheel_y in (lift_y - 0.62, lift_y + 0.7):
                add_cylinder("Forklift solid tyre", (lift_x + wheel_x, wheel_y, 0.38), 0.34, 0.2, lift_dark, (0, math.pi / 2, 0))
        add_cube("Forklift floor shadow pad", (lift_x, lift_y, 0.045), (1.9, 3.5, 0.09), concrete, 0.035)
    if "dock-equipment" in selected:
        dock_yellow = material("Dock safety yellow", (0.94, 0.58, 0.035), metallic=0.18, roughness=0.58)
        dock_rubber = material("Dock rubber", (0.035, 0.045, 0.05), roughness=0.92)
        dock_metal = material("Dock equipment steel", (0.19, 0.22, 0.24), metallic=0.72, roughness=0.38)
        dock_base_y = depth * spacing * 0.32
        for bay_index, dock_x in enumerate((-3.0, 0.0, 3.0)):
            for post_x in (-0.92, 0.92):
                add_cube("Dock %d safety bollard" % (bay_index + 1), (dock_x + post_x, dock_base_y - 0.95, 0.68), (0.18, 0.18, 1.25), dock_yellow, 0.035)
                add_cube("Dock bollard base plate", (dock_x + post_x, dock_base_y - 0.95, 0.12), (0.38, 0.38, 0.12), dock_metal, 0.025)
            for bumper_x in (-0.72, 0.72):
                add_cube("Dock %d rubber bumper" % (bay_index + 1), (dock_x + bumper_x, dock_base_y + 0.02, 0.72), (0.28, 0.22, 0.82), dock_rubber, 0.035)
            add_cube("Dock %d yellow edge marker" % (bay_index + 1), (dock_x, dock_base_y - 1.08, 0.13), (1.5, 0.08, 0.08), dock_yellow, 0.012)
            for chock_x in (-0.48, 0.48):
                add_cube("Dock %d wheel chock" % (bay_index + 1), (dock_x + chock_x, dock_base_y - 1.55, 0.16), (0.34, 0.48, 0.25), dock_rubber, 0.025)
    if "warehouse-racking" in selected:
        rack_steel = material("Warehouse rack structural steel", (0.12, 0.2, 0.28), metallic=0.78, roughness=0.38)
        rack_orange = material("Warehouse rack safety orange", (0.95, 0.24, 0.035), metallic=0.25, roughness=0.48)
        rack_deck = material("Warehouse rack shelf decking", (0.34, 0.38, 0.4), metallic=0.48, roughness=0.55)
        rack_box = material("Warehouse stored cartons", (0.48, 0.31, 0.16), roughness=0.86)
        rack_guard = material("Warehouse rack floor guards", (0.95, 0.66, 0.04), metallic=0.18, roughness=0.62)
        rack_y = depth * spacing * 0.22
        for bay in range(3):
            rack_x = (bay - 1) * 3.4
            for side_x in (-1.45, 1.45):
                add_cube("Rack upright frame", (rack_x + side_x, rack_y, 2.25), (0.12, 0.16, 4.5), rack_steel, 0.018)
                add_cube("Rack upright foot plate", (rack_x + side_x, rack_y, 0.12), (0.34, 0.42, 0.16), rack_steel, 0.018)
                for level_z in (0.8, 2.15, 3.5):
                    add_cube("Rack frame cross brace", (rack_x + side_x, rack_y, level_z), (0.1, 0.1, 0.62), rack_orange, 0.012)
            for level_z in (1.0, 2.35, 3.7):
                for side_y in (-0.66, 0.66):
                    add_cube("Rack load beam", (rack_x, rack_y + side_y, level_z), (3.0, 0.12, 0.14), rack_orange, 0.018)
                add_cube("Rack shelf deck", (rack_x, rack_y, level_z - 0.1), (2.9, 1.22, 0.1), rack_deck, 0.015)
                for carton_x in (-0.85, 0.0, 0.85):
                    add_cube("Stored freight carton", (rack_x + carton_x, rack_y, level_z + 0.38), (0.72, 0.88, 0.62), rack_box, 0.025)
            for guard_x in (-1.45, 1.45):
                add_cube("Rack upright impact guard", (rack_x + guard_x, rack_y - 0.25, 0.42), (0.34, 0.48, 0.72), rack_guard, 0.035)
    if "warehouse-mezzanine" in selected:
        mezz_steel = material("Warehouse mezzanine structural steel", (0.16, 0.2, 0.24), metallic=0.82, roughness=0.34)
        mezz_deck = material("Warehouse mezzanine floor decking", (0.42, 0.46, 0.48), metallic=0.5, roughness=0.62)
        mezz_rail = material("Warehouse mezzanine safety yellow", (0.96, 0.62, 0.035), metallic=0.22, roughness=0.48)
        mezz_stair = material("Warehouse mezzanine stair treads", (0.27, 0.31, 0.34), metallic=0.68, roughness=0.5)
        mezz_y = -depth * spacing * 0.12
        deck_z = 3.35
        # Elevated deck, perimeter girders and four independent support columns.
        add_cube("Mezzanine elevated deck", (0, mezz_y, deck_z), (7.8, 3.9, 0.18), mezz_deck, 0.025)
        for x in (-3.65, 3.65):
            for y in (mezz_y - 1.72, mezz_y + 1.72):
                add_cube("Mezzanine support column", (x, y, deck_z / 2), (0.22, 0.22, deck_z), mezz_steel, 0.025)
            add_cube("Mezzanine side girder", (x, mezz_y, deck_z - 0.18), (0.2, 3.65, 0.24), mezz_steel, 0.025)
        for y in (mezz_y - 1.82, mezz_y + 1.82):
            add_cube("Mezzanine end girder", (0, y, deck_z - 0.18), (7.5, 0.2, 0.24), mezz_steel, 0.025)
        for x in (-2.5, -1.25, 0, 1.25, 2.5):
            add_cube("Mezzanine floor joist", (x, mezz_y, deck_z - 0.3), (0.1, 3.45, 0.18), mezz_steel, 0.012)
        # Guardrails on exposed long edges; stair opening is kept clear at the front-left corner.
        for x in (-3.45, -2.25, -1.05, 0.15, 1.35, 2.55, 3.45):
            for side_y in (mezz_y - 1.82, mezz_y + 1.82):
                if side_y < mezz_y and x < -2.0:
                    continue
                add_cube("Mezzanine guardrail upright", (x, side_y, deck_z + 0.48), (0.08, 0.08, 0.96), mezz_rail, 0.012)
        for side_y in (mezz_y - 1.82, mezz_y + 1.82):
            add_cube("Mezzanine top safety rail", (0, side_y, deck_z + 0.92), (7.5, 0.08, 0.08), mezz_rail, 0.012)
            add_cube("Mezzanine mid safety rail", (0, side_y, deck_z + 0.48), (7.5, 0.06, 0.06), mezz_rail, 0.01)
        for x in (-3.45, 3.45):
            add_cube("Mezzanine end top rail", (x, mezz_y, deck_z + 0.92), (0.08, 3.55, 0.08), mezz_rail, 0.012)
            add_cube("Mezzanine end mid rail", (x, mezz_y, deck_z + 0.48), (0.06, 3.55, 0.06), mezz_rail, 0.01)
        # Static access stair with separate treads and two sloped stringers.
        stair_x = -2.75
        stair_start_y = mezz_y - 4.0
        stair_count = 10
        stair_rise = (deck_z - 0.28) / stair_count
        stair_run = 0.34
        for step in range(stair_count):
            step_y = stair_start_y + step * stair_run
            step_z = 0.18 + (step + 0.5) * stair_rise
            add_cube("Mezzanine access stair tread %02d" % (step + 1), (stair_x, step_y, step_z), (1.05, 0.34, 0.09), mezz_stair, 0.018)
        stair_length = math.sqrt((stair_count * stair_run) ** 2 + (deck_z - 0.28) ** 2)
        stair_angle = math.atan2(deck_z - 0.28, stair_count * stair_run)
        for rail_x in (stair_x - 0.58, stair_x + 0.58):
            stringer = add_cube("Mezzanine stair stringer", (rail_x, stair_start_y + (stair_count * stair_run) / 2, deck_z / 2), (0.12, stair_length, 0.16), mezz_steel, 0.015)
            stringer.rotation_euler[0] = -stair_angle
            add_cube("Mezzanine stair handrail post", (rail_x, stair_start_y + 0.2, 0.72), (0.07, 0.07, 1.05), mezz_rail, 0.012)
            add_cube("Mezzanine stair handrail post", (rail_x, stair_start_y + stair_count * stair_run - 0.15, deck_z + 0.38), (0.07, 0.07, 0.85), mezz_rail, 0.012)
            handrail = add_cube("Mezzanine stair handrail", (rail_x, stair_start_y + (stair_count * stair_run) / 2, deck_z / 2 + 0.48), (0.07, stair_length, 0.07), mezz_rail, 0.012)
            handrail.rotation_euler[0] = -stair_angle
    if "warehouse-handling" in selected:
        handling_steel = material("Warehouse handling equipment steel", (0.16, 0.2, 0.23), metallic=0.78, roughness=0.4)
        handling_red = material("Pallet jack safety red", (0.78, 0.055, 0.025), metallic=0.22, roughness=0.48)
        handling_black = material("Warehouse cart rubber", (0.035, 0.04, 0.045), roughness=0.9)
        handling_mesh = material("Wire cage cart mesh", (0.38, 0.43, 0.46), metallic=0.7, roughness=0.5)
        handling_yellow = material("Warehouse cart safety yellow", (0.95, 0.62, 0.035), metallic=0.2, roughness=0.5)
        base_x = -width * spacing * 0.28
        base_y = depth * spacing * 0.2
        # Manual pallet jack: chassis, twin forks, steering handle and individual load/steer wheels.
        jack_x, jack_y = base_x - 1.8, base_y - 1.2
        add_cube("Pallet jack central chassis", (jack_x, jack_y, 0.34), (0.52, 0.72, 0.18), handling_red, 0.035)
        for fork_x in (-0.34, 0.34):
            add_cube("Pallet jack fork", (jack_x + fork_x, jack_y - 0.92, 0.22), (0.18, 1.9, 0.12), handling_steel, 0.025)
            add_cube("Pallet jack fork roller housing", (jack_x + fork_x, jack_y - 1.82, 0.16), (0.2, 0.2, 0.18), handling_red, 0.018)
            add_cylinder("Pallet jack fork load roller", (jack_x + fork_x, jack_y - 1.85, 0.12), 0.09, 0.14, handling_black, (0, math.pi / 2, 0))
        for wheel_x in (-0.26, 0.26):
            add_cylinder("Pallet jack steering wheel", (jack_x + wheel_x, jack_y + 0.35, 0.18), 0.16, 0.14, handling_black, (0, math.pi / 2, 0))
        add_cube("Pallet jack pump housing", (jack_x, jack_y + 0.48, 0.48), (0.32, 0.28, 0.3), handling_red, 0.035)
        add_cube("Pallet jack tiller stem", (jack_x, jack_y + 0.72, 0.92), (0.09, 0.1, 0.9), handling_steel, 0.025)
        add_cube("Pallet jack tiller grip", (jack_x, jack_y + 0.72, 1.38), (0.58, 0.13, 0.12), handling_black, 0.035)
        add_cube("Pallet jack hydraulic lever", (jack_x + 0.2, jack_y + 0.65, 1.32), (0.08, 0.06, 0.2), handling_red, 0.015)
        # Rolling wire-cage picking cart with four casters, lower tray and mesh side panels.
        cart_x, cart_y = base_x + 2.1, base_y - 0.5
        add_cube("Rolling cage cart lower platform", (cart_x, cart_y, 0.28), (1.35, 1.75, 0.14), handling_steel, 0.025)
        for side_x in (-0.62, 0.62):
            for side_y in (-0.82, 0.82):
                add_cube("Rolling cage cart corner post", (cart_x + side_x, cart_y + side_y, 1.05), (0.07, 0.07, 1.55), handling_steel, 0.015)
            add_cube("Rolling cage cart side mesh panel", (cart_x + side_x, cart_y, 1.05), (0.035, 1.62, 1.42), handling_mesh, 0.008)
        for side_y in (-0.82, 0.82):
            add_cube("Rolling cage cart end mesh panel", (cart_x, cart_y + side_y, 1.05), (1.2, 0.035, 1.42), handling_mesh, 0.008)
            add_cube("Rolling cage cart upper rail", (cart_x, cart_y + side_y, 1.84), (1.32, 0.07, 0.07), handling_steel, 0.012)
        add_cube("Rolling cage cart handle", (cart_x, cart_y - 0.98, 1.28), (1.0, 0.08, 0.08), handling_yellow, 0.018)
        for caster_x in (-0.52, 0.52):
            for caster_y in (-0.7, 0.7):
                add_cube("Rolling cage cart caster fork", (cart_x + caster_x, cart_y + caster_y, 0.18), (0.1, 0.12, 0.18), handling_steel, 0.012)
                add_cylinder("Rolling cage cart caster wheel", (cart_x + caster_x, cart_y + caster_y, 0.12), 0.12, 0.09, handling_black, (math.pi / 2, 0, 0))
        # Small removable tote gives the cart a useful scale reference.
        add_cube("Rolling cage cart storage tote", (cart_x, cart_y + 0.05, 0.62), (0.82, 0.92, 0.52), handling_yellow, 0.025)
    if "warehouse-conveyor" in selected:
        conveyor_steel = material("Conveyor structural steel", (0.16, 0.2, 0.23), metallic=0.78, roughness=0.4)
        conveyor_belt = material("Conveyor belt rubber", (0.035, 0.045, 0.05), roughness=0.9)
        conveyor_roller = material("Conveyor galvanized rollers", (0.52, 0.57, 0.6), metallic=0.82, roughness=0.32)
        conveyor_safety = material("Conveyor safety yellow", (0.96, 0.62, 0.035), metallic=0.2, roughness=0.5)
        # Three modular gravity conveyor lanes with independently editable rollers and legs.
        lane_centers = (-2.6, 0.0, 2.6)
        for lane_index, lane_x in enumerate(lane_centers):
            lane_y = -1.5 + lane_index * 0.1
            lane_length = 5.2
            lane_width = 1.05
            add_cube("Conveyor %d belt frame" % (lane_index + 1), (lane_x, lane_y, 1.05), (lane_width, lane_length, 0.16), conveyor_steel, 0.025)
            add_cube("Conveyor %d rubber belt surface" % (lane_index + 1), (lane_x, lane_y, 1.145), (lane_width * 0.88, lane_length * 0.92, 0.045), conveyor_belt, 0.012)
            for roller_index in range(13):
                roller_y = lane_y - lane_length * 0.43 + roller_index * (lane_length * 0.86 / 12)
                add_cylinder("Conveyor %d roller %02d" % (lane_index + 1, roller_index + 1), (lane_x, roller_y, 1.18), 0.055, lane_width * 0.9, conveyor_roller, (0, math.pi / 2, 0))
            for leg_y in (-1.9, 1.9):
                for leg_x in (-0.38, 0.38):
                    add_cube("Conveyor %d support leg" % (lane_index + 1), (lane_x + leg_x, lane_y + leg_y, 0.55), (0.075, 0.075, 1.0), conveyor_steel, 0.012)
                    add_cube("Conveyor %d adjustable foot" % (lane_index + 1), (lane_x + leg_x, lane_y + leg_y, 0.08), (0.28, 0.28, 0.12), conveyor_steel, 0.018)
            for side_x in (-0.53, 0.53):
                add_cube("Conveyor %d side guard" % (lane_index + 1), (lane_x + side_x, lane_y, 1.3), (0.055, lane_length, 0.24), conveyor_safety, 0.012)
            # Motor and guarded drive end remain separate for later animation/rigging.
            motor_y = lane_y + lane_length / 2 + 0.18
            add_cube("Conveyor %d drive motor" % (lane_index + 1), (lane_x, motor_y, 0.9), (0.42, 0.48, 0.42), conveyor_steel, 0.04)
            add_cylinder("Conveyor %d drive coupling" % (lane_index + 1), (lane_x, motor_y - 0.25, 0.9), 0.13, 0.12, conveyor_roller, (math.pi / 2, 0, 0))
            add_cube("Conveyor %d emergency stop pedestal" % (lane_index + 1), (lane_x + 0.72, lane_y - 1.9, 0.95), (0.18, 0.18, 0.72), conveyor_safety, 0.018)
            add_cylinder("Conveyor %d emergency stop button" % (lane_index + 1), (lane_x + 0.72, lane_y - 1.9, 1.34), 0.085, 0.07, handling_red if "warehouse-handling" in selected else conveyor_belt)
        # Shared cross-transfer roller table joins the conveyor lanes.
        add_cube("Conveyor cross-transfer table frame", (0, 1.55, 1.05), (6.1, 1.1, 0.16), conveyor_steel, 0.025)
        for roller_index in range(15):
            roller_x = -2.8 + roller_index * 0.4
            add_cylinder("Conveyor transfer roller %02d" % (roller_index + 1), (roller_x, 1.55, 1.17), 0.055, 0.95, conveyor_roller, (math.pi / 2, 0, 0))
    if "warehouse-dispatch" in selected:
        # Static shipping/dispatch workstation with parcel scale and roll-cage staging.
        dispatch_frame = material("Dispatch workstation frame", (0.14, 0.17, 0.2), metallic=0.72, roughness=0.42)
        dispatch_top = material("Dispatch worktop", (0.28, 0.32, 0.35), metallic=0.28, roughness=0.48)
        dispatch_screen = material("Dispatch monitor screen", (0.015, 0.055, 0.075), metallic=0.22, roughness=0.28)
        dispatch_blue = material("Dispatch equipment blue", (0.035, 0.22, 0.48), metallic=0.18, roughness=0.55)
        dispatch_green = material("Dispatch status green", (0.035, 0.48, 0.16), metallic=0.12, roughness=0.5)
        dispatch_yellow = material("Dispatch safety yellow", (0.96, 0.62, 0.035), metallic=0.12, roughness=0.5)
        dispatch_y = min(depth * spacing * 0.22, 5.0)
        # Workstation desk, pedestal legs and storage drawers.
        add_cube("Warehouse dispatch desk top", (0, dispatch_y, 1.12), (3.0, 1.05, 0.14), dispatch_top, 0.045)
        for desk_x in (-1.28, 1.28):
            add_cube("Warehouse dispatch desk leg", (desk_x, dispatch_y, 0.58), (0.12, 0.88, 1.0), dispatch_frame, 0.025)
        add_cube("Warehouse dispatch drawer pedestal", (-0.92, dispatch_y - 0.22, 0.68), (0.58, 0.7, 0.82), dispatch_frame, 0.035)
        for drawer_z in (0.48, 0.72, 0.96):
            add_cube("Warehouse dispatch drawer front", (-0.92, dispatch_y - 0.59, drawer_z), (0.5, 0.035, 0.18), dispatch_top, 0.012)
            add_cube("Warehouse dispatch drawer pull", (-0.92, dispatch_y - 0.62, drawer_z), (0.18, 0.035, 0.035), dispatch_yellow, 0.008)
        # Monitor, stand, keyboard and handheld barcode scanner.
        add_cube("Warehouse dispatch monitor stand", (0.15, dispatch_y + 0.12, 1.27), (0.12, 0.12, 0.24), dispatch_frame, 0.02)
        add_cube("Warehouse dispatch monitor housing", (0.15, dispatch_y + 0.12, 1.72), (1.05, 0.12, 0.72), dispatch_frame, 0.035)
        add_cube("Warehouse dispatch monitor screen", (0.15, dispatch_y + 0.045, 1.72), (0.91, 0.025, 0.57), dispatch_screen, 0.012)
        add_cube("Warehouse dispatch keyboard", (0.15, dispatch_y - 0.3, 1.22), (0.72, 0.28, 0.045), dispatch_frame, 0.015)
        add_cube("Warehouse dispatch barcode scanner base", (1.02, dispatch_y - 0.28, 1.2), (0.24, 0.2, 0.08), dispatch_frame, 0.018)
        add_cube("Warehouse dispatch barcode scanner", (1.02, dispatch_y - 0.25, 1.34), (0.1, 0.12, 0.28), dispatch_blue, 0.025)
        add_cube("Warehouse dispatch status indicator", (0.15, dispatch_y + 0.12, 2.12), (0.2, 0.035, 0.055), dispatch_green, 0.01)
        # Shipping label printer with output tray and a visible label blockout.
        add_cube("Warehouse shipping label printer body", (-1.65, dispatch_y - 0.18, 1.42), (0.68, 0.58, 0.48), dispatch_blue, 0.04)
        add_cube("Warehouse shipping label printer output slot", (-1.65, dispatch_y - 0.49, 1.42), (0.42, 0.035, 0.09), dispatch_screen, 0.01)
        add_cube("Warehouse shipping label printer label", (-1.65, dispatch_y - 0.54, 1.33), (0.3, 0.02, 0.16), dispatch_yellow, 0.006)
        # Floor parcel scale with platform, indicator post and display.
        scale_x = 2.55
        add_cube("Warehouse parcel scale platform", (scale_x, dispatch_y - 0.15, 0.18), (1.15, 1.05, 0.18), dispatch_frame, 0.035)
        add_cube("Warehouse parcel scale weighing deck", (scale_x, dispatch_y - 0.15, 0.29), (1.02, 0.92, 0.055), dispatch_top, 0.018)
        add_cube("Warehouse parcel scale indicator post", (scale_x, dispatch_y + 0.48, 0.75), (0.07, 0.07, 0.9), dispatch_frame, 0.012)
        add_cube("Warehouse parcel scale display housing", (scale_x, dispatch_y + 0.43, 1.18), (0.52, 0.16, 0.28), dispatch_frame, 0.02)
        add_cube("Warehouse parcel scale display", (scale_x, dispatch_y + 0.335, 1.18), (0.38, 0.025, 0.14), dispatch_screen, 0.008)
        # Roll-cage cart for outgoing consignments, with mesh-like side rails.
        cage_x, cage_y = -3.0, dispatch_y + 1.9
        add_cube("Dispatch roll cage cart base", (cage_x, cage_y, 0.22), (1.0, 1.25, 0.14), dispatch_frame, 0.025)
        for cage_x_side in (-0.46, 0.46):
            add_cube("Dispatch roll cage vertical post", (cage_x + cage_x_side, cage_y, 0.95), (0.055, 0.055, 1.45), dispatch_frame, 0.012)
            for rail_z in (0.48, 0.82, 1.16, 1.5):
                add_cube("Dispatch roll cage side rail", (cage_x + cage_x_side, cage_y, rail_z), (0.055, 1.2, 0.045), dispatch_frame, 0.008)
        for rail_y in (-0.58, 0.58):
            add_cube("Dispatch roll cage end rail", (cage_x, cage_y + rail_y, 0.95), (0.92, 0.055, 1.4), dispatch_frame, 0.012)
        add_cube("Dispatch roll cage parcel carton", (cage_x, cage_y, 0.72), (0.65, 0.72, 0.62), dispatch_yellow, 0.025)
        # Small outgoing parcel stack and floor safety outline.
        for stack_index in range(3):
            add_cube("Dispatch outgoing parcel", (3.65, dispatch_y + 1.1, 0.42 + stack_index * 0.42), (0.72, 0.72, 0.38), dispatch_yellow, 0.025)
        add_cube("Dispatch workstation safety mat", (0, dispatch_y, 0.07), (4.1, 2.5, 0.08), dispatch_blue, 0.025)
    if "warehouse-inventory" in selected:
        # Static pick-face shelving and mobile fulfillment cart; all parts remain editable.
        inv_steel = material("Inventory shelving structural steel", (0.12, 0.16, 0.2), metallic=0.82, roughness=0.4)
        inv_deck = material("Inventory shelf decks", (0.36, 0.39, 0.41), metallic=0.48, roughness=0.52)
        inv_blue = material("Inventory tote blue", (0.025, 0.2, 0.48), metallic=0.08, roughness=0.62)
        inv_orange = material("Inventory tote orange", (0.92, 0.25, 0.025), metallic=0.08, roughness=0.62)
        inv_green = material("Inventory tote green", (0.035, 0.42, 0.16), metallic=0.08, roughness=0.62)
        inv_label = material("Inventory location labels", (0.94, 0.9, 0.72), roughness=0.7)
        inv_y = -min(depth * spacing * 0.2, 4.5)
        # Two double-bay shelf runs with braced uprights, three levels and labeled bins.
        for bay in range(2):
            rack_x = -3.2 + bay * 3.4
            for post_x in (rack_x - 1.45, rack_x, rack_x + 1.45):
                for post_y in (inv_y - 0.42, inv_y + 0.42):
                    add_cube("Inventory rack upright", (post_x, post_y, 1.65), (0.075, 0.075, 3.25), inv_steel, 0.012)
            for level, shelf_z in enumerate((0.48, 1.48, 2.48)):
                add_cube("Inventory rack shelf deck", (rack_x - 0.72, inv_y, shelf_z), (2.82, 1.0, 0.1), inv_deck, 0.018)
                for edge_y in (inv_y - 0.48, inv_y + 0.48):
                    add_cube("Inventory rack shelf beam", (rack_x - 0.72, edge_y, shelf_z - 0.12), (2.9, 0.065, 0.16), inv_steel, 0.012)
                for tote_index in range(3):
                    tote_x = rack_x - 1.08 + tote_index * 0.72
                    tote_mat = (inv_blue, inv_orange, inv_green)[(bay + level + tote_index) % 3]
                    add_cube("Inventory storage tote", (tote_x, inv_y, shelf_z + 0.28), (0.58, 0.72, 0.42), tote_mat, 0.035)
                    add_cube("Inventory tote location label", (tote_x, inv_y - 0.37, shelf_z + 0.28), (0.32, 0.025, 0.12), inv_label, 0.008)
            # Diagonal back bracing is represented by slim editable struts.
            for brace_y in (inv_y + 0.43,):
                for brace_z in (0.85, 1.85):
                    brace = add_cube("Inventory rack diagonal brace", (rack_x - 0.72, brace_y, brace_z), (2.0, 0.045, 0.045), inv_steel, 0.008)
                    brace.rotation_euler[1] = 0.42
        # Three-tier picking trolley with four caster wheels and a push handle.
        cart_x, cart_y = 3.0, inv_y - 1.8
        for tier_z in (0.42, 0.92, 1.42):
            add_cube("Fulfillment picking cart shelf", (cart_x, cart_y, tier_z), (1.15, 0.72, 0.075), inv_deck, 0.02)
            add_cube("Picking cart tote", (cart_x, cart_y, tier_z + 0.22), (0.85, 0.55, 0.36), inv_blue, 0.025)
        for wheel_x in (-0.48, 0.48):
            for wheel_y in (-0.27, 0.27):
                add_cylinder("Picking cart caster wheel", (cart_x + wheel_x, cart_y + wheel_y, 0.13), 0.11, 0.07, inv_steel, (math.pi / 2, 0, 0))
        for handle_x in (-0.5, 0.5):
            add_cube("Picking cart handle upright", (cart_x + handle_x, cart_y + 0.38, 1.72), (0.055, 0.055, 0.62), inv_steel, 0.012)
        add_cube("Picking cart push handle", (cart_x, cart_y + 0.38, 2.02), (1.05, 0.055, 0.055), inv_steel, 0.012)
        add_cube("Warehouse inventory aisle safety marker", (0, inv_y - 2.7, 0.045), (7.2, 0.08, 0.04), inv_orange, 0.005)
    if "warehouse-cold-storage" in selected:
        # Insulated cold-room blockout with serviceable panels and separate refrigeration equipment.
        cold_panel = material("Cold room insulated panel", (0.72, 0.82, 0.86), metallic=0.18, roughness=0.48)
        cold_trim = material("Cold room panel trim", (0.18, 0.24, 0.28), metallic=0.78, roughness=0.38)
        cold_door = material("Cold room sliding door", (0.58, 0.68, 0.72), metallic=0.42, roughness=0.42)
        cold_blue = material("Cold room refrigeration blue", (0.025, 0.28, 0.52), metallic=0.28, roughness=0.45)
        cold_curtain = material("Cold room PVC strip curtain", (0.28, 0.62, 0.78), roughness=0.3)
        cold_green = material("Cold room status indicator", (0.035, 0.52, 0.18), roughness=0.4)
        cold_yellow = material("Cold room safety marking", (0.96, 0.62, 0.035), roughness=0.55)
        cold_x, cold_y = 0.0, min(depth * spacing * 0.22, 5.0)
        # Compact insulated room shell; front wall is split around the sliding door opening.
        add_cube("Cold room insulated rear wall", (cold_x, cold_y + 2.0, 1.8), (5.8, 0.18, 3.6), cold_panel, 0.025)
        for side_x in (-2.8, 2.8):
            add_cube("Cold room insulated side wall", (side_x, cold_y, 1.8), (0.18, 4.0, 3.6), cold_panel, 0.025)
        add_cube("Cold room insulated roof panel", (cold_x, cold_y, 3.62), (5.8, 4.0, 0.18), cold_panel, 0.025)
        add_cube("Cold room left front wall", (-2.05, cold_y - 2.0, 1.8), (1.5, 0.18, 3.6), cold_panel, 0.025)
        add_cube("Cold room right front wall", (2.05, cold_y - 2.0, 1.8), (1.5, 0.18, 3.6), cold_panel, 0.025)
        add_cube("Cold room door header", (0, cold_y - 2.0, 3.25), (2.6, 0.18, 0.7), cold_panel, 0.025)
        # Sliding insulated door panel, guide rail, rollers and handle.
        add_cube("Cold room sliding insulated door", (1.05, cold_y - 2.12, 1.55), (1.75, 0.09, 2.7), cold_door, 0.035)
        add_cube("Cold room sliding door guide rail", (0, cold_y - 2.18, 2.98), (3.2, 0.1, 0.09), cold_trim, 0.012)
        for roller_x in (-0.62, 0.62):
            add_cylinder("Cold room sliding door roller", (1.05 + roller_x, cold_y - 2.18, 3.0), 0.08, 0.1, cold_trim, (math.pi / 2, 0, 0))
        add_cube("Cold room door pull handle", (1.72, cold_y - 2.2, 1.55), (0.07, 0.06, 0.52), cold_trim, 0.018)
        # Flexible PVC strip curtain at the pedestrian/stock opening.
        for strip in range(8):
            strip_x = -0.82 + strip * 0.235
            add_cube("Cold room PVC strip curtain", (strip_x, cold_y - 2.06, 1.75), (0.19, 0.025, 2.45), cold_curtain, 0.006)
        # External condenser/compressor cabinet, fan grille and pipework.
        condenser_x, condenser_y = 3.65, cold_y + 0.65
        add_cube("Cold room condenser cabinet", (condenser_x, condenser_y, 1.35), (1.1, 0.8, 1.65), cold_trim, 0.045)
        add_cube("Cold room condenser front grille", (condenser_x, condenser_y - 0.42, 1.38), (0.82, 0.035, 1.15), cold_blue, 0.012)
        for fan_z in (1.05, 1.7):
            add_cylinder("Cold room condenser fan hub", (condenser_x, condenser_y - 0.47, fan_z), 0.12, 0.06, cold_door, (math.pi / 2, 0, 0))
            for blade in range(4):
                angle = blade * math.pi / 2
                fan_blade = add_cube("Cold room condenser fan blade", (condenser_x + math.cos(angle) * 0.22, condenser_y - 0.48, fan_z + math.sin(angle) * 0.22), (0.3, 0.035, 0.055), cold_door, 0.008)
                fan_blade.rotation_euler[1] = -angle
        add_cube("Cold room refrigerant pipe riser", (3.15, cold_y + 0.25, 2.55), (0.08, 0.08, 2.3), cold_blue, 0.012)
        add_cube("Cold room temperature controller housing", (-2.35, cold_y - 1.72, 1.7), (0.38, 0.12, 0.48), cold_trim, 0.025)
        add_cube("Cold room temperature controller display", (-2.35, cold_y - 1.79, 1.76), (0.24, 0.025, 0.13), cold_green, 0.008)
        add_cube("Cold room threshold safety strip", (0, cold_y - 2.35, 0.06), (2.7, 0.45, 0.08), cold_yellow, 0.008)
        # Panel seams make the insulated modular construction legible in a blockout.
        for panel_x in (-1.8, -0.6, 0.6, 1.8):
            add_cube("Cold room rear panel seam", (panel_x, cold_y + 1.89, 1.8), (0.025, 0.025, 3.35), cold_trim, 0.004)
    if "warehouse-access-control" in selected:
        # Static editable staff entrance with turnstiles, badge readers and visitor reception.
        access_steel = material("Warehouse access steel", (0.14, 0.18, 0.21), metallic=0.84, roughness=0.32)
        access_glass = material("Warehouse access glass", (0.12, 0.34, 0.42), metallic=0.18, roughness=0.2)
        access_blue = material("Warehouse access reader blue", (0.025, 0.2, 0.46), metallic=0.42, roughness=0.34)
        access_green = material("Warehouse access granted green", (0.06, 0.52, 0.19), metallic=0.12, roughness=0.4)
        access_red = material("Warehouse access denied red", (0.62, 0.035, 0.025), metallic=0.12, roughness=0.42)
        access_yellow = material("Warehouse access safety yellow", (0.98, 0.62, 0.02), metallic=0.12, roughness=0.48)
        access_x, access_y = min(width * spacing * 0.2, 4.5), -min(depth * spacing * 0.22, 4.5)
        # Three waist-high tripod turnstiles with central hubs and arms.
        for gate_i in range(3):
            gx = access_x - 1.45 + gate_i * 1.45
            add_cube("Warehouse staff turnstile base", (gx, access_y, 0.16), (0.72, 0.82, 0.28), access_steel, 0.055)
            add_cylinder("Warehouse staff turnstile pedestal", (gx, access_y, 0.72), 0.13, 0.86, access_steel)
            add_cylinder("Warehouse staff turnstile hub", (gx, access_y - 0.03, 1.0), 0.2, 0.22, access_steel, (math.pi / 2, 0, 0))
            for arm_i in range(3):
                angle = arm_i * (2.0 * math.pi / 3.0)
                add_cube("Warehouse turnstile barrier arm", (gx + math.cos(angle) * 0.48, access_y - 0.03 + math.sin(angle) * 0.48, 1.0), (0.92, 0.07, 0.065), access_steel, 0.018)
            add_cube("Warehouse turnstile status indicator", (gx, access_y - 0.25, 1.35), (0.18, 0.08, 0.12), access_green if gate_i != 2 else access_red, 0.015)
        # Badge readers and card presentation pads at each lane.
        for reader_i in range(3):
            rx = access_x - 1.45 + reader_i * 1.45 + 0.5
            add_cube("Warehouse badge reader post", (rx, access_y - 0.62, 0.68), (0.16, 0.16, 1.3), access_steel, 0.02)
            add_cube("Warehouse badge reader housing", (rx, access_y - 0.74, 1.15), (0.32, 0.14, 0.34), access_blue, 0.025)
            add_cube("Warehouse badge reader screen", (rx, access_y - 0.82, 1.19), (0.2, 0.025, 0.14), access_green, 0.008)
            add_cube("Warehouse card tap symbol plate", (rx, access_y - 0.83, 0.98), (0.16, 0.025, 0.08), access_yellow, 0.006)
        # Visitor check-in counter with monitor, keyboard, desk bell and sign.
        reception_x, reception_y = access_x + 3.7, access_y - 0.2
        add_cube("Warehouse visitor check-in counter", (reception_x, reception_y, 0.58), (2.5, 0.9, 1.05), access_steel, 0.045)
        add_cube("Warehouse visitor reception countertop", (reception_x, reception_y, 1.14), (2.65, 1.0, 0.1), access_glass, 0.025)
        add_cube("Warehouse visitor check-in monitor", (reception_x - 0.48, reception_y + 0.18, 1.65), (0.82, 0.14, 0.62), access_steel, 0.025)
        add_cube("Warehouse visitor check-in display", (reception_x - 0.48, reception_y + 0.095, 1.66), (0.68, 0.025, 0.44), access_blue, 0.01)
        add_cube("Warehouse visitor check-in keyboard", (reception_x + 0.35, reception_y - 0.12, 1.22), (0.56, 0.28, 0.045), access_steel, 0.01)
        add_cylinder("Warehouse visitor desk bell", (reception_x + 0.85, reception_y - 0.22, 1.22), 0.09, 0.06, access_yellow)
        add_cube("Warehouse visitor sign panel", (reception_x, reception_y + 0.58, 2.25), (2.0, 0.08, 0.52), access_blue, 0.02)
        # Badge printer and visitor pass holder.
        add_cube("Warehouse visitor badge printer", (reception_x + 1.75, reception_y - 0.05, 1.38), (0.48, 0.46, 0.42), access_steel, 0.025)
        add_cube("Warehouse visitor badge printer output", (reception_x + 1.75, reception_y - 0.3, 1.3), (0.28, 0.025, 0.06), access_yellow, 0.006)
        add_cube("Warehouse visitor pass holder", (reception_x + 1.25, reception_y + 0.12, 1.22), (0.22, 0.12, 0.3), access_glass, 0.012)
        # Queue guide rails and bollards keep the entry lanes organized.
        for rail_x in (access_x - 2.5, access_x + 2.2):
            for post_y in (access_y - 1.7, access_y - 3.2):
                add_cylinder("Warehouse entrance queue rail post", (rail_x, post_y, 0.52), 0.055, 1.04, access_steel)
            add_cube("Warehouse entrance queue rail", (rail_x, access_y - 2.45, 0.82), (0.07, 1.55, 0.07), access_steel, 0.015)
        for bollard_x in (access_x - 3.0, access_x + 3.0):
            add_cylinder("Warehouse entrance protective bollard", (bollard_x, access_y - 0.1, 0.55), 0.11, 1.1, access_yellow)
        # Floor lane markings and a separate accessible walk-through gate.
        for lane_i in range(4):
            lane_x = access_x - 2.15 + lane_i * 1.45
            add_cube("Warehouse staff entry floor lane stripe", (lane_x, access_y - 2.0, 0.035), (0.055, 4.0, 0.035), access_yellow, 0.004)
        add_cube("Warehouse accessible entry gate frame", (access_x + 2.9, access_y, 1.2), (0.12, 0.12, 2.4), access_steel, 0.02)
        add_cube("Warehouse accessible entry gate crossbar", (access_x + 3.45, access_y, 2.3), (1.2, 0.12, 0.12), access_steel, 0.02)
        add_cube("Warehouse accessible entry gate swing panel", (access_x + 3.45, access_y - 0.42, 1.1), (1.0, 0.045, 1.8), access_glass, 0.018)
    if "warehouse-quality-control" in selected:
        # Static editable receiving-inspection and QA hold/release station.
        qa_steel = material("Warehouse QA steel", (0.16, 0.2, 0.23), metallic=0.82, roughness=0.34)
        qa_surface = material("Warehouse QA bench surface", (0.68, 0.7, 0.69), metallic=0.42, roughness=0.38)
        qa_blue = material("Warehouse QA equipment blue", (0.035, 0.2, 0.42), metallic=0.38, roughness=0.42)
        qa_green = material("Warehouse QA accepted green", (0.08, 0.42, 0.17), metallic=0.18, roughness=0.48)
        qa_red = material("Warehouse QA hold red", (0.62, 0.045, 0.025), metallic=0.2, roughness=0.48)
        qa_yellow = material("Warehouse QA caution yellow", (0.98, 0.62, 0.025), metallic=0.12, roughness=0.5)
        qa_x, qa_y = -min(width * spacing * 0.22, 4.8), min(depth * spacing * 0.2, 4.0)
        # Inspection bench with legs, lower shelf and raised rear lip.
        add_cube("Warehouse QA inspection bench top", (qa_x, qa_y, 1.02), (3.8, 1.15, 0.14), qa_surface, 0.025)
        for lx in (-1.7, 1.7):
            for ly in (-0.45, 0.45):
                add_cube("Warehouse QA inspection bench leg", (qa_x + lx, qa_y + ly, 0.5), (0.09, 0.09, 1.0), qa_steel, 0.012)
        add_cube("Warehouse QA bench lower shelf", (qa_x, qa_y, 0.25), (3.4, 0.85, 0.08), qa_steel, 0.015)
        add_cube("Warehouse QA bench rear lip", (qa_x, qa_y + 0.56, 1.2), (3.7, 0.06, 0.25), qa_steel, 0.012)
        # Lighted inspection frame and overhead lamp.
        for frame_x in (-1.35, 1.35):
            add_cube("Warehouse QA inspection frame upright", (qa_x + frame_x, qa_y + 0.3, 2.0), (0.07, 0.07, 1.6), qa_steel, 0.012)
        add_cube("Warehouse QA inspection frame crossbar", (qa_x, qa_y + 0.3, 2.78), (2.75, 0.07, 0.07), qa_steel, 0.012)
        add_cube("Warehouse QA inspection light housing", (qa_x, qa_y + 0.24, 2.67), (1.45, 0.22, 0.1), qa_yellow, 0.02)
        # Digital readout and sample measuring equipment.
        add_cube("Warehouse QA digital gauge housing", (qa_x + 1.45, qa_y - 0.2, 1.45), (0.46, 0.18, 0.32), qa_blue, 0.025)
        add_cube("Warehouse QA digital gauge display", (qa_x + 1.45, qa_y - 0.3, 1.48), (0.28, 0.025, 0.13), qa_green, 0.008)
        add_cube("Warehouse QA caliper beam", (qa_x - 0.65, qa_y - 0.1, 1.16), (0.82, 0.045, 0.045), qa_steel, 0.008)
        add_cube("Warehouse QA caliper fixed jaw", (qa_x - 1.02, qa_y - 0.1, 1.23), (0.05, 0.05, 0.18), qa_steel, 0.008)
        add_cube("Warehouse QA caliper sliding jaw", (qa_x - 0.3, qa_y - 0.1, 1.23), (0.05, 0.05, 0.18), qa_steel, 0.008)
        # Sample parcel carton on the inspection surface.
        qa_carton = material("Warehouse QA sample carton", (0.55, 0.31, 0.12), metallic=0.0, roughness=0.9)
        add_cube("Warehouse QA sample parcel", (qa_x, qa_y - 0.2, 1.3), (0.72, 0.58, 0.48), qa_carton, 0.025)
        add_cube("Warehouse QA parcel tape", (qa_x, qa_y - 0.2, 1.55), (0.1, 0.59, 0.025), qa_yellow, 0.005)
        # Two clearly differentiated quarantine and accepted pallet bays.
        for bay_x, bay_mat, bay_name in ((qa_x - 3.2, qa_red, "HOLD"), (qa_x + 3.2, qa_green, "RELEASED")):
            add_cube("Warehouse QA status bay floor marker " + bay_name, (bay_x, qa_y - 0.6, 0.045), (2.4, 2.5, 0.045), bay_mat, 0.008)
            for rack_z in (0.65, 1.45):
                add_cube("Warehouse QA status rack shelf " + bay_name, (bay_x, qa_y - 0.1, rack_z), (2.0, 0.75, 0.1), qa_steel, 0.018)
            for rack_x in (-0.92, 0.92):
                add_cube("Warehouse QA status rack upright " + bay_name, (bay_x + rack_x, qa_y - 0.1, 1.0), (0.08, 0.08, 1.95), qa_steel, 0.012)
            add_cube("Warehouse QA status sign " + bay_name, (bay_x, qa_y + 0.38, 2.0), (1.7, 0.08, 0.42), bay_mat, 0.02)
        # Inspection clipboard and label printer.
        add_cube("Warehouse QA clipboard", (qa_x - 1.35, qa_y - 0.28, 1.18), (0.32, 0.42, 0.035), qa_yellow, 0.008)
        add_cube("Warehouse QA label printer body", (qa_x + 2.25, qa_y - 0.12, 1.38), (0.62, 0.5, 0.42), qa_blue, 0.02)
        add_cube("Warehouse QA label printer output slot", (qa_x + 2.25, qa_y - 0.38, 1.28), (0.38, 0.025, 0.06), qa_steel, 0.008)
        # Safety boundary around inspection and quarantine work zone.
        for stripe_x in (qa_x - 4.65, qa_x + 4.65):
            add_cube("Warehouse QA floor safety stripe", (stripe_x, qa_y - 0.6, 0.04), (0.08, 3.1, 0.04), qa_yellow, 0.004)
    if "warehouse-battery-charging" in selected:
        # Static editable electric industrial-truck charging bay; no electrical simulation.
        charge_steel = material("Warehouse charger structural steel", (0.14, 0.18, 0.22), metallic=0.84, roughness=0.36)
        charge_yellow = material("Warehouse charging safety yellow", (0.98, 0.62, 0.025), metallic=0.14, roughness=0.48)
        charge_blue = material("Warehouse charging equipment blue", (0.025, 0.18, 0.42), metallic=0.28, roughness=0.42)
        charge_black = material("Warehouse charging cable rubber", (0.025, 0.03, 0.035), roughness=0.9)
        charge_white = material("Warehouse charging equipment white", (0.82, 0.85, 0.86), metallic=0.18, roughness=0.42)
        charge_x, charge_y = min(width * spacing * 0.18, 4.0), min(depth * spacing * 0.18, 4.0)
        # Three individual charger cabinets with controls and cable connection points.
        for charger_i in range(3):
            cx = charge_x - 2.4 + charger_i * 2.4
            add_cube("Warehouse industrial battery charger cabinet", (cx, charge_y + 1.8, 1.35), (0.78, 0.48, 2.5), charge_blue, 0.035)
            add_cube("Warehouse battery charger control panel", (cx, charge_y + 1.53, 1.75), (0.48, 0.035, 0.52), charge_white, 0.012)
            add_cube("Warehouse charger status indicator", (cx, charge_y + 1.5, 2.0), (0.12, 0.025, 0.07), charge_yellow, 0.006)
            add_cube("Warehouse charger lower ventilation grille", (cx, charge_y + 1.52, 0.72), (0.46, 0.035, 0.28), charge_steel, 0.008)
            add_cylinder("Warehouse charger cable socket", (cx + 0.34, charge_y + 1.48, 1.05), 0.07, 0.1, charge_steel, (math.pi / 2, 0, 0))
            # Curved cable is represented by a sequence of editable short cylinders.
            for cable_i in range(5):
                cable_z = 1.0 - cable_i * 0.12
                add_cylinder("Warehouse charger hanging cable segment", (cx + 0.48, charge_y + 1.2 - cable_i * 0.04, cable_z), 0.035, 0.22, charge_black, (math.pi / 2, 0, 0))
            add_cube("Warehouse charger connector holster", (cx + 0.5, charge_y + 1.45, 0.92), (0.14, 0.1, 0.28), charge_steel, 0.018)
        # Marked parking/charging bays and wheel stops.
        for bay_i in range(3):
            bx = charge_x - 2.4 + bay_i * 2.4
            add_cube("Warehouse battery charging bay floor", (bx, charge_y - 0.65, 0.045), (2.15, 3.8, 0.045), charge_yellow, 0.006)
            add_cube("Warehouse charging bay wheel stop", (bx, charge_y - 1.8, 0.12), (1.6, 0.14, 0.18), charge_steel, 0.018)
            for side_x in (-0.98, 0.98):
                add_cube("Warehouse charging bay divider stripe", (bx + side_x, charge_y - 0.65, 0.05), (0.055, 3.75, 0.05), charge_white, 0.004)
        # Ventilation extraction duct and a high-mounted emergency isolation switch.
        add_cube("Warehouse charging ventilation riser", (charge_x + 4.0, charge_y + 1.6, 2.6), (0.34, 0.34, 3.8), charge_steel, 0.02)
        add_cube("Warehouse charging ventilation hood", (charge_x + 4.0, charge_y + 1.6, 4.55), (0.9, 0.8, 0.16), charge_steel, 0.025)
        add_cube("Warehouse charging emergency isolation box", (charge_x - 4.1, charge_y + 1.55, 1.5), (0.42, 0.24, 0.58), charge_yellow, 0.02)
        add_cube("Warehouse charging emergency stop button", (charge_x - 4.1, charge_y + 1.4, 1.58), (0.14, 0.04, 0.14), access_red if "warehouse-access-control" in selected else charge_yellow, 0.02)
        # Protective bollards and clear access aisle markings.
        for bollard_x in (charge_x - 4.5, charge_x + 4.5):
            add_cylinder("Warehouse charging bay protective bollard", (bollard_x, charge_y - 0.55, 0.55), 0.09, 1.1, charge_yellow)
        add_cube("Warehouse charging bay aisle boundary", (charge_x, charge_y - 2.75, 0.045), (7.4, 0.08, 0.045), charge_yellow, 0.004)
        add_cube("Warehouse battery charging identification sign", (charge_x, charge_y + 2.25, 3.25), (2.8, 0.1, 0.52), charge_blue, 0.02)
    if "warehouse-fire-suppression" in selected:
        # Static editable fire-protection blockout; no live water, alarm or suppression simulation.
        fire_red = material("Warehouse fire equipment red", (0.68, 0.025, 0.018), metallic=0.18, roughness=0.46)
        fire_pipe = material("Warehouse sprinkler pipe", (0.72, 0.76, 0.78), metallic=0.78, roughness=0.32)
        fire_white = material("Warehouse fire cabinet enamel", (0.88, 0.88, 0.84), metallic=0.12, roughness=0.42)
        fire_glass = material("Warehouse alarm call point glass", (0.04, 0.22, 0.28), metallic=0.12, roughness=0.28)
        fire_x, fire_y = min(width * spacing * 0.18, 4.0), -min(depth * spacing * 0.18, 4.0)
        # Overhead sprinkler mains and branch runs with repeated sprinkler drops/heads.
        add_cylinder("Warehouse fire sprinkler main pipe", (fire_x, fire_y, 4.6), 0.075, 12.0, fire_pipe, (0, math.pi / 2, 0))
        for branch_i in range(4):
            by = fire_y - 3.6 + branch_i * 2.4
            add_cylinder("Warehouse fire sprinkler branch pipe", (fire_x, by, 4.55), 0.052, 7.2, fire_pipe, (0, math.pi / 2, 0))
            for head_i in range(5):
                hx = fire_x - 2.8 + head_i * 1.4
                add_cylinder("Warehouse sprinkler drop pipe", (hx, by, 4.28), 0.025, 0.5, fire_pipe)
                add_cylinder("Warehouse sprinkler head", (hx, by, 4.0), 0.12, 0.08, fire_red)
                add_cube("Warehouse sprinkler deflector plate", (hx, by, 3.94), (0.24, 0.24, 0.025), fire_pipe, 0.008)
        # Riser cabinet and valve assembly.
        add_cube("Warehouse fire riser cabinet", (fire_x - 5.0, fire_y + 2.0, 1.35), (1.1, 0.55, 2.5), fire_red, 0.035)
        add_cube("Warehouse fire riser cabinet label", (fire_x - 5.0, fire_y + 1.69, 1.9), (0.72, 0.025, 0.26), fire_white, 0.008)
        add_cylinder("Warehouse sprinkler riser pipe", (fire_x - 5.0, fire_y + 1.55, 2.9), 0.09, 3.0, fire_pipe)
        add_cylinder("Warehouse sprinkler control valve wheel", (fire_x - 5.0, fire_y + 1.35, 2.5), 0.28, 0.09, fire_red, (math.pi / 2, 0, 0))
        # Hose reel cabinets and hose drums.
        for reel_i in range(2):
            rx = fire_x + 4.2
            ry = fire_y - 2.2 + reel_i * 4.4
            add_cube("Warehouse fire hose reel cabinet", (rx, ry, 1.25), (0.9, 0.48, 1.9), fire_red, 0.035)
            add_cube("Warehouse fire hose reel cabinet window", (rx, ry - 0.25, 1.35), (0.62, 0.035, 0.72), fire_glass, 0.012)
            add_cylinder("Warehouse fire hose reel drum", (rx, ry - 0.34, 1.25), 0.34, 0.12, fire_pipe, (math.pi / 2, 0, 0))
            add_cylinder("Warehouse fire hose reel hub", (rx, ry - 0.43, 1.25), 0.09, 0.08, fire_red, (math.pi / 2, 0, 0))
            add_cube("Warehouse fire hose reel nozzle", (rx + 0.48, ry - 0.32, 0.75), (0.18, 0.12, 0.12), fire_pipe, 0.02)
        # Wall-mounted alarm call points and sounder/strobe housings.
        for alarm_i in range(3):
            ax = fire_x - 3.5 + alarm_i * 3.5
            add_cube("Warehouse fire alarm call point", (ax, fire_y - 4.1, 1.35), (0.28, 0.16, 0.34), fire_red, 0.025)
            add_cube("Warehouse fire alarm call point label", (ax, fire_y - 4.2, 1.55), (0.2, 0.025, 0.06), fire_white, 0.006)
            add_cube("Warehouse fire alarm sounder strobe", (ax, fire_y - 4.05, 2.35), (0.34, 0.18, 0.22), fire_white, 0.025)
            add_cube("Warehouse fire alarm strobe lens", (ax, fire_y - 4.16, 2.35), (0.2, 0.025, 0.1), fire_red, 0.008)
        # Extinguisher stations and unobstructed access floor markers.
        for station_i in range(3):
            sx = fire_x - 4.0 + station_i * 4.0
            add_cube("Warehouse fire extinguisher station backplate", (sx, fire_y - 4.45, 1.0), (0.55, 0.12, 1.65), fire_red, 0.025)
            add_cylinder("Warehouse fire extinguisher cylinder", (sx, fire_y - 4.62, 0.72), 0.16, 0.72, fire_red)
            add_cube("Warehouse fire extinguisher hose", (sx + 0.2, fire_y - 4.6, 0.95), (0.07, 0.06, 0.48), fire_pipe, 0.018)
            add_cube("Warehouse fire equipment floor marker", (sx, fire_y - 4.0, 0.045), (1.1, 0.7, 0.045), fire_red, 0.006)
        add_cube("Warehouse fire protection identification sign", (fire_x, fire_y + 3.2, 3.0), (2.8, 0.12, 0.58), fire_red, 0.025)
    if "warehouse-electrical" in selected:
        # Static editable electrical-infrastructure blockout; no live power simulation.
        elec_steel = material("Warehouse electrical cabinet steel", (0.16, 0.2, 0.23), metallic=0.78, roughness=0.38)
        elec_blue = material("Warehouse electrical cabinet blue", (0.035, 0.16, 0.32), metallic=0.48, roughness=0.42)
        elec_cable = material("Warehouse electrical cable tray", (0.42, 0.47, 0.5), metallic=0.82, roughness=0.36)
        elec_yellow = material("Warehouse electrical warning yellow", (0.96, 0.62, 0.025), metallic=0.16, roughness=0.48)
        elec_white = material("Warehouse electrical socket enamel", (0.82, 0.84, 0.82), metallic=0.22, roughness=0.4)
        elec_green = material("Warehouse electrical status green", (0.04, 0.58, 0.18), metallic=0.12, roughness=0.3)
        elec_x, elec_y = -min(width * spacing * 0.18, 4.0), -min(depth * spacing * 0.18, 4.0)
        # Main distribution cabinets with doors, warning labels and breaker rows.
        for panel_i in range(3):
            px = elec_x - 2.2 + panel_i * 1.65
            add_cube("Warehouse electrical distribution cabinet", (px, elec_y, 1.45), (1.35, 0.62, 2.7), elec_blue, 0.035)
            add_cube("Warehouse electrical cabinet door", (px, elec_y - 0.33, 1.48), (1.18, 0.045, 2.48), elec_steel, 0.02)
            add_cube("Warehouse electrical cabinet warning label", (px, elec_y - 0.36, 2.42), (0.72, 0.025, 0.18), elec_yellow, 0.006)
            for breaker_i in range(4):
                bx = px - 0.34 + (breaker_i % 2) * 0.68
                bz = 1.88 + (breaker_i // 2) * 0.34
                add_cube("Warehouse electrical circuit breaker", (bx, elec_y - 0.39, bz), (0.24, 0.045, 0.22), elec_white, 0.008)
            add_cube("Warehouse electrical cabinet status indicator", (px + 0.42, elec_y - 0.39, 2.08), (0.08, 0.035, 0.08), elec_green, 0.012)
        # Overhead ladder trays with repeated cross-members and cable bundles.
        tray_z = 4.35
        add_cube("Warehouse overhead cable tray side rail", (elec_x, elec_y + 2.4, tray_z), (12.0, 0.08, 0.16), elec_cable, 0.012)
        add_cube("Warehouse overhead cable tray opposite rail", (elec_x, elec_y + 3.0, tray_z), (12.0, 0.08, 0.16), elec_cable, 0.012)
        for tray_i in range(17):
            tx = elec_x - 5.7 + tray_i * 0.71
            add_cube("Warehouse cable tray ladder rung", (tx, elec_y + 2.7, tray_z), (0.07, 0.58, 0.07), elec_cable, 0.008)
        for cable_i in range(3):
            add_cylinder("Warehouse overhead electrical cable", (elec_x, elec_y + 2.55 + cable_i * 0.16, tray_z + 0.1), 0.035, 11.6, elec_blue, (0, math.pi / 2, 0))
        # Conduit drops and junction boxes.
        for drop_i in range(4):
            dx = elec_x - 4.5 + drop_i * 3.0
            add_cylinder("Warehouse electrical conduit vertical run", (dx, elec_y + 2.35, 2.55), 0.045, 3.5, elec_cable)
            add_cube("Warehouse electrical junction box", (dx, elec_y + 2.22, 1.0), (0.38, 0.2, 0.38), elec_steel, 0.025)
        # Industrial wall sockets and isolator/control panel.
        for socket_i in range(4):
            sx = elec_x - 4.5 + socket_i * 3.0
            add_cube("Warehouse industrial electrical socket enclosure", (sx, elec_y - 0.52, 1.05), (0.38, 0.18, 0.42), elec_white, 0.025)
            add_cube("Warehouse industrial socket faceplate", (sx, elec_y - 0.63, 1.05), (0.27, 0.035, 0.3), elec_steel, 0.012)
            add_cylinder("Warehouse industrial socket port", (sx, elec_y - 0.66, 1.05), 0.055, 0.035, elec_blue, (math.pi / 2, 0, 0))
        add_cube("Warehouse lighting control isolator cabinet", (elec_x + 5.0, elec_y - 0.5, 1.55), (0.9, 0.32, 1.35), elec_blue, 0.03)
        add_cube("Warehouse lighting control panel face", (elec_x + 5.0, elec_y - 0.68, 1.62), (0.68, 0.035, 0.95), elec_steel, 0.012)
        for switch_i in range(3):
            add_cube("Warehouse lighting control switch", (elec_x + 4.78 + switch_i * 0.2, elec_y - 0.72, 1.72), (0.08, 0.035, 0.12), elec_white, 0.008)
        # Industrial high-bay fixtures and a compact standby generator blockout.
        for light_i in range(5):
            lx = elec_x - 4.8 + light_i * 2.4
            add_cube("Warehouse industrial high bay light housing", (lx, elec_y + 5.2, 4.65), (0.9, 0.72, 0.18), elec_steel, 0.035)
            add_cube("Warehouse industrial high bay diffuser", (lx, elec_y + 5.2, 4.53), (0.72, 0.56, 0.045), elec_white, 0.018)
        gen_x, gen_y = elec_x + 5.4, elec_y + 5.0
        add_cube("Warehouse standby generator skid", (gen_x, gen_y, 0.22), (3.4, 1.55, 0.28), elec_steel, 0.035)
        add_cube("Warehouse standby generator enclosure", (gen_x, gen_y, 1.25), (3.1, 1.35, 1.8), elec_blue, 0.06)
        add_cube("Warehouse standby generator service panel", (gen_x, gen_y - 0.7, 1.3), (1.1, 0.05, 0.9), elec_steel, 0.018)
        add_cylinder("Warehouse standby generator exhaust", (gen_x + 1.15, gen_y, 2.25), 0.09, 0.65, elec_cable)
        add_cube("Warehouse standby generator fuel tank", (gen_x - 2.0, gen_y, 0.72), (1.0, 0.8, 0.9), elec_steel, 0.04)
    if "warehouse-network" in selected:
        # Static editable IT/communications blockout; no live networking or signal simulation.
        net_dark = material("Warehouse network cabinet dark steel", (0.075, 0.09, 0.12), metallic=0.78, roughness=0.38)
        net_blue = material("Warehouse network equipment blue", (0.035, 0.19, 0.38), metallic=0.48, roughness=0.4)
        net_fiber = material("Warehouse fiber optic accent", (0.12, 0.62, 0.72), metallic=0.32, roughness=0.34)
        net_green = material("Warehouse network status green", (0.04, 0.58, 0.18), metallic=0.12, roughness=0.3)
        net_white = material("Warehouse network label white", (0.82, 0.84, 0.82), metallic=0.18, roughness=0.42)
        net_x, net_y = min(width * spacing * 0.18, 4.0), min(depth * spacing * 0.18, 4.0)
        # Server/network rack bank with vented doors and individual rack equipment.
        for rack_i in range(3):
            rx = net_x - 2.2 + rack_i * 2.0
            add_cube("Warehouse network server rack frame", (rx, net_y, 1.35), (1.25, 0.9, 2.7), net_dark, 0.035)
            add_cube("Warehouse server rack front door", (rx, net_y - 0.47, 1.38), (1.12, 0.055, 2.48), net_blue, 0.025)
            for unit_i in range(6):
                uz = 0.38 + unit_i * 0.34
                add_cube("Warehouse server rack equipment unit", (rx, net_y - 0.515, uz), (0.94, 0.035, 0.24), net_dark, 0.008)
                for led_i in range(3):
                    add_cube("Warehouse server rack status LED", (rx - 0.34 + led_i * 0.12, net_y - 0.54, uz), (0.035, 0.018, 0.035), net_green if led_i == 0 else net_fiber, 0.004)
            add_cube("Warehouse network rack identification label", (rx, net_y - 0.54, 2.55), (0.58, 0.025, 0.12), net_white, 0.006)
        # Wall-mounted patch panels, switches and fiber distribution enclosure.
        for panel_i in range(2):
            px = net_x - 2.0 + panel_i * 3.8
            add_cube("Warehouse wall network patch panel", (px, net_y - 1.0, 2.5), (2.0, 0.22, 0.48), net_dark, 0.025)
            for port_i in range(12):
                port_x = px - 0.82 + port_i * 0.15
                add_cube("Warehouse patch panel network port", (port_x, net_y - 1.13, 2.52), (0.075, 0.035, 0.12), net_fiber, 0.006)
            add_cube("Warehouse network switch chassis", (px, net_y - 1.0, 1.95), (1.85, 0.22, 0.32), net_blue, 0.02)
            for port_i in range(10):
                add_cube("Warehouse network switch port", (px - 0.72 + port_i * 0.16, net_y - 1.13, 1.95), (0.09, 0.035, 0.09), net_dark, 0.004)
        add_cube("Warehouse fiber distribution enclosure", (net_x + 4.8, net_y - 0.9, 2.1), (0.85, 0.42, 1.55), net_white, 0.035)
        add_cube("Warehouse fiber distribution enclosure window", (net_x + 4.8, net_y - 1.13, 2.15), (0.56, 0.035, 0.82), net_blue, 0.012)
        # Overhead cable ladder routes with separate data/fiber bundles and drops.
        tray_z = 4.25
        add_cube("Warehouse data cable tray side rail", (net_x, net_y + 2.1, tray_z), (12.0, 0.08, 0.16), net_dark, 0.012)
        add_cube("Warehouse data cable tray opposite rail", (net_x, net_y + 2.7, tray_z), (12.0, 0.08, 0.16), net_dark, 0.012)
        for rung_i in range(17):
            tx = net_x - 5.7 + rung_i * 0.71
            add_cube("Warehouse data cable ladder rung", (tx, net_y + 2.4, tray_z), (0.07, 0.58, 0.07), net_fiber, 0.008)
        for cable_i in range(4):
            add_cylinder("Warehouse overhead data cable bundle", (net_x, net_y + 2.2 + cable_i * 0.13, tray_z + 0.11), 0.035, 11.6, net_blue if cable_i < 2 else net_fiber, (0, math.pi / 2, 0))
        for drop_i in range(4):
            dx = net_x - 4.5 + drop_i * 3.0
            add_cylinder("Warehouse network conduit drop", (dx, net_y + 2.0, 2.55), 0.04, 3.25, net_dark)
            add_cube("Warehouse network junction enclosure", (dx, net_y + 1.86, 1.0), (0.32, 0.2, 0.32), net_blue, 0.02)
        # Ceiling wireless access points and wall-mounted CCTV/network termination props.
        for ap_i in range(4):
            ax = net_x - 4.5 + ap_i * 3.0
            add_cylinder("Warehouse ceiling Wi-Fi access point", (ax, net_y + 5.0, 4.55), 0.24, 0.12, net_white)
            add_cube("Warehouse Wi-Fi access point status light", (ax, net_y + 5.0, 4.48), (0.06, 0.06, 0.025), net_green, 0.006)
        for term_i in range(3):
            tx = net_x - 3.0 + term_i * 3.0
            add_cube("Warehouse wall network outlet", (tx, net_y - 1.2, 1.1), (0.3, 0.14, 0.34), net_white, 0.02)
            add_cube("Warehouse wall network outlet port", (tx, net_y - 1.29, 1.1), (0.12, 0.025, 0.1), net_fiber, 0.006)
        add_cube("Warehouse network room identification sign", (net_x, net_y - 1.1, 3.35), (2.6, 0.12, 0.38), net_blue, 0.02)
    if "warehouse-hvac" in selected:
        # Static editable HVAC/environmental-control blockout; no airflow or climate simulation.
        hvac_steel = material("Warehouse HVAC galvanized steel", (0.48, 0.53, 0.56), metallic=0.78, roughness=0.42)
        hvac_dark = material("Warehouse HVAC dark grille", (0.09, 0.12, 0.14), metallic=0.62, roughness=0.48)
        hvac_blue = material("Warehouse HVAC control blue", (0.035, 0.2, 0.38), metallic=0.38, roughness=0.42)
        hvac_white = material("Warehouse HVAC enamel", (0.82, 0.84, 0.82), metallic=0.18, roughness=0.4)
        hvac_yellow = material("Warehouse HVAC caution", (0.96, 0.62, 0.025), metallic=0.12, roughness=0.5)
        hvac_green = material("Warehouse HVAC status", (0.04, 0.58, 0.18), metallic=0.1, roughness=0.34)
        hvac_x, hvac_y = -min(width * spacing * 0.18, 4.0), min(depth * spacing * 0.18, 4.0)
        # Industrial air handler with removable-looking access panels, filter bank and fan grille.
        add_cube("Warehouse HVAC air handler base skid", (hvac_x, hvac_y, 0.22), (4.4, 1.65, 0.28), hvac_dark, 0.035)
        add_cube("Warehouse industrial air handler cabinet", (hvac_x, hvac_y, 1.55), (4.1, 1.45, 2.45), hvac_steel, 0.06)
        for door_i in range(3):
            dx = hvac_x - 1.32 + door_i * 1.32
            add_cube("Warehouse air handler access door", (dx, hvac_y - 0.75, 1.58), (1.22, 0.055, 2.12), hvac_white, 0.025)
            add_cube("Warehouse air handler door handle", (dx + 0.43, hvac_y - 0.8, 1.58), (0.055, 0.04, 0.28), hvac_dark, 0.008)
        for filter_i in range(5):
            fx = hvac_x - 1.0 + filter_i * 0.5
            add_cube("Warehouse air handler filter panel", (fx, hvac_y - 0.82, 2.32), (0.38, 0.035, 0.48), hvac_dark, 0.012)
            for slot_i in range(3):
                add_cube("Warehouse air handler filter grille slot", (fx, hvac_y - 0.845, 2.2 + slot_i * 0.1), (0.28, 0.018, 0.025), hvac_steel, 0.004)
        add_cylinder("Warehouse air handler fan hub", (hvac_x + 1.45, hvac_y - 0.82, 1.65), 0.18, 0.08, hvac_dark, (math.pi / 2, 0, 0))
        for blade_i in range(4):
            angle = blade_i * math.pi / 2
            add_cube("Warehouse air handler fan blade", (hvac_x + 1.45 + math.cos(angle) * 0.38, hvac_y - 0.88, 1.65 + math.sin(angle) * 0.38), (0.48, 0.045, 0.12), hvac_blue, 0.025)
        # Main rectangular overhead supply trunk, branches, elbows and drops.
        duct_z = 4.55
        add_cube("Warehouse main HVAC supply duct", (hvac_x + 1.8, hvac_y + 2.8, duct_z), (11.0, 0.82, 0.62), hvac_steel, 0.035)
        add_cube("Warehouse HVAC return duct", (hvac_x + 1.8, hvac_y + 4.15, duct_z), (11.0, 0.68, 0.52), hvac_dark, 0.03)
        for branch_i in range(5):
            bx = hvac_x - 3.0 + branch_i * 2.4
            add_cube("Warehouse HVAC supply branch duct", (bx, hvac_y + 1.55, duct_z - 0.12), (0.48, 2.1, 0.42), hvac_steel, 0.025)
            add_cube("Warehouse HVAC vertical duct drop", (bx, hvac_y + 1.55, 3.72), (0.34, 0.34, 1.35), hvac_steel, 0.02)
            add_cube("Warehouse ceiling supply diffuser frame", (bx, hvac_y + 1.55, 3.02), (0.72, 0.72, 0.12), hvac_white, 0.018)
            for fin_i in range(4):
                add_cube("Warehouse ceiling diffuser louver", (bx - 0.24 + fin_i * 0.16, hvac_y + 1.55, 2.94), (0.035, 0.52, 0.035), hvac_dark, 0.006)
            add_cube("Warehouse HVAC return air grille", (bx, hvac_y + 4.15, 4.12), (0.58, 0.58, 0.12), hvac_dark, 0.018)
        # Roof/wall exhaust fan housings with visible, static fan blades.
        for fan_i in range(2):
            fx = hvac_x + 4.1 + fan_i * 2.0
            add_cube("Warehouse industrial exhaust fan housing", (fx, hvac_y - 1.35, 3.35), (1.35, 0.42, 1.35), hvac_steel, 0.04)
            add_cylinder("Warehouse exhaust fan central hub", (fx, hvac_y - 1.6, 3.35), 0.13, 0.08, hvac_dark, (math.pi / 2, 0, 0))
            for blade_i in range(4):
                angle = blade_i * math.pi / 2
                add_cube("Warehouse exhaust fan blade", (fx + math.cos(angle) * 0.3, hvac_y - 1.66, 3.35 + math.sin(angle) * 0.3), (0.42, 0.045, 0.1), hvac_blue, 0.018)
            add_cube("Warehouse exhaust fan protective grille", (fx, hvac_y - 1.7, 3.35), (1.05, 0.035, 1.05), hvac_dark, 0.025)
        # Environmental controls and an industrial dehumidifier with a drain hose.
        for control_i in range(3):
            cx = hvac_x - 3.0 + control_i * 3.0
            add_cube("Warehouse wall thermostat enclosure", (cx, hvac_y - 1.25, 1.75), (0.42, 0.18, 0.62), hvac_white, 0.025)
            add_cube("Warehouse thermostat display", (cx, hvac_y - 1.36, 1.85), (0.27, 0.025, 0.18), hvac_blue, 0.008)
            add_cube("Warehouse thermostat status indicator", (cx + 0.12, hvac_y - 1.38, 1.55), (0.045, 0.02, 0.045), hvac_green, 0.004)
        dehum_x, dehum_y = hvac_x + 5.0, hvac_y - 3.0
        add_cube("Warehouse industrial dehumidifier cabinet", (dehum_x, dehum_y, 1.0), (1.15, 0.82, 1.9), hvac_white, 0.04)
        add_cube("Warehouse dehumidifier intake grille", (dehum_x, dehum_y - 0.43, 1.0), (0.78, 0.035, 1.15), hvac_dark, 0.02)
        add_cube("Warehouse dehumidifier control panel", (dehum_x + 0.3, dehum_y - 0.46, 1.62), (0.28, 0.035, 0.22), hvac_blue, 0.008)
        add_cylinder("Warehouse dehumidifier drain hose", (dehum_x - 0.55, dehum_y - 0.5, 0.32), 0.045, 1.1, hvac_dark, (0, math.pi / 2, 0))
        add_cube("Warehouse HVAC caution floor marker", (hvac_x + 2.0, hvac_y - 2.5, 0.045), (2.0, 1.0, 0.045), hvac_yellow, 0.008)
    if "warehouse-water-utilities" in selected:
        # Static editable utility-infrastructure props; no fluid, pressure or drainage simulation.
        water_blue = material("Warehouse water utility blue", (0.035, 0.24, 0.58), metallic=0.52, roughness=0.38)
        water_cyan = material("Warehouse potable water pipe", (0.08, 0.58, 0.72), metallic=0.46, roughness=0.34)
        water_steel = material("Warehouse utility stainless steel", (0.52, 0.57, 0.6), metallic=0.82, roughness=0.3)
        water_dark = material("Warehouse utility dark steel", (0.11, 0.14, 0.17), metallic=0.74, roughness=0.4)
        water_green = material("Warehouse compressed air pipe", (0.12, 0.48, 0.2), metallic=0.5, roughness=0.38)
        water_yellow = material("Warehouse drainage caution", (0.96, 0.62, 0.025), metallic=0.12, roughness=0.5)
        util_x, util_y = min(width * spacing * 0.18, 4.0), -min(depth * spacing * 0.18, 4.0)
        # Vertical water storage tank with access hatch, ladder and level gauge props.
        tank_x, tank_y = util_x - 3.0, util_y + 1.8
        add_cylinder("Warehouse water storage tank shell", (tank_x, tank_y, 2.0), 1.05, 3.7, water_steel)
        add_cylinder("Warehouse water tank roof cap", (tank_x, tank_y, 3.92), 1.02, 0.16, water_blue)
        add_cylinder("Warehouse water tank access hatch", (tank_x, tank_y, 4.08), 0.28, 0.12, water_dark)
        add_cube("Warehouse water tank level gauge body", (tank_x + 1.08, tank_y - 0.3, 2.0), (0.12, 0.16, 1.45), water_dark, 0.018)
        add_cube("Warehouse water tank level gauge window", (tank_x + 1.16, tank_y - 0.39, 2.0), (0.035, 0.045, 1.15), water_cyan, 0.008)
        for rung_i in range(7):
            add_cube("Warehouse water tank access ladder rung", (tank_x - 1.02, tank_y - 0.25, 0.55 + rung_i * 0.48), (0.08, 0.5, 0.07), water_dark, 0.012)
        for rail_x in (-1.12, -0.92):
            add_cylinder("Warehouse water tank ladder rail", (tank_x + rail_x, tank_y - 0.25, 2.15), 0.045, 3.25, water_dark)
        # Booster pump skid with paired pump/motor assemblies, manifolds and valves.
        pump_x, pump_y = util_x + 1.0, util_y + 1.8
        add_cube("Warehouse water booster pump skid", (pump_x, pump_y, 0.2), (4.4, 1.6, 0.28), water_dark, 0.035)
        for pump_i in range(2):
            px = pump_x - 1.0 + pump_i * 2.0
            add_cube("Warehouse water booster motor", (px, pump_y, 0.78), (0.9, 0.72, 0.75), water_blue, 0.04)
            add_cylinder("Warehouse water pump casing", (px, pump_y - 0.55, 0.8), 0.36, 0.5, water_steel, (math.pi / 2, 0, 0))
            add_cylinder("Warehouse water pump coupling", (px, pump_y + 0.42, 0.78), 0.12, 0.22, water_dark, (math.pi / 2, 0, 0))
            add_cube("Warehouse water pump control box", (px, pump_y + 0.1, 1.35), (0.42, 0.32, 0.42), water_blue, 0.025)
        # Color-coded overhead potable-water and compressed-air distribution mains.
        pipe_z = 4.35
        add_cylinder("Warehouse overhead potable water main", (util_x + 1.0, util_y + 3.2, pipe_z), 0.11, 11.0, water_cyan, (0, math.pi / 2, 0))
        add_cylinder("Warehouse overhead compressed air main", (util_x + 1.0, util_y + 4.0, pipe_z), 0.09, 11.0, water_green, (0, math.pi / 2, 0))
        for branch_i in range(5):
            bx = util_x - 3.0 + branch_i * 2.0
            add_cylinder("Warehouse water utility vertical pipe drop", (bx, util_y + 3.2, 2.65), 0.065, 3.4, water_cyan)
            add_cylinder("Warehouse compressed air drop", (bx, util_y + 4.0, 2.75), 0.055, 3.2, water_green)
            add_cube("Warehouse utility pipe wall outlet", (bx, util_y + 3.05, 1.0), (0.3, 0.18, 0.38), water_dark, 0.018)
            add_cylinder("Warehouse compressed air quick-connect", (bx, util_y + 3.86, 1.0), 0.095, 0.14, water_green, (math.pi / 2, 0, 0))
        # Branch isolation valves and flanged pipe joints.
        for valve_i in range(4):
            vx = util_x - 2.4 + valve_i * 2.25
            add_cylinder("Warehouse water pipe isolation valve body", (vx, util_y + 3.2, pipe_z), 0.16, 0.28, water_blue, (0, math.pi / 2, 0))
            add_cube("Warehouse water pipe valve handwheel stem", (vx, util_y + 3.2, pipe_z + 0.28), (0.07, 0.07, 0.38), water_dark, 0.008)
            add_cylinder("Warehouse water pipe valve handwheel", (vx, util_y + 3.2, pipe_z + 0.52), 0.22, 0.055, water_blue)
        # Compressed-air receiver vessel with end caps, gauges and safety-valve prop.
        air_x, air_y = util_x + 5.0, util_y + 0.6
        add_cube("Warehouse compressed air receiver support feet", (air_x, air_y, 0.22), (2.9, 1.0, 0.35), water_dark, 0.035)
        add_cylinder("Warehouse compressed air receiver tank", (air_x, air_y, 1.12), 0.62, 2.6, water_steel, (0, math.pi / 2, 0))
        for cap_x in (-1.32, 1.32):
            add_cylinder("Warehouse compressed air receiver end cap", (air_x + cap_x, air_y, 1.12), 0.59, 0.12, water_blue, (0, math.pi / 2, 0))
        add_cylinder("Warehouse compressed air receiver pressure gauge", (air_x, air_y - 0.62, 1.65), 0.17, 0.08, water_steel, (math.pi / 2, 0, 0))
        add_cylinder("Warehouse compressed air receiver safety valve", (air_x + 0.45, air_y, 1.78), 0.09, 0.3, water_blue)
        # Floor trench drain, removable grates, catch basin and downpipe.
        drain_x, drain_y = util_x + 1.5, util_y - 2.3
        add_cube("Warehouse floor trench drain channel", (drain_x, drain_y, 0.08), (9.0, 0.34, 0.14), water_dark, 0.018)
        for grate_i in range(18):
            gx = drain_x - 4.25 + grate_i * 0.5
            add_cube("Warehouse trench drain grate bar", (gx, drain_y, 0.17), (0.055, 0.3, 0.045), water_steel, 0.006)
        add_cube("Warehouse floor drain catch basin", (drain_x + 4.8, drain_y, 0.32), (0.85, 0.75, 0.65), water_dark, 0.025)
        add_cylinder("Warehouse floor drain downpipe", (drain_x + 4.8, drain_y, 0.9), 0.12, 1.0, water_steel)
        add_cube("Warehouse drainage caution floor marker", (drain_x, drain_y - 0.75, 0.045), (3.0, 0.8, 0.045), water_yellow, 0.008)
        # Service identification panel for water and compressed-air isolation.
        add_cube("Warehouse utility isolation panel cabinet", (util_x + 5.0, util_y - 2.1, 1.45), (1.0, 0.38, 1.35), water_blue, 0.03)
        add_cube("Warehouse utility isolation panel face", (util_x + 5.0, util_y - 2.32, 1.48), (0.78, 0.04, 1.05), water_steel, 0.015)
        for indicator_i in range(3):
            add_cube("Warehouse utility isolation status indicator", (util_x + 4.72 + indicator_i * 0.25, util_y - 2.35, 1.78), (0.09, 0.025, 0.09), water_cyan if indicator_i == 0 else water_green, 0.008)
    if "warehouse-security-systems" in selected:
        # Static editable indoor security and communications props; no live monitoring or alarm logic.
        sec_blue = material("Warehouse security equipment blue", (0.035, 0.16, 0.34), metallic=0.52, roughness=0.4)
        sec_dark = material("Warehouse security equipment dark", (0.075, 0.09, 0.12), metallic=0.68, roughness=0.38)
        sec_steel = material("Warehouse security equipment steel", (0.48, 0.53, 0.57), metallic=0.78, roughness=0.34)
        sec_white = material("Warehouse security equipment white", (0.82, 0.84, 0.82), metallic=0.18, roughness=0.42)
        sec_red = material("Warehouse security alert red", (0.72, 0.035, 0.025), metallic=0.12, roughness=0.36)
        sec_green = material("Warehouse security status green", (0.035, 0.48, 0.16), metallic=0.08, roughness=0.3)
        sec_amber = material("Warehouse security status amber", (0.95, 0.48, 0.025), metallic=0.08, roughness=0.34)
        sec_x, sec_y = min(width * spacing * 0.18, 4.0) + 8.5, -min(depth * spacing * 0.18, 4.0)
        # Guard/security desk with a static monitor bank and equipment console.
        add_cube("Warehouse security desk counter", (sec_x, sec_y, 0.82), (4.4, 1.35, 0.18), sec_steel, 0.045)
        add_cube("Warehouse security desk front fascia", (sec_x, sec_y + 0.58, 0.43), (4.2, 0.12, 0.72), sec_blue, 0.025)
        add_cube("Warehouse security desk worktop", (sec_x, sec_y, 0.96), (4.5, 1.42, 0.12), sec_dark, 0.025)
        for monitor_i in range(3):
            mx = sec_x - 1.35 + monitor_i * 1.35
            add_cube("Warehouse security desk monitor housing", (mx, sec_y - 0.38, 1.72), (1.12, 0.12, 0.68), sec_dark, 0.025)
            add_cube("Warehouse security desk monitor screen", (mx, sec_y - 0.45, 1.73), (0.96, 0.025, 0.5), sec_blue, 0.012)
            add_cylinder("Warehouse security monitor stand", (mx, sec_y - 0.3, 1.27), 0.045, 0.42, sec_steel)
        # Wall-mounted intrusion-control cabinet and separate door-controller enclosures.
        panel_x, panel_y = sec_x + 4.2, sec_y + 1.8
        add_cube("Warehouse security control cabinet", (panel_x, panel_y, 1.65), (1.25, 0.34, 1.75), sec_blue, 0.035)
        add_cube("Warehouse security control cabinet door", (panel_x, panel_y - 0.19, 1.65), (1.08, 0.045, 1.55), sec_steel, 0.018)
        add_cube("Warehouse security control cabinet display", (panel_x - 0.18, panel_y - 0.22, 1.92), (0.48, 0.025, 0.25), sec_dark, 0.008)
        for led_i in range(3):
            add_cylinder("Warehouse security cabinet status lamp", (panel_x + 0.34, panel_y - 0.24, 2.0 - led_i * 0.2), 0.045, 0.035, (sec_green, sec_amber, sec_red)[led_i], (math.pi / 2, 0, 0))
        for controller_i in range(2):
            cx = panel_x + 1.45 + controller_i * 0.78
            add_cube("Warehouse door controller enclosure", (cx, panel_y, 1.35), (0.62, 0.3, 1.05), sec_white, 0.025)
            add_cube("Warehouse door controller label plate", (cx, panel_y - 0.17, 1.55), (0.42, 0.025, 0.16), sec_blue, 0.006)
            for port_i in range(3):
                add_cube("Warehouse door controller indicator", (cx - 0.14 + port_i * 0.14, panel_y - 0.19, 1.28), (0.055, 0.025, 0.055), sec_green if port_i == 0 else sec_amber, 0.004)
        # Door contact and magnetic sensor housings, plus ceiling PIR sensor domes.
        for sensor_i in range(4):
            dx = sec_x - 4.0 + sensor_i * 1.25
            add_cube("Warehouse door contact sensor body", (dx, sec_y - 2.4, 2.15), (0.22, 0.1, 0.14), sec_white, 0.018)
            add_cube("Warehouse door contact sensor magnet", (dx + 0.32, sec_y - 2.4, 2.15), (0.16, 0.1, 0.14), sec_steel, 0.014)
        for pir_i in range(4):
            px = sec_x - 3.0 + pir_i * 2.0
            add_cylinder("Warehouse ceiling PIR sensor base", (px, sec_y - 0.5, 3.35), 0.16, 0.1, sec_steel)
            add_cylinder("Warehouse ceiling PIR sensor dome", (px, sec_y - 0.5, 3.26), 0.13, 0.12, sec_white)
        # Intercom stations and local panic-button props.
        for intercom_i in range(3):
            ix = sec_x - 3.4 + intercom_i * 2.6
            add_cube("Warehouse wall intercom station", (ix, sec_y - 3.1, 1.55), (0.38, 0.16, 0.62), sec_blue, 0.025)
            add_cube("Warehouse intercom speaker grille", (ix, sec_y - 3.2, 1.68), (0.22, 0.025, 0.16), sec_dark, 0.01)
            add_cylinder("Warehouse intercom call button", (ix, sec_y - 3.22, 1.42), 0.055, 0.035, sec_green, (math.pi / 2, 0, 0))
        for panic_i in range(2):
            bx = sec_x + 2.8 + panic_i * 1.0
            add_cube("Warehouse security panic button backplate", (bx, sec_y - 3.1, 1.45), (0.32, 0.12, 0.38), sec_white, 0.02)
            add_cylinder("Warehouse security panic button cap", (bx, sec_y - 3.19, 1.48), 0.09, 0.055, sec_red, (math.pi / 2, 0, 0))
        # Identification placards; props are not certified safety signage.
        add_cube("Warehouse security room identification sign", (sec_x, sec_y + 1.82, 2.85), (2.8, 0.1, 0.42), sec_blue, 0.018)
        add_cube("Warehouse security room sign inset", (sec_x, sec_y + 1.76, 2.85), (2.55, 0.025, 0.22), sec_white, 0.008)
    if "warehouse-packaging-line" in selected:
        # Static editable packaging workcells and shipping-preparation equipment.
        pack_blue = material("Warehouse packaging equipment blue", (0.035, 0.17, 0.36), metallic=0.48, roughness=0.43)
        pack_dark = material("Warehouse packaging equipment dark", (0.075, 0.085, 0.095), metallic=0.62, roughness=0.4)
        pack_steel = material("Warehouse packaging equipment steel", (0.52, 0.56, 0.59), metallic=0.78, roughness=0.34)
        pack_card = material("Warehouse packaging kraft cardboard", (0.52, 0.34, 0.18), metallic=0.02, roughness=0.86)
        pack_tape = material("Warehouse packaging tape", (0.78, 0.67, 0.4), metallic=0.02, roughness=0.42)
        pack_green = material("Warehouse packaging status green", (0.04, 0.42, 0.14), metallic=0.08, roughness=0.32)
        pack_x = -min(width * spacing * 0.18, 4.0) - 8.5
        pack_y = min(depth * spacing * 0.18, 4.0) + 5.0
        # Two packing workcells with table frames, worktops, and under-shelf storage.
        for bench_i in range(2):
            bx = pack_x + bench_i * 4.8
            add_cube("Warehouse packaging bench worktop", (bx, pack_y, 1.02), (3.7, 1.55, 0.16), pack_steel, 0.035)
            add_cube("Warehouse packaging bench front apron", (bx, pack_y + 0.68, 0.78), (3.45, 0.12, 0.3), pack_blue, 0.018)
            for leg_x in (-1.55, 1.55):
                for leg_y in (-0.58, 0.58):
                    add_cube("Warehouse packaging bench leg", (bx + leg_x, pack_y + leg_y, 0.48), (0.12, 0.12, 0.88), pack_dark, 0.012)
            add_cube("Warehouse packaging bench lower shelf", (bx, pack_y, 0.28), (3.25, 1.22, 0.1), pack_steel, 0.018)
            # Flat-packed cartons and a small open carton on each worktop.
            for carton_i in range(3):
                cx = bx - 1.05 + carton_i * 0.78
                add_cube("Warehouse packaging carton stack", (cx, pack_y - 0.18, 1.19), (0.62, 0.48, 0.34), pack_card, 0.018)
            add_cube("Warehouse open carton base", (bx + 1.05, pack_y + 0.25, 1.22), (0.72, 0.58, 0.12), pack_card, 0.012)
            for flap_i in range(4):
                fx = bx + (0.0 if flap_i < 2 else 0.0)
                fy = pack_y + (0.25 if flap_i % 2 == 0 else -0.04)
                add_cube("Warehouse open carton flap", (fx, fy, 1.36), (0.72 if flap_i < 2 else 0.12, 0.12 if flap_i < 2 else 0.58, 0.035), pack_card, 0.008)
            # Tape dispenser and desktop parcel scale.
            add_cube("Warehouse tape dispenser base", (bx - 1.25, pack_y - 0.55, 1.18), (0.48, 0.32, 0.08), pack_dark, 0.018)
            add_cylinder("Warehouse tape dispenser roll", (bx - 1.25, pack_y - 0.55, 1.38), 0.16, 0.12, pack_tape, (0, math.pi / 2, 0))
            add_cube("Warehouse parcel scale platform", (bx + 1.15, pack_y - 0.5, 1.16), (0.72, 0.58, 0.1), pack_dark, 0.018)
            add_cube("Warehouse parcel scale display", (bx + 1.15, pack_y - 0.78, 1.34), (0.38, 0.06, 0.2), pack_blue, 0.012)
            # Compact label printer with paper feed and label roll.
            add_cube("Warehouse shipping label printer body", (bx + 0.15, pack_y - 0.58, 1.28), (0.62, 0.42, 0.42), pack_dark, 0.025)
            add_cube("Warehouse shipping label printer feed slot", (bx + 0.15, pack_y - 0.8, 1.22), (0.36, 0.025, 0.055), pack_steel, 0.006)
            add_cylinder("Warehouse shipping label roll", (bx + 0.15, pack_y - 0.48, 1.54), 0.12, 0.18, pack_tape, (0, math.pi / 2, 0))
        # Powered-looking but non-functional strapping station with guard frame and reel.
        strap_x = pack_x + 9.5
        add_cube("Warehouse strapping machine base", (strap_x, pack_y, 0.34), (2.25, 1.55, 0.35), pack_blue, 0.035)
        add_cube("Warehouse strapping machine table", (strap_x, pack_y, 0.72), (2.05, 1.35, 0.12), pack_steel, 0.02)
        for post_x in (-0.88, 0.88):
            add_cube("Warehouse strapping machine frame upright", (strap_x + post_x, pack_y + 0.48, 1.75), (0.12, 0.12, 2.0), pack_dark, 0.018)
        add_cube("Warehouse strapping machine frame crossbar", (strap_x, pack_y + 0.48, 2.72), (1.88, 0.12, 0.12), pack_dark, 0.018)
        add_cylinder("Warehouse strapping machine strap reel", (strap_x + 1.18, pack_y + 0.35, 1.25), 0.32, 0.14, pack_tape, (0, math.pi / 2, 0))
        add_cube("Warehouse strapping machine control box", (strap_x - 1.18, pack_y - 0.35, 1.12), (0.42, 0.3, 0.58), pack_blue, 0.02)
        add_cube("Warehouse strapping machine status display", (strap_x - 1.18, pack_y - 0.52, 1.28), (0.22, 0.025, 0.12), pack_green, 0.006)
        # Gravity roller outfeed and carton-sealing tunnel blockout.
        out_x = strap_x + 3.3
        add_cube("Warehouse packaging roller conveyor frame", (out_x, pack_y, 0.62), (3.6, 0.78, 0.16), pack_blue, 0.025)
        for roller_i in range(12):
            rx = out_x - 1.62 + roller_i * 0.295
            add_cylinder("Warehouse packaging conveyor roller", (rx, pack_y, 0.76), 0.055, 0.7, pack_steel, (math.pi / 2, 0, 0))
        for rail_y in (-0.43, 0.43):
            add_cube("Warehouse packaging conveyor side rail", (out_x, pack_y + rail_y, 0.86), (3.6, 0.07, 0.22), pack_dark, 0.012)
        add_cube("Warehouse carton sealer tunnel housing", (out_x + 2.55, pack_y, 1.25), (1.25, 1.05, 1.1), pack_blue, 0.035)
        add_cube("Warehouse carton sealer tunnel opening", (out_x + 2.55, pack_y - 0.54, 1.2), (0.72, 0.025, 0.65), pack_dark, 0.012)
        add_cube("Warehouse packaging station ID sign", (pack_x + 4.2, pack_y + 1.55, 2.65), (3.4, 0.1, 0.42), pack_blue, 0.018)
    if "warehouse-returns-processing" in selected:
        # Static editable returns intake, triage, quarantine and disposition props.
        ret_blue = material("Warehouse returns equipment blue", (0.035, 0.16, 0.34), metallic=0.48, roughness=0.43)
        ret_dark = material("Warehouse returns equipment dark", (0.07, 0.085, 0.1), metallic=0.62, roughness=0.4)
        ret_steel = material("Warehouse returns equipment steel", (0.52, 0.56, 0.59), metallic=0.76, roughness=0.36)
        ret_card = material("Warehouse returns cardboard", (0.5, 0.32, 0.17), metallic=0.02, roughness=0.88)
        ret_orange = material("Warehouse returns quarantine orange", (0.9, 0.24, 0.025), metallic=0.12, roughness=0.42)
        ret_green = material("Warehouse returns restock green", (0.035, 0.38, 0.12), metallic=0.08, roughness=0.34)
        ret_red = material("Warehouse returns reject red", (0.58, 0.035, 0.025), metallic=0.08, roughness=0.4)
        ret_x, ret_y = min(width * spacing * 0.18, 4.0) + 8.5, min(depth * spacing * 0.18, 4.0) + 5.0
        # Intake counter and clearly separated triage lanes.
        add_cube("Warehouse returns intake counter base", (ret_x, ret_y, 0.72), (4.2, 1.0, 1.35), ret_blue, 0.035)
        add_cube("Warehouse returns intake counter worktop", (ret_x, ret_y - 0.08, 1.42), (4.35, 1.12, 0.12), ret_steel, 0.025)
        add_cube("Warehouse returns intake counter front panel", (ret_x, ret_y + 0.53, 0.78), (3.9, 0.06, 0.92), ret_dark, 0.018)
        for lane_i, lane_mat in enumerate((ret_green, ret_orange, ret_red)):
            lx = ret_x - 2.7 + lane_i * 2.7
            add_cube("Warehouse returns disposition lane platform", (lx, ret_y - 2.0, 0.22), (2.35, 2.4, 0.12), ret_steel, 0.018)
            add_cube("Warehouse returns disposition lane rear marker", (lx, ret_y - 0.82, 0.42), (2.3, 0.08, 0.35), lane_mat, 0.012)
            for tote_i in range(2):
                add_cube("Warehouse returns disposition tote", (lx - 0.48 + tote_i * 0.96, ret_y - 2.0, 0.62), (0.82, 0.72, 0.68), lane_mat, 0.025)
        # Inspection/photo table, overhead light frame and static camera prop.
        inspect_x, inspect_y = ret_x + 5.0, ret_y - 1.5
        add_cube("Warehouse returns inspection table top", (inspect_x, inspect_y, 0.98), (2.8, 1.7, 0.14), ret_steel, 0.025)
        for ix in (-1.2, 1.2):
            for iy in (-0.65, 0.65):
                add_cube("Warehouse returns inspection table leg", (inspect_x + ix, inspect_y + iy, 0.48), (0.1, 0.1, 0.9), ret_dark, 0.012)
        for ix in (-1.0, 1.0):
            add_cube("Warehouse returns photo booth upright", (inspect_x + ix, inspect_y + 0.42, 2.0), (0.08, 0.08, 2.1), ret_blue, 0.012)
        add_cube("Warehouse returns photo booth crossbar", (inspect_x, inspect_y + 0.42, 3.02), (2.1, 0.08, 0.08), ret_blue, 0.012)
        add_cube("Warehouse returns photo light panel", (inspect_x, inspect_y + 0.34, 2.85), (1.3, 0.06, 0.18), ret_steel, 0.012)
        add_cube("Warehouse returns photo camera body", (inspect_x, inspect_y + 0.05, 2.35), (0.3, 0.24, 0.22), ret_dark, 0.018)
        add_cylinder("Warehouse returns photo camera lens", (inspect_x, inspect_y - 0.09, 2.35), 0.075, 0.08, ret_steel, (math.pi / 2, 0, 0))
        # Caged quarantine holding area with mesh-like bars and a lockable-looking gate.
        cage_x, cage_y = ret_x + 9.0, ret_y + 1.2
        add_cube("Warehouse returns quarantine cage floor", (cage_x, cage_y, 0.12), (3.8, 3.2, 0.12), ret_dark, 0.015)
        for cx in (-1.85, 1.85):
            for cy in (-1.55, 1.55):
                add_cube("Warehouse returns quarantine cage post", (cage_x + cx, cage_y + cy, 1.35), (0.09, 0.09, 2.5), ret_blue, 0.012)
        for bar_i in range(14):
            bx = cage_x - 1.78 + bar_i * 0.274
            add_cube("Warehouse returns quarantine cage grille", (bx, cage_y - 1.55, 1.35), (0.035, 0.035, 2.35), ret_steel, 0.004)
            add_cube("Warehouse returns quarantine rear grille", (bx, cage_y + 1.55, 1.35), (0.035, 0.035, 2.35), ret_steel, 0.004)
        add_cube("Warehouse returns quarantine identification sign", (cage_x, cage_y - 1.62, 2.72), (2.4, 0.08, 0.32), ret_orange, 0.012)
        # Refurbishment workbench with parts bins and a small packing area.
        refurb_x, refurb_y = inspect_x, ret_y - 5.2
        add_cube("Warehouse returns refurbishment bench", (refurb_x, refurb_y, 0.96), (3.2, 1.3, 0.14), ret_card, 0.025)
        for rx in (-1.35, 1.35):
            for ry in (-0.5, 0.5):
                add_cube("Warehouse returns refurbishment bench leg", (refurb_x + rx, refurb_y + ry, 0.48), (0.1, 0.1, 0.9), ret_dark, 0.012)
        for bin_i in range(4):
            add_cube("Warehouse returns refurbishment parts bin", (refurb_x - 1.05 + bin_i * 0.7, refurb_y - 0.28, 1.2), (0.58, 0.48, 0.32), ret_blue, 0.018)
        add_cube("Warehouse returns restock shelving frame", (ret_x + 5.0, ret_y - 8.2, 1.45), (3.8, 0.16, 2.8), ret_blue, 0.018)
        for shelf_i in range(3):
            add_cube("Warehouse returns restock shelf", (ret_x + 5.0, ret_y - 8.05, 0.55 + shelf_i * 0.82), (3.7, 0.62, 0.08), ret_steel, 0.012)
            for carton_i in range(4):
                add_cube("Warehouse returns restock carton", (ret_x + 3.65 + carton_i * 0.88, ret_y - 8.05, 0.82 + shelf_i * 0.82), (0.68, 0.48, 0.42), ret_card, 0.012)
        # Separate reject/recycle containers and workflow sign.
        for bin_i, bin_mat in enumerate((ret_red, ret_dark)):
            bx = ret_x - 5.0 + bin_i * 1.65
            add_cube("Warehouse returns reject and recycle bin", (bx, ret_y - 4.4, 0.72), (1.35, 1.0, 1.35), bin_mat, 0.035)
            add_cube("Warehouse returns bin lid", (bx, ret_y - 4.4, 1.42), (1.42, 1.05, 0.1), ret_steel, 0.018)
        add_cube("Warehouse returns processing station sign", (ret_x, ret_y + 2.0, 2.9), (4.2, 0.1, 0.42), ret_blue, 0.018)
    if "warehouse-staff-amenities" in selected:
        staff_wall = material("Staff amenities warm wall", (0.68, 0.64, 0.53), metallic=0.05, roughness=0.82)
        staff_blue = material("Staff amenities locker blue", (0.055, 0.19, 0.38), metallic=0.42, roughness=0.48)
        staff_trim = material("Staff amenities dark trim", (0.12, 0.15, 0.18), metallic=0.58, roughness=0.42)
        staff_table = material("Staff amenities table laminate", (0.42, 0.26, 0.13), metallic=0.08, roughness=0.62)
        staff_seat = material("Staff amenities chair", (0.12, 0.22, 0.28), metallic=0.24, roughness=0.55)
        staff_white = material("Staff amenities appliance enamel", (0.78, 0.8, 0.78), metallic=0.24, roughness=0.4)
        staff_green = material("Staff amenities plant foliage", (0.08, 0.28, 0.12), metallic=0.0, roughness=0.9)
        staff_x, staff_y = min(width * spacing * 0.18, 4.0), min(depth * spacing * 0.18, 4.0)
        # Compact locker bank with individual doors, vents and handles.
        for locker_i in range(6):
            lx = staff_x - 2.0 + locker_i * 0.68
            add_cube("Staff locker cabinet", (lx, staff_y, 1.05), (0.62, 0.62, 2.0), staff_blue, 0.025)
            add_cube("Staff locker door inset", (lx, staff_y - 0.325, 1.08), (0.53, 0.035, 1.78), staff_trim, 0.012)
            add_cube("Staff locker door panel", (lx, staff_y - 0.35, 1.08), (0.47, 0.025, 1.7), staff_blue, 0.012)
            add_cube("Staff locker handle", (lx + 0.16, staff_y - 0.38, 1.05), (0.035, 0.035, 0.18), staff_white, 0.008)
            for vent_i in range(3):
                add_cube("Staff locker ventilation slot", (lx, staff_y - 0.38, 1.72 + vent_i * 0.07), (0.2, 0.02, 0.025), staff_trim, 0.004)
        # Communal table, four seats and a wall-mounted notice board.
        table_x, table_y = staff_x, staff_y - 2.0
        add_cube("Staff break room table top", (table_x, table_y, 0.82), (2.7, 1.25, 0.12), staff_table, 0.035)
        for tx in (-1.15, 1.15):
            for ty in (-0.48, 0.48):
                add_cube("Staff break room table leg", (table_x + tx, table_y + ty, 0.4), (0.08, 0.08, 0.8), staff_trim, 0.012)
        for seat_x in (-0.9, 0.9):
            for seat_y in (-0.95, 0.95):
                add_cube("Staff break room chair seat", (table_x + seat_x, table_y + seat_y, 0.48), (0.58, 0.55, 0.12), staff_seat, 0.025)
                add_cube("Staff break room chair back", (table_x + seat_x, table_y + seat_y + (0.22 if seat_y < 0 else -0.22), 0.85), (0.58, 0.08, 0.72), staff_seat, 0.025)
        add_cube("Staff notice board", (staff_x, staff_y - 0.42, 2.3), (2.3, 0.08, 1.0), staff_trim, 0.02)
        for note_i in range(4):
            add_cube("Staff notice board paper", (staff_x - 0.78 + note_i * 0.52, staff_y - 0.47, 2.32), (0.38, 0.025, 0.62), staff_white, 0.008)
        # Refreshment counter with microwave, water cooler and vending machine.
        counter_x, counter_y = staff_x + 3.0, staff_y - 1.8
        add_cube("Staff refreshment counter cabinet", (counter_x, counter_y, 0.48), (1.35, 0.68, 0.9), staff_trim, 0.025)
        add_cube("Staff refreshment counter top", (counter_x, counter_y, 0.96), (1.45, 0.76, 0.1), staff_white, 0.02)
        add_cube("Staff microwave body", (counter_x - 0.32, counter_y, 1.35), (0.62, 0.48, 0.55), staff_white, 0.025)
        add_cube("Staff microwave window", (counter_x - 0.3, counter_y - 0.25, 1.36), (0.42, 0.025, 0.32), staff_trim, 0.012)
        add_cube("Staff vending machine body", (counter_x + 1.35, counter_y, 1.05), (0.95, 0.78, 2.1), staff_trim, 0.035)
        add_cube("Staff vending machine display", (counter_x + 1.35, counter_y - 0.405, 1.28), (0.7, 0.025, 1.05), staff_white, 0.012)
        add_cube("Staff vending machine dispensing slot", (counter_x + 1.35, counter_y - 0.42, 0.48), (0.62, 0.035, 0.18), staff_blue, 0.01)
        add_cylinder("Staff water cooler bottle", (counter_x - 1.25, counter_y, 1.55), 0.2, 0.62, staff_white)
        add_cube("Staff water cooler base", (counter_x - 1.25, counter_y, 0.68), (0.48, 0.45, 0.8), staff_white, 0.025)
        # Wall clock and potted plant complete the break area.
        add_cylinder("Staff break room wall clock", (staff_x - 2.3, staff_y - 0.5, 2.5), 0.28, 0.06, staff_white, (math.pi / 2, 0, 0))
        add_cube("Staff break room plant pot", (staff_x + 3.4, staff_y - 3.0, 0.28), (0.42, 0.42, 0.55), staff_table, 0.025)
        for leaf_i in range(5):
            add_cylinder("Staff break room plant leaf", (staff_x + 3.4 + (leaf_i - 2) * 0.08, staff_y - 3.0, 0.72 + (leaf_i % 2) * 0.08), 0.055, 0.55, staff_green)
    if "community-recreation-center" in selected:
        # Static editable recreation-center blockout; no sports, fitness, or occupancy simulation.
        rec_wall = material("Recreation center warm wall", (0.72, 0.7, 0.62), roughness=0.86)
        rec_roof = material("Recreation center roof", (0.12, 0.16, 0.19), metallic=0.2, roughness=0.62)
        rec_glass = material("Recreation center glazing", (0.07, 0.22, 0.3), metallic=0.08, roughness=0.2)
        rec_floor = material("Recreation center sport floor", (0.48, 0.28, 0.13), roughness=0.75)
        rec_line = material("Recreation center court markings", (0.92, 0.9, 0.78), roughness=0.7)
        rec_metal = material("Recreation center dark metal", (0.08, 0.12, 0.15), metallic=0.72, roughness=0.38)
        rec_blue = material("Recreation center blue accent", (0.025, 0.18, 0.42), roughness=0.5)
        rx, ry = -width * spacing / 2 - 18.0, depth * spacing / 2 + 8.0
        # Main building, glazed lobby, entry canopy, and exterior service wing.
        add_cube("Recreation center building foundation", (rx, ry, 0.16), (42.0, 28.0, 0.32), rec_floor, 0.04)
        add_cube("Recreation center main building", (rx, ry + 2.0, 5.0), (40.0, 24.0, 9.6), rec_wall, 0.06)
        add_cube("Recreation center flat roof", (rx, ry + 2.0, 9.95), (41.0, 25.0, 0.38), rec_roof, 0.05)
        add_cube("Recreation center glazed lobby", (rx, ry - 10.2, 3.1), (13.0, 0.12, 5.8), rec_glass, 0.025)
        add_cube("Recreation center entrance canopy", (rx, ry - 12.0, 5.3), (16.0, 4.5, 0.3), rec_roof, 0.035)
        for cx in (rx - 7.0, rx + 7.0):
            add_cube("Recreation center canopy column", (cx, ry - 12.0, 2.65), (0.24, 0.24, 5.3), rec_metal, 0.02)
        add_cube("Recreation center exterior sign", (rx, ry - 12.2, 6.2), (8.0, 0.18, 1.4), rec_blue, 0.025)
        # Large indoor gym floor with court lines, center circle, hoops, and bleachers.
        add_cube("Recreation center gym floor", (rx - 9.0, ry + 2.0, 0.42), (21.0, 17.0, 0.16), rec_floor, 0.025)
        for line_y in (ry - 6.0, ry + 10.0):
            add_cube("Recreation center court boundary line", (rx - 9.0, line_y, 0.52), (20.0, 0.07, 0.025), rec_line)
        for line_x in (rx - 19.0, rx + 1.0):
            add_cube("Recreation center court boundary line", (line_x, ry + 2.0, 0.52), (0.07, 16.0, 0.025), rec_line)
        add_cube("Recreation center center court line", (rx - 9.0, ry + 2.0, 0.53), (0.06, 16.0, 0.025), rec_line)
        add_cylinder("Recreation center center court circle", (rx - 9.0, ry + 2.0, 0.54), 2.0, 0.025, rec_line)
        for hoop_x in (rx - 18.0, rx):
            add_cube("Recreation center basketball backboard", (hoop_x, ry + 2.0, 4.0), (0.16, 2.0, 1.3), rec_glass, 0.025)
            add_cylinder("Recreation center basketball rim", (hoop_x + (0.5 if hoop_x < rx - 5 else -0.5), ry + 2.0, 3.3), 0.42, 0.08, rec_metal)
            add_cube("Recreation center hoop support", (hoop_x, ry + 2.0, 2.5), (0.18, 0.18, 3.0), rec_metal, 0.02)
        for row_i in range(4):
            add_cube("Recreation center retractable bleacher row", (rx + 12.0, ry - 4.0 + row_i * 2.0, 0.8 + row_i * 0.42), (7.0, 0.7, 0.18), rec_blue, 0.025)
        # Fitness room equipment represented as static props and storage.
        add_cube("Recreation center fitness room floor", (rx + 11.0, ry + 7.0, 0.42), (13.0, 10.0, 0.16), rec_roof, 0.02)
        for machine_i in range(4):
            mx = rx + 7.0 + machine_i * 2.6
            add_cube("Recreation center fitness machine base", (mx, ry + 6.0, 0.9), (1.5, 2.2, 0.18), rec_metal, 0.03)
            add_cube("Recreation center fitness machine upright", (mx, ry + 6.0, 1.8), (0.12, 0.12, 1.8), rec_metal, 0.02)
            add_cube("Recreation center fitness machine console", (mx, ry + 5.1, 2.5), (0.65, 0.18, 0.45), rec_blue, 0.02)
        add_cube("Recreation center equipment storage rack", (rx + 11.0, ry + 11.0, 1.5), (8.0, 0.7, 2.8), rec_metal, 0.03)
        # Lobby reception, seating, lockers, and changing-room partitions.
        add_cube("Recreation center reception desk", (rx, ry - 6.0, 1.2), (6.0, 1.2, 1.3), rec_roof, 0.04)
        for seat_i in range(4):
            add_cube("Recreation center lobby bench", (rx - 7.0 + seat_i * 4.5, ry - 8.0, 0.65), (3.0, 0.65, 0.16), rec_blue, 0.025)
        for locker_i in range(8):
            lx = rx - 16.0 + locker_i * 1.6
            add_cube("Recreation center locker", (lx, ry + 11.0, 1.35), (1.35, 0.55, 2.7), rec_metal, 0.025)
        add_cube("Recreation center changing-room partition", (rx + 4.0, ry - 5.0, 1.6), (0.16, 8.0, 3.2), rec_wall, 0.02)
        # Parking, accessible entry route, bike racks, site lighting, and planting.
        add_cube("Recreation center parking apron", (rx, ry - 21.0, 0.12), (42.0, 12.0, 0.2), rec_roof, 0.025)
        for stall_i in range(8):
            sx = rx - 18.0 + stall_i * 5.0
            add_cube("Recreation center parking stall line", (sx, ry - 21.0, 0.24), (0.055, 9.0, 0.025), rec_line)
        add_cube("Recreation center accessible entry ramp", (rx, ry - 14.5, 0.35), (5.0, 3.0, 0.25), rec_floor, 0.025)
        for rack_i in range(3):
            add_cube("Recreation center bicycle rack", (rx + 15.0, ry - 12.0 + rack_i * 1.4, 0.7), (0.8, 0.1, 1.1), rec_metal, 0.03)
        for light_i in range(4):
            lx = rx - 15.0 + light_i * 10.0
            add_cylinder("Recreation center site light pole", (lx, ry - 19.0, 3.5), 0.06, 7.0, rec_metal)
            add_cube("Recreation center site light head", (lx, ry - 19.0, 7.05), (0.8, 0.35, 0.2), rec_line, 0.02)
    if "water-treatment-plant" in selected:
        # Static potable-water treatment facility; treatment processes are not simulated.
        water_blue = material("Water treatment process water", (0.12, 0.34, 0.48), roughness=0.22)
        water_concrete = material("Water treatment concrete", (0.61, 0.64, 0.62), roughness=0.86)
        water_steel = material("Water treatment stainless steel", (0.48, 0.55, 0.57), metallic=0.76, roughness=0.38)
        water_white = material("Water treatment buildings", (0.84, 0.86, 0.83), roughness=0.62)
        water_pipe = material("Water treatment pipework", (0.23, 0.46, 0.58), metallic=0.48, roughness=0.4)
        water_safety = material("Water treatment safety markings", (0.94, 0.43, 0.08), roughness=0.58)
        water_green = material("Water treatment landscape", (0.15, 0.29, 0.17), roughness=0.96)
        wx, wy = width * spacing / 2 + 4700.0, depth * spacing / 2 + 3900.0
        add_cube("Water treatment plant graded site", (wx + 80.0, wy + 60.0, 0.06), (250.0, 210.0, 0.12), water_concrete, 0.03)
        # Raw-water intake channel and sequential treatment basins.
        add_cube("Water treatment raw-water channel", (wx - 48.0, wy + 58.0, 0.14), (28.0, 172.0, 0.28), water_blue, 0.02)
        for basin_i in range(4):
            bx = wx + 8.0 + basin_i * 38.0
            add_cube("Water treatment sedimentation basin", (bx, wy + 108.0, 0.5), (30.0, 48.0, 1.0), water_concrete, 0.05)
            add_cube("Water treatment basin water surface", (bx, wy + 108.0, 1.05), (27.0, 44.0, 0.12), water_blue, 0.02)
            add_cube("Water treatment basin divider wall", (bx, wy + 108.0, 2.0), (1.2, 44.0, 2.0), water_concrete, 0.03)
        # Circular clarifiers with central bridges and perimeter walls.
        for clarifier_i in range(3):
            cx = wx + 28.0 + clarifier_i * 58.0
            cy = wy + 30.0
            add_cylinder("Water treatment circular clarifier tank", (cx, cy, 1.2), 20.0, 2.4, water_concrete)
            add_cylinder("Water treatment clarifier water surface", (cx, cy, 2.45), 18.5, 0.12, water_blue)
            add_cube("Water treatment clarifier bridge", (cx, cy, 3.0), (38.0, 1.0, 0.8), water_steel, 0.04)
            add_cylinder("Water treatment clarifier center column", (cx, cy, 3.0), 1.0, 2.0, water_steel)
        # Filter gallery, pump hall, chemical storage and clean-water tanks.
        add_cube("Water treatment rapid filter gallery", (wx + 170.0, wy + 112.0, 6.0), (48.0, 32.0, 12.0), water_white, 0.06)
        for filter_i in range(6):
            fx = wx + 150.0 + (filter_i % 3) * 14.0
            fy = wy + 96.0 + (filter_i // 3) * 18.0
            add_cube("Water treatment filter vessel", (fx, fy, 1.6), (10.0, 12.0, 3.2), water_steel, 0.05)
        add_cube("Water treatment high-lift pump hall", (wx + 170.0, wy + 48.0, 6.0), (46.0, 28.0, 12.0), water_white, 0.06)
        for pump_i in range(4):
            px = wx + 154.0 + pump_i * 11.0
            add_cylinder("Water treatment high-lift pump", (px, wy + 48.0, 2.2), 2.2, 4.4, water_steel)
            add_cylinder("Water treatment pump motor", (px, wy + 48.0, 5.0), 1.5, 3.0, water_pipe)
        for tank_i in range(4):
            tx = wx + 30.0 + tank_i * 34.0
            add_cylinder("Water treatment chemical storage tank", (tx, wy - 34.0, 7.0), 8.0, 14.0, water_steel)
            add_cylinder("Water treatment tank roof", (tx, wy - 34.0, 14.2), 7.8, 0.6, water_white)
            add_cube("Water treatment tank safety label panel", (tx, wy - 42.0, 7.0), (3.0, 0.4, 2.0), water_safety, 0.03)
        for tank_i in range(3):
            tx = wx + 116.0 + tank_i * 42.0
            add_cylinder("Water treatment clearwell tank", (tx, wy - 74.0, 10.0), 15.0, 20.0, water_concrete)
            add_cylinder("Water treatment clearwell roof", (tx, wy - 74.0, 20.2), 14.5, 0.6, water_steel)
        add_cube("Water treatment laboratory and control building", (wx + 204.0, wy + 30.0, 5.0), (34.0, 24.0, 10.0), water_white, 0.06)
        add_cube("Water treatment maintenance workshop", (wx + 204.0, wy + 78.0, 5.0), (32.0, 22.0, 10.0), water_white, 0.06)
        # Exposed process headers and site circulation.
        for pipe_i in range(5):
            px = wx + 16.0 + pipe_i * 34.0
            add_cylinder("Water treatment elevated process pipe", (px, wy + 72.0, 5.0), 0.62, 54.0, water_pipe)
            add_cube("Water treatment pipe rack support", (px, wy + 72.0, 2.8), (1.0, 2.0, 5.6), water_steel, 0.03)
        add_cube("Water treatment plant access road", (wx + 92.0, wy - 108.0, 0.16), (230.0, 10.0, 0.32), water_steel, 0.03)
        for buffer_i in range(10):
            vx = wx + buffer_i * 28.0
            add_cube("Water treatment planted buffer", (vx, wy + 190.0, 0.7), (5.0, 4.0, 1.4), water_green, 0.08)
        for light_i in range(8):
            lx = wx + light_i * 32.0
            add_cylinder("Water treatment yard light pole", (lx, wy - 18.0, 5.0), 0.09, 10.0, water_steel)
            add_cube("Water treatment yard light head", (lx, wy - 18.0, 10.2), (1.0, 0.4, 0.2), water_safety, 0.02)

    if "hydroelectric-dam" in selected:
        # Static editable hydroelectric facility; water, gates, and generation are not simulated.
        hydro_water = material("Hydroelectric reservoir water", (0.10, 0.29, 0.43), roughness=0.24)
        hydro_concrete = material("Hydroelectric dam concrete", (0.57, 0.59, 0.58), roughness=0.82)
        hydro_steel = material("Hydroelectric steel", (0.25, 0.31, 0.35), metallic=0.78, roughness=0.42)
        hydro_white = material("Hydroelectric service buildings", (0.82, 0.84, 0.82), roughness=0.64)
        hydro_safety = material("Hydroelectric safety paint", (0.94, 0.43, 0.08), roughness=0.58)
        hydro_road = material("Hydroelectric access asphalt", (0.12, 0.14, 0.15), roughness=0.94)
        hydro_green = material("Hydroelectric site vegetation", (0.13, 0.27, 0.16), roughness=0.98)
        hx, hy = width * spacing / 2 + 4400.0, depth * spacing / 2 + 3600.0
        add_cube("Hydroelectric reservoir surface", (hx + 24.0, hy + 118.0, 0.10), (270.0, 140.0, 0.20), hydro_water, 0.02)
        add_cube("Hydroelectric downstream tailrace", (hx + 40.0, hy - 58.0, 0.12), (250.0, 62.0, 0.24), hydro_water, 0.02)
        # Broad concrete gravity dam and crest roadway.
        add_cube("Hydroelectric concrete gravity dam", (hx + 40.0, hy + 28.0, 28.0), (270.0, 34.0, 56.0), hydro_concrete, 0.08)
        add_cube("Hydroelectric dam crest roadway", (hx + 40.0, hy + 28.0, 56.5), (276.0, 12.0, 1.0), hydro_road, 0.04)
        for gate_i in range(8):
            gx = hx - 70.0 + gate_i * 31.5
            add_cube("Hydroelectric spillway gate", (gx, hy + 9.0, 37.0), (18.0, 2.0, 22.0), hydro_steel, 0.06)
            add_cube("Hydroelectric spillway gate safety stripe", (gx, hy + 7.7, 37.0), (2.0, 0.5, 21.0), hydro_safety, 0.02)
            add_cube("Hydroelectric gate hoist frame", (gx, hy + 5.0, 53.0), (4.0, 4.0, 10.0), hydro_steel, 0.05)
        # Intake towers, static penstocks, powerhouse and transformer yard.
        for intake_i in range(4):
            ix = hx - 52.0 + intake_i * 62.0
            add_cube("Hydroelectric intake tower base", (ix, hy + 68.0, 12.0), (16.0, 16.0, 24.0), hydro_concrete, 0.05)
            add_cube("Hydroelectric intake trash rack", (ix, hy + 58.0, 15.0), (12.0, 1.0, 18.0), hydro_steel, 0.03)
            add_cylinder("Hydroelectric penstock", (ix, hy - 16.0, 14.0), 3.0, 74.0, hydro_steel, (math.pi / 2, 0, 0))
        add_cube("Hydroelectric powerhouse", (hx + 40.0, hy - 84.0, 12.0), (112.0, 34.0, 24.0), hydro_white, 0.08)
        add_cube("Hydroelectric powerhouse roof", (hx + 40.0, hy - 84.0, 24.5), (116.0, 38.0, 1.0), hydro_steel, 0.04)
        for unit_i in range(4):
            ux = hx - 2.0 + unit_i * 28.0
            add_cylinder("Hydroelectric turbine generator casing", (ux, hy - 84.0, 7.0), 5.0, 8.0, hydro_steel, (0, math.pi / 2, 0))
            add_cube("Hydroelectric generator service plinth", (ux, hy - 84.0, 1.0), (16.0, 12.0, 2.0), hydro_concrete, 0.05)
        add_cube("Hydroelectric switchyard pad", (hx + 148.0, hy - 80.0, 0.5), (62.0, 42.0, 1.0), hydro_concrete, 0.05)
        for transformer_i in range(3):
            tx = hx + 126.0 + transformer_i * 22.0
            add_cube("Hydroelectric step-up transformer", (tx, hy - 80.0, 5.0), (14.0, 12.0, 9.0), hydro_steel, 0.06)
            add_cube("Hydroelectric transformer radiator", (tx, hy - 72.0, 5.0), (10.0, 1.0, 6.0), hydro_safety, 0.03)
        add_cube("Hydroelectric control building", (hx + 184.0, hy - 24.0, 5.0), (34.0, 24.0, 10.0), hydro_white, 0.06)
        add_cube("Hydroelectric maintenance workshop", (hx - 128.0, hy - 84.0, 5.0), (38.0, 26.0, 10.0), hydro_white, 0.06)
        add_cube("Hydroelectric crest access road", (hx + 40.0, hy + 42.0, 57.3), (250.0, 7.0, 0.35), hydro_road, 0.02)
        for marker_i in range(12):
            mx = hx - 94.0 + marker_i * 24.0
            add_cube("Hydroelectric crest safety bollard", (mx, hy + 35.0, 58.2), (0.8, 0.8, 1.8), hydro_safety, 0.04)
        for buffer_i in range(10):
            bx = hx - 120.0 + buffer_i * 34.0
            add_cube("Hydroelectric hillside vegetation buffer", (bx, hy + 198.0, 0.7), (6.0, 5.0, 1.4), hydro_green, 0.08)
        for light_i in range(10):
            lx = hx - 104.0 + light_i * 32.0
            add_cylinder("Hydroelectric site light pole", (lx, hy - 52.0, 5.0), 0.09, 10.0, hydro_steel)
            add_cube("Hydroelectric site light head", (lx, hy - 52.0, 10.2), (1.0, 0.4, 0.2), hydro_safety, 0.02)

    if "geothermal-plant" in selected:
        # Static editable geothermal energy site; wells and process equipment are scenery only.
        geo_ground = material("Geothermal plant graded earth", (0.34, 0.29, 0.22), roughness=0.98)
        geo_concrete = material("Geothermal plant concrete", (0.58, 0.61, 0.6), roughness=0.88)
        geo_steel = material("Geothermal plant steel", (0.29, 0.34, 0.37), metallic=0.78, roughness=0.42)
        geo_pipe = material("Geothermal steam pipes", (0.72, 0.75, 0.73), metallic=0.68, roughness=0.36)
        geo_white = material("Geothermal plant buildings", (0.82, 0.84, 0.81), roughness=0.62)
        geo_orange = material("Geothermal safety markings", (0.94, 0.43, 0.08), roughness=0.58)
        geo_green = material("Geothermal site vegetation", (0.15, 0.28, 0.16), roughness=0.96)
        gx, gy = width * spacing / 2 + 3900.0, depth * spacing / 2 + 3100.0
        add_cube("Geothermal plant graded site", (gx + 80.0, gy + 42.0, 0.06), (240.0, 190.0, 0.12), geo_ground, 0.03)
        for well_i in range(6):
            wx = gx + 22.0 + (well_i % 3) * 34.0
            wy = gy + 18.0 + (well_i // 3) * 46.0
            add_cube("Geothermal well pad", (wx, wy, 0.22), (12.0, 12.0, 0.42), geo_concrete, 0.05)
            add_cylinder("Geothermal well casing", (wx, wy, 2.0), 0.72, 3.2, geo_steel)
            add_cylinder("Geothermal wellhead valve body", (wx, wy, 3.9), 1.15, 1.0, geo_pipe)
            add_cube("Geothermal wellhead cross valve", (wx, wy, 4.7), (4.2, 0.55, 0.48), geo_orange, 0.08)
            add_cylinder("Geothermal wellhead vertical stem", (wx, wy, 5.1), 0.16, 1.0, geo_steel)
        for vessel_i in range(3):
            vx = gx + 35.0 + vessel_i * 28.0
            add_cylinder("Geothermal steam separator vessel", (vx, gy + 112.0, 8.0), 4.2, 16.0, geo_steel)
            add_cylinder("Geothermal separator domed cap", (vx, gy + 112.0, 16.3), 4.15, 1.0, geo_pipe)
            add_cube("Geothermal separator access platform", (vx, gy + 112.0, 5.2), (12.0, 12.0, 0.35), geo_concrete, 0.04)
        add_cube("Geothermal turbine generator hall", (gx + 142.0, gy + 110.0, 8.0), (58.0, 38.0, 16.0), geo_white, 0.08)
        add_cube("Geothermal turbine hall roof", (gx + 142.0, gy + 110.0, 16.2), (60.0, 40.0, 0.7), geo_steel, 0.04)
        for tower_i in range(2):
            tx = gx + 92.0 + tower_i * 46.0
            add_cylinder("Geothermal cooling tower shell", (tx, gy + 48.0, 12.0), 9.0, 24.0, geo_concrete)
            add_cylinder("Geothermal cooling tower upper rim", (tx, gy + 48.0, 24.2), 9.4, 0.7, geo_steel)
            add_cylinder("Geothermal cooling tower basin", (tx, gy + 48.0, 0.8), 10.0, 1.2, geo_concrete)
        for pipe_i in range(4):
            px = gx + 20.0 + pipe_i * 28.0
            add_cylinder("Geothermal elevated steam pipe", (px, gy + 76.0, 9.0), 0.72, 42.0, geo_pipe)
            add_cube("Geothermal pipe rack support", (px, gy + 76.0, 5.2), (1.0, 2.0, 10.4), geo_steel, 0.04)
        add_cube("Geothermal control and switchgear building", (gx + 196.0, gy + 46.0, 4.0), (30.0, 22.0, 8.0), geo_white, 0.06)
        add_cube("Geothermal transformer plinth", (gx + 196.0, gy + 80.0, 0.6), (18.0, 14.0, 1.2), geo_concrete, 0.05)
        add_cube("Geothermal step-up transformer", (gx + 196.0, gy + 80.0, 4.2), (12.0, 9.0, 6.0), geo_steel, 0.08)
        add_cube("Geothermal maintenance workshop", (gx + 42.0, gy + 164.0, 5.0), (34.0, 24.0, 10.0), geo_white, 0.06)
        add_cube("Geothermal access road", (gx + 120.0, gy - 12.0, 0.16), (230.0, 10.0, 0.32), geo_steel, 0.03)
        for buffer_i in range(8):
            add_cube("Geothermal native vegetation buffer", (gx + 10.0 + buffer_i * 30.0, gy + 184.0, 0.65), (5.0, 4.0, 1.3), geo_green, 0.08)
        for light_i in range(8):
            lx = gx + light_i * 32.0
            add_cylinder("Geothermal yard light pole", (lx, gy + 146.0, 5.0), 0.09, 10.0, geo_steel)
            add_cube("Geothermal yard light head", (lx, gy + 146.0, 10.2), (1.0, 0.4, 0.2), geo_orange, 0.02)

    if "wind-farm" in selected:
        # Static editable wind-energy site; turbines and electrical equipment are scenery only.
        wind_soil = material("Wind farm graded earth", (0.35, 0.31, 0.23), roughness=0.98)
        wind_gravel = material("Wind farm access gravel", (0.34, 0.35, 0.33), roughness=0.96)
        wind_concrete = material("Wind farm turbine foundation", (0.63, 0.65, 0.64), roughness=0.9)
        wind_tower = material("Wind turbine tower coating", (0.78, 0.81, 0.8), metallic=0.3, roughness=0.48)
        wind_blade = material("Wind turbine rotor blades", (0.91, 0.92, 0.88), roughness=0.42)
        wind_steel = material("Wind farm electrical steel", (0.34, 0.39, 0.42), metallic=0.8, roughness=0.4)
        wind_white = material("Wind farm operations building", (0.8, 0.83, 0.82), roughness=0.62)
        wind_green = material("Wind farm landscape", (0.16, 0.29, 0.15), roughness=0.98)
        wx, wy = width * spacing / 2 + 3650.0, depth * spacing / 2 + 2950.0
        add_cube("Wind farm graded site", (wx + 115.0, wy + 72.0, 0.05), (270.0, 220.0, 0.1), wind_soil, 0.03)
        # Six tall, non-animated turbine silhouettes with three-blade rotors.
        for turbine_i in range(6):
            tx = wx + 38.0 + (turbine_i % 3) * 92.0
            ty = wy + 36.0 + (turbine_i // 3) * 112.0
            add_cylinder("Wind turbine reinforced concrete foundation", (tx, ty, 1.0), 7.0, 2.0, wind_concrete)
            add_cylinder("Wind turbine tapered tower silhouette", (tx, ty, 38.0), 2.0, 72.0, wind_tower)
            add_cube("Wind turbine nacelle housing", (tx, ty + 3.0, 74.0), (5.0, 12.0, 4.0), wind_tower, 0.3)
            add_cylinder("Wind turbine rotor hub", (tx, ty + 10.0, 74.0), 2.0, 3.0, wind_steel, rotation=(1.5708, 0.0, 0.0))
            for blade_i in range(3):
                angle = blade_i * 2.09439510239
                blade_x = tx + math.sin(angle) * 10.0
                blade_z = 74.0 + math.cos(angle) * 10.0
                blade = add_cube("Wind turbine static rotor blade", (blade_x, ty + 11.8, blade_z), (1.0, 1.5, 20.0), wind_blade, 0.18)
                blade.rotation_euler[1] = angle
            add_cube("Wind turbine aviation warning light", (tx, ty + 3.0, 76.6), (1.2, 1.2, 0.55), wind_steel, 0.08)
        # Met mast, collector substation, transformer and control building.
        mx, my = wx + 245.0, wy + 30.0
        add_cylinder("Wind farm meteorological mast", (mx, my, 32.0), 0.16, 64.0, wind_steel)
        for sensor_i in range(3):
            add_cube("Wind farm met mast sensor arm", (mx + 2.0, my, 54.0 + sensor_i * 3.0), (4.0, 0.18, 0.18), wind_steel, 0.03)
        add_cube("Wind farm collector substation pad", (wx + 232.0, wy + 110.0, 0.3), (48.0, 34.0, 0.6), wind_concrete, 0.05)
        add_cube("Wind farm step-up transformer", (wx + 232.0, wy + 110.0, 5.0), (16.0, 11.0, 9.0), wind_steel, 0.08)
        for radiator_i in range(5):
            add_cube("Wind farm transformer radiator bank", (wx + 224.0 + radiator_i * 4.0, wy + 104.0, 5.0), (0.5, 1.0, 7.0), wind_tower, 0.025)
        add_cube("Wind farm control and operations building", (wx + 236.0, wy + 166.0, 4.0), (34.0, 22.0, 8.0), wind_white, 0.08)
        add_cube("Wind farm maintenance workshop", (wx + 196.0, wy + 166.0, 3.5), (28.0, 18.0, 7.0), wind_white, 0.07)
        # Gravel service spurs, perimeter boundary, vegetation strips and site lights.
        for turbine_i in range(6):
            tx = wx + 38.0 + (turbine_i % 3) * 92.0
            ty = wy + 36.0 + (turbine_i // 3) * 112.0
            add_cube("Wind turbine gravel service spur", (tx, ty - 14.0, 0.12), (8.0, 34.0, 0.24), wind_gravel, 0.025)
        add_cube("Wind farm main access road", (wx + 126.0, wy - 8.0, 0.12), (252.0, 10.0, 0.24), wind_gravel, 0.025)
        for fence_i in range(19):
            fx = wx - 8.0 + fence_i * 15.0
            add_cylinder("Wind farm perimeter fence post", (fx, wy + 190.0, 2.0), 0.11, 4.0, wind_steel)
        add_cube("Wind farm perimeter fence rail", (wx + 127.0, wy + 190.0, 2.0), (278.0, 0.12, 0.16), wind_steel, 0.02)
        for buffer_i in range(14):
            add_cube("Wind farm native vegetation buffer", (wx + buffer_i * 18.0, wy - 26.0, 0.55), (6.0, 4.0, 1.1), wind_green, 0.08)
        for light_i in range(8):
            lx = wx + light_i * 34.0
            add_cylinder("Wind farm service yard light pole", (lx, wy + 150.0, 6.0), 0.1, 12.0, wind_steel)
            add_cube("Wind farm service yard light head", (lx, wy + 150.0, 12.2), (1.2, 0.45, 0.22), wind_white, 0.025)

    if "solar-farm" in selected:
        # Static editable utility-scale photovoltaic site; generation and storage are nonfunctional scenery.
        solar_asphalt = material("Solar farm access road", (0.13, 0.15, 0.16), roughness=0.96)
        solar_soil = material("Solar farm graded ground", (0.34, 0.29, 0.2), roughness=0.98)
        solar_steel = material("Solar farm galvanized rack steel", (0.35, 0.4, 0.43), metallic=0.82, roughness=0.38)
        solar_panel = material("Solar farm photovoltaic panel", (0.035, 0.075, 0.13), metallic=0.5, roughness=0.24)
        solar_silver = material("Solar farm panel frame", (0.68, 0.71, 0.72), metallic=0.72, roughness=0.4)
        solar_white = material("Solar farm equipment building", (0.8, 0.83, 0.82), roughness=0.62)
        solar_green = material("Solar farm vegetation", (0.14, 0.28, 0.15), roughness=0.96)
        solar_yellow = material("Solar farm electrical safety yellow", (0.92, 0.68, 0.08), roughness=0.58)
        fx, fy = width * spacing / 2 + 3400.0, depth * spacing / 2 + 2700.0
        add_cube("Solar farm graded site", (fx + 72.0, fy + 38.0, 0.06), (224.0, 176.0, 0.12), solar_soil, 0.03)
        # Eight repeated PV blocks with elevated rack tables and panel modules.
        for block_i in range(8):
            bx = fx + 12.0 + (block_i % 4) * 48.0
            by = fy + 18.0 + (block_i // 4) * 72.0
            add_cube("Solar farm array service pad", (bx + 16.0, by + 12.0, 0.16), (36.0, 48.0, 0.2), solar_soil, 0.025)
            for row_i in range(6):
                py = by + row_i * 7.0
                for col_i in range(4):
                    px = bx + col_i * 8.0
                    add_cylinder("Solar farm panel rack support post", (px, py, 1.45), 0.09, 2.9, solar_steel)
                    add_cube("Solar farm photovoltaic module", (px + 3.8, py, 3.05), (7.4, 5.8, 0.18), solar_panel, 0.035)
                    add_cube("Solar farm module frame", (px + 3.8, py, 2.94), (7.55, 5.95, 0.08), solar_silver, 0.025)
            add_cube("Solar farm array combiner cabinet", (bx + 34.0, by + 22.0, 1.2), (2.2, 1.6, 2.4), solar_white, 0.04)
        # Inverter skids, battery energy-storage containers and step-up transformer yard.
        for inverter_i in range(8):
            ix = fx + 28.0 + (inverter_i % 4) * 48.0
            iy = fy + 8.0 + (inverter_i // 4) * 72.0
            add_cube("Solar farm inverter skid", (ix, iy, 1.1), (8.0, 4.0, 2.2), solar_white, 0.06)
            add_cube("Solar farm inverter cooling grille", (ix, iy - 2.05, 1.2), (5.5, 0.12, 1.3), solar_steel, 0.025)
        for battery_i in range(4):
            ex = fx + 218.0
            ey = fy + 12.0 + battery_i * 20.0
            add_cube("Solar farm battery storage container", (ex, ey, 3.0), (16.0, 7.0, 6.0), solar_white, 0.08)
            add_cube("Solar farm battery ventilation louver", (ex - 8.1, ey, 3.0), (0.16, 4.5, 3.5), solar_steel, 0.025)
            add_cube("Solar farm battery warning panel", (ex + 8.15, ey, 3.2), (0.12, 2.4, 1.6), solar_yellow, 0.02)
        for transformer_i in range(2):
            tx = fx + 196.0 + transformer_i * 28.0
            add_cube("Solar farm step-up transformer plinth", (tx, fy + 112.0, 0.5), (18.0, 14.0, 1.0), solar_soil, 0.06)
            add_cube("Solar farm step-up transformer", (tx, fy + 112.0, 5.0), (12.0, 8.0, 8.0), solar_steel, 0.08)
            for fin_i in range(5):
                add_cube("Solar farm transformer radiator", (tx - 5.0 + fin_i * 2.5, fy + 107.5, 5.0), (0.35, 0.8, 6.0), solar_silver, 0.02)
        # Operations/control building, access loop, security fence, landscape and lighting.
        add_cube("Solar farm operations and control building", (fx + 174.0, fy + 150.0, 4.0), (34.0, 20.0, 8.0), solar_white, 0.08)
        add_cube("Solar farm maintenance workshop", (fx + 218.0, fy + 150.0, 3.5), (24.0, 18.0, 7.0), solar_white, 0.07)
        add_cube("Solar farm access road", (fx + 104.0, fy - 8.0, 0.12), (218.0, 9.0, 0.24), solar_asphalt, 0.025)
        for fence_i in range(17):
            px = fx - 8.0 + fence_i * 15.0
            add_cylinder("Solar farm perimeter fence post", (px, fy + 166.0, 2.0), 0.11, 4.0, solar_steel)
        add_cube("Solar farm perimeter fence rail", (fx + 112.0, fy + 166.0, 2.0), (240.0, 0.12, 0.16), solar_steel, 0.02)
        for shrub_i in range(12):
            gx = fx + shrub_i * 18.0
            add_cube("Solar farm landscape buffer", (gx, fy - 24.0, 0.5), (5.0, 3.0, 1.0), solar_green, 0.08)
        for light_i in range(8):
            lx = fx + light_i * 30.0
            add_cylinder("Solar farm perimeter light pole", (lx, fy - 14.0, 6.0), 0.1, 12.0, solar_steel)
            add_cube("Solar farm perimeter light head", (lx, fy - 14.0, 12.2), (1.2, 0.45, 0.22), solar_white, 0.025)

    if "electrical-substation" in selected:
        # Static editable high-voltage substation blockout; no live electrical equipment or power flow.
        sub_asphalt = material("Electrical substation asphalt", (0.13, 0.15, 0.16), roughness=0.94)
        sub_concrete = material("Electrical substation concrete", (0.62, 0.65, 0.66), roughness=0.9)
        sub_steel = material("Electrical substation galvanized steel", (0.34, 0.39, 0.42), metallic=0.82, roughness=0.38)
        sub_porcelain = material("Electrical substation insulators", (0.73, 0.77, 0.75), metallic=0.08, roughness=0.28)
        sub_red = material("Electrical substation warning red", (0.68, 0.1, 0.08), roughness=0.55)
        sub_yellow = material("Electrical substation safety yellow", (0.9, 0.66, 0.08), roughness=0.55)
        sub_green = material("Electrical substation landscaping", (0.12, 0.26, 0.14), roughness=0.96)
        sx, sy = width * spacing / 2 + 3100.0, depth * spacing / 2 + 2500.0
        add_cube("Electrical substation secured gravel compound", (sx + 52.0, sy + 26.0, 0.08), (184.0, 150.0, 0.16), sub_asphalt, 0.04)
        # Main transformer bays with radiators, conservator tanks and bunded pads.
        for transformer_i in range(3):
            tx = sx + 28.0 + transformer_i * 48.0
            add_cube("Electrical substation transformer concrete bund", (tx, sy + 52.0, 0.65), (30.0, 22.0, 1.3), sub_concrete, 0.06)
            add_cube("Electrical substation power transformer tank", (tx, sy + 52.0, 8.0), (17.0, 12.0, 13.0), sub_steel, 0.1)
            add_cube("Electrical substation transformer conservator", (tx, sy + 59.0, 15.0), (10.0, 2.0, 2.0), sub_steel, 0.08)
            for radiator_i in range(6):
                rx = tx - 9.5 + radiator_i * 3.8
                add_cube("Electrical substation transformer radiator bank", (rx, sy + 44.0, 7.5), (0.45, 3.0, 9.0), sub_steel, 0.025)
            for bushing_i in range(3):
                bx = tx - 5.0 + bushing_i * 5.0
                add_cylinder("Electrical substation transformer porcelain bushing", (bx, sy + 52.0, 16.0), 0.85, 4.0, sub_porcelain)
        # Gantry frames, busbars, insulator stacks and high-voltage disconnectors.
        for gantry_i in range(4):
            gx = sx + 10.0 + gantry_i * 43.0
            for leg_x in (-9.0, 9.0):
                add_cube("Electrical substation gantry support column", (gx + leg_x, sy + 104.0, 12.0), (0.75, 0.75, 24.0), sub_steel, 0.04)
            add_cube("Electrical substation gantry crossbeam", (gx, sy + 104.0, 24.0), (20.0, 0.8, 0.8), sub_steel, 0.04)
            for phase_i in range(3):
                px = gx - 6.0 + phase_i * 6.0
                add_cylinder("Electrical substation busbar", (px, sy + 104.0, 26.0), 0.16, 19.0, sub_steel, rotation=(0, 1.5708, 0))
                for ins_i in range(3):
                    add_cylinder("Electrical substation busbar insulator stack", (px, sy + 104.0, 22.0 - ins_i * 1.4), 0.42, 0.8, sub_porcelain)
        for bay_i in range(6):
            bx = sx + 8.0 + bay_i * 27.0
            add_cube("Electrical substation disconnect switch frame", (bx, sy + 82.0, 10.0), (12.0, 1.0, 0.5), sub_steel, 0.03)
            add_cube("Electrical substation lightning arrester support", (bx, sy + 72.0, 8.0), (0.5, 0.5, 16.0), sub_steel, 0.03)
        # Control building, relay room, cable trench covers and service equipment.
        add_cube("Electrical substation control building", (sx + 146.0, sy + 48.0, 4.5), (30.0, 20.0, 9.0), sub_concrete, 0.08)
        add_cube("Electrical substation relay room annex", (sx + 146.0, sy + 25.0, 3.5), (18.0, 16.0, 7.0), sub_porcelain, 0.06)
        for trench_i in range(5):
            cx = sx + 12.0 + trench_i * 29.0
            add_cube("Electrical substation cable trench cover", (cx, sy + 18.0, 0.22), (1.4, 58.0, 0.18), sub_concrete, 0.02)
        add_cube("Electrical substation backup generator enclosure", (sx + 146.0, sy - 3.0, 2.5), (14.0, 8.0, 5.0), sub_steel, 0.06)
        # Perimeter fence, warning signage, gatehouse, access lane and lighting.
        for fence_i in range(13):
            fx = sx - 38.0 + fence_i * 15.0
            add_cube("Electrical substation perimeter fence post", (fx, sy - 48.0, 3.0), (0.25, 0.25, 6.0), sub_steel, 0.02)
            add_cube("Electrical substation perimeter fence panel", (fx + 7.5, sy - 48.0, 2.2), (15.0, 0.12, 4.4), sub_steel, 0.02)
        add_cube("Electrical substation gatehouse", (sx - 30.0, sy - 24.0, 3.0), (14.0, 10.0, 6.0), sub_concrete, 0.06)
        for sign_i in range(4):
            add_cube("Electrical substation high voltage warning sign", (sx - 28.0 + sign_i * 42.0, sy - 47.0, 4.0), (2.2, 0.15, 1.4), sub_yellow, 0.02)
        add_cube("Electrical substation access road", (sx + 82.0, sy - 64.0, 0.08), (180.0, 18.0, 0.16), sub_asphalt, 0.03)
        add_cube("Electrical substation landscaped buffer", (sx + 158.0, sy + 116.0, 0.12), (28.0, 48.0, 0.24), sub_green, 0.04)
        for light_i in range(6):
            lx = sx + light_i * 31.0
            add_cylinder("Electrical substation yard light mast", (lx, sy - 70.0, 7.0), 0.12, 14.0, sub_steel)
            add_cube("Electrical substation yard light head", (lx, sy - 70.0, 14.2), (1.8, 0.65, 0.3), sub_porcelain, 0.03)

    if "wastewater-treatment-plant" in selected:
        # Static editable municipal water-treatment campus; all process equipment is nonfunctional scenery.
        water_asphalt = material("Wastewater treatment plant asphalt", (0.13, 0.16, 0.17), roughness=0.95)
        water_concrete = material("Wastewater treatment plant concrete", (0.62, 0.65, 0.64), roughness=0.9)
        water_steel = material("Wastewater treatment plant steel", (0.24, 0.3, 0.32), metallic=0.78, roughness=0.4)
        water_blue = material("Wastewater treatment plant water", (0.08, 0.28, 0.42), metallic=0.12, roughness=0.25)
        water_green = material("Wastewater treatment plant landscaping", (0.12, 0.27, 0.15), roughness=0.96)
        water_yellow = material("Wastewater treatment plant safety yellow", (0.9, 0.65, 0.08), roughness=0.6)
        water_white = material("Wastewater treatment plant building white", (0.8, 0.83, 0.82), roughness=0.58)
        wx, wy = width * spacing / 2 + 2780.0, depth * spacing / 2 + 2190.0
        add_cube("Wastewater treatment plant service yard", (wx + 42.0, wy + 18.0, 0.08), (188.0, 158.0, 0.16), water_asphalt, 0.04)
        # Two large circular primary clarifiers with central bridges and perimeter walkways.
        for clarifier_i in range(2):
            qx = wx + 34.0 + clarifier_i * 52.0
            add_cylinder("Wastewater treatment plant primary clarifier tank", (qx, wy + 64.0, 1.5), 22.0, 3.0, water_concrete)
            add_cylinder("Wastewater treatment plant clarifier water surface", (qx, wy + 64.0, 3.08), 20.0, 0.08, water_blue)
            add_cylinder("Wastewater treatment plant clarifier center column", (qx, wy + 64.0, 4.2), 1.1, 2.2, water_steel)
            add_cube("Wastewater treatment plant clarifier scraper bridge", (qx, wy + 64.0, 4.45), (42.0, 0.65, 0.3), water_yellow, 0.04)
            add_cube("Wastewater treatment plant clarifier walkway", (qx, wy + 42.0, 3.7), (44.0, 1.1, 0.28), water_steel, 0.04)
        # Rectangular aeration basins, channel dividers and static pipe galleries.
        for basin_i in range(3):
            bx = wx + 12.0 + basin_i * 43.0
            add_cube("Wastewater treatment plant aeration basin wall", (bx, wy + 8.0, 2.0), (36.0, 25.0, 4.0), water_concrete, 0.08)
            add_cube("Wastewater treatment plant aeration basin water", (bx, wy + 8.0, 4.06), (33.0, 22.0, 0.08), water_blue, 0.02)
            for divider_i in range(3):
                add_cube("Wastewater treatment plant aeration channel divider", (bx - 12.0 + divider_i * 8.0, wy + 8.0, 4.5), (0.28, 21.0, 0.8), water_concrete, 0.02)
        for pipe_i in range(4):
            pz = 5.0 + pipe_i * 1.25
            add_cylinder("Wastewater treatment plant overhead process pipe", (wx + 82.0, wy + 8.0, pz), 0.24, 86.0, water_steel)
        # Anaerobic digester vessels, gas holder, pump house and maintenance workshop.
        for digester_i in range(3):
            dx = wx + 118.0 + digester_i * 20.0
            add_cylinder("Wastewater treatment plant anaerobic digester", (dx, wy + 58.0, 9.0), 8.0, 18.0, water_steel)
            add_cylinder("Wastewater treatment plant digester roof", (dx, wy + 58.0, 18.2), 8.0, 0.5, water_concrete)
        add_cylinder("Wastewater treatment plant biogas holder", (wx + 144.0, wy + 24.0, 8.0), 10.0, 16.0, water_yellow)
        add_cube("Wastewater treatment plant pump house", (wx + 108.0, wy + 4.0, 4.0), (25.0, 18.0, 8.0), water_white, 0.08)
        add_cube("Wastewater treatment plant maintenance workshop", (wx + 142.0, wy - 12.0, 5.0), (32.0, 22.0, 10.0), water_concrete, 0.08)
        # Screen building, inlet channels, chemical storage bunds and sludge dewatering canopy.
        add_cube("Wastewater treatment plant screening building", (wx - 14.0, wy + 4.0, 5.0), (24.0, 20.0, 10.0), water_white, 0.08)
        for channel_i in range(2):
            add_cube("Wastewater treatment plant inlet channel", (wx - 34.0, wy + 25.0 + channel_i * 8.0, 1.0), (18.0, 2.4, 2.0), water_concrete, 0.04)
        for tank_i in range(3):
            tx = wx - 28.0 + tank_i * 12.0
            add_cylinder("Wastewater treatment plant chemical storage tank", (tx, wy - 26.0, 4.0), 4.0, 8.0, water_steel)
            add_cube("Wastewater treatment plant chemical tank bund", (tx, wy - 26.0, 0.7), (9.0, 9.0, 1.2), water_yellow, 0.04)
        add_cube("Wastewater treatment plant sludge dewatering canopy", (wx + 54.0, wy - 34.0, 7.0), (42.0, 20.0, 0.4), water_steel, 0.04)
        add_cube("Wastewater treatment plant dewatering building", (wx + 54.0, wy - 34.0, 3.5), (38.0, 16.0, 7.0), water_white, 0.06)
        # Admin/lab block, perimeter access, service road, bioswale and site lighting.
        add_cube("Wastewater treatment plant administration laboratory", (wx + 4.0, wy + 118.0, 4.0), (32.0, 18.0, 8.0), water_white, 0.07)
        add_cube("Wastewater treatment plant parking apron", (wx + 52.0, wy + 118.0, 0.16), (62.0, 25.0, 0.12), water_asphalt, 0.03)
        for parking_i in range(7):
            px = wx + 26.0 + parking_i * 8.0
            add_cube("Wastewater treatment plant parking bay line", (px, wy + 118.0, 0.24), (0.12, 20.0, 0.025), water_white, 0.004)
        add_cube("Wastewater treatment plant landscaped bioswale", (wx + 158.0, wy + 100.0, 0.12), (22.0, 48.0, 0.24), water_green, 0.04)
        for light_i in range(7):
            lx = wx - 24.0 + light_i * 30.0
            add_cylinder("Wastewater treatment plant yard light mast", (lx, wy + 132.0, 7.0), 0.12, 14.0, water_steel)
            add_cube("Wastewater treatment plant yard light head", (lx, wy + 132.0, 14.2), (1.8, 0.65, 0.3), water_white, 0.03)

    if "cold-storage-distribution-center" in selected:
        # Static editable temperature-controlled logistics campus; refrigeration and handling systems are props only.
        cold_asphalt = material("Cold storage distribution center asphalt", (0.12, 0.14, 0.16), roughness=0.94)
        cold_concrete = material("Cold storage distribution center concrete", (0.62, 0.66, 0.68), roughness=0.9)
        cold_steel = material("Cold storage distribution center steel", (0.2, 0.26, 0.31), metallic=0.76, roughness=0.42)
        cold_blue = material("Cold storage distribution center insulated blue", (0.08, 0.28, 0.5), metallic=0.08, roughness=0.58)
        cold_white = material("Cold storage distribution center insulated white", (0.84, 0.87, 0.88), roughness=0.52)
        cold_yellow = material("Cold storage distribution center safety yellow", (0.92, 0.66, 0.08), roughness=0.58)
        cold_red = material("Cold storage distribution center safety red", (0.66, 0.12, 0.08), roughness=0.6)
        cx, cy = width * spacing / 2 + 2440.0, depth * spacing / 2 + 1860.0
        add_cube("Cold storage distribution center paved yard", (cx + 60.0, cy + 8.0, 0.08), (194.0, 158.0, 0.16), cold_asphalt, 0.04)
        # Insulated freezer and chilled storage chambers with separate loading wings.
        add_cube("Cold storage distribution center freezer hall", (cx + 62.0, cy + 36.0, 10.0), (78.0, 66.0, 20.0), cold_white, 0.08)
        add_cube("Cold storage distribution center freezer roof", (cx + 62.0, cy + 36.0, 20.2), (80.0, 68.0, 0.4), cold_steel, 0.06)
        add_cube("Cold storage distribution center chilled annex", (cx + 142.0, cy + 34.0, 7.0), (38.0, 54.0, 14.0), cold_blue, 0.07)
        add_cube("Cold storage distribution center insulated service wing", (cx + 20.0, cy - 24.0, 5.0), (36.0, 28.0, 10.0), cold_concrete, 0.07)
        # Insulated loading doors, dock shelters and staged reefer trailers.
        for dock_i in range(9):
            dx = cx + 24.0 + dock_i * 9.0
            add_cube("Cold storage distribution center insulated dock door", (dx, cy + 2.2, 5.0), (5.8, 0.16, 8.0), cold_blue, 0.025)
            add_cube("Cold storage distribution center dock shelter", (dx, cy + 1.5, 5.0), (6.6, 0.55, 8.6), cold_yellow, 0.04)
            add_cube("Cold storage distribution center dock bumper", (dx - 3.0, cy - 0.5, 1.0), (0.5, 0.3, 1.8), cold_steel, 0.025)
        for reefer_i in range(5):
            rx = cx + 12.0 + reefer_i * 34.0
            add_cube("Cold storage distribution center static reefer trailer", (rx, cy - 34.0, 2.5), (22.0, 3.2, 5.0), cold_white, 0.1)
            add_cube("Cold storage distribution center reefer unit", (rx - 11.0, cy - 34.0, 2.8), (0.8, 2.5, 2.8), cold_steel, 0.06)
            for axle in (-8.0, -3.0, 2.0):
                add_cylinder("Cold storage distribution center trailer wheel", (rx + axle, cy - 35.7, 0.78), 0.55, 0.22, cold_steel)
        # Refrigeration plant, condenser banks, insulated pipe racks and service tanks.
        add_cube("Cold storage distribution center refrigeration plant", (cx + 150.0, cy - 20.0, 4.5), (32.0, 22.0, 9.0), cold_concrete, 0.07)
        for condenser_i in range(5):
            qx = cx + 137.0 + condenser_i * 6.5
            add_cube("Cold storage distribution center condenser housing", (qx, cy - 32.0, 6.0), (4.8, 5.0, 3.5), cold_steel, 0.06)
            add_cylinder("Cold storage distribution center condenser fan", (qx, cy - 34.6, 6.0), 1.2, 0.25, cold_blue)
        for pipe_i in range(3):
            pz = 10.0 + pipe_i * 1.4
            add_cylinder("Cold storage distribution center insulated pipe rack", (cx + 120.0, cy - 8.0, pz), 0.22, 60.0, cold_steel)
        add_cylinder("Cold storage distribution center service tank", (cx + 174.0, cy + 4.0, 5.0), 4.0, 10.0, cold_steel)
        # Staff entrance, hygiene transition, loading apron and access control.
        add_cube("Cold storage distribution center staff entrance", (cx + 18.0, cy + 74.0, 3.0), (24.0, 14.0, 6.0), cold_concrete, 0.06)
        add_cube("Cold storage distribution center hygiene transition canopy", (cx + 48.0, cy + 74.0, 4.0), (24.0, 12.0, 0.3), cold_blue, 0.04)
        add_cube("Cold storage distribution center staff parking", (cx + 24.0, cy + 108.0, 0.16), (64.0, 24.0, 0.12), cold_asphalt, 0.025)
        for park_i in range(8):
            px = cx - 4.0 + park_i * 8.0
            add_cube("Cold storage distribution center parking line", (px, cy + 108.0, 0.24), (0.12, 20.0, 0.025), cold_white, 0.004)
        for gate_i in range(3):
            gy = cy + 82.0 + gate_i * 11.0
            add_cube("Cold storage distribution center gate lane marking", (cx + 174.0, gy, 0.2), (22.0, 0.15, 0.025), cold_yellow, 0.004)
            add_cube("Cold storage distribution center access barrier", (cx + 163.0, gy, 1.2), (0.3, 0.3, 2.4), cold_red, 0.025)
        for light_i in range(7):
            lx = cx + light_i * 28.0
            add_cylinder("Cold storage distribution center yard light mast", (lx, cy + 126.0, 8.0), 0.12, 16.0, cold_steel)
            add_cube("Cold storage distribution center yard light head", (lx, cy + 126.0, 16.2), (2.0, 0.7, 0.35), cold_white, 0.03)

    if "warehouse-fulfillment-center" in selected:
        # Static editable warehouse and fulfillment-campus blockout; all handling equipment is non-operational.
        wh_asphalt = material("Warehouse fulfillment center asphalt", (0.12, 0.14, 0.15), roughness=0.94)
        wh_concrete = material("Warehouse fulfillment center concrete", (0.5, 0.52, 0.51), roughness=0.9)
        wh_steel = material("Warehouse fulfillment center steel", (0.2, 0.25, 0.29), metallic=0.76, roughness=0.42)
        wh_blue = material("Warehouse fulfillment center rack blue", (0.06, 0.2, 0.42), metallic=0.1, roughness=0.62)
        wh_orange = material("Warehouse fulfillment center rack orange", (0.92, 0.34, 0.06), metallic=0.1, roughness=0.56)
        wh_yellow = material("Warehouse fulfillment center safety yellow", (0.94, 0.67, 0.08), roughness=0.58)
        wh_white = material("Warehouse fulfillment center carton white", (0.82, 0.83, 0.8), roughness=0.8)
        wh_glass = material("Warehouse fulfillment center glazing", (0.08, 0.28, 0.38), metallic=0.1, roughness=0.22)
        wx, wy = width * spacing / 2 + 2180.0, depth * spacing / 2 + 1680.0
        add_cube("Warehouse fulfillment center logistics apron", (wx + 48.0, wy + 4.0, 0.08), (180.0, 142.0, 0.16), wh_asphalt, 0.04)
        # Main warehouse shell, raised clerestory and separate dispatch office.
        add_cube("Warehouse fulfillment center main building", (wx + 82.0, wy + 28.0, 9.0), (100.0, 82.0, 18.0), wh_concrete, 0.08)
        add_cube("Warehouse fulfillment center roof", (wx + 82.0, wy + 28.0, 18.2), (102.0, 84.0, 0.4), wh_steel, 0.06)
        add_cube("Warehouse fulfillment center clerestory", (wx + 82.0, wy + 28.0, 19.6), (66.0, 3.0, 2.2), wh_glass, 0.04)
        add_cube("Warehouse fulfillment center dispatch office", (wx + 20.0, wy - 12.0, 3.5), (26.0, 16.0, 7.0), wh_concrete, 0.06)
        add_cube("Warehouse fulfillment center office glazing", (wx + 6.8, wy - 12.0, 4.0), (0.14, 11.0, 3.4), wh_glass, 0.02)
        # Tall pallet rack aisles, cross beams and static pallet/carton loads.
        for aisle_i in range(6):
            ax = wx + 22.0 + aisle_i * 11.0
            for bay_i in range(5):
                ay = wy - 2.0 + bay_i * 12.0
                for level_i in range(4):
                    z = 1.5 + level_i * 3.3
                    add_cube("Warehouse fulfillment center rack upright", (ax, ay, z + 1.45), (0.35, 0.45, 2.9), wh_blue, 0.025)
                    add_cube("Warehouse fulfillment center rack crossbeam", (ax + 5.0, ay, z), (10.0, 0.35, 0.22), wh_orange, 0.025)
                    add_cube("Warehouse fulfillment center loaded pallet", (ax + 5.0, ay, z + 1.15), (4.8, 1.6, 1.8), wh_white, 0.06)
        # Receiving and shipping dock doors, bumpers and shelters.
        for dock_i in range(8):
            dx = wx + 28.0 + dock_i * 9.0
            add_cube("Warehouse fulfillment center dock door", (dx, wy - 13.2, 5.2), (5.6, 0.16, 8.2), wh_steel, 0.025)
            add_cube("Warehouse fulfillment center dock shelter", (dx, wy - 13.8, 5.2), (6.4, 0.5, 8.8), wh_orange, 0.04)
            add_cube("Warehouse fulfillment center dock bumper", (dx - 3.0, wy - 15.0, 1.0), (0.5, 0.3, 1.8), wh_yellow, 0.025)
        # Static forklifts and pallet staging props outside the building.
        for fork_i in range(3):
            fx = wx + 20.0 + fork_i * 26.0
            add_cube("Warehouse fulfillment center static forklift chassis", (fx, wy + 70.0, 0.9), (4.0, 2.2, 1.2), wh_yellow, 0.08)
            add_cube("Warehouse fulfillment center forklift mast", (fx + 1.7, wy + 70.0, 2.4), (0.25, 0.3, 3.4), wh_steel, 0.025)
            add_cube("Warehouse fulfillment center forklift overhead guard", (fx - 0.3, wy + 70.0, 3.4), (3.0, 2.0, 0.18), wh_steel, 0.025)
            add_cube("Warehouse fulfillment center forklift forks", (fx + 3.0, wy + 69.2, 0.45), (2.2, 0.16, 0.12), wh_steel, 0.015)
        for pallet_i in range(8):
            px = wx + 8.0 + pallet_i * 12.0
            add_cube("Warehouse fulfillment center outdoor pallet stack", (px, wy + 52.0, 0.65), (3.2, 2.4, 1.2), wh_white, 0.06)
        # Staff parking, trailer queue, security gate and perimeter lighting.
        add_cube("Warehouse fulfillment center staff parking", (wx + 24.0, wy - 58.0, 0.16), (62.0, 24.0, 0.12), wh_asphalt, 0.025)
        for park_i in range(8):
            px = wx - 4.0 + park_i * 8.0
            add_cube("Warehouse fulfillment center parking bay line", (px, wy - 58.0, 0.24), (0.12, 20.0, 0.025), wh_white, 0.004)
        for trailer_i in range(4):
            tx = wx + 8.0 + trailer_i * 36.0
            add_cube("Warehouse fulfillment center static trailer", (tx, wy + 94.0, 2.3), (22.0, 3.2, 4.6), wh_white, 0.1)
        for gate_i in range(2):
            gy = wy + 104.0 + gate_i * 10.0
            add_cube("Warehouse fulfillment center access lane marking", (wx + 158.0, gy, 0.2), (20.0, 0.15, 0.025), wh_yellow, 0.004)
            add_cube("Warehouse fulfillment center security barrier", (wx + 148.0, gy, 1.2), (0.3, 0.3, 2.4), wh_orange, 0.025)
        for light_i in range(7):
            lx = wx + light_i * 27.0
            add_cylinder("Warehouse fulfillment center yard light mast", (lx, wy + 112.0, 8.0), 0.12, 16.0, wh_steel)
            add_cube("Warehouse fulfillment center yard light head", (lx, wy + 112.0, 16.2), (2.0, 0.7, 0.35), wh_white, 0.03)

    if "regional-distribution-hub" in selected:
        # Static editable regional parcel distribution hub; conveyors and handling props are non-operational.
        hub_asphalt = material("Regional distribution hub asphalt", (0.12, 0.14, 0.15), roughness=0.94)
        hub_concrete = material("Regional distribution hub concrete", (0.48, 0.5, 0.5), roughness=0.9)
        hub_steel = material("Regional distribution hub steel", (0.2, 0.25, 0.29), metallic=0.76, roughness=0.42)
        hub_safety = material("Regional distribution hub safety yellow", (0.92, 0.64, 0.08), metallic=0.08, roughness=0.58)
        hub_blue = material("Regional distribution hub blue", (0.06, 0.22, 0.42), metallic=0.12, roughness=0.62)
        hub_orange = material("Regional distribution hub orange", (0.82, 0.27, 0.07), metallic=0.08, roughness=0.62)
        hub_white = material("Regional distribution hub white", (0.8, 0.82, 0.81), roughness=0.58)
        hub_glass = material("Regional distribution hub glazing", (0.08, 0.28, 0.38), metallic=0.1, roughness=0.22)
        hx, hy = width * spacing / 2 + 1940.0, depth * spacing / 2 + 1510.0
        add_cube("Regional distribution hub paved logistics campus", (hx + 52.0, hy + 8.0, 0.08), (190.0, 150.0, 0.16), hub_asphalt, 0.04)
        # Large cross-dock building and high-bay parcel sortation hall.
        add_cube("Regional distribution hub cross dock", (hx + 90.0, hy + 28.0, 8.0), (92.0, 72.0, 16.0), hub_concrete, 0.08)
        add_cube("Regional distribution hub high bay roof", (hx + 90.0, hy + 28.0, 16.2), (94.0, 74.0, 0.4), hub_steel, 0.06)
        add_cube("Regional distribution hub sortation hall", (hx + 22.0, hy + 28.0, 7.0), (42.0, 58.0, 14.0), hub_blue, 0.08)
        # Static conveyor trunks, merge points and parcel diverter lanes.
        for line_i in range(4):
            cy = hy + 8.0 + line_i * 11.0
            add_cube("Regional distribution hub conveyor frame", (hx + 18.0, cy, 1.2), (32.0, 1.2, 1.4), hub_steel, 0.035)
            add_cube("Regional distribution hub conveyor belt", (hx + 18.0, cy, 1.95), (31.0, 0.9, 0.12), hub_asphalt, 0.015)
            for parcel_i in range(5):
                px = hx + 5.0 + parcel_i * 6.0
                add_cube("Regional distribution hub parcel carton", (px, cy, 2.8), (2.2, 1.6, 1.5), hub_white, 0.08)
        for chute_i in range(8):
            cx = hx + 2.0 + chute_i * 5.0
            add_cube("Regional distribution hub parcel chute", (cx, hy + 55.0, 1.7), (3.6, 5.0, 0.3), hub_safety, 0.04)
            add_cube("Regional distribution hub parcel cage", (cx, hy + 62.0, 1.4), (3.2, 3.0, 2.8), hub_steel, 0.04)
        # Dock doors, bumpers, shelters, and trailer aprons.
        for dock_i in range(10):
            dx = hx + 52.0 + dock_i * 8.0
            add_cube("Regional distribution hub dock door", (dx, hy - 8.2, 5.0), (5.2, 0.16, 8.0), hub_steel, 0.025)
            add_cube("Regional distribution hub dock shelter", (dx, hy - 8.8, 5.1), (6.0, 0.5, 8.5), hub_orange, 0.04)
            add_cube("Regional distribution hub dock bumper", (dx, hy - 10.0, 1.1), (0.5, 0.3, 2.0), hub_safety, 0.025)
        for trailer_i in range(5):
            tx = hx + 12.0 + trailer_i * 34.0
            add_cube("Regional distribution hub static trailer", (tx, hy - 34.0, 2.4), (22.0, 3.2, 4.8), hub_white, 0.1)
            for axle in (-8.0, -3.0, 2.0):
                add_cylinder("Regional distribution hub trailer wheel", (tx + axle, hy - 35.7, 0.78), 0.55, 0.22, hub_steel)
            add_cube("Regional distribution hub trailer staging line", (tx, hy - 40.0, 0.18), (25.0, 0.14, 0.025), hub_safety, 0.004)
        # Temperature-controlled annex, fleet maintenance and staff facilities.
        add_cube("Regional distribution hub cold chain annex", (hx + 150.0, hy + 30.0, 5.0), (26.0, 32.0, 10.0), hub_white, 0.07)
        add_cube("Regional distribution hub cold room insulated door", (hx + 150.0, hy + 13.6, 3.6), (7.0, 0.16, 6.4), hub_blue, 0.025)
        add_cube("Regional distribution hub fleet maintenance bay", (hx + 148.0, hy - 18.0, 4.0), (30.0, 22.0, 8.0), hub_concrete, 0.07)
        add_cube("Regional distribution hub maintenance roller door", (hx + 132.8, hy - 18.0, 3.0), (0.14, 13.0, 5.5), hub_steel, 0.025)
        add_cube("Regional distribution hub administration office", (hx + 12.0, hy - 8.0, 3.2), (22.0, 14.0, 6.4), hub_concrete, 0.06)
        add_cube("Regional distribution hub office glazing", (hx + 0.8, hy - 8.0, 3.8), (0.14, 10.0, 3.0), hub_glass, 0.02)
        add_cube("Regional distribution hub staff parking", (hx + 24.0, hy - 62.0, 0.16), (58.0, 24.0, 0.12), hub_asphalt, 0.025)
        for park_i in range(7):
            px = hx - 1.0 + park_i * 8.0
            add_cube("Regional distribution hub parking bay line", (px, hy - 62.0, 0.24), (0.12, 20.0, 0.025), hub_white, 0.004)
        # Perimeter access control, fire water tank, hydrants and lighting.
        for gate_i in range(3):
            gy = hy + 78.0 + gate_i * 12.0
            add_cube("Regional distribution hub gate lane line", (hx + 164.0, gy, 0.2), (22.0, 0.15, 0.025), hub_safety, 0.004)
            add_cube("Regional distribution hub gate barrier", (hx + 153.0, gy, 1.25), (0.3, 0.3, 2.5), hub_orange, 0.025)
        add_cylinder("Regional distribution hub fire water tank", (hx + 170.0, hy + 16.0, 4.0), 6.0, 8.0, hub_steel)
        for hydrant_i in range(4):
            fxh = hx + 42.0 + hydrant_i * 30.0
            add_cylinder("Regional distribution hub fire hydrant", (fxh, hy - 15.0, 0.55), 0.28, 1.1, hub_orange)
        for light_i in range(7):
            lx = hx + light_i * 28.0
            add_cylinder("Regional distribution hub yard light mast", (lx, hy + 88.0, 8.0), 0.12, 16.0, hub_steel)
            add_cube("Regional distribution hub yard light head", (lx, hy + 88.0, 16.2), (2.0, 0.7, 0.35), hub_white, 0.03)

    if "truck-freight-terminal" in selected:
        # Static editable truck freight terminal blockout; vehicles and logistics props are non-operational.
        freight_asphalt = material("Truck freight terminal asphalt", (0.12, 0.14, 0.15), roughness=0.94)
        freight_concrete = material("Truck freight terminal concrete", (0.48, 0.5, 0.5), roughness=0.9)
        freight_steel = material("Truck freight terminal steel", (0.22, 0.27, 0.3), metallic=0.72, roughness=0.42)
        freight_yellow = material("Truck freight terminal safety yellow", (0.9, 0.62, 0.08), metallic=0.08, roughness=0.62)
        freight_red = material("Truck freight terminal safety red", (0.62, 0.12, 0.08), metallic=0.1, roughness=0.58)
        freight_glass = material("Truck freight terminal glazing", (0.08, 0.28, 0.38), metallic=0.12, roughness=0.24)
        freight_white = material("Truck freight terminal trailer white", (0.78, 0.8, 0.79), metallic=0.08, roughness=0.58)
        fx, fy = width * spacing / 2 + 1680.0, depth * spacing / 2 + 1280.0
        add_cube("Truck freight terminal paved yard", (fx + 48.0, fy + 4.0, 0.08), (166.0, 124.0, 0.16), freight_asphalt, 0.04)
        # Long-haul tractor and trailer silhouettes staged in marked bays.
        for truck_i in range(4):
            tx = fx + 8.0 + truck_i * 34.0
            ty = fy - 36.0
            add_cube("Truck freight terminal static tractor chassis", (tx, ty, 1.0), (8.0, 3.2, 1.8), freight_steel, 0.12)
            add_cube("Truck freight terminal tractor cab", (tx + 2.2, ty, 2.35), (3.8, 3.0, 2.7), freight_red, 0.1)
            add_cube("Truck freight terminal tractor windshield", (tx + 2.2, ty - 1.56, 2.7), (2.5, 0.1, 1.2), freight_glass, 0.025)
            add_cube("Truck freight terminal static box trailer", (tx - 9.0, ty, 2.2), (17.0, 3.0, 4.4), freight_white, 0.1)
            for axle in (-13.0, -7.0, 3.0):
                add_cylinder("Truck freight terminal trailer wheel", (tx + axle, ty - 1.58, 0.72), 0.55, 0.24, freight_steel)
            add_cube("Truck freight terminal truck bay marking", (tx - 4.0, ty - 8.0, 0.19), (26.0, 0.14, 0.025), freight_yellow, 0.004)
        # Covered cross-dock warehouse with numbered loading doors and dock shelters.
        add_cube("Truck freight terminal cross dock warehouse", (fx + 104.0, fy + 22.0, 7.0), (52.0, 52.0, 14.0), freight_concrete, 0.08)
        add_cube("Truck freight terminal warehouse roof", (fx + 104.0, fy + 22.0, 14.2), (54.0, 54.0, 0.4), freight_steel, 0.06)
        for dock_i in range(6):
            dx = fx + 83.0 + dock_i * 8.4
            add_cube("Truck freight terminal loading dock door", (dx, fy - 4.25, 4.6), (5.4, 0.16, 7.2), freight_steel, 0.025)
            add_cube("Truck freight terminal dock shelter", (dx, fy - 4.8, 4.8), (6.2, 0.5, 7.8), freight_red, 0.04)
            add_cube("Truck freight terminal dock leveler", (dx, fy - 7.2, 0.45), (5.8, 4.0, 0.35), freight_yellow, 0.025)
            add_cube("Truck freight terminal dock number plate", (dx, fy - 5.2, 8.9), (1.8, 0.12, 0.7), freight_white, 0.015)
        # Weighbridge, inspection canopy, and gate lanes.
        add_cube("Truck freight terminal weighbridge deck", (fx + 30.0, fy + 48.0, 0.28), (22.0, 4.2, 0.5), freight_steel, 0.04)
        for side in (-1.0, 1.0):
            add_cube("Truck freight terminal weighbridge approach", (fx + 30.0, fy + 48.0 + side * 4.0, 0.18), (24.0, 2.0, 0.25), freight_concrete, 0.025)
        add_cube("Truck freight terminal vehicle inspection canopy", (fx + 62.0, fy + 48.0, 6.0), (24.0, 18.0, 0.4), freight_yellow, 0.05)
        for gate_i in range(3):
            gy = fy + 20.0 + gate_i * 12.0
            add_cube("Truck freight terminal gate lane marking", (fx + 154.0, gy, 0.2), (24.0, 0.15, 0.025), freight_yellow, 0.004)
            add_cube("Truck freight terminal access barrier", (fx + 143.0, gy, 1.3), (0.3, 0.3, 2.6), freight_red, 0.025)
        # Dispatch office, driver amenities, maintenance bay, and fuel canopy.
        add_cube("Truck freight terminal dispatch office", (fx + 42.0, fy - 2.0, 3.2), (22.0, 14.0, 6.4), freight_concrete, 0.07)
        add_cube("Truck freight terminal dispatch office glazing", (fx + 30.8, fy - 2.0, 3.7), (0.14, 10.0, 3.2), freight_glass, 0.02)
        add_cube("Truck freight terminal driver amenities", (fx + 14.0, fy + 18.0, 2.5), (18.0, 12.0, 5.0), freight_concrete, 0.06)
        add_cube("Truck freight terminal maintenance workshop", (fx + 128.0, fy - 34.0, 4.0), (28.0, 20.0, 8.0), freight_concrete, 0.07)
        add_cube("Truck freight terminal workshop rollup door", (fx + 113.8, fy - 34.0, 3.0), (0.14, 12.0, 5.2), freight_steel, 0.025)
        add_cube("Truck freight terminal fuel canopy", (fx + 128.0, fy - 8.0, 5.0), (28.0, 14.0, 0.35), freight_red, 0.05)
        for pump_i in range(3):
            px = fx + 118.0 + pump_i * 10.0
            add_cube("Truck freight terminal fuel dispenser", (px, fy - 8.0, 1.4), (1.0, 1.0, 2.8), freight_yellow, 0.035)
        for light_i in range(6):
            lx = fx + light_i * 28.0
            add_cylinder("Truck freight terminal yard light mast", (lx, fy + 66.0, 8.0), 0.12, 16.0, freight_steel)
            add_cube("Truck freight terminal yard light head", (lx, fy + 66.0, 16.2), (2.0, 0.7, 0.35), freight_white, 0.03)

    if "intermodal-rail-yard" in selected:
        # Static editable intermodal freight yard; locomotive, wagons, and handling equipment do not operate.
        rail_bed = material("Intermodal rail ballast", (0.24, 0.25, 0.24), roughness=0.96)
        rail_steel = material("Intermodal rail steel", (0.34, 0.38, 0.4), metallic=0.82, roughness=0.32)
        rail_concrete = material("Intermodal rail concrete", (0.48, 0.5, 0.5), roughness=0.9)
        rail_yellow = material("Intermodal safety yellow", (0.86, 0.58, 0.08), metallic=0.12, roughness=0.62)
        rail_blue = material("Intermodal freight blue", (0.08, 0.24, 0.43), metallic=0.1, roughness=0.72)
        rail_green = material("Intermodal freight green", (0.12, 0.34, 0.25), metallic=0.1, roughness=0.76)
        rail_orange = material("Intermodal freight orange", (0.72, 0.29, 0.08), metallic=0.1, roughness=0.76)
        rail_glass = material("Intermodal control room glazing", (0.08, 0.27, 0.37), metallic=0.12, roughness=0.25)
        rx, ry = width * spacing / 2 + 1420.0, depth * spacing / 2 + 1060.0
        add_cube("Intermodal rail yard ground apron", (rx + 58.0, ry + 4.0, 0.08), (172.0, 124.0, 0.16), rail_concrete, 0.04)
        # Four parallel tracks with continuous ballast beds, paired rails, and repeated sleepers.
        for track_i in range(4):
            ty = ry - 34.0 + track_i * 20.0
            add_cube("Intermodal rail ballast bed", (rx + 30.0, ty, 0.24), (118.0, 5.2, 0.48), rail_bed, 0.035)
            for side in (-1.0, 1.0):
                add_cube("Intermodal rail steel track", (rx + 30.0, ty + side * 0.72, 0.55), (118.0, 0.18, 0.22), rail_steel, 0.025)
            for sleeper_i in range(30):
                sx = rx - 27.0 + sleeper_i * 3.95
                add_cube("Intermodal concrete railway sleeper", (sx, ty, 0.42), (0.28, 4.0, 0.22), rail_concrete, 0.025)
        # Static locomotive and container flatcars.
        add_cube("Intermodal static diesel locomotive chassis", (rx - 8.0, ry - 4.0, 1.45), (17.0, 3.8, 2.9), rail_steel, 0.16)
        add_cube("Intermodal locomotive cab", (rx - 3.0, ry - 4.0, 3.25), (5.8, 3.4, 3.0), rail_yellow, 0.12)
        add_cube("Intermodal locomotive windshield", (rx - 3.0, ry - 5.75, 3.65), (3.8, 0.12, 1.3), rail_glass, 0.025)
        for car_i in range(3):
            cx = rx + 18.0 + car_i * 28.0
            add_cube("Intermodal static container flatcar chassis", (cx, ry - 4.0, 1.15), (25.0, 3.6, 1.0), rail_steel, 0.1)
            add_cube("Intermodal static freight container", (cx, ry - 4.0, 3.55), (22.0, 2.9, 4.6), (rail_blue, rail_green, rail_orange)[car_i], 0.08)
            for axle in (-8.0, 8.0):
                add_cylinder("Intermodal freight car wheelset", (cx + axle, ry - 4.0, 0.58), 0.62, 0.3, rail_steel)
        # Reach-stacker silhouettes, loading straddle frames, and cargo handling pad.
        for machine_i in range(2):
            mx = rx + 64.0 + machine_i * 22.0
            add_cube("Intermodal static reach stacker chassis", (mx, ry + 32.0, 1.1), (8.0, 3.4, 1.8), rail_yellow, 0.12)
            add_cube("Intermodal reach stacker cab", (mx + 1.8, ry + 32.0, 2.5), (2.8, 2.8, 2.8), rail_glass, 0.08)
            add_cube("Intermodal reach stacker boom", (mx - 2.0, ry + 32.0, 5.2), (1.0, 1.0, 6.0), rail_steel, 0.06)
            add_cube("Intermodal reach stacker spreader", (mx - 2.0, ry + 32.0, 8.4), (5.8, 2.8, 0.5), rail_yellow, 0.04)
        for row_i in range(2):
            for stack_i in range(5):
                sx = rx + 8.0 + stack_i * 13.0
                sy = ry + 48.0 + row_i * 15.0
                add_cube("Intermodal yard stacked cargo container", (sx, sy, 2.5), (12.0, 5.6, 4.8), (rail_blue, rail_green, rail_orange)[(row_i + stack_i) % 3], 0.07)
        # Gatehouse, inspection lanes, operations office, and safety infrastructure.
        add_cube("Intermodal rail yard gatehouse", (rx + 138.0, ry + 24.0, 2.3), (12.0, 9.0, 4.6), rail_concrete, 0.06)
        add_cube("Intermodal gatehouse glazing", (rx + 131.8, ry + 24.0, 2.7), (0.14, 6.2, 2.6), rail_glass, 0.02)
        add_cube("Intermodal yard operations office", (rx + 130.0, ry - 12.0, 3.0), (20.0, 14.0, 6.0), rail_concrete, 0.06)
        add_cube("Intermodal operations office windows", (rx + 119.8, ry - 12.0, 3.4), (0.14, 10.0, 2.5), rail_glass, 0.02)
        for lane_i in range(3):
            ly = ry + 4.0 + lane_i * 10.0
            add_cube("Intermodal truck gate lane marking", (rx + 128.0, ly, 0.22), (20.0, 0.16, 0.025), rail_yellow, 0.004)
            add_cube("Intermodal truck access barrier", (rx + 118.0, ly, 1.4), (0.3, 0.3, 2.8), rail_yellow, 0.025)
        for light_i in range(6):
            lx = rx - 4.0 + light_i * 26.0
            add_cylinder("Intermodal yard light mast", (lx, ry + 66.0, 8.0), 0.12, 16.0, rail_steel)
            add_cube("Intermodal yard light head", (lx, ry + 66.0, 16.2), (2.0, 0.7, 0.35), rail_concrete, 0.03)

    if "container-port-terminal" in selected:
        # Static editable container port blockout; cranes, vessel, and handling props are non-operational.
        port_water = material("Container port harbor water", (0.025, 0.16, 0.25), metallic=0.14, roughness=0.2)
        port_concrete = material("Container port quay concrete", (0.46, 0.49, 0.5), roughness=0.92)
        port_steel = material("Container port crane steel", (0.19, 0.25, 0.29), metallic=0.78, roughness=0.42)
        port_red = material("Container port safety red", (0.62, 0.12, 0.08), metallic=0.16, roughness=0.55)
        port_blue = material("Container port blue containers", (0.08, 0.24, 0.42), metallic=0.12, roughness=0.72)
        port_green = material("Container port green containers", (0.12, 0.34, 0.25), metallic=0.1, roughness=0.76)
        port_orange = material("Container port orange containers", (0.72, 0.29, 0.08), metallic=0.1, roughness=0.76)
        port_glass = material("Container port customs glazing", (0.08, 0.28, 0.38), metallic=0.12, roughness=0.25)
        px, py = width * spacing / 2 + 1120.0, depth * spacing / 2 + 820.0
        # Basin, deep-water quay, apron, and container yard.
        add_cube("Container port harbor basin", (px - 36.0, py + 8.0, -0.18), (120.0, 100.0, 0.3), port_water, 0.04)
        add_cube("Container port quay wall", (px + 25.0, py + 8.0, 0.35), (12.0, 112.0, 0.7), port_concrete, 0.05)
        add_cube("Container port container yard", (px + 83.0, py + 8.0, 0.12), (104.0, 112.0, 0.24), port_concrete, 0.04)
        add_cube("Container port truck apron", (px + 151.0, py + 8.0, 0.1), (28.0, 112.0, 0.2), port_concrete, 0.035)
        # Static ship silhouette alongside the quay.
        add_cube("Container port static cargo vessel hull", (px - 26.0, py + 8.0, 2.2), (82.0, 18.0, 4.4), port_steel, 0.12)
        add_cube("Container port vessel deck", (px - 26.0, py + 8.0, 4.55), (78.0, 17.0, 0.35), port_concrete, 0.04)
        for row_i in range(3):
            for stack_i in range(5):
                add_cube("Container port vessel cargo container", (px - 54.0 + stack_i * 14.0, py + 1.0 + row_i * 7.0, 7.0), (12.8, 6.4, 4.6), (port_blue, port_green, port_orange)[(row_i + stack_i) % 3], 0.08)
        # Two fixed gantry cranes with legs, cross beams, trolley housings, and spreaders.
        for crane_i in range(2):
            cx = px + 8.0 + crane_i * 48.0
            add_cube("Container port gantry crane waterside leg", (cx - 9.0, py + 8.0, 11.0), (1.4, 1.8, 22.0), port_steel, 0.06)
            add_cube("Container port gantry crane landside leg", (cx + 15.0, py + 8.0, 11.0), (1.4, 1.8, 22.0), port_steel, 0.06)
            add_cube("Container port gantry crane upper beam", (cx + 3.0, py + 8.0, 22.2), (28.0, 2.0, 2.2), port_red, 0.08)
            add_cube("Container port crane boom", (cx - 12.0, py + 8.0, 24.0), (36.0, 2.0, 1.8), port_red, 0.06)
            add_cube("Container port crane trolley", (cx - 4.0, py + 8.0, 21.0), (4.0, 3.2, 2.0), port_steel, 0.06)
            add_cube("Container port crane spreader", (cx - 4.0, py + 8.0, 9.0), (10.0, 2.8, 0.8), port_red, 0.04)
        # Yard container stacks, painted travel lanes, and reefer power pedestals.
        for row_i in range(4):
            for stack_i in range(6):
                sx = px + 52.0 + stack_i * 15.0
                sy = py - 34.0 + row_i * 22.0
                material_choice = (port_blue, port_green, port_orange)[(row_i * 2 + stack_i) % 3]
                for tier_i in range(1 + ((row_i + stack_i) % 2)):
                    add_cube("Container port yard cargo container", (sx, sy, 2.5 + tier_i * 5.0), (13.8, 6.0, 4.8), material_choice, 0.07)
                add_cube("Container port reefer power pedestal", (sx + 7.3, sy, 0.9), (0.5, 0.5, 1.8), port_steel, 0.025)
        for lane_i in range(5):
            lane_y = py - 43.0 + lane_i * 23.0
            add_cube("Container port yard traffic lane marking", (px + 84.0, lane_y, 0.26), (98.0, 0.14, 0.025), port_red, 0.004)
        # Customs building, gate lanes, inspection canopy, and static handling equipment.
        add_cube("Container port customs inspection building", (px + 154.0, py + 40.0, 2.5), (22.0, 18.0, 5.0), port_concrete, 0.06)
        add_cube("Container port customs glazed facade", (px + 142.8, py + 40.0, 2.8), (0.16, 13.0, 3.4), port_glass, 0.02)
        add_cube("Container port customs roof", (px + 154.0, py + 40.0, 5.15), (23.0, 19.0, 0.3), port_steel, 0.04)
        add_cube("Container port vehicle inspection canopy", (px + 154.0, py - 12.0, 6.0), (25.0, 36.0, 0.4), port_red, 0.05)
        for lane_i in range(3):
            gy = py - 25.0 + lane_i * 13.0
            add_cube("Container port gate lane marking", (px + 154.0, gy, 0.24), (26.0, 0.14, 0.025), port_red, 0.004)
            add_cube("Container port access barrier arm", (px + 140.0, gy, 1.5), (0.3, 0.3, 3.0), port_red, 0.025)
        for truck_i in range(3):
            tx = px + 96.0 + truck_i * 23.0
            add_cube("Container port static terminal tractor", (tx, py + 62.0, 1.2), (7.0, 3.0, 2.4), port_red, 0.12)
            add_cube("Container port terminal tractor cab", (tx + 1.8, py + 62.0, 2.4), (3.2, 2.8, 2.4), port_glass, 0.08)
        for light_i in range(7):
            lx = px + 28.0 + light_i * 24.0
            add_cylinder("Container port yard light mast", (lx, py - 54.0, 9.0), 0.12, 18.0, port_steel)
            add_cube("Container port yard light head", (lx, py - 54.0, 18.2), (2.2, 0.7, 0.35), port_concrete, 0.03)

    if "ferry-terminal" in selected:
        # Static editable passenger ferry terminal; vessel, gangway, and dock props do not operate.
        ferry_water = material("Ferry terminal harbor water", (0.025, 0.17, 0.27), metallic=0.12, roughness=0.2)
        ferry_concrete = material("Ferry terminal quay concrete", (0.49, 0.52, 0.53), roughness=0.9)
        ferry_glass = material("Ferry terminal glazing", (0.07, 0.29, 0.4), metallic=0.14, roughness=0.23)
        ferry_roof = material("Ferry terminal canopy roof", (0.13, 0.18, 0.23), metallic=0.24, roughness=0.48)
        ferry_metal = material("Ferry terminal marine steel", (0.2, 0.27, 0.3), metallic=0.8, roughness=0.4)
        ferry_hull = material("Static passenger ferry hull", (0.72, 0.75, 0.76), metallic=0.18, roughness=0.42)
        ferry_accent = material("Passenger ferry accent", (0.08, 0.28, 0.43), metallic=0.16, roughness=0.4)
        fx, fy = width * spacing / 2 + 980.0, depth * spacing / 2 + 710.0
        # Harbor water, quay edge, vehicle apron, and passenger forecourt.
        add_cube("Ferry terminal harbor water basin", (fx - 22.0, fy + 5.0, -0.12), (96.0, 72.0, 0.2), ferry_water, 0.04)
        add_cube("Ferry terminal concrete quay", (fx + 30.0, fy + 5.0, 0.2), (12.0, 86.0, 0.4), ferry_concrete, 0.05)
        add_cube("Ferry terminal vehicle staging apron", (fx + 55.0, fy + 5.0, 0.12), (38.0, 78.0, 0.24), ferry_concrete, 0.04)
        add_cube("Ferry terminal passenger forecourt", (fx + 81.0, fy + 5.0, 0.16), (18.0, 62.0, 0.32), ferry_concrete, 0.04)
        # Passenger terminal building, glazed hall, canopy, and ticketing.
        add_cube("Ferry passenger terminal hall", (fx + 72.0, fy + 5.0, 3.2), (28.0, 38.0, 6.4), ferry_concrete, 0.08)
        add_cube("Ferry terminal glazed waterside facade", (fx + 57.7, fy + 5.0, 3.0), (0.16, 29.0, 4.9), ferry_glass, 0.025)
        add_cube("Ferry terminal roof", (fx + 72.0, fy + 5.0, 6.55), (30.0, 40.0, 0.42), ferry_roof, 0.06)
        add_cube("Ferry terminal passenger canopy", (fx + 31.0, fy + 5.0, 5.0), (22.0, 64.0, 0.35), ferry_roof, 0.06)
        for column_y in (fy - 22.0, fy - 6.0, fy + 10.0, fy + 26.0):
            add_cube("Ferry terminal canopy support", (fx + 23.0, column_y, 2.65), (0.42, 0.42, 4.7), ferry_metal, 0.035)
        for counter_y in (fy - 7.0, fy + 1.0, fy + 9.0):
            add_cube("Ferry terminal ticket counter", (fx + 66.0, counter_y, 1.55), (8.0, 1.3, 1.65), ferry_roof, 0.035)
        # Two boarding berths, fender posts, bollards, and static passenger gangways.
        for berth_i in range(2):
            berth_y = fy - 15.0 + berth_i * 40.0
            add_cube("Ferry terminal boarding pier", (fx + 5.0, berth_y, 0.38), (34.0, 8.0, 0.72), ferry_concrete, 0.05)
            for post_x in (fx - 9.0, fx + 18.0):
                add_cylinder("Ferry berth mooring bollard", (post_x, berth_y, 1.0), 0.28, 1.1, ferry_metal)
            for fender_x in (fx - 7.0, fx + 17.0):
                add_cube("Ferry berth protective fender", (fender_x, berth_y + 4.6, 0.9), (1.0, 0.45, 1.5), ferry_accent, 0.08)
            add_cube("Ferry passenger boarding gangway", (fx + 20.0, berth_y, 1.5), (13.0, 2.2, 0.22), ferry_metal, 0.035)
            for rail_y in (berth_y - 1.15, berth_y + 1.15):
                add_cube("Ferry gangway handrail", (fx + 20.0, rail_y, 2.15), (13.0, 0.08, 1.2), ferry_metal, 0.025)
        # Static double-ended passenger ferry silhouette; no propulsion or navigation.
        add_cube("Static passenger ferry lower hull", (fx - 23.0, fy + 5.0, 1.05), (38.0, 10.0, 1.9), ferry_hull, 0.32)
        add_cube("Static passenger ferry upper deck", (fx - 23.0, fy + 5.0, 2.35), (30.0, 8.8, 1.0), ferry_accent, 0.16)
        add_cube("Static passenger ferry cabin", (fx - 23.0, fy + 5.0, 4.0), (19.0, 7.0, 2.6), ferry_concrete, 0.12)
        add_cube("Static passenger ferry window band", (fx - 23.0, fy + 1.38, 4.2), (15.0, 0.12, 0.95), ferry_glass, 0.025)
        add_cube("Static passenger ferry roof", (fx - 23.0, fy + 5.0, 5.45), (20.0, 7.8, 0.28), ferry_roof, 0.04)
        # Queue rails, vehicle lane dividers, seating, signage, and quay lights.
        for queue_i in range(5):
            qx = fx + 41.0 + queue_i * 3.0
            add_cube("Ferry terminal passenger queue rail", (qx, fy - 13.0, 1.0), (0.12, 20.0, 1.6), ferry_metal, 0.02)
        for lane_i in range(4):
            lane_y = fy - 23.0 + lane_i * 15.0
            add_cube("Ferry terminal vehicle lane marking", (fx + 55.0, lane_y, 0.27), (30.0, 0.12, 0.025), ferry_accent, 0.004)
        for seat_i in range(4):
            seat_y = fy - 22.0 + seat_i * 18.0
            add_cube("Ferry terminal waiting bench", (fx + 83.0, seat_y, 0.72), (3.0, 0.65, 0.16), ferry_roof, 0.025)
        for light_i in range(6):
            light_y = fy - 31.0 + light_i * 13.0
            add_cylinder("Ferry terminal quay light pole", (fx + 31.0, light_y, 3.5), 0.065, 7.0, ferry_metal)
            add_cube("Ferry terminal quay light head", (fx + 31.0, light_y, 7.05), (0.8, 0.35, 0.2), ferry_hull, 0.02)
    if "railway-station" in selected:
        # Static editable railway station blockout; train and signals are non-functional props.
        rail_concrete = material("Railway station platform concrete", (0.48, 0.5, 0.49), roughness=0.9)
        rail_dark = material("Railway track steel", (0.16, 0.19, 0.21), metallic=0.82, roughness=0.38)
        rail_wood = material("Railway sleepers", (0.27, 0.2, 0.14), roughness=0.94)
        rail_glass = material("Railway station glazing", (0.08, 0.27, 0.38), metallic=0.12, roughness=0.24)
        rail_roof = material("Railway station canopy", (0.12, 0.17, 0.21), metallic=0.28, roughness=0.48)
        rail_train = material("Static train carriage body", (0.72, 0.75, 0.76), metallic=0.18, roughness=0.46)
        rail_accent = material("Train carriage accent", (0.08, 0.27, 0.43), metallic=0.16, roughness=0.42)
        rsx, rsy = width * spacing / 2 + 760.0, depth * spacing / 2 + 590.0
        # Track bed, paired rails, sleepers, and two island platforms.
        add_cube("Railway station track ballast bed", (rsx, rsy, 0.12), (118.0, 34.0, 0.24), rail_wood, 0.03)
        for track_y in (rsy - 8.0, rsy + 8.0):
            for rail_x in (rsx - 2.0, rsx + 2.0):
                add_cube("Railway steel rail", (rail_x, track_y, 0.48), (118.0, 0.18, 0.22), rail_dark, 0.025)
            for sleeper_i in range(24):
                sx = rsx - 57.0 + sleeper_i * 5.0
                add_cube("Railway track sleeper", (sx, track_y, 0.31), (0.42, 5.2, 0.18), rail_wood, 0.02)
        for platform_y in (rsy - 18.0, rsy + 18.0):
            add_cube("Railway passenger platform", (rsx, platform_y, 0.72), (112.0, 7.0, 0.9), rail_concrete, 0.06)
            add_cube("Railway platform tactile warning strip", (rsx, platform_y + (3.0 if platform_y > rsy else -3.0), 1.2), (108.0, 0.55, 0.08), rail_accent, 0.01)
        # Static train silhouettes on the outer track; no propulsion or rail control.
        for car_i in range(3):
            tx = rsx - 38.0 + car_i * 36.0
            add_cube("Static passenger train carriage", (tx, rsy + 8.0, 2.25), (32.0, 5.0, 3.5), rail_train, 0.22)
            add_cube("Train carriage window band", (tx, rsy + 5.43, 2.75), (26.0, 0.12, 1.0), rail_glass, 0.035)
            add_cube("Train carriage side accent", (tx, rsy + 5.38, 1.55), (30.0, 0.12, 0.32), rail_accent, 0.025)
            for wheel_x in (tx - 10.0, tx + 10.0):
                add_cylinder("Static train wheel", (wheel_x, rsy + 5.0, 0.78), 0.72, 0.28, rail_dark)
        # Concourse hall, glazed entrance, ticket hall, and long platform canopy.
        add_cube("Railway station concourse hall", (rsx + 72.0, rsy, 3.0), (28.0, 38.0, 6.0), rail_concrete, 0.08)
        add_cube("Railway station glazed entrance", (rsx + 57.8, rsy, 2.8), (0.16, 25.0, 4.7), rail_glass, 0.025)
        add_cube("Railway station concourse roof", (rsx + 72.0, rsy, 6.2), (30.0, 40.0, 0.5), rail_roof, 0.06)
        add_cube("Railway station ticket counter", (rsx + 64.0, rsy - 8.0, 1.55), (10.0, 1.2, 1.7), rail_roof, 0.04)
        add_cube("Railway station platform canopy roof", (rsx, rsy, 5.3), (108.0, 22.0, 0.35), rail_roof, 0.08)
        for support_x in (rsx - 48.0, rsx - 24.0, rsx, rsx + 24.0, rsx + 48.0):
            for support_y in (rsy - 9.0, rsy + 9.0):
                add_cube("Railway platform canopy column", (support_x, support_y, 2.9), (0.42, 0.42, 4.8), rail_dark, 0.035)
        # Pedestrian footbridge, stairs, static signal props, seating, and station clock.
        add_cube("Railway station pedestrian footbridge", (rsx, rsy + 31.0, 7.1), (22.0, 4.0, 1.0), rail_concrete, 0.05)
        for stair_x in (rsx - 8.0, rsx + 8.0):
            add_cube("Railway station footbridge stair", (stair_x, rsy + 25.0, 3.0), (3.0, 12.0, 5.5), rail_concrete, 0.04)
        for signal_x in (rsx - 48.0, rsx + 48.0):
            add_cube("Static railway signal post", (signal_x, rsy - 28.0, 3.0), (0.22, 0.22, 6.0), rail_dark, 0.02)
            add_cube("Static railway signal head", (signal_x, rsy - 28.0, 5.7), (0.85, 0.5, 1.0), rail_accent, 0.04)
        for bench_x in (rsx - 35.0, rsx, rsx + 35.0):
            add_cube("Railway platform bench seat", (bench_x, rsy - 18.0, 1.55), (3.2, 0.65, 0.16), rail_wood, 0.025)
        add_cube("Railway station clock tower", (rsx + 91.0, rsy + 23.0, 8.0), (5.0, 5.0, 16.0), rail_concrete, 0.06)
        add_cylinder("Railway station clock face", (rsx + 91.0, rsy + 20.35, 12.0), 1.5, 0.12, rail_glass)
    if "marina" in selected:
        # Static editable marina blockout; vessels and dock equipment are non-functional props.
        marina_water = material("Marina harbor water", (0.025, 0.18, 0.29), metallic=0.1, roughness=0.22)
        marina_dock = material("Marina weathered dock timber", (0.36, 0.24, 0.14), roughness=0.92)
        marina_concrete = material("Marina concrete quay", (0.48, 0.51, 0.5), roughness=0.9)
        marina_metal = material("Marina galvanized metal", (0.22, 0.28, 0.31), metallic=0.78, roughness=0.42)
        marina_hull = material("Marina boat hulls", (0.76, 0.78, 0.74), metallic=0.12, roughness=0.42)
        marina_blue = material("Marina boat cabin blue", (0.08, 0.24, 0.39), roughness=0.56)
        marina_roof = material("Marina harbor building roof", (0.12, 0.18, 0.23), metallic=0.12, roughness=0.66)
        marina_glass = material("Marina harbor office glazing", (0.12, 0.35, 0.47), metallic=0.1, roughness=0.24)
        mx, my = width * spacing / 2 + 575.0, depth * spacing / 2 + 445.0
        # Harbor basin, quay, access apron, and a broad public waterfront promenade.
        add_cube("Marina harbor basin water", (mx, my + 6.0, -0.1), (112.0, 76.0, 0.18), marina_water, 0.04)
        add_cube("Marina concrete quay", (mx + 59.0, my + 6.0, 0.18), (12.0, 84.0, 0.36), marina_concrete, 0.05)
        add_cube("Marina waterfront promenade", (mx + 69.0, my + 6.0, 0.18), (9.0, 82.0, 0.36), marina_concrete, 0.04)
        add_cube("Marina vehicle access apron", (mx + 91.0, my + 6.0, 0.12), (34.0, 72.0, 0.24), marina_concrete, 0.04)
        # Main floating dock spine and six finger piers.
        add_cube("Marina main floating dock", (mx + 12.0, my + 6.0, 0.45), (6.0, 68.0, 0.7), marina_dock, 0.04)
        for pier_i in range(6):
            py = my - 25.0 + pier_i * 12.0
            add_cube("Marina finger pier", (mx + 31.0, py, 0.42), (34.0, 3.2, 0.64), marina_dock, 0.035)
            for bollard_x in (mx + 18.0, mx + 43.0):
                add_cylinder("Marina dock mooring bollard", (bollard_x, py, 0.95), 0.22, 0.9, marina_metal)
            for cleat_x in (mx + 23.0, mx + 38.0):
                add_cube("Marina dock cleat", (cleat_x, py + 1.1, 0.9), (0.65, 0.22, 0.16), marina_metal, 0.025)
        # Three static small-vessel silhouettes moored alongside the piers.
        for boat_i in range(3):
            bx = mx + 31.0
            by = my - 19.0 + boat_i * 24.0
            add_cube("Marina small boat hull blockout", (bx, by, 0.72), (16.0, 3.2, 1.1), marina_hull, 0.18)
            add_cube("Marina boat cabin blockout", (bx + 1.0, by, 1.75), (5.2, 2.4, 1.2), marina_blue, 0.08)
            add_cube("Marina boat windscreen", (bx + 3.0, by, 2.35), (2.2, 2.0, 0.12), marina_glass, 0.025)
            add_cube("Marina boat canopy", (bx - 1.0, by, 2.45), (4.5, 2.5, 0.16), marina_roof, 0.03)
        # Harbor master office, maintenance shed, and covered boat-storage racks.
        add_cube("Marina harbor master office", (mx + 84.0, my + 32.0, 2.4), (18.0, 13.0, 4.8), marina_concrete, 0.06)
        add_cube("Marina harbor master office roof", (mx + 84.0, my + 32.0, 4.95), (19.0, 14.0, 0.3), marina_roof, 0.04)
        add_cube("Marina office front glazing", (mx + 84.0, my + 25.42, 2.4), (8.0, 0.12, 3.0), marina_glass, 0.025)
        add_cube("Marina boat maintenance shed", (mx + 112.0, my - 18.0, 2.3), (18.0, 14.0, 4.6), marina_concrete, 0.06)
        add_cube("Marina maintenance shed roof", (mx + 112.0, my - 18.0, 4.75), (19.0, 15.0, 0.3), marina_roof, 0.04)
        for rack_i in range(3):
            rx = mx + 99.0 + rack_i * 8.0
            add_cube("Marina covered small-craft storage rack", (rx, my - 39.0, 1.8), (6.0, 8.0, 3.6), marina_metal, 0.04)
        # Boat ramp, service dock, non-operational fuel kiosk prop, and trailer parking.
        add_cube("Marina boat launch ramp", (mx + 52.0, my - 48.0, 0.12), (18.0, 22.0, 0.24), marina_concrete, 0.04)
        add_cube("Marina service dock", (mx + 42.0, my + 52.0, 0.42), (26.0, 5.0, 0.64), marina_dock, 0.035)
        add_cube("Marina decorative service kiosk", (mx + 83.0, my - 43.0, 1.7), (9.0, 7.0, 3.4), marina_concrete, 0.05)
        add_cube("Marina trailer parking pad", (mx + 112.0, my - 44.0, 0.12), (30.0, 18.0, 0.24), marina_concrete, 0.04)
        for stall_i in range(4):
            add_cube("Marina trailer parking bay marking", (mx + 101.0 + stall_i * 7.0, my - 44.0, 0.26), (0.05, 15.0, 0.02), marina_hull, 0.003)
        # Breakwater, navigation buoys, promenade seating, and site lighting.
        add_cube("Marina rock breakwater", (mx - 54.0, my + 7.0, 0.25), (5.0, 82.0, 0.5), marina_concrete, 0.08)
        for buoy_i in range(5):
            by = my - 28.0 + buoy_i * 17.0
            add_cylinder("Marina navigation buoy base", (mx - 42.0, by, 0.55), 0.55, 0.9, marina_blue)
            add_cylinder("Marina navigation buoy marker", (mx - 42.0, by, 1.45), 0.12, 1.0, marina_hull)
        for seat_i in range(4):
            sy = my - 28.0 + seat_i * 18.0
            add_cube("Marina waterfront bench", (mx + 69.0, sy, 0.7), (3.0, 0.65, 0.16), marina_dock, 0.025)
        for light_i in range(6):
            ly = my - 30.0 + light_i * 14.0
            add_cylinder("Marina promenade light pole", (mx + 74.0, ly, 3.6), 0.07, 7.2, marina_metal)
            add_cube("Marina promenade light head", (mx + 74.0, ly, 7.3), (0.85, 0.35, 0.2), marina_hull, 0.02)

    if "airport-terminal" in selected:
        # Static editable airport blockout; no aircraft operation, passenger simulation, or ATC logic.
        airport_concrete = material("Airport terminal concrete", (0.48, 0.51, 0.53), roughness=0.88)
        airport_glass = material("Airport terminal glazing", (0.08, 0.29, 0.42), metallic=0.16, roughness=0.22)
        airport_roof = material("Airport terminal roof", (0.14, 0.19, 0.24), metallic=0.24, roughness=0.52)
        airport_tarmac = material("Airport runway asphalt", (0.12, 0.14, 0.16), roughness=0.96)
        airport_mark = material("Airport runway markings", (0.92, 0.91, 0.78), roughness=0.6)
        airport_yellow = material("Airport taxiway markings", (0.95, 0.68, 0.08), roughness=0.62)
        airport_metal = material("Airport service metal", (0.22, 0.27, 0.3), metallic=0.78, roughness=0.4)
        airport_green = material("Airport landscape", (0.12, 0.29, 0.14), roughness=0.98)
        apx, apy = width * spacing / 2 + 330.0, depth * spacing / 2 + 250.0
        # Runway, threshold bars, centerline, taxiways and broad apron.
        add_cube("Airport runway asphalt", (apx, apy + 82.0, 0.08), (48.0, 310.0, 0.16), airport_tarmac, 0.03)
        for y in (apy - 68.0, apy + 232.0):
            for stripe_i in range(8):
                add_cube("Airport runway threshold marking", (apx - 17.5 + stripe_i * 5.0, y, 0.18), (1.2, 9.0, 0.025), airport_mark, 0.004)
        for stripe_i in range(24):
            add_cube("Airport runway centerline dash", (apx, apy - 58.0 + stripe_i * 12.0, 0.18), (0.55, 6.0, 0.025), airport_mark, 0.004)
        add_cube("Airport parallel taxiway", (apx + 45.0, apy + 78.0, 0.08), (14.0, 300.0, 0.16), airport_tarmac, 0.025)
        add_cube("Airport taxiway connector", (apx + 22.0, apy - 2.0, 0.08), (60.0, 14.0, 0.16), airport_tarmac, 0.025)
        add_cube("Airport terminal aircraft apron", (apx + 112.0, apy - 5.0, 0.08), (108.0, 116.0, 0.16), airport_tarmac, 0.025)
        for mark_i in range(5):
            add_cube("Airport apron stand centerline", (apx + 78.0 + mark_i * 17.0, apy - 5.0, 0.18), (0.18, 92.0, 0.025), airport_yellow, 0.004)
            add_cube("Airport stand stop bar", (apx + 70.0 + mark_i * 17.0, apy + 34.0, 0.18), (13.0, 0.18, 0.025), airport_yellow, 0.004)
        # Passenger terminal with glazed concourse, roof, check-in and gate frontage.
        add_cube("Airport passenger terminal main hall", (apx + 112.0, apy - 83.0, 5.0), (116.0, 22.0, 10.0), airport_concrete, 0.08)
        add_cube("Airport terminal glazed facade", (apx + 112.0, apy - 71.7, 5.2), (108.0, 0.22, 7.8), airport_glass, 0.025)
        add_cube("Airport terminal concourse roof", (apx + 112.0, apy - 83.0, 10.2), (120.0, 25.0, 0.55), airport_roof, 0.08)
        for gate_i in range(5):
            gx = apx + 70.0 + gate_i * 21.0
            add_cube("Airport passenger boarding gate portal", (gx, apy - 69.0, 3.6), (7.0, 0.35, 5.4), airport_metal, 0.04)
            add_cube("Airport boarding bridge corridor", (gx, apy - 40.0, 3.0), (4.0, 54.0, 2.6), airport_concrete, 0.06)
            add_cube("Airport boarding bridge glazing", (gx, apy - 40.0, 4.2), (3.5, 52.0, 0.12), airport_glass, 0.02)
        for counter_i in range(8):
            add_cube("Airport check-in counter", (apx + 70.0 + counter_i * 12.0, apy - 89.0, 1.0), (8.0, 2.0, 1.8), airport_metal, 0.04)
        add_cube("Airport baggage claim carousel", (apx + 112.0, apy - 99.0, 0.9), (32.0, 5.0, 1.2), airport_metal, 0.08)
        # Control tower, cargo hangar, service yard and static ground-support props.
        add_cube("Airport air traffic control tower base", (apx + 205.0, apy - 72.0, 9.0), (14.0, 14.0, 18.0), airport_concrete, 0.06)
        add_cube("Airport control tower glazed cab", (apx + 205.0, apy - 72.0, 19.0), (18.0, 18.0, 4.0), airport_glass, 0.06)
        add_cube("Airport control tower roof", (apx + 205.0, apy - 72.0, 21.2), (19.0, 19.0, 0.4), airport_roof, 0.04)
        add_cube("Airport cargo hangar", (apx + 205.0, apy + 12.0, 7.0), (42.0, 34.0, 14.0), airport_concrete, 0.08)
        add_cube("Airport cargo hangar roof", (apx + 205.0, apy + 12.0, 14.2), (44.0, 36.0, 0.5), airport_roof, 0.06)
        for cart_i in range(4):
            add_cube("Airport baggage cart prop", (apx + 74.0 + cart_i * 13.0, apy - 23.0, 0.8), (5.0, 2.4, 1.6), airport_yellow, 0.06)
        for cone_i in range(8):
            add_cylinder("Airport apron safety bollard", (apx + 53.0 + cone_i * 15.0, apy - 14.0, 0.45), 0.16, 0.9, airport_yellow)
        for light_i in range(18):
            ly = apy - 62.0 + light_i * 17.0
            add_cylinder("Airport runway edge light", (apx - 25.0, ly, 0.22), 0.09, 0.44, airport_yellow)
            add_cylinder("Airport runway edge light", (apx + 25.0, ly, 0.22), 0.09, 0.44, airport_yellow)
        for tree_i in range(8):
            tx = apx + 48.0 + tree_i * 18.0
            add_cube("Airport terminal landscape planter", (tx, apy - 119.0, 0.35), (4.0, 4.0, 0.7), airport_green, 0.04)
            add_cylinder("Airport terminal landscape tree", (tx, apy - 119.0, 2.0), 0.22, 3.2, airport_green)
    if "campground" in selected:
        # Static editable campground blockout; fire rings are inert props with no flame or simulation.
        camp_ground = material("Campground forest ground", (0.18, 0.31, 0.16), roughness=0.98)
        camp_path = material("Campground gravel paths", (0.54, 0.49, 0.38), roughness=0.96)
        camp_wood = material("Campground timber", (0.34, 0.19, 0.09), roughness=0.9)
        camp_roof = material("Campground cabin roofs", (0.16, 0.21, 0.25), metallic=0.08, roughness=0.78)
        camp_canvas = material("Campground tent canvas", (0.72, 0.57, 0.32), roughness=0.94)
        camp_trim = material("Campground canvas trim", (0.22, 0.35, 0.28), roughness=0.92)
        camp_stone = material("Campground fire ring stone", (0.38, 0.39, 0.36), roughness=0.95)
        camp_water = material("Campground lake water", (0.035, 0.22, 0.32), metallic=0.08, roughness=0.22)
        camp_glass = material("Campground window glass", (0.12, 0.35, 0.48), metallic=0.12, roughness=0.25)
        cx, cy = width * spacing / 2 + 455.0, depth * spacing / 2 + 330.0
        add_cube("Campground woodland site base", (cx, cy, -0.18), (172.0, 142.0, 0.36), camp_ground, 0.08)
        # Loop road, pedestrian paths, and campsite pads.
        add_cube("Campground entrance road", (cx, cy - 61.0, 0.08), (150.0, 8.0, 0.16), camp_path, 0.05)
        add_cube("Campground central gravel path", (cx, cy, 0.08), (7.0, 112.0, 0.16), camp_path, 0.04)
        add_cube("Campground upper loop path", (cx, cy + 49.0, 0.08), (118.0, 5.0, 0.16), camp_path, 0.04)
        for pad_i in range(5):
            px = cx - 48.0 + pad_i * 24.0
            add_cube("Campground tent campsite pad", (px, cy + 20.0, 0.12), (17.0, 14.0, 0.24), camp_path, 0.05)
            # Two angled canvas panels form a simple, editable A-frame tent silhouette.
            left = add_cube("Campground A-frame tent left panel", (px, cy + 20.0, 1.2), (0.16, 4.8, 2.4), camp_canvas, 0.025)
            left.rotation_euler[1] = -0.72
            right = add_cube("Campground A-frame tent right panel", (px, cy + 20.0, 1.2), (0.16, 4.8, 2.4), camp_trim, 0.025)
            right.rotation_euler[1] = 0.72
            add_cube("Campground tent entrance flap", (px, cy + 17.6, 0.72), (1.1, 0.12, 1.25), camp_canvas, 0.02)
            add_cube("Campground picnic table top", (px + 5.0, cy + 18.0, 0.95), (2.6, 1.1, 0.16), camp_wood, 0.025)
            for leg_x in (px + 4.2, px + 5.8):
                add_cube("Campground picnic table leg", (leg_x, cy + 18.0, 0.52), (0.12, 0.12, 0.8), camp_wood, 0.015)
            # Inert stone ring: no fire, fuel, ignition, or particle effects.
            for stone_i in range(8):
                angle = stone_i * math.tau / 8.0
                add_cylinder("Campground inactive fire ring stone", (px - 5.0 + math.cos(angle) * 0.9, cy + 20.0 + math.sin(angle) * 0.9, 0.28), 0.24, 0.34, camp_stone)
        # Three small rental cabins with porch, windows, doors, and pitched roof panels.
        for cabin_i in range(3):
            bx = cx - 42.0 + cabin_i * 42.0
            by = cy + 62.0
            add_cube("Campground rental cabin", (bx, by, 2.0), (16.0, 12.0, 4.0), camp_wood, 0.07)
            add_cube("Campground cabin front door", (bx, by - 6.08, 1.25), (1.8, 0.12, 2.5), camp_roof, 0.025)
            for wx in (bx - 5.0, bx + 5.0):
                add_cube("Campground cabin front window", (wx, by - 6.12, 2.3), (2.8, 0.12, 1.6), camp_glass, 0.02)
            roof_left = add_cube("Campground cabin pitched roof panel", (bx - 3.5, by, 4.35), (8.0, 14.0, 0.28), camp_roof, 0.035)
            roof_left.rotation_euler[1] = -0.42
            roof_right = add_cube("Campground cabin pitched roof panel", (bx + 3.5, by, 4.35), (8.0, 14.0, 0.28), camp_roof, 0.035)
            roof_right.rotation_euler[1] = 0.42
            add_cube("Campground cabin porch deck", (bx, by - 8.0, 0.25), (8.0, 3.5, 0.5), camp_path, 0.03)
            for post_x in (bx - 3.5, bx + 3.5):
                add_cube("Campground cabin porch post", (post_x, by - 8.0, 1.7), (0.14, 0.14, 3.0), camp_wood, 0.015)
        # Reception/ranger lodge and restroom/shower amenity block.
        add_cube("Campground ranger and check-in lodge", (cx + 61.0, cy + 40.0, 2.3), (22.0, 14.0, 4.6), camp_wood, 0.06)
        add_cube("Campground lodge roof", (cx + 61.0, cy + 40.0, 4.8), (23.0, 15.0, 0.3), camp_roof, 0.04)
        add_cube("Campground check-in counter", (cx + 61.0, cy + 32.7, 1.2), (8.0, 0.7, 1.2), camp_path, 0.025)
        add_cube("Campground restroom and shower building", (cx + 61.0, cy + 5.0, 2.1), (20.0, 12.0, 4.2), camp_wood, 0.06)
        add_cube("Campground restroom roof", (cx + 61.0, cy + 5.0, 4.38), (21.0, 13.0, 0.28), camp_roof, 0.04)
        for door_i in range(4):
            dx = cx + 53.0 + door_i * 5.3
            add_cube("Campground restroom stall door", (dx, cy - 1.12, 1.2), (1.5, 0.12, 2.4), camp_roof, 0.02)
        # Lake, accessible fishing pier, boat landing, and shoreline path.
        add_cube("Campground lake water surface", (cx - 58.0, cy - 8.0, -0.02), (38.0, 52.0, 0.08), camp_water, 0.04)
        add_cube("Campground lakeside walking trail", (cx - 33.0, cy - 8.0, 0.08), (4.0, 60.0, 0.16), camp_path, 0.025)
        add_cube("Campground accessible fishing pier", (cx - 47.0, cy - 8.0, 0.38), (7.0, 18.0, 0.42), camp_wood, 0.035)
        for rail_y in (cy - 16.0, cy + 0.0):
            add_cube("Campground pier safety handrail", (cx - 50.2, rail_y, 1.05), (0.12, 2.0, 1.3), camp_wood, 0.02)
            add_cube("Campground pier safety handrail", (cx - 43.8, rail_y, 1.05), (0.12, 2.0, 1.3), camp_wood, 0.02)
        # RV pads, parking, trail signs, waste/recycling stations, and forest props.
        for rv_i in range(3):
            rx = cx + 28.0 + rv_i * 27.0
            add_cube("Campground RV parking pad", (rx, cy - 38.0, 0.12), (23.0, 12.0, 0.24), camp_path, 0.04)
            add_cube("Campground RV electrical hookup pedestal", (rx + 9.0, cy - 38.0, 0.8), (0.5, 0.5, 1.6), camp_roof, 0.025)
            add_cube("Campground picnic shelter table", (rx, cy - 23.0, 0.9), (4.0, 1.4, 0.16), camp_wood, 0.025)
        add_cube("Campground entrance gate", (cx, cy - 68.0, 1.6), (8.0, 0.18, 3.2), camp_wood, 0.025)
        add_cube("Campground trail information board", (cx + 8.0, cy - 52.0, 1.7), (2.4, 0.18, 3.0), camp_roof, 0.025)
        for bin_i in range(4):
            bx = cx - 18.0 + bin_i * 12.0
            add_cube("Campground waste and recycling station", (bx, cy - 54.0, 0.75), (1.8, 1.2, 1.5), camp_roof, 0.035)
        for tree_i in range(12):
            tx = cx - 76.0 + (tree_i % 6) * 30.0
            ty = cy - 48.0 + (tree_i // 6) * 104.0
            add_cylinder("Campground forest tree trunk", (tx, ty, 3.0), 0.28, 6.0, camp_wood)
            add_cylinder("Campground forest tree canopy", (tx, ty, 7.0), 2.0, 4.0, camp_ground)

    if "community-aquatic-center" in selected:
        # Static editable aquatic venue blockout; no water physics, swimmers, or pool operations.
        aqua_concrete = material("Aquatic center pool deck", (0.58, 0.6, 0.59), roughness=0.88)
        aqua_water = material("Aquatic center water", (0.025, 0.28, 0.48), metallic=0.12, roughness=0.18)
        aqua_tile = material("Aquatic center pool tile", (0.08, 0.48, 0.62), roughness=0.45)
        aqua_white = material("Aquatic center lane markings", (0.92, 0.93, 0.88), roughness=0.55)
        aqua_blue = material("Aquatic center blue trim", (0.025, 0.16, 0.38), roughness=0.48)
        aqua_metal = material("Aquatic center stainless steel", (0.42, 0.48, 0.52), metallic=0.82, roughness=0.28)
        aqua_wall = material("Aquatic center facility walls", (0.72, 0.75, 0.72), roughness=0.84)
        aqua_roof = material("Aquatic center roof", (0.12, 0.18, 0.23), metallic=0.16, roughness=0.62)
        aqua_green = material("Aquatic center landscaping", (0.1, 0.29, 0.13), roughness=0.96)
        qx, qy = width * spacing / 2 + 118.0, depth * spacing / 2 + 82.0
        # Shared deck and outdoor competition pool with lane dividers and end markings.
        add_cube("Aquatic center outdoor pool deck", (qx, qy, 0.12), (64.0, 42.0, 0.24), aqua_concrete, 0.08)
        add_cube("Aquatic center competition pool basin", (qx - 3.0, qy + 2.0, 0.42), (34.0, 20.0, 0.36), aqua_blue, 0.08)
        add_cube("Aquatic center competition pool water", (qx - 3.0, qy + 2.0, 0.64), (32.8, 18.8, 0.08), aqua_water, 0.025)
        for lane_i in range(7):
            lx = qx - 18.0 + lane_i * 5.0
            add_cube("Aquatic center pool lane divider", (lx, qy + 2.0, 0.74), (0.1, 18.0, 0.06), aqua_white, 0.015)
        for end_y in (qy - 7.5, qy + 11.5):
            for lane_i in range(7):
                lx = qx - 18.0 + lane_i * 5.0
                add_cube("Aquatic center pool lane end marker", (lx, end_y, 0.72), (0.75, 0.16, 0.035), aqua_white, 0.01)
        # Leisure pool, shallow wading zone, and splash pad.
        add_cube("Aquatic center leisure pool basin", (qx + 22.0, qy - 5.0, 0.34), (14.0, 18.0, 0.28), aqua_tile, 0.08)
        add_cube("Aquatic center leisure pool water", (qx + 22.0, qy - 5.0, 0.52), (13.2, 17.2, 0.07), aqua_water, 0.025)
        add_cube("Aquatic center shallow wading pool", (qx + 21.0, qy + 13.0, 0.24), (12.0, 8.0, 0.18), aqua_tile, 0.08)
        add_cube("Aquatic center wading pool water", (qx + 21.0, qy + 13.0, 0.37), (11.2, 7.2, 0.06), aqua_water, 0.02)
        add_cube("Aquatic center splash pad", (qx - 23.0, qy - 13.0, 0.22), (14.0, 10.0, 0.18), aqua_tile, 0.05)
        for jet_i in range(5):
            jx = qx - 28.0 + jet_i * 2.5
            add_cylinder("Aquatic center splash pad nozzle", (jx, qy - 13.0, 0.42), 0.09, 0.22, aqua_metal)
        # Diving platforms, ladder rails, lifeguard chairs, and poolside seating.
        for board_i, height in enumerate((1.4, 2.4, 3.4)):
            bx = qx - 25.0 + board_i * 3.0
            add_cube("Aquatic center diving platform support", (bx, qy + 15.0, height / 2), (0.38, 0.38, height), aqua_blue, 0.035)
            add_cube("Aquatic center diving platform", (bx, qy + 15.0, height + 0.12), (1.8, 1.2, 0.24), aqua_concrete, 0.04)
        for chair_i in range(3):
            cx = qx - 27.0 + chair_i * 26.0
            add_cube("Aquatic center lifeguard chair seat", (cx, qy - 18.0, 2.1), (1.0, 0.8, 0.18), aqua_white, 0.03)
            add_cube("Aquatic center lifeguard chair frame", (cx, qy - 18.0, 1.1), (0.12, 0.12, 2.0), aqua_metal, 0.02)
            add_cube("Aquatic center lifeguard chair footrest", (cx, qy - 18.0, 0.62), (0.8, 0.5, 0.12), aqua_metal, 0.02)
        for bench_i in range(6):
            bx = qx - 25.0 + bench_i * 10.0
            add_cube("Aquatic center poolside bench", (bx, qy - 23.0, 0.58), (3.0, 0.55, 0.14), aqua_blue, 0.025)
        # Locker/reception building with glazed frontage and covered entrance.
        add_cube("Aquatic center locker facility", (qx + 8.0, qy + 34.0, 3.0), (38.0, 12.0, 6.0), aqua_wall, 0.08)
        add_cube("Aquatic center locker facility roof", (qx + 8.0, qy + 34.0, 6.12), (39.0, 13.0, 0.28), aqua_roof, 0.05)
        add_cube("Aquatic center glazed entrance", (qx + 8.0, qy + 27.85, 2.8), (13.0, 0.12, 4.4), aqua_water, 0.025)
        add_cube("Aquatic center reception desk", (qx - 2.0, qy + 30.0, 1.05), (5.0, 1.0, 1.1), aqua_blue, 0.04)
        for locker_i in range(10):
            lx = qx - 7.0 + locker_i * 2.5
            add_cube("Aquatic center changing locker", (lx, qy + 37.0, 1.45), (1.5, 0.65, 2.7), aqua_blue, 0.035)
        # Accessible pool entry steps and handrails at the leisure pool.
        for step_i in range(4):
            add_cube("Aquatic center pool entry step", (qx + 22.0, qy - 15.0 + step_i * 0.7, 0.18 + step_i * 0.14), (3.0, 0.72, 0.22 + step_i * 0.28), aqua_concrete, 0.025)
        for rail_x in (qx + 20.8, qx + 23.2):
            add_cube("Aquatic center pool entry handrail", (rail_x, qy - 13.7, 1.0), (0.1, 0.12, 1.8), aqua_metal, 0.02)
        # Spectator bleachers, perimeter fencing, site lighting, and planting.
        for row_i in range(4):
            add_cube("Aquatic center spectator bleacher tier", (qx - 26.0, qy + 4.0 + row_i * 1.2, 0.5 + row_i * 0.38), (5.0, 0.8, 0.3), aqua_blue, 0.035)
        for fence_x in (qx - 34.0, qx + 34.0):
            add_cube("Aquatic center perimeter fence rail", (fence_x, qy, 1.4), (0.12, 40.0, 2.8), aqua_metal, 0.025)
        for light_i in range(6):
            lx = qx - 29.0 + light_i * 11.6
            add_cylinder("Aquatic center site light pole", (lx, qy - 27.0, 4.0), 0.07, 8.0, aqua_metal)
            add_cube("Aquatic center site light head", (lx, qy - 27.0, 8.1), (0.9, 0.4, 0.2), aqua_white, 0.02)
        for plant_x in (qx - 36.0, qx + 37.0):
            add_cube("Aquatic center planter", (plant_x, qy + 32.0, 0.38), (3.0, 3.0, 0.76), aqua_concrete, 0.04)
            add_cylinder("Aquatic center ornamental tree", (plant_x, qy + 32.0, 2.0), 0.2, 3.2, aqua_blue)
            add_cylinder("Aquatic center tree canopy", (plant_x, qy + 32.0, 4.0), 1.5, 2.0, aqua_green)
    if "outdoor-sports-complex" in selected:
        # Static editable multi-sport venue blockout; no ball physics, scoring, or crowd simulation.
        sport_turf = material("Sports complex field turf", (0.12, 0.34, 0.16), roughness=0.96)
        sport_track = material("Sports complex track surface", (0.48, 0.12, 0.09), roughness=0.88)
        sport_line = material("Sports complex field and lane markings", (0.94, 0.94, 0.86), roughness=0.6)
        sport_blue = material("Sports complex court coating", (0.06, 0.24, 0.48), roughness=0.72)
        sport_hard = material("Sports complex concrete", (0.52, 0.54, 0.53), roughness=0.9)
        sport_metal = material("Sports complex metalwork", (0.12, 0.16, 0.19), metallic=0.72, roughness=0.38)
        sport_seat = material("Sports complex seating", (0.08, 0.25, 0.42), roughness=0.68)
        sport_wall = material("Sports complex facility walls", (0.72, 0.74, 0.72), roughness=0.86)
        sport_roof = material("Sports complex roof", (0.13, 0.18, 0.22), metallic=0.14, roughness=0.62)
        spx, spy = width * spacing / 2 + 205.0, depth * spacing / 2 + 160.0
        # Main soccer field and touchline markings.
        add_cube("Sports complex main soccer field", (spx, spy, 0.08), (68.0, 46.0, 0.16), sport_turf, 0.025)
        for y in (spy - 21.0, spy + 21.0):
            add_cube("Sports complex soccer touchline", (spx, y, 0.18), (66.0, 0.055, 0.025), sport_line, 0.005)
        for x in (spx - 33.0, spx + 33.0):
            add_cube("Sports complex soccer goal line", (x, spy, 0.18), (0.055, 42.0, 0.025), sport_line, 0.005)
        add_cube("Sports complex soccer halfway line", (spx, spy, 0.18), (0.055, 42.0, 0.025), sport_line, 0.005)
        add_cylinder("Sports complex soccer center circle marking", (spx, spy, 0.2), 5.0, 0.025, sport_line)
        for goal_x in (spx - 34.0, spx + 34.0):
            add_cube("Sports complex soccer goal crossbar", (goal_x, spy, 2.6), (0.18, 7.3, 0.18), sport_line, 0.025)
            for post_y in (spy - 3.6, spy + 3.6):
                add_cube("Sports complex soccer goal post", (goal_x, post_y, 1.35), (0.18, 0.18, 2.7), sport_line, 0.025)
        # Eight-lane running track around a separate warm-up oval.
        add_cube("Sports complex running track base", (spx, spy + 62.0, 0.1), (78.0, 34.0, 0.2), sport_track, 0.05)
        add_cube("Sports complex running track infield", (spx, spy + 62.0, 0.22), (54.0, 18.0, 0.08), sport_turf, 0.03)
        for lane_i in range(1, 8):
            offset = 2.8 + lane_i * 1.55
            for y in (spy + 45.0 + offset, spy + 79.0 - offset):
                add_cube("Sports complex running track lane marking", (spx, y, 0.23), (72.0 - lane_i * 2.0, 0.045, 0.02), sport_line, 0.003)
            for x in (spx - 38.0 + offset, spx + 38.0 - offset):
                add_cube("Sports complex running track lane marking", (x, spy + 62.0, 0.23), (0.045, 29.0 - lane_i * 1.5, 0.02), sport_line, 0.003)
        # Two fenced tennis courts with nets and service lines.
        for court_i in range(2):
            cx = spx - 24.0 + court_i * 48.0
            cy = spy - 66.0
            add_cube("Sports complex tennis court surface", (cx, cy, 0.12), (22.0, 12.0, 0.24), sport_blue, 0.035)
            for line_x in (cx - 10.0, cx + 10.0):
                add_cube("Sports complex tennis sideline", (line_x, cy, 0.26), (0.06, 11.0, 0.025), sport_line, 0.004)
            for line_y in (cy - 5.0, cy + 5.0):
                add_cube("Sports complex tennis baseline", (cx, line_y, 0.26), (20.0, 0.06, 0.025), sport_line, 0.004)
            add_cube("Sports complex tennis service line", (cx, cy, 0.26), (20.0, 0.045, 0.02), sport_line, 0.003)
            add_cube("Sports complex tennis net", (cx, cy, 0.9), (0.12, 12.0, 1.25), sport_metal, 0.015)
            for fence_x in (cx - 12.0, cx + 12.0):
                add_cube("Sports complex tennis court fence", (fence_x, cy, 1.5), (0.12, 14.0, 3.0), sport_metal, 0.02)
        # Outdoor basketball court with hoops and boundary markings.
        add_cube("Sports complex basketball court", (spx + 62.0, spy - 38.0, 0.12), (28.0, 16.0, 0.24), sport_blue, 0.035)
        for y in (spy - 45.5, spy - 30.5):
            add_cube("Sports complex basketball boundary", (spx + 62.0, y, 0.26), (27.0, 0.06, 0.025), sport_line, 0.004)
        for x in (spx + 49.0, spx + 75.0):
            add_cube("Sports complex basketball boundary", (x, spy - 38.0, 0.26), (0.06, 15.0, 0.025), sport_line, 0.004)
            add_cube("Sports complex basketball backboard", (x, spy - 38.0, 4.0), (0.16, 2.0, 1.25), sport_line, 0.025)
            add_cylinder("Sports complex basketball rim", (x + (0.5 if x < spx + 60.0 else -0.5), spy - 38.0, 3.25), 0.42, 0.08, sport_metal)
            add_cube("Sports complex basketball support", (x, spy - 38.0, 2.3), (0.18, 0.18, 2.8), sport_metal, 0.02)
        # Grandstand, covered team benches, changing rooms, and concessions.
        for row_i in range(6):
            add_cube("Sports complex spectator grandstand tier", (spx - 46.0, spy + row_i * 1.2, 0.5 + row_i * 0.34), (8.0, 0.85, 0.26), sport_seat, 0.035)
        add_cube("Sports complex grandstand canopy", (spx - 46.0, spy + 3.0, 5.0), (9.0, 10.0, 0.3), sport_roof, 0.04)
        for post_y in (spy - 1.5, spy + 7.5):
            add_cube("Sports complex grandstand canopy post", (spx - 46.0, post_y, 2.6), (0.18, 0.18, 5.2), sport_metal, 0.02)
        add_cube("Sports complex changing facility", (spx + 90.0, spy + 10.0, 2.8), (24.0, 14.0, 5.6), sport_wall, 0.07)
        add_cube("Sports complex changing facility roof", (spx + 90.0, spy + 10.0, 5.72), (25.0, 15.0, 0.28), sport_roof, 0.04)
        add_cube("Sports complex glazed reception", (spx + 90.0, spy + 2.85, 2.4), (9.0, 0.12, 3.8), sport_blue, 0.02)
        add_cube("Sports complex concessions kiosk", (spx + 90.0, spy - 9.0, 1.8), (10.0, 7.0, 3.6), sport_wall, 0.05)
        add_cube("Sports complex kiosk serving counter", (spx + 90.0, spy - 12.6, 1.4), (8.0, 0.35, 0.9), sport_hard, 0.025)
        # Scoreboard, equipment storage, accessible paths, lighting, and parking.
        add_cube("Sports complex scoreboard support", (spx + 39.0, spy + 26.0, 4.0), (0.22, 0.22, 8.0), sport_metal, 0.02)
        add_cube("Sports complex scoreboard display", (spx + 39.0, spy + 26.0, 8.2), (7.0, 0.4, 3.0), sport_blue, 0.04)
        add_cube("Sports complex equipment store", (spx + 75.0, spy + 30.0, 1.8), (12.0, 8.0, 3.6), sport_wall, 0.05)
        add_cube("Sports complex accessible promenade", (spx + 32.0, spy - 5.0, 0.12), (12.0, 92.0, 0.24), sport_hard, 0.03)
        add_cube("Sports complex parking apron", (spx + 90.0, spy - 34.0, 0.12), (32.0, 18.0, 0.24), sport_hard, 0.04)
        for stall_i in range(6):
            add_cube("Sports complex parking stall marking", (spx + 77.0 + stall_i * 5.0, spy - 34.0, 0.26), (0.05, 14.0, 0.02), sport_line, 0.003)
        for light_i in range(8):
            lx = spx - 38.0 + light_i * 19.0
            add_cylinder("Sports complex floodlight pole", (lx, spy + 28.0, 6.0), 0.08, 12.0, sport_metal)
            add_cube("Sports complex floodlight head", (lx, spy + 28.0, 12.2), (1.0, 0.42, 0.22), sport_line, 0.02)
        for plant_i in range(5):
            px = spx - 42.0 + plant_i * 21.0
            add_cube("Sports complex landscape planter", (px, spy - 88.0, 0.4), (3.0, 2.0, 0.8), sport_hard, 0.04)
            add_cylinder("Sports complex landscape tree trunk", (px, spy - 88.0, 1.9), 0.2, 3.0, sport_metal)
            add_cylinder("Sports complex landscape tree canopy", (px, spy - 88.0, 3.8), 1.35, 1.8, sport_turf)

    if "outdoor-amphitheater" in selected:
        # Static editable venue blockout; no crowd, acoustics, lighting, or event simulation.
        amph_stone = material("Amphitheater warm stone", (0.62, 0.57, 0.47), roughness=0.9)
        amph_concrete = material("Amphitheater stage concrete", (0.38, 0.4, 0.42), roughness=0.82)
        amph_seat = material("Amphitheater timber seating", (0.28, 0.16, 0.08), roughness=0.72)
        amph_metal = material("Amphitheater dark metal", (0.07, 0.1, 0.13), metallic=0.72, roughness=0.36)
        amph_roof = material("Amphitheater canopy", (0.13, 0.2, 0.27), metallic=0.18, roughness=0.55)
        amph_green = material("Amphitheater landscape", (0.1, 0.29, 0.12), roughness=0.98)
        ax, ay = width * spacing / 2 + 62.0, depth * spacing / 2 + 52.0
        # Raised performance stage, wings, proscenium frame, and covered backstage.
        add_cube("Amphitheater stage platform", (ax, ay + 12.0, 0.7), (30.0, 12.0, 1.4), amph_concrete, 0.12)
        add_cube("Amphitheater stage deck", (ax, ay + 12.0, 1.48), (28.0, 10.5, 0.16), amph_seat, 0.04)
        add_cube("Amphitheater stage backdrop", (ax, ay + 17.4, 5.0), (25.0, 0.45, 7.0), amph_metal, 0.08)
        for wing_x in (-16.5, 16.5):
            add_cube("Amphitheater stage wing", (ax + wing_x, ay + 12.0, 2.7), (2.0, 10.0, 3.0), amph_stone, 0.06)
            add_cube("Amphitheater speaker tower", (ax + wing_x * 0.82, ay + 13.0, 4.2), (1.3, 1.1, 4.0), amph_metal, 0.04)
        # Broad canopy on slender supports.
        add_cube("Amphitheater canopy roof", (ax, ay + 12.0, 9.0), (34.0, 14.0, 0.48), amph_roof, 0.12)
        for cx in (-15.0, -5.0, 5.0, 15.0):
            add_cylinder("Amphitheater canopy column", (ax + cx, ay + 7.0, 4.7), 0.22, 9.0, amph_metal)
        # Fan-shaped stepped seating banks with continuous accessible aisles.
        for row_i in range(8):
            radius = 15.0 + row_i * 3.0
            z = 0.35 + row_i * 0.42
            for side in (-1, 1):
                x_offset = side * (radius * 0.58)
                add_cube("Amphitheater tier riser", (ax + x_offset, ay - radius * 0.72, z), (radius * 0.74, 0.42, 0.84), amph_stone, 0.035)
                add_cube("Amphitheater tier seat", (ax + x_offset, ay - radius * 0.72 + 0.38, z + 0.47), (radius * 0.74, 0.7, 0.14), amph_seat, 0.025)
        for aisle_x in (-5.0, 5.0):
            add_cube("Amphitheater central aisle", (ax + aisle_x, ay - 20.0, 0.2), (2.0, 31.0, 0.22), amph_concrete, 0.04)
        add_cube("Amphitheater accessible approach ramp", (ax + 22.0, ay - 8.0, 0.55), (4.0, 22.0, 0.22), amph_concrete, 0.05)
        for rail_x in (20.0, 24.0):
            add_cube("Amphitheater ramp handrail", (ax + rail_x, ay - 8.0, 1.15), (0.1, 22.0, 0.12), amph_metal, 0.025)
        # Entry plaza, paths, planting, service/backstage and site lighting.
        add_cube("Amphitheater entry plaza", (ax, ay - 39.0, 0.12), (48.0, 12.0, 0.24), amph_stone, 0.06)
        add_cube("Amphitheater backstage service room", (ax - 23.0, ay + 15.0, 2.0), (8.0, 12.0, 4.0), amph_stone, 0.08)
        add_cube("Amphitheater green room annex", (ax + 23.0, ay + 15.0, 2.0), (8.0, 12.0, 4.0), amph_stone, 0.08)
        for light_i in range(6):
            lx = ax - 25.0 + light_i * 10.0
            add_cylinder("Amphitheater path light pole", (lx, ay - 43.0, 2.4), 0.07, 4.8, amph_metal)
            add_cube("Amphitheater path light head", (lx, ay - 43.0, 4.85), (0.7, 0.4, 0.18), amph_roof, 0.025)
        for tree_x in (-30.0, 30.0):
            add_cube("Amphitheater landscape planter", (ax + tree_x, ay - 5.0, 0.38), (4.0, 4.0, 0.76), amph_stone, 0.05)
            add_cylinder("Amphitheater landscape tree trunk", (ax + tree_x, ay - 5.0, 2.0), 0.24, 3.2, amph_seat)
            add_cylinder("Amphitheater landscape tree canopy", (ax + tree_x, ay - 5.0, 4.0), 1.6, 2.2, amph_green)
        add_cube("Amphitheater venue sign", (ax, ay - 46.0, 1.8), (8.0, 0.25, 2.8), amph_metal, 0.04)
    if "urban-skate-park" in selected:
        # Static editable skate-park geometry; no physics, trick scoring, or player interaction.
        skate_concrete = material("Skate park concrete", (0.48, 0.5, 0.51), roughness=0.92)
        skate_edge = material("Skate park coping metal", (0.55, 0.59, 0.62), metallic=0.82, roughness=0.3)
        skate_paint = material("Skate park safety paint", (0.92, 0.58, 0.07), roughness=0.55)
        skate_dark = material("Skate park dark steel", (0.08, 0.12, 0.15), metallic=0.7, roughness=0.4)
        skate_green = material("Skate park landscaping", (0.1, 0.29, 0.13), roughness=0.96)
        sx, sy = width * spacing / 2 + 16.0, depth * spacing / 2 + 10.0
        add_cube("Skate park main concrete pad", (sx, sy, 0.1), (42.0, 30.0, 0.2), skate_concrete, 0.04)
        # Quarter-pipe ramps and raised decks.
        for side_x in (sx - 15.0, sx + 15.0):
            add_cube("Skate park quarter-pipe ramp", (side_x, sy, 1.2), (5.0, 12.0, 2.4), skate_concrete, 0.12)
            add_cube("Skate park quarter-pipe coping", (side_x, sy - 6.0, 2.45), (5.0, 0.18, 0.16), skate_edge, 0.035)
            add_cube("Skate park quarter-pipe deck", (side_x, sy + 7.0, 2.5), (5.0, 3.0, 0.2), skate_concrete, 0.03)
        # Central grind rails, ledges, manual pads, and stair set.
        for rail_i in range(3):
            rx = sx - 7.0 + rail_i * 7.0
            add_cube("Skate park grind rail", (rx, sy - 2.0, 0.95), (0.14, 7.0, 0.14), skate_edge, 0.06)
            for post_y in (sy - 4.7, sy + 0.7):
                add_cube("Skate park grind rail support", (rx, post_y, 0.48), (0.14, 0.14, 0.95), skate_dark, 0.02)
        add_cube("Skate park grind ledge", (sx - 8.0, sy + 8.0, 0.65), (8.0, 1.2, 1.3), skate_concrete, 0.08)
        add_cube("Skate park manual pad", (sx + 7.0, sy + 8.0, 0.42), (5.0, 2.2, 0.84), skate_concrete, 0.06)
        add_cube("Skate park stair landing", (sx, sy - 11.0, 0.22), (8.0, 5.0, 0.24), skate_concrete, 0.03)
        for step_i in range(5):
            add_cube("Skate park stair step", (sx, sy - 9.0 - step_i * 0.55, 0.28 + step_i * 0.16), (4.0, 0.65, 0.32 + step_i * 0.32), skate_concrete, 0.025)
        # Bowl represented by stepped, sloped-looking blockout tiers and coping.
        add_cube("Skate park bowl outer deck", (sx, sy + 16.0, 0.38), (20.0, 12.0, 0.56), skate_concrete, 0.08)
        add_cube("Skate park bowl recessed floor", (sx, sy + 16.0, 0.12), (11.0, 5.0, 0.18), skate_dark, 0.05)
        for bx in (-6.0, 6.0):
            add_cube("Skate park bowl transition wall", (sx + bx, sy + 16.0, 0.82), (0.28, 9.0, 1.25), skate_concrete, 0.08)
            add_cube("Skate park bowl coping", (sx + bx, sy + 16.0, 1.48), (0.18, 9.2, 0.12), skate_edge, 0.04)
        # Perimeter seating, racks, lighting, signage, and planting.
        for bench_i in range(4):
            bx = sx - 14.0 + bench_i * 9.0
            add_cube("Skate park spectator bench", (bx, sy - 18.0, 0.62), (3.0, 0.55, 0.14), skate_dark, 0.025)
            add_cube("Skate park spectator bench back", (bx, sy - 18.25, 1.05), (3.0, 0.12, 0.72), skate_dark, 0.02)
        for lamp_i in range(5):
            lx = sx - 17.0 + lamp_i * 8.5
            add_cylinder("Skate park floodlight pole", (lx, sy + 1.0, 4.0), 0.075, 8.0, skate_dark)
            add_cube("Skate park floodlight head", (lx, sy + 1.0, 8.05), (0.9, 0.35, 0.24), skate_paint, 0.025)
        add_cube("Skate park entrance sign", (sx, sy - 18.0, 2.0), (5.0, 0.18, 1.8), skate_dark, 0.03)
        for planter_x in (sx - 19.0, sx + 19.0):
            add_cube("Skate park planter", (planter_x, sy + 13.0, 0.35), (2.0, 1.2, 0.7), skate_concrete, 0.03)
            add_cylinder("Skate park shrub", (planter_x, sy + 13.0, 0.95), 0.42, 0.8, skate_green)
    if "urban-public-park" in selected:
        # Static editable public park blockout; no crowd, gameplay, or park-management simulation.
        park_path = material("Park warm concrete", (0.56, 0.55, 0.49), roughness=0.92)
        park_dark = material("Park dark metal", (0.09, 0.13, 0.16), metallic=0.72, roughness=0.38)
        park_green = material("Park grass green", (0.12, 0.32, 0.13), roughness=0.98)
        park_leaf = material("Park tree foliage", (0.08, 0.27, 0.1), roughness=0.95)
        park_wood = material("Park timber", (0.34, 0.19, 0.09), roughness=0.78)
        park_blue = material("Park play equipment blue", (0.04, 0.25, 0.62), metallic=0.12, roughness=0.48)
        park_yellow = material("Park play equipment yellow", (0.94, 0.62, 0.06), roughness=0.5)
        px, py = width * spacing / 2 + 18.0, depth * spacing / 2 + 12.0
        add_cube("Public park lawn", (px, py, 0.04), (44.0, 34.0, 0.08), park_green, 0.02)
        add_cube("Public park central paved plaza", (px, py, 0.12), (12.0, 30.0, 0.16), park_path, 0.03)
        add_cube("Public park cross path", (px, py, 0.14), (40.0, 5.0, 0.16), park_path, 0.03)
        add_cube("Public park entrance forecourt", (px, py - 18.0, 0.14), (16.0, 5.0, 0.16), park_path, 0.03)
        # Playground with climbing frame, slide, swings, and soft-surface pad.
        add_cube("Public park playground safety pad", (px - 11.0, py + 8.0, 0.14), (13.0, 12.0, 0.16), park_path, 0.025)
        add_cube("Public park climbing platform", (px - 13.0, py + 10.0, 1.7), (3.2, 3.2, 0.3), park_blue, 0.04)
        for cx in (px - 14.2, px - 11.8):
            for cy in (py + 8.8, py + 11.2):
                add_cube("Public park climbing frame post", (cx, cy, 1.5), (0.12, 0.12, 3.0), park_yellow, 0.02)
        add_cube("Public park slide ramp", (px - 10.0, py + 8.0, 0.9), (0.9, 4.0, 0.12), park_yellow, 0.025)
        add_cube("Public park swing top beam", (px - 5.0, py + 10.0, 3.2), (5.0, 0.16, 0.16), park_dark, 0.02)
        for sx in (px - 7.2, px - 2.8):
            add_cube("Public park swing frame leg", (sx, py + 10.0, 1.65), (0.14, 0.14, 3.3), park_dark, 0.02)
        for seat_x in (px - 6.1, px - 3.9):
            add_cube("Public park swing chain", (seat_x, py + 10.0, 1.65), (0.045, 0.045, 2.7), park_dark)
            add_cube("Public park swing seat", (seat_x, py + 10.0, 0.3), (0.75, 0.32, 0.12), park_blue, 0.025)
        # Seating, bins, bicycle racks, and picnic tables.
        for bench_i in range(5):
            bx = px - 15.0 + bench_i * 7.5
            add_cube("Public park bench seat", (bx, py - 5.0, 0.62), (2.0, 0.55, 0.14), park_wood, 0.025)
            add_cube("Public park bench back", (bx, py - 5.25, 1.05), (2.0, 0.12, 0.75), park_wood, 0.02)
            for leg_x in (bx - 0.7, bx + 0.7):
                add_cube("Public park bench support", (leg_x, py - 5.0, 0.32), (0.12, 0.48, 0.55), park_dark, 0.015)
        for table_i in range(3):
            tx = px + 13.0
            ty = py - 10.0 + table_i * 8.0
            add_cube("Public park picnic table", (tx, ty, 0.95), (3.0, 1.2, 0.14), park_wood, 0.025)
            for side in (-1, 1):
                add_cube("Public park picnic bench", (tx, ty + side * 1.0, 0.55), (3.0, 0.28, 0.12), park_wood, 0.02)
        for rack_i in range(4):
            add_cube("Public park bicycle rack hoop", (px + 17.0, py - 5.0 + rack_i * 1.4, 0.65), (0.75, 0.08, 1.0), park_dark, 0.035)
        for bin_i in range(4):
            add_cube("Public park litter bin", (px - 17.0, py - 12.0 + bin_i * 8.0, 0.65), (0.55, 0.55, 1.2), park_dark, 0.04)
        # Trees, raised planters, path bollards, and low park lighting.
        for tree_i in range(10):
            tx = px - 19.0 + (tree_i % 5) * 9.5
            ty = py + (13.0 if tree_i < 5 else -14.0)
            add_cylinder("Public park tree trunk", (tx, ty, 1.6), 0.22, 3.2, park_wood)
            add_cylinder("Public park tree canopy", (tx, ty, 4.0), 1.35, 2.0, park_leaf)
        for lamp_i in range(6):
            lx = px - 16.0 + lamp_i * 6.4
            add_cylinder("Public park path light pole", (lx, py, 2.0), 0.055, 4.0, park_dark)
            add_cube("Public park path light head", (lx, py, 4.05), (0.55, 0.3, 0.18), park_yellow, 0.02)
        add_cube("Public park entrance sign", (px, py - 18.0, 2.0), (5.0, 0.18, 2.0), park_dark, 0.025)
        add_cube("Public park information panel", (px, py - 18.12, 2.0), (4.4, 0.04, 1.35), park_wood, 0.015)
    if "fire-rescue-station" in selected:
        # Static editable fire/rescue station; no dispatch, emergency response, or vehicle systems.
        fire_wall = material("Fire station warm masonry", (0.68, 0.65, 0.57), roughness=0.88)
        fire_trim = material("Fire station charcoal trim", (0.055, 0.07, 0.085), metallic=0.28, roughness=0.48)
        fire_red = material("Fire station rescue red", (0.62, 0.035, 0.025), metallic=0.08, roughness=0.46)
        fire_glass = material("Fire station blue glass", (0.07, 0.2, 0.29), metallic=0.08, roughness=0.2)
        fire_concrete = material("Fire station apron concrete", (0.43, 0.45, 0.45), roughness=0.92)
        fire_metal = material("Fire station galvanized metal", (0.48, 0.53, 0.56), metallic=0.78, roughness=0.34)
        fire_yellow = material("Fire station safety yellow", (0.94, 0.62, 0.06), roughness=0.52)
        fire_green = material("Fire station landscaping", (0.12, 0.29, 0.14), roughness=0.95)
        fx, fy = -width * spacing / 2 - 14.0, -depth * spacing / 2 - 6.0
        # Main apparatus hall and three tall overhead bay doors.
        add_cube("Fire rescue station apparatus hall", (fx, fy + 4.0, 3.1), (19.0, 12.0, 6.2), fire_wall, 0.05)
        add_cube("Fire rescue station apparatus hall roof", (fx, fy + 4.0, 6.35), (19.6, 12.6, 0.3), fire_trim, 0.04)
        for bay_i in range(3):
            bx = fx - 6.0 + bay_i * 6.0
            add_cube("Fire rescue station apparatus bay door", (bx, fy - 2.08, 2.5), (4.8, 0.12, 4.7), fire_red, 0.025)
            add_cube("Fire rescue station bay door window band", (bx, fy - 2.16, 3.65), (3.9, 0.045, 0.5), fire_glass, 0.012)
            add_cube("Fire rescue station bay number plaque", (bx, fy - 2.2, 5.25), (1.0, 0.08, 0.42), fire_yellow, 0.012)
        # Attached admin / dispatch wing with public entrance and glazed office.
        add_cube("Fire rescue station admin wing", (fx + 12.5, fy + 4.0, 2.2), (7.0, 12.0, 4.4), fire_wall, 0.04)
        add_cube("Fire rescue station admin roof", (fx + 12.5, fy + 4.0, 4.55), (7.5, 12.5, 0.25), fire_trim, 0.035)
        add_cube("Fire rescue station public entrance", (fx + 12.5, fy - 2.08, 1.45), (1.4, 0.1, 2.8), fire_glass, 0.02)
        add_cube("Fire rescue station dispatch window", (fx + 12.5, fy - 2.16, 3.15), (3.6, 0.06, 0.8), fire_glass, 0.015)
        add_cube("Fire rescue station dispatch desk", (fx + 12.5, fy + 0.0, 1.05), (4.2, 0.9, 1.0), fire_trim, 0.03)
        add_cube("Fire rescue station crew table", (fx + 12.5, fy + 6.0, 0.95), (4.2, 2.0, 0.12), fire_metal, 0.025)
        # Hose-drying tower and adjacent training tower with ladder / window props.
        add_cube("Fire rescue station hose tower", (fx - 11.5, fy + 7.0, 7.0), (4.0, 4.0, 14.0), fire_red, 0.035)
        for level in range(5):
            add_cube("Fire rescue station hose tower vent", (fx - 11.5, fy + 5.0, 2.0 + level * 2.4), (1.5, 0.08, 0.55), fire_metal, 0.012)
        add_cube("Fire rescue station training tower", (fx + 12.5, fy + 13.0, 5.0), (5.5, 4.5, 10.0), fire_wall, 0.035)
        for level in range(4):
            add_cube("Fire rescue station training tower window", (fx + 12.5, fy + 10.7, 1.7 + level * 2.25), (1.2, 0.08, 0.75), fire_glass, 0.012)
        for rung in range(12):
            add_cube("Fire rescue station training ladder rung", (fx + 15.45, fy + 12.0, 0.55 + rung * 0.72), (0.12, 1.0, 0.08), fire_metal, 0.008)
        for rail_x in (fx + 15.35, fx + 15.75):
            add_cube("Fire rescue station training ladder rail", (rail_x, fy + 12.0, 4.5), (0.08, 0.08, 8.6), fire_metal, 0.01)
        # Broad response apron, parking stalls, hose rack, and service props.
        add_cube("Fire rescue station response apron", (fx, fy - 8.0, 0.12), (30.0, 8.0, 0.22), fire_concrete, 0.03)
        for stall_i in range(5):
            sx = fx - 12.0 + stall_i * 6.0
            add_cube("Fire rescue station staff parking divider", (sx, fy - 13.0, 0.24), (0.06, 5.0, 0.035), fire_yellow)
            add_cube("Fire rescue station parking wheel stop", (sx, fy - 11.0, 0.28), (1.5, 0.18, 0.16), fire_metal, 0.012)
        add_cube("Fire rescue station hose rack frame", (fx - 12.0, fy + 0.5, 1.5), (2.4, 0.22, 3.0), fire_metal, 0.02)
        for hose_i in range(4):
            add_cylinder("Fire rescue station coiled hose prop", (fx - 12.0, fy + 0.3, 0.75 + hose_i * 0.48), 0.38, 0.12, fire_red)
        add_cube("Fire rescue station hydrant base", (fx + 16.0, fy - 7.0, 0.32), (0.8, 0.8, 0.64), fire_concrete, 0.025)
        add_cylinder("Fire rescue station hydrant body", (fx + 16.0, fy - 7.0, 1.05), 0.22, 1.1, fire_red)
        add_cylinder("Fire rescue station hydrant cap", (fx + 16.0, fy - 7.0, 1.65), 0.28, 0.18, fire_yellow)
        # Entrance sign, flagpole, exterior lighting, and planted perimeter.
        add_cube("Fire rescue station roadside sign", (fx + 16.0, fy - 12.0, 2.2), (3.0, 0.2, 2.2), fire_red, 0.03)
        add_cylinder("Fire rescue station flagpole", (fx - 16.0, fy - 7.0, 4.0), 0.07, 8.0, fire_metal)
        add_cube("Fire rescue station flag", (fx - 14.8, fy - 7.0, 6.6), (2.4, 0.08, 1.2), fire_red, 0.015)
        for light_x in (fx - 15.0, fx + 15.0):
            add_cube("Fire rescue station light base", (light_x, fy - 5.0, 0.3), (0.6, 0.6, 0.6), fire_concrete, 0.02)
            add_cylinder("Fire rescue station light pole", (light_x, fy - 5.0, 4.2), 0.07, 7.8, fire_metal)
            add_cube("Fire rescue station light head", (light_x, fy - 5.0, 8.2), (0.85, 0.35, 0.22), fire_yellow, 0.02)
        for planter_x in (fx - 16.0, fx + 17.0):
            add_cube("Fire rescue station landscape planter", (planter_x, fy + 13.0, 0.3), (2.2, 1.0, 0.55), fire_concrete, 0.025)
            add_cylinder("Fire rescue station shrub", (planter_x, fy + 13.0, 0.82), 0.32, 0.72, fire_green)
    if "public-transit-terminal" in selected:
        # Static editable transit interchange blockout; no live routes, vehicles, ticketing, or passenger simulation.
        transit_concrete = material("Transit terminal concrete", (0.48, 0.5, 0.51), roughness=0.88)
        transit_roof = material("Transit terminal canopy roof", (0.12, 0.16, 0.2), metallic=0.22, roughness=0.54)
        transit_steel = material("Transit terminal structural steel", (0.22, 0.27, 0.3), metallic=0.78, roughness=0.34)
        transit_glass = material("Transit terminal glass", (0.08, 0.23, 0.31), metallic=0.08, roughness=0.2)
        transit_wall = material("Transit terminal warm wall", (0.77, 0.76, 0.69), roughness=0.86)
        transit_blue = material("Transit terminal wayfinding blue", (0.025, 0.19, 0.38), metallic=0.12, roughness=0.48)
        transit_yellow = material("Transit terminal safety yellow", (0.94, 0.64, 0.08), roughness=0.58)
        transit_green = material("Transit terminal planting", (0.12, 0.3, 0.14), roughness=0.94)
        tx, ty = -width * spacing / 2 - 14.0, -depth * spacing / 2 - 6.0
        # Passenger concourse and glazed frontage.
        add_cube("Transit terminal forecourt slab", (tx, ty, 0.08), (32.0, 25.0, 0.16), transit_concrete, 0.04)
        add_cube("Transit terminal concourse building", (tx - 8.0, ty + 5.0, 2.25), (13.0, 8.0, 4.5), transit_wall, 0.045)
        add_cube("Transit terminal concourse roof", (tx - 8.0, ty + 5.0, 4.62), (13.6, 8.6, 0.28), transit_roof, 0.04)
        add_cube("Transit terminal glazed entrance", (tx - 8.0, ty + 0.94, 2.3), (9.5, 0.08, 2.75), transit_glass, 0.018)
        add_cube("Transit terminal ticket counter", (tx - 8.0, ty + 2.3, 1.15), (5.0, 0.85, 1.05), transit_steel, 0.035)
        add_cube("Transit terminal waiting room bench", (tx - 8.0, ty + 7.0, 0.72), (4.0, 0.62, 0.18), transit_steel, 0.025)
        # Long platform canopy with repeated supports and illuminated fascia.
        add_cube("Transit terminal platform canopy", (tx + 7.0, ty + 5.0, 5.0), (18.0, 18.0, 0.28), transit_roof, 0.04)
        for px in (tx - 1.5, tx + 7.0, tx + 15.5):
            for py in (ty - 3.0, ty + 13.0):
                add_cube("Transit terminal canopy column", (px, py, 2.5), (0.24, 0.24, 5.0), transit_steel, 0.02)
        add_cube("Transit terminal canopy fascia", (tx + 7.0, ty - 4.0, 4.65), (18.0, 0.18, 0.7), transit_blue, 0.025)
        # Three marked bus bays, islands, wheel stops, and fixed boarding shelters.
        for bay_i in range(3):
            by = ty - 1.0 + bay_i * 5.6
            add_cube("Transit terminal bus bay pavement", (tx + 7.0, by, 0.17), (18.0, 4.8, 0.18), transit_concrete, 0.025)
            add_cube("Transit terminal bus bay edge line", (tx + 7.0, by - 2.2, 0.28), (18.0, 0.08, 0.035), transit_yellow)
            add_cube("Transit terminal bay number sign", (tx - 1.3, by, 3.2), (0.12, 1.1, 0.8), transit_blue, 0.018)
            add_cube("Transit terminal boarding island", (tx + 17.0, by, 0.26), (1.3, 4.3, 0.42), transit_concrete, 0.035)
            add_cube("Transit terminal tactile platform strip", (tx + 16.25, by, 0.49), (0.16, 4.0, 0.035), transit_yellow, 0.01)
            add_cube("Transit terminal shelter roof", (tx + 4.0, by, 3.0), (5.5, 2.6, 0.16), transit_roof, 0.025)
            for sx in (tx + 1.4, tx + 6.6):
                add_cube("Transit terminal shelter support", (sx, by, 1.5), (0.12, 0.12, 3.0), transit_steel, 0.012)
            add_cube("Transit terminal shelter glass panel", (tx + 4.0, by + 1.2, 1.55), (4.8, 0.06, 2.2), transit_glass, 0.015)
            add_cube("Transit terminal platform bench", (tx + 4.0, by - 0.7, 0.72), (3.3, 0.55, 0.16), transit_steel, 0.02)
        # Passenger information, ticket vending, map display, and pedestrian amenities.
        add_cube("Transit terminal information kiosk", (tx - 1.0, ty + 1.0, 1.55), (1.1, 0.75, 3.1), transit_blue, 0.03)
        add_cube("Transit terminal route information screen", (tx - 1.0, ty + 0.59, 2.0), (0.72, 0.05, 0.82), transit_glass, 0.012)
        for machine_x in (tx - 4.0, tx - 2.3):
            add_cube("Transit terminal ticket vending machine", (machine_x, ty + 0.3, 1.25), (0.72, 0.62, 2.5), transit_steel, 0.025)
            add_cube("Transit terminal vending display", (machine_x, ty - 0.03, 1.7), (0.46, 0.035, 0.62), transit_glass, 0.01)
        for sign_x in (tx + 0.0, tx + 7.0, tx + 14.0):
            add_cube("Transit terminal overhead wayfinding sign", (sign_x, ty + 11.0, 4.0), (2.8, 0.16, 0.9), transit_blue, 0.025)
        # Taxi / rideshare pull-in, bicycle racks, lighting, and planted edges.
        add_cube("Transit terminal taxi pickup curb", (tx - 8.0, ty - 10.0, 0.18), (13.0, 3.0, 0.22), transit_concrete, 0.025)
        add_cube("Transit terminal taxi zone marking", (tx - 8.0, ty - 11.45, 0.31), (12.0, 0.08, 0.035), transit_yellow)
        for rack_i in range(5):
            rack_x = tx - 13.0 + rack_i * 1.1
            add_cylinder("Transit terminal bicycle rack post", (rack_x, ty + 12.8, 0.72), 0.045, 1.1, transit_steel)
        for light_x in (tx - 14.0, tx + 15.0):
            add_cube("Transit terminal light base", (light_x, ty - 4.0, 0.28), (0.65, 0.65, 0.56), transit_concrete, 0.02)
            add_cylinder("Transit terminal light pole", (light_x, ty - 4.0, 4.0), 0.075, 7.4, transit_steel)
            add_cube("Transit terminal light head", (light_x, ty - 4.0, 7.85), (0.9, 0.35, 0.2), transit_yellow, 0.02)
        for planter_x in (tx - 14.0, tx - 1.0, tx + 15.0):
            add_cube("Transit terminal planter", (planter_x, ty + 11.0, 0.3), (2.0, 1.0, 0.5), transit_concrete, 0.025)
            add_cylinder("Transit terminal shrub", (planter_x, ty + 11.0, 0.78), 0.32, 0.72, transit_green)
    if "multistorey-parking-garage" in selected:
        # Static editable multi-level parking structure; no vehicle routing, ticketing, or lift simulation.
        garage_concrete = material("Parking garage reinforced concrete", (0.48, 0.5, 0.5), roughness=0.88)
        garage_dark = material("Parking garage dark structural steel", (0.07, 0.09, 0.11), metallic=0.62, roughness=0.48)
        garage_mark = material("Parking garage bay marking yellow", (0.92, 0.64, 0.08), roughness=0.62)
        garage_glass = material("Parking garage stair glazing", (0.09, 0.22, 0.3), metallic=0.06, roughness=0.22)
        garage_wall = material("Parking garage core wall", (0.68, 0.69, 0.67), roughness=0.86)
        garage_red = material("Parking garage safety red", (0.65, 0.045, 0.03), roughness=0.52)
        gx, gy = -width * spacing / 2 - 14.0, -depth * spacing / 2 - 6.0
        levels = 4
        level_height = 3.4
        slab_w, slab_d = 27.0, 19.0
        # Four open-deck levels with repeated columns, perimeter rails, and stall markings.
        for level in range(levels):
            z = 0.22 + level * level_height
            add_cube("Parking garage level deck", (gx, gy, z), (slab_w, slab_d, 0.38), garage_concrete, 0.035)
            for cx in (-12.0, -4.0, 4.0, 12.0):
                for cy in (-8.0, 0.0, 8.0):
                    add_cube("Parking garage structural column", (gx + cx, gy + cy, z + level_height / 2), (0.42, 0.42, level_height), garage_concrete, 0.025)
            for edge_y in (-9.35, 9.35):
                add_cube("Parking garage perimeter safety rail", (gx, gy + edge_y, z + 0.75), (slab_w, 0.12, 1.5), garage_dark, 0.02)
            for edge_x in (-13.35, 13.35):
                add_cube("Parking garage end safety rail", (gx + edge_x, gy, z + 0.75), (0.12, slab_d, 1.5), garage_dark, 0.02)
            for row_i in range(2):
                row_y = gy - 4.0 + row_i * 8.0
                for bay_i in range(10):
                    bay_x = gx - 11.0 + bay_i * 2.45
                    add_cube("Parking garage stall divider", (bay_x, row_y, z + 0.22), (0.045, 6.0, 0.025), garage_mark)
                    add_cube("Parking garage wheel stop", (bay_x, row_y + 2.5, z + 0.34), (1.35, 0.16, 0.14), garage_dark, 0.012)
        # Two broad sloped ramp runs connect the decks as fixed editable geometry.
        for level in range(levels - 1):
            ramp_z = 0.55 + level * level_height
            ramp_angle = math.atan(level_height / 17.0)
            ramp_deck = add_cube("Parking garage connecting ramp", (gx + 10.0, gy, ramp_z + level_height / 2), (4.6, 17.0, 0.28), garage_concrete, 0.025)
            ramp_deck.rotation_euler[0] = ramp_angle
            ramp_side = add_cube("Parking garage ramp side barrier", (gx + 7.65, gy, ramp_z + level_height / 2 + 0.5), (0.18, 17.0, 1.0), garage_dark, 0.02)
            ramp_side.rotation_euler[0] = ramp_angle
            ramp_outer = add_cube("Parking garage ramp outer barrier", (gx + 12.35, gy, ramp_z + level_height / 2 + 0.5), (0.18, 17.0, 1.0), garage_dark, 0.02)
            ramp_outer.rotation_euler[0] = ramp_angle
        # Elevator/stair core, pedestrian access lobby, and rooftop plant screen.
        add_cube("Parking garage elevator core", (gx - 10.0, gy, 6.4), (5.0, 5.0, 13.0), garage_wall, 0.04)
        for level in range(levels):
            z = 1.1 + level * level_height
            add_cube("Parking garage elevator landing door", (gx - 7.43, gy, z), (0.08, 1.5, 2.2), garage_dark, 0.02)
            add_cube("Parking garage level marker panel", (gx - 7.32, gy - 1.55, z + 1.25), (0.08, 0.75, 0.55), garage_mark, 0.012)
        add_cube("Parking garage stair tower", (gx - 10.0, gy + 7.0, 6.4), (4.5, 4.0, 13.0), garage_dark, 0.035)
        for level in range(levels):
            add_cube("Parking garage stair glazing panel", (gx - 7.68, gy + 7.0, 1.6 + level * level_height), (0.06, 2.5, 1.7), garage_glass, 0.015)
        add_cube("Parking garage entry ticket kiosk", (gx + 2.0, gy - 11.5, 1.15), (1.0, 0.8, 2.3), garage_dark, 0.025)
        add_cube("Parking garage entry barrier arm", (gx + 5.0, gy - 11.5, 1.55), (5.5, 0.12, 0.14), garage_red, 0.015)
        add_cube("Parking garage exit kiosk", (gx - 3.0, gy - 11.5, 1.15), (1.0, 0.8, 2.3), garage_dark, 0.025)
        add_cube("Parking garage exit barrier arm", (gx - 6.0, gy - 11.5, 1.55), (5.5, 0.12, 0.14), garage_red, 0.015)
        # Rooftop utility screen and entrance forecourt.
        add_cube("Parking garage rooftop plant screen", (gx, gy + 8.0, 14.2), (9.0, 2.0, 1.8), garage_dark, 0.03)
        add_cube("Parking garage entrance forecourt", (gx, gy - 12.5, 0.12), (24.0, 4.0, 0.2), garage_concrete, 0.025)
        for post_x in (gx - 11.0, gx + 11.0):
            add_cube("Parking garage entry clearance post", (post_x, gy - 11.0, 1.4), (0.18, 0.18, 2.8), garage_mark, 0.015)
    if "vehicle-impound-yard" in selected:
        # Static editable vehicle impound lot; no towing, evidence, police, or vehicle-release simulation.
        yard_ground = material("Impound yard asphalt", (0.19, 0.21, 0.22), roughness=0.94)
        yard_concrete = material("Impound yard concrete", (0.43, 0.45, 0.45), roughness=0.9)
        yard_fence = material("Impound yard galvanized fence", (0.42, 0.48, 0.5), metallic=0.82, roughness=0.38)
        yard_trim = material("Impound yard dark trim", (0.055, 0.07, 0.085), metallic=0.28, roughness=0.5)
        yard_wall = material("Impound office pale block", (0.68, 0.69, 0.65), roughness=0.86)
        yard_glass = material("Impound office blue glass", (0.07, 0.2, 0.29), metallic=0.08, roughness=0.2)
        yard_safety = material("Impound yard safety yellow", (0.92, 0.55, 0.055), metallic=0.1, roughness=0.5)
        yard_red = material("Impound yard warning red", (0.65, 0.055, 0.035), roughness=0.52)
        yard_green = material("Impound yard landscaping", (0.11, 0.26, 0.12), roughness=0.95)
        ix, iy = -width * spacing / 2 - 15.0, -depth * spacing / 2 - 6.0
        add_cube("Vehicle impound yard asphalt lot", (ix, iy, 0.07), (32.0, 28.0, 0.14), yard_ground, 0.035)
        # Secure perimeter with a vehicle gate opening along the road-facing edge.
        fence_h = 2.8
        for fx in (ix - 15.0, ix + 15.0):
            add_cube("Vehicle impound perimeter fence side", (fx, iy, fence_h / 2), (0.12, 28.0, fence_h), yard_fence)
        for fy in (iy + 13.0, iy - 13.0):
            add_cube("Vehicle impound perimeter fence rear", (ix, fy, fence_h / 2), (30.0, 0.12, fence_h), yard_fence)
        for gate_x in (ix - 3.9, ix + 3.9):
            add_cube("Vehicle impound sliding gate leaf", (gate_x, iy - 13.0, 1.35), (7.5, 0.12, 2.7), yard_fence, 0.015)
        for post_x in (ix - 8.0, ix + 8.0):
            add_cube("Vehicle impound gate post", (post_x, iy - 13.0, 1.8), (0.42, 0.42, 3.6), yard_trim, 0.035)
        # Small gatehouse with service window and a protected vehicle inspection counter.
        add_cube("Vehicle impound gatehouse", (ix - 10.0, iy - 8.2, 1.65), (5.0, 4.0, 3.3), yard_wall, 0.04)
        add_cube("Vehicle impound gatehouse roof", (ix - 10.0, iy - 8.2, 3.4), (5.4, 4.4, 0.25), yard_trim, 0.03)
        add_cube("Vehicle impound gatehouse window", (ix - 10.0, iy - 6.16, 2.0), (2.4, 0.06, 0.9), yard_glass, 0.015)
        add_cube("Vehicle impound gatehouse counter", (ix - 10.0, iy - 5.65, 1.15), (3.2, 0.65, 0.9), yard_trim, 0.025)
        add_cube("Vehicle impound visitor intercom pedestal", (ix - 5.5, iy - 9.0, 0.9), (0.45, 0.4, 1.8), yard_safety, 0.025)
        # Numbered storage rows with dividers and wheel stops, left open for later vehicle placement.
        for row_i in range(3):
            row_y = iy + 7.0 - row_i * 7.0
            for bay_i in range(6):
                bay_x = ix - 11.5 + bay_i * 4.6
                add_cube("Vehicle impound bay divider", (bay_x, row_y, 0.16), (0.055, 5.7, 0.03), yard_safety)
                add_cube("Vehicle impound wheel stop", (bay_x, row_y - 2.1, 0.23), (1.65, 0.2, 0.18), yard_concrete, 0.015)
                add_cube("Vehicle impound bay number marker", (bay_x + 0.18, row_y + 2.5, 0.34), (0.55, 0.35, 0.08), yard_safety, 0.012)
        # Separate inspection lane and covered photo/documentation pad.
        add_cube("Vehicle impound inspection lane", (ix + 12.0, iy, 0.16), (5.2, 22.0, 0.18), yard_concrete, 0.025)
        add_cube("Vehicle impound inspection canopy", (ix + 12.0, iy + 1.0, 4.4), (6.5, 8.0, 0.25), yard_trim, 0.035)
        for px in (ix + 9.0, ix + 15.0):
            for py in (iy - 2.5, iy + 4.5):
                add_cube("Vehicle impound inspection canopy post", (px, py, 2.2), (0.18, 0.18, 4.4), yard_fence, 0.015)
        add_cube("Vehicle impound inspection backdrop", (ix + 12.0, iy + 5.0, 1.8), (5.5, 0.14, 3.6), yard_wall, 0.025)
        # Tow-truck unloading apron, barriers, lighting poles, and utility props.
        add_cube("Vehicle impound tow unloading apron", (ix, iy - 17.0, 0.12), (18.0, 4.0, 0.22), yard_concrete, 0.025)
        for bollard_i in range(8):
            bx = ix - 8.0 + bollard_i * 2.3
            add_cylinder("Vehicle impound tow apron bollard", (bx, iy - 14.5, 0.62), 0.14, 1.2, yard_safety)
        for light_x in (ix - 14.0, ix + 14.0):
            add_cube("Vehicle impound light pole base", (light_x, iy + 10.0, 0.35), (0.8, 0.8, 0.7), yard_concrete, 0.025)
            add_cylinder("Vehicle impound light pole", (light_x, iy + 10.0, 5.0), 0.09, 9.0, yard_fence)
            add_cube("Vehicle impound floodlight head", (light_x, iy + 10.0, 9.4), (1.2, 0.42, 0.3), yard_safety, 0.025)
        add_cube("Vehicle impound warning sign panel", (ix + 15.1, iy - 8.0, 2.1), (0.14, 2.0, 1.25), yard_red, 0.02)
        for planter_x in (ix - 14.0, ix + 14.0):
            add_cube("Vehicle impound perimeter planter", (planter_x, iy - 3.0, 0.28), (1.5, 0.9, 0.42), yard_concrete, 0.025)
            add_cylinder("Vehicle impound shrub", (planter_x, iy - 3.0, 0.76), 0.34, 0.65, yard_green)
    if "vehicle-rental-depot" in selected:
        # Static editable rental depot layout; no fleet, reservation, payment, or key-control simulation.
        rental_wall = material("Rental depot office warm white", (0.78, 0.77, 0.7), roughness=0.84)
        rental_trim = material("Rental depot charcoal trim", (0.065, 0.08, 0.1), metallic=0.24, roughness=0.46)
        rental_roof = material("Rental depot roof", (0.16, 0.19, 0.22), metallic=0.14, roughness=0.62)
        rental_glass = material("Rental depot blue glass", (0.08, 0.24, 0.34), metallic=0.08, roughness=0.2)
        rental_concrete = material("Rental depot forecourt", (0.36, 0.38, 0.39), roughness=0.93)
        rental_yellow = material("Rental depot safety yellow", (0.9, 0.55, 0.06), metallic=0.12, roughness=0.48)
        rental_metal = material("Rental depot brushed metal", (0.42, 0.47, 0.5), metallic=0.78, roughness=0.32)
        rental_green = material("Rental depot landscaping", (0.12, 0.28, 0.13), roughness=0.94)
        rx, ry = -width * spacing / 2 - 13.0, -depth * spacing / 2 - 5.0
        add_cube("Rental depot forecourt slab", (rx, ry, 0.08), (30.0, 25.0, 0.16), rental_concrete, 0.04)
        # Customer service office with a clear storefront and covered entrance.
        add_cube("Rental depot customer office", (rx, ry + 6.0, 2.15), (15.0, 7.0, 4.2), rental_wall, 0.045)
        add_cube("Rental depot office roof", (rx, ry + 6.0, 4.35), (15.6, 7.6, 0.3), rental_roof, 0.04)
        add_cube("Rental depot storefront glazing", (rx, ry + 2.43, 2.25), (10.8, 0.08, 2.65), rental_glass, 0.018)
        add_cube("Rental depot customer entry", (rx - 5.3, ry + 2.35, 1.45), (1.25, 0.12, 2.7), rental_trim, 0.025)
        add_cube("Rental depot reception counter", (rx + 1.0, ry + 3.35, 1.05), (5.4, 0.9, 1.0), rental_trim, 0.035)
        add_cube("Rental depot counter top", (rx + 1.0, ry + 3.35, 1.58), (5.6, 1.0, 0.12), rental_metal, 0.02)
        add_cube("Rental depot entrance canopy", (rx - 5.0, ry + 1.0, 3.45), (5.4, 3.2, 0.22), rental_yellow, 0.035)
        for post_x in (rx - 7.2, rx - 2.8):
            add_cube("Rental depot canopy support", (post_x, ry + 1.0, 1.7), (0.16, 0.16, 3.4), rental_metal, 0.015)
        # Covered vehicle inspection and customer handover bays.
        add_cube("Rental depot inspection canopy roof", (rx + 10.0, ry + 4.0, 5.0), (10.5, 11.0, 0.28), rental_roof, 0.04)
        for post_x in (rx + 5.2, rx + 14.8):
            for post_y in (ry - 1.0, ry + 9.0):
                add_cube("Rental depot inspection canopy column", (post_x, post_y, 2.5), (0.22, 0.22, 5.0), rental_metal, 0.02)
        for bay_i in range(3):
            by = ry + 0.5 + bay_i * 3.4
            add_cube("Rental depot inspection bay divider", (rx + 10.0, by, 0.18), (8.4, 0.06, 0.035), rental_yellow)
            add_cube("Rental depot vehicle wheel stop", (rx + 10.0, by + 1.1, 0.24), (1.7, 0.2, 0.16), rental_metal, 0.015)
            add_cube("Rental depot bay number panel", (rx + 4.9, by, 3.2), (0.12, 0.9, 0.65), rental_yellow, 0.015)
        # Return lane, check-in kiosk, bollards, and a dedicated key-return box.
        add_cube("Rental depot return lane island", (rx + 3.0, ry - 5.0, 0.22), (17.0, 2.0, 0.28), rental_yellow, 0.035)
        add_cube("Rental depot return kiosk", (rx - 2.8, ry - 5.0, 1.4), (1.8, 1.6, 2.8), rental_wall, 0.035)
        add_cube("Rental depot return kiosk window", (rx - 2.8, ry - 4.18, 1.85), (1.0, 0.06, 0.75), rental_glass, 0.015)
        add_cube("Rental depot key drop safe", (rx - 5.2, ry - 5.0, 1.25), (0.65, 0.5, 1.2), rental_metal, 0.025)
        add_cube("Rental depot key return slot", (rx - 5.2, ry - 5.27, 1.62), (0.3, 0.025, 0.08), rental_trim, 0.008)
        for bollard_i in range(6):
            bx = rx + 5.5 + bollard_i * 1.2
            add_cylinder("Rental depot return lane bollard", (bx, ry - 5.0, 0.62), 0.13, 1.2, rental_yellow)
        # Fleet staging and customer pickup parking, marked as empty display bays.
        for row_i in range(2):
            for bay_i in range(5):
                px = rx - 9.0 + bay_i * 3.5
                py = ry - 9.0 - row_i * 4.6
                add_cube("Rental depot fleet parking divider", (px, py, 0.17), (0.055, 3.8, 0.025), rental_wall)
                add_cube("Rental depot fleet wheel stop", (px, py + 1.35, 0.22), (1.5, 0.18, 0.16), rental_metal, 0.015)
        # Pylon identity sign, safety rails, lighting bases, and landscaping.
        add_cube("Rental depot roadside pylon sign base", (rx + 14.0, ry - 8.0, 0.75), (2.0, 1.2, 1.5), rental_trim, 0.035)
        add_cube("Rental depot roadside pylon sign face", (rx + 14.0, ry - 8.0, 3.2), (2.5, 0.22, 3.5), rental_yellow, 0.045)
        add_cube("Rental depot sign inset panel", (rx + 14.0, ry - 8.14, 3.2), (2.1, 0.06, 2.5), rental_trim, 0.025)
        for rail_i in range(4):
            add_cube("Rental depot pedestrian safety rail", (rx + 7.0 + rail_i * 1.1, ry - 2.2, 0.72), (0.07, 0.07, 1.4), rental_metal, 0.012)
        for planter_x in (rx - 10.0, rx, rx + 14.0):
            add_cube("Rental depot landscape planter", (planter_x, ry + 10.5, 0.35), (2.4, 1.1, 0.55), rental_concrete, 0.035)
            for shrub_i in range(3):
                add_cylinder("Rental depot landscape shrub", (planter_x + (shrub_i - 1) * 0.62, ry + 10.5, 0.82), 0.32, 0.7, rental_green)
    if "urban-apartment-complex" in selected:
        # Static editable multi-unit housing blockout; no tenancy, access, or resident simulation.
        apt_wall = material("Apartment exterior warm concrete", (0.68, 0.66, 0.61), roughness=0.86)
        apt_trim = material("Apartment charcoal trim", (0.075, 0.09, 0.11), metallic=0.18, roughness=0.52)
        apt_roof = material("Apartment roof membrane", (0.17, 0.19, 0.2), roughness=0.82)
        apt_glass = material("Apartment blue glazing", (0.08, 0.22, 0.3), metallic=0.06, roughness=0.22)
        apt_concrete = material("Apartment site concrete", (0.38, 0.4, 0.4), roughness=0.92)
        apt_metal = material("Apartment balcony steel", (0.36, 0.42, 0.45), metallic=0.76, roughness=0.34)
        apt_green = material("Apartment landscape green", (0.12, 0.3, 0.14), roughness=0.95)
        apt_accent = material("Apartment entry accent", (0.66, 0.28, 0.09), metallic=0.12, roughness=0.48)
        ax, ay = -width * spacing / 2 - 14.0, -depth * spacing / 2 - 4.0
        add_cube("Apartment complex site slab", (ax, ay, 0.08), (29.0, 23.0, 0.16), apt_concrete, 0.04)
        # Three-storey walk-up with repeated unit bays, balconies, and a flat roof.
        add_cube("Apartment main building shell", (ax, ay + 2.0, 5.0), (22.0, 9.0, 9.8), apt_wall, 0.045)
        add_cube("Apartment flat roof", (ax, ay + 2.0, 10.0), (22.6, 9.6, 0.35), apt_roof, 0.045)
        add_cube("Apartment front facade band", (ax, ay - 2.58, 9.35), (22.0, 0.18, 0.28), apt_trim)
        add_cube("Apartment ground floor base trim", (ax, ay - 2.62, 0.55), (22.0, 0.16, 0.35), apt_trim)
        # Twelve unit fronts: doors, glazing, balcony slabs, and safety rails.
        for floor_i in range(3):
            z = 1.75 + floor_i * 3.05
            for unit_i in range(4):
                ux = ax - 8.25 + unit_i * 5.5
                add_cube("Apartment unit entrance door", (ux - 1.05, ay - 2.64, z), (1.05, 0.12, 2.25), apt_trim, 0.025)
                add_cube("Apartment unit window", (ux + 0.95, ay - 2.66, z + 0.18), (1.65, 0.08, 1.55), apt_glass, 0.018)
                add_cube("Apartment balcony slab", (ux + 0.05, ay - 3.35, z - 0.8), (4.25, 1.45, 0.16), apt_concrete, 0.025)
                add_cube("Apartment balcony front rail", (ux + 0.05, ay - 4.03, z - 0.15), (4.25, 0.07, 1.05), apt_metal, 0.02)
                for rail_x in (-1.9, 1.9):
                    add_cube("Apartment balcony side rail", (ux + 0.05 + rail_x, ay - 3.35, z - 0.15), (0.07, 1.35, 1.05), apt_metal, 0.015)
        # Shared stair tower and entrance lobby are visually distinct from unit bays.
        add_cube("Apartment stair tower", (ax + 10.9, ay + 2.0, 5.0), (1.5, 9.2, 9.8), apt_trim, 0.035)
        for floor_i in range(3):
            add_cube("Apartment stair tower landing window", (ax + 10.14, ay - 1.1, 1.9 + floor_i * 3.05), (0.06, 1.6, 1.4), apt_glass, 0.015)
        add_cube("Apartment lobby canopy", (ax - 5.0, ay - 4.1, 3.0), (5.8, 2.2, 0.22), apt_accent, 0.035)
        add_cube("Apartment lobby glazing", (ax - 5.0, ay - 2.68, 1.65), (4.8, 0.08, 2.5), apt_glass, 0.015)
        add_cube("Apartment lobby entry door", (ax - 5.0, ay - 2.76, 1.35), (1.05, 0.1, 2.3), apt_trim, 0.02)
        # Mail cluster, refuse/recycling enclosure, parking, bike stands, and a small play area.
        for box_i in range(8):
            bx = ax - 7.0 + box_i * 0.72
            add_cube("Apartment mail compartment", (bx, ay - 5.2, 1.35), (0.62, 0.32, 1.15), apt_metal, 0.025)
            add_cube("Apartment mail slot", (bx, ay - 5.39, 1.55), (0.34, 0.025, 0.08), apt_trim, 0.008)
        add_cube("Apartment refuse enclosure", (ax + 13.0, ay + 7.0, 1.15), (4.0, 3.2, 2.2), apt_trim, 0.04)
        for bin_i in range(3):
            add_cube("Apartment waste or recycling bin", (ax + 11.8 + bin_i * 1.15, ay + 5.8, 0.7), (0.82, 0.9, 1.3), apt_green if bin_i else apt_accent, 0.035)
        for bay_i in range(8):
            bx = ax - 10.5 + bay_i * 3.0
            add_cube("Apartment parking bay divider", (bx, ay - 9.0, 0.17), (0.055, 5.0, 0.025), apt_wall)
            add_cube("Apartment parking wheel stop", (bx, ay - 6.8, 0.22), (1.5, 0.18, 0.16), apt_metal, 0.015)
        for rack_i in range(3):
            rx = ax + 5.0 + rack_i * 1.0
            add_cylinder("Apartment bicycle rack hoop", (rx, ay - 5.7, 0.65), 0.42, 0.07, apt_metal, (math.pi / 2, 0, 0))
        add_cube("Apartment playground safety pad", (ax - 11.0, ay + 7.0, 0.18), (5.5, 5.0, 0.2), apt_accent, 0.035)
        add_cube("Apartment playground slide platform", (ax - 11.0, ay + 7.0, 1.35), (1.2, 1.2, 2.4), apt_metal, 0.035)
        add_cube("Apartment playground slide", (ax - 10.2, ay + 6.1, 0.85), (0.7, 2.6, 0.12), apt_accent, 0.025)
        for planter_x in (ax - 10.0, ax, ax + 10.0):
            add_cube("Apartment landscape planter", (planter_x, ay - 1.0, 0.32), (2.2, 0.9, 0.48), apt_concrete, 0.035)
            for shrub_i in range(3):
                add_cylinder("Apartment landscape shrub", (planter_x + (shrub_i - 1) * 0.55, ay - 1.0, 0.78), 0.34, 0.72, apt_green)
    if "roadside-motel" in selected:
        # Static editable roadside motel blockout; no guest, booking, or room-interaction systems.
        motel_wall = material("Motel exterior stucco", (0.72, 0.68, 0.58), roughness=0.82)
        motel_trim = material("Motel dark trim", (0.075, 0.09, 0.11), metallic=0.22, roughness=0.48)
        motel_roof = material("Motel roof", (0.19, 0.22, 0.24), metallic=0.12, roughness=0.68)
        motel_red = material("Motel sign red", (0.72, 0.045, 0.035), metallic=0.08, roughness=0.4)
        motel_glass = material("Motel window glass", (0.10, 0.24, 0.31), metallic=0.04, roughness=0.2)
        motel_concrete = material("Motel parking concrete", (0.37, 0.39, 0.39), roughness=0.92)
        motel_metal = material("Motel railing metal", (0.42, 0.46, 0.48), metallic=0.78, roughness=0.32)
        motel_green = material("Motel landscaping", (0.12, 0.29, 0.12), roughness=0.95)
        mx, my = width * spacing / 2 + 12.0, 0.0
        add_cube("Roadside motel parking lot", (mx, my - 7.0, 0.08), (24.0, 16.0, 0.16), motel_concrete, 0.035)
        # Two-storey motor lodge with repeated room bays and exterior balcony access.
        add_cube("Motel ground floor slab", (mx, my + 1.5, 0.18), (20.0, 7.2, 0.36), motel_concrete)
        add_cube("Motel rear wall", (mx, my + 5.0, 3.4), (20.0, 0.24, 6.4), motel_wall)
        add_cube("Motel left end wall", (mx - 10.0, my + 1.5, 3.4), (0.24, 7.0, 6.4), motel_wall)
        add_cube("Motel right end wall", (mx + 10.0, my + 1.5, 3.4), (0.24, 7.0, 6.4), motel_wall)
        add_cube("Motel roof slab", (mx, my + 1.5, 6.7), (20.5, 7.5, 0.32), motel_roof, 0.04)
        add_cube("Motel upper floor fascia", (mx, my - 1.95, 3.55), (20.0, 0.18, 0.24), motel_red)
        # Eight room fronts, with door and window geometry on each floor.
        for floor_i in range(2):
            z = 1.75 + floor_i * 3.15
            for room_i in range(8):
                rx = mx - 8.75 + room_i * 2.5
                add_cube("Motel room entrance door", (rx - 0.48, my - 2.12, z), (0.82, 0.12, 2.25), motel_trim, 0.025)
                add_cube("Motel room window", (rx + 0.48, my - 2.13, z + 0.1), (0.78, 0.08, 1.25), motel_glass, 0.015)
                add_cube("Motel room number plaque", (rx - 0.48, my - 2.22, z + 1.2), (0.34, 0.035, 0.16), motel_red, 0.01)
        # Continuous upper walkway and guard rails, plus access stairs at both ends.
        add_cube("Motel upper balcony", (mx, my - 2.65, 3.35), (20.0, 1.45, 0.18), motel_concrete, 0.025)
        add_cube("Motel balcony front rail", (mx, my - 3.32, 3.9), (20.0, 0.08, 1.05), motel_metal, 0.025)
        for stair_x in (mx - 9.2, mx + 9.2):
            add_cube("Motel exterior stair stringer", (stair_x, my - 1.0, 1.8), (0.18, 3.8, 3.5), motel_metal)
            for step_i in range(9):
                add_cube("Motel exterior stair tread", (stair_x, my - 2.55 + step_i * 0.36, 0.35 + step_i * 0.34), (1.05, 0.42, 0.12), motel_concrete, 0.015)
        # Reception office and recognizable roadside pylon sign.
        add_cube("Motel reception office", (mx - 7.2, my + 8.0, 1.65), (5.2, 3.8, 3.1), motel_wall, 0.035)
        add_cube("Motel reception office window", (mx - 7.2, my + 6.05, 1.95), (2.5, 0.08, 1.25), motel_glass, 0.015)
        add_cube("Motel reception entrance", (mx - 5.4, my + 6.0, 1.15), (0.82, 0.1, 2.2), motel_trim, 0.02)
        add_cube("Motel sign pylon", (mx + 12.8, my - 5.0, 3.1), (0.28, 0.28, 6.0), motel_metal)
        add_cube("Motel roadside sign panel", (mx + 12.8, my - 5.0, 5.0), (3.2, 0.42, 1.8), motel_red, 0.05)
        # Parking bays, bollards, vending and service props.
        for bay_i in range(8):
            bx = mx - 8.75 + bay_i * 2.5
            add_cube("Motel parking bay line", (bx, my - 7.0, 0.17), (0.055, 5.8, 0.025), motel_wall)
            add_cube("Motel parking wheel stop", (bx, my - 4.2, 0.22), (1.7, 0.18, 0.18), motel_metal, 0.02)
        add_cube("Motel vending machine", (mx + 7.0, my - 2.0, 1.15), (0.82, 0.65, 2.0), motel_trim, 0.04)
        add_cube("Motel ice machine", (mx + 8.2, my - 2.0, 0.85), (0.85, 0.7, 1.45), motel_wall, 0.035)
        add_cube("Motel dumpster", (mx + 11.5, my + 7.0, 0.8), (2.0, 1.3, 1.5), motel_trim, 0.05)
        for planter_x in (mx - 8.0, mx, mx + 8.0):
            add_cube("Motel landscape planter", (planter_x, my - 0.8, 0.35), (1.8, 0.8, 0.55), motel_concrete, 0.04)
            for shrub_i in range(3):
                add_cylinder("Motel landscaping shrub", (planter_x + (shrub_i - 1) * 0.45, my - 0.8, 0.82), 0.34, 0.7, motel_green)
    if "urban-car-wash" in selected:
        # Static editable wash-site props only; no water simulation, moving brushes, or vehicle interaction.
        wash_floor = material("Car wash concrete", (0.34, 0.37, 0.38), roughness=0.88)
        wash_wall = material("Car wash wall panels", (0.76, 0.79, 0.78), metallic=0.08, roughness=0.55)
        wash_blue = material("Car wash blue equipment", (0.025, 0.19, 0.34), metallic=0.18, roughness=0.38)
        wash_cyan = material("Car wash cyan accent", (0.03, 0.55, 0.68), metallic=0.12, roughness=0.32)
        wash_dark = material("Car wash rubber and trim", (0.035, 0.045, 0.05), metallic=0.22, roughness=0.52)
        wash_glass = material("Car wash glazing", (0.12, 0.29, 0.34), metallic=0.05, roughness=0.2)
        wash_metal = material("Car wash stainless steel", (0.48, 0.53, 0.55), metallic=0.82, roughness=0.28)
        wx, wy = 0.0, depth * spacing / 2 + 12.0
        add_cube("Car wash forecourt slab", (wx, wy, 0.08), (24.0, 18.0, 0.16), wash_floor, 0.04)
        # Enclosed automatic wash tunnel shell and wide vehicle portal.
        add_cube("Car wash tunnel left wall", (wx - 4.1, wy + 3.2, 2.3), (0.24, 10.0, 4.5), wash_wall, 0.025)
        add_cube("Car wash tunnel right wall", (wx + 4.1, wy + 3.2, 2.3), (0.24, 10.0, 4.5), wash_wall, 0.025)
        add_cube("Car wash tunnel roof", (wx, wy + 3.2, 4.55), (8.4, 10.0, 0.28), wash_blue, 0.04)
        add_cube("Car wash entrance header", (wx, wy - 1.65, 4.0), (8.2, 0.35, 1.0), wash_cyan, 0.035)
        add_cube("Car wash exit header", (wx, wy + 8.05, 4.0), (8.2, 0.35, 1.0), wash_cyan, 0.035)
        for side in (-1, 1):
            add_cube("Car wash tunnel window", (wx + side * 4.24, wy + 3.3, 2.65), (0.06, 4.0, 1.3), wash_glass, 0.01)
        # Fixed arch frames and brush/roller props, intentionally non-moving.
        for arch_y in (wy + 0.1, wy + 2.8, wy + 5.5):
            add_cube("Car wash equipment arch", (wx, arch_y, 2.55), (7.4, 0.16, 4.7), wash_metal, 0.035)
        for brush_y in (wy + 1.5, wy + 4.2, wy + 6.4):
            add_cylinder("Car wash vertical brush prop", (wx - 2.25, brush_y, 2.0), 0.62, 3.5, wash_blue)
            add_cylinder("Car wash vertical brush prop", (wx + 2.25, brush_y, 2.0), 0.62, 3.5, wash_blue)
        add_cylinder("Car wash top roller prop", (wx, wy + 3.0, 3.8), 0.48, 6.8, wash_cyan, (0, math.pi / 2, 0))
        # Vacuum stations and hose props on the customer forecourt.
        for vac_i in range(4):
            vx = wx - 9.0 + (vac_i % 2) * 18.0
            vy = wy - 5.8 + (vac_i // 2) * 3.2
            add_cube("Car wash vacuum pedestal", (vx, vy, 0.95), (0.72, 0.62, 1.6), wash_blue, 0.06)
            add_cube("Car wash vacuum display", (vx, vy - 0.33, 1.25), (0.4, 0.035, 0.24), wash_glass, 0.01)
            add_cylinder("Car wash vacuum hose reel", (vx + 0.48, vy, 1.15), 0.24, 0.16, wash_dark, (0, math.pi / 2, 0))
            add_cube("Car wash vacuum hose", (vx + 0.58, vy - 0.28, 0.68), (0.08, 0.55, 0.08), wash_dark, 0.025)
        # Payment kiosk, queue lane, waiting room and water-reclaim equipment.
        add_cube("Car wash payment kiosk", (wx - 6.2, wy - 1.0, 1.15), (0.9, 0.8, 2.0), wash_blue, 0.06)
        add_cube("Car wash payment screen", (wx - 6.2, wy - 1.42, 1.48), (0.52, 0.04, 0.42), wash_glass, 0.015)
        add_cube("Car wash queue bollard", (wx - 7.8, wy + 1.5, 0.62), (0.18, 0.18, 1.2), wash_cyan, 0.03)
        add_cube("Car wash queue bollard", (wx - 7.8, wy + 4.5, 0.62), (0.18, 0.18, 1.2), wash_cyan, 0.03)
        add_cube("Car wash waiting room", (wx + 8.2, wy + 4.0, 1.7), (4.2, 5.8, 3.2), wash_wall, 0.035)
        add_cube("Car wash waiting room window", (wx + 8.2, wy + 1.05, 1.9), (3.3, 0.08, 1.6), wash_glass, 0.015)
        add_cube("Car wash waiting room door", (wx + 8.2, wy + 1.0, 1.0), (0.9, 0.1, 2.0), wash_dark, 0.02)
        add_cube("Car wash water reclaim tank", (wx + 8.0, wy - 4.0, 1.2), (2.4, 2.4, 2.4), wash_metal, 0.08)
        add_cylinder("Car wash reclaim filter", (wx + 9.4, wy - 4.0, 1.0), 0.38, 1.8, wash_blue)
        add_cube("Car wash service cabinet", (wx + 5.5, wy - 4.0, 1.0), (1.2, 0.9, 1.8), wash_blue, 0.05)
        add_cube("Car wash entrance sign", (wx, wy - 2.0, 5.15), (4.8, 0.18, 0.65), wash_blue, 0.035)
    if "roadside-fuel-station" in selected:
        # Static editable roadside service station; no fuel storage, dispensing, or vehicle interaction is simulated.
        fuel_concrete = material("Fuel station concrete", (0.34, 0.36, 0.36), roughness=0.9)
        fuel_canopy = material("Fuel station canopy", (0.78, 0.79, 0.76), metallic=0.12, roughness=0.42)
        fuel_red = material("Fuel station red accent", (0.68, 0.035, 0.025), metallic=0.08, roughness=0.48)
        fuel_white = material("Fuel pump enamel", (0.88, 0.89, 0.86), metallic=0.16, roughness=0.36)
        fuel_black = material("Fuel station dark trim", (0.045, 0.055, 0.06), metallic=0.34, roughness=0.42)
        fuel_glass = material("Convenience store glass", (0.10, 0.25, 0.31), metallic=0.05, roughness=0.2)
        fuel_metal = material("Fuel station steel", (0.42, 0.46, 0.48), metallic=0.82, roughness=0.3)
        fx, fy = 0.0, depth * spacing / 2 + 13.0
        add_cube("Fuel station forecourt", (fx, fy, 0.08), (19.0, 16.0, 0.16), fuel_concrete)
        # Convenience store with fixed glass frontage and flat roof.
        add_cube("Fuel station convenience store floor", (fx + 5.2, fy + 5.0, 0.2), (8.4, 6.8, 0.4), fuel_concrete)
        add_cube("Fuel station convenience store rear wall", (fx + 5.2, fy + 8.25, 1.9), (8.4, 0.22, 3.4), fuel_white)
        add_cube("Fuel station convenience store left wall", (fx + 1.1, fy + 5.0, 1.9), (0.22, 6.5, 3.4), fuel_white)
        add_cube("Fuel station convenience store right wall", (fx + 9.3, fy + 5.0, 1.9), (0.22, 6.5, 3.4), fuel_white)
        add_cube("Fuel station convenience store roof", (fx + 5.2, fy + 5.0, 3.65), (8.6, 7.0, 0.24), fuel_red)
        for window_i in range(3):
            wx = fx + 2.5 + window_i * 2.65
            add_cube("Fuel station storefront window", (wx, fy + 1.72, 1.95), (2.35, 0.06, 2.65), fuel_glass, 0.01)
            add_cube("Fuel station storefront mullion", (wx + 1.2, fy + 1.68, 1.95), (0.07, 0.1, 2.7), fuel_metal)
        add_cube("Fuel station shop entrance", (fx + 5.2, fy + 1.66, 1.55), (0.95, 0.07, 2.55), fuel_black)
        add_cube("Fuel station shop sign", (fx + 5.2, fy + 8.4, 3.05), (4.6, 0.12, 0.55), fuel_red)
        # Broad canopy and four static pump islands.
        add_cube("Fuel station canopy roof", (fx - 3.1, fy - 1.5, 5.1), (11.8, 10.0, 0.42), fuel_red, 0.06)
        add_cube("Fuel station canopy underside", (fx - 3.1, fy - 1.5, 4.86), (11.5, 9.7, 0.12), fuel_canopy)
        for post_x in (-8.2, 2.0):
            for post_y in (-5.4, 2.4):
                add_cube("Fuel station canopy support", (fx + post_x, fy + post_y, 2.55), (0.24, 0.24, 4.7), fuel_metal, 0.025)
        for pump_i in range(4):
            px = fx - 7.0 + (pump_i % 2) * 4.0
            py = fy - 4.1 + (pump_i // 2) * 5.2
            add_cube("Fuel station pump island", (px, py, 0.25), (2.2, 1.45, 0.34), fuel_concrete, 0.06)
            add_cube("Fuel dispenser pedestal", (px, py, 1.05), (0.9, 0.72, 1.35), fuel_white, 0.08)
            add_cube("Fuel dispenser display", (px, py - 0.38, 1.38), (0.58, 0.035, 0.34), fuel_glass, 0.015)
            add_cube("Fuel dispenser red band", (px, py, 1.72), (0.94, 0.74, 0.12), fuel_red, 0.025)
            add_cube("Fuel dispenser hose", (px + 0.55, py - 0.08, 1.12), (0.08, 0.58, 0.08), fuel_black, 0.025)
            add_cube("Fuel dispenser nozzle", (px + 0.58, py - 0.35, 0.88), (0.12, 0.2, 0.3), fuel_metal, 0.025)
        # Air and water service pedestal plus a freestanding price pylon.
        add_cube("Fuel station air water pedestal", (fx + 7.0, fy - 3.2, 0.95), (1.1, 0.9, 1.6), fuel_white, 0.06)
        add_cube("Fuel station air hose", (fx + 7.6, fy - 3.3, 1.1), (0.08, 0.72, 0.08), fuel_black, 0.025)
        add_cube("Fuel station price sign post", (fx - 9.0, fy + 5.5, 3.0), (0.22, 0.22, 5.8), fuel_metal)
        add_cube("Fuel station price sign panel", (fx - 9.0, fy + 5.5, 5.3), (2.2, 0.32, 1.7), fuel_red, 0.04)
        add_cube("Fuel station parking curb", (fx + 5.2, fy - 0.4, 0.18), (8.2, 0.18, 0.3), fuel_metal)
    if "vehicle-dealership-showroom" in selected:
        # Static editable dealership showroom; display vehicles and customer systems are not simulated.
        show_floor = material("Dealership polished showroom floor", (0.48, 0.51, 0.52), metallic=0.18, roughness=0.28)
        show_wall = material("Dealership showroom wall", (0.82, 0.84, 0.83), roughness=0.72)
        show_dark = material("Dealership charcoal trim", (0.055, 0.065, 0.075), metallic=0.38, roughness=0.38)
        show_red = material("Dealership brand accent", (0.68, 0.045, 0.035), metallic=0.12, roughness=0.45)
        show_glass = material("Dealership storefront glass", (0.12, 0.29, 0.35), metallic=0.08, roughness=0.2)
        show_metal = material("Dealership brushed metal", (0.48, 0.52, 0.54), metallic=0.82, roughness=0.3)
        show_wood = material("Dealership reception timber", (0.25, 0.13, 0.065), roughness=0.52)
        dx, dy = 0.0, -min(depth * spacing * 0.22, 7.0)
        add_cube("Dealership showroom floor", (dx, dy, 0.12), (18.0, 13.0, 0.24), show_floor)
        add_cube("Dealership showroom rear wall", (dx, dy + 6.35, 3.2), (18.0, 0.28, 6.1), show_wall)
        add_cube("Dealership showroom left wall", (dx - 8.85, dy, 3.2), (0.28, 12.7, 6.1), show_wall)
        add_cube("Dealership showroom right wall", (dx + 8.85, dy, 3.2), (0.28, 12.7, 6.1), show_wall)
        add_cube("Dealership showroom roof", (dx, dy, 6.35), (18.0, 13.0, 0.24), show_dark)
        add_cube("Dealership front fascia", (dx, dy - 6.2, 5.8), (18.0, 0.35, 0.8), show_dark)
        add_cube("Dealership fascia accent", (dx, dy - 6.4, 5.65), (17.0, 0.08, 0.12), show_red)
        # Tall glass frontage divided into fixed display panes.
        for pane_i in range(7):
            px = dx - 7.2 + pane_i * 2.4
            add_cube("Dealership storefront glass pane", (px, dy - 6.15, 2.9), (2.25, 0.055, 4.9), show_glass, 0.008)
            add_cube("Dealership storefront mullion", (px + 1.18, dy - 6.2, 2.9), (0.075, 0.12, 5.0), show_metal, 0.008)
        # Four vehicle display pads and abstract static vehicle silhouettes.
        for display_i in range(4):
            vx = dx - 6.0 + display_i * 4.0
            add_cube("Dealership vehicle display plinth", (vx, dy - 0.6, 0.18), (3.35, 4.2, 0.12), show_dark, 0.025)
            add_cube("Dealership display vehicle lower body", (vx, dy - 0.6, 0.95), (2.65, 3.5, 0.72), show_red if display_i == 0 else show_dark, 0.12)
            add_cube("Dealership display vehicle cabin", (vx, dy - 0.55, 1.55), (1.8, 1.8, 0.78), show_glass, 0.12)
            for wheel_x in (-1.05, 1.05):
                for wheel_y in (-1.1, 1.1):
                    add_cylinder("Dealership display vehicle wheel", (vx + wheel_x, dy - 0.6 + wheel_y, 0.62), 0.38, 0.22, show_dark, (math.pi / 2, 0, 0))
        # Reception counter, desk screens and key display wall.
        add_cube("Dealership reception counter base", (dx - 6.2, dy + 4.8, 0.85), (3.6, 0.85, 1.55), show_wood, 0.045)
        add_cube("Dealership reception countertop", (dx - 6.2, dy + 4.8, 1.66), (3.8, 1.0, 0.14), show_metal)
        for screen_i in range(2):
            add_cube("Dealership reception monitor", (dx - 6.9 + screen_i * 1.35, dy + 4.36, 2.05), (0.9, 0.12, 0.58), show_dark, 0.02)
            add_cube("Dealership monitor display", (dx - 6.9 + screen_i * 1.35, dy + 4.28, 2.06), (0.78, 0.025, 0.42), show_glass, 0.008)
        add_cube("Dealership vehicle key display cabinet", (dx + 6.4, dy + 5.9, 1.5), (3.2, 0.28, 2.8), show_dark, 0.025)
        for key_i in range(6):
            add_cube("Dealership key hook", (dx + 5.35 + (key_i % 3) * 1.0, dy + 5.72, 1.0 + (key_i // 3) * 0.85), (0.16, 0.08, 0.12), show_metal)
        # Customer lounge seating and low tables.
        for seat_i in range(3):
            sx = dx + 4.2 + seat_i * 1.3
            add_cube("Dealership lounge sofa seat", (sx, dy + 3.0, 0.58), (1.1, 0.82, 0.35), show_red, 0.06)
            add_cube("Dealership lounge sofa back", (sx, dy + 3.38, 1.0), (1.1, 0.16, 0.62), show_red, 0.05)
        add_cube("Dealership lounge coffee table", (dx + 5.3, dy + 1.65, 0.62), (2.2, 1.0, 0.12), show_wood, 0.025)
        for leg_i in range(4):
            add_cube("Dealership lounge table leg", (dx + 4.45 + (leg_i % 2) * 1.7, dy + 1.3 + (leg_i // 2) * 0.7, 0.3), (0.08, 0.08, 0.6), show_metal)
        # Consultation desks, wall branding panel, and overhead lighting.
        for desk_i in range(2):
            bx = dx - 2.0 + desk_i * 3.2
            add_cube("Dealership consultation desk", (bx, dy + 4.6, 0.85), (2.3, 0.85, 0.14), show_wood)
            add_cube("Dealership consultation desk pedestal", (bx, dy + 4.6, 0.43), (0.18, 0.65, 0.75), show_metal)
            add_cube("Dealership consultation chair", (bx, dy + 3.35, 0.55), (0.72, 0.72, 0.9), show_dark, 0.08)
        add_cube("Dealership wall branding panel", (dx, dy + 6.15, 4.6), (6.0, 0.08, 1.4), show_red)
        for light_i in range(5):
            lx = dx - 7.0 + light_i * 3.5
            add_cube("Dealership ceiling light housing", (lx, dy, 6.15), (2.0, 0.48, 0.1), show_glass, 0.015)
    if "vehicle-service-garage" in selected:
        # Static editable automotive workshop dressing; no powered lifts or vehicle servicing simulation.
        garage_floor = material("Vehicle garage concrete floor", (0.36, 0.38, 0.37), roughness=0.92)
        garage_wall = material("Vehicle garage painted wall", (0.68, 0.69, 0.64), roughness=0.82)
        garage_red = material("Vehicle garage equipment red", (0.62, 0.055, 0.035), metallic=0.18, roughness=0.62)
        garage_steel = material("Vehicle garage steel", (0.23, 0.27, 0.29), metallic=0.78, roughness=0.4)
        garage_blue = material("Vehicle garage tool blue", (0.055, 0.18, 0.42), metallic=0.18, roughness=0.58)
        garage_rubber = material("Vehicle garage rubber", (0.035, 0.04, 0.045), roughness=0.95)
        garage_glass = material("Vehicle garage glass", (0.16, 0.31, 0.36), metallic=0.1, roughness=0.26)
        gx, gy = 0.0, min(depth * spacing * 0.18, 6.0)
        # Three-bay workshop shell and raised fascia.
        add_cube("Vehicle garage floor slab", (gx, gy, 0.12), (15.0, 10.0, 0.24), garage_floor)
        add_cube("Vehicle garage rear wall", (gx, gy + 4.85, 3.2), (15.0, 0.3, 6.2), garage_wall)
        add_cube("Vehicle garage left wall", (gx - 7.35, gy, 3.2), (0.3, 9.8, 6.2), garage_wall)
        add_cube("Vehicle garage right wall", (gx + 7.35, gy, 3.2), (0.3, 9.8, 6.2), garage_wall)
        add_cube("Vehicle garage roof slab", (gx, gy, 6.35), (15.0, 10.0, 0.25), garage_steel)
        add_cube("Vehicle garage front fascia", (gx, gy - 4.8, 5.8), (15.0, 0.3, 0.8), garage_red)
        for bay_i in range(3):
            bx = gx - 4.8 + bay_i * 4.8
            add_cube("Vehicle garage bay header", (bx, gy - 4.58, 5.1), (4.35, 0.12, 0.2), garage_steel)
            add_cube("Vehicle garage bay side post left", (bx - 2.15, gy - 4.55, 2.55), (0.18, 0.18, 5.1), garage_steel)
            add_cube("Vehicle garage bay side post right", (bx + 2.15, gy - 4.55, 2.55), (0.18, 0.18, 5.1), garage_steel)
            # Static two-post service lift columns and arms.
            for lx in (-1.35, 1.35):
                add_cube("Vehicle garage lift column", (bx + lx, gy - 0.7, 1.75), (0.22, 0.28, 3.5), garage_red, 0.025)
                add_cube("Vehicle garage lift foot", (bx + lx, gy - 0.7, 0.16), (0.82, 0.72, 0.18), garage_steel, 0.02)
                add_cube("Vehicle garage lift arm", (bx + lx * 0.55, gy - 0.7, 0.95), (1.25, 0.12, 0.12), garage_red, 0.015)
            add_cube("Vehicle garage tool cabinet", (bx, gy + 3.85, 1.0), (1.8, 0.72, 1.9), garage_blue, 0.04)
            for drawer_i in range(4):
                add_cube("Vehicle garage tool drawer", (bx, gy + 3.45, 0.45 + drawer_i * 0.34), (1.5, 0.045, 0.22), garage_steel, 0.01)
            add_cube("Vehicle garage workbench", (bx, gy + 2.3, 1.0), (2.5, 0.9, 0.16), garage_wall)
        # Tire racks, stacked tyres, oil drums and parts storage.
        for rack_i in range(2):
            rx = gx - 6.0 + rack_i * 12.0
            for shelf_i in range(3):
                add_cube("Vehicle garage tire rack shelf", (rx, gy + 2.2, 0.55 + shelf_i * 0.9), (1.8, 0.72, 0.1), garage_steel)
            for tire_i in range(4):
                add_cylinder("Vehicle garage tire stack", (rx - 0.48 + (tire_i % 2) * 0.72, gy + 2.2, 0.95 + (tire_i // 2) * 0.9), 0.34, 0.22, garage_rubber, (math.pi / 2, 0, 0))
        for drum_i in range(3):
            dx = gx + 5.2
            add_cylinder("Vehicle garage oil drum", (dx, gy + 0.6 + drum_i * 0.9, 0.72), 0.38, 1.4, garage_red)
            add_cylinder("Vehicle garage drum lid", (dx, gy + 0.6 + drum_i * 0.9, 1.44), 0.39, 0.08, garage_steel)
        # Compressor, hose reel, diagnostic cart and parts bins.
        add_cube("Vehicle garage air compressor tank", (gx - 5.8, gy - 1.8, 0.8), (1.7, 0.62, 0.85), garage_steel, 0.12)
        add_cylinder("Vehicle garage compressor motor", (gx - 5.8, gy - 1.8, 1.42), 0.28, 0.65, garage_red)
        add_cylinder("Vehicle garage hose reel", (gx - 5.8, gy + 0.2, 1.65), 0.48, 0.2, garage_red, (math.pi / 2, 0, 0))
        add_cube("Vehicle garage diagnostic cart", (gx + 5.6, gy - 2.2, 0.8), (0.85, 0.62, 1.3), garage_blue, 0.035)
        add_cube("Vehicle garage diagnostic screen", (gx + 5.6, gy - 2.54, 1.42), (0.58, 0.05, 0.38), garage_glass, 0.015)
        for bin_i in range(4):
            add_cube("Vehicle garage parts bin", (gx + 5.4, gy + 2.0, 0.35 + bin_i * 0.42), (0.85, 0.62, 0.34), garage_red, 0.025)
        # Waiting counter, wall clock, safety cabinet and lighting housings.
        add_cube("Vehicle garage service counter", (gx, gy + 4.0, 1.05), (3.2, 0.8, 1.9), garage_blue, 0.035)
        add_cube("Vehicle garage counter top", (gx, gy + 4.0, 2.05), (3.35, 0.9, 0.12), garage_steel)
        add_cylinder("Vehicle garage wall clock", (gx, gy + 4.62, 4.1), 0.38, 0.08, garage_glass, (math.pi / 2, 0, 0))
        add_cube("Vehicle garage safety cabinet", (gx - 6.2, gy + 4.25, 1.3), (0.72, 0.38, 2.2), garage_red)
        for light_i in range(3):
            lx = gx - 4.8 + light_i * 4.8
            add_cube("Vehicle garage ceiling light housing", (lx, gy, 6.15), (2.1, 0.42, 0.12), garage_glass)
    if "urban-construction-site" in selected:
        # Static editable construction-site dressing; no powered machinery or active work simulation.
        site_orange = material("Construction site safety orange", (0.92, 0.24, 0.025), roughness=0.72)
        site_yellow = material("Construction site safety yellow", (0.92, 0.66, 0.045), roughness=0.72)
        site_steel = material("Construction site steel", (0.24, 0.29, 0.32), metallic=0.78, roughness=0.4)
        site_concrete = material("Construction site concrete", (0.48, 0.49, 0.46), roughness=0.9)
        site_wood = material("Construction site timber", (0.36, 0.2, 0.09), roughness=0.86)
        site_blue = material("Construction site office blue", (0.08, 0.22, 0.38), metallic=0.12, roughness=0.62)
        sx, sy = 0.0, -min(depth * spacing * 0.18, 6.0)
        # Modular temporary perimeter fencing and concrete traffic barriers.
        for fence_i in range(11):
            x = sx - 7.5 + fence_i * 1.5
            add_cube("Construction site fence upright", (x, sy - 5.2, 1.15), (0.075, 0.075, 2.3), site_steel, 0.01)
            if fence_i < 10:
                add_cube("Construction site mesh fence panel", (x + 0.75, sy - 5.2, 1.12), (1.42, 0.045, 2.05), site_yellow, 0.008)
                add_cube("Construction site fence top rail", (x + 0.75, sy - 5.2, 2.28), (1.5, 0.09, 0.09), site_steel, 0.01)
        for barrier_i in range(5):
            bx = sx - 5.0 + barrier_i * 2.5
            add_cube("Construction site concrete barrier", (bx, sy - 7.0, 0.55), (2.2, 0.65, 1.1), site_concrete, 0.04)
            add_cube("Construction site barrier reflective stripe", (bx, sy - 7.34, 0.62), (1.5, 0.035, 0.16), site_orange, 0.008)
        # Temporary site office container with windows, door and roof HVAC prop.
        add_cube("Construction site portable office", (sx - 5.0, sy + 3.2, 1.45), (5.4, 2.8, 2.9), site_blue)
        add_cube("Construction site office door", (sx - 6.0, sy + 1.76, 1.15), (0.9, 0.08, 2.2), site_steel)
        for window_i in range(2):
            add_cube("Construction site office window", (sx - 4.3 + window_i * 2.0, sy + 1.75, 1.95), (1.1, 0.07, 0.72), site_yellow, 0.01)
        add_cube("Construction site office roof unit", (sx - 5.0, sy + 3.2, 3.05), (1.0, 0.8, 0.35), site_steel)
        # Two-bay scaffold frame with platforms and cross braces represented as bars.
        for bay_i in range(3):
            x = sx + 1.0 + bay_i * 1.8
            for z in (0.15, 2.0, 3.8):
                add_cube("Construction site scaffold ledger", (x, sy + 2.4, z), (0.09, 3.0, 0.09), site_orange, 0.008)
            for y in (sy + 1.0, sy + 3.8):
                add_cube("Construction site scaffold standard", (x, y, 1.95), (0.09, 0.09, 3.9), site_steel, 0.008)
        add_cube("Construction site scaffold platform", (sx + 2.8, sy + 2.4, 2.05), (3.6, 2.7, 0.12), site_wood)
        # Rebar bundles, timber stacks, cement bags and material pallets.
        for stack_i in range(4):
            px = sx - 1.5 + stack_i * 1.15
            add_cube("Construction site material pallet", (px, sy - 1.0, 0.22), (1.0, 1.0, 0.3), site_wood)
            for layer_i in range(3):
                add_cube("Construction site cement bag", (px, sy - 1.0, 0.48 + layer_i * 0.22), (0.82, 0.72, 0.18), site_concrete, 0.025)
        for bar_i in range(6):
            add_cylinder("Construction site rebar bundle", (sx + 4.2, sy - 1.5 + bar_i * 0.12, 0.72), 0.045, 3.8, site_steel, (0, math.pi / 2, 0))
        for timber_i in range(4):
            add_cube("Construction site lumber stack", (sx + 5.2, sy + 1.0, 0.35 + timber_i * 0.22), (2.8, 0.72, 0.16), site_wood)
        # Static cement mixer silhouette, skip bin and portable sanitation unit.
        add_cube("Construction site mixer frame", (sx + 6.0, sy - 3.6, 0.65), (2.1, 1.3, 0.22), site_steel)
        add_cylinder("Construction site mixer drum", (sx + 6.0, sy - 3.6, 1.35), 0.72, 1.55, site_orange, (math.pi / 2, 0, 0))
        add_cube("Construction site mixer support", (sx + 6.0, sy - 3.6, 0.95), (0.22, 0.22, 1.0), site_steel)
        add_cube("Construction site skip bin", (sx + 8.2, sy + 2.0, 0.95), (2.6, 1.6, 1.9), site_steel)
        add_cube("Construction site skip opening", (sx + 8.2, sy + 2.0, 1.94), (2.45, 1.48, 0.08), site_concrete)
        add_cube("Construction site portable toilet", (sx - 8.0, sy + 2.6, 1.15), (1.25, 1.35, 2.3), site_blue)
        add_cube("Construction site toilet door", (sx - 8.0, sy + 1.9, 1.1), (0.72, 0.07, 1.95), site_steel)
        # Cones and a freestanding hazard sign.
        for cone_i in range(7):
            cx = sx - 6.0 + cone_i * 2.0
            add_cube("Construction site traffic cone base", (cx, sy - 8.0, 0.08), (0.42, 0.42, 0.12), site_steel)
            add_cylinder("Construction site traffic cone", (cx, sy - 8.0, 0.38), 0.16, 0.58, site_orange)
        add_cube("Construction site hazard sign", (sx + 9.5, sy - 4.0, 1.8), (1.25, 0.08, 1.0), site_yellow)
        add_cube("Construction site hazard sign post", (sx + 9.5, sy - 4.0, 0.9), (0.08, 0.08, 1.8), site_steel)
    if "rural-farmstead" in selected:
        # Static editable rural props; no farming simulation or vehicle controls.
        farm_wood = material("Farmstead weathered timber", (0.29, 0.16, 0.075), roughness=0.88)
        farm_red = material("Farmstead barn red", (0.48, 0.055, 0.035), roughness=0.82)
        farm_roof = material("Farmstead roof metal", (0.12, 0.16, 0.19), metallic=0.62, roughness=0.46)
        farm_green = material("Farmstead field green", (0.12, 0.31, 0.11), roughness=0.9)
        farm_stone = material("Farmstead silo concrete", (0.58, 0.59, 0.54), roughness=0.82)
        farm_glass = material("Farmstead greenhouse glass", (0.19, 0.38, 0.39), metallic=0.12, roughness=0.28)
        farm_metal = material("Farmstead utility metal", (0.22, 0.25, 0.24), metallic=0.72, roughness=0.42)
        farm_hay = material("Farmstead hay", (0.72, 0.52, 0.19), roughness=0.95)
        fx, fy = 0.0, min(depth * spacing * 0.2, 7.0)
        add_cube("Farmstead barn foundation", (fx, fy, 0.22), (8.2, 5.4, 0.42), farm_stone)
        add_cube("Farmstead barn wall", (fx, fy, 2.05), (8.0, 5.2, 3.35), farm_red)
        add_cube("Farmstead barn front door left", (fx - 1.0, fy - 2.66, 1.45), (1.85, 0.12, 2.45), farm_wood)
        add_cube("Farmstead barn front door right", (fx + 1.0, fy - 2.66, 1.45), (1.85, 0.12, 2.45), farm_wood)
        add_cube("Farmstead barn roof left slope", (fx - 2.0, fy, 3.95), (4.55, 5.65, 0.18), farm_roof)
        add_cube("Farmstead barn roof right slope", (fx + 2.0, fy, 3.95), (4.55, 5.65, 0.18), farm_roof)
        add_cube("Farmstead barn roof ridge", (fx, fy, 4.12), (0.3, 5.7, 0.22), farm_roof)
        for silo_i in range(2):
            sx = fx + 6.2 + silo_i * 2.8
            add_cylinder("Farmstead grain silo", (sx, fy + 0.1, 2.25), 1.05, 4.5, farm_stone)
            add_cylinder("Farmstead silo roof cap", (sx, fy + 0.1, 4.62), 1.12, 0.32, farm_roof)
            for rung_i in range(8):
                add_cube("Farmstead silo ladder rung", (sx - 1.08, fy - 0.92, 0.7 + rung_i * 0.48), (0.08, 0.08, 0.055), farm_metal, 0.008)
        for fence_i in range(13):
            px = fx - 9.0 + fence_i * 1.5
            add_cube("Farmstead fence post", (px, fy - 6.0, 0.72), (0.16, 0.16, 1.45), farm_wood)
            if fence_i < 12:
                add_cube("Farmstead fence upper rail", (px + 0.75, fy - 6.0, 1.05), (1.5, 0.1, 0.12), farm_wood, 0.015)
                add_cube("Farmstead fence lower rail", (px + 0.75, fy - 6.0, 0.52), (1.5, 0.1, 0.12), farm_wood, 0.015)
        add_cube("Farmstead livestock trough", (fx - 5.5, fy - 1.2, 0.52), (2.6, 0.72, 0.62), farm_metal)
        for bin_i in range(3):
            bx = fx - 6.0 + bin_i * 1.25
            add_cylinder("Farmstead feed bin", (bx, fy + 4.2, 1.25), 0.48, 2.5, farm_metal)
        for bale_i in range(5):
            add_cube("Farmstead hay bale", (fx - 4.0 + (bale_i % 3), fy + 3.0 + (bale_i // 3) * 0.85, 0.52), (0.88, 0.72, 0.95), farm_hay, 0.035)
        for gx in (-1.8, 1.8):
            for gy in (-1.8, 1.8):
                add_cube("Farmstead greenhouse upright", (fx + gx, fy + 7.4 + gy, 1.45), (0.09, 0.09, 2.8), farm_metal, 0.01)
        for gy in (-1.8, 1.8):
            add_cube("Farmstead greenhouse side panel", (fx, fy + 7.4 + gy, 1.45), (3.65, 0.045, 2.65), farm_glass, 0.005)
        add_cube("Farmstead greenhouse roof panel", (fx, fy + 7.4, 2.86), (3.8, 3.8, 0.08), farm_glass, 0.005)
        add_cube("Farmstead tractor chassis", (fx + 5.0, fy - 4.0, 0.95), (3.4, 1.45, 0.62), farm_green)
        add_cube("Farmstead tractor hood", (fx + 6.0, fy - 4.0, 1.48), (1.65, 1.35, 0.55), farm_green)
        add_cube("Farmstead tractor cab", (fx + 4.0, fy - 4.0, 1.9), (1.15, 1.2, 1.5), farm_glass)
        for wheel_x, wheel_y, wheel_r in ((3.7, -4.8, 0.68), (3.7, -3.2, 0.68), (6.2, -4.8, 0.42), (6.2, -3.2, 0.42)):
            add_cylinder("Farmstead tractor wheel", (fx + wheel_x, fy + wheel_y, wheel_r), wheel_r, 0.28, farm_metal, (math.pi / 2, 0, 0))
    if "urban-street-market" in selected:
        # Static editable street-market stalls, shade canopies and vendor display props.
        market_blue = material("Urban market canopy blue", (0.035, 0.18, 0.38), metallic=0.08, roughness=0.68)
        market_red = material("Urban market canopy red", (0.72, 0.055, 0.035), metallic=0.05, roughness=0.72)
        market_white = material("Urban market canvas", (0.86, 0.84, 0.76), metallic=0.02, roughness=0.86)
        market_wood = material("Urban market timber", (0.34, 0.19, 0.09), metallic=0.02, roughness=0.84)
        market_metal = material("Urban market frame metal", (0.24, 0.29, 0.32), metallic=0.72, roughness=0.38)
        market_green = material("Urban market produce green", (0.12, 0.42, 0.12), metallic=0.0, roughness=0.78)
        market_yellow = material("Urban market produce yellow", (0.88, 0.57, 0.06), metallic=0.0, roughness=0.72)
        market_orange = material("Urban market produce orange", (0.9, 0.24, 0.025), metallic=0.0, roughness=0.72)
        market_x, market_y = 0.0, -min(depth * spacing * 0.24, 8.0)
        # Four modular vendor stalls with legs, counters, striped awnings and fascia.
        for stall_i in range(4):
            sx = market_x - 6.0 + stall_i * 4.0
            add_cube("Urban market vendor counter", (sx, market_y, 0.92), (3.25, 1.25, 0.16), market_wood, 0.025)
            for leg_x in (-1.48, 1.48):
                for leg_y in (-0.5, 0.5):
                    add_cube("Urban market counter leg", (sx + leg_x, market_y + leg_y, 0.45), (0.1, 0.1, 0.88), market_metal, 0.01)
            for post_x in (-1.55, 1.55):
                for post_y in (-0.52, 0.52):
                    add_cube("Urban market canopy upright", (sx + post_x, market_y + post_y, 2.15), (0.07, 0.07, 2.5), market_metal, 0.008)
            add_cube("Urban market canopy crossbar", (sx, market_y, 3.35), (3.25, 1.25, 0.08), market_metal, 0.012)
            add_cube("Urban market canopy fabric", (sx, market_y, 3.42), (3.45, 1.45, 0.1), market_red if stall_i % 2 == 0 else market_blue, 0.012)
            for stripe_i in range(7):
                stripe_x = sx - 1.5 + stripe_i * 0.5
                add_cube("Urban market canopy awning stripe", (stripe_x, market_y - 0.75, 3.25), (0.24, 0.12, 0.3), market_white, 0.008)
            add_cube("Urban market stall fascia", (sx, market_y - 0.67, 2.72), (2.45, 0.08, 0.3), market_white, 0.012)
            # Reusable display crates and stylized produce forms.
            for crate_i in range(3):
                cx = sx - 0.95 + crate_i * 0.95
                add_cube("Urban market produce crate", (cx, market_y - 0.15, 1.22), (0.78, 0.62, 0.42), market_wood, 0.018)
                for produce_i in range(3):
                    px = cx - 0.22 + produce_i * 0.22
                    add_cylinder("Urban market produce display", (px, market_y - 0.15, 1.48), 0.095, 0.13, (market_green, market_yellow, market_orange)[(stall_i + produce_i) % 3])
        # Queue barriers, freestanding chalkboard menus and street-side seating.
        for queue_i in range(5):
            qx = -5.5 + queue_i * 2.75
            add_cube("Urban market queue post", (qx, market_y - 2.15, 0.52), (0.12, 0.12, 1.0), market_metal, 0.012)
            add_cube("Urban market queue belt", (qx + 1.25, market_y - 2.15, 0.78), (2.5, 0.045, 0.08), market_red, 0.008)
        for board_i in range(2):
            bx = -3.5 + board_i * 7.0
            add_cube("Urban market chalkboard frame", (bx, market_y - 3.1, 1.05), (0.85, 0.12, 1.25), market_wood, 0.02)
            add_cube("Urban market chalkboard face", (bx, market_y - 3.18, 1.08), (0.68, 0.025, 1.0), market_blue, 0.012)
        # Fold-out seating and small cafe tables for an optional public-space scene.
        for table_i in range(3):
            tx = -4.0 + table_i * 4.0
            add_cylinder("Urban market cafe table top", (tx, market_y - 5.0, 0.82), 0.62, 0.1, market_wood)
            add_cylinder("Urban market cafe table pedestal", (tx, market_y - 5.0, 0.43), 0.07, 0.72, market_metal)
            for seat_side in (-1, 1):
                add_cube("Urban market cafe stool", (tx + seat_side * 0.95, market_y - 5.0, 0.48), (0.52, 0.52, 0.12), market_metal, 0.025)
        # A wheeled vendor cart and folded market crates add variation to the street set.
        cart_x, cart_y = 8.0, market_y - 1.0
        add_cube("Urban market vendor cart body", (cart_x, cart_y, 0.85), (1.8, 0.95, 0.9), market_wood, 0.035)
        add_cube("Urban market vendor cart counter", (cart_x, cart_y, 1.34), (1.95, 1.05, 0.12), market_white, 0.02)
        for wheel_x in (-0.62, 0.62):
            add_cylinder("Urban market vendor cart wheel", (cart_x + wheel_x, cart_y - 0.48, 0.42), 0.22, 0.12, market_metal, (math.pi / 2, 0, 0))
        for stack_i in range(3):
            add_cube("Urban market folded crate stack", (-9.0, market_y - 1.1 + stack_i * 0.02, 0.28 + stack_i * 0.42), (0.85, 0.68, 0.36), market_wood, 0.018)
        add_cube("Urban market district sign", (0, market_y + 2.2, 3.0), (4.8, 0.1, 0.48), market_blue, 0.02)
        # Static editable staff break-room and changing-area blockout.
    if "warehouse-maintenance" in selected:
        # Static editable maintenance bay for servicing warehouse handling equipment.
        shop_steel = material("Maintenance workshop steel", (0.16, 0.2, 0.23), metallic=0.82, roughness=0.38)
        shop_bench = material("Maintenance workbench top", (0.28, 0.19, 0.11), metallic=0.12, roughness=0.62)
        shop_red = material("Maintenance tool cabinet red", (0.62, 0.055, 0.035), metallic=0.38, roughness=0.42)
        shop_yellow = material("Maintenance safety yellow", (0.96, 0.58, 0.025), metallic=0.18, roughness=0.5)
        shop_tools = material("Maintenance hand tools", (0.58, 0.63, 0.66), metallic=0.86, roughness=0.28)
        shop_board = material("Maintenance pegboard", (0.12, 0.15, 0.17), metallic=0.32, roughness=0.62)
        shop_x, shop_y = -min(width * spacing * 0.2, 4.5), 0.0
        # Heavy workbench, lower shelf and four legs.
        add_cube("Maintenance workbench top", (shop_x, shop_y, 1.02), (3.4, 0.95, 0.16), shop_bench, 0.035)
        for leg_x in (-1.5, 1.5):
            for leg_y in (-0.36, 0.36):
                add_cube("Maintenance workbench leg", (shop_x + leg_x, shop_y + leg_y, 0.5), (0.1, 0.1, 1.0), shop_steel, 0.015)
        add_cube("Maintenance workbench lower shelf", (shop_x, shop_y, 0.28), (3.0, 0.72, 0.08), shop_steel, 0.015)
        # Rear tool board and individually modeled hanging hand tools.
        add_cube("Maintenance tool pegboard", (shop_x, shop_y + 0.56, 2.05), (3.1, 0.08, 1.65), shop_board, 0.025)
        for tool_i in range(7):
            tool_x = shop_x - 1.25 + tool_i * 0.41
            add_cube("Maintenance hanging hand tool handle", (tool_x, shop_y + 0.49, 1.92), (0.07, 0.055, 0.52), shop_yellow if tool_i % 2 else shop_steel, 0.012)
            add_cube("Maintenance hanging hand tool head", (tool_x, shop_y + 0.47, 2.2), (0.24, 0.07, 0.08), shop_tools, 0.012)
        # Bench vise at one end and a compact task light.
        add_cube("Maintenance bench vise base", (shop_x - 1.25, shop_y - 0.12, 1.15), (0.34, 0.3, 0.12), shop_steel, 0.018)
        add_cube("Maintenance bench vise jaws", (shop_x - 1.25, shop_y - 0.12, 1.28), (0.32, 0.1, 0.16), shop_tools, 0.012)
        add_cube("Maintenance task light post", (shop_x + 1.25, shop_y + 0.3, 1.55), (0.06, 0.06, 0.85), shop_steel, 0.012)
        add_cube("Maintenance task light shade", (shop_x + 1.25, shop_y + 0.12, 1.98), (0.38, 0.3, 0.12), shop_yellow, 0.02)
        # Lockable tool chest with drawers and pull handles.
        chest_x, chest_y = shop_x + 2.7, shop_y - 0.1
        add_cube("Maintenance rolling tool chest body", (chest_x, chest_y, 0.72), (1.05, 0.72, 1.25), shop_red, 0.035)
        for drawer_i in range(4):
            drawer_z = 0.3 + drawer_i * 0.25
            add_cube("Maintenance tool chest drawer front", (chest_x, chest_y - 0.38, drawer_z), (0.88, 0.035, 0.19), shop_steel, 0.012)
            add_cube("Maintenance tool chest drawer handle", (chest_x, chest_y - 0.42, drawer_z), (0.28, 0.045, 0.035), shop_tools, 0.008)
        for wheel_x in (-0.38, 0.38):
            for wheel_y in (-0.25, 0.25):
                add_cylinder("Maintenance tool chest caster", (chest_x + wheel_x, chest_y + wheel_y, 0.12), 0.09, 0.07, shop_steel, (math.pi / 2, 0, 0))
        # Service trolley, spare parts bins and a marked equipment service pad.
        trolley_x, trolley_y = shop_x - 2.9, shop_y - 0.2
        add_cube("Maintenance service trolley lower tray", (trolley_x, trolley_y, 0.38), (0.95, 0.62, 0.09), shop_steel, 0.02)
        add_cube("Maintenance service trolley upper tray", (trolley_x, trolley_y, 0.98), (0.95, 0.62, 0.09), shop_steel, 0.02)
        for handle_x in (-0.42, 0.42):
            add_cube("Maintenance service trolley handle post", (trolley_x + handle_x, trolley_y + 0.25, 1.12), (0.06, 0.06, 0.42), shop_steel, 0.012)
        for bin_i in range(3):
            add_cube("Maintenance spare parts bin", (trolley_x - 0.28 + bin_i * 0.28, trolley_y - 0.08, 1.18), (0.23, 0.38, 0.28), shop_yellow if bin_i == 0 else shop_board, 0.018)
        for pad_x in (shop_x - 2.2, shop_x + 2.2):
            add_cube("Maintenance service bay floor stripe", (pad_x, shop_y - 1.3, 0.045), (0.09, 3.0, 0.045), shop_yellow, 0.005)
        add_cube("Maintenance service bay floor boundary", (shop_x, shop_y - 2.8, 0.045), (4.5, 0.09, 0.045), shop_yellow, 0.005)
    if "warehouse-parcel-sorter" in selected:
        # Static parcel sortation line: scan tunnel, powered belt blockout, diverter and destination chutes.
        sorter_steel = material("Parcel sorter structural steel", (0.16, 0.2, 0.23), metallic=0.8, roughness=0.4)
        sorter_belt = material("Parcel sorter belt rubber", (0.035, 0.045, 0.05), roughness=0.9)
        sorter_yellow = material("Parcel sorter safety yellow", (0.96, 0.62, 0.035), metallic=0.18, roughness=0.5)
        sorter_blue = material("Parcel sorting bins blue", (0.035, 0.2, 0.48), metallic=0.18, roughness=0.62)
        sorter_orange = material("Parcel sorting bins orange", (0.92, 0.24, 0.025), metallic=0.16, roughness=0.58)
        sorter_y = min(depth * spacing * 0.12, 3.0)
        belt_z = 1.05
        # Infeed belt and scan tunnel.
        add_cube("Parcel sorter infeed conveyor frame", (0, sorter_y - 2.7, belt_z), (1.45, 3.8, 0.18), sorter_steel, 0.025)
        add_cube("Parcel sorter infeed belt", (0, sorter_y - 2.7, belt_z + 0.11), (1.28, 3.55, 0.045), sorter_belt, 0.012)
        for roller_index in range(10):
            roller_y = sorter_y - 4.35 + roller_index * 0.37
            add_cylinder("Parcel infeed conveyor roller", (0, roller_y, belt_z + 0.14), 0.055, 1.3, sorter_steel, (0, math.pi / 2, 0))
        for side_x in (-0.72, 0.72):
            add_cube("Parcel infeed conveyor side guard", (side_x, sorter_y - 2.7, 1.28), (0.06, 3.8, 0.3), sorter_yellow, 0.012)
            add_cube("Parcel sorter support leg", (side_x * 0.82, sorter_y - 2.7, 0.52), (0.08, 0.08, 0.95), sorter_steel, 0.012)
            add_cube("Parcel sorter foot plate", (side_x * 0.82, sorter_y - 2.7, 0.08), (0.25, 0.25, 0.1), sorter_steel, 0.015)
        for portal_x in (-0.85, 0.85):
            add_cube("Parcel scan tunnel upright", (portal_x, sorter_y - 1.2, 1.85), (0.09, 0.12, 1.65), sorter_steel, 0.015)
        add_cube("Parcel scan tunnel crosshead", (0, sorter_y - 1.2, 2.65), (1.8, 0.14, 0.12), sorter_steel, 0.02)
        add_cube("Parcel scan tunnel indicator panel", (0, sorter_y - 1.27, 2.54), (0.55, 0.035, 0.16), sorter_yellow, 0.012)
        # Sorting table and diverter arm; these are visual props, not animated mechanisms.
        add_cube("Parcel sorter main transfer frame", (0, sorter_y + 1.15, belt_z), (4.6, 2.2, 0.18), sorter_steel, 0.025)
        add_cube("Parcel sorter main belt surface", (0, sorter_y + 1.15, belt_z + 0.11), (4.4, 2.0, 0.045), sorter_belt, 0.012)
        for roller_index in range(12):
            roller_x = -2.0 + roller_index * 0.36
            add_cylinder("Parcel sorter transfer roller", (roller_x, sorter_y + 1.15, belt_z + 0.14), 0.055, 1.9, sorter_steel, (math.pi / 2, 0, 0))
        add_cube("Parcel sorter diverter support", (0.65, sorter_y + 1.15, 1.48), (0.12, 0.12, 0.8), sorter_steel, 0.015)
        add_cube("Parcel sorter diverter paddle", (0.65, sorter_y + 1.15, 1.92), (0.85, 0.1, 0.08), sorter_yellow, 0.015)
        # Three destination chutes and removable collection tubs.
        for chute_index, chute_x in enumerate((-2.0, 0.0, 2.0)):
            chute_material = sorter_blue if chute_index != 1 else sorter_orange
            add_cube("Parcel sorter destination chute", (chute_x, sorter_y + 3.0, 0.86), (1.55, 1.55, 0.14), sorter_steel, 0.02)
            add_cube("Parcel sorter chute back wall", (chute_x, sorter_y + 3.72, 1.3), (1.55, 0.1, 0.9), sorter_steel, 0.02)
            for side_x in (-0.73, 0.73):
                add_cube("Parcel sorter chute side wall", (chute_x + side_x, sorter_y + 3.0, 1.12), (0.1, 1.5, 0.55), sorter_steel, 0.02)
            add_cube("Parcel destination collection tub", (chute_x, sorter_y + 4.25, 0.56), (1.35, 1.0, 0.95), chute_material, 0.035)
            add_cube("Parcel destination bin label plate", (chute_x, sorter_y + 3.73, 0.82), (0.52, 0.035, 0.22), sorter_yellow, 0.01)
        # A small carton on the infeed provides scale and context.
        add_cube("Parcel sorter sample carton", (0, sorter_y - 2.25, 1.45), (0.48, 0.42, 0.38), timber_edge if "pallet-stacks" in selected else sorter_yellow, 0.025)
    if "warehouse-trailer-staging" in selected:
        # Static editable box-trailer staging prop; no simulated road or coupling behaviour.
        trailer_white = material("Freight trailer body white", (0.78, 0.81, 0.82), metallic=0.18, roughness=0.62)
        trailer_steel = material("Freight trailer chassis steel", (0.12, 0.15, 0.18), metallic=0.82, roughness=0.38)
        trailer_rubber = material("Freight trailer tyres", (0.025, 0.03, 0.035), roughness=0.94)
        trailer_red = material("Freight trailer red safety", (0.72, 0.035, 0.025), metallic=0.12, roughness=0.5)
        trailer_yellow = material("Freight trailer reflective amber", (0.96, 0.62, 0.035), metallic=0.16, roughness=0.46)
        trailer_base_y = -min(depth * spacing * 0.18, 5.0)
        trailer_length = 9.0
        trailer_width = 2.55
        trailer_center_y = trailer_base_y
        add_cube("Box trailer cargo body", (0, trailer_center_y, 2.65), (trailer_width, trailer_length, 2.85), trailer_white, 0.055)
        for side_x in (-trailer_width / 2, trailer_width / 2):
            add_cube("Trailer side rub rail", (side_x, trailer_center_y, 1.18), (0.08, trailer_length - 0.15, 0.12), trailer_steel, 0.018)
            add_cube("Trailer upper side rail", (side_x, trailer_center_y, 4.12), (0.09, trailer_length, 0.1), trailer_steel, 0.015)
            for marker_index in range(9):
                marker_y = trailer_center_y - trailer_length * 0.42 + marker_index * trailer_length * 0.105
                add_cube("Trailer side reflective marker", (side_x * 1.025, marker_y, 1.42), (0.025, 0.48, 0.09), trailer_yellow, 0.008)
        for rail_x in (-0.92, 0.92):
            add_cube("Trailer chassis longitudinal rail", (rail_x, trailer_center_y, 1.08), (0.16, trailer_length + 0.3, 0.28), trailer_steel, 0.025)
        for cross_index in range(9):
            cross_y = trailer_center_y - trailer_length * 0.44 + cross_index * trailer_length * 0.11
            add_cube("Trailer chassis crossmember", (0, cross_y, 1.0), (2.0, 0.12, 0.16), trailer_steel, 0.015)
        add_cylinder("Trailer kingpin", (0, trailer_center_y - trailer_length / 2 - 0.22, 0.88), 0.12, 0.34, trailer_steel)
        landing_y = trailer_center_y - trailer_length * 0.27
        for leg_x in (-0.72, 0.72):
            add_cube("Trailer landing gear leg", (leg_x, landing_y, 0.65), (0.12, 0.14, 0.9), trailer_steel, 0.015)
            add_cube("Trailer landing gear foot", (leg_x, landing_y, 0.16), (0.34, 0.42, 0.1), trailer_steel, 0.018)
            add_cube("Trailer landing gear brace", (leg_x * 0.72, landing_y, 0.88), (0.55, 0.09, 0.08), trailer_steel, 0.012)
        for axle_index, axle_y in enumerate((trailer_center_y + trailer_length * 0.28, trailer_center_y + trailer_length * 0.39)):
            add_cylinder("Trailer axle %d" % (axle_index + 1), (0, axle_y, 0.62), 0.09, trailer_width + 0.65, trailer_steel, (0, math.pi / 2, 0))
            for wheel_x in (-1.48, -1.08, 1.08, 1.48):
                add_cylinder("Trailer axle %d tyre" % (axle_index + 1), (wheel_x, axle_y, 0.62), 0.43, 0.24, trailer_rubber, (0, math.pi / 2, 0))
                add_cylinder("Trailer axle %d wheel hub" % (axle_index + 1), (wheel_x * 1.085, axle_y, 0.62), 0.17, 0.035, trailer_steel, (0, math.pi / 2, 0))
        rear_y = trailer_center_y + trailer_length / 2 + 0.06
        for door_x in (-0.63, 0.63):
            add_cube("Trailer rear cargo door", (door_x, rear_y, 2.65), (1.22, 0.1, 2.72), trailer_white, 0.025)
            for hinge_z in (1.55, 2.65, 3.72):
                add_cylinder("Trailer rear door hinge", (door_x - 0.55, rear_y - 0.07, hinge_z), 0.055, 0.2, trailer_steel)
            add_cube("Trailer door locking bar", (door_x, rear_y - 0.08, 2.65), (0.055, 0.07, 2.35), trailer_steel, 0.012)
            for handle_z in (2.15, 3.15):
                add_cube("Trailer door locking handle", (door_x, rear_y - 0.14, handle_z), (0.22, 0.06, 0.07), trailer_steel, 0.012)
        add_cube("Trailer rear underride guard", (0, rear_y + 0.18, 0.55), (2.45, 0.14, 0.16), trailer_steel, 0.02)
        add_cube("Trailer rear bumper", (0, rear_y + 0.12, 0.82), (2.5, 0.22, 0.18), trailer_red, 0.025)
        for light_x in (-0.98, 0.98):
            add_cube("Trailer rear lamp housing", (light_x, rear_y - 0.08, 1.12), (0.24, 0.12, 0.28), trailer_red, 0.025)
        add_cube("Trailer staging concrete pad", (0, trailer_center_y, 0.045), (4.0, trailer_length + 3.2, 0.09), concrete, 0.035)
        for side_x in (-2.25, 2.25):
            add_cube("Trailer staging lane boundary", (side_x, trailer_center_y, 0.105), (0.07, trailer_length + 3.2, 0.035), trailer_yellow, 0.008)
        for stripe_index in range(5):
            stripe_y = trailer_center_y - 5.8 + stripe_index * 0.55
            add_cube("Trailer staging approach stripe", (0, stripe_y, 0.11), (3.7, 0.09, 0.035), trailer_yellow, 0.008)
    if "warehouse-safety" in selected:
        safety_red = material("Emergency equipment red", (0.78, 0.035, 0.025), metallic=0.18, roughness=0.55)
        safety_green = material("Emergency exit green", (0.035, 0.42, 0.16), metallic=0.12, roughness=0.6)
        safety_white = material("Emergency station white", (0.82, 0.85, 0.84), metallic=0.08, roughness=0.62)
        safety_yellow = material("Spill response yellow", (0.96, 0.62, 0.025), metallic=0.12, roughness=0.58)
        safety_steel = material("Safety station brackets", (0.18, 0.22, 0.25), metallic=0.72, roughness=0.42)
        station_x = -min(width * spacing * 0.4, 9.0)
        station_y = min(depth * spacing * 0.38, 8.0)
        # Wall-mounted fire point: cabinet, inspection window, extinguisher and hose.
        add_cube("Fire safety station wall backplate", (station_x, station_y, 1.55), (1.25, 0.16, 1.9), safety_steel, 0.025)
        add_cube("Fire extinguisher cabinet", (station_x, station_y - 0.12, 1.48), (0.82, 0.22, 1.35), safety_red, 0.025)
        add_cube("Fire cabinet inspection window", (station_x, station_y - 0.245, 1.65), (0.46, 0.025, 0.42), safety_white, 0.01)
        add_cylinder("Wall fire extinguisher cylinder", (station_x, station_y - 0.31, 1.0), 0.16, 0.72, safety_red)
        add_cylinder("Fire extinguisher neck", (station_x, station_y - 0.31, 1.4), 0.075, 0.12, safety_steel)
        add_cube("Fire extinguisher hose", (station_x + 0.22, station_y - 0.32, 1.2), (0.055, 0.055, 0.42), safety_steel, 0.012)
        add_cube("Fire point identification sign", (station_x, station_y - 0.23, 2.65), (0.9, 0.045, 0.34), safety_red, 0.012)
        # Eyewash bowl, twin spray heads and safety-green support frame.
        wash_x, wash_y = station_x + 3.0, station_y
        add_cube("Emergency eyewash station base", (wash_x, wash_y, 0.12), (1.0, 0.9, 0.18), safety_steel, 0.025)
        add_cube("Eyewash station upright", (wash_x, wash_y, 1.0), (0.09, 0.09, 1.65), safety_green, 0.015)
        add_cube("Eyewash crossbar", (wash_x, wash_y - 0.12, 1.75), (0.85, 0.1, 0.09), safety_green, 0.015)
        add_cylinder("Eyewash spray head left", (wash_x - 0.28, wash_y - 0.15, 1.66), 0.11, 0.07, safety_white, (0, math.pi / 2, 0))
        add_cylinder("Eyewash spray head right", (wash_x + 0.28, wash_y - 0.15, 1.66), 0.11, 0.07, safety_white, (0, math.pi / 2, 0))
        add_cube("Eyewash catch basin", (wash_x, wash_y - 0.2, 1.28), (0.95, 0.62, 0.12), safety_white, 0.025)
        add_cube("Emergency eyewash identification sign", (wash_x, wash_y - 0.2, 2.2), (0.95, 0.045, 0.36), safety_green, 0.012)
        # Spill response kit with removable-looking lid and absorbent packs.
        spill_x, spill_y = station_x + 5.5, station_y
        add_cube("Spill response kit base", (spill_x, spill_y, 0.42), (1.15, 0.85, 0.78), safety_yellow, 0.035)
        add_cube("Spill kit lid", (spill_x, spill_y, 0.84), (1.2, 0.9, 0.12), safety_yellow, 0.025)
        add_cube("Spill kit front label", (spill_x, spill_y - 0.44, 0.52), (0.7, 0.035, 0.28), safety_white, 0.012)
        for pack_index in range(3):
            add_cube("Spill absorbent pack %d" % (pack_index + 1), (spill_x - 0.32 + pack_index * 0.32, spill_y - 0.03, 1.02), (0.25, 0.3, 0.22), safety_white, 0.018)
        # First-aid cabinet and green cross sign.
        aid_x, aid_y = spill_x + 2.8, spill_y
        add_cube("First aid wall cabinet", (aid_x, aid_y, 1.45), (0.9, 0.2, 1.1), safety_white, 0.025)
        add_cube("First aid cabinet green cross vertical", (aid_x, aid_y - 0.12, 1.48), (0.16, 0.035, 0.58), safety_green, 0.008)
        add_cube("First aid cabinet green cross horizontal", (aid_x, aid_y - 0.125, 1.48), (0.52, 0.035, 0.16), safety_green, 0.008)
        add_cube("First aid identification sign", (aid_x, aid_y - 0.12, 2.12), (0.95, 0.045, 0.3), safety_green, 0.012)
        for stripe_index in range(5):
            add_cube("Emergency station floor marking %d" % (stripe_index + 1), (station_x + 0.5 + stripe_index * 0.32, station_y - 1.0, 0.025), (0.16, 0.65, 0.025), safety_yellow, 0.004)
    if "security-booths" in selected:
        # Compact guard shack beside the front access gate; glass, door and fittings remain separate meshes.
        booth_wall = material("Security booth painted wall", (0.22, 0.27, 0.3), metallic=0.18, roughness=0.72)
        booth_trim = material("Security booth dark trim", (0.07, 0.09, 0.11), metallic=0.55, roughness=0.42)
        booth_glass = material("Security booth blue tinted glass", (0.12, 0.34, 0.43), metallic=0.18, roughness=0.18)
        booth_floor = material("Security booth concrete pad", (0.42, 0.44, 0.45), roughness=0.84)
        booth_width = 2.8
        booth_depth = 2.4
        booth_x = width * spacing * 0.46 + 1.72
        booth_y = -depth * spacing * 0.46 - 1.55
        booth_front = booth_y - booth_depth / 2
        add_cube("Security booth concrete pad", (booth_x, booth_y, 0.12), (booth_width + 0.35, booth_depth + 0.35, 0.24), booth_floor, 0.035)
        add_cube("Security booth rear wall", (booth_x, booth_y + booth_depth / 2 - 0.08, 1.35), (booth_width, 0.16, 2.5), booth_wall, 0.025)
        add_cube("Security booth left wall", (booth_x - booth_width / 2 + 0.08, booth_y, 1.35), (0.16, booth_depth, 2.5), booth_wall, 0.025)
        # Front glazing is split into a low sill, header and two separate panes.
        add_cube("Security booth front sill", (booth_x, booth_front, 0.78), (booth_width, 0.16, 0.22), booth_trim, 0.015)
        add_cube("Security booth front header", (booth_x, booth_front, 2.35), (booth_width, 0.16, 0.3), booth_trim, 0.015)
        for side in (-1, 1):
            add_cube("Security booth front window", (booth_x + side * 0.68, booth_front - 0.015, 1.57), (1.22, 0.055, 1.32), booth_glass, 0.012)
            add_cube("Security booth window mullion", (booth_x + side * 0.68, booth_front - 0.055, 1.57), (0.045, 0.035, 1.32), booth_trim, 0.006)
        # Right-side wall leaves a clear doorway and has a separate door leaf.
        add_cube("Security booth right wall rear", (booth_x + booth_width / 2 - 0.08, booth_y + 0.58, 1.35), (0.16, 1.22, 2.5), booth_wall, 0.02)
        add_cube("Security booth right wall front", (booth_x + booth_width / 2 - 0.08, booth_y - 1.02, 1.35), (0.16, 0.36, 2.5), booth_wall, 0.02)
        add_cube("Security booth door", (booth_x + booth_width / 2 - 0.08, booth_y - 0.28, 1.18), (0.075, 0.92, 2.12), booth_trim, 0.018)
        add_cube("Security booth door window", (booth_x + booth_width / 2 - 0.035, booth_y - 0.28, 1.55), (0.035, 0.48, 0.58), booth_glass, 0.008)
        add_cube("Security booth roof slab", (booth_x, booth_y, 2.72), (booth_width + 0.28, booth_depth + 0.28, 0.22), booth_trim, 0.035)
        add_cube("Security booth interior counter", (booth_x - 0.18, booth_y - 0.62, 1.05), (1.55, 0.42, 0.12), booth_floor, 0.018)
        add_cube("Security booth counter support", (booth_x - 0.18, booth_y - 0.62, 0.82), (1.42, 0.3, 0.38), booth_wall, 0.018)
        for bollard in range(3):
            bx = booth_x - 0.6 + bollard * 0.6
            add_cylinder("Security booth protective bollard", (bx, booth_front - 0.58, 0.48), 0.075, 0.9, booth_trim)
            add_cylinder("Security booth bollard reflective band", (bx, booth_front - 0.58, 0.72), 0.079, 0.12, accent)
    if "loading-docks" in selected:
        # Building-attached loading bay blockouts; each dock component is editable.
        dock_concrete = material("Loading dock concrete", (0.38, 0.4, 0.42), roughness=0.82)
        dock_metal = material("Loading dock galvanized steel", (0.42, 0.47, 0.5), metallic=0.72, roughness=0.4)
        dock_dark = material("Loading dock rubber bumpers", (0.045, 0.05, 0.055), roughness=0.88)
        footprint_x = min(width * spacing * 0.55, 12.0)
        footprint_y = min(depth * spacing * 0.55, 12.0)
        dock_width = min(2.8, max(1.8, footprint_x * 0.34))
        dock_front_y = -footprint_y / 2 - 1.25
        dock_z = 0.92
        add_cube("Loading dock raised platform", (0, dock_front_y, dock_z), (dock_width + 0.8, 2.4, 1.55), dock_concrete, 0.045)
        add_cube("Loading dock top slab", (0, dock_front_y - 0.06, 1.72), (dock_width + 1.0, 2.55, 0.16), dock_concrete, 0.025)
        # Roll-up door and frame are separate so the opening can be resized.
        door_y = -footprint_y / 2 - 0.13
        add_cube("Loading bay roll-up door", (0, door_y, 2.55), (dock_width, 0.12, 2.45), dock_metal, 0.025)
        for side in (-1, 1):
            add_cube("Loading bay door guide rail", (side * dock_width / 2, door_y - 0.08, 2.55), (0.12, 0.16, 2.65), dock_dark, 0.018)
            add_cube("Loading dock rubber bumper", (side * (dock_width / 2 + 0.18), dock_front_y - 1.18, 1.02), (0.18, 0.18, 0.82), dock_dark, 0.035)
        add_cube("Loading dock leveler plate", (0, dock_front_y - 1.42, 0.98), (dock_width * 0.72, 0.92, 0.12), dock_metal, 0.02)
        # Short access stair at one end of the raised platform.
        stair_x = dock_width / 2 + 0.9
        for step in range(4):
            add_cube("Loading dock access stair", (stair_x, dock_front_y + 0.72 - step * 0.42, 0.18 + step * 0.22), (0.82, 0.46, 0.36 + step * 0.44), dock_concrete, 0.02)
    if "traffic-lights" in selected:
        # Four editable traffic-signal assemblies around the central road junction.
        signal_red = material("Traffic signal red", (0.8, 0.035, 0.025), roughness=0.38)
        signal_amber = material("Traffic signal amber", (1.0, 0.48, 0.025), roughness=0.38)
        signal_green = material("Traffic signal green", (0.035, 0.62, 0.12), roughness=0.38)
        sidewalk = max(0.6, spacing * 0.22)
        signal_x = width * spacing / 2 - sidewalk / 2
        signal_y = depth * spacing / 2 - sidewalk / 2
        for side_x in (-1, 1):
            for side_y in (-1, 1):
                x = side_x * signal_x
                y = side_y * signal_y
                add_cylinder("Traffic signal pole", (x, y, 1.35), 0.055, 2.45, dark)
                head_x = x - side_x * 0.18
                head_y = y - side_y * 0.18
                add_cube("Traffic signal housing", (head_x, head_y, 2.65), (0.34, 0.24, 0.78), dark, 0.045)
                lens_y = head_y - side_y * 0.135
                for z, label, lens_mat in ((2.9, "Red", signal_red), (2.65, "Amber", signal_amber), (2.4, "Green", signal_green)):
                    add_cube("Traffic signal %s lens" % label, (head_x, lens_y, z), (0.16, 0.035, 0.16), lens_mat, 0.025)
    if "ramps" in selected:
        ramp_length = min(max(spacing * 1.5, 1.5), 5.0)
        ramp = add_cube("Access ramp blockout", (0, -depth * spacing * 0.32, 0.38), (min(spacing, 2.0), ramp_length, 0.18), accent, 0.02)
        ramp.rotation_euler[0] = math.radians(-8.0)
    if "terrain" in selected:
        for x in range(width):
            for y in range(depth):
                # Deterministic low-poly elevation variation; keep the walkable grid bounded.
                elevation = 0.18 + 0.22 * (1 + math.sin(x * 0.7) * math.cos(y * 0.55))
                add_cube("Terrain tile %02d_%02d" % (x, y), ((x - width / 2) * spacing, (y - depth / 2) * spacing, -0.08 + elevation / 2), (spacing - 0.08, spacing - 0.08, elevation), concrete, 0.025)
    if "building" in selected or "rooms" in selected:
        footprint_x = min(width * spacing * 0.55, 12.0)
        footprint_y = min(depth * spacing * 0.55, 12.0)
        floor_z = 0.18
        building_height = min(wall_height, 5.0)
        floors = spec.get("buildingFloors", 1)
        if isinstance(floors, bool) or not isinstance(floors, int) or floors < 1 or floors > 5:
            raise ValueError("buildingFloors must be an integer from 1 to 5.")
        add_cube("Building foundation", (0, 0, floor_z), (footprint_x, footprint_y, 0.3), concrete, 0.04)
        wall = 0.18
        for level in range(floors):
            base_z = floor_z + 0.15 + level * building_height
            center_z = base_z + building_height / 2
            add_cube("Floor %02d slab" % (level + 1), (0, 0, base_z), (footprint_x, footprint_y, 0.16), concrete, 0.02)
            add_cube("Floor %02d rear wall" % (level + 1), (0, footprint_y / 2, center_z), (footprint_x, wall, building_height), dark)
            for side in (-1, 1):
                add_cube("Floor %02d side wall" % (level + 1), (side * footprint_x / 2, 0, center_z), (wall, footprint_y, building_height), dark)
            if "doors" in selected and level == 0:
                for side in (-1, 1):
                    add_cube("Front wall door jamb", (side * 0.65, -footprint_y / 2, base_z + building_height * 0.32), (0.16, wall, building_height * 0.64), dark)
                add_cube("Front wall lintel", (0, -footprint_y / 2, base_z + building_height * 0.86), (1.45, wall, building_height * 0.28), dark)
                add_cube("Door leaf blockout", (0, -footprint_y / 2 + 0.05, base_z + building_height * 0.31), (1.05, 0.07, building_height * 0.62), accent)
            else:
                add_cube("Floor %02d front wall" % (level + 1), (0, -footprint_y / 2, center_z), (footprint_x, wall, building_height), dark)
            if "windows" in selected:
                for side in (-1, 1):
                    for x in (-footprint_x * 0.28, footprint_x * 0.28):
                        add_cube("Floor %02d window marker" % (level + 1), (x, side * (footprint_y / 2 + 0.02), base_z + building_height * 0.62), (footprint_x * 0.16, 0.06, building_height * 0.22), accent)
            if "rooms" in selected:
                add_cube("Floor %02d interior partition" % (level + 1), (0, 0, center_z), (0.14, footprint_y * 0.7, building_height), dark)
                add_cube("Floor %02d cross partition" % (level + 1), (footprint_x * 0.22, footprint_y * 0.18, center_z), (footprint_x * 0.42, 0.14, building_height), dark)
        if "roof" in selected:
            roof_z = floor_z + 0.15 + floors * building_height
            add_cube("Building roof slab", (0, 0, roof_z), (footprint_x + 0.35, footprint_y + 0.35, 0.24), accent, 0.04)
            add_cube("Roof parapet front", (0, -footprint_y / 2, roof_z + 0.35), (footprint_x, 0.12, 0.45), dark)
            add_cube("Roof parapet rear", (0, footprint_y / 2, roof_z + 0.35), (footprint_x, 0.12, 0.45), dark)
    if "stairs" in selected:
        step_count = 6
        step_width = min(width * spacing * 0.3, 3.0)
        step_depth = 0.32
        for step in range(step_count):
            add_cube("Building stair step %02d" % (step + 1), (0, -depth * spacing * 0.28 + step * step_depth, 0.12 + (step + 1) * 0.18 / 2), (step_width, step_depth, (step + 1) * 0.18), accent, 0.015)


def _bounded_dimension(spec, key, default, minimum=0.1, maximum=3.0):
    value = spec.get(key, default)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < minimum or value > maximum:
        raise ValueError(key + " must be a finite number from %.2f to %.2f." % (minimum, maximum))
    return float(value)


def build_clothing_blockout(spec, mats):
    fabric, trim, dark = mats
    torso_width = _bounded_dimension(spec, "torsoWidth", 0.8)
    torso_depth = _bounded_dimension(spec, "torsoDepth", 0.42)
    torso_height = _bounded_dimension(spec, "torsoHeight", 1.0)
    sleeve_length = _bounded_dimension(spec, "sleeveLength", 0.72)
    sleeve_depth = _bounded_dimension(spec, "sleeveDepth", 0.34)
    torso_bottom = 1.2 - torso_height / 2
    torso_top = 1.2 + torso_height / 2
    clothing_style = spec.get("clothingStyle", "shirt")
    if not isinstance(clothing_style, str) or clothing_style not in {"shirt", "hoodie", "jacket", "vest"}:
        raise ValueError("clothingStyle must be shirt, hoodie, jacket, or vest.")
    open_front = clothing_style == "jacket"
    add_cube("Wearable torso blockout", (0, 0, 1.2), (torso_width, torso_depth, torso_height), fabric, min(0.12, min(torso_width, torso_depth, torso_height) * 0.2))
    panel_width = torso_width * (0.24 if open_front else 0.52)
    panel_height = torso_height * 0.58
    panel_y = -torso_depth / 2 - 0.025
    if open_front:
        for side in (-1, 1):
            add_cube("Jacket front panel", (side * torso_width * 0.25, panel_y, 1.2 + torso_height * 0.05), (panel_width, 0.045, panel_height), trim, 0.025)
        add_cube("Jacket zipper strip", (0, panel_y - 0.025, 1.2), (0.035, 0.025, torso_height * 0.62), dark, 0.008)
    else:
        add_cube("Wearable front panel", (0, panel_y, 1.2 + torso_height * 0.05), (panel_width, 0.045, panel_height), trim, 0.025)
    sleeve_x = torso_width / 2 + sleeve_length / 2 - 0.04
    sleeve_z = torso_top - min(0.18, torso_height * 0.18)
    cuff_z = sleeve_z - sleeve_length * 0.46
    if clothing_style != "vest":
        for side in (-1, 1):
            add_cube("Wearable sleeve", (side * sleeve_x, 0, sleeve_z), (sleeve_length, sleeve_depth, sleeve_depth), fabric, min(0.1, sleeve_depth * 0.25))
            add_cube("Wearable cuff", (side * (torso_width / 2 + sleeve_length - 0.04), 0, cuff_z), (0.12, sleeve_depth * 1.04, sleeve_depth * 1.04), dark, 0.025)
    if clothing_style == "hoodie":
        add_cube("Hood blockout", (0, torso_depth * 0.38, torso_top + torso_height * 0.12), (torso_width * 0.52, torso_depth * 0.72, torso_height * 0.34), fabric, 0.12)
        for side in (-1, 1):
            add_cube("Hood drawstring", (side * torso_width * 0.12, panel_y - 0.035, torso_top - torso_height * 0.18), (0.018, 0.018, torso_height * 0.24), dark, 0.008)
    if clothing_style in {"hoodie", "jacket", "vest"}:
        for side in (-1, 1):
            add_cube("Lower front pocket", (side * torso_width * 0.27, panel_y - 0.025, 1.2 - torso_height * 0.22), (torso_width * 0.28, 0.035, torso_height * 0.16), trim, 0.025)


def build_generic_prop(spec, mats):
    base, accent, dark = mats
    add_cube("Prop main body", (0, 0, 0.8), (1.2, 0.7, 0.8), base)
    add_cube("Prop accent", (0, -0.36, 0.85), (0.6, 0.035, 0.28), accent)
    add_cube("Prop base", (0, 0, 0.25), (1.4, 0.85, 0.15), dark)


def build_foliage(spec, mats):
    trunk, leaves, accent = mats
    add_cylinder("Tree trunk", (0, 0, 1.0), 0.16, 2.0, trunk)
    for x, y, z, radius in [(0, 0, 2.2, 0.85), (-0.45, 0.1, 1.9, 0.55), (0.45, -0.1, 1.95, 0.58)]:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=radius, location=(x, y, z))
        bpy.context.object.name = "Foliage canopy"
        bpy.context.object.data.materials.append(leaves)


def build_vehicle_part(spec, mats):
    body, trim, rubber = mats
    length = _bounded_dimension(spec, "vehicleLength", 2.2, 0.5, 8.0)
    width = _bounded_dimension(spec, "vehicleWidth", 1.1, 0.5, 8.0)
    height = _bounded_dimension(spec, "vehicleHeight", 0.55, 0.2, 4.0)
    wheel_radius = _bounded_dimension(spec, "wheelRadius", 0.24, 0.1, 1.5)
    allowed = {"body", "cabin", "wheels", "doors", "hood", "bumpers", "spoiler", "lights"}
    components = spec.get("vehicleComponents", sorted(allowed))
    if not isinstance(components, list) or not components or len(components) > len(allowed) or any(not isinstance(part, str) or part not in allowed for part in components) or len(set(components)) != len(components):
        raise ValueError("vehicleComponents must be a non-empty unique list of supported vehicle parts.")
    selected = set(components)
    wheel_z = max(wheel_radius + 0.08, height * 0.42)
    body_z = wheel_z + height * 0.45
    if "body" in selected:
        add_cube("Vehicle chassis body blockout", (0, 0, body_z), (length, width, height), body, min(0.12, height * 0.2))
    if "cabin" in selected:
        add_cube("Vehicle cabin blockout", (length * 0.04, 0, wheel_z + height * 1.05), (length * 0.5, width * 0.86, height * 0.64), trim, min(0.12, height * 0.18))
    if "wheels" in selected:
        for x in (-length * 0.32, length * 0.32):
            for y in (-width * 0.5, width * 0.5):
                bpy.ops.mesh.primitive_torus_add(major_radius=wheel_radius, minor_radius=wheel_radius * 0.38, major_segments=20, minor_segments=10, location=(x, y, wheel_z), rotation=(math.pi / 2, 0, 0))
                bpy.context.object.name = "Vehicle wheel placeholder"
                bpy.context.object.data.materials.append(rubber)
    if "doors" in selected:
        for side in (-1, 1):
            add_cube("Vehicle side door blockout", (0, side * (width * 0.5 + 0.025), body_z + height * 0.12), (length * 0.34, 0.045, height * 0.62), trim, 0.025)
    if "hood" in selected:
        add_cube("Vehicle hood blockout", (-length * 0.36, 0, body_z + height * 0.58), (length * 0.25, width * 0.88, height * 0.16), trim, 0.04)
    if "bumpers" in selected:
        for x in (-length * 0.51, length * 0.51):
            add_cube("Vehicle bumper blockout", (x, 0, body_z - height * 0.2), (length * 0.07, width * 1.04, height * 0.22), rubber, 0.035)
    if "spoiler" in selected:
        add_cube("Vehicle spoiler wing", (length * 0.43, 0, wheel_z + height * 1.2), (length * 0.16, width * 0.9, 0.07), trim, 0.025)
        for side in (-1, 1):
            add_cube("Vehicle spoiler support", (length * 0.43, side * width * 0.28, wheel_z + height * 1.08), (0.06, 0.06, height * 0.25), rubber, 0.015)
    if "lights" in selected:
        for side in (-1, 1):
            add_cube("Vehicle headlight blockout", (-length * 0.505, side * width * 0.32, body_z + height * 0.22), (0.035, width * 0.18, height * 0.16), trim, 0.015)


def build_accessory(spec, mats):
    base, accent, dark = mats
    accessory_type = spec.get("accessoryType", "bag")
    if not isinstance(accessory_type, str) or accessory_type not in {"bag", "backpack", "mask", "shoe", "cap"}:
        raise ValueError("accessoryType must be bag, backpack, mask, shoe, or cap.")
    width = _bounded_dimension(spec, "accessoryWidth", 0.65, 0.1, 2.5)
    height = _bounded_dimension(spec, "accessoryHeight", 0.85, 0.1, 2.5)
    depth = _bounded_dimension(spec, "accessoryDepth", 0.3, 0.1, 2.5)
    if accessory_type in {"bag", "backpack"}:
        add_cube("Accessory main body", (0, 0, 0.8), (width, depth, height), base, min(0.12, depth * 0.25))
        add_cube("Accessory front pocket", (0, -depth / 2 - 0.025, 0.8), (width * 0.62, 0.05, height * 0.34), accent, 0.035)
        add_cube("Accessory top flap", (0, -depth / 2 - 0.045, 0.8 + height * 0.28), (width * 0.72, 0.045, height * 0.18), dark, 0.025)
        if accessory_type == "backpack":
            for side in (-1, 1):
                add_cube("Backpack shoulder strap", (side * width * 0.38, depth * 0.56, 0.92), (width * 0.16, 0.09, height * 0.9), dark, 0.035)
    elif accessory_type == "mask":
        add_cube("Mask shell blockout", (0, 0, 1.0), (width, 0.22, height * 0.62), base, 0.09)
        add_cube("Mask front panel", (0, -0.125, 1.0), (width * 0.66, 0.035, height * 0.3), accent, 0.025)
        for side in (-1, 1):
            add_cube("Mask side strap", (side * width * 0.62, 0.04, 1.0), (width * 0.22, 0.07, 0.09), dark, 0.025)
    elif accessory_type == "shoe":
        add_cube("Shoe upper blockout", (0, 0, 0.62), (width, depth, height * 0.58), base, 0.1)
        add_cube("Shoe sole", (0, -0.015, 0.8 - height * 0.34), (width * 1.04, depth * 1.04, 0.1), dark, 0.025)
        add_cube("Shoe toe panel", (0, -depth * 0.36, 0.65), (width * 0.72, depth * 0.24, height * 0.2), accent, 0.035)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1, location=(0, 0, 1.0))
        crown = bpy.context.object
        crown.name = "Cap crown blockout"
        crown.scale = (width * 0.52, depth * 0.52, height * 0.42)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        crown.data.materials.append(base)
        for polygon in crown.data.polygons:
            polygon.use_smooth = True
        add_cube("Cap brim", (0, -depth * 0.42, 0.83), (width * 0.9, depth * 0.48, 0.08), dark, 0.035)
        add_cube("Cap front patch", (0, -depth * 0.53, 1.0), (width * 0.3, 0.025, height * 0.16), accent, 0.02)


def _vector3(value, label, minimum=-100.0, maximum=100.0):
    if not isinstance(value, list) or len(value) != 3:
        raise ValueError(label + " must be a three-number array.")
    result = []
    for number in value:
        if isinstance(number, bool) or not isinstance(number, (int, float)) or not math.isfinite(number) or number < minimum or number > maximum:
            raise ValueError(label + " contains an invalid or out-of-range number.")
        result.append(float(number))
    return result


def build_custom_components(components, mats):
    """Build user-requested compositions from a small allowlisted primitive vocabulary."""
    if not isinstance(components, list) or not components or len(components) > 256:
        raise ValueError("components must be a non-empty array containing at most 256 items.")
    for index, component in enumerate(components):
        if not isinstance(component, dict):
            raise ValueError("Each component must be a JSON object.")
        kind = component.get("type")
        if not isinstance(kind, str) or kind not in {"cube", "cylinder", "sphere", "torus", "cone", "plane", "capsule", "icosphere"}:
            raise ValueError("Unsupported component primitive at index %d." % index)
        name = component.get("name", "Asset part %03d" % (index + 1))
        if not isinstance(name, str) or not name.strip() or len(name) > 80:
            raise ValueError("Component name must be 1–80 characters.")
        assembly = component.get("assembly", "Main")
        if not isinstance(assembly, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 _.-]{0,47}", assembly):
            raise ValueError("Component assembly must be 1–48 safe characters.")
        location = _vector3(component.get("location", [0, 0, 0]), "component location")
        rotation = _vector3(component.get("rotation", [0, 0, 0]), "component rotation", -6.284, 6.284)
        material_index = component.get("material", 0)
        if isinstance(material_index, bool) or not isinstance(material_index, int) or material_index < 0 or material_index >= len(mats):
            raise ValueError("Component material index must be 0, 1, or 2.")
        mat = mats[material_index]
        smooth = component.get("smooth", kind in {"cylinder", "sphere", "capsule", "icosphere", "cone", "torus"})
        if not isinstance(smooth, bool):
            raise ValueError("Component smooth must be true or false.")
        if kind == "cube":
            scale = _vector3(component.get("scale", [1, 1, 1]), "component scale", 0.01, 100.0)
            bevel = component.get("bevel", min(0.04, min(scale) * 0.08))
            if isinstance(bevel, bool) or not isinstance(bevel, (int, float)) or not math.isfinite(bevel) or bevel < 0 or bevel > min(scale) * 0.5:
                raise ValueError("Cube bevel must be non-negative and no greater than half its smallest dimension.")
            obj = add_cube(name, location, scale, mat, float(bevel))
        elif kind == "cylinder":
            radius = component.get("radius", 0.5)
            depth = component.get("depth", 1.0)
            if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v <= 0 or v > 50 for v in (radius, depth)):
                raise ValueError("Cylinder radius and depth must be positive and no greater than 50.")
            obj = add_cylinder(name, location, float(radius), float(depth), mat)
        elif kind == "sphere":
            radius = component.get("radius", 0.5)
            if isinstance(radius, bool) or not isinstance(radius, (int, float)) or not math.isfinite(radius) or radius <= 0 or radius > 50:
                raise ValueError("Sphere radius must be positive and no greater than 50.")
            bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=float(radius), location=location)
            obj = bpy.context.object
            obj.data.materials.append(mat)
        elif kind == "capsule":
            radius = component.get("radius", 0.5)
            scale = _vector3(component.get("scale", [1.0, 1.0, 1.8]), "capsule scale", 0.01, 100.0)
            if isinstance(radius, bool) or not isinstance(radius, (int, float)) or not math.isfinite(radius) or radius <= 0 or radius > 25:
                raise ValueError("Capsule radius must be positive and no greater than 25.")
            bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=float(radius), location=location)
            obj = bpy.context.object
            obj.scale = scale
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            obj.data.materials.append(mat)
        elif kind == "icosphere":
            radius = component.get("radius", 0.5)
            subdivisions = component.get("subdivisions", 2)
            if isinstance(radius, bool) or not isinstance(radius, (int, float)) or not math.isfinite(radius) or radius <= 0 or radius > 50:
                raise ValueError("Icosphere radius must be positive and no greater than 50.")
            if isinstance(subdivisions, bool) or not isinstance(subdivisions, int) or subdivisions < 1 or subdivisions > 4:
                raise ValueError("Icosphere subdivisions must be an integer from 1 to 4.")
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=float(radius), location=location)
            obj = bpy.context.object
            obj.data.materials.append(mat)
        elif kind == "cone":
            radius = component.get("radius", 0.5)
            depth = component.get("depth", 1.0)
            vertices = component.get("vertices", 24)
            if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v <= 0 or v > 50 for v in (radius, depth)):
                raise ValueError("Cone radius and depth must be positive and no greater than 50.")
            if isinstance(vertices, bool) or not isinstance(vertices, int) or vertices < 3 or vertices > 128:
                raise ValueError("Cone vertices must be an integer from 3 to 128.")
            bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=float(radius), radius2=0.0, depth=float(depth), location=location)
            obj = bpy.context.object
            obj.data.materials.append(mat)
        elif kind == "plane":
            size = component.get("size", 1.0)
            if isinstance(size, bool) or not isinstance(size, (int, float)) or not math.isfinite(size) or size <= 0 or size > 100:
                raise ValueError("Plane size must be positive and no greater than 100.")
            bpy.ops.mesh.primitive_plane_add(size=float(size), location=location)
            obj = bpy.context.object
            obj.data.materials.append(mat)
        else:
            major_radius = component.get("majorRadius", 0.5)
            minor_radius = component.get("minorRadius", 0.08)
            if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v <= 0 or v > 25 for v in (major_radius, minor_radius)):
                raise ValueError("Torus radii must be positive and no greater than 25.")
            bpy.ops.mesh.primitive_torus_add(major_radius=float(major_radius), minor_radius=float(minor_radius), major_segments=24, minor_segments=12, location=location)
            obj = bpy.context.object
            obj.data.materials.append(mat)
        obj.name = name
        obj.rotation_euler = rotation
        if obj.type == "MESH":
            for polygon in obj.data.polygons:
                polygon.use_smooth = smooth
        collection_name = "Wicked Assembly - " + assembly
        collection = bpy.data.collections.get(collection_name)
        if collection is None:
            collection = bpy.data.collections.new(collection_name)
            bpy.context.scene.collection.children.link(collection)
        for existing_collection in list(obj.users_collection):
            existing_collection.objects.unlink(obj)
        collection.objects.link(obj)
        obj["wicked_assembly"] = assembly


def setup_preview():
    scene = bpy.context.scene
    bpy.ops.object.camera_add(location=(5.5, -7.5, 5.2))
    camera = bpy.context.object
    camera.name = "Wicked preview camera"
    camera.rotation_euler = (Vector((0, 0, 0.9)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = 52
    scene.camera = camera
    bpy.ops.object.light_add(type="AREA", location=(1.5, -4.0, 6.0))
    key = bpy.context.object
    key.name = "Wicked key light"
    key.data.energy = 950
    key.data.shape = "DISK"
    key.data.size = 5
    key.rotation_euler = (Vector((0, 0, 0.8)) - key.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.light_add(type="AREA", location=(-4.0, 1.5, 3.5))
    fill = bpy.context.object
    fill.name = "Wicked fill light"
    fill.data.energy = 450
    fill.data.size = 4
    fill.rotation_euler = (Vector((0, 0, 0.8)) - fill.location).to_track_quat("-Z", "Y").to_euler()
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.resolution_percentage = 75
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.world.color = (0.035, 0.045, 0.06)


def generate_smart_uvs(objects):
    """Create a usable first-pass UV map per mesh; artists should still inspect seams and packing."""
    warnings = []
    for obj in objects:
        if obj.type != "MESH" or obj.data.uv_layers:
            continue
        try:
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project(island_margin=0.02)
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception as exc:
            try:
                if bpy.context.object and bpy.context.object.mode != "OBJECT":
                    bpy.ops.object.mode_set(mode="OBJECT")
            except Exception:
                pass
            warnings.append("UV unwrap failed for " + obj.name[:80] + ": " + str(exc)[:160])
    bpy.ops.object.select_all(action="DESELECT")
    return warnings


def fit_preview_camera(camera, objects):
    bounds = []
    for obj in objects:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            bounds.append(obj.matrix_world @ Vector(corner))
    if not bounds:
        return
    minimum = Vector((min(v.x for v in bounds), min(v.y for v in bounds), min(v.z for v in bounds)))
    maximum = Vector((max(v.x for v in bounds), max(v.y for v in bounds), max(v.z for v in bounds)))
    center = (minimum + maximum) * 0.5
    extent = maximum - minimum
    span = max(extent.x, extent.y, extent.z, 1.0)
    direction = Vector((1.0, -1.35, 0.9)).normalized()
    camera.location = center + direction * span * 2.35
    camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = 52
    camera.data.clip_end = max(100.0, span * 8.0)


def render_turntable_previews(camera, objects, output, stem):
    """Render four consistent orbit angles for quick visual review."""
    bounds = []
    for obj in objects:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            bounds.append(obj.matrix_world @ Vector(corner))
    if not bounds:
        return []
    minimum = Vector((min(v.x for v in bounds), min(v.y for v in bounds), min(v.z for v in bounds)))
    maximum = Vector((max(v.x for v in bounds), max(v.y for v in bounds), max(v.z for v in bounds)))
    center = (minimum + maximum) * 0.5
    original_location = camera.location.copy()
    original_rotation = camera.rotation_euler.copy()
    dx = original_location.x - center.x
    dy = original_location.y - center.y
    dz = original_location.z - center.z
    rendered = []
    try:
        for index, degrees in enumerate((0, 90, 180, 270), start=1):
            angle = math.radians(degrees)
            camera.location = (
                center.x + dx * math.cos(angle) - dy * math.sin(angle),
                center.y + dx * math.sin(angle) + dy * math.cos(angle),
                center.z + dz,
            )
            camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
            path = output / (stem + "-turntable-%02d.png" % index)
            bpy.context.scene.render.filepath = str(path)
            bpy.ops.render.render(write_still=True)
            rendered.append(path.name)
    finally:
        camera.location = original_location
        camera.rotation_euler = original_rotation
    return rendered


def create_collision_proxies(objects):
    """Create editable, non-rendering bounding-box helpers for target-engine collision setup."""
    collection = bpy.data.collections.new("Wicked Collision Proxies")
    bpy.context.scene.collection.children.link(collection)
    created = []
    for obj in objects:
        if obj.type != "MESH" or obj.get("wicked_collision_proxy", False):
            continue
        dimensions = tuple(max(float(value), 0.01) for value in obj.dimensions)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=obj.location)
        proxy = bpy.context.object
        proxy.name = "WICKED_COLLISION_" + obj.name[:48]
        proxy.dimensions = dimensions
        proxy.rotation_euler = obj.rotation_euler.copy()
        proxy.display_type = "WIRE"
        proxy.hide_render = True
        proxy["wicked_collision_proxy"] = True
        proxy["wicked_collision_source"] = obj.name[:128]
        for existing in list(proxy.users_collection):
            existing.objects.unlink(proxy)
        collection.objects.link(proxy)
        created.append(proxy)
    bpy.ops.object.select_all(action="DESELECT")
    return created


def create_lod_blockouts(objects):
    """Create separate, non-destructive LOD copies with live Decimate modifiers."""
    collection = bpy.data.collections.new("Wicked LOD Blockouts")
    bpy.context.scene.collection.children.link(collection)
    created = []
    for source in objects:
        if source.type != "MESH" or source.get("wicked_collision_proxy", False) or source.get("wicked_lod_level"):
            continue
        for level, ratio in ((1, 0.5), (2, 0.25)):
            lod = source.copy()
            lod.data = source.data.copy()
            lod.name = source.name[:48] + "_LOD" + str(level)
            collection.objects.link(lod)
            lod["wicked_lod_level"] = level
            lod["wicked_lod_source"] = source.name[:128]
            lod["wicked_lod_target_ratio"] = ratio
            lod.hide_render = True
            modifier = lod.modifiers.new("Wicked LOD" + str(level) + " Decimate", "DECIMATE")
            modifier.ratio = ratio
            modifier.show_viewport = True
            modifier.show_render = False
            created.append(lod)
    bpy.ops.object.select_all(action="DESELECT")
    return created


TARGET_EXPORT_PROFILES = {
    "roblox": {
        "handoff": ["FBX", "GLB"],
        "scalePolicy": "Preserve Blender scene scale; confirm studs and object dimensions in Roblox Studio.",
        "checks": ["Studio import result", "mesh and texture budgets for the current asset type", "pivot/origin", "collision fidelity", "avatar attachment rules when applicable", "private-place test"],
    },
    "fivem": {
        "handoff": ["FBX", "GLB", "BLEND"],
        "scalePolicy": "Preserve source dimensions; perform GTA unit conversion in the reviewed Sollumz workflow.",
        "checks": ["Blender/Sollumz version compatibility", "drawable and archetype setup", "collision bounds", "LODs", "texture dictionary", "CodeWalker inspection", "private FXServer resource test"],
    },
    "rust": {
        "handoff": ["FBX", "GLB", "BLEND"],
        "scalePolicy": "Preserve source dimensions; confirm project units and import scale in the authorized Unity pipeline.",
        "checks": ["Unity project version", "material/shader compatibility", "mesh and texture budgets", "colliders", "LODs", "private modded-server test"],
    },
    "unity": {
        "handoff": ["FBX", "GLB", "BLEND"],
        "scalePolicy": "Preserve source dimensions; confirm project unit and import scale in Unity.",
        "checks": ["project version", "materials and shaders", "pivot/origin", "colliders", "LODs", "prefab setup", "build validation"],
    },
    "unreal": {
        "handoff": ["FBX", "GLB", "BLEND"],
        "scalePolicy": "Preserve source dimensions; confirm Unreal import scale and project conventions.",
        "checks": ["engine version", "materials and texture compression", "pivot/origin", "collision naming", "LODs or Nanite suitability", "sockets where needed", "package/build validation"],
    },
    "generic": {
        "handoff": ["FBX", "GLB", "BLEND"],
        "scalePolicy": "Preserve source dimensions; target engine units are unspecified.",
        "checks": ["target engine units", "mesh and texture budgets", "materials", "UVs", "collision", "LODs", "engine import"],
    },
}


def build_target_export_profile(target):
    """Return review guidance only; do not silently rescale or claim native game packaging."""
    if target not in TARGET_EXPORT_PROFILES:
        raise ValueError("Unsupported target export profile.")
    profile = TARGET_EXPORT_PROFILES[target]
    return {
        "target": target,
        "handoffFormats": list(profile["handoff"]),
        "scalePolicy": profile["scalePolicy"],
        "requiredReviewChecks": list(profile["checks"]),
        "nativeGamePackageGenerated": False,
        "status": "editor_validation_required",
    }


def export_mesh_group(objects, output, stem, suffix, warnings):
    """Export one explicit mesh group to FBX and GLB without mixing base, collision, or LOD meshes."""
    meshes = [obj for obj in objects if obj and obj.type == "MESH"]
    if not meshes:
        return []
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    exported = []
    fbx_name = stem + suffix + ".fbx"
    glb_name = stem + suffix + ".glb"
    try:
        bpy.ops.export_scene.fbx(
            filepath=str(output / fbx_name),
            use_selection=True,
            apply_scale_options="FBX_SCALE_ALL",
            bake_space_transform=False,
            use_mesh_modifiers=True,
        )
        exported.append(fbx_name)
    except Exception as exc:
        warnings.append(suffix + " FBX exporter unavailable: " + str(exc)[:200])
    try:
        bpy.ops.export_scene.gltf(
            filepath=str(output / glb_name),
            export_format="GLB",
            use_selection=True,
        )
        exported.append(glb_name)
    except Exception as exc:
        warnings.append(suffix + " GLB exporter unavailable: " + str(exc)[:200])
    return exported


def build_geometry_report(objects):
    meshes = [obj for obj in objects if obj.type == "MESH" and not obj.get("wicked_collision_proxy", False) and not obj.get("wicked_lod_level")]
    collision_proxy_count = sum(1 for obj in objects if obj.type == "MESH" and obj.get("wicked_collision_proxy", False))
    lod_reports = [{
        "name": obj.name[:128], "source": obj.get("wicked_lod_source", ""),
        "level": int(obj.get("wicked_lod_level", 0)),
        "targetRatio": float(obj.get("wicked_lod_target_ratio", 1.0)),
        "basePolygons": len(obj.data.polygons),
    } for obj in objects if obj.type == "MESH" and obj.get("wicked_lod_level")]
    vertices = sum(len(obj.data.vertices) for obj in meshes)
    polygons = sum(len(obj.data.polygons) for obj in meshes)
    material_names = sorted({slot.material.name for obj in meshes for slot in obj.material_slots if slot.material})
    uv_meshes = sum(1 for obj in meshes if len(obj.data.uv_layers) > 0)
    bounds = []
    for obj in meshes:
        for corner in obj.bound_box:
            bounds.append(obj.matrix_world @ Vector(corner))
    dimensions = None
    if bounds:
        minimum = Vector((min(v.x for v in bounds), min(v.y for v in bounds), min(v.z for v in bounds)))
        maximum = Vector((max(v.x for v in bounds), max(v.y for v in bounds), max(v.z for v in bounds)))
        dimensions = [round(float(v), 4) for v in (maximum - minimum)]
    object_reports = []
    for obj in meshes:
        object_materials = sorted({slot.material.name for slot in obj.material_slots if slot.material})
        object_warnings = []
        if not object_materials:
            object_warnings.append("No material assigned.")
        if len(obj.data.polygons) > 10000:
            object_warnings.append("More than 10,000 polygons; review target-specific budgets and LODs.")
        object_reports.append({
            "name": obj.name[:128],
            "vertices": len(obj.data.vertices),
            "polygons": len(obj.data.polygons),
            "materials": object_materials,
            "hasUVMap": len(obj.data.uv_layers) > 0,
            "dimensions": [round(float(value), 4) for value in obj.dimensions],
            "warnings": object_warnings,
        })
    warnings = []
    if not meshes:
        warnings.append("No mesh objects were generated.")
    if meshes and uv_meshes != len(meshes):
        warnings.append("One or more mesh objects have no UV map; create and inspect UVs before texturing/export.")
    if meshes and not material_names:
        warnings.append("No material slots were found.")
    if polygons > 50000:
        warnings.append("Blockout exceeds 50,000 base mesh polygons; review target-specific budgets and add LODs.")
    return {
        "meshObjects": len(meshes), "collisionProxyObjects": collision_proxy_count, "lodBlockouts": lod_reports, "vertices": vertices, "polygons": polygons,
        "uvMappedMeshObjects": uv_meshes, "materialNames": material_names, "objects": object_reports,
        "dimensions": dimensions, "warnings": warnings,
        "status": "blockout_review_required",
    }



def apply_pbr_material_spec(spec, spec_directory, objects):
    """Apply reviewed image maps to Principled BSDF materials; all paths stay under the spec directory."""
    requests = spec.get("pbrMaterials", [])
    if not isinstance(requests, list) or len(requests) > 64:
        raise ValueError("pbrMaterials must be an array containing at most 64 materials.")
    report = []
    allowed_maps = {"baseColor", "normal", "roughness", "metallic", "ambientOcclusion", "height", "emissive"}
    non_color = {"normal", "roughness", "metallic", "ambientOcclusion", "height"}
    eligible_objects = [obj for obj in objects if obj.type == "MESH" and not obj.get("wicked_collision_proxy", False) and not obj.get("wicked_lod_level")]
    if not eligible_objects and requests:
        raise ValueError("PBR materials require at least one eligible visual mesh.")
    assigned_names = set()
    for item in requests:
        if not isinstance(item, dict):
            raise ValueError("Each PBR material request must be an object.")
        requested_objects = item.get("objectNames")
        if requested_objects is None:
            if len(requests) != 1:
                raise ValueError("Multiple PBR materials must specify objectNames to avoid ambiguous assignments.")
            target_objects = eligible_objects
        else:
            if not isinstance(requested_objects, list) or not requested_objects or len(requested_objects) > 256:
                raise ValueError("objectNames must be a non-empty array of eligible mesh names.")
            if any(not isinstance(value, str) or not value.strip() or len(value) > 128 or re.search(r"[\\/\x00]", value) for value in requested_objects):
                raise ValueError("objectNames entries must be safe non-empty mesh names no longer than 128 characters.")
            if len(set(requested_objects)) != len(requested_objects):
                raise ValueError("objectNames cannot contain duplicates.")
            by_name = {obj.name: obj for obj in eligible_objects}
            missing = [value for value in requested_objects if value not in by_name]
            if missing:
                raise ValueError("PBR material references an unknown or ineligible mesh: " + missing[0][:128])
            target_objects = [by_name[value] for value in requested_objects]
            overlap = assigned_names.intersection(requested_objects)
            if overlap:
                raise ValueError("A mesh cannot be assigned to multiple PBR material requests: " + sorted(overlap)[0][:128])
            assigned_names.update(requested_objects)
        name = item.get("name")
        if not isinstance(name, str) or not name.strip() or len(name) > 80 or re.search(r"[\\/\x00]", name):
            raise ValueError("PBR material names must be 1–80 safe characters.")
        maps = item.get("textures", {})
        if not isinstance(maps, dict) or not maps or len(maps) > len(allowed_maps):
            raise ValueError("PBR textures must contain one to seven map paths.")
        mat = bpy.data.materials.new(name.strip())
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        bsdf = nodes.get("Principled BSDF")
        output_node = nodes.get("Material Output")
        if not bsdf or not output_node:
            raise RuntimeError("Blender Principled BSDF material nodes are unavailable.")
        scalar = item.get("scalars", {})
        if not isinstance(scalar, dict):
            raise ValueError("PBR scalar defaults must be an object.")
        for key, default in (("metallic", 0.0), ("roughness", 0.65)):
            value = scalar.get(key, default)
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0 or value > 1:
                raise ValueError("PBR " + key + " must be between 0 and 1.")
            bsdf.inputs[key.title()].default_value = float(value)
        base_color = scalar.get("baseColor", [0.8, 0.8, 0.8, 1.0])
        if not isinstance(base_color, list) or len(base_color) != 4 or any(
            isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v < 0 or v > 1 for v in base_color
        ):
            raise ValueError("PBR baseColor must contain four values between 0 and 1.")
        bsdf.inputs["Base Color"].default_value = tuple(float(v) for v in base_color)
        loaded = []
        normal_node = None
        bump_node = None
        texture_dimensions = None
        for map_name, relative_path in maps.items():
            if map_name not in allowed_maps:
                raise ValueError("Unsupported PBR texture map: " + str(map_name))
            if not isinstance(relative_path, str) or not relative_path.strip() or len(relative_path) > 512:
                raise ValueError("PBR texture paths must be non-empty relative paths.")
            relative_texture_path = Path(relative_path)
            if relative_texture_path.is_absolute() or "\0" in relative_path:
                raise ValueError("PBR texture paths must be relative paths without NUL characters.")
            candidate = (spec_directory / relative_texture_path).resolve(strict=True)
            try:
                candidate.relative_to(spec_directory.resolve())
            except ValueError:
                raise ValueError("PBR texture paths must stay inside the asset spec directory.")
            if candidate.suffix.lower() not in {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp", ".exr"}:
                raise ValueError("PBR texture must use PNG, JPEG, TIFF, BMP, or EXR format.")
            if not candidate.is_file() or candidate.stat().st_size <= 0 or candidate.stat().st_size > 128 * 1024 * 1024:
                raise ValueError("PBR texture must be a non-empty image file no larger than 128 MiB.")
            image = bpy.data.images.load(str(candidate), check_existing=True)
            width, height = int(image.size[0]), int(image.size[1])
            if width < 1 or height < 1 or width > 8192 or height > 8192 or width * height > 67108864:
                raise ValueError("PBR texture dimensions must be 1–8192 per side and no more than 67,108,864 pixels.")
            dimensions = (width, height)
            if texture_dimensions is not None and dimensions != texture_dimensions:
                raise ValueError("All maps assigned to one PBR material must have identical image dimensions.")
            texture_dimensions = dimensions
            image.colorspace_settings.name = "Non-Color" if map_name in non_color else "sRGB"
            texture = nodes.new("ShaderNodeTexImage")
            texture.name = "Wicked " + map_name
            texture.label = map_name
            texture.image = image
            if map_name == "baseColor":
                links.new(texture.outputs["Color"], bsdf.inputs["Base Color"])
            elif map_name == "normal":
                normal_node = nodes.new("ShaderNodeNormalMap")
                links.new(texture.outputs["Color"], normal_node.inputs["Color"])
            elif map_name == "roughness":
                links.new(texture.outputs["Color"], bsdf.inputs["Roughness"])
            elif map_name == "metallic":
                links.new(texture.outputs["Color"], bsdf.inputs["Metallic"])
            elif map_name == "height":
                bump_node = nodes.new("ShaderNodeBump")
                links.new(texture.outputs["Color"], bump_node.inputs["Height"])
            elif map_name == "emissive":
                emission_socket = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
                if emission_socket:
                    links.new(texture.outputs["Color"], emission_socket)
            loaded.append(map_name)
        if normal_node and bump_node:
            links.new(normal_node.outputs["Normal"], bump_node.inputs["Normal"])
            links.new(bump_node.outputs["Normal"], bsdf.inputs["Normal"])
        elif normal_node:
            links.new(normal_node.outputs["Normal"], bsdf.inputs["Normal"])
        elif bump_node:
            links.new(bump_node.outputs["Normal"], bsdf.inputs["Normal"])
        for obj in target_objects:
            obj.data.materials.append(mat)
            material_index = len(obj.data.materials) - 1
            for polygon in obj.data.polygons:
                polygon.material_index = material_index
        report.append({"name": mat.name, "mapsApplied": loaded, "textureDimensions": list(texture_dimensions) if texture_dimensions else None, "assignedMeshCount": len(target_objects), "assignedMeshes": [obj.name for obj in target_objects], "status": "applied_in_blender", "warnings": (
            ["AO image loaded for review; automatic AO shader mixing is intentionally not applied."]
            if "ambientOcclusion" in loaded else []
        )})
    return report

def main():
    args = parse_args()
    spec_path = Path(args.spec).resolve(strict=True)
    output = Path(args.output).resolve()
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    if not isinstance(spec, dict):
        raise ValueError("Asset spec must be a JSON object.")
    kind = spec.get("kind")
    if kind not in {"weapon-prop", "prop", "map-blockout", "chain", "clothing", "foliage", "vehicle-part", "accessory"}:
        raise ValueError("Unsupported asset kind.")
    output.mkdir(parents=True, exist_ok=True)
    clean_scene()
    mats = (
        material("Wicked Base", (0.12, 0.16, 0.2), 0.55),
        material("Wicked Accent", (0.08, 0.55, 0.8), 0.35),
        material("Wicked Dark", (0.025, 0.03, 0.04), 0.15),
    )
    builders = {
        "weapon-prop": build_weapon_prop,
        "prop": build_generic_prop,
        "map-blockout": build_environment,
        "chain": build_chain,
        "clothing": build_clothing_blockout,
        "foliage": build_foliage,
        "vehicle-part": build_vehicle_part,
        "accessory": build_accessory,
    }
    if "components" in spec:
        build_custom_components(spec["components"], mats)
    else:
        builders[kind](spec, mats)
    pbr_material_report = apply_pbr_material_spec(spec, spec_path.parent, list(bpy.context.scene.objects))
    uv_warnings = generate_smart_uvs(list(bpy.context.scene.objects))
    collision_proxies = create_collision_proxies(list(bpy.context.scene.objects))
    lod_blockouts = create_lod_blockouts(list(bpy.context.scene.objects))
    setup_preview()
    fit_preview_camera(bpy.context.scene.camera, list(bpy.context.scene.objects))
    target = spec.get("target", "generic")
    target_profile = build_target_export_profile(target)
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", str(spec.get("name", "wicked-asset")))[:64].strip("-") or "wicked-asset"
    blend_path = output / (stem + ".blend")
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    preview_path = output / (stem + "-preview.png")
    bpy.context.scene.render.filepath = str(preview_path)
    bpy.ops.render.render(write_still=True)
    turntable_previews = render_turntable_previews(bpy.context.scene.camera, list(bpy.context.scene.objects), output, stem)
    # Interchange exports only. GTA/FiveM still requires the reviewed Sollumz workflow;
    # Roblox/Rust/Unity/Unreal import and packaging must be completed in their target tools.
    exported = [blend_path.name, preview_path.name] + turntable_previews
    warnings = []
    scene_objects = list(bpy.context.scene.objects)
    base_meshes = [obj for obj in scene_objects if obj.type == "MESH" and not obj.get("wicked_collision_proxy", False) and not obj.get("wicked_lod_level")]
    collision_meshes = [obj for obj in scene_objects if obj.type == "MESH" and obj.get("wicked_collision_proxy", False)]
    lod_level_1 = [obj for obj in scene_objects if obj.type == "MESH" and int(obj.get("wicked_lod_level", 0)) == 1]
    lod_level_2 = [obj for obj in scene_objects if obj.type == "MESH" and int(obj.get("wicked_lod_level", 0)) == 2]
    exported.extend(export_mesh_group(base_meshes, output, stem, "", warnings))
    exported.extend(export_mesh_group(collision_meshes, output, stem, "-collision", warnings))
    exported.extend(export_mesh_group(lod_level_1, output, stem, "-lod1", warnings))
    exported.extend(export_mesh_group(lod_level_2, output, stem, "-lod2", warnings))
    bpy.ops.object.select_all(action="DESELECT")
    geometry = build_geometry_report(list(bpy.context.scene.objects))
    (output / (stem + "-manifest.json")).write_text(json.dumps({
        "name": stem, "kind": kind, "target": target, "generator": "Wicked Code Blender blockout generator",
        "status": "blockout_review_required", "outputs": exported, "exportWarnings": warnings, "uvWarnings": uv_warnings,
        "geometry": geometry, "targetExportProfile": target_profile, "pbrMaterials": pbr_material_report,
        "note": "Base, collision-proxy, and LOD FBX/GLB files are separate interchange handoffs when their exporters succeed. Review naming, collision fidelity, decimation quality, scale, topology, UVs, materials, rigging, licenses, and target-game import settings before release.",
        "exportGroups": {group: [name for name in names if name in exported] for group, names in {"base": [stem + ".fbx", stem + ".glb"], "collision": [stem + "-collision.fbx", stem + "-collision.glb"], "lod1": [stem + "-lod1.fbx", stem + "-lod1.glb"], "lod2": [stem + "-lod2.fbx", stem + "-lod2.glb"]}.items()}
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
