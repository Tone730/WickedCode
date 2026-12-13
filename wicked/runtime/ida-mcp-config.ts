export type IdaMcpEndpointPath = "/mcp" | "/sse";

export function createIdaMcpEndpoint(port: number, endpointPath: IdaMcpEndpointPath = "/mcp"): string {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("IDA MCP port must be an integer between 1024 and 65535.");
  }
  if (endpointPath !== "/mcp" && endpointPath !== "/sse") {
    throw new Error("IDA MCP endpoint path must be /mcp or /sse.");
  }
  return "http://127.0.0.1:" + port + endpointPath;
}
