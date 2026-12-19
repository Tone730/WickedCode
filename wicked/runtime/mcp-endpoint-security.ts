/**
 * Safe preflight for remote MCP endpoints.
 * URL checks are only the first layer. The connector host MUST resolve DNS
 * immediately before connecting, reject private/reserved answers, pin the
 * validated address, and repeat validation after redirects.
 */
export interface McpEndpointValidation {
  ok: boolean;
  url?: string;
  hostname?: string;
  error?: string;
}
function ipv4Octets(host: string): number[] | undefined {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return undefined;
  const parts = host.split(".").map(Number);
  if (parts.some((part) => part < 0 || part > 255)) return undefined;
  return parts;
}
function isBlockedIpv4(host: string): boolean {
  const octets = ipv4Octets(host);
  if (!octets) return false;
  const [a, b, c] = octets;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) || a === 255;
}
function isLoopback(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}
function isBlockedIpLiteral(host: string): boolean {
  if (host.startsWith("[") && host.endsWith("]")) return host.toLowerCase() !== "[::1]";
  return isBlockedIpv4(host);
}
function isReservedHostname(host: string): boolean {
  return host === "metadata.google.internal" || host.endsWith(".localhost") ||
    host.endsWith(".local") || host.endsWith(".internal") ||
    host.endsWith(".test") || host.endsWith(".invalid") || host.endsWith(".example");
}
/** Validate an MCP Streamable HTTP/SSE endpoint before network access. */
export function validateRemoteMcpEndpoint(
  input: unknown,
  options: { allowLoopbackHttp?: boolean } = {},
): McpEndpointValidation {
  if (typeof input !== "string" || input.length > 2048 || !input.trim()) {
    return { ok: false, error: "MCP endpoint must be a non-empty URL no longer than 2048 characters." };
  }
  let parsed: URL;
  try { parsed = new URL(input); }
  catch { return { ok: false, error: "MCP endpoint must be an absolute URL." }; }
  if (parsed.username || parsed.password) return { ok: false, error: "Credentials must not be embedded in an MCP endpoint URL." };
  if (parsed.hash) return { ok: false, error: "MCP endpoint URLs must not contain fragments." };
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Remote MCP endpoints must use HTTPS." };
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  const loopback = isLoopback(hostname);
  if (parsed.protocol === "http:" && !(loopback && options.allowLoopbackHttp === true)) {
    return { ok: false, error: "HTTP is permitted only for explicitly enabled loopback development endpoints." };
  }
  if (isBlockedIpLiteral(hostname) && !loopback) {
    return { ok: false, error: "Private, reserved, and non-loopback IP literals are blocked for remote MCP endpoints." };
  }
  if (isReservedHostname(hostname) && !loopback) {
    return { ok: false, error: "Local, reserved, and metadata hostnames are blocked for remote MCP endpoints." };
  }
  if (!hostname) return { ok: false, error: "MCP endpoint hostname is required." };
  return { ok: true, url: parsed.toString(), hostname };
}
/**
 * Validate every DNS answer immediately before connecting. The host supplies
 * classification from a vetted IP library. Any non-public answer rejects host.
 */
export function validateMcpResolvedAddresses(
  addresses: readonly { address: string; isPublic: boolean }[],
): { ok: boolean; error?: string } {
  if (!Array.isArray(addresses) || addresses.length === 0) {
    return { ok: false, error: "MCP endpoint DNS resolution returned no addresses." };
  }
  if (addresses.some((entry) => !entry || typeof entry.address !== "string" || entry.isPublic !== true)) {
    return { ok: false, error: "MCP endpoint resolved to a private, reserved, or unclassified address." };
  }
  return { ok: true };
}
