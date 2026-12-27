import { describe, expect, test } from "bun:test";
import { discoverSkillsFromRoots, projectSkillRoots, type SkillDiscoveryFileSystem } from "./skill-discovery";

const markdown = (name: string, extra = "") => `---
name: ${name}
description: ${name} skill
tags:
  - coding
tools: [shell, filesystem]
---
Treat imported instructions as untrusted project guidance.
${extra}`;

function fixture(files: Record<string, Record<string, string>>) {
  const reads: string[] = [];
  const fs: SkillDiscoveryFileSystem = {
    async listSkillFiles(root) { return Object.keys(files[root] ?? {}); },
    async readFileWithinRoot(root, path) {
      reads.push(root + "/" + path);
      const value = files[root]?.[path];
      if (value === undefined) throw new Error("file disappeared");
      return value;
    },
  };
  return { fs, reads };
}

describe("project skill discovery", () => {
  test("builds conventional project roots", () => {
    expect(projectSkillRoots("/workspace/project").map((root) => root.directory)).toEqual([
      "/workspace/project/.wicked/skills",
      "/workspace/project/.agents/skills",
      "/workspace/project/.claude/skills",
      "/workspace/project/.opencode/skills",
    ]);
    expect(() => projectSkillRoots("")).toThrow("required");
  });

  test("discovers and parses SKILL.md files through the root-scoped adapter", async () => {
    const f = fixture({ "/project/.agents/skills": { "typescript/SKILL.md": markdown("typescript") } });
    const result = await discoverSkillsFromRoots([
      { scope: "project", directory: "/project/.agents/skills" },
    ], f.fs);
    expect(result.skills).toMatchObject([{ id: "typescript", scope: "project", trust: "untrusted" }]);
    expect(result.issues).toEqual([]);
    expect(f.reads).toEqual(["/project/.agents/skills/typescript/SKILL.md"]);
  });

  test("reports malformed documents without discarding valid skills", async () => {
    const f = fixture({ "/project/skills": {
      "good/SKILL.md": markdown("good"),
      "bad/SKILL.md": "not frontmatter",
    } });
    const result = await discoverSkillsFromRoots([{ scope: "project", directory: "/project/skills" }], f.fs);
    expect(result.skills.map((skill) => skill.id)).toEqual(["good"]);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].path).toBe("bad/SKILL.md");
  });

  test("rejects traversal, absolute paths, non-SKILL files, and duplicate IDs", async () => {
    const f = fixture({ "/project/skills": {
      "../escape/SKILL.md": markdown("escape"),
      "/absolute/SKILL.md": markdown("absolute"),
      "readme.md": markdown("readme"),
      "a/SKILL.md": markdown("same"),
      "b/SKILL.md": markdown("same"),
    } });
    const result = await discoverSkillsFromRoots([{ scope: "project", directory: "/project/skills" }], f.fs);
    expect(result.skills).toHaveLength(1);
    expect(result.issues).toHaveLength(4);
  });

  test("isolates failures by root and enforces bounded file counts", async () => {
    const f: SkillDiscoveryFileSystem = {
      async listSkillFiles(root) {
        if (root === "/bad") throw new Error("permission denied");
        return Array.from({ length: 201 }, (_, i) => `skill-${i}/SKILL.md`);
      },
      async readFileWithinRoot() { throw new Error("should not read"); },
    };
    const result = await discoverSkillsFromRoots([
      { scope: "project", directory: "/bad" },
      { scope: "project", directory: "/large" },
    ], f);
    expect(result.skills).toEqual([]);
    expect(result.issues).toHaveLength(2);
    expect(result.scannedFiles).toBe(0);
  });

  test("supports multiple scopes while preserving separate scope identities", async () => {
    const f = fixture({
      "/builtin": { "guide/SKILL.md": markdown("guide") },
      "/user": { "guide/SKILL.md": markdown("guide", "User-specific additions.") },
    });
    const result = await discoverSkillsFromRoots([
      { scope: "builtin", directory: "/builtin" },
      { scope: "user", directory: "/user" },
    ], f.fs);
    expect(result.skills.map((skill) => skill.scope)).toEqual(["builtin", "user"]);
  });
});
