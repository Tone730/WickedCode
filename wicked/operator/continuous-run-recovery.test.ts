import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContinuousRunCheckpoint } from "./continuous-run-engine";
import type { ContinuousRunProfile } from "./continuous-run-profile";
import { saveContinuousRunCheckpoint, readContinuousRunCheckpoint } from "./continuous-run-store";
import { inspectContinuousRunRecovery, resolveContinuousRunRecovery } from "./continuous-run-recovery";

const roots: string[] = [];
async function makeDirectory() {
  const path = await mkdtemp(join(tmpdir(), "wicked-run-recovery-"));
  roots.push(path);
  return path;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});
const profile: ContinuousRunProfile = {
  id: "recovery-profile", name: "Recovery", workspaceRoot: "/workspace",
  prompts: ["inspect"], maxRounds: 3, maxDurationMs: 60_000, maxTokens: 1_000,
  maxRetriesPerRound: 1, retryBaseDelayMs: 100, requireApprovalForMutations: true,
};
const interrupted = (): ContinuousRunCheckpoint => ({
  version: 1, profileId: profile.id, workspaceRoot: profile.workspaceRoot,
  status: "running", completedRounds: 1, tokensUsed: 42, startedAt: 100, updatedAt: 200,
  session: 1, rounds: [
    { round: 1, promptIndex: 0, session: 1, attempts: 1, status: "completed", tokensUsed: 42, result: "done" },
    { round: 2, promptIndex: 0, session: 1, attempts: 1, status: "failed", tokensUsed: 0, error: "interrupted" },
  ],
});

describe("continuous run recovery review", () => {
  test("inspects interrupted work without changing the checkpoint", async () => {
    const root = await makeDirectory();
    await saveContinuousRunCheckpoint(root, interrupted());
    const review = await inspectContinuousRunRecovery(root, profile);
    expect(review?.requiresReview).toBe(true);
    expect(review?.lastConfirmedRound).toBe(1);
    expect(review?.interruptedRound?.round).toBe(2);
    expect((await readContinuousRunCheckpoint(root, profile.id)).status).toBe("running");
  });

  test("requires acknowledgement before clearing an interrupted round for retry", async () => {
    const root = await makeDirectory();
    await saveContinuousRunCheckpoint(root, interrupted());
    const review = (await inspectContinuousRunRecovery(root, profile))!;
    await expect(resolveContinuousRunRecovery(root, review, {
      action: "retry-interrupted-round",
      acknowledgePossibleDuplicateSideEffect: false as unknown as true,
    })).rejects.toThrow("explicit acknowledgement");
  });

  test("explicit retry preserves recorded usage and returns a paused checkpoint", async () => {
    const root = await makeDirectory();
    await saveContinuousRunCheckpoint(root, interrupted());
    const review = (await inspectContinuousRunRecovery(root, profile))!;
    const next = await resolveContinuousRunRecovery(root, review, {
      action: "retry-interrupted-round",
      acknowledgePossibleDuplicateSideEffect: true,
    });
    expect(next.status).toBe("paused");
    expect(next.rounds).toHaveLength(1);
    expect(next.completedRounds).toBe(1);
    expect(next.tokensUsed).toBe(42);
    expect(next.recoveryAudit).toEqual([{
      action: "retry-interrupted-round",
      decidedAt: expect.any(Number),
      lastConfirmedRound: 1,
      interruptedRound: 2,
      duplicateSideEffectAcknowledged: true,
    }]);
    expect((await readContinuousRunCheckpoint(root, profile.id)).status).toBe("paused");
  });

  test("abandoning marks the run terminal without replaying work", async () => {
    const root = await makeDirectory();
    await saveContinuousRunCheckpoint(root, interrupted());
    const review = (await inspectContinuousRunRecovery(root, profile))!;
    const next = await resolveContinuousRunRecovery(root, review, { action: "abandon" });
    expect(next.status).toBe("stopped");
    expect(next.rounds).toHaveLength(2);
    expect(next.recoveryAudit?.[0]).toMatchObject({
      action: "abandon",
      lastConfirmedRound: 1,
      interruptedRound: 2,
      duplicateSideEffectAcknowledged: false,
    });
  });

  test("derives audit metadata from the checkpoint, not mutable review fields", async () => {
    const root = await makeDirectory();
    await saveContinuousRunCheckpoint(root, interrupted());
    const review = (await inspectContinuousRunRecovery(root, profile))!;
    review.lastConfirmedRound = 99;
    review.interruptedRound = undefined;
    const next = await resolveContinuousRunRecovery(root, review, {
      action: "retry-interrupted-round",
      acknowledgePossibleDuplicateSideEffect: true,
    });
    expect(next.recoveryAudit?.[0]).toMatchObject({
      lastConfirmedRound: 1,
      interruptedRound: 2,
    });
  });

  test("rejects stale review after checkpoint changes", async () => {
    const root = await makeDirectory();
    await saveContinuousRunCheckpoint(root, interrupted());
    const review = (await inspectContinuousRunRecovery(root, profile))!;
    // Same-millisecond writes can retain updatedAt; compare the complete checkpoint.
    await saveContinuousRunCheckpoint(root, { ...interrupted(), lastError: "checkpoint changed" });
    await expect(resolveContinuousRunRecovery(root, review, { action: "abandon" }))
      .rejects.toThrow("stale");
  });
});
