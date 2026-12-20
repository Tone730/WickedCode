export type OperatorEventKind = "command" | "desktop" | "file" | "workflow" | "approval" | "system";
export type OperatorEventStatus = "started" | "completed" | "denied" | "failed" | "cancelled" | "approval-required";

export interface OperatorJournalEvent {
  id: string;
  timestamp: string;
  kind: OperatorEventKind;
  status: OperatorEventStatus;
  title: string;
  summary?: string;
  workspace?: string;
  tool?: string;
  target?: string;
  durationMs?: number;
  risk?: "read" | "write" | "build" | "network" | "destructive" | "sensitive" | "privileged";
  approval?: "not-required" | "approved" | "denied" | "pending";
  /** References are opaque host-owned IDs; never embed screenshot bytes or file contents. */
  artifactIds?: string[];
}

export interface OperatorJournalLimits {
  maxEvents?: number;
  maxTextLength?: number;
  maxArtifactIds?: number;
}

const SECRET_SEGMENT = /^(?:\.env(?:\..*)?|\.ssh|.*(?:secret|credential|password|token|private.?key|id_rsa|id_ed25519).*|.*\.(?:pem|key|p12|pfx))$/i;
const SECRET_VALUE = /\b(?:Bearer\s+|(?:api[_-]?key|token|password|secret|authorization)=)[^\s&]+/gi;
const DEFAULT_MAX_EVENTS = 1_000;
const DEFAULT_MAX_TEXT = 500;

function safeText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const redacted = value
    .replace(/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]")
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
    .replace(/https?:\/\/[^\s/@:]+:[^\s/@]+@/gi, "https://[REDACTED]@")
    .replace(/([?&](?:access_token|refresh_token|client_secret|api_key|apikey|token|password|secret)=)[^&#\s]*/gi, "$1[REDACTED]")
    .replace(SECRET_VALUE, "[REDACTED]")
    .replace(/\S+/g, (token) => {
      // Treat filesystem paths as tokens; never split ordinary prose or URL schemes.
      if (/^https?:\/\//i.test(token)) return token;
      if (!/[\\/]/.test(token) && !SECRET_SEGMENT.test(token.replace(/\[REDACTED(?:_[A-Z_]+)?\]/g, ""))) return token;
      return token.split(/([\\/])/).map((segment) =>
        segment && segment !== "/" && segment !== "\\\\" &&
        SECRET_SEGMENT.test(segment.replace(/\[REDACTED(?:_[A-Z_]+)?\]/g, ""))
          ? "[REDACTED]"
          : segment,
      ).join("");
    })
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .trim();
  return redacted ? redacted.slice(0, maxLength) : undefined;
}

function validTimestamp(value: string): boolean {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/**
 * Bounded, redacted in-memory journal. A desktop host should persist these sanitized
 * events in its own app-data store. Raw screenshots, command output, file contents,
 * environment variables, and credentials are intentionally not accepted here.
 */
export function createOperatorJournal(limits: OperatorJournalLimits = {}) {
  const maxEvents = Math.max(10, Math.min(limits.maxEvents ?? DEFAULT_MAX_EVENTS, 10_000));
  const maxTextLength = Math.max(80, Math.min(limits.maxTextLength ?? DEFAULT_MAX_TEXT, 2_000));
  const maxArtifactIds = Math.max(0, Math.min(limits.maxArtifactIds ?? 20, 100));
  const events: OperatorJournalEvent[] = [];

  const sanitize = (event: OperatorJournalEvent): OperatorJournalEvent => {
    if (!event.id || event.id.length > 128) throw new Error("Journal event ID is required and must be at most 128 characters.");
    if (!validTimestamp(event.timestamp)) throw new Error("Journal timestamp must be a valid ISO-compatible date.");
    if (!["command", "desktop", "file", "workflow", "approval", "system"].includes(event.kind)) throw new Error("Unknown journal event kind.");
    if (!["started", "completed", "denied", "failed", "cancelled", "approval-required"].includes(event.status)) throw new Error("Unknown journal event status.");
    if (event.durationMs !== undefined && (!Number.isSafeInteger(event.durationMs) || event.durationMs < 0 || event.durationMs > 24 * 60 * 60 * 1_000)) {
      throw new Error("Journal duration must be between zero and 24 hours.");
    }
    return {
      id: event.id,
      timestamp: new Date(event.timestamp).toISOString(),
      kind: event.kind,
      status: event.status,
      title: safeText(event.title, maxTextLength) ?? "Untitled action",
      ...(safeText(event.summary, maxTextLength) ? { summary: safeText(event.summary, maxTextLength) } : {}),
      ...(safeText(event.workspace, maxTextLength) ? { workspace: safeText(event.workspace, maxTextLength) } : {}),
      ...(safeText(event.tool, 128) ? { tool: safeText(event.tool, 128) } : {}),
      ...(safeText(event.target, maxTextLength) ? { target: safeText(event.target, maxTextLength) } : {}),
      ...(event.durationMs !== undefined ? { durationMs: event.durationMs } : {}),
      ...(event.risk ? { risk: event.risk } : {}),
      ...(event.approval ? { approval: event.approval } : {}),
      ...(event.artifactIds ? { artifactIds: event.artifactIds.filter((id) => typeof id === "string" && /^[a-zA-Z0-9._:-]{1,128}$/.test(id)).slice(0, maxArtifactIds) } : {}),
    };
  };

  return {
    append(event: OperatorJournalEvent): OperatorJournalEvent {
      const clean = sanitize(event);
      const existing = events.findIndex((item) => item.id === clean.id);
      if (existing >= 0) events.splice(existing, 1);
      events.push(clean);
      if (events.length > maxEvents) events.splice(0, events.length - maxEvents);
      return structuredClone(clean);
    },
    list(options: { limit?: number; kind?: OperatorEventKind; status?: OperatorEventStatus } = {}): OperatorJournalEvent[] {
      const limit = Math.max(1, Math.min(options.limit ?? 100, maxEvents));
      return events
        .filter((event) => (!options.kind || event.kind === options.kind) && (!options.status || event.status === options.status))
        .slice(-limit)
        .reverse()
        .map((event) => structuredClone(event));
    },
    clear(): void {
      events.length = 0;
    },
    get size(): number {
      return events.length;
    },
  };
}
