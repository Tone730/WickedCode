import type { ProviderFailure } from "./provider-health";
import type { PersistentProviderHealthRegistry } from "./persistent-provider-health";

export interface ProviderResponseLike {
  readonly ok: boolean;
  readonly status: number;
  readonly headers: { get(name: string): string | null };
}

export interface ProviderRequestHealthOptions {
  /** Called with a fixed diagnostic only; raw errors and response bodies are never forwarded. */
  onHealthWriteError?: (diagnostic: "failure-record" | "success-record") => void;
}

function safeErrorField(error: unknown, key: "name" | "code"): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const value = (error as Record<string, unknown>)[key];
  return typeof value === "string" && value.length <= 64 ? value : undefined;
}

/** Classify only transport-level failures; never persist raw exception messages. */
export function classifyProviderRequestError(error: unknown): ProviderFailure | undefined {
  const name = safeErrorField(error, "name");
  const code = safeErrorField(error, "code");
  if (name === "TimeoutError" || code === "ETIMEDOUT" || code === "UND_ERR_CONNECT_TIMEOUT") {
    return { kind: "timeout" };
  }
  if (code && /^[A-Za-z0-9_]{1,64}$/.test(code)) return { kind: "network", code };
  // Fetch commonly reports connection failures as TypeError without a portable code.
  if (name === "TypeError") return { kind: "network" };
  // AbortError can be an intentional user cancellation; do not penalize the provider.
  return undefined;
}

/**
 * Wrap the actual provider fetch boundary. The original Response/error is returned
 * or rethrown unchanged. Health persistence is best-effort and cannot mask it.
 */
export function createProviderRequestHealthAdapter(
  health: Pick<PersistentProviderHealthRegistry, "recordFailure" | "recordSuccess">,
  options: ProviderRequestHealthOptions = {},
) {
  const reportWriteError = (diagnostic: "failure-record" | "success-record") => {
    try { options.onHealthWriteError?.(diagnostic); } catch { /* diagnostics must not affect requests */ }
  };

  return async function request<T extends ProviderResponseLike>(
    provider: string,
    send: () => Promise<T>,
  ): Promise<T> {
    let response: T;
    try {
      response = await send();
    } catch (error) {
      const failure = classifyProviderRequestError(error);
      if (failure) {
        try { await health.recordFailure(provider, failure); }
        catch { reportWriteError("failure-record"); }
      }
      throw error;
    }

    if (response.ok) {
      try { await health.recordSuccess(provider); }
      catch { reportWriteError("success-record"); }
      return response;
    }

    try {
      await health.recordFailure(provider, {
        kind: "http",
        status: response.status,
        ...(response.headers.get("retry-after") !== null
          ? { retryAfter: response.headers.get("retry-after")! }
          : {}),
      });
    } catch {
      reportWriteError("failure-record");
    }
    return response;
  };
}

/** Map only structured OpenCode retry error types; never inspect or persist message text. */
export function classifyProviderRetryType(type: string): ProviderFailure | undefined {
  if (typeof type !== "string" || type.length > 128) return undefined;
  if (/^(TimeoutError|ConnectTimeoutError|RequestTimeoutError|UND_ERR_CONNECT_TIMEOUT)$/.test(type)) {
    return { kind: "timeout" };
  }
  if (/^(TypeError|NetworkError|FetchError|ConnectionError|SocketError)$/.test(type)) {
    return { kind: "network" };
  }
  if (/^(ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH)$/.test(type)) {
    return { kind: "network", code: type };
  }
  return undefined;
}
