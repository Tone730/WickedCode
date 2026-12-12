import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcessWithoutNullStreams, SpawnOptions } from "node:child_process";
import { AcpAgentManager } from "./acp-manager";
import type { AcpLaunchSpec } from "./acp-stdio";

function fakeSpawnHarness() {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const child = Object.assign(new EventEmitter(), {
    stdin, stdout, stderr, killed: false, exitCode: null,
    kill: () => true,
  }) as unknown as ChildProcessWithoutNullStreams;
  const requests: Array<{ method: string; id?: number }> = [];
  stdin.on("data", (chunk) => {
    const request = JSON.parse(String(chunk).trim()) as { method: string; id?: number };
    requests.push(request);
    if (!request.id) return;
    const result = request.method === "initialize"
      ? { protocolVersion: 2, capabilities: { session: {} }, info: { name: "fake-goose", version: "1.0" } }
      : request.method === "session/new"
        ? { sessionId: "managed-session" }
        : request.method === "session/prompt"
          ? { stopReason: "end_turn" }
          : {};
    stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result }) + "\n");
  });
  const spawnProcess = ((_command: string, _args: readonly string[], _options: SpawnOptions) => child)
    as typeof import("node:child_process").spawn;
  return { spawnProcess, requests };
}

describe("ACP companion manager", () => {
  test("starts an approved agent, opens a session, prompts, and shuts it down", async () => {
    const harness = fakeSpawnHarness();
    const manager = new AcpAgentManager({ spawnProcess: harness.spawnProcess, requestTimeoutMs: 1000 });
    const launch: AcpLaunchSpec = {
      command: process.execPath,
      args: ["--version"],
      cwd: process.cwd(),
    };
    const state = await manager.start({
      agentId: "goose-agent",
      launch,
      approval: { ...launch, args: [...launch.args] },
      workspace: process.cwd(),
    });
    expect(state).toMatchObject({
      agentId: "goose-agent",
      agentName: "fake-goose",
      sessionId: "managed-session",
      status: "ready",
    });
    expect(manager.list()).toHaveLength(1);
    await expect(manager.prompt("goose-agent", "Inspect this project."))
      .resolves.toMatchObject({ stopReason: "end_turn" });
    await manager.cancel("goose-agent");
    await manager.stop("goose-agent");
    expect(manager.list()).toHaveLength(0);
    expect(harness.requests.map((request) => request.method)).toEqual([
      "initialize", "session/new", "session/prompt", "session/cancel", "session/close",
    ]);
  });

  test("rejects invalid workspace before starting a companion process", async () => {
    const harness = fakeSpawnHarness();
    const manager = new AcpAgentManager({ spawnProcess: harness.spawnProcess });
    const launch: AcpLaunchSpec = { command: process.execPath, args: [], cwd: process.cwd() };
    await expect(manager.start({
      agentId: "goose-agent",
      launch,
      approval: { ...launch, args: [] },
      workspace: "relative/path",
    })).rejects.toThrow("absolute");
    expect(harness.requests).toHaveLength(0);
  });
});
