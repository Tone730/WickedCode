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

  test("skips a policy-blocked primary and chooses an eligible cross-provider fallback", () => {
    const result = resolveCompatibleAgentModel(
      "coder",
      assignments,
      { requiresTools: true },
      () => capable,
      (model) => model.provider === "ollama" ? "provider cooldown active" : undefined,
    );
    expect(result.selected).toEqual(fallback);
    expect(result.selectedFrom).toBe("fallback");
    expect(result.diagnostics[0]).toContain("provider cooldown active");
  });

  test("does not query capabilities for a policy-blocked fallback", () => {
    const result = resolveCompatibleAgentModel(
      "coder",
      { coder: { primary, fallbacks: [fallback] } },
      {},
      (model) => {
        if (model.provider === "openrouter") throw new Error("blocked candidate must not be probed");
        return { ...capable, available: false };
      },
      (model) => model.provider === "openrouter" ? "account quota exhausted" : undefined,
    );
    expect(result.reason).toBe("no-compatible-model");
    expect(result.diagnostics.some((item) => item.includes("account quota exhausted"))).toBe(true);
  });

  test("fails closed when the host eligibility callback throws or returns an invalid value", () => {
    const failed = resolveCompatibleAgentModel("coder", assignments, {}, () => capable, () => {
      throw new Error("secret diagnostic must not leak");
    });
    expect(failed.reason).toBe("no-compatible-model");
    expect(failed.diagnostics[0]).toContain("policy failed");
    expect(failed.diagnostics[0]).not.toContain("secret diagnostic");

    const malformed = resolveCompatibleAgentModel("coder", assignments, {}, () => capable, () => "" as never);
    expect(malformed.reason).toBe("no-compatible-model");
    expect(malformed.diagnostics[0]).toContain("invalid result");
  });

  test("rejects malformed minimum context", () => {
    const result = resolveCompatibleAgentModel("coder", assignments, { minimumContext: 0 }, () => capable)
    expect(result.reason).toBe("no-compatible-model")
    expect(result.diagnostics[0]).toContain("positive safe integer")
  })
})


describe("ordered fallback rotation", () => {
  test("skips unavailable and incompatible candidates until a compatible fallback is found", () => {
    const second = { provider: "ollama", modelId: "coder-2" };
    const third = { provider: "ollama", modelId: "coder-3" };
    const expanded: AgentModelAssignments = {
      coder: { primary, fallback, fallbacks: [second, third] },
    };
    const result = resolveCompatibleAgentModel("coder", expanded, { requiresTools: true }, (model) => {
      if (model.modelId === primary.modelId || model.modelId === fallback.modelId) {
        return { ...capable, toolCalling: false };
      }
      if (model.modelId === second.modelId) return { ...capable, available: false };
      return capable;
    });
    expect(result).toMatchObject({ selected: third, selectedFrom: "fallback", reason: "fallback-ready" });
    expect(result.diagnostics.some((item) => item.includes("Fallback 1"))).toBe(true);
    expect(result.diagnostics.some((item) => item.includes("Fallback 2"))).toBe(true);
  });

  test("reports all failed fallback candidates in priority order", () => {
    const expanded: AgentModelAssignments = {
      coder: { primary, fallbacks: [
        { provider: "ollama", modelId: "offline" },
        { provider: "ollama", modelId: "no-tools" },
      ] },
    };
    const result = resolveCompatibleAgentModel("coder", expanded, { requiresTools: true }, (model) =>
      model.modelId === "offline" ? undefined : { ...capable, toolCalling: false });
    expect(result.reason).toBe("no-compatible-model");
    expect(result.diagnostics.some((item) => item.includes("Fallback 1"))).toBe(true);
    expect(result.diagnostics.some((item) => item.includes("Fallback 2"))).toBe(true);
  });
});
