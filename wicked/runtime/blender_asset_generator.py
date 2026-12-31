"""Procedural, non-destructive Blender blockout generator for Wicked Code.

Input is a JSON asset specification passed after --. This creates game-asset
blockouts and exports interchange files; it does not produce proprietary game
archives or execute user-supplied Python.
"""
import argparse
import json
import math
import os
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
    count = max(2, min(64, int(spec.get("segments", 12))))
    spacing = 0.22
    for i in range(count):
        x = (i - (count - 1) / 2) * spacing
        bpy.ops.mesh.primitive_torus_add(major_radius=0.12, minor_radius=0.035, major_segments=16, minor_segments=8, location=(x, 0, 0.9))
        obj = bpy.context.object
        obj.name = "Chain link %02d" % (i + 1)
        obj.rotation_euler[1] = math.pi / 2 if i % 2 else 0
        obj.data.materials.append(metal)


def build_environment(spec, mats):
    concrete, accent, dark = mats
    width = max(2, min(32, int(spec.get("gridWidth", 6))))
    depth = max(2, min(32, int(spec.get("gridDepth", 6))))
    spacing = 3.0
    for x in range(width):
        for y in range(depth):
            height = 0.15
            add_cube("Blockout floor %02d_%02d" % (x, y), ((x - width / 2) * spacing, (y - depth / 2) * spacing, -height / 2), (spacing - 0.06, spacing - 0.06, height), concrete, 0.015)
    # Simple perimeter walls and landmarks make a navigable graybox.
    for x in range(width):
        add_cube("Perimeter wall", ((x - width / 2) * spacing, -depth * spacing / 2, 1.5), (spacing, 0.25, 3), dark)
        add_cube("Perimeter wall", ((x - width / 2) * spacing, depth * spacing / 2, 1.5), (spacing, 0.25, 3), dark)
    for y in range(depth):
        add_cube("Perimeter wall", (-width * spacing / 2, (y - depth / 2) * spacing, 1.5), (0.25, spacing, 3), dark)
        add_cube("Perimeter wall", (width * spacing / 2, (y - depth / 2) * spacing, 1.5), (0.25, spacing, 3), dark)
    add_cube("Landmark platform", (0, 0, 0.25), (4, 4, 0.5), accent)


def build_clothing_blockout(spec, mats):
    fabric, trim, dark = mats
    add_cube("Wearable torso blockout", (0, 0, 1.2), (0.8, 0.42, 1.0), fabric, 0.12)
    add_cube("Wearable front panel", (0, -0.22, 1.25), (0.42, 0.035, 0.58), trim, 0.025)
    for side in (-1, 1):
        add_cube("Wearable sleeve", (side * 0.55, 0, 1.32), (0.32, 0.34, 0.72), fabric, 0.1)
        add_cube("Wearable cuff", (side * 0.55, 0, 0.98), (0.34, 0.36, 0.12), dark, 0.025)


def build_generic_prop(spec, mats):
    base, accent, dark = mats
    add_cube("Prop main body", (0, 0, 0.8), (1.2, 0.7, 0.8), base)
    add_cube("Prop accent", (0, -0.36, 0.85), (0.6, 0.035, 0.28), accent)
    add_cube("Prop base", (0, 0, 0.25), (1.4, 0.85, 0.15), dark)


def main():
    args = parse_args()
    spec_path = Path(args.spec).resolve(strict=True)
    output = Path(args.output).resolve()
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    if not isinstance(spec, dict):
        raise ValueError("Asset spec must be a JSON object.")
    kind = spec.get("kind")
    if kind not in {"weapon-prop", "prop", "map-blockout", "chain", "clothing"}:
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
    }
    builders[kind](spec, mats)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = bpy.context.selected_objects[0] if bpy.context.selected_objects else None
    target = spec.get("target", "generic")
    stem = "".join(c if c.isalnum() or c in "-_" else "-" for c in str(spec.get("name", "wicked-asset")))[:64].strip("-") or "wicked-asset"
    blend_path = output / (stem + ".blend")
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    # Interchange exports only. GTA/FiveM still requires the reviewed Sollumz workflow;
    # Roblox/Rust/Unity/Unreal import and packaging must be completed in their target tools.
    exported = [blend_path.name]
    warnings = []
    try:
        bpy.ops.export_scene.fbx(filepath=str(output / (stem + ".fbx")), use_selection=False, apply_scale_options="FBX_SCALE_ALL", bake_space_transform=False)
        exported.append(stem + ".fbx")
    except Exception as exc:
        warnings.append("FBX exporter unavailable: " + str(exc)[:240])
    try:
        bpy.ops.export_scene.gltf(filepath=str(output / (stem + ".glb")), export_format="GLB")
        exported.append(stem + ".glb")
    except Exception as exc:
        warnings.append("glTF exporter unavailable: " + str(exc)[:240])
    (output / (stem + "-manifest.json")).write_text(json.dumps({
        "name": stem, "kind": kind, "target": target, "generator": "Wicked Code Blender blockout generator",
        "status": "blockout", "outputs": exported, "warnings": warnings,
        "note": "Review scale, topology, UVs, materials, collisions, LODs, rigging, licenses, and target-game import settings before release."
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
