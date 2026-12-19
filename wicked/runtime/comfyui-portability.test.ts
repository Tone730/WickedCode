import { describe, expect, test } from "bun:test";
import { parseComfyUiModelCatalog } from "./comfyui-models";
import {
  createComfyUiWorkflowPortabilityReport,
  exportComfyUiWorkflowPortabilityReport,
} from "./comfyui-portability";

describe("ComfyUI workflow portability reports", () => {
  const workflow = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "legacy.safetensors" } },
    "2": { class_type: "KSampler", inputs: { model: ["1", 0] } },
    "3": { class_type: "SaveImage", inputs: { images: ["2", 0] } },
    "4": { class_type: "KSampler", inputs: { model: ["1", 0] } },
  };
  const rawCatalog = {
    CheckpointLoaderSimple: { input: { required: { ckpt_name: ["COMBO", { choices: ["base.safetensors"] }] } } },
    KSampler: {},
    SaveImage: { output_node: true },
  };
  const parsed = parseComfyUiModelCatalog(rawCatalog);

  test("deduplicates node classes and identifies stale model choices conservatively", () => {
    const report = createComfyUiWorkflowPortabilityReport(workflow, rawCatalog, parsed.selectors);
    expect(report.status).toBe("needs-attention");
    expect(report.nodes.map((node) => node.classType)).toEqual(["CheckpointLoaderSimple", "KSampler", "SaveImage"]);
    expect(report.models).toHaveLength(1);
    expect(report.models[0]).toMatchObject({ requestedValue: "legacy.safetensors", status: "unadvertised" });
    expect(report.warnings.join(" ")).toContain("does not prove files are absent");
  });

  test("reports missing classes without asserting an extension is absent", () => {
    const report = createComfyUiWorkflowPortabilityReport(workflow, {
      CheckpointLoaderSimple: rawCatalog.CheckpointLoaderSimple,
      SaveImage: rawCatalog.SaveImage,
    }, parsed.selectors);
    expect(report.nodes.find((node) => node.classType === "KSampler")?.status).toBe("unadvertised");
    expect(report.checklist.join(" ")).toContain("custom-node extensions");
    expect(report.warnings.join(" ")).toContain("does not prove an extension is absent");
  });

  test("keeps every node and model state unknown when catalog request fails", () => {
    const report = createComfyUiWorkflowPortabilityReport(workflow, undefined, undefined, true);
    expect(report).toMatchObject({ status: "unknown", catalogStatus: "error" });
    expect(report.nodes.every((node) => node.status === "unknown")).toBe(true);
    expect(report.models).toEqual([]);
    expect(report.warnings.join(" ")).toContain("unknown, not missing");
  });

  test("keeps compatibility unknown when target catalog is unavailable", () => {
    const report = createComfyUiWorkflowPortabilityReport(workflow);
    expect(report.status).toBe("unknown");
    expect(report.nodes.every((node) => node.status === "unknown")).toBe(true);
  });

  test("marks a fully matched workflow compatible and exports versioned JSON", () => {
    const currentWorkflow = {
      "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "base.safetensors" } },
      "2": { class_type: "KSampler", inputs: { model: ["1", 0] } },
    };
    const report = createComfyUiWorkflowPortabilityReport(currentWorkflow, rawCatalog, parsed.selectors);
    expect(report.status).toBe("compatible");
    const exported = JSON.parse(exportComfyUiWorkflowPortabilityReport(report));
    expect(exported).toMatchObject({ format: "wicked-code-comfyui-portability-report", version: 1, status: "compatible" });
    expect(() => exportComfyUiWorkflowPortabilityReport({} as never)).toThrow(/Invalid/);
  });

  test("preserves compatibility status when node detail display is capped", () => {
    const manyWorkflow = Object.fromEntries(Array.from({ length: 501 }, (_, index) => [
      String(index + 1),
      { class_type: "Node" + index, inputs: {} },
    ]));
    const catalog = Object.fromEntries(Array.from({ length: 500 }, (_, index) => ["Node" + index, {}]));
    const report = createComfyUiWorkflowPortabilityReport(manyWorkflow, catalog, []);
    expect(report.nodes).toHaveLength(500);
    expect(report.unadvertisedNodeCount).toBe(1);
    expect(report.status).toBe("needs-attention");
    expect(report.warnings.join(" ")).toContain("capped");
  });

  test("does not treat arbitrary string inputs as model requirements", () => {
    const report = createComfyUiWorkflowPortabilityReport({
      "1": { class_type: "CustomNode", inputs: { prompt: "a model.safetensors scene", filename_prefix: "model.safetensors" } },
    }, { CustomNode: {} }, []);
    expect(report.models).toEqual([]);
    expect(report.status).toBe("compatible");
  });
});
