import { describe, expect, test } from "bun:test";
import { createComfyUiPbrTextureBrief } from "./comfyui-pbr-texture-brief";
import { createComfyUiPbrWorkflowBatchPlan } from "./comfyui-pbr-workflow-batch";

const brief = createComfyUiPbrTextureBrief({
  materialName: "aged steel", materialDescription: "dark steel with fine machining marks",
  target: "fivem", maps: ["baseColor", "normal"], resolution: 1024, tileable: true, seed: 77,
});
const template = {
  "1": { class_type: "CLIPTextEncode", inputs: { text: "old positive" } },
  "2": { class_type: "CLIPTextEncode", inputs: { text: "old negative" } },
  "3": { class_type: "EmptyLatentImage", inputs: { width: 512, height: 512, batch_size: 1 } },
  "4": { class_type: "KSampler", inputs: { seed: 1, steps: 20 } },
  "5": { class_type: "SaveImage", inputs: { filename_prefix: "texture" } },
};
const nodeInputs = (workflow: Record<string, unknown>, id: string) => (workflow[id] as { inputs: Record<string, unknown> }).inputs;
const mapping = {
  positivePromptNodeId: "1", negativePromptNodeId: "2",
  widthNodeId: "3", heightNodeId: "3", seedNodeId: "4",
};

describe("ComfyUI PBR workflow batch planner", () => {
  test("creates one detached workflow per map with prompt, dimensions, and seed", () => {
    const plan = createComfyUiPbrWorkflowBatchPlan(brief, template, mapping);
    expect(plan.status).toBe("ready-for-review");
    expect(plan.approvalRequired).toBe(true);
    expect(plan.jobs).toHaveLength(2);
    expect(plan.jobs[0].workflow["1"]).toMatchObject({ inputs: { text: expect.stringContaining("albedo/base-color") } });
    expect(plan.jobs[0].workflow["2"]).toMatchObject({ inputs: { text: expect.stringContaining("baked ambient occlusion") } });
    expect(plan.jobs[0].workflow["3"]).toMatchObject({ inputs: { width: 1024, height: 1024 } });
    expect(plan.jobs[0].workflow["4"]).toMatchObject({ inputs: { seed: 77 } });
    expect(plan.jobs[0].colorSpace).toBe("sRGB");
    expect(plan.jobs[0].readyToSubmit).toBe(false);
    expect(plan.jobs[0].readiness.blockers).toContain("A current ComfyUI node catalog is required before submission.");
    expect(plan.jobs[1].colorSpace).toBe("Non-Color");
    expect(template["1"].inputs.text).toBe("old positive");
  });

  test("does not require seed mapping when brief has no seed", () => {
    const noSeed = createComfyUiPbrTextureBrief({
      materialName: "stone", materialDescription: "gray stone", target: "unity",
      maps: ["roughness"], resolution: 512, tileable: false,
    });
    const plan = createComfyUiPbrWorkflowBatchPlan(noSeed, template, {
      positivePromptNodeId: "1", negativePromptNodeId: "2", widthNodeId: "3", heightNodeId: "3",
    });
    expect(plan.jobs).toHaveLength(1);
    expect(nodeInputs(plan.jobs[0].workflow, "4").seed).toBe(1);
  });

  test("rejects missing nodes, missing mapped inputs, and unsafe IDs", () => {
    expect(() => createComfyUiPbrWorkflowBatchPlan(brief, template, { ...mapping, positivePromptNodeId: "999" })).toThrow(/missing its text input/);
    expect(() => createComfyUiPbrWorkflowBatchPlan(brief, template, { ...mapping, positivePromptNodeId: "../1" })).toThrow(/safe node IDs/);
    expect(() => createComfyUiPbrWorkflowBatchPlan(brief, { "1": { class_type: "CLIPTextEncode", inputs: {} } }, {
      positivePromptNodeId: "1", negativePromptNodeId: "1", widthNodeId: "1", heightNodeId: "1",
    })).toThrow(/missing its text input/);
  });

  test("rejects invalid brief and unsupported workflow input mappings", () => {
    expect(() => createComfyUiPbrWorkflowBatchPlan({} as never, template, mapping)).toThrow(/valid reviewed PBR/);
    expect(() => createComfyUiPbrWorkflowBatchPlan(brief, template, { ...mapping, widthNodeId: "1" })).toThrow(/missing its width input/);
  });
});
