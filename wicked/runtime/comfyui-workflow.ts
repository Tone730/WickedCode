/**
 * Validation and inspection for ComfyUI API-format workflows.
 * UI-editor workflow exports are intentionally not accepted by this API adapter.
 */
export type ComfyUiNodeCatalog = Record<string, unknown>;
export type ComfyUiWorkflowOutput = {
  nodeId: string;
  classType: string;
  displayName: string;
  mediaKind: "image" | "video" | "animated" | "audio" | "unknown";
};
export type ComfyUiWorkflowReport = {
  nodeCount: number;
  classTypes: string[];
  missingNodeTypes: string[];
  outputs: ComfyUiWorkflowOutput[];
  mediaKinds: Array<"image" | "video" | "animated" | "audio">;
  canSubmit: boolean;
  warnings: string[];
};

const MAX_WORKFLOW_BYTES = 5_000_000;

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
const MAX_WORKFLOW_NODES = 10_000;
const MAX_WORKFLOW_MODEL_INPUTS = 100;
const NODE_ID = /^[a-zA-Z0-9_-]{1,64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function mediaKind(classType: string): ComfyUiWorkflowOutput["mediaKind"] {
  const name = classType.toLowerCase();
  if (/animated|gif|webp/.test(name)) return "animated";
  if (/audio|sound/.test(name)) return "audio";
  if (/video|videocombine|combinevideo/.test(name)) return "video";
  if (/image|save|preview|picture/.test(name)) return "image";
  return "unknown";
}

function isOutputNode(classType: string, metadata: unknown): boolean {
  if (isRecord(metadata) && metadata.output_node === true) return true;
  return /save|preview|videocombine|combinevideo|savevideo|saveanimatedwebp|audiosave|saveaudio|audiooutput/i.test(classType);
}

/** Parses JSON text without executing or resolving any workflow nodes. */
export function parseComfyUiWorkflow(source: string): Record<string, unknown> {
  if (typeof source !== "string" || !source.trim()) throw new Error("Workflow import must contain JSON text.");
  if (utf8ByteLength(source) > MAX_WORKFLOW_BYTES) throw new Error("Workflow import exceeds the 5 MB UTF-8 byte limit.");
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error("Workflow import must be valid JSON."); }
  if (!isRecord(parsed) || Array.isArray(parsed.nodes) || Array.isArray(parsed.links)) throw new Error("Workflow must be a ComfyUI API-format object keyed by node ID; UI-editor exports are not accepted.");
  return parsed;
}

/**
 * Checks API-format node structure against an optional /object_info catalog.
 * A report with missingNodeTypes is inspectable but not ready to submit.
 */
