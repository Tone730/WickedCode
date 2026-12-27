import { describe, expect, test } from "bun:test";
import { searchGithubSkillRepositories, inspectGithubSkill, listGithubSkillFiles, listGithubSkillRevisions } from "./github-skill-marketplace";

describe("GitHub skill marketplace input validation", () => {
  test("rejects blank and oversized repository searches before network access", async () => {
    await expect(searchGithubSkillRepositories(" ")).rejects.toThrow("Enter a search term");
    await expect(searchGithubSkillRepositories("x".repeat(129))).rejects.toThrow("Enter a search term");
  });

  test("rejects malformed repository identifiers before network access", async () => {
    await expect(listGithubSkillFiles("https://github.com/owner/repo")).rejects.toThrow("owner/repository");
    await expect(inspectGithubSkill("owner/repo?token=x", "SKILL.md")).rejects.toThrow("owner/repository");
  });

  test("validates revision history path and bounds before network access", async () => {
    await expect(listGithubSkillRevisions("owner/repo", "../SKILL.md")).rejects.toThrow("safe Markdown");
    await expect(listGithubSkillRevisions("owner/repo", "SKILL.md", 21)).rejects.toThrow("limit");
    await expect(listGithubSkillRevisions("bad/repo?token=x", "SKILL.md")).rejects.toThrow("owner/repository");
  });

  test("rejects traversal and non-markdown paths before network access", async () => {
    await expect(inspectGithubSkill("owner/repo", "../SKILL.md")).rejects.toThrow("safe Markdown");
    await expect(inspectGithubSkill("owner/repo", "scripts/install.sh")).rejects.toThrow("safe Markdown");
  });
});
