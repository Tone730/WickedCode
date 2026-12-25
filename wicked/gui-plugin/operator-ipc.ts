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

const JournalEvent = Schema.Struct({
  id: Schema.String,
  timestamp: Schema.String,
  kind: Schema.String,
  status: Schema.String,
  title: Schema.String,
  summary: Schema.optional(Schema.String),
  workspace: Schema.optional(Schema.String),
  tool: Schema.optional(Schema.String),
  target: Schema.optional(Schema.String),
  durationMs: Schema.optional(Schema.Number),
  risk: Schema.optional(Schema.String),
  approval: Schema.optional(Schema.String),
  artifactIds: Schema.optional(Schema.Array(Schema.String)),
});

const InstalledModel = Schema.Struct({
  id: Schema.String,
  displayName: Schema.String,
  path: Schema.String,
  sizeBytes: Schema.Number,
});
const LlamaServerState = Schema.Struct({
  running: Schema.Boolean,
  port: Schema.Number,
  modelId: Schema.String,
  executable: Schema.String,
  log: Schema.String,
});
export const OperatorIpc = Ipc.define({
  id: "wicked.agent-router.operator",
  state: Schema.Struct({
    workspaceRoot: Schema.String,
    active: Schema.Boolean,
  }),
  methods: {
    chooseWorkspace: { output: Schema.String },
    listTaskTemplates: { output: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, description: Schema.String, stepCount: Schema.Number, updatedAt: Schema.String })) },
    readTaskTemplate: { input: Schema.Struct({ id: Schema.String }), output: Schema.String },
    saveTaskTemplate: { input: Schema.Struct({ id: Schema.String, serialized: Schema.String }), output: Schema.Struct({ id: Schema.String, name: Schema.String, description: Schema.String, stepCount: Schema.Number, updatedAt: Schema.String }) },
    deleteTaskTemplate: { input: Schema.Struct({ id: Schema.String }), output: Schema.Boolean },
    prepareTaskTemplate: { input: Schema.Struct({ serialized: Schema.String }), output: Schema.String },
    listTaskPlans: { output: Schema.Array(Schema.Struct({ id: Schema.String, goal: Schema.String, status: Schema.String, stepCount: Schema.Number, completedSteps: Schema.Number, updatedAt: Schema.String })) },
    readTaskPlan: { input: Schema.Struct({ id: Schema.String }), output: Schema.String },
    deleteTaskPlan: { input: Schema.Struct({ id: Schema.String }), output: Schema.Boolean },
    startTaskPlan: { input: Schema.Struct({ id: Schema.String }), output: Schema.String },
    cancelTaskPlan: { output: Schema.Boolean },
    isTaskPlanRunning: { output: Schema.Boolean },
    listWorkspaceFiles: {
      input: Schema.Struct({ path: Schema.optional(Schema.String) }),
      output: Schema.Array(Schema.String),
    },
    readTextFile: {
      input: Schema.Struct({ path: Schema.String }),
      output: Schema.Struct({ path: Schema.String, content: Schema.String, sizeBytes: Schema.Number, sha256: Schema.String }),
    },
    writeTextFile: {
      input: Schema.Struct({ path: Schema.String, content: Schema.String, expectedSha256: Schema.String }),
      output: Schema.Struct({ path: Schema.String, sizeBytes: Schema.Number, recoveryId: Schema.String, sha256: Schema.String }),
    },
    listFileRecovery: { output: Schema.Array(Schema.Struct({ id: Schema.String, path: Schema.String, beforeSha256: Schema.String, afterSha256: Schema.String, backupArtifactId: Schema.String, createdAt: Schema.String, byteLength: Schema.Number })) },
    restoreFileRecovery: { input: Schema.Struct({ id: Schema.String }), output: Schema.Struct({ path: Schema.String, undoId: Schema.String, sha256: Schema.String }) },
    pruneExpiredFileRecovery: { output: Schema.Number },
    createTextFile: {
      input: Schema.Struct({ path: Schema.String, content: Schema.String }),
      output: Schema.Struct({ path: Schema.String, sizeBytes: Schema.Number }),
    },
    getActionHistory: { output: Schema.Array(JournalEvent) },
    exportActionHistory: { output: Schema.String },
    clearActionHistory: { output: Schema.Boolean },
    getAccessibilitySnapshot: { output: Schema.String },
    getWindowsUiaControlState: { output: Schema.Boolean },
    enableWindowsUiaControl: { output: Schema.Boolean },
    emergencyStopWindowsUia: { output: Schema.Boolean },
    executeWindowsUiaAction: {
      input: Schema.Struct({
        snapshotId: Schema.String,
        ref: Schema.String,
        action: Schema.String,
      }),
      output: Schema.Struct({ status: Schema.String, reason: Schema.optional(Schema.String) }),
    },
    listScreenDisplays: {
      output: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, width: Schema.Number, height: Schema.Number, primary: Schema.Boolean })),
    },
    confirmScreenShare: {
      input: Schema.Struct({ displayLabel: Schema.String, width: Schema.Number, height: Schema.Number, sessionTitle: Schema.String }),
      output: Schema.Boolean,
    },
    capturePrimaryScreen: {
      input: Schema.Struct({ displayId: Schema.optional(Schema.String) }),
      output: Schema.Struct({ dataUrl: Schema.String, width: Schema.Number, height: Schema.Number, capturedAt: Schema.String, displayId: Schema.String, displayLabel: Schema.String }),
    },
    getSystemDiagnostics: {
      output: Schema.Struct({
        os: Schema.String,
        cpuModel: Schema.String,
        logicalCores: Schema.Number,
        totalMemoryGiB: Schema.Number,
        freeMemoryGiB: Schema.Number,
        workspaceDiskTotalGiB: Schema.optional(Schema.Number),
        workspaceDiskFreeGiB: Schema.optional(Schema.Number),
        gpuName: Schema.String,
        gpuVendor: Schema.String,
        gpuMemoryGiB: Schema.optional(Schema.Number),
        backendCandidates: Schema.Array(Schema.String),
        diagnostics: Schema.Array(Schema.Struct({ probe: Schema.String, ok: Schema.Boolean, detail: Schema.String })),
      }),
    },
    attachFiles: { output: Schema.Array(Attachment) },
    readMediaPreview: {
      input: Schema.Struct({ path: Schema.String }),
      output: Schema.Struct({ dataUrl: Schema.String, mimeType: Schema.String, sizeBytes: Schema.Number }),
    },
    runCommand: { input: CommandRequest, output: CommandResult },
    listInstalledModels: { output: Schema.Array(InstalledModel) },
    getLlamaServerState: { output: LlamaServerState },
    startLlamaServer: {
      input: Schema.Struct({ modelId: Schema.String, port: Schema.Number, contextSize: Schema.Number, gpuLayers: Schema.Number }),
      output: LlamaServerState,
    },
    stopLlamaServer: { output: LlamaServerState },
    configureRecommendedBackgroundTeachers: { output: Schema.String },
    getBackgroundTeacherPreferences: { output: Schema.String },
    saveBackgroundTeacherPreferences: {
      input: Schema.Struct({ serialized: Schema.String }),
      output: Schema.String,
    },
    getBackgroundTeacherStatus: { output: Schema.String },
    startBackgroundTeachers: { output: Schema.String },
    pauseBackgroundTeachers: { output: Schema.String },
    resumeBackgroundTeachers: { output: Schema.String },
    stopBackgroundTeachers: { output: Schema.String },
    listStudentTrainingCheckpoints: { output: Schema.String },
    getStudentCheckpointDownloadStatus: { output: Schema.String },
    startStudentCheckpointDownload: {
      input: Schema.Struct({ checkpointId: Schema.String }),
      output: Schema.String,
    },
    cancelStudentCheckpointDownload: { output: Schema.Boolean },
    getStudentTrainingStatus: { output: Schema.String },
    checkStudentTrainingReadiness: { output: Schema.String },
    startStudentTraining: { output: Schema.String },
    cancelStudentTraining: { output: Schema.Boolean },
  },
});
