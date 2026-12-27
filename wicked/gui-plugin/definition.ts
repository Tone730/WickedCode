import { Schema } from "effect";
import { Store } from "@opencode/plugin/gui";

const ModelReference = Schema.Struct({
  provider: Schema.String,
  modelId: Schema.String,
  baseUrl: Schema.optional(Schema.String),
});
const AssignmentSchema = Schema.Struct({
  primary: ModelReference,
  fallback: Schema.optional(ModelReference),
  temperature: Schema.optional(Schema.Number),
  maxOutputTokens: Schema.optional(Schema.Number),
});
const AssignmentsSchema = Schema.Struct({
  orchestrator: Schema.optional(AssignmentSchema),
  planner: Schema.optional(AssignmentSchema),
  coder: Schema.optional(AssignmentSchema),
  reviewer: Schema.optional(AssignmentSchema),
  debugger: Schema.optional(AssignmentSchema),
  researcher: Schema.optional(AssignmentSchema),
  tester: Schema.optional(AssignmentSchema),
  documentation: Schema.optional(AssignmentSchema),
  "game-developer": Schema.optional(AssignmentSchema),
  "roblox-luau": Schema.optional(AssignmentSchema),
  fivem: Schema.optional(AssignmentSchema),
  "game-security": Schema.optional(AssignmentSchema),
});

export const definition = {
  stores: {
    assignments: Store.global(AssignmentsSchema, {}),
    backgroundTheme: Store.global(Schema.Struct({ value: Schema.Union([Schema.Literal("cyberpunk"), Schema.Literal("wicked-fire"), Schema.Literal("wicked-mono"), Schema.Literal("aurora-drift"), Schema.Literal("neon-rain"), Schema.Literal("orbit-lines"), Schema.Literal("ember-flow"), Schema.Literal("deep-space"), Schema.Literal("liquid-glass"), Schema.Literal("monochrome-pulse"), Schema.Literal("minimal-grid")]) }), { value: "cyberpunk" }),
    promptLibrary: Store.global(Schema.Struct({ templates: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, category: Schema.Union([Schema.Literal("image"), Schema.Literal("video"), Schema.Literal("audio"), Schema.Literal("voice"), Schema.Literal("editing"), Schema.Literal("general")]), prompt: Schema.String, tags: Schema.Array(Schema.String), favorite: Schema.Boolean, updatedAt: Schema.Number })) }), { templates: [] }),
    comfyUiWorkflowLibrary: Store.global(Schema.Struct({ workflows: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, source: Schema.String, updatedAt: Schema.Number })) }), { workflows: [] }),
    comfyUiModelResourceProfiles: Store.global(Schema.Struct({ profiles: Schema.Array(Schema.Struct({
      model: Schema.String,
      estimatedVramGiB: Schema.optional(Schema.Number),
      estimatedRamGiB: Schema.optional(Schema.Number),
      updatedAt: Schema.Number,
    })) }), { profiles: [] }),
    mediaRenderHistory: Store.global(Schema.Struct({ records: Schema.Array(Schema.Struct({ id: Schema.String, outputPath: Schema.String, state: Schema.Union([Schema.Literal("completed"), Schema.Literal("failed")]), quality: Schema.Union([Schema.Literal("passed"), Schema.Literal("failed"), Schema.Literal("not-inspected")]), availability: Schema.optional(Schema.Union([Schema.Literal("available"), Schema.Literal("missing"), Schema.Literal("unknown")])), summary: Schema.String, createdAt: Schema.Number, durationSeconds: Schema.Number })) }), { records: [] }),
    captionStyleLibrary: Store.global(Schema.Struct({ presets: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, description: Schema.String, maxWordsPerCue: Schema.Number, maxCueSeconds: Schema.Number, maxCharactersPerCue: Schema.Number, breakOnPunctuation: Schema.Boolean, includeSpeakerLabels: Schema.Boolean, fontName: Schema.String, fontSize: Schema.Number, alignment: Schema.Number, outline: Schema.Number, shadow: Schema.Number, marginVertical: Schema.Number })) }), { presets: [] }),
    transcriptSpeakerProfiles: Store.global(Schema.Struct({ profiles: Schema.Array(Schema.Struct({ id: Schema.String, displayName: Schema.String, role: Schema.optional(Schema.String), color: Schema.optional(Schema.String), voiceNotes: Schema.optional(Schema.String) })) }), { profiles: [] }),
  },
};
