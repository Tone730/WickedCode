import { describe, expect, test } from "bun:test";
import { WickedAgentObservationStore, type AgentObservationKeyValueStorage } from "./agent-observation-store";

class MemoryStorage implements AgentObservationKeyValueStorage {
  values = new Map<string, unknown>();
  async get(key: string) { return this.values.get(key); }
  async set(key: string, value: unknown) { this.values.set(key, structuredClone(value)); }
  async delete(key: string) { this.values.delete(key); }
}

function setup() {
  const storage = new MemoryStorage();
  let now = 100;
  const store = new WickedAgentObservationStore({ storage, namespace: "project-a", now: () => now });
  return { store, storage, advance: () => { now += 1; } };
}

const initial = {
  version: 1 as const,
  sessionId: "session-1",
  observations: [{ id: "goal", content: "User wants local-first.", priority: "high" as const, kind: "user-goal" as const, createdAt: 1, userAsserted: true }],
  currentTask: "Add persistent memory",
  updatedAt: 1,
};

describe("WickedAgentObservationStore", () => {
  test("saves and reads defensive copies", async () => {
    const { store } = setup();
    await store.save(initial);
    const result = await store.get("session-1");
    result!.observations[0]!.content = "mutated";
    expect((await store.get("session-1"))!.observations[0]!.content).toBe("User wants local-first.");
  });

  test("appends observations and rejects duplicate IDs", async () => {
    const { store } = setup();
    await store.save(initial);
    await store.append("session-1", [{ id: "test", content: "CI passed.", priority: "normal", kind: "test-result", createdAt: 2 }]);
    expect((await store.get("session-1"))!.observations).toHaveLength(2);
    await expect(store.append("session-1", [initial.observations[0]])).rejects.toThrow("already exists");
  });

  test("serializes concurrent writes without losing observations", async () => {
    const { store } = setup();
    await store.save(initial);
    await Promise.all([
      store.append("session-1", [{ id: "a", content: "first", priority: "normal", kind: "other", createdAt: 2 }]),
      store.append("session-1", [{ id: "b", content: "second", priority: "normal", kind: "other", createdAt: 3 }]),
    ]);
    expect((await store.get("session-1"))!.observations.map((item) => item.id)).toEqual(["goal", "a", "b"]);
  });

  test("lists newest sessions first and supports explicit deletion", async () => {
    const { store, advance } = setup();
    await store.save(initial);
    advance();
    await store.save({ ...initial, sessionId: "session-2" });
    expect((await store.list()).map((item) => item.sessionId)).toEqual(["session-2", "session-1"]);
    expect(await store.delete("session-1")).toBe(true);
    expect(await store.delete("session-1")).toBe(false);
  });

  test("clears all sessions and isolates storage namespaces", async () => {
    const { store, storage } = setup();
    await store.save(initial);
    const other = new WickedAgentObservationStore({ storage, namespace: "project-b" });
    expect(await other.list()).toEqual([]);
    expect(await store.clear()).toBe(1);
    expect(await store.list()).toEqual([]);
  });

  test("fails closed on corrupt stored data", async () => {
    const { store, storage } = setup();
    storage.values.set("wicked.agent-observations.v1.project-a", { version: 2, sessions: [] });
    await expect(store.list()).rejects.toThrow("unsupported version");
  });
});
