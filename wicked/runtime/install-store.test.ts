import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createInstallRecord, transitionInstall } from "./install-state"
import { listInstallRecords, loadInstallRecord, saveInstallRecord } from "./install-store"

const descriptor = {
  source: "catalog",
  modelId: "model-7b",
  url: "https://huggingface.co/example/model/resolve/main/model.gguf",
  sha256: "a".repeat(64),
  expectedBytes: 100,
  allowedHosts: ["huggingface.co"],
}
const directories: string[] = []

async function storage(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "wicked-install-store-"))
  directories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

describe("persistent install record store", () => {
  test("saves, updates, loads, and lists records", async () => {
    const directory = await storage()
    const queued = createInstallRecord({ jobId: "job_1", descriptor, now: 1 })
    await saveInstallRecord(directory, queued)
    const downloading = transitionInstall(queued, "downloading", { bytesReceived: 25, now: 2 })
    await saveInstallRecord(directory, downloading)
    expect(await loadInstallRecord(directory, "job_1")).toEqual(downloading)
    expect(await listInstallRecords(directory)).toEqual([downloading])
  })

  test("returns empty results for missing stores and missing records", async () => {
    const directory = join(await storage(), "not-created")
    expect(await listInstallRecords(directory)).toEqual([])
    expect(await loadInstallRecord(directory, "missing")).toBeUndefined()
  })

  test("rejects unsafe IDs and corrupt or mismatched records", async () => {
    const directory = await storage()
    await expect(loadInstallRecord(directory, "../escape")).rejects.toThrow("Invalid install job ID")
    await writeFile(join(directory, "a".repeat(64) + ".json"), JSON.stringify({ jobId: "job_2" }))
    await expect(listInstallRecords(directory)).rejects.toThrow("invalid fields")
  })
})
