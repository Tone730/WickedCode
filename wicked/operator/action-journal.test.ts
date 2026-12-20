import { describe, expect, test } from "bun:test";
import { createOperatorJournal, type OperatorJournalEvent } from "./action-journal";

function event(overrides: Partial<OperatorJournalEvent> = {}): OperatorJournalEvent {
  return {
    id: "event-1",
    timestamp: "2026-12-19T12:00:00.000Z",
    kind: "desktop",
    status: "completed",
    title: "Clicked save",
    ...overrides,
  };
}

describe("bounded redacted Operator action journal", () => {
  test("records safe event metadata and returns newest first", () => {
    const journal = createOperatorJournal();
    journal.append(event());
    journal.append(event({ id: "event-2", title: "Build finished", kind: "command" }));
    expect(journal.list().map((item) => item.id)).toEqual(["event-2", "event-1"]);
  });

  test("redacts secret-like paths and inline credential values", () => {
    const journal = createOperatorJournal();
    const saved = journal.append(event({
      workspace: "C:/work/project/.env.production",
      target: "C:/Users/me/.ssh/id_ed25519",
      summary: "Request api_key=supersecret and Bearer topsecret",
    }));
    const serialized = JSON.stringify(saved);
    expect(serialized).not.toContain(".env.production");
    expect(serialized).not.toContain("id_ed25519");
    expect(serialized).not.toContain(".ssh");
    expect(serialized).not.toContain("supersecret");
    expect(serialized).not.toContain("topsecret");
    expect(serialized).toContain("[REDACTED]");
  });

  test("redacts common provider tokens, private keys, and credential-bearing URLs", () => {
    const journal = createOperatorJournal();
    const secrets = [
      "ghp_" + "abcdefghijklmnopqrstuvwxyz1234",
      "glpat-" + "abcdefghijklmnopqrstuvwxyz123456",
      "xoxb-" + "1234567890-1234567890",
      "npm_" + "abcdefghijklmnopqrstuvwxyz123456",
      "sk_live_" + "abcdefghijklmnop123456",
      "rk_test_" + "abcdefghijklmnop123456",
      "whsec_" + "abcdefghijklmnop123456",
      "SG." + "abcdefghijklmnop123456" + "." + "abcdefghijklmnop123456",
      "AIza" + "1234567890abcdefghijklmnopqrstuv",
      "AKIA" + "ABCDEFGHIJKLMNOP",
    ];
    const saved = journal.append(event({
      summary: secrets.join(" ") + " https://user:password@example.invalid/path?access_token=query-secret&mode=read",
    }));
    const serialized = JSON.stringify(saved);
    for (const secret of secrets) expect(serialized).not.toContain(secret);
    expect(serialized).not.toContain("user:password");
    expect(serialized).not.toContain("query-secret");
    expect(serialized).toContain("[REDACTED]");
    const keyEvent = journal.append(event({
      id: "private-key-event",
      summary: "-----BEGIN PRIVATE KEY-----\\nprivate-material\\n-----END PRIVATE KEY-----",
    }));
    expect(JSON.stringify(keyEvent)).not.toContain("private-material");
    expect(keyEvent.summary).toContain("[REDACTED_PRIVATE_KEY]");
  });

  test("redacts secret paths when the secret name is the first path segment", () => {
    const journal = createOperatorJournal();
    const saved = journal.append(event({ target: ".env.production" }));
    expect(saved.target).toBe("[REDACTED]");
  });

  test("bounds event count and returned list size", () => {
    const journal = createOperatorJournal({ maxEvents: 10 });
    for (let i = 0; i < 15; i++) journal.append(event({ id: "e-" + i, title: "event " + i }));
    expect(journal.size).toBe(10);
    expect(journal.list({ limit: 3 })).toHaveLength(3);
    expect(journal.list({ limit: 3 })[0].id).toBe("e-14");
  });

  test("filters by event kind and status", () => {
    const journal = createOperatorJournal();
    journal.append(event({ id: "a", kind: "file", status: "denied" }));
    journal.append(event({ id: "b", kind: "command", status: "completed" }));
    expect(journal.list({ kind: "file" })).toHaveLength(1);
    expect(journal.list({ status: "denied" })).toHaveLength(1);
  });

  test("rejects invalid timestamps, event kinds, and durations", () => {
    const journal = createOperatorJournal();
    expect(() => journal.append(event({ timestamp: "not-a-date" }))).toThrow();
    expect(() => journal.append(event({ kind: "other" as never }))).toThrow();
    expect(() => journal.append(event({ durationMs: -1 }))).toThrow();
  });

  test("limits text and artifact references without accepting payload bytes", () => {
    const journal = createOperatorJournal({ maxTextLength: 80, maxArtifactIds: 2 });
    const saved = journal.append(event({
      title: "x".repeat(200),
      artifactIds: ["good-1", "good-2", "good-3", "../unsafe", "bad id"],
    }));
    expect(saved.title).toHaveLength(80);
    expect(saved.artifactIds).toEqual(["good-1", "good-2"]);
    expect("screenshotBytes" in saved).toBe(false);
  });

  test("replaces duplicate IDs and supports clearing", () => {
    const journal = createOperatorJournal();
    journal.append(event());
    journal.append(event({ title: "updated" }));
    expect(journal.size).toBe(1);
    expect(journal.list()[0].title).toBe("updated");
    journal.clear();
    expect(journal.size).toBe(0);
  });
});
