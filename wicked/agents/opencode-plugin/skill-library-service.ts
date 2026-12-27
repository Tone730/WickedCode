import { createSkillLibrary, parseSkillMarkdown, type SkillScope, type WickedSkill } from "../../runtime/skill-library";

export interface SkillLibraryPersistence {
  load(): Promise<unknown>;
  save(skills: WickedSkill[]): Promise<void>;
}

/** Server-owned, persisted skill catalog. Imported instructions remain untrusted prompt content. */
export async function createSkillLibraryService(persistence: SkillLibraryPersistence) {
  const stored = await persistence.load();
  const library = createSkillLibrary();
  if (Array.isArray(stored)) {
    for (const item of stored.slice(0, 500)) {
      try { library.save(item as WickedSkill); } catch { /* Skip invalid or duplicate persisted entries. */ }
    }
  }
  const persist = async () => persistence.save(library.list());

  return {
    list(filters: { scope?: SkillScope; query?: string } = {}) {
      return library.list(filters);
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
    async remove(scope: SkillScope, id: string) {
      if (scope === "builtin") throw new Error("Built-in skills cannot be removed.");
      const removed = library.remove(scope, id);
      if (removed) await persist();
      return removed;
    },
  };
}
