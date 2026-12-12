import { WickedBot } from "./wicked-bot";
import type {
  WickedBotCapability,
  WickedBotModel,
  WickedBotProviderAdapter,
  WickedBotGenerateInput,
  WickedBotGenerateResult,
} from "./wicked-bot";

export type WickedBotLocalRuntime = "ollama" | "llamacpp" | "lmstudio";
export type WickedBotFetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface WickedBotLocalAdapterOptions {
  runtime: WickedBotLocalRuntime;
  /** Optional loopback port override; hostname and protocol remain locked down. */
  port?: number;
  fetcher?: WickedBotFetch;
  timeoutMs?: number;
}

const DEFAULT_PORTS: Record<WickedBotLocalRuntime, number> = {
  ollama: 11434,
  llamacpp: 8080,
  lmstudio: 1234,
};

function localBaseUrl(runtime: WickedBotLocalRuntime, port?: number): string {
  const selectedPort = port ?? DEFAULT_PORTS[runtime];
  if (!Number.isInteger(selectedPort) || selectedPort < 1024 || selectedPort > 65535) {
    throw new Error("Local model runtime port must be an integer between 1024 and 65535.");
  }
  return "http://127.0.0.1:" + selectedPort;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function parseModels(runtime: WickedBotLocalRuntime, payload: unknown): WickedBotModel[] {
  const root = asRecord(payload);
  const rows = runtime === "ollama"
    ? (Array.isArray(root?.models) ? root.models : [])
    : (Array.isArray(root?.data) ? root.data : []);
  return rows.flatMap((row) => {
    const item = asRecord(row);
    const id = nonEmpty(item?.name) ?? nonEmpty(item?.model) ?? nonEmpty(item?.id);
    if (!item || !id) return [];
    const capabilities: WickedBotCapability[] = ["chat"];
    const details = asRecord(item.details);
    const contextLength = typeof details?.context_length === "number" && Number.isFinite(details.context_length)
      ? details.context_length
      : undefined;
    return [{
      id,
      providerId: "wicked-local-" + runtime,
      providerKind: runtime === "ollama" ? "ollama" : "openai-compatible",
      displayName: id,
      capabilities,
      local: true,
      available: true,
      ...(contextLength === undefined ? {} : { contextLength }),
    }];
  });
}

function parseFinishReason(value: unknown): WickedBotGenerateResult["finishReason"] {
  if (value === "stop" || value === "end_turn") return "stop";
  if (value === "length") return "length";
  if (value === "tool_calls") return "tool-calls";
  return "unknown";
}

function errorMessage(payload: unknown, fallback: string): string {
  const root = asRecord(payload);
  const error = asRecord(root?.error);
  return nonEmpty(error?.message) ?? nonEmpty(root?.message) ?? fallback;
}

/**
 * First-party adapter for local Ollama, llama.cpp and LM Studio servers.
 * Requests are restricted to loopback; no cloud fallback or telemetry occurs.
 */
async function readIncrementalResponse(response: Response, runtime: WickedBotLocalRuntime, onDelta: (delta: string) => void): Promise<WickedBotGenerateResult> {
  if (!response.body) throw new Error("Local runtime did not provide a streaming response body.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let finishReason: WickedBotGenerateResult["finishReason"] = "unknown";
  let inputTokens: number | undefined;
  let outputTokens: number | undefined;
  const emit = (delta: string) => { if (delta) { content += delta; onDelta(delta); } };
  const consume = (line: string) => {
    if (!line.trim()) return;
    if (runtime === "ollama") {
      try {
        const row = asRecord(JSON.parse(line));
        const message = asRecord(row?.message);
        emit(typeof message?.content === "string" ? message.content : "");
        if (row?.done === true) {
          finishReason = "stop";
          if (typeof row.prompt_eval_count === "number") inputTokens = row.prompt_eval_count;
          if (typeof row.eval_count === "number") outputTokens = row.eval_count;
        }
      } catch { /* Ignore malformed transport fragments. */ }
    } else if (line.startsWith("data:")) {
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") return;
      try {
        const event = asRecord(JSON.parse(data));
        const choices = Array.isArray(event?.choices) ? event.choices : [];
        const choice = asRecord(choices[0]);
        const delta = asRecord(choice?.delta);
        emit(typeof delta?.content === "string" ? delta.content : "");
        if (choice?.finish_reason) finishReason = parseFinishReason(choice.finish_reason);
        const usage = asRecord(event?.usage);
        if (typeof usage?.prompt_tokens === "number") inputTokens = usage.prompt_tokens;
        if (typeof usage?.completion_tokens === "number") outputTokens = usage.completion_tokens;
      } catch { /* Ignore malformed transport fragments. */ }
    }
  };
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      buffer += decoder.decode(part.value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) consume(line);
    }
    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer);
  } finally { reader.releaseLock(); }
  if (!content) throw new Error("Local runtime returned no assistant content.");
  return {
    content, finishReason,
    ...(inputTokens === undefined && outputTokens === undefined ? {} : {
      usage: {
        ...(inputTokens === undefined ? {} : { inputTokens }),
        ...(outputTokens === undefined ? {} : { outputTokens }),
      },
    }),
  };
}

