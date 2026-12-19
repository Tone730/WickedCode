/**
 * Local ComfyUI API client. Connections are restricted to loopback origins.
 * Read operations query metadata; workflow submission requires explicit approval.
 */
export type ComfyUiEndpoints = {
  origin: string; systemStats: string; objectInfo: string; queue: string; prompt: string; history: string; installedCustomNodes: string;
};
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MAX_RESPONSE_BYTES = 25 * 1024 * 1024;

export function createComfyUiEndpoints(value = "http://127.0.0.1:8188"): ComfyUiEndpoints {
  const input = value.trim();
  if (!input || input.length > 2048) throw new Error("ComfyUI address must contain 1 to 2048 characters.");
  let url: URL;
  try { url = new URL(input); } catch { throw new Error("ComfyUI address must be a valid absolute URL."); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("ComfyUI must use HTTP or HTTPS.");
  if (url.username || url.password) throw new Error("ComfyUI addresses must not contain credentials.");
  if (url.search || url.hash) throw new Error("ComfyUI address must not contain a query or fragment.");
  if (url.pathname !== "/" && url.pathname !== "") throw new Error("ComfyUI address must be an origin without a path.");
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) throw new Error("ComfyUI connections are restricted to localhost or loopback IP addresses.");
  const origin = url.origin;
  return { origin, systemStats: origin + "/system_stats", objectInfo: origin + "/object_info", queue: origin + "/queue", prompt: origin + "/prompt", history: origin + "/history", installedCustomNodes: origin + "/customnode/installed" };
}

export function describeComfyUiOperations(endpoints: ComfyUiEndpoints) {
  return [
    { id: "health", method: "GET" as const, url: endpoints.systemStats, mutates: false },
    { id: "node-catalog", method: "GET" as const, url: endpoints.objectInfo, mutates: false },
    { id: "queue-status", method: "GET" as const, url: endpoints.queue, mutates: false },
    { id: "history", method: "GET" as const, url: endpoints.history, mutates: false },
    { id: "installed-custom-nodes", method: "GET" as const, url: endpoints.installedCustomNodes, mutates: false },
    { id: "submit-workflow", method: "POST" as const, url: endpoints.prompt, mutates: true, approvalRequired: true as const },
  ];
}

export type ComfyUiClientOptions = { fetcher?: typeof fetch; timeoutMs?: number };
export type ComfyUiWorkflow = Record<string, unknown>;
export type ComfyUiSubmitOptions = { approved: boolean; workflow: ComfyUiWorkflow; clientId?: string };

function validateTimeout(timeoutMs: number): void {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 120_000) throw new Error("ComfyUI request timeout must be an integer from 100 to 120000 milliseconds.");
}
function validateWorkflow(workflow: ComfyUiWorkflow): void {
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow) || Object.keys(workflow).length === 0) throw new Error("ComfyUI workflow must be a non-empty object.");
  const serialized = JSON.stringify(workflow);
  if (new TextEncoder().encode(serialized).byteLength > 5_000_000) throw new Error("ComfyUI workflow exceeds the 5 MB request limit.");
}

export function createComfyUiClient(address = "http://127.0.0.1:8188", options: ComfyUiClientOptions = {}) {
  const endpoints = createComfyUiEndpoints(address);
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  validateTimeout(timeoutMs);

  async function request(url: string, init: RequestInit = {}): Promise<unknown> {
    const response = await fetcher(url, {
      ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "application/json", ...init.headers },
    });
    if (!response.ok) throw new Error("ComfyUI request failed with HTTP " + response.status + ".");
    const declaredLength = response.headers.get("content-length");
    if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > MAX_RESPONSE_BYTES) {
      await response.body?.cancel();
      throw new Error("ComfyUI response exceeds the 25 MB response limit.");
    }
    if (!response.body) throw new Error("ComfyUI returned an empty response.");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          await reader.cancel();
          throw new Error("ComfyUI response exceeds the 25 MB response limit.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try { return JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new Error("ComfyUI returned an invalid JSON response."); }
  }

  return {
    endpoints,
    getSystemStats: () => request(endpoints.systemStats),
    getNodeCatalog: () => request(endpoints.objectInfo),
    /** Optional ComfyUI-Manager endpoint; absence is reported as unavailable by the caller. */
    getInstalledCustomNodes: () => request(endpoints.installedCustomNodes),
    getQueue: () => request(endpoints.queue),
    getHistory: (promptId?: string) => {
      if (promptId === undefined) return request(endpoints.history);
      if (!promptId.trim() || promptId.length > 200) throw new Error("ComfyUI prompt ID must contain 1 to 200 characters.");
      return request(endpoints.history + "/" + encodeURIComponent(promptId));
    },
    getRecentHistory: (limit = 20) => {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("ComfyUI history limit must be an integer from 1 to 100.");
      return request(endpoints.history + "?max_items=" + limit);
    },
    submitWorkflow: ({ approved, workflow, clientId }: ComfyUiSubmitOptions) => {
      if (approved !== true) throw new Error("Workflow submission requires explicit user approval.");
      validateWorkflow(workflow);
      if (clientId !== undefined && (!clientId.trim() || clientId.length > 128)) throw new Error("ComfyUI client ID must contain 1 to 128 characters.");
      return request(endpoints.prompt, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: workflow, ...(clientId ? { client_id: clientId } : {}) }),
      });
    },
  };
}
