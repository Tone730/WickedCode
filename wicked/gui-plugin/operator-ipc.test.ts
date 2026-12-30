import { describe, expect, test } from "bun:test";
import { classifyIncomingFile } from "../runtime/file-intake";
import { AgentRouterRpc } from "./rpc-contract";

describe("Wicked Operator desktop attachment contract", () => {
  test("classifies unknown file types as opaque, non-executable attachments", () => {
    const result = classifyIncomingFile({ name: "unknown.assetpack", sizeBytes: 1024 });
    expect(result).toMatchObject({ accepted: true, kind: "binary", extraction: "metadata-only" });
  });

  test("keeps archives quarantined rather than auto-extracting them", () => {
    expect(classifyIncomingFile({ name: "game-assets.zip", sizeBytes: 1024 }).extraction).toBe("quarantine");
  });
});


describe("ComfyUI GUI catalog RPC contract", () => {
  test("accepts every model family emitted by the runtime catalog parser", () => {
    const acceptedKinds = AgentRouterRpc.methods.getComfyUiCatalog.output.properties.selectors.items.properties.kind.enum;
    expect(acceptedKinds).toEqual([
      "checkpoint", "lora", "vae", "controlnet", "upscaler", "embedding",
      "clip", "clip_vision", "style_model", "ipadapter", "motion_model",
      "hypernetwork", "gligen", "unet", "other",
    ]);
  });
});
