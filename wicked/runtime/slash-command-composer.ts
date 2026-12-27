import {
  createSlashCommandRegistry,
  parseSlashCommand,
  type ParsedSlashCommand,
  type WickedSlashCommand,
} from "./slash-command-registry";

export interface SlashCommandSuggestion {
  command: WickedSlashCommand;
  matchedBy: "name" | "alias";
  match: string;
}

export interface SlashCommandInvocation {
  commandName: string;
  /** Instructions authored by the command profile; never interpreted as executable code. */
  instruction: string;
  /** User-supplied text stays separate from command instructions. */
  userRequest: string;
  /** Descriptive UI intent only. The host's own permissions remain authoritative. */
  mode: "read" | "build";
}

/**
 * Returns autocomplete candidates only while the composer contains a single
 * slash-prefixed token. It never suggests after ordinary prose or a command's
 * argument separator, avoiding accidental interception of normal chat.
 */
export function getSlashCommandSuggestions(
  input: string,
  registry: ReturnType<typeof createSlashCommandRegistry>,
  options: { limit?: number } = {},
): SlashCommandSuggestion[] {
  if (typeof input !== "string" || input.length > 16000) return [];
  const limit = options.limit ?? 8;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new Error("Slash command suggestion limit must be between 1 and 50.");
  }
  if (!/^\/[a-z0-9-]*$/i.test(input)) return [];
  const query = input.slice(1).toLocaleLowerCase();
  if (!query) return registry.list().slice(0, limit).map((command) => ({
    command, matchedBy: "name" as const, match: command.name,
  }));
  const matches: SlashCommandSuggestion[] = [];
  for (const command of registry.list()) {
    if (command.name.toLocaleLowerCase().startsWith(query)) {
      matches.push({ command, matchedBy: "name", match: command.name });
      continue;
    }
    const alias = command.aliases?.find((item) => item.toLocaleLowerCase().startsWith(query));
    if (alias) matches.push({ command, matchedBy: "alias", match: alias });
  }
  return matches.slice(0, limit);
}

/** Select a suggestion by inserting its canonical name, preserving a trailing space for arguments. */
export function applySlashCommandSuggestion(suggestion: SlashCommandSuggestion): string {
  if (!suggestion || !suggestion.command || typeof suggestion.command.name !== "string") {
    throw new Error("A valid slash command suggestion is required.");
  }
  return "/" + suggestion.command.name + " ";
}

/**
 * Converts a complete composer input into structured model context.
 * User arguments are never interpolated into the trusted instruction string.
 * The caller must still enforce host permissions based on the selected mode.
 */
export function prepareSlashCommandInvocation(
  input: string,
  registry: ReturnType<typeof createSlashCommandRegistry>,
): SlashCommandInvocation | undefined {
  const parsed: ParsedSlashCommand | undefined = parseSlashCommand(input, registry);
  if (!parsed) return undefined;
  return {
    commandName: parsed.name,
    instruction: parsed.command.prompt,
    userRequest: parsed.args,
    mode: parsed.command.mode,
  };
}
