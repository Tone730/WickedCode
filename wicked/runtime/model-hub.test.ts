import { describe, expect, test } from "bun:test";
import { buildModelHub } from "./model-hub";
import type { DiscoveredLocalModel } from "./discovery";

const installed: DiscoveredLocalModel = {
  id: "qwen2.5-coder:7b",
  runtime: "ollama",
  displayName: "Qwen 2.5 Coder 7B",
  sizeBytes: 4_200_000_000,
  family: "qwen2",
  loaded: true,
  capabilities: ["completion", "tools"],
  rawMetadata: {},
};

describe("Model Hub view model", () => {
  test("shows discovered models separately from family catalog presets", () => {
    const rows = buildModelHub({ discovered: [installed] });
    expect(rows[0]).toMatchObject({
      kind: "installed",
      installed: true,
      loaded: true,
      toolCalling: "yes",
    });
    expect(rows.some((row) => row.kind === "catalog" && row.key === "catalog:qwen3-coder-family")).toBe(true);
  });

  test("labels every discovered runtime accurately", () => {
    const runtimes: DiscoveredLocalModel["runtime"][] = [
      "ollama", "lmstudio", "llamacpp", "vllm", "jan", "koboldcpp", "localai",
    ];
    const expected = ["Ollama", "LM Studio", "llama.cpp", "vLLM", "Jan", "KoboldCpp", "LocalAI"];
    const rows = buildModelHub({ discovered: runtimes.map((runtime) => ({ ...installed, runtime })) });
    for (const [index, runtime] of runtimes.entries()) {
      expect(rows.find((row) => row.providers.includes(runtime))?.subtitle).toBe(`Installed in ${expected[index]}`);
    }
  });

  test("filters by provider, install state, task, and search text", () => {
    expect(buildModelHub({ discovered: [installed], filters: { provider: "ollama", install: "installed" } }))
      .toHaveLength(1);
    expect(buildModelHub({ discovered: [installed], filters: { install: "not-installed", task: "coding" } }).length)
      .toBeGreaterThan(0);
    expect(buildModelHub({ discovered: [installed], filters: { query: "qwen 2.5" } }))
      .toHaveLength(1);
  });

  test("does not claim unknown capability metadata is supported", () => {
    const rows = buildModelHub({ discovered: [{ ...installed, capabilities: [] }] });
    expect(rows[0]?.toolCalling).toBe("unknown");
    expect(buildModelHub({ discovered: [{ ...installed, capabilities: [] }], filters: { requiresTools: true } }))
      .toHaveLength(0);
  });

  test("keeps readiness unknown when no artifact recommendation exists", () => {
    const family = buildModelHub().find((row) => row.key === "catalog:qwen3-coder-family");
    expect(family?.readiness).toBe("unknown");
    expect(family?.vision).toBe("unknown");
  });
});
