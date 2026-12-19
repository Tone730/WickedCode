import { describe, expect, test } from "bun:test";
import {
  exportComfyUiWorkflowPackage,
  importComfyUiWorkflowPackage,
} from "./comfyui-workflow-package";
import { createComfyUiWorkflowPortabilityReport } from "./comfyui-portability";
import { parseComfyUiModelCatalog } from "./comfyui-models";

const workflow = {
  "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "base.safetensors" } },
  "2": { class_type: "SaveImage", inputs: { images: ["1", 0] } },
};
const source = JSON.stringify(workflow);
const catalog = {
  CheckpointLoaderSimple: { input: { required: { ckpt_name: ["COMBO", { choices: ["base.safetensors"] }] } } },
  SaveImage: { output_node: true },
};
const selectors = parseComfyUiModelCatalog(catalog).selectors;

describe("ComfyUI workflow handoff packages", () => {
  test("round-trips workflow, node requirements, model references, and portability snapshot", () => {
    const report = createComfyUiWorkflowPortabilityReport(workflow, catalog, selectors);
    const encoded = exportComfyUiWorkflowPackage(source, report, 123);
    const imported = importComfyUiWorkflowPackage(encoded);
    expect(imported).toMatchObject({
      format: "wicked-code-comfyui-workflow-package",
      version: 1,
      createdAt: 123,
      workflow: { source, nodeCount: 2 },
      requirements: { nodeClasses: ["CheckpointLoaderSimple", "SaveImage"] },
      portability: { status: "compatible", catalogStatus: "available" },
    });
    expect(imported.requirements.modelSelections).toEqual([
      { nodeId: "1", classType: "CheckpointLoaderSimple", inputName: "ckpt_name", value: "base.safetensors" },
    ]);
  });

  test("imports without a target report as unknown rather than compatible", () => {
    const imported = importComfyUiWorkflowPackage(exportComfyUiWorkflowPackage(source, undefined, 456));
    expect(imported.portability.status).toBe("unknown");
    expect(imported.portability.catalogStatus).toBe("unavailable");
  });

  test("rejects malformed JSON, unsupported versions, invalid workflows, and oversized UTF-8", () => {
    expect(() => importComfyUiWorkflowPackage("{")).toThrow(/valid JSON/);
    expect(() => importComfyUiWorkflowPackage(JSON.stringify({ format: "other", version: 1 }))).toThrow(/format or version/);
    expect(() => exportComfyUiWorkflowPackage(JSON.stringify({ nodes: [], links: [] }))).toThrow(/API-format/);
    expect(() => importComfyUiWorkflowPackage("😀".repeat(3_100_000))).toThrow(/12 MB/);
  });

  test("rejects tampered requirements and malformed report metadata", () => {
    const parsed = JSON.parse(exportComfyUiWorkflowPackage(source, undefined, 1));
    parsed.requirements.nodeClasses = ["InjectedNode"];
    expect(() => importComfyUiWorkflowPackage(JSON.stringify(parsed))).toThrow(/do not match/);
    parsed.requirements.nodeClasses = ["CheckpointLoaderSimple", "SaveImage"];
    parsed.portability.status = "compatible-but-unchecked";
    expect(() => importComfyUiWorkflowPackage(JSON.stringify(parsed))).toThrow(/invalid portability report/);
  });

  test("rejects invalid timestamps and workflow metadata", () => {
    expect(() => exportComfyUiWorkflowPackage(source, undefined, -1)).toThrow(/timestamp/);
    const parsed = JSON.parse(exportComfyUiWorkflowPackage(source, undefined, 1));
    parsed.workflow.nodeCount = 99;
    expect(() => importComfyUiWorkflowPackage(JSON.stringify(parsed))).toThrow(/requirements do not match/);
  });
});
