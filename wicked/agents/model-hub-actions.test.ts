import { describe, expect, test } from "bun:test";
import {
  prepareClearModelHubFallback,
  prepareModelHubAssignmentChange,
} from "./model-hub-actions";
import type { OpenCodeInventoryEntry } from "./opencode-inventory";

const inventory: OpenCodeInventoryEntry[] = [
  { provider: "ollama", modelId: "primary", enabled: true, capabilities: { toolCalling: true, vision: false, contextLength: 16_384 } },
  { provider: "openai", modelId: "fallback", enabled: true, capabilities: { toolCalling: true, vision: true, contextLength: 64_000 } },
  { provider: "ollama", modelId: "offline", enabled: false, capabilities: { toolCalling: "unknown", vision: "unknown", contextLength: "unknown" } },
];

describe("Model Hub assignment actions", () => {
  test("changes primary while preserving fallback and generation settings", () => {
    const result = prepareModelHubAssignmentChange({
      assignments: {
        coder: {
          primary: { provider: "ollama", modelId: "old" },
          fallback: { provider: "openai", modelId: "fallback" },
          temperature: 0.25,
          maxOutputTokens: 2048,
        },
      },
      inventory,
      role: "coder",
      slot: "primary",
      reference: { provider: "ollama", modelId: "primary" },
    });
    expect(result.assignment).toEqual({
      primary: { provider: "ollama", modelId: "primary" },
      fallback: { provider: "openai", modelId: "fallback" },
      temperature: 0.25,
      maxOutputTokens: 2048,
    });
  });

  test("sets fallback only to a different live model", () => {
    const result = prepareModelHubAssignmentChange({
      assignments: { coder: { primary: { provider: "ollama", modelId: "primary" } } },
      inventory,
      role: "coder",
      slot: "fallback",
      reference: { provider: "openai", modelId: "fallback" },
    });
    expect(result.assignment.fallback?.modelId).toBe("fallback");
    expect(() => prepareModelHubAssignmentChange({
      assignments: { coder: { primary: { provider: "ollama", modelId: "primary" } } },
      inventory,
      role: "coder",
      slot: "fallback",
      reference: { provider: "ollama", modelId: "primary" },
    })).toThrow("Fallback model must differ");
  });

  test("rejects stale, missing, and disabled inventory candidates", () => {
    for (const modelId of ["offline", "not-installed"]) {
      expect(() => prepareModelHubAssignmentChange({
        assignments: {},
        inventory,
        role: "coder",
        slot: "primary",
        reference: { provider: "ollama", modelId },
      })).toThrow("not currently available");
    }
  });

  test("clears fallback without losing primary or generation settings", () => {
    const result = prepareClearModelHubFallback({
      reviewer: {
        primary: { provider: "ollama", modelId: "primary" },
        fallback: { provider: "openai", modelId: "fallback" },
        temperature: 0.1,
        maxOutputTokens: 1024,
      },
    }, "reviewer");
    expect(result.assignment).toEqual({
      primary: { provider: "ollama", modelId: "primary" },
      temperature: 0.1,
      maxOutputTokens: 1024,
    });
  });

  test("does not mutate the caller's saved assignments", () => {
    const assignments = { coder: { primary: { provider: "ollama" as const, modelId: "primary" } } };
    prepareModelHubAssignmentChange({
      assignments, inventory, role: "coder", slot: "fallback",
      reference: { provider: "openai", modelId: "fallback" },
    });
    expect(assignments.coder?.fallback).toBeUndefined();
  });
});
