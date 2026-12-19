/**
 * Safety policy for Infinity-style long-running Operator runs.
 *
 * This module validates policy and exposes budget decisions for the bounded
 * continuous-run engine. Model sessions and tools remain injected host
 * responsibilities; native approvals stay authoritative for every mutation.
 */
export interface ContinuousRunProfile {
  id: string;
  name: string;
  workspaceRoot: string;
  prompts: readonly string[];
  /** Must be finite; zero/unlimited is intentionally unsupported. */
  maxRounds: number;
  /** Must be finite and no greater than 24 hours. */
  maxDurationMs: number;
  maxTokens: number;
  maxRetriesPerRound: number;
  retryBaseDelayMs: number;
  /** Required for cloud-provider runs; local-only runs may omit it. */
  maxSpendUsd?: number;
  sessionSwitchAfterRounds?: number;
  continueAfterFailure?: boolean;
  requireApprovalForMutations: true;
}

export type ContinuousRunStopReason =
  | "round-limit"
  | "duration-limit"
  | "token-limit"
  | "spend-limit"
  | "usage-unknown";

export interface ContinuousRunProgress {
  completedRounds: number;
  elapsedMs: number;
  tokensUsed: number;
  spendUsd?: number;
}

const MAX_ROUNDS = 100;
const MAX_DURATION_MS = 24 * 60 * 60 * 1000;
const MAX_TOKENS = 100_000_000;
const MAX_PROMPTS = 32;
const MAX_PROMPT_CHARS = 8_000;

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

function isAbsoluteWorkspacePath(value: string): boolean {
  return value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value);
}

export function validateContinuousRunProfile(profile: ContinuousRunProfile): string[] {
  const errors: string[] = [];
  if (!profile.id.trim() || profile.id.length > 128) errors.push("Run profile ID must be non-empty and at most 128 characters.");
  if (!profile.name.trim() || profile.name.length > 128) errors.push("Run profile name must be non-empty and at most 128 characters.");
  if (!profile.workspaceRoot.trim() || profile.workspaceRoot.includes("\0") || !isAbsoluteWorkspacePath(profile.workspaceRoot)) {
    errors.push("Run profile workspace must be an absolute local path without NUL bytes.");
  }
  if (!Array.isArray(profile.prompts) || profile.prompts.length < 1 || profile.prompts.length > MAX_PROMPTS) {
    errors.push(`Run profile must contain between 1 and ${MAX_PROMPTS} prompts.`);
  } else {
    for (const prompt of profile.prompts) {
      if (typeof prompt !== "string" || !prompt.trim() || prompt.length > MAX_PROMPT_CHARS) {
        errors.push("Every prompt must be non-empty and at most 8000 characters.");
        break;
      }
    }
  }
  if (!isIntegerInRange(profile.maxRounds, 1, MAX_ROUNDS)) errors.push(`Maximum rounds must be an integer from 1 to ${MAX_ROUNDS}; unlimited runs are not supported.`);
  if (!isIntegerInRange(profile.maxDurationMs, 1_000, MAX_DURATION_MS)) errors.push("Maximum duration must be between 1 second and 24 hours.");
  if (!isIntegerInRange(profile.maxTokens, 1, MAX_TOKENS)) errors.push("Maximum token budget must be a positive integer no greater than 100 million.");
  if (!isIntegerInRange(profile.maxRetriesPerRound, 0, 5)) errors.push("Retries per round must be an integer from 0 to 5.");
  if (!isIntegerInRange(profile.retryBaseDelayMs, 100, 60_000)) errors.push("Retry base delay must be between 100 ms and 60 seconds.");
  if (profile.maxSpendUsd !== undefined &&
      (typeof profile.maxSpendUsd !== "number" || !Number.isFinite(profile.maxSpendUsd) || profile.maxSpendUsd <= 0)) {
    errors.push("Cloud spend limit must be a finite positive USD amount.");
  }
  if (profile.sessionSwitchAfterRounds !== undefined &&
      !isIntegerInRange(profile.sessionSwitchAfterRounds, 1, MAX_ROUNDS)) {
    errors.push("Session switch interval must be an integer from 1 to 100.");
  }
  if (profile.continueAfterFailure !== undefined && typeof profile.continueAfterFailure !== "boolean") {
    errors.push("Continue-after-failure must be an explicit boolean.");
  }
  if (profile.requireApprovalForMutations !== true) {
    errors.push("Mutation approvals must remain enabled for every continuous run.");
  }
  return errors;
}

/** Return the prompt assigned to a zero-based round, rotating in profile order. */
export function promptForContinuousRunRound(profile: ContinuousRunProfile, roundIndex: number): string {
  if (!Number.isSafeInteger(roundIndex) || roundIndex < 0 || profile.prompts.length === 0) {
    throw new Error("A valid non-negative round index and at least one prompt are required.");
  }
  return profile.prompts[roundIndex % profile.prompts.length]!;
}

/**
 * Evaluate stop conditions before starting another round. Missing spend data
 * fails closed when a spend ceiling was configured.
 */
export function getContinuousRunStopReason(
  profile: ContinuousRunProfile,
  progress: ContinuousRunProgress,
): ContinuousRunStopReason | undefined {
  if (progress.completedRounds >= profile.maxRounds) return "round-limit";
  if (progress.elapsedMs >= profile.maxDurationMs) return "duration-limit";
  if (progress.tokensUsed >= profile.maxTokens) return "token-limit";
  if (profile.maxSpendUsd !== undefined) {
    if (progress.spendUsd === undefined || !Number.isFinite(progress.spendUsd)) return "usage-unknown";
    if (progress.spendUsd >= profile.maxSpendUsd) return "spend-limit";
  }
  return undefined;
}
