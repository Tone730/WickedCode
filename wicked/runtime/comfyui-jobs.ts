/** Normalizes ComfyUI queue and history payloads for a media-job dashboard. */
export type ComfyUiJobState = "running" | "pending" | "completed" | "failed" | "unknown";
export type ComfyUiMediaKind = "image" | "video" | "animated" | "audio" | "unknown";
export type ComfyUiOutputAsset = {
  filename: string;
  subfolder: string;
  type: "output" | "input" | "temp";
  mediaKind: ComfyUiMediaKind;
  viewPath: string;
};
export type ComfyUiJob = {
  promptId: string;
  queuePosition?: number;
  state: ComfyUiJobState;
  statusMessage?: string;
  outputs: ComfyUiOutputAsset[];
};
export type ComfyUiQueueSnapshot = {
  running: ComfyUiJob[];
  pending: ComfyUiJob[];
  warnings: string[];
};
const MAX_JOBS = 500;
const MAX_OUTPUT_ASSETS_PER_JOB = 200;
const MAX_PROMPT_ID_CHARS = 200;

export type ComfyUiHistorySnapshot = {
  jobs: ComfyUiJob[];
  warnings: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function mediaKind(filename: string): ComfyUiMediaKind {
  const extension = filename.toLowerCase().split(".").pop() ?? "";
  if (["png", "jpg", "jpeg", "bmp", "tif", "tiff", "exr"].includes(extension)) return "image";
  if (["mp4", "mov", "mkv", "avi", "webm", "m4v"].includes(extension)) return "video";
  if (["gif", "webp"].includes(extension)) return "animated";
  if (["wav", "mp3", "flac", "ogg", "m4a", "aac"].includes(extension)) return "audio";
  return "unknown";
}

function safeAssetPath(filename: unknown, subfolder: unknown, type: unknown): {
  filename: string; subfolder: string; type: "output" | "input" | "temp";
} | undefined {
  if (typeof filename !== "string" || !filename.trim() || filename.length > 512 ||
      filename === "." || filename === ".." || /[\\/\0]/.test(filename)) return undefined;
  if (typeof subfolder !== "string" || subfolder.length > 512 || subfolder.startsWith("/") ||
      subfolder.includes("\\") || subfolder.includes("\0")) return undefined;
  const segments = subfolder.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) return undefined;
  if (type !== "output" && type !== "input" && type !== "temp") return undefined;
  return { filename, subfolder, type };
}

function outputAssets(outputs: unknown): ComfyUiOutputAsset[] {
  if (!isRecord(outputs)) return [];
  const assets: ComfyUiOutputAsset[] = [];
  for (const nodeOutput of Object.values(outputs)) {
    if (!isRecord(nodeOutput)) continue;
    for (const key of ["images", "videos", "gifs", "audio"]) {
      const items = nodeOutput[key];
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (!isRecord(item)) continue;
        const safe = safeAssetPath(item.filename, item.subfolder ?? "", item.type);
        if (!safe) continue;
        const params = new URLSearchParams({ filename: safe.filename, subfolder: safe.subfolder, type: safe.type });
        if (assets.length >= MAX_OUTPUT_ASSETS_PER_JOB) return assets;
        assets.push({ ...safe, mediaKind: mediaKind(safe.filename), viewPath: "/view?" + params.toString() });
      }
    }
  }
  return assets;
}

function queueEntry(value: unknown, state: "running" | "pending"): ComfyUiJob | undefined {
  if (!Array.isArray(value) || value.length < 2 || typeof value[1] !== "string" || !value[1].trim() || value[1].length > MAX_PROMPT_ID_CHARS) return undefined;
  const position = typeof value[0] === "number" && Number.isInteger(value[0]) && value[0] >= 0 ? value[0] : undefined;
  return { promptId: value[1], ...(position === undefined ? {} : { queuePosition: position }), state, outputs: [] };
}

/** Parses ComfyUI's queue_running and queue_pending tuple arrays; malformed rows are skipped with warnings. */
export function parseComfyUiQueue(payload: unknown): ComfyUiQueueSnapshot {
  if (!isRecord(payload)) throw new Error("ComfyUI queue response must be an object.");
  const warnings: string[] = [];
  const parseList = (key: "queue_running" | "queue_pending", state: "running" | "pending") => {
    const raw = payload[key];
    if (raw === undefined) return [];
    if (!Array.isArray(raw)) {
      warnings.push("ComfyUI " + key + " was not an array.");
      return [];
    }
    const jobs: ComfyUiJob[] = [];
    for (const row of raw) {
      if (jobs.length >= MAX_JOBS) {
        warnings.push("ComfyUI " + key + " was truncated at the 500-job limit.");
        break;
      }
      const job = queueEntry(row, state);
      if (job) jobs.push(job);
      else warnings.push("A malformed " + state + " queue entry was ignored.");
    }
    return jobs;
  };
  return {
    running: parseList("queue_running", "running"),
    pending: parseList("queue_pending", "pending"),
    warnings,
  };
}

/** Parses ComfyUI /history payloads and exposes only safe relative /view paths for recognized output assets. */
export function parseComfyUiHistory(payload: unknown): ComfyUiHistorySnapshot {
  if (!isRecord(payload)) throw new Error("ComfyUI history response must be an object.");
  const jobs: ComfyUiJob[] = [];
  const warnings: string[] = [];
  for (const [promptId, rawEntry] of Object.entries(payload)) {
    if (jobs.length >= MAX_JOBS) {
      warnings.push("ComfyUI history was truncated at the 500-job limit.");
      break;
    }
    if (!promptId.trim() || promptId.length > MAX_PROMPT_ID_CHARS || !isRecord(rawEntry)) {
      warnings.push("A malformed history entry was ignored.");
      continue;
    }
    const status = isRecord(rawEntry.status) ? rawEntry.status : undefined;
    const statusText = typeof status?.status_str === "string" ? status.status_str.toLowerCase() : "";
    const completed = status?.completed === true;
    const state: ComfyUiJobState = statusText === "error" || statusText === "failed"
      ? "failed"
      : completed || statusText === "success" ? "completed"
      : statusText === "running" ? "running"
      : statusText === "pending" ? "pending"
      : "unknown";
    const messages = Array.isArray(status?.messages) ? status.messages : [];
    const lastMessage = messages.length ? messages[messages.length - 1] : undefined;
    const statusMessage = Array.isArray(lastMessage) && lastMessage.length > 1 && typeof lastMessage[1] === "string"
      ? lastMessage[1].slice(0, 500)
      : undefined;
    const outputs = outputAssets(rawEntry.outputs);
    if (isRecord(rawEntry.outputs) && outputs.length === 0) warnings.push("History entry " + promptId + " has no safe, recognized output assets.");
    jobs.push({ promptId, state, ...(statusMessage ? { statusMessage } : {}), outputs });
  }
  return { jobs, warnings };
}
