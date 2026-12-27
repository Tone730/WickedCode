export type BrowserActionKind =
  | "observe" | "navigate" | "click" | "type" | "submit-form"
  | "download" | "upload" | "purchase" | "account-change" | "credential-entry";

export type BrowserDecision = "allow" | "confirm" | "deny";
export interface BrowserDomainRule { hostname: string; includeSubdomains?: boolean }
export interface BrowserAutomationPolicy {
  enabled: boolean;
  allowedDomains: readonly BrowserDomainRule[];
  allowHttpLoopbackForLocalTesting?: boolean;
  allowDownloads?: boolean;
  allowUploads?: boolean;
  allowPurchases?: boolean;
  allowAccountChanges?: boolean;
}
export interface BrowserActionRequest {
  url: string;
  action: BrowserActionKind;
  /** Must be true only after a visible, user-initiated confirmation for this exact action. */
  confirmed?: boolean;
}
export interface BrowserActionEvaluation {
  decision: BrowserDecision;
  reason: string;
  hostname?: string;
  requiresFreshConfirmation: boolean;
}

const HOST_LABEL = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".test", ".invalid"];
const HIGH_IMPACT = new Set<BrowserActionKind>(["submit-form", "download", "upload", "purchase", "account-change"]);

function isPrivateIpv4(host: string): boolean {
  if (!IPV4.test(host)) return false;
  const parts = host.split(".").map(Number);
  if (parts.some((part) => part > 255)) return true;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}
function normalizedHost(value: string): string | undefined {
  const host = value.toLowerCase().replace(/\.$/, "");
  if (!host || !HOST_LABEL.test(host) || host.includes("..")) return undefined;
  if (IPV4.test(host) || host.includes(":")) return undefined;
  if (BLOCKED_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix))) return undefined;
  if (isPrivateIpv4(host)) return undefined;
  return host;
}
function matchesRule(host: string, rule: BrowserDomainRule): boolean {
  const allowed = normalizedHost(rule.hostname);
  if (!allowed) return false;
  return host === allowed || (rule.includeSubdomains === true && host.endsWith("." + allowed));
}

export function evaluateBrowserAction(
  policy: BrowserAutomationPolicy,
  request: BrowserActionRequest,
): BrowserActionEvaluation {
  const deny = (reason: string, hostname?: string): BrowserActionEvaluation => ({
    decision: "deny", reason, hostname, requiresFreshConfirmation: false,
  });
  if (!policy || policy.enabled !== true) return deny("Browser automation is disabled by policy.");
  if (!request || typeof request.url !== "string" || request.url.length > 4096) return deny("A valid bounded URL is required.");
  let url: URL;
  try { url = new URL(request.url); } catch { return deny("The target URL is invalid."); }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && policy.allowHttpLoopbackForLocalTesting === true && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    return deny("Only HTTPS targets are allowed, except explicitly enabled loopback development.");
  }
  if (url.username || url.password) return deny("URLs containing embedded credentials are blocked.");
  const hostname = normalizedHost(url.hostname);
  const loopback = policy.allowHttpLoopbackForLocalTesting === true && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!hostname && !loopback) return deny("Local, private, IP-literal, and invalid hosts are blocked.");
  if (request.action === "credential-entry") return deny("Credential entry is reserved for direct user-controlled browser input.");
  if (!["observe", "navigate", "click", "type", "submit-form", "download", "upload", "purchase", "account-change"].includes(request.action)) {
    return deny("Unknown browser action.");
  }
  if (!loopback && !policy.allowedDomains.some((rule) => matchesRule(hostname!, rule))) {
    return deny("The target domain is not on the approved browser allowlist.", hostname);
  }
  if (request.action === "download" && policy.allowDownloads !== true) return deny("Downloads are disabled by browser policy.", hostname);
  if (request.action === "upload" && policy.allowUploads !== true) return deny("Uploads are disabled by browser policy.", hostname);
  if (request.action === "purchase" && policy.allowPurchases !== true) return deny("Purchases are disabled by browser policy.", hostname);
  if (request.action === "account-change" && policy.allowAccountChanges !== true) return deny("Account changes are disabled by browser policy.", hostname);
  if (HIGH_IMPACT.has(request.action)) {
    if (request.confirmed !== true) return { decision: "confirm", reason: "This action needs a fresh, visible confirmation for the exact target and action.", hostname, requiresFreshConfirmation: true };
    return { decision: "allow", reason: "The action is permitted by policy and has explicit user confirmation.", hostname, requiresFreshConfirmation: false };
  }
  return { decision: "allow", reason: "Read or low-impact browser action is allowed on this approved domain.", hostname, requiresFreshConfirmation: false };
}

/** Re-evaluate each redirect; never carry approval from the previous origin. */
export function evaluateBrowserRedirect(policy: BrowserAutomationPolicy, fromUrl: string, toUrl: string): BrowserActionEvaluation {
  let from: URL;
  try { from = new URL(fromUrl); } catch { return { decision: "deny", reason: "Original URL is invalid.", requiresFreshConfirmation: false }; }
  let to: URL;
  try { to = new URL(toUrl); } catch { return { decision: "deny", reason: "Redirect URL is invalid.", requiresFreshConfirmation: false }; }
  const evaluation = evaluateBrowserAction(policy, { url: to.toString(), action: "navigate" });
  if (evaluation.decision !== "allow") return evaluation;
  if (from.origin !== to.origin) return { decision: "confirm", reason: "Cross-origin redirect requires fresh user confirmation.", hostname: evaluation.hostname, requiresFreshConfirmation: true };
  return evaluation;
}
