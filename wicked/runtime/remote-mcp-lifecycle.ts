import { validateMcpResolvedAddresses, validateRemoteMcpEndpoint } from "./mcp-endpoint-security";

export type RemoteMcpPermission = "allow" | "deny" | "ask";
export type RemoteMcpState = "disconnected" | "connecting" | "connected" | "unhealthy" | "revoked";

export interface RemoteMcpAddress {
  address: string;
  isPublic: boolean;
}

export interface RemoteMcpTool {
  name: string;
  description?: string;
}

export interface RemoteMcpSession {
  listTools(): Promise<readonly RemoteMcpTool[]>;
  ping(): Promise<void>;
  close(): Promise<void>;
}

export interface RemoteMcpConnector {
  /** Must resolve all A/AAAA answers using a vetted IP classifier. */
  resolve(hostname: string): Promise<readonly RemoteMcpAddress[]>;
  /**
   * Must pin the supplied addresses for the connection and re-run endpoint
   * validation for every redirect. Implementations must not silently fall back
   * to a fresh, unvalidated DNS lookup.
   */
  connect(input: {
    url: string;
    hostname: string;
    pinnedAddresses: readonly string[];
    revalidateRedirects: true;
  }): Promise<RemoteMcpSession>;
}

export interface RemoteMcpServerConfig {
  id: string;
  name: string;
  endpoint: string;
  allowLoopbackHttp?: boolean;
  /** Explicitly supplied by the user after reviewing the server identity. */
  consented: boolean;
  permissions?: Readonly<Record<string, RemoteMcpPermission>>;
}

export interface RemoteMcpAuditEvent {
  serverId: string;
  action: "connect" | "connect-failed" | "health-ok" | "health-failed" | "permission" | "tool-denied" | "revoke";
  timestamp: number;
  detail?: string;
}

export interface RemoteMcpSnapshot {
  id: string;
  name: string;
  endpoint: string;
  state: RemoteMcpState;
  tools: readonly RemoteMcpTool[];
  lastHealthCheck?: number;
  lastError?: string;
}

interface Entry {
  config: RemoteMcpServerConfig;
  state: RemoteMcpState;
  session?: RemoteMcpSession;
  tools: readonly RemoteMcpTool[];
  lastHealthCheck?: number;
  lastError?: string;
  operation?: Promise<unknown>;
}

/**
 * Host-injected lifecycle coordinator. This module never opens sockets itself:
 * the host must supply a connector that pins validated DNS answers and
 * revalidates redirects. Consent and per-tool permission checks happen before
 * a session can be used.
 */
