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
    backgroundTheme: Store.global(Schema.Struct({ value: Schema.Union([Schema.Literal("cyberpunk"), Schema.Literal("wicked-fire"), Schema.Literal("wicked-mono")]) }), { value: "cyberpunk" }),
  },
};