export function inspectComfyUiWorkflow(
  workflow: unknown,
  catalog?: ComfyUiNodeCatalog,
): ComfyUiWorkflowReport {
  if (!isRecord(workflow)) throw new Error("Workflow must be an API-format object keyed by node ID.");
  const entries = Object.entries(workflow);
  if (entries.length < 1) throw new Error("Workflow must contain at least one node.");
  if (entries.length > MAX_WORKFLOW_NODES) throw new Error("Workflow exceeds the 10000-node limit.");

  const nodeIds = new Set<string>();
  const classTypes: string[] = [];
  const nodes = new Map<string, { classType: string; inputs: Record<string, unknown> }>();
  for (const [nodeId, rawNode] of entries) {
    if (!NODE_ID.test(nodeId) || nodeId === "__proto__" || nodeId === "constructor" || nodeId === "prototype") {
      throw new Error("Workflow node IDs must be 1 to 64 safe letters, numbers, underscores, or hyphens.");
    }
    if (!isRecord(rawNode)) throw new Error("Workflow node " + nodeId + " must be an object.");
    if (typeof rawNode.class_type !== "string" || !rawNode.class_type.trim() || rawNode.class_type.length > 256) {
      throw new Error("Workflow node " + nodeId + " must define a valid class_type.");
    }
    if (rawNode.inputs !== undefined && !isRecord(rawNode.inputs)) {
      throw new Error("Workflow node " + nodeId + " inputs must be an object when provided.");
    }
    const inputs = (rawNode.inputs ?? {}) as Record<string, unknown>;
    nodeIds.add(nodeId);
    nodes.set(nodeId, { classType: rawNode.class_type, inputs });
    classTypes.push(rawNode.class_type);
  }

  const outputs: ComfyUiWorkflowOutput[] = [];
  for (const [nodeId, node] of nodes) {
    const metadata = catalog && Object.prototype.hasOwnProperty.call(catalog, node.classType)
      ? catalog[node.classType]
      : undefined;
    if (isOutputNode(node.classType, metadata)) {
      outputs.push({
        nodeId,
        classType: node.classType,
        displayName: isRecord(metadata) && typeof metadata.display_name === "string"
          ? metadata.display_name
          : node.classType,
        mediaKind: mediaKind(node.classType),
      });
    }
  }

  const missingNodeTypes = catalog
    ? [...new Set(classTypes.filter((classType) => !Object.prototype.hasOwnProperty.call(catalog, classType)))].sort()
    : [];
  const mediaKinds = [...new Set(outputs.map((output) => output.mediaKind).filter(
    (kind): kind is "image" | "video" | "animated" | "audio" => kind !== "unknown",
  ))];
  const warnings: string[] = [];
  if (!catalog) warnings.push("Node availability was not checked because no live ComfyUI node catalog was supplied.");
  if (missingNodeTypes.length) warnings.push("Some workflow node types are not present in the supplied ComfyUI catalog.");
  if (!outputs.length) warnings.push("No recognized save or preview output node was found; inspect the workflow before submission.");
  if (outputs.some((output) => output.mediaKind === "unknown")) warnings.push("At least one recognized output node has an unknown media type.");

  return {
    nodeCount: entries.length,
    classTypes: [...new Set(classTypes)].sort(),
    missingNodeTypes,
    outputs,
    mediaKinds,
    canSubmit: missingNodeTypes.length === 0,
    warnings,
  };
}

/** Returns a detached JSON copy suitable for review; it does not mutate the imported object. */
export function cloneComfyUiWorkflow(workflow: unknown): Record<string, unknown> {
  inspectComfyUiWorkflow(workflow);
  const serialized = JSON.stringify(workflow);
  if (utf8ByteLength(serialized) > MAX_WORKFLOW_BYTES) throw new Error("Workflow exceeds the 5 MB UTF-8 byte limit.");
  return JSON.parse(serialized) as Record<string, unknown>;
}

export type ComfyUiWorkflowEditableInput = {
  nodeId: string;
  classType: string;
  inputName: "text" | "width" | "height" | "steps" | "seed" | "cfg" | "denoise" | "batch_size";
  kind: "text" | "integer" | "number";
  value: string | number;
};

const EDITABLE_INPUT_RULES = {
  text: { kind: "text", maxLength: 10_000 },
  width: { kind: "integer", min: 64, max: 8192 },
  height: { kind: "integer", min: 64, max: 8192 },
  steps: { kind: "integer", min: 1, max: 150 },
  seed: { kind: "integer", min: 0, max: Number.MAX_SAFE_INTEGER },
  cfg: { kind: "number", min: 0, max: 30 },
  denoise: { kind: "number", min: 0, max: 1 },
  batch_size: { kind: "integer", min: 1, max: 64 },
} as const;

function isEditableValue(inputName: keyof typeof EDITABLE_INPUT_RULES, value: unknown): value is string | number {
  const rule = EDITABLE_INPUT_RULES[inputName];
  if (rule.kind === "text") return typeof value === "string" && value.length <= rule.maxLength;
  if (typeof value !== "number" || !Number.isFinite(value) || value < rule.min || value > rule.max) return false;
  return rule.kind !== "integer" || Number.isInteger(value);
}

