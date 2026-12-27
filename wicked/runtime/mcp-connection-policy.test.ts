import { describe, expect, test } from "bun:test";
import { evaluateMcpConnection, isMcpApprovalCurrent, transitionMcpConnection } from "./mcp-connection-policy";
import type { WickedMcpServer } from "./mcp-server-registry";

const server: WickedMcpServer = {
  id: "local-tools", name: "Local tools", transport: "stdio", enabled: true,
  trust: "untrusted", command: "node", args: ["server.js"], env: {},
  allowedTools: ["read_file", "search", "write_file"],
};
const approval = {
  serverId: "local-tools", configRevision: "rev-1",
  approvedAt: 100, expiresAt: 500, approvedTools: ["read_file", "search", "unknown_tool"],
};

describe("MCP connection approval policy", () => {
  test("requires explicit approval even for a trusted server", () => {
    expect(evaluateMcpConnection({ ...server, trust: "trusted" }, "rev-1", undefined, 200))
      .toMatchObject({ allowed: false, reason: "approval-required", tools: [] });
  });
  test("blocks disabled servers before considering an approval", () => {
    expect(evaluateMcpConnection({ ...server, enabled: false }, "rev-1", approval, 200))
      .toMatchObject({ allowed: false, reason: "server-disabled" });
  });
  test("only enables tools explicitly approved and still allowlisted", () => {
    expect(evaluateMcpConnection(server, "rev-1", approval, 200))
      .toEqual({ allowed: true, reason: "approved", tools: ["read_file", "search"] });
  });
  test("rejects approval after config edits, for another server, or from the future", () => {
    expect(evaluateMcpConnection(server, "rev-2", approval, 200).reason).toBe("approval-mismatch");
    expect(evaluateMcpConnection(server, "rev-1", { ...approval, serverId: "other" }, 200).reason).toBe("approval-mismatch");
    expect(evaluateMcpConnection(server, "rev-1", { ...approval, approvedAt: 300 }, 200).reason).toBe("approval-mismatch");
  });
  test("rejects expired or empty tool approvals", () => {
    expect(evaluateMcpConnection(server, "rev-1", approval, 500).reason).toBe("approval-expired");
    expect(evaluateMcpConnection(server, "rev-1", { ...approval, approvedTools: ["other"] }, 200).reason).toBe("no-approved-tools");
  });
  test("approval validity is time- and revision-bound", () => {
    expect(isMcpApprovalCurrent(approval, "local-tools", "rev-1", 200)).toBe(true);
    expect(isMcpApprovalCurrent(approval, "local-tools", "rev-2", 200)).toBe(false);
    expect(isMcpApprovalCurrent(approval, "local-tools", "rev-1", 500)).toBe(false);
  });
  test("allows only valid lifecycle transitions", () => {
    expect(transitionMcpConnection("disconnected", "awaiting-approval")).toBe("awaiting-approval");
    expect(transitionMcpConnection("connecting", "connected")).toBe("connected");
    expect(transitionMcpConnection("connected", "disconnected")).toBe("disconnected");
    expect(() => transitionMcpConnection("disconnected", "connected")).toThrow("Invalid MCP connection transition");
    expect(() => transitionMcpConnection("failed", "connected")).toThrow("Invalid MCP connection transition");
  });
});
