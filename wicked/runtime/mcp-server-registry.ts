export type McpTransport = "stdio" | "http";
export type McpServerTrust = "untrusted" | "trusted";
export interface WickedMcpServer {
  id: string;
  name: string;
  transport: McpTransport;
  enabled: boolean;
  trust: McpServerTrust;
  command?: string;
  args?: string[];
  url?: string;
  headers?: Record<string, string>;
  env?: Record<string, string>;
  allowedTools: string[];
}
const MAX_SERVERS = 100;
const MAX_ARGS = 64;
const MAX_TOOLS = 200;
const ID_PATTERN = /^[a-z][a-z0-9-]{0,47}$/;
const ENV_PATTERN = /^[A-Z_][A-Z0-9_]{0,63}$/;
const SECRET_REF_PATTERN = /^\$\{([A-Z_][A-Z0-9_]{0,63})\}$/;
function clone(server: WickedMcpServer): WickedMcpServer {
  return { ...server, ...(server.args ? { args: [...server.args] } : {}), ...(server.headers ? { headers: { ...server.headers } } : {}), ...(server.env ? { env: { ...server.env } } : {}), allowedTools: [...server.allowedTools] };
}
function safeHttpUrl(value: string): string {
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error("MCP HTTP server URL must be a valid absolute URL."); }
  const loopback = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && loopback)) throw new Error("MCP HTTP servers must use HTTPS; HTTP is allowed only for loopback.");
  if (parsed.username || parsed.password) throw new Error("Credentials must not be embedded in MCP server URLs.");
  if (parsed.hash) throw new Error("MCP server URL must not contain a fragment.");
  return parsed.toString();
}
function validate(raw: unknown): WickedMcpServer {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("MCP server configuration is invalid.");
  const v = raw as Record<string, unknown>;
  if (typeof v.id !== "string" || !ID_PATTERN.test(v.id)) throw new Error("MCP server ID is invalid.");
  if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 120) throw new Error("MCP server name is invalid.");
  if (v.transport !== "stdio" && v.transport !== "http") throw new Error("MCP transport must be stdio or http.");
  if (typeof v.enabled !== "boolean") throw new Error("MCP enabled state must be boolean.");
  if (v.trust !== "untrusted" && v.trust !== "trusted") throw new Error("MCP server trust must be explicitly untrusted or trusted.");
  if (!Array.isArray(v.allowedTools) || v.allowedTools.length > MAX_TOOLS || v.allowedTools.some(x => typeof x !== "string" || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(x))) throw new Error("MCP allowed tool list is invalid.");
  if (new Set(v.allowedTools as string[]).size !== (v.allowedTools as string[]).length) throw new Error("MCP allowed tool names must be unique.");
  const result: WickedMcpServer = { id: v.id, name: v.name.trim(), transport: v.transport, enabled: v.enabled, trust: v.trust, allowedTools: [...v.allowedTools as string[]] };
  if (v.transport === "stdio") {
    if (typeof v.command !== "string" || !v.command.trim() || v.command.length > 1024) throw new Error("stdio MCP server command is required.");
    if (v.url !== undefined || v.headers !== undefined) throw new Error("stdio MCP configuration cannot include HTTP URL or headers.");
    if (v.args !== undefined && (!Array.isArray(v.args) || v.args.length > MAX_ARGS || v.args.some(x => typeof x !== "string" || x.length > 2048))) throw new Error("stdio MCP arguments are invalid.");
    if (v.env !== undefined && (!v.env || typeof v.env !== "object" || Array.isArray(v.env))) throw new Error("stdio MCP environment must be a variable map.");
    const env = (v.env ?? {}) as Record<string, unknown>;
    for (const [key, value] of Object.entries(env)) if (!ENV_PATTERN.test(key) || typeof value !== "string" || !SECRET_REF_PATTERN.test(value)) throw new Error("MCP environment values must be secret references such as ${API_TOKEN}; raw secrets are not accepted.");
    result.command = v.command.trim();
    result.args = [...(v.args as string[] | undefined ?? [])];
    result.env = env as Record<string, string>;
  } else {
    if (typeof v.url !== "string") throw new Error("HTTP MCP server URL is required.");
    if (v.command !== undefined || v.args !== undefined || v.env !== undefined) throw new Error("HTTP MCP configuration cannot include stdio command, arguments, or environment.");
    result.url = safeHttpUrl(v.url);
    if (v.headers !== undefined && (!v.headers || typeof v.headers !== "object" || Array.isArray(v.headers))) throw new Error("MCP HTTP headers must be a map.");
    const headers = (v.headers ?? {}) as Record<string, unknown>;
    for (const [key, value] of Object.entries(headers)) if (!/^[A-Za-z0-9-]{1,64}$/.test(key) || typeof value !== "string" || !SECRET_REF_PATTERN.test(value)) throw new Error("MCP HTTP header values must be secret references; raw credentials are not accepted.");
    result.headers = headers as Record<string, string>;
  }
  return result;
}
/** Configuration-only registry. It never launches processes, connects to servers, or grants host permissions. */
export function createMcpServerRegistry(initial: readonly unknown[] = []) {
  if (!Array.isArray(initial) || initial.length > MAX_SERVERS) throw new Error("MCP server registry exceeds the 100 server limit.");
  const servers = new Map<string, WickedMcpServer>();
  for (const raw of initial) {
    const server = validate(raw);
    if (servers.has(server.id)) throw new Error("MCP server IDs must be unique.");
    servers.set(server.id, clone(server));
  }
  return {
    list(options: { includeDisabled?: boolean } = {}): WickedMcpServer[] {
      return [...servers.values()].filter(s => options.includeDisabled === true || s.enabled).sort((a,b) => a.name.localeCompare(b.name)).map(clone);
    },
    get(id: string): WickedMcpServer | undefined { const s = servers.get(id); return s ? clone(s) : undefined; },
    save(raw: unknown): WickedMcpServer {
      const server = validate(raw);
      if (!servers.has(server.id) && servers.size >= MAX_SERVERS) throw new Error("MCP server registry exceeds the 100 server limit.");
      servers.set(server.id, clone(server));
      return clone(server);
    },
    setEnabled(id: string, enabled: boolean): WickedMcpServer {
      if (typeof enabled !== "boolean") throw new Error("MCP enabled state must be boolean.");
      const current = servers.get(id);
      if (!current) throw new Error("MCP server does not exist.");
      const next = { ...current, enabled };
      servers.set(id, next);
      return clone(next);
    },
    remove(id: string): boolean { return servers.delete(id); },
    get size(): number { return servers.size; },
  };
}
