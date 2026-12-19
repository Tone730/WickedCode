import { randomUUID } from "node:crypto";
import { mkdir, lstat, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { ContinuousRunCheckpoint } from "./continuous-run-engine";

const MAX_CHECKPOINTS = 100;
const MAX_CHECKPOINT_BYTES = 4 * 1024 * 1024;
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

function validateId(id: string): string {
  if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new Error("Continuous run profile ID is invalid.");
  return id;
}

async function ensureRoot(directory: string): Promise<string> {
  const root = resolve(directory);
  await mkdir(root, { recursive: true });
  const info = await lstat(root);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Continuous run checkpoint store must be a real directory.");
  return root;
}

function parseCheckpoint(value: unknown, expectedId?: string): ContinuousRunCheckpoint {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Stored continuous run checkpoint must be a JSON object.");
  const raw = value as Record<string, unknown>;
  if (raw.version !== 1 || typeof raw.profileId !== "string" || !ID_PATTERN.test(raw.profileId) ||
      (expectedId !== undefined && raw.profileId !== expectedId) ||
      typeof raw.workspaceRoot !== "string" || !raw.workspaceRoot ||
      !["running", "paused", "stopped", "completed", "failed"].includes(String(raw.status)) ||
      !Number.isSafeInteger(raw.completedRounds) || Number(raw.completedRounds) < 0 ||
      !Number.isSafeInteger(raw.tokensUsed) || Number(raw.tokensUsed) < 0 ||
      !Number.isSafeInteger(raw.session) || Number(raw.session) < 1 ||
      !Number.isFinite(raw.startedAt) || Number(raw.startedAt) < 0 ||
      !Number.isFinite(raw.updatedAt) || Number(raw.updatedAt) < 0 ||
      (raw.spendUsd !== undefined && (typeof raw.spendUsd !== "number" || !Number.isFinite(raw.spendUsd) || raw.spendUsd < 0)) ||
      !Array.isArray(raw.rounds) || raw.rounds.length > 100 ||
      (raw.recoveryAudit !== undefined && (!Array.isArray(raw.recoveryAudit) || raw.recoveryAudit.length > 100))) {
    throw new Error("Stored continuous run checkpoint metadata is invalid.");
  }
  let completed = 0;
  for (let index = 0; index < raw.rounds.length; index += 1) {
    const value = raw.rounds[index];
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Stored continuous run contains an invalid round.");
    const round = value as Record<string, unknown>;
    if (round.round !== index + 1 || !Number.isSafeInteger(round.promptIndex) || Number(round.promptIndex) < 0 ||
        !Number.isSafeInteger(round.session) || Number(round.session) < 1 ||
        !Number.isSafeInteger(round.attempts) || Number(round.attempts) < 0 ||
        !["completed", "failed"].includes(String(round.status)) ||
        !Number.isSafeInteger(round.tokensUsed) || Number(round.tokensUsed) < 0 ||
        (round.result !== undefined && typeof round.result !== "string") ||
        (round.error !== undefined && typeof round.error !== "string") ||
        (round.spendUsd !== undefined && (typeof round.spendUsd !== "number" || !Number.isFinite(round.spendUsd) || round.spendUsd < 0))) {
      throw new Error("Stored continuous run contains an invalid round record.");
    }
    if (round.status === "completed") completed += 1;
  }
  if (raw.recoveryAudit !== undefined) {
    for (const entry of raw.recoveryAudit) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        throw new Error("Stored continuous run recovery audit contains an invalid entry.");
      }
      const audit = entry as Record<string, unknown>;
      if (!["abandon", "retry-interrupted-round"].includes(String(audit.action)) ||
          !Number.isFinite(audit.decidedAt) || Number(audit.decidedAt) < 0 ||
          !Number.isSafeInteger(audit.lastConfirmedRound) || Number(audit.lastConfirmedRound) < 0 ||
          (audit.interruptedRound !== undefined &&
            (!Number.isSafeInteger(audit.interruptedRound) || Number(audit.interruptedRound) < 1)) ||
          typeof audit.duplicateSideEffectAcknowledged !== "boolean" ||
          (audit.action === "retry-interrupted-round" && audit.duplicateSideEffectAcknowledged !== true) ||
          (audit.action === "abandon" && audit.duplicateSideEffectAcknowledged !== false)) {
        throw new Error("Stored continuous run recovery audit contains invalid metadata.");
      }
    }
  }
  if (raw.completedRounds !== completed) throw new Error("Stored continuous run completed-round count is inconsistent.");
  return value as ContinuousRunCheckpoint;
}

async function checkpointPath(root: string, id: string): Promise<string> {
  const path = join(root, validateId(id) + ".json");
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => error.code === "ENOENT" ? undefined : Promise.reject(error));
  if (info && (!info.isFile() || info.isSymbolicLink() || info.size > MAX_CHECKPOINT_BYTES)) {
    throw new Error("Stored continuous run checkpoint is not a bounded regular file.");
  }
  return path;
}

/** Atomically persist a bounded checkpoint in a private local directory. */
export async function saveContinuousRunCheckpoint(
  directory: string,
  checkpoint: ContinuousRunCheckpoint,
): Promise<void> {
  const valid = parseCheckpoint(checkpoint, checkpoint.profileId);
  const root = await ensureRoot(directory);
  const target = await checkpointPath(root, valid.profileId);
  const existing = await lstat(target).catch((error: NodeJS.ErrnoException) => error.code === "ENOENT" ? undefined : Promise.reject(error));
  if (!existing && (await readdir(root)).filter((name) => name.endsWith(".json")).length >= MAX_CHECKPOINTS) {
    throw new Error("Continuous run checkpoint store reached its 100-run limit.");
  }
  const serialized = JSON.stringify(valid, null, 2);
  if (new TextEncoder().encode(serialized).byteLength > MAX_CHECKPOINT_BYTES) throw new Error("Continuous run checkpoint exceeds the 4 MiB storage limit.");
  const temp = join(root, "." + valid.profileId + "." + randomUUID() + ".tmp");
  try {
    await writeFile(temp, serialized, { encoding: "utf8", flag: "wx", mode: 0o600 });
    const info = await lstat(temp);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("Temporary continuous run checkpoint failed validation.");
    await rename(temp, target);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
}

/** Load and structurally validate the most recent checkpoint for a profile. */
export async function readContinuousRunCheckpoint(
  directory: string,
  profileId: string,
): Promise<ContinuousRunCheckpoint> {
  const root = await ensureRoot(directory);
  const path = await checkpointPath(root, profileId);
  const info = await lstat(path);
  if (!info) throw new Error("Continuous run checkpoint does not exist.");
  let value: unknown;
  try { value = JSON.parse(await readFile(path, "utf8")); }
  catch { throw new Error("Stored continuous run checkpoint contains malformed JSON."); }
  return parseCheckpoint(value, profileId);
}

/** Remove a saved checkpoint; callers must ensure the run is not active. */
export async function deleteContinuousRunCheckpoint(directory: string, profileId: string): Promise<boolean> {
  const root = await ensureRoot(directory);
  const path = await checkpointPath(root, profileId);
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => error.code === "ENOENT" ? undefined : Promise.reject(error));
  if (!info) return false;
  if (!info.isFile() || info.isSymbolicLink()) throw new Error("Refusing to delete a non-regular checkpoint entry.");
  await unlink(path);
  return true;
}
