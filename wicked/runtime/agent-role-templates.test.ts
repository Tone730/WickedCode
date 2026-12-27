import { describe, expect, test } from "bun:test";
import { formatAgentRoleTemplate, getAgentRoleTemplate, listAgentRoleTemplates } from "./agent-role-templates";

describe("reusable agent role templates", () => {
  test("provides stable lead, worker, and reviewer templates", () => {
    const roles = listAgentRoleTemplates().map((item) => item.id);
    expect(roles).toContain("orchestrator");
    expect(roles).toContain("coder");
    expect(roles).toContain("reviewer");
    expect(roles.length).toBeGreaterThanOrEqual(8);
  });

  test("provides a template for every supported agent role", () => {
    const roles = ["orchestrator", "planner", "coder", "reviewer", "debugger", "researcher", "tester", "documentation", "game-developer", "roblox-luau", "fivem", "game-security", "explorer", "refactor", "executor"] as const;
    for (const role of roles) expect(() => getAgentRoleTemplate(role)).not.toThrow();
  });

  test("formats an additive reviewer prompt with explicit safety boundary", () => {
    const prompt = formatAgentRoleTemplate("reviewer");
    expect(prompt).toContain("independent reviewer");
    expect(prompt).toContain("acceptance criteria");
    expect(prompt).toContain("do not grant tools");
  });

  test("returns defensive copies", () => {
    const first = getAgentRoleTemplate("coder");
    first.prompt = "mutated";
    expect(getAgentRoleTemplate("coder").prompt).not.toBe("mutated");
  });
});
