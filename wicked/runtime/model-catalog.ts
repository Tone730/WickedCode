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
  | "abliterated-coder"
  | "qwen25-coder" | "qwen35-small" | "smollm" | "phi-mini" | "minicpm" | "olmo" | "granite-instruct" | "ministral" | "lfm" | "nemotron" | "rwkv" | "mamba" | "jamba";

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
  /** Family-level license guidance; check the exact checkpoint before redistribution. */
  licenseSummary?: string;
  /** Representative published sizes, not a promise that every format is available. */
  modelSizes?: string[];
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
  },
  {
    "id": "qwen25-coder-family",
    "name": "Qwen2.5-Coder family",
    "family": "qwen25-coder",
    "tasks": [
      "coding",
      "instruct"
    ],
    "modelSizes": [
      "0.5B",
      "1.5B",
      "3B",
      "7B",
      "14B",
      "32B"
    ],
    "licenseSummary": "Apache-2.0",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Dedicated code generation, completion, debugging, and code reasoning.",
    "notes": [
      "Qwen2.5-Coder 1.5B and 7B GGUF repositories exist; pin exact file, revision, and checksum."
    ]
  },
  {
    "id": "qwen35-small-family",
    "name": "Qwen3.5 small family",
    "family": "qwen35-small",
    "tasks": [
      "general",
      "coding",
      "reasoning",
      "instruct"
    ],
    "modelSizes": [
      "0.8B",
      "2B",
      "4B",
      "9B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact repository",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Compact multimodal-capable family for assistant, coding, and reasoning.",
    "notes": [
      "Confirm architecture and multimodal support in the selected backend before enabling downloads."
    ]
  },
  {
    "id": "smollm-family",
    "name": "SmolLM family",
    "family": "smollm",
    "tasks": [
      "general",
      "instruct",
      "coding"
    ],
    "modelSizes": [
      "360M",
      "1.7B",
      "3B"
    ],
    "licenseSummary": "Apache-2.0",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Compact everyday assistant models with low memory requirements.",
    "notes": [
      "SmolLM2 1.7B and SmolLM3 3B are lightweight candidates; test tool calling per checkpoint."
    ]
  },
  {
    "id": "phi-mini-family",
    "name": "Microsoft Phi mini family",
    "family": "phi-mini",
    "tasks": [
      "general",
      "reasoning",
      "coding",
      "instruct"
    ],
    "modelSizes": [
      "3.8B"
    ],
    "licenseSummary": "MIT — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Compact reasoning and instruction model for constrained local hardware.",
    "notes": [
      "Phi-4-mini-instruct is an optional general/reasoning candidate; verify GGUF chat template and tool calls."
    ]
  },
  {
    "id": "minicpm-family",
    "name": "MiniCPM family",
    "family": "minicpm",
    "tasks": [
      "general",
      "reasoning",
      "instruct"
    ],
    "modelSizes": [
      "2B",
      "4B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact repository",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Compact assistant family with tool-use-oriented and multimodal variants.",
    "notes": [
      "MiniCPM5-2B is a candidate; verify architecture support and exact artifact."
    ]
  },
  {
    "id": "olmo-family",
    "name": "AI2 OLMo family",
    "family": "olmo",
    "tasks": [
      "general",
      "reasoning",
      "instruct",
      "coding"
    ],
    "modelSizes": [
      "1B",
      "7B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Open research family for general assistant, reasoning, and instruction tasks.",
    "notes": [
      "Prefer published instruct GGUF variants and verify template compatibility."
    ]
  },
  {
    "id": "granite-instruct-family",
    "name": "IBM Granite Instruct family",
    "family": "granite-instruct",
    "tasks": [
      "general",
      "reasoning",
      "instruct",
      "coding"
    ],
    "modelSizes": [
      "2B",
      "3B",
      "8B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Compact assistant models with structured output and tool-use variants.",
    "notes": [
      "Granite 3.3 2B and Granite 4.x small variants are optional candidates; separate code and instruct profiles."
    ]
  },
  {
    "id": "ministral-family",
    "name": "Mistral Ministral family",
    "family": "ministral",
    "tasks": [
      "general",
      "reasoning",
      "coding",
      "instruct"
    ],
    "modelSizes": [
      "3B",
      "8B",
      "14B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Small general-purpose models with instruction and tool-calling variants.",
    "notes": [
      "3B is the practical starter candidate; validate the tool-call parser per checkpoint."
    ]
  },
  {
    "id": "lfm-family",
    "name": "Liquid AI LFM family",
    "family": "lfm",
    "tasks": [
      "general",
      "reasoning",
      "instruct"
    ],
    "modelSizes": [
      "1.2B",
      "2.6B",
      "8B-A1B"
    ],
    "licenseSummary": "LFM Open License 1.0 — review terms",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Efficient small and mixture-of-experts models for edge inference.",
    "notes": [
      "Do not classify as Apache/MIT; preserve license conditions and confirm runtime architecture support."
    ]
  },
  {
    "id": "nemotron-family",
    "name": "NVIDIA Nemotron family",
    "family": "nemotron",
    "tasks": [
      "general",
      "reasoning",
      "instruct"
    ],
    "modelSizes": [
      "4B",
      "9B"
    ],
    "licenseSummary": "NVIDIA Nemotron Open Model License — review terms",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Compact models tuned for reasoning and agent workflows.",
    "notes": [
      "Not Apache-2.0; require license review before bundling or redistribution."
    ]
  },
  {
    "id": "rwkv-family",
    "name": "RWKV family",
    "family": "rwkv",
    "tasks": [
      "general",
      "instruct",
      "coding"
    ],
    "modelSizes": [
      "2.9B",
      "7B"
    ],
    "licenseSummary": "Variant-specific — verify repository",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Alternative recurrent architecture with different memory and inference tradeoffs.",
    "notes": [
      "Do not assume GGUF/llama.cpp compatibility for every checkpoint."
    ]
  },
  {
    "id": "mamba-family",
    "name": "Mamba family",
    "family": "mamba",
    "tasks": [
      "general",
      "instruct",
      "coding"
    ],
    "modelSizes": [
      "2.8B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Selective state-space model family for alternative inference architectures.",
    "notes": [
      "Requires architecture-compatible inference; do not list as a ready llama.cpp GGUF unless verified."
    ]
  },
  {
    "id": "jamba-family",
    "name": "AI21 Jamba family",
    "family": "jamba",
    "tasks": [
      "general",
      "reasoning",
      "instruct"
    ],
    "modelSizes": [
      "3B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Hybrid architecture candidate for general assistant and reasoning.",
    "notes": [
      "Verify checkpoint availability, tokenizer, and inference backend before enabling install actions."
    ]
  }
,
  {
    "id": "gemma3-family",
    "name": "Google Gemma 3 family",
    "family": "gemma3",
    "tasks": [
      "general",
      "reasoning",
      "instruct"
    ],
    "modelSizes": [
      "1B",
      "4B",
      "12B",
      "27B"
    ],
    "licenseSummary": "Gemma Terms of Use — review before redistribution",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Compact multimodal-capable assistant models with several sizes for edge and desktop use.",
    "notes": [
      "Not Apache/MIT; include the exact Gemma terms and verify runtime support for multimodal variants."
    ]
  },
  {
    "id": "llama32-family",
    "name": "Meta Llama 3.2 family",
    "family": "llama32",
    "tasks": [
      "general",
      "reasoning",
      "instruct"
    ],
    "modelSizes": [
      "1B",
      "3B"
    ],
    "licenseSummary": "Llama 3.2 Community License — review terms",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Small text and vision-capable assistant checkpoints suitable for local use.",
    "notes": [
      "Meta community license applies; do not treat as unrestricted Apache/MIT redistribution."
    ]
  },
  {
    "id": "tinyllama-family",
    "name": "TinyLlama family",
    "family": "tinyllama",
    "tasks": [
      "general",
      "instruct"
    ],
    "modelSizes": [
      "1.1B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Very small general assistant model for low-memory fallback and smoke testing.",
    "notes": [
      "Good for basic offline fallback and install validation; not a primary advanced coding agent."
    ]
  },
  {
    "id": "codegemma-family",
    "name": "Google CodeGemma family",
    "family": "codegemma",
    "tasks": [
      "coding",
      "instruct"
    ],
    "modelSizes": [
      "2B",
      "7B"
    ],
    "licenseSummary": "Gemma Terms of Use — review before redistribution",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Code-focused completion and instruction checkpoints.",
    "notes": [
      "Not Apache/MIT; review terms and distinguish code completion from chat-instruct variants."
    ]
  },
  {
    "id": "yicoder-family",
    "name": "01.AI Yi-Coder family",
    "family": "yicoder",
    "tasks": [
      "coding",
      "instruct"
    ],
    "modelSizes": [
      "1.5B",
      "9B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Compact code generation and repository task models.",
    "notes": [
      "Check the exact GGUF conversion and prompt template before adding an install action."
    ]
  },
  {
    "id": "internlm-family",
    "name": "InternLM family",
    "family": "internlm",
    "tasks": [
      "general",
      "reasoning",
      "coding",
      "instruct"
    ],
    "modelSizes": [
      "1.8B",
      "7B",
      "20B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "General assistant and code-capable models with compact and larger variants.",
    "notes": [
      "Use an instruct checkpoint for chat; validate architecture support and tool-call formatting."
    ]
  },
  {
    "id": "opencoder-family",
    "name": "OpenCoder family",
    "family": "opencoder",
    "tasks": [
      "coding",
      "instruct"
    ],
    "modelSizes": [
      "1.5B",
      "8B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Open code model family for code generation and completion.",
    "notes": [
      "Prefer the official instruct checkpoint and verify its published GGUF file and hash."
    ]
  },
  {
    "id": "falcon3-family",
    "name": "TII Falcon 3 family",
    "family": "falcon3",
    "tasks": [
      "general",
      "reasoning",
      "coding",
      "instruct"
    ],
    "modelSizes": [
      "1B",
      "3B",
      "7B",
      "10B"
    ],
    "licenseSummary": "Falcon license — verify exact repository terms",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Compact instruction models for general assistant and reasoning workloads.",
    "notes": [
      "Confirm the selected checkpoint license and tokenizer/runtime support before redistribution."
    ]
  },
  {
    "id": "deepseek-v2-family",
    "name": "DeepSeek-V2 family",
    "family": "deepseek-v2",
    "tasks": [
      "coding",
      "reasoning",
      "instruct"
    ],
    "modelSizes": [
      "16B Lite",
      "236B"
    ],
    "licenseSummary": "MIT — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Mixture-of-experts family with a smaller Lite variant and a much larger flagship.",
    "notes": [
      "The full model is far too large for typical desktop offline packs; validate MoE runtime support for Lite."
    ]
  },
  {
    "id": "codeqwen-family",
    "name": "CodeQwen1.5 family",
    "family": "codeqwen",
    "tasks": [
      "coding",
      "instruct"
    ],
    "modelSizes": [
      "7B"
    ],
    "licenseSummary": "Apache-2.0 — verify exact checkpoint",
    "quantizations": [
      "Q4_K_M",
      "Q5_K_M",
      "Q8_0"
    ],
    "sources": [
      "lm-studio",
      "llama.cpp",
      "ollama"
    ],
    "description": "Code-specialized Qwen checkpoint for completion and code generation.",
    "notes": [
      "Keep as an optional download; verify current GGUF artifact, license metadata, and chat template."
    ]
  }
];

export function findLocalModels(task?: ModelTask): LocalModelPreset[] {
  return LOCAL_MODEL_CATALOG.filter((model) => !task || model.tasks.includes(task));
}
