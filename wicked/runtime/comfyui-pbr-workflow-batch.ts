import { inspectComfyUiWorkflowReadiness, updateComfyUiWorkflowInput, type ComfyUiNodeCatalog, type ComfyUiWorkflow, type ComfyUiWorkflowReadinessReport } from "./comfyui-workflow";
import type { ComfyUiPbrTextureBrief } from "./comfyui-pbr-texture-brief";

export interface ComfyUiPbrWorkflowNodeMapping {
  positivePromptNodeId: string;
  negativePromptNodeId: string;
  widthNodeId: string;
  heightNodeId: string;
  seedNodeId?: string;
}
export interface ComfyUiPbrWorkflowJobPlan {
  map: ComfyUiPbrTextureBrief["maps"][number]["kind"];
  colorSpace: "sRGB" | "Non-Color";
  approvalRequired: true;
  workflow: ComfyUiWorkflow;
  workflowJson: string;
  checks: string[];
  readiness: ComfyUiWorkflowReadinessReport;
  readyToSubmit: boolean;
}
export interface ComfyUiPbrWorkflowBatchPlan {
  status: "ready-for-review";
  approvalRequired: true;
  materialName: string;
  target: ComfyUiPbrTextureBrief["target"];
  jobs: ComfyUiPbrWorkflowJobPlan[];
  limitations: string[];
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function assertNodeInput(workflow: ComfyUiWorkflow, nodeId: string, inputName: string): void {
  const node = workflow[nodeId];
  if (!record(node) || typeof node.class_type !== "string" || !record(node.inputs) ||
      !Object.prototype.hasOwnProperty.call(node.inputs, inputName)) {
    throw new Error("Mapped ComfyUI node " + nodeId + " is missing its " + inputName + " input.");
  }
}
/**
 * Applies reviewed PBR prompts and dimensions to a user-supplied API workflow template.
 * It only edits allowlisted scalar inputs and returns detached jobs for review; no request is sent.
 */
export function createComfyUiPbrWorkflowBatchPlan(
  brief: ComfyUiPbrTextureBrief,
  template: ComfyUiWorkflow,
  mapping: ComfyUiPbrWorkflowNodeMapping,
  preflight: { catalog?: ComfyUiNodeCatalog; selectors?: readonly import("./comfyui-models").ComfyUiModelSelector[]; catalogError?: boolean } = {},
): ComfyUiPbrWorkflowBatchPlan {
  if (!brief || brief.status !== "brief-ready" || brief.approvalRequired !== true || !Array.isArray(brief.maps) || !brief.maps.length) {
    throw new Error("A valid reviewed PBR texture brief is required.");
  }
  if (!record(template) || !mapping || typeof mapping !== "object") throw new Error("A ComfyUI API workflow and node mapping are required.");
  const fields: Array<[string, string]> = [
    [mapping.positivePromptNodeId, "text"], [mapping.negativePromptNodeId, "text"],
    [mapping.widthNodeId, "width"], [mapping.heightNodeId, "height"],
  ];
  if (mapping.seedNodeId !== undefined) fields.push([mapping.seedNodeId, "seed"]);
  for (const [nodeId, inputName] of fields) {
    if (typeof nodeId !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(nodeId)) throw new Error("ComfyUI node mappings must use safe node IDs.");
    assertNodeInput(template, nodeId, inputName);
  }
  const jobs = brief.maps.map((map) => {
    let workflow = JSON.parse(JSON.stringify(template)) as ComfyUiWorkflow;
    workflow = updateComfyUiWorkflowInput(workflow, mapping.positivePromptNodeId, "text", map.positivePrompt);
    workflow = updateComfyUiWorkflowInput(workflow, mapping.negativePromptNodeId, "text", map.negativePrompt);
    workflow = updateComfyUiWorkflowInput(workflow, mapping.widthNodeId, "width", brief.resolution);
    workflow = updateComfyUiWorkflowInput(workflow, mapping.heightNodeId, "height", brief.resolution);
    if (mapping.seedNodeId && brief.seed !== undefined) {
      workflow = updateComfyUiWorkflowInput(workflow, mapping.seedNodeId, "seed", brief.seed);
    }
    const readiness = inspectComfyUiWorkflowReadiness(workflow, preflight.catalog, preflight.selectors, preflight.catalogError ?? false);
    return {
      map: map.kind,
      colorSpace: map.colorSpace,
      approvalRequired: true as const,
      workflow,
      workflowJson: JSON.stringify(workflow, null, 2),
      readiness,
      readyToSubmit: readiness.readyToSubmit,
      checks: [
        "Confirm mapped nodes are the intended positive prompt, negative prompt, width, height, and seed controls.",
        preflight.catalog ? "Review the live node-catalog preflight report and resolve every blocker before approval." : "Refresh the live ComfyUI node catalog; submission remains blocked until preflight succeeds.",
        "Confirm the selected checkpoint and sampler are suitable for texture generation at " + brief.resolution + "×" + brief.resolution + ".",
        "Inspect the resulting image and assign " + map.colorSpace + " color-space handling in Blender.",
      ],
    };
  });
  return {
    status: "ready-for-review",
    approvalRequired: true,
    materialName: brief.materialName,
    target: brief.target,
    jobs,
    limitations: [
      "Jobs are prepared from the supplied API workflow template; no node graph is invented.",
      "No ComfyUI request is sent and no generation is started by this planner.",
      "A job is marked readyToSubmit only when a supplied live node catalog and schema/model checks report no blockers; the planner itself never submits jobs.",
      "This plan does not inspect generated pixels, save files, create Blender materials, or export game packages.",
    ],
  };
}
