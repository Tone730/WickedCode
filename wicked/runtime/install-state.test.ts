import { describe, expect, test } from "bun:test"
import {
  createInstallRecord,
  isTerminalInstallStatus,
  transitionInstall,
  validateDownloadDescriptor,
} from "./install-state"

const descriptor = {
  source: "huggingface",
  modelId: "org/model-7b-q4",
  url: "https://huggingface.co/org/model/resolve/main/model.gguf",
  expectedBytes: 1000,
  sha256: "a".repeat(64),
  allowedHosts: ["huggingface.co", "cdn-lfs.huggingface.co"],
}

describe("model install state", () => {
  test("validates HTTPS and explicit host trust", () => {
    expect(validateDownloadDescriptor(descriptor)).toEqual([])
    expect(validateDownloadDescriptor({ ...descriptor, url: "http://cdn.example.com/a" })).toContain(
      "Downloads must use HTTPS.",
    )
    expect(validateDownloadDescriptor({ ...descriptor, url: "https://other.example/a" })).toContain(
      "Download host is not in the trusted host list.",
    )
    expect(validateDownloadDescriptor({ ...descriptor, allowedHosts: ["evil.example"] })).toContain(
      "Download host allowlist contains a host outside Wicked Code's trusted model-source registry.",
    )
    expect(validateDownloadDescriptor({ ...descriptor, sha256: undefined })).toContain(
      "A verified SHA-256 is required before installation.",
    )
    expect(validateDownloadDescriptor({ ...descriptor, expectedBytes: undefined })).toContain(
      "A verified expected artifact size is required.",
    )
  })

  test("tracks progress through verification and install", () => {
    const queued = createInstallRecord({ jobId: "job_1", descriptor, now: 10 })
    const downloading = transitionInstall(queued, "downloading", { bytesReceived: 250, now: 20 })
    expect(downloading.progress).toBe(25)
    const verifying = transitionInstall(downloading, "verifying", { bytesReceived: 1000, now: 30 })
    const installed = transitionInstall(verifying, "installed", { now: 40 })
    expect(installed.progress).toBe(100)
    expect(isTerminalInstallStatus(installed.status)).toBe(true)
  })

  test("rejects backwards progress, oversize artifacts, and invalid transitions", () => {
    const queued = createInstallRecord({ jobId: "job_2", descriptor })
    const downloading = transitionInstall(queued, "downloading", { bytesReceived: 500 })
    expect(() => transitionInstall(downloading, "verifying", { bytesReceived: 200 })).toThrow()
    expect(() => transitionInstall(downloading, "verifying", { bytesReceived: 1001 })).toThrow()
    expect(() => transitionInstall(queued, "installed")).toThrow()
    const failed = transitionInstall(queued, "failed", { error: "Temporary failure" })
    const retried = transitionInstall(failed, "queued")
    expect(retried.bytesReceived).toBe(0)
    expect(retried.progress).toBe(0)
    const partial = transitionInstall(transitionInstall(retried, "downloading", { bytesReceived: 400 }), "verifying")
    expect(() => transitionInstall(partial, "installed")).toThrow("Artifact size must match")
  })

  test("requires failure detail and validates job IDs", () => {
    expect(() => createInstallRecord({ jobId: "../bad", descriptor })).toThrow()
    const queued = createInstallRecord({ jobId: "job_3", descriptor })
    expect(() => transitionInstall(queued, "failed")).toThrow()
    expect(transitionInstall(queued, "failed", { error: "Network error" }).error).toBe("Network error")
  })
})
