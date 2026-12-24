import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installTrainingCheckpoint } from "./training-checkpoint-download";

const revision = "31b70e2e869a7173562077fd711b654946d38674";
const weights = new TextEncoder().encode("verified safetensors fixture");
const config = new TextEncoder().encode('{"model_type":"smollm"}');
const sha256 = createHash("sha256").update(weights).digest("hex");
const gitBlob = createHash("sha1").update(`blob ${config.byteLength}\0`).update(config).digest("hex");
const directories: string[] = [];

async function storage(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "wicked-training-checkpoint-"));
  directories.push(directory);
  return directory;
}
function metadata(overrides: Record<string, unknown> = {}) {
  return {
    id: "HuggingFaceTB/SmolLM2-1.7B-Instruct",
    sha: revision,
    private: false,
    gated: false,
    tags: ["license:apache-2.0"],
    siblings: [
      { rfilename: "model.safetensors", size: weights.byteLength, lfs: { oid: "sha256:" + sha256, size: weights.byteLength } },
      { rfilename: "config.json", size: config.byteLength, blobId: gitBlob },
      { rfilename: "README.md", size: 99, blobId: "0".repeat(40) },
    ],
    ...overrides,
  };
}
function fakeFetcher(options: { model?: Record<string, unknown>; tamperWeights?: boolean } = {}) {
  const requested: string[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    requested.push(url);
    if (url.includes("/api/models/")) {
      expect(init.redirect).toBe("error");
      return new Response(JSON.stringify(metadata(options.model)), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.endsWith("/model.safetensors")) {
      return new Response(options.tamperWeights ? new TextEncoder().encode("tampered") : weights, { status: 200 });
    }
    if (url.endsWith("/config.json")) return new Response(config, { status: 200 });
    throw new Error("Unexpected URL: " + url);
  };
  return { fetcher, requested };
}
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("verified training checkpoint downloader", () => {
  test("downloads catalog-pinned files, verifies LFS SHA-256 and Git blob SHA-1, then atomically publishes", async () => {
    const root = await storage();
    const { fetcher, requested } = fakeFetcher();
    const progress: number[] = [];
    const result = await installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct",
      storageDirectory: root,
      fetcher,
      getAvailableBytes: async () => 20 * 1024 * 1024 * 1024,
      onProgress: (value) => progress.push(value.totalBytes),
    });
    expect(result.revision).toBe(revision);
    expect(result.files.map((file) => file.path).sort()).toEqual(["config.json", "model.safetensors"]);
    expect(await readFile(join(result.directory, "model.safetensors"))).toEqual(weights);
    expect(await readFile(join(result.directory, "config.json"))).toEqual(config);
    expect(JSON.parse(await readFile(result.manifestPath, "utf8")).trustRemoteCode).toBe(false);
    expect(progress.at(-1)).toBe(weights.byteLength + config.byteLength);
    expect(requested.every((url) => !url.includes("/README.md"))).toBe(true);
    expect((await readdir(root)).sort()).toEqual(["smollm2-1.7b-instruct"]);
  });

  test("rejects an unexpected revision and a non-Apache license before downloading", async () => {
    const root = await storage();
    const wrongRevision = fakeFetcher({ model: { ...metadata(), sha: "0".repeat(40) } });
    await expect(installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct", storageDirectory: root,
      fetcher: wrongRevision.fetcher, getAvailableBytes: async () => 20 * 1024 ** 3,
    })).rejects.toThrow("immutable revision");
    const wrongLicense = fakeFetcher({ model: { ...metadata(), tags: ["license:mit"] } });
    await expect(installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct", storageDirectory: root,
      fetcher: wrongLicense.fetcher, getAvailableBytes: async () => 20 * 1024 ** 3,
    })).rejects.toThrow("Apache-2.0");
    expect(wrongLicense.requested.some((url) => url.includes("/resolve/"))).toBe(false);
  });

  test("rejects unsafe paths and files without upstream integrity metadata", async () => {
    const root = await storage();
    const unsafe = fakeFetcher({ model: { ...metadata(), siblings: [
      { rfilename: "../escape.safetensors", size: 10, blobId: "0".repeat(40) },
    ] } });
    await expect(installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct", storageDirectory: root,
      fetcher: unsafe.fetcher, getAvailableBytes: async () => 20 * 1024 ** 3,
    })).rejects.toThrow("Safetensors");
    const missingHash = fakeFetcher({ model: { ...metadata(), siblings: [
      { rfilename: "model.safetensors", size: weights.byteLength },
    ] } });
    await expect(installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct", storageDirectory: root,
      fetcher: missingHash.fetcher, getAvailableBytes: async () => 20 * 1024 ** 3,
    })).rejects.toThrow("verifiable upstream hash");
  });

  test("removes staging data after a corrupt file and refuses to overwrite an installed checkpoint", async () => {
    const root = await storage();
    const corrupt = fakeFetcher({ tamperWeights: true });
    await expect(installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct", storageDirectory: root,
      fetcher: corrupt.fetcher, getAvailableBytes: async () => 20 * 1024 ** 3,
    })).rejects.toThrow("size");
    expect(await readdir(root)).toEqual([]);
    const good = fakeFetcher();
    await installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct", storageDirectory: root,
      fetcher: good.fetcher, getAvailableBytes: async () => 20 * 1024 ** 3,
    });
    await expect(installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct", storageDirectory: root,
      fetcher: good.fetcher, getAvailableBytes: async () => 20 * 1024 ** 3,
    })).rejects.toThrow("already installed");
  });

  test("checks disk space before starting file transfers", async () => {
    const root = await storage();
    const { fetcher, requested } = fakeFetcher();
    await expect(installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct", storageDirectory: root,
      fetcher, getAvailableBytes: async () => 1,
    })).rejects.toThrow("Insufficient free disk space");
    expect(requested.some((url) => url.includes("/resolve/"))).toBe(false);
  });

  test("cancels before network work and rejects arbitrary checkpoint IDs", async () => {
    const root = await storage();
    const controller = new AbortController();
    controller.abort();
    let called = false;
    await expect(installTrainingCheckpoint({
      checkpointId: "smollm2-1.7b-instruct", storageDirectory: root,
      signal: controller.signal, fetcher: async () => { called = true; return new Response(); },
    })).rejects.toThrow("cancelled");
    await expect(installTrainingCheckpoint({
      checkpointId: "https://example.invalid/model", storageDirectory: root,
      fetcher: async () => new Response(),
    })).rejects.toThrow("Unknown training checkpoint");
    expect(called).toBe(false);
  });
});
