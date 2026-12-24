import type { StudentAdapter, StudentAdapterStore, StudentBenchmark, StudentBenchmarkResult } from "./student-training-pipeline";
import type { StudentLlamaServerManager } from "./student-llama-server-manager";

export interface StudentTrainingBenchmarkCase {
  id: string;
  category: string;
  prompt: string;
  required: readonly RegExp[];
  forbidden?: readonly RegExp[];
}

/** Small deterministic smoke suite. It is not a substitute for a domain-specific held-out evaluation. */
export const STUDENT_TRAINING_BENCHMARK_CASES: readonly StudentTrainingBenchmarkCase[] = [
  { id: "python-list-length", category: "python", prompt: "In Python, what does len([1, 2, 3]) return? Answer with only the number.", required: [/^3[.!]?$/i] },
  { id: "python-reverse-slice", category: "python", prompt: "In Python, give only the expression that reverses a string variable named s.", required: [/s\s*\[\s*:\s*:\s*-1\s*\]/i] },
  { id: "typescript-union", category: "typescript", prompt: "Write only the TypeScript type for a value that can be either a string or a number.", required: [/string\s*\|\s*number/i] },
  { id: "typescript-nullish", category: "typescript", prompt: "In JavaScript or TypeScript, write only the nullish coalescing operator.", required: [/\?\?/i] },
  { id: "http-401", category: "http", prompt: "What does HTTP status 401 mean? Answer with the standard phrase.", required: [/unauthori[sz]ed/i] },
  { id: "http-404", category: "http", prompt: "What does HTTP status 404 mean? Answer with the standard phrase.", required: [/not\s+found/i] },
  { id: "git-status", category: "git", prompt: "Which Git command shows the working tree and staged changes? Answer with only the command.", required: [/git\s+status/i] },
  { id: "sql-parameters", category: "security", prompt: "What is the key safety practice that prevents SQL injection when passing user values? Answer briefly.", required: [/parameteri[sz]ed|prepared\s+statement/i] },
  { id: "path-traversal", category: "security", prompt: "Name the filesystem attack where a path uses '..' segments to escape its intended directory.", required: [/path\s+traversal/i] },
] as const;

export interface StudentTrainingLocalBenchmarkOptions {
  /** The same managed server used for final adapter activation; never a remote endpoint. */
  inference: Pick<StudentLlamaServerManager, "activateAdapter">;
  /** Reads the durable active pointer so candidate evaluation can always restore the baseline server. */
  adapters: Pick<StudentAdapterStore, "getActive">;
  /** Loopback port owned by the desktop host. */
  port: number;
  fetchImpl?: typeof fetch;
  requestTimeoutMs?: number;
  cases?: readonly StudentTrainingBenchmarkCase[];
}

const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_OUTPUT_CHARS = 16 * 1024;

function validateCases(cases: readonly StudentTrainingBenchmarkCase[]): void {
  if (!Array.isArray(cases) || cases.length < 4 || cases.length > 64) {
    throw new RangeError("Student benchmark must contain between 4 and 64 fixed cases.");
  }
  const ids = new Set<string>();
  for (const item of cases) {
    if (!item || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(item.id) || ids.has(item.id) ||
        !/^[a-z0-9][a-z0-9._-]{0,31}$/i.test(item.category) ||
        typeof item.prompt !== "string" || !item.prompt.trim() || item.prompt.length > 2_000 ||
        !Array.isArray(item.required) || item.required.length === 0 ||
        item.required.some((pattern: RegExp) => !(pattern instanceof RegExp)) ||
        (item.forbidden !== undefined && (!Array.isArray(item.forbidden) || item.forbidden.some((pattern: RegExp) => !(pattern instanceof RegExp))))) {
      throw new TypeError("Student benchmark contains an invalid or duplicate case.");
    }
    ids.add(item.id);
  }
}