export function createWickedBotLocalAdapter(
  options: WickedBotLocalAdapterOptions,
): WickedBotProviderAdapter {
  const baseUrl = localBaseUrl(options.runtime, options.port);
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = Math.min(30_000, Math.max(500, options.timeoutMs ?? 10_000));
  const providerId = "wicked-local-" + options.runtime;

  async function request(path: string, init: RequestInit = {}): Promise<unknown> {
    const controller = new AbortController();
    const externalSignal = init.signal;
    const abort = () => controller.abort();
    if (externalSignal?.aborted) abort();
    else externalSignal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetcher(baseUrl + path, {
        ...init,
        signal: controller.signal,
        headers: { "content-type": "application/json", ...init.headers },
      });
      const payload: unknown = await response.json().catch(() => undefined);
      if (!response.ok) {
        throw new Error(errorMessage(payload, "Local runtime returned HTTP " + response.status + "."));
      }
      return payload;
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error(externalSignal?.aborted ? "Wicked Bot request was cancelled." : "Local model runtime timed out.");
      }
      throw error;
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", abort);
    }
  }

  return {
    providerId,
    async listModels(signal) {
      const payload = options.runtime === "ollama"
        ? await request("/api/tags", { method: "GET", signal })
        : await request("/v1/models", { method: "GET", signal });
      return parseModels(options.runtime, payload);
    },
    async stream(input: WickedBotGenerateInput, onDelta: (delta: string) => void) {
      if (input.model.providerId !== providerId || !input.model.local) throw new Error("Selected model does not belong to this local runtime.");
      const messages = input.messages.map((message) => ({ role: message.role, content: message.content }));
      const response = await fetcher(baseUrl + (options.runtime === "ollama" ? "/api/chat" : "/v1/chat/completions"), {
        method: "POST", signal: input.signal, headers: { "content-type": "application/json" },
        body: JSON.stringify(options.runtime === "ollama" ? {
          model: input.model.id, messages, stream: true,
          ...(input.temperature === undefined && input.maxOutputTokens === undefined ? {} : {
            options: {
              ...(input.temperature === undefined ? {} : { temperature: input.temperature }),
              ...(input.maxOutputTokens === undefined ? {} : { num_predict: input.maxOutputTokens }),
            },
          }),
        } : {
          model: input.model.id, messages, stream: true, stream_options: { include_usage: true },
          ...(input.temperature === undefined ? {} : { temperature: input.temperature }),
          ...(input.maxOutputTokens === undefined ? {} : { max_tokens: input.maxOutputTokens }),
        }),
      });
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => undefined);
        throw new Error(errorMessage(payload, "Local runtime returned HTTP " + response.status + "."));
      }
      return readIncrementalResponse(response, options.runtime, onDelta);
    },
    async generate(input: WickedBotGenerateInput) {
      if (input.model.providerId !== providerId || !input.model.local) {
        throw new Error("Selected model does not belong to this local runtime.");
      }
      const messages = input.messages.map((message) => ({ role: message.role, content: message.content }));
      const payload = options.runtime === "ollama"
        ? await request("/api/chat", {
            method: "POST",
            signal: input.signal,
            body: JSON.stringify({
              model: input.model.id,
              messages,
              stream: false,
              ...(input.temperature === undefined ? {} : { options: { temperature: input.temperature } }),
              ...(input.maxOutputTokens === undefined ? {} : {
                options: { ...(input.temperature === undefined ? {} : { temperature: input.temperature }), num_predict: input.maxOutputTokens },
              }),
            }),
          })
        : await request("/v1/chat/completions", {
            method: "POST",
            signal: input.signal,
            body: JSON.stringify({
              model: input.model.id,
              messages,
              stream: false,
              ...(input.temperature === undefined ? {} : { temperature: input.temperature }),
              ...(input.maxOutputTokens === undefined ? {} : { max_tokens: input.maxOutputTokens }),
            }),
          });

      const root = asRecord(payload);
      if (options.runtime === "ollama") {
        const message = asRecord(root?.message);
        const content = nonEmpty(message?.content);
        if (!content) throw new Error("Local runtime returned no assistant content.");
        const promptTokens = typeof root?.prompt_eval_count === "number" ? root.prompt_eval_count : undefined;
        const outputTokens = typeof root?.eval_count === "number" ? root.eval_count : undefined;
        return {
          content,
          finishReason: "stop" as const,
          ...(promptTokens === undefined && outputTokens === undefined ? {} : {
            usage: {
              ...(promptTokens === undefined ? {} : { inputTokens: promptTokens }),
              ...(outputTokens === undefined ? {} : { outputTokens }),
            },
          }),
        };
      }
      const choices = Array.isArray(root?.choices) ? root.choices : [];
      const first = asRecord(choices[0]);
      const message = asRecord(first?.message);
      const content = nonEmpty(message?.content);
      if (!content) throw new Error("Local runtime returned no assistant content.");
      const usage = asRecord(root?.usage);
      return {
        content,
        finishReason: parseFinishReason(first?.finish_reason),
        ...(usage ? {
          usage: {
            ...(typeof usage.prompt_tokens === "number" ? { inputTokens: usage.prompt_tokens } : {}),
            ...(typeof usage.completion_tokens === "number" ? { outputTokens: usage.completion_tokens } : {}),
          },
        } : {}),
      };
    },
  };
}

/** Ready-to-use local-only Wicked Bot with all supported desktop runtimes. */
export function createLocalWickedBot(
  options: {
    fetcher?: WickedBotFetch;
    timeoutMs?: number;
    ports?: Partial<Record<WickedBotLocalRuntime, number>>;
  } = {},
): WickedBot {
  const runtimes: WickedBotLocalRuntime[] = ["ollama", "llamacpp", "lmstudio"];
  return new WickedBot(runtimes.map((runtime) => createWickedBotLocalAdapter({
    runtime,
    ...(options.ports?.[runtime] === undefined ? {} : { port: options.ports[runtime] }),
    ...(options.fetcher ? { fetcher: options.fetcher } : {}),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
  })));
}
