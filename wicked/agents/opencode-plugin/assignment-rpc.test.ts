import { describe, expect, test } from "bun:test";
import { createAgentAssignmentController } from "./assignment-rpc";
import type { AgentModelAssignments } from "../model-assignment";

const sample: AgentModelAssignments = {
  coder: { primary: { provider: "ollama", modelId: "qwen-coder" } },
};

function memory() {
  let value: unknown;
  return {
    persistence: {
      load: async () => value,
      save: async (next: AgentModelAssignments) => { value = structuredClone(next); },
    },
    read: () => value,
  };
}

describe("server-side Model Hub assignment RPC state", () => {
  test("loads persisted assignments and returns defensive copies", async () => {
    const store = memory();
    await store.persistence.save(sample);
    const controller = await createAgentAssignmentController(store.persistence);
    const result = controller.read();
    expect(result).toEqual(sample);
    result.coder!.primary.modelId = "mutated";
    expect(controller.read()).toEqual(sample);
  });

  test("persists before publishing a replacement", async () => {
    const store = memory();
    const controller = await createAgentAssignmentController(store.persistence);
    await controller.replace(sample);
    expect(store.read()).toEqual(sample);
    expect(controller.read()).toEqual(sample);
  });

  test("rejects invalid assignments without changing current state", async () => {
    const store = memory();
    const controller = await createAgentAssignmentController(store.persistence);
    await controller.replace(sample);
    await expect(controller.replace({ coder: { primary: { provider: "unknown", modelId: "" } } })).rejects.toThrow();
    expect(controller.read()).toEqual(sample);
    expect(store.read()).toEqual(sample);
  });

  test("fails closed when persisted data is corrupt", async () => {
    const store = memory();
    await store.persistence.save({ coder: { primary: { provider: "not-a-provider", modelId: "" } } } as AgentModelAssignments);
    await expect(createAgentAssignmentController(store.persistence)).rejects.toThrow();
  });
});
