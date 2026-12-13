export type GenerationKind = "image" | "video" | "gif" | "audio";
export type GenerationState = "queued" | "running" | "completed" | "failed" | "cancelled";
export type GenerationArtifact = { id: string; kind: GenerationKind; label: string; uri: string };
export type GenerationRecord = {
  id: string;
  kind: GenerationKind;
  state: GenerationState;
  prompt: string;
  createdAt: number;
  updatedAt: number;
  provider?: string;
  model?: string;
  workflowId?: string;
  error?: string;
  artifacts: GenerationArtifact[];
};

const MAX_RECORDS = 2000;
const MAX_PROMPT = 12000;
const MAX_ARTIFACTS = 64;
const KINDS: GenerationKind[] = ["image", "video", "gif", "audio"];
const STATES: GenerationState[] = ["queued", "running", "completed", "failed", "cancelled"];

function boundedText(value: unknown, label: string, max: number, allowEmpty = false): string {
  if (typeof value !== "string" || value.length > max || (!allowEmpty && !value.trim())) {
    throw new Error(label + " is invalid.");
  }
  return value;
}

function normalizeArtifact(value: GenerationArtifact): GenerationArtifact {
  if (!value || typeof value !== "object") throw new Error("Generation artifact is invalid.");
  const id = boundedText(value.id, "Artifact ID", 128);
  const label = boundedText(value.label, "Artifact label", 160);
  const uri = boundedText(value.uri, "Artifact URI", 2048);
  if (uri.startsWith("data:") || uri.startsWith("javascript:")) throw new Error("Embedded data and executable artifact URIs are not allowed.");
  if (!KINDS.includes(value.kind)) throw new Error("Unsupported artifact kind.");
  return { id, kind: value.kind, label, uri };
}

function normalizeRecord(value: GenerationRecord): GenerationRecord {
  if (!value || typeof value !== "object") throw new Error("Generation record is invalid.");
  const id = boundedText(value.id, "Generation ID", 128);
  const prompt = boundedText(value.prompt, "Generation prompt", MAX_PROMPT);
  if (!KINDS.includes(value.kind)) throw new Error("Unsupported generation kind.");
  if (!STATES.includes(value.state)) throw new Error("Unsupported generation state.");
  if (!Number.isSafeInteger(value.createdAt) || value.createdAt < 0 || !Number.isSafeInteger(value.updatedAt) || value.updatedAt < value.createdAt) {
    throw new Error("Generation timestamps are invalid.");
  }
  if (!Array.isArray(value.artifacts) || value.artifacts.length > MAX_ARTIFACTS) throw new Error("Generation artifacts are invalid.");
  return {
    id, kind: value.kind, state: value.state, prompt, createdAt: value.createdAt, updatedAt: value.updatedAt,
    ...(value.provider === undefined ? {} : { provider: boundedText(value.provider, "Provider", 120) }),
    ...(value.model === undefined ? {} : { model: boundedText(value.model, "Model", 200) }),
    ...(value.workflowId === undefined ? {} : { workflowId: boundedText(value.workflowId, "Workflow ID", 128) }),
    ...(value.error === undefined ? {} : { error: boundedText(value.error, "Generation error", 2000, true) }),
    artifacts: value.artifacts.map(normalizeArtifact),
  };
}

function cloneRecord(value: GenerationRecord): GenerationRecord {
  return { ...value, artifacts: value.artifacts.map((artifact) => ({ ...artifact })) };
}

