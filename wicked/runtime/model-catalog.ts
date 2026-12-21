export type ModelTask = "coding" | "reasoning" | "general" | "instruct" | "vision";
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
  | "qwen25-coder" | "qwen35-small" | "smollm" | "phi-mini" | "minicpm" | "olmo" | "granite-instruct" | "ministral" | "lfm" | "nemotron" | "rwkv" | "mamba" | "jamba" | "gemma3" | "llama32" | "tinyllama" | "yicoder" | "internlm" | "opencoder" | "falcon3" | "deepseek-v2" | "codeqwen" | "qwen-vl";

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
  /** Exact upstream model IDs; catalog entries are not proof that a model is installed. */
  modelIds?: string[];
  /** Native context advertised by the source model card, not a recommended desktop setting. */
  contextLength?: number;
  /** Conservative default context to start with in Wicked Code. */
  recommendedContext?: number;
  /** Approximate quantized artifact size in GB, not a memory guarantee. */
  quantizedSizeGB?: number;
  /** Hardware and deployment caveats shown alongside the preset. */
  hardwareNotes?: string;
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
    name: "Google CodeGemma family",
    family: "codegemma",
    tasks: ["coding", "instruct"],
    modelSizes: ["2B", "7B"],
    licenseSummary: "Gemma Terms of Use — review before redistribution",
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0"],
    sources: ["ollama", "lm-studio", "llama.cpp"],
    description: "Code-focused completion and instruction checkpoints.",
    notes: ["Not Apache/MIT; review terms and distinguish code completion from chat-instruct variants."],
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
    "modelIds": [
      "Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF",
      "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
    ],
    "notes": [
      "Wicked Code bundles the 1.5B Q4_K_M coding model and 0.5B Q4_K_M lightweight model for offline use.",
      "Larger Qwen2.5-Coder variants remain optional catalog downloads; pin exact file, revision, and checksum."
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
    "modelIds": [
      "HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF"
    ],
    "notes": [
      "Wicked Code bundles SmolLM2 1.7B Q4_K_M as a lightweight offline general model and independent evaluator candidate.",
      "SmolLM3 3B remains an optional catalog download; test tool calling per checkpoint."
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
  },
  {
    id: "wicked730-code-family",
    name: "Wicked730 — Code & Tools",
    family: "qwen-coder",
    tasks: ["coding", "reasoning", "instruct"],
    quantizations: ["Q3_K_M", "Q4_K_M", "Q5_K_M", "Q8_0"],
    parametersBillions: 30.5,
    modelSizes: ["30.5B total / ~3.3B active", "Q3_K_M ~14.8 GB", "Q4_K_M ~18.7 GB"],
    quantizedSizeGB: 18.7,
    contextLength: 262144,
    recommendedContext: 32768,
    modelIds: ["huihui_ai/qwen3-coder-abliterated:30b-a3b-instruct-q4_K_M"],
    licenseSummary: "Apache-2.0 declared by the upstream abliterated model; retain Qwen and huihui attribution.",
    sources: ["ollama", "llama.cpp"],
    description: "Wicked730's coding/tool-use model: Qwen3-Coder 30B-A3B abliterated derivative with a dedicated Qwen tool-call template.",
    hardwareNotes: "High-memory optional download. The Q4 GGUF is about 18.7 GB before runtime/KV cache; it is not a fit for the default 12 GB VRAM / 16 GB RAM target. Consider a smaller quant or remote host.",
    notes: [
      "Ollama model ID: huihui_ai/qwen3-coder-abliterated:30b-a3b-instruct-q4_K_M.",
      "The standalone GGUF Q4_K_M is published by mradermacher at about 18.7 GB; pin an exact revision and SHA-256 before enabling direct GGUF installation.",
      "Use the Qwen3-Coder renderer/parser or the matching chat template for reliable tool calls.",
      "Wicked730 v0.0.6 is a persona/configuration and learning pipeline; its repository states that no model weights have been trained there yet."
    ],
  },
  {
    id: "wicked730-deep-family",
    name: "Wicked730-Deep — Reasoning",
    family: "deepseek-distill",
    tasks: ["reasoning", "coding", "instruct"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0"],
    parametersBillions: 32,
    modelSizes: ["32B", "14B fallback"],
    quantizedSizeGB: 20,
    contextLength: 131072,
    recommendedContext: 32768,
    modelIds: ["huihui_ai/deepseek-r1-abliterated:32b", "huihui_ai/deepseek-r1-abliterated:14b"],
    licenseSummary: "Derivative license needs verification against the exact DeepSeek-R1 distill and Qwen base terms before redistribution.",
    sources: ["ollama"],
    description: "Wicked730's reasoning specialist for research, planning, math, and architecture analysis.",
    hardwareNotes: "The 32B quant is about 20 GB and is not suitable for the default desktop hardware. The repository lists a 14B fallback around 9 GB; test its actual memory use at 8K–32K context.",
    notes: [
      "The 32B Ollama tag is huihui_ai/deepseek-r1-abliterated:32b; the repository also lists a 14B fallback.",
      "Tool calling is not asserted for this model; validate structured output before assigning it to tool-executing agents.",
      "Keep this as an optional reasoning specialist, not the default coding model."
    ],
  },
  {
    id: "wicked730-vision-family",
    name: "Wicked730-Vision — Images & Documents",
    family: "qwen-vl",
    tasks: ["vision", "general", "instruct"],
    quantizations: ["Q4_K_M", "Q5_K_M", "Q8_0"],
    parametersBillions: 7,
    modelSizes: ["7B", "Q4 about 6 GB (repository estimate)"],
    quantizedSizeGB: 6,
    contextLength: 125000,
    recommendedContext: 32768,
    modelIds: ["huihui_ai/qwen2.5-vl-abliterated:7b"],
    licenseSummary: "Apache-2.0 declared by the upstream abliterated model; retain Qwen and huihui attribution.",
    sources: ["ollama", "llama.cpp"],
    description: "Wicked730's visual specialist for screenshots, UI review, diagrams, and document/OCR workflows.",
    hardwareNotes: "Best first Wicked730-family model to test on a 12 GB GPU. Start at 32K context and verify the selected runtime's multimodal support and memory use.",
    notes: [
      "Ollama model ID: huihui_ai/qwen2.5-vl-abliterated:7b.",
      "The upstream card says the text portion was abliterated; the vision portion was not.",
      "Confirm that the selected llama.cpp build supports the required multimodal projector and image input path before using a GGUF artifact."
    ],
  },
];

export function findLocalModels(task?: ModelTask): LocalModelPreset[] {
  return LOCAL_MODEL_CATALOG.filter((model) => !task || model.tasks.includes(task));
}
