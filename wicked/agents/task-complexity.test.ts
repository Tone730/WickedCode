import { describe, expect, test } from "bun:test";
import { assessTaskComplexity } from "./task-complexity";

describe("task complexity assessment", () => {
  test("keeps a simple question in the quick tier", () => {
    expect(assessTaskComplexity({ prompt: "What does this function return?" })).toMatchObject({
      tier: "quick",
      suggestedRoles: ["researcher"],
    });
  });

  test("routes a game-domain debugging task to its specialists", () => {
    const result = assessTaskComplexity({
      prompt: "Debug this Roblox Luau crash and add an integration test",
      changedFileCount: 4,
    });
    expect(result.tier).toBe("standard");
    expect(result.suggestedRoles).toContain("debugger");
    expect(result.suggestedRoles).toContain("roblox-luau");
    expect(result.suggestedRoles).toContain("tester");
  });

  test("adds planning, independent review, and validation for broad work", () => {
    const result = assessTaskComplexity({
      prompt: "1. Architect and implement a provider migration\n2. Refactor model routing\n3. Add integration tests",
      changedFileCount: 12,
      highImpact: true,
    });
    expect(result.tier).toBe("complex");
    expect(result.suggestedRoles.slice(0, 1)).toEqual(["planner"]);
    expect(result.suggestedRoles).toContain("reviewer");
    expect(result.suggestedRoles).toContain("tester");
    expect(result.score).toBeLessThanOrEqual(100);
  });

  test("does not trust malformed optional signals", () => {
    const result = assessTaskComplexity({ prompt: "hello", changedFileCount: -1 });
    expect(result.tier).toBe("quick");
    expect(result.reasons).toContain("Ignored invalid changed-file count");
  });

  test("does not duplicate specialist roles", () => {
    const result = assessTaskComplexity({ prompt: "Build a Roblox Luau game and test it" });
    expect(new Set(result.suggestedRoles).size).toBe(result.suggestedRoles.length);
  });
});
