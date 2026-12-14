import { describe, expect, test } from "bun:test";
import { exportComfyUiWorkflowBundle, importComfyUiWorkflowBundle, mergeComfyUiWorkflowPresets } from "./comfyui-workflow-library";

const presets = [
  { id: "workflow-a", name: "Portrait", source: JSON.stringify({ "1": { class_type: "SaveImage", inputs: {} } }), updatedAt: 100 },
  { id: "workflow-b", name: "Video", source: JSON.stringify({ "1": { class_type: "VHS_VideoCombine", inputs: {} } }), updatedAt: 200 },
];

describe("ComfyUI workflow preset bundles", () => {
  test("exports and imports a versioned portable bundle", () => {
    const encoded = exportComfyUiWorkflowBundle(presets);
    expect(importComfyUiWorkflowBundle(encoded)).toEqual(presets);
  });

  test("rejects unsupported versions, malformed JSON, and UI graph exports", () => {
    expect(() => importComfyUiWorkflowBundle("{")).toThrow(/valid JSON/);
    expect(() => importComfyUiWorkflowBundle(JSON.stringify({ format: "other", version: 1, workflows: [] }))).toThrow(/format or version/);
    expect(() => exportComfyUiWorkflowBundle([{ ...presets[0], source: JSON.stringify({ nodes: [], links: [] }) }])).toThrow(/API-format/);
  });

  test("rejects duplicate IDs, invalid names, and invalid timestamps", () => {
    expect(() => exportComfyUiWorkflowBundle([presets[0], { ...presets[1], id: presets[0].id }])).toThrow(/duplicate/);
    expect(() => exportComfyUiWorkflowBundle([{ ...presets[0], name: " " }])).toThrow(/names/);
    expect(() => exportComfyUiWorkflowBundle([{ ...presets[0], updatedAt: -1 }])).toThrow(/timestamps/);
  });

  test("measures workflow source and bundle limits in UTF-8 bytes", () => {
    const multibyte = "😀".repeat(1_250_001);
    expect(() => exportComfyUiWorkflowBundle([{ ...presets[0], source: multibyte }])).toThrow(/5 MB/);
    expect(() => importComfyUiWorkflowBundle("😀".repeat(5_000_001))).toThrow(/20 MB/);
  });

  test("merges without overwriting collisions and reports skipped items", () => {
    const result = mergeComfyUiWorkflowPresets([presets[0]], [presets[0], presets[1]]);
    expect(result).toEqual({ workflows: presets, imported: 1, skipped: 1 });
    expect(() => mergeComfyUiWorkflowPresets(presets, Array.from({ length: 49 }, (_, i) => ({ ...presets[0], id: "extra-" + i })))).toThrow(/50-preset/);
  });

  test("enforces preset count and per-source limits", () => {
    expect(() => exportComfyUiWorkflowBundle(Array.from({ length: 51 }, (_, i) => ({ ...presets[0], id: "id-" + i })))).toThrow(/50-preset/);
    expect(() => exportComfyUiWorkflowBundle([{ ...presets[0], source: " ".repeat(5_000_001) }])).toThrow(/5 MB/);
  });
});
