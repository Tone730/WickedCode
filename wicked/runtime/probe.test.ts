import { describe, expect, test } from "bun:test"
import { probeHardware, type CommandResult } from "./probe"

const success = (stdout: string): CommandResult => ({ status: 0, stdout, stderr: "" })
const missing = (): CommandResult => ({ status: null, stdout: "", stderr: "", error: "not found" })

describe("probeHardware", () => {
  test("identifies NVIDIA and parses VRAM without claiming CUDA initialized", async () => {
    const report = await probeHardware({
      platform: "win32",
      totalMemoryBytes: 16 * 1024 ** 3,
      runner: (command) =>
        command === "nvidia-smi"
          ? success("NVIDIA GeForce RTX 4070, 12288 MiB, 555.12")
          : missing(),
    })
    expect(report.gpuName).toBe("NVIDIA GeForce RTX 4070")
    expect(report.snapshot.gpu?.vendor).toBe("nvidia")
    expect(report.snapshot.gpu?.memoryGiB).toBe(12)
    expect(report.backendCandidates).toContain("cuda")
    expect(report.snapshot.availableBackends).toEqual(["cpu"])
  })

  test("detects AMD through AMD management tooling", async () => {
    const report = await probeHardware({
      platform: "win32",
      totalMemoryBytes: 16 * 1024 ** 3,
      runner: (command) =>
        command === "amd-smi" ? success("GPU Name: AMD Radeon RX 7900 XTX") : missing(),
    })
    expect(report.snapshot.gpu?.vendor).toBe("amd")
    expect(report.backendCandidates).toContain("rocm")
    expect(report.snapshot.availableBackends).toEqual(["cpu"])
  })

  test("does not invent a GPU when probes fail", async () => {
    const report = await probeHardware({
      platform: "linux",
      totalMemoryBytes: 8 * 1024 ** 3,
      runner: () => missing(),
    })
    expect(report.snapshot.gpu).toBeUndefined()
    expect(report.snapshot.systemMemoryGiB).toBe(8)
    expect(report.snapshot.availableBackends).toEqual(["cpu"])
  })
})
