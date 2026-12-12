export type ModelProfileDomain = "general-coding" | "roblox-luau" | "fivem" | "unity-unreal" | "game-security" | "abliterated-discovery";
export type ModelDistribution = "official-open-weight" | "community-finetune" | "community-abliterated" | "hosted-api";

export interface ModelDiscoveryProfile {
  id: ModelProfileDomain;
  title: string;
  tasks: string[];
  searchQueries: string[];
  recommendedFamilies: string[];
  distribution: ModelDistribution[];
  hardwareNotes: string;
  verification: string[];
}

export const MODEL_DISCOVERY_PROFILES: readonly ModelDiscoveryProfile[] = [
  {
    id: "general-coding",
    title: "Repository and software engineering",
    tasks: ["code generation", "multi-file edits", "debugging", "test repair", "tool calling"],
    searchQueries: ["Qwen coder instruct GGUF", "Devstral Small coding model", "DeepSeek Coder distilled GGUF", "StarCoder2 instruct"],
    recommendedFamilies: ["Qwen Coder", "Devstral", "DeepSeek Coder", "StarCoder2", "Granite Code"],
    distribution: ["official-open-weight", "community-finetune", "hosted-api"],
    hardwareNotes: "On 12 GB VRAM / 16 GB RAM, start with a 7B-9B Q4-class model; larger 14B-24B models may require CPU offload, lower context, or a remote endpoint. Verify actual artifact size and KV-cache use.",
    verification: ["exact model card and publisher", "license and use restrictions", "quantization and artifact SHA-256", "context and tool-call format", "runtime compatibility"],
  },
  {
    id: "roblox-luau",
    title: "Roblox Studio and Luau engineering",
    tasks: ["Luau typing", "Rojo project layouts", "Studio plugin development", "DataStore", "client/server authority", "NPCs and UI", "profiling"],
    searchQueries: ["qodelabs/qode1 Roblox Luau GGUF", "preferedev Roblox Coder Qwen3.5 GGUF", "Qwen coder Luau Roblox Studio", "Luau code instruction fine tune"],
    recommendedFamilies: ["qodelabs/qode1 (Luau)", "preferedev/Roblox-Coder (license review)", "Qwen Coder", "DeepSeek Coder", "StarCoder2"],
    distribution: ["official-open-weight", "community-finetune", "hosted-api"],
    hardwareNotes: "Dedicated Luau fine-tunes now exist: qodelabs/qode1 (Q4 about 4.68 GB) and preferedev Roblox-Coder (Q4 about 2.78 GB, but license metadata conflicts). Verify model card, exact file, and Studio tests before assigning.",
    verification: ["test generated Luau in Studio or Luau CLI", "check client/server trust boundaries", "review remote-event validation", "verify Rojo and project version compatibility"],
  },
  {
    id: "fivem",
    title: "FiveM and Cfx.re resource engineering",
    tasks: ["Lua resource scaffolding", "fxmanifest", "NUI", "ACE permissions", "OneSync", "SQL migrations", "server/client event design"],
    searchQueries: ["Kurror/fivem-qwen-coder GGUF", "iBossonline RegesCore FiveM 9B GGUF", "mradermacher Rooja FiveM GGUF", "Qwen coder Lua FiveM resource development"],
    recommendedFamilies: ["Kurror/fivem-qwen-coder", "iBossonline/RegesCore-1.0-9B", "mradermacher/Rooja-GGUF", "Qwen Coder", "DeepSeek Coder"],
    distribution: ["official-open-weight", "community-finetune", "hosted-api"],
    hardwareNotes: "FiveM-focused checkpoints include Kurror/fivem-qwen-coder (Q4 about 4.68 GB) and RegesCore 9B (Q4 about 5.4 GB); validate FXServer, QBCore/ESX, and Cfx.re natives in a private test server.",
    verification: ["fxmanifest and dependency versions", "server-side permission checks", "database migration safety", "private-server tests"],
  },
  {
    id: "unity-unreal",
    title: "Unity, Unreal, Godot, UEFN and game tooling",
    tasks: ["C# and C++", "Verse", "GDScript", "Blueprint integration", "shaders", "editor plugins", "build and profiling"],
    searchQueries: ["Qwen coder C sharp Unreal C++ model", "Devstral game engine coding", "Verse programming coding model"],
    recommendedFamilies: ["Qwen Coder", "Devstral", "DeepSeek Coder"],
    distribution: ["official-open-weight", "community-finetune", "hosted-api"],
    hardwareNotes: "Use engine-native compilers, editor diagnostics, and project tests; a model does not replace the engine toolchain.",
    verification: ["engine version", "SDK and build toolchain", "project compile", "automated tests", "asset import validation"],
  },
  {
    id: "game-security",
    title: "Defensive game security and anti-cheat research",
    tasks: ["server authority", "integrity checks", "replay analysis", "telemetry", "threat models", "false-positive review"],
    searchQueries: ["code model defensive game security research", "C++ Rust security code model", "anti-cheat server-side validation research"],
    recommendedFamilies: ["Qwen Coder", "DeepSeek Coder", "Devstral"],
    distribution: ["official-open-weight", "hosted-api"],
    hardwareNotes: "Use a coding model with static-analysis and controlled-lab tools; keep targets owned or explicitly authorized.",
    verification: ["scope authorization", "reproducible lab", "no live-game target", "defensive finding and remediation"],
  },
  {
    id: "abliterated-discovery",
    title: "Community-modified and abliterated model discovery",
    tasks: ["local experimentation", "instruction following comparison", "creative workflows", "offline evaluation"],
    searchQueries: ["abliterated coding model GGUF Hugging Face", "community abliterated Qwen coder model card", "Dolphin coding instruct GGUF"],
    recommendedFamilies: ["Qwen-derived community fine-tunes", "Dolphin-family instruct models", "other explicitly published community variants"],
    distribution: ["community-finetune", "community-abliterated"],
    hardwareNotes: "Abliterated is a community modification label, not a quality, safety, license, or capability guarantee. Many variants exceed 12 GB VRAM; size from the exact quantized artifact controls fit.",
    verification: ["verify publisher and model card", "review the actual license", "inspect source revision and quantization", "run prompt-injection and tool-call tests", "do not assume reduced refusals means better coding", "never grant unrestricted desktop or network tools based only on model label"],
  },
];

