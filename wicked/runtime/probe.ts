import os from "node:os"
import { spawnSync } from "node:child_process"
import type { ComputeBackend, GpuVendor, HardwareSnapshot, HostPlatform } from "./profile"

export interface CommandResult {
  status: number | null
  stdout: string
  stderr: string
  error?: string
}

export type CommandRunner = (command: string, args: string[]) => CommandResult

export interface HardwareProbeReport {
  snapshot: HardwareSnapshot
  gpuName?: string
  driverVersion?: string
  /** Installed/probe-visible backends only. They are not considered usable until inference initialization succeeds. */
  backendCandidates: ComputeBackend[]
  diagnostics: Array<{ probe: string; ok: boolean; detail: string }>
}

const runCommand: CommandRunner = (command, args) => {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 3000,
    windowsHide: true,
    maxBuffer: 1024 * 1024,
  })
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error?.message,
  }
}

function platformName(platform: string): HostPlatform {
  if (platform === "win32") return "windows"
  if (platform === "linux") return "linux"
  if (platform === "darwin") return "macos"
  return "unknown"
}

function vendorFromText(value: string): GpuVendor {
  const text = value.toLowerCase()
  if (/nvidia|geforce|quadro|tesla/.test(text)) return "nvidia"
  if (/amd|radeon|advanced micro devices/.test(text)) return "amd"
  if (/intel|arc graphics/.test(text)) return "intel"
  if (/apple|m[12345] gpu/.test(text)) return "apple"
  return "unknown"
}

function parseNvidiaSmi(value: string): { name?: string; memoryGiB?: number; driverVersion?: string } {
  const line = value.split(/\r?\n/).map((part) => part.trim()).find(Boolean)
  if (!line) return {}
  const [name, memory, driverVersion] = line.split(",").map((part) => part.trim())
  const match = memory?.match(/^(\d+(?:\.\d+)?)\s*MiB$/i)
  const memoryGiB = match ? Number((Number(match[1]) / 1024).toFixed(2)) : undefined
  return { name, memoryGiB, driverVersion }
}

