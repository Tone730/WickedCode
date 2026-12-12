import { describe, expect, test } from "bun:test"
import { buildInferencePlan } from "./profile"

describe("buildInferencePlan", () => {
  test("prefers a probed CUDA backend for NVIDIA", () => {
    const plan = buildInferencePlan({
      platform: "windows",
      systemMemoryGiB: 16,
      gpu: { vendor: "nvidia", memoryGiB: 12 },
      availableBackends: ["cuda", "cpu"],
      localServers: ["ollama"],
    })
    expect(plan.backend).toBe("cuda")
    expect(plan.server).toBe("ollama")
    expect(plan.contextTokens).toBe(8192)
    expect(plan.gpuOffloadRecommended).toBe(true)
  })

  test("does not assume AMD ROCm support from the GPU vendor", () => {
    const plan = buildInferencePlan({
      platform: "windows",
      systemMemoryGiB: 16,
      gpu: { vendor: "amd", memoryGiB: 12 },
      availableBackends: ["cpu"],
    })
    expect(plan.backend).toBe("cpu")
    expect(plan.gpuOffloadRecommended).toBe(false)
    expect(plan.notes.some((note) => note.includes("Vulkan"))).toBe(true)
  })

  test("uses Vulkan when it is the probed AMD backend", () => {
    const plan = buildInferencePlan({
      platform: "windows",
      systemMemoryGiB: 16,
      gpu: { vendor: "amd", memoryGiB: 12 },
      availableBackends: ["vulkan", "cpu"],
    })
    expect(plan.backend).toBe("vulkan")
    expect(plan.gpuMemoryBudgetGiB).toBe(9)
  })

  test("keeps low-memory systems conservative", () => {
    const plan = buildInferencePlan({
      platform: "unknown",
      systemMemoryGiB: 8,
      availableBackends: ["cpu"],
    })
    expect(plan.contextTokens).toBe(4096)
    expect(plan.batchSize).toBe(64)
    expect(plan.hostMemoryBudgetGiB).toBe(2.1)
  })
})
