import { describe, expect, it } from "bun:test";
import { createKlipyFavoritesLibrary } from "./klipy-favorites";

function memory() {
  const values = new Map<string, unknown>();
  return { get: async (key: string) => values.get(key), set: async (key: string, value: unknown) => { values.set(key, value); } };
}
const gif = { id: "g1", title: "Hello", kind: "gifs" as const, mediaUrl: "https://cdn.example/g1.gif" };

describe("KLIPY favorites", () => {
  it("saves, lists, updates and removes favorites", async () => {
    const library = createKlipyFavoritesLibrary(memory());
    await library.save(gif, 10);
    await library.save({ ...gif, title: "Updated" }, 20);
    expect((await library.list()).map((item) => [item.title, item.savedAt])).toEqual([["Updated", 20]]);
    expect(await library.remove("g1")).toEqual([]);
  });
  it("drops malformed entries and unsafe media URLs", async () => {
    const store = memory();
    await store.set("wicked-klipy-favorites", [
      { ...gif, savedAt: 1, previewUrl: "javascript:alert(1)" },
      { id: "bad", title: "Bad", kind: "gifs", savedAt: 2, mediaUrl: "http://bad.example/x" },
      { ...gif, id: "safe", savedAt: 3 },
      null,
    ]);
    const items = await createKlipyFavoritesLibrary(store).list();
    expect(items).toHaveLength(1);
    expect(items[0].previewUrl).toBeUndefined();
    expect(items[0].id).toBe("safe");
    expect(items[0].mediaUrl).toBe(gif.mediaUrl);
  });
});
