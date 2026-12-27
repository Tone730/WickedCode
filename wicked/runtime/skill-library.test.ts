import { describe, expect, test } from "bun:test";
import { createSkillLibrary, parseSkillMarkdown } from "./skill-library";

const doc = (name = "typescript-review", extra = "") => `---
name: ${name}
description: Reviews TypeScript changes for correctness and maintainability.
tags:
  - typescript
  - review
model: local-coder
allowed-tools: [shell, edit]
---
Review the changed code, identify risks, and recommend focused tests.
${extra}`;

describe("scoped skill library", () => {
  test("parses SKILL.md metadata and treats imported instructions as untrusted", () => {
    const skill = parseSkillMarkdown(doc(), "user", "skills/typescript-review/SKILL.md");
    expect(skill.name).toBe("typescript-review");
    expect(skill.tags).toEqual(["typescript", "review"]);
    expect(skill.modelHint).toBe("local-coder");
    expect(skill.trust).toBe("untrusted");
    expect(skill).not.toHaveProperty("permissions");
  });

  test("resolves project overrides ahead of user and built-in copies", () => {
    const builtin = parseSkillMarkdown(doc("code-review"), "builtin", "builtin/code-review/SKILL.md");
    const user = parseSkillMarkdown(doc("code-review", "\\nPrefer concise findings."), "user", "user/code-review/SKILL.md");
    const project = parseSkillMarkdown(doc("code-review", "\\nFollow this repository's conventions."), "project", ".wicked/skills/code-review/SKILL.md");
    const library = createSkillLibrary([builtin, user, project]);
    expect(library.resolve("code-review")?.scope).toBe("project");
    expect(library.list()).toHaveLength(3);
  });

  test("rejects unsafe paths, malformed metadata, empty instructions, and oversized documents", () => {
    expect(() => parseSkillMarkdown(doc(), "user", "../outside/SKILL.md")).toThrow("safe relative path");
    expect(() => parseSkillMarkdown(doc("UpperCase"), "user", "skills/test/SKILL.md")).toThrow("lowercase slug");
    expect(() => parseSkillMarkdown("---\\nname: test\\ndescription: ok\\n---\\n", "user", "skills/test/SKILL.md")).toThrow("cannot be empty");
    expect(() => parseSkillMarkdown("x".repeat(64_001), "user", "skills/test/SKILL.md")).toThrow("64000");
    expect(() => parseSkillMarkdown(doc().replace("description:", "unknown:"), "user", "skills/test/SKILL.md")).toThrow("Unsupported skill metadata");
  });

  test("does not permit a skill to claim trusted status or exceed the catalog limit", () => {
    const skill = parseSkillMarkdown(doc(), "user", "skills/test/SKILL.md");
    const library = createSkillLibrary();
    expect(() => library.save({ ...skill, trust: "trusted" as unknown as "untrusted" })).toThrow("untrusted");
    expect(() => createSkillLibrary(Array.from({ length: 501 }, (_, i) => ({ ...skill, id: `skill-${i}`, name: `skill-${i}` })))).toThrow("500 skill");
  });
});
