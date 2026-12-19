import {
  inspectComfyUiWorkflow,
  listComfyUiWorkflowModelInputs,
  type ComfyUiNodeCatalog,
} from "./comfyui-workflow";
import type { ComfyUiModelSelector } from "./comfyui-models";

export type ComfyUiPortabilityStatus = "compatible" | "needs-attention" | "unknown";
export type ComfyUiPortabilityNode = {
  classType: string;
  status: "advertised" | "unadvertised" | "unknown";
};
export type ComfyUiPortabilityModel = {
  nodeId: string;
  classType: string;
  inputName: string;
  requestedValue: string;
  status: "advertised" | "unadvertised" | "unknown";
};
export type ComfyUiWorkflowPortabilityReport = {
  format: "wicked-code-comfyui-portability-report";
  version: 1;
  status: ComfyUiPortabilityStatus;
  catalogStatus: "available" | "unavailable" | "error";
  nodeCount: number;
  unadvertisedNodeCount: number;
  unadvertisedModelCount: number;
  nodes: ComfyUiPortabilityNode[];
  models: ComfyUiPortabilityModel[];
  checklist: string[];
  warnings: string[];
};

const MAX_REPORT_ITEMS = 500;

/**
 * Compares the portable requirements of an API-format workflow with a target
 * ComfyUI catalog. Catalog absence/failure is represented as unknown; model
 * values are labels, never interpreted as filesystem paths.
 */
export function createComfyUiWorkflowPortabilityReport(
  workflow: unknown,
  catalog?: ComfyUiNodeCatalog,
  selectors?: readonly ComfyUiModelSelector[],
  catalogError = false,
): ComfyUiWorkflowPortabilityReport {
  const structure = inspectComfyUiWorkflow(workflow);
  const catalogStatus = catalogError ? "error" : catalog ? "available" : "unavailable";
  const allNodeStatuses: ComfyUiPortabilityNode[] = structure.classTypes.map((classType) => ({
    classType,
    status: !catalog ? "unknown" :
      Object.prototype.hasOwnProperty.call(catalog, classType) ? "advertised" : "unadvertised",
  }));
  const nodes = allNodeStatuses.slice(0, MAX_REPORT_ITEMS);

  const modelInputs = selectors
    ? listComfyUiWorkflowModelInputs(workflow, selectors)
    : [];
  const models: ComfyUiPortabilityModel[] = modelInputs.map((item) => ({
    nodeId: item.nodeId,
    classType: item.classType,
    inputName: item.inputName,
    requestedValue: item.value,
    status: !catalog || !selectors ? "unknown" :
      item.currentChoiceAvailable ? "advertised" : "unadvertised",
  }));

  const warnings: string[] = [];
  const checklist: string[] = [];
  if (catalogStatus === "error") {
    warnings.push("The target ComfyUI catalog request failed; node and model availability are unknown, not missing.");
    checklist.push("Restore access to the target ComfyUI server and retry its /object_info catalog request.");
  } else if (catalogStatus === "unavailable") {
    warnings.push("No target ComfyUI catalog was supplied; compatibility cannot be confirmed.");
    checklist.push("Connect to the target ComfyUI server and inspect its /object_info catalog.");
  }

  const unadvertisedNodes = allNodeStatuses.filter((item) => item.status === "unadvertised");
  if (unadvertisedNodes.length) {
    warnings.push("Some required node classes are not advertised by the target catalog; this does not prove an extension is absent.");
    checklist.push("Review unadvertised node classes: " + unadvertisedNodes.slice(0, 100).map((item) => item.classType).join(", ") + (unadvertisedNodes.length > 100 ? " (and " + (unadvertisedNodes.length - 100) + " more)" : "") + ".");
    checklist.push("Check whether the corresponding custom-node extensions are installed, enabled, and compatible; restart ComfyUI after approved changes.");
  }
  const unadvertisedModels = models.filter((item) => item.status === "unadvertised");
  if (unadvertisedModels.length) {
    warnings.push("Some workflow model selections are not advertised by matching target selectors; this does not prove files are absent on disk.");
    checklist.push("Review model selections for the listed node/input pairs and choose an advertised equivalent where appropriate.");
  }
  if (!selectors && catalogStatus === "available") {
    warnings.push("Model selectors were not supplied, so model compatibility was not checked.");
    checklist.push("Load target model selectors before treating model compatibility as verified.");
  }
  if (allNodeStatuses.length > MAX_REPORT_ITEMS || modelInputs.length > MAX_REPORT_ITEMS) {
    warnings.push("The report was capped to protect the UI from unusually large requirement lists.");
  }
  if (!checklist.length) checklist.push("No catalog mismatches were detected in the checks that were available; verify model files and runtime dependencies on the target machine.");
  const status: ComfyUiPortabilityStatus =
    catalogStatus !== "available" ? "unknown" :
    unadvertisedNodes.length || unadvertisedModels.length ? "needs-attention" : "compatible";

  return {
    format: "wicked-code-comfyui-portability-report",
    version: 1,
    status,
    catalogStatus,
    nodeCount: structure.nodeCount,
    unadvertisedNodeCount: unadvertisedNodes.length,
    unadvertisedModelCount: unadvertisedModels.length,
    nodes,
    models,
    checklist,
    warnings,
  };
}

/** Stable, bounded JSON export suitable for a handoff or review artifact. */
export function exportComfyUiWorkflowPortabilityReport(
  report: ComfyUiWorkflowPortabilityReport,
): string {
  if (!report || report.format !== "wicked-code-comfyui-portability-report" || report.version !== 1 ||
      typeof report.unadvertisedNodeCount !== "number" || typeof report.unadvertisedModelCount !== "number" ||
      !Array.isArray(report.nodes) || !Array.isArray(report.models) ||
      !Array.isArray(report.checklist) || !Array.isArray(report.warnings)) {
    throw new Error("Invalid ComfyUI portability report.");
  }
  const serialized = JSON.stringify(report, null, 2);
  if (new TextEncoder().encode(serialized).byteLength > 1_000_000) {
    throw new Error("ComfyUI portability report exceeds the 1 MB export limit.");
  }
  return serialized;
}
