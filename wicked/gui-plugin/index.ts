import { Schema } from "effect";
import { Plugin, Store } from "@opencode/plugin/gui";

const ModelReference = Schema.Struct({
  provider: Schema.String,
  modelId: Schema.String,
  baseUrl: Schema.optional(Schema.String),
});
const Assignment = Schema.Struct({
  primary: ModelReference,
  fallback: Schema.optional(ModelReference),
  temperature: Schema.optional(Schema.Number),
  maxOutputTokens: Schema.optional(Schema.Number),
});

const Assignments = Schema.Struct({
  orchestrator: Schema.optional(Assignment),
  planner: Schema.optional(Assignment),
  coder: Schema.optional(Assignment),
  reviewer: Schema.optional(Assignment),
  debugger: Schema.optional(Assignment),
  researcher: Schema.optional(Assignment),
  tester: Schema.optional(Assignment),
  documentation: Schema.optional(Assignment),
});

export default Plugin.define({
  stores: {
    assignments: Store.global(Assignments, {}),
  },
});
