/**
 * Minimal ACP v2 client for local companion agents.
 *
 * Transport is injected so protocol behavior can be tested independently from
 * process launch. The stdio adapter must launch only a user-approved command,
 * with shell:false, and must keep stdout reserved for newline-delimited JSON-RPC.
 */
export type JsonRpcId = string | number;
export type AcpMessage = Record<string, unknown>;

export interface AcpTransport {
  send(message: AcpMessage): void;
  onMessage(listener: (message: AcpMessage) => void): () => void;
  onClose(listener: (reason?: Error) => void): () => void;
  close(): void;
}

export interface AcpAgentInfo {
  name: string;
  title?: string;
  version: string;
}

export interface AcpAgentCapabilities {
  session?: {
    list?: Record<string, never>;
    resume?: Record<string, never>;
    prompt?: { image?: Record<string, never>; audio?: Record<string, never>; embeddedContext?: Record<string, never> };
    mcp?: { stdio?: Record<string, never>; http?: Record<string, never> };
  };
  [key: string]: unknown;
}

export interface AcpInitializeResult {
  protocolVersion: number;
  capabilities?: AcpAgentCapabilities;
  info?: AcpAgentInfo;
  authMethods?: unknown[];
}

export interface AcpSessionResult {
  sessionId: string;
  [key: string]: unknown;
}

export interface AcpPromptResult {
  stopReason?: string;
  [key: string]: unknown;
}

export interface AcpClientOptions {
  requestTimeoutMs?: number;
  onNotification?: (method: string, params: unknown) => void;
}

interface PendingRequest {
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** ACP v2 uses JSON-RPC 2.0 over ordered, newline-delimited stdio messages. */
export class AcpAgentClient {
  private nextId = 1;
  private readonly pending = new Map<JsonRpcId, PendingRequest>();
  private readonly offMessage: () => void;
  private readonly offClose: () => void;
  private initialized = false;
  private closed = false;
  private negotiated?: AcpInitializeResult;
  private activeSessionId?: string;
  private readonly timeoutMs: number;

  constructor(private readonly transport: AcpTransport, private readonly options: AcpClientOptions = {}) {
    this.timeoutMs = Math.max(250, Math.min(options.requestTimeoutMs ?? 30_000, 180_000));
    this.offMessage = transport.onMessage((message) => this.receive(message));
    this.offClose = transport.onClose((reason) => this.failAll(reason ?? new Error("ACP agent process closed.")));
  }

  get capabilities(): AcpAgentCapabilities | undefined {
    return this.negotiated?.capabilities;
  }

  get sessionId(): string | undefined {
    return this.activeSessionId;
  }

  async initialize(clientVersion = "0.1.0"): Promise<AcpInitializeResult> {
    if (this.closed) throw new Error("ACP connection is closed.");
    if (this.initialized) return this.negotiated!;
    const result = await this.request<AcpInitializeResult>("initialize", {
      protocolVersion: 2,
      capabilities: { auth: { terminal: {} } },
      info: { name: "wicked-code", title: "Wicked Code", version: clientVersion },
    });
    if (!isRecord(result) || typeof result.protocolVersion !== "number") {
      throw new Error("ACP agent returned an invalid initialize response.");
    }
    if (result.protocolVersion !== 2) {
      throw new Error("ACP protocol version mismatch: Wicked Code supports version 2.");
    }
    this.negotiated = result;
    this.initialized = true;
    return result;
  }

  async newSession(cwd: string): Promise<AcpSessionResult> {
    this.assertInitialized();
    if (!cwd || !cwd.startsWith("/") && !/^[A-Za-z]:\\\\/.test(cwd)) {
      throw new Error("ACP session working directory must be an absolute path.");
    }
    if (!this.negotiated?.capabilities?.session) throw new Error("ACP agent did not advertise session support.");
    const result = await this.request<AcpSessionResult>("session/new", { cwd, mcpServers: [] });
    if (!isRecord(result) || typeof result.sessionId !== "string" || !result.sessionId) {
      throw new Error("ACP agent returned an invalid session/new response.");
    }
    this.activeSessionId = result.sessionId;
    return result;
  }

  async prompt(text: string): Promise<AcpPromptResult> {
    this.assertInitialized();
    if (!this.activeSessionId) throw new Error("Create an ACP session before sending a prompt.");
    if (typeof text !== "string" || !text.trim()) throw new Error("ACP prompt must not be empty.");
    return this.request<AcpPromptResult>("session/prompt", {
      sessionId: this.activeSessionId,
      prompt: [{ type: "text", text }],
    });
  }

  async cancel(): Promise<void> {
    this.assertInitialized();
    if (!this.activeSessionId) return;
    // ACP v2 defines session/cancel as a notification, not a request.
    this.transport.send({ jsonrpc: "2.0", method: "session/cancel", params: { sessionId: this.activeSessionId } });
  }

  async closeSession(): Promise<void> {
    this.assertInitialized();
    if (!this.activeSessionId) return;
    const sessionId = this.activeSessionId;
    await this.request("session/close", { sessionId });
    if (this.activeSessionId === sessionId) this.activeSessionId = undefined;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.offMessage();
    this.offClose();
    this.failAll(new Error("ACP connection closed by client."));
    this.transport.close();
  }

  private assertInitialized(): void {
    if (this.closed) throw new Error("ACP connection is closed.");
    if (!this.initialized) throw new Error("ACP initialize must complete before session requests.");
  }

  private request<T = unknown>(method: string, params: Record<string, unknown>): Promise<T> {
    if (this.closed) return Promise.reject(new Error("ACP connection is closed."));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`ACP request timed out: ${method}`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      try {
        this.transport.send({ jsonrpc: "2.0", id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error("ACP transport send failed."));
      }
    });
  }

  private receive(message: AcpMessage): void {
    if (message.jsonrpc !== "2.0") return;
    if (typeof message.method === "string") {
      this.options.onNotification?.(message.method, message.params);
      return;
    }
    const id = message.id;
    if (typeof id !== "string" && typeof id !== "number") return;
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    if (isRecord(message.error)) {
      pending.reject(new Error(typeof message.error.message === "string" ? message.error.message : "ACP request failed."));
    } else {
      pending.resolve(message.result);
    }
  }

  private failAll(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
  }
}

/** Helper for stdio adapters: parse one ACP JSON-RPC object per stdout line. */
export function createAcpLineDecoder(onMessage: (message: AcpMessage) => void, onInvalidLine?: (line: string) => void) {
  let buffer = "";
  return (chunk: string) => {
    buffer += chunk;
    if (buffer.length > 4 * 1024 * 1024) {
      buffer = "";
      onInvalidLine?.("ACP stdout buffer exceeded 4 MiB.");
      return;
    }
    for (;;) {
      const newline = buffer.indexOf("\n");
      if (newline < 0) break;
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      try {
        const parsed: unknown = JSON.parse(line);
        if (isRecord(parsed)) onMessage(parsed);
        else onInvalidLine?.(line);
      } catch {
        onInvalidLine?.(line);
      }
    }
  };
}
