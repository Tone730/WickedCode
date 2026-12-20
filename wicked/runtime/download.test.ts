import { afterEach, describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { downloadModelArtifact, modelArtifactFilename, type ModelFetch } from "./download"

const bytes = new TextEncoder().encode("sample model artifact")
const digest = createHash("sha256").update(bytes).digest("hex")
const descriptor = {
  source: "trusted-catalog",
  modelId: "publisher/model/7b-q4",
  url: "https://huggingface.co/publisher/model/resolve/main/artifact.gguf",
  expectedBytes: bytes.byteLength,
  sha256: digest,
  allowedHosts: ["huggingface.co", "cdn-lfs.huggingface.co", "cas-bridge.xethub.hf.co"],
}
const directories: string[] = []

async function storage(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "wicked-model-test-"))
  directories.push(directory)
  return directory
}

function responseFetcher(body = bytes, headers: Record<string, string> = {}): ModelFetch {
  return async () => new Response(body, { status: 200, headers })
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

describe("model artifact downloader", () => {
  test("derives stable opaque filenames without exposing model IDs", () => {
    const filename = modelArtifactFilename("huggingface", "owner/model@revision:file.gguf", "gguf");
    expect(filename).toMatch(/^[a-f0-9]{64}\.gguf$/);
    expect(filename).not.toContain("owner");
    expect(modelArtifactFilename("huggingface", "owner/model@revision:file.gguf", "gguf")).toBe(filename);
    expect(() => modelArtifactFilename("", "model", "gguf")).toThrow();
  });

  test("streams, reports progress, verifies checksum, and publishes artifact", async () => {
    const directory = await storage()
    const updates: number[] = []
    const result = await downloadModelArtifact({
      storageDirectory: directory,
      descriptor,
      fetcher: responseFetcher(bytes, { "content-length": String(bytes.byteLength) }),
      onProgress: (progress) => updates.push(progress.bytesReceived),
      extension: "gguf",
    })
    expect(await readFile(result.path)).toEqual(bytes)
    expect(result.sha256).toBe(digest)
    expect(result.bytesReceived).toBe(bytes.byteLength)
    expect(updates.at(-1)).toBe(bytes.byteLength)
    expect((await readdir(directory)).every((name) => !name.endsWith(".part"))).toBe(true)
  })

  test("rejects a checksum mismatch and removes partial data", async () => {
    const directory = await storage()
    await expect(downloadModelArtifact({
      storageDirectory: directory,
      descriptor: { ...descriptor, sha256: "0".repeat(64) },
      fetcher: responseFetcher(),
    })).rejects.toThrow("SHA-256")
    expect(await readdir(directory)).toEqual([])
  })

  test("rejects wrong size and host redirects without leaving partial files", async () => {
    const directory = await storage()
    await expect(downloadModelArtifact({
      storageDirectory: directory,
      descriptor: { ...descriptor, expectedBytes: bytes.byteLength + 1 },
      fetcher: responseFetcher(),
    })).rejects.toThrow("size")
    await expect(downloadModelArtifact({
      storageDirectory: directory,
      descriptor,
      fetcher: async () => new Response(null, { status: 302, headers: { location: "https://evil.example/file" } }),
    })).rejects.toThrow("escaped Wicked Code");
    let hop = 0;
    const redirected = await downloadModelArtifact({
      storageDirectory: await storage(),
      descriptor,
      fetcher: async (url, init) => {
        expect(init.redirect).toBe("manual");
        hop++;
        if (hop === 1) return new Response(null, { status: 302, headers: { location: "https://cdn-lfs.huggingface.co/artifact.gguf" } });
        expect(url).toContain("cdn-lfs.huggingface.co");
        return new Response(bytes, { status: 200, headers: { "content-length": String(bytes.byteLength) } });
      },
    });
    expect(redirected.sha256).toBe(digest);
    expect(hop).toBe(2)
    expect(await readdir(directory)).toEqual([])
  })

  test("uses opaque filenames and refuses to overwrite an existing artifact", async () => {
    const directory = await storage()
    const first = await downloadModelArtifact({ storageDirectory: directory, descriptor, fetcher: responseFetcher() })
    expect(first.path).not.toContain(descriptor.modelId)
    await expect(downloadModelArtifact({ storageDirectory: directory, descriptor, fetcher: responseFetcher() })).rejects.toThrow()
    expect(await readFile(first.path)).toEqual(bytes)
  })


  test("cancels the response stream when a progress consumer fails", async () => {
    const directory = await storage()
    let cancelled = false
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(bytes) },
      cancel() { cancelled = true },
    })
    await expect(downloadModelArtifact({
      storageDirectory: directory,
      descriptor,
      fetcher: async () => new Response(body, { status: 200 }),
      onProgress: () => { throw new Error("progress consumer failed") },
    })).rejects.toThrow("progress consumer failed")
    expect(cancelled).toBe(true)
    expect(await readdir(directory)).toEqual([])
  })

  test("honors cancellation before opening a network request", async () => {
    const directory = await storage()
    const controller = new AbortController()
    controller.abort()
    let called = false
    await expect(downloadModelArtifact({
      storageDirectory: directory,
      descriptor,
      signal: controller.signal,
      fetcher: async () => { called = true; return new Response(bytes) },
    })).rejects.toThrow("cancelled")
    expect(called).toBe(false)
    expect(await readdir(directory)).toEqual([])
  })
})