/** Lists only existing, primitive prompt and generation settings from a conservative allowlist. */
export function listComfyUiWorkflowEditableInputs(workflow: unknown): ComfyUiWorkflowEditableInput[] {
  if (!isRecord(workflow)) return [];
  const fields: ComfyUiWorkflowEditableInput[] = [];
  for (const [nodeId, rawNode] of Object.entries(workflow)) {
    if (!isRecord(rawNode) || !isRecord(rawNode.inputs) || typeof rawNode.class_type !== "string") continue;
    for (const [inputName, value] of Object.entries(rawNode.inputs)) {
      if (!Object.prototype.hasOwnProperty.call(EDITABLE_INPUT_RULES, inputName)) continue;
      const key = inputName as keyof typeof EDITABLE_INPUT_RULES;
      if (!isEditableValue(key, value)) continue;
      fields.push({
        nodeId,
        classType: rawNode.class_type,
        inputName: key,
        kind: EDITABLE_INPUT_RULES[key].kind,
        value,
      });
    }
  }
  return fields.slice(0, 500);
}

/** Updates one existing allowlisted scalar input on a detached copy; links and unknown fields cannot be edited. */
export function updateComfyUiWorkflowInput(
  workflow: unknown,
  nodeId: string,
  inputName: string,
  value: unknown,
): Record<string, unknown> {
  const copy = cloneComfyUiWorkflow(workflow);
  if (!Object.prototype.hasOwnProperty.call(EDITABLE_INPUT_RULES, inputName)) {
    throw new Error("This workflow input is not editable in the safe editor.");
  }
  const node = copy[nodeId];
  if (!isRecord(node) || !isRecord(node.inputs) || !Object.prototype.hasOwnProperty.call(node.inputs, inputName)) {
    throw new Error("The selected workflow node or input does not exist.");
  }
  const key = inputName as keyof typeof EDITABLE_INPUT_RULES;
  if (!isEditableValue(key, value)) {
    throw new Error("The edited workflow value is outside the supported type or range.");
  }
  node.inputs[inputName] = value;
  return copy;
}


export type ComfyUiWorkflowModelInput = {
  nodeId: string;
  classType: string;
  inputName: string;
  kind: import("./comfyui-models").ComfyUiModelKind;
  value: string;
  choices: string[];
  currentChoiceAvailable: boolean;
};

/**
 * Lists workflow model inputs only when the current live catalog advertises
 * the exact node type/input pair. The current value is never treated as a path.
 */
export function listComfyUiWorkflowModelInputs(
  workflow: unknown,
  selectors: readonly import("./comfyui-models").ComfyUiModelSelector[],
): ComfyUiWorkflowModelInput[] {
  if (!isRecord(workflow) || !Array.isArray(selectors)) return [];
  const byKey = new Map<string, import("./comfyui-models").ComfyUiModelSelector>();
  for (const selector of selectors) {
    if (!selector || typeof selector.nodeType !== "string" || typeof selector.inputName !== "string" ||
      !Array.isArray(selector.choices)) continue;
    byKey.set(selector.nodeType + "\\u0000" + selector.inputName, selector);
  }
  const fields: ComfyUiWorkflowModelInput[] = [];
  for (const [nodeId, rawNode] of Object.entries(workflow)) {
    if (!isRecord(rawNode) || !isRecord(rawNode.inputs) || typeof rawNode.class_type !== "string") continue;
    for (const [inputName, value] of Object.entries(rawNode.inputs)) {
      if (typeof value !== "string") continue;
      const selector = byKey.get(rawNode.class_type + "\\u0000" + inputName);
      if (!selector) continue;
      const choices = [...new Set(selector.choices.filter((choice): choice is string =>
        typeof choice === "string" && choice.length > 0 && choice.length <= 512
      ))].slice(0, 500);
      if (!choices.length) continue;
      fields.push({
        nodeId,
        classType: rawNode.class_type,
        inputName,
        kind: selector.kind,
        value,
        choices,
        currentChoiceAvailable: choices.includes(value),
      });
    }
  }
  return fields.slice(0, MAX_WORKFLOW_MODEL_INPUTS);
}

/**
 * Calculates resource estimates only from explicit per-model metadata.
 * File size or model name alone is never treated as a VRAM requirement.
 */