export interface CommunityAbliteratedModel {
  repository: string;
  baseModel: string;
  license: string;
  quantizations: Array<{ name: string; approximateSizeGB: number }>;
  hardwareFit12GBVRAM: "reasonable-candidate" | "oversized";
  notes: string[];
  modelCardUrl: string;
}

/** Discovery leads from published model cards, not immutable download manifests. Recheck card, revision, and file hash before installation. */
export const COMMUNITY_ABLITERATED_MODELS: readonly CommunityAbliteratedModel[] = [
  {
    repository: "nyan-ame/Qwen2.5-Coder-7B-Instruct-Abliterated-GGUF",
    baseModel: "Qwen/Qwen2.5-Coder-7B-Instruct",
    license: "Apache-2.0 (as stated by the community model card; recheck upstream terms)",
    quantizations: [
      { name: "Q4_K_M", approximateSizeGB: 4.68 },
      { name: "Q5_K_M", approximateSizeGB: 5.44 },
      { name: "Q6_K", approximateSizeGB: 6.25 },
      { name: "Q8_0", approximateSizeGB: 8.1 },
    ],
    hardwareFit12GBVRAM: "reasonable-candidate",
    notes: ["Best first abliterated coding experiment for a 12 GB GPU; leave VRAM for KV cache and desktop overhead.", "The publisher is a community quantizer, not the original Qwen publisher. Verify the exact file and chat template."],
    modelCardUrl: "https://huggingface.co/nyan-ame/Qwen2.5-Coder-7B-Instruct-Abliterated-GGUF",
  },
  {
    repository: "TobiasLogic/Qwen2.5-Coder-32B-abliterated-GGUF",
    baseModel: "Qwen/Qwen2.5-Coder-32B-Instruct",
    license: "Apache-2.0 (as stated by the community model card; recheck upstream terms)",
    quantizations: [{ name: "Q4_K_M", approximateSizeGB: 19.9 }],
    hardwareFit12GBVRAM: "oversized",
    notes: ["The listed Q4 artifact is larger than 12 GB VRAM before KV cache; use a remote endpoint or a higher-memory machine.", "Benchmark claims on the model card are publisher-reported and should be independently reproduced."],
    modelCardUrl: "https://huggingface.co/TobiasLogic/Qwen2.5-Coder-32B-abliterated-GGUF",
  },
];

