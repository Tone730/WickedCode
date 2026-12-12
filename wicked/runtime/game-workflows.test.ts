import { describe, expect, test } from "bun:test";
import { findGameWorkflow, GAME_WORKFLOWS } from "./game-workflows";

describe("game development workflow catalog", () => {
  test("covers Roblox, FiveM, major engines, and game genres", () => {
    for (const id of ["roblox-luau", "fivem", "unity", "unreal", "godot", "source-cs2", "fortnite-uefn", "sports", "racing", "shooter"]) {
      expect(findGameWorkflow(id)).toBeDefined();
    }
  });

  test("provides concrete tools, languages, and file types for each workflow", () => {
    for (const workflow of GAME_WORKFLOWS) {
      expect(workflow.languages.length).toBeGreaterThan(0);
      expect(workflow.projectFiles.length).toBeGreaterThan(0);
      expect(workflow.tools.length).toBeGreaterThan(0);
      expect(workflow.safeScope.length).toBeGreaterThan(20);
    }
  });

  test("does not invent unknown workflow IDs", () => {
    expect(findGameWorkflow("unknown-game")).toBeUndefined();
  });
});
