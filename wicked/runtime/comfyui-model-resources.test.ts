import { describe, expect, test } from "bun:test";
import {
  removeComfyUiModelResourceProfile,
  upsertComfyUiModelResourceProfile,
  validateComfyUiModelResourceProfiles,
} from "./comfyui-model-resources";

describe("ComfyUI model resource profiles", () => {
  test("trims names and upserts case-insensitively", () => {
    const first = upsertComfyUiModelResourceProfile([], {
      model: "  checkpoint.safetensors  ", estimatedVramGiB: 8,
    }, 100);
    expect(first).toEqual([{ model: "checkpoint.safetensors", estimatedVramGiB: 8, updatedAt: 100 }]);
    const updated = upsertComfyUiModelResourceProfile(first, {
      model: "CHECKPOINT.SAFETENSORS", estimatedVramGiB: 6, estimatedRamGiB: 2,
    }, 200);
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ model: "CHECKPOINT.SAFETENSORS", estimatedVramGiB: 6, estimatedRamGiB: 2, updatedAt: 200 });
  });

  test("rejects missing, non-finite, negative, and excessive resource values", () => {
    expect(() => upsertComfyUiModelResourceProfile([], { model: "model" }, 1)).toThrow(/at least one/);
    expect(() => upsertComfyUiModelResourceProfile([], { model: "model", estimatedVramGiB: -1 }, 1)).toThrow(/between 0 and 1024/);
    expect(() => upsertComfyUiModelResourceProfile([], { model: "model", estimatedRamGiB: Number.NaN }, 1)).toThrow(/finite number/);
    expect(() => upsertComfyUiModelResourceProfile([], { model: "model", estimatedVramGiB: 1025 }, 1)).toThrow(/between 0 and 1024/);
  });

  test("rejects duplicate profile names and invalid persisted snapshots", () => {
    expect(() => validateComfyUiModelResourceProfiles([
      { model: "Model", estimatedVramGiB: 2, updatedAt: 1 },
      { model: " model ", estimatedRamGiB: 1, updatedAt: 2 },
    ])).toThrow(/Duplicate/);
    expect(() => validateComfyUiModelResourceProfiles([
      { model: "bad", estimatedVramGiB: Infinity, updatedAt: 1 },
    ])).toThrow(/finite number/);
  });

  test("removes matching profiles without mutating the original array", () => {
    const original = [{ model: "a", estimatedVramGiB: 1, updatedAt: 1 }, { model: "b", estimatedRamGiB: 2, updatedAt: 2 }];
    const result = removeComfyUiModelResourceProfile(original, " A ");
    expect(result.map((item) => item.model)).toEqual(["b"]);
    expect(original).toHaveLength(2);
  });

  test("enforces the library cap", () => {
    const many = Array.from({ length: 201 }, (_, index) => ({
      model: "model-" + index, estimatedVramGiB: 1, updatedAt: 1,
    }));
    expect(() => validateComfyUiModelResourceProfiles(many)).toThrow(/at most 200/);
  });
});
