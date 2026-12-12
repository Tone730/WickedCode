import { describe, expect, test } from "bun:test"
import { resolveCompatibleAgentModel, type RuntimeModelCapabilities } from "./capability-routing"
import type { AgentModelAssignments, ModelReference } from "./model-assignment"

const primary: ModelReference = { provider: "ollama", modelId: "qwen-coder:latest" }
const fallback: ModelReference = { provider: "openrouter", modelId: "coder-fallback" }
const assignments: AgentModelAssignments = { coder: { primary, fallback } }
const capable: RuntimeModelCapabilities = {
  available: true,
  toolCalling: true,
  vision: false,
  contextLength: 32768,
}

describe("capability-aware agent routing", () => {
  test("selects primary when runtime capabilities satisfy requirements", () => {
    const result = resolveCompatibleAgentModel("coder", assignments, { requiresTools: true, minimumContext: 16000 }, () => capable)
    expect(result.selected).toEqual(primary)
    expect(result.reason).toBe("primary-ready")
  })

  test("uses fallback when primary lacks tool support", () => {
    const result = resolveCompatibleAgentModel("coder", assignments, { requiresTools: true }, (model) =>
      model === primary ? { ...capable, toolCalling: false } : capable)
    expect(result.selected).toEqual(fallback)
    expect(result.selectedFrom).toBe("fallback")
    expect(result.diagnostics[0]).toContain("does not support tool calling")
  })

  test("rejects both models when context is insufficient", () => {
    const result = resolveCompatibleAgentModel("coder", assignments, { minimumContext: 64000 }, () => capable)
    expect(result.reason).toBe("no-compatible-model")
    expect(result.selected).toBeUndefined()
  })

  test("does not select a model without live capability metadata", () => {
    const result = resolveCompatibleAgentModel("coder", assignments, {}, () => undefined)
    expect(result.reason).toBe("no-compatible-model")
  })

  test("reports missing assignment", () => {
    const result = resolveCompatibleAgentModel("reviewer", assignments, {}, () => capable)
    expect(result.reason).toBe("no-assignment")
  })

  test("rejects malformed minimum context", () => {
    const result = resolveCompatibleAgentModel("coder", assignments, { minimumContext: 0 }, () => capable)
    expect(result.reason).toBe("no-compatible-model")
    expect(result.diagnostics[0]).toContain("positive safe integer")
  })
})
