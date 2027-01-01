import { describe, expect, test } from "bun:test";
import { collectComfyUiPbrTextureResults } from "./comfyui-pbr-result-collector";

describe("ComfyUI PBR result collector", () => {
  test("matches completed jobs and exposes only safe output image references", () => {
    const result = collectComfyUiPbrTextureResults([
      { map: "baseColor", response: { prompt_id: "p1" } },
      { map: "normal", response: { prompt_id: "p2" } },
    ], {
      p1: { status: { status_str: "success", completed: true }, outputs: { "9": { images: [{ filename: "albedo.png", subfolder: "project/material", type: "output" }] } } },
      p2: { status: { status_str: "success", completed: true }, outputs: { "8": { images: [{ filename: "../escape.png", subfolder: "", type: "output" }] } } },
    });
    expect(result.status).toBe("partial");
    expect(result.maps[0].status).toBe("completed");
    expect(result.maps[0].image?.viewPath).toContain("filename=albedo.png");
    expect(result.maps[1].status).toBe("needs-review");
    expect(result.maps[1].image).toBeUndefined();
  });

  test("reports pending, failed, and missing prompt IDs without guessing", () => {
    const result = collectComfyUiPbrTextureResults([
      { map: "roughness", response: { prompt_id: "pending" } },
      { map: "metallic", response: { prompt_id: "failed" } },
      { map: "height", response: {} },
    ], {
      pending: { status: { status_str: "running" }, outputs: {} },
      failed: { status: { status_str: "error" }, outputs: {} },
    });
    expect(result.status).toBe("partial");
    expect(result.maps.map((item) => item.status)).toEqual(["waiting", "failed", "needs-review"]);
  });

  test("rejects duplicate or unsupported map entries", () => {
    expect(() => collectComfyUiPbrTextureResults([
      { map: "normal", response: { prompt_id: "1" } },
      { map: "normal", response: { prompt_id: "2" } },
    ], {})).toThrow(/at most once/);
  });
});