function parseAmdGpuInfo(value: string): { name?: string; memoryGiB?: number } {
  const name = value.split(/\r?\n|\\n/).map((line) =>
    line.match(/(?:GPU\s*Name|Product Name|Card Series|Name)\s*[:=]\s*(.+)/i)?.[1]?.trim(),
  ).find(Boolean);
  const memory = value.match(/(?:Total\s+VRAM|VRAM(?:\s+Total)?(?:\s+Memory)?|Memory\s+Size|Total\s+Memory)\s*(?:\((B|bytes?)\))?\s*[:=]\s*([\d,.]+)\s*(GiB|GB|MiB|MB|bytes?|B)?\b/i);
  if (!memory) return { name };
  const amount = Number(memory[2].replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return { name };
  const unit = (memory[3] ?? memory[1] ?? "B").toLowerCase();
  const memoryGiB = unit === "gib" || unit === "gb"
    ? amount
    : unit === "mib" || unit === "mb"
      ? amount / 1024
      : amount / 1024 ** 3;
  return { name, memoryGiB: Number(memoryGiB.toFixed(2)) };
}

function parseWindowsAdapters(value: string): Array<{ name: string; vendor: GpuVendor }> {
  try {
    const parsed: unknown = JSON.parse(value)
    const items = Array.isArray(parsed) ? parsed : [parsed]
    return items.flatMap((item) => {
      if (!item || typeof item !== "object") return []
      const name = "Name" in item && typeof item.Name === "string" ? item.Name : ""
      if (!name) return []
      return [{ name, vendor: vendorFromText(name) }]
    })
  } catch {
    return []
  }
}

export type EndpointFetch = (url: string, init?: RequestInit) => Promise<Response>;

async function checkEndpoint(url: string, fetcher: EndpointFetch): Promise<boolean> {
  try {
    const response = await fetcher(url, { signal: AbortSignal.timeout(1200) })
    return response.ok
  } catch {
    return false
  }
}

export async function probeHardware(
  options: {
    platform?: string
    architecture?: string
    totalMemoryBytes?: number
    cpuModel?: string
    runner?: CommandRunner
    fetcher?: EndpointFetch
    /** Configured llama.cpp loopback API port. Defaults to 8080. */
    llamacppPort?: number
    /** Configured LocalAI loopback API port. Defaults to 8080. */
    localaiPort?: number
  } = {},
): Promise<HardwareProbeReport> {
  const platform = options.platform ?? process.platform
  const runner = options.runner ?? runCommand
  const fetcher = options.fetcher ?? fetch
  const diagnostics: HardwareProbeReport["diagnostics"] = []
  const totalMemoryGiB = Number(
    (((options.totalMemoryBytes ?? os.totalmem()) / 1024 ** 3)).toFixed(1),
  )

  let gpuName: string | undefined
  let gpuVendor: GpuVendor = "unknown"
  let memoryGiB: number | undefined
  let driverVersion: string | undefined
  const backendCandidates = new Set<ComputeBackend>()

  const nvidia = runner("nvidia-smi", [
    "--query-gpu=name,memory.total,driver_version",
    "--format=csv,noheader",
  ])
  diagnostics.push({
    probe: "nvidia-smi",
    ok: nvidia.status === 0,
    detail: nvidia.error ?? (nvidia.stdout.trim() || nvidia.stderr.trim()),
  })
  if (nvidia.status === 0) {
    const parsed = parseNvidiaSmi(nvidia.stdout)
    gpuName = parsed.name
    gpuVendor = "nvidia"
    memoryGiB = parsed.memoryGiB
    driverVersion = parsed.driverVersion
    backendCandidates.add("cuda")
  }

  if (!gpuName && platform === "win32") {
    const ps = runner("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion | ConvertTo-Json -Compress",
    ])
    const adapters = ps.status === 0 ? parseWindowsAdapters(ps.stdout) : []
    diagnostics.push({
      probe: "Windows video adapters",
      ok: adapters.length > 0,
      detail: ps.error ?? (adapters.map((item) => item.name).join("; ") || ps.stderr.trim()),
    })
    const primary = adapters.find((item) => item.vendor !== "unknown") ?? adapters[0]
    if (primary) {
      gpuName = primary.name
      gpuVendor = primary.vendor
    }
  }

  const amdSmi = runner("amd-smi", ["static", "--gpu"])
  const rocmSmi = runner("rocm-smi", ["--showproductname"])
  const rocmMemory = runner("rocm-smi", ["--showmeminfo", "vram"])
  const amdOutput = [amdSmi.stdout, rocmSmi.stdout, rocmMemory.stdout].filter(Boolean).join("\n")
  const amdInfo = parseAmdGpuInfo(amdOutput)
  diagnostics.push({
    probe: "AMD management tools",
    ok: amdSmi.status === 0 || rocmSmi.status === 0 || rocmMemory.status === 0,
    detail: [amdSmi.error, rocmSmi.error, rocmMemory.error, amdOutput.trim()].filter(Boolean).join(" ").slice(0, 300),
  })
  if (gpuVendor === "unknown" && (amdSmi.status === 0 || rocmSmi.status === 0 || rocmMemory.status === 0)) {
    gpuVendor = "amd"
  }
  if (gpuVendor === "amd") {
    gpuName ??= amdInfo.name
    memoryGiB ??= amdInfo.memoryGiB
  }
  if (amdSmi.status === 0 || rocmSmi.status === 0 || rocmMemory.status === 0) backendCandidates.add("rocm")

  const vulkan = runner("vulkaninfo", ["--summary"])
  diagnostics.push({
    probe: "Vulkan",
    ok: vulkan.status === 0,
    detail: vulkan.error ?? vulkan.stdout.split(/\r?\n/).find((line) => /deviceName/i.test(line))?.trim() ?? vulkan.stderr.trim(),
  })
  if (vulkan.status === 0) backendCandidates.add("vulkan")

  if (platform === "darwin") {
    const metal = runner("system_profiler", ["SPDisplaysDataType", "-json"])
    diagnostics.push({ probe: "Apple display hardware", ok: metal.status === 0, detail: metal.error ?? metal.stdout.slice(0, 250) })
    if (metal.status === 0) {
      backendCandidates.add("metal")
      const match = metal.stdout.match(/"sppci_model"\s*:\s*"([^"]+)"/)
      if (!gpuName && match) {
        gpuName = match[1]
        gpuVendor = vendorFromText(gpuName)
        if (gpuVendor === "unknown" && /apple/i.test(gpuName)) gpuVendor = "apple"
      }
    }
  }

  const validPort = (value: number | undefined, fallback: number) =>
    Number.isInteger(value) && (value ?? 0) >= 1024 && (value ?? 0) <= 65535 ? value! : fallback
  const llamacppPort = validPort(options.llamacppPort, 8080)
  const localaiPort = validPort(options.localaiPort, 8080)
  const [ollama, lmstudio, vllm, jan, koboldcpp] = await Promise.all([
    checkEndpoint("http://127.0.0.1:11434/api/tags", fetcher),
    checkEndpoint("http://127.0.0.1:1234/v1/models", fetcher),
    checkEndpoint("http://127.0.0.1:8000/v1/models", fetcher),
    checkEndpoint("http://127.0.0.1:1337/v1/models", fetcher),
    checkEndpoint("http://127.0.0.1:5001/v1/models", fetcher),
  ])
  let llamacpp = false
  let localai = false
  if (llamacppPort === localaiPort) {
    // LocalAI and llama.cpp both expose /v1/models on port 8080 by default.
    // Prefer LocalAI's dedicated readiness endpoint to avoid reporting one
    // LocalAI process as two separate runtimes.
    localai = await checkEndpoint("http://127.0.0.1:" + localaiPort + "/readyz", fetcher)
    if (!localai) llamacpp = await checkEndpoint("http://127.0.0.1:" + llamacppPort + "/v1/models", fetcher)
  } else {
    ;[llamacpp, localai] = await Promise.all([
      checkEndpoint("http://127.0.0.1:" + llamacppPort + "/v1/models", fetcher),
      checkEndpoint("http://127.0.0.1:" + localaiPort + "/readyz", fetcher),
    ])
  }
  diagnostics.push({ probe: "Ollama API", ok: ollama, detail: ollama ? "Responding" : "Not detected" })
  diagnostics.push({ probe: "LM Studio API", ok: lmstudio, detail: lmstudio ? "Responding" : "Not detected" })
  diagnostics.push({ probe: "llama.cpp server API", ok: llamacpp, detail: llamacpp ? "Responding" : "Not detected" })
  diagnostics.push({ probe: "vLLM API", ok: vllm, detail: vllm ? "Responding" : "Not detected" })
  diagnostics.push({ probe: "Jan API", ok: jan, detail: jan ? "Responding" : "Not detected" })
  diagnostics.push({ probe: "KoboldCpp API", ok: koboldcpp, detail: koboldcpp ? "Responding" : "Not detected" })
  diagnostics.push({ probe: "LocalAI readiness API", ok: localai, detail: localai ? "Responding" : "Not detected" })

  const servers: NonNullable<HardwareSnapshot["localServers"]> = []
  if (ollama) servers.push("ollama")
  if (lmstudio) servers.push("lmstudio")
  if (llamacpp) servers.push("llamacpp")
  if (vllm) servers.push("vllm")
  if (jan) servers.push("jan")
  if (koboldcpp) servers.push("koboldcpp")
  if (localai) servers.push("localai")

  return {
    snapshot: {
      platform: platformName(platform),
      systemMemoryGiB: totalMemoryGiB,
      gpu: gpuName ? { vendor: gpuVendor, name: gpuName, memoryGiB } : undefined,
      // Do not mark a backend usable based on an installed CLI alone.
      availableBackends: ["cpu"],
      localServers: servers,
    },
    gpuName,
    driverVersion,
    backendCandidates: [...backendCandidates],
    diagnostics,
  }
}
