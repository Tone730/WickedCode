import { describe, expect, test } from "bun:test";
import { WickedConversationStore, type ConversationKeyValueStorage } from "./conversation-store";

class MemoryStorage implements ConversationKeyValueStorage {
  values = new Map<string, unknown>();
  async get(key: string) { return this.values.get(key); }
  async set(key: string, value: unknown) { this.values.set(key, structuredClone(value)); }
  async delete(key: string) { this.values.delete(key); }
}

function setup(options: { retentionDays?: number } = {}) {
  const storage = new MemoryStorage();
  let now = 1_800_000_000_000;
  let nextId = 0;
  const store = new WickedConversationStore({
    storage,
    namespace: "test-project",
    now: () => now,
    createId: () => "id-" + ++nextId,
    ...options,
  });
  return { store, storage, advance: (milliseconds: number) => { now += milliseconds; } };
}

describe("WickedConversationStore", () => {
  test("creates, appends, lists and renames conversations", async () => {
    const { store } = setup();
    const conversation = await store.create({ projectId: "workspace-a", title: "Build feature" });
    await store.append(conversation.id, { role: "user", content: "Add streaming" });
    await store.append(conversation.id, { role: "assistant", content: "Implemented locally" });
    await store.rename(conversation.id, "Streaming work");
    const [saved] = await store.list("workspace-a");
    expect(saved.title).toBe("Streaming work");
    expect(saved.messages.map((message) => message.content)).toEqual(["Add streaming", "Implemented locally"]);
    expect(await store.list("workspace-b")).toEqual([]);
  });

  test("isolates namespaces and project deletion", async () => {
    const { store, storage } = setup();
    const other = new WickedConversationStore({ storage, namespace: "other", createId: () => "other-id" });
    await store.create({ projectId: "one" });
    await store.create({ projectId: "two" });
    await other.create({ projectId: "one" });
    expect(await store.clearProject("one")).toBe(1);
    expect((await store.list()).map((item) => item.projectId)).toEqual(["two"]);
    expect(await other.list()).toHaveLength(1);
  });

  test("exports and merges portable versioned data without duplicate IDs", async () => {
    const { store } = setup();
    const first = await store.create({ projectId: "alpha" });
    await store.append(first.id, { role: "user", content: "remember this" });
    const exported = await store.exportData();
    const imported = setup();
    expect(await imported.store.importData(exported)).toBe(1);
    expect(await imported.store.importData(exported)).toBe(0);
    expect((await imported.store.list())[0].messages[0].content).toBe("remember this");
    expect(await imported.store.importData(exported, "replace")).toBe(1);
  });

  test("applies configured retention and leaves retention unlimited by default", async () => {
    const expiring = setup({ retentionDays: 1 });
    await expiring.store.create({ projectId: "alpha" });
    expiring.advance(2 * 24 * 60 * 60 * 1000);
    expect(await expiring.store.list()).toHaveLength(0);
    const unlimited = setup();
    await unlimited.store.create({ projectId: "alpha" });
    unlimited.advance(400 * 24 * 60 * 60 * 1000);
    expect(await unlimited.store.list()).toHaveLength(1);
  });

  test("validates imports and message size, and supports explicit deletion", async () => {
    const { store } = setup();
    await expect(store.importData("{broken")).rejects.toThrow("valid JSON");
    const conversation = await store.create({ projectId: "alpha" });
    await expect(store.append(conversation.id, { role: "user", content: "x".repeat(1_000_001) })).rejects.toThrow("invalid or too large");
    expect(await store.deleteConversation(conversation.id)).toBe(true);
    expect(await store.deleteConversation(conversation.id)).toBe(false);
    await store.create({ projectId: "alpha" });
    await store.clearAll();
    expect(await store.list()).toEqual([]);
  });
});