/** Bounded, storage-agnostic generation history. The host owns durable persistence and artifact access. */
export function createGenerationHistory(initial: readonly GenerationRecord[] = []) {
  if (initial.length > MAX_RECORDS) throw new Error("Generation history exceeds the 2000 record limit.");
  const records = new Map<string, GenerationRecord>();
  for (const raw of initial) {
    const item = normalizeRecord(raw);
    if (records.has(item.id)) throw new Error("Generation IDs must be unique.");
    records.set(item.id, item);
  }
  return {
    list(filters: { kind?: GenerationKind; state?: GenerationState; query?: string; limit?: number } = {}): GenerationRecord[] {
      const limit = filters.limit ?? 100;
      if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error("History list limit must be from 1 to 500.");
      const query = filters.query?.trim().toLocaleLowerCase() ?? "";
      return [...records.values()]
        .filter((item) => !filters.kind || item.kind === filters.kind)
        .filter((item) => !filters.state || item.state === filters.state)
        .filter((item) => !query || [item.prompt, item.provider ?? "", item.model ?? ""].some((part) => part.toLocaleLowerCase().includes(query)))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, limit)
        .map(cloneRecord);
    },
    get(id: string): GenerationRecord | undefined {
      const item = records.get(id);
      return item ? cloneRecord(item) : undefined;
    },
    save(raw: GenerationRecord): GenerationRecord {
      const item = normalizeRecord(raw);
      const previous = records.get(item.id);
      if (!previous && records.size >= MAX_RECORDS) throw new Error("Generation history exceeds the 2000 record limit.");
      const terminal = (state: GenerationState) => state === "completed" || state === "failed" || state === "cancelled";
      const merged = previous ? normalizeRecord({
        ...item,
        createdAt: previous.createdAt,
        // A late queue snapshot must not roll a completed/failed job back to running.
        state: terminal(previous.state) && !terminal(item.state) ? previous.state : item.state,
        artifacts: item.artifacts.length ? item.artifacts : previous.artifacts,
        error: item.error ?? previous.error,
      }) : item;
      records.set(merged.id, merged);
      return cloneRecord(merged);
    },
    remove(id: string): boolean { return records.delete(id); },
    clear(): number { const count = records.size; records.clear(); return count; },
    get size(): number { return records.size; },
  };
}

import type { ComfyUiJob, ComfyUiOutputAsset } from "./comfyui-jobs";

/**
 * Converts a normalized ComfyUI job when it has a known state and at least one supported output.
 * ComfyUI's history response does not provide a reliable creation timestamp or prompt text here,
 * so callers supply the observation time and optional prompt explicitly.
 */
export function generationRecordFromComfyUiJob(
  job: ComfyUiJob,
  observedAt: number,
  prompt = "ComfyUI generation " + job.promptId,
): GenerationRecord | undefined {
  if (!Number.isSafeInteger(observedAt) || observedAt < 0) throw new Error("Observation timestamp is invalid.");
  const state: GenerationState | undefined =
    job.state === "pending" ? "queued" :
    job.state === "running" ? "running" :
    job.state === "completed" ? "completed" :
    job.state === "failed" ? "failed" : undefined;
  if (!state) return undefined;
  const mediaKinds = job.outputs.map((item) => item.mediaKind);
  const kind: GenerationKind | undefined =
    mediaKinds.includes("video") ? "video" :
    mediaKinds.includes("animated") ? "gif" :
    mediaKinds.includes("audio") ? "audio" :
    mediaKinds.includes("image") ? "image" : undefined;
  if (!kind) return undefined;
  const artifacts: GenerationArtifact[] = job.outputs
    .filter((item): item is ComfyUiOutputAsset & { mediaKind: "image" | "video" | "animated" | "audio" } => item.mediaKind !== "unknown")
    .map((item, index) => ({
      id: job.promptId + "-artifact-" + index,
      kind: item.mediaKind === "animated" ? "gif" : item.mediaKind,
      label: item.filename,
      uri: item.viewPath,
    }));
  if (!artifacts.length) return undefined;
  return normalizeRecord({
    id: "comfyui-" + job.promptId,
    kind,
    state,
    prompt,
    createdAt: observedAt,
    updatedAt: observedAt,
    provider: "ComfyUI",
    workflowId: job.promptId,
    ...(job.statusMessage && state === "failed" ? { error: job.statusMessage } : {}),
    artifacts,
  });
}
