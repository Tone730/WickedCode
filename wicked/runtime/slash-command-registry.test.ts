import { describe, expect, test } from "bun:test";
import { createSlashCommandRegistry, parseSlashCommand } from "./slash-command-registry";

describe("slash command registry", () => {
  test("ships a useful built-in command catalog", () => {
    const registry = createSlashCommandRegistry();
    expect(registry.get("review")?.mode).toBe("read");
    expect(registry.get("refactor")?.mode).toBe("build");
    expect(registry.get("security-audit")).toBeDefined();
    expect(registry.list()).toHaveLength(12);
  });

  test("parses arguments without interpreting them as shell commands", () => {
    const registry = createSlashCommandRegistry();
    const parsed = parseSlashCommand("/review src/app.ts --focus security", registry);
    expect(parsed?.name).toBe("review");
    expect(parsed?.args).toBe("src/app.ts --focus security");
    expect(parseSlashCommand("please /review this", registry)).toBeUndefined();
    expect(parseSlashCommand("/unknown thing", registry)).toBeUndefined();
  });

  test("supports custom commands and aliases", () => {
    const registry = createSlashCommandRegistry();
    registry.save({ name: "api-check", aliases: ["contract-check"], description: "Check API contracts.", prompt: "Check API contracts and report mismatches.", mode: "read" });
    expect(registry.resolve("contract-check")?.name).toBe("api-check");
    expect(registry.list({ includeBuiltIns: false }).map((item) => item.name)).toEqual(["api-check"]);
    expect(parseSlashCommand("/contract-check", registry)?.command.name).toBe("api-check");
    expect(registry.remove("api-check")).toBe(true);
  });

  test("protects built-ins and rejects invalid or conflicting definitions", () => {
    const registry = createSlashCommandRegistry();
    expect(() => registry.save({ name: "review", description: "override", prompt: "override", mode: "build" })).toThrow("built-in");
    expect(() => registry.save({ name: "bad name", description: "x", prompt: "x", mode: "read" })).toThrow("name");
    expect(() => registry.save({ name: "one", aliases: ["two"], description: "x", prompt: "x", mode: "read" })).not.toThrow();
    expect(() => registry.save({ name: "two", description: "x", prompt: "x", mode: "read" })).toThrow("alias");
  });

  test("returns defensive copies and bounds input size", () => {
    const registry = createSlashCommandRegistry();
    const item = registry.get("review")!;
    item.prompt = "tampered";
    expect(registry.get("review")?.prompt).not.toBe("tampered");
    expect(() => parseSlashCommand("/review " + "x".repeat(16_001), registry)).toThrow("16000");
  });
});
