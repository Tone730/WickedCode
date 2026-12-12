import { describe, expect, test } from "bun:test";
import { createPromptLibrary } from "./prompt-library";

const sample = { id: "cinematic-01", name: "Cinematic portrait", category: "image" as const, prompt: "Cinematic portrait, dramatic rim light.", tags: ["portrait", "cinematic"] };

describe("saved prompt library", () => {
  test("saves, filters, searches, favorites, and returns detached values", () => {
    const library = createPromptLibrary([sample]);
    library.save({ ...sample, favorite: true });
    expect(library.list({ favoriteOnly: true, category: "image", query: "rim light" })).toHaveLength(1);
    const returned = library.get(sample.id)!;
    returned.tags.push("mutated");
    expect(library.get(sample.id)?.tags).toEqual(["portrait", "cinematic"]);
  });

  test("updates and removes templates by stable ID", () => {
    const library = createPromptLibrary([sample]);
    expect(library.save({ ...sample, name: "Updated" }).name).toBe("Updated");
    expect(library.remove(sample.id)).toBe(true);
    expect(library.remove(sample.id)).toBe(false);
  });

  test("rejects malformed templates, duplicate IDs, and oversized libraries", () => {
    expect(() => createPromptLibrary([{ ...sample, prompt: " " }])).toThrow("Prompt text");
    expect(() => createPromptLibrary([sample, sample])).toThrow("IDs must be unique");
    expect(() => createPromptLibrary(Array.from({ length: 501 }, (_, i) => ({ ...sample, id: "p" + i })))).toThrow("500 template");
    const library = createPromptLibrary();
    expect(() => library.save({ ...sample, tags: [""] })).toThrow("Prompt tags");
  });
});
