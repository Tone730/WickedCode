import {
  getContinuousRunStopReason,
  promptForContinuousRunRound,
  validateContinuousRunProfile,
  type ContinuousRunProfile,
  type ContinuousRunStopReason,
} from "./continuous-run-profile";

export type ContinuousRunStatus = "running" | "paused" | "stopped" | "completed" | "failed";
export type ContinuousRoundStatus = "completed" | "failed";

export interface ContinuousRoundRecord {
  round: number;
  promptIndex: number;
  session: number;
  attempts: number;
  status: ContinuousRoundStatus;
  tokensUsed: number;
  spendUsd?: number;
  result?: string;
  error?: string;
}

export interface ContinuousRunRecoveryAuditEntry {
  action: "abandon" | "retry-interrupted-round";
  decidedAt: number;
  lastConfirmedRound: number;
  interruptedRound?: number;
  duplicateSideEffectAcknowledged: boolean;
}

export interface ContinuousRunCheckpoint {
  version: 1;
  profileId: string;
  workspaceRoot: string;
  status: ContinuousRunStatus;
  completedRounds: number;
  tokensUsed: number;
  spendUsd?: number;
  startedAt: number;
  updatedAt: number;
  session: number;
  rounds: ContinuousRoundRecord[];
  stopReason?: ContinuousRunStopReason | "cancelled" | "round-failed";
  lastError?: string;
  /** Recovery decisions are persisted atomically with the checkpoint they change. */
  recoveryAudit?: ContinuousRunRecoveryAuditEntry[];
}

export interface ContinuousRoundResult {
  result: string;
  /** Required for every attempt so token budgets can be enforced honestly. */
  tokensUsed: number;
  /** Required when the profile has a cloud-spend ceiling. */
  spendUsd?: number;
}

export interface ContinuousRunHost {
  executeRound(input: {
    round: number;
    prompt: string;
    session: number;
    signal: AbortSignal;
  }): Promise<ContinuousRoundResult>;
  /** Called before a round that crosses a configured session boundary. */
  startSession?(input: { nextSession: number; completedRounds: number; signal: AbortSignal }): Promise<void>;
}