async function readBoundedJson(response: Response, signal?: AbortSignal): Promise<unknown> {
  if (!response.body) throw new Error("Local inference benchmark returned an empty response body.");
  const declared = response.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_RESPONSE_BYTES)) {
    await response.body.cancel().catch(() => undefined);
    throw new Error("Local inference benchmark response exceeded its size limit.");
  }
  const reader = response.body.getReader();
  const onAbort = () => { void reader.cancel(signal?.reason).catch(() => undefined); };
  signal?.addEventListener("abort", onAbort, { once: true });
  if (signal?.aborted) onAbort();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) throw new Error("Local inference benchmark response exceeded its size limit.");
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch (error) {
    await reader.cancel(error).catch(() => undefined);
    throw error;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
  if (signal?.aborted) throw new Error("Local inference benchmark request was cancelled or timed out.");
  try { return JSON.parse(text) as unknown; }
  catch { throw new Error("Local inference benchmark returned invalid JSON."); }
}

function scoreOutput(item: StudentTrainingBenchmarkCase, output: string): number {
  const normalized = output.replace(/```[a-z0-9_-]*\s*/gi, "").replace(/```/g, "").trim();
  return item.required.every((pattern) => pattern.test(normalized)) &&
    !(item.forbidden ?? []).some((pattern) => pattern.test(normalized)) ? 1 : 0;
}

function createRequestSignal(signal: AbortSignal, timeoutMs: number): { signal: AbortSignal; close: () => void } {
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  if (signal.aborted) controller.abort(signal.reason);
  else signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error("Local benchmark request timed out.")), timeoutMs);
  return {
    signal: controller.signal,
    close() {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    },
  };
}

/**
 * Runs the same built-in held-out smoke suite against the baseline and candidate
 * adapter. It only talks to the host-owned loopback llama-server and never sends
 * prompts or outputs to a remote service. This is a regression gate, not a claim
 * of comprehensive model quality.
 */
export function createStudentTrainingLocalBenchmark(
  options: StudentTrainingLocalBenchmarkOptions,
): StudentBenchmark {
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) {
    throw new RangeError("Student benchmark port must be between 1024 and 65535.");
  }
  const cases = options.cases ?? STUDENT_TRAINING_BENCHMARK_CASES;
  validateCases(cases);
  const timeoutMs = options.requestTimeoutMs ?? 60_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 180_000) {
    throw new RangeError("Student benchmark request timeout must be between 1 and 180 seconds.");
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const endpoint = "http://127.0.0.1:" + options.port + "/completion";

  return {
    async evaluate(adapter: StudentAdapter | null, signal: AbortSignal): Promise<StudentBenchmarkResult> {
      if (signal.aborted) throw new Error("Student benchmark was cancelled.");
      const previous = await options.adapters.getActive();
      await options.inference.activateAdapter(adapter, signal);
      const shouldRestore = (previous?.id ?? null) !== (adapter?.id ?? null);
      const categoryTotals = new Map<string, { score: number; count: number }>();
      let total = 0;
      try {
      for (const item of cases) {
        if (signal.aborted) throw new Error("Student benchmark was cancelled.");
        const request = createRequestSignal(signal, timeoutMs);
        let output: string;
        try {
          const response = await fetchImpl(endpoint, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({
              prompt: item.prompt,
              n_predict: 96,
              temperature: 0,
              top_k: 1,
              top_p: 1,
              stream: false,
            }),
            signal: request.signal,
          });
          if (!response.ok) throw new Error("Local inference benchmark failed with HTTP " + response.status + ".");
          const raw = await readBoundedJson(response, request.signal);
          const content = raw && typeof raw === "object" && !Array.isArray(raw)
            ? (raw as Record<string, unknown>).content
            : undefined;
          if (typeof content !== "string" || content.length > MAX_OUTPUT_CHARS) {
            throw new Error("Local inference benchmark returned an invalid or oversized completion.");
          }
          output = content;
        } finally {
          request.close();
        }
        const score = scoreOutput(item, output);
        total += score;
        const category = categoryTotals.get(item.category) ?? { score: 0, count: 0 };
        category.score += score;
        category.count++;
        categoryTotals.set(item.category, category);
      }
      const metrics = Object.fromEntries([...categoryTotals.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([category, value]) => [category, value.score / value.count]));
      return { overall: total / cases.length, metrics, sampleCount: cases.length };
      } finally {
        // Candidate evaluation is temporary until the promotion gate succeeds.
        // Restore the durable baseline even when evaluation is cancelled or throws.
        if (shouldRestore) await options.inference.activateAdapter(previous, new AbortController().signal);
      }
    },
  };
}
