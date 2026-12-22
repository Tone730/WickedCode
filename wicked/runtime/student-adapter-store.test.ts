import { afterEach, describe, expect, test } from "bun:test";
import { appendFile, mkdtemp, rm, symlink, truncate } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PersistentStudentAdapterStore } from "./student-adapter-store";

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
});
