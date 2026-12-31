import { describe, expect, test } from "bun:test";
import { inspectFiveMResourceManifest } from "./game-resource-validation";

describe("FiveM resource manifest inspection", () => {
  test("accepts a basic resource manifest without executing Lua", () => {
    const result = inspectFiveMResourceManifest([
      "fx_version 'cerulean'",
      "game 'gta5'",
      "shared_script 'config.lua'",
      "client_script 'client.lua'",
      "server_script 'server.lua'",
    ].join("\n"));

    expect(result.valid).toBe(true);
    expect(result.directives).toEqual(["fx_version", "game", "shared_script", "client_script", "server_script"]);
    expect(result.diagnostics).toEqual([]);
  });

  test("reports missing required directives", () => {
    const result = inspectFiveMResourceManifest("client_script 'client.lua'");
    expect(result.valid).toBe(false);
    expect(result.diagnostics.map((item) => item.code)).toContain("missing-fx-version");
    expect(result.diagnostics.map((item) => item.code)).toContain("missing-game");
  });

  test("reports duplicate required directives with the second line", () => {
    const result = inspectFiveMResourceManifest([
      "fx_version 'cerulean'",
      "fx_version 'bodacious'",
      "game 'gta5'",
    ].join("\n"));
    expect(result.valid).toBe(false);
    expect(result.diagnostics.find((item) => item.code === "duplicate-fx-version")?.line).toBe(2);
  });

  test("ignores directives inside Lua comments and comments after values", () => {
    const result = inspectFiveMResourceManifest([
      "-- fx_version 'cerulean'",
      "fx_version 'cerulean' -- game 'rdr3'",
      "game 'gta5'",
    ].join("\n"));
    expect(result.directives).toEqual(["fx_version", "game"]);
    expect(result.valid).toBe(true);
    expect(result.diagnostics.map((item) => item.code)).toContain("no-script-directives");
  });

  test("ignores directives inside Lua long comments", () => {
    const result = inspectFiveMResourceManifest([
      "--[[",
      "fx_version 'invalid'",
      "game 'rdr3'",
      "]]",
      "fx_version 'cerulean'",
      "game 'gta5'",
      "client_script 'client.lua'",
    ].join("\\n"));
    expect(result.valid).toBe(true);
    expect(result.directives).toEqual(["fx_version", "game", "client_script"]);
  });

  test("rejects a dynamic or unquoted game directive without evaluating Lua", () => {
    const result = inspectFiveMResourceManifest([
      "fx_version 'cerulean'",
      "game GetConvar('resource_game', 'gta5')",
      "client_script 'client.lua'",
    ].join("\\n"));
    expect(result.valid).toBe(false);
    expect(result.diagnostics.map((item) => item.code)).toContain("invalid-game-value");
  });

  test("warns about an uncommon game target without rejecting the manifest", () => {
    const result = inspectFiveMResourceManifest([
      "fx_version 'cerulean'",
      "game 'custom-runtime'",
      "client_script 'client.lua'",
    ].join("\\n"));
    expect(result.valid).toBe(true);
    expect(result.diagnostics.map((item) => item.code)).toContain("unrecognized-game-value");
  });

  test("flags an empty manifest", () => {
    const result = inspectFiveMResourceManifest("  \n-- comment only");
    expect(result.valid).toBe(false);
    expect(result.diagnostics.map((item) => item.code)).toContain("empty-manifest");
  });
});
