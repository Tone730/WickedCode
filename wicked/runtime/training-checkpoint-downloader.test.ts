import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadTrainingCheckpoint, type TrainingCheckpointFetch } from "./training-checkpoint-downloader";

const weights = new TextEncoder().encode("fake-safetensors-test-payload");
const config = new TextEncoder().encode('{"model_type":"test"}');
const revision = "2e1fd397ee46e1388853d2af2c993145b0f1098a";
const repo = "Qwen/Qwen2.5-Coder-1.5B-Instruct";
const gitBlob = (bytes: Uint8Array) =>
  createHash("sha1").update("blob " + bytes.byteLength + "\0").update(bytes).digest("hex");
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const directories: string[] = [];

async function storage(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "wicked-training-checkpoint-"));
  directories.push(directory);
  return directory;
}
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

function mockFetcher(options: { badHash?: boolean; delay?: boolean } = {}): TrainingCheckpointFetch {
  const siblings = [
    { rfilename: "model.safetensors", size: weights.byteLength, blobId: gitBlob(weights), lfs: { size: weights.byteLength, oid: "sha256:" + (options.badHash ? "0".repeat(64) : sha256(weights)) } },
    { rfilename: "config.json", size: config.byteLength, blobId: gitBlob(config) },
    { rfilename: "README.md", size: 12, blobId: "0".repeat(40) },
  ];
  return async (url, init) => {
    expect(init.redirect).toBe("error") === url.includes("/api/models/");
    if (url.includes("/api/models/")) {
      return new Response(JSON.stringify({ id: repo, sha: revision, gated: false, private: false, siblings }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/model.safetensors")) return new Response(weights, { status: 200, headers: { "content-length": String(weights.byteLength) } });
    if (url.endsWith("/config.json")) return new Response(config, { status: 200, headers: { "content-length": String(config.byteLength) } });
    return new Response("not found", { status: 404 });
  };
}

describe("pinned training checkpoint downloader", () => {
  test("downloads only catalog-allowlisted files and atomically publishes a verified checkpoint", async () => {
    const root = await storage();
    const updates: number[] = [];
    const result = await downloadTrainingCheckpoint({
      checkpointId: "qwen2.5-coder-1.5b-instruct",
      storageDirectory: root,
      fetcher: mockFetcher(),
      onProgress: (progress) => updates.push(progress.progress),
    });
    expect(result.files).toBe(2);
    expect(result.bytes).toBe(weights.byteLength + config.byteLength);
    expect(await readFile(join(result.directory, "model.safetensors"))).toEqual(weights);
    expect(await readFile(join(result.directory, "config.json"))).toEqual(config);
    expect(await readdir(result.directory)).not.toContain("README.md");
    expect(result.manifest.find((item) => item.path === "model.safetensors")?.sha256).toBe(sha256(weights));
    expect(updates.at(-1)).toBe(100);
  });

  test("rejects corrupt LFS content and removes the staging tree", async () => {
    const root = await storage();
    await expect(downloadTrainingCheckpoint({
      checkpointId: "qwen2.5-coder-1.5b-instruct",
      storageDirectory: root,
      fetcher: mockFetcher({ badHash: true }),
    })).rejects.toThrow("integrity");
    expect(await readdir(root)).toEqual([]);
  });

  test("rejects unknown checkpoint IDs before making requests", async () => {
    const root = await storage();
    let calls = 0;
    await expect(downloadTrainingCheckpoint({
      checkpointId: "https://example.com/model",
      storageDirectory: root,
      fetcher: async () => { calls++; return new Response("{}"); },
    })).rejects.toThrow("Unknown training checkpoint");
    expect(calls).toBe(0);
  });

  test("rejects a manifest whose pinned revision does not match the catalog", async () => {
    const root = await storage();
    const fetcher: TrainingCheckpointFetch = async () => new Response(JSON.stringify({
      id: repo, sha: "a".repeat(40), gated: false, private: false, siblings: [],
    }), { status: 200 });
    await expect(downloadTrainingCheckpoint({
      checkpointId: "qwen2.5-coder-1.5b-instruct", storageDirectory: root, fetcher,
    })).rejects.toThrow("pinned checkpoint revision");
    expect(await readdir(root)).toEqual([]);
  });

  test("rejects an untrusted redirect and cleans up partial checkpoint files", async () => {
    const root = await storage();
    let fileRequests = 0;
    const base = mockFetcher();
    const fetcher: TrainingCheckpointFetch = async (url, init) => {
      if (url.includes("/api/models/")) return base(url, init);
      fileRequests++;
      return new Response(null, { status: 302, headers: { location: "https://attacker.invalid/weights" } });
    };
    await expect(downloadTrainingCheckpoint({
      checkpointId: "qwen2.5-coder-1.5b-instruct", storageDirectory: root, fetcher,
    })).rejects.toThrow("trusted HTTPS");
    expect(fileRequests).toBe(1);
    expect(await readdir(root)).toEqual([]);
  });
});
