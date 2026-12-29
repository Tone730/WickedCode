import type { AgentModelAssignment, AgentModelAssignments, AgentRole, ModelReference } from "./model-assignment"

export interface RuntimeModelCapabilities {
  available: boolean
  toolCalling: boolean
  vision: boolean
  contextLength: number
}

export interface AgentCapabilityRequirements {
  requiresTools?: boolean
  requiresVision?: boolean
  minimumContext?: number
}

export interface ModelCapabilityResolver {
  (reference: ModelReference): RuntimeModelCapabilities | undefined
}

/** Returns a stable exclusion reason, or undefined when host policy permits dispatch. */
export interface ModelEligibilityResolver {
  (reference: ModelReference): string | undefined
}

export interface AgentModelResolution {
  role: AgentRole
  selected?: ModelReference
  selectedFrom?: "primary" | "fallback"
  reason: "primary-ready" | "fallback-ready" | "no-assignment" | "no-compatible-model"
  diagnostics: string[]
}

function eligibilityIssue(
  label: string,
  reference: ModelReference,
  isEligible: ModelEligibilityResolver | undefined,
): string[] {
  if (!isEligible) return [];
  try {
    const issue = isEligible(reference);
    if (issue === undefined) return [];
    if (typeof issue !== "string" || !issue.trim()) return [label + ": host eligibility policy returned an invalid result."];
    return [label + ": " + issue.slice(0, 512)];
  } catch {
    return [label + ": host eligibility policy failed; candidate was excluded."];
  }
}

function incompatibilities(
  label: string,
  capabilities: RuntimeModelCapabilities | undefined,
  requirements: AgentCapabilityRequirements,
): string[] {
  if (!capabilities) return [`${label}: runtime capability metadata is unavailable.`]
  const issues: string[] = []
  if (!capabilities.available) issues.push(`${label}: model is not currently available.`)
  if (requirements.requiresTools && !capabilities.toolCalling) issues.push(`${label}: model does not support tool calling.`)
  if (requirements.requiresVision && !capabilities.vision) issues.push(`${label}: model does not support vision.`)
  if (!Number.isSafeInteger(capabilities.contextLength) || capabilities.contextLength < 1) {
    issues.push(`${label}: runtime reported an invalid context length.`)
  } else if (requirements.minimumContext !== undefined && capabilities.contextLength < requirements.minimumContext) {
    issues.push(`${label}: context ${capabilities.contextLength} is below required ${requirements.minimumContext}.`)
  }
  return issues
}

/** Resolve primary then fallback, but only when live runtime metadata satisfies the agent's needs. */
export function resolveCompatibleAgentModel(
  role: AgentRole,
  assignments: AgentModelAssignments,
  requirements: AgentCapabilityRequirements,
  getCapabilities: ModelCapabilityResolver,
  isEligible?: ModelEligibilityResolver,
): AgentModelResolution {
  const assignment: AgentModelAssignment | undefined = assignments[role]
  if (!assignment) return { role, reason: "no-assignment", diagnostics: ["No model assignment is configured."] }

  if (requirements.minimumContext !== undefined &&
      (!Number.isSafeInteger(requirements.minimumContext) || requirements.minimumContext < 1)) {
    return { role, reason: "no-compatible-model", diagnostics: ["minimumContext must be a positive safe integer."] }
  }

  const primaryPolicyIssues = eligibilityIssue("Primary", assignment.primary, isEligible)
  const primaryIssues = primaryPolicyIssues.length
    ? primaryPolicyIssues
    : incompatibilities("Primary", getCapabilities(assignment.primary), requirements)
  if (primaryIssues.length === 0) {
    return { role, selected: assignment.primary, selectedFrom: "primary", reason: "primary-ready", diagnostics: [] }
  }

  const diagnostics = [...primaryIssues]
  const candidates = [assignment.fallback, ...(assignment.fallbacks ?? [])]
    .filter((item): item is ModelReference => Boolean(item))
  const seen = new Set([`${assignment.primary.provider}\\u0000${assignment.primary.modelId}`])
  let fallbackIndex = 0
  for (const candidate of candidates) {
    const key = `${candidate.provider}\\u0000${candidate.modelId}`
    if (seen.has(key)) continue
    seen.add(key)
    fallbackIndex++
    const label = `Fallback ${fallbackIndex}`
    const policyIssues = eligibilityIssue(label, candidate, isEligible)
    const fallbackIssues = policyIssues.length
      ? policyIssues
      : incompatibilities(label, getCapabilities(candidate), requirements)
    if (fallbackIssues.length === 0) {
      return { role, selected: candidate, selectedFrom: "fallback", reason: "fallback-ready", diagnostics }
    }
    diagnostics.push(...fallbackIssues)
  }
  if (fallbackIndex === 0) diagnostics.push("No fallback model is configured.")

  return { role, reason: "no-compatible-model", diagnostics }
}
