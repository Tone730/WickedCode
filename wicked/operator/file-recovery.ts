import { validateWorkspaceRelativePath } from "./file-management";

export interface FileRecoverySnapshot {
  id: string;
  path: string;
  beforeSha256: string;
  afterSha256: string;
  backupArtifactId: string;
  createdAt: string;
  byteLength: number;
}

export interface FileRecoveryRequest {
  snapshot: FileRecoverySnapshot;
  currentSha256: string;
  backupSha256: string;
  backupByteLength: number;
  now?: string;
}

export interface FileRecoveryDecision {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
  normalizedPath?: string;
  warnings: string[];
}

const SHA256 = /^[a-f0-9]{64}$/i;
const MAX_RECOVERY_BYTES = 2 * 1024 * 1024;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1_000;

/** Returns true only for a valid timestamp older than the recovery retention window. */
export function isFileRecoveryExpired(createdAt: string, now = new Date().toISOString()): boolean {
  const created = Date.parse(createdAt);
  const current = Date.parse(now);
  return Number.isFinite(created) && Number.isFinite(current) && created <= current && current - created > MAX_AGE_MS;
}

/**
 * Pure preflight for compare-before-restore undo. The host must fetch and hash the
 * current file and backup bytes itself, then perform an atomic write after approval.
 */
export function authorizeFileRestore(request: FileRecoveryRequest): FileRecoveryDecision {
  const warnings = [
    "The host must re-check the target hash immediately before an atomic restore to prevent a time-of-check/time-of-use overwrite.",
    "The host must verify the backup artifact is inside its protected app-data store and must never follow symlinks outside the selected workspace.",
  ];
  const { snapshot } = request;
  let normalizedPath: string;
  try {
    normalizedPath = validateWorkspaceRelativePath(snapshot.path);
  } catch (error) {
    return { allowed: false, requiresApproval: false, reason: error instanceof Error ? error.message : "Invalid restore path.", warnings };
  }
  if (!snapshot.id || snapshot.id.length > 128 || !/^[a-zA-Z0-9._:-]{1,128}$/.test(snapshot.backupArtifactId)) {
    return { allowed: false, requiresApproval: false, reason: "Snapshot and backup artifact identifiers are invalid.", warnings };
  }
  if (!SHA256.test(snapshot.beforeSha256) || !SHA256.test(snapshot.afterSha256) || !SHA256.test(request.currentSha256) || !SHA256.test(request.backupSha256)) {
    return { allowed: false, requiresApproval: false, reason: "Restore requires verified SHA-256 hashes for the original, current, and backup contents.", warnings };
  }
  if (snapshot.beforeSha256.toLowerCase() === snapshot.afterSha256.toLowerCase()) {
    return { allowed: false, requiresApproval: false, reason: "Snapshot contains no content change to restore.", warnings };
  }
  if (request.currentSha256.toLowerCase() !== snapshot.afterSha256.toLowerCase()) {
    return { allowed: false, requiresApproval: false, reason: "The file changed since this snapshot; refusing to overwrite newer edits.", warnings };
  }
  if (request.backupSha256.toLowerCase() !== snapshot.beforeSha256.toLowerCase()) {
    return { allowed: false, requiresApproval: false, reason: "Backup integrity check failed; restore is blocked.", warnings };
  }
  if (!Number.isSafeInteger(snapshot.byteLength) || snapshot.byteLength < 0 || snapshot.byteLength > MAX_RECOVERY_BYTES ||
      !Number.isSafeInteger(request.backupByteLength) || request.backupByteLength !== snapshot.byteLength) {
    return { allowed: false, requiresApproval: false, reason: "Backup size is invalid or does not match the recorded snapshot.", warnings };
  }
  const created = Date.parse(snapshot.createdAt);
  const now = Date.parse(request.now ?? new Date().toISOString());
  if (!Number.isFinite(created) || !Number.isFinite(now) || created > now || now - created > MAX_AGE_MS) {
    return { allowed: false, requiresApproval: false, reason: "Snapshot timestamp is invalid, in the future, or older than the 30-day recovery window.", warnings };
  }
  return {
    allowed: true,
    requiresApproval: true,
    reason: "Backup integrity and current-file version match. Restore is allowed only after user approval and an atomic compare-before-write.",
    normalizedPath,
    warnings,
  };
}
