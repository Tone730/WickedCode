import { describe, expect, test } from "bun:test";
import { parseComfyUiHistory, parseComfyUiQueue } from "./comfyui-jobs";

describe("ComfyUI queue and history normalization", () => {
  test("normalizes running and pending queue tuples", () => {
    const result = parseComfyUiQueue({
      queue_running: [[4, "prompt-running", {}, {}, {}]],
      queue_pending: [[5, "prompt-next"], [6, "prompt-later"]],
    });
    expect(result.running).toEqual([{ promptId: "prompt-running", queuePosition: 4, state: "running", outputs: [] }]);
    expect(result.pending.map((job) => job.promptId)).toEqual(["prompt-next", "prompt-later"]);
    expect(result.pending.every((job) => job.state === "pending")).toBe(true);
    expect(result.warnings).toEqual([]);
  });

  test("skips malformed queue rows and reports malformed lists", () => {
    const result = parseComfyUiQueue({ queue_running: [["bad"]], queue_pending: "not-an-array" });
    expect(result.running).toEqual([]);
    expect(result.pending).toEqual([]);
    expect(result.warnings).toHaveLength(2);
  });

  test("maps history status and exposes safe media view paths", () => {
    const result = parseComfyUiHistory({
      "done-1": {
        status: { status_str: "success", completed: true, messages: [["execution_success", { node: "3" }]] },
        outputs: { "3": { images: [{ filename: "frame 01.png", subfolder: "renders/day1", type: "output" }] } },
      },
      "failed-2": { status: { status_str: "error", messages: [["execution_error", "Node failed"]] }, outputs: {} },
      "running-3": { status: { status_str: "running" }, outputs: {} },
      "unknown-4": { outputs: {} },
    });
    expect(result.jobs.map((job) => job.state)).toEqual(["completed", "failed", "running", "unknown"]);
    expect(result.jobs[0].outputs[0]).toMatchObject({
      filename: "frame 01.png", subfolder: "renders/day1", type: "output", mediaKind: "image",
      viewPath: "/view?filename=frame+01.png&subfolder=renders%2Fday1&type=output",
    });
    expect(result.jobs[1].statusMessage).toBe("Node failed");
    expect(result.warnings).toHaveLength(3);
  });

  test("recognizes video, animated, and audio files", () => {
    const result = parseComfyUiHistory({
      job: { status: { status_str: "success" }, outputs: { a: {
        videos: [{ filename: "clip.mp4", subfolder: "", type: "output" }],
        gifs: [{ filename: "loop.webp", subfolder: "", type: "temp" }],
        audio: [{ filename: "voice.wav", subfolder: "audio", type: "output" }],
      } } },
    });
    expect(result.jobs[0].outputs.map((asset) => asset.mediaKind)).toEqual(["video", "animated", "audio"]);
  });

  test("recognizes OpenEXR outputs as PBR images", () => {
    const result = parseComfyUiHistory({
      job: { status: { status_str: "success" }, outputs: { node: {
        images: [{ filename: "metallic.exr", subfolder: "textures", type: "output" }],
      } } },
    });
    expect(result.jobs[0].outputs[0]).toMatchObject({ filename: "metallic.exr", mediaKind: "image", type: "output" });
  });

  test("rejects unsafe paths and unsupported asset types", () => {
    const result = parseComfyUiHistory({
      job: { status: { status_str: "success" }, outputs: { a: { images: [
        { filename: "../secret.png", subfolder: "", type: "output" },
        { filename: "safe.png", subfolder: "../outside", type: "output" },
        { filename: "safe.png", subfolder: "ok", type: "external" },
        { filename: "safe.png", subfolder: "ok", type: "output" },
      ] } } },
    });
    expect(result.jobs[0].outputs).toHaveLength(1);
    expect(result.jobs[0].outputs[0].filename).toBe("safe.png");
  });

  test("bounds large queue, history, and per-job output collections", () => {
    const queueRows = Array.from({ length: 501 }, (_, index) => [index, "queue-" + index]);
    const queue = parseComfyUiQueue({ queue_running: queueRows });
    expect(queue.running).toHaveLength(500);
    expect(queue.warnings).toContain("ComfyUI queue_running was truncated at the 500-job limit.");

    const images = Array.from({ length: 205 }, (_, index) => ({
      filename: "frame-" + index + ".png", subfolder: "", type: "output",
    }));
    const history = parseComfyUiHistory({
      ...Object.fromEntries(Array.from({ length: 501 }, (_, index) => ["job-" + index, { outputs: {} }])),
      "asset-heavy": { outputs: { node: { images } } },
    });
    expect(history.jobs).toHaveLength(500);
    expect(history.warnings).toContain("ComfyUI history was truncated at the 500-job limit.");

    const limitedAssets = parseComfyUiHistory({
      "asset-heavy": { outputs: { node: { images } } },
    });
    expect(limitedAssets.jobs[0].outputs).toHaveLength(200);
  });

  test("rejects overlong prompt IDs in queue and history payloads", () => {
    const longId = "p".repeat(201);
    const maxId = "m".repeat(200);
    const queue = parseComfyUiQueue({ queue_running: [[0, longId], [1, maxId], [2, "valid-id"]] });
    expect(queue.running.map((job) => job.promptId)).toEqual([maxId, "valid-id"]);
    expect(queue.warnings).toHaveLength(1);

    const history = parseComfyUiHistory({
      [longId]: {},
      [maxId]: {},
      "valid-id": {},
    });
    expect(history.jobs.map((job) => job.promptId)).toEqual([maxId, "valid-id"]);
    expect(history.warnings).toHaveLength(1);
  });

  test("rejects non-object API payloads", () => {
    expect(() => parseComfyUiQueue([])).toThrow(/queue response/);
    expect(() => parseComfyUiHistory([])).toThrow(/history response/);
  });
});