export function inspectComfyUiWorkflowResources(
  selectedModels: readonly string[],
  hardware?: { systemMemoryGiB?: number; gpu?: { memoryGiB?: number } },
  metadata: readonly ComfyUiModelResourceMetadata[] = [],
): ComfyUiWorkflowResourceEstimate {
  const requirements = new Map<string, ComfyUiModelResourceMetadata>();
  for (const item of metadata) {
    if (!item || typeof item.model !== "string" || !item.model.trim()) continue;
    const vramValid = item.estimatedVramGiB === undefined ||
      (Number.isFinite(item.estimatedVramGiB) && item.estimatedVramGiB >= 0);
    const ramValid = item.estimatedRamGiB === undefined ||
      (Number.isFinite(item.estimatedRamGiB) && item.estimatedRamGiB >= 0);
    if (!vramValid || !ramValid ||
        (item.estimatedVramGiB === undefined && item.estimatedRamGiB === undefined)) continue;
    requirements.set(item.model, item);
  }
  const models = [...new Set(selectedModels.filter((model) => typeof model === "string" && model.trim()))];
  const unknownModels: string[] = [];
  let estimatedVramGiB = 0;
  let estimatedRamGiB = 0;
  let hasVramEstimate = false;
  let hasRamEstimate = false;
  for (const model of models) {
    const item = requirements.get(model);
    if (!item) { unknownModels.push(model); continue; }
    if (item.estimatedVramGiB !== undefined) { estimatedVramGiB += item.estimatedVramGiB; hasVramEstimate = true; }
    if (item.estimatedRamGiB !== undefined) { estimatedRamGiB += item.estimatedRamGiB; hasRamEstimate = true; }
  }
  const vram = hardware?.gpu?.memoryGiB;
  const ram = hardware?.systemMemoryGiB;
  const availableVramBudgetGiB = typeof vram === "number" && Number.isFinite(vram) && vram > 0
    ? Math.max(0, Math.min(vram - 2, vram * 0.75)) : undefined;
  const availableRamBudgetGiB = typeof ram === "number" && Number.isFinite(ram) && ram > 0
    ? Math.max(0, (ram - 5) * 0.7) : undefined;
  const allKnown = models.length > 0 && unknownModels.length === 0;
  const status: ComfyUiWorkflowResourceEstimate["status"] = !models.length || !hasVramEstimate && !hasRamEstimate
    ? "unknown" : allKnown && (hasVramEstimate || hasRamEstimate) ? "estimated" : "partial";
  const checks: boolean[] = [];
  if (hasVramEstimate && availableVramBudgetGiB !== undefined) checks.push(estimatedVramGiB <= availableVramBudgetGiB);
  if (hasRamEstimate && availableRamBudgetGiB !== undefined) checks.push(estimatedRamGiB <= availableRamBudgetGiB);
  const fit: ComfyUiWorkflowResourceEstimate["fit"] = checks.length === 0 || unknownModels.length > 0
    ? "unknown" : checks.every(Boolean) ? "within-budget" : "over-budget";
  const warnings = [
    "Estimates are advisory and depend on supplied per-model metadata; they do not guarantee generation will fit.",
  ];
  if (unknownModels.length) warnings.push("Some selected models have no explicit resource metadata; capacity cannot be fully assessed.");
  if (!hardware?.gpu?.memoryGiB) warnings.push("GPU memory capacity is unknown; no VRAM budget comparison was made.");
  if (!hardware?.systemMemoryGiB) warnings.push("System memory capacity is unknown; no RAM budget comparison was made.");
  if (models.length && !hasVramEstimate && !hasRamEstimate) warnings.push("No trustworthy per-model VRAM or RAM estimates were supplied.");
  return {
    status, fit, selectedModelCount: models.length, knownModelCount: models.length - unknownModels.length,
    ...(hasVramEstimate ? { estimatedVramGiB: Number(estimatedVramGiB.toFixed(2)) } : {}),
    ...(hasRamEstimate ? { estimatedRamGiB: Number(estimatedRamGiB.toFixed(2)) } : {}),
    ...(availableVramBudgetGiB !== undefined ? { availableVramBudgetGiB: Number(availableVramBudgetGiB.toFixed(2)) } : {}),
    ...(availableRamBudgetGiB !== undefined ? { availableRamBudgetGiB: Number(availableRamBudgetGiB.toFixed(2)) } : {}),
    unknownModels, warnings: [...new Set(warnings)],
  };
}

