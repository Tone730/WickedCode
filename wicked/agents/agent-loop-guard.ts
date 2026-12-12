/**
 * Bounded agent-loop guard inspired by Ollie Code's loop detector.
 * Tracks tool-call fingerprints rather than retaining full arguments or outputs.
 */

export interface AgentToolAttempt {
  toolName: string;
  arguments: unknown;
  outcome?: "success" | "error";
  errorCode?: string;
}

export type AgentLoopDecision =
  | { action: "continue"; totalCalls: number; repeatedCount: number }
  | { action: "warn"; reason: "repeated-call" | "repeated-error"; totalCalls: number; repeatedCount: number }
  | { action: "stop"; reason: "call-budget" | "repeated-call" | "repeated-error"; totalCalls: number; repeatedCount: number };

export interface AgentLoopGuardOptions {
  maxCalls?: number;
  repeatThreshold?: number;
  historySize?: number;
}

function stableValue(value: unknown, depth = 0): string {
  if (depth > 8) return '"[depth-limit]"';
  if (value === null || typeof value !== "object") {
    if (typeof value === "string") return JSON.stringify(value.slice(0, 2_000));
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    return '"[unsupported]"';
  }
  if (Array.isArray(value)) return "[" + value.slice(0, 64).map((item) => stableValue(item, depth + 1)).join(",") + "]";
  const record = value as Record<string, unknown>;
  return "{" + Object.keys(record).sort().slice(0, 64)
    .map((key) => JSON.stringify(key.slice(0, 128)) + ":" + stableValue(record[key], depth + 1)).join(",") + "}";
}

function fingerprint(attempt: AgentToolAttempt): string {
  const tool = typeof attempt.toolName === "string" ? attempt.toolName.trim().slice(0, 128) : "";
  if (!tool) throw new Error("Tool name is required for loop detection.");
  return tool + ":" + stableValue(attempt.arguments);
}

export class AgentLoopGuard {
  private readonly maxCalls: number;
  private readonly repeatThreshold: number;
  private readonly historySize: number;
  private readonly attempts: Array<{ fingerprint: string; outcome?: string; errorCode?: string }> = [];
  private totalCalls = 0;

  constructor(options: AgentLoopGuardOptions = {}) {
    this.maxCalls = options.maxCalls ?? 40;
    this.repeatThreshold = options.repeatThreshold ?? 3;
    this.historySize = options.historySize ?? 32;
    if (!Number.isSafeInteger(this.maxCalls) || this.maxCalls < 1 || this.maxCalls > 500 ||
        !Number.isSafeInteger(this.repeatThreshold) || this.repeatThreshold < 2 || this.repeatThreshold > 20 ||
        !Number.isSafeInteger(this.historySize) || this.historySize < this.repeatThreshold || this.historySize > 256) {
      throw new Error("Agent loop guard limits are outside supported bounds.");
    }
  }

  record(attempt: AgentToolAttempt): AgentLoopDecision {
    const key = fingerprint(attempt);
    this.totalCalls += 1;
    const prior = this.attempts.filter((item) => item.fingerprint === key);
    const repeatedCount = prior.length + 1;
    const errorCode = attempt.outcome === "error"
      ? (typeof attempt.errorCode === "string" && attempt.errorCode.trim()
          ? attempt.errorCode.trim().slice(0, 128)
          : "unspecified")
      : undefined;
    const repeatedErrorCount = errorCode
      ? this.attempts.filter((item) => item.fingerprint === key && item.outcome === "error" && item.errorCode === errorCode).length + 1
      : 0;
    this.attempts.push({ fingerprint: key, outcome: attempt.outcome, errorCode });
    if (this.attempts.length > this.historySize) this.attempts.shift();

    if (this.totalCalls > this.maxCalls) {
      return { action: "stop", reason: "call-budget", totalCalls: this.totalCalls, repeatedCount };
    }
    if (repeatedErrorCount >= this.repeatThreshold) {
      return { action: "stop", reason: "repeated-error", totalCalls: this.totalCalls, repeatedCount: repeatedErrorCount };
    }
    if (repeatedCount >= this.repeatThreshold) {
      return {
        action: repeatedCount === this.repeatThreshold ? "warn" : "stop",
        reason: "repeated-call",
        totalCalls: this.totalCalls,
        repeatedCount,
      };
    }
    return { action: "continue", totalCalls: this.totalCalls, repeatedCount };
  }

  reset(): void {
    this.attempts.length = 0;
    this.totalCalls = 0;
  }

  getCallsUsed(): number {
    return this.totalCalls;
  }
}
