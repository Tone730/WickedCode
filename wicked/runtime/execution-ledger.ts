const MAX_EVENTS = 10_000;
const MAX_NAMESPACE = 160;
const MAX_TEXT = 1_000;
const ZERO_HASH = "0".repeat(64);

export type ExecutionLedgerOutcome = "started" | "succeeded" | "failed" | "denied" | "cancelled" | "recovered";

export interface ExecutionLedgerEventInput {
  sessionId: string;
  workspaceId: string;
  actor: string;
  action: string;
  outcome: ExecutionLedgerOutcome;
  summary: string;
}

export interface ExecutionLedgerEvent extends ExecutionLedgerEventInput {
  sequence: number;
  timestamp: number;
  previousHash: string;
  hash: string;
}

export interface ExecutionLedgerStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

interface LedgerDocument {
  version: 1;
  events: ExecutionLedgerEvent[];
}

export interface ExecutionLedgerOptions {
  storage: ExecutionLedgerStorage;
  namespace: string;
  now?: () => number;
}

const outcomes = new Set<ExecutionLedgerOutcome>([
  "started", "succeeded", "failed", "denied", "cancelled", "recovered",
]);

function boundedText(value: unknown, field: string, max = MAX_TEXT): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error(`Execution ledger ${field} is invalid.`);
  }
  return value.trim();
}

