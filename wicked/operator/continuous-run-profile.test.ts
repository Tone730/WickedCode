import { describe, expect, test } from "bun:test";
import {
  getContinuousRunStopReason,
  promptForContinuousRunRound,
  validateContinuousRunProfile,
  type ContinuousRunProfile,
} from "./continuous-run-profile";

const validProfile = (): ContinuousRunProfile => ({
  id: "nightly-maintenance",
  name: "Nightly maintenance",
  workspaceRoot: "C:\\work\\project",
  prompts: ["Inspect current failures and fix one issue.", "Run focused tests and update the handoff."],
  maxRounds: 8,
  maxDurationMs: 60 * 60 * 1000,
  maxTokens: 500_000,
  maxRetriesPerRound: 2,
  retryBaseDelayMs: 1_000,
  maxSpendUsd: 5,
  sessionSwitchAfterRounds: 4,
  continueAfterFailure: false,
  requireApprovalForMutations: true,
});

describe("continuous run profile policy", () => {
  test("accepts bounded profiles with explicit mutation approval", () => {
    expect(validateContinuousRunProfile(validProfile())).toEqual([]);
  });

  test("rejects unlimited rounds, excessive duration, unbounded retries, and missing approvals", () => {
    const profile = validProfile();
    expect(validateContinuousRunProfile({
      ...profile,
      maxRounds: 0,
      maxDurationMs: 25 * 60 * 60 * 1000,
      maxRetriesPerRound: 6,
      requireApprovalForMutations: false as true,
    })).toEqual(expect.arrayContaining([
      expect.stringContaining("unlimited runs are not supported"),
      expect.stringContaining("24 hours"),
      expect.stringContaining("Retries"),
      expect.stringContaining("approvals"),
    ]));
  });

  test("rejects invalid workspace paths, empty prompts, and invalid budgets", () => {
    const profile = validProfile();
    expect(validateContinuousRunProfile({
      ...profile,
      workspaceRoot: "relative/project",
      prompts: ["  "],
      maxTokens: 0,
      maxSpendUsd: Number.NaN,
    })).toEqual(expect.arrayContaining([
      expect.stringContaining("absolute local path"),
      expect.stringContaining("prompt"),
      expect.stringContaining("token budget"),
      expect.stringContaining("spend limit"),
    ]));
  });

  test("rotates prompts deterministically across rounds", () => {
    const profile = validProfile();
    expect(promptForContinuousRunRound(profile, 0)).toBe(profile.prompts[0]);
    expect(promptForContinuousRunRound(profile, 1)).toBe(profile.prompts[1]);
    expect(promptForContinuousRunRound(profile, 2)).toBe(profile.prompts[0]);
    expect(() => promptForContinuousRunRound(profile, -1)).toThrow();
  });

  test("stops before another round when a finite budget is reached", () => {
    const profile = validProfile();
    expect(getContinuousRunStopReason(profile, {
      completedRounds: 8, elapsedMs: 1, tokensUsed: 1, spendUsd: 0,
    })).toBe("round-limit");
    expect(getContinuousRunStopReason(profile, {
      completedRounds: 1, elapsedMs: profile.maxDurationMs, tokensUsed: 1, spendUsd: 0,
    })).toBe("duration-limit");
    expect(getContinuousRunStopReason(profile, {
      completedRounds: 1, elapsedMs: 1, tokensUsed: profile.maxTokens, spendUsd: 0,
    })).toBe("token-limit");
    expect(getContinuousRunStopReason(profile, {
      completedRounds: 1, elapsedMs: 1, tokensUsed: 1, spendUsd: 5,
    })).toBe("spend-limit");
  });

  test("fails closed when a configured cloud spend budget has no usage data", () => {
    const profile = validProfile();
    expect(getContinuousRunStopReason(profile, {
      completedRounds: 1, elapsedMs: 1, tokensUsed: 1,
    })).toBe("usage-unknown");
  });

  test("allows local profiles to omit a spend ceiling", () => {
    const profile = { ...validProfile(), maxSpendUsd: undefined };
    expect(getContinuousRunStopReason(profile, {
      completedRounds: 1, elapsedMs: 1, tokensUsed: 1,
    })).toBeUndefined();
  });
});
