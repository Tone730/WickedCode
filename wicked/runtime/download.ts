import { createHash, randomUUID } from "node:crypto"
import { mkdir, open, link, unlink, stat } from "node:fs/promises"
import { join, resolve } from "node:path"
import { TRUSTED_MODEL_DOWNLOAD_HOSTS, validateDownloadDescriptor, type ModelDownloadDescriptor } from "./install-state"

export interface ModelDownloadProgress {
  bytesReceived: number
  expectedBytes?: number
  progress: number | null
}

export interface DownloadedArtifact {
  path: string
  bytesReceived: number
  sha256: string
}

export type ModelFetch = (url: string, init: RequestInit) => Promise<Response>

export interface DownloadOptions {
  storageDirectory: string
  descriptor: ModelDownloadDescriptor
  signal?: AbortSignal
  fetcher?: ModelFetch
  onProgress?: (progress: ModelDownloadProgress) => void
  extension?: string
}

async function fetchTrustedArtifact(
  descriptor: ModelDownloadDescriptor,
  fetcher: ModelFetch,
  signal?: AbortSignal,
): Promise<Response> {
  const allowed = new Set(descriptor.allowedHosts.map((host) => host.toLowerCase()));
  let current = descriptor.url;
  for (let hop = 0; hop <= 3; hop++) {
    const response = await fetcher(current, {
      method: "GET",
      redirect: "manual",
      signal,
      headers: { "Accept-Encoding": "identity" },
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get("location");
    await response.body?.cancel().catch(() => undefined);
    if (!location) throw new Error("Model source returned a redirect without a location.");
    if (hop === 3) throw new Error("Model source exceeded the trusted redirect limit.");
    const next = new URL(location, current);
    const host = next.hostname.toLowerCase();
    if (next.protocol !== "https:" || next.username || next.password || (next.port && next.port !== "443")) {
      throw new Error("Model redirect must remain HTTPS without credentials or custom ports.");
    }
    if (!allowed.has(host) || !TRUSTED_MODEL_DOWNLOAD_HOSTS.has(host)) {
      throw new Error("Model redirect escaped Wicked Code's trusted model-source hosts.");
    }
    current = next.toString();
  }
  throw new Error("Model source exceeded the trusted redirect limit.");
}

/**
 * Downloads one provider-resolved model artifact into a private storage folder.
 *
 * Security properties:
 * - URL must pass the trusted exact-host descriptor validation.
 * - redirects are followed manually, capped, and checked against the global trusted-host registry at every hop.
 * - the filename is derived from a hash, never from an external model ID.
 * - bytes are streamed to a unique .part file and verified before publication.
 * - hard-link publication is atomic and fails rather than overwriting an install.
 */
export function modelArtifactFilename(source: string, modelId: string, extension = "bin"): string {
  if (!source.trim() || !modelId.trim()) throw new Error("Artifact source and model ID are required.");
  if (!/^[a-z0-9]{1,8}$/i.test(extension)) throw new Error("Invalid artifact extension.");
  const key = createHash("sha256").update(source).update("\\0").update(modelId).digest("hex");
  return key + "." + extension.toLowerCase();
}

export async function downloadModelArtifact(options: DownloadOptions): Promise<DownloadedArtifact> {
  const { descriptor } = options
  const errors = validateDownloadDescriptor(descriptor)
  if (errors.length) throw new Error(errors.join(" "))
  if (options.signal?.aborted) throw new DOMException("Download cancelled", "AbortError")

  const extension = options.extension ?? "bin"
  if (!/^[a-z0-9]{1,8}$/i.test(extension)) throw new Error("Invalid artifact extension.")

  const directory = resolve(options.storageDirectory)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const key = createHash("sha256")
    .update(descriptor.source)
    .update("\0")
    .update(descriptor.modelId)
    .digest("hex")
  const destination = join(directory, key + "." + extension.toLowerCase())
  const temporary = join(directory, "." + key + "." + randomUUID() + ".part")

  const fetcher = options.fetcher ?? fetch
  let handle: Awaited<ReturnType<typeof open>> | undefined
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let published = false
  try {
    const response = await fetchTrustedArtifact(descriptor, fetcher, options.signal)
    if (!response.ok) throw new Error(`Model source returned HTTP ${response.status}.`)
    if (!response.body) throw new Error("Model source returned an empty response body.")

    const headerLength = response.headers.get("content-length")
    const responseLength = headerLength && /^\d+$/.test(headerLength) ? Number(headerLength) : undefined
    if (descriptor.expectedBytes !== undefined && responseLength !== undefined && responseLength !== descriptor.expectedBytes) {
      throw new Error("Response content length does not match the expected artifact size.")
    }

    handle = await open(temporary, "wx", 0o600)
    const hash = createHash("sha256")
    reader = response.body.getReader()
    let bytesReceived = 0
    try {
      while (true) {
        if (options.signal?.aborted) throw new DOMException("Download cancelled", "AbortError")
        const { done, value } = await reader.read()
        if (done) break
        if (!value?.byteLength) continue
        bytesReceived += value.byteLength
        if (!Number.isSafeInteger(bytesReceived)) throw new Error("Artifact exceeds the supported file size.")
        if (descriptor.expectedBytes !== undefined && bytesReceived > descriptor.expectedBytes) {
          throw new Error("Downloaded bytes exceed the expected artifact size.")
        }
        hash.update(value)
        let offset = 0
        while (offset < value.byteLength) {
          const result = await handle.write(value, offset, value.byteLength - offset, null)
          if (result.bytesWritten <= 0) throw new Error("Unable to write model artifact.")
          offset += result.bytesWritten
        }
        const expectedBytes = descriptor.expectedBytes ?? responseLength
        options.onProgress?.({
          bytesReceived,
          expectedBytes,
          progress: expectedBytes ? Math.min(100, Math.floor((bytesReceived / expectedBytes) * 100)) : null,
        })
      }
    } catch (error) {
      await reader.cancel(error).catch(() => undefined)
      reader.releaseLock()
      reader = undefined
      throw error
    }
    reader.releaseLock()
    reader = undefined

    if (descriptor.expectedBytes !== undefined && bytesReceived !== descriptor.expectedBytes) {
      throw new Error("Downloaded artifact size does not match the expected size.")
    }
    if (responseLength !== undefined && bytesReceived !== responseLength) {
      throw new Error("Downloaded artifact size does not match the server content length.")
    }
    const sha256 = hash.digest("hex")
    if (descriptor.sha256 && sha256.toLowerCase() !== descriptor.sha256.toLowerCase()) {
      throw new Error("Downloaded artifact SHA-256 verification failed.")
    }

    await handle.sync()
    await handle.close()
    handle = undefined

    // link() creates the final name atomically and fails with EEXIST if already installed.
    await link(temporary, destination)
    published = true
    await unlink(temporary)
    const finalStats = await stat(destination)
    if (finalStats.size !== bytesReceived) throw new Error("Final artifact size changed during publication.")

    options.onProgress?.({ bytesReceived, expectedBytes: bytesReceived, progress: 100 })
    return { path: destination, bytesReceived, sha256 }
  } catch (error) {
    // Stop the source immediately on callback, stream, write, or verification failures.
    // Fetch cancellation alone is not sufficient for injected/custom stream sources.
    if (reader) {
      await reader.cancel(error).catch(() => undefined)
      reader.releaseLock()
      reader = undefined
    }
    if (handle) {
      await handle.close().catch(() => undefined)
      handle = undefined
    }
    await unlink(temporary).catch(() => undefined)
    if (published) await unlink(destination).catch(() => undefined)
    throw error
  }
}
