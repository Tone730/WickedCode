import { parseComfyUiHistory, type ComfyUiOutputAsset } from "./comfyui-jobs";
import type { ComfyUiPbrWorkflowJobPlan } from "./comfyui-pbr-workflow-batch";

export interface ComfyUiPbrAcceptedJob {
  map: ComfyUiPbrWorkflowJobPlan["map"];
  response: unknown;
}
export interface ComfyUiPbrCollectedMap {
  map: ComfyUiPbrWorkflowJobPlan["map"];
  promptId?: string;
  status: "waiting" | "completed" | "failed" | "needs-review";
  image?: ComfyUiOutputAsset;
  additionalOutputs: ComfyUiOutputAsset[];
  message: string;
}
export interface ComfyUiPbrCollectionReport {
  status: "waiting" | "ready-for-review" | "partial" | "failed";
  maps: ComfyUiPbrCollectedMap[];
  warnings: string[];
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function promptIdFromResponse(value: unknown): string | undefined {
  if (!record(value) || typeof value.prompt_id !== "string" || !value.prompt_id.trim() || value.prompt_id.length > 200) return undefined;
  return value.prompt_id;
}
/**
 * Correlates accepted ComfyUI prompt IDs with /history results.
 * Only parser-approved relative /view assets are surfaced; no files are downloaded or imported.
 */
export function collectComfyUiPbrTextureResults(
  accepted: readonly ComfyUiPbrAcceptedJob[],
  historyPayload: unknown,
): ComfyUiPbrCollectionReport {
  if (!Array.isArray(accepted) || accepted.length < 1 || accepted.length > 7) {
    throw new Error("One to seven accepted PBR map jobs are required.");
  }
  const seen = new Set<string>();
  for (const item of accepted) {
    if (!item || !["baseColor", "normal", "roughness", "metallic", "ambientOcclusion", "height", "emissive"].includes(item.map)) {
      throw new Error("Accepted PBR job contains an unsupported map type.");
    }
    if (seen.has(item.map)) throw new Error("Accepted PBR jobs must contain each map at most once.");
    seen.add(item.map);
  }
  const history = parseComfyUiHistory(historyPayload);
  const byId = new Map(history.jobs.map((job) => [job.promptId, job]));
  const maps = accepted.map(({ map, response }): ComfyUiPbrCollectedMap => {
    const promptId = promptIdFromResponse(response);
    if (!promptId) return { map, status: "needs-review", additionalOutputs: [], message: "ComfyUI did not return a usable prompt_id; locate the job in history manually." };
    const job = byId.get(promptId);
    if (!job) return { map, promptId, status: "waiting", additionalOutputs: [], message: "The accepted job is not present in the current history snapshot yet." };
    if (job.state === "failed") return { map, promptId, status: "failed", additionalOutputs: job.outputs, message: job.statusMessage ?? "ComfyUI reported that this job failed." };
    if (job.state !== "completed") return { map, promptId, status: "waiting", additionalOutputs: job.outputs, message: "ComfyUI has not marked this job completed yet." };
    const images = job.outputs.filter((asset) => asset.mediaKind === "image" && asset.type === "output");
    if (images.length !== 1) return { map, promptId, status: "needs-review", additionalOutputs: job.outputs, message: images.length ? "Multiple image outputs were found; choose the intended texture manually." : "No safe image output was found; inspect the ComfyUI history entry." };
    return { map, promptId, status: "completed", image: images[0], additionalOutputs: job.outputs.filter((asset) => asset !== images[0]), message: "One output image was found. Inspect it before applying it to Blender." };
  });
  const completed = maps.filter((item) => item.status === "completed").length;
  const failed = maps.filter((item) => item.status === "failed" || item.status === "needs-review").length;
  const waiting = maps.some((item) => item.status === "waiting");
  return {
    status: waiting ? failed || completed ? "partial" : "waiting" : failed ? completed ? "partial" : "failed" : "ready-for-review",
    maps,
    warnings: [...history.warnings, "Collected output paths are relative ComfyUI /view references; this report does not download, inspect, or import image bytes.", "Review image dimensions, map semantics, alignment, and color space before Blender assignment."],
  };
}
