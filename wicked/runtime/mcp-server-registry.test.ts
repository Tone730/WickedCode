import { describe, expect, test } from "bun:test";
import { createMcpServerRegistry } from "./mcp-server-registry";
const stdio = (id = "local-tools") => ({ id, name: "Local tools", transport: "stdio", enabled: false, trust: "untrusted", command: "node", args: ["server.js"], env: { API_TOKEN: "${API_TOKEN}" }, allowedTools: ["search", "read_file"] });
const http = () => ({ id: "remote-tools", name: "Remote tools", transport: "http", enabled: false, trust: "untrusted", url: "https://mcp.example.com/mcp", headers: { Authorization: "${MCP_AUTH}" }, allowedTools: ["lookup"] });
describe("MCP server configuration registry", () => {
  test("stores stdio and HTTP definitions disabled by default when created by caller", () => {
    const registry = createMcpServerRegistry([stdio(), http()]);
    expect(registry.list()).toHaveLength(0);
    expect(registry.list({ includeDisabled: true })).toHaveLength(2);
  });
  test("validates secret references and rejects inline credentials", () => {
    const registry = createMcpServerRegistry();
    expect(() => registry.save({ ...stdio(), env: { API_TOKEN: "plain-secret" } })).toThrow("secret references");
    expect(() => registry.save({ ...http(), headers: { Authorization: "Bearer secret" } })).toThrow("secret references");
    expect(() => registry.save({ ...http(), url: "https://user:pass@mcp.example.com" })).toThrow("Credentials");
  });
  test("requires HTTPS for remote HTTP servers and permits loopback development endpoints", () => {
    const registry = createMcpServerRegistry();
    expect(() => registry.save({ ...http(), url: "http://mcp.example.com" })).toThrow("HTTPS");
    expect(registry.save({ ...http(), url: "http://127.0.0.1:3000/mcp" }).url).toContain("127.0.0.1");
  });
  test("rejects transport-specific field confusion and invalid tool names", () => {
    const registry = createMcpServerRegistry();
    expect(() => registry.save({ ...stdio(), url: "https://example.com" })).toThrow("cannot include HTTP");
    expect(() => registry.save({ ...http(), allowedTools: ["bad tool"] })).toThrow("tool list");
  });
  test("supports enable, disable, deletion, and defensive copies", () => {
    const registry = createMcpServerRegistry([stdio()]);
    const enabled = registry.setEnabled("local-tools", true);
    expect(enabled.enabled).toBe(true);
    enabled.args?.push("tamper");
    expect(registry.get("local-tools")?.args).toEqual(["server.js"]);
    expect(registry.setEnabled("local-tools", false).enabled).toBe(false);
    expect(registry.remove("local-tools")).toBe(true);
  });
  test("rejects malformed configurations, duplicate IDs, and capacity overflow", () => {
    expect(() => createMcpServerRegistry([stdio(), stdio()])).toThrow("unique");
    expect(() => createMcpServerRegistry([{}])).toThrow("ID");
    const full = Array.from({ length: 100 }, (_, i) => ({ ...stdio("server-" + i), id: "server-" + i }));
    expect(() => createMcpServerRegistry(full).save(stdio("overflow"))).toThrow("100 server");
  });
});
