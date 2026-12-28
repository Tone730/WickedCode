import { describe, expect, test } from "bun:test";
import { createGuardedBrowserMcpDispatcher, classifyBrowserMcpTool } from "./guarded-browser-mcp-dispatch";
import type { GuardedBrowserSession } from "./guarded-browser-session";

describe("guarded browser MCP dispatch", () => {
  const makeSession = (url = "https://example.com/home") => ({
    url,
    run: async <T>(_request: unknown, operation: () => Promise<T>) => operation(),
  }) as unknown as GuardedBrowserSession;

  test("classifies known Playwright and Chrome DevTools tools", () => {
    expect(classifyBrowserMcpTool("browser_navigate")?.action).toBe("navigate");
    expect(classifyBrowserMcpTool("navigate_page")?.action).toBe("navigate");
    expect(classifyBrowserMcpTool("browser_snapshot")?.action).toBe("observe");
    expect(classifyBrowserMcpTool("click")?.action).toBe("click");
    expect(classifyBrowserMcpTool("fill")?.action).toBe("type");
    expect(classifyBrowserMcpTool("press_key")?.action).toBe("submit-form");
    expect(classifyBrowserMcpTool("upload_file")?.action).toBe("upload");
  });

  test("fails closed for unknown and script execution tools", async () => {
    const dispatcher = createGuardedBrowserMcpDispatcher({
      authorizeTool: () => true,
      invokeTool: async () => "should not run",
      browserSession: makeSession(),
    });
    await expect(dispatcher({ serverId: "browser", toolName: "evaluate_script", arguments: {} }))
      .rejects.toThrow("not in the guarded tool catalog");
  });

  test("requires lifecycle authorization before invoking", async () => {
    let invoked = false;
    const dispatcher = createGuardedBrowserMcpDispatcher({
      authorizeTool: () => false,
      invokeTool: async () => { invoked = true; return "ok"; },
      browserSession: makeSession(),
    });
    await expect(dispatcher({ serverId: "browser", toolName: "browser_snapshot", arguments: {} }))
      .rejects.toThrow("lifecycle denied");
    expect(invoked).toBe(false);
  });

  test("routes the exact target and original arguments through the guarded session", async () => {
    let captured: unknown;
    const session = {
      url: "https://example.com/home",
      run: async (request: unknown, operation: () => Promise<string>) => {
        captured = request;
        return operation();
      },
    } as unknown as GuardedBrowserSession;
    const original = { url: "https://example.com/search", query: "docs" };
    const dispatcher = createGuardedBrowserMcpDispatcher({
      authorizeTool: (serverId, toolName) => serverId === "browser-1" && toolName === "browser_navigate",
      invokeTool: async (_serverId, _toolName, args) => args === original ? "navigated" : "wrong args",
      browserSession: session,
    });
    expect(await dispatcher({ serverId: "browser-1", toolName: "browser_navigate", arguments: original })).toBe("navigated");
    expect(captured).toEqual({ url: "https://example.com/search", action: "navigate" });
  });

  test("requires an explicit URL for navigation and bounds tool identities", async () => {
    const dispatcher = createGuardedBrowserMcpDispatcher({
      authorizeTool: () => true,
      invokeTool: async () => "ok",
      browserSession: makeSession(),
    });
    await expect(dispatcher({ serverId: "browser", toolName: "navigate_page", arguments: {} }))
      .rejects.toThrow("explicit target URL");
    await expect(dispatcher({ serverId: "browser", toolName: "x".repeat(129), arguments: {} }))
      .rejects.toThrow("valid host-selected");
  });
});
