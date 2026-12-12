/**
 * Local ComfyUI connection planning.
 *
 * This module only validates a user-configured loopback origin and derives
 * known API paths. It performs no network requests and never submits prompts.
 */
export type ComfyUiEndpoints = {
  origin: string;
  systemStats: string;
  objectInfo: string;
  queue: string;
  prompt: string;
  history: string;
};

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Accepts only an HTTP(S) origin bound to the local machine. */
export function createComfyUiEndpoints(value = "http://127.0.0.1:8188"): ComfyUiEndpoints {
  const input = value.trim();
  if (!input || input.length > 2048) throw new Error("ComfyUI address must contain 1 to 2048 characters.");

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("ComfyUI address must be a valid absolute URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("ComfyUI must use HTTP or HTTPS.");
  }
  if (url.username || url.password) throw new Error("ComfyUI addresses must not contain credentials.");
  if (url.search || url.hash) throw new Error("ComfyUI address must not contain a query or fragment.");
  if (url.pathname !== "/" && url.pathname !== "") {
    throw new Error("ComfyUI address must be an origin without a path.");
  }
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error("ComfyUI connections are restricted to localhost or loopback IP addresses.");
  }

  const origin = url.origin;
  return {
    origin,
    systemStats: origin + "/system_stats",
    objectInfo: origin + "/object_info",
    queue: origin + "/queue",
    prompt: origin + "/prompt",
    history: origin + "/history",
  };
}

/** Documents which endpoints are read-only and which can enqueue work. */
export function describeComfyUiOperations(endpoints: ComfyUiEndpoints) {
  return [
    { id: "health", method: "GET" as const, url: endpoints.systemStats, mutates: false },
    { id: "node-catalog", method: "GET" as const, url: endpoints.objectInfo, mutates: false },
    { id: "queue-status", method: "GET" as const, url: endpoints.queue, mutates: false },
    { id: "history", method: "GET" as const, url: endpoints.history, mutates: false },
    { id: "submit-workflow", method: "POST" as const, url: endpoints.prompt, mutates: true, approvalRequired: true as const },
  ];
}
