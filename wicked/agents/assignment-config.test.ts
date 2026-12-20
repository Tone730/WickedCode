import { describe, expect, test } from "bun:test"
import { parseAgentAssignments, serializeAgentAssignments } from "./assignment-config"

describe("agent assignment config boundary", () => {
  test("round-trips valid assignments", () => {
    const source = { coder: { primary: { provider: "ollama", modelId: "qwen-coder" } } }
    const encoded = serializeAgentAssignments(source)
    expect(parseAgentAssignments(encoded)).toEqual({ ok: true, assignments: source, errors: [] })
  })

  test("rejects malformed JSON and non-object roots", () => {
    expect(parseAgentAssignments("{")).toMatchObject({ ok: false })
    expect(parseAgentAssignments("[]")).toMatchObject({ ok: false })
    expect(parseAgentAssignments("null")).toMatchObject({ ok: false })
  })

  test("rejects unknown roles and invalid provider URLs", () => {
    const result = parseAgentAssignments(JSON.stringify({
      admin: { primary: { provider: "ollama", modelId: "x" } },
      coder: { primary: { provider: "ollama", modelId: "x", baseUrl: "file:///etc/passwd" } },
    }))
    expect(result.ok).toBe(false)
    expect(result.errors.join(" ")).toContain("Unknown agent role")
    expect(result.errors.join(" ")).toContain("HTTP or HTTPS")
  })

  test("rejects malformed role entries and unsupported providers without throwing", () => {
    expect(parseAgentAssignments(JSON.stringify({ coder: null })).ok).toBe(false)
    const unsupported = parseAgentAssignments(JSON.stringify({
      coder: { primary: { provider: "unknown provider", modelId: "x" } },
    }))
    expect(unsupported.ok).toBe(false)
    expect(unsupported.errors.join(" ")).toContain("provider ID must be a safe")
  })

  test("does not serialize invalid assignments", () => {
    expect(() => serializeAgentAssignments({
      coder: { primary: { provider: "ollama", modelId: "" } },
    })).toThrow("Invalid agent assignments")
  })
})


describe("ordered fallback assignment validation", () => {
  test("round-trips an ordered fallback list", () => {
    const source = {
      coder: {
        primary: { provider: "ollama", modelId: "primary" },
        fallbacks: [
          { provider: "ollama", modelId: "fallback-a" },
          { provider: "ollama", modelId: "fallback-b" },
        ],
      },
    };
    expect(parseAgentAssignments(serializeAgentAssignments(source))).toMatchObject({
      ok: true,
      assignments: source,
    });
  });

  test("rejects duplicate fallback entries and lists over the limit", () => {
    const duplicate = parseAgentAssignments(JSON.stringify({
      coder: {
        primary: { provider: "ollama", modelId: "primary" },
        fallbacks: [{ provider: "ollama", modelId: "primary" }],
      },
    }));
    expect(duplicate.ok).toBe(false);
    expect(duplicate.errors.join(" ")).toContain("duplicate fallback");

    const tooMany = parseAgentAssignments(JSON.stringify({
      coder: {
        primary: { provider: "ollama", modelId: "primary" },
        fallbacks: Array.from({ length: 9 }, (_, index) => ({
          provider: "ollama", modelId: `fallback-${index}`,
        })),
      },
    }));
    expect(tooMany.ok).toBe(false);
    expect(tooMany.errors.join(" ")).toContain("at most 8");
  });

  test("rejects malformed fallback arrays without throwing", () => {
    expect(parseAgentAssignments(JSON.stringify({
      coder: {
        primary: { provider: "ollama", modelId: "primary" },
        fallbacks: "not-an-array",
      },
    })).ok).toBe(false);
  });
});
