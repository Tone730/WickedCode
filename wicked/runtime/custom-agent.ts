/**
 * User-defined specialist agent profiles inspired by Ollie Code's agent registry.
 * Profiles describe capabilities; the host remains responsible for enforcing
 * permissions before exposing or executing tools.
 */
export type CustomAgentMode = "primary" | "subagent" | "all";
export type CustomAgentPermission = "allow" | "ask" | "deny";
export type CustomAgentPermissionRule = CustomAgentPermission | Record<string, CustomAgentPermission>;

export interface WickedCustomAgentProfile {
  version: 1;
  name: string;
  description: string;
  mode: CustomAgentMode;
  systemPrompt: string;
  model?: { provider: string; modelId: string };
  temperature?: number;
  maxIterations: number;
  disabled: boolean;
  permissions: Record<string, CustomAgentPermissionRule>;
}

const PERMISSIONS = new Set<CustomAgentPermission>(["allow", "ask", "deny"]);
const MODES = new Set<CustomAgentMode>(["primary", "subagent", "all"]);

export function validateCustomAgentProfile(value: unknown): WickedCustomAgentProfile {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Custom agent profile must be an object.");
  const item = value as Record<string, unknown>;
  if (item.version !== 1 ||
      typeof item.name !== "string" || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(item.name) || item.name.includes("__") ||
      typeof item.description !== "string" || !item.description.trim() || item.description.length > 500 ||
      !MODES.has(item.mode as CustomAgentMode) ||
      typeof item.systemPrompt !== "string" || item.systemPrompt.length > 12_000 ||
      typeof item.maxIterations !== "number" || !Number.isSafeInteger(item.maxIterations) || item.maxIterations < 1 || item.maxIterations > 100 ||
      typeof item.disabled !== "boolean" ||
      (item.temperature !== undefined && (typeof item.temperature !== "number" || !Number.isFinite(item.temperature) || item.temperature < 0 || item.temperature > 2))) {
    throw new Error("Custom agent profile contains invalid or oversized fields.");
  }

  let model: WickedCustomAgentProfile["model"];
  if (item.model !== undefined) {
    if (!item.model || typeof item.model !== "object" || Array.isArray(item.model)) throw new Error("Custom agent model must be an object.");
    const candidate = item.model as Record<string, unknown>;
    if (typeof candidate.provider !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(candidate.provider) ||
        typeof candidate.modelId !== "string" || !candidate.modelId.trim() || candidate.modelId.length > 256) {
      throw new Error("Custom agent model reference is invalid.");
    }
    model = { provider: candidate.provider, modelId: candidate.modelId.trim() };
  }

  if (!item.permissions || typeof item.permissions !== "object" || Array.isArray(item.permissions)) {
    throw new Error("Custom agent permissions must be an object.");
  }
  const permissionEntries = Object.entries(item.permissions as Record<string, unknown>);
  if (permissionEntries.length > 64) throw new Error("Custom agent may define at most 64 permission rules.");
  const permissions: Record<string, CustomAgentPermissionRule> = {};
  for (const [key, rawRule] of permissionEntries) {
    if (!/^[a-zA-Z0-9_*.-]{1,96}$/.test(key)) throw new Error("Custom agent permission key is invalid.");
    if (typeof rawRule === "string") {
      if (!PERMISSIONS.has(rawRule as CustomAgentPermission)) throw new Error(`Invalid permission action for ${key}.`);
      permissions[key] = rawRule as CustomAgentPermission;
      continue;
    }
    if (!rawRule || typeof rawRule !== "object" || Array.isArray(rawRule)) throw new Error(`Permission rule for ${key} is invalid.`);
    const patterns = Object.entries(rawRule as Record<string, unknown>);
    if (patterns.length > 32) throw new Error(`Permission rule for ${key} has too many patterns.`);
    const normalized: Record<string, CustomAgentPermission> = {};
    for (const [pattern, action] of patterns) {
      if (!pattern.trim() || pattern.length > 256 || typeof action !== "string" || !PERMISSIONS.has(action as CustomAgentPermission)) {
        throw new Error(`Permission pattern for ${key} is invalid.`);
      }
      normalized[pattern] = action as CustomAgentPermission;
    }
    permissions[key] = normalized;
  }

  return {
    version: 1,
    name: item.name,
    description: item.description.trim(),
    mode: item.mode as CustomAgentMode,
    systemPrompt: item.systemPrompt.trim(),
    ...(model ? { model } : {}),
    ...(item.temperature !== undefined ? { temperature: item.temperature as number } : {}),
    maxIterations: item.maxIterations,
    disabled: item.disabled,
    permissions,
  };
}

