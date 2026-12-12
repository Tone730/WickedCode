import { describe, expect, test } from "bun:test";
import { cloneComfyUiWorkflow, inspectComfyUiWorkflow, parseComfyUiWorkflow } from "./comfyui-workflow";

describe("ComfyUI API workflow import", () => {
  const workflow = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "model.safetensors" } },
    "2": { class_type: "KSampler", inputs: { model: ["1", 0], seed: 42 } },
    "3": { class_type: "SaveImage", inputs: { images: ["2", 0], filename_prefix: "WickedCode" } },
    "4": { class_type: "VHS_VideoCombine", inputs: { images: ["2", 0], filename_prefix: "preview" } },
  };

  test("parses API JSON and rejects UI-editor export shape", () => {
    expect(parseComfyUiWorkflow(JSON.stringify(workflow))).toEqual(workflow);
    expect(() => parseComfyUiWorkflow("{")).toThrow(/valid JSON/);
    expect(() => parseComfyUiWorkflow(JSON.stringify({ nodes: [], links: [] }))).toThrow(/API-format/);
    expect(() => parseComfyUiWorkflow(" ")).toThrow(/JSON text/);
  });

  test("reports node types, output nodes, and media kinds", () => {
    const report = inspectComfyUiWorkflow(workflow);
    expect(report.nodeCount).toBe(4);
    expect(report.classTypes).toEqual(["CheckpointLoaderSimple", "KSampler", "SaveImage", "VHS_VideoCombine"]);
    expect(report.outputs.map((output) => output.nodeId)).toEqual(["3", "4"]);
    expect(report.outputs.map((output) => output.mediaKind)).toEqual(["image", "video"]);
    expect(report.mediaKinds).toEqual(["image", "video"]);
    expect(report.canSubmit).toBe(true);
  });

  test("checks missing node types against live object_info metadata", () => {
    const report = inspectComfyUiWorkflow(workflow, {
      CheckpointLoaderSimple: {},
      KSampler: {},
      SaveImage: { output_node: true, display_name: "Save image" },
    });
    expect(report.missingNodeTypes).toEqual(["VHS_VideoCombine"]);
    expect(report.canSubmit).toBe(false);
    expect(report.outputs[0]).toMatchObject({ displayName: "Save image", mediaKind: "image" });
    expect(report.warnings).toContain("Some workflow node types are not present in the supplied ComfyUI catalog.");
  });

  test("recognizes animated outputs and unknown output metadata", () => {
    const report = inspectComfyUiWorkflow({
      "1": { class_type: "SaveAnimatedWEBP", inputs: {} },
      "2": { class_type: "CustomExport", inputs: {} },
    }, { SaveAnimatedWEBP: { output_node: true }, CustomExport: { output_node: true } });
    expect(report.outputs.map((output) => output.mediaKind)).toEqual(["animated", "unknown"]);
    expect(report.mediaKinds).toEqual(["animated"]);
    expect(report.warnings).toContain("At least one recognized output node has an unknown media type.");
  });

  test("rejects malformed node maps and unsafe node structures", () => {
    expect(() => inspectComfyUiWorkflow([])).toThrow(/API-format/);
    expect(() => inspectComfyUiWorkflow({})).toThrow(/at least one node/);
    expect(() => inspectComfyUiWorkflow({ "bad id": { class_type: "KSampler" } })).toThrow(/node IDs/);
    expect(() => inspectComfyUiWorkflow({ "1": { inputs: {} } })).toThrow(/class_type/);
    expect(() => inspectComfyUiWorkflow({ "1": { class_type: "KSampler", inputs: [] } })).toThrow(/inputs must be an object/);
  });

  test("creates a detached workflow copy and enforces import size", () => {
    const copy = cloneComfyUiWorkflow(workflow);
    expect(copy).toEqual(workflow);
    expect(copy).not.toBe(workflow);
    expect(() => parseComfyUiWorkflow("x".repeat(5_000_001))).toThrow(/5 MB/);
  });
});
