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

  test("import results are detached from the stored archive case", async () => {
    const sourceLibrary = createBinaryAuditCaseLibrary(memory());
    const source = await sourceLibrary.save({ name: "Imported snapshot", plan, findings: [{ ...finding, evidence: ["source evidence"] }], notes: ["source note"], now: 5 });
    const library = createBinaryAuditCaseLibrary(memory());
    const imported = await library.importCase(await sourceLibrary.exportCase(source.id));
    imported.findings[0].evidence.push("injected evidence");
    imported.notes.push("injected note");
    const stored = await library.get(imported.id);
    expect(stored?.findings[0].evidence).toEqual(["source evidence"]);
    expect(stored?.notes).toEqual(["source note"]);
  });

  test("returned cases are detached snapshots and cannot mutate stored data", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    const saved = await library.save({ name: "Snapshot", plan: { ...plan, imports: ["kernel32.dll"] }, findings: [{ ...finding, evidence: ["original evidence"] }], notes: ["original note"], now: 10 });
    saved.name = "mutated";
    saved.plan.imports?.push("injected.dll");
    saved.findings[0].evidence.push("injected evidence");
    saved.notes.push("injected note");
    const stored = await library.get(saved.id);
    expect(stored?.name).toBe("Snapshot");
    expect(stored?.plan.imports).toEqual(["kernel32.dll"]);
    expect(stored?.findings[0].evidence).toEqual(["original evidence"]);
    expect(stored?.notes).toEqual(["original note"]);
  });

  test("saving detaches nested evidence from caller-owned input", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    const evidence = ["original caller evidence"];
    await library.save({ name: "Input isolation", plan, findings: [{ ...finding, evidence }] });
    evidence[0] = "mutated by caller";
    evidence.push("extra caller evidence");
    const stored = (await library.list())[0];
    expect(stored.findings[0].evidence).toEqual(["original caller evidence"]);
  });

  test("list and get return independent nested snapshots", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    const saved = await library.save({ name: "Read isolation", plan: { ...plan, imports: ["user32.dll"] }, findings: [{ ...finding, evidence: ["original"] }], notes: ["original"], now: 3 });
    const listed = await library.list();
    listed[0].plan.imports?.push("changed.dll");
    listed[0].findings[0].evidence[0] = "changed";
    listed[0].notes[0] = "changed";
    const fetched = await library.get(saved.id);
    expect(fetched?.plan.imports).toEqual(["user32.dll"]);
    expect(fetched?.findings[0].evidence).toEqual(["original"]);
    expect(fetched?.notes).toEqual(["original"]);
    fetched!.findings[0].evidence.push("another change");
    expect((await library.get(saved.id))?.findings[0].evidence).toEqual(["original"]);
  });

  test("preserves valid cases when one stored record is malformed", async () => {
    const storage = memory();
    const library = createBinaryAuditCaseLibrary(storage);
    const saved = await library.save({ name: "Valid", plan, now: 1 });
    await storage.set("wicked-binary-audit-cases", [{ id: "../bad" }, saved]);
    expect((await library.list()).map((item) => item.id)).toEqual([saved.id]);
  });

  test("refuses to overwrite a non-array damaged library value", async () => {
    const storage = memory();
    const library = createBinaryAuditCaseLibrary(storage);
    const damaged = { corrupted: true, recoveryHint: "preserve-me" };
    await storage.set("wicked-binary-audit-cases", damaged);
    await expect(library.list()).rejects.toThrow("refusing to overwrite");
    await expect(library.save({ name: "Do not replace", plan })).rejects.toThrow("refusing to overwrite");
    expect(await storage.get("wicked-binary-audit-cases")).toEqual(damaged);
  });

  test("recovers valid saved cases after a run of damaged stored entries", async () => {
    const storage = memory();
    const library = createBinaryAuditCaseLibrary(storage);
    const saved = await library.save({ name: "Recoverable", plan, now: 1 });
    await storage.set("wicked-binary-audit-cases", [...Array.from({ length: 50 }, () => ({ id: "../damaged" })), saved]);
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
    await expect(library.importCase("😀".repeat(500_001))).rejects.toThrow("2 MB");
  });

  test("exports and imports a filtered multi-case archive with collision-safe IDs", async () => {
    const store = memory();
    const library = createBinaryAuditCaseLibrary(store);
    const first = await library.save({ name: "First", plan, findings: [finding], notes: ["one"], now: 10 });
    const second = await library.save({ name: "Second", plan, report: "two", now: 20 });
    const archive = await library.exportArchive([first.id, second.id]);
    const parsed = JSON.parse(archive);
    expect(parsed.kind).toBe("wicked-binary-audit-archive");
    expect(parsed.auditCases).toHaveLength(2);
    const imported = await library.importArchive(archive);
    expect(imported).toHaveLength(2);
    expect(imported[0].id).not.toBe(first.id);
    expect(imported.find((item) => item.name === "First")?.notes).toEqual(["one"]);
    expect(imported.find((item) => item.name === "Second")?.report).toBe("two");
    expect((await library.list())).toHaveLength(4);
  });

  test("archive import and removal return detached case snapshots", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    const source = createBinaryAuditCaseLibrary(memory());
    const original = await source.save({ name: "Archive isolation", plan, findings: [{ ...finding, evidence: ["original"] }], notes: ["original"], now: 1 });
    const retained = await library.save({ name: "Retained", plan, notes: ["retained"], now: 2 });
    const imported = await library.importArchive(await source.exportArchive([original.id]));
    imported[0].notes.push("mutated archive result");
    imported[0].findings[0].evidence.push("mutated evidence");
    expect((await library.get(imported[0].id))?.notes).toEqual(["original"]);
    expect((await library.get(imported[0].id))?.findings[0].evidence).toEqual(["original"]);
    const removed = await library.remove(imported[0].id);
    expect(removed.map((item) => item.id)).toEqual([retained.id]);
    removed[0].notes.push("mutated removal result");
    expect((await library.get(retained.id))?.notes).toEqual(["retained"]);
  });

  test("rejects invalid archives atomically and enforces archive limits", async () => {
    const library = createBinaryAuditCaseLibrary(memory());
    await expect(library.exportArchive([])).rejects.toThrow("Select at least one");
    const selected = await library.save({ name: "Selected", plan, now: 5 });
    await expect(library.exportArchive([selected.id, selected.id])).rejects.toThrow("Archive case IDs are invalid");
    await expect(library.importArchive("{bad")).rejects.toThrow("valid JSON");
    await expect(library.importArchive(JSON.stringify({ schemaVersion: 1, kind: "wrong", auditCases: [] }))).rejects.toThrow("Unsupported");
    await expect(library.importArchive("x".repeat(8_000_001))).rejects.toThrow("8 MB");
    await expect(library.importArchive("😀".repeat(2_000_001))).rejects.toThrow("8 MB");
    const duplicate = await library.save({ name: "Existing", plan, now: 10 });
    const payload = JSON.stringify({ schemaVersion: 1, kind: "wicked-binary-audit-archive", auditCases: [
      { ...duplicate, id: "same" }, { ...duplicate, id: "same" },
    ] });
    await expect(library.importArchive(payload)).rejects.toThrow("duplicate case IDs");
    expect((await library.list()).map((item) => item.id)).toContain(duplicate.id);
    expect((await library.list()).map((item) => item.id)).toContain(selected.id);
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
