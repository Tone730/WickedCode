import { evaluateBrowserAction, type BrowserActionRequest, type BrowserAutomationPolicy } from "./browser-automation-policy";

export interface BrowserActionConfirmation {
  id: string;
  action: BrowserActionRequest["action"];
  sessionId: string;
  canonicalUrl: string;
  expiresAt: number;
}

interface PendingConfirmation extends BrowserActionConfirmation {}

const MAX_PENDING = 128;
const MAX_TTL_MS = 120_000;
const HIGH_IMPACT = new Set<BrowserActionRequest["action"]>([
  "submit-form", "download", "upload", "purchase", "account-change",
]);

function canonicalize(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return undefined;
    return parsed.href;
  } catch {
    return undefined;
  }
}

/**
 * Short-lived, single-use confirmation tickets for consequential browser actions.
 * The host must call issue() only after a visible, direct user confirmation.
 * Keep this ledger in the privileged host process, never in renderer-controlled storage.
 */
export class BrowserConfirmationLedger {
  private readonly pending = new Map<string, PendingConfirmation>();

  constructor(
    private readonly createId: () => string,
    private readonly ttlMs = 60_000,
  ) {
    if (!Number.isFinite(ttlMs) || ttlMs < 1 || ttlMs > MAX_TTL_MS) {
      throw new Error("Browser confirmation lifetime must be between 1 ms and 120 seconds.");
    }
  }

  issue(
    policy: BrowserAutomationPolicy,
    request: BrowserActionRequest,
    sessionId: string,
    nowMs = Date.now(),
  ): BrowserActionConfirmation | undefined {
    const expiresAt = nowMs + this.ttlMs;
    if (!Number.isFinite(nowMs) || !Number.isFinite(expiresAt) || expiresAt <= nowMs) return undefined;
    if (typeof sessionId !== "string" || !sessionId.trim() || sessionId.length > 256) return undefined;
    if (!policy || !Array.isArray(policy.allowedDomains) || !request || typeof request !== "object") return undefined;
    if (typeof request.action !== "string" || !HIGH_IMPACT.has(request.action) || request.confirmed === true) return undefined;
    this.pruneExpired(nowMs);
    const url = canonicalize(request.url);
    if (!url) return undefined;
    const evaluation = evaluateBrowserAction(policy, { ...request, url, confirmed: false });
    if (evaluation.decision !== "confirm" || !evaluation.requiresFreshConfirmation) return undefined;

    const id = this.createId();
    if (typeof id !== "string" || !id || id.length > 128 || this.pending.has(id)) return undefined;
    while (this.pending.size >= MAX_PENDING) {
      const oldest = this.pending.keys().next().value;
      if (oldest === undefined) break;
      this.pending.delete(oldest);
    }
    const ticket = { id, action: request.action, sessionId, canonicalUrl: url, expiresAt };
    this.pending.set(id, ticket);
    return { ...ticket };
  }

  consume(
    ticket: BrowserActionConfirmation,
    request: BrowserActionRequest,
    sessionId: string,
    nowMs = Date.now(),
  ): BrowserActionRequest | undefined {
    if (!ticket || typeof ticket !== "object" || typeof ticket.id !== "string" || !ticket.id || ticket.id.length > 128) return undefined;
    if (!Number.isFinite(nowMs) || typeof sessionId !== "string" || !sessionId.trim() || sessionId.length > 256) return undefined;
    if (!request || typeof request !== "object") return undefined;
    const stored = this.pending.get(ticket.id);
    // Burn the ticket on every attempted use, including mismatches and expired tickets.
    this.pending.delete(ticket.id);
    if (!stored || stored.expiresAt <= nowMs) return undefined;
    if (
      ticket.action !== stored.action ||
      ticket.sessionId !== stored.sessionId ||
      sessionId !== stored.sessionId ||
      ticket.canonicalUrl !== stored.canonicalUrl ||
      ticket.expiresAt !== stored.expiresAt ||
      request.action !== stored.action ||
      canonicalize(request.url) !== stored.canonicalUrl ||
      request.confirmed === true
    ) return undefined;
    return { ...request, url: stored.canonicalUrl, confirmed: true };
  }

  private pruneExpired(nowMs: number): void {
    for (const [id, ticket] of this.pending) {
      if (ticket.expiresAt <= nowMs) this.pending.delete(id);
    }
  }

  clear(): void {
    this.pending.clear();
  }

  get size(): number {
    return this.pending.size;
  }
}
