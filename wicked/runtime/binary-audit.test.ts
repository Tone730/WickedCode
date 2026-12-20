import { describe, expect, test } from "bun:test";
import { createBinaryAuditAgentBrief, createBinaryAuditPlan, createBinaryAuditReport, parseBinaryAuditAgentResult } from "./binary-audit";

describe("binary audit planning", () => {
  test("creates a traceable application audit checklist", () => {
    const plan = createBinaryAuditPlan({ fileName: "sample.exe", format: "PE", architecture: "x64", target: "application", imports: ["CreateFileW", "VirtualAlloc"] });
    expect(plan.tasks.map((task) => task.id)).toEqual(["metadata", "imports-strings", "entry-flow", "api-contracts", "risk-review", "validation"]);
    expect(plan.tasks[1].purpose).toContain("CreateFileW");
    expect(plan.tasks[2].recommendedTools).toContain("callgraph");
    expect(plan.tasks[4].recommendedTools).toContain("analyze_funcs");
    expect(plan.tasks[1].recommendedTools).toContain("yara-x");
    expect(plan.tasks[4].recommendedTools).toContain("Frida (authorized runtime observation)");
    expect(plan.reportSections).toContain("Findings with addresses and supporting evidence");
  });
  test("tailors focus to firmware and records entry point", () => {
    const plan = createBinaryAuditPlan({ fileName: "image.bin", target: "firmware", entryPoint: "0x80001000" });
    expect(plan.summary).toContain("entry 0x80001000");
    expect(plan.tasks[4].purpose).toContain("boot flow");
    expect(plan.tasks[0].recommendedTools).toContain("binwalk");
  });
  test("rejects malformed inputs and unknown target values", () => {
    expect(() => createBinaryAuditPlan({ fileName: "" })).toThrow();
    expect(() => createBinaryAuditPlan({ fileName: "x", target: "exploit" as never })).toThrow();
    expect(() => createBinaryAuditPlan({ fileName: "x".repeat(261) })).toThrow();
  });
});


describe("binary audit report generation", () => {
  const plan = { fileName: "sample.exe", format: "PE", architecture: "x64", target: "application" as const };
  test("creates a report with finding counts and supporting evidence", () => {
    const report = createBinaryAuditReport({ plan, findings: [{
      id: "F-001", title: "Unbounded input copy", severity: "high", confidence: "medium", status: "needs-review",
      address: "0x401000", description: "Review the copy length against the destination buffer.",
      evidence: ["0x401000: decompiler excerpt", "xref from 0x402100"], impact: "Potential memory corruption.",
      recommendation: "Validate input length and destination capacity.",
    }] });
    expect(report).toContain("**Needs review:** 1");
    expect(report).toContain("0x401000: decompiler excerpt");
    expect(report).toContain("not independently verified");
  });
  test("rejects duplicate IDs, missing evidence, and invalid severity", () => {
    const finding = { id: "F1", title: "Finding", severity: "low" as const, confidence: "high" as const, status: "confirmed" as const, description: "Description", evidence: ["address 0x1000"] };
    expect(() => createBinaryAuditReport({ plan, findings: [finding, finding] })).toThrow("unique");
    expect(() => createBinaryAuditReport({ plan, findings: [{ ...finding, evidence: [] }] })).toThrow("evidence");
    expect(() => createBinaryAuditReport({ plan, findings: [{ ...finding, severity: "extreme" as never }] })).toThrow("severity");
  });
  test("summarizes analyst finding statuses without changing their severity", () => {
    const report = createBinaryAuditReport({ plan, findings: [
      { id: "F1", title: "Lead", severity: "high", confidence: "low", status: "needs-review", description: "Unreviewed lead", evidence: ["scanner rule"] },
      { id: "F2", title: "Analyst confirmed", severity: "moderate", confidence: "high", status: "confirmed", description: "Analyst-reviewed observation", evidence: ["decompiler address"] },
      { id: "F3", title: "Rejected match", severity: "low", confidence: "medium", status: "false-positive", description: "Not applicable to this binary", evidence: ["manual comparison"] },
    ] });
    expect(report).toContain("**Confirmed:** 1");
    expect(report).toContain("**Needs review:** 1");
    expect(report).toContain("**False positives:** 1");
    expect(report).toContain("**Review disposition:** 2 of 3 findings dispositioned");
    expect(report).toContain("**Severity:** high");
    expect(report).toContain("Confirmed status is an analyst assertion");
  });
  test("includes bounded analyst review rationale without changing the finding status", () => {
    const report = createBinaryAuditReport({ plan, findings: [{
      id: "F-review", title: "Review lead", severity: "high", confidence: "medium", status: "false-positive",
      description: "The signature does not apply to this sample.", evidence: ["manual comparison"],
      reviewRationale: "The referenced function is absent from the analyzed image.",
    }] });
    expect(report).toContain("**Status:** false-positive");
    expect(report).toContain("**Analyst review rationale:** The referenced function is absent from the analyzed image.");
    expect(() => createBinaryAuditReport({ plan, findings: [{
      id: "F-long", title: "Long rationale", severity: "low", confidence: "low", status: "needs-review",
      description: "Lead", evidence: ["scanner"], reviewRationale: "x".repeat(2001),
    }] })).toThrow("review rationale");
  });
  test("summarizes severity distribution independently from analyst status", () => {
    const report = createBinaryAuditReport({ plan, findings: [
      { id: "S1", title: "Critical lead", severity: "critical", confidence: "medium", status: "needs-review", description: "Lead", evidence: ["scanner"] },
      { id: "S2", title: "High confirmed", severity: "high", confidence: "high", status: "confirmed", description: "Observation", evidence: ["decompiler"] },
      { id: "S3", title: "Low rejected", severity: "low", confidence: "high", status: "false-positive", description: "Rejected", evidence: ["manual review"] },
      { id: "S4", title: "Another high", severity: "high", confidence: "low", status: "needs-review", description: "Lead", evidence: ["xref"] },
    ] });
    expect(report).toContain("**Severity distribution:** critical 1, high 2, low 1");
    expect(report).toContain("**Confirmed:** 1");
    expect(report).toContain("**Needs review:** 2");
    expect(report).toContain("**False positives:** 1");
  });
  test("reports every severity band and labels an empty distribution clearly", () => {
    const report = createBinaryAuditReport({ plan, findings: [
      { id: "M1", title: "Moderate", severity: "moderate", confidence: "medium", status: "needs-review", description: "Lead", evidence: ["scanner"] },
      { id: "I1", title: "Informational", severity: "info", confidence: "high", status: "confirmed", description: "Context", evidence: ["metadata"] },
    ] });
    expect(report).toContain("**Severity distribution:** moderate 1, info 1");
    const empty = createBinaryAuditReport({ plan, findings: [] });
    expect(empty).toContain("**Severity distribution:** none recorded");
    expect(empty).toContain("**Review disposition:** no findings");
  });
  test("warns when no findings have been recorded", () => {
    expect(createBinaryAuditReport({ plan, findings: [] })).toContain("not evidence that the binary is free");
  });
});


