export type RobloxStudioMcpStatus = "connected" | "pending" | "disabled" | "failed" | "needs_auth" | "not_configured";

export interface RobloxStudioMcpServerStatus {
  name: string;
  status: Exclude<RobloxStudioMcpStatus, "not_configured">;
  title?: string;
  error?: string;
}

/** Resolve the actual OpenCode MCP status for the configured Roblox Studio server. */
export function resolveRobloxStudioMcpStatus(
  enabled: boolean,
  servers: readonly RobloxStudioMcpServerStatus[],
): { enabled: boolean; status: RobloxStudioMcpStatus; title?: string; error?: string } {
  const server = servers.find((item) => item.name === "Wicked_Roblox_Studio");
  if (server) {
    return {
      enabled,
      status: server.status,
      ...(server.title ? { title: server.title.slice(0, 200) } : {}),
      ...(server.error ? { error: server.error.slice(0, 500) } : {}),
    };
  }
  return { enabled, status: enabled ? "pending" : "not_configured" };
}
