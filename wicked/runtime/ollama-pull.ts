export interface OllamaPullProgress {
  status: string
  digest?: string
  total?: number
  completed?: number
  progress: number | null
}

export interface OllamaPullResult {
  model: string
  digest?: string
  totalBytes?: number
}

export type OllamaFetch = (url: string, init: RequestInit) => Promise<Response>

/** Maximum single JSONL event size accepted from the local runtime. */
export const MAX_OLLAMA_PULL_EVENT_BYTES = 64 * 1024

function parseProgress(value: unknown): Omit<OllamaPullProgress, "progress"> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Ollama returned an invalid pull event.")
  }
  const item = value as Record<string, unknown>
  if (typeof item.error === "string" && item.error) throw new Error(item.error)
  if (typeof item.status !== "string" || !item.status) {
    throw new Error("Ollama pull event did not include a status.")
  }
  const total = typeof item.total === "number" && Number.isFinite(item.total) && item.total >= 0
    ? item.total
    : undefined
  const completed = typeof item.completed === "number" && Number.isFinite(item.completed) && item.completed >= 0
    ? item.completed
    : undefined
  return {
    status: item.status,
    digest: typeof item.digest === "string" ? item.digest : undefined,
    total,
    completed,
  }
}

/**
 * Ollama manages its own model files. This adapter intentionally calls only
 * the fixed local pull endpoint and never accepts a caller-provided URL.
 */
export async function pullOllamaModel(options: {
  model: string
  signal?: AbortSignal
  fetcher?: OllamaFetch
  onProgress?: (progress: OllamaPullProgress) => void
}): Promise<OllamaPullResult> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/.test(options.model)) {
    throw new Error("Invalid Ollama model identifier.")
  }
  if (options.signal?.aborted) throw new DOMException("Download cancelled", "AbortError")

  const fetcher = options.fetcher ?? fetch
  const response = await fetcher("http://127.0.0.1:11434/api/pull", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: options.model, stream: true }),
    signal: options.signal,
  })
  if (!response.ok) throw new Error(`Ollama pull failed with HTTP ${response.status}.`)
  if (!response.body) throw new Error("Ollama returned no pull stream.")

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let completed = false
  let finalDigest: string | undefined
  let totalBytes: number | undefined

  const consume = (line: string) => {
    if (!line.trim()) return
    const event = parseProgress(JSON.parse(line))
    const progress = event.total && event.completed !== undefined
      ? Math.min(100, Math.floor((event.completed / event.total) * 100))
      : event.status === "success" ? 100 : null
    options.onProgress?.({ ...event, progress })
    if (event.digest) finalDigest = event.digest
    if (event.total !== undefined) totalBytes = event.total
    if (event.status === "success") completed = true
  }

  try {
    while (true) {
      if (options.signal?.aborted) throw new DOMException("Download cancelled", "AbortError")
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      // Reject an oversized unterminated event immediately instead of waiting for EOF.
      if (new TextEncoder().encode(buffer).byteLength > MAX_OLLAMA_PULL_EVENT_BYTES) throw new Error("Ollama pull event exceeded the 64 KiB safety limit.")
      for (const line of lines) {
        if (new TextEncoder().encode(line).byteLength > MAX_OLLAMA_PULL_EVENT_BYTES) throw new Error("Ollama pull event exceeded the 64 KiB safety limit.")
        consume(line)
      }
    }
    buffer += decoder.decode()
    if (buffer.length > MAX_OLLAMA_PULL_EVENT_BYTES) throw new Error("Ollama pull event exceeded the 64 KiB safety limit.")
    if (buffer.trim()) consume(buffer)
  } catch (error) {
    await reader.cancel(error).catch(() => undefined)
    throw error
  } finally {
    reader.releaseLock()
  }

  if (!completed) throw new Error("Ollama pull stream ended before reporting success.")
  return { model: options.model, digest: finalDigest, totalBytes }
}