export type ComfyUiWorkflowModelDiagnostic = {
  nodeId: string;
  classType: string;
  inputName: string;
  requestedModel: string;
  status: "available" | "missing";
  choices: string[];
};

export type ComfyUiWorkflowModelReport = {
  checkedCount: number;
  availableCount: number;
  missingCount: number;
  diagnostics: ComfyUiWorkflowModelDiagnostic[];
  warnings: string[];
};

export type ComfyUiWorkflowReadinessReport = {
  catalogStatus: "available" | "unavailable" | "error";
  nodeCount: number;
  outputCount: number;
  missingNodeTypes: string[];
  checkedModelCount: number;
  staleModelCount: number;
  invalidLinks: ComfyUiWorkflowLinkIssue[];
  invalidInputs: ComfyUiWorkflowInputIssue[];
  blockers: string[];
  warnings: string[];
  readyToSubmit: boolean;
};

export type ComfyUiWorkflowLinkIssue = {
  nodeId: string;
  inputName: string;
  reason: "malformed-link" | "missing-node" | "invalid-output-index";
  targetNodeId?: string;
  outputIndex?: number;
};

export type ComfyUiWorkflowInputIssue = {
  nodeId: string;
  classType: string;
  inputName: string;
  reason: "missing-required-input" | "invalid-input-type" | "invalid-choice" | "out-of-range";
};

export type ComfyUiWorkflowResourceEstimate = {
  status: "unknown" | "partial" | "estimated";
  fit: "unknown" | "within-budget" | "over-budget";
  selectedModelCount: number;
  knownModelCount: number;
  estimatedVramGiB?: number;
  estimatedRamGiB?: number;
  availableVramBudgetGiB?: number;
  availableRamBudgetGiB?: number;
  unknownModels: string[];
  warnings: string[];
};

export type ComfyUiModelResourceMetadata = {
  model: string;
  estimatedVramGiB?: number;
  estimatedRamGiB?: number;
  source: "user" | "runtime";
};

function inspectWorkflowInputs(
  nodes: Map<string, { classType: string; inputs: Record<string, unknown> }>,
  catalog?: ComfyUiNodeCatalog,
): ComfyUiWorkflowInputIssue[] {
  if (!catalog) return [];
  const issues: ComfyUiWorkflowInputIssue[] = [];
  for (const [nodeId, node] of nodes) {
    const metadata = catalog[node.classType];
    if (!isRecord(metadata) || !isRecord(metadata.input)) continue;
    for (const sectionName of ["required", "optional"]) {
      const section = metadata.input[sectionName];
      if (!isRecord(section)) continue;
      for (const [inputName, definition] of Object.entries(section)) {
        const present = Object.prototype.hasOwnProperty.call(node.inputs, inputName);
        if (!present) {
          if (sectionName === "required") issues.push({ nodeId, classType: node.classType, inputName, reason: "missing-required-input" });
          continue;
        }
        if (!Array.isArray(definition) || typeof definition[0] !== "string") continue;
        const kind = definition[0].toUpperCase();
        const options = isRecord(definition[1]) ? definition[1] : {};
        const value = node.inputs[inputName];
        // ComfyUI connection tuples are checked separately against the node graph.
        if (Array.isArray(value) && value.length === 2 && typeof value[0] === "string") continue;
        if (kind === "INT" || kind === "FLOAT") {
          if (typeof value !== "number" || !Number.isFinite(value) || (kind === "INT" && !Number.isInteger(value))) {
            issues.push({ nodeId, classType: node.classType, inputName, reason: "invalid-input-type" });
            continue;
          }
          if ((typeof options.min === "number" && value < options.min) ||
              (typeof options.max === "number" && value > options.max)) {
            issues.push({ nodeId, classType: node.classType, inputName, reason: "out-of-range" });
          }
        } else if (kind === "STRING" && typeof value !== "string") {
          issues.push({ nodeId, classType: node.classType, inputName, reason: "invalid-input-type" });
        } else if ((kind === "BOOLEAN" || kind === "BOOL") && typeof value !== "boolean") {
          issues.push({ nodeId, classType: node.classType, inputName, reason: "invalid-input-type" });
        } else if (kind === "COMBO" && Array.isArray(options.choices) &&
          !options.choices.some((choice) => choice === value)) {
          issues.push({ nodeId, classType: node.classType, inputName, reason: "invalid-choice" });
        }
        if (issues.length >= 500) return issues;
      }
    }
  }
  return issues;
}

