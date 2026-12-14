import { describe, expect, test } from "bun:test";
import type { BinaryAuditCase } from "./binary-audit-cases";
import { countBinaryAuditCasesByDisposition, queryBinaryAuditCases } from "./binary-audit-case-query";

function makeCase(overrides: Partial<BinaryAuditCase> & Pick<BinaryAuditCase, "id" | "name" | "updatedAt">): BinaryAuditCase {
  return {
    id: overrides.id, name: overrides.name, updatedAt: overrides.updatedAt,
    createdAt: 1, plan: { fileName: overrides.id + ".exe" }, findings: [], notes: [],
    reviewStatus: "not-reviewed", ...overrides,
  };
}

const needsReview = { id: "F1", title: "Import review", severity: "low" as const, confidence: "medium" as const, status: "needs-review" as const, description: "Inspect import table", evidence: ["scanner output"] };
const confirmed = { ...needsReview, id: "F2", title: "Confirmed issue", status: "confirmed" as const };
const falsePositive = { ...needsReview, id: "F3", title: "Benign match", status: "false-positive" as const };

describe("Binary Audit case query", () => {
  const cases = [
    makeCase({ id: "c3", name: "Zulu", updatedAt: 30, findings: [needsReview, confirmed, falsePositive], reviewStatus: "reviewed" }),
    makeCase({ id: "c2", name: "Alpha", updatedAt: 20, findings: [confirmed], reviewStatus: "in-review" }),
    makeCase({ id: "c1", name: "Alpha", updatedAt: 20, findings: [needsReview], reviewStatus: "not-reviewed" }),
    makeCase({ id: "c0", name: "Empty", updatedAt: 10 }),
  ];

  test("searches case metadata, finding descriptions, evidence, impact, addresses, and analyst rationale", () => {
    const target = makeCase({ id: "search", name: "Archive", updatedAt: 1, findings: [{ ...needsReview, address: "0x401000", reviewRationale: "Check imported symbol", impact: "Privilege escalation", recommendation: "Review entry point", evidence: ["suspicious import ordinal"] }] });
    expect(queryBinaryAuditCases([target], { search: "  0X401000 " })).toHaveLength(1);
    expect(queryBinaryAuditCases([target], { search: "imported symbol" })).toHaveLength(1);\n    expect(queryBinaryAuditCases([target], { search: "inspect import table" })).toHaveLength(1);\n    expect(queryBinaryAuditCases([target], { search: "suspicious import ordinal" })).toHaveLength(1);\n    expect(queryBinaryAuditCases([target], { search: "privilege escalation" })).toHaveLength(1);\n    expect(queryBinaryAuditCases([target], { search: "review entry point" })).toHaveLength(1);
    expect(queryBinaryAuditCases([target], { search: "missing" })).toHaveLength(0);
  });

  test("combines case status, finding disposition, and search filters", () => {
    expect(queryBinaryAuditCases(cases, { reviewStatus: "reviewed", findingStatus: "confirmed" }).map((item) => item.id)).toEqual(["c3"]);
    expect(queryBinaryAuditCases(cases, { findingStatus: "false-positive" })).toEqual([cases[0]]);
    expect(queryBinaryAuditCases(cases, { reviewStatus: "in-review", search: "alpha" })).toEqual([cases[1]]);
    expect(queryBinaryAuditCases(cases, { findingStatus: "confirmed", search: "no match" })).toEqual([]);
  });

  test("sorts each mode with deterministic tie breaks", () => {
    expect(queryBinaryAuditCases(cases).map((item) => item.id)).toEqual(["c3", "c1", "c2", "c0"]);
    expect(queryBinaryAuditCases(cases, { sort: "updated-asc" }).map((item) => item.id)).toEqual(["c0", "c1", "c2", "c3"]);
    expect(queryBinaryAuditCases(cases, { sort: "name-asc" }).map((item) => item.id)).toEqual(["c1", "c2", "c0", "c3"]);
    expect(queryBinaryAuditCases(cases, { sort: "findings-desc" }).map((item) => item.id)).toEqual(["c3", "c1", "c2", "c0"]);
  });

  test("counts cases once per disposition regardless of number of matching findings", () => {
    expect(countBinaryAuditCasesByDisposition(cases)).toEqual({ needsReview: 2, confirmed: 2, falsePositive: 1 });
  });

  test("does not mutate the caller's case array", () => {
    const input = [...cases];
    queryBinaryAuditCases(input, { sort: "name-asc" });
    expect(input.map((item) => item.id)).toEqual(cases.map((item) => item.id));
  });
});
