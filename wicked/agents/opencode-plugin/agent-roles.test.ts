import { describe, expect, test } from "bun:test";
import { DEFAULT_AGENT_ROLES, resolveAgentRoles } from "./agent-roles";

describe("default OpenCode agent role mapping", () => {
  test("maps pinned OpenCode built-ins and shipped Wicked profiles", () => {
    expect(resolveAgentRoles(undefined)).toEqual(DEFAULT_AGENT_ROLES);
    expect(DEFAULT_AGENT_ROLES).toMatchObject({
      build: "coder",
      plan: "planner",
      general: "orchestrator",
      explore: "researcher",
      reviewer: "reviewer",
      debugger: "debugger",
      tester: "tester",
      documentation: "documentation",
      "game-developer": "game-developer",
      "roblox-luau": "roblox-luau",
      fivem: "fivem",
      "game-security": "game-security",
    });
  });

  test("allows explicit overrides while retaining other defaults", () => {
    expect(resolveAgentRoles({ agentRoles: { build: "orchestrator", "team/reviewer": "reviewer" } })).toMatchObject({
      build: "orchestrator",
      plan: "planner",
      "team/reviewer": "reviewer",
    });
  });

  test("rejects malformed mappings rather than guessing", () => {
    expect(resolveAgentRoles({ agentRoles: [] })).toBeUndefined();
    expect(resolveAgentRoles({ agentRoles: { build: "unknown" } })).toBeUndefined();
    expect(resolveAgentRoles({ agentRoles: { " ": "coder" } })).toBeUndefined();
  });
});
