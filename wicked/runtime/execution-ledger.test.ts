import { describe, expect, test } from "bun:test";
import {
  WickedExecutionLedger,
  redactExecutionLedgerText,
  type ExecutionLedgerStorage,
} from "./execution-ledger";

class MemoryStorage implements ExecutionLedgerStorage {
  values = new Map<string, unknown>();
  async get(key: string) { return this.values.get(key); }
  async set(key: string, value: unknown) { this.values.set(key, structuredClone(value)); }
}

function setup() {
  const storage = new MemoryStorage();
  let now = 100;
  const ledger = new WickedExecutionLedger({ storage, namespace: "workspace-a", now: () => now++ });
  return { ledger, storage };
}

const event = {
  sessionId: "session-1",
  workspaceId: "workspace-a",
  actor: "agent:coder",
  action: "file.write",
  outcome: "succeeded" as const,
  summary: "Created src/index.ts after approval.",
};

describe("WickedExecutionLedger", () => {
  test("appends a hash-linked sequence and verifies it", async () => {
    const { ledger } = setup();
    const first = await ledger.append(event);
    const second = await ledger.append({ ...event, action: "tests.run", outcome: "succeeded" });
    expect(first.sequence).toBe(1);
    expect(second.sequence).toBe(2);
    expect(second.previousHash).toBe(first.hash);
    expect(await ledger.verify()).toBe(true);
  });

  test("serializes concurrent appends without losing sequence numbers", async () => {
    const { ledger } = setup();
    const results = await Promise.all([
      ledger.append({ ...event, action: "one" }),
      ledger.append({ ...event, action: "two" }),
      ledger.append({ ...event, action: "three" }),
    ]);
    expect(results.map((item) => item.sequence)).toEqual([1, 2, 3]);
    expect(await ledger.verify()).toBe(true);
  });

  test("filters by session and workspace and returns defensive copies", async () => {
    const { ledger } = setup();
    await ledger.append(event);
    await ledger.append({ ...event, sessionId: "session-2", workspaceId: "workspace-b" });
    const rows = await ledger.list({ workspaceId: "workspace-a" });
    expect(rows).toHaveLength(1);
    rows[0]!.summary = "changed";
    expect((await ledger.list())[0]!.summary).toContain("Created src/index.ts");
  });

  test("redacts common credentials before persistence", async () => {
    const { ledger, storage } = setup();
    await ledger.append({ ...event, summary: "api_key=secret-value Bearer abcdefghijklmnop" });
    const rows = await ledger.list();
    expect(rows[0]!.summary).toContain("[REDACTED]");
    expect(rows[0]!.summary).not.toContain("secret-value");
    expect(rows[0]!.summary).not.toContain("abcdefghijklmnop");
    expect(storage.values.size).toBe(1);
    expect(redactExecutionLedgerText("ghp_abcdefghijklmnopqrstuvwxyz1234")).toBe("[REDACTED_TOKEN]");
  });

  test("redacts credential-shaped session and workspace identifiers before persistence", async () => {
    const { ledger, storage } = setup();
    await ledger.append({
      ...event,
      sessionId: "ghp_abcdefghijklmnopqrstuvwxyz1234",
      workspaceId: "workspace-ak=not-a-secret",
    });
    const rows = await ledger.list();
    expect(rows[0]!.sessionId).toBe("[REDACTED_TOKEN]");
    expect(rows[0]!.sessionId).not.toContain("ghp_");
    expect(rows[0]!.workspaceId).not.toContain("not-a-secret");
    const stored = [...storage.values.values()][0] as { events: Array<Record<string, unknown>> };
    expect(JSON.stringify(stored)).not.toContain("ghp_");
    expect(JSON.stringify(stored)).not.toContain("not-a-secret");
  });

  test("redacts common provider tokens, JWTs, private keys, and URL query secrets", () => {
    const text = [
      "glpat-abcdefghijklmnopqrstuvwxyz",
      "xoxb-1234567890-abcdefghijkl",
      "npm_abcdefghijklmnopqrstuvwxyz123456",
      "AKIA1234567890ABCDEF",
      "eyJabcdefghijk.eyJabcdefghijk.signaturepart123",
      "https://service.example/run?access_token=topsecret&mode=read",
      "-----BEGIN PRIVATE KEY-----\\nprivate-material\\n-----END PRIVATE KEY-----",
    ].join(" | ");
    const redacted = redactExecutionLedgerText(text);
    for (const secret of ["glpat-", "xoxb-", "npm_", "AKIA", "eyJabcdefghijk", "topsecret", "private-material"]) {
      expect(redacted).not.toContain(secret);
    }
    expect(redacted).toContain("[REDACTED_JWT]");
    expect(redacted).toContain("mode=read");
  });

  test("refuses tampered or corrupt history", async () => {
    const { ledger, storage } = setup();
    await ledger.append(event);
    const key = "wicked.execution-ledger.v1.workspace-a";
    const stored = storage.values.get(key) as { version: number; events: Array<Record<string, unknown>> };
    stored.events[0]!.summary = "tampered";
    storage.values.set(key, stored);
    expect(await ledger.verify()).toBe(false);
    await expect(ledger.list()).rejects.toThrow("integrity check failed");
    await expect(ledger.append(event)).rejects.toThrow("integrity check failed");
  });

  test("rejects invalid events and invalid list bounds", async () => {
    const { ledger } = setup();
    await expect(ledger.append({ ...event, outcome: "unknown" as never })).rejects.toThrow("outcome is invalid");
    await expect(ledger.list({ limit: 0 })).rejects.toThrow("list limit");
  });

  test("rejects structurally malformed stored events during verification", async () => {
    const { ledger, storage } = setup();
    await ledger.append(event);
    const key = "wicked.execution-ledger.v1.workspace-a";
    const stored = storage.values.get(key) as { version: number; events: Array<Record<string, unknown>> };
    stored.events[0]!.workspaceId = "";
    storage.values.set(key, stored);
    expect(await ledger.verify()).toBe(false);
    await expect(ledger.list()).rejects.toThrow("integrity check failed");
  });

  test("returns false rather than throwing for an invalid ledger document", async () => {
    const { ledger, storage } = setup();
    storage.values.set("wicked.execution-ledger.v1.workspace-a", { version: 99, events: [] });
    expect(await ledger.verify()).toBe(false);
    await expect(ledger.list()).rejects.toThrow("unsupported version");
  });
});
