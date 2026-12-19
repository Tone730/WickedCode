import { describe, expect, test } from "bun:test";
import { validateMcpResolvedAddresses, validateRemoteMcpEndpoint } from "./mcp-endpoint-security";

describe("remote MCP endpoint security", () => {
  test("accepts public HTTPS endpoints and normalizes them", () => {
    expect(validateRemoteMcpEndpoint("https://MCP.Example.org:443/api/mcp")).toMatchObject({
      ok: true, hostname: "mcp.example.org", url: "https://mcp.example.org/api/mcp",
    });
  });
  test("requires HTTPS except explicitly enabled loopback development", () => {
    expect(validateRemoteMcpEndpoint("http://mcp.example.org")).toMatchObject({ ok: false });
    expect(validateRemoteMcpEndpoint("http://localhost:3000/mcp")).toMatchObject({ ok: false });
    expect(validateRemoteMcpEndpoint("http://localhost:3000/mcp", { allowLoopbackHttp: true })).toMatchObject({ ok: true });
    expect(validateRemoteMcpEndpoint("https://127.0.0.1/mcp")).toMatchObject({ ok: true });
  });
  test("rejects credentials, fragments, unsupported schemes, and malformed URLs", () => {
    for (const value of ["https://user:pass@mcp.example.org/mcp", "https://mcp.example.org/mcp#fragment", "file:///etc/passwd", "not a url", ""]) {
      expect(validateRemoteMcpEndpoint(value)).toMatchObject({ ok: false });
    }
  });
  test("blocks private/reserved IP literals while allowing a public IP endpoint", () => {
    for (const value of [
      "https://10.0.0.2/mcp", "https://172.16.0.1/mcp", "https://192.168.1.1/mcp",
      "https://169.254.169.254/latest/meta-data", "https://100.64.0.1/mcp",
      "https://[2001:db8::1]/mcp",
      "https://metadata.google.internal/mcp", "https://service.local/mcp",
    ]) expect(validateRemoteMcpEndpoint(value)).toMatchObject({ ok: false });
    expect(validateRemoteMcpEndpoint("https://8.8.8.8/mcp")).toMatchObject({ ok: true });
  });
  test("allows loopback IP/host only for development HTTP", () => {
    expect(validateRemoteMcpEndpoint("http://127.0.0.1:8080/mcp", { allowLoopbackHttp: true })).toMatchObject({ ok: true });
    expect(validateRemoteMcpEndpoint("http://[::1]:8080/mcp", { allowLoopbackHttp: true })).toMatchObject({ ok: true });
    expect(validateRemoteMcpEndpoint("http://192.168.1.4:8080/mcp", { allowLoopbackHttp: true })).toMatchObject({ ok: false });
  });
  test("requires DNS answers to be present and all classified public", () => {
    expect(validateMcpResolvedAddresses([])).toMatchObject({ ok: false });
    expect(validateMcpResolvedAddresses([{ address: "203.0.113.4", isPublic: false }])).toMatchObject({ ok: false });
    expect(validateMcpResolvedAddresses([
      { address: "8.8.8.8", isPublic: true }, { address: "10.0.0.1", isPublic: false },
    ])).toMatchObject({ ok: false });
    expect(validateMcpResolvedAddresses([{ address: "8.8.8.8", isPublic: true }])).toEqual({ ok: true });
  });
});