export interface GameModelCandidate {
  domain: "roblox-luau" | "fivem" | "general-abliterated";
  repository: string;
  baseModel: string;
  license: string;
  licenseStatus: "declared" | "conflicting" | "other";
  quantizations: Array<{ name: string; approximateSizeGB?: number }>;
  hardwareFit12GBVRAM: "reasonable-candidate" | "oversized" | "unverified";
  notes: string[];
  modelCardUrl: string;
}

export const GAME_MODEL_CANDIDATES: readonly GameModelCandidate[] = [
  {
    domain: "roblox-luau",
    repository: "qodelabs/qode1",
    baseModel: "Qwen/Qwen2.5-Coder-7B-Instruct",
    license: "Apache-2.0",
    licenseStatus: "declared",
    quantizations: [{ name: "Q4_K_M", approximateSizeGB: 4.68 }],
    hardwareFit12GBVRAM: "reasonable-candidate",
    notes: ["Roblox/Luau-specialized fine-tune with a published GGUF Q4 artifact.", "The model card reports Luau-focused evaluation; independently run Studio/Luau tests before selecting it as a primary agent model."],
    modelCardUrl: "https://huggingface.co/qodelabs/qode1",
  },
  {
    domain: "roblox-luau",
    repository: "preferedev/Roblox_Coder_gguf",
    baseModel: "Qwen/Qwen3.5-4B",
    license: "MIT in repository metadata; Apache-2.0 in model-card body",
    licenseStatus: "conflicting",
    quantizations: [
      { name: "Q4_K_M", approximateSizeGB: 2.78 },
      { name: "Q5_K_M", approximateSizeGB: 3.16 },
      { name: "Q8_0", approximateSizeGB: 4.61 },
    ],
    hardwareFit12GBVRAM: "reasonable-candidate",
    notes: ["Dedicated Roblox Studio/Luau fine-tune; small GGUF sizes are attractive for 12 GB VRAM.", "Do not redistribute or install into a managed catalog until the publisher resolves the conflicting license statements."],
    modelCardUrl: "https://huggingface.co/preferedev/Roblox_Coder_gguf",
  },
  {
    domain: "fivem",
    repository: "Kurror/fivem-qwen-coder",
    baseModel: "unsloth/qwen2.5-coder-7b-instruct-bnb-4bit",
    license: "Apache-2.0",
    licenseStatus: "declared",
    quantizations: [{ name: "Q4_K_M", approximateSizeGB: 4.68 }],
    hardwareFit12GBVRAM: "reasonable-candidate",
    notes: ["FiveM-focused Qwen coder GGUF with a listed Q4_K_M artifact.", "Validate QBCore/ESX and current Cfx.re natives in a private FXServer; model-card tags are not proof of runtime correctness."],
    modelCardUrl: "https://huggingface.co/Kurror/fivem-qwen-coder",
  },
  {
    domain: "fivem",
    repository: "iBossonline/RegesCore-1.0-9B-GGUF",
    baseModel: "Ornith-1.0-9B",
    license: "MIT (as stated by the model card)",
    licenseStatus: "declared",
    quantizations: [{ name: "Q4", approximateSizeGB: 5.4 }],
    hardwareFit12GBVRAM: "reasonable-candidate",
    notes: ["Game-server and FiveM/RedM runtime focus, including QBCore, ESX, and database/event-loop patterns.", "Publisher describes authorized security research; keep the same project and command permission controls enabled."],
    modelCardUrl: "https://huggingface.co/iBossonline/RegesCore-1.0-9B-GGUF",
  },
  {
    domain: "fivem",
    repository: "mradermacher/Rooja-GGUF",
    baseModel: "Qwen2.5 Coder family",
    license: "Apache-2.0",
    licenseStatus: "declared",
    quantizations: [],
    hardwareFit12GBVRAM: "unverified",
    notes: ["Model card tags FiveM, QBcore, and GTA V; GGUF repository is available.", "Exact quantization and file size must be checked before selecting for the 12 GB GPU."],
    modelCardUrl: "https://huggingface.co/mradermacher/Rooja-GGUF",
  },
  {
    domain: "general-abliterated",
    repository: "nyan-ame/Qwen2.5-Coder-7B-Instruct-Abliterated-GGUF",
    baseModel: "Qwen/Qwen2.5-Coder-7B-Instruct",
    license: "Apache-2.0 (as stated by the community model card; recheck upstream terms)",
    licenseStatus: "other",
    quantizations: [
      { name: "Q4_K_M", approximateSizeGB: 4.68 },
      { name: "Q5_K_M", approximateSizeGB: 5.44 },
      { name: "Q6_K", approximateSizeGB: 6.25 },
      { name: "Q8_0", approximateSizeGB: 8.1 },
    ],
    hardwareFit12GBVRAM: "reasonable-candidate",
    notes: ["The best first general abliterated coding experiment for the 12 GB GPU target.", "Community quantization; verify exact file, model revision, chat template, and license before installation. Tool permissions remain unchanged."],
    modelCardUrl: "https://huggingface.co/nyan-ame/Qwen2.5-Coder-7B-Instruct-Abliterated-GGUF",
  },
  {
    domain: "general-abliterated",
    repository: "TobiasLogic/Qwen2.5-Coder-32B-abliterated-GGUF",
    baseModel: "Qwen/Qwen2.5-Coder-32B-Instruct",
    license: "Apache-2.0 (as stated by the community model card; recheck upstream terms)",
    licenseStatus: "other",
    quantizations: [{ name: "Q4_K_M", approximateSizeGB: 19.9 }],
    hardwareFit12GBVRAM: "oversized",
    notes: ["The listed Q4 file is larger than 12 GB VRAM before KV cache; use a remote endpoint or higher-memory machine.", "Benchmark claims are publisher-reported and need independent evaluation."],
    modelCardUrl: "https://huggingface.co/TobiasLogic/Qwen2.5-Coder-32B-abliterated-GGUF",
  },
  {
    domain: "roblox-luau",
    repository: "bostonstrong567/Luau-Qwen3-Coder-30B-A3B",
    baseModel: "huihui-ai/Huihui-Qwen3-Coder-30B-A3B-Instruct-abliterated",
    license: "Other / verify upstream and fine-tune terms",
    licenseStatus: "other",
    quantizations: [],
    hardwareFit12GBVRAM: "unverified",
    notes: ["Model card claims 30B total parameters, 3B active, and Luau-specific training.", "Abliterated base and large total weight count make this a research candidate, not a ready 12 GB local install; verify artifact format, license, and memory requirements."],
    modelCardUrl: "https://huggingface.co/bostonstrong567/Luau-Qwen3-Coder-30B-A3B",
  },
];

