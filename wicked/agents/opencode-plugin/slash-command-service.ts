import { createSlashCommandRegistry, type WickedSlashCommand } from "../../runtime/slash-command-registry";
import { getSlashCommandSuggestions, prepareSlashCommandInvocation } from "../../runtime/slash-command-composer";

export interface SlashCommandPersistence {
  load(): Promise<unknown>;
  save(commands: WickedSlashCommand[]): Promise<void>;
}

/** Server-owned slash-command catalog. Persistence is host storage; execution is always the caller's responsibility. */
export async function createSlashCommandService(persistence: SlashCommandPersistence) {
  const stored = await persistence.load();
  let registry: ReturnType<typeof createSlashCommandRegistry>;
  try {
    registry = createSlashCommandRegistry(Array.isArray(stored) ? stored : []);
  } catch {
    registry = createSlashCommandRegistry();
  }

  const persist = async () => persistence.save(registry.list({ includeBuiltIns: false }));

  return {
    list(includeBuiltIns = true): WickedSlashCommand[] {
      return registry.list({ includeBuiltIns });
    },
    suggest(input: string, limit = 8) {
      return getSlashCommandSuggestions(input, registry, { limit });
    },
    prepare(input: string) {
      return prepareSlashCommandInvocation(input, registry) ?? null;
    },
    async save(command: unknown) {
      const saved = registry.save(command);
      await persist();
      return saved;
    },
    async remove(name: string): Promise<boolean> {
      const removed = registry.remove(name);
      if (removed) await persist();
      return removed;
    },
  };
}
