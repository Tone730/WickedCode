import { describe, expect, test } from "bun:test";
import { createIdaMcpEndpoint } from "./ida-mcp-config";

describe("IDA MCP endpoint configuration", () => {
  test("builds the loopback Streamable HTTP endpoint by default", () => {
    expect(createIdaMcpEndpoint(13337)).toBe("http://127.0.0.1:13337/mcp");
  });

  test("supports the legacy SSE path", () => {
    expect(createIdaMcpEndpoint(8744, "/sse")).toBe("http://127.0.0.1:8744/sse");
  });

  test("rejects invalid ports and arbitrary endpoint paths", () => {
    expect(() => createIdaMcpEndpoint(80)).toThrow("port");
    expect(() => createIdaMcpEndpoint(65536)).toThrow("port");
    expect(() => createIdaMcpEndpoint(13337, "/admin" as never)).toThrow("path");
  });
});