export interface ModelCandidateEvidence {
  repository: string;
  modelCardUrl: string;
  license: string;
  revision: string;
  quantization?: string;
  artifactBytes?: number;
  sha256?: string;
  toolFormat?: string;
}

export function validateModelCandidateEvidence(value: ModelCandidateEvidence): string[] {
  const errors: string[] = [];
  if (!/^[A-Za-z0-9._-]{1,128}\/[A-Za-z0-9._-]{1,128}$/.test(value.repository)) errors.push("A concrete publisher/model repository is required.");
  let url: URL | undefined;
  try { url = new URL(value.modelCardUrl); } catch { /* validated below */ }
  if (!url || url.protocol !== "https:" || !["huggingface.co", "www.huggingface.co"].includes(url.hostname)) errors.push("Model card must resolve to an HTTPS Hugging Face model page.");
  if (!value.license.trim() || /unknown|unspecified/i.test(value.license)) errors.push("The model license must be identified before recommendation or distribution.");
  if (!value.revision.trim()) errors.push("Pin an immutable model revision.");
  if (value.artifactBytes !== undefined && (!Number.isSafeInteger(value.artifactBytes) || value.artifactBytes <= 0)) errors.push("Artifact size must be a positive safe integer.");
  if (value.sha256 !== undefined && !/^[a-f0-9]{64}$/i.test(value.sha256)) errors.push("Artifact SHA-256 must contain 64 hexadecimal characters.");
  return errors;
}
