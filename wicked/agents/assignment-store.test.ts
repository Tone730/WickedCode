import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadAgentAssignments, saveAgentAssignments } from "./assignment-store";
import type { AgentModelAssignments } from "./model-assignment";

async function withTempDirectory(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "wicked-agent-assignments-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe("persistent agent assignment store", () => {
  test("saves and reloads validated role assignments", async () => withTempDirectory(async (directory) => {
    const assignments: AgentModelAssignments = {
      coder: {
        primary: { provider: "ollama", modelId: "qwen2.5-coder:7b" },
        fallback: { provider: "ollama", modelId: "deepseek-coder:6.7b" },
        temperature: 0.15,
        maxOutputTokens: 4096,
      },
    };
    await saveAgentAssignments(directory, assignments);
    expect(await loadAgentAssignments(directory)).toEqual(assignments);
    const stored = await readFile(join(directory, "agent-assignments.json"), "utf8");
    expect(stored).toContain('"coder"');
  }));

  test("returns undefined when no preferences have been saved", async () => withTempDirectory(async (directory) => {
    expect(await loadAgentAssignments(directory)).toBeUndefined();
  }));

  test("rejects invalid assignments before writing", async () => withTempDirectory(async (directory) => {
    await expect(saveAgentAssignments(directory, {
      coder: { primary: { provider: "bad provider", modelId: "bad" } },
    } as unknown as AgentModelAssignments)).rejects.toThrow("Invalid agent assignments");
    expect(await loadAgentAssignments(directory)).toBeUndefined();
  }));

  test("rejects corrupted or invalid persisted configuration", async () => withTempDirectory(async (directory) => {
    await writeFile(join(directory, "agent-assignments.json"), "{not json", "utf8");
    await expect(loadAgentAssignments(directory)).rejects.toThrow("invalid");
  }));
});
