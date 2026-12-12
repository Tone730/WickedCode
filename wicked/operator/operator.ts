import { evaluateCommand, type CommandDecision, type CommandRequest } from "./command-policy";

export interface CommandOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface OperatorHost {
  /** Host implementation must spawn executable + argv without a shell and enforce a timeout. */
  run(request: CommandRequest & { timeoutMs: number; maxOutputBytes: number }): Promise<CommandOutput>;
  /** Host approval must be an explicit user interaction, never inferred from model intent. */
  approve(request: CommandRequest, decision: CommandDecision): Promise<boolean>;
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

  return {
    async execute(request: CommandRequest, options: { approvalGranted?: boolean } = {}): Promise<OperatorResult> {
      const decision = evaluateCommand(request);
      if (!decision.allowed || decision.approval === "blocked") return { decision, status: "denied" };
      if (decision.approval === "per-command") {
        const approved = options.approvalGranted === true || await host.approve(request, decision);
        if (!approved) return { decision, status: "approval-required" };
      }
      try {
        const output = await host.run({ ...request, timeoutMs, maxOutputBytes });
        return { decision, output, status: "completed" };
      } catch (error) {
        return { decision, status: "failed" };
      }
    },
  };
}
