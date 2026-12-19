import { describe, expect, test } from "bun:test";
import { RemoteMcpLifecycle, type RemoteMcpConnector, type RemoteMcpSession } from "./remote-mcp-lifecycle";

function fixture() {
  const calls: string[] = [];
  const events: string[] = [];
  let pingFails = false;
  let closeCount = 0;
  const session: RemoteMcpSession = {
    async listTools() { return [{ name: "search" }, { name: "read_file" }]; },
    async ping() { if (pingFails) throw new Error("offline"); },
    async close() { closeCount++; },
  };
  const connector: RemoteMcpConnector = {
    async resolve(hostname) {
      calls.push("resolve:" + hostname);
      return [{ address: "8.8.8.8", isPublic: true }];
    },
    async connect(input) {
      calls.push("connect:" + input.pinnedAddresses.join(",") + ":" + input.revalidateRedirects);
      return session;
    },
  };
  const lifecycle = new RemoteMcpLifecycle(connector, (event) => events.push(event.action), () => 1234);
  return { lifecycle, calls, events, setPingFails: (value: boolean) => { pingFails = value; }, closeCount: () => closeCount };
}

describe("remote MCP lifecycle", () => {
  test("requires explicit consent and pins DNS answers before connecting", async () => {
    const f = fixture();
    f.lifecycle.register({ id: "docs", name: "Docs", endpoint: "https://mcp.example.org", consented: false });
    await expect(f.lifecycle.connect("docs")).rejects.toThrow("consent");
    expect(f.calls).toEqual([]);
    f.lifecycle.setToolPermission("docs", "search", "allow");
    const entry = f.lifecycle.list()[0];
    expect(entry.state).toBe("disconnected");
  });

  test("connects only after validation and exposes ask-by-default tool permissions", async () => {
    const f = fixture();
    f.lifecycle.register({ id: "docs", name: "Docs", endpoint: "https://mcp.example.org", consented: true });
    const connected = await f.lifecycle.connect("docs");
    expect(connected.state).toBe("connected");
    expect(connected.tools.map((tool) => tool.name)).toEqual(["search", "read_file"]);
    expect(f.calls).toEqual(["resolve:mcp.example.org", "connect:8.8.8.8:true"]);
    expect(f.lifecycle.authorizeTool("docs", "search")).toBe(false);
    expect(f.lifecycle.authorizeTool("docs", "search", true)).toBe(true);
    f.lifecycle.setToolPermission("docs", "search", "deny");
    expect(f.lifecycle.authorizeTool("docs", "search", true)).toBe(false);
  });

  test("health failure closes the stale session and a later connect recovers", async () => {
    const f = fixture();
    f.lifecycle.register({ id: "docs", name: "Docs", endpoint: "https://mcp.example.org", consented: true });
    await f.lifecycle.connect("docs");
    f.setPingFails(true);
    expect((await f.lifecycle.healthCheck("docs")).state).toBe("unhealthy");
    expect(f.closeCount()).toBe(1);
    f.setPingFails(false);
    expect((await f.lifecycle.connect("docs")).state).toBe("connected");
    expect(f.calls).toHaveLength(4);
    expect(f.events).toEqual(["connect", "health-failed", "connect"]);
  });

  test("health failures mark the server unhealthy and revocation closes the session", async () => {
    const f = fixture();
    f.lifecycle.register({ id: "docs", name: "Docs", endpoint: "https://mcp.example.org", consented: true });
    await f.lifecycle.connect("docs");
    f.setPingFails(true);
    expect((await f.lifecycle.healthCheck("docs")).state).toBe("unhealthy");
    await f.lifecycle.connect("docs");
    expect((await f.lifecycle.revoke("docs")).state).toBe("revoked");
    expect(f.closeCount()).toBe(2);
    expect(f.lifecycle.list()[0].tools).toEqual([]);
    await expect(f.lifecycle.connect("docs")).rejects.toThrow("revoked");
    expect(f.events).toEqual(["connect", "health-failed", "connect", "revoke"]);
  });

  test("rejects unsafe endpoints before DNS or network access", async () => {
    const f = fixture();
    f.lifecycle.register({ id: "bad", name: "Bad", endpoint: "http://10.0.0.2/mcp", consented: true });
    await expect(f.lifecycle.connect("bad")).rejects.toThrow();
    expect(f.calls).toEqual([]);
  });
});
