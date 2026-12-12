import {
  validateAgentAssignments,
  type AgentModelAssignments,
} from "./model-assignment"

export interface AssignmentConfigResult {
  ok: boolean
  assignments?: AgentModelAssignments
  errors: string[]
}

/**
 * Parse persisted or imported assignment JSON at the trust boundary.
 * Never cast arbitrary JSON directly into runtime agent configuration.
 */
export function parseAgentAssignments(input: string): AssignmentConfigResult {
  let value: unknown
  try {
    value = JSON.parse(input)
  } catch {
    return { ok: false, errors: ["Assignment configuration is not valid JSON."] }
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, errors: ["Assignment configuration must be an object."] }
  }

  const errors = validateAgentAssignments(value as AgentModelAssignments)
  if (errors.length) return { ok: false, errors }

  return { ok: true, assignments: value as AgentModelAssignments, errors: [] }
}

export function serializeAgentAssignments(assignments: AgentModelAssignments): string {
  const errors = validateAgentAssignments(assignments)
  if (errors.length) throw new Error(`Invalid agent assignments: ${errors.join(" ")}`)
  return JSON.stringify(assignments, null, 2)
}
