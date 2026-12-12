import { describe, expect, test } from "bun:test";
import { createWickedOperator, type CommandOutput, type OperatorHost } from "./operator";

function fake(approved: boolean) {
  const calls: string[] = [];
  const output: CommandOutput = { exitCode: 0, stdout: "ok", stderr: "", durationMs: 2 };
  const host: OperatorHost = {
    run: async (request) => { calls.push(request.executable); return output; },
    approve: async () => approved,
  };
  return { calls, operator: createWickedOperator(host) };
}

describe("Wicked Operator command execution", () => {
  test("executes read-only commands directly and returns output", async () => {
    const state = fake(false);
    const result = await state.operator.execute({ executable: "git", args: ["status"], cwd: "/repo", workspaceRoot: "/repo", purpose: "inspect" });
    expect(result.status).toBe("completed");
    expect(state.calls).toEqual(["git"]);
  });

  test("requires explicit approval for writes and builds", async () => {
    const state = fake(false);
    const result = await state.operator.execute({ executable: "bun", args: ["test"], cwd: "/repo", workspaceRoot: "/repo", purpose: "run tests" });
    expect(result.status).toBe("approval-required");
    expect(state.calls).toHaveLength(0);
  });

  test("runs approved commands", async () => {
    const state = fake(true);
    const result = await state.operator.execute({ executable: "mkdir", args: ["dist"], cwd: "/repo", workspaceRoot: "/repo", purpose: "create build output" });
    expect(result.status).toBe("completed");
    expect(state.calls).toEqual(["mkdir"]);
  });

  test("never runs blocked commands even if caller says approved", async () => {
    const state = fake(true);
    const result = await state.operator.execute({ executable: "powershell", args: ["-Command", "whoami"], cwd: "/repo", workspaceRoot: "/repo", purpose: "run shell" }, { approvalGranted: true });
    expect(result.status).toBe("denied");
    expect(state.calls).toHaveLength(0);
  });
});
