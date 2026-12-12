import { describe, expect, test } from "bun:test";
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

  test("launches with no shell and speaks ACP JSON-RPC over stdio", async () => {
    const cwd = process.cwd();
    const script = [
      'const readline = require("node:readline");',
      'const rl = readline.createInterface({ input: process.stdin });',
      'rl.on("line", (line) => {',
      '  const request = JSON.parse(line);',
      '  if (request.method === "initialize") process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { protocolVersion: 2, info: { name: "test-agent", version: "1" } } }) + "\\n");',
      '});',
    ].join("\\n");
    const spec = { command: process.execPath, args: ["-e", script], cwd };
    const launched = launchApprovedAcpAgent(spec, { ...spec, args: [...spec.args] });
    const client = new AcpAgentClient(launched.transport, { requestTimeoutMs: 5000 });
    try {
      await expect(client.initialize()).resolves.toMatchObject({
        protocolVersion: 2,
        info: { name: "test-agent" },
      });
    } finally {
      client.close();
      launched.terminate();
    }
  });
});
