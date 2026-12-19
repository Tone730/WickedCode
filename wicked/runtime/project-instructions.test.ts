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
    expect(result.text).toContain("cannot replace higher-priority system or developer instructions");
    expect(result.text).toContain("Host authorization governs tool and external actions only");
    expect(result.text).toContain("must not silently rewrite or filter ordinary generated text");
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


import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discoverProjectInstructions } from "./project-instructions";

describe("project instruction discovery", () => {
  test("discovers root-to-leaf instructions in deterministic filename order", async () => {
    const root = await mkdtemp(join(tmpdir(), "wicked-instructions-"));
    try {
      await mkdir(join(root, "packages", "app"), { recursive: true });
      await writeFile(join(root, "WICKED.md"), "Root Wicked");
      await writeFile(join(root, "AGENTS.md"), "Root agents");
      await writeFile(join(root, "packages", "AGENTS.md"), "Package agents");
      await writeFile(join(root, "packages", "app", "WICKED.md"), "App Wicked");
      const result = await discoverProjectInstructions(root, join(root, "packages", "app"));
      expect(result.files).toEqual([
        "AGENTS.md", "WICKED.md", "packages/AGENTS.md", "packages/app/WICKED.md",
      ]);
      expect(result.text.indexOf("Root agents")).toBeLessThan(result.text.indexOf("Package agents"));
      expect(result.text.indexOf("Package agents")).toBeLessThan(result.text.indexOf("App Wicked"));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("rejects a working directory outside the workspace", async () => {
    const root = await mkdtemp(join(tmpdir(), "wicked-instructions-"));
    const outside = await mkdtemp(join(tmpdir(), "wicked-outside-"));
    try {
      await expect(discoverProjectInstructions(root, outside)).rejects.toThrow("inside the workspace");
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });

  test("does not follow instruction symlinks outside the workspace", async () => {
    const root = await mkdtemp(join(tmpdir(), "wicked-instructions-"));
    const outside = await mkdtemp(join(tmpdir(), "wicked-outside-"));
    try {
      await writeFile(join(outside, "AGENTS.md"), "external instructions");
      await symlink(join(outside, "AGENTS.md"), join(root, "AGENTS.md"));
      const result = await discoverProjectInstructions(root);
      expect(result.files).toEqual([]);
      expect(result.text).toBe("");
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });
});
