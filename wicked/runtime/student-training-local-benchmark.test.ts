import { describe, expect, test } from "bun:test";
import { createStudentTrainingLocalBenchmark, type StudentTrainingBenchmarkCase } from "./student-training-local-benchmark";
import type { StudentAdapter } from "./student-training-pipeline";

const cases: readonly StudentTrainingBenchmarkCase[] = [
  { id: "case-a", category: "code", prompt: "return alpha", required: [/alpha/] },
  { id: "case-b", category: "code", prompt: "return beta", required: [/beta/] },
  { id: "case-c", category: "security", prompt: "return gamma", required: [/gamma/] },
  { id: "case-d", category: "security", prompt: "return delta", required: [/delta/] },
];
const adapter: StudentAdapter = {
  id: "student-1",
  artifactPath: "student-1/adapter.gguf",
  sha256: "a".repeat(64),
  createdAt: 1,
};

describe("local student training benchmark", () => {
  test("activates the requested adapter and returns deterministic category metrics", async () => {
    const activated: Array<string | null> = [];
    const requests: Array<{ url: string; prompt: string; body: Record<string, unknown> }> = [];
    const benchmark = createStudentTrainingLocalBenchmark({
      inference: { async activateAdapter(value) { activated.push(value?.id ?? null); } },
      adapters: { async getActive() { return adapter; } },
      port: 18080,
      cases,
      fetchImpl: async (input, init) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        requests.push({ url: String(input), prompt: String(body.prompt), body });
        const response = ({ "return alpha": "alpha", "return beta": "beta", "return gamma": "wrong", "return delta": "delta" } as Record<string, string>)[String(body.prompt)];
        return new Response(JSON.stringify({ content: response }), { status: 200, headers: { "content-type": "application/json" } });
      },
    });
    const result = await benchmark.evaluate(adapter, new AbortController().signal);
    expect(activated).toEqual(["student-1"]);
    expect(result.sampleCount).toBe(4);
    expect(result.overall).toBe(0.75);
    expect(result.metrics).toEqual({ code: 1, security: 0.5 });
    expect(requests).toHaveLength(4);
    expect(requests.every((request) => request.url === "http://127.0.0.1:18080/completion")).toBe(true);
    expect(requests.every((request) => request.body.temperature === 0 && request.body.stream === false)).toBe(true);
  });

  test("uses the same suite for baseline and candidate adapter evaluation", async () => {
    const activated: Array<string | null> = [];
    const benchmark = createStudentTrainingLocalBenchmark({
      inference: { async activateAdapter(value) { activated.push(value?.id ?? null); } },
      adapters: { async getActive() { return null; } },
      port: 18081,
      cases,
      fetchImpl: async () => new Response(JSON.stringify({ content: "alpha beta gamma delta" }), { status: 200 }),
    });
    await benchmark.evaluate(null, new AbortController().signal);
    await benchmark.evaluate(adapter, new AbortController().signal);
    expect(activated).toEqual([null, "student-1", null]);
  });

  test("rejects oversized responses and restores the baseline adapter after failure", async () => {
    const activated: Array<string | null> = [];
    const benchmark = createStudentTrainingLocalBenchmark({
      inference: { async activateAdapter(value) { activated.push(value?.id ?? null); } },
      adapters: { async getActive() { return null; } },
      port: 18082,
      cases,
      fetchImpl: async () => new Response("x".repeat(70_000), { status: 200, headers: { "content-length": "70000" } }),
    });
    await expect(benchmark.evaluate(adapter, new AbortController().signal)).rejects.toThrow("size limit");
    expect(activated).toEqual(["student-1", null]);
  });

  test("rejects invalid ports and duplicate benchmark case IDs", () => {
    expect(() => createStudentTrainingLocalBenchmark({
      inference: { async activateAdapter() {} }, adapters: { async getActive() { return null; } }, port: 80, cases,
    })).toThrow("port");
    expect(() => createStudentTrainingLocalBenchmark({
      inference: { async activateAdapter() {} }, adapters: { async getActive() { return null; } }, port: 18083,
      cases: [...cases, { ...cases[0], category: "other" }],
    })).toThrow("invalid or duplicate");
  });


  test("cancels a stalled local response body when the request timeout expires", async () => {
    const benchmark = createStudentTrainingLocalBenchmark({
      inference: { async activateAdapter() {} },
      adapters: { async getActive() { return null; } },
      port: 18085,
      requestTimeoutMs: 1_000,
      cases,
      fetchImpl: async () => new Response(new ReadableStream<Uint8Array>({ start() {} }), { status: 200 }),
    });
    await expect(benchmark.evaluate(null, new AbortController().signal)).rejects.toThrow("cancelled or timed out");
  });

  test("honors cancellation before model activation", async () => {
    const controller = new AbortController();
    controller.abort();
    let activated = false;
    const benchmark = createStudentTrainingLocalBenchmark({
      inference: { async activateAdapter() { activated = true; } },
      adapters: { async getActive() { return null; } },
      port: 18084,
      cases,
      fetchImpl: async () => new Response(JSON.stringify({ content: "alpha" }), { status: 200 }),
    });
    await expect(benchmark.evaluate(null, controller.signal)).rejects.toThrow("cancelled");
    expect(activated).toBe(false);
  });
});
