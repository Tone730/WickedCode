import { describe, expect, test } from "bun:test";
import { buildAgentAssignmentOverview } from "./model-hub-assignments";
import {
  createOpenCodeCapabilityResolver,
  projectOpenCodeInventory,
} from "./opencode-inventory";
import type { OpenCodeModelRecord } from "./opencode-routing";

describe("Model Hub live inventory integration", () => {
  const models: OpenCodeModelRecord[] = [
    {
      providerID: "ollama",
      id: "coder-ready",
      enabled: true,
      capabilities: { tools: true, vision: false },
      limit: { context: 32_768 },
    },
    { providerID: "ollama", id: "capabilities-unknown" },
    {
      providerID: "ollama",
      id: "disabled",
      enabled: false,
      capabilities: { tools: true, vision: false },
      limit: { context: 32_768 },
    },
  ];

  test("only marks a live, tool-capable model ready for the coder role", () => {
    const snapshot = projectOpenCodeInventory(models);
    const resolver = createOpenCodeCapabilityResolver(models);
    const overview = buildAgentAssignmentOverview({
      coder: { primary: { provider: "ollama", modelId: "coder-ready" } },
    }, resolver, { coder: { requiresTools: true, minimumContext: 16_384 } });

    expect(snapshot).toHaveLength(3);
    expect(overview.rows.find((row) => row.role === "coder")?.status).toBe("ready");
  });

  test("unknown capabilities and disabled models remain unavailable", () => {
    const resolver = createOpenCodeCapabilityResolver(models);
    const overview = buildAgentAssignmentOverview({
      coder: {
        primary: { provider: "ollama", modelId: "capabilities-unknown" },
        fallback: { provider: "ollama", modelId: "disabled" },
      },
    }, resolver, { coder: { requiresTools: true, minimumContext: 1 } });

    const coder = overview.rows.find((row) => row.role === "coder");
    expect(coder?.status).toBe("unavailable");
    expect(coder?.selected).toBeUndefined();
    expect(coder?.diagnostics.join(" ")).toContain("does not support tool calling");
  });

  test("an inventory omission is not mistaken for a model that is installed", () => {
    const resolver = createOpenCodeCapabilityResolver(models);
    const overview = buildAgentAssignmentOverview({
      reviewer: { primary: { provider: "ollama", modelId: "not-in-inventory" } },
    }, resolver);

    expect(overview.rows.find((row) => row.role === "reviewer")?.status).toBe("unavailable");
  });
});