export class RemoteMcpLifecycle {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly connector: RemoteMcpConnector,
    private readonly audit: (event: RemoteMcpAuditEvent) => void = () => {},
    private readonly now: () => number = Date.now,
  ) {}

  register(config: RemoteMcpServerConfig): RemoteMcpSnapshot {
    if (
      !config ||
      typeof config.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(config.id) ||
      typeof config.name !== "string" ||
      !config.name.trim() ||
      typeof config.endpoint !== "string" ||
      typeof config.consented !== "boolean" ||
      (config.permissions !== undefined && (!config.permissions || typeof config.permissions !== "object" || Array.isArray(config.permissions)))
    ) {
      throw new Error("Remote MCP server requires a valid ID, name, endpoint, consent flag, and permission map.");
    }
    if (this.entries.has(config.id)) throw new Error("Remote MCP server ID already exists.");
    const permissions = Object.fromEntries(
      Object.entries(config.permissions ?? {}).map(([tool, permission]) => {
        if (!tool.trim() || !["allow", "deny", "ask"].includes(permission)) {
          throw new Error("Remote MCP tool permissions must be allow, deny, or ask.");
        }
        return [tool, permission];
      }),
    ) as Record<string, RemoteMcpPermission>;
    const safeConfig: RemoteMcpServerConfig = {
      ...config,
      name: config.name.trim(),
      permissions,
    };
    const entry: Entry = { config: safeConfig, state: "disconnected", tools: [] };
    this.entries.set(config.id, entry);
    return this.snapshot(entry);
  }

  list(): RemoteMcpSnapshot[] {
    return [...this.entries.values()].map((entry) => this.snapshot(entry));
  }

  async connect(id: string): Promise<RemoteMcpSnapshot> {
    const entry = this.requireEntry(id);
    if (entry.state === "revoked") throw new Error("Remote MCP server has been revoked.");
    if (!entry.config.consented) throw new Error("Explicit user consent is required before connecting.");
    if (entry.operation) return entry.operation as Promise<RemoteMcpSnapshot>;
    if (entry.session && entry.state === "connected") return this.snapshot(entry);
    if (entry.session) {
      const staleSession = entry.session;
      entry.session = undefined;
      entry.tools = [];
      try { await staleSession.close(); } catch { /* reconnect below; the new attempt reports its own failure */ }
    }

    const operation = this.connectEntry(entry);
    entry.operation = operation;
    try {
      return await operation;
    } finally {
      if (entry.operation === operation) entry.operation = undefined;
    }
  }

  private async connectEntry(entry: Entry): Promise<RemoteMcpSnapshot> {
    entry.state = "connecting";
    entry.lastError = undefined;
    let pendingSession: RemoteMcpSession | undefined;
    try {
      const validation = validateRemoteMcpEndpoint(entry.config.endpoint, {
        allowLoopbackHttp: entry.config.allowLoopbackHttp === true,
      });
      if (!validation.ok || !validation.url || !validation.hostname) {
        throw new Error(validation.error ?? "Remote MCP endpoint validation failed.");
      }
      const resolved = await this.connector.resolve(validation.hostname);
      const addressCheck = validateMcpResolvedAddresses(resolved);
      if (!addressCheck.ok) throw new Error(addressCheck.error ?? "Remote MCP DNS validation failed.");
      if (entry.state === "revoked") throw new Error("Remote MCP server was revoked while resolving DNS.");
      const pinnedAddresses = [...new Set(resolved.map((item) => item.address))];
      const session = await this.connector.connect({
        url: validation.url,
        hostname: validation.hostname,
        pinnedAddresses,
        revalidateRedirects: true,
      });
      pendingSession = session;
      if (entry.state === "revoked") throw new Error("Remote MCP server was revoked while connecting.");
      const tools = await session.listTools();
      if (entry.state === "revoked") throw new Error("Remote MCP server was revoked during tool discovery.");
      const names = new Set<string>();
      for (const tool of tools) {
        if (!tool || typeof tool.name !== "string" || !/^[a-zA-Z0-9_.-]{1,128}$/.test(tool.name) || names.has(tool.name)) {
          throw new Error("Remote MCP server returned an invalid or duplicate tool name.");
        }
        names.add(tool.name);
      }
      entry.session = session;
      pendingSession = undefined;
      entry.tools = tools.map((tool) => ({ name: tool.name, ...(tool.description ? { description: tool.description.slice(0, 1000) } : {}) }));
      entry.state = "connected";
      this.emit(entry, "connect");
      return this.snapshot(entry);
    } catch (error) {
      if (pendingSession) {
        try { await pendingSession.close(); } catch { /* preserve the original connection error */ }
      }
      entry.state = entry.state === "revoked" ? "revoked" : "disconnected";
      entry.lastError = error instanceof Error ? error.message : "Remote MCP connection failed.";
      this.emit(entry, "connect-failed", entry.lastError);
      throw error;
    }
  }

  async healthCheck(id: string): Promise<RemoteMcpSnapshot> {
    const entry = this.requireEntry(id);
    const session = entry.session;
    if (!session || entry.state !== "connected") throw new Error("Remote MCP server is not connected.");
    try {
      await session.ping();
      if (entry.state !== "connected" || entry.session !== session) return this.snapshot(entry);
      entry.lastHealthCheck = this.now();
      this.emit(entry, "health-ok");
    } catch (error) {
      if (entry.state === "revoked" || entry.session !== session) return this.snapshot(entry);
      entry.state = "unhealthy";
      entry.lastError = error instanceof Error ? error.message : "Remote MCP health check failed.";
      entry.session = undefined;
      entry.tools = [];
      try { await session.close(); } catch { /* preserve unhealthy state and original ping failure */ }
      this.emit(entry, "health-failed", entry.lastError);
    }
    return this.snapshot(entry);
  }

  setToolPermission(id: string, toolName: string, permission: RemoteMcpPermission): RemoteMcpSnapshot {
    const entry = this.requireEntry(id);
    if (!/^[a-zA-Z0-9_.-]{1,128}$/.test(toolName) || !["allow", "deny", "ask"].includes(permission)) {
      throw new Error("Invalid remote MCP tool permission.");
    }
    entry.config = {
      ...entry.config,
      permissions: { ...entry.config.permissions, [toolName]: permission },
    };
    this.emit(entry, "permission", toolName + ":" + permission);
    return this.snapshot(entry);
  }

  authorizeTool(id: string, toolName: string, userApproved = false): boolean {
    const entry = this.requireEntry(id);
    if (entry.state !== "connected" || !entry.tools.some((tool) => tool.name === toolName)) return false;
    const permission = entry.config.permissions?.[toolName] ?? "ask";
    const allowed = permission === "allow" || (permission === "ask" && userApproved);
    if (!allowed) this.emit(entry, "tool-denied", toolName);
    return allowed;
  }

  async revoke(id: string): Promise<RemoteMcpSnapshot> {
    const entry = this.requireEntry(id);
    entry.state = "revoked";
    const session = entry.session;
    entry.session = undefined;
    entry.tools = [];
    if (session) await session.close();
    this.emit(entry, "revoke");
    return this.snapshot(entry);
  }

  private requireEntry(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) throw new Error("Unknown remote MCP server.");
    return entry;
  }

  private emit(entry: Entry, action: RemoteMcpAuditEvent["action"], detail?: string): void {
    this.audit({ serverId: entry.config.id, action, timestamp: this.now(), ...(detail ? { detail } : {}) });
  }

  private snapshot(entry: Entry): RemoteMcpSnapshot {
    return {
      id: entry.config.id,
      name: entry.config.name,
      endpoint: entry.config.endpoint,
      state: entry.state,
      tools: entry.tools.map((tool) => ({ ...tool })),
      ...(entry.lastHealthCheck !== undefined ? { lastHealthCheck: entry.lastHealthCheck } : {}),
      ...(entry.lastError ? { lastError: entry.lastError } : {}),
    };
  }
}
