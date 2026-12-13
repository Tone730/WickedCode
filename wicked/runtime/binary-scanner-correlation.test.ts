import { describe, expect, test } from "bun:test";
import { correlateBinaryScannerEvidence } from "./binary-scanner-correlation";
import type { BinaryAuditFinding } from "./binary-audit";

function finding(id: string, title: string, address?: string): BinaryAuditFinding {
  return {
    id, title, severity: "info", confidence: "low", status: "needs-review",
    ...(address ? { address } : {}),
    description: "Review lead", evidence: ["scanner result"], impact: "Unknown",
  };
}

describe("binary scanner evidence correlation", () => {
  test("correlates different scanners only when an explicit address matches", () => {
    const groups = correlateBinaryScannerEvidence([
      { scanner: "yara-x", finding: finding("Y-1", "Rule A", "0x00401020") },
      { scanner: "capa", finding: finding("C-1", "Create service", "0x401020") },
      { scanner: "binwalk", finding: finding("B-1", "Squashfs", "0x120000") },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].correlation).toBe("shared-address");
    expect(groups[0].scanners).toEqual(["yara-x", "capa"]);
    expect(groups[0].findings.map((entry) => entry.id)).toEqual(["Y-1", "C-1"]);
    expect(groups[1].correlation).toBe("unmatched");
  });

  test("deduplicates exact scanner/title/address repeats but retains original records", () => {
    const groups = correlateBinaryScannerEvidence([
      { scanner: "yara-x", finding: finding("Y-1", "Suspicious Rule", "0x100") },
      { scanner: "yara-x", finding: finding("Y-2", "suspicious-rule", "0x100") },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].correlation).toBe("same-scanner-duplicate");
    expect(groups[0].findings).toHaveLength(2);
  });

  test("does not correlate findings without explicit addresses", () => {
    const groups = correlateBinaryScannerEvidence([
      { scanner: "yara-x", finding: finding("Y-1", "same title") },
      { scanner: "capa", finding: finding("C-1", "same title") },
    ]);
    expect(groups).toHaveLength(2);
  });

  test("rejects excessive or malformed input", () => {
    expect(() => correlateBinaryScannerEvidence(Array.from({ length: 401 }, () => ({
      scanner: "capa" as const, finding: finding("x", "x"),
    })))).toThrow("at most 400");
    expect(() => correlateBinaryScannerEvidence([{ scanner: "unknown" as never, finding: finding("x", "x") }])).toThrow("invalid");
  });
});
