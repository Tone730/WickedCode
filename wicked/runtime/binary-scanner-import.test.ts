import { describe, expect, test } from "bun:test";
import { importBinaryScannerJson } from "./binary-scanner-import";

describe("binary scanner JSON import", () => {
  test("imports YARA-X matches as review-only findings", () => {
    const result = importBinaryScannerJson("yara-x", JSON.stringify({ matches: [{
      rule: "Suspicious_Persistence", namespace: "triage", file: "sample.exe",
      tags: ["persistence"], meta: { severity: "high", author: "analyst" },
      strings: [{ identifier: "$reg", offset: "0x401020", data: "RunOnce" }],
    }] }));
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].id).toBe("YARAX-001");
    expect(result.findings[0].severity).toBe("high");
    expect(result.findings[0].status).toBe("needs-review");
    expect(result.findings[0].evidence.join(" ")).toContain("0x401020");
  });

  test("imports capa rules and ATT&CK context", () => {
    const result = importBinaryScannerJson("capa", JSON.stringify({ rules: {
      "create service": {
        meta: { name: "Create Service", namespace: "host-interaction/service", attack: [{ tactic: "persistence", technique: "T1543" }] },
        matches: [{ address: "0x402000", description: "calls CreateServiceW", type: "api" }],
      },
    } }));
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].title).toBe("Create Service");
    expect(result.findings[0].evidence.join(" ")).toContain("T1543");
    expect(result.findings[0].address).toBe("0x402000");
    expect(result.findings[0].status).toBe("needs-review");
  });

  test("imports Detect It Easy JSON file type and signature detections", () => {
    const result = importBinaryScannerJson("detect-it-easy", JSON.stringify({
      filetype: "PE64",
      detects: [{ type: "Compiler", name: "Microsoft Visual C++", version: "19.3", options: "console" }],
    }));
    expect(result.findings).toHaveLength(2);
    expect(result.findings[0].title).toContain("PE64");
    expect(result.findings[1].title).toBe("Microsoft Visual C++");
    expect(result.findings[1].status).toBe("needs-review");
  });

  test("imports Binwalk signature rows and joins wrapped descriptions", () => {
    const result = importBinaryScannerJson("binwalk", [
      "DECIMAL       HEXADECIMAL    DESCRIPTION",
      "--------------------------------------------------------------------------------",
      "160           0xA0            LZMA compressed data, properties: 0x5D,",
      "                              dictionary size: 16777216 bytes",
      "1179648       0x120000        Squashfs filesystem, little endian, version 4.0",
    ].join("\n"));
    expect(result.findings).toHaveLength(2);
    expect(result.findings[0].address).toBe("0xA0");
    expect(result.findings[0].evidence.join(" ")).toContain("dictionary size");
    expect(result.findings[1].title).toContain("Squashfs");
    expect(result.findings.every((finding) => finding.status === "needs-review")).toBe(true);
  });

  test("warns when Detect It Easy and Binwalk output contains no recognized matches", () => {
    expect(importBinaryScannerJson("detect-it-easy", JSON.stringify({ filetype: "Unknown" })).warnings.join(" ")).toContain("not a clean bill");
    expect(importBinaryScannerJson("binwalk", "no signatures found").warnings.join(" ")).toContain("not a clean bill");
  });

  test("bounds imported results and warns on no matches", () => {
    const empty = importBinaryScannerJson("yara-x", JSON.stringify({ matches: [] }));
    expect(empty.findings).toHaveLength(0);
    expect(empty.warnings[0]).toContain("not a clean bill");
    const huge = { matches: Array.from({ length: 105 }, (_, i) => ({ rule: "rule-" + i })) };
    const capped = importBinaryScannerJson("yara-x", JSON.stringify(huge));
    expect(capped.findings).toHaveLength(100);
    expect(capped.warnings[0]).toContain("first 100");
  });

  test("rejects malformed, oversized, and unsupported input", () => {
    expect(() => importBinaryScannerJson("yara-x", "not json")).toThrow("valid JSON");
    expect(() => importBinaryScannerJson("capa", JSON.stringify({}))).toThrow("rules object");
    expect(() => importBinaryScannerJson("yara-x", "x".repeat(2_000_001))).toThrow("under 2 MB");
    expect(() => importBinaryScannerJson("other" as never, "{}")).toThrow("Unsupported");
  });
});
