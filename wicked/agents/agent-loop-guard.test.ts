import { describe, expect, test } from "bun:test";
import { AgentLoopGuard } from "./agent-loop-guard";

describe("agent loop guard", () => {
  test("warns on repeated identical calls and stops persistent repetition", () => {
    const guard = new AgentLoopGuard({ repeatThreshold: 3 });
    const attempt = { toolName: "read_file", arguments: { path: "src/index.ts" }, outcome: "success" as const };
    expect(guard.record(attempt).action).toBe("continue");
    expect(guard.record(attempt).action).toBe("continue");
    expect(guard.record(attempt)).toMatchObject({ action: "warn", reason: "repeated-call", repeatedCount: 3 });
    expect(guard.record(attempt)).toMatchObject({ action: "stop", reason: "repeated-call", repeatedCount: 4 });
  });

  test("stops repeated identical failures with the same error code", () => {
    const guard = new AgentLoopGuard({ repeatThreshold: 3 });
    const attempt = { toolName: "run_tests", arguments: { target: "unit" }, outcome: "error" as const, errorCode: "TEST_FAILURE" };
    guard.record(attempt);
    guard.record(attempt);
    expect(guard.record(attempt)).toMatchObject({ action: "stop", reason: "repeated-error" });
  });

  test("allows changed arguments and changed failure codes to make progress", () => {
    const guard = new AgentLoopGuard({ repeatThreshold: 3 });
    expect(guard.record({ toolName: "read_file", arguments: { path: "a.ts" } }).action).toBe("continue");
    expect(guard.record({ toolName: "read_file", arguments: { path: "b.ts" } }).action).toBe("continue");
    expect(guard.record({ toolName: "test", arguments: {}, outcome: "error", errorCode: "A" }).action).toBe("continue");
    expect(guard.record({ toolName: "test", arguments: {}, outcome: "error", errorCode: "B" }).action).toBe("continue");
  });

  test("enforces a total call budget and can reset between turns", () => {
    const guard = new AgentLoopGuard({ maxCalls: 2, repeatThreshold: 3, historySize: 3 });
    guard.record({ toolName: "a", arguments: 1 });
    guard.record({ toolName: "b", arguments: 2 });
    expect(guard.record({ toolName: "c", arguments: 3 })).toMatchObject({ action: "stop", reason: "call-budget" });
    guard.reset();
    expect(guard.getCallsUsed()).toBe(0);
    expect(guard.record({ toolName: "c", arguments: 3 }).action).toBe("continue");
  });

  test("rejects invalid limits and missing tool names", () => {
    expect(() => new AgentLoopGuard({ maxCalls: 0 })).toThrow("bounds");
    expect(() => new AgentLoopGuard({ repeatThreshold: 1 })).toThrow("bounds");
    expect(() => new AgentLoopGuard().record({ toolName: "", arguments: {} })).toThrow("Tool name");
  });

  test("fingerprints object keys independent of insertion order", () => {
    const guard = new AgentLoopGuard({ repeatThreshold: 2 });
    guard.record({ toolName: "edit", arguments: { path: "a", content: "b" } });
    expect(guard.record({ toolName: "edit", arguments: { content: "b", path: "a" } })).toMatchObject({
      action: "warn", reason: "repeated-call",
    });
  });
});
