import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveAgentAssignments } from "../assignment-store";
import type { AgentModelAssignments } from "../model-assignment";
import { prepareAgentRouter } from "./bootstrap";

async function withTempDirectory(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "wicked-router-bootstrap-"));
  try { await run(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}

describe("desktop agent router bootstrap", () => {
  test("loads saved assignments and prepares plugin options", async () => withTempDirectory(async (directory) => {
    const assignments: AgentModelAssignments = {
      coder: { primary: { provider: "ollama", modelId: "qwen-coder" } },
    };
    await saveAgentAssignments(directory, assignments);
    const result = await prepareAgentRouter(directory, { build: "coder" });
    expect(result).toMatchObject({
      ready: true,
      options: { assignments, agentRoles: { build: "coder" } },
    });
  }));

  test("leaves routing disabled when no assignment exists", async () => withTempDirectory(async (directory) => {
    expect(await prepareAgentRouter(directory, { build: "coder" })).toMatchObject({
      ready: false,
      reason: "not-configured",
    });
  }));

  test("reports bad mappings without producing plugin options", async () => withTempDirectory(async (directory) => {
    await saveAgentAssignments(directory, {
      coder: { primary: { provider: "ollama", modelId: "qwen-coder" } },
    });
    expect(await prepareAgentRouter(directory, { build: "planner" })).toMatchObject({
      ready: false,
      reason: "invalid",
    });
  }));
});
