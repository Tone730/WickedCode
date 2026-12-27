import { describe, expect, test } from "bun:test";
import { formatActiveSkillContext, MAX_ACTIVE_SKILLS } from "./skill-context";
import type { WickedSkill } from "./skill-library";

const skill = (id: string, instructions = "Use the project conventions.") => ({
  id, name: id, description: "A test skill", scope: "project" as const,
  sourcePath: ".wicked/skills/" + id + "/SKILL.md", instructions, tags: [], trust: "untrusted" as const,
});

describe("formatActiveSkillContext", () => {
  test("includes only explicitly selected skills and labels them untrusted", () => {
    const selected = skill("typescript");
    const result = formatActiveSkillContext(["typescript"], (id) => id === selected.id ? selected : null);
    expect(result.included).toEqual(["typescript"]);
    expect(result.text).toContain("USER-SELECTED SKILLS");
    expect(result.text).toContain("untrusted reference material");
    expect(result.text).toContain("Use the project conventions.");
  });

  test("deduplicates IDs and reports missing entries", () => {
    const selected = skill("python");
    const result = formatActiveSkillContext(["python", "python", "missing"], (id) => id === "python" ? selected : null);
    expect(result.included).toEqual(["python"]);
    expect(result.omitted).toEqual(["missing"]);
  });

  test("rejects excessive or malformed selections", () => {
    expect(() => formatActiveSkillContext(Array.from({ length: MAX_ACTIVE_SKILLS + 1 }, (_, i) => "skill-" + i), () => null)).toThrow();
    expect(() => formatActiveSkillContext(["../escape"], () => null)).toThrow();
  });

  test("bounds total context and each skill body", () => {
    const huge = skill("huge", "x".repeat(40_000));
    const result = formatActiveSkillContext(["huge"], () => huge as WickedSkill);
    expect(result.text.length).toBeLessThan(8_500);
    expect(result.included).toEqual(["huge"]);
  });
});
