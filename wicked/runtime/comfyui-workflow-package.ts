/**
 * Self-contained, versioned ComfyUI workflow handoff packages.
 * Includes API workflow JSON, deduplicated requirements, and a portability snapshot.
 * Import validates data only; it never submits workflows, installs extensions, or overwrites settings.
 */
import { inspectComfyUiWorkflow, parseComfyUiWorkflow } from "./comfyui-workflow";
import {
  createComfyUiWorkflowPortabilityReport,
  exportComfyUiWorkflowPortabilityReport,
  type ComfyUiWorkflowPortabilityReport,
} from "./comfyui-portability";

export type ComfyUiWorkflowPackage = {
  format: "wicked-code-comfyui-workflow-package";
  version: 1;
  createdAt: number;
  workflow: { source: string; nodeCount: number };
  requirements: {
    nodeClasses: string[];
    modelSelections: Array<{ nodeId: string; classType: string; inputName: string; value: string }>;
  };
  portability: ComfyUiWorkflowPortabilityReport;
};

const MAX_PACKAGE_BYTES = 12_000_000;
const MAX_WORKFLOW_BYTES = 5_000_000;
const MAX_REQUIREMENTS = 10_000;

function bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function validateReport(value: unknown): ComfyUiWorkflowPortabilityReport {
  if (!record(value) ||
      value.format !== "wicked-code-comfyui-portability-report" || value.version !== 1 ||
      !["compatible", "needs-attention", "unknown"].includes(String(value.status)) ||
      !["available", "unavailable", "error"].includes(String(value.catalogStatus)) ||
      !Number.isSafeInteger(value.nodeCount) || (value.nodeCount as number) < 1 ||
      !Number.isSafeInteger(value.unadvertisedNodeCount) || (value.unadvertisedNodeCount as number) < 0 ||
      !Number.isSafeInteger(value.unadvertisedModelCount) || (value.unadvertisedModelCount as number) < 0 ||
      !Array.isArray(value.nodes) || !Array.isArray(value.models) ||
      !Array.isArray(value.checklist) || !value.checklist.every((item) => typeof item === "string" && item.length <= 2000) ||
      !Array.isArray(value.warnings) || !value.warnings.every((item) => typeof item === "string" && item.length <= 2000)) {
    throw new Error("Workflow package contains an invalid portability report.");
  }
  if (!value.nodes.every((item) => record(item) &&
      typeof item.classType === "string" && ["advertised", "unadvertised", "unknown"].includes(String(item.status))) ||
      !value.models.every((item) => record(item) &&
        typeof item.nodeId === "string" && typeof item.classType === "string" &&
        typeof item.inputName === "string" && typeof item.requestedValue === "string" &&
        ["advertised", "unadvertised", "unknown"].includes(String(item.status)))) {
    throw new Error("Workflow package contains invalid node or model requirement details.");
  }
  exportComfyUiWorkflowPortabilityReport(value as unknown as ComfyUiWorkflowPortabilityReport);
  return value as unknown as ComfyUiWorkflowPortabilityReport;
}

function buildPackage(workflowSource: string, portability: ComfyUiWorkflowPortabilityReport, createdAt: number): ComfyUiWorkflowPackage {
  if (typeof workflowSource !== "string" || !workflowSource.trim() || bytes(workflowSource) > MAX_WORKFLOW_BYTES) {
    throw new Error("Workflow package source must be valid JSON and at most 5 MB.");
  }
  const workflow = parseComfyUiWorkflow(workflowSource);
  const inspection = inspectComfyUiWorkflow(workflow);
  const report = validateReport(portability);
  const nodeClasses = inspection.classTypes;
  const modelSelections = report.models.map((item) => ({
    nodeId: item.nodeId,
    classType: item.classType,
    inputName: item.inputName,
    value: item.requestedValue,
  }));
  const expectedVisibleNodes = nodeClasses.slice(0, 500);
  if (report.nodeCount !== inspection.nodeCount ||
      report.nodes.length !== expectedVisibleNodes.length ||
      report.nodes.some((item, index) => item.classType !== expectedVisibleNodes[index])) {
    throw new Error("Workflow package portability report does not match its workflow.");
  }
  for (const model of report.models) {
    const node = (workflow as Record<string, unknown>)[model.nodeId];
    if (!record(node) || node.class_type !== model.classType || !record(node.inputs) ||
        node.inputs[model.inputName] !== model.requestedValue) {
      throw new Error("Workflow package model requirements do not match the embedded workflow.");
    }
  }
  if (!Number.isSafeInteger(createdAt) || createdAt < 0) throw new Error("Workflow package timestamp must be a non-negative safe integer.");
  if (nodeClasses.length > MAX_REQUIREMENTS || modelSelections.length > MAX_REQUIREMENTS) {
    throw new Error("Workflow package exceeds the requirement count limit.");
  }
  return {
    format: "wicked-code-comfyui-workflow-package",
    version: 1,
    createdAt,
    workflow: { source: workflowSource, nodeCount: inspection.nodeCount },
    requirements: { nodeClasses, modelSelections },
    portability: report,
  };
}

/** Creates a package from an API-format workflow and its current target report. */
export function exportComfyUiWorkflowPackage(
  workflowSource: string,
  portability?: ComfyUiWorkflowPortabilityReport,
  createdAt = Date.now(),
): string {
  const workflow = parseComfyUiWorkflow(workflowSource);
  const packageValue = buildPackage(
    workflowSource,
    portability ?? createComfyUiWorkflowPortabilityReport(workflow),
    createdAt,
  );
  // The requirements are derived from the workflow/report and checked again on import.
  const serialized = JSON.stringify(packageValue, null, 2);
  if (bytes(serialized) > MAX_PACKAGE_BYTES) throw new Error("Workflow package exceeds the 12 MB UTF-8 limit.");
  return serialized;
}

/** Parses and validates a package without changing local state or contacting ComfyUI. */
export function importComfyUiWorkflowPackage(source: string): ComfyUiWorkflowPackage {
  if (typeof source !== "string" || !source.trim()) throw new Error("Paste a Wicked Code workflow package first.");
  if (bytes(source) > MAX_PACKAGE_BYTES) throw new Error("Workflow package exceeds the 12 MB UTF-8 limit.");
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error("Workflow package must be valid JSON."); }
  if (!record(parsed) || parsed.format !== "wicked-code-comfyui-workflow-package" ||
      parsed.version !== 1 || !record(parsed.workflow) || !record(parsed.requirements)) {
    throw new Error("Unsupported workflow package format or version.");
  }
  const report = validateReport(parsed.portability);
  const workflowSource = parsed.workflow.source;
  if (typeof workflowSource !== "string") throw new Error("Workflow package is missing workflow JSON.");
  const rebuilt = buildPackage(workflowSource, report, parsed.createdAt as number);
  if (parsed.workflow.nodeCount !== rebuilt.workflow.nodeCount ||
      !Array.isArray(parsed.requirements.nodeClasses) ||
      !Array.isArray(parsed.requirements.modelSelections) ||
      JSON.stringify(parsed.requirements.nodeClasses) !== JSON.stringify(rebuilt.requirements.nodeClasses) ||
      JSON.stringify(parsed.requirements.modelSelections) !== JSON.stringify(rebuilt.requirements.modelSelections)) {
    throw new Error("Workflow package requirements do not match the embedded workflow.");
  }
  return rebuilt;
}
