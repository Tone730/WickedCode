/**
 * Hardware-aware local inference planning.
 *
 * This module consumes explicit probe results. It does not infer that a GPU
 * supports CUDA, ROCm, or Vulkan from its vendor name alone.
 */

export type GpuVendor = "nvidia" | "amd" | "intel" | "apple" | "unknown"
export type ComputeBackend = "cuda" | "rocm" | "vulkan" | "metal" | "cpu"
export type HostPlatform = "windows" | "linux" | "macos" | "unknown"

export interface HardwareSnapshot {
  platform: HostPlatform
  systemMemoryGiB: number
  gpu?: {
    vendor: GpuVendor
    name?: string
    memoryGiB?: number
  }
  /** Backends that a runtime actually probed and can initialize. */
  availableBackends: ComputeBackend[]
  /** Local servers discovered by health/API checks, not merely installed binaries. */
  localServers?: Array<"ollama" | "lmstudio" | "llamacpp" | "vllm" | "jan" | "koboldcpp" | "localai">
}

export interface InferencePlan {
  backend: ComputeBackend
  server?: "ollama" | "lmstudio" | "llamacpp" | "vllm" | "jan" | "koboldcpp" | "localai"
  gpuOffloadRecommended: boolean
  gpuMemoryBudgetGiB: number
  hostMemoryBudgetGiB: number
  contextTokens: number
  batchSize: number
  notes: string[]
}

const finitePositive = (value: number | undefined) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0

const backendPreference: Record<GpuVendor, ComputeBackend[]> = {
  nvidia: ["cuda", "vulkan"],
  amd: ["rocm", "vulkan"],
  intel: ["vulkan"],
  apple: ["metal"],
  unknown: ["vulkan", "cuda", "rocm", "metal"],
}

/**
 * Builds a conservative starter plan. The budgets are planning limits, not
 * guarantees that a particular model will fit; weights, KV cache, runtime
 * overhead, context, and other applications all consume memory.
 */
export function buildInferencePlan(input: HardwareSnapshot): InferencePlan {
  const ram = finitePositive(input.systemMemoryGiB)
  const vram = finitePositive(input.gpu?.memoryGiB)
  const available = new Set(input.availableBackends)
  const vendor = input.gpu?.vendor ?? "unknown"
  const selectedGpuBackend = backendPreference[vendor].find((item) => available.has(item))
  const backend: ComputeBackend = selectedGpuBackend ?? (available.has("cpu") ? "cpu" : "cpu")

  // Reserve memory for the OS, desktop, runtime, and transient allocations.
  const hostMemoryBudgetGiB = Math.max(0, Math.floor(Math.max(0, ram - 5) * 0.7 * 10) / 10)
  const gpuMemoryBudgetGiB = selectedGpuBackend && vram > 0
    ? Math.max(0, Math.floor(Math.min(vram - 2, vram * 0.75) * 10) / 10)
    : 0

  // Keep 16 GB RAM / 12 GB VRAM systems conservative by default.
  const contextTokens = ram >= 24 && vram >= 16 ? 16384 : ram >= 16 ? 8192 : 4096
  const batchSize = ram >= 32 && vram >= 16 ? 512 : ram >= 16 ? 256 : 64
  const servers = input.localServers ?? []
  const server = (["ollama", "lmstudio", "llamacpp", "vllm", "jan", "koboldcpp", "localai"] as const).find((item) => servers.includes(item))

  const notes = [
    "Memory budgets are conservative estimates, not model-fit guarantees.",
    "Check model quantization, context/KV-cache size, and runtime overhead before loading.",
  ]
  if (!selectedGpuBackend) {
    notes.push("No usable GPU backend was reported by the runtime probe; CPU fallback is selected.")
  }
  if (input.platform === "windows" && vendor === "amd" && !available.has("rocm")) {
    notes.push("On Windows with AMD, use a runtime-confirmed Vulkan path unless a compatible ROCm build is explicitly detected.")
  }
  if (server) notes.push(`Using the discovered local server: ${server}.`)
  else notes.push("No local inference server passed discovery; install or start a supported runtime.")

  return {
    backend,
    server,
    gpuOffloadRecommended: Boolean(selectedGpuBackend && gpuMemoryBudgetGiB > 0),
    gpuMemoryBudgetGiB,
    hostMemoryBudgetGiB,
    contextTokens,
    batchSize,
    notes,
  }
}