export interface ContinuousRunOptions {
  signal?: AbortSignal;
  checkpoint?: ContinuousRunCheckpoint;
  onCheckpoint?: (checkpoint: ContinuousRunCheckpoint) => Promise<void> | void;
  now?: () => number;
  delay?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

export interface ContinuousRunResult {
  checkpoint: ContinuousRunCheckpoint;
  message: string;
}

function cloneCheckpoint(value: ContinuousRunCheckpoint): ContinuousRunCheckpoint {
  return structuredClone(value);
}

function validateUsage(value: ContinuousRoundResult, spendRequired: boolean): string | undefined {
  if (!Number.isSafeInteger(value.tokensUsed) || value.tokensUsed < 0) {
    return "The model session did not return valid token-usage telemetry.";
  }
  if (spendRequired && (typeof value.spendUsd !== "number" || !Number.isFinite(value.spendUsd) || value.spendUsd < 0)) {
    return "Cloud spend telemetry is unavailable; the configured spend ceiling cannot be enforced.";
  }
  if (value.spendUsd !== undefined && (!Number.isFinite(value.spendUsd) || value.spendUsd < 0)) {
    return "The model session returned invalid spend telemetry.";
  }
  return undefined;
}

function abortError(): Error {
  return new Error("Continuous run cancelled by the operator.");
}

function defaultDelay(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Runs a finite sequence of model rounds. Every attempt and terminal transition
 * is checkpointed; budgets are checked before each round and after every
 * attempt. The host remains responsible for model access and native tool
 * approvals. This engine never executes tools or grants mutation permissions.
 */
export async function runContinuousProfile(
  profile: ContinuousRunProfile,
  host: ContinuousRunHost,
  options: ContinuousRunOptions = {},
): Promise<ContinuousRunResult> {
  const errors = validateContinuousRunProfile(profile);
  if (errors.length) throw new Error(errors.join(" "));
  const now = options.now ?? Date.now;
  const delay = options.delay ?? defaultDelay;
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abortFromCaller();
  else options.signal?.addEventListener("abort", abortFromCaller, { once: true });

  const checkpoint: ContinuousRunCheckpoint = options.checkpoint
    ? cloneCheckpoint(options.checkpoint)
    : {
        version: 1 as const,
        profileId: profile.id,
        workspaceRoot: profile.workspaceRoot,
        status: "running" as const,
        completedRounds: 0,
        tokensUsed: 0,
        startedAt: now(),
        updatedAt: now(),
        session: 1,
        rounds: [],
      };

  const persist = async () => {
    checkpoint.updatedAt = now();
    await options.onCheckpoint?.(cloneCheckpoint(checkpoint));
  };
  const finish = async (status: ContinuousRunStatus, message: string, reason?: ContinuousRunCheckpoint["stopReason"]) => {
    checkpoint.status = status;
    if (reason) checkpoint.stopReason = reason;
    await persist();
    return { checkpoint: cloneCheckpoint(checkpoint), message };
  };

  if (!Array.isArray(checkpoint.rounds) ||
      checkpoint.version !== 1 || checkpoint.profileId !== profile.id ||
      checkpoint.workspaceRoot !== profile.workspaceRoot ||
      !Number.isSafeInteger(checkpoint.completedRounds) || checkpoint.completedRounds < 0 ||
      checkpoint.completedRounds > profile.maxRounds ||
      checkpoint.rounds.length > profile.maxRounds ||
      !Number.isSafeInteger(checkpoint.tokensUsed) || checkpoint.tokensUsed < 0 ||
      !Number.isSafeInteger(checkpoint.session) || checkpoint.session < 1 ||
      !Number.isFinite(checkpoint.startedAt) || checkpoint.startedAt < 0 ||
      !Number.isFinite(checkpoint.updatedAt) || checkpoint.updatedAt < 0 ||
      (checkpoint.spendUsd !== undefined && (!Number.isFinite(checkpoint.spendUsd) || checkpoint.spendUsd < 0)) ||
      checkpoint.completedRounds !== checkpoint.rounds.filter((round) => round?.status === "completed").length ||
      checkpoint.rounds.some((round, index) =>
        !round || round.round !== index + 1 ||
        !Number.isSafeInteger(round.attempts) || round.attempts < 0 ||
        !Number.isSafeInteger(round.tokensUsed) || round.tokensUsed < 0 ||
        (round.status !== "completed" && round.status !== "failed")
      )) {
    throw new Error("Saved continuous-run checkpoint is invalid or does not match this profile.");
  }
  if (checkpoint.status === "completed" || checkpoint.status === "stopped" || checkpoint.status === "failed") {
    throw new Error("A terminal continuous run cannot be resumed.");
  }

  try {

    await persist();

    while (checkpoint.rounds.length < profile.maxRounds) {
      if (controller.signal.aborted) return await finish("stopped", "Run cancelled; the latest checkpoint was saved.", "cancelled");

      const elapsedMs = Math.max(0, now() - checkpoint.startedAt);
      const stopReason = getContinuousRunStopReason(profile, {
        completedRounds: checkpoint.rounds.length,
        elapsedMs,
        tokensUsed: checkpoint.tokensUsed,
        spendUsd: checkpoint.spendUsd,
      });
      if (stopReason) {
        const status = stopReason === "round-limit" ? "completed" : "stopped";
        return await finish(status, stopReason === "round-limit" ? "Configured round limit reached." : "A configured run budget stopped the next round.", stopReason);
      }

      if (profile.sessionSwitchAfterRounds && checkpoint.rounds.length > 0 &&
          checkpoint.rounds.length % profile.sessionSwitchAfterRounds === 0) {
        const nextSession = checkpoint.session + 1;
        if (!host.startSession) {
          return await finish("failed", "Session rollover was configured but the host cannot start a new session.", "round-failed");
        }
        await host.startSession({ nextSession, completedRounds: checkpoint.rounds.length, signal: controller.signal });
        checkpoint.session = nextSession;
        await persist();
      }

      const roundNumber = checkpoint.rounds.length + 1;
      const prompt = promptForContinuousRunRound(profile, roundNumber - 1);
      const record: ContinuousRoundRecord = {
        round: roundNumber,
        promptIndex: (roundNumber - 1) % profile.prompts.length,
        session: checkpoint.session,
        attempts: 0,
        status: "failed",
        tokensUsed: 0,
      };
      let succeeded = false;
      let lastError = "Round failed without an error message.";
      // Insert the round before its first attempt so crashes/restarts retain
      // the attempt count and last error instead of losing in-flight history.
      checkpoint.rounds.push(record);
      await persist();

      for (let attempt = 0; attempt <= profile.maxRetriesPerRound; attempt += 1) {
        if (controller.signal.aborted) return await finish("stopped", "Run cancelled; the latest checkpoint was saved.", "cancelled");
        record.attempts = attempt + 1;
        let result: ContinuousRoundResult;
        try {
          result = await host.executeRound({
            round: roundNumber,
            prompt,
            session: checkpoint.session,
            signal: controller.signal,
          });
        } catch (error) {
          if (controller.signal.aborted) return await finish("stopped", "Run cancelled; the latest checkpoint was saved.", "cancelled");
          lastError = error instanceof Error ? error.message.slice(0, 2_000) : "Model round failed.";
          record.error = lastError;
          await persist();
          if (attempt < profile.maxRetriesPerRound) {
            const waitMs = Math.min(profile.retryBaseDelayMs * (2 ** attempt), 60_000);
            await delay(waitMs, controller.signal);
          }
          continue;
        }

        if (controller.signal.aborted) return await finish("stopped", "Run cancelled; the latest checkpoint was saved.", "cancelled");
        const usageError = validateUsage(result, profile.maxSpendUsd !== undefined);
        if (usageError) {
          record.error = usageError;
          checkpoint.lastError = usageError;
          await persist();
          return await finish("stopped", usageError, "usage-unknown");
        }
        checkpoint.tokensUsed += result.tokensUsed;
        record.tokensUsed += result.tokensUsed;
        if (result.spendUsd !== undefined) {
          checkpoint.spendUsd = (checkpoint.spendUsd ?? 0) + result.spendUsd;
          record.spendUsd = (record.spendUsd ?? 0) + result.spendUsd;
        }
        if (typeof result.result !== "string") {
          record.error = "The model session returned a non-text result.";
          checkpoint.lastError = record.error;
          await persist();
          return await finish("failed", record.error, "round-failed");
        }
        record.result = result.result.slice(0, 16_000);
        record.error = undefined;
        record.status = "completed";
        succeeded = true;
        await persist();
        break;
      }
      if (succeeded) {
        checkpoint.completedRounds += 1;
        checkpoint.lastError = undefined;
        await persist();
      } else {
        checkpoint.lastError = lastError;
        if (profile.continueAfterFailure !== true) {
          return await finish("failed", "Run stopped after a round failed: " + lastError, "round-failed");
        }
        await persist();
      }

      const afterRoundReason = getContinuousRunStopReason(profile, {
        completedRounds: checkpoint.rounds.length,
        elapsedMs: Math.max(0, now() - checkpoint.startedAt),
        tokensUsed: checkpoint.tokensUsed,
        spendUsd: checkpoint.spendUsd,
      });
      if (afterRoundReason && afterRoundReason !== "round-limit") {
        return await finish("stopped", "A configured run budget was reached after the latest attempt.", afterRoundReason);
      }
    }

    const failedRounds = checkpoint.rounds.filter((round) => round.status === "failed").length;
    const message = failedRounds > 0
      ? `Configured rounds exhausted: ${checkpoint.completedRounds} succeeded and ${failedRounds} failed.`
      : "All configured rounds completed successfully.";
    return failedRounds > 0
      ? await finish("failed", message, "round-failed")
      : await finish("completed", message, "round-limit");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Continuous run failed.";
    checkpoint.lastError = message.slice(0, 2_000);
    return await finish(controller.signal.aborted ? "stopped" : "failed", checkpoint.lastError, controller.signal.aborted ? "cancelled" : "round-failed");
  } finally {
    options.signal?.removeEventListener("abort", abortFromCaller);
  }
}
