import type { AgentModelAssignment, AgentRole } from "./model-assignment";
import {
  createOpenCodeModelHub,
  type OpenCodeModelHub,
  type OpenCodeModelHubState,
} from "./opencode-model-hub";
import type { OpenCodeModelRecord } from "./opencode-routing";
import type { OpenCodeInventoryOptions } from "./opencode-inventory";
import type { AgentCapabilityRequirements } from "./capability-routing";

export interface ModelHubPanelHost {
  /** Initial provider inventory + persisted assignment snapshot. */
  initialize(): Promise<OpenCodeModelHubState>;
  /** Refresh the provider inventory and recompute live assignment readiness. */
  refresh(): Promise<OpenCodeModelHubState>;
  /** Persist a role assignment and return the updated screen snapshot. */
  assign(role: AgentRole, assignment: AgentModelAssignment): Promise<OpenCodeModelHubState>;
  /** Clear a role assignment and return the updated screen snapshot. */
  clear(role: AgentRole): Promise<OpenCodeModelHubState>;
}

/**
 * Host bridge for the Solid ModelHubPanel. Supply OpenCode's model.list()
 * function and the app's private data directory from the desktop lifecycle.
 * The component receives returned snapshots; the host updates its Solid store
 * after each operation so UI state is never optimistically marked ready.
 */
export function createModelHubPanelHost(input: {
  appDataDirectory: string;
  listModels(): Promise<readonly OpenCodeModelRecord[]>;
  inventoryOptions?: OpenCodeInventoryOptions;
  requirements?: Partial<Record<AgentRole, AgentCapabilityRequirements>>;
}): ModelHubPanelHost {
  let hub: OpenCodeModelHub | undefined;

  const read = async (): Promise<OpenCodeModelHubState> => {
    if (!hub) throw new Error("Model Hub host has not been initialized.");
    return hub.read();
  };

  return {
    async initialize() {
      const models = await input.listModels();
      hub = createOpenCodeModelHub({
        appDataDirectory: input.appDataDirectory,
        initialModels: models,
        ...(input.inventoryOptions ? { inventoryOptions: input.inventoryOptions } : {}),
        ...(input.requirements ? { requirements: input.requirements } : {}),
      });
      return read();
    },

    async refresh() {
      if (!hub) throw new Error("Model Hub host has not been initialized.");
      const models = await input.listModels();
      hub.refresh(models);
      return read();
    },

    async assign(role, assignment) {
      if (!hub) throw new Error("Model Hub host has not been initialized.");
      await hub.assign(role, assignment);
      return read();
    },

    async clear(role) {
      if (!hub) throw new Error("Model Hub host has not been initialized.");
      await hub.clear(role);
      return read();
    },
  };
}
