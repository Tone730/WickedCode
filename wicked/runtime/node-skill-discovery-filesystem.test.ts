import { mkdtemp, mkdir, rm, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createNodeSkillDiscoveryFileSystem } from "./node-skill-discovery-filesystem";

describe("node skill discovery filesystem", () => {
  let root: string | undefined;
  let outside: string | undefined;

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
    if (outside) await rm(outside, { recursive: true, force: true });
    root = undefined;
    outside = undefined;
  });

  it("discovers nested SKILL.md files and reads them relative to the root", async () => {
    root = await mkdtemp(join(tmpdir(), "wicked-skills-"));
    await mkdir(join(root, ".agents", "skills", "reviewer"), { recursive: true });
    await writeFile(join(root, ".agents", "skills", "reviewer", "SKILL.md"), "---\\nname: reviewer\\n---\\nReview carefully.", "utf8");
    const fs = createNodeSkillDiscoveryFileSystem();
    const files = await fs.listSkillFiles(root, { maxFiles: 10, maxDepth: 6 });
    expect(files).toEqual([".agents/skills/reviewer/SKILL.md"]);
    await expect(fs.readFileWithinRoot(root, files[0]!)).resolves.toContain("Review carefully.");
  });

  it("rejects traversal and oversized documents", async () => {
    root = await mkdtemp(join(tmpdir(), "wicked-skills-"));
    const fs = createNodeSkillDiscoveryFileSystem();
    await expect(fs.readFileWithinRoot(root, "../outside/SKILL.md")).rejects.toThrow(/unsafe|escaped/i);
    await writeFile(join(root, "SKILL.md"), "x".repeat(256 * 1024 + 1), "utf8");
    await expect(fs.readFileWithinRoot(root, "SKILL.md")).rejects.toThrow(/256 KiB/);
  });

  it("does not follow symlinked directories outside the root", async () => {
    root = await mkdtemp(join(tmpdir(), "wicked-skills-root-"));
    outside = await mkdtemp(join(tmpdir(), "wicked-skills-outside-"));
    await writeFile(join(outside, "SKILL.md"), "outside", "utf8");
    try {
      await symlink(outside, join(root, "linked"), "dir");
    } catch {
      return; // Windows may deny symlink creation without Developer Mode/elevation.
    }
    const fs = createNodeSkillDiscoveryFileSystem();
    await expect(fs.listSkillFiles(root, { maxFiles: 10, maxDepth: 6 })).resolves.toEqual([]);
    await expect(fs.readFileWithinRoot(root, "linked/SKILL.md")).rejects.toThrow();
  });
});
