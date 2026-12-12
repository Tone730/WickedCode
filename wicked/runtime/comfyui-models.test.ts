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

  test("rejects non-object catalogs and excessive node counts", () => {
    expect(() => parseComfyUiModelCatalog([])).toThrow(/object/);
    const excessive = Object.fromEntries(Array.from({ length: 20_001 }, (_, index) => ["Node" + index, {}]));
    expect(() => parseComfyUiModelCatalog(excessive)).toThrow(/20000/);
  });
});
