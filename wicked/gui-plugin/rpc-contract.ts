import type { Rpc } from "@opencode/schema/rpc";

const ModelReference = {
  type: "object",
  additionalProperties: false,
  properties: {
    provider: { type: "string", minLength: 1, maxLength: 128 },
    modelId: { type: "string", minLength: 1, maxLength: 256 },
    baseUrl: { type: "string", minLength: 1, maxLength: 2048 },
  },
  required: ["provider", "modelId"],
} as const;

const Assignment = {
  type: "object",
  additionalProperties: false,
  properties: {
    primary: ModelReference,
    fallback: ModelReference,
    temperature: { type: "number", minimum: 0, maximum: 2 },
    maxOutputTokens: { type: "integer", minimum: 1 },
  },
  required: ["primary"],
} as const;

const Assignments = {
  type: "object",
  additionalProperties: false,
  properties: {
    orchestrator: Assignment,
    planner: Assignment,
    coder: Assignment,
    reviewer: Assignment,
    debugger: Assignment,
    researcher: Assignment,
    tester: Assignment,
    documentation: Assignment,
  },
} as const;

const Document = {
  type: "object",
  additionalProperties: false,
  properties: { assignments: Assignments },
  required: ["assignments"],
} as const;

/** Server-owned persistence bridge shared by the GUI and server plugin halves. */
export const AgentRouterRpc = {
  id: "wicked.agent-router",
  methods: {
    getAssignments: {
      input: { type: "object", additionalProperties: false, properties: {} },
      output: Document,
    },
    setAssignments: {
      input: Document,
      output: {
        type: "object",
        additionalProperties: false,
        properties: { saved: { type: "boolean" } },
        required: ["saved"],
      },
    },
  },
  events: {},
} satisfies Rpc.PortableDefinition;
