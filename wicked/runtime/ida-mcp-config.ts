export type IdaMcpEndpointPath = "/mcp" | "/sse";

export function createLoopbackMcpEndpoint(port: number, endpointPath: IdaMcpEndpointPath = "/mcp"): string {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("MCP port must be an integer between 1024 and 65535.");
  }
  if (endpointPath !== "/mcp" && endpointPath !== "/sse") {
    throw new Error("MCP endpoint path must be /mcp or /sse.");
  }
  return "http://127.0.0.1:" + port + endpointPath;
}

export const createIdaMcpEndpoint = createLoopbackMcpEndpoint;