function inspectWorkflowLinks(
  nodes: Map<string, { classType: string; inputs: Record<string, unknown> }>,
  catalog?: ComfyUiNodeCatalog,
): ComfyUiWorkflowLinkIssue[] {
  const issues: ComfyUiWorkflowLinkIssue[] = [];
  for (const [nodeId, node] of nodes) {
    for (const [inputName, value] of Object.entries(node.inputs)) {
      if (!Array.isArray(value)) continue;
      if (value.length !== 2 || typeof value[0] !== "string" ||
        !Number.isInteger(value[1]) || (value[1] as number) < 0) {
        if (value.length === 2 && typeof value[0] === "string" &&
            (nodes.has(value[0]) || typeof value[1] === "number")) {
          issues.push({ nodeId, inputName, reason: "malformed-link" });
        }
        continue;
      }
      const targetNodeId = value[0];
      const outputIndex = value[1] as number;
      const target = nodes.get(targetNodeId);
      if (!target) {
        issues.push({ nodeId, inputName, reason: "missing-node", targetNodeId, outputIndex });
        continue;
      }
      const metadata = catalog && catalog[target.classType];
      if (isRecord(metadata) && Array.isArray(metadata.output) && outputIndex >= metadata.output.length) {
        issues.push({ nodeId, inputName, reason: "invalid-output-index", targetNodeId, outputIndex });
      }
    }
  }
  return issues.slice(0, 500);
}

/**
 * Combines structural, node-catalog, and model-selector checks into a
 * conservative preflight. Missing catalog data is unknown, never a pass;
 * catalogError distinguishes a failed request from a successful catalog
 * that simply does not advertise a workflow class. Neither condition proves
 * that a model file is absent from disk.
 */
export function inspectComfyUiWorkflowReadiness(
  workflow: unknown,
  catalog: ComfyUiNodeCatalog | undefined,
  selectors: readonly import("./comfyui-models").ComfyUiModelSelector[] | undefined,
  catalogError = false,
): ComfyUiWorkflowReadinessReport {
  const structure = inspectComfyUiWorkflow(workflow, catalog);
  const models = inspectComfyUiWorkflowModels(workflow, selectors);
  const nodes = new Map<string, { classType: string; inputs: Record<string, unknown> }>();
  if (isRecord(workflow)) {
    for (const [nodeId, rawNode] of Object.entries(workflow)) {
      if (isRecord(rawNode) && typeof rawNode.class_type === "string") {
        nodes.set(nodeId, { classType: rawNode.class_type, inputs: isRecord(rawNode.inputs) ? rawNode.inputs : {} });
      }
    }
  }
  const invalidLinks = inspectWorkflowLinks(nodes, catalog);
  const invalidInputs = inspectWorkflowInputs(nodes, catalog);
  const blockers: string[] = [];
  const warnings = [...structure.warnings, ...models.warnings];
  if (!catalog) blockers.push(catalogError
    ? "The ComfyUI node catalog request failed. Node availability is unknown, not missing. Confirm ComfyUI is running, check its /object_info endpoint, then refresh the catalog."
    : "A current ComfyUI node catalog is required before submission.");
  if (structure.missingNodeTypes.length) blockers.push(
    "Node classes not advertised by the current catalog: " + structure.missingNodeTypes.join(", ") +
    ". They may belong to a missing, disabled, renamed, or version-incompatible custom-node extension. Check the exact class name, install or enable the matching extension, restart ComfyUI, and inspect again."
  );
  if (models.missingCount) blockers.push(models.missingCount + " model selection(s) are not advertised by the current catalog.");
  if (invalidLinks.length) blockers.push(invalidLinks.length + " workflow link(s) are malformed or reference missing nodes/outputs.");
  if (invalidInputs.length) blockers.push(invalidInputs.length + " workflow input(s) are missing required values or do not match the supplied node schema.");
  if (selectors && models.checkedCount === 0) warnings.push("No model selectors were matched; this does not prove the workflow has no model dependencies.");
  if (!structure.outputs.length) warnings.push("No recognized output node was found; confirm the workflow produces the intended artifact.");
  return {
    catalogStatus: catalog ? "available" : catalogError ? "error" : "unavailable",
    nodeCount: structure.nodeCount,
    outputCount: structure.outputs.length,
    missingNodeTypes: structure.missingNodeTypes,
    checkedModelCount: models.checkedCount,
    staleModelCount: models.missingCount,
    invalidLinks,
    invalidInputs,
    blockers,
    warnings: [...new Set(warnings)],
    readyToSubmit: blockers.length === 0,
  };
}

