import { describe, expect, test } from "bun:test";
import { parseComfyUiModelCatalog } from "./comfyui-models";
import { cloneComfyUiWorkflow, inspectComfyUiWorkflow, listComfyUiWorkflowEditableInputs, listComfyUiWorkflowModelInputs, inspectComfyUiWorkflowModels, inspectComfyUiWorkflowReadiness, inspectComfyUiWorkflowResources, parseComfyUiWorkflow, updateComfyUiWorkflowInput, updateComfyUiWorkflowModelInput } from "./comfyui-workflow";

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

  test("recognizes audio save nodes as audio outputs", () => {
    const report = inspectComfyUiWorkflow({
      "1": { class_type: "SaveAudio", inputs: {} },
      "2": { class_type: "AudioSave", inputs: {} },
    });
    expect(report.outputs.map((output) => output.mediaKind)).toEqual(["audio", "audio"]);
    expect(report.mediaKinds).toEqual(["audio"]);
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

  test("enforces workflow size limits using UTF-8 bytes", () => {
    const imported = JSON.stringify({ metadata: "é".repeat(2_500_001) });
    expect(imported.length).toBeLessThan(5_000_000);
    expect(() => parseComfyUiWorkflow(imported)).toThrow(/5 MB UTF-8 byte limit/);

    const oversized = {
      "1": { class_type: "SaveImage", inputs: { filename_prefix: "é".repeat(2_500_001) } },
    };
    expect(() => cloneComfyUiWorkflow(oversized)).toThrow(/5 MB UTF-8 byte limit/);
  });

  test("lists only safe primitive prompt and generation settings", () => {
    const fields = listComfyUiWorkflowEditableInputs(workflow);
    expect(fields).toContainEqual({ nodeId: "2", classType: "KSampler", inputName: "seed", kind: "integer", value: 42 });
    expect(fields.some((field) => field.inputName === "model")).toBe(false);
    expect(fields.some((field) => field.inputName === "ckpt_name")).toBe(false);
  });

  test("updates an allowlisted input on a detached workflow copy", () => {
    const changed = updateComfyUiWorkflowInput(workflow, "2", "seed", 9876);
    expect((changed["2"] as { inputs: { seed: number } }).inputs.seed).toBe(9876);
    expect(workflow["2"].inputs.seed).toBe(42);
    expect(() => updateComfyUiWorkflowInput(workflow, "2", "model", ["1", 0])).toThrow(/not editable/);
    const withSteps = { ...workflow, "2": { ...workflow["2"], inputs: { ...workflow["2"].inputs, steps: 20 } } };
    expect(() => updateComfyUiWorkflowInput(withSteps, "2", "steps", 0)).toThrow(/type or range/);
    expect(() => updateComfyUiWorkflowInput(workflow, "2", "seed", 1.5)).toThrow(/type or range/);
    expect(() => updateComfyUiWorkflowInput(workflow, "2", "text", "prompt")).toThrow(/does not exist/);
  });
});


describe("ComfyUI workflow model selectors", () => {
  const workflow = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "old-model.safetensors" } },
    "2": { class_type: "LoraLoader", inputs: { lora_name: "style.safetensors", strength_model: 0.8 } },
  };
  const catalog = parseComfyUiModelCatalog({
    CheckpointLoaderSimple: { display_name: "Checkpoint Loader", input: { required: {
      ckpt_name: ["COMBO", { choices: ["base.safetensors", "fast.safetensors"] }],
    } } },
    LoraLoader: { input: { required: {
      lora_name: ["COMBO", { choices: ["style.safetensors", "detail.safetensors"] }],
    } } },
  });

  test("matches exact node type and input and flags stale current values", () => {
    const fields = listComfyUiWorkflowModelInputs(workflow, catalog.selectors);
    expect(fields).toHaveLength(2);
    expect(fields[0]).toMatchObject({ nodeId: "1", kind: "checkpoint", currentChoiceAvailable: false });
    expect(fields[1]).toMatchObject({ nodeId: "2", kind: "lora", currentChoiceAvailable: true });
    expect(fields.some((field) => field.inputName === "strength_model")).toBe(false);
  });

  test("caps model selector fields exposed from large workflows", () => {
    const manyNodes = Object.fromEntries(Array.from({ length: 150 }, (_, index) => [
      String(index + 1),
      { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "base.safetensors" } },
    ]));
    const fields = listComfyUiWorkflowModelInputs(manyNodes, catalog.selectors);
    expect(fields).toHaveLength(100);
  });

  test("updates only exact advertised choices on a detached workflow", () => {
    const changed = updateComfyUiWorkflowModelInput(workflow, "1", "ckpt_name", "base.safetensors", catalog.selectors);
    expect((changed["1"] as { inputs: { ckpt_name: string } }).inputs.ckpt_name).toBe("base.safetensors");
    expect(workflow["1"].inputs.ckpt_name).toBe("old-model.safetensors");
    expect(() => updateComfyUiWorkflowModelInput(workflow, "1", "ckpt_name", "unlisted.safetensors", catalog.selectors)).toThrow(/advertised choice/);
    expect(() => updateComfyUiWorkflowModelInput(workflow, "1", "lora_name", "style.safetensors", catalog.selectors)).toThrow(/does not exist/);
    expect(() => updateComfyUiWorkflowModelInput(workflow, "1", "ckpt_name", "base.safetensors", [])).toThrow(/advertised choice/);
  });

  test("reports stale model selections without claiming files are absent on disk", () => {
    const report = inspectComfyUiWorkflowModels(workflow, catalog.selectors);
    expect(report).toMatchObject({ checkedCount: 2, availableCount: 1, missingCount: 1 });
    expect(report.diagnostics[0]).toMatchObject({
      nodeId: "1", inputName: "ckpt_name", requestedModel: "old-model.safetensors", status: "missing",
    });
    expect(report.warnings[0]).toContain("not advertised");
  });

  test("keeps model availability unknown when no live catalog is available", () => {
    const report = inspectComfyUiWorkflowModels(workflow, undefined);
    expect(report).toMatchObject({ checkedCount: 0, availableCount: 0, missingCount: 0 });
    expect(report.warnings[0]).toContain("unknown");
  });
});


