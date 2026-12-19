import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  deleteContinuousRunCheckpoint,
  readContinuousRunCheckpoint,
  saveContinuousRunCheckpoint,
} from "./continuous-run-store";
import type { ContinuousRunCheckpoint } from "./continuous-run-engine";

const roots: string[] = [];
async function root() {
  const path = await mkdtemp(join(tmpdir(), "wicked-continuous-run-"));
  roots.push(path);
  return path;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

function checkpoint(): ContinuousRunCheckpoint {
  return {
    version: 1,
    profileId: "bounded-run",
    workspaceRoot: "/workspace",
    status: "paused",
    completedRounds: 1,
    tokensUsed: 12,
    startedAt: 1_000,
    updatedAt: 2_000,
    session: 1,
    rounds: [{
      round: 1,
      promptIndex: 0,
      session: 1,
      attempts: 1,
      status: "completed",
      tokensUsed: 12,
      result: "inspected",
    }],
  };
}

describe("continuous run checkpoint store", () => {
  test("atomically saves and reloads a validated checkpoint", async () => {
    const directory = await root();
    const value = checkpoint();
    await saveContinuousRunCheckpoint(directory, value);
    expect(await readContinuousRunCheckpoint(directory, value.profileId)).toEqual(value);
  });

  test("rejects a mismatched profile ID", async () => {
    const directory = await root();
    await saveContinuousRunCheckpoint(directory, checkpoint());
    await expect(readContinuousRunCheckpoint(directory, "other-profile")).rejects.toThrow();
  });

  test("rejects inconsistent completed-round counters", async () => {
    const directory = await root();
    const invalid = { ...checkpoint(), completedRounds: 0 };
    await expect(saveContinuousRunCheckpoint(directory, invalid)).rejects.toThrow("inconsistent");
  });

  test("rejects malformed recovery audit metadata", async () => {
    const directory = await root();
    const invalid = {
      ...checkpoint(),
      recoveryAudit: [{
        action: "retry-interrupted-round",
        decidedAt: 2_100,
        lastConfirmedRound: 1,
        interruptedRound: 2,
        duplicateSideEffectAcknowledged: false,
      }],
    };
    await expect(saveContinuousRunCheckpoint(directory, invalid as unknown as ContinuousRunCheckpoint))
      .rejects.toThrow("recovery audit");
  });

  test("deletes only the requested checkpoint", async () => {
    const directory = await root();
    await saveContinuousRunCheckpoint(directory, checkpoint());
    expect(await deleteContinuousRunCheckpoint(directory, "bounded-run")).toBe(true);
    expect(await deleteContinuousRunCheckpoint(directory, "bounded-run")).toBe(false);
  });
});