/** Redact common secret-shaped values before they enter durable audit storage. */
export function redactExecutionLedgerText(value: string): string {
  return value
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]")
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\bwhsec_[A-Za-z0-9_-]{16,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\bAIza[0-9A-Za-z_-]{30,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\bmfa\.[A-Za-z0-9_-]{50,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\bglpat-[A-Za-z0-9_-]{20,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\b(?:npm_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/g, "[REDACTED_TOKEN]")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_JWT]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(/\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|secret)\s*[:=]\s*[^\s,;&]+/gi, "$1=[REDACTED]")
    .replace(/([?&](?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|key|password|secret)=)[^&#\s]*/gi, "$1[REDACTED]")
    .replace(/https?:\/\/[^\s/@:]+:[^\s/@]+@/gi, "https://[REDACTED]@");
}

function parseDocument(value: unknown): LedgerDocument {
  if (value === undefined || value === null) return { version: 1, events: [] };
  if (!value || typeof value !== "object") throw new Error("Execution ledger document is invalid.");
  const document = value as Record<string, unknown>;
  if (document.version !== 1 || !Array.isArray(document.events) || document.events.length > MAX_EVENTS) {
    throw new Error("Execution ledger has an unsupported version or invalid event list.");
  }
  return { version: 1, events: document.events as ExecutionLedgerEvent[] };
}

function hashable(event: Omit<ExecutionLedgerEvent, "hash">): string {
  return JSON.stringify({
    sequence: event.sequence,
    timestamp: event.timestamp,
    sessionId: event.sessionId,
    workspaceId: event.workspaceId,
    actor: event.actor,
    action: event.action,
    outcome: event.outcome,
    summary: event.summary,
    previousHash: event.previousHash,
  });
}

async function sha256(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function calculateHash(event: Omit<ExecutionLedgerEvent, "hash">): Promise<string> {
  return sha256(hashable(event));
}

/** Verify sequence continuity, previous-hash links, and every event digest. */
export async function verifyExecutionLedger(events: readonly ExecutionLedgerEvent[]): Promise<boolean> {
  if (!Array.isArray(events) || events.length > MAX_EVENTS) return false;
  let previousHash = ZERO_HASH;
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (!event || typeof event !== "object" || event.sequence !== index + 1 ||
        !Number.isFinite(event.timestamp) || event.timestamp < 0 ||
        typeof event.sessionId !== "string" || !event.sessionId.trim() || event.sessionId.length > 256 ||
        typeof event.workspaceId !== "string" || !event.workspaceId.trim() || event.workspaceId.length > 256 ||
        typeof event.actor !== "string" || !event.actor.trim() || event.actor.length > 120 ||
        typeof event.action !== "string" || !event.action.trim() || event.action.length > 180 ||
        typeof event.summary !== "string" || !event.summary.trim() || event.summary.length > MAX_TEXT ||
        // A valid hash does not make unsafe legacy or externally-written data safe.
        [event.sessionId, event.workspaceId, event.actor, event.action, event.summary].some(
          (field) => redactExecutionLedgerText(field) !== field,
        ) ||
        !outcomes.has(event.outcome) || typeof event.previousHash !== "string" ||
        !/^[a-f0-9]{64}$/.test(event.previousHash) || event.previousHash !== previousHash) return false;
    const { hash, ...unsigned } = event;
    if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) return false;
    if (await calculateHash(unsigned) !== hash) return false;
    previousHash = hash;
  }
  return true;
}

/**
 * Storage-agnostic append-only audit ledger. The host owns encryption, access control,
 * retention, and atomic persistence. Events deliberately exclude prompts, raw tool
 * arguments, model output, command output, and credentials.
 */
export class WickedExecutionLedger {
  private readonly key: string;
  private readonly now: () => number;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly options: ExecutionLedgerOptions) {
    const namespace = boundedText(options.namespace, "namespace", MAX_NAMESPACE);
    this.key = "wicked.execution-ledger.v1." + namespace;
    this.now = options.now ?? Date.now;
  }

  private async readDocument(): Promise<LedgerDocument> {
    await this.queue;
    const document = parseDocument(await this.options.storage.get(this.key));
    if (!await verifyExecutionLedger(document.events)) {
      throw new Error("Execution ledger integrity check failed; refusing to append or return events.");
    }
    return document;
  }

  async append(input: ExecutionLedgerEventInput): Promise<ExecutionLedgerEvent> {
    const safeInput: ExecutionLedgerEventInput = {
      // Identifiers are normally opaque IDs, but redact defensively in case a host
      // accidentally supplies a credential-shaped value in either field.
      sessionId: redactExecutionLedgerText(boundedText(input?.sessionId, "session ID", 256)),
      workspaceId: redactExecutionLedgerText(boundedText(input?.workspaceId, "workspace ID", 256)),
      actor: redactExecutionLedgerText(boundedText(input?.actor, "actor", 120)),
      action: redactExecutionLedgerText(boundedText(input?.action, "action", 180)),
      outcome: input?.outcome,
      summary: redactExecutionLedgerText(boundedText(input?.summary, "summary")),
    };
    if (!outcomes.has(safeInput.outcome)) throw new Error("Execution ledger outcome is invalid.");

    let resolve!: (event: ExecutionLedgerEvent) => void;
    let reject!: (error: unknown) => void;
    const result = new Promise<ExecutionLedgerEvent>((yes, no) => { resolve = yes; reject = no; });
    const operation = async () => {
      try {
        const document = parseDocument(await this.options.storage.get(this.key));
        if (!await verifyExecutionLedger(document.events)) {
          throw new Error("Execution ledger integrity check failed; refusing to append.");
        }
        if (document.events.length >= MAX_EVENTS) throw new Error("Execution ledger event limit reached.");
        const timestamp = this.now();
        if (!Number.isFinite(timestamp) || timestamp < 0) throw new Error("Execution ledger clock is invalid.");
        const unsigned = {
          ...safeInput,
          sequence: document.events.length + 1,
          timestamp,
          previousHash: document.events.at(-1)?.hash ?? ZERO_HASH,
        };
        const event: ExecutionLedgerEvent = { ...unsigned, hash: await calculateHash(unsigned) };
        document.events.push(event);
        await this.options.storage.set(this.key, document);
        resolve(structuredClone(event));
      } catch (error) {
        reject(error);
      }
    };
    this.queue = this.queue.then(operation, operation);
    await result;
    return result;
  }

  async list(options: { sessionId?: string; workspaceId?: string; limit?: number } = {}): Promise<ExecutionLedgerEvent[]> {
    const document = await this.readDocument();
    const limit = options.limit ?? 500;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_EVENTS) {
      throw new RangeError("Execution ledger list limit must be between 1 and 10000.");
    }
    return document.events
      .filter((event) => (!options.sessionId || event.sessionId === options.sessionId) &&
        (!options.workspaceId || event.workspaceId === options.workspaceId))
      .slice(-limit)
      .map((event) => structuredClone(event));
  }

  async verify(): Promise<boolean> {
    try {
      // Match list() semantics: never inspect a stale snapshot while an append is queued.
      await this.queue;
      const document = parseDocument(await this.options.storage.get(this.key));
      return await verifyExecutionLedger(document.events);
    } catch {
      return false;
    }
  }
}