describe("ComfyUI workflow readiness preflight", () => {
  const workflow = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "old.safetensors" } },
    "2": { class_type: "KSampler", inputs: { model: ["1", 0] } },
    "3": { class_type: "SaveImage", inputs: { images: ["2", 0] } },
  };
  const nodeCatalog = {
    CheckpointLoaderSimple: {},
    KSampler: {},
    SaveImage: { output_node: true },
  };
  const selectors = [{
    nodeType: "CheckpointLoaderSimple",
    nodeName: "Checkpoint Loader",
    inputName: "ckpt_name",
    kind: "checkpoint" as const,
    choices: ["new.safetensors"],
  }];

  test("blocks submission when no live node catalog is available", () => {
    const report = inspectComfyUiWorkflowReadiness(workflow, undefined, undefined);
    expect(report.catalogStatus).toBe("unavailable");
    expect(report.readyToSubmit).toBe(false);
    expect(report.blockers[0]).toContain("current ComfyUI node catalog");
  });

  test("distinguishes catalog request failure from an unavailable node class", () => {
    const failed = inspectComfyUiWorkflowReadiness(workflow, undefined, undefined, true);
    expect(failed.catalogStatus).toBe("error");
    expect(failed.missingNodeTypes).toEqual([]);
    expect(failed.blockers.join(" ")).toContain("availability is unknown, not missing");
    expect(failed.blockers.join(" ")).toContain("/object_info");
    expect(failed.readyToSubmit).toBe(false);
  });

  test("gives actionable recovery guidance for classes absent from a successful catalog", () => {
    const report = inspectComfyUiWorkflowReadiness(
      workflow,
      { CheckpointLoaderSimple: {}, SaveImage: { output_node: true } },
      selectors,
    );
    expect(report.catalogStatus).toBe("available");
    expect(report.missingNodeTypes).toEqual(["KSampler"]);
    expect(report.blockers.join(" ")).toContain("disabled, renamed, or version-incompatible");
    expect(report.blockers.join(" ")).toContain("restart ComfyUI");
  });

  test("blocks unavailable node types and stale model selections", () => {
    const report = inspectComfyUiWorkflowReadiness(workflow, { CheckpointLoaderSimple: {}, SaveImage: { output_node: true } }, selectors);
    expect(report.catalogStatus).toBe("available");
    expect(report.missingNodeTypes).toEqual(["KSampler"]);
    expect(report.checkedModelCount).toBe(1);
    expect(report.staleModelCount).toBe(1);
    expect(report.readyToSubmit).toBe(false);
    expect(report.blockers.join(" ")).toContain("Node classes not advertised by the current catalog");
    expect(report.blockers.join(" ")).toContain("model selection");
  });

  test("allows a fully catalog-matched workflow and reports output count", () => {
    const currentSelectors = [{ ...selectors[0], choices: ["old.safetensors"] }];
    const report = inspectComfyUiWorkflowReadiness(workflow, nodeCatalog, currentSelectors);
    expect(report).toMatchObject({
      catalogStatus: "available",
      nodeCount: 3,
      outputCount: 1,
      checkedModelCount: 1,
      staleModelCount: 0,
      blockers: [],
      readyToSubmit: true,
    });
  });

  test("blocks malformed and dangling workflow links", () => {
    const broken = {
      ...workflow,
      "2": { class_type: "KSampler", inputs: { model: ["missing-node", 0] } },
      "3": { class_type: "SaveImage", inputs: { images: ["2", "not-an-index"] } },
    };
    const report = inspectComfyUiWorkflowReadiness(broken, nodeCatalog, [{ ...selectors[0], choices: ["old.safetensors"] }]);
    expect(report.invalidLinks).toHaveLength(2);
    expect(report.invalidLinks.map((issue) => issue.reason)).toEqual(["missing-node", "malformed-link"]);
    expect(report.readyToSubmit).toBe(false);
    expect(report.blockers.join(" ")).toContain("workflow link");
  });

  test("checks output indexes when node metadata exposes output slots", () => {
    const catalogWithSlots = {
      ...nodeCatalog,
      CheckpointLoaderSimple: { output: ["MODEL"] },
      KSampler: { output: [] },
    };
    const report = inspectComfyUiWorkflowReadiness(workflow, catalogWithSlots, [{ ...selectors[0], choices: ["old.safetensors"] }]);
    expect(report.invalidLinks).toContainEqual({
      nodeId: "3", inputName: "images", reason: "invalid-output-index", targetNodeId: "2", outputIndex: 0,
    });
    expect(report.readyToSubmit).toBe(false);
  });

  test("validates required inputs, primitive types, ranges, and combo choices from object_info", () => {
    const schemaCatalog = {
      CheckpointLoaderSimple: {
        input: { required: { ckpt_name: ["COMBO", { choices: ["old.safetensors"] }] } },
      },
      KSampler: {
        input: { required: {
          model: ["MODEL", {}],
          seed: ["INT", { min: 0, max: 100 }],
          steps: ["INT", { min: 1, max: 50 }],
          sampler_name: ["COMBO", { choices: ["euler", "heun"] }],
        } },
      },
      SaveImage: {
        output_node: true,
        input: { required: { images: ["IMAGE", {}], filename_prefix: ["STRING", {}] } },
      },
    };
    const invalid = {
      "1": { class_type: "CheckpointLoaderSimple", inputs: {} },
      "2": { class_type: "KSampler", inputs: { model: ["1", 0], seed: -1, steps: "20", sampler_name: "unknown" } },
      "3": { class_type: "SaveImage", inputs: { images: ["2", 0], filename_prefix: "out" } },
    };
    const report = inspectComfyUiWorkflowReadiness(invalid, schemaCatalog, []);
    expect(report.invalidInputs.map((issue) => issue.reason).sort()).toEqual([
      "invalid-choice", "invalid-input-type", "missing-required-input", "out-of-range",
    ]);
    expect(report.readyToSubmit).toBe(false);
    expect(report.blockers.join(" ")).toContain("workflow input");
  });

  test("does not flag ordinary arrays as malformed workflow links", () => {
    const workflowWithArrayValue = {
      "1": { class_type: "CustomNode", inputs: { values: ["alpha", "beta", "gamma"], pair: ["alpha", "beta"] } },
    };
    const report = inspectComfyUiWorkflowReadiness(workflowWithArrayValue, { CustomNode: {} }, []);
    expect(report.invalidLinks).toEqual([]);
  });

  test("keeps resource estimates unknown when model requirements are not supplied", () => {
    const report = inspectComfyUiWorkflowResources(["large-model.safetensors"], {
      platform: "windows", systemMemoryGiB: 16, gpu: { vendor: "amd", memoryGiB: 12 },
      availableBackends: ["cpu"],
    });
    expect(report).toMatchObject({
      status: "unknown", fit: "unknown", selectedModelCount: 1, knownModelCount: 0,
      unknownModels: ["large-model.safetensors"], availableVramBudgetGiB: 9,
      availableRamBudgetGiB: 7.7,
    });
  });

  test("compares only explicit per-model estimates against conservative hardware budgets", () => {
    const report = inspectComfyUiWorkflowResources(
      ["checkpoint.safetensors", "style.safetensors"],
      { platform: "windows", systemMemoryGiB: 16, gpu: { vendor: "amd", memoryGiB: 12 }, availableBackends: ["cpu"] },
      [
        { model: "checkpoint.safetensors", estimatedVramGiB: 5, estimatedRamGiB: 2, source: "runtime" },
        { model: "style.safetensors", estimatedVramGiB: 5, estimatedRamGiB: 1, source: "user" },
      ],
    );
    expect(report).toMatchObject({
      status: "estimated", fit: "over-budget", selectedModelCount: 2, knownModelCount: 2,
      estimatedVramGiB: 10, estimatedRamGiB: 3, availableVramBudgetGiB: 9,
      availableRamBudgetGiB: 7.7,
    });
  });

  test("reports partial estimates when one selected model has no metadata", () => {
    const report = inspectComfyUiWorkflowResources(
      ["known.safetensors", "unknown.safetensors"],
      { platform: "windows", systemMemoryGiB: 16, gpu: { vendor: "amd", memoryGiB: 12 }, availableBackends: ["cpu"] },
      [{ model: "known.safetensors", estimatedVramGiB: 2, source: "user" }],
    );
    expect(report.status).toBe("partial");
    expect(report.unknownModels).toEqual(["unknown.safetensors"]);
    expect(report.fit).toBe("unknown");
  });
});