function matchesPermissionPattern(pattern: string, resource: string): boolean {
  if (pattern === "*") return true;
  const escaped = pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, (character) => "\\" + character)).join(".*");
  return new RegExp("^" + escaped + "$").test(resource);
}

/** Resolve a profile's requested permission; default is ask, never allow. */
export function resolveCustomAgentPermission(
  profileValue: unknown,
  tool: string,
  resource = "*",
): CustomAgentPermission {
  const profile = validateCustomAgentProfile(profileValue);
  if (profile.disabled) return "deny";
  const rule = profile.permissions[tool] ?? profile.permissions["*"];
  if (!rule) return "ask";
  if (typeof rule === "string") return rule;
  const match = Object.entries(rule)
    .filter(([pattern]) => matchesPermissionPattern(pattern, resource))
    .sort(([a], [b]) => b.split("*").join("").length - a.split("*").join("").length)[0];
  return match?.[1] ?? "ask";
}


/**
 * Apply a profile preference as an additional restriction to OpenCode's
 * permission evaluation. Profile "allow" never relaxes a native ask/deny.
 * Unconfigured actions leave the native decision unchanged.
 */
export function resolveCustomAgentPermissionEffect(
  profileValue: unknown,
  action: string,
  resources: readonly string[],
  currentEffect: CustomAgentPermission,
): CustomAgentPermission {
  const profile = validateCustomAgentProfile(profileValue);
  if (profile.disabled) return "deny";

  const hasActionRule = Object.prototype.hasOwnProperty.call(profile.permissions, action);
  const hasWildcardRule = Object.prototype.hasOwnProperty.call(profile.permissions, "*");
  if (!hasActionRule && !hasWildcardRule) return currentEffect;

  const targets = resources.length ? resources : ["*"];
  const decisions = targets.map((resource) => resolveCustomAgentPermission(profile, action, resource));
  const requested = decisions.includes("deny") ? "deny"
    : decisions.includes("ask") ? "ask"
    : "allow";

  if (currentEffect === "deny" || requested === "deny") return "deny";
  if (currentEffect === "ask" || requested === "ask") return "ask";
  return "allow";
}

export interface CustomAgentRuntimeModel {
  providerID: string;
  id: string;
  enabled?: boolean;
}

/** Resolve a requested profile model against the live inventory. Cross-provider
 * changes are deliberately rejected because model.resolve cannot switch providers. */
export function resolveCustomAgentModel(
  profileValue: unknown,
  kind: string,
  current: { providerID: string; id: string },
  models: readonly CustomAgentRuntimeModel[],
  providerAvailable?: (providerID: string) => boolean,
): { providerID: string; id: string } | undefined {
  const profile = validateCustomAgentProfile(profileValue);
  if ((kind !== "primary" && kind !== "subagent") ||
      profile.disabled || !profile.model ||
      (profile.mode !== "all" && profile.mode !== kind) ||
      profile.model.provider !== current.providerID) return undefined;
  const candidate = models.find((model) =>
    model.providerID === current.providerID &&
    (!providerAvailable || providerAvailable(model.providerID)) &&
    model.id === profile.model?.modelId &&
    model.enabled !== false
  );
  return candidate ? { providerID: candidate.providerID, id: candidate.id } : undefined;
}
