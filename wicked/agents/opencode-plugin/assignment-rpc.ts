import { validateAgentAssignments, type AgentModelAssignments } from "../model-assignment";

export interface AgentAssignmentPersistence {
  load(): Promise<unknown>;
  save(assignments: AgentModelAssignments): Promise<void>;
}

/** Server-authoritative assignment state shared by the plugin RPC and routing hook. */
export async function createAgentAssignmentController(persistence: AgentAssignmentPersistence) {
  const stored = await persistence.load();
  let current: AgentModelAssignments = {};
  if (stored !== undefined && stored !== null) {
    const errors = validateAgentAssignments(stored as AgentModelAssignments);
    if (errors.length) throw new Error("Stored Wicked Code assignments are invalid: " + errors.join(" "));
    current = structuredClone(stored as AgentModelAssignments);
  }

  return {
    read(): AgentModelAssignments {
      return structuredClone(current);
    },
    async replace(value: unknown): Promise<void> {
      const errors = validateAgentAssignments(value as AgentModelAssignments);
      if (errors.length) throw new Error("Invalid Wicked Code assignments: " + errors.join(" "));
      const next = structuredClone(value as AgentModelAssignments);
      await persistence.save(next);
      current = next;
    },
  };
}
