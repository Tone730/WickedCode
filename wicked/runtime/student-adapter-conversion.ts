import type { ExpectedStudentAdapterBase, StudentAdapterManifest } from "./student-adapter-manifest";
import { assertStudentAdapterBaseCompatibility, validateStudentAdapterManifest } from "./student-adapter-manifest";

/** Exact llama.cpp tag resolved to a commit; conversion must never float with upstream. */
export const LLAMA_CPP_LORA_CONVERTER_REVISION = "6a72ead8115d17ffe8d37bd32d49cd1135548f96";
export const MAX_CONVERTED_LORA_BYTES = 4 * 1024 * 1024 * 1024;
export const MAX_LORA_CONVERSION_MS = 30 * 60 * 1000;

export interface PeftLoraConfig {
  peft_type: "LORA";
  base_model_name_or_path: string;
  r: number;
  lora_alpha: number;
  target_modules: string[] | string;
  [key: string]: unknown;
}

export interface StudentAdapterConversionRequest {
  sourceManifest: StudentAdapterManifest;
  expectedBaseModel: ExpectedStudentAdapterBase;
  peftConfig: unknown;
  adapterDirectory: string;
  baseConfigDirectory: string;
  converterScriptPath: string;
  pythonExecutable: string;
  outputPath: string;
  converterRevision: string;
  outputType: "f16" | "bf16" | "q8_0" | "f32";
  availableDiskBytes: number;
  timeoutMs?: number;
}

export interface StudentAdapterConversionPlan {
  executable: string;
  args: string[];
  converterRevision: string;
  outputPath: string;
  outputType: StudentAdapterConversionRequest["outputType"];
  timeoutMs: number;
  maximumOutputBytes: number;
  requiredFreeDiskBytes: number;
  environment: { HF_HUB_OFFLINE: "1"; TRANSFORMERS_OFFLINE: "1"; HF_HUB_DISABLE_TELEMETRY: "1" };
}

function isAbsolutePath(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value &&
    !value.includes("\0") && (value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value) || /^\\\\[^\\/]+[\\/][^\\/]+/.test(value));
}

export function validatePeftLoraConfig(value: unknown, expectedRepository: string): PeftLoraConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("PEFT adapter_config.json must contain a JSON object.");
  const config = value as Record<string, unknown>;
  if (config.peft_type !== "LORA" || config.base_model_name_or_path !== expectedRepository ||
      !Number.isSafeInteger(config.r) || Number(config.r) < 1 || Number(config.r) > 4096 ||
      typeof config.lora_alpha !== "number" || !Number.isFinite(config.lora_alpha) || config.lora_alpha <= 0 ||
      !(typeof config.target_modules === "string" && config.target_modules.length > 0) &&
      !(Array.isArray(config.target_modules) && config.target_modules.length > 0 &&
        config.target_modules.every((item) => typeof item === "string" && item.length > 0))) {
    throw new Error("PEFT adapter configuration is not a compatible LoRA config for the pinned base repository.");
  }
  return config as PeftLoraConfig;
}

/**
 * Produces a shell-free argv plan only. The desktop host must launch this in an
 * isolated, resource-limited worker after verifying source bytes and local files.
 * This function never installs Python packages or accesses the network.
 */
