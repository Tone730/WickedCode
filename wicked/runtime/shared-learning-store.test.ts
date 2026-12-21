import { describe, expect, test } from "bun:test";
import { WickedSharedLearningStore, type SharedLearningKeyValueStorage } from "./shared-learning-store";
import type { SharedLearningContribution } from "./shared-learning";

class MemoryStorage implements SharedLearningKeyValueStorage {
  values = new Map<string, unknown>();
  async get(key: string) { return this.values.get(key); }
  async set(key: string, value: unknown) { this.values.set(key, structuredClone(value)); }
  async delete(key: string) { this.values.delete(key); }
}

const makeContribution = (id: string): SharedLearningContribution => ({
  version: 1,
  id,
  origin: { harnessId: "wicked-code" },
  category: "debugging",
  title: "Correct a stale provider cache",
  content: "Invalidate the provider cache after settings have been persisted successfully.",
  submittedAt: 100,
  consent: { granted: true, scope: "community-knowledge", grantedAt: 100 },
  evidence: [{ kind: "test", reference: "tests/provider-cache.test.ts", verified: true }],
});

function setup() {
  const storage = new MemoryStorage();
  let now = 200;
  const store = new WickedSharedLearningStore({ storage, namespace: "local-user-a", now: () => now });
  return { store, storage, advance: () => { now += 1; } };
}

describe("WickedSharedLearningStore", () => {
  test("requires consent and persists only validated contributions in a private namespace", async () => {
    const { store, storage } = setup();
    await expect(store.submit({ ...makeContribution("no-consent"), consent: { granted: false } })).rejects.toThrow("consent");
    await store.submit(makeContribution("one"));
    expect([...storage.values.keys()]).toEqual(["wicked.shared-learning.v1.local-user-a"]);
    expect((await store.list()).map((item) => item.contribution.id)).toEqual(["one"]);
  });

  test("deduplicates contribution IDs and returns defensive copies", async () => {
    const { store } = setup();
    await store.submit(makeContribution("one"));
    await expect(store.submit(makeContribution("one"))).rejects.toThrow("already exists");
    const item = (await store.get("one"))!;
    item.contribution.content = "mutated";
    expect((await store.get("one"))!.contribution.content).toContain("Invalidate");
  });

  test("serializes concurrent submissions without losing contributions", async () => {
    const { store } = setup();
    await Promise.all([
      store.submit(makeContribution("one")),
      store.submit(makeContribution("two")),
      store.submit(makeContribution("three")),
    ]);
    expect((await store.list()).map((item) => item.contribution.id).sort()).toEqual(["one", "three", "two"]);
  });

  test("only independently approved contributions enter a release", async () => {
    const { store, advance } = setup();
    await store.submit(makeContribution("approved"));
    await store.submit(makeContribution("needs-review"));
    await store.review("approved", {
      decision: "approved", qualityScore: 0.95, checksPassed: true, reviewedAt: 210, reasons: ["Regression test passed."],
    });
    await store.review("needs-review", {
      decision: "approved", qualityScore: 0.4, checksPassed: false, reviewedAt: 211, reasons: [],
    });
    const release = await store.buildRelease("community-v1");
    expect(release.entries).toHaveLength(1);
    expect(release.entries[0]?.sourceContributionId).toBe("approved");
    await expect(store.review("approved", {
      decision: "approved", qualityScore: 0.99, checksPassed: true, reviewedAt: 212, reasons: [],
    })).rejects.toThrow("already been reviewed");
    advance();
  });

  test("supports rejection, deletion, clearing, and namespace isolation", async () => {
    const { store, storage } = setup();
    await store.submit(makeContribution("one"));
    await store.review("one", {
      decision: "rejected", qualityScore: 0.1, checksPassed: false, reviewedAt: 210, reasons: ["Not reproducible."],
    });
    expect((await store.list("rejected"))).toHaveLength(1);
    const other = new WickedSharedLearningStore({ storage, namespace: "local-user-b" });
    expect(await other.list()).toEqual([]);
    expect(await store.delete("one")).toBe(true);
    expect(await store.delete("one")).toBe(false);
    await store.submit(makeContribution("two"));
    expect(await store.clear()).toBe(1);
    expect(await store.list()).toEqual([]);
  });

  test("fails closed when persisted queue data is corrupt", async () => {
    const { store, storage } = setup();
    storage.values.set("wicked.shared-learning.v1.local-user-a", { version: 2, items: [] });
    await expect(store.list()).rejects.toThrow("unsupported version");
  });
});
