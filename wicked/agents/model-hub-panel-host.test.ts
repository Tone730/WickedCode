import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModelHubPanelHost } from "./model-hub-panel-host";
import type { OpenCodeModelRecord } from "./opencode-routing";

async function withTempDirectory(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "wicked-model-hub-panel-host-"));
  try { await run(directory); }
  finally { await rm(directory, { recursive: true, force: true }); }
}

describe("Model Hub panel host bridge", () => {
  test("initializes from the live model list and persists assignments", async () => withTempDirectory(async (directory) => {
    let models: OpenCodeModelRecord[] = [{
      providerID: "ollama", id: "local-coder", enabled: true,
      capabilities: { tools: true }, limit: { context: 32_768 },
    }];
    const host = createModelHubPanelHost({
      appDataDirectory: directory,
      listModels: async () => models,
      requirements: { coder: { requiresTools: true } },
    });

    const initial = await host.initialize();
    expect(initial.inventory.map((item) => item.modelId)).toEqual(["local-coder"]);
    const assigned = await host.assign("coder", {
      primary: { provider: "ollama", modelId: "local-coder" },
    });
    expect(assigned.assignments.overview.rows.find((row) => row.role === "coder")?.status).toBe("ready");
    expect((await host.initialize()).assignments.assignments.coder?.primary.modelId).toBe("local-coder");
  }));

  test("refreshes inventory and readiness while retaining saved preferences", async () => withTempDirectory(async (directory) => {
    let models: OpenCodeModelRecord[] = [{
      providerID: "ollama", id: "coder", enabled: true, capabilities: { tools: true },
    }];
    const host = createModelHubPanelHost({
      appDataDirectory: directory,
      listModels: async () => models,
      requirements: { coder: { requiresTools: true } },
    });
    await host.initialize();
    await host.assign("coder", { primary: { provider: "ollama", modelId: "coder" } });

    models = [{ providerID: "ollama", id: "coder", enabled: false }];
    const refreshed = await host.refresh();
    expect(refreshed.inventory[0]?.enabled).toBe(false);
    expect(refreshed.assignments.assignments.coder?.primary.modelId).toBe("coder");
    expect(refreshed.assignments.overview.rows.find((row) => row.role === "coder")?.status).toBe("unavailable");
  }));

  test("rejects operations before initialization", async () => withTempDirectory(async (directory) => {
    const host = createModelHubPanelHost({ appDataDirectory: directory, listModels: async () => [] });
    await expect(host.refresh()).rejects.toThrow("not been initialized");
    await expect(host.clear("coder")).rejects.toThrow("not been initialized");
  }));
});
