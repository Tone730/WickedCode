import type { AgentRole, ModelProvider, ModelReference } from "./model-assignment";
import type { OpenCodeInventoryEntry } from "./opencode-inventory";
import type { AgentAssignmentOverview, AgentAssignmentOverviewRow } from "./model-hub-assignments";

export interface ModelHubCandidate {
  reference: ModelReference;
  label: string;
  provider: ModelProvider;
  enabled: boolean;
  selectable: boolean;
  capabilitySummary: string[];
}

export interface ModelHubRoleCard {
  role: AgentRole;
  status: AgentAssignmentOverviewRow["status"];
  primary?: ModelReference;
  fallback?: ModelReference;
  selected?: ModelReference;
  selectedFrom?: "primary" | "fallback";
  temperature?: number;
  maxOutputTokens?: number;
  diagnostics: string[];
}

export interface ModelHubScreenState {
  query: string;
  provider?: ModelProvider;
  candidates: ModelHubCandidate[];
  roles: ModelHubRoleCard[];
  counts: { ready: number; unassigned: number; unavailable: number; invalid: number };
}

function candidateFrom(entry: OpenCodeInventoryEntry): ModelHubCandidate {
  const capabilitySummary = [
    entry.capabilities.toolCalling === "unknown"
      ? "Tool calling: unknown"
      : `Tool calling: ${entry.capabilities.toolCalling ? "yes" : "no"}`,
    entry.capabilities.vision === "unknown"
      ? "Vision: unknown"
      : `Vision: ${entry.capabilities.vision ? "yes" : "no"}`,
    entry.capabilities.contextLength === "unknown"
      ? "Context: unknown"
      : `Context: ${entry.capabilities.contextLength.toLocaleString()}`,
  ];
  return {
    reference: { provider: entry.provider, modelId: entry.modelId },
    label: entry.modelId,
    provider: entry.provider,
    enabled: entry.enabled,
    selectable: entry.enabled,
    capabilitySummary,
  };
}

/**
 * Pure presentation projection for the desktop Model Hub.
 * Search and provider filters never mutate the inventory or saved assignments.
 * Disabled models remain visible for diagnosis but cannot be selected.
 */
export function buildModelHubScreenState(input: {
  inventory: readonly OpenCodeInventoryEntry[];
  overview: AgentAssignmentOverview;
  query?: string;
  provider?: ModelProvider;
}): ModelHubScreenState {
  const query = (input.query ?? "").trim().toLocaleLowerCase();
  const allCandidates = input.inventory.map(candidateFrom);
  const candidates = allCandidates
    .filter((candidate) => !input.provider || candidate.provider === input.provider)
    .filter((candidate) => !query ||
      candidate.label.toLocaleLowerCase().includes(query) ||
      candidate.provider.toLocaleLowerCase().includes(query))
    .sort((a, b) => a.provider.localeCompare(b.provider) || a.label.localeCompare(b.label));

  const roles = input.overview.rows.map((row): ModelHubRoleCard => ({
    role: row.role,
    status: row.status,
    ...(row.primary ? { primary: { ...row.primary } } : {}),
    ...(row.fallback ? { fallback: { ...row.fallback } } : {}),
    ...(row.selected ? { selected: { ...row.selected } } : {}),
    ...(row.selectedFrom ? { selectedFrom: row.selectedFrom } : {}),
    ...(row.temperature !== undefined ? { temperature: row.temperature } : {}),
    ...(row.maxOutputTokens !== undefined ? { maxOutputTokens: row.maxOutputTokens } : {}),
    diagnostics: [...row.diagnostics],
  }));

  const counts = {
    ready: roles.filter((role) => role.status === "ready").length,
    unassigned: roles.filter((role) => role.status === "unassigned").length,
    unavailable: roles.filter((role) => role.status === "unavailable").length,
    invalid: roles.filter((role) => role.status === "invalid").length,
  };

  return { query: input.query ?? "", ...(input.provider ? { provider: input.provider } : {}), candidates, roles, counts };
}
