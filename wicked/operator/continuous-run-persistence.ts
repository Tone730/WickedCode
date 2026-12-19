import type { ContinuousRunCheckpoint, ContinuousRunOptions } from "./continuous-run-engine";
import type { ContinuousRunProfile } from "./continuous-run-profile";
import { validateContinuousRunProfile } from "./continuous-run-profile";
import { readContinuousRunCheckpoint, saveContinuousRunCheckpoint } from "./continuous-run-store";

export type ContinuousRunPersistence = Pick<ContinuousRunOptions, "checkpoint" | "onCheckpoint">;

/**
 * Load a resumable checkpoint and bind future checkpoints to the same profile
 * and workspace. A missing checkpoint starts a new run; malformed or
 * mismatched state is rejected rather than silently overwritten.
 */
export async function openContinuousRunPersistence(
  directory: string,
  profile: ContinuousRunProfile,
): Promise<ContinuousRunPersistence> {
  const errors = validateContinuousRunProfile(profile);
  if (errors.length > 0) throw new Error(errors.join(" "));

  let checkpoint: ContinuousRunCheckpoint | undefined;
  try {
    checkpoint = await readContinuousRunCheckpoint(directory, profile.id);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error
      ? (error as NodeJS.ErrnoException).code
      : undefined;
    if (code !== "ENOENT") throw error;
  }

  if (checkpoint && checkpoint.workspaceRoot !== profile.workspaceRoot) {
    throw new Error("Saved continuous-run checkpoint belongs to a different workspace.");
  }
  // A process can exit after a side effect but before its result is checkpointed.
  // Never automatically replay an in-flight run: require an explicit recovery
  // decision in the future Operator UI before any model/tool call is repeated.
  if (checkpoint?.status === "running") {
    throw new Error("Saved continuous run was interrupted while running; explicit recovery review is required before resuming.");
  }

  return {
    checkpoint,
    onCheckpoint: async (next) => {
      if (next.profileId !== profile.id || next.workspaceRoot !== profile.workspaceRoot) {
        throw new Error("Refusing to persist a checkpoint outside the selected profile workspace.");
      }
      await saveContinuousRunCheckpoint(directory, next);
    },
  };
}
