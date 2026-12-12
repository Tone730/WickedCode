import type { AgentModelAssignment, AgentModelAssignments, AgentRole, ModelReference } from "./model-assignment";
import { validateAgentAssignments } from "./model-assignment";
import type { OpenCodeInventoryEntry } from "./opencode-inventory";

export type ModelAssignmentSlot = "primary" | "fallback";

export interface ModelHubAssignmentChange {
  role: AgentRole;
  assignment: AgentModelAssignment;
}

/**
 * Prepare a validated assignment mutation from a visible inventory candidate.
 * The candidate must still exist and be enabled in the latest snapshot; callers
 * should refresh inventory immediately before committing a UI selection.
 */
export function prepareModelHubAssignmentChange(input: {
  assignments: AgentModelAssignments;
  inventory: readonly OpenCodeInventoryEntry[];
  role: AgentRole;
  slot: ModelAssignmentSlot;
  reference: ModelReference;
}): ModelHubAssignmentChange {
  const candidate = input.inventory.find((entry) =>
    entry.provider === input.reference.provider &&
    entry.modelId === input.reference.modelId,
  );
  if (!candidate || !candidate.enabled) {
    throw new Error("Selected model is not currently available in the live inventory.");
  }

  const current = input.assignments[input.role];
  const next: AgentModelAssignment = current
    ? structuredClone(current)
    : { primary: { ...input.reference } };

  if (input.slot === "primary") {
    next.primary = { ...input.reference };
  } else {
    if (next.primary.provider === input.reference.provider &&
        next.primary.modelId === input.reference.modelId) {
      throw new Error("Fallback model must differ from the primary model.");
    }
    next.fallback = { ...input.reference };
  }

  const nextAssignments = { ...structuredClone(input.assignments), [input.role]: next };
  const errors = validateAgentAssignments(nextAssignments);
  if (errors.length) throw new Error(`Invalid agent assignment: ${errors.join(" ")}`);
  return { role: input.role, assignment: next };
}

/** Remove only the fallback slot while preserving primary and generation settings. */
export function prepareClearModelHubFallback(
  assignments: AgentModelAssignments,
  role: AgentRole,
): ModelHubAssignmentChange {
  const current = assignments[role];
  if (!current) throw new Error("Cannot clear fallback for an unassigned role.");
  const next = structuredClone(current);
  delete next.fallback;
  return { role, assignment: next };
}
