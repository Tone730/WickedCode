import { describe, expect, test } from "bun:test"
import { pullOllamaModel, type OllamaFetch } from "./ollama-pull"

function streamResponse(events: unknown[]): Response {
  const encoder = new TextEncoder()
  const text = events.map((event) => JSON.stringify(event)).join("\n") + "\n"
  return new Response(encoder.encode(text), { status: 200 })
}

describe("Ollama model pull adapter", () => {
  test("uses the fixed local endpoint and parses streamed progress", async () => {
    let requestedUrl = ""
    let requestBody = ""
    const updates: number[] = []
    const fetcher: OllamaFetch = async (url, init) => {
      requestedUrl = url
      requestBody = String(init.body)
      return streamResponse([
        { status: "pulling manifest" },
        { status: "downloading", digest: "sha256:abc", total: 100, completed: 40 },
        { status: "success", digest: "sha256:abc", total: 100, completed: 100 },
      ])
    }
    const result = await pullOllamaModel({
      model: "qwen2.5-coder:7b",
      fetcher,
      onProgress: (progress) => updates.push(progress.progress ?? -1),
    })
    expect(requestedUrl).toBe("http://127.0.0.1:11434/api/pull")
    expect(JSON.parse(requestBody)).toEqual({ name: "qwen2.5-coder:7b", stream: true })
    expect(updates).toEqual([-1, 40, 100])
    expect(result.digest).toBe("sha256:abc")
    expect(result.totalBytes).toBe(100)
  })

  test("rejects invalid model IDs and failed or incomplete streams", async () => {
    const fetcher: OllamaFetch = async () => streamResponse([{ status: "success" }])
    await expect(pullOllamaModel({ model: "../etc/passwd", fetcher })).rejects.toThrow("Invalid Ollama")
    await expect(pullOllamaModel({
      model: "valid:model",
      fetcher: async () => streamResponse([{ error: "model not found", status: "error" }]),
    })).rejects.toThrow("model not found")
    await expect(pullOllamaModel({
      model: "valid:model",
      fetcher: async () => streamResponse([{ status: "downloading", total: 10, completed: 5 }]),
    })).rejects.toThrow("before reporting success")
  })

  test("bounds unterminated event buffers and cancels the stream on malformed input", async () => {
    let cancelled = false;
    const oversized = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(70 * 1024).fill(65)); },
      cancel() { cancelled = true; },
    });
    await expect(pullOllamaModel({
      model: "valid:model",
      fetcher: async () => new Response(oversized, { status: 200 }),
    })).rejects.toThrow("64 KiB");
    expect(cancelled).toBe(true);
  });

  test("honors pre-aborted requests without contacting Ollama", async () => {
    const controller = new AbortController()
    controller.abort()
    let called = false
    await expect(pullOllamaModel({
      model: "valid:model",
      signal: controller.signal,
      fetcher: async () => { called = true; return streamResponse([{ status: "success" }]) },
    })).rejects.toThrow("cancelled")
    expect(called).toBe(false)
  })
})
