import type {
  AgentCapabilityRequirements,
  ModelCapabilityResolver,
} from "./capability-routing";
import {
  createModelHubController,
  type ModelHubController,
} from "./model-hub-controller";
import type { AgentRole } from "./model-assignment";
import {
  createOpenCodeCapabilityResolver,
  projectOpenCodeInventory,
  type OpenCodeInventoryEntry,
  type OpenCodeInventoryOptions,
} from "./opencode-inventory";
import type { OpenCodeModelRecord } from "./opencode-routing";

export interface OpenCodeModelHubState {
  inventory: OpenCodeInventoryEntry[];
  assignments: Awaited<ReturnType<ModelHubController["read"]>>;
}

export interface OpenCodeModelHub {
  /** Refresh the snapshot from OpenCode's current ctx.model.list() result. */
  refresh(models: readonly OpenCodeModelRecord[]): OpenCodeInventoryEntry[];
  /** Read assignments and readiness against the most recently refreshed inventory. */
  read(): Promise<OpenCodeModelHubState>;
  assign: ModelHubController["assign"];
  clear: ModelHubController["clear"];
}

/**
 * Compose the live OpenCode inventory adapter with the persistent Model Hub
 * controller. The resolver is replaceable, so refresh() updates readiness
 * without recreating the controller or losing its serialized mutation queue.
 *
 * Desktop integration should call refresh(await ctx.model.list()) whenever
 * OpenCode's provider/model inventory changes, then read() for the UI state.
 */
export function createOpenCodeModelHub(input: {
  appDataDirectory: string;
  initialModels: readonly OpenCodeModelRecord[];
  inventoryOptions?: OpenCodeInventoryOptions;
  requirements?: Partial<Record<AgentRole, AgentCapabilityRequirements>>;
}): OpenCodeModelHub {
  let inventory = projectOpenCodeInventory(input.initialModels, input.inventoryOptions);
  let resolveCapabilities: ModelCapabilityResolver = createOpenCodeCapabilityResolver(
    input.initialModels,
    input.inventoryOptions,
  );

  const controller = createModelHubController(
    input.appDataDirectory,
    (reference) => resolveCapabilities(reference),
    input.requirements,
  );

  return {
    refresh(models) {
      // Construct both projections before publishing either one.
      const nextInventory = projectOpenCodeInventory(models, input.inventoryOptions);
      const nextResolver = createOpenCodeCapabilityResolver(models, input.inventoryOptions);
      inventory = nextInventory;
      resolveCapabilities = nextResolver;
      return structuredClone(inventory);
    },

    async read() {
      const assignments = await controller.read();
      return {
        inventory: structuredClone(inventory),
        assignments,
      };
    },

    assign: controller.assign,
    clear: controller.clear,
  };
}
