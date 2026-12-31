import { describe, expect, test } from "bun:test";
import { resolveRobloxStudioMcpStatus } from "./roblox-studio-mcp-status";

describe("Roblox Studio MCP status", () => {
  test("distinguishes configured from connected", () => {
    expect(resolveRobloxStudioMcpStatus(true, [])).toEqual({ enabled: true, status: "pending" });
    expect(resolveRobloxStudioMcpStatus(false, [])).toEqual({ enabled: false, status: "not_configured" });
  });

  test("reports the live server state and bounds diagnostic text", () => {
    expect(resolveRobloxStudioMcpStatus(true, [{
      name: "Wicked_Roblox_Studio", status: "connected", title: "Roblox Studio", error: "x".repeat(600),
    }])).toEqual({ enabled: true, status: "connected", title: "Roblox Studio", error: "x".repeat(500) });
  });

  test("does not mistake another MCP server for Roblox Studio", () => {
    expect(resolveRobloxStudioMcpStatus(true, [{ name: "Wicked_Unreal", status: "connected" }])).toEqual({
      enabled: true, status: "pending",
    });
  });
});
