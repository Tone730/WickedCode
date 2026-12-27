/**
 * Provider-neutral model routing for Wicked Code's specialized agents.
 * Assignments are configuration only; runtime adapters check availability and capabilities before launch.
 */
export type AgentRole = "orchestrator" | "planner" | "coder" | "reviewer" | "debugger" | "researcher" | "tester" | "documentation" | "game-developer" | "roblox-luau" | "fivem" | "game-security" | "explorer" | "refactor" | "executor"
export type ModelProvider = "ollama" | "lmstudio" | "llamacpp" | "openai" | "anthropic" | "openrouter" | "custom" | (string & {})

export interface ModelReference {
  provider: ModelProvider
  modelId: string
  baseUrl?: string
}
export interface AgentModelAssignment {
  primary: ModelReference
  /** Ordered fallback candidates. Legacy `fallback` remains supported and is tried first. */
  fallback?: ModelReference
  fallbacks?: ModelReference[]
  temperature?: number
  maxOutputTokens?: number
}
export type AgentModelAssignments = Partial<Record<AgentRole, AgentModelAssignment>>

const roles: readonly AgentRole[] = ["orchestrator", "planner", "coder", "reviewer", "debugger", "researcher", "tester", "documentation", "game-developer", "roblox-luau", "fivem", "game-security", "explorer", "refactor", "executor"]

export function validateModelReference(reference: ModelReference): string[] {
  const errors: string[] = []
  if (!reference || typeof reference !== "object" || Array.isArray(reference)) return ["Model reference must be an object."]
  if (typeof reference.provider !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(reference.provider)) errors.push("Model provider ID must be a safe 1–128 character identifier.")
  if (typeof reference.modelId !== "string" || !reference.modelId.trim() || reference.modelId.length > 256) {
    errors.push("Model ID must contain 1–256 characters.")
  }
  if (reference.baseUrl !== undefined) {
    if (typeof reference.baseUrl !== "string" || !reference.baseUrl.trim()) {
      errors.push("Provider URL must be a non-empty string.")
    } else {
      try {
        const url = new URL(reference.baseUrl)
        if (!["http:", "https:"].includes(url.protocol)) errors.push("Provider URL must use HTTP or HTTPS.")
        if (url.username || url.password) errors.push("Credentials must not be embedded in provider URLs.")
      } catch {
        errors.push("Provider URL is invalid.")
      }
    }
  }
  return errors
}

export function validateAgentAssignments(assignments: AgentModelAssignments): string[] {
  if (!assignments || typeof assignments !== "object" || Array.isArray(assignments)) {
    return ["Assignment configuration must be an object."]
  }
  const errors: string[] = []
  for (const [role, assignment] of Object.entries(assignments)) {
    if (!roles.includes(role as AgentRole)) {
      errors.push(`Unknown agent role: ${role}`)
      continue
    }
    if (!assignment || typeof assignment !== "object" || Array.isArray(assignment)) {
      errors.push(`${role}: assignment must be an object.`)
      continue
    }
    errors.push(...validateModelReference(assignment.primary).map(error => `${role} primary: ${error}`))
    if (assignment.fallback !== undefined) {
      errors.push(...validateModelReference(assignment.fallback).map(error => `${role} fallback: ${error}`))
    }
    if (assignment.fallbacks !== undefined) {
      if (!Array.isArray(assignment.fallbacks) || assignment.fallbacks.length > 8) {
        errors.push(`${role}: fallbacks must be an array containing at most 8 model references.`)
      } else {
        const seen = new Set<string>([`${assignment.primary?.provider ?? ""}\\u0000${assignment.primary?.modelId ?? ""}`])
        if (assignment.fallback && typeof assignment.fallback === "object") seen.add(`${assignment.fallback.provider ?? ""}\\u0000${assignment.fallback.modelId ?? ""}`)
        assignment.fallbacks.forEach((reference, index) => {
          errors.push(...validateModelReference(reference).map(error => `${role} fallback ${index + 1}: ${error}`))
          if (reference && typeof reference.provider === "string" && typeof reference.modelId === "string") {
            const key = `${reference.provider}\\u0000${reference.modelId}`
            if (seen.has(key)) errors.push(`${role}: duplicate fallback model ${reference.provider}/${reference.modelId}.`)
            seen.add(key)
          }
        })
      }
    }
    if (assignment.temperature !== undefined && (typeof assignment.temperature !== "number" || !Number.isFinite(assignment.temperature) || assignment.temperature < 0 || assignment.temperature > 2)) {
      errors.push(`${role}: temperature must be between 0 and 2.`)
    }
    if (assignment.maxOutputTokens !== undefined && (!Number.isSafeInteger(assignment.maxOutputTokens) || (assignment.maxOutputTokens as number) < 1)) {
      errors.push(`${role}: maxOutputTokens must be a positive safe integer.`)
    }
  }
  return errors
}

export function resolveAgentModel(role: AgentRole, assignments: AgentModelAssignments, isAvailable: (reference: ModelReference) => boolean): ModelReference | undefined {
  const assignment = assignments[role]
  if (!assignment) return undefined
  if (isAvailable(assignment.primary)) return assignment.primary
  const candidates = [assignment.fallback, ...(assignment.fallbacks ?? [])].filter((item): item is ModelReference => Boolean(item))
  return candidates.find(isAvailable)
}
