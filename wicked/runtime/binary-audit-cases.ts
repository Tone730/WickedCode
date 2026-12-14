import type { BinaryAuditInput, BinaryAuditFinding } from "./binary-audit";

export interface BinaryAuditCase {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  plan: BinaryAuditInput;
  findings: BinaryAuditFinding[];
  notes: string[];
  report?: string;
  reviewStatus: "not-reviewed" | "in-review" | "reviewed";
}

export interface BinaryAuditCaseStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

const STORAGE_KEY = "wicked-binary-audit-cases";
const MAX_CASES = 50;
const MAX_FINDINGS = 100;
const MAX_NOTES = 100;
const MAX_NOTE_LENGTH = 2000;
const MAX_REPORT_LENGTH = 200000;
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function validateCase(value: unknown): BinaryAuditCase {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Binary audit case must be an object.");
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || !ID_PATTERN.test(item.id)) throw new Error("Binary audit case ID is invalid.");
  if (typeof item.name !== "string" || !item.name.trim() || item.name.length > 100) throw new Error("Case name must be 1–100 characters.");
  if (typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt) || item.createdAt < 0 ||
      typeof item.updatedAt !== "number" || !Number.isFinite(item.updatedAt) || item.updatedAt < item.createdAt) throw new Error("Case timestamps are invalid.");
  if (!item.plan || typeof item.plan !== "object" || Array.isArray(item.plan)) throw new Error("Case audit plan is invalid.");
  const plan = item.plan as BinaryAuditInput;
  if (typeof plan.fileName !== "string" || !plan.fileName.trim() || plan.fileName.length > 260 ||
      (plan.format !== undefined && (typeof plan.format !== "string" || plan.format.length > 80)) ||
      (plan.architecture !== undefined && (typeof plan.architecture !== "string" || plan.architecture.length > 80)) ||
      (plan.entryPoint !== undefined && (typeof plan.entryPoint !== "string" || plan.entryPoint.length > 80)) ||
      (plan.target !== undefined && !["application", "firmware", "library", "unknown"].includes(plan.target)) ||
      (plan.imports !== undefined && (!Array.isArray(plan.imports) || plan.imports.length > 200 || plan.imports.some((entry) => typeof entry !== "string" || entry.length > 256)))) throw new Error("Case audit plan is invalid.");
  if (!Array.isArray(item.findings) || item.findings.length > MAX_FINDINGS) throw new Error("Case findings must contain at most 100 entries.");
  const findingIds = new Set<string>();
  const findings = item.findings.map((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Case finding " + (index + 1) + " is invalid.");
    const f = entry as Record<string, unknown>;
    if (typeof f.id !== "string" || !f.id.trim() || f.id.length > 64 || findingIds.has(f.id) ||
      typeof f.title !== "string" || !f.title.trim() || f.title.length > 180 ||
      typeof f.description !== "string" || f.description.length > 4000 ||
      !["info", "low", "moderate", "high", "critical"].includes(String(f.severity)) ||
      !["low", "medium", "high"].includes(String(f.confidence)) ||
      !["needs-review", "confirmed", "false-positive"].includes(String(f.status)) ||
      !Array.isArray(f.evidence) || f.evidence.length < 1 || f.evidence.length > 20 ||
      f.evidence.some((e) => typeof e !== "string" || e.length > 500) ||
      (f.reviewRationale !== undefined && (typeof f.reviewRationale !== "string" || f.reviewRationale.length > 2000)) ||
      (f.address !== undefined && (typeof f.address !== "string" || f.address.length > 120)) ||
      (f.impact !== undefined && (typeof f.impact !== "string" || f.impact.length > 4000)) ||
      (f.recommendation !== undefined && (typeof f.recommendation !== "string" || f.recommendation.length > 4000))) throw new Error("Case finding " + (index + 1) + " is invalid.");
    findingIds.add(f.id as string);
    return { ...f, evidence: [...f.evidence] } as unknown as BinaryAuditFinding;
  });
  if (!Array.isArray(item.notes) || item.notes.length > MAX_NOTES || item.notes.some((note) => typeof note !== "string" || note.length > MAX_NOTE_LENGTH)) throw new Error("Case notes are invalid.");
  if (item.report !== undefined && (typeof item.report !== "string" || item.report.length > MAX_REPORT_LENGTH)) throw new Error("Case report is invalid.");
  if (item.reviewStatus !== undefined && !["not-reviewed", "in-review", "reviewed"].includes(String(item.reviewStatus))) throw new Error("Case review status is invalid.");
  return {
    id: item.id,
    name: item.name.trim(),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    plan: { ...plan, ...(plan.imports ? { imports: [...plan.imports] } : {}) },
    findings,
    notes: [...item.notes] as string[],
    ...(typeof item.report === "string" ? { report: item.report } : {}),
    reviewStatus: (item.reviewStatus ?? "not-reviewed") as BinaryAuditCase["reviewStatus"],
  };
}

