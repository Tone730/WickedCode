import type { WickedMcpServer } from "./mcp-server-registry";

export type McpConnectionState =
  | "disconnected"
  | "awaiting-approval"
  | "connecting"
  | "connected"
  | "failed";

export interface McpConnectionApproval {
  serverId: string;
  /** Must change whenever the server's command, URL, headers, env refs, or tool allowlist changes. */
  configRevision: string;
  approvedAt: number;
  expiresAt: number;
  approvedTools: string[];
}

export interface McpConnectionDecision {
  allowed: boolean;
  reason:
    | "approved"
    | "server-disabled"
    | "approval-required"
    | "approval-expired"
    | "approval-mismatch"
    | "no-approved-tools";
  tools: string[];
}

/**
 * Pure authorization gate for a future MCP transport adapter.
 * This function does not resolve secrets, spawn processes, make network requests,
 * or grant host permissions. The host must still enforce tool-level permissions.
 */
export function evaluateMcpConnection(
  server: WickedMcpServer,
  configRevision: string,
  approval: McpConnectionApproval | undefined,
  now = Date.now(),
): McpConnectionDecision {
  if (!server.enabled) return { allowed: false, reason: "server-disabled", tools: [] };
  if (!approval) return { allowed: false, reason: "approval-required", tools: [] };
  if (
    approval.serverId !== server.id ||
    approval.configRevision !== configRevision ||
    !Number.isFinite(approval.approvedAt) ||
    !Number.isFinite(approval.expiresAt) ||
    approval.expiresAt <= approval.approvedAt ||
    approval.approvedAt > now
  ) {
    return { allowed: false, reason: "approval-mismatch", tools: [] };
  }
  if (approval.expiresAt <= now) return { allowed: false, reason: "approval-expired", tools: [] };
  if (!Array.isArray(approval.approvedTools)) {
    return { allowed: false, reason: "approval-mismatch", tools: [] };
  }
  const allowed = new Set(server.allowedTools);
  const approved = new Set(approval.approvedTools.filter(
    (tool): tool is string => typeof tool === "string",
  ));
  const tools = [...allowed].filter((tool) => approved.has(tool)).sort();
  if (tools.length === 0) return { allowed: false, reason: "no-approved-tools", tools: [] };
  return { allowed: true, reason: "approved", tools };
}

const TRANSITIONS: Record<McpConnectionState, readonly McpConnectionState[]> = {
  disconnected: ["awaiting-approval", "connecting"],
  "awaiting-approval": ["disconnected", "connecting"],
  connecting: ["connected", "failed", "disconnected"],
  connected: ["disconnected", "failed"],
  failed: ["disconnected", "awaiting-approval"],
};

/** Guard state changes so stale or out-of-order transport callbacks cannot revive a stopped connection. */
export function transitionMcpConnection(
  current: McpConnectionState,
  next: McpConnectionState,
): McpConnectionState {
  if (!TRANSITIONS[current].includes(next)) {
    throw new Error(`Invalid MCP connection transition: ${current} -> ${next}`);
  }
  return next;
}

/** A configuration edit invalidates approval, even if the server keeps the same ID. */
export function isMcpApprovalCurrent(
  approval: McpConnectionApproval | undefined,
  serverId: string,
  configRevision: string,
  now = Date.now(),
): boolean {
  return Boolean(
    approval &&
    approval.serverId === serverId &&
    approval.configRevision === configRevision &&
    Number.isFinite(approval.expiresAt) &&
    approval.expiresAt > now,
  );
}
