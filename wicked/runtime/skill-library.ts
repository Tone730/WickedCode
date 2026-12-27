export type SkillScope = "builtin" | "user" | "project";

export type WickedSkill = {
  id: string;
  name: string;
  description: string;
  scope: SkillScope;
  sourcePath: string;
  instructions: string;
  tags: string[];
  modelHint?: string;
  trust: "untrusted";
  source?: {
    provider: "github";
    repository: string;
    path: string;
    revision: string;
    license: string;
    licenseUrl?: string;
    contentSha: string;
  };
};

const MAX_SKILLS = 500;
const MAX_DOCUMENT_LENGTH = 64_000;
const MAX_FRONTMATTER_LENGTH = 4_000;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_TAGS = 20;
const SCOPE_PRIORITY: Record<SkillScope, number> = { builtin: 0, user: 1, project: 2 };

function unquote(value: string): string {
  const trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).replace(trimmed[0] === '"' ? /\\n/g : /\\'/g, trimmed[0] === '"' ? "\n" : "'");
  }
  return trimmed;
}

function normalizePath(path: string): string {
  const normalized = path.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized || normalized.startsWith("/") || normalized.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("Skill source path must be a safe relative path.");
  }
  return normalized;
}

/**
 * Parses the deliberately small, safe SKILL.md frontmatter subset used by Wicked Code.
 * Tool/permission metadata from imported skill formats is ignored: a skill can never
 * grant tools, change approvals, or widen the host's permission policy.
 */
export function parseSkillMarkdown(markdown: string, scope: SkillScope, sourcePath: string): WickedSkill {
  if (typeof markdown !== "string" || markdown.length > MAX_DOCUMENT_LENGTH) {
    throw new Error("Skill document must not exceed 64000 characters.");
  }
  if (!["builtin", "user", "project"].includes(scope)) throw new Error("Unsupported skill scope.");
  const safePath = normalizePath(sourcePath);
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match || match[1].length > MAX_FRONTMATTER_LENGTH) {
    throw new Error("Skill document must start with a bounded YAML frontmatter block.");
  }

  const metadata: Record<string, string> = {};
  let activeList: string | null = null;
  const tags: string[] = [];
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("-") && activeList === "tags") {
      tags.push(unquote(line.slice(1)));
      continue;
    }
    const entry = rawLine.match(/^([a-zA-Z][a-zA-Z0-9_-]*):\s*(.*)$/);
    if (!entry) throw new Error("Skill frontmatter contains unsupported YAML syntax.");
    const key = entry[1].toLowerCase();
    const value = entry[2].trim();
    activeList = null;
    if (key === "tags" && !value) {
      activeList = "tags";
    } else if (key === "tags" && value.startsWith("[") && value.endsWith("]")) {
      tags.push(...value.slice(1, -1).split(",").map(unquote).filter(Boolean));
    } else if (key === "allowed-tools" || key === "allowed_tools" || key === "permissions" || key === "tools") {
      // Compatibility-only metadata. It is never converted into executable permissions.
      continue;
    } else if (["name", "description", "model", "version"].includes(key)) {
      metadata[key] = unquote(value);
    } else {
      throw new Error(`Unsupported skill metadata field: ${key}`);
    }
  }

  const name = metadata.name?.trim() ?? "";
  const description = metadata.description?.trim() ?? "";
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) throw new Error("Skill name must be a lowercase slug of up to 64 characters.");
  if (!description || description.length > MAX_DESCRIPTION_LENGTH) throw new Error("Skill description must be 1 to 500 characters.");
  if (tags.length > MAX_TAGS || tags.some((tag) => !tag.trim() || tag.trim().length > 48)) {
    throw new Error("Skill tags must contain at most 20 values of 1 to 48 characters.");
  }
  const instructions = match[2].trim();
  if (!instructions) throw new Error("Skill instructions cannot be empty.");
  if (metadata.model && metadata.model.length > 120) throw new Error("Skill model hint is too long.");

  return {
    id: name,
    name,
    description,
    scope,
    sourcePath: safePath,
    instructions,
    tags: [...new Set(tags.map((tag) => tag.trim()))],
    ...(metadata.model ? { modelHint: metadata.model } : {}),
    trust: "untrusted",
  };
}

/** Storage-agnostic skill catalog. The host owns persistence and permission enforcement. */
export function createSkillLibrary(initial: readonly WickedSkill[] = []) {
  if (!Array.isArray(initial) || initial.length > MAX_SKILLS) throw new Error("Skill library exceeds the 500 skill limit.");
  const entries = new Map<string, WickedSkill>();
  const clone = (skill: WickedSkill): WickedSkill => ({ ...skill, tags: [...skill.tags], ...(skill.source ? { source: { ...skill.source } } : {}) });
  for (const skill of initial) {
    const key = `${skill.scope}:${skill.id}`;
    if (entries.has(key)) throw new Error("Skill IDs must be unique within a scope.");
    entries.set(key, clone(skill));
  }

  return {
    list(filters: { scope?: SkillScope; query?: string } = {}): WickedSkill[] {
      const query = filters.query?.trim().toLocaleLowerCase() ?? "";
      return [...entries.values()]
        .filter((skill) => !filters.scope || skill.scope === filters.scope)
        .filter((skill) => !query || [skill.name, skill.description, skill.instructions, ...skill.tags].some((value) => value.toLocaleLowerCase().includes(query)))
        .sort((a, b) => SCOPE_PRIORITY[b.scope] - SCOPE_PRIORITY[a.scope] || a.name.localeCompare(b.name))
        .map(clone);
    },
    /** Project overrides user, and user overrides built-in for the same skill ID. */
    resolve(id: string): WickedSkill | undefined {
      const candidates = [...entries.values()].filter((skill) => skill.id === id);
      const winner = candidates.sort((a, b) => SCOPE_PRIORITY[b.scope] - SCOPE_PRIORITY[a.scope])[0];
      return winner ? clone(winner) : undefined;
    },
    save(skill: WickedSkill): WickedSkill {
      if (!skill || !["builtin", "user", "project"].includes(skill.scope)) throw new Error("Unsupported skill scope.");
      const key = `${skill.scope}:${skill.id}`;
      if (!entries.has(key) && entries.size >= MAX_SKILLS) throw new Error("Skill library exceeds the 500 skill limit.");
      const safePath = normalizePath(skill.sourcePath);
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(skill.id) || skill.id !== skill.name) throw new Error("Skill ID must match its lowercase name.");
      if (skill.trust !== "untrusted") throw new Error("Skills must remain untrusted prompt content.");
      if (skill.source && (skill.source.provider !== "github" ||
          !/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(skill.source.repository) ||
          !/^[a-f0-9]{40}$/.test(skill.source.revision) ||
          typeof skill.source.path !== "string" || skill.source.path.length > 512 ||
          typeof skill.source.license !== "string" || skill.source.license.length > 128 ||
          typeof skill.source.contentSha !== "string" || skill.source.contentSha.length > 128)) {
        throw new Error("Marketplace source provenance is invalid.");
      }
      const saved = clone({ ...skill, sourcePath: safePath });
      entries.set(key, saved);
      return clone(saved);
    },
    remove(scope: SkillScope, id: string): boolean { return entries.delete(`${scope}:${id}`); },
    get size(): number { return entries.size; },
  };
}
