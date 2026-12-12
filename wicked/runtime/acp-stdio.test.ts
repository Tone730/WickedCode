import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcessWithoutNullStreams, SpawnOptions } from "node:child_process";
import { AcpAgentClient } from "./acp-client";
import { launchApprovedAcpAgent } from "./acp-stdio";

describe("ACP stdio launcher", () => {
  test("requires exact approval before starting a process", () => {
    const cwd = process.cwd();
    expect(() => launchApprovedAcpAgent(
      { command: process.execPath, args: ["-e", "process.exit(0)"], cwd },
      { command: process.execPath, args: ["-e", "process.exit(1)"], cwd },
    )).toThrow("exact command");
    expect(() => launchApprovedAcpAgent(
      { command: process.execPath, args: [], cwd: "relative" },
      { command: process.execPath, args: [], cwd: "relative" },
    )).toThrow("absolute");
  });

  test("uses shell-free stdio and completes an ACP handshake", async () => {
    const cwd = process.cwd();
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const child = Object.assign(new EventEmitter(), {
      stdin, stdout, stderr, killed: false, exitCode: null,
      kill: () => { child.killed = true; return true; },
    }) as unknown as ChildProcessWithoutNullStreams;
    const calls: Array<{ command: string; args: string[]; options: SpawnOptions }> = [];
    stdin.on("data", (chunk) => {
      const request = JSON.parse(String(chunk).trim()) as { id: number };
      stdout.write(JSON.stringify({
        jsonrpc: "2.0",
        id: request.id,
        result: { protocolVersion: 2, info: { name: "test-agent", version: "1" } },
      }) + "\n");
    });
    const spawnFake = ((command: string, args: readonly string[], options: SpawnOptions) => {
      calls.push({ command, args: [...args], options });
      return child;
    }) as typeof import("node:child_process").spawn;
    const spec = { command: process.execPath, args: ["--version"], cwd };
    const launched = launchApprovedAcpAgent(spec, { ...spec, args: [...spec.args] }, spawnFake);
    const client = new AcpAgentClient(launched.transport, { requestTimeoutMs: 1000 });
    try {
      await expect(client.initialize()).resolves.toMatchObject({
        protocolVersion: 2,
        info: { name: "test-agent" },
      });
      expect(calls).toHaveLength(1);
      expect(calls[0].options.shell).toBe(false);
      expect(calls[0].options.cwd).toBe(cwd);
      expect(calls[0].options.stdio).toEqual(["pipe", "pipe", "pipe"]);
    } finally {
      client.close();
      launched.terminate();
    }
  });
});
