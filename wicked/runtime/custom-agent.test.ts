import { describe, expect, test } from "bun:test";
import {
  resolveCustomAgentPermission,
  resolveCustomAgentPermissionEffect,
  validateCustomAgentProfile,
  resolveCustomAgentModel,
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

  test("disabled profiles resolve to deny but are ignored by the runtime hook", () => {
    expect(resolveCustomAgentPermission({ ...base, disabled: true }, "read")).toBe("deny");
  });

  test("resource rules use the most-specific matching pattern", () => {
    const profile = {
      ...base,
      permissions: { mcp: { "*": "deny" as const, "workspace/*": "ask" as const, "workspace/docs/*": "allow" as const } },
    };
    expect(resolveCustomAgentPermission(profile, "mcp", "workspace/docs/guide.md")).toBe("allow");
    expect(resolveCustomAgentPermission(profile, "mcp", "workspace/src/index.ts")).toBe("ask");
    expect(resolveCustomAgentPermission(profile, "mcp", "outside")).toBe("deny");
  });

  test("tool-wide rules take precedence over the wildcard tool rule", () => {
    const profile = { ...base, permissions: { "*": "deny" as const, read: "allow" as const } };
    expect(resolveCustomAgentPermission(profile, "read", "anything")).toBe("allow");
    expect(resolveCustomAgentPermission(profile, "write", "anything")).toBe("deny");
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

  test("applies profile deny and ask as additional host permission restrictions", () => {
    expect(resolveCustomAgentPermissionEffect(base, "bash", ["npm test"], "allow")).toBe("deny");
    expect(resolveCustomAgentPermissionEffect(base, "edit", ["src/app.ts"], "allow")).toBe("ask");
    expect(resolveCustomAgentPermissionEffect(base, "read", ["src/app.ts"], "allow")).toBe("allow");
  });

  test("never lets profile allow relax native ask or deny decisions", () => {
    expect(resolveCustomAgentPermissionEffect(base, "read", ["src/app.ts"], "ask")).toBe("ask");
    expect(resolveCustomAgentPermissionEffect(base, "read", ["src/app.ts"], "deny")).toBe("deny");
  });

  test("leaves native decisions unchanged for unconfigured actions", () => {
    expect(resolveCustomAgentPermissionEffect(base, "webfetch", ["https://example.com"], "allow")).toBe("allow");
    expect(resolveCustomAgentPermissionEffect(base, "webfetch", ["https://example.com"], "ask")).toBe("ask");
  });

  test("uses the strictest preference across multiple resources and denies disabled profiles", () => {
    const profile = { ...base, permissions: { read: { "*": "allow" as const, "private/*": "deny" as const } } };
    expect(resolveCustomAgentPermissionEffect(profile, "read", ["public/a.txt", "private/key.txt"], "allow")).toBe("deny");
    expect(resolveCustomAgentPermissionEffect({ ...base, disabled: true }, "read", ["a.txt"], "allow")).toBe("deny");
  });

  test("routes only to an available model on the active provider and matching mode", () => {
    const profile = { ...base, mode: "subagent" as const, model: { provider: "ollama", modelId: "qwen-coder" } };
    const inventory = [
      { providerID: "ollama", id: "qwen-coder", enabled: true },
      { providerID: "ollama", id: "offline-model", enabled: false },
      { providerID: "openai", id: "gpt-coder", enabled: true },
    ];
    expect(resolveCustomAgentModel(profile, "subagent", { providerID: "ollama", id: "llama3" }, inventory))
      .toEqual({ providerID: "ollama", id: "qwen-coder" });
    expect(resolveCustomAgentModel(profile, "primary", { providerID: "ollama", id: "llama3" }, inventory)).toBeUndefined();
    expect(resolveCustomAgentModel(profile, "subagent", { providerID: "openai", id: "gpt-4" }, inventory)).toBeUndefined();
    expect(resolveCustomAgentModel({ ...profile, model: { provider: "ollama", modelId: "offline-model" } }, "subagent", { providerID: "ollama", id: "llama3" }, inventory)).toBeUndefined();
  });

  test("all-mode profiles can route both agent kinds", () => {
    const profile = { ...base, mode: "all" as const, model: { provider: "ollama", modelId: "qwen-coder" } };
    const inventory = [{ providerID: "ollama", id: "qwen-coder" }];
    expect(resolveCustomAgentModel(profile, "primary", { providerID: "ollama", id: "llama3" }, inventory)?.id).toBe("qwen-coder");
    expect(resolveCustomAgentModel(profile, "subagent", { providerID: "ollama", id: "llama3" }, inventory)?.id).toBe("qwen-coder");
  });


  test("does not apply profile model routing to generation or compaction events", () => {
    const profile = { ...base, mode: "all" as const, model: { provider: "ollama", modelId: "qwen-coder" } };
    const inventory = [{ providerID: "ollama", id: "qwen-coder" }];
    expect(resolveCustomAgentModel(profile, "generate", { providerID: "ollama", id: "llama3" }, inventory)).toBeUndefined();
    expect(resolveCustomAgentModel(profile, "compaction", { providerID: "ollama", id: "llama3" }, inventory)).toBeUndefined();
  });

  test("excludes a custom agent model while its provider is in cooldown", () => {
    const profile = { ...base, mode: "subagent" as const, model: { provider: "ollama", modelId: "qwen-coder" } };
    const inventory = [{ providerID: "ollama", id: "qwen-coder", enabled: true }];
    expect(resolveCustomAgentModel(
      profile,
      "subagent",
      { providerID: "ollama", id: "llama3" },
      inventory,
      () => false,
    )).toBeUndefined();
    expect(resolveCustomAgentModel(
      profile,
      "subagent",
      { providerID: "ollama", id: "llama3" },
      inventory,
      () => true,
    )).toEqual({ providerID: "ollama", id: "qwen-coder" });
  });

});