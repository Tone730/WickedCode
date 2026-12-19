import type { ContinuousRunCheckpoint, ContinuousRoundRecord } from "./continuous-run-engine";
import type { ContinuousRunProfile } from "./continuous-run-profile";
import { validateContinuousRunProfile } from "./continuous-run-profile";
import { readContinuousRunCheckpoint, saveContinuousRunCheckpoint } from "./continuous-run-store";

export interface ContinuousRunRecoveryReview {
  checkpoint: ContinuousRunCheckpoint;
  requiresReview: true;
  workspaceRoot: string;
  completedRounds: number;
  lastConfirmedRound: number;
  interruptedRound?: ContinuousRoundRecord;
  warning: string;
}

export type ContinuousRunRecoveryDecision =
  | { action: "abandon" }
  | { action: "retry-interrupted-round"; acknowledgePossibleDuplicateSideEffect: true };

/** Read-only inspection. This never changes state or starts a model session. */
export async function inspectContinuousRunRecovery(
  directory: string,
  profile: ContinuousRunProfile,
): Promise<ContinuousRunRecoveryReview | undefined> {
  const errors = validateContinuousRunProfile(profile);
  if (errors.length) throw new Error(errors.join(" "));
  const checkpoint = await readContinuousRunCheckpoint(directory, profile.id);
  if (checkpoint.workspaceRoot !== profile.workspaceRoot) {
    throw new Error("Saved continuous-run checkpoint belongs to a different workspace.");
  }
  if (checkpoint.status !== "running") return undefined;
  const interruptedRound = checkpoint.rounds.at(-1);
  return {
    checkpoint,
    requiresReview: true,
    workspaceRoot: checkpoint.workspaceRoot,
    completedRounds: checkpoint.completedRounds,
    lastConfirmedRound: checkpoint.completedRounds,
    interruptedRound,
    warning: "The process stopped before confirming this round. A model or tool side effect may already have occurred; retrying can repeat it.",
  };
}

/**
 * Apply an explicit recovery decision after the user has reviewed the warning.
 * Retrying intentionally discards only the unconfirmed round record; usage
 * already recorded in the checkpoint is retained to avoid budget refunds.
 */
export async function resolveContinuousRunRecovery(
  directory: string,
  review: ContinuousRunRecoveryReview,
  decision: ContinuousRunRecoveryDecision,
): Promise<ContinuousRunCheckpoint> {
  const current = await readContinuousRunCheckpoint(directory, review.checkpoint.profileId);
  if (current.status !== "running" ||
      current.workspaceRoot !== review.workspaceRoot ||
      JSON.stringify(current) !== JSON.stringify(review.checkpoint)) {
    throw new Error("Recovery review is stale; inspect the latest checkpoint again.");
  }

  const next = structuredClone(current);
  const actionAt = Date.now();
  const interruptedRoundNumber = review.interruptedRound?.round;
  const audit = next.recoveryAudit ?? [];
  if (audit.length >= 100) {
    throw new Error("Recovery audit reached its 100-decision limit; export or archive this run before another recovery decision.");
  }
  if (decision.action === "abandon") {
    next.status = "stopped";
    next.stopReason = "cancelled";
  } else if (decision.action === "retry-interrupted-round") {
    if (decision.acknowledgePossibleDuplicateSideEffect !== true) {
      throw new Error("Retry requires explicit acknowledgement that a side effect may be repeated.");
    }
    if (next.rounds.length > 0) {
      const last = next.rounds[next.rounds.length - 1]!;
      if (last.status !== "failed" || last.round !== next.completedRounds + 1) {
        throw new Error("The checkpoint does not contain a single unconfirmed final round to retry.");
      }
      next.rounds.pop();
    }
    next.status = "paused";
    next.stopReason = undefined;
    next.lastError = "Interrupted round explicitly cleared for retry after recovery review.";
  } else {
    const exhaustive: never = decision;
    throw new Error("Unsupported recovery decision: " + String(exhaustive));
  }

  audit.push({
    action: decision.action,
    decidedAt: actionAt,
    lastConfirmedRound: review.lastConfirmedRound,
    ...(interruptedRoundNumber === undefined ? {} : { interruptedRound: interruptedRoundNumber }),
    duplicateSideEffectAcknowledged: decision.action === "retry-interrupted-round",
  });
  next.recoveryAudit = audit;
  next.updatedAt = actionAt;
  await saveContinuousRunCheckpoint(directory, next);
  return next;
}
