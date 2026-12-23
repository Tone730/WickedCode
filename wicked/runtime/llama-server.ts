export interface LlamaServerOptions {
  modelPath: string;
  /** Optional GGUF-format LoRA adapter; Safetensors must be converted before use. */
  loraPath?: string;
  port: number;
  contextSize: number;
  gpuLayers: number;
}

export function validateLlamaServerOptions(input: LlamaServerOptions): string[] {
  const errors: string[] = [];
  const modelPath = typeof input.modelPath === "string" ? input.modelPath : "";
  const absoluteModelPath = modelPath.startsWith("/") ||
    /^[A-Za-z]:[\\/]/.test(modelPath) ||
    /^\\\\[^\\/]+[\\/][^\\/]+/.test(modelPath);
  if (!modelPath || modelPath.trim() !== modelPath || modelPath.includes("\0") || !absoluteModelPath) {
    errors.push("A resolved absolute GGUF model path is required.");
  }
  if (input.loraPath !== undefined) {
    const loraPath = typeof input.loraPath === "string" ? input.loraPath : "";
    const absoluteLoraPath = loraPath.startsWith("/") ||
      /^[A-Za-z]:[\\\\/]/.test(loraPath) ||
      /^\\\\\\\\[^\\\\/]+[\\\\/][^\\\\/]+/.test(loraPath);
    if (!loraPath || loraPath.trim() !== loraPath || loraPath.includes("\\0") || !absoluteLoraPath || !loraPath.toLowerCase().endsWith(".gguf")) {
      errors.push("A resolved absolute GGUF LoRA adapter path is required.");
    }
  }
  if (!Number.isInteger(input.port) || input.port < 1024 || input.port > 65535) errors.push("llama.cpp port must be between 1024 and 65535.");
  if (!Number.isInteger(input.contextSize) || input.contextSize < 512 || input.contextSize > 32768) errors.push("Context size must be between 512 and 32768 tokens.");
  if (!Number.isInteger(input.gpuLayers) || input.gpuLayers < 0 || input.gpuLayers > 999) errors.push("GPU layers must be between 0 and 999.");
  return errors;
}

/** Builds argv only; callers must spawn with shell:false and a resolved executable path. */
export function buildLlamaServerArgs(input: LlamaServerOptions): string[] {
  const errors = validateLlamaServerOptions(input);
  if (errors.length) throw new Error(errors.join(" "));
  return ["-m", input.modelPath, ...(input.loraPath ? ["--lora", input.loraPath] : []), "--host", "127.0.0.1", "--port", String(input.port), "-c", String(input.contextSize), "-ngl", String(input.gpuLayers), "--jinja"];
}

export function llamaServerHealthUrl(port: number): string {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new RangeError("Invalid llama.cpp port.");
  return "http://127.0.0.1:" + port + "/health";
}
