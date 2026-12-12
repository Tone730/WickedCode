/**
 * Validation and inspection for ComfyUI API-format workflows.
 * UI-editor workflow exports are intentionally not accepted by this API adapter.
 */
export type ComfyUiNodeCatalog = Record<string, unknown>;
export type ComfyUiWorkflowOutput = {
  nodeId: string;
  classType: string;
  displayName: string;
  mediaKind: "image" | "video" | "animated" | "unknown";
};
export type ComfyUiWorkflowReport = {
  nodeCount: number;
  classTypes: string[];
  missingNodeTypes: string[];
  outputs: ComfyUiWorkflowOutput[];
  mediaKinds: Array<"image" | "video" | "animated">;
  canSubmit: boolean;
  warnings: string[];
};

const MAX_WORKFLOW_CHARS = 5_000_000;
const MAX_WORKFLOW_NODES = 10_000;
const NODE_ID = /^[a-zA-Z0-9_-]{1,64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function mediaKind(classType: string): ComfyUiWorkflowOutput["mediaKind"] {
  const name = classType.toLowerCase();
  if (/animated|gif|webp|video|videocombine|combinevideo/.test(name)) return "animated";
  if (/image|save|preview|picture/.test(name)) return "image";
  if (/video|videocombine|combinevideo/.test(name)) return "video";
  return "unknown";
}

function isOutputNode(classType: string, metadata: unknown): boolean {
  if (isRecord(metadata) && metadata.output_node === true) return true;
  return /save|preview|videocombine|combinevideo|savevideo|saveanimatedwebp/i.test(classType);
}

/** Parses JSON text without executing or resolving any workflow nodes. */
export function parseComfyUiWorkflow(source: string): Record<string, unknown> {
  if (typeof source !== "string" || !source.trim()) throw new Error("Workflow import must contain JSON text.");
  if (source.length > MAX_WORKFLOW_CHARS) throw new Error("Workflow import exceeds the 5 MB character limit.");
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error("Workflow import must be valid JSON."); }
  if (!isRecord(parsed)) throw new Error("Workflow must be a ComfyUI API-format object keyed by node ID; UI-editor exports are not accepted.");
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

  const referencedNodes = new Set<string>();
  for (const node of nodes.values()) {
    for (const value of Object.values(node.inputs)) {
      if (Array.isArray(value) && value.length === 2 && typeof value[0] === "string" &&
          nodeIds.has(value[0]) && Number.isInteger(value[1]) && (value[1] as number) >= 0) {
        referencedNodes.add(value[0]);
      }
    }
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
    (kind): kind is "image" | "video" | "animated" => kind !== "unknown",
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
  const report = inspectComfyUiWorkflow(workflow);
  void report;
  const serialized = JSON.stringify(workflow);
  if (serialized.length > MAX_WORKFLOW_CHARS) throw new Error("Workflow exceeds the 5 MB character limit.");
  return JSON.parse(serialized) as Record<string, unknown>;
}
