import { spawn, type ChildProcessWithoutNullStreams, type SpawnOptions } from "node:child_process";
import {
  createAcpLineDecoder,
  type AcpMessage,
  type AcpTransport,
} from "./acp-client";

export interface AcpLaunchSpec {
  command: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
}

/**
 * A separate, explicit approval snapshot is required at launch time. This
 * prevents agent-provided text or a catalog entry from silently choosing an
 * executable, arguments, working directory, or environment.
 */
export interface AcpLaunchApproval {
  command: string;
  args: readonly string[];
  cwd: string;
}

export interface AcpProcessHandle {
  transport: AcpTransport;
  process: ChildProcessWithoutNullStreams;
  terminate(): void;
}

function isAbsolutePath(path: string): boolean {
  return path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path);
}

function assertApproved(spec: AcpLaunchSpec, approval: AcpLaunchApproval): void {
  if (!spec.command.trim() || spec.command.includes("\0")) {
    throw new Error("ACP executable must be a non-empty command path.");
  }
  if (!isAbsolutePath(spec.cwd)) throw new Error("ACP working directory must be absolute.");
  if (approval.command !== spec.command || approval.cwd !== spec.cwd ||
      approval.args.length !== spec.args.length ||
      approval.args.some((arg, index) => arg !== spec.args[index])) {
    throw new Error("ACP launch details differ from the exact command, arguments, and directory approved by the user.");
  }
  if (spec.args.some((arg) => typeof arg !== "string" || arg.includes("\0"))) {
    throw new Error("ACP arguments must be valid strings.");
  }
  if (spec.env && Object.entries(spec.env).some(([key, value]) =>
    !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || typeof value !== "string" || value.includes("\0"))) {
    throw new Error("ACP environment contains an invalid variable.");
  }
}

/** Launches a local ACP companion with no shell and newline-delimited stdio. */
export function launchApprovedAcpAgent(
  spec: AcpLaunchSpec,
  approval: AcpLaunchApproval,
  spawnProcess: typeof spawn = spawn,
): AcpProcessHandle {
  assertApproved(spec, approval);
  const options: SpawnOptions = {
    cwd: spec.cwd,
    env: spec.env ? { ...process.env, ...spec.env } : process.env,
    shell: false,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  };
  const child = spawnProcess(spec.command, [...spec.args], options) as ChildProcessWithoutNullStreams;
  const messageListeners = new Set<(message: AcpMessage) => void>();
  const closeListeners = new Set<(reason?: Error) => void>();
  const decode = createAcpLineDecoder(
    (message) => messageListeners.forEach((listener) => listener(message)),
    () => closeListeners.forEach((listener) => listener(new Error("ACP agent emitted invalid JSON-RPC output."))),
  );

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => decode(chunk));
  // Drain diagnostics without echoing potentially sensitive agent output.
  child.stderr.on("data", () => undefined);
  child.on("error", (error) => closeListeners.forEach((listener) => listener(error)));
  child.on("close", (code, signal) => {
    const reason = code === 0
      ? undefined
      : new Error(`ACP agent exited (code=${String(code)}, signal=${String(signal)}).`);
    closeListeners.forEach((listener) => listener(reason));
  });

  const transport: AcpTransport = {
    send(message) {
      if (child.stdin.destroyed || !child.stdin.writable) throw new Error("ACP agent stdin is not writable.");
      child.stdin.write(JSON.stringify(message) + "\n");
    },
    onMessage(listener) {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },
    onClose(listener) {
      closeListeners.add(listener);
      return () => closeListeners.delete(listener);
    },
    close() {
      if (!child.stdin.destroyed) child.stdin.end();
    },
  };

  return {
    transport,
    process: child,
    terminate() {
      if (!child.killed && child.exitCode === null) child.kill("SIGTERM");
    },
  };
}
