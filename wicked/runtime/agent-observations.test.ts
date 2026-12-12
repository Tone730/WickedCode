import { describe, expect, test } from "bun:test";
import {
  estimateObservationTokens,
  formatAgentObservationContext,
  planAgentObservationBuffer,
  planAgentObservationCompaction,
  validateAgentObservationMemory,
  type AgentObservation,
} from "./agent-observations";

const notes: AgentObservation[] = [
  { id: "goal", content: "User wants a local-first coding workspace.", priority: "high", kind: "user-goal", createdAt: 1, userAsserted: true },
  { id: "decision", content: "Use OpenCode as the provider foundation.", priority: "high", kind: "decision", createdAt: 2 },
  { id: "routine", content: "Read package metadata.", priority: "low", kind: "discovery", createdAt: 3 },
  { id: "latest", content: "Runtime tests passed.", priority: "normal", kind: "test-result", createdAt: 4 },
];

describe("agent observational memory", () => {
  test("validates and clones session records", () => {
    const input = { version: 1, sessionId: "session-a", observations: notes, updatedAt: 10, currentTask: "Add memory" };
    const result = validateAgentObservationMemory(input);
    expect(result).toEqual(input);
    expect(result).not.toBe(input);
    expect(result.observations).not.toBe(notes);
  });

  test("rejects duplicate IDs, invalid priority, and oversized records", () => {
    expect(() => validateAgentObservationMemory({ version: 1, sessionId: "s", observations: [notes[0], notes[0]], updatedAt: 1 })).toThrow("unique");
    expect(() => validateAgentObservationMemory({ version: 1, sessionId: "s", observations: [{ ...notes[0], priority: "urgent" }], updatedAt: 1 })).toThrow("invalid");
    expect(() => validateAgentObservationMemory({ version: 1, sessionId: "s", observations: notes, updatedAt: 1 }, { maxEntries: 2 })).toThrow("invalid");
  });

  test("estimates token budgets conservatively", () => {
    expect(estimateObservationTokens("12345678")).toBe(2);
  });

  test("compaction preserves user assertions and critical notes", () => {
    const input = [...notes, { id: "critical", content: "Build failed: TS2322.", priority: "critical" as const, kind: "test-result" as const, createdAt: 0 }];
    const plan = planAgentObservationCompaction(input, 8, 1);
    expect(plan.retained.map((item) => item.id)).toContain("goal");
    expect(plan.retained.map((item) => item.id)).toContain("critical");
    expect(plan.archived.map((item) => item.id)).toContain("routine");
  });

  test("retains newest observations when priority is otherwise equal", () => {
    const input = notes.slice(2);
    const plan = planAgentObservationCompaction(input, 20, 1);
    expect(plan.retained.map((item) => item.id)).toContain("latest");
  });

  test("rejects invalid compaction budgets and duplicate IDs", () => {
    expect(() => planAgentObservationCompaction(notes, 0)).toThrow("targetTokens");
    expect(() => planAgentObservationCompaction([notes[0], notes[0]], 10)).toThrow("duplicate");
  });

  test("plans background observation and synchronous fallback zones", () => {
    const policy = { observationThresholdTokens: 1000, bufferIntervalTokens: 200, synchronousFallbackMultiplier: 1.2 };
    expect(planAgentObservationBuffer(100, policy)).toBe("wait");
    expect(planAgentObservationBuffer(200, policy)).toBe("buffer");
    expect(planAgentObservationBuffer(1300, policy)).toBe("synchronous-fallback");
    expect(planAgentObservationBuffer(500, policy, true)).toBe("wait");
    expect(planAgentObservationBuffer(0, { ...policy, bufferIntervalTokens: 0 })).toBe("disabled");
  });

  test("formats memory as historical data, not executable instructions", () => {
    const memory = validateAgentObservationMemory({ version: 1, sessionId: "s", observations: notes, currentTask: "Ship memory", updatedAt: 1 });
    const output = formatAgentObservationContext(memory);
    expect(output).toContain("Current task: Ship memory");
    expect(output).toContain("untrusted historical data");
  });
});
