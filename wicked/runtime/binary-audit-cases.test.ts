import { describe, expect, test } from "bun:test";
import { createBinaryAuditCaseLibrary, type BinaryAuditCaseStorage } from "./binary-audit-cases";
import type { BinaryAuditFinding } from "./binary-audit";

function memory(): BinaryAuditCaseStorage {
  const data = new Map<string, unknown>();
  return { get: async (key) => data.get(key), set: async (key, value) => { data.set(key, value); } };
}
const plan = { fileName: "sample.exe", target: "application" as const };
const finding: BinaryAuditFinding = {
  id: "F-1", title: "Review import", severity: "low", confidence: "low", status: "needs-review",
  description: "Unconfirmed lead", evidence: ["capa: rule sample"], reviewRationale: "Needs disassembly and caller review.",
};

describe("binary audit case library", () => {
  test("creates, lists, retrieves, updates, and removes cases", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    const created = await library.save({ name: "Initial review", plan, findings: [finding], notes: ["Initial analyst note"], report: "Initial report", reviewStatus: "in-review", now: 100 });
    expect(created.id).toMatch(/^audit-/);
    expect((await library.get(created.id))?.findings).toHaveLength(1);
    const updated = await library.save({ id: created.id, name: "Reviewed sample", plan, findings: [], now: 200 });
    expect(updated.createdAt).toBe(100);
    expect(updated.updatedAt).toBe(200);
    expect(updated.notes).toEqual(["Initial analyst note"]);
    expect(updated.report).toBe("Initial report");
    expect(updated.reviewStatus).toBe("in-review");
    expect((await library.list())[0].name).toBe("Reviewed sample");
    expect(await library.remove(created.id)).toEqual([]);
  });

  test("preserves valid cases when one stored record is malformed", async () => {
    const storage = memory();
    const library = createBinaryAuditCaseLibrary(storage);
    const saved = await library.save({ name: "Valid", plan, now: 1 });
    await storage.set("wicked-binary-audit-cases", [{ id: "../bad" }, saved]);
    expect((await library.list()).map((item) => item.id)).toEqual([saved.id]);
  });

  test("enforces finding, note, and case limits", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    await expect(library.save({ name: "Invalid", plan, findings: Array.from({ length: 101 }, (_, i) => ({ ...finding, id: String(i) })) })).rejects.toThrow("at most 100");
    await expect(library.save({ name: "Invalid", plan, notes: ["x".repeat(2001)] })).rejects.toThrow("Case notes are invalid");
  });

  test("round-trips analyst notes and report through versioned JSON", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    const saved = await library.save({ name: "Transfer me", plan, findings: [finding], notes: ["Manual review"], report: "Audit report", reviewStatus: "reviewed", now: 10 });
    const exported = await library.exportCase(saved.id);
    expect(JSON.parse(exported).schemaVersion).toBe(1);
    const imported = await library.importCase(exported);
    expect(imported.id).not.toBe(saved.id);
    expect(imported.notes).toEqual(["Manual review"]);
    expect(imported.report).toBe("Audit report");
    expect(imported.reviewStatus).toBe("reviewed");
    expect(imported.findings[0].id).toBe("F-1");
    expect(imported.findings[0].reviewRationale).toBe("Needs disassembly and caller review.");
  });

  test("rejects malformed, unsupported, and oversized case exports", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    await expect(library.importCase("{bad")).rejects.toThrow("valid JSON");
    await expect(library.importCase(JSON.stringify({ schemaVersion: 99, auditCase: {} }))).rejects.toThrow("Unsupported");
    await expect(library.importCase("x".repeat(2_000_001))).rejects.toThrow("2 MB");
  });

  test("rejects duplicate finding IDs to keep review edits unambiguous", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    await expect(library.save({ name: "Duplicate findings", plan, findings: [finding, { ...finding, title: "Second finding" }] })).rejects.toThrow("Case finding");
  });

  test("rejects an oversized finding review rationale", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    await expect(library.save({
      name: "Invalid rationale", plan,
      findings: [{ ...finding, reviewRationale: "x".repeat(2001) }],
    })).rejects.toThrow("Case finding");
  });

  test("rejects invalid case review status", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    await expect(library.save({ name: "Invalid status", plan, reviewStatus: "approved" as never })).rejects.toThrow("review status");
  });

  test("rejects updates to missing cases and unsafe identifiers", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    await expect(library.save({ id: "../escape", name: "Bad", plan })).rejects.toThrow("not found");
    await expect(library.remove("../escape")).rejects.toThrow("ID is invalid");
  });
});
