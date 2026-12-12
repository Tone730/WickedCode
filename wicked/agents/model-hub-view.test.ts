import { describe, expect, test } from "bun:test";
import { buildAgentAssignmentOverview } from "./model-hub-assignments";
import { buildModelHubScreenState } from "./model-hub-view";
import type { OpenCodeInventoryEntry } from "./opencode-inventory";
import type { ModelCapabilityResolver } from "./capability-routing";

const inventory: OpenCodeInventoryEntry[] = [
  {
    provider: "ollama",
    modelId: "qwen-coder",
    enabled: true,
    capabilities: { toolCalling: true, vision: false, contextLength: 32_768 },
  },
  {
    provider: "ollama",
    modelId: "offline-model",
    enabled: false,
    capabilities: { toolCalling: "unknown", vision: "unknown", contextLength: "unknown" },
  },
  {
    provider: "openai",
    modelId: "cloud-coder",
    enabled: true,
    capabilities: { toolCalling: true, vision: true, contextLength: 128_000 },
  },
];

const resolve: ModelCapabilityResolver = (reference) => {
  if (reference.modelId === "qwen-coder") {
    return { available: true, toolCalling: true, vision: false, contextLength: 32_768 };
  }
  if (reference.modelId === "cloud-coder") {
    return { available: true, toolCalling: true, vision: true, contextLength: 128_000 };
  }
  return undefined;
};

describe("Model Hub desktop view projection", () => {
  const overview = buildAgentAssignmentOverview({
    coder: {
      primary: { provider: "ollama", modelId: "qwen-coder" },
      fallback: { provider: "openai", modelId: "cloud-coder" },
      temperature: 0.2,
      maxOutputTokens: 4096,
    },
  }, resolve, { coder: { requiresTools: true } });

  test("builds role cards with primary, fallback, selected model and diagnostics", () => {
    const view = buildModelHubScreenState({ inventory, overview });
    const coder = view.roles.find((role) => role.role === "coder");
    expect(coder).toMatchObject({
      status: "ready",
      primary: { provider: "ollama", modelId: "qwen-coder" },
      fallback: { provider: "openai", modelId: "cloud-coder" },
      selected: { provider: "ollama", modelId: "qwen-coder" },
      selectedFrom: "primary",
      temperature: 0.2,
      maxOutputTokens: 4096,
    });
    expect(view.counts.ready).toBe(1);
    expect(view.counts.unassigned).toBe(11);
  });

  test("search and provider filters narrow candidates without changing role state", () => {
    const view = buildModelHubScreenState({ inventory, overview, query: "coder", provider: "openai" });
    expect(view.candidates.map((candidate) => candidate.label)).toEqual(["cloud-coder"]);
    expect(view.roles).toHaveLength(12);
    expect(view.counts.ready).toBe(1);
  });

  test("shows disabled models but prevents selection and preserves unknown labels", () => {
    const view = buildModelHubScreenState({ inventory, overview });
    const offline = view.candidates.find((candidate) => candidate.label === "offline-model");
    expect(offline?.enabled).toBe(false);
    expect(offline?.selectable).toBe(false);
    expect(offline?.capabilitySummary).toEqual([
      "Tool calling: unknown", "Vision: unknown", "Context: unknown",
    ]);
  });

  test("returns defensive role diagnostics and candidate references", () => {
    const view = buildModelHubScreenState({ inventory, overview });
    view.roles[0]?.diagnostics.push("mutated");
    view.candidates[0]!.reference.modelId = "mutated";
    const again = buildModelHubScreenState({ inventory, overview });
    expect(again.roles[0]?.diagnostics).not.toContain("mutated");
    expect(again.candidates[0]?.reference.modelId).not.toBe("mutated");
  });
});
