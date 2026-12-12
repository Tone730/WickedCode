import { Schema } from "effect";
import { Plugin, Store } from "@opencode/plugin/gui";

const ModelReference = Schema.Struct({
  provider: Schema.String,
  modelId: Schema.String,
});
const Assignment = Schema.Struct({
  primary: ModelReference,
  fallback: Schema.optional(ModelReference),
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
