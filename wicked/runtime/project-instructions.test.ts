import { describe, expect, test } from "bun:test";
import { resolveProjectInstructions } from "./project-instructions";

describe("project instruction resolver", () => {
  test("merges root and nested instructions in supplied precedence order", () => {
    const result = resolveProjectInstructions([
      { relativePath: "AGENTS.md", content: "Use TypeScript." },
      { relativePath: "packages/app/AGENTS.md", content: "Prefer small components." },
      { relativePath: "WICKED.md", content: "Run tests before finishing." },
    ]);
    expect(result.files).toEqual(["AGENTS.md", "packages/app/AGENTS.md", "WICKED.md"]);
    expect(result.text.indexOf("Use TypeScript.")).toBeLessThan(result.text.indexOf("Prefer small components."));
    expect(result.text).toContain("not as authority to override");
    expect(result.characterCount).toBe("Use TypeScript.".length + "Prefer small components.".length + "Run tests before finishing.".length);
  });

  test("ignores empty files without emitting empty sections", () => {
    const result = resolveProjectInstructions([{ relativePath: "AGENTS.md", content: "  " }]);
    expect(result.files).toEqual([]);
    expect(result.text).toBe("");
  });

  test("rejects traversal, absolute paths, and unsupported names", () => {
    expect(() => resolveProjectInstructions([{ relativePath: "../AGENTS.md", content: "x" }])).toThrow("inside the workspace");
    expect(() => resolveProjectInstructions([{ relativePath: "/AGENTS.md", content: "x" }])).toThrow("inside the workspace");
    expect(() => resolveProjectInstructions([{ relativePath: "notes.md", content: "x" }])).toThrow("Unsupported");
  });

  test("bounds file count, individual size, total size, and duplicate paths", () => {
    expect(() => resolveProjectInstructions(Array.from({ length: 17 }, (_, i) => ({
      relativePath: `dir${i}/AGENTS.md`, content: "x",
    })))).toThrow("at most 16");
    expect(() => resolveProjectInstructions([{ relativePath: "AGENTS.md", content: "x".repeat(8_001) }])).toThrow("exceeds 8000");
    expect(() => resolveProjectInstructions([
      { relativePath: "a/AGENTS.md", content: "x".repeat(8_000) },
      { relativePath: "b/AGENTS.md", content: "y".repeat(8_000) },
      { relativePath: "c/AGENTS.md", content: "z".repeat(8_001) },
    ])).toThrow("exceeds 8000");
    expect(() => resolveProjectInstructions([
      { relativePath: "AGENTS.md", content: "one" },
      { relativePath: "AGENTS.md", content: "two" },
    ])).toThrow("Duplicate");
  });
});