export function buildStudentAdapterConversionPlan(request: StudentAdapterConversionRequest): StudentAdapterConversionPlan {
  const manifest = validateStudentAdapterManifest(request.sourceManifest);
  if (manifest.format !== "peft-safetensors") throw new Error("Only PEFT Safetensors adapters can enter GGUF conversion.");
  assertStudentAdapterBaseCompatibility(manifest, request.expectedBaseModel);
  validatePeftLoraConfig(request.peftConfig, request.expectedBaseModel.repository);

  if (request.converterRevision !== LLAMA_CPP_LORA_CONVERTER_REVISION) {
    throw new Error("LoRA conversion requires the exact pinned llama.cpp converter revision.");
  }
  for (const [name, value] of Object.entries({
    adapterDirectory: request.adapterDirectory,
    baseConfigDirectory: request.baseConfigDirectory,
    converterScriptPath: request.converterScriptPath,
    pythonExecutable: request.pythonExecutable,
    outputPath: request.outputPath,
  })) {
    if (!isAbsolutePath(value)) throw new Error(name + " must be a resolved absolute local path.");
  }
  if (!request.outputPath.toLowerCase().endsWith(".gguf") ||
      request.outputPath.toLowerCase().endsWith(".safetensors")) {
    throw new Error("Converted LoRA output must use a .gguf path.");
  }
  if (request.outputPath.toLowerCase() === (request.adapterDirectory + "/adapter_model.safetensors").toLowerCase() ||
      request.outputPath.toLowerCase() === (request.adapterDirectory + "\\adapter_model.safetensors").toLowerCase()) {
    throw new Error("Conversion output cannot overwrite its Safetensors input.");
  }
  const timeoutMs = request.timeoutMs ?? MAX_LORA_CONVERSION_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > MAX_LORA_CONVERSION_MS) {
    throw new Error("LoRA conversion timeout must be between 1 second and 30 minutes.");
  }
  // Keep both source and destination available; reserve a conservative output
  // allowance instead of assuming conversion can safely consume all free space.
  const requiredFreeDiskBytes = Math.max(512 * 1024 * 1024, manifest.artifact.sizeBytes);
  if (!Number.isSafeInteger(request.availableDiskBytes) || request.availableDiskBytes < requiredFreeDiskBytes) {
    throw new Error("Insufficient free disk space for a bounded GGUF adapter conversion.");
  }

  return {
    executable: request.pythonExecutable,
    args: [
      request.converterScriptPath,
      "--outfile", request.outputPath,
      "--outtype", request.outputType,
      "--base", request.baseConfigDirectory,
      request.adapterDirectory,
    ],
    converterRevision: LLAMA_CPP_LORA_CONVERTER_REVISION,
    outputPath: request.outputPath,
    outputType: request.outputType,
    timeoutMs,
    maximumOutputBytes: MAX_CONVERTED_LORA_BYTES,
    requiredFreeDiskBytes,
    environment: {
      HF_HUB_OFFLINE: "1",
      TRANSFORMERS_OFFLINE: "1",
      HF_HUB_DISABLE_TELEMETRY: "1",
    },
  };
}

/** Build new immutable metadata only after the worker's output bytes are hashed and sized. */
export function createConvertedStudentAdapterManifest(
  sourceInput: StudentAdapterManifest,
  output: { adapterId: string; sha256: string; sizeBytes: number; createdAt: number; outputType: StudentAdapterConversionRequest["outputType"] },
): StudentAdapterManifest {
  const source = validateStudentAdapterManifest(sourceInput);
  if (source.format !== "peft-safetensors") throw new Error("Source manifest must describe a PEFT Safetensors adapter.");
  if (output.adapterId !== source.adapterId + ".gguf" ||
      !/^[a-f0-9]{64}$/i.test(output.sha256) ||
      !Number.isSafeInteger(output.sizeBytes) || output.sizeBytes <= 0 || output.sizeBytes > MAX_CONVERTED_LORA_BYTES ||
      !Number.isFinite(output.createdAt) || output.createdAt < source.createdAt) {
    throw new Error("Converted GGUF output metadata is invalid or does not identify a new immutable adapter version.");
  }
  return validateStudentAdapterManifest({
    ...source,
    adapterId: output.adapterId,
    format: "gguf-lora",
    artifact: { path: "adapter.gguf", sha256: output.sha256, sizeBytes: output.sizeBytes },
    createdAt: output.createdAt,
    converter: {
      name: "llama.cpp",
      revision: LLAMA_CPP_LORA_CONVERTER_REVISION,
      outputType: output.outputType,
    },
  });
}
