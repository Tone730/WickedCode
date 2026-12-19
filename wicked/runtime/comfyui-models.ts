/** Extracts bounded model selectors from ComfyUI /object_info without trusting arbitrary metadata. */
export type ComfyUiModelKind = "checkpoint" | "lora" | "vae" | "controlnet" | "upscaler" | "embedding" | "clip" | "clip_vision" | "style_model" | "ipadapter" | "motion_model" | "hypernetwork" | "gligen" | "unet" | "other";
export type ComfyUiModelSelector = {
  nodeType: string;
  nodeName: string;
  inputName: string;
  kind: ComfyUiModelKind;
  choices: string[];
};

const MAX_NODE_TYPES = 20_000;
const MAX_SELECTORS = 2_000;
const MAX_CHOICES_PER_SELECTOR = 500;
const MAX_CHOICE_ENTRIES_SCANNED = 2_000;
const MAX_INPUTS_SCANNED = 100_000;
const MAX_CHOICE_LENGTH = 512;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function classify(inputName: string): ComfyUiModelKind | undefined {
  const key = inputName.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (/checkpoint|ckpt/.test(key)) return "checkpoint";
  if (/lora/.test(key)) return "lora";
  if (/controlnet/.test(key)) return "controlnet";
  if (/upscale|upscaler/.test(key)) return "upscaler";
  if (/vae/.test(key)) return "vae";
  if (/embedding/.test(key)) return "embedding";
  if (/clipvision/.test(key)) return "clip_vision";
  if (/stylemodel/.test(key)) return "style_model";
  if (/ipadapter/.test(key)) return "ipadapter";
  if (/motionmodel|animatediff/.test(key)) return "motion_model";
  if (/hypernetwork/.test(key)) return "hypernetwork";
  if (/gligen/.test(key)) return "gligen";
  if (/clip/.test(key)) return "clip";
  if (/unet|diffusionmodel/.test(key)) return "unet";
  return undefined;
}

/**
 * ComfyUI /object_info encodes combo inputs as [ "COMBO", { choices: [...] } ].
 * Only model-like selectors with string choices are returned; paths and install actions
 * are never inferred from labels.
 */
export function parseComfyUiModelCatalog(payload: unknown): {
  selectors: ComfyUiModelSelector[];
  nodeTypes: string[];
  nodeTypeCount: number;
  truncated: boolean;
  warnings: string[];
} {
  if (!isRecord(payload)) throw new Error("ComfyUI object_info response must be an object.");
  const nodeTypes = Object.entries(payload);
  if (nodeTypes.length > MAX_NODE_TYPES) throw new Error("ComfyUI object_info exceeds the 20000 node-type limit.");

  const selectors: ComfyUiModelSelector[] = [];
  const warnings: string[] = [];
  let truncated = false;
  let inspectedInputs = 0;
  for (const [nodeType, rawNode] of nodeTypes) {
    if (!nodeType.trim() || nodeType.length > 256 || !isRecord(rawNode)) continue;
    const input = isRecord(rawNode.input) ? rawNode.input : undefined;
    if (!input) continue;
    const displayName = typeof rawNode.display_name === "string" && rawNode.display_name.length <= 256
      ? rawNode.display_name
      : nodeType;
    for (const sectionName of ["required", "optional"]) {
      const section = input[sectionName];
      if (!isRecord(section)) continue;
      for (const [inputName, rawDefinition] of Object.entries(section)) {
        inspectedInputs += 1;
        if (inspectedInputs > MAX_INPUTS_SCANNED) {
          truncated = true;
          warnings.push("The model catalog scan was capped at 100000 input definitions.");
          return { selectors, nodeTypes: nodeTypes.map(([nodeType]) => nodeType).slice(0, MAX_NODE_TYPES), nodeTypeCount: nodeTypes.length, truncated, warnings: [...new Set(warnings)] };
        }
        const kind = classify(inputName);
        if (!kind || !Array.isArray(rawDefinition) || rawDefinition[0] !== "COMBO" || !isRecord(rawDefinition[1])) continue;
        const rawChoices = rawDefinition[1].choices;
        if (!Array.isArray(rawChoices)) continue;
        const scannedChoices = rawChoices.slice(0, MAX_CHOICE_ENTRIES_SCANNED);
        const choices = [...new Set(scannedChoices.filter((choice): choice is string =>
          typeof choice === "string" && choice.trim().length > 0 && choice.length <= MAX_CHOICE_LENGTH
        ))].slice(0, MAX_CHOICES_PER_SELECTOR);
        if (choices.length === 0) continue;
        if (rawChoices.length > MAX_CHOICE_ENTRIES_SCANNED || choices.length === MAX_CHOICES_PER_SELECTOR && scannedChoices.length > MAX_CHOICES_PER_SELECTOR) {
          truncated = true;
          warnings.push("A model selector choice list was bounded to 2000 scanned entries and 500 unique choices.");
        }
        if (selectors.length >= MAX_SELECTORS) {
          truncated = true;
          warnings.push("The model selector catalog was capped at 2000 entries.");
          return { selectors, nodeTypes: nodeTypes.map(([nodeType]) => nodeType).slice(0, MAX_NODE_TYPES), nodeTypeCount: nodeTypes.length, truncated, warnings: [...new Set(warnings)] };
        }
        selectors.push({ nodeType, nodeName: displayName, inputName, kind, choices });
      }
    }
  }
  return { selectors, nodeTypes: nodeTypes.map(([nodeType]) => nodeType), nodeTypeCount: nodeTypes.length, truncated, warnings: [...new Set(warnings)] };
}
