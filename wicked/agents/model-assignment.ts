/**
 * Provider-neutral model routing for Wicked Code's specialized agents.
 * Assignments are configuration only; runtime adapters remain responsible
 * for checking provider availability and model capabilities before launch.
 */

export type AgentRole =
  | "orchestrator"
  | "planner"
  | "coder"
  | "reviewer"
  | "debugger"
  | "researcher"
  | "tester"
  | "documentation"

export type ModelProvider =
  | "ollama"
  | "lmstudio"
  | "llamacpp"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "custom"

export interface ModelReference {
  provider: ModelProvider
  modelId: string
  baseUrl?: string
}

export interface AgentModelAssignment {
  primary: ModelReference
  fallback?: ModelReference
  temperature?: number
  maxOutputTokens?: number
}

export type AgentModelAssignments = Partial<Record<AgentRole, AgentModelAssignment>>

const roles: readonly AgentRole[] = [
  "orchestrator",
  "planner",
  "coder",
  "reviewer",
  "debugger",
  "researcher",
  "tester",
  "documentation",
]

export function validateModelReference(reference: ModelReference): string[] {
  const errors: string[] = []
  if (!reference.modelId.trim() || reference.modelId.length > 256) {
    errors.push("Model ID must contain 1–256 characters.")
  }
  if (reference.baseUrl) {
    try {
      const url = new URL(reference.baseUrl)
      if (!["http:", "https:"].includes(url.protocol)) errors.push("Provider URL must use HTTP or HTTPS.")
      if (url.username || url.password) errors.push("Credentials must not be embedded in provider URLs.")
    } catch {
      errors.push("Provider URL is invalid.")
    }
  }
  return errors
}

export function validateAgentAssignments(assignments: AgentModelAssignments): string[] {
  const errors: string[] = []
  for (const [role, assignment] of Object.entries(assignments)) {
    if (!roles.includes(role as AgentRole)) {
      errors.push(`Unknown agent role: ${role}`)
      continue
    }
    errors.push(...validateModelReference(assignment.primary).map((error) => `${role} primary: ${error}`))
    if (assignment.fallback) {
      errors.push(...validateModelReference(assignment.fallback).map((error) => `${role} fallback: ${error}`))
    }
    if (assignment.temperature !== undefined && (!Number.isFinite(assignment.temperature) || assignment.temperature < 0 || assignment.temperature > 2)) {
      errors.push(`${role}: temperature must be between 0 and 2.`)
    }
    if (assignment.maxOutputTokens !== undefined && (!Number.isSafeInteger(assignment.maxOutputTokens) || assignment.maxOutputTokens < 1)) {
      errors.push(`${role}: maxOutputTokens must be a positive safe integer.`)
    }
  }
  return errors
}

export function resolveAgentModel(
  role: AgentRole,
  assignments: AgentModelAssignments,
  isAvailable: (reference: ModelReference) => boolean,
): ModelReference | undefined {
  const assignment = assignments[role]
  if (!assignment) return undefined
  if (isAvailable(assignment.primary)) return assignment.primary
  if (assignment.fallback && isAvailable(assignment.fallback)) return assignment.fallback
  return undefined
}