describe("binary audit agent brief", () => {
  test("creates a tool-discovery-first read-only audit task with traceable evidence", () => {
    const brief = createBinaryAuditAgentBrief({ fileName: "sample.exe", format: "PE", architecture: "x64", target: "application", entryPoint: "0x140001000" });
    expect(brief).toContain("Inspect the currently connected MCP tool catalog");
    expect(brief).toContain("If neither server is connected, stop and report the missing prerequisite");
    expect(brief).toContain("Do not execute the binary");
    expect(brief).toContain("Trace initialization and entry flow");
    expect(brief).toContain("exact address");
    expect(brief).toContain("Do not invent addresses, tool outputs, or runtime behavior");
    expect(brief).toContain("0x140001000");
  });

  test("does not imply tools were available or results were collected", () => {
    const brief = createBinaryAuditAgentBrief({ fileName: "firmware.bin", target: "firmware" });
    expect(brief).toContain("identify the actual IDA Pro or Ghidra tools available");
    expect(brief).toContain("Treat scanner matches and suspicious names as leads");
    expect(brief).toContain("No findings does not establish that the binary is safe");
  });
});

describe("binary audit agent result parsing", () => {
  const plan = { fileName: "sample.exe", format: "PE", architecture: "x64", target: "application" as const };
  test("turns agent findings into a report while downgrading confirmed claims to review", () => {
    const result = parseBinaryAuditAgentResult(JSON.stringify({ findings: [{
      id: "AG-1", title: "Potential unsafe copy", severity: "high", confidence: "high", status: "confirmed",
      address: "0x401000", description: "Copy length may exceed destination capacity.",
      evidence: ["0x401000: decompiler excerpt", "xref 0x402000"],
      impact: "Potential memory corruption.", recommendation: "Validate the copy length.",
    }] }), plan);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].status).toBe("needs-review");
    expect(result.report).toContain("**Needs review:** 1");
    expect(result.report).not.toContain("**Confirmed:** 1");
  });
  test("retains an explicit false-positive disposition and validates required evidence", () => {
    const result = parseBinaryAuditAgentResult(JSON.stringify({ findings: [{
      id: "AG-2", title: "Not applicable", severity: "low", confidence: "medium", status: "false-positive",
      description: "The match is not reachable in this binary.", evidence: ["manual xref review"],
    }] }), plan);
    expect(result.findings[0].status).toBe("false-positive");
    expect(() => parseBinaryAuditAgentResult(JSON.stringify({ findings: [{
      id: "AG-3", title: "Missing evidence", severity: "low", confidence: "low",
      description: "Unsupported claim", evidence: [],
    }] }), plan)).toThrow("evidence");
  });
  test("rejects malformed, oversized, empty, and structurally invalid agent output", () => {
    expect(() => parseBinaryAuditAgentResult("", plan)).toThrow("non-empty JSON");
    expect(() => parseBinaryAuditAgentResult("{", plan)).toThrow("valid JSON");
    expect(() => parseBinaryAuditAgentResult(JSON.stringify({ result: [] }), plan)).toThrow("findings array");
    expect(() => parseBinaryAuditAgentResult("x".repeat(256001), plan)).toThrow("256 KB");
    expect(() => parseBinaryAuditAgentResult(JSON.stringify({ findings: [{ id: "x" }] }), plan)).toThrow();
  });
});
