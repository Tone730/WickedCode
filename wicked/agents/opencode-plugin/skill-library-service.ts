import { createSkillLibrary, parseSkillMarkdown, type SkillScope, type WickedSkill } from "../../runtime/skill-library";
import { searchGithubSkillRepositories, listGithubSkillFiles, inspectGithubSkill, installReviewedGithubSkill, listGithubSkillRevisions } from "../../runtime/github-skill-marketplace";
import { listBuiltinSkills } from "../../runtime/builtin-skills";
import { discoverSkillsFromRoots, projectSkillRoots, type SkillDiscoveryFileSystem } from "../../runtime/skill-discovery";

export interface SkillLibraryPersistence {
  load(): Promise<unknown>;
  save(skills: WickedSkill[]): Promise<void>;
}

/** Server-owned, persisted skill catalog. Imported instructions remain untrusted prompt content. */
export async function createSkillLibraryService(persistence: SkillLibraryPersistence) {
  const stored = await persistence.load();
  const library = createSkillLibrary(listBuiltinSkills());
  if (Array.isArray(stored)) {
    for (const item of stored.slice(0, 500)) {
      // Built-ins are application-owned and must never be overridden by mutable storage.
      if (!item || typeof item !== "object" || (item as { scope?: unknown }).scope === "builtin") continue;
      try { library.save(item as WickedSkill); } catch { /* Skip invalid or duplicate persisted entries. */ }
    }
  }
  const persist = async () => persistence.save(library.list());

  return {
    list(filters: { scope?: SkillScope; query?: string } = {}) {
      return library.list(filters);
    },
    searchMarketplace(query: string, limit = 20) {
      return searchGithubSkillRepositories(query, limit);
    },
    listMarketplaceSkills(repository: string) {
      return listGithubSkillFiles(repository);
    },
    inspectMarketplaceSkill(repository: string, path: string) {
      return inspectGithubSkill(repository, path);
    },
    listMarketplaceSkillHistory(repository: string, path: string, limit = 20) {
      return listGithubSkillRevisions(repository, path, limit);
    },
    async installMarketplaceSkill(input: { repository: string; path: string; revision: string; scope: "user" | "project" }) {
      const skill = await installReviewedGithubSkill(input, async (entry) => library.save(entry));
      await persist();
      return skill;
    },
    resolve(id: string) {
      return library.resolve(id) ?? null;
    },
    async importMarkdown(markdown: string, scope: SkillScope, sourcePath: string) {
      if (scope === "builtin") throw new Error("Built-in skills are managed by the application and cannot be imported.");
      const skill = parseSkillMarkdown(markdown, scope, sourcePath);
      const saved = library.save(skill);
      await persist();
      return saved;
    },
    async discoverProjectSkills(projectDirectory: string, fileSystem: SkillDiscoveryFileSystem) {
      const roots = projectSkillRoots(projectDirectory);
      const issues: Array<{ directory: string; path?: string; reason: string }> = [];
      const seen = new Set<string>();
      let scannedFiles = 0;
      let discovered = 0;
      let imported = 0;
      for (const root of roots) {
        const result = await discoverSkillsFromRoots([root], fileSystem);
        scannedFiles += result.scannedFiles;
        issues.push(...result.issues);
        for (const skill of result.skills) {
          discovered++;
          if (seen.has(skill.id)) {
            issues.push({ directory: root.directory, path: skill.sourcePath, reason: "A different project skill directory already defines this skill ID." });
            continue;
          }
          seen.add(skill.id);
          const prefix = root.directory.slice(projectDirectory.replace(/[\\\\/]+$/, "").length).replace(/^[\\\\/]+/, "").replace(/\\\\/g, "/");
          library.save({ ...skill, sourcePath: prefix + "/" + skill.sourcePath });
          imported++;
        }
      }
      if (imported > 0) await persist();
      return { discovered, imported, scannedFiles, issues: issues.slice(0, 100) };
    },
    async remove(scope: SkillScope, id: string) {
      if (scope === "builtin") throw new Error("Built-in skills cannot be removed.");
      const removed = library.remove(scope, id);
      if (removed) await persist();
      return removed;
    },
  };
}
