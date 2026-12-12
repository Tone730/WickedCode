import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createOpenCodeModelHub } from "./opencode-model-hub";
import type { OpenCodeModelRecord } from "./opencode-routing";

async function withTempDirectory(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "wicked-opencode-model-hub-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe("OpenCode Model Hub facade", () => {
  test("combines installed inventory with persisted agent assignment state", async () => withTempDirectory(async (directory) => {
    const models: OpenCodeModelRecord[] = [{
      providerID: "ollama",
      id: "coder",
      enabled: true,
      capabilities: { tools: true, vision: false },
      limit: { context: 32_768 },
    }];
    const hub = createOpenCodeModelHub({
      appDataDirectory: directory,
      initialModels: models,
      requirements: { coder: { requiresTools: true, minimumContext: 16_384 } },
    });

    await hub.assign("coder", { primary: { provider: "ollama", modelId: "coder" } });
    const state = await hub.read();
    expect(state.inventory).toHaveLength(1);
    expect(state.inventory[0]?.modelId).toBe("coder");
    expect(state.assignments.overview.rows.find((row) => row.role === "coder")?.status).toBe("ready");
  }));

  test("refresh changes readiness without discarding saved assignments", async () => withTempDirectory(async (directory) => {
    const ready: OpenCodeModelRecord[] = [{
      providerID: "ollama", id: "coder", enabled: true,
      capabilities: { tools: true }, limit: { context: 32_768 },
    }];
    const hub = createOpenCodeModelHub({
      appDataDirectory: directory,
      initialModels: ready,
      requirements: { coder: { requiresTools: true } },
    });
    await hub.assign("coder", { primary: { provider: "ollama", modelId: "coder" } });
    expect((await hub.read()).assignments.overview.rows.find((row) => row.role === "coder")?.status).toBe("ready");

    hub.refresh([{ providerID: "ollama", id: "coder", enabled: false }]);
    const refreshed = await hub.read();
    expect(refreshed.inventory[0]?.enabled).toBe(false);
    expect(refreshed.assignments.assignments.coder?.primary.modelId).toBe("coder");
    expect(refreshed.assignments.overview.rows.find((row) => row.role === "coder")?.status).toBe("unavailable");
  }));

  test("refresh returns a defensive copy of the inventory projection", async () => withTempDirectory(async (directory) => {
    const hub = createOpenCodeModelHub({
      appDataDirectory: directory,
      initialModels: [{ providerID: "ollama", id: "model" }],
    });
    const exposed = hub.refresh([{ providerID: "ollama", id: "model" }]);
    exposed.length = 0;
    expect((await hub.read()).inventory).toHaveLength(1);
  }));
});
