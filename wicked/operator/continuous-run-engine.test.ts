import { describe, expect, test } from "bun:test";
import { runContinuousProfile, type ContinuousRunCheckpoint } from "./continuous-run-engine";
import type { ContinuousRunProfile } from "./continuous-run-profile";

const profile = (overrides: Partial<ContinuousRunProfile> = {}): ContinuousRunProfile => ({
  id: "bounded-loop",
  name: "Bounded loop",
  workspaceRoot: "/workspace",
  prompts: ["inspect", "test"],
  maxRounds: 3,
  maxDurationMs: 60_000,
  maxTokens: 1_000,
  maxRetriesPerRound: 1,
  retryBaseDelayMs: 100,
  requireApprovalForMutations: true,
  ...overrides,
});

describe("continuous run engine", () => {
  test("rotates prompts, persists every round, and completes at the finite limit", async () => {
    const checkpoints: ContinuousRunCheckpoint[] = [];
    const prompts: string[] = [];
    const result = await runContinuousProfile(profile(), {
      executeRound: async ({ prompt }) => {
        prompts.push(prompt);
        return { result: "ok", tokensUsed: 10 };
      },
    }, {
      now: () => 1_000,
      delay: async () => {},
      onCheckpoint: (value) => checkpoints.push(value),
    });
    expect(result.checkpoint.status).toBe("completed");
    expect(result.checkpoint.completedRounds).toBe(3);
    expect(prompts).toEqual(["inspect", "test", "inspect"]);
    expect(checkpoints.some((item) => item.rounds.length === 1)).toBe(true);
    expect(checkpoints.some((item) => item.rounds[0]?.attempts === 1 && item.rounds[0]?.status === "failed")).toBe(false);
    expect(checkpoints.at(-1)?.stopReason).toBe("round-limit");
  });

  test("retries a failed round within the configured cap", async () => {
    let calls = 0;
    const result = await runContinuousProfile(profile(), {
      executeRound: async () => {
        calls += 1;
        if (calls === 1) throw new Error("temporary model error");
        return { result: "recovered", tokensUsed: 5 };
      },
    }, { now: () => 1_000, delay: async () => {} });
    expect(calls).toBe(4);
    expect(result.checkpoint.completedRounds).toBe(3);
    expect(result.checkpoint.rounds[0]?.attempts).toBe(2);
  });

  test("checkpoints each failed attempt before retrying", async () => {
    const checkpoints: ContinuousRunCheckpoint[] = [];
    let calls = 0;
    await runContinuousProfile(profile({ maxRounds: 1 }), {
      executeRound: async () => {
        calls += 1;
        if (calls === 1) throw new Error("first attempt failed");
        return { result: "recovered", tokensUsed: 2 };
      },
    }, {
      now: () => 1_000,
      delay: async () => {},
      onCheckpoint: (value) => checkpoints.push(value),
    });
    expect(checkpoints.some((item) =>
      item.rounds[0]?.attempts === 1 && item.rounds[0]?.error === "first attempt failed"
    )).toBe(true);
  });

  test("caps attempted rounds even when failures are configured to continue", async () => {
    let calls = 0;
    const result = await runContinuousProfile(profile({ maxRounds: 2, maxRetriesPerRound: 0, continueAfterFailure: true }), {
      executeRound: async () => {
        calls += 1;
        throw new Error("still failing");
      },
    }, { now: () => 1_000, delay: async () => {} });
    expect(calls).toBe(2);
    expect(result.checkpoint.rounds).toHaveLength(2);
    expect(result.checkpoint.completedRounds).toBe(0);
    expect(result.checkpoint.status).toBe("failed");
    expect(result.checkpoint.stopReason).toBe("round-failed");
    expect(result.message).toContain("0 succeeded and 2 failed");
  });

  test("keeps round numbers and prompt rotation monotonic after a continued failure", async () => {
    const seen: Array<{ round: number; prompt: string }> = [];
    let calls = 0;
    const result = await runContinuousProfile(profile({
      maxRounds: 3,
      maxRetriesPerRound: 0,
      continueAfterFailure: true,
    }), {
      executeRound: async ({ round, prompt }) => {
        seen.push({ round, prompt });
        calls += 1;
        if (calls === 1) throw new Error("first round failed");
        return { result: "ok", tokensUsed: 1 };
      },
    }, { now: () => 1_000, delay: async () => {} });
    expect(seen).toEqual([
      { round: 1, prompt: "inspect" },
      { round: 2, prompt: "test" },
      { round: 3, prompt: "inspect" },
    ]);
    expect(result.checkpoint.rounds.map((round) => round.round)).toEqual([1, 2, 3]);
    expect(result.checkpoint.completedRounds).toBe(2);
  });

  test("stops fail-closed when spend telemetry is missing", async () => {
    const result = await runContinuousProfile(profile({ maxSpendUsd: 2 }), {
      executeRound: async () => ({ result: "ok", tokensUsed: 10 }),
    }, { now: () => 1_000 });
    expect(result.checkpoint.status).toBe("stopped");
    expect(result.checkpoint.stopReason).toBe("usage-unknown");
    expect(result.checkpoint.completedRounds).toBe(0);
  });

  test("stops when a token budget is crossed before another round", async () => {
    let calls = 0;
    const result = await runContinuousProfile(profile({ maxTokens: 15 }), {
      executeRound: async () => {
        calls += 1;
        return { result: "ok", tokensUsed: 10 };
      },
    }, { now: () => 1_000 });
    expect(calls).toBe(2);
    expect(result.checkpoint.status).toBe("stopped");
    expect(result.checkpoint.stopReason).toBe("token-limit");
    expect(result.checkpoint.completedRounds).toBe(2);
  });

  test("rolls over sessions only at the configured boundary", async () => {
    const sessions: number[] = [];
    const result = await runContinuousProfile(profile({ sessionSwitchAfterRounds: 2 }), {
      executeRound: async ({ session }) => {
        sessions.push(session);
        return { result: "ok", tokensUsed: 1 };
      },
      startSession: async ({ nextSession }) => { sessions.push(nextSession); },
    }, { now: () => 1_000 });
    expect(sessions).toEqual([1, 1, 2, 2]);
    expect(result.checkpoint.session).toBe(2);
  });

  test("persists cancellation and does not start another round", async () => {
    const controller = new AbortController();
    let calls = 0;
    const result = await runContinuousProfile(profile(), {
      executeRound: async () => {
        calls += 1;
        controller.abort();
        return { result: "finished", tokensUsed: 1 };
      },
    }, { signal: controller.signal, now: () => 1_000 });
    expect(result.checkpoint.status).toBe("stopped");
    expect(result.checkpoint.stopReason).toBe("cancelled");
    expect(calls).toBe(1);
  });

  test("rejects a checkpoint from another profile", async () => {
    const checkpoint: ContinuousRunCheckpoint = {
      version: 1,
      profileId: "different",
      workspaceRoot: "/workspace",
      status: "paused",
      completedRounds: 1,
      tokensUsed: 1,
      startedAt: 1,
      updatedAt: 1,
      session: 1,
      rounds: [],
    };
    await expect(runContinuousProfile(profile(), {
      executeRound: async () => ({ result: "unused", tokensUsed: 1 }),
    }, { checkpoint })).rejects.toThrow("does not match");
  });
});
