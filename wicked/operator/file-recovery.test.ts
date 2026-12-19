import { describe, expect, test } from "bun:test";
import { authorizeFileRestore, isFileRecoveryExpired, type FileRecoveryRequest } from "./file-recovery";

const before = "a".repeat(64);
const after = "b".repeat(64);
const base: FileRecoveryRequest = {
  snapshot: {
    id: "snapshot-1",
    path: "src/app.ts",
    beforeSha256: before,
    afterSha256: after,
    backupArtifactId: "backup:1",
    createdAt: "2026-12-10T12:00:00.000Z",
    byteLength: 128,
  },
  currentSha256: after,
  backupSha256: before,
  backupByteLength: 128,
  now: "2026-12-19T12:00:00.000Z",
};

describe("recovery retention policy", () => {
  test("marks only valid timestamps older than 30 days as expired", () => {
    expect(isFileRecoveryExpired("2026-11-01T12:00:00.000Z", "2026-12-19T12:00:00.000Z")).toBe(true);
    expect(isFileRecoveryExpired("2026-12-10T12:00:00.000Z", "2026-12-19T12:00:00.000Z")).toBe(false);
    expect(isFileRecoveryExpired("2027-01-01T12:00:00.000Z", "2026-12-19T12:00:00.000Z")).toBe(false);
    expect(isFileRecoveryExpired("not-a-date", "2026-12-19T12:00:00.000Z")).toBe(false);
  });
});

describe("compare-before-restore file recovery policy", () => {
  test("allows a verified restore but still requires explicit approval", () => {
    expect(authorizeFileRestore(base)).toMatchObject({
      allowed: true,
      requiresApproval: true,
      normalizedPath: "src/app.ts",
    });
  });

  test("refuses to overwrite a file changed after the snapshot", () => {
    expect(authorizeFileRestore({ ...base, currentSha256: "c".repeat(64) })).toMatchObject({ allowed: false });
  });

  test("refuses a corrupt or mismatched backup", () => {
    expect(authorizeFileRestore({ ...base, backupSha256: "c".repeat(64) })).toMatchObject({ allowed: false });
    expect(authorizeFileRestore({ ...base, backupByteLength: 127 })).toMatchObject({ allowed: false });
  });

  test("rejects unsafe paths and malformed hashes", () => {
    expect(authorizeFileRestore({ ...base, snapshot: { ...base.snapshot, path: "../outside" } })).toMatchObject({ allowed: false });
    expect(authorizeFileRestore({ ...base, currentSha256: "not-a-hash" })).toMatchObject({ allowed: false });
  });

  test("rejects unchanged content and snapshots older than 30 days", () => {
    expect(authorizeFileRestore({ ...base, snapshot: { ...base.snapshot, afterSha256: before }, currentSha256: before })).toMatchObject({ allowed: false });
    expect(authorizeFileRestore({ ...base, now: "2027-02-01T12:00:00.000Z" })).toMatchObject({ allowed: false });
  });

  test("rejects oversized backups and future timestamps", () => {
    expect(authorizeFileRestore({ ...base, snapshot: { ...base.snapshot, byteLength: 3 * 1024 * 1024 }, backupByteLength: 3 * 1024 * 1024 })).toMatchObject({ allowed: false });
    expect(authorizeFileRestore({ ...base, snapshot: { ...base.snapshot, createdAt: "2027-01-01T00:00:00.000Z" } })).toMatchObject({ allowed: false });
  });
});
