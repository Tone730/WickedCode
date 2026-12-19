import { describe, expect, test } from "bun:test";
import {
  exportComfyUiModelResourceBundle,
  importComfyUiModelResourceBundle,
  mergeComfyUiModelResourceProfiles,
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

  test("exports and imports a validated portable versioned bundle", () => {
    const profiles = upsertComfyUiModelResourceProfile([], {
      model: "checkpoint.safetensors", estimatedVramGiB: 8, estimatedRamGiB: 4,
    }, 123);
    const exported = exportComfyUiModelResourceBundle(profiles);
    expect(JSON.parse(exported)).toMatchObject({
      format: "wicked-code-comfyui-model-resources", version: 1,
    });
    expect(importComfyUiModelResourceBundle(exported)).toEqual(profiles);
  });

  test("rejects malformed, unsupported, oversized, and invalid-profile bundles", () => {
    expect(() => importComfyUiModelResourceBundle("{")).toThrow(/valid JSON/);
    expect(() => importComfyUiModelResourceBundle(JSON.stringify({ format: "other", version: 1, profiles: [] }))).toThrow(/Unsupported/);
    expect(() => importComfyUiModelResourceBundle(" ".repeat(2_000_001))).toThrow(/2 MB/);
    expect(() => importComfyUiModelResourceBundle(JSON.stringify({
      format: "wicked-code-comfyui-model-resources", version: 1,
      profiles: [{ model: "bad", estimatedVramGiB: -2, updatedAt: 1 }],
    }))).toThrow(/between 0 and 1024/);
  });

  test("merges portable profiles without overwriting local entries", () => {
    const local = [{ model: "local", estimatedVramGiB: 4, updatedAt: 1 }];
    const incoming = [
      { model: "LOCAL", estimatedVramGiB: 9, updatedAt: 2 },
      { model: "new-model", estimatedRamGiB: 3, updatedAt: 3 },
    ];
    const result = mergeComfyUiModelResourceProfiles(local, incoming);
    expect(result).toMatchObject({ imported: 1, skipped: 1 });
    expect(result.profiles).toEqual([...local, incoming[1]]);
    expect(local[0].estimatedVramGiB).toBe(4);
  });

  test("rejects non-integer timestamps in imported profiles", () => {
    expect(() => validateComfyUiModelResourceProfiles([
      { model: "model", estimatedVramGiB: 1, updatedAt: 1.5 },
    ])).toThrow(/timestamp/);
  });

  test("enforces the library cap", () => {
    const many = Array.from({ length: 201 }, (_, index) => ({
      model: "model-" + index, estimatedVramGiB: 1, updatedAt: 1,
    }));
    expect(() => validateComfyUiModelResourceProfiles(many)).toThrow(/at most 200/);
  });
});
