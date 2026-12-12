/**
 * Pure model-install state and descriptor validation.
 *
 * Actual bytes are downloaded by a provider-specific adapter (for example,
 * Ollama's pull API). This module deliberately does not fetch arbitrary URLs
 * or derive filesystem paths from model IDs.
 */

export type InstallStatus = "queued" | "downloading" | "verifying" | "installed" | "failed" | "cancelled"

export const TRUSTED_MODEL_DOWNLOAD_HOSTS = new Set([
  "huggingface.co",
  "hf.co",
  "cdn-lfs.huggingface.co",
  "cdn-lfs.hf.co",
  "cdn-lfs-us-1.hf.co",
  "cdn-lfs-eu-1.hf.co",
  "cdn-lfs-ap-1.hf.co",
  "cas-bridge.xethub.hf.co",
  "cas-server.xethub.hf.co",
  "cas-server.xethub-eu.hf.co",
  "transfer.xethub.hf.co",
  "transfer.xethub-eu.hf.co",
  "us.aws.cdn.hf.co",
  "us.gcp.cdn.hf.co",
]);

export interface ModelDownloadDescriptor {
  source: string
  modelId: string
  url: string
  expectedBytes?: number
  sha256?: string
  license?: string
  allowedHosts: readonly string[]
}

export interface InstallRecord {
  jobId: string
  source: string
  modelId: string
  status: InstallStatus
  bytesReceived: number
  expectedBytes?: number
  progress: number | null
  createdAt: number
  updatedAt: number
  error?: string
}

const terminal = new Set<InstallStatus>(["installed", "failed", "cancelled"])
const transitions: Record<InstallStatus, readonly InstallStatus[]> = {
  queued: ["downloading", "cancelled", "failed"],
  downloading: ["verifying", "cancelled", "failed"],
  verifying: ["installed", "failed", "cancelled"],
  installed: [],
  failed: ["queued"],
  cancelled: ["queued"],
}

export function validateDownloadDescriptor(input: ModelDownloadDescriptor): string[] {
  const errors: string[] = []
  if (typeof input.source !== "string" || !input.source.trim()) errors.push("A source identifier is required.")
  if (typeof input.modelId !== "string" || !input.modelId.trim()) errors.push("A model identifier is required.")
  if (typeof input.modelId === "string" && input.modelId.length > 256) errors.push("Model identifier is too long.")
  if (typeof input.url !== "string" || !input.url.trim()) errors.push("A resolved download URL is required.")
  const allowedHosts = Array.isArray(input.allowedHosts) ? input.allowedHosts : []
  if (allowedHosts.length === 0) {
    errors.push("At least one trusted download host must be configured.")
  } else if (allowedHosts.some((host) => typeof host !== "string" || !TRUSTED_MODEL_DOWNLOAD_HOSTS.has(host.toLowerCase()))) {
    errors.push("Download host allowlist contains a host outside Wicked Code's trusted model-source registry.")
  }

  let parsed: URL | undefined
  try {
    parsed = new URL(input.url)
  } catch {
    errors.push("Download URL is invalid.")
  }
  if (parsed) {
    if (parsed.protocol !== "https:") errors.push("Downloads must use HTTPS.")
    if (parsed.username || parsed.password) errors.push("Credentials are not allowed in download URLs.")
    if (parsed.port && parsed.port !== "443") errors.push("Non-standard download ports are not allowed.")
    const hosts = allowedHosts.filter((host): host is string => typeof host === "string").map((host) => host.toLowerCase())
    if (!hosts.includes(parsed.hostname.toLowerCase())) errors.push("Download host is not in the trusted host list.")
    if (!TRUSTED_MODEL_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase())) errors.push("Download host is not in Wicked Code's trusted model-source registry.")
    if (["localhost", "127.0.0.1", "::1"].includes(parsed.hostname.toLowerCase())) {
      errors.push("Loopback hosts cannot be used as remote model download sources.")
    }
  }
  if (input.expectedBytes === undefined || !Number.isSafeInteger(input.expectedBytes) || input.expectedBytes <= 0) {
    errors.push("A verified expected artifact size is required.")
  }
  if (input.sha256 === undefined || !/^[a-f0-9]{64}$/i.test(input.sha256)) {
    errors.push("A verified SHA-256 is required before installation.")
  }
  return errors
}

export function createInstallRecord(input: {
  jobId: string
  descriptor: ModelDownloadDescriptor
  now?: number
}): InstallRecord {
  const errors = validateDownloadDescriptor(input.descriptor)
  if (errors.length) throw new Error(errors.join(" "))
  if (!/^[a-zA-Z0-9_-]{1,96}$/.test(input.jobId)) throw new Error("Invalid install job ID.")

  const now = input.now ?? Date.now()
  return {
    jobId: input.jobId,
    source: input.descriptor.source,
    modelId: input.descriptor.modelId,
    status: "queued",
    bytesReceived: 0,
    expectedBytes: input.descriptor.expectedBytes,
    progress: input.descriptor.expectedBytes ? 0 : null,
    createdAt: now,
    updatedAt: now,
  }
}

export function transitionInstall(
  record: InstallRecord,
  next: InstallStatus,
  options: { now?: number; bytesReceived?: number; error?: string } = {},
): InstallRecord {
  if (!transitions[record.status].includes(next)) {
    throw new Error(`Invalid install transition: ${record.status} -> ${next}`)
  }
  const retrying = next === "queued" && (record.status === "failed" || record.status === "cancelled")
  const bytes = retrying ? 0 : (options.bytesReceived ?? record.bytesReceived)
  if (!Number.isSafeInteger(bytes) || bytes < (retrying ? 0 : record.bytesReceived)) {
    throw new Error("Received byte count must be a non-decreasing safe integer.")
  }
  if (record.expectedBytes !== undefined && bytes > record.expectedBytes) {
    throw new Error("Received byte count exceeds the expected artifact size.")
  }
  if (next === "failed" && !options.error?.trim()) {
    throw new Error("A failure reason is required.")
  }
  if (next === "installed" && record.expectedBytes !== undefined && bytes !== record.expectedBytes) {
    throw new Error("Artifact size must match the expected size before installation.")
  }

  const progress = record.expectedBytes
    ? Math.min(100, Math.floor((bytes / record.expectedBytes) * 100))
    : null
  return {
    ...record,
    status: next,
    bytesReceived: bytes,
    progress: retrying ? (record.expectedBytes ? 0 : null) : (next === "installed" ? 100 : progress),
    updatedAt: options.now ?? Date.now(),
    error: next === "failed" ? options.error : undefined,
  }
}

export function isTerminalInstallStatus(status: InstallStatus): boolean {
  return terminal.has(status)
}
