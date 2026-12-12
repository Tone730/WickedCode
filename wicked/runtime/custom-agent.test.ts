import { describe, expect, test } from "bun:test";
import {
  resolveCustomAgentPermission,
  validateCustomAgentProfile,
  type WickedCustomAgentProfile,
} from "./custom-agent";

const base: WickedCustomAgentProfile = {
  version: 1,
  name: "code-reviewer",
  description: "Reviews changes for correctness and maintainability.",
  mode: "subagent",
  systemPrompt: "Review the diff and report actionable findings.",
  maxIterations: 12,
  disabled: false,
  permissions: {
    read: "allow",
    edit: "ask",
    bash: "deny",
    mcp: { "*": "ask", "readonly-*": "allow" },
  },
};

describe("custom specialist agent profiles", () => {
  test("validates and normalizes a profile", () => {
    expect(validateCustomAgentProfile({ ...base, description: "  Review code. " })).toMatchObject({
      name: "code-reviewer",
      description: "Review code.",
      mode: "subagent",
      maxIterations: 12,
    });
  });

  test("defaults unconfigured tools to ask and resolves explicit resource rules", () => {
    expect(resolveCustomAgentPermission(base, "read")).toBe("allow");
    expect(resolveCustomAgentPermission(base, "edit")).toBe("ask");
    expect(resolveCustomAgentPermission(base, "bash")).toBe("deny");
    expect(resolveCustomAgentPermission(base, "mcp", "readonly-files")).toBe("allow");
    expect(resolveCustomAgentPermission(base, "mcp", "write-files")).toBe("ask");
    expect(resolveCustomAgentPermission(base, "unknown")).toBe("ask");
  });

  test("disabled profiles deny all requested tools", () => {
    expect(resolveCustomAgentPermission({ ...base, disabled: true }, "read")).toBe("deny");
  });

  test("rejects malformed names, iteration limits, and oversized prompts", () => {
    expect(() => validateCustomAgentProfile({ ...base, name: "Bad__Name" })).toThrow("invalid");
    expect(() => validateCustomAgentProfile({ ...base, maxIterations: 101 })).toThrow("invalid");
    expect(() => validateCustomAgentProfile({ ...base, systemPrompt: "x".repeat(12_001) })).toThrow("invalid");
  });

  test("rejects invalid permissions and model references", () => {
    expect(() => validateCustomAgentProfile({ ...base, permissions: { bash: "unrestricted" } })).toThrow("Invalid permission");
    expect(() => validateCustomAgentProfile({ ...base, model: { provider: "bad provider", modelId: "x" } })).toThrow("model reference");
  });

  test("does not treat profile permissions as grants for unknown tools", () => {
    expect(resolveCustomAgentPermission(base, "filesystem-root-delete")).toBe("ask");
  });
});
