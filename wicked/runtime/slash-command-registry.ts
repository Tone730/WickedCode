export type WickedCommandMode = "read" | "build";
export interface WickedSlashCommand {
  name: string;
  description: string;
  prompt: string;
  mode: WickedCommandMode;
  aliases?: string[];
}
export interface ParsedSlashCommand {
  name: string;
  args: string;
  command: WickedSlashCommand;
}
const MAX_COMMANDS = 100;
const MAX_NAME = 40;
const MAX_DESCRIPTION = 240;
const MAX_PROMPT = 12_000;
const MAX_INPUT = 16_000;
const NAME_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
const BUILT_INS: readonly WickedSlashCommand[] = [
  { name: "review", description: "Review changes for correctness, regressions, and maintainability.", mode: "read", prompt: "Review the supplied changes. Prioritize correctness, security, regressions, and maintainability. Report findings by severity with precise file and line references. Do not modify files." },
  { name: "test", description: "Identify and run the most relevant tests, then explain failures.", mode: "build", prompt: "Determine the most relevant tests for the requested change. Use only tools and commands permitted by the host. Run focused tests first, report exact commands and outcomes, and do not claim tests passed unless they did." },
  { name: "refactor", description: "Improve structure while preserving externally observable behavior.", mode: "build", prompt: "Refactor the requested area while preserving behavior and public interfaces. Inspect callers and tests first, make the smallest coherent change, and verify with relevant tests." },
  { name: "explain", description: "Explain code paths, dependencies, and behavior with evidence.", mode: "read", prompt: "Explain the requested code or behavior. Trace relevant callers and dependencies, cite precise file references, and clearly distinguish verified facts from inference. Do not modify files." },
  { name: "plan", description: "Create an implementation plan without changing files.", mode: "read", prompt: "Create a step-by-step implementation plan. Identify affected files, dependencies, risks, verification steps, and open questions. Do not modify files or execute commands." },
  { name: "research", description: "Research an implementation question and compare viable approaches.", mode: "read", prompt: "Research the question using available project sources. Compare viable approaches, note trade-offs, and support conclusions with concrete references. Do not modify files." },
  { name: "docs", description: "Draft or update documentation for the requested feature.", mode: "build", prompt: "Improve documentation for the requested feature. Match existing project conventions, keep claims verifiable, and avoid documenting behavior that is not implemented." },
  { name: "security-audit", description: "Inspect trust boundaries, input validation, secrets, and permission paths.", mode: "read", prompt: "Perform a focused security review. Trace untrusted input, secrets, filesystem/network boundaries, authorization, and permission enforcement. Report actionable findings with severity and evidence. Do not modify files." },
  { name: "fix", description: "Diagnose a bug, implement a focused fix, and verify it.", mode: "build", prompt: "Diagnose the reported bug from the relevant code and tests. Implement the smallest safe fix, add regression coverage, and run focused verification. Preserve existing security and approval boundaries." },
  { name: "optimize", description: "Find and address a measured performance bottleneck.", mode: "build", prompt: "Inspect the requested performance path, identify evidence for the bottleneck, and make a focused optimization. Avoid speculative complexity; compare behavior and run relevant tests." },
  { name: "generate-tests", description: "Add focused tests for expected behavior and edge cases.", mode: "build", prompt: "Add tests for the requested behavior, including meaningful edge cases and failure paths. Follow existing test conventions and avoid changing production behavior unless explicitly requested." },
  { name: "summarize", description: "Summarize current changes, risks, and verification status.", mode: "read", prompt: "Summarize the current changes, key decisions, affected areas, remaining risks, and verification actually performed. Do not infer success from missing test output." },
];
function clone(command: WickedSlashCommand): WickedSlashCommand {
  return { ...command, ...(command.aliases ? { aliases: [...command.aliases] } : {}) };
}
function validate(raw: unknown): WickedSlashCommand {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Slash command profile is invalid.");
  const value = raw as Record<string, unknown>;
  if (typeof value.name !== "string" || !NAME_PATTERN.test(value.name)) throw new Error("Slash command name is invalid.");
  if (typeof value.description !== "string" || !value.description.trim() || value.description.length > MAX_DESCRIPTION) throw new Error("Slash command description is invalid.");
  if (typeof value.prompt !== "string" || !value.prompt.trim() || value.prompt.length > MAX_PROMPT) throw new Error("Slash command prompt is invalid.");
  if (value.mode !== "read" && value.mode !== "build") throw new Error("Slash command mode is invalid.");
  if (value.aliases !== undefined && (!Array.isArray(value.aliases) || value.aliases.length > 8 || value.aliases.some((alias) => typeof alias !== "string" || !NAME_PATTERN.test(alias)))) throw new Error("Slash command aliases are invalid.");
  const aliases = (value.aliases as string[] | undefined) ?? [];
  if (new Set(aliases).size !== aliases.length || aliases.includes(value.name)) throw new Error("Slash command aliases must be unique and distinct from the command name.");
  return { name: value.name, description: value.description.trim(), prompt: value.prompt.trim(), mode: value.mode, ...(aliases.length ? { aliases: [...aliases] } : {}) };
}
/** Parses a slash invocation without executing commands or shell text. */
export function parseSlashCommand(input: string, registry: ReturnType<typeof createSlashCommandRegistry>): ParsedSlashCommand | undefined {
  if (typeof input !== "string" || input.length > MAX_INPUT) throw new Error("Slash command input exceeds the 16000 character limit.");
  const match = /^\/([a-z][a-z0-9-]{0,39})(?:\s+([\s\S]*))?$/.exec(input.trim());
  if (!match) return undefined;
  const command = registry.resolve(match[1]);
  if (!command) return undefined;
  return { name: command.name, args: (match[2] ?? "").trim(), command };
}
/** Storage-agnostic command catalog. Persistence and invocation remain host responsibilities. */
export function createSlashCommandRegistry(initial: readonly unknown[] = []) {
  if (!Array.isArray(initial) || initial.length > MAX_COMMANDS) throw new Error("Slash command registry exceeds the 100 command limit.");
  const commands = new Map<string, WickedSlashCommand>();
  const reserved = new Set<string>();
  for (const builtin of BUILT_INS) {
    const item = validate(builtin);
    commands.set(item.name, item);
    reserved.add(item.name);
    for (const alias of item.aliases ?? []) reserved.add(alias);
  }
  for (const raw of initial) {
    const item = validate(raw);
    if (reserved.has(item.name) || (item.aliases ?? []).some((alias) => reserved.has(alias))) throw new Error("Custom slash commands cannot replace built-in commands or aliases.");
    if (commands.has(item.name)) throw new Error("Slash command names must be unique.");
    commands.set(item.name, item);
  }
  const customCount = () => [...commands.keys()].filter((name) => !reserved.has(name)).length;
  return {
    list(options: { includeBuiltIns?: boolean } = {}): WickedSlashCommand[] {
      return [...commands.values()].filter((item) => options.includeBuiltIns !== false || !reserved.has(item.name)).sort((a, b) => a.name.localeCompare(b.name)).map(clone);
    },
    get(name: string): WickedSlashCommand | undefined {
      const item = commands.get(name);
      return item ? clone(item) : undefined;
    },
    resolve(nameOrAlias: string): WickedSlashCommand | undefined {
      const direct = commands.get(nameOrAlias);
      if (direct) return clone(direct);
      const match = [...commands.values()].find((item) => item.aliases?.includes(nameOrAlias));
      return match ? clone(match) : undefined;
    },
    save(raw: unknown): WickedSlashCommand {
      const item = validate(raw);
      if (reserved.has(item.name) || (item.aliases ?? []).some((alias) => reserved.has(alias))) throw new Error("Custom slash commands cannot replace built-in commands or aliases.");
      if (!commands.has(item.name) && customCount() >= MAX_COMMANDS) throw new Error("Slash command registry exceeds the 100 custom command limit.");
      for (const other of commands.values()) {
        if (other.name !== item.name && (other.aliases ?? []).some((alias) => alias === item.name)) throw new Error("Slash command name conflicts with an existing alias.");
        if (other.name !== item.name && (item.aliases ?? []).some((alias) => alias === other.name || other.aliases?.includes(alias))) throw new Error("Slash command alias conflicts with an existing command.");
      }
      commands.set(item.name, clone(item));
      return clone(item);
    },
    remove(name: string): boolean {
      if (reserved.has(name)) return false;
      return commands.delete(name);
    },
    get size(): number { return commands.size; },
  };
}
