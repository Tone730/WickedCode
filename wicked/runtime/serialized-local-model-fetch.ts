export interface SerializedLocalModelFetchOptions {
  /** Exact loopback base URL, e.g. http://127.0.0.1:8081/v1. */
  baseUrl: string;
  /** Switches the one resident local inference server to the requested installed model. */
  activateModel: (modelId: string, signal?: AbortSignal) => Promise<void>;
  /** Stops the currently resident model/server during close. */
  deactivateModel?: () => Promise<void>;
  fetchImpl?: typeof fetch;
  validateModelId?: (modelId: string) => boolean;
}

export interface SerializedLocalModelFetch {
  fetch: typeof fetch;
  close(): Promise<void>;
  getActiveModel(): string | null;
}

function assertLoopbackBaseUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); }
  catch { throw new Error("Local inference base URL is invalid."); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(host) ||
      url.username || url.password || url.search || url.hash || !["", "/v1", "/v1/"].includes(url.pathname)) {
    throw new Error("Serialized teacher inference accepts only an unauthenticated HTTP loopback /v1 endpoint.");
  }
  url.pathname = "/v1/chat/completions";
  return url;
}

function abortError(): Error {
  const error = new Error("Local teacher inference request was cancelled.");
  error.name = "AbortError";
  return error;
}

/**
 * Serializes teacher/evaluator requests through one local model server. The
 * server can unload one GGUF and load another between requests, preventing
 * several specialist models from occupying VRAM/RAM simultaneously.
 */
export function createSerializedLocalModelFetch(
  options: SerializedLocalModelFetchOptions,
): SerializedLocalModelFetch {
  const endpoint = assertLoopbackBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? fetch;
  const validateModelId = options.validateModelId ?? ((id: string) =>
    id.length > 0 && id.length <= 192 && !id.includes("\0") &&
    !id.includes("/") && !id.includes("\\") && !id.includes(".."));
  let activeModel: string | null = null;
  let closed = false;
  let queue: Promise<void> = Promise.resolve();
  let closePromise: Promise<void> | undefined;

  const serializedFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl);
    if (url.origin !== endpoint.origin || url.pathname !== endpoint.pathname) {
      throw new Error("Serialized teacher fetch may only call its configured local chat-completions endpoint.");
    }
    if (closed) throw new Error("Serialized teacher inference is closed.");
    const request = typeof input === "object" && !(input instanceof URL) ? input as Request : undefined;
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    if (method !== "POST") throw new Error("Serialized teacher inference requires POST requests.");
    const body = init?.body ?? request?.body;
    if (typeof body !== "string") throw new Error("Serialized teacher inference requires a JSON string body.");
    let payload: unknown;
    try { payload = JSON.parse(body); }
    catch { throw new Error("Serialized teacher inference request body must be valid JSON."); }
    if (!payload || typeof payload !== "object" || typeof (payload as Record<string, unknown>).model !== "string") {
      throw new Error("Serialized teacher inference requires a model identifier in the request body.");
    }
    const modelId = (payload as Record<string, unknown>).model as string;
    if (!validateModelId(modelId)) throw new Error("Teacher model identifier is invalid or not an installed-model filename.");
    const signal = init?.signal ?? request?.signal;
    const operation = queue.then(async () => {
      if (closed) throw new Error("Serialized teacher inference is closed.");
      if (signal?.aborted) throw abortError();
      if (activeModel !== modelId) {
        activeModel = null;
        await options.activateModel(modelId, signal);
        if (signal?.aborted) {
          await options.deactivateModel?.();
          throw abortError();
        }
        activeModel = modelId;
      }
      if (signal?.aborted) throw abortError();
      return await fetchImpl(input, init);
    });
    queue = operation.then(() => undefined, () => undefined);
    return operation;
  }) as typeof fetch;

  return {
    fetch: serializedFetch,
    getActiveModel: () => activeModel,
    async close(): Promise<void> {
      if (closePromise) return closePromise;
      closed = true;
      closePromise = queue.then(async () => {
        if (activeModel !== null) {
          activeModel = null;
          await options.deactivateModel?.();
        }
      });
      return closePromise;
    },
  };
}
