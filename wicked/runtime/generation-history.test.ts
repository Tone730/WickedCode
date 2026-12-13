import { describe, expect, test } from "bun:test";
import { createGenerationHistory, generationRecordFromComfyUiJob, type GenerationRecord } from "./generation-history";

const sample: GenerationRecord = {
  id: "job-1", kind: "video", state: "completed", prompt: "A cinematic city at night",
  createdAt: 100, updatedAt: 120, provider: "local-comfyui", model: "video-model",
  artifacts: [{ id: "out-1", kind: "video", label: "Final render", uri: "file:///media/render.mp4" }],
};

describe("generation history", () => {
  test("stores, filters, sorts, and returns detached records", () => {
    const history = createGenerationHistory([sample, { ...sample, id: "job-2", kind: "image", createdAt: 200, updatedAt: 210, artifacts: [] }]);
    expect(history.list({ kind: "video" })[0].id).toBe("job-1");
    expect(history.list({ query: "cinematic", state: "completed" })).toHaveLength(2);
    const record = history.get("job-1")!;
    record.artifacts[0].label = "mutated";
    expect(history.get("job-1")?.artifacts[0].label).toBe("Final render");
  });

  test("updates and removes records by stable ID", () => {
    const history = createGenerationHistory([sample]);
    expect(history.save({ ...sample, state: "failed", updatedAt: 130 }).state).toBe("failed");
    expect(history.remove("job-1")).toBe(true);
    expect(history.remove("job-1")).toBe(false);
  });

  test("keeps original creation time and terminal state when stale queue snapshots arrive", () => {
    const history = createGenerationHistory([sample]);
    const stale = history.save({
      ...sample, state: "running", createdAt: 300, updatedAt: 310, artifacts: [],
    });
    expect(stale.state).toBe("completed");
    expect(stale.createdAt).toBe(100);
    expect(stale.artifacts).toEqual(sample.artifacts);
  });

  test("rejects invalid timestamps, executable artifact URIs, and oversized limits", () => {
    expect(() => createGenerationHistory([{ ...sample, updatedAt: 99 }])).toThrow("timestamps");
    expect(() => createGenerationHistory([{ ...sample, artifacts: [{ ...sample.artifacts[0], uri: "javascript:alert(1)" }] }])).toThrow("not allowed");
    expect(() => createGenerationHistory([sample]).list({ limit: 501 })).toThrow("1 to 500");
  });

  test("clears history and enforces bounded record counts", () => {
    const history = createGenerationHistory([sample]);
    expect(history.clear()).toBe(1);
    expect(history.size).toBe(0);
    expect(() => createGenerationHistory(Array.from({ length: 2001 }, (_, i) => ({ ...sample, id: "job-" + i })))).toThrow("2000 record");
  });
});
