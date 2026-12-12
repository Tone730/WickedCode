import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModelHubController } from "./model-hub-controller";
import type { ModelCapabilityResolver } from "./capability-routing";

async function withTempDirectory(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "wicked-model-hub-controller-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const available: ModelCapabilityResolver = () => ({
  available: true,
  toolCalling: true,
  vision: false,
  contextLength: 32_768,
});

describe("Model Hub controller", () => {
  test("loads empty state and never treats an unassigned role as ready", async () => withTempDirectory(async (directory) => {
    const controller = createModelHubController(directory, available);
    const state = await controller.read();
    expect(state.assignments).toEqual({});
    expect(state.overview.rows.find((row) => row.role === "coder")?.status).toBe("unassigned");
  }));

  test("persists assignments and computes readiness from live capabilities", async () => withTempDirectory(async (directory) => {
    const controller = createModelHubController(directory, available, {
      coder: { requiresTools: true, minimumContext: 16_000 },
    });
    const state = await controller.assign("coder", {
      primary: { provider: "ollama", modelId: "qwen-coder" },
      temperature: 0.2,
      maxOutputTokens: 4096,
    });
    expect(state.overview.rows.find((row) => row.role === "coder")).toMatchObject({
      status: "ready",
      selectedFrom: "primary",
      selected: { provider: "ollama", modelId: "qwen-coder" },
    });
    expect((await controller.read()).assignments).toEqual(state.assignments);
  }));

  test("serializes rapid role changes without losing either update", async () => withTempDirectory(async (directory) => {
    const controller = createModelHubController(directory, available);
    await Promise.all([
      controller.assign("coder", { primary: { provider: "ollama", modelId: "coder" } }),
      controller.assign("reviewer", { primary: { provider: "ollama", modelId: "reviewer" } }),
    ]);
    const state = await controller.read();
    expect(state.assignments.coder?.primary.modelId).toBe("coder");
    expect(state.assignments.reviewer?.primary.modelId).toBe("reviewer");
  }));

  test("rejects invalid assignment without changing persisted state", async () => withTempDirectory(async (directory) => {
    const controller = createModelHubController(directory, available);
    await controller.assign("coder", { primary: { provider: "ollama", modelId: "valid" } });
    await expect(controller.assign("coder", {
      primary: { provider: "not-a-provider", modelId: "invalid" },
    } as never)).rejects.toThrow("Invalid agent assignment");
    expect((await controller.read()).assignments.coder?.primary.modelId).toBe("valid");
  }));

  test("clears a role and rejects unknown runtime role values", async () => withTempDirectory(async (directory) => {
    const controller = createModelHubController(directory, available);
    await controller.assign("coder", { primary: { provider: "ollama", modelId: "coder" } });
    const state = await controller.clear("coder");
    expect(state.overview.rows.find((row) => row.role === "coder")?.status).toBe("unassigned");
    await expect(controller.clear("unknown" as never)).rejects.toThrow("Unknown Wicked Code agent role");
  }));
});