/**
 * Compares workflow model selections with the current /object_info-derived
 * catalog. "Missing" means the current value is not among choices advertised
 * for that exact node/input; it does not claim the file is absent on disk.
 */
export function inspectComfyUiWorkflowModels(
  workflow: unknown,
  selectors: readonly import("./comfyui-models").ComfyUiModelSelector[] | undefined,
): ComfyUiWorkflowModelReport {
  if (!selectors) {
    return {
      checkedCount: 0, availableCount: 0, missingCount: 0, diagnostics: [],
      warnings: ["Model availability is unknown because no current ComfyUI model catalog was supplied."],
    };
  }
  const fields = listComfyUiWorkflowModelInputs(workflow, selectors);
  const diagnostics = fields.map((field): ComfyUiWorkflowModelDiagnostic => ({
    nodeId: field.nodeId,
    classType: field.classType,
    inputName: field.inputName,
    requestedModel: field.value,
    status: field.currentChoiceAvailable ? "available" : "missing",
    choices: field.choices,
  }));
  const missingCount = diagnostics.filter((item) => item.status === "missing").length;
  const warnings: string[] = [];
  if (missingCount) warnings.push("One or more selected models are not advertised for their exact workflow node inputs; verify availability or choose a listed replacement.");
  if (!diagnostics.length) warnings.push("No model selectors could be matched to the supplied workflow and catalog; model availability is unknown.");
  return {
    checkedCount: diagnostics.length,
    availableCount: diagnostics.length - missingCount,
    missingCount,
    diagnostics,
    warnings,
  };
}

/**
 * Updates a model selector on a detached workflow copy only when the selected
 * value is an exact choice advertised for that node/input by the supplied
 * current catalog. Callers must refresh the catalog before offering choices.
 */
export function updateComfyUiWorkflowModelInput(
  workflow: unknown,
  nodeId: string,
  inputName: string,
  value: string,
  selectors: readonly import("./comfyui-models").ComfyUiModelSelector[],
): Record<string, unknown> {
  if (typeof value !== "string" || !value || value.length > 512) {
    throw new Error("The selected model must be a non-empty catalog choice.");
  }
  const copy = cloneComfyUiWorkflow(workflow);
  const node = copy[nodeId];
  if (!isRecord(node) || typeof node.class_type !== "string" || !isRecord(node.inputs) ||
    typeof node.inputs[inputName] !== "string") {
    throw new Error("The selected workflow model input does not exist or is not a string selector.");
  }
  const selector = selectors.find((candidate) =>
    candidate.nodeType === node.class_type && candidate.inputName === inputName
  );
  if (!selector || !Array.isArray(selector.choices) || !selector.choices.includes(value)) {
    throw new Error("The selected model is not an advertised choice for this workflow node input.");
  }
  node.inputs[inputName] = value;
  return copy;
}
