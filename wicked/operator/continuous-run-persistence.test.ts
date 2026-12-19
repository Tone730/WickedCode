import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openContinuousRunPersistence } from "./continuous-run-persistence";
import { saveContinuousRunCheckpoint } from "./continuous-run-store";
import type { ContinuousRunCheckpoint } from "./continuous-run-engine";
import type { ContinuousRunProfile } from "./continuous-run-profile";

const roots: string[] = [];
async function directory() {
  const path = await mkdtemp(join(tmpdir(), "wicked-run-persistence-"));
  roots.push(path);
  return path;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

const profile = (workspaceRoot = "/workspace"): ContinuousRunProfile => ({
  id: "persistent-loop",
  name: "Persistent loop",
  workspaceRoot,
  prompts: ["inspect"],
  maxRounds: 2,
  maxDurationMs: 60_000,
  maxTokens: 500,
  maxRetriesPerRound: 1,
  retryBaseDelayMs: 100,
  requireApprovalForMutations: true,
});

const checkpoint = (workspaceRoot = "/workspace"): ContinuousRunCheckpoint => ({
  version: 1,
  profileId: "persistent-loop",
  workspaceRoot,
  status: "paused",
  completedRounds: 0,
  tokensUsed: 0,
  startedAt: 1_000,
  updatedAt: 1_000,
  session: 1,
  rounds: [],
});

describe("continuous run persistence adapter", () => {
  test("opens a new run when no checkpoint exists and persists future checkpoints", async () => {
    const root = await directory();
    const persistence = await openContinuousRunPersistence(root, profile());
    expect(persistence.checkpoint).toBeUndefined();
    await persistence.onCheckpoint?.(checkpoint());
    const resumed = await openContinuousRunPersistence(root, profile());
    expect(resumed.checkpoint).toEqual(checkpoint());
  });

  test("loads an existing checkpoint only for the exact selected workspace", async () => {
    const root = await directory();
    await saveContinuousRunCheckpoint(root, checkpoint("/workspace-a"));
    await expect(openContinuousRunPersistence(root, profile("/workspace-b")))
      .rejects.toThrow("different workspace");
  });

  test("refuses to persist a checkpoint for another profile or workspace", async () => {
    const root = await directory();
    const persistence = await openContinuousRunPersistence(root, profile());
    await expect(persistence.onCheckpoint?.(checkpoint("/other-workspace")))
      .rejects.toThrow("outside the selected profile workspace");
  });

  test("rejects invalid profiles before touching persistence", async () => {
    await expect(openContinuousRunPersistence(await directory(), profile("relative/path")))
      .rejects.toThrow("absolute local path");
  });

  test("requires explicit recovery review for a run interrupted mid-execution", async () => {
    const root = await directory();
    await saveContinuousRunCheckpoint(root, {
      ...checkpoint(),
      status: "running",
      rounds: [{
        round: 1,
        promptIndex: 0,
        session: 1,
        attempts: 1,
        status: "failed",
        tokensUsed: 0,
        error: "Process exited before the model result was checkpointed.",
      }],
    });
    await expect(openContinuousRunPersistence(root, profile()))
      .rejects.toThrow("explicit recovery review is required");
  });
});
