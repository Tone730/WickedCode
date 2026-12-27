import { describe, expect, test } from "bun:test"
import {
  resolveAgentModel,
  validateAgentAssignments,
  type AgentModelAssignments,
} from "./model-assignment"

describe("agent model assignments", () => {
  const assignments: AgentModelAssignments = {
    coder: {
      primary: { provider: "ollama", modelId: "qwen2.5-coder:7b" },
      fallback: { provider: "openrouter", modelId: "qwen-coder" },
      temperature: 0.2,
      maxOutputTokens: 4096,
    },
    reviewer: {
      primary: { provider: "anthropic", modelId: "claude-sonnet" },
    },
  }

  test("supports different models per role", () => {
    expect(resolveAgentModel("coder", assignments, () => true)?.modelId).toBe("qwen2.5-coder:7b")
    expect(resolveAgentModel("reviewer", assignments, () => true)?.provider).toBe("anthropic")
  })

  test("uses fallback only when primary is unavailable", () => {
    const selected = resolveAgentModel("coder", assignments, (model) => model.provider === "openrouter")
    expect(selected?.modelId).toBe("qwen-coder")
  })

  test("returns undefined when no configured model is available", () => {
    expect(resolveAgentModel("tester", assignments, () => true)).toBeUndefined()
    expect(resolveAgentModel("coder", assignments, () => false)).toBeUndefined()
  })

  test("accepts provider IDs exposed by OpenCode beyond the built-in aliases", () => {
    expect(validateAgentAssignments({
      coder: { primary: { provider: "google-vertex", modelId: "gemini-code" } },
    })).toEqual([])
  })

  test("accepts dedicated game specialist model roles", () => {
    expect(validateAgentAssignments({
      "roblox-luau": { primary: { provider: "ollama", modelId: "qwen-luau" } },
      fivem: { primary: { provider: "ollama", modelId: "qwen-lua" } },
      "game-developer": { primary: { provider: "openrouter", modelId: "game-coder" } },
      "game-security": { primary: { provider: "ollama", modelId: "security-coder" } },
      explorer: { primary: { provider: "ollama", modelId: "qwen-explorer" } },
      refactor: { primary: { provider: "ollama", modelId: "qwen-refactor" } },
      executor: { primary: { provider: "ollama", modelId: "qwen-executor" } },
    })).toEqual([]);
  });

  test("validates generation settings and model references", () => {
    expect(validateAgentAssignments(assignments)).toEqual([])
    expect(validateAgentAssignments({
      coder: { primary: { provider: "ollama", modelId: "" }, temperature: 3 },
    })).toHaveLength(2)
  })
})
