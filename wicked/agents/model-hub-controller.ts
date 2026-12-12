import { loadAgentAssignments, saveAgentAssignments } from "./assignment-store";
import {
  buildAgentAssignmentOverview,
  WICKED_AGENT_ROLES,
  type AgentAssignmentOverview,
} from "./model-hub-assignments";
import {
  validateAgentAssignments,
  type AgentModelAssignment,
  type AgentModelAssignments,
  type AgentRole,
} from "./model-assignment";
import type {
  AgentCapabilityRequirements,
  ModelCapabilityResolver,
} from "./capability-routing";

export interface ModelHubControllerState {
  assignments: AgentModelAssignments;
  overview: AgentAssignmentOverview;
}

export interface ModelHubController {
  read(): Promise<ModelHubControllerState>;
  assign(role: AgentRole, assignment: AgentModelAssignment): Promise<ModelHubControllerState>;
  clear(role: AgentRole): Promise<ModelHubControllerState>;
}

/**
 * Stateful desktop-host facade for Model Hub agent assignments.
 *
 * Mutations reload the latest persisted document and are serialized per
 * controller instance, preventing two rapid UI changes from overwriting one
 * another. Every write passes the shared assignment validator and atomic store.
 * Live readiness is always recalculated from the caller's current capability
 * resolver; saved preferences alone never imply that a model is ready.
 */
export function createModelHubController(
  appDataDirectory: string,
  getCapabilities: ModelCapabilityResolver,
  requirements: Partial<Record<AgentRole, AgentCapabilityRequirements>> = {},
): ModelHubController {
  let pending: Promise<void> = Promise.resolve();

  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = pending.then(operation, operation);
    pending = result.then(() => undefined, () => undefined);
    return result;
  };

  const buildState = (assignments: AgentModelAssignments): ModelHubControllerState => ({
    assignments: structuredClone(assignments),
    overview: buildAgentAssignmentOverview(assignments, getCapabilities, requirements),
  });

  const readLatest = async (): Promise<AgentModelAssignments> =>
    (await loadAgentAssignments(appDataDirectory)) ?? {};

  const assertRole = (role: AgentRole): void => {
    if (typeof role !== "string" || !WICKED_AGENT_ROLES.includes(role)) {
      throw new Error("Unknown Wicked Code agent role.");
    }
  };

  return {
    async read() {
      await pending;
      return buildState(await readLatest());
    },

    assign(role, assignment) {
      return enqueue(async () => {
        assertRole(role);
        const next = await readLatest();
        next[role] = structuredClone(assignment);
        const errors = validateAgentAssignments(next);
        if (errors.length) throw new Error(`Invalid agent assignment: ${errors.join(" ")}`);
        await saveAgentAssignments(appDataDirectory, next);
        return buildState(next);
      });
    },

    clear(role) {
      return enqueue(async () => {
        assertRole(role);
        const next = await readLatest();
        delete next[role];
        await saveAgentAssignments(appDataDirectory, next);
        return buildState(next);
      });
    },
  };
}
