import { describe, expect, test } from "bun:test";
import { GAME_MCP_CATALOG, getGameMcpIntegration } from "./game-mcp-catalog";

describe("game editor MCP catalog", () => {
  test("includes official Roblox, Unreal/UEFN, Unity, and community FiveM options", () => {
    expect(GAME_MCP_CATALOG).toHaveLength(4);
    expect(getGameMcpIntegration("roblox-studio")?.publisher).toBe("official");
    expect(getGameMcpIntegration("unreal-uefn")?.publisher).toBe("official");
    const unity = getGameMcpIntegration("unity-editor");
    expect(unity?.autoConfigure).toBe(false);
    expect(unity?.setup.join(" ")).toContain("unity pipeline install");
    expect(unity?.security.join(" ")).toContain("deprecated");
    expect(getGameMcpIntegration("fivem-private-server")?.publisher).toBe("community");
  });

  test("warns about unauthenticated local Unreal MCP and private-server execution risks", () => {
    expect(getGameMcpIntegration("unreal-uefn")?.security.join(" ")).toContain("no authentication");
    expect(getGameMcpIntegration("fivem-private-server")?.security.join(" ")).toContain("public server");
  });
});
