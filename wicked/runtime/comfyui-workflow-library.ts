/**
 * Portable, bounded ComfyUI workflow preset bundles.
 * Bundles contain workflow configuration only, never model weights or generated artifacts.
 */
import { inspectComfyUiWorkflow, parseComfyUiWorkflow } from "./comfyui-workflow";

export type ComfyUiWorkflowPreset = {
  id: string;
  name: string;
  source: string;
  updatedAt: number;
};
export type ComfyUiWorkflowBundle = {
  format: "wicked-code-comfyui-workflows";
  version: 1;
  workflows: ComfyUiWorkflowPreset[];
};

const MAX_PRESETS = 50;
const MAX_SOURCE_CHARS = 5_000_000;
const MAX_BUNDLE_CHARS = 20_000_000;
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,96}$/;

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function validatePreset(value: unknown): ComfyUiWorkflowPreset {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Each workflow preset must be an object.");
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || !ID_PATTERN.test(item.id)) throw new Error("Workflow preset IDs must contain 1 to 96 safe characters.");
  if (typeof item.name !== "string" || !item.name.trim() || item.name.length > 120) throw new Error("Workflow preset names must contain 1 to 120 characters.");
  if (typeof item.source !== "string" || !item.source.trim() || utf8ByteLength(item.source) > MAX_SOURCE_CHARS) throw new Error("Each workflow source must contain valid JSON and be at most 5 MB.");
  if (typeof item.updatedAt !== "number" || !Number.isSafeInteger(item.updatedAt) || item.updatedAt < 0) throw new Error("Workflow preset timestamps must be non-negative safe integers.");
  const workflow = parseComfyUiWorkflow(item.source);
  inspectComfyUiWorkflow(workflow);
  return { id: item.id, name: item.name.trim(), source: item.source, updatedAt: item.updatedAt };
}

function validateCollection(values: unknown[]): ComfyUiWorkflowPreset[] {
  if (values.length > MAX_PRESETS) throw new Error("Workflow bundle exceeds the 50-preset limit.");
  const ids = new Set<string>();
  const presets = values.map(validatePreset);
  let total = 0;
  for (const preset of presets) {
    if (ids.has(preset.id)) throw new Error("Workflow bundle contains duplicate preset IDs.");
    ids.add(preset.id);
    total += preset.source.length;
    if (total > MAX_BUNDLE_CHARS) throw new Error("Workflow bundle exceeds the 20 MB aggregate source limit.");
  }
  return presets;
}

/** Serializes validated presets into a versioned portable JSON bundle. */
export function exportComfyUiWorkflowBundle(values: readonly ComfyUiWorkflowPreset[]): string {
  const workflows = validateCollection([...values]);
  const bundle: ComfyUiWorkflowBundle = { format: "wicked-code-comfyui-workflows", version: 1, workflows };
  const source = JSON.stringify(bundle, null, 2);
  if (utf8ByteLength(source) > MAX_BUNDLE_CHARS) throw new Error("Workflow bundle exceeds the 20 MB size limit.");
  return source;
}

/** Validates an imported bundle before callers merge it into persistent settings. */
export function importComfyUiWorkflowBundle(source: string): ComfyUiWorkflowPreset[] {
  if (typeof source !== "string" || !source.trim()) throw new Error("Paste a Wicked Code workflow bundle first.");
  if (utf8ByteLength(source) > MAX_BUNDLE_CHARS) throw new Error("Workflow bundle exceeds the 20 MB size limit.");
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error("Workflow bundle must be valid JSON."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Workflow bundle must be an object.");
  const bundle = parsed as Record<string, unknown>;
  if (bundle.format !== "wicked-code-comfyui-workflows" || bundle.version !== 1 || !Array.isArray(bundle.workflows)) {
    throw new Error("Unsupported workflow bundle format or version.");
  }
  return validateCollection(bundle.workflows);
}

/** Merges imported presets without overwriting local entries; colliding IDs are skipped. */
export function mergeComfyUiWorkflowPresets(
  existing: readonly ComfyUiWorkflowPreset[],
  incoming: readonly ComfyUiWorkflowPreset[],
): { workflows: ComfyUiWorkflowPreset[]; imported: number; skipped: number } {
  const current = validateCollection([...existing]);
  const additions = validateCollection([...incoming]);
  const ids = new Set(current.map((item) => item.id));
  const merged = [...current];
  let skipped = 0;
  for (const item of additions) {
    if (ids.has(item.id)) { skipped++; continue; }
    if (merged.length >= MAX_PRESETS) throw new Error("Import would exceed the 50-preset library limit. Delete local presets first.");
    ids.add(item.id);
    merged.push({ ...item });
  }
  validateCollection(merged);
  return { workflows: merged, imported: merged.length - current.length, skipped };
}
