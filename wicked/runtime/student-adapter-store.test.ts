import { afterEach, describe, expect, test } from "bun:test";
import { appendFile, mkdtemp, rm, symlink, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PersistentStudentAdapterStore } from "./student-adapter-store";
import { createHash } from "node:crypto";
import type { StudentAdapterManifest } from "./student-adapter-manifest";

const directories: string[] = [];

async function storage(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "wicked-student-adapters-"));
  directories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("persistent student adapter store", () => {
  test("publishes a manifest beside the typed artifact and verifies both on reload", async () => {
    const root = await storage();
    const store = new PersistentStudentAdapterStore(root);
    const bytes = new TextEncoder().encode("verified-gguf-lora");
    const digest = createHash("sha256").update(bytes).digest("hex");
    const manifest: StudentAdapterManifest = {
      schemaVersion: 1,
      adapterId: "manifest-v1",
      format: "gguf-lora",
      baseModel: {
        catalogId: "qwen2.5-coder-1.5b-instruct",
        repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
        revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
      },
      artifact: { path: "adapter.gguf", sha256: digest, sizeBytes: bytes.byteLength },
      training: { backend: "test-trainer", backendVersion: "1.0.0", startedAt: 10, completedAt: 20 },
      evaluation: { benchmarkId: "held-out-v1", score: 0.9, sampleCount: 100, passedAt: 30 },
      createdAt: 40,
      converter: { name: "llama.cpp", revision: "b13559".padEnd(40, "0"), outputType: "f16" },
    };
    const candidate = await store.publishCandidateWithManifest(manifest, bytes);
    expect(candidate.artifactPath).toBe("manifest-v1/adapter.gguf");
    expect(candidate.manifest).toEqual(manifest);
    expect(await store.verify(candidate)).toBe(true);
    await store.promote(candidate);
    const reopened = await store.getActive();
    expect(reopened).toEqual(candidate);
    expect(await store.verify({ ...candidate, manifest: { ...manifest, evaluation: { ...manifest.evaluation, score: 0.1 } } })).toBe(false);
  });

  test("rejects manifest publication when artifact bytes do not match declared hash", async () => {
    const store = new PersistentStudentAdapterStore(await storage());
    const bytes = new TextEncoder().encode("actual-bytes");
    const manifest: StudentAdapterManifest = {
      schemaVersion: 1, adapterId: "bad-manifest", format: "peft-safetensors",
      baseModel: {
        catalogId: "qwen2.5-coder-1.5b-instruct",
        repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
        revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
      },
      artifact: { path: "adapter_model.safetensors", sha256: "0".repeat(64), sizeBytes: bytes.byteLength },
      training: { backend: "test", backendVersion: "1", startedAt: 1, completedAt: 2 },
      evaluation: { benchmarkId: "held-out", score: 0.8, sampleCount: 10, passedAt: 3 },
      createdAt: 4,
    };
    await expect(store.publishCandidateWithManifest(manifest, bytes)).rejects.toThrow("checksum");
  });

  test("publishes immutable artifacts, verifies hashes, promotes, and restores versions", async () => {
    const store = new PersistentStudentAdapterStore(await storage());
    const first = await store.publishCandidate("adapter-v1", new TextEncoder().encode("adapter-one"), 1);
    expect(await store.verify(first)).toBe(true);
    await store.promote(first);
    expect(await store.getActive()).toEqual(first);

    const second = await store.publishCandidate("adapter-v2", new TextEncoder().encode("adapter-two"), 2);
    await store.promote(second);
    expect(await store.getActive()).toEqual(second);

    await store.restore(first);
    expect(await store.getActive()).toEqual(first);
    await store.restore(null);
    expect(await store.getActive()).toBeNull();
  });

  test("rejects reused IDs and refuses to promote a mismatched checksum", async () => {
    const store = new PersistentStudentAdapterStore(await storage());
    const candidate = await store.publishCandidate("immutable", new TextEncoder().encode("original"));
    await expect(store.publishCandidate("immutable", new TextEncoder().encode("replacement"))).rejects.toThrow("cannot be reused");
    const forged = { ...candidate, sha256: "0".repeat(64) };
    expect(await store.verify(forged)).toBe(false);
    await expect(store.promote(forged)).rejects.toThrow("unverified");
    expect(await store.getActive()).toBeNull();
  });

  test("detects artifact tampering after publication", async () => {
    const root = await storage();
    const store = new PersistentStudentAdapterStore(root);
    const candidate = await store.publishCandidate("tampered", new TextEncoder().encode("original"));
    await appendFile(join(root, "tampered", "adapter.bin"), "changed");
    expect(await store.verify(candidate)).toBe(false);
    await expect(store.promote(candidate)).rejects.toThrow("unverified");
  });

  test("rejects unsafe artifact paths and symlinked artifact directories", async () => {
    const root = await storage();
    const store = new PersistentStudentAdapterStore(root);
    const candidate = await store.publishCandidate("safe", new TextEncoder().encode("content"));
    expect(await store.verify({ ...candidate, artifactPath: "../outside.bin" })).toBe(false);

    const external = await mkdtemp(join(tmpdir(), "wicked-adapter-external-"));
    directories.push(external);
    await symlink(external, join(root, "linked"), "junction");
    expect(await store.verify({ ...candidate, artifactPath: "linked/adapter.bin" })).toBe(false);
  });

  test("rejects empty and oversized artifacts", async () => {
    const root = await storage();
    const store = new PersistentStudentAdapterStore(root);
    await expect(store.publishCandidate("empty", new Uint8Array())).rejects.toThrow("empty");

    const candidate = await store.publishCandidate("oversized", new TextEncoder().encode("small"));
    // A sparse file exercises the verification limit without allocating 4 GiB.
    await truncate(join(root, "oversized", "adapter.bin"), 4 * 1024 * 1024 * 1024 + 1);
    expect(await store.verify(candidate)).toBe(false);
  });
  test("streams a converted GGUF into immutable storage and rejects altered source bytes", async () => {
    const root = await storage();
    const sourceDir = await storage();
    const sourcePath = join(sourceDir, "converted.gguf");
    const bytes = new TextEncoder().encode("large-file-streaming-fixture");
    await writeFile(sourcePath, bytes);
    const digest = createHash("sha256").update(bytes).digest("hex");
    const manifest: StudentAdapterManifest = {
      schemaVersion: 1,
      adapterId: "stream-import-v1",
      format: "gguf-lora",
      baseModel: {
        catalogId: "qwen2.5-coder-1.5b-instruct",
        repository: "Qwen/Qwen2.5-Coder-1.5B-Instruct",
        revision: "2e1fd397ee46e1388853d2af2c993145b0f1098a",
      },
      artifact: { path: "adapter.gguf", sha256: digest, sizeBytes: bytes.byteLength },
      training: { backend: "test-trainer", backendVersion: "1.0.0", startedAt: 10, completedAt: 20 },
      evaluation: { benchmarkId: "held-out-v1", score: 0.9, sampleCount: 100, passedAt: 30 },
      createdAt: 40,
      converter: { name: "llama.cpp", revision: "6a72ead8115d17ffe8d37bd32d49cd1135548f96", outputType: "f16" },
    };
    const store = new PersistentStudentAdapterStore(root);
    const candidate = await store.publishCandidateFromFileWithManifest(manifest, sourcePath);
    expect(candidate.artifactPath).toBe("stream-import-v1/adapter.gguf");
    expect(await store.verify(candidate)).toBe(true);
    await store.promote(candidate);
    expect(await store.getActive()).toEqual(candidate);

    const badManifest = { ...manifest, adapterId: "stream-import-bad", artifact: { ...manifest.artifact, sha256: "0".repeat(64) } };
    await expect(store.publishCandidateFromFileWithManifest(badManifest, sourcePath)).rejects.toThrow("SHA-256");
  });

});
