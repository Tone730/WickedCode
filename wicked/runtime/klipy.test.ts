import { describe, expect, test } from "bun:test";
import { searchKlipyMedia } from "./klipy";

describe("KLIPY media search adapter", () => {
  test("requests the documented search route and normalizes safe media URLs", async () => {
    let requested = "";
    const items = await searchKlipyMedia({
      appKey: "wicked-app", query: "happy", kind: "gifs",
      fetcher: async (input) => {
        requested = String(input);
        return new Response(JSON.stringify({ results: [
          { id: "g1", title: "Happy", preview_url: "https://cdn.example/preview.gif", url: "https://cdn.example/full.gif" },
          { id: "g2", title: "Unsafe", url: "http://bad.example/file.gif" },
          { title: "Missing id", url: "https://cdn.example/x.gif" },
        ] }), { status: 200 });
      },
    });
    expect(requested).toContain("/api/v1/wicked-app/gifs/search");
    expect(requested).toContain("q=happy");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ id: "g1", title: "Happy", previewUrl: "https://cdn.example/preview.gif", mediaUrl: "https://cdn.example/full.gif" });
    expect(items[1].mediaUrl).toBeUndefined();
  });
  test("validates app keys, queries, pagination, and HTTPS base URLs", async () => {
    await expect(searchKlipyMedia({ appKey: "", query: "x" })).rejects.toThrow("app key");
    await expect(searchKlipyMedia({ appKey: "key", query: "" })).rejects.toThrow("query");
    await expect(searchKlipyMedia({ appKey: "key", query: "x", page: 0 })).rejects.toThrow("pagination");
    await expect(searchKlipyMedia({ appKey: "key", query: "x", baseUrl: "http://localhost" })).rejects.toThrow("HTTPS");
  });
  test("forwards cancellation to the fetch request", async () => {
    const controller = new AbortController();
    let receivedSignal: AbortSignal | undefined;
    await searchKlipyMedia({
      appKey: "key", query: "x", signal: controller.signal,
      fetcher: async (_input, init) => {
        receivedSignal = init?.signal as AbortSignal | undefined;
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      },
    });
    expect(receivedSignal).toBe(controller.signal);
  });
  test("surfaces API errors and malformed JSON", async () => {
    await expect(searchKlipyMedia({ appKey: "key", query: "x", fetcher: async () => new Response("", { status: 429 }) })).rejects.toThrow("429");
    await expect(searchKlipyMedia({ appKey: "key", query: "x", fetcher: async () => new Response("nope", { status: 200 }) })).rejects.toThrow("invalid JSON");
  });
});
