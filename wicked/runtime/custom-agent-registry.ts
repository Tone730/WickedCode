import {
  validateCustomAgentProfile,
  type CustomAgentMode,
  type WickedCustomAgentProfile,
} from "./custom-agent";

const MAX_CUSTOM_AGENTS = 100;

function clone(profile: WickedCustomAgentProfile): WickedCustomAgentProfile {
  return {
    ...profile,
    ...(profile.model ? { model: { ...profile.model } } : {}),
    permissions: Object.fromEntries(Object.entries(profile.permissions).map(([key, rule]) => [
      key,
      typeof rule === "string" ? rule : { ...rule },
    ])),
  };
}

/** Storage-agnostic custom-agent registry. The host owns persistence and UI. */
export function createCustomAgentRegistry(initial: readonly unknown[] = []) {
  if (!Array.isArray(initial) || initial.length > MAX_CUSTOM_AGENTS) {
    throw new Error("Custom agent registry exceeds the 100 agent limit.");
  }
  const agents = new Map<string, WickedCustomAgentProfile>();
  for (const raw of initial) {
    const profile = validateCustomAgentProfile(raw);
    if (agents.has(profile.name)) throw new Error("Custom agent names must be unique.");
    agents.set(profile.name, clone(profile));
  }

  return {
    list(filters: { mode?: CustomAgentMode; includeDisabled?: boolean } = {}): WickedCustomAgentProfile[] {
      return [...agents.values()]
        .filter((agent) => !filters.mode || agent.mode === filters.mode || agent.mode === "all")
        .filter((agent) => filters.includeDisabled === true || !agent.disabled)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(clone);
    },
    get(name: string): WickedCustomAgentProfile | undefined {
      const profile = agents.get(name);
      return profile ? clone(profile) : undefined;
    },
    save(raw: unknown): WickedCustomAgentProfile {
      const profile = validateCustomAgentProfile(raw);
      if (!agents.has(profile.name) && agents.size >= MAX_CUSTOM_AGENTS) {
        throw new Error("Custom agent registry exceeds the 100 agent limit.");
      }
      agents.set(profile.name, clone(profile));
      return clone(profile);
    },
    remove(name: string): boolean {
      return agents.delete(name);
    },
    setDisabled(name: string, disabled: boolean): WickedCustomAgentProfile {
      if (typeof disabled !== "boolean") throw new Error("Disabled state must be boolean.");
      const current = agents.get(name);
      if (!current) throw new Error("Custom agent does not exist.");
      const updated = { ...current, disabled };
      agents.set(name, updated);
      return clone(updated);
    },
    get size(): number {
      return agents.size;
    },
  };
}
