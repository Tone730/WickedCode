import { describe, expect, test } from "bun:test";
import { assertTaskWorkspace, getTaskWorkspaceRoot } from "./task-workspace-binding";

describe("task workspace binding", () => {
  test("reads a task workspace binding without widening the upstream caller contract", () => {
    const signal = new AbortController().signal;
    expect(getTaskWorkspaceRoot({ signal, workspaceRoot: "/workspace/project" })).toBe("/workspace/project");
    expect(getTaskWorkspaceRoot({ signal })).toBeUndefined();
    expect(getTaskWorkspaceRoot({ signal, workspaceRoot: "" })).toBeUndefined();
    expect(getTaskWorkspaceRoot({ signal, workspaceRoot: 42 } as unknown as { signal: AbortSignal })).toBeUndefined();
  });

  test("accepts the exact canonical workspace captured by the plan", () => {
    expect(() => assertTaskWorkspace("/workspace/project", "/workspace/project")).not.toThrow();
  });

  test("rejects a different selected workspace", () => {
    expect(() => assertTaskWorkspace("/workspace/other", "/workspace/project"))
      .toThrow("original workspace");
  });

  test("rejects a missing selected workspace for a task-bound operation", () => {
    expect(() => assertTaskWorkspace("", "/workspace/project")).toThrow("original workspace");
  });

  test("leaves ordinary non-task Operator calls unbound", () => {
    expect(() => assertTaskWorkspace("/workspace/current", undefined)).not.toThrow();
  });
});