function copyCase(item: BinaryAuditCase): BinaryAuditCase {
  return {
    ...item,
    plan: { ...item.plan, ...(item.plan.imports ? { imports: [...item.plan.imports] } : {}) },
    findings: item.findings.map((finding) => ({ ...finding, evidence: [...finding.evidence] })),
    notes: [...item.notes],
  };
}

export function createBinaryAuditCaseLibrary(storage: BinaryAuditCaseStorage) {
  async function read(): Promise<BinaryAuditCase[]> {
    const value = await storage.get(STORAGE_KEY);
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error("Stored Binary Audit case library is damaged; refusing to overwrite it.");
    const cases: BinaryAuditCase[] = [];
    const seen = new Set<string>();
    for (const entry of value) {
      if (cases.length >= MAX_CASES) break;
      try {
        const auditCase = validateCase(entry);
        if (seen.has(auditCase.id)) continue;
        seen.add(auditCase.id);
        cases.push(auditCase);
      } catch { /* preserve valid cases when one stored record is damaged */ }
    }
    return cases.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  return {
    async list(): Promise<BinaryAuditCase[]> {
      return (await read()).map(copyCase);
    },
    async get(id: string): Promise<BinaryAuditCase | undefined> {
      if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new Error("Binary audit case ID is invalid.");
      const item = (await read()).find((entry) => entry.id === id);
      return item ? copyCase(item) : undefined;
    },
    async save(input: { id?: string; name: string; plan: BinaryAuditInput; findings?: BinaryAuditFinding[]; notes?: string[]; report?: string; reviewStatus?: BinaryAuditCase["reviewStatus"]; now?: number }): Promise<BinaryAuditCase> {
      if (!input || typeof input.name !== "string" || !input.name.trim() || input.name.length > 100) throw new Error("Case name must be 1–100 characters.");
      const current = await read();
      const now = input.now ?? Date.now();
      if (!Number.isFinite(now) || now < 0) throw new Error("Case timestamp is invalid.");
      const existing = input.id ? current.find((item) => item.id === input.id) : undefined;
      if (input.id && !existing) throw new Error("Binary audit case was not found.");
      if (!existing && current.length >= MAX_CASES) throw new Error("Binary audit case library is full.");
      const id = existing?.id ?? "audit-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 10);
      const auditCase = validateCase({
        id, name: input.name, createdAt: existing?.createdAt ?? now, updatedAt: now,
        plan: input.plan, findings: input.findings ?? existing?.findings ?? [], notes: input.notes ?? existing?.notes ?? [], report: input.report ?? existing?.report, reviewStatus: input.reviewStatus ?? existing?.reviewStatus ?? "not-reviewed",
      });
      const next = [auditCase, ...current.filter((item) => item.id !== id)].slice(0, MAX_CASES);
      await storage.set(STORAGE_KEY, next);
      return copyCase(auditCase);
    },
    async exportCase(id: string): Promise<string> {
      if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new Error("Binary audit case ID is invalid.");
      const auditCase = (await read()).find((item) => item.id === id);
      if (!auditCase) throw new Error("Binary audit case was not found.");
      return JSON.stringify({ schemaVersion: 1, auditCase }, null, 2);
    },
    async importCase(source: string): Promise<BinaryAuditCase> {
      if (typeof source !== "string" || utf8ByteLength(source) < 2 || utf8ByteLength(source) > 2_000_000) throw new Error("Case import must be between 2 bytes and 2 MB.");
      let parsed: unknown;
      try { parsed = JSON.parse(source); } catch { throw new Error("Case import must be valid JSON."); }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || (parsed as Record<string, unknown>).schemaVersion !== 1) throw new Error("Unsupported Binary Audit case export.");
      const imported = validateCase((parsed as Record<string, unknown>).auditCase);
      const current = await read();
      if (current.length >= MAX_CASES) throw new Error("Binary audit case library is full.");
      const now = Date.now();
      const id = current.some((item) => item.id === imported.id) ? "audit-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 10) : imported.id;
      const auditCase = validateCase({ ...imported, id, createdAt: now, updatedAt: now, reviewStatus: imported.reviewStatus });
      await storage.set(STORAGE_KEY, [auditCase, ...current]);
      return copyCase(auditCase);
    },
    async exportArchive(ids?: string[]): Promise<string> {
      const current = await read();
      if (ids !== undefined && (!Array.isArray(ids) || ids.length > MAX_CASES || ids.some((id) => typeof id !== "string" || !ID_PATTERN.test(id)) || new Set(ids).size !== ids.length)) {
        throw new Error("Archive case IDs are invalid.");
      }
      const selected = ids === undefined ? current : current.filter((item) => ids.includes(item.id));
      if (ids !== undefined && selected.length !== new Set(ids).size) throw new Error("One or more archive cases were not found.");
      if (!selected.length) throw new Error("Select at least one saved Binary Audit case to export.");
      const source = JSON.stringify({ schemaVersion: 1, kind: "wicked-binary-audit-archive", auditCases: selected }, null, 2);
      if (utf8ByteLength(source) > 8_000_000) throw new Error("Binary Audit archive exceeds the 8 MB export limit.");
      return source;
    },
    async importArchive(source: string): Promise<BinaryAuditCase[]> {
      if (typeof source !== "string" || utf8ByteLength(source) < 2 || utf8ByteLength(source) > 8_000_000) throw new Error("Archive import must be between 2 bytes and 8 MB.");
      let parsed: unknown;
      try { parsed = JSON.parse(source); } catch { throw new Error("Archive import must be valid JSON."); }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Unsupported Binary Audit archive.");
      const archive = parsed as Record<string, unknown>;
      if (archive.schemaVersion !== 1 || archive.kind !== "wicked-binary-audit-archive" || !Array.isArray(archive.auditCases) || !archive.auditCases.length || archive.auditCases.length > MAX_CASES) {
        throw new Error("Unsupported Binary Audit archive.");
      }
      const imported = archive.auditCases.map(validateCase);
      const archiveIds = new Set<string>();
      for (const item of imported) {
        if (archiveIds.has(item.id)) throw new Error("Archive contains duplicate case IDs.");
        archiveIds.add(item.id);
      }
      const current = await read();
      if (current.length + imported.length > MAX_CASES) throw new Error("Import would exceed the 50-case library limit.");
      const usedIds = new Set(current.map((item) => item.id));
      const now = Date.now();
      const next = imported.map((item) => {
        let id = item.id;
        if (usedIds.has(id)) {
          do { id = "audit-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 10); } while (usedIds.has(id));
        }
        usedIds.add(id);
        return validateCase({ ...item, id, createdAt: now, updatedAt: now });
      });
      await storage.set(STORAGE_KEY, [...next, ...current]);
      return next.map(copyCase);
    },
    async remove(id: string): Promise<BinaryAuditCase[]> {
      if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new Error("Binary audit case ID is invalid.");
      const next = (await read()).filter((item) => item.id !== id);
      await storage.set(STORAGE_KEY, next);
      return next.map(copyCase);
    },
  };
}
