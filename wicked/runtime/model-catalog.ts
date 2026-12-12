export type ModelTask = "coding" | "reasoning" | "general" | "instruct";
export type ModelFamily =
  | "qwen-coder"
  | "deepseek-distill"
  | "starcoder"
  | "granite-code"
  | "codegemma"
  | "llama"
  | "mistral"
  | "devstral"
  | "deepseek-coder"
  | "dolphin"
  | "abliterated-coder";

export interface LocalModelPreset {
  id: string;
  name: string;
  family: ModelFamily;
  tasks: ModelTask[];
  /** Suggested quantization labels; actual availability depends on the selected source. */
  quantizations: string[];
  /** Parameter count in billions when the family preset is unambiguous. */
  parametersBillions?: number;
  /** Suggested use, not a benchmark claim. */
  description: string;
  sources: Array<"ollama" | "lm-studio" | "llama.cpp" | "openrouter">;
  notes: string[];
}

/**
 * Family-level discovery presets, not hard-coded download manifests.
 * Resolve exact tags, revisions, licenses, and runtime compatibility from the chosen source.
 */
export const LOCAL_MODEL_CATALOG: readonly LocalModelPreset[] = [
  {
    id: "qwen3-coder-family",
    name: "Qwen Coder family",
    family: "qwen-coder",
    tasks: ["coding", "instruct"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0", "BF16"],
    sources: ["ollama", "lm-studio", "llama.cpp", "openrouter"],
    description: "Code generation, repository understanding, and tool-oriented development workflows.",
    notes: ["Select a concrete published model and revision before download.", "Large variants may require quantization or remote inference."],
  },
  {
    id: "deepseek-r1-distill-family",
    name: "DeepSeek R1 Distill family",
    family: "deepseek-distill",
    tasks: ["reasoning", "coding", "instruct"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0", "BF16"],
    sources: ["ollama", "lm-studio", "llama.cpp", "openrouter"],
    description: "Reasoning-oriented distilled models that can assist with debugging and multi-step analysis.",
    notes: ["Distilled variants have different sizes and capabilities; verify the exact artifact."],
  },
  {
    id: "starcoder2-family",
    name: "StarCoder2 family",
    family: "starcoder",
    tasks: ["coding"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0"],
    sources: ["ollama", "lm-studio", "llama.cpp"],
    description: "Code-focused completion and generation model family.",
    notes: ["The family includes multiple parameter sizes; the listed parameter count is not universal."],
  },
  {
    id: "granite-code-family",
    name: "Granite Code family",
    family: "granite-code",
    tasks: ["coding", "instruct"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0"],
    sources: ["ollama", "lm-studio", "llama.cpp"],
    description: "Compact code models suitable for local experimentation and coding assistance.",
    notes: ["Check model card for the selected variant's license and context window."],
  },
  {
    id: "codegemma-family",
    name: "CodeGemma family",
    family: "codegemma",
    tasks: ["coding", "instruct"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0"],
    sources: ["ollama", "lm-studio", "llama.cpp"],
    description: "Code generation and completion model family.",
    notes: ["Confirm the exact variant and license before distributing or bundling."],
  },
  {
    id: "llama-family",
    name: "Llama family",
    family: "llama",
    tasks: ["general", "instruct", "coding"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0", "BF16"],
    sources: ["ollama", "lm-studio", "llama.cpp", "openrouter"],
    description: "General-purpose instruction models; coding suitability depends on the selected checkpoint.",
    notes: ["Review the selected model's license and acceptable-use terms."],
  },
  {
    id: "mistral-family",
    name: "Mistral family",
    family: "mistral",
    tasks: ["general", "instruct", "coding"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0", "BF16"],
    sources: ["ollama", "lm-studio", "llama.cpp", "openrouter"],
    description: "General-purpose and code-capable model family with a range of deployment sizes.",
    notes: ["Capabilities and tool support differ by checkpoint and serving backend."],
  },
  {
    id: "devstral-small-family",
    name: "Devstral Small family",
    family: "devstral",
    tasks: ["coding", "reasoning", "instruct"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0", "BF16"],
    sources: ["ollama", "lm-studio", "llama.cpp", "openrouter"],
    description: "Software-engineering models for repository-level coding and agentic development.",
    notes: ["Larger variants may exceed a 12 GB GPU; verify exact artifact and KV-cache requirements.", "Review the exact model card and license before use or distribution."],
  },
  {
    id: "deepseek-coder-family",
    name: "DeepSeek Coder family",
    family: "deepseek-coder",
    tasks: ["coding", "reasoning", "instruct"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0", "BF16"],
    sources: ["ollama", "lm-studio", "llama.cpp", "openrouter"],
    description: "Code-focused model family for debugging, code understanding, and generation.",
    notes: ["Do not confuse DeepSeek Coder weights with unrelated repositories or code licenses; verify the weight license.", "Larger variants may need CPU offload and reduced context."],
  },
  {
    id: "dolphin-family",
    name: "Dolphin community fine-tunes",
    family: "dolphin",
    tasks: ["general", "instruct", "coding"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0"],
    sources: ["ollama", "lm-studio", "llama.cpp"],
    description: "Community instruction fine-tunes with variant-dependent behavior; not a dedicated game coding model.",
    notes: ["Check publisher, base model, exact license, and prompt/tool-call behavior.", "Community fine-tunes are not automatically safer, more accurate, or less restrictive."],
  },
  {
    id: "community-abliterated-coder-family",
    name: "Community abliterated coding variants",
    family: "abliterated-coder",
    tasks: ["coding", "instruct"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q6_K", "Q8_0"],
    sources: ["lm-studio", "llama.cpp", "ollama"],
    description: "Community-modified code checkpoints with reduced refusal behavior; not a separate coding architecture.",
    notes: ["A 7B Q4_K_M Qwen2.5-Coder community GGUF is listed around 4.68 GB; exact file and SHA-256 must be verified.", "A 32B Q4 community GGUF is listed around 19.9 GB and is not a practical fit for 12 GB VRAM.", "Reduced refusals do not imply better coding, correct tool use, or safe execution. Keep operator permissions active."],
  }  }];

export function findLocalModels(task?: ModelTask): LocalModelPreset[] {
  return LOCAL_MODEL_CATALOG.filter((model) => !task || model.tasks.includes(task));
}
