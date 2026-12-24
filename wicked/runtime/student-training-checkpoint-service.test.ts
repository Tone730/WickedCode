import { describe, expect, test } from "bun:test";
import { createStudentCheckpointDownloadService } from "./student-training-checkpoint-service";
import type { InstalledTrainingCheckpoint, TrainingCheckpointFetch } from "./training-checkpoint-downloader";
import { createHash } from "node:crypto";

const bytes = new TextEncoder().encode("weights");
const sha = createHash("sha256").update(bytes).digest("hex");
const blob = createHash("sha1").update("blob " + bytes.length + "\\0").update(bytes).digest("hex");
const revision = "2e1fd397ee46e1388853d2af2c993145b0f1098a";
const repo = "Qwen/Qwen2.5-Coder-1.5B-Instruct";

function fetcher(waitForAbort?: boolean): TrainingCheckpointFetch {
  return async (url, init) => {
    if (url.includes("/api/models/")) {
      return new Response(JSON.stringify({
        id: repo, sha: revision, private: false, gated: false,
        tags: ["license:apache-2.0"],
        siblings: [
          { rfilename: "model.safetensors", size: bytes.length, blobId: blob,
            lfs: { size: bytes.length, oid: "sha256:" + sha } },
          { rfilename: "config.json", size: 2, blobId: createHash("sha1").update("blob 2\\0{}").digest("hex") },
        ],
      }), { status: 200 });
    }
    if (waitForAbort) {
      return await new Promise<Response>((_resolve, reject) => {
        const signal = init.signal;
        if (signal?.aborted) reject(new DOMException("Aborted", "AbortError"));
        else signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      });
    }
    const payload = url.endsWith("model.safetensors") ? bytes : new TextEncoder().encode("{}");
    return new Response(payload, { status: 200, headers: { "content-length": String(payload.length) } });
  };
}

describe("student checkpoint download lifecycle", () => {
  test("publishes completed download state and isolates observer mutation", async () => {
    const service = createStudentCheckpointDownloadService({
      storageDirectory: "unused",
      now: () => 123,
      download: async (options) => {
        options.onProgress?.({
          checkpointId: "qwen2.5-coder-1.5b-instruct", file: "model.safetensors",
          filesCompleted: 0, filesTotal: 1, bytesReceived: 2, totalBytes: 7, progress: 28,
        });
        return {
          checkpointId: "qwen2.5-coder-1.5b-instruct", directory: "local/checkpoint",
          files: 1, bytes: 7, manifest: [{ path: "model.safetensors", sizeBytes: 7, sha256: sha, gitBlobId: blob }],
        } satisfies InstalledTrainingCheckpoint;
      },
    });
    const seen: string[] = [];
    service.subscribe((status) => { seen.push(status.phase); if (status.progress) status.progress.file = "mutated"; });
    const result = await service.start("qwen2.5-coder-1.5b-instruct");
    expect(result.directory).toBe("local/checkpoint");
    expect(service.getStatus().phase).toBe("completed");
    expect(service.getStatus().progress?.file).toBe("model.safetensors");
    expect(service.getStatus().updatedAt).toBe(123);
    expect(seen).toContain("downloading");
    expect(seen.at(-1)).toBe("completed");
    await service.close();
    expect(service.getStatus().phase).toBe("closed");
  });

  test("rejects overlapping starts and supports cancellation", async () => {
    const service = createStudentCheckpointDownloadService({
      storageDirectory: "unused",
      download: async (options) => new Promise<InstalledTrainingCheckpoint>((_resolve, reject) => {
        options.signal?.addEventListener("abort", () => reject(new DOMException("Cancelled", "AbortError")), { once: true });
      }),
    });
    const run = service.start("qwen2.5-coder-1.5b-instruct");
    await Promise.resolve();
    await expect(service.start("qwen2.5-coder-1.5b-instruct")).rejects.toThrow("already active");
    expect(await service.cancel()).toBe(true);
    await expect(run).rejects.toThrow("Cancelled");
    expect(service.getStatus().phase).toBe("cancelled");
    expect(await service.cancel()).toBe(false);
    await service.close();
  });

  test("rejects malformed IDs before invoking the downloader", async () => {
    let calls = 0;
    const service = createStudentCheckpointDownloadService({
      storageDirectory: "unused",
      download: async () => { calls++; throw new Error("unexpected"); },
    });
    await expect(service.start("../escape")).rejects.toThrow("Invalid student checkpoint ID");
    expect(calls).toBe(0);
    await service.close();
  });

  test("closes an active download and rejects future starts", async () => {
    const service = createStudentCheckpointDownloadService({
      storageDirectory: "unused",
      download: async (options) => new Promise<InstalledTrainingCheckpoint>((_resolve, reject) => {
        options.signal?.addEventListener("abort", () => reject(new DOMException("Cancelled", "AbortError")), { once: true });
      }),
    });
    const run = service.start("qwen2.5-coder-1.5b-instruct");
    await Promise.resolve();
    await service.close();
    await expect(run).rejects.toThrow();
    expect(service.getStatus().phase).toBe("closed");
    await expect(service.start("qwen2.5-coder-1.5b-instruct")).rejects.toThrow("closed");
  });
});
