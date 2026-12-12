import { Schema } from "effect";
import { Ipc } from "@opencode/plugin/gui";

const CommandRequest = Schema.Struct({
  executable: Schema.String,
  args: Schema.Array(Schema.String),
  cwd: Schema.String,
  purpose: Schema.String,
});
const CommandResult = Schema.Struct({
  status: Schema.String,
  risk: Schema.String,
  approval: Schema.String,
  reason: Schema.String,
  exitCode: Schema.optional(Schema.Number),
  stdout: Schema.optional(Schema.String),
  stderr: Schema.optional(Schema.String),
  durationMs: Schema.optional(Schema.Number),
});
const Attachment = Schema.Struct({
  name: Schema.String,
  relativePath: Schema.String,
  kind: Schema.String,
  extraction: Schema.String,
  sizeBytes: Schema.Number,
  warnings: Schema.Array(Schema.String),
});

export const OperatorIpc = Ipc.define({
  id: "wicked.agent-router.operator",
  state: Schema.Struct({
    workspaceRoot: Schema.String,
    active: Schema.Boolean,
  }),
  methods: {
    chooseWorkspace: { output: Schema.String },
    listWorkspaceFiles: {
      input: Schema.Struct({ path: Schema.optional(Schema.String) }),
      output: Schema.Array(Schema.String),
    },
    attachFiles: { output: Schema.Array(Attachment) },
    runCommand: { input: CommandRequest, output: CommandResult },
  },
});
