import { evaluateCommand, type CommandDecision, type CommandRequest } from "./command-policy";

export interface CommandOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export type OperatorAuditStatus = "denied" | "approval-required" | "completed" | "failed";

export interface OperatorAuditEvent {
  timestamp: string;
  executable: string;
  args: string[];
  cwd: string;
  purpose: string;
  risk: CommandDecision["risk"];
  status: OperatorAuditStatus;
  reason: string;
}

export interface OperatorHost {
  /** Host implementation must spawn executable + argv without a shell and enforce a timeout. */
  run(request: CommandRequest & { timeoutMs: number; maxOutputBytes: number }): Promise<CommandOutput>;
  /** Host approval must be an explicit user interaction, never inferred from model intent. */
  approve(request: CommandRequest, decision: CommandDecision): Promise<boolean>;
  /** Optional durable audit sink. Events intentionally exclude command output and environment variables. */
  audit?(event: OperatorAuditEvent): Promise<void> | void;
}

const SECRET_FLAG = /^(--?(?:token|password|secret|api[-_]key|authorization|cookie))$/i;

function redactArguments(args: string[]): string[] {
  const redacted: string[] = [];
  let redactNext = false;
  for (const arg of args) {
    if (redactNext) {
      redacted.push("[REDACTED]");
      redactNext = false;
      continue;
    }
    const equals = arg.match(/^(--?(?:token|password|secret|api[-_]key|authorization|cookie))=(.*)$/i);
    if (equals) {
      redacted.push(equals[1] + "=[REDACTED]");
      continue;
    }
    redacted.push(arg);
    redactNext = SECRET_FLAG.test(arg);
  }
  return redacted;
}

export interface OperatorLimits {
  timeoutMs?: number;
  maxOutputBytes?: number;
}

export interface OperatorResult {
  decision: CommandDecision;
  output?: CommandOutput;
  status: "completed" | "denied" | "approval-required" | "failed";
}

export function createWickedOperator(host: OperatorHost, limits: OperatorLimits = {}) {
  const timeoutMs = Math.max(1_000, Math.min(limits.timeoutMs ?? 120_000, 15 * 60_000));
  const maxOutputBytes = Math.max(4_096, Math.min(limits.maxOutputBytes ?? 256 * 1024, 2 * 1024 * 1024));

  const record = async (request: CommandRequest, decision: CommandDecision, status: OperatorAuditStatus) => {
    if (!host.audit) return;
    try {
      await host.audit({
        timestamp: new Date().toISOString(),
        executable: request.executable,
        args: redactArguments(request.args),
        cwd: request.cwd,
        purpose: request.purpose.slice(0, 500),
        risk: decision.risk,
        status,
        reason: decision.reason,
      });
    } catch {
      // Audit storage must not turn an otherwise safe, approved operation into an execution failure.
    }
  };

  return {
    async execute(request: CommandRequest, options: { approvalGranted?: boolean } = {}): Promise<OperatorResult> {
      const decision = evaluateCommand(request);
      if (!decision.allowed || decision.approval === "blocked") {
        await record(request, decision, "denied");
        return { decision, status: "denied" };
      }
      if (decision.approval === "per-command") {
        const approved = options.approvalGranted === true || await host.approve(request, decision);
        if (!approved) {
          await record(request, decision, "approval-required");
          return { decision, status: "approval-required" };
        }
      }
      try {
        const output = await host.run({ ...request, timeoutMs, maxOutputBytes });
        await record(request, decision, "completed");
        return { decision, output, status: "completed" };
      } catch (error) {
        await record(request, decision, "failed");
        return { decision, status: "failed" };
      }
    },
  };
}
