import { describe, expect, test } from "bun:test";
import { parseComfyUiModelCatalog } from "./comfyui-models";

describe("ComfyUI model catalog", () => {
  test("extracts model selectors from required and optional combo inputs", () => {
    const result = parseComfyUiModelCatalog({
      CheckpointLoaderSimple: {
        display_name: "Load Checkpoint",
        input: { required: { ckpt_name: ["COMBO", { choices: ["base.safetensors", "anime.safetensors"] }] } },
      },
      LoraLoader: {
        input: { required: { lora_name: ["COMBO", { choices: ["style.safetensors"] }] } },
      },
      ControlNetLoader: {
        input: { optional: { control_net_name: ["COMBO", { choices: ["depth.safetensors"] }] } },
      },
    });
    expect(result.nodeTypes).toEqual(["CheckpointLoaderSimple", "LoraLoader", "ControlNetLoader"]);
    expect(result.selectors).toEqual([
      { nodeType: "CheckpointLoaderSimple", nodeName: "Load Checkpoint", inputName: "ckpt_name", kind: "checkpoint", choices: ["base.safetensors", "anime.safetensors"] },
      { nodeType: "LoraLoader", nodeName: "LoraLoader", inputName: "lora_name", kind: "lora", choices: ["style.safetensors"] },
      { nodeType: "ControlNetLoader", nodeName: "ControlNetLoader", inputName: "control_net_name", kind: "controlnet", choices: ["depth.safetensors"] },
    ]);
  });

  test("classifies VAE, upscaler, embedding, CLIP, and UNet selectors", () => {
    const fields = ["vae_name", "upscale_model", "embedding_name", "clip_name", "unet_name"];
    const input = Object.fromEntries(fields.map((field) => [field, ["COMBO", { choices: [field + ".safetensors"] }]]));
    expect(parseComfyUiModelCatalog({ Node: { input: { required: input } } }).selectors.map((item) => item.kind))
      .toEqual(["vae", "upscaler", "embedding", "clip", "unet"]);
  });

  test("classifies additional ComfyUI extension model families", () => {
    const fields = ["clip_vision", "style_model", "ipadapter_file", "motion_model", "hypernetwork", "gligen_name"];
    const input = Object.fromEntries(fields.map((field) => [field, ["COMBO", { choices: [field + ".safetensors"] }]]));
    expect(parseComfyUiModelCatalog({ Node: { input: { required: input } } }).selectors.map((item) => item.kind))
      .toEqual(["clip_vision", "style_model", "ipadapter", "motion_model", "hypernetwork", "gligen"]);
  });

  test("ignores non-model inputs, non-combo fields, and invalid choices", () => {
    const result = parseComfyUiModelCatalog({
      Node: { input: { required: {
        steps: ["INT", { default: 20 }],
        prompt: ["STRING", { default: "hello" }],
        ckpt_name: ["COMBO", { choices: ["ok.safetensors", 42, "", "x".repeat(513)] }],
      } } },
    });
    expect(result.selectors).toHaveLength(1);
    expect(result.selectors[0].choices).toEqual(["ok.safetensors"]);
  });

  test("deduplicates and bounds choice lists", () => {
    const choices = Array.from({ length: 700 }, (_, index) => "model-" + index);
    choices.push("model-0");
    const result = parseComfyUiModelCatalog({
      Node: { input: { required: { ckpt_name: ["COMBO", { choices }] } } },
    });
    expect(result.selectors[0].choices).toHaveLength(500);
    expect(result.truncated).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  test("bounds raw choice scanning before deduplication", () => {
    const choices = [...Array.from({ length: 1_999 }, () => "duplicate.safetensors"), "last-scanned.safetensors", "beyond-limit.safetensors"];
    const result = parseComfyUiModelCatalog({
      Node: { input: { required: { ckpt_name: ["COMBO", { choices }] } } },
    });
    expect(result.selectors[0].choices).toEqual(["duplicate.safetensors", "last-scanned.safetensors"]);
    expect(result.truncated).toBe(true);
    expect(result.warnings.join(" ")).toMatch(/2000 scanned entries/);
  });

  test("bounds total input definitions scanned across node types", () => {
    const required = Object.fromEntries(Array.from({ length: 100_001 }, (_, index) => ["field" + index, ["STRING", {}]]));
    const result = parseComfyUiModelCatalog({
      Node: { input: { required } },
      LaterNode: { input: { required: { ckpt_name: ["COMBO", { choices: ["late.safetensors"] }] } } },
    });
    expect(result.selectors).toHaveLength(0);
    expect(result.truncated).toBe(true);
    expect(result.warnings.join(" ")).toMatch(/100000 input definitions/);
  });

  test("rejects non-object catalogs and excessive node counts", () => {
    expect(() => parseComfyUiModelCatalog([])).toThrow(/object/);
    const excessive = Object.fromEntries(Array.from({ length: 20_001 }, (_, index) => ["Node" + index, {}]));
    expect(() => parseComfyUiModelCatalog(excessive)).toThrow(/20000/);
  });
});
