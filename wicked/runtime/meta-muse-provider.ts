export type MetaMuseApiSurface = "responses" | "chat-completions" | "anthropic-messages";

export interface MetaMuseModelProfile {
  id: string;
  family: "wonder" | "spark" | "ember" | "image" | "voice-transcribe";
  role: "coding-reasoning" | "agentic-general" | "efficient-execution" | "image-generation" | "speech-transcription";
  contextTokens?: number;
  maxOutputTokens?: number;
  inputModalities: readonly ("text" | "image" | "pdf" | "video" | "audio")[];
  outputModalities: readonly ("text" | "image" | "audio")[];
  availability: "preview" | "published";
  recommendedSurfaces: readonly MetaMuseApiSurface[];
}

export interface MetaMuseProviderProfile {
  id: "meta-muse";
  label: "Meta Model API (Muse)";
  openAiBaseUrl: "https://api.meta.ai/v1";
  anthropicBaseUrl: "https://api.meta.ai";
  authentication: "bearer-secret-reference";
  environmentVariable: "MODEL_API_KEY";
  surfaces: readonly MetaMuseApiSurface[];
  models: readonly MetaMuseModelProfile[];
  pricing: "live-provider-pricing";
  /** Provider/model controls generation behavior; Wicked must not silently rewrite responses. */
  contentHandling: "provider-and-model-controlled";
  responseTransformation: "passthrough";
  notes: readonly string[];
}

export const META_MUSE_PROVIDER_PROFILE: MetaMuseProviderProfile = {
  id: "meta-muse",
  label: "Meta Model API (Muse)",
  openAiBaseUrl: "https://api.meta.ai/v1",
  anthropicBaseUrl: "https://api.meta.ai",
  authentication: "bearer-secret-reference",
  environmentVariable: "MODEL_API_KEY",
  surfaces: ["responses", "chat-completions", "anthropic-messages"],
  pricing: "live-provider-pricing",
  contentHandling: "provider-and-model-controlled",
  responseTransformation: "passthrough",
  models: [
    {
      id: "muse-wonder-1.0",
      family: "wonder",
      role: "coding-reasoning",
      contextTokens: 1_048_576,
      inputModalities: ["text", "image", "pdf", "video"],
      outputModalities: ["text"],
      availability: "preview",
      recommendedSurfaces: ["responses", "chat-completions"],
    },
    {
      id: "muse-spark-1.3",
      family: "spark",
      role: "agentic-general",
      contextTokens: 1_048_576,
      maxOutputTokens: 131_072,
      inputModalities: ["text", "image", "pdf", "video"],
      outputModalities: ["text"],
      availability: "published",
      recommendedSurfaces: ["responses", "chat-completions"],
    },
    {
      id: "muse-spark-1.2",
      family: "spark",
      role: "agentic-general",
      contextTokens: 1_048_576,
      inputModalities: ["text"],
      outputModalities: ["text"],
      availability: "published",
      recommendedSurfaces: ["responses", "chat-completions"],
    },
    {
      id: "muse-spark-1.1",
      family: "spark",
      role: "agentic-general",
      contextTokens: 1_048_576,
      inputModalities: ["text"],
      outputModalities: ["text"],
      availability: "published",
      recommendedSurfaces: ["responses", "chat-completions"],
    },
    {
      id: "muse-ember-1.1",
      family: "ember",
      role: "efficient-execution",
      contextTokens: 1_048_576,
      maxOutputTokens: 524_288,
      inputModalities: ["text"],
      outputModalities: ["text"],
      availability: "published",
      recommendedSurfaces: ["responses", "chat-completions"],
    },
    {
      id: "muse-ember-1.0",
      family: "ember",
      role: "efficient-execution",
      contextTokens: 1_048_576,
      inputModalities: ["text", "image", "pdf"],
      outputModalities: ["text"],
      availability: "published",
      recommendedSurfaces: ["responses", "chat-completions"],
    },
    {
      id: "muse-image-1.0",
      family: "image",
      role: "image-generation",
      inputModalities: ["text", "image"],
      outputModalities: ["image"],
      availability: "published",
      recommendedSurfaces: ["responses"],
    },
    {
      id: "muse-voice-transcribe-1.0",
      family: "voice-transcribe",
      role: "speech-transcription",
      inputModalities: ["audio"],
      outputModalities: ["text"],
      availability: "published",
      recommendedSurfaces: ["responses"],
    },
  ],
  notes: [
    "Use the Responses API for video input and server-managed conversation state; Chat Completions is the broadest compatibility fallback.",
    "Muse Wonder is documented as preview; check current account entitlement before showing it as selectable.",
    "Model IDs and modality limits are a documentation snapshot; refresh live catalog and account availability before activation.",
    "Never store MODEL_API_KEY in project configuration or logs; resolve it through the host secret manager.",
    "Show live pricing and estimate spend before paid cloud requests; do not hard-code prices.",
  ],
};

export function findMetaMuseModel(id: string): MetaMuseModelProfile | undefined {
  return META_MUSE_PROVIDER_PROFILE.models.find(model => model.id === id);
}

export function metaMuseSurfaceForModel(model: MetaMuseModelProfile, preferred?: MetaMuseApiSurface): MetaMuseApiSurface {
  if (preferred && model.recommendedSurfaces.includes(preferred)) return preferred;
  return model.recommendedSurfaces[0]!;
}

export function supportsMetaMuseVideoInput(model: MetaMuseModelProfile, surface: MetaMuseApiSurface): boolean {
  return surface === "responses" && model.inputModalities.includes("video");
}

export function isMetaMuseConversationalModel(model: MetaMuseModelProfile): boolean {
  return model.family === "wonder" || model.family === "spark" || model.family === "ember";
}
