import { describe, expect, test } from "bun:test";
import {
  AcpAgentClient,
  createAcpLineDecoder,
  type AcpMessage,
  type AcpTransport,
} from "./acp-client";

class FakeTransport implements AcpTransport {
  sent: AcpMessage[] = [];
  private messageListeners = new Set<(message: AcpMessage) => void>();
  private closeListeners = new Set<(reason?: Error) => void>();
  send(message: AcpMessage) { this.sent.push(message); }
  onMessage(listener: (message: AcpMessage) => void) {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }
  onClose(listener: (reason?: Error) => void) {
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }
  close() { for (const listener of this.closeListeners) listener(); }
  respond(index: number, result: unknown) {
    const request = this.sent[index];
    for (const listener of this.messageListeners) {
      listener({ jsonrpc: "2.0", id: request.id, result } as AcpMessage);
    }
  }
  notify(method: string, params: unknown) {
    for (const listener of this.messageListeners) listener({ jsonrpc: "2.0", method, params });
  }
}

describe("ACP v2 client", () => {
  test("negotiates protocol before creating a session and prompting", async () => {
    const transport = new FakeTransport();
    const client = new AcpAgentClient(transport);
    const initialized = client.initialize();
    expect(transport.sent[0]).toMatchObject({
      jsonrpc: "2.0",
      method: "initialize",
      params: { protocolVersion: 2, info: { name: "wicked-code" } },
    });
    transport.respond(0, {
      protocolVersion: 2,
      capabilities: { session: { prompt: { image: {} } } },
      info: { name: "goose", version: "1.16.0" },
    });
    await expect(initialized).resolves.toMatchObject({ protocolVersion: 2 });
    expect(client.capabilities?.session?.prompt?.image).toEqual({});

    const session = client.newSession("/workspace/project");
    expect(transport.sent[1]).toMatchObject({
      method: "session/new",
      params: { cwd: "/workspace/project", mcpServers: [] },
    });
    transport.respond(1, { sessionId: "session-123" });
    await expect(session).resolves.toMatchObject({ sessionId: "session-123" });

    const prompt = client.prompt("Review this change.");
    expect(transport.sent[2]).toMatchObject({
      method: "session/prompt",
      params: {
        sessionId: "session-123",
        prompt: [{ type: "text", text: "Review this change." }],
      },
    });
    transport.respond(2, { stopReason: "end_turn" });
    await expect(prompt).resolves.toMatchObject({ stopReason: "end_turn" });
    client.close();
  });

  test("rejects session operations before initialize and rejects protocol mismatch", async () => {
    const transport = new FakeTransport();
    const client = new AcpAgentClient(transport);
    await expect(client.newSession("/workspace")).rejects.toThrow("initialize");
    const initialized = client.initialize();
    transport.respond(0, { protocolVersion: 1 });
    await expect(initialized).rejects.toThrow("version mismatch");
    client.close();
  });

  test("validates absolute workspace and non-empty prompts", async () => {
    const transport = new FakeTransport();
    const client = new AcpAgentClient(transport);
    const initialized = client.initialize();
    transport.respond(0, { protocolVersion: 2, capabilities: { session: {} } });
    await initialized;
    await expect(client.newSession("relative/path")).rejects.toThrow("absolute");
    await expect(client.prompt("hello")).rejects.toThrow("session");
    const session = client.newSession("/workspace");
    transport.respond(1, { sessionId: "s1" });
    await session;
    await expect(client.prompt("  ")).rejects.toThrow("empty");
    client.close();
  });

  test("sends session cancellation as a JSON-RPC notification", async () => {
    const transport = new FakeTransport();
    const client = new AcpAgentClient(transport);
    const initialized = client.initialize();
    transport.respond(0, { protocolVersion: 2, capabilities: { session: {} } });
    await initialized;
    const session = client.newSession("/workspace");
    transport.respond(1, { sessionId: "cancel-me" });
    await session;
    await client.cancel();
    expect(transport.sent[2]).toEqual({
      jsonrpc: "2.0",
      method: "session/cancel",
      params: { sessionId: "cancel-me" },
    });
    client.close();
  });

  test("routes session updates to the notification callback", async () => {
    const transport = new FakeTransport();
    const updates: Array<{ method: string; params: unknown }> = [];
    const client = new AcpAgentClient(transport, {
      onNotification: (method, params) => updates.push({ method, params }),
    });
    transport.notify("session/update", { sessionId: "s1", update: { sessionUpdate: "agent_message_chunk" } });
    expect(updates).toEqual([{
      method: "session/update",
      params: { sessionId: "s1", update: { sessionUpdate: "agent_message_chunk" } },
    }]);
    client.close();
  });

  test("decodes newline-delimited JSON across arbitrary chunk boundaries", () => {
    const messages: AcpMessage[] = [];
    const invalid: string[] = [];
    const decode = createAcpLineDecoder((message) => messages.push(message), (line) => invalid.push(line));
    decode('{"jsonrpc":"2.0","id":1,');
    decode('"result":{"ok":true}}\nnot-json\n{"jsonrpc":"2.0","method":"session/update"}\n');
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({ id: 1, result: { ok: true } });
    expect(messages[1]).toMatchObject({ method: "session/update" });
    expect(invalid).toEqual(["not-json"]);
  });
});
